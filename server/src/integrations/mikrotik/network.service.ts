import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { MikroTikService } from './mikrotik.service';
import { MikroTikError } from './mikrotik.error';
import type { CreateNetworkUser, UpdateNetworkUser } from './mikrotik.types';
@Injectable()
export class NetworkService {
  private readonly logger = new Logger('NetworkAudit');
  constructor(private readonly router: MikroTikService) {}
  private async run<T>(
    actor: AuthUser,
    operation: string,
    action: () => Promise<T>,
  ): Promise<T> {
    if (!actor || actor.role !== 'ADMIN' || actor.tokenType !== 'access')
      throw new ForbiddenException(
        'Network management requires an administrator',
      );
    try {
      const result = await action();
      this.logger.log(
        JSON.stringify({
          event: 'network.operation',
          actorId: actor.sub,
          operation,
          outcome: 'success',
        }),
      );
      return result;
    } catch (error) {
      const mapped =
        error instanceof MikroTikError
          ? error
          : new MikroTikError('NETWORK_FAILURE');
      this.logger.warn(
        JSON.stringify({
          event: 'network.operation',
          actorId: actor.sub,
          operation,
          outcome: 'failure',
          code: mapped.code,
        }),
      );
      throw mapped;
    }
  }
  connect(actor: AuthUser) {
    return this.run(actor, 'connect', () => this.router.connect());
  }
  disconnect(actor: AuthUser) {
    return this.run(actor, 'disconnect', () => this.router.disconnect());
  }
  getRouterStatus(actor: AuthUser) {
    return this.run(actor, 'router.status', () =>
      this.router.getRouterStatus(),
    );
  }
  getUserStatus(actor: AuthUser, username: string) {
    return this.run(actor, 'user.status', () =>
      this.router.getUserStatus(username),
    );
  }
  createUser(actor: AuthUser, input: CreateNetworkUser) {
    return this.run(actor, 'user.create', () => this.router.createUser(input));
  }
  updateUser(actor: AuthUser, username: string, input: UpdateNetworkUser) {
    return this.run(actor, 'user.update', () =>
      this.router.updateUser(username, input),
    );
  }
  disableUser(actor: AuthUser, username: string) {
    return this.run(actor, 'user.disable', () =>
      this.router.disableUser(username),
    );
  }
  enableUser(actor: AuthUser, username: string) {
    return this.run(actor, 'user.enable', () =>
      this.router.enableUser(username),
    );
  }
  getBandwidthUsage(actor: AuthUser, username: string) {
    return this.run(actor, 'user.bandwidth', () =>
      this.router.getBandwidthUsage(username),
    );
  }

  /**
   * Billing automation has no user session; it may only toggle a PPPoE
   * account, and each call is logged with the automation as the actor.
   */
  setUserEnabledForBilling(username: string, enabled: boolean) {
    return this.setUserAccess(username, enabled, 'billing-automation');
  }
  /** System-initiated toggle (no user session), logged with its source. */
  setUserAccess(username: string, enabled: boolean, source: string) {
    const operation = enabled ? 'user.enable' : 'user.disable';
    return this.runAsAutomation(
      operation,
      () =>
        enabled
          ? this.router.enableUser(username)
          : this.router.disableUser(username),
      source,
    );
  }
  /** Applies a package's PPP profile (its speed) to a customer's account. */
  setUserProfile(username: string, profile: string, source: string) {
    return this.runAsAutomation(
      'user.profile',
      () => this.router.updateUser(username, { profile }),
      source,
    );
  }
  private async runAsAutomation<T>(
    operation: string,
    action: () => Promise<T>,
    source = 'billing-automation',
  ): Promise<T> {
    try {
      const result = await action();
      this.logger.log(
        JSON.stringify({
          event: 'network.operation',
          actorId: source,
          operation,
          outcome: 'success',
        }),
      );
      return result;
    } catch (error) {
      const mapped =
        error instanceof MikroTikError
          ? error
          : new MikroTikError('NETWORK_FAILURE');
      this.logger.warn(
        JSON.stringify({
          event: 'network.operation',
          actorId: source,
          operation,
          outcome: 'failure',
          code: mapped.code,
        }),
      );
      throw mapped;
    }
  }
}
