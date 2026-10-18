import type {
  AdminAuditEvent,
  AuditAction,
  AuditEntityType,
  AuditEventDto,
  AuditMetadata,
  AuditMetadataValue,
  ServerAuditEventDto,
} from './audit.models';

export function mapAuditEvent(dto: AuditEventDto): AdminAuditEvent {
  return { ...dto, metadata: { ...dto.metadata } };
}

export function mapAuditEvents(dtos: AuditEventDto[]): AdminAuditEvent[] {
  return dtos.map(mapAuditEvent);
}

function isMetadataValue(value: unknown): value is AuditMetadataValue {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

// The server keeps recorded request fields under metadata.changes.
function flattenMetadata(metadata: unknown): AuditMetadata {
  if (!metadata || typeof metadata !== 'object') return {};
  const record = metadata as Record<string, unknown>;
  const result: AuditMetadata = {};
  const source =
    record.changes && typeof record.changes === 'object'
      ? { ...record, ...(record.changes as Record<string, unknown>) }
      : record;
  for (const [key, value] of Object.entries(source)) {
    if (key !== 'changes' && isMetadataValue(value)) result[key] = value;
  }
  return result;
}

export function mapServerAuditEvent(dto: ServerAuditEventDto): AdminAuditEvent {
  return {
    id: dto.id,
    actorId: dto.actorId ?? 'system',
    actorName: dto.actor?.name ?? 'System',
    action: dto.action as AuditAction,
    entityType: dto.entityType as AuditEntityType,
    entityId: dto.entityId,
    timestamp: dto.createdAt,
    metadata: flattenMetadata(dto.metadata),
  };
}

export function mapServerAuditEvents(
  dtos: ServerAuditEventDto[],
): AdminAuditEvent[] {
  return dtos.map(mapServerAuditEvent);
}
