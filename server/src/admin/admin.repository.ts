import { Injectable } from '@nestjs/common';
import {
  InvoiceStatus,
  PaymentStatus,
  Prisma,
  Role,
  UserStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  adminAuditSelect,
  adminComplaintSelect,
  adminCustomerSelect,
  adminInvoiceSelect,
  adminPackageSelect,
  adminPaymentSelect,
  adminSubscriptionSelect,
} from './dto/admin-response.dto';

type PageRequest = { cursorId?: string; take: number };
export type AuditFilters = {
  entityType?: string;
  entityId?: string;
  actorId?: string;
  action?: string;
};

function cursor(id?: string): { cursor?: { id: string }; skip?: number } {
  return id ? { cursor: { id }, skip: 1 } : {};
}

@Injectable()
export class AdminRepository {
  constructor(private readonly prisma: PrismaService) {}

  findCustomers(page: PageRequest, search?: string) {
    const term = search?.trim();
    return this.prisma.customer.findMany({
      ...cursor(page.cursorId),
      where: term
        ? {
            OR: [
              { name: { contains: term, mode: 'insensitive' } },
              { accountNumber: { contains: term, mode: 'insensitive' } },
              { connectionId: { contains: term, mode: 'insensitive' } },
              { user: { phone: { contains: term } } },
            ],
          }
        : undefined,
      take: page.take,
      orderBy: { id: 'asc' },
      select: adminCustomerSelect,
    });
  }

  findCustomer(id: string) {
    return this.prisma.customer.findUnique({
      where: { id },
      select: adminCustomerSelect,
    });
  }

  findPackages(page: PageRequest) {
    return this.prisma.package.findMany({
      ...cursor(page.cursorId),
      take: page.take,
      orderBy: { id: 'asc' },
      select: adminPackageSelect,
    });
  }

  findSubscriptions(page: PageRequest) {
    return this.prisma.subscription.findMany({
      ...cursor(page.cursorId),
      take: page.take,
      orderBy: { id: 'asc' },
      select: adminSubscriptionSelect,
    });
  }

  findPayments(page: PageRequest) {
    return this.prisma.payment.findMany({
      ...cursor(page.cursorId),
      take: page.take,
      orderBy: { id: 'asc' },
      select: adminPaymentSelect,
    });
  }

  findComplaints(page: PageRequest) {
    return this.prisma.complaint.findMany({
      ...cursor(page.cursorId),
      take: page.take,
      orderBy: { id: 'asc' },
      select: adminComplaintSelect,
    });
  }

  createCustomer(input: {
    name: string;
    phone: string;
    email?: string | null;
    passwordHash: string;
    accountNumber: string;
    serviceAddress?: string | null;
    cnic?: string | null;
    connectionId?: string | null;
  }) {
    return this.prisma.customer.create({
      data: {
        accountNumber: input.accountNumber,
        name: input.name,
        serviceAddress: input.serviceAddress ?? null,
        cnic: input.cnic ?? null,
        connectionId: input.connectionId ?? null,
        user: {
          create: {
            name: input.name,
            phone: input.phone,
            email: input.email ?? null,
            passwordHash: input.passwordHash,
            role: Role.CUSTOMER,
            status: UserStatus.ACTIVE,
          },
        },
      },
      select: adminCustomerSelect,
    });
  }

  // Name, phone and email live on the user; the rest on the customer.
  updateCustomer(
    id: string,
    input: {
      name?: string;
      phone?: string;
      email?: string | null;
      serviceAddress?: string | null;
      cnic?: string | null;
      connectionId?: string | null;
    },
  ) {
    const { phone, email, ...customer } = input;
    return this.prisma.customer.update({
      where: { id },
      data: {
        ...customer,
        user: {
          update: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(phone !== undefined ? { phone } : {}),
            ...(email !== undefined ? { email } : {}),
          },
        },
      },
      select: adminCustomerSelect,
    });
  }

  findInvoices(page: PageRequest, status?: InvoiceStatus) {
    return this.prisma.invoice.findMany({
      ...cursor(page.cursorId),
      where: status ? { status } : undefined,
      take: page.take,
      orderBy: { id: 'asc' },
      select: adminInvoiceSelect,
    });
  }

  async billingSummary() {
    const total = (where: Prisma.InvoiceWhereInput) =>
      this.prisma.invoice.aggregate({ where, _sum: { amount: true } });
    const [billed, pending, overdue, collected] = await Promise.all([
      total({ status: { not: InvoiceStatus.CANCELLED } }),
      total({ status: InvoiceStatus.PENDING }),
      total({ status: InvoiceStatus.OVERDUE }),
      this.prisma.payment.aggregate({
        where: { status: PaymentStatus.SUCCESS },
        _sum: { amount: true },
      }),
    ]);
    const value = (sum: Prisma.Decimal | null) => (sum ?? 0).toString();
    return {
      totalRevenue: value(billed._sum.amount),
      collectedPayments: value(collected._sum.amount),
      pendingPayments: value(pending._sum.amount),
      overdueAmount: value(overdue._sum.amount),
    };
  }

  // Newest first; id breaks ties so cursor pages stay stable.
  findAudit(page: PageRequest, filters: AuditFilters = {}) {
    return this.prisma.auditLog.findMany({
      ...cursor(page.cursorId),
      where: filters,
      take: page.take,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: adminAuditSelect,
    });
  }
}
