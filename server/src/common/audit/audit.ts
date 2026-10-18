import {
  CallHandler,
  ExecutionContext,
  Global,
  Injectable,
  Logger,
  Module,
  NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { APP_INTERCEPTOR, Reflector } from '@nestjs/core';
import type { Prisma } from '@prisma/client';
import { from, mergeMap, type Observable } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service';
import { RequestContextService } from '../http/request-context.service';
import type { AuthUser } from '../decorators/current-user.decorator';

type AuditRequest = {
  user?: AuthUser;
  params?: Record<string, string>;
  body?: unknown;
  method?: string;
  route?: { path?: string };
};

export type AuditSpec = {
  /** UPPER_SNAKE action, or derived from the request (e.g. the new status). */
  action: string | ((request: AuditRequest) => string);
  entityType: string;
};

export const AUDIT_KEY = 'airmax:audit';

/** Records an AuditLog row after the decorated handler succeeds. */
export const Audited = (action: AuditSpec['action'], entityType: string) =>
  SetMetadata(AUDIT_KEY, { action, entityType } satisfies AuditSpec);

/** Picks the action from the requested status, e.g. ACTIVE → CUSTOMER_ACTIVATED. */
export const byStatus =
  (map: Record<string, string>, fallback: string) =>
  (request: AuditRequest) => {
    const body = request.body as { status?: unknown } | undefined;
    return typeof body?.status === 'string'
      ? (map[body.status] ?? fallback)
      : fallback;
  };

const REDACTED_KEYS = /password|secret|token|cnic|otp|code|key/i;
const MAX_STRING = 200;

/** Request fields worth keeping in the trail, without credentials or identity numbers. */
export function auditChanges(body: unknown): Prisma.InputJsonObject {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return {};
  const changes: Record<string, Prisma.InputJsonValue | null> = {};
  for (const [key, value] of Object.entries(body)) {
    if (REDACTED_KEYS.test(key)) {
      changes[key] = '[redacted]';
    } else if (typeof value === 'string') {
      changes[key] =
        value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
    } else if (
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      value === null
    ) {
      changes[key] = value;
    }
  }
  return changes;
}

function entityIdFrom(request: AuditRequest, result: unknown): string | null {
  if (request.params?.id) return request.params.id;
  const record = result as { id?: unknown; data?: { id?: unknown } } | null;
  const id = record?.id ?? record?.data?.id;
  return typeof id === 'string' ? id : null;
}

/**
 * The mutation has already committed when this runs; a failed audit write is
 * logged as an error rather than turning a completed change into a failure.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Audit');

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const spec = this.reflector.get<AuditSpec | undefined>(
      AUDIT_KEY,
      context.getHandler(),
    );
    if (!spec) return next.handle();
    const request = context.switchToHttp().getRequest<AuditRequest>();
    return next
      .handle()
      .pipe(
        mergeMap(result =>
          from(this.record(spec, request, result).then(() => result)),
        ),
      );
  }

  async record(spec: AuditSpec, request: AuditRequest, result: unknown) {
    const action =
      typeof spec.action === 'function' ? spec.action(request) : spec.action;
    const entityId = entityIdFrom(request, result);
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: request.user?.sub,
          action,
          entityType: spec.entityType,
          entityId: entityId ?? 'unknown',
          requestId: this.requestContext.getRequestId(),
          metadata: {
            route:
              `${request.method ?? ''} ${request.route?.path ?? ''}`.trim(),
            changes: auditChanges(request.body),
          },
        },
      });
    } catch (error) {
      this.logger.error(
        JSON.stringify({
          event: 'audit.write_failed',
          action,
          entityType: spec.entityType,
          entityId,
          error: error instanceof Error ? error.name : 'UnknownError',
        }),
      );
    }
  }
}

@Global()
@Module({
  providers: [{ provide: APP_INTERCEPTOR, useClass: AuditInterceptor }],
})
export class AuditModule {}
