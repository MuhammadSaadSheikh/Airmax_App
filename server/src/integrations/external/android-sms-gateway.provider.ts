import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ExternalConfig } from './external.config';
import { requestJson, unavailable } from './provider-http';

/** sent: the phone handed it to the radio; unconfirmed: still queued. */
export type GatewayOutcome = 'sent' | 'failed' | 'unconfirmed';

const SENT = new Set(['Processed', 'Sent', 'Delivered']);
const FAILED = new Set(['Failed', 'Cancelled', 'Cancelling']);
// Matches the OTP lifetime, so a phone that comes back online late never
// sends a code that has already expired.
const OTP_TTL_SECONDS = 300;
const POLL_MS = 1000;

type GatewayMessage = { id?: unknown; state?: unknown };

/**
 * Sends OTPs from the office's own SIM through an Android phone running
 * SMS Gateway for Android (sms-gate.app). The gateway only queues a message,
 * so the state is polled for a few seconds to learn whether the phone sent it.
 */
@Injectable()
export class AndroidGatewaySmsProvider {
  private readonly logger = new Logger('AndroidSmsGateway');
  constructor(private readonly config: ExternalConfig) {}

  async sendOtp(to: string, text: string): Promise<GatewayOutcome> {
    if (this.config.get('OTP_PROVIDER') !== 'android-gateway') unavailable();
    if (!/^\+[1-9]\d{7,14}$/.test(to))
      throw new BadRequestException('An E.164 phone number is required');

    const simNumber = Number(this.config.get('SMS_GATEWAY_SIM_NUMBER'));
    let message: GatewayMessage;
    try {
      message = await requestJson<GatewayMessage>(
        'android-gateway',
        this.url('/messages'),
        {
          method: 'POST',
          headers: this.headers(),
          body: JSON.stringify({
            textMessage: { text },
            phoneNumbers: [to],
            ttl: OTP_TTL_SECONDS,
            priority: 100,
            withDeliveryReport: true,
            ...(simNumber ? { simNumber } : {}),
          }),
        },
      );
    } catch {
      return this.report('failed', 'rejected');
    }

    const id = typeof message.id === 'string' ? message.id : '';
    let state = String(message.state ?? '');
    const deadline = Date.now() + this.config.otpGatewayConfirmSeconds() * 1000;
    while (id && !SENT.has(state) && !FAILED.has(state)) {
      if (Date.now() >= deadline) break;
      await this.pause(POLL_MS);
      try {
        const current = await requestJson<GatewayMessage>(
          'android-gateway',
          this.url(`/messages/${encodeURIComponent(id)}`),
          { headers: this.headers() },
        );
        state = String(current.state ?? '');
      } catch {
        break;
      }
    }
    if (SENT.has(state)) return 'sent';
    return this.report(FAILED.has(state) ? 'failed' : 'unconfirmed', state);
  }

  /** Overridden in tests so polling does not wait in real time. */
  pause(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private report(outcome: GatewayOutcome, state: string): GatewayOutcome {
    // The recipient is never logged; the state is enough to diagnose the phone.
    this.logger.warn(
      JSON.stringify({ event: 'otp.sms_not_sent', outcome, state }),
    );
    return outcome;
  }

  private url(path: string) {
    return `${this.config.smsGatewayUrl()}${path}`;
  }

  private headers() {
    const credentials = Buffer.from(
      `${this.config.get('SMS_GATEWAY_USERNAME')}:${this.config.get('SMS_GATEWAY_PASSWORD')}`,
    ).toString('base64');
    return {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/json',
    };
  }
}
