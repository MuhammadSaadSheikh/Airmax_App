import { Logger, ServiceUnavailableException } from '@nestjs/common';
const logger = new Logger('ExternalProvider');
export async function providerCall<T>(
  provider: string,
  action: () => Promise<T>,
): Promise<T> {
  try {
    return await action();
  } catch {
    logger.warn(JSON.stringify({ event: 'provider.failed', provider }));
    throw new ServiceUnavailableException(
      'External service temporarily unavailable',
    );
  }
}
export async function sendHttp(
  provider: string,
  url: string,
  init: RequestInit,
): Promise<void> {
  await providerCall(provider, async () => {
    const response = await fetch(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error('Provider rejected request');
  });
}
export async function requestJson<T>(
  provider: string,
  url: string,
  init: RequestInit,
): Promise<T> {
  return providerCall(provider, async () => {
    const response = await fetch(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Provider rejected request');
    }
    return (await response.json()) as T;
  });
}
export function unavailable(): never {
  throw new ServiceUnavailableException('External service is not configured');
}
