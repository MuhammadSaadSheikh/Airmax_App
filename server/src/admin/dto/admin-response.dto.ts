import {
  ComplaintPriority,
  ComplaintStatus,
  CustomerStatus,
  InvoiceStatus,
  PackageStatus,
  PaymentStatus,
  Prisma,
  Role,
  SubscriptionStatus,
} from '@prisma/client';
import { DUPLICATE_PAYMENT_EVENT } from '../../integrations/external/duplicate-payment';

const LIVE_SUBSCRIPTION_STATUSES: SubscriptionStatus[] = [
  SubscriptionStatus.PENDING,
  SubscriptionStatus.ACTIVE,
  SubscriptionStatus.SUSPENDED,
];

export const adminCustomerSelect = {
  id: true,
  userId: true,
  accountNumber: true,
  name: true,
  status: true,
  billingAddress: true,
  serviceAddress: true,
  connectionId: true,
  installationDate: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { phone: true, email: true } },
} satisfies Prisma.CustomerSelect;

export type AdminCustomerRecord = Prisma.CustomerGetPayload<{
  select: typeof adminCustomerSelect;
}>;

export class AdminCustomerResponseDto {
  readonly id: string;
  readonly userId: string;
  readonly accountNumber: string;
  readonly name: string;
  readonly phone: string;
  readonly email: string | null;
  readonly status: CustomerStatus;
  readonly billingAddress: string | null;
  readonly serviceAddress: string | null;
  readonly connectionId: string | null;
  readonly installationDate: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(record: AdminCustomerRecord) {
    const { user, ...customer } = record;
    this.id = customer.id;
    this.userId = customer.userId;
    this.accountNumber = customer.accountNumber;
    this.name = customer.name;
    this.phone = user.phone;
    this.email = user.email;
    this.status = customer.status;
    this.billingAddress = customer.billingAddress;
    this.serviceAddress = customer.serviceAddress;
    this.connectionId = customer.connectionId;
    this.installationDate = customer.installationDate;
    this.createdAt = customer.createdAt;
    this.updatedAt = customer.updatedAt;
  }
}

export const adminPackageSelect = {
  id: true,
  name: true,
  description: true,
  speedMbps: true,
  price: true,
  billingPeriod: true,
  features: true,
  routerProfile: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: {
      subscriptions: {
        where: { status: { in: LIVE_SUBSCRIPTION_STATUSES } },
      },
    },
  },
} satisfies Prisma.PackageSelect;

export type AdminPackageRecord = Prisma.PackageGetPayload<{
  select: typeof adminPackageSelect;
}>;

export class AdminPackageResponseDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly speedMbps: number;
  readonly price: string;
  readonly billingPeriod: AdminPackageRecord['billingPeriod'];
  readonly features: string[];
  readonly routerProfile: string | null;
  readonly status: PackageStatus;
  readonly subscriberCount: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(record: AdminPackageRecord) {
    this.id = record.id;
    this.name = record.name;
    this.description = record.description;
    this.speedMbps = record.speedMbps;
    this.price = record.price.toString();
    this.billingPeriod = record.billingPeriod;
    this.features = record.features;
    this.routerProfile = record.routerProfile;
    this.status = record.status;
    this.subscriberCount = record._count.subscriptions;
    this.createdAt = record.createdAt;
    this.updatedAt = record.updatedAt;
  }
}

export const adminSubscriptionSelect = {
  id: true,
  customerId: true,
  packageId: true,
  status: true,
  startsAt: true,
  endsAt: true,
  cancelledAt: true,
  pppoeUsername: true,
  routerEnabled: true,
  createdAt: true,
  updatedAt: true,
  customer: { select: { accountNumber: true, name: true } },
  package: {
    select: { name: true, speedMbps: true, price: true, billingPeriod: true },
  },
} satisfies Prisma.SubscriptionSelect;

export type AdminSubscriptionRecord = Prisma.SubscriptionGetPayload<{
  select: typeof adminSubscriptionSelect;
}>;

