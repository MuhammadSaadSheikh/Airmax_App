import { environment } from '@/config/environment';
import { apiRequest, mockDelay } from './client';
import {
  mapAuditEvent,
  mapAuditEvents,
  mapServerAuditEvents,
} from './audit.mapper';
import type {
  AdminAuditEvent,
  AuditEntityType,
  AuditFilters,
  CreateAuditEventInput,
  ServerAuditEventDto,
} from './audit.models';
import {
  mockAuditRepository,
  type AuditRepository,
} from './audit.mock.repository';

// Filters the API applies; search and date range are applied on the device.
const SERVER_FILTERS = ['actorId', 'action', 'entityType', 'entityId'] as const;

function matchesLocalFilters(event: AdminAuditEvent, filters: AuditFilters) {
  const time = Date.parse(event.timestamp);
  if (filters.from && time < Date.parse(filters.from)) return false;
  if (filters.to && time > Date.parse(filters.to)) return false;
  const search = filters.search?.trim().toLowerCase();
  if (!search) return true;
  return [event.actorName, event.action, event.entityType, event.entityId]
    .join(' ')
    .toLowerCase()
    .includes(search);
}

export function createAuditService(
  repository: AuditRepository = mockAuditRepository,
) {
  return {
    async getAuditEvents(
      filters: AuditFilters = {},
    ): Promise<AdminAuditEvent[]> {
      if (environment.useMockApi) {
        await mockDelay();
        return mapAuditEvents(repository.list(filters));
      }
      const query = new URLSearchParams({ limit: '100' });
      for (const key of SERVER_FILTERS) {
        const value = filters[key];
        if (value) query.set(key, value);
      }
      const events = mapServerAuditEvents(
        await apiRequest<ServerAuditEventDto[]>(`/admin/audit?${query}`),
      );
      return events.filter(event => matchesLocalFilters(event, filters));
    },
    async getEntityHistory(
      entityType: AuditEntityType,
      id: string,
    ): Promise<AdminAuditEvent[]> {
      if (environment.useMockApi) {
        await mockDelay();
        return mapAuditEvents(repository.entityHistory(entityType, id));
      }
      return mapServerAuditEvents(
        await apiRequest<ServerAuditEventDto[]>(
          `/admin/audit/entity/${entityType}/${encodeURIComponent(id)}`,
        ),
      );
    },
    /**
     * Mock mode keeps a local trail. Live mode records nothing from the device:
     * the API writes the audit row for every privileged change it performs.
     */
    async createAuditEvent(
      event: CreateAuditEventInput,
    ): Promise<AdminAuditEvent | null> {
      if (environment.useMockApi) {
        await mockDelay();
        return mapAuditEvent(repository.create(event));
      }
      return null;
    },
    async getRecentActivity(): Promise<AdminAuditEvent[]> {
      if (environment.useMockApi) {
        await mockDelay();
        return mapAuditEvents(repository.recent());
      }
      return mapServerAuditEvents(
        await apiRequest<ServerAuditEventDto[]>('/admin/audit/recent'),
      );
    },
  };
}

export const auditService = createAuditService();
