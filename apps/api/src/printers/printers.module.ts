import { Module } from '@nestjs/common';
import { PrintersController } from './printers.controller';
import { PrintersService } from './printers.service';
import { PrinterVerificationService } from './printer-verification.service';

@Module({
  controllers: [PrintersController],
  providers: [PrintersService, PrinterVerificationService],
  exports: [PrintersService, PrinterVerificationService],
})
export class PrintersModule {}
