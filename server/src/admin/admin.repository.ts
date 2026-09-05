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

function cursor(id?: string): { cursor?: { id: string }; skip?: number } {
  return id ? { cursor: { id }, skip: 1 } : {};
}

@Injectable()
export class AdminRepository {
  constructor(private readonly prisma: PrismaService) {}

  findCustomers(page: PageRequest) {
    return this.prisma.customer.findMany({
      ...cursor(page.cursorId),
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

  findAudit(page: PageRequest) {
    return this.prisma.auditLog.findMany({
      ...cursor(page.cursorId),
      take: page.take,
      orderBy: { id: 'asc' },
      select: adminAuditSelect,
    });
  }
}
