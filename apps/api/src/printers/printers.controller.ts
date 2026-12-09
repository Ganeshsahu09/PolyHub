import { Body, Controller, Get, Param, Patch, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { PrintersService } from './printers.service';
import { UpdatePrinterProfileDto } from './dto/update-printer-profile.dto';
import { UpdateJobStatusDto } from './dto/update-job-status.dto';
import { DispatchJobDto, RecordInspectionDto } from './dto/fulfillment.dto';
import { MAX_VERIFICATION_BYTES, PrinterVerificationService, VerificationRequestDto } from './printer-verification.service';

@Controller('printers')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.PRINTER_OWNER)
export class PrintersController {
  constructor(private printersService: PrintersService, private verification: PrinterVerificationService) {}

  @Get('me')
  getMyProfile(@Req() req: any) {
    return this.printersService.getMyProfile(req.user.userId);
  }

  @Patch('me')
  updateMyProfile(@Req() req: any, @Body() dto: UpdatePrinterProfileDto) {
    return this.printersService.updateMyProfile(req.user.userId, dto);
  }

  @Get('me/verification')
  verificationRequests(@Req() req: any) {
    return this.verification.forPrinter(req.user.userId);
  }

  @Post('me/verification')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('evidence', { limits: { fileSize: MAX_VERIFICATION_BYTES, files: 1, fields: 1 } }))
  requestVerification(@Req() req: any, @Body() dto: VerificationRequestDto,
    @UploadedFile() file?: { buffer: Buffer; mimetype: string }) {
    return this.verification.submit(req.user.userId, dto.note, file);
  }

  @Get('me/jobs')
  listMyJobs(@Req() req: any) {
    return this.printersService.listMyJobs(req.user.userId);
  }

  @Post('me/jobs/:jobId/status')
  updateJobStatus(
    @Param('jobId') jobId: string,
    @Req() req: any,
    @Body() dto: UpdateJobStatusDto,
  ) {
    return this.printersService.updateJobStatus(jobId, req.user.userId, dto, req.socket?.remoteAddress);
  }

  @Post('me/jobs/:jobId/inspection')
  recordInspection(@Param('jobId') jobId: string, @Req() req: any, @Body() dto: RecordInspectionDto) {
    return this.printersService.recordInspection(jobId, req.user.userId, dto, req.socket?.remoteAddress);
  }

  @Get('me/jobs/:jobId/shipping-address')
  getShippingAddress(@Param('jobId') jobId: string, @Req() req: any) {
    return this.printersService.getShippingAddress(jobId, req.user.userId, req.socket?.remoteAddress);
  }

  @Post('me/jobs/:jobId/dispatch')
  dispatch(@Param('jobId') jobId: string, @Req() req: any, @Body() dto: DispatchJobDto) {
    return this.printersService.dispatch(jobId, req.user.userId, dto, req.socket?.remoteAddress);
  }
}
