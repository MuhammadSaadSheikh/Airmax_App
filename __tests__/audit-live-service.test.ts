jest.mock('@/config/environment', () => ({
  environment: { useMockApi: false, name: 'development-live' },
}));

const mockApiRequest = jest.fn();
jest.mock('@/services/api/client', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  mockDelay: jest.fn(),
}));

import { createAuditService } from '@/services/api/audit.service';

const serverEvent = (overrides: Record<string, unknown> = {}) => ({
  id: 'audit-1',
  actorId: 'admin-1',
  actor: { name: 'Ops Admin', role: 'ADMIN' },
  action: 'CUSTOMER_SUSPENDED',
  entityType: 'CUSTOMER',
  entityId: 'customer-1',
  requestId: 'req-1',
  metadata: {
    route: 'PATCH /api/v1/customers/:id/status',
    changes: { status: 'SUSPENDED', nested: { ignored: true } },
  },
  createdAt: '2026-10-18T10:00:00.000Z',
  ...overrides,
});

describe('live admin audit service', () => {
  beforeEach(() => mockApiRequest.mockReset());

  it('maps server audit rows and sends only API-supported filters', async () => {
    mockApiRequest.mockResolvedValue([
      serverEvent(),
      serverEvent({ id: 'audit-2', actor: null, actorId: null, entityId: 'x' }),
    ]);
    const events = await createAuditService().getAuditEvents({
      entityType: 'CUSTOMER',
      search: 'ops',
    });

    const [path] = mockApiRequest.mock.calls[0] as [string];
    expect(path).toBe('/admin/audit?limit=100&entityType=CUSTOMER');
    expect(events).toEqual([
      {
        id: 'audit-1',
        actorId: 'admin-1',
        actorName: 'Ops Admin',
        action: 'CUSTOMER_SUSPENDED',
        entityType: 'CUSTOMER',
        entityId: 'customer-1',
        timestamp: '2026-10-18T10:00:00.000Z',
        metadata: {
          route: 'PATCH /api/v1/customers/:id/status',
          status: 'SUSPENDED',
        },
      },
    ]);
  });

  it('does not post audit events from the device in live mode', async () => {
    const created = await createAuditService().createAuditEvent({
      actorId: 'admin-1',
      actorName: 'Ops Admin',
      action: 'PACKAGE_UPDATED',
      entityType: 'PACKAGE',
      entityId: 'package-1',
      metadata: {},
    });
    expect(created).toBeNull();
    expect(mockApiRequest).not.toHaveBeenCalled();
  });

  it('reads recent activity and entity history from the server', async () => {
    mockApiRequest.mockResolvedValue([serverEvent()]);
    await createAuditService().getRecentActivity();
    await createAuditService().getEntityHistory('INVOICE', 'inv/1');
    expect(mockApiRequest.mock.calls.map(call => call[0])).toEqual([
      '/admin/audit/recent',
      '/admin/audit/entity/INVOICE/inv%2F1',
    ]);
  });
});
