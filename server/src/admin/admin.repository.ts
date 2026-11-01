import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  adminAuditSelect,
  adminComplaintSelect,
  adminCustomerSelect,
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
