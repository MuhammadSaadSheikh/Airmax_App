import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ExternalConfig } from './external.config';
import {
  EMAIL_PROVIDER,
  SMS_PROVIDER,
  type EmailProvider,
  type SmsProvider,
} from './providers';
import { sendHttp, unavailable } from './provider-http';
import type { OtpDeliveryProvider } from '../../common/security/otp-delivery.provider';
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
@Injectable()
export class ExternalOtpDeliveryProvider implements OtpDeliveryProvider {
  private readonly logger = new Logger('DevelopmentOtp');
  constructor(
    private readonly sms: TwilioSmsProvider,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
    private readonly config: ExternalConfig,
  ) {}
  // ExternalConfig refuses OTP_PROVIDER=console in production.
  private logged(to: string, code: string) {
    if (this.config.get('OTP_PROVIDER') !== 'console') return false;
    this.logger.warn(`OTP for ${to}: ${code}`);
    return true;
  }
  async send(phone: string, code: string) {
    if (this.logged(phone, code)) return;
    await this.sms.deliver(
      phone,
      `Your AIRMAX verification code is ${code}. It expires in 5 minutes.`,
      true,
    );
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
