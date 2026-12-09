import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { OrdersService } from './orders.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { AssignPrinterDto } from './dto/assign-printer.dto';
import { AcceptReplacementQuoteDto, ReplacementLocationDto, ReplacementPrinterDto } from '../manufacturing/manufacturing.dto';
import { canUseSimulatedPayments } from './manufacturing-payment';

@Controller('orders')
@UseGuards(JwtAuthGuard, RolesGuard)
export class OrdersController {
  constructor(private ordersService: OrdersService) {}

  @Roles(Role.BUYER)
  @Post()
  async create(@Req() req: any, @Body() dto: CreateOrderDto) {
    const order = await this.ordersService.create(req.user.userId, dto);
    return { ...order, testPaymentsAvailable: canUseSimulatedPayments(req.socket?.remoteAddress, order.isDemo) };
  }

  @Roles(Role.BUYER)
  @Get()
  async listMine(@Req() req: any) {
    const orders = await this.ordersService.listForBuyer(req.user.userId);
    return orders.map(order => ({ ...order, testPaymentsAvailable: canUseSimulatedPayments(req.socket?.remoteAddress, order.isDemo) }));
  }

  @Roles(Role.BUYER)
  @Get(':id')
  async findOne(@Param('id') id: string, @Req() req: any) {
    const order = await this.ordersService.findOne(id, req.user.userId);
    return { ...order, testPaymentsAvailable: canUseSimulatedPayments(req.socket?.remoteAddress, order.isDemo) };
  }

  @Roles(Role.BUYER)
  @Post(':id/cancel')
  cancel(@Param('id') id: string, @Req() req: any) {
    return this.ordersService.cancel(id, req.user.userId);
  }

  @Roles(Role.BUYER)
  @Post(':id/assign-printer')
  assignPrinter(@Param('id') id: string, @Req() req: any, @Body() dto: AssignPrinterDto) {
    return this.ordersService.assignPrinter(id, req.user.userId, dto.printerId, req.socket?.remoteAddress);
  }

  @Roles(Role.BUYER)
  @Post(':id/replacement-options')
  replacementOptions(@Param('id') id: string, @Req() req: any, @Body() dto: ReplacementLocationDto) {
    return this.ordersService.replacementOptions(id, req.user.userId, dto, req.socket?.remoteAddress);
  }

  @Roles(Role.BUYER)
  @Post(':id/replacement-quote')
  replacementQuote(@Param('id') id: string, @Req() req: any, @Body() dto: ReplacementPrinterDto) {
    return this.ordersService.replacementQuote(id, req.user.userId, dto, req.socket?.remoteAddress);
  }

  @Roles(Role.BUYER)
  @Post(':id/accept-replacement')
  acceptReplacement(@Param('id') id: string, @Req() req: any, @Body() dto: AcceptReplacementQuoteDto) {
    return this.ordersService.acceptReplacement(id, req.user.userId, dto, req.socket?.remoteAddress);
  }

  @Roles(Role.BUYER)
  @Post(':id/confirm-delivery')
  confirmDelivery(@Param('id') id: string, @Req() req: any) {
    return this.ordersService.confirmDelivery(id, req.user.userId, req.socket?.remoteAddress);
  }
}
