import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  type OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Role, UserStatus } from '@prisma/client';
import type { Server, Socket } from 'socket.io';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { UserStatusService } from '../common/security/user-status.service';
import {
  loadSecurityConfig,
  type SecurityConfig,
} from '../config/security.config';

/**
 * Clients connect with `auth: { token: <access token> }`. Each socket joins
 * only its own `user:{id}` room, and administrators also join `admin`;
 * unauthenticated or inactive accounts are disconnected immediately.
 */
@WebSocketGateway({ namespace: '/events', cors: { origin: false } })
export class NotificationsGateway implements OnGatewayConnection {
  @WebSocketServer() server!: Server;
  private readonly logger = new Logger(NotificationsGateway.name);
  private readonly security: SecurityConfig;

  constructor(
    private readonly jwt: JwtService,
    config: ConfigService,
    private readonly userStatus: UserStatusService,
  ) {
    this.security = loadSecurityConfig(config);
  }

  async handleConnection(client: Socket): Promise<void> {
    const identity = await this.authenticate(client);
    if (!identity) {
      client.disconnect(true);
      return;
    }
    await client.join(`user:${identity.sub}`);
    if (identity.role === Role.ADMIN) await client.join('admin');
  }

  sendToUser(userId: string, event: string, payload: unknown) {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  sendToAdmins(event: string, payload: unknown) {
    this.server?.to('admin').emit(event, payload);
  }

  private async authenticate(
    client: Pick<Socket, 'handshake'>,
  ): Promise<{ sub: string; role: Role } | null> {
    const fromAuth = (client.handshake.auth as { token?: unknown } | undefined)
      ?.token;
    const header = client.handshake.headers?.authorization;
    const token =
      typeof fromAuth === 'string'
        ? fromAuth
        : typeof header === 'string'
          ? header.replace(/^Bearer\s+/i, '')
          : undefined;
    if (!token) return null;
    try {
      const payload = await this.jwt.verifyAsync<AuthUser>(token, {
        secret: this.security.accessTokenSecret,
        issuer: this.security.jwtIssuer,
        audience: this.security.jwtAudience,
        algorithms: ['HS256'],
      });
      if (payload.tokenType !== 'access' || !payload.sub) return null;
      const state = await this.userStatus.get(payload.sub);
      if (!state || state.status !== UserStatus.ACTIVE) return null;
      return { sub: payload.sub, role: state.role };
    } catch {
      this.logger.debug(JSON.stringify({ event: 'socket.auth_rejected' }));
      return null;
    }
  }
}
