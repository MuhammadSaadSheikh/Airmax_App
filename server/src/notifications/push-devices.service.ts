import { Injectable } from '@nestjs/common';
import { PushPlatform } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { RegisterPushDeviceDto } from './dto/push-device.dto';

/** Old installs are dropped beyond this, newest kept. */
export const MAX_DEVICES_PER_USER = 10;

@Injectable()
export class PushDevicesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Upserts by token, so a shared phone only notifies whoever signed in on it
   * last, and a reinstall or token refresh never leaves a duplicate behind.
   */
  async register(userId: string, dto: RegisterPushDeviceDto) {
    const platform =
      dto.platform === 'ios' ? PushPlatform.IOS : PushPlatform.ANDROID;
    await this.prisma.$transaction(async tx => {
      await tx.pushDevice.upsert({
        where: { token: dto.token },
        create: { userId, token: dto.token, platform },
        update: { userId, platform },
      });
      const stale = await tx.pushDevice.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        skip: MAX_DEVICES_PER_USER,
        select: { id: true },
      });
      if (stale.length)
        await tx.pushDevice.deleteMany({
          where: { id: { in: stale.map(device => device.id) } },
        });
    });
  }

  /** Scoped by owner: nobody can silence another user's device. */
  async unregister(userId: string, token: string) {
    await this.prisma.pushDevice.deleteMany({ where: { userId, token } });
  }
}