export class AdminSubscriptionResponseDto {
  readonly id: string;
  readonly customerId: string;
  readonly packageId: string;
  readonly status: SubscriptionStatus;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly pppoeUsername: string | null;
  readonly routerEnabled: boolean | null;
  readonly customer: AdminSubscriptionRecord['customer'];
  readonly package: {
    name: string;
    speedMbps: number;
    price: string;
    billingPeriod: AdminSubscriptionRecord['package']['billingPeriod'];
  };
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(record: AdminSubscriptionRecord) {
    this.id = record.id;
    this.customerId = record.customerId;
    this.packageId = record.packageId;
    this.status = record.status;
    this.startsAt = record.startsAt;
    this.endsAt = record.endsAt;
    this.cancelledAt = record.cancelledAt;
    this.pppoeUsername = record.pppoeUsername;
    this.routerEnabled = record.routerEnabled;
    this.customer = record.customer;
    this.package = {
      ...record.package,
      price: record.package.price.toString(),
    };
    this.createdAt = record.createdAt;
    this.updatedAt = record.updatedAt;
  }
}

export const adminPaymentSelect = {
  id: true,
  invoiceId: true,
  customerId: true,
  amount: true,
  method: true,
  status: true,
  externalReference: true,
  processedAt: true,
  refundedAt: true,
  createdAt: true,
  updatedAt: true,
  invoice: { select: { number: true } },
  customer: { select: { accountNumber: true, name: true } },
  attempts: {
    where: { metadata: { path: ['event'], equals: DUPLICATE_PAYMENT_EVENT } },
    select: { id: true },
    take: 1,
  },
} satisfies Prisma.PaymentSelect;

export type AdminPaymentRecord = Prisma.PaymentGetPayload<{
  select: typeof adminPaymentSelect;
}>;

export class AdminPaymentResponseDto {
  readonly id: string;
  readonly invoiceId: string;
  readonly invoiceNumber: string;
  readonly customerId: string;
  readonly customer: AdminPaymentRecord['customer'];
  readonly amount: string;
  readonly paymentMethod: string;
  readonly status: PaymentStatus;
  readonly externalReference: string | null;
  readonly processedAt: Date | null;
  readonly refundedAt: Date | null;
  /** Charged after the invoice was already paid; refund it. */
  readonly needsRefund: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(record: AdminPaymentRecord) {
    this.id = record.id;
    this.invoiceId = record.invoiceId;
    this.invoiceNumber = record.invoice.number;
    this.customerId = record.customerId;
    this.customer = record.customer;
    this.amount = record.amount.toString();
    this.paymentMethod = record.method;
    this.status = record.status;
    this.externalReference = record.externalReference;
    this.processedAt = record.processedAt;
    this.refundedAt = record.refundedAt;
    this.needsRefund =
      record.status === PaymentStatus.SUCCESS && record.attempts.length > 0;
    this.createdAt = record.createdAt;
    this.updatedAt = record.updatedAt;
  }
}

export const adminComplaintSelect = {
  id: true,
  ticketNumber: true,
  customerId: true,
  category: true,
  title: true,
  priority: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  customer: { select: { accountNumber: true, name: true } },
  assignments: {
    where: { status: { not: 'CANCELLED' as const } },
    orderBy: { assignedAt: 'desc' as const },
    take: 1,
    select: { technician: { select: { id: true, name: true } } },
  },
} satisfies Prisma.ComplaintSelect;

export type AdminComplaintRecord = Prisma.ComplaintGetPayload<{
  select: typeof adminComplaintSelect;
}>;

export class AdminComplaintResponseDto {
  readonly id: string;
  readonly ticketNumber: number;
  readonly customerId: string;
  readonly category: string;
  readonly title: string | null;
  readonly priority: ComplaintPriority;
  readonly status: ComplaintStatus;
  readonly customer: AdminComplaintRecord['customer'];
  readonly technician: { id: string; name: string } | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(record: AdminComplaintRecord) {
    this.id = record.id;
    this.ticketNumber = record.ticketNumber;
    this.customerId = record.customerId;
    this.category = record.category;
    this.title = record.title;
    this.priority = record.priority;
    this.status = record.status;
    this.customer = record.customer;
    this.technician = record.assignments[0]?.technician ?? null;
    this.createdAt = record.createdAt;
    this.updatedAt = record.updatedAt;
  }
}

