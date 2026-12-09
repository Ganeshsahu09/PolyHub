import { Body, Controller, Get, Header, Param, Patch, Post, Query, Req, StreamableFile, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { AdminService } from './admin.service';
import { FlagModelDto } from './dto/flag-model.dto';
import { PrinterVerificationService } from '../printers/printer-verification.service';
import {
  AccountStateDto, AdminAuditDto, AdminModelsDto, AdminOrdersDto, AdminPageDto, AdminReasonDto, AdminUsersDto,
  AdminVerificationDto, DecideDisputeDto, ReviewVerificationDto,
} from './dto/admin.dto';

type AdminRequest = { user: { userId: string } };

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AdminController {
  constructor(private adminService: AdminService, private verification: PrinterVerificationService) {}

  @Get('session')
  @Header('Cache-Control', 'private, no-store')
  session(@Req() req: AdminRequest) {
    return { id: req.user.userId, role: Role.ADMIN };
  }

  @Get('analytics')
  analytics() {
    return this.adminService.analytics();
  }

  @Get('models')
  listModels(@Query() query: AdminModelsDto) {
    return this.adminService.listAllModels(query);
  }

  @Patch('models/:id/flag')
  setModelFlag(@Req() req: AdminRequest, @Param('id') id: string, @Body() dto: FlagModelDto) {
    return this.adminService.setModelFlag(req.user.userId, id, dto.action, dto.reason);
  }

  @Get('orders/disputed')
  listDisputed(@Query() query: AdminOrdersDto) {
    return this.adminService.listDisputedOrders(query);
  }

  @Get('orders')
  listOrders(@Query() query: AdminOrdersDto) {
    return this.adminService.listOrders(query);
  }

  @Get('orders/:id')
  getOrder(@Param('id') id: string) {
    return this.adminService.getOrder(id);
  }

  @Post('orders/:id/dispute-decision')
  decideDispute(@Req() req: AdminRequest, @Param('id') id: string, @Body() dto: DecideDisputeDto) {
    return this.adminService.decideDispute(req.user.userId, id, dto);
  }

  @Get('users')
  listUsers(@Query() query: AdminUsersDto) {
    return this.adminService.listAllUsers(query);
  }

  @Patch('users/:id/state')
  setAccountState(@Req() req: AdminRequest, @Param('id') id: string, @Body() dto: AccountStateDto) {
    return this.adminService.setAccountState(req.user.userId, id, dto);
  }

  @Get('verifications')
  listVerification(@Query() query: AdminVerificationDto) {
    return this.adminService.listVerification(query);
  }

  @Post('verifications/:id/review')
  reviewVerification(@Req() req: AdminRequest, @Param('id') id: string, @Body() dto: ReviewVerificationDto) {
    return this.verification.review(req.user.userId, id, dto.action, dto.reason);
  }

  @Get('verifications/:id/evidence')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async downloadEvidence(@Param('id') id: string) {
    const { evidence, evidenceMime } = await this.verification.evidence(id);
    const extension = evidenceMime === 'application/pdf' ? 'pdf' : evidenceMime === 'image/png' ? 'png' : 'jpg';
    return new StreamableFile(Buffer.from(evidence), {
      type: 'application/octet-stream',
      disposition: 'attachment; filename="printer-evidence.' + extension + '"',
    });
  }

  @Get('printers')
  verifiedPrinters(@Query() query: AdminPageDto) {
    return this.adminService.verifiedPrinters(query);
  }

  @Post('printers/:id/revoke')
  revokeVerification(@Req() req: AdminRequest, @Param('id') id: string, @Body() dto: AdminReasonDto) {
    return this.verification.revoke(req.user.userId, id, dto.reason);
  }

  @Get('audit')
  auditLog(@Query() query: AdminAuditDto) {
    return this.adminService.auditLog(query);
  }
}
