import { environment } from '@/config/environment';
import { liveAdmin } from './admin.live';
import { mockDelay } from './client';
import { mapPackage } from './packages.mapper';
import { mockPackageRepository } from './packages.mock.repository';
import { mockSubscriptionRepository } from './subscriptions.mock.repository';
import type {
  AdminPackage,
  CreatePackageInput,
  PackageDto,
  UpdatePackageInput,
} from './packages.models';

function mapRepositoryPackage(packageDto: PackageDto): AdminPackage {
  return mapPackage(packageDto, {
    packageId: packageDto.id,
    subscriberCount: mockSubscriptionRepository
      .list()
      .filter(
        subscription =>
          subscription.packageId === packageDto.id &&
          subscription.status !== 'CANCELLED' &&
          subscription.status !== 'EXPIRED',
      ).length,
  });
}

export const packagesService = {
  async list(): Promise<AdminPackage[]> {
    if (!environment.useMockApi) return liveAdmin.listPackages();
    await mockDelay();
    return mockPackageRepository.list().map(mapRepositoryPackage);
  },

  async getById(id: string): Promise<AdminPackage> {
    if (!environment.useMockApi) return liveAdmin.getPackage(id);
    await mockDelay();
    const packageDto = mockPackageRepository.getById(id);
    if (!packageDto) throw new Error('Package not found');
    return mapRepositoryPackage(packageDto);
  },

  async create(input: CreatePackageInput): Promise<AdminPackage> {
    if (!environment.useMockApi) return liveAdmin.savePackage(input);
    await mockDelay(500);
    return mapRepositoryPackage(mockPackageRepository.create(input));
  },

  async update(input: UpdatePackageInput): Promise<AdminPackage> {
    if (!environment.useMockApi)
      return liveAdmin.savePackage(input, input.packageId);
    await mockDelay(500);
    return mapRepositoryPackage(mockPackageRepository.update(input));
  },

  async activate(packageId: string): Promise<AdminPackage> {
    if (!environment.useMockApi)
      return liveAdmin.setPackageStatus(packageId, true);
    await mockDelay(500);
    return mapRepositoryPackage(mockPackageRepository.activate(packageId));
  },

  async deactivate(packageId: string): Promise<AdminPackage> {
    if (!environment.useMockApi)
      return liveAdmin.setPackageStatus(packageId, false);
    await mockDelay(500);
    return mapRepositoryPackage(mockPackageRepository.deactivate(packageId));
  },
};
