/**
 * Opt-in end-to-end run of the mobile admin services against a local API.
 * Needs the server running on localhost:4000 with a bootstrapped admin:
 *
 *   AIRMAX_LIVE_E2E=1 AIRMAX_ENV=development-live \
 *   AIRMAX_E2E_ADMIN_PHONE=... AIRMAX_E2E_ADMIN_PASSWORD=... \
 *     npx jest __tests__/e2e/liveAdminFlow.e2e.test.ts
 *
 * It creates real rows (a package, a customer, invoices), so run it only
 * against a disposable development database.
 */
import { apiRequest } from '@/services/api/client';
import { adminBillingService } from '@/services/api/billing.service';
import { customersService } from '@/services/api/customers.service';
import { packagesService } from '@/services/api/packages.service';
import { subscriptionsService } from '@/services/api/subscriptions.service';
import type { AuthSession } from '@/services/api/auth.models';
import { establishSession } from '@/services/auth/sessionManager';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only' },
  SECURITY_LEVEL: { SECURE_SOFTWARE: 'secure-software' },
  STORAGE_TYPE: { AES_GCM_NO_AUTH: 'aes-gcm' },
  setGenericPassword: jest.fn(() => Promise.resolve(true)),
  getGenericPassword: jest.fn(() => Promise.resolve(false)),
  resetGenericPassword: jest.fn(() => Promise.resolve(true)),
}));

const enabled = process.env.AIRMAX_LIVE_E2E === '1';
const describeLive = enabled ? describe : describe.skip;

function adminCredentials() {
  return {
    identifier: process.env.AIRMAX_E2E_ADMIN_PHONE ?? '',
    password: process.env.AIRMAX_E2E_ADMIN_PASSWORD ?? '',
  };
}

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString();

