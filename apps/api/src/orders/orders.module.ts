import { Module } from '@nestjs/common';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { ManufacturingModule } from '../manufacturing/manufacturing.module';

@Module({
  imports: [ManufacturingModule],
  controllers: [OrdersController],
  providers: [OrdersService],
})
export class OrdersModule {}
