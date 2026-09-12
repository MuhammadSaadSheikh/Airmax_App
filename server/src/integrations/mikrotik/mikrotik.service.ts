import { Inject, Injectable } from '@nestjs/common';
import { MIKROTIK_PROVIDER, type MikroTikProvider } from './mikrotik.interface';
import type { CreateNetworkUser, UpdateNetworkUser } from './mikrotik.types';
/** Internal provider facade. Business callers must use NetworkService. */
@Injectable()
export class MikroTikService {
  constructor(
    @Inject(MIKROTIK_PROVIDER) private readonly provider: MikroTikProvider,
  ) {}
  connect() {
    return this.provider.connect();
  }
  disconnect() {
    return this.provider.disconnect();
  }
  getRouterStatus() {
    return this.provider.getRouterStatus();
  }
  getUserStatus(username: string) {
    return this.provider.getUserStatus(username);
  }
  createUser(input: CreateNetworkUser) {
    return this.provider.createUser(input);
  }
  updateUser(username: string, input: UpdateNetworkUser) {
    return this.provider.updateUser(username, input);
  }
  disableUser(username: string) {
    return this.provider.disableUser(username);
  }
  enableUser(username: string) {
    return this.provider.enableUser(username);
  }
  getBandwidthUsage(username: string) {
    return this.provider.getBandwidthUsage(username);
  }
}
