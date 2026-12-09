import { BadRequestException } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import { demoEnabled } from '../demo/demo-scope';

export function canUseSimulatedPayments(remote: string | undefined, isDemo = false) {
  return process.env.NODE_ENV !== 'production' &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote ?? '') &&
    (process.env.POLYHUB_TEST_PAYMENTS === 'true' || (isDemo && demoEnabled()));
}

// A simulated payment is never real revenue. Allow local test manufacturing only.
export function requireManufacturingPayment(status: PaymentStatus | undefined, remote?: string, isDemo = false) {
  if (status === PaymentStatus.PAID) return;
  if (status === PaymentStatus.SIMULATED_PAID && canUseSimulatedPayments(remote, isDemo)) return;
  throw new BadRequestException('Payment must be verified before manufacturing. Local simulated payments require test mode.');
}
