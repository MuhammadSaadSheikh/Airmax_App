import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';
import { MikroTikConfig } from './mikrotik.config';
import { MikroTikError } from './mikrotik.error';
import type { MikroTikProvider } from './mikrotik.interface';
import type { CreateNetworkUser, UpdateNetworkUser } from './mikrotik.types';
type Row = Record<string, unknown>;
@Injectable()
export class MikroTikRestProvider implements MikroTikProvider, OnModuleDestroy {
  private stopped = false;
  private readonly requests = new Set<AbortController>();
  constructor(private readonly config: MikroTikConfig) {}
  async connect() {
    this.stopped = false;
    await this.getRouterStatus();
  }
  async disconnect() {
    this.stopped = true;
    for (const request of this.requests) request.abort();
  }
  async onModuleDestroy() {
    await this.disconnect();
  }
  private name(value: string) {
    if (typeof value !== 'string' || !/^[a-zA-Z0-9_.@-]{1,64}$/.test(value))
      throw new MikroTikError('INVALID_COMMAND');
    return value;
  }
  private password(value: string) {
    if (
      typeof value !== 'string' ||
      value.length < 8 ||
      value.length > 128 ||
      /[\x00-\x1f\x7f]/.test(value)
    )
      throw new MikroTikError('INVALID_COMMAND');
    return value;
  }
  private async request(
    path: string,
    method = 'GET',
    body?: object,
  ): Promise<unknown> {
    const config = this.config.value;
    if (!config.baseUrl) throw new MikroTikError('NOT_CONFIGURED');
    const tries = method === 'GET' ? config.readRetries + 1 : 1;
    for (let attempt = 0; attempt < tries; attempt++) {
      if (this.stopped) throw new MikroTikError('DISCONNECTED');
      const controller = new AbortController();
      this.requests.add(controller);
      const timeout = AbortSignal.timeout(config.timeoutMs);
      try {
        const response = await fetch(`${config.baseUrl}/rest/${path}`, {
          method,
          redirect: 'error',
          headers: {
            Authorization: `Basic ${Buffer.from(`${config.username}:${config.password}`).toString('base64')}`,
            'Content-Type': 'application/json',
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.any([controller.signal, timeout]),
        });
        if (!response.ok) {
          await response.body?.cancel();
          throw new MikroTikError(
            response.status === 401 || response.status === 403
              ? 'AUTHENTICATION_FAILED'
              : response.status === 400
                ? 'INVALID_COMMAND'
                : response.status === 404
                  ? 'USER_NOT_FOUND'
                  : response.status === 409
                    ? 'CONFLICT'
                    : 'UNAVAILABLE',
          );
        }
        // Mutations may return secrets. Discard their bodies without parsing or logging.
        if (method !== 'GET' && path !== 'interface/monitor-traffic') {
          await response.body?.cancel();
          return undefined;
        }
        if (!response.body) throw new MikroTikError('INVALID_RESPONSE');
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let size = 0;
        try {
          while (true) {
            const next = await reader.read();
            if (next.done) break;
            size += next.value.length;
            if (size > 262144) throw new MikroTikError('INVALID_RESPONSE');
            chunks.push(next.value);
          }
        } finally {
          await reader.cancel();
        }
        try {
          return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
        } catch {
          throw new MikroTikError('INVALID_RESPONSE');
        }
      } catch (error) {
        const mapped = this.stopped
          ? new MikroTikError('DISCONNECTED')
          : timeout.aborted
            ? new MikroTikError('TIMEOUT')
            : error instanceof MikroTikError
              ? error
              : new MikroTikError('NETWORK_FAILURE');
        if (
          attempt + 1 === tries ||
          !['TIMEOUT', 'NETWORK_FAILURE', 'UNAVAILABLE'].includes(mapped.code)
        )
          throw mapped;
      } finally {
        this.requests.delete(controller);
      }
      await delay(100 * 2 ** attempt);
    }
    throw new MikroTikError('UNAVAILABLE');
  }
  private rows(value: unknown): Row[] {
    if (
      !Array.isArray(value) ||
      value.some(row => !row || typeof row !== 'object' || Array.isArray(row))
    )
      throw new MikroTikError('INVALID_RESPONSE');
    return value as Row[];
  }
  private numeric(value: unknown): number {
    if (
      typeof value !== 'string' ||
      !/^\d+$/.test(value) ||
      !Number.isSafeInteger(Number(value))
    )
      throw new MikroTikError('INVALID_RESPONSE');
    return Number(value);
  }
  private async secret(username: string) {
    const rows = this.rows(
      await this.request(
        `ppp/secret?${new URLSearchParams({ name: this.name(username), service: 'pppoe', '.proplist': '.id,disabled' })}`,
      ),
    );
    if (rows.length > 1) throw new MikroTikError('CONFLICT');
    const row = rows[0];
    if (
      row &&
      (typeof row['.id'] !== 'string' ||
        !/^\*[a-f0-9]+$/i.test(row['.id']) ||
        !['true', 'false'].includes(String(row.disabled)))
    )
      throw new MikroTikError('INVALID_RESPONSE');
    return row;
  }
  async getRouterStatus() {
    const row = this.rows(
      await this.request('system/resource?.proplist=uptime,cpu-load'),
    )[0];
    if (
      !row ||
      typeof row.uptime !== 'string' ||
      !/^[0-9wdhms:.]{1,64}$/.test(row.uptime)
    )
      throw new MikroTikError('INVALID_RESPONSE');
    const cpuLoad = this.numeric(row['cpu-load']);
    if (cpuLoad > 100) throw new MikroTikError('INVALID_RESPONSE');
    return { reachable: true as const, uptime: row.uptime, cpuLoad };
  }
  async getUserStatus(username: string) {
    const user = await this.secret(username);
    if (!user) return { exists: false, enabled: false, activeSessions: 0 };
    const rows = this.rows(
      await this.request(
        `ppp/active?${new URLSearchParams({ name: username, service: 'pppoe', '.proplist': '.id' })}`,
      ),
    );
    return {
      exists: true,
      enabled: user.disabled === 'false',
      activeSessions: rows.length,
    };
  }
  async createUser(input: CreateNetworkUser) {
    const name = this.name(input.username),
      profile = this.name(input.profile),
      password = this.password(input.password);
    if (await this.secret(name)) throw new MikroTikError('CONFLICT');
    await this.request('ppp/secret', 'PUT', {
      name,
      profile,
      password,
      service: 'pppoe',
      disabled: 'true',
    });
  }
  async updateUser(username: string, input: UpdateNetworkUser) {
    const body: Record<string, string> = {};
    if (input.profile !== undefined) body.profile = this.name(input.profile);
    if (input.password !== undefined)
      body.password = this.password(input.password);
    if (!Object.keys(body).length) throw new MikroTikError('INVALID_COMMAND');
    await this.patch(username, body);
  }
  private async patch(username: string, body: object) {
    const user = await this.secret(username);
    if (!user) throw new MikroTikError('USER_NOT_FOUND');
    await this.request(
      `ppp/secret/${encodeURIComponent(String(user['.id']))}`,
      'PATCH',
      body,
    );
  }
  async disableUser(username: string) {
    await this.patch(username, { disabled: 'true' });
  }
  async enableUser(username: string) {
    await this.patch(username, { disabled: 'false' });
  }
  async getBandwidthUsage(username: string) {
    this.name(username);
    const interfaces = this.rows(
      await this.request(
        `interface?${new URLSearchParams({ name: `<pppoe-${username}>`, '.proplist': '.id,type' })}`,
      ),
    );
    if (
      interfaces.length !== 1 ||
      interfaces[0].type !== 'pppoe-in' ||
      !/^\*[a-f0-9]+$/i.test(String(interfaces[0]['.id']))
    )
      throw new MikroTikError('USER_NOT_FOUND');
    const row = this.rows(
      await this.request('interface/monitor-traffic', 'POST', {
        interface: interfaces[0]['.id'],
        once: '',
      }),
    )[0];
    if (!row) throw new MikroTikError('INVALID_RESPONSE');
    return {
      rxBitsPerSecond: this.numeric(row['rx-bits-per-second']),
      txBitsPerSecond: this.numeric(row['tx-bits-per-second']),
      sampledAt: new Date().toISOString(),
    };
  }
}
