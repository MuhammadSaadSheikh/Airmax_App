import { environment } from '@/config/environment';
import { liveAdmin } from './admin.live';
import { mockDelay } from './client';
import {
  mapCustomerDetail,
  mapCustomerListItem,
  mapCustomerPackage,
} from './customers.mapper';
import { mockCustomerRepository } from './customers.mock.repository';
import { mockPackageRepository } from './packages.mock.repository';
import { mockSubscriptionRepository } from './subscriptions.mock.repository';
import { subscriptionsService } from './subscriptions.service';
import type {
  AdminCustomerDetail,
  AdminCustomerListItem,
  ChangeCustomerPackageInput,
  CreateCustomerInput,
  CustomerDetailDto,
  CustomerListFilters,
  CustomerPackageOption,
  SuspendCustomerInput,
  UpdateCustomerInformationInput,
} from './customers.models';

function normalizedSearch(search?: string): string {
  return search?.trim() ?? '';
}

function hydrateCustomer(customer: CustomerDetailDto): CustomerDetailDto {
  return {
    ...customer,
    subscriptions: mockSubscriptionRepository
      .getByCustomerId(customer.id)
      .map(subscription => ({
        id: subscription.id,
        userId: subscription.userId,
        packageId: subscription.packageId,
        status: subscription.status,
        startsAt: subscription.startsAt,
        expiresAt: subscription.expiresAt,
        pppoeUsername: subscription.pppoeUsername,
        createdAt: subscription.createdAt,
        updatedAt: subscription.updatedAt,
        package: {
          ...subscription.package,
          features: [...subscription.package.features],
        },
      })),
  };
}

function synchronizeSubscriptionCustomer(customer: CustomerDetailDto) {
  mockSubscriptionRepository.updateCustomer({
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    email: customer.email,
    connectionId: customer.connectionId,
  });
}

// Customer status drives access; the live subscription follows it.
async function liveCustomerStatus(
  customerId: string,
  status: 'ACTIVE' | 'SUSPENDED',
): Promise<AdminCustomerDetail> {
  const live = await liveAdmin.liveSubscription(customerId);
  if (status === 'ACTIVE' && !live)
    throw new Error('Select a package before activating this customer');
  await liveAdmin.setCustomerStatus(customerId, status);
  if (live && status === 'ACTIVE' && live.status !== 'ACTIVE')
    await liveAdmin.subscriptionAction(live.id, 'activate');
  if (live && status === 'SUSPENDED' && live.status === 'ACTIVE')
    await liveAdmin.subscriptionAction(live.id, 'suspend');
  return liveAdmin.customerDetail(customerId);
}

export const customersService = {
  async createCustomer(
    input: CreateCustomerInput,
  ): Promise<AdminCustomerDetail> {
    if (!environment.useMockApi) return liveAdmin.createCustomer(input);
    await mockDelay(500);
    return mapCustomerDetail(
      hydrateCustomer(mockCustomerRepository.create(input)),
    );
  },

  async list(
    filters: CustomerListFilters = {},
  ): Promise<AdminCustomerListItem[]> {
    const search = normalizedSearch(filters.search);

    if (environment.useMockApi) {
      await mockDelay();
      const searchTerm = search.toLowerCase();
      return mockCustomerRepository
        .list()
        .filter(customer => customer.role === 'CUSTOMER')
        .filter(customer =>
          `${customer.name} ${customer.phone} ${customer.connectionId ?? ''}`
            .toLowerCase()
            .includes(searchTerm),
        )
        .map(mapCustomerListItem);
    }

    return liveAdmin.listCustomers(search);
  },

  async getById(id: string): Promise<AdminCustomerDetail> {
    if (environment.useMockApi) {
      await mockDelay();
      const customer = mockCustomerRepository.getById(id);
      if (!customer) throw new Error('Customer not found');
      return mapCustomerDetail(hydrateCustomer(customer));
    }

    return liveAdmin.customerDetail(id);
  },

  async listPackageOptions(): Promise<CustomerPackageOption[]> {
    if (!environment.useMockApi)
      return (await liveAdmin.listPackages())
        .filter(item => item.status === 'active')
        .map(item => ({ ...item }));
    await mockDelay();
    return mockPackageRepository
      .list()
      .filter(packageItem => packageItem.status === 'ACTIVE')
      .map(mapCustomerPackage);
  },

  async activateCustomer(customerId: string): Promise<AdminCustomerDetail> {
    if (!environment.useMockApi)
      return liveCustomerStatus(customerId, 'ACTIVE');
    await mockDelay(500);
    const subscription =
      mockSubscriptionRepository.getByCustomerId(customerId)[0];
    if (!subscription)
      throw new Error('Select a package before activating this customer');
    if (subscription.status !== 'ACTIVE') {
      mockSubscriptionRepository.activate(subscription.id);
    }
    return mapCustomerDetail(
      hydrateCustomer(mockCustomerRepository.setStatus(customerId, 'ACTIVE')),
    );
  },

  async suspendCustomer(
    input: SuspendCustomerInput,
  ): Promise<AdminCustomerDetail> {
    if (!environment.useMockApi)
      return liveCustomerStatus(input.customerId, 'SUSPENDED');
    await mockDelay(500);
    const subscription = mockSubscriptionRepository.getByCustomerId(
      input.customerId,
    )[0];
    if (subscription?.status === 'ACTIVE') {
      mockSubscriptionRepository.suspend(subscription.id);
    }
    return mapCustomerDetail(
      hydrateCustomer(mockCustomerRepository.suspend(input)),
    );
  },

  async changePackage(
    input: ChangeCustomerPackageInput,
  ): Promise<AdminCustomerDetail> {
    if (!environment.useMockApi) {
      await liveAdmin.assignPackage(input.customerId, input.packageId);
      return liveAdmin.customerDetail(input.customerId);
    }
    await subscriptionsService.assignCustomerPackage(input);
    const customer = mockCustomerRepository.getById(input.customerId);
    if (!customer) throw new Error('Customer not found');
    return mapCustomerDetail(hydrateCustomer(customer));
  },

  async updateCustomerInformation(
    input: UpdateCustomerInformationInput,
  ): Promise<AdminCustomerDetail> {
    if (!environment.useMockApi) return liveAdmin.updateCustomer(input);
    await mockDelay(500);
    const customer = mockCustomerRepository.updateInformation(input);
    synchronizeSubscriptionCustomer(customer);
    return mapCustomerDetail(hydrateCustomer(customer));
  },
};
