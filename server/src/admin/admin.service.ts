import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InvoiceStatus, Prisma } from '@prisma/client';
import { hash } from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import {
  buildCursorPage,
  decodeCursor,
  validatePageLimit,
} from '../common/pagination/cursor-pagination';
import type { CursorPageQueryDto } from '../common/pagination/cursor-page-query.dto';
import { ComplaintsService } from '../complaints/complaints.service';
import { UpdateComplaintStatusDto } from '../complaints/dto/complaint.dto';
import {
  CreatePackageDto,
  UpdatePackageDto,
} from '../packages/dto/package.dto';
import { PackagesService } from '../packages/packages.service';
import { AdminRepository } from './admin.repository';
import type {
  AdminAuditQueryDto,
  AdminCustomerQueryDto,
  AdminInvoiceQueryDto,
} from './dto/admin-audit-query.dto';
import type {
  AdminCreateCustomerDto,
  AdminUpdateCustomerDto,
} from './dto/admin-customer.dto';
import {
  AdminAuditResponseDto,
  AdminComplaintResponseDto,
  AdminCustomerResponseDto,
  AdminInvoiceResponseDto,
  AdminPackageResponseDto,
  AdminPaymentResponseDto,
  AdminSubscriptionResponseDto,
} from './dto/admin-response.dto';

@Injectable()
export class AdminService {
  constructor(
    private readonly repository: AdminRepository,
    private readonly packages: PackagesService,
    private readonly complaints: ComplaintsService,
  ) {}

  async listCustomers(query: AdminCustomerQueryDto) {
    const page = this.page(query);
    const rows = await this.repository.findCustomers(page, query.search);
    return this.mapPage(rows, page.take - 1, AdminCustomerResponseDto);
  }

  async getCustomer(id: string) {
    const customer = await this.repository.findCustomer(id);
    if (!customer) throw new NotFoundException('Customer not found');
    return new AdminCustomerResponseDto(customer);
  }

  async createCustomer(input: AdminCreateCustomerDto) {
    // Unusable random password: the customer signs in with a phone OTP.
    const passwordHash = await hash(randomBytes(32).toString('hex'), 12);
    try {
      return new AdminCustomerResponseDto(
        await this.repository.createCustomer({
          ...input,
          passwordHash,
          accountNumber: `AMX-${randomBytes(4).toString('hex').toUpperCase()}`,
        }),
      );
    } catch (error) {
      this.rethrowCustomerConflict(error);
    }
  }

  async updateCustomer(id: string, input: AdminUpdateCustomerDto) {
    try {
      return new AdminCustomerResponseDto(
        await this.repository.updateCustomer(id, input),
      );
    } catch (error) {
      this.rethrowCustomerConflict(error);
    }
  }

  async listInvoices(query: AdminInvoiceQueryDto) {
    const page = this.page(query);
    const rows = await this.repository.findInvoices(
      page,
      query.status as InvoiceStatus | undefined,
    );
    return this.mapPage(rows, page.take - 1, AdminInvoiceResponseDto);
  }

  billingSummary() {
    return this.repository.billingSummary();
  }

  async listPackages(query: CursorPageQueryDto) {
    const page = this.page(query);
    const rows = await this.repository.findPackages(page);
    return this.mapPage(rows, page.take - 1, AdminPackageResponseDto);
  }

  createPackage(input: CreatePackageDto) {
    return this.packages.createPackage(input);
  }

  updatePackage(id: string, input: UpdatePackageDto) {
    return this.packages.updatePackage(id, input);
  }

  async listSubscriptions(query: CursorPageQueryDto) {
    const page = this.page(query);
    const rows = await this.repository.findSubscriptions(page);
    return this.mapPage(rows, page.take - 1, AdminSubscriptionResponseDto);
  }

  async listPayments(query: CursorPageQueryDto) {
    const page = this.page(query);
    const rows = await this.repository.findPayments(page);
    return this.mapPage(rows, page.take - 1, AdminPaymentResponseDto);
  }

  async listComplaints(query: CursorPageQueryDto) {
    const page = this.page(query);
    const rows = await this.repository.findComplaints(page);
    return this.mapPage(rows, page.take - 1, AdminComplaintResponseDto);
  }

  getComplaint(id: string, actor: AuthUser) {
    return this.complaints.getComplaintById(id, actor);
  }

  updateComplaintStatus(
    id: string,
    input: UpdateComplaintStatusDto,
    actor: AuthUser,
  ) {
    return this.complaints.updateComplaintStatus(id, input, actor);
  }

  async listAudit(query: AdminAuditQueryDto) {
    const page = this.page(query);
    const { entityType, entityId, actorId, action } = query;
    const rows = await this.repository.findAudit(page, {
      entityType,
      entityId,
      actorId,
      action,
    });
    return this.mapPage(rows, page.take - 1, AdminAuditResponseDto);
  }

  async recentAudit() {
    const rows = await this.repository.findAudit({ take: 20 });
    return rows.map(row => new AdminAuditResponseDto(row));
  }

  async entityAudit(entityType: string, entityId: string) {
    const rows = await this.repository.findAudit(
      { take: 100 },
      { entityType, entityId },
    );
    return rows.map(row => new AdminAuditResponseDto(row));
  }

  private rethrowCustomerConflict(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002')
        throw new ConflictException(
          'Phone, email, CNIC or connection ID is already in use',
        );
      if (error.code === 'P2025')
        throw new NotFoundException('Customer not found');
    }
    throw error;
  }

  private page(query: CursorPageQueryDto) {
    const limit = validatePageLimit(query.limit);
    return {
      cursorId: query.cursor ? decodeCursor(query.cursor).id : undefined,
      take: limit + 1,
    };
  }

  private mapPage<T extends { id: string }, R>(
    rows: T[],
    limit: number,
    Dto: new (record: T) => R,
  ) {
    const page = buildCursorPage(rows, limit, row => row.id);
    return { ...page, items: page.items.map(row => new Dto(row)) };
  }
}
