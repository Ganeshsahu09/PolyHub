import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { TestPaymentsController } from './test-payments.controller';
import { PaymentsService } from './payments.service';

@Module({
  controllers: [PaymentsController, TestPaymentsController],
  providers: [PaymentsService],
})
export class PaymentsModule {}