import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AndroidGatewaySmsProvider,
  type GatewayOutcome,
} from './android-sms-gateway.provider';
import { ExternalConfig } from './external.config';
import {
  EMAIL_PROVIDER,
  SMS_PROVIDER,
  type EmailProvider,
  type SmsProvider,
} from './providers';
import { sendHttp, unavailable } from './provider-http';
import type {
  OtpChannel,
  OtpDeliveryProvider,
} from '../../common/security/otp-delivery.provider';
@Injectable()
export class ResendEmailProvider implements EmailProvider {
  constructor(private readonly config: ExternalConfig) {}
  async send(to: string, subject: string, text: string, key?: string) {
    if (!this.config.enabled('EMAIL_PROVIDER')) unavailable();
    await sendHttp('resend', 'https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.get('EMAIL_API_KEY')}`,
        'Content-Type': 'application/json',
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      body: JSON.stringify({
        from: this.config.get('EMAIL_FROM'),
        to: [to],
        subject,
        text,
      }),
    });
  }
}
@Injectable()
export class TwilioSmsProvider implements SmsProvider {
  constructor(private readonly config: ExternalConfig) {}
  async send(to: string, text: string) {
    return this.deliver(to, text, false);
  }
  async deliver(to: string, text: string, otp: boolean) {
    if (!this.config.enabled(otp ? 'OTP_PROVIDER' : 'SMS_PROVIDER'))
      unavailable();
    if (!/^\+[1-9]\d{7,14}$/.test(to))
      throw new BadRequestException('An E.164 phone number is required');
    const credentials = Buffer.from(
      `${this.config.get('TWILIO_API_KEY_SID')}:${this.config.get(otp ? 'OTP_API_KEY' : 'SMS_API_KEY')}`,
    ).toString('base64');
    await sendHttp(
      'twilio',
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.config.get('TWILIO_ACCOUNT_SID'))}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${credentials}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          To: to,
          From: this.config.get('SMS_FROM'),
          Body: text,
        }).toString(),
      },
    );
  }
}
/**
 * Sends the phone OTP by SMS. When the SMS cannot be sent and the account has
 * an email address, the same code goes to that address instead, so a phone
 * that is offline or out of SMS balance does not lock customers out.
 */
@Injectable()
export class ExternalOtpDeliveryProvider implements OtpDeliveryProvider {
  private readonly logger = new Logger('DevelopmentOtp');
  constructor(
    private readonly sms: TwilioSmsProvider,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
    private readonly config: ExternalConfig,
    private readonly gateway: AndroidGatewaySmsProvider,
    private readonly prisma: PrismaService,
  ) {}
  // ExternalConfig refuses OTP_PROVIDER=console in production.
  private logged(to: string, code: string) {
    if (this.config.get('OTP_PROVIDER') !== 'console') return false;
    this.logger.warn(`OTP for ${to}: ${code}`);
    return true;
  }
  async send(phone: string, code: string): Promise<OtpChannel> {
    if (this.logged(phone, code)) return 'sms';
    const text = `Your AIRMAX verification code is ${code}. It expires in 5 minutes.`;
    let outcome: GatewayOutcome;
    let smsError: unknown;
    if (this.config.get('OTP_PROVIDER') === 'android-gateway') {
      outcome = await this.gateway.sendOtp(phone, text);
    } else {
      try {
        await this.sms.deliver(phone, text, true);
        outcome = 'sent';
      } catch (error) {
        if (error instanceof BadRequestException) throw error;
        outcome = 'failed';
        smsError = error;
      }
    }
    if (outcome === 'sent') return 'sms';

    const email = await this.accountEmail(phone);
    if (email) {
      try {
        await this.sendEmail(email, code);
        return 'email';
      } catch (error) {
        if (outcome === 'failed') throw error;
      }
    }
    // Still queued on the phone: it sends once back online, within the TTL.
    if (outcome === 'unconfirmed') return 'sms';
    throw (
      smsError ??
      new ServiceUnavailableException(
        'The verification code could not be sent. Try again shortly.',
      )
    );
  }
  private async accountEmail(phone: string) {
    if (!this.config.enabled('EMAIL_PROVIDER')) return null;
    const user = await this.prisma.user.findUnique({
      where: { phone },
      select: { email: true },
    });
    return user?.email ?? null;
  }
  async sendEmail(email: string, code: string) {
    if (this.logged(email, code)) return;
    await this.email.send(
      email,
      'AIRMAX verification code',
      `Your verification code is ${code}. It expires in 5 minutes.`,
    );
  }
}
const templates = {
  invoice: {
    subject: 'AIRMAX invoice',
    text: 'Invoice {reference} is ready. Amount due: {amount}.',
  },
  payment_confirmation: {
    subject: 'AIRMAX payment received',
    text: 'Payment for invoice {reference} has been received.',
  },
  account_update: { subject: 'AIRMAX account update', text: '{message}' },
  service_alert: { subject: 'AIRMAX service alert', text: '{message}' },
  payment_reminder: {
    subject: 'AIRMAX payment reminder',
    text: 'Payment for invoice {reference} is due on {dueDate}.',
  },
};
export type CommunicationTemplate = keyof typeof templates;
@Injectable()
export class CommunicationService {
  constructor(
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}
  async send(
    channel: 'email' | 'sms',
    to: string,
    template: CommunicationTemplate,
    values: Record<string, string>,
    key?: string,
  ) {
    const selected = templates[template];
    if (!selected)
      throw new BadRequestException('Unknown communication template');
    const text = selected.text.replace(/\{(\w+)\}/g, (_, name: string) => {
      if (!values[name] || values[name].length > 1000)
        throw new BadRequestException('Invalid template value');
      return values[name];
    });
    if (channel === 'email')
      await this.email.send(to, selected.subject, text, key);
    else if (channel === 'sms') await this.sms.send(to, text);
    else throw new BadRequestException('Unknown communication channel');
  }
}
