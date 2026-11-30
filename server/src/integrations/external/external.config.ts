import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createPrivateKey } from 'node:crypto';
const requirements: Record<string, Record<string, string[]>> = {
  PAYMENT_PROVIDER: {
    stripe: ['PAYMENT_SECRET', 'PAYMENT_WEBHOOK_SECRET', 'PAYMENT_CURRENCY'],
  },
  OTP_PROVIDER: {
    // Development only: codes are written to the API log, never sent.
    console: [],
    // An Android phone running SMS Gateway for Android sends from its SIM.
    'android-gateway': ['SMS_GATEWAY_USERNAME', 'SMS_GATEWAY_PASSWORD'],
    twilio: [
      'OTP_API_KEY',
      'TWILIO_ACCOUNT_SID',
      'TWILIO_API_KEY_SID',
      'SMS_FROM',
    ],
  },
  SMS_PROVIDER: {
    twilio: [
      'SMS_API_KEY',
      'TWILIO_ACCOUNT_SID',
      'TWILIO_API_KEY_SID',
      'SMS_FROM',
    ],
  },
  EMAIL_PROVIDER: { resend: ['EMAIL_API_KEY', 'EMAIL_FROM'] },
  PUSH_PROVIDER: {
    onesignal: ['PUSH_API_KEY', 'ONESIGNAL_APP_ID'],
    // Firebase Cloud Messaging, from the project's service-account key.
    fcm: ['FCM_PROJECT_ID', 'FCM_CLIENT_EMAIL', 'FCM_PRIVATE_KEY'],
  },
  STORAGE_PROVIDER: { s3: ['AWS_BUCKET', 'AWS_REGION'] },
};
@Injectable()
export class ExternalConfig {
  constructor(private readonly config: ConfigService) {
    for (const [key, providers] of Object.entries(requirements)) {
      const selected = this.get(key) || 'disabled';
      if (selected === 'disabled') continue;
      if (!providers[selected]) throw new Error(`${key} is unsupported`);
      for (const required of providers[selected]) {
        const value = this.get(required);
        if (!value || value.startsWith('replace-with-'))
          throw new Error(`${required} must be configured`);
      }
    }
    const production = this.get('NODE_ENV') === 'production';
    if (production && this.get('OTP_PROVIDER') === 'console')
      throw new Error('OTP_PROVIDER=console is not allowed in production');
    if (production && this.get('PAYMENT_API_BASE_URL'))
      throw new Error('PAYMENT_API_BASE_URL is not allowed in production');
    if (production && this.get('FCM_API_BASE_URL'))
      throw new Error('FCM_API_BASE_URL is not allowed in production');
    if (this.get('PUSH_PROVIDER') === 'fcm') {
      this.fcmApiBase();
      try {
        createPrivateKey(this.fcmPrivateKey());
      } catch {
        throw new Error('FCM_PRIVATE_KEY must be the service account key');
      }
    }
    if (this.get('OTP_PROVIDER') === 'android-gateway') {
      const gateway = new URL(this.smsGatewayUrl());
      // Basic credentials travel with every request; never in clear text.
      if (production && gateway.protocol !== 'https:')
        throw new Error('SMS_GATEWAY_URL must use https in production');
      this.otpGatewayConfirmSeconds();
      const sim = this.get('SMS_GATEWAY_SIM_NUMBER');
      if (sim && !['1', '2', '3'].includes(sim))
        throw new Error('SMS_GATEWAY_SIM_NUMBER must be 1, 2 or 3');
    }
    // The publishable key ships to customer devices; a secret key here would leak.
    const publishableKey = this.get('PAYMENT_PUBLISHABLE_KEY');
    if (publishableKey && !/^pk_(test|live)_[A-Za-z0-9]+$/.test(publishableKey))
      throw new Error(
        'PAYMENT_PUBLISHABLE_KEY must be a Stripe publishable key',
      );
    if (!!this.get('AWS_ACCESS_KEY') !== !!this.get('AWS_SECRET_KEY'))
      throw new Error('AWS credentials must be configured together');
    if (
      this.enabled('PAYMENT_PROVIDER') &&
      !['pkr', 'usd', 'eur', 'gbp'].includes(this.get('PAYMENT_CURRENCY'))
    )
      throw new Error(
        'PAYMENT_CURRENCY must be a supported two-decimal currency',
      );
  }
  /**
   * Points the Stripe SDK at a local stand-in (development and tests only),
   * e.g. PAYMENT_API_BASE_URL=http://localhost:12111.
   */
  stripeApiOverride():
    | { host: string; port: number; protocol: 'http' | 'https' }
    | Record<string, never> {
    const value = this.get('PAYMENT_API_BASE_URL');
    if (!value) return {};
    const url = new URL(value);
    if (!['localhost', '127.0.0.1'].includes(url.hostname))
      throw new Error('PAYMENT_API_BASE_URL must point at localhost');
    const protocol = url.protocol === 'https:' ? 'https' : 'http';
    return {
      host: url.hostname,
      port: Number(url.port || (protocol === 'https' ? 443 : 80)),
      protocol,
    };
  }
  /** Google's endpoints, or a localhost stand-in during development. */
  fcmApiBase(): string {
    const value = this.get('FCM_API_BASE_URL');
    if (!value) return 'https://fcm.googleapis.com';
    if (!['localhost', '127.0.0.1'].includes(new URL(value).hostname))
      throw new Error('FCM_API_BASE_URL must point at localhost');
    return value.replace(/\/+$/, '');
  }
  fcmTokenUrl(): string {
    return this.get('FCM_API_BASE_URL')
      ? `${this.fcmApiBase()}/token`
      : 'https://oauth2.googleapis.com/token';
  }
  /** Env files usually carry the PEM with literal \n sequences. */
  fcmPrivateKey(): string {
    return this.get('FCM_PRIVATE_KEY').replace(/\\n/g, '\n');
  }
  /** Cloud relay by default; a phone's local server URL also works. */
  smsGatewayUrl(): string {
    const value =
      this.get('SMS_GATEWAY_URL') || 'https://api.sms-gate.app/3rdparty/v1';
    if (!/^https?:\/\//.test(value))
      throw new Error('SMS_GATEWAY_URL must be an http(s) URL');
    return value.replace(/\/+$/, '');
  }
  /** How long an OTP request waits for the phone to confirm the SMS. */
  otpGatewayConfirmSeconds(): number {
    const value = this.get('SMS_GATEWAY_CONFIRM_SECONDS') || '8';
    const seconds = Number(value);
    if (!/^\d+$/.test(value) || seconds > 20)
      throw new Error('SMS_GATEWAY_CONFIRM_SECONDS must be 0 to 20');
    return seconds;
  }
  get(key: string): string {
    return this.config.get<string>(key)?.trim() || '';
  }
  enabled(key: string): boolean {
    return !!this.get(key) && this.get(key) !== 'disabled';
  }
}
