import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { AuthService } from '../auth/auth.service';
import { MlService } from '../ml/ml.service';
import { CreateModelDto, CreateUploadedModelDto } from './dto/create-model.dto';
import { UpdateModelDto } from './dto/update-model.dto';
import { MAX_MODEL_FILE_SIZE_BYTES, RequestUploadUrlDto } from './dto/request-upload-url.dto';
import { ModelStatus, Prisma } from '@prisma/client';
import { fulfillmentTransaction } from '../orders/fulfillment-transaction';
import { demoEnabled, requireDemoImportKey } from '../demo/demo-scope';
import { validModelHeader } from './model-file-header';

type DemoModelImport = {
  demoKey: string;
  thumbnailKey: string;
  boundingBoxX: number;
  boundingBoxY: number;
  boundingBoxZ: number;
  volumeMm3: number;
  surfaceAreaMm2: number;
};

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private authService: AuthService,
    private ml: MlService,
  ) {}

  async getUploadUrl(dto: RequestUploadUrlDto, importKey?: string) {
    const key = importKey ?? this.storage.buildKey('models', dto.filename);
    const uploadUrl = await this.storage.getPresignedUploadUrl(key, dto.contentType, dto.fileSize);
    return { uploadUrl, key };
  }

  async getDesignerUploadUrl(designerId: string, dto: RequestUploadUrlDto) {
    const format = dto.filename.split('.').at(-1)?.toLowerCase();
    const mime = format === 'glb' ? 'model/gltf-binary' : 'application/octet-stream';
    if (!format || !['glb', 'stl', 'obj'].includes(format) || dto.contentType !== mime) {
      throw new BadRequestException('Select a GLB, STL or OBJ model with the matching file type.');
    }
    const key = this.storage.buildKey('models/' + designerId, 'model.' + format);
    const uploadUrl = await this.storage.getPresignedUploadUrl(key, dto.contentType, dto.fileSize, true);
    return { uploadUrl, key };
  }

  async createUploadedModel(designerId: string, { key, ...dto }: CreateUploadedModelDto) {
    const prefix = 'models/' + designerId + '/';
    const objectName = key.startsWith(prefix) ? key.slice(prefix.length) : '';
    if (!/^[0-9a-f-]{36}\.(glb|stl|obj)$/.test(objectName) || !objectName.endsWith('.' + dto.fileFormat)
      || !dto.originalFilename.toLowerCase().endsWith('.' + dto.fileFormat)) {
      throw new BadRequestException('Select a file uploaded for your account in the requested model format.');
    }
    const header = await this.storage.getObjectHeader(key).catch(() => null);
    const expectedType = dto.fileFormat === 'glb' ? 'model/gltf-binary' : 'application/octet-stream';
    if (!header || header.contentType !== expectedType || header.total > MAX_MODEL_FILE_SIZE_BYTES ||
      !validModelHeader(dto.fileFormat, header.bytes, header.total)) {
      throw new BadRequestException('The model file is missing or invalid. Upload it again before publishing.');
    }
    const { model, created } = await fulfillmentTransaction(this.prisma, async tx => {
      const existing = await tx.model3D.findFirst({ where: { designerId, fileKey: key } });
      if (existing) return { model: existing, created: false };
      return { model: await this.insertModel(tx, designerId, key, dto), created: true };
    });
    if (created && dto.fileFormat === 'stl') this.scheduleExtraction(model.id, key);
    return model;
  }

  async createModel(designerId: string, key: string, dto: CreateModelDto, demo?: DemoModelImport) {
    if (demo) requireDemoImportKey(demo.demoKey);
    const model = await this.insertModel(this.prisma, designerId, key, dto, demo);
    if (!demo && dto.fileFormat === 'stl') this.scheduleExtraction(model.id, key);
    return model;
  }

  private insertModel(database: Pick<Prisma.TransactionClient, 'model3D'>, designerId: string, key: string,
    dto: CreateModelDto, demo?: DemoModelImport) {
    return database.model3D.create({
      data: {
        designerId,
        title: dto.title,
        description: dto.description,
        tags: dto.tags,
        category: dto.category,
        fileKey: key,
        fileFormat: dto.fileFormat,
        priceBase: dto.priceBase,
        licenseType: dto.licenseType,
        status: ModelStatus.DRAFT,
        ...demo,
      },
    });

  }

  private scheduleExtraction(modelId: string, key: string) {
    // Geometry extraction is best-effort. Missing measurements still require a quote.
    void this.extractAndSaveGeometry(modelId, key).catch(() =>
      this.logger.warn(`Geometry extraction failed for model ${modelId}.`),
    );
  }

  private async extractAndSaveGeometry(modelId: string, key: string) {
    const fileUrl = await this.storage.getPresignedDownloadUrl(key);
    const geometry = await this.ml.extractGeometry(fileUrl, 'stl');
    if (!geometry) return;

    await this.prisma.model3D.update({
      where: { id: modelId },
      data: {
        volumeMm3: geometry.volumeMm3,
        surfaceAreaMm2: geometry.surfaceAreaMm2,
        boundingBoxX: geometry.boundingBoxX,
        boundingBoxY: geometry.boundingBoxY,
        boundingBoxZ: geometry.boundingBoxZ,
      },
    });
  }

  async listLive() {
    return this.prisma.model3D.findMany({
      where: { status: ModelStatus.LIVE, ...(demoEnabled() ? {} : { demoKey: null }) },
      include: {
        designer: { select: { user: { select: { id: true, name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listSales(designerId: string) {
    // Keep the original sales attribution when a listing changes ownership.
    // Do not expose buyer email, shipping address, or payment credentials.
    return this.prisma.order.findMany({
      where: { OR: [
        { designerAttribution: { is: { designerId } } },
        { designerAttribution: { is: null }, model: { designerId } },
      ] },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, quantity: true, status: true, createdAt: true, deliveredAt: true, isDemo: true,
        estimatedCost: true, finalCost: true,
        quote: { select: { totalPaise: true } },
        fulfillmentQuote: { select: { totalPaise: true } },
        model: { select: { title: true } },
        printJob: {
          select: {
            completedAt: true, inspectedAt: true, qualityResult: true, packagedAt: true,
            shipment: { select: { dispatchedAt: true } },
          },
        },
        payment: { select: { status: true, designerPayout: true } },
      },
    });
  }

  async listByDesigner(designerId: string) {
    return this.prisma.model3D.findMany({
      where: { designerId, status: { not: ModelStatus.ARCHIVED } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const model = await this.prisma.model3D.findUnique({
      where: { id },
      include: {
        designer: { select: { user: { select: { id: true, name: true } } } },
      },
    });
    if (!model) throw new NotFoundException('Model not found');
    return model;
  }

  async findPublicModel(id: string) {
    const model = await this.findOne(id);
    if (model.status !== ModelStatus.LIVE || (model.demoKey && !demoEnabled())) throw new NotFoundException('Model not found');
    return model;
  }

  async getDesignerModel(id: string, designerId: string) {
    const model = await this.findOne(id);
    if (model.designerId !== designerId) throw new NotFoundException('Model not found');
    return model;
  }

  async getDesignerViewUrl(id: string, designerId: string) {
    const model = await this.getDesignerModel(id, designerId);
    return { url: await this.storage.getPresignedDownloadUrl(model.fileKey) };
  }

  async getViewUrl(id: string) {
    const model = await this.findPublicModel(id);
    const url = await this.storage.getPresignedDownloadUrl(model.fileKey);
    return { url };
  }

  async getThumbnailUrl(id: string) {
    const model = await this.findPublicModel(id);
    if (!model.thumbnailKey) throw new NotFoundException('Thumbnail not found');
    return { url: await this.storage.getPresignedDownloadUrl(model.thumbnailKey) };
  }

  async publish(id: string, designerId: string) {
    return fulfillmentTransaction(this.prisma, async tx => {
      const model = await tx.model3D.findUnique({ where: { id, designerId }, select: { status: true } });
      if (!model) throw new NotFoundException('Model not found');
      if (model.status !== ModelStatus.DRAFT && model.status !== ModelStatus.LIVE) {
        throw new ConflictException('This listing cannot be published in its current moderation state');
      }
      return tx.model3D.update({
        where: { id, designerId, status: model.status },
        data: { status: ModelStatus.LIVE },
      });
    });
  }

  // Updates the editable metadata on a model. Owner-only.
  async update(id: string, designerId: string, dto: UpdateModelDto) {
    const model = await this.findOne(id);
    if (model.designerId !== designerId) {
      throw new ForbiddenException('Not the owner of this model');
    }
    return this.prisma.model3D.update({
      where: { id },
      data: dto,
    });
  }

  // Deletes a model after confirming the designer's password. If the
  // model has real order history, we archive it instead of a hard
  // delete — orders must keep a valid reference to what was ordered,
  // and archived models simply stop appearing anywhere public.
  async remove(id: string, designerId: string, password: string) {
    const model = await this.findOne(id);
    if (model.designerId !== designerId) {
      throw new ForbiddenException('Not the owner of this model');
    }

    const passwordValid = await this.authService.verifyPassword(designerId, password);
    if (!passwordValid) {
      throw new BadRequestException('Incorrect password');
    }

    return fulfillmentTransaction(this.prisma, async tx => {
      const current = await tx.model3D.findUnique({
        where: { id, designerId }, select: { status: true, _count: { select: { orders: true, manufacturingQuotes: true } } },
      });
      if (!current) throw new NotFoundException('Model not found');
      if (current.status === ModelStatus.FLAGGED) {
        throw new ConflictException('This listing is under moderation review');
      }
      if (current._count.orders > 0 || current._count.manufacturingQuotes > 0) {
        const archived = await tx.model3D.update({ where: { id }, data: { status: ModelStatus.ARCHIVED } });
        return { archived: true, model: archived };
      }
      await tx.model3D.delete({ where: { id } });
      return { archived: false, deleted: true };
    });
  }
}
