import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ExternalConfig } from '../integrations/external/external.config';
import {
  PUSH_PROVIDER,
  type PushProvider,
} from '../integrations/external/providers';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsGateway } from './notifications.gateway';

export type NotificationKind = 'billing' | 'complaint' | 'service';

export type CustomerNotice = {
  kind: NotificationKind;
  title: string;
  message: string;
  data?: Prisma.InputJsonObject;
};

/** FCM data payloads carry strings only; nested values stay in the app list. */
function stringValues(data?: Prisma.InputJsonObject): Record<string, string> {
  return Object.fromEntries(
    Object.entries(data ?? {}).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
}

/**
 * Stores the in-app notification, then pushes it to open sockets and, when a
 * push provider is configured, to the device. Delivery is best effort: the
 * stored row is the source of truth the app lists from.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: NotificationsGateway,
    private readonly config: ExternalConfig,
    @Inject(PUSH_PROVIDER) private readonly push: PushProvider,
  ) {}

  async notifyUser(userId: string, notice: CustomerNotice) {
    const stored = await this.prisma.notification.create({
      data: {
        userId,
        title: notice.title.slice(0, 150),
        message: notice.message.slice(0, 2000),
        data: { kind: notice.kind, ...(notice.data ?? {}) },
      },
    });
    try {
      this.gateway.sendToUser(userId, 'notification', stored);
    } catch {
      this.warn('socket', notice.kind);
    }
    if (this.config.enabled('PUSH_PROVIDER')) {
      await this.push
        .send(userId, stored.title, stored.message, stored.id, {
          kind: notice.kind,
          ...stringValues(notice.data),
        })
        .catch(() => this.warn('push', notice.kind));
    }
    return stored;
  }

  async notifyCustomer(customerId: string, notice: CustomerNotice) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { userId: true },
    });
    if (!customer) return null;
    return this.notifyUser(customer.userId, notice);
  }

  /** For callers that must not fail after their own change has committed. */
  async notifyCustomerSafely(customerId: string, notice: CustomerNotice) {
    try {
      return await this.notifyCustomer(customerId, notice);
    } catch {
      this.warn('store', notice.kind);
      return null;
    }
  }

  private warn(channel: string, kind: NotificationKind) {
    this.logger.warn(
      JSON.stringify({ event: 'notification.delivery_failed', channel, kind }),
    );
  }
}
