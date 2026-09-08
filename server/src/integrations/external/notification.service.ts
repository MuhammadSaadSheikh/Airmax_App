import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ExternalConfig } from './external.config';
import { PUSH_PROVIDER, type PushProvider } from './providers';
import { sendHttp, unavailable } from './provider-http';
@Injectable()
export class OneSignalPushProvider implements PushProvider {
  constructor(private readonly config: ExternalConfig) {}
  async send(userId: string, title: string, message: string, eventId: string) {
    if (!this.config.enabled('PUSH_PROVIDER')) unavailable();
    await sendHttp('onesignal', 'https://api.onesignal.com/notifications', {
      method: 'POST',
      headers: {
        Authorization: `Key ${this.config.get('PUSH_API_KEY')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        app_id: this.config.get('ONESIGNAL_APP_ID'),
        include_aliases: { external_id: [userId] },
        target_channel: 'push',
        headings: { en: title },
        contents: { en: message },
        idempotency_key: eventId,
      }),
    });
  }
}
export interface NotificationEvent {
  id: string;
  userId: string;
  kind: 'billing' | 'complaint' | 'service';
  title: string;
  message: string;
}
/** Stable event consumer entry point for application services and future Kafka consumers. */
@Injectable()
export class ExternalNotificationService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PUSH_PROVIDER) private readonly push: PushProvider,
  ) {}
  async publish(event: NotificationEvent) {
    if (
      !/^[a-f0-9-]{36}$/i.test(event.id) ||
      !event.title ||
      event.title.length > 150 ||
      !event.message ||
      event.message.length > 2000 ||
      !['billing', 'complaint', 'service'].includes(event.kind)
    )
      throw new BadRequestException('Invalid notification event');
    const stored = await this.prisma.notification.upsert({
      where: { id: event.id },
      create: {
        id: event.id,
        userId: event.userId,
        title: event.title,
        message: event.message,
        data: { kind: event.kind },
      },
      update: {},
    });
    if (
      stored.userId !== event.userId ||
      stored.title !== event.title ||
      stored.message !== event.message
    )
      throw new BadRequestException('Notification event identity conflict');
    await this.push.send(
      stored.userId,
      stored.title,
      stored.message,
      stored.id,
    );
    return { id: stored.id };
  }
}