async function createInvoice(customerId: string, subscriptionId: string) {
  const invoice = await apiRequest<{ id: string }>('/invoices', {
    method: 'POST',
    body: JSON.stringify({
      invoiceNumber: `INV-E2E-${Date.now().toString(36).toUpperCase()}`,
      customerId,
      subscriptionId,
      amount: 3000,
      billingStart: day(0),
      billingEnd: day(30),
      dueDate: day(7),
    }),
  });
  await apiRequest(`/invoices/${invoice.id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'PENDING' }),
  });
  return invoice.id;
}

describeLive('mobile admin against the live API', () => {
  jest.setTimeout(60_000);
  const suffix = Date.now().toString().slice(-7);
  let packageId = '';
  let secondPackageId = '';
  let customerId = '';
  let subscriptionId = '';

  beforeAll(async () => {
    const response = await apiRequest<{
      accessToken: string;
      refreshToken: string;
      user: AuthSession['user'];
    }>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify(adminCredentials()) },
      { authenticate: false },
    );
    await establishSession({
      ...response,
      user: { ...response.user, status: 'active' },
    } as AuthSession);
  });

  it('creates, edits and lists packages', async () => {
    const created = await packagesService.create({
      name: `E2E Fiber ${suffix}`,
      speedMbps: 50,
      price: 3000,
      durationDays: 30,
      description: 'End-to-end package',
      features: ['Fiber', 'Unlimited'],
    });
    packageId = created.id;
    expect(created).toMatchObject({ status: 'active', durationDays: 30 });

    const updated = await packagesService.update({
      packageId,
      name: created.name,
      speedMbps: 60,
      price: 3200,
      durationDays: 30,
      description: created.description,
      features: created.features,
    });
    expect(updated).toMatchObject({ speedMbps: 60, price: 3200 });

    secondPackageId = (
      await packagesService.create({
        name: `E2E Fiber Plus ${suffix}`,
        speedMbps: 100,
        price: 4500,
        durationDays: 90,
        description: null,
        features: [],
      })
    ).id;
    const listed = await packagesService.list();
    expect(listed.map(item => item.id)).toEqual(
      expect.arrayContaining([packageId, secondPackageId]),
    );
    expect((await packagesService.getById(secondPackageId)).durationDays).toBe(
      90,
    );
  });

  it('onboards, finds and edits a customer', async () => {
    const created = await customersService.createCustomer({
      name: `E2E Customer ${suffix}`,
      phone: `+92300${suffix}`,
      email: null,
      address: 'House 1, DHA Phase 5',
      cnic: null,
      connectionId: null,
    });
    customerId = created.id;
    expect(created).toMatchObject({
      status: 'active',
      latestSubscription: null,
    });

    const found = await customersService.list({ search: suffix });
    expect(found.map(item => item.id)).toContain(customerId);

    const edited = await customersService.updateCustomerInformation({
      customerId,
      name: created.name,
      phone: created.phone,
      email: `e2e${suffix}@airmax.test`,
      address: 'House 2, DHA Phase 6',
      cnic: null,
    });
    expect(edited).toMatchObject({
      email: `e2e${suffix}@airmax.test`,
      address: 'House 2, DHA Phase 6',
    });
    const options = await customersService.listPackageOptions();
    expect(options.map(item => item.id)).toContain(packageId);
  });

  it('assigns a package and activates it on payment', async () => {
    const assigned = await customersService.changePackage({
      customerId,
      packageId,
    });
    expect(assigned.latestSubscription).toMatchObject({ status: 'pending' });
    subscriptionId = assigned.latestSubscription!.id;

    const invoiceId = await createInvoice(customerId, subscriptionId);
    const invoices = await adminBillingService.getInvoices();
    expect(invoices.find(item => item.id === invoiceId)).toMatchObject({
      status: 'pending',
      amount: 3000,
    });
    expect(
      (await adminBillingService.getCustomerInvoices(customerId)).map(
        item => item.id,
      ),
    ).toContain(invoiceId);

    const payment = await adminBillingService.recordPayment({
      invoiceId,
      amount: 3000,
      method: 'cash',
    });
    expect(payment).toMatchObject({ status: 'successful', method: 'cash' });
    expect(await adminBillingService.getPaymentById(payment.id)).toMatchObject({
      id: payment.id,
      invoiceId,
    });

    const paid = await adminBillingService.getInvoiceById(invoiceId);
    expect(paid.status).toBe('paid');
    expect(paid.payments.map(item => item.id)).toContain(payment.id);
    expect(
      (await subscriptionsService.getSubscriptionById(subscriptionId)).status,
    ).toBe('active');
    expect(
      (await adminBillingService.getPayments()).map(item => item.id),
    ).toContain(payment.id);
    expect(
      (await adminBillingService.getBillingSummary()).collectedPayments,
    ).toBeGreaterThanOrEqual(3000);
  });

  it('suspends and restores service', async () => {
    expect(
      (await subscriptionsService.suspendSubscription(subscriptionId)).status,
    ).toBe('suspended');
    expect(
      (await subscriptionsService.activateSubscription(subscriptionId)).status,
    ).toBe('active');

    const suspended = await customersService.suspendCustomer({
      customerId,
      reason: 'non-payment',
    });
    expect(suspended).toMatchObject({
      status: 'suspended',
      latestSubscription: { status: 'suspended' },
    });
    const active = await customersService.activateCustomer(customerId);
    expect(active).toMatchObject({
      status: 'active',
      latestSubscription: { status: 'active' },
    });
  });

  it('changes package, marks and cancels invoices, cancels service', async () => {
    const changed = await subscriptionsService.changeSubscriptionPackage({
      subscriptionId,
      packageId: secondPackageId,
    });
    expect(changed.package.id).toBe(secondPackageId);
    expect(
      (await subscriptionsService.listSubscriptions()).map(item => item.id),
    ).toContain(subscriptionId);
    expect(
      (await subscriptionsService.getCustomerSubscriptions(customerId))[0]
        ?.customer.id,
    ).toBe(customerId);

    const toPay = await createInvoice(customerId, subscriptionId);
    expect((await adminBillingService.markInvoicePaid(toPay)).status).toBe(
      'paid',
    );
    const toCancel = await createInvoice(customerId, subscriptionId);
    expect((await adminBillingService.cancelInvoice(toCancel)).status).toBe(
      'cancelled',
    );

    expect((await packagesService.deactivate(packageId)).status).toBe(
      'inactive',
    );
    expect((await packagesService.activate(packageId)).status).toBe('active');

    expect(
      (await subscriptionsService.cancelSubscription(subscriptionId)).status,
    ).toBe('cancelled');
  });
});
