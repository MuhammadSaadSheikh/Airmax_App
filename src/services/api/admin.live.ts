import { apiRequest } from './client';
import { mapInvoice, mapPayment } from './billing.mapper';
import type {
  AdminBillingSummary,
  AdminInvoice,
  AdminPayment,
  ApiInvoiceStatus,
  ApiPaymentMethod,
  ApiPaymentStatus,
  InvoiceDto,
  PaymentDto,
  PaymentMethod,
  PaymentStatus,
} from './billing.models';
import { mapCustomerDetail, mapCustomerListItem } from './customers.mapper';
import type {
  AdminCustomerDetail,
  AdminCustomerListItem,
  ApiCustomerStatus,
  CustomerSubscriptionDto,
} from './customers.models';
import { mapPackage } from './packages.mapper';
import type { AdminPackage, CreatePackageInput } from './packages.models';
import { mapSubscription } from './subscriptions.mapper';
import type {
  AdminSubscription,
  ApiSubscriptionStatus,
  SubscriptionPackageDto,
} from './subscriptions.models';

// Admin screens show one page; the API caps a page at 100 rows.
// Lists follow the API's cursor pages; the cap keeps a phone from pulling an
// unbounded table (searching customers goes to the server instead).
export const LIST_PAGE_SIZE = 100;
export const LIST_MAX_ROWS = 2000;

