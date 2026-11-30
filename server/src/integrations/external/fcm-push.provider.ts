import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createSign } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { ExternalConfig } from './external.config';
import type { PushProvider } from './providers';
import { unavailable } from './provider-http';

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
type Delivery = 'sent' | 'dead' | 'failed';

const base64url = (value: string | Buffer) =>
  Buffer.from(value).toString('base64url');

/**
 * Firebase Cloud Messaging over the HTTP v1 API. Authenticates as the
 * Firebase service account (a signed JWT exchanged for a one-hour access
 * token), sends to every device the user signed in on, and forgets tokens
 * FCM reports as gone so they are not retried forever.
 */
@Injectable()
export class FcmPushProvider implements PushProvider {
  private readonly logger = new Logger('FcmPush');
  private access?: Promise<{ token: string; expiresAt: number }>;

  constructor(
    private readonly config: ExternalConfig,
    private readonly prisma: PrismaService,
  ) {}

  async send(
    userId: string,
    title: string,
    message: string,
    eventId: string,
    data: Record<string, string> = {},
  ): Promise<void> {
    if (this.config.get('PUSH_PROVIDER') !== 'fcm') unavailable();
    const devices = await this.prisma.pushDevice.findMany({
      where: { userId },
      select: { token: true },
    });
    if (!devices.length) return;

    const accessToken = await this.accessToken();
    const results = await Promise.all(
      devices.map(device =>
        this.deliver(accessToken, device.token, title, message, {
          ...data,
          notificationId: eventId,
        }),
      ),
    );
    const dead = devices
      .filter((_, index) => results[index] === 'dead')
      .map(device => device.token);
    if (dead.length)
      await this.prisma.pushDevice.deleteMany({
        where: { token: { in: dead } },
      });
    if (results.includes('failed') && !results.includes('sent'))
      throw new ServiceUnavailableException('Push delivery failed');
  }

  private async deliver(
    accessToken: string,
    token: string,
    title: string,
    body: string,
    data: Record<string, string>,
  ): Promise<Delivery> {
    let response: Response;
    try {
      response = await fetch(
        `${this.config.fcmApiBase()}/v1/projects/${encodeURIComponent(this.config.get('FCM_PROJECT_ID'))}/messages:send`,
        {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token,
              notification: { title, body },
              data,
              android: { priority: 'HIGH' },
              apns: {
                headers: { 'apns-collapse-id': data.notificationId },
                payload: { aps: { sound: 'default' } },
              },
            },
          }),
        },
      );
    } catch {
      return this.report('failed', 0);
    }
    const status = response.status;
    const text = await response.text().catch(() => '');
    if (response.ok) return 'sent';
    if (status === 401) this.access = undefined;
    // 404 UNREGISTERED: app uninstalled or token rotated. 403 SENDER_ID_MISMATCH:
    // the token belongs to another Firebase project. Neither will ever work.
    const gone =
      status === 404 ||
      /UNREGISTERED|SENDER_ID_MISMATCH/.test(text) ||
      (status === 400 && /registration token/i.test(text));
    return this.report(gone ? 'dead' : 'failed', status);
  }

  private report(outcome: Delivery, status: number): Delivery {
    if (outcome === 'failed')
      this.logger.warn(JSON.stringify({ event: 'push.failed', status }));
    return outcome;
  }

  private async accessToken(): Promise<string> {
    const current = await this.access?.catch(() => undefined);
    if (current && current.expiresAt > Date.now() + 60_000)
      return current.token;
    this.access = this.exchange();
    try {
      return (await this.access).token;
    } catch {
      this.access = undefined;
      throw new ServiceUnavailableException('Push delivery failed');
    }
  }

  private async exchange() {
    const tokenUrl = this.config.fcmTokenUrl();
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64url(
      JSON.stringify({
        iss: this.config.get('FCM_CLIENT_EMAIL'),
        scope: SCOPE,
        aud: tokenUrl,
        iat: now,
        exp: now + 3600,
      }),
    )}`;
    const signature = createSign('RSA-SHA256')
      .update(unsigned)
      .sign(this.config.fcmPrivateKey());
    const response = await fetch(tokenUrl, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${base64url(signature)}`,
      }).toString(),
    });
    if (!response.ok) {
      await response.body?.cancel();
      this.logger.warn(
        JSON.stringify({ event: 'push.auth_failed', status: response.status }),
      );
      throw new Error('FCM authentication failed');
    }
    const body = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!body.access_token) throw new Error('FCM authentication failed');
    return {
      token: body.access_token,
      expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
    };
  }
}
