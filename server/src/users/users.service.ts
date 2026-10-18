import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { RequestContextService } from '../common/http/request-context.service';
import { UserStatusService } from '../common/security/user-status.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  UserDetailResponseDto,
  userDetailSelect,
} from './dto/user-response.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly userStatus: UserStatusService,
  ) {}

  list(search?: string) {
    return this.prisma.user.findMany({
      where: search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : undefined,
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
      },
      take: 100,
      orderBy: { createdAt: 'desc' },
    });
  }

  async profile(id: string): Promise<UserDetailResponseDto> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id },
      select: userDetailSelect,
    });
    return new UserDetailResponseDto(user);
  }

  async changeStatus(
    id: string,
    status: UserStatus,
    reason: string | undefined,
    actor: AuthUser,
  ): Promise<UserDetailResponseDto> {
    // An administrator locking their own account out cannot be undone via the API.
    if (id === actor.sub) {
      throw new ForbiddenException(
        'Administrators cannot change their own status',
      );
    }
    const requestId = this.requestContext.getRequestId();
    const user = await this.prisma.$transaction(async transaction => {
      const current = await transaction.user.findUnique({
        where: { id },
        select: { status: true },
      });
      if (!current) throw new NotFoundException('User not found');
      if (current.status === status) {
        return transaction.user.findUniqueOrThrow({
          where: { id },
          select: userDetailSelect,
        });
      }
      const updated = await transaction.user.update({
        where: { id },
        data: { status },
        select: userDetailSelect,
      });
      // Access tokens expire within minutes; refresh tokens must stop working now.
      if (status !== UserStatus.ACTIVE) {
        await transaction.refreshToken.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await transaction.auditLog.create({
        data: {
          actorId: actor.sub,
          action: 'user.status_changed',
          entityType: 'User',
          entityId: id,
          requestId,
          metadata: {
            previousStatus: current.status,
            currentStatus: status,
            ...(reason ? { reason } : {}),
          },
        },
      });
      return updated;
    });
    await this.userStatus.invalidate(id);
    return new UserDetailResponseDto(user);
  }
}