export async function fetchAllPages<T>(path: string): Promise<T[]> {
  const rows: T[] = [];
  let cursor: string | null | undefined;
  do {
    let next: string | null | undefined = null;
    const separator = path.includes('?') ? '&' : '?';
    const page = await apiRequest<T[]>(
      `${path}${separator}limit=${LIST_PAGE_SIZE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      {},
      {
        onResponseMeta: meta => {
          next = meta.nextCursor;
        },
      },
    );
    rows.push(...page);
    cursor = next;
  } while (cursor && rows.length < LIST_MAX_ROWS);
  return rows;
}

type BillingPeriod = 'MONTHLY' | 'QUARTERLY' | 'SEMI_ANNUAL' | 'ANNUAL';

const PERIOD_DAYS: Record<BillingPeriod, number> = {
  MONTHLY: 30,
  QUARTERLY: 90,
  SEMI_ANNUAL: 180,
  ANNUAL: 365,
};

type ServerPackage = {
  id: string;
  name: string;
  description: string | null;
  speedMbps: number;
  price: string;
  billingPeriod: BillingPeriod;
  features: string[];
  status: 'ACTIVE' | 'INACTIVE';
  subscriberCount?: number;
  createdAt: string;
  updatedAt: string;
};

type ServerCustomer = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
  serviceAddress: string | null;
  cnic?: string | null;
  connectionId: string | null;
  installationDate: string | null;
  createdAt: string;
  updatedAt: string;
};

type ServerSubscription = {
  id: string;
  customerId: string;
  packageId: string;
  status: ApiSubscriptionStatus;
  startsAt: string;
  endsAt: string | null;
  pppoeUsername?: string | null;
  package: ServerPackage;
  history: {
    id: string;
    type: string;
    currentStatus: ApiSubscriptionStatus | null;
    previousStatus: ApiSubscriptionStatus | null;
    currentPackageId: string | null;
    packageName: string | null;
    occurredAt: string;
  }[];
  createdAt: string;
  updatedAt: string;
};

type ServerInvoice = {
  id: string;
  invoiceNumber: string;
  customerId: string;
  subscriptionId: string;
  packageId?: string;
  amount: string;
  billingStart: string;
  billingEnd: string;
  dueDate: string;
  status: ApiInvoiceStatus;
  customerName: string;
  customerContact: string | null;
  connectionId?: string | null;
  packageName: string;
  packageSpeedMbps: number;
  paidAt: string | null;
  cancelledAt: string | null;
  events?: {
    id: string;
    type: string;
    metadata: { reason?: string } | null;
    occurredAt: string;
  }[];
  createdAt: string;
  updatedAt: string;
};

type ServerPayment = {
  id: string;
  invoiceId: string;
  invoiceNumber?: string;
  customerId: string;
  customer?: { name: string };
  amount: string;
  paymentMethod: string;
  status: 'SUCCESS' | 'FAILED' | 'PENDING' | 'REFUNDED';
  externalReference: string | null;
  needsRefund?: boolean;
  attempts?: { failureReason: string | null }[];
  processedAt: string | null;
  createdAt: string;
};

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

function periodFor(days: number): BillingPeriod {
  const entries = Object.entries(PERIOD_DAYS) as [BillingPeriod, number][];
  return entries.reduce((best, entry) =>
    Math.abs(entry[1] - days) < Math.abs(best[1] - days) ? entry : best,
  )[0];
}

function addDays(iso: string, days: number) {
  return new Date(Date.parse(iso) + days * 86_400_000).toISOString();
}

function packageDto(item: ServerPackage): SubscriptionPackageDto {
  return {
    id: item.id,
    name: item.name,
    speedMbps: item.speedMbps,
    price: item.price,
    durationDays: PERIOD_DAYS[item.billingPeriod],
    description: item.description,
    features: item.features,
    status: item.status,
  };
}

function toPackage(item: ServerPackage): AdminPackage {
  return mapPackage(
    {
      ...packageDto(item),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    },
    { packageId: item.id, subscriberCount: item.subscriberCount ?? 0 },
  );
}

function customerStatus(status: ServerCustomer['status']): ApiCustomerStatus {
  return status === 'INACTIVE' ? 'DISABLED' : status;
}

function customerListDto(customer: ServerCustomer) {
  return {
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    email: customer.email,
    role: 'CUSTOMER' as const,
    status: customerStatus(customer.status),
    address: customer.serviceAddress,
    connectionId: customer.connectionId,
    createdAt: customer.createdAt,
  };
}

function expiresAt(subscription: ServerSubscription) {
  return (
    subscription.endsAt ??
    addDays(
      subscription.startsAt,
      PERIOD_DAYS[subscription.package.billingPeriod],
    )
  );
}

function customerSubscriptionDto(
  subscription: ServerSubscription,
): CustomerSubscriptionDto {
  return {
    id: subscription.id,
    userId: subscription.customerId,
    packageId: subscription.packageId,
    status: subscription.status,
    startsAt: subscription.startsAt,
    expiresAt: expiresAt(subscription),
    pppoeUsername: subscription.pppoeUsername ?? null,
    createdAt: subscription.createdAt,
    updatedAt: subscription.updatedAt,
    package: packageDto(subscription.package),
  };
}

function toSubscription(
  subscription: ServerSubscription,
  customer: ServerCustomer,
): AdminSubscription {
  return mapSubscription({
    ...customerSubscriptionDto(subscription),
    customer: {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      connectionId: customer.connectionId,
    },
    history: subscription.history.map(event => ({
      id: event.id,
      subscriptionId: subscription.id,
      status:
        event.currentStatus ?? event.previousStatus ?? subscription.status,
      packageId: event.currentPackageId ?? subscription.packageId,
      packageName: event.packageName ?? subscription.package.name,
      note: event.type.replace(/_/g, ' ').toLowerCase(),
      createdAt: event.occurredAt,
    })),
  });
}

const METHODS: ApiPaymentMethod[] = [
  'CASH',
  'CARD',
  'BANK_TRANSFER',
  'EASYPAISA',
  'JAZZCASH',
];

function paymentMethod(value: string): ApiPaymentMethod {
  const method = value.toUpperCase() as ApiPaymentMethod;
  return METHODS.includes(method) ? method : 'CARD';
}

function paymentStatus(status: ServerPayment['status']): ApiPaymentStatus {
  return status === 'SUCCESS' ? 'SUCCESSFUL' : status;
}

function paymentDto(
  payment: ServerPayment,
  invoice: Pick<ServerInvoice, 'invoiceNumber' | 'customerName'> & {
    customer: InvoiceDto['customer'];
  },
): PaymentDto {
  return {
    id: payment.id,
    invoiceId: payment.invoiceId,
    invoiceNumber: payment.invoiceNumber ?? invoice.invoiceNumber,
    customer: invoice.customer,
    amount: payment.amount,
    currency: 'PKR',
    method: paymentMethod(payment.paymentMethod),
    status: paymentStatus(payment.status),
    reference: payment.externalReference ?? payment.id.slice(0, 8),
    actorId: '',
    failureReason: payment.needsRefund
      ? 'Paid twice: the invoice was already paid. Refund this payment.'
      : (payment.attempts?.find(attempt => attempt.failureReason)
          ?.failureReason ?? null),
    createdAt: payment.createdAt,
    processedAt: payment.processedAt,
  };
}

function invoiceCustomer(invoice: ServerInvoice): InvoiceDto['customer'] {
  return {
    id: invoice.customerId,
    name: invoice.customerName,
    phone: invoice.customerContact ?? '',
    email: null,
    connectionId: invoice.connectionId ?? null,
  };
}

function toInvoice(
  invoice: ServerInvoice,
  payments: ServerPayment[] = [],
): AdminInvoice {
  const customer = invoiceCustomer(invoice);
  return mapInvoice(
    {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerId: invoice.customerId,
      subscriptionId: invoice.subscriptionId,
      customer,
      subscription: {
        id: invoice.subscriptionId,
        packageId: invoice.packageId ?? '',
        packageName: invoice.packageName,
        packageSpeedMbps: invoice.packageSpeedMbps,
        packagePrice: invoice.amount,
      },
      billingPeriodStart: invoice.billingStart,
      billingPeriodEnd: invoice.billingEnd,
      amount: invoice.amount,
      currency: 'PKR',
      status: invoice.status,
      dueDate: invoice.dueDate,
      timeline: (invoice.events ?? []).map(event => ({
        id: event.id,
        invoiceId: invoice.id,
        type: invoiceEvent(event.type),
        note: event.metadata?.reason ?? null,
        createdAt: event.occurredAt,
      })),
      createdAt: invoice.createdAt,
      updatedAt: invoice.updatedAt,
      paidAt: invoice.paidAt,
      cancelledAt: invoice.cancelledAt,
    },
    payments.map(payment => paymentDto(payment, { ...invoice, customer })),
  );
}

function invoiceEvent(type: string): InvoiceDto['timeline'][number]['type'] {
  switch (type) {
    case 'CREATED':
    case 'GENERATED':
    case 'MARKED_PAID':
    case 'OVERDUE':
    case 'CANCELLED':
      return type;
    default:
      return 'CREATED';
  }
}

function idempotencyKey() {
  return `mobile-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 12)}`;
}

const SERVER_METHOD: Record<PaymentMethod, string> = {
  cash: 'CASH',
  card: 'CARD',
  bank_transfer: 'BANK_TRANSFER',
  easypaisa: 'EASYPAISA',
  jazzcash: 'JAZZCASH',
};

const SERVER_STATUS: Record<PaymentStatus, ServerPayment['status']> = {
  successful: 'SUCCESS',
  pending: 'PENDING',
  failed: 'FAILED',
  refunded: 'REFUNDED',
};

const LIVE = new Set<ApiSubscriptionStatus>(['PENDING', 'ACTIVE', 'SUSPENDED']);

export const liveAdmin = {
  // Customers
  async listCustomers(search: string): Promise<AdminCustomerListItem[]> {
    const query = search ? `?search=${encodeURIComponent(search)}` : '';
    const rows = await fetchAllPages<ServerCustomer>(
      `/admin/customers${query}`,
    );
    return rows.map(row => mapCustomerListItem(customerListDto(row)));
  },

  async customerDetail(id: string): Promise<AdminCustomerDetail> {
    const path = encodeURIComponent(id);
    const [customer, subscriptions] = await Promise.all([
      apiRequest<ServerCustomer>(`/admin/customers/${path}`),
      apiRequest<ServerSubscription[]>(`/customers/${path}/subscriptions`),
    ]);
    return mapCustomerDetail({
      ...customerListDto(customer),
      cnic: customer.cnic ?? null,
      installationDate: customer.installationDate,
      routerDetails: null,
      updatedAt: customer.updatedAt,
      subscriptions: [...subscriptions]
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .map(customerSubscriptionDto),
    });
  },

  async createCustomer(input: {
    name: string;
    phone: string;
    email: string | null;
    address: string | null;
    cnic: string | null;
    connectionId: string | null;
  }) {
    const customer = await apiRequest<ServerCustomer>(
      '/admin/customers',
      json('POST', {
        name: input.name,
        phone: input.phone,
        email: input.email,
        serviceAddress: input.address,
        cnic: input.cnic,
        connectionId: input.connectionId,
      }),
    );
    return liveAdmin.customerDetail(customer.id);
  },

  async updateCustomer(input: {
    customerId: string;
    name: string;
    phone: string;
    email: string | null;
    address: string | null;
    cnic: string | null;
  }) {
    await apiRequest(
      `/admin/customers/${encodeURIComponent(input.customerId)}`,
      json('PATCH', {
        name: input.name,
        phone: input.phone,
        email: input.email,
        serviceAddress: input.address,
        cnic: input.cnic,
      }),
    );
    return liveAdmin.customerDetail(input.customerId);
  },

  async setCustomerStatus(id: string, status: 'ACTIVE' | 'SUSPENDED') {
    await apiRequest(
      `/customers/${encodeURIComponent(id)}/status`,
      json('PATCH', { status }),
    );
  },

  async customerSubscriptions(customerId: string) {
    return apiRequest<ServerSubscription[]>(
      `/customers/${encodeURIComponent(customerId)}/subscriptions`,
    );
  },

  async liveSubscription(customerId: string) {
    const rows = await liveAdmin.customerSubscriptions(customerId);
    return rows.find(row => LIVE.has(row.status)) ?? null;
  },

  // Packages
  async listPackages(): Promise<AdminPackage[]> {
    const rows = await fetchAllPages<ServerPackage>('/admin/packages');
    return rows.map(toPackage);
  },

  async getPackage(id: string): Promise<AdminPackage> {
    const item = (await liveAdmin.listPackages()).find(row => row.id === id);
    if (!item) throw new Error('Package not found');
    return item;
  },

  async savePackage(input: CreatePackageInput, id?: string) {
    const body = {
      name: input.name,
      speedMbps: input.speedMbps,
      price: input.price,
      billingPeriod: periodFor(input.durationDays),
      description: input.description ?? undefined,
      features: input.features,
    };
    const saved = await apiRequest<ServerPackage>(
      id ? `/admin/packages/${encodeURIComponent(id)}` : '/admin/packages',
      json(id ? 'PATCH' : 'POST', body),
    );
    return liveAdmin.getPackage(saved.id);
  },

  async setPackageStatus(id: string, active: boolean) {
    await apiRequest(
      `/packages/${encodeURIComponent(id)}/${active ? 'activate' : 'deactivate'}`,
      json('PATCH'),
    );
    return liveAdmin.getPackage(id);
  },

  // Subscriptions
  async listSubscriptions(): Promise<AdminSubscription[]> {
    const rows = await fetchAllPages<
      Omit<ServerSubscription, 'package' | 'history'> & {
        customer: { name: string; accountNumber: string };
        package: {
          name: string;
          speedMbps: number;
          price: string;
          billingPeriod: BillingPeriod;
        };
      }
    >('/admin/subscriptions');
    return rows.map(row =>
      mapSubscription({
        id: row.id,
        userId: row.customerId,
        packageId: row.packageId,
        status: row.status,
        startsAt: row.startsAt,
        expiresAt:
          row.endsAt ??
          addDays(row.startsAt, PERIOD_DAYS[row.package.billingPeriod]),
        pppoeUsername: row.pppoeUsername ?? null,
        customer: {
          id: row.customerId,
          name: row.customer.name,
          phone: '',
          email: null,
          connectionId: null,
        },
        package: {
          id: row.packageId,
          name: row.package.name,
          speedMbps: row.package.speedMbps,
          price: row.package.price,
          durationDays: PERIOD_DAYS[row.package.billingPeriod],
          description: null,
          features: [],
          status: 'ACTIVE',
        },
        history: [],
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      }),
    );
  },

  async getSubscription(id: string): Promise<AdminSubscription> {
    const subscription = await apiRequest<ServerSubscription>(
      `/subscriptions/${encodeURIComponent(id)}`,
    );
    const customer = await apiRequest<ServerCustomer>(
      `/admin/customers/${encodeURIComponent(subscription.customerId)}`,
    );
    return toSubscription(subscription, customer);
  },

  async customerSubscriptionList(customerId: string) {
    const [customer, rows] = await Promise.all([
      apiRequest<ServerCustomer>(
        `/admin/customers/${encodeURIComponent(customerId)}`,
      ),
      liveAdmin.customerSubscriptions(customerId),
    ]);
    return rows.map(row => toSubscription(row, customer));
  },

  async subscriptionAction(
    id: string,
    action: 'activate' | 'suspend' | 'cancel',
  ) {
    await apiRequest(
      `/subscriptions/${encodeURIComponent(id)}/${action}`,
      json('PATCH', action === 'cancel' ? {} : undefined),
    );
    return liveAdmin.getSubscription(id);
  },

  async changeSubscriptionPackage(id: string, packageId: string) {
    await apiRequest(
      `/subscriptions/${encodeURIComponent(id)}/package`,
      json('PATCH', { packageId }),
    );
    return liveAdmin.getSubscription(id);
  },

  // Changes the live subscription's package, or starts a new one.
  async assignPackage(customerId: string, packageId: string) {
    const live = await liveAdmin.liveSubscription(customerId);
    if (live) return liveAdmin.changeSubscriptionPackage(live.id, packageId);
    const created = await apiRequest<ServerSubscription>(
      '/subscriptions',
      json('POST', { customerId, packageId }),
    );
    return liveAdmin.getSubscription(created.id);
  },

  // Billing
  async listInvoices(): Promise<AdminInvoice[]> {
    const rows = await fetchAllPages<ServerInvoice>('/admin/invoices');
    return rows.map(row => toInvoice(row));
  },

  async getInvoice(id: string): Promise<AdminInvoice> {
    const path = encodeURIComponent(id);
    const [invoice, payments] = await Promise.all([
      apiRequest<ServerInvoice>(`/invoices/${path}`),
      apiRequest<ServerPayment[]>(`/invoices/${path}/payments`),
    ]);
    return toInvoice(invoice, payments);
  },

  async customerInvoices(customerId: string): Promise<AdminInvoice[]> {
    const rows = await apiRequest<ServerInvoice[]>(
      `/customers/${encodeURIComponent(customerId)}/invoices`,
    );
    return rows.map(row => toInvoice(row));
  },

  async listPayments(): Promise<AdminPayment[]> {
    const rows = await fetchAllPages<ServerPayment>('/admin/payments');
    return rows.map(row =>
      mapPayment(
        paymentDto(row, {
          invoiceNumber: row.invoiceNumber ?? '',
          customerName: row.customer?.name ?? '',
          customer: {
            id: row.customerId,
            name: row.customer?.name ?? '',
            phone: '',
            email: null,
            connectionId: null,
          },
        }),
      ),
    );
  },

  async getPayment(id: string): Promise<AdminPayment> {
    const payment = await apiRequest<ServerPayment>(
      `/payments/${encodeURIComponent(id)}`,
    );
    const invoice = await liveAdmin.getInvoice(payment.invoiceId);
    const match = invoice.payments.find(row => row.id === id);
    if (!match) throw new Error('Payment not found');
    return match;
  },

  async recordPayment(input: {
    invoiceId: string;
    amount: number;
    method: PaymentMethod;
    status?: PaymentStatus;
    failureReason?: string | null;
  }): Promise<AdminPayment> {
    const payment = await apiRequest<ServerPayment>('/payments', {
      ...json('POST', {
        invoiceId: input.invoiceId,
        amount: input.amount,
        paymentMethod: SERVER_METHOD[input.method],
        status: SERVER_STATUS[input.status ?? 'successful'],
        ...(input.failureReason ? { failureReason: input.failureReason } : {}),
      }),
      headers: { 'Idempotency-Key': idempotencyKey() },
    });
    return liveAdmin.getPayment(payment.id);
  },

  async markInvoicePaid(invoiceId: string): Promise<AdminInvoice> {
    const invoice = await liveAdmin.getInvoice(invoiceId);
    await liveAdmin.recordPayment({
      invoiceId,
      amount: invoice.amount,
      method: 'cash',
    });
    return liveAdmin.getInvoice(invoiceId);
  },

  async cancelInvoice(id: string): Promise<AdminInvoice> {
    await apiRequest(
      `/invoices/${encodeURIComponent(id)}/cancel`,
      json('PATCH', {}),
    );
    return liveAdmin.getInvoice(id);
  },

  async billingSummary(): Promise<AdminBillingSummary> {
    const summary = await apiRequest<Record<keyof AdminBillingSummary, string>>(
      '/admin/billing/summary',
    );
    return {
      totalRevenue: Number(summary.totalRevenue),
      collectedPayments: Number(summary.collectedPayments),
      pendingPayments: Number(summary.pendingPayments),
      overdueAmount: Number(summary.overdueAmount),
    };
  },
};
