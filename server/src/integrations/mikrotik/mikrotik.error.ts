import { ServiceUnavailableException } from '@nestjs/common';
import type { NetworkErrorCode } from './mikrotik.types';
export class MikroTikError extends ServiceUnavailableException {
  constructor(readonly code: NetworkErrorCode) {
    super({ message: 'Network operation could not be completed', code });
  }
}
