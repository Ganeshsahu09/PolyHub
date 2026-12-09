import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Resend } from 'resend';
import { createTransport } from 'nodemailer';

@Injectable()
export class NotificationsService {
  private resend: Resend | null;
  private logger = new Logger(NotificationsService.name);

 constructor() {
  const apiKey = process.env.RESEND_API_KEY;

  this.resend = apiKey
    ? new Resend(apiKey)
    : null;
}

  async sendAccountCode(to: string, code: string, purpose: 'VERIFY_EMAIL' | 'RESET_PASSWORD') {
    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, NODE_ENV } = process.env;
    const port = Number(SMTP_PORT ?? 465);
    const local = NODE_ENV !== 'production' && ['localhost', '127.0.0.1', '::1'].includes(SMTP_HOST ?? '');
    if (!SMTP_HOST || !SMTP_FROM || !Number.isInteger(port) || port < 1 || port > 65535 ||
        Boolean(SMTP_USER) !== Boolean(SMTP_PASS) || (!local && !SMTP_USER)) {
      throw new ServiceUnavailableException('Account email delivery is not configured. Contact PolyHub support.');
    }

    const transport = createTransport({
      host: SMTP_HOST, port, secure: port === 465, requireTLS: !local && port !== 465,
      ...(SMTP_USER && SMTP_PASS ? { auth: { user: SMTP_USER, pass: SMTP_PASS } } : {}),
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000,
      tls: { minVersion: 'TLSv1.2' },
    });
    try {
      const resetPassword = purpose === 'RESET_PASSWORD';
      const action = resetPassword ? 'reset your password' : 'verify your email';
      const result = await transport.sendMail({
        from: SMTP_FROM, to, subject: resetPassword ? 'Reset your PolyHub password' : 'Your PolyHub security code',
        text: `Use the following code to ${action}: ${code}\n\nThis code expires in 10 minutes. If you did not make this request, ignore this email.`,
      });
      if (result.accepted.length !== 1) throw new Error('Email recipient was not accepted');
      if (resetPassword) this.logger.log('SMTP accepted a password reset email.');
    } catch (error) {
      if (purpose === 'RESET_PASSWORD') {
        // Log only a numeric SMTP status. Provider transcripts can contain private data.
        const status = typeof error === 'object' && error && 'responseCode' in error ? error.responseCode : null;
        const reply = typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599
          ? ` (SMTP ${status})` : '';
        this.logger.warn(`Password reset email delivery failed${reply}.`);
      } else {
        this.logger.warn('The SMTP provider did not accept an account email.');
      }
      throw new ServiceUnavailableException('Email delivery failed. Try again after the resend cooldown.');
    } finally {
      transport.close();
    }
  }

  // Fire-and-forget by design: a notification failing should never
  // break the actual business operation (order creation, job status
  // update, etc.) that triggered it. We log failures instead of throwing.
  async send(params: { to: string; subject: string; html: string }) {
    if (!this.resend) {
      this.logger.warn('Email notifications are disabled');
      return;
    }
    try {
    } catch (err) {
      this.logger.error(`Failed to send email to ${params.to}: ${err}`);
    }
  }

  async orderPlaced(buyerEmail: string, orderId: string) {
    return this.send({
      to: buyerEmail,
      subject: 'Your PolyHub order has been placed',
      html: `<p>Your order <strong>${orderId}</strong> has been placed and is awaiting a printer match.</p>`,
    });
  }

  async orderMatched(buyerEmail: string, orderId: string) {
    return this.send({
      to: buyerEmail,
      subject: 'A printer has been matched to your order',
      html: `<p>Good news — a printer has accepted your order <strong>${orderId}</strong>.</p>`,
    });
  }

  async orderShipped(buyerEmail: string, orderId: string) {
    return this.send({
      to: buyerEmail,
      subject: 'Your PolyHub order has shipped',
      html: `<p>Your order <strong>${orderId}</strong> has been dispatched. Courier and tracking information is available in My Orders.</p>`,
    });
  }
}
