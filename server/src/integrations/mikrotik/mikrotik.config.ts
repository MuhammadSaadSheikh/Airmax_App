import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
export interface RouterConfig {
  baseUrl?: string;
  username: string;
  password: string;
  timeoutMs: number;
  readRetries: number;
}
export function validateMikroTikConfig(
  input: Record<string, unknown>,
): RouterConfig {
  const get = (key: string) =>
    typeof input[key] === 'string' ? (input[key] as string).trim() : '';
  const host = get('MIKROTIK_HOST'),
    legacy = get('MIKROTIK_BASE_URL');
  const username = get('MIKROTIK_USERNAME'),
    password = get('MIKROTIK_PASSWORD');
  const mode = get('MIKROTIK_API_MODE') || 'rest-https';
  if (mode !== 'rest-https')
    throw new Error('MIKROTIK_API_MODE must be rest-https');
  function integer(key: string, fallback: number, min: number, max: number) {
    const value =
      input[key] === undefined || input[key] === ''
        ? fallback
        : Number(input[key]);
    if (!Number.isInteger(value) || value < min || value > max)
      throw new Error(`${key} is out of range`);
    return value;
  }
  const port = integer('MIKROTIK_PORT', 443, 1, 65535);
  const timeoutMs = integer('MIKROTIK_TIMEOUT_MS', 8000, 100, 30000);
  const readRetries = integer('MIKROTIK_READ_RETRIES', 2, 0, 3);
  if (!host && !legacy && !username && !password)
    return { username, password, timeoutMs, readRetries };
  if ((!host && !legacy) || !username || !password)
    throw new Error(
      'MikroTik endpoint and credentials must be configured together',
    );
  if (/[\r\n:]/.test(username) || /[\r\n]/.test(password))
    throw new Error('Invalid MikroTik credentials');
  if (
    input.NODE_ENV === 'production' &&
    (/^(admin)$/i.test(username) ||
      /^(replace-with-|changeme|password$)/i.test(password))
  )
    throw new Error('Dedicated MikroTik production credentials are required');
  if (
    host &&
    !/^(?:[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?|\[[a-fA-F0-9:]+\])$/.test(
      host,
    )
  )
    throw new Error('MIKROTIK_HOST must be a hostname or IP address');
  let url: URL;
  try {
    url = new URL(legacy || `https://${host}:${port}`);
  } catch {
    throw new Error('Invalid MikroTik endpoint');
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error(
      'MikroTik requires an HTTPS origin without credentials or paths',
    );
  if (
    host &&
    legacy &&
    url.origin !== new URL(`https://${host}:${port}`).origin
  )
    throw new Error('MikroTik endpoint settings conflict');
  if (legacy && get('MIKROTIK_PORT') && Number(url.port || 443) !== port)
    throw new Error('MikroTik port settings conflict');
  // Private management addresses are intentional; TLS verification remains mandatory.
  if (input.NODE_TLS_REJECT_UNAUTHORIZED === '0')
    throw new Error('MikroTik requires certificate verification');
  return { baseUrl: url.origin, username, password, timeoutMs, readRetries };
}
@Injectable()
export class MikroTikConfig {
  readonly value: RouterConfig;
  constructor(config: ConfigService) {
    const keys = [
      'NODE_ENV',
      'NODE_TLS_REJECT_UNAUTHORIZED',
      'MIKROTIK_HOST',
      'MIKROTIK_BASE_URL',
      'MIKROTIK_PORT',
      'MIKROTIK_USERNAME',
      'MIKROTIK_PASSWORD',
      'MIKROTIK_API_MODE',
      'MIKROTIK_TIMEOUT_MS',
      'MIKROTIK_READ_RETRIES',
    ];
    this.value = validateMikroTikConfig(
      Object.fromEntries(keys.map(key => [key, config.get(key)])),
    );
  }
}
