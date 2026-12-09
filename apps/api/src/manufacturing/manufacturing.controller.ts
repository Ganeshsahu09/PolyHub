import { Body, Controller, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  DesignerRoyaltyDto, ManufacturingMeasurementDto, ManufacturingRateDto, MatchRequestDto, QuotePolicyDto, QuoteRequestDto,
} from './manufacturing.dto';
import { ManufacturingService } from './manufacturing.service';

type RequestWithUser = { user: { userId: string } };

@Controller('manufacturing')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ManufacturingController {
  constructor(private manufacturing: ManufacturingService) {}

  @Roles(Role.BUYER)
  @Get('models/:id/options')
  options(@Req() req: RequestWithUser, @Param('id') id: string) {
    return this.manufacturing.options(id, req.user.userId);
  }

  @Roles(Role.BUYER)
  @Post('match')
  compare(@Req() req: RequestWithUser, @Body() dto: MatchRequestDto) {
    return this.manufacturing.compare(dto, req.user.userId);
  }

  @Roles(Role.BUYER)
  @Post('quotes')
  issueQuote(@Req() req: RequestWithUser, @Body() dto: QuoteRequestDto) {
    return this.manufacturing.issueQuote(req.user.userId, dto);
  }

  @Roles(Role.PRINTER_OWNER)
  @Get('rates')
  rates(@Req() req: RequestWithUser) {
    return this.manufacturing.rates(req.user.userId);
  }

  @Roles(Role.PRINTER_OWNER)
  @Put('rates')
  saveRate(@Req() req: RequestWithUser, @Body() dto: ManufacturingRateDto) {
    return this.manufacturing.saveRate(req.user.userId, dto);
  }

  @Roles(Role.PRINTER_OWNER)
  @Get('measurements')
  measurements(@Req() req: RequestWithUser) {
    return this.manufacturing.measurements(req.user.userId);
  }

  @Roles(Role.PRINTER_OWNER)
  @Put('measurements')
  saveMeasurement(@Req() req: RequestWithUser, @Body() dto: ManufacturingMeasurementDto) {
    return this.manufacturing.saveMeasurement(req.user.userId, dto);
  }

  @Roles(Role.DESIGNER)
  @Patch('models/:id/royalty')
  royalty(@Req() req: RequestWithUser, @Param('id') id: string, @Body() dto: DesignerRoyaltyDto) {
    return this.manufacturing.saveRoyalty(req.user.userId, id, dto);
  }

  @Roles(Role.ADMIN)
  @Get('policy')
  policy() {
    return this.manufacturing.policy();
  }

  @Roles(Role.ADMIN)
  @Put('policy')
  savePolicy(@Req() req: RequestWithUser, @Body() dto: QuotePolicyDto) {
    return this.manufacturing.savePolicy(req.user.userId, dto);
  }
}
