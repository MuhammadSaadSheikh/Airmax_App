import type {
  RouterStatus,
  UserStatus,
  CreateNetworkUser,
  UpdateNetworkUser,
  BandwidthUsage,
} from './mikrotik.types';
export const MIKROTIK_PROVIDER = Symbol('MIKROTIK_PROVIDER');
export interface MikroTikProvider {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  getRouterStatus(): Promise<RouterStatus>;
  getUserStatus(username: string): Promise<UserStatus>;
  createUser(input: CreateNetworkUser): Promise<void>;
  updateUser(username: string, input: UpdateNetworkUser): Promise<void>;
  disableUser(username: string): Promise<void>;
  enableUser(username: string): Promise<void>;
  getBandwidthUsage(username: string): Promise<BandwidthUsage>;
}