export const adminAuditSelect = {
  id: true,
  actorId: true,
  action: true,
  entityType: true,
  entityId: true,
  requestId: true,
  metadata: true,
  createdAt: true,
  actor: { select: { name: true, role: true } },
} satisfies Prisma.AuditLogSelect;

export type AdminAuditRecord = Prisma.AuditLogGetPayload<{
  select: typeof adminAuditSelect;
}>;

export class AdminAuditResponseDto {
  readonly id: string;
  readonly actorId: string | null;
  readonly actor: { name: string; role: Role } | null;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly requestId: string | null;
  readonly metadata: Prisma.JsonValue;
  readonly createdAt: Date;

  constructor(record: AdminAuditRecord) {
    this.id = record.id;
    this.actorId = record.actorId;
    this.actor = record.actor;
    this.action = record.action;
    this.entityType = record.entityType;
    this.entityId = record.entityId;
    this.requestId = record.requestId;
    this.metadata = record.metadata;
    this.createdAt = record.createdAt;
  }
}

export const adminInvoiceSelect = {
  id: true,
  number: true,
  customerId: true,
  subscriptionId: true,
  customerNameSnapshot: true,
  customerPhoneSnapshot: true,
  packageNameSnapshot: true,
  packageSpeedSnapshot: true,
  amount: true,
  billingPeriod: true,
  periodStart: true,
  periodEnd: true,
  dueAt: true,
  status: true,
  paidAt: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
  customer: { select: { accountNumber: true, connectionId: true } },
  subscription: { select: { packageId: true } },
} satisfies Prisma.InvoiceSelect;

export type AdminInvoiceRecord = Prisma.InvoiceGetPayload<{
  select: typeof adminInvoiceSelect;
}>;

// Field names match InvoiceResponseDto so clients share one mapper.
export class AdminInvoiceResponseDto {
  readonly id: string;
  readonly invoiceNumber: string;
  readonly customerId: string;
  readonly subscriptionId: string;
  readonly packageId: string;
  readonly amount: string;
  readonly billingPeriod: AdminInvoiceRecord['billingPeriod'];
  readonly billingStart: Date;
  readonly billingEnd: Date;
  readonly dueDate: Date;
  readonly status: InvoiceStatus;
  readonly customerName: string;
  readonly customerContact: string | null;
  readonly accountNumber: string;
  readonly connectionId: string | null;
  readonly packageName: string;
  readonly packageSpeedMbps: number;
  readonly paidAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;

  constructor(record: AdminInvoiceRecord) {
    this.id = record.id;
    this.invoiceNumber = record.number;
    this.customerId = record.customerId;
    this.subscriptionId = record.subscriptionId;
    this.packageId = record.subscription.packageId;
    this.amount = record.amount.toString();
    this.billingPeriod = record.billingPeriod;
    this.billingStart = record.periodStart;
    this.billingEnd = record.periodEnd;
    this.dueDate = record.dueAt;
    this.status = record.status;
    this.customerName = record.customerNameSnapshot;
    this.customerContact = record.customerPhoneSnapshot;
    this.accountNumber = record.customer.accountNumber;
    this.connectionId = record.customer.connectionId;
    this.packageName = record.packageNameSnapshot;
    this.packageSpeedMbps = record.packageSpeedSnapshot;
    this.paidAt = record.paidAt;
    this.cancelledAt = record.cancelledAt;
    this.createdAt = record.createdAt;
    this.updatedAt = record.updatedAt;
  }
}

export type AdminBillingSummary = {
  totalRevenue: string;
  collectedPayments: string;
  pendingPayments: string;
  overdueAmount: string;
};
