import { Module } from '@nestjs/common';
import { MikroTikConfig } from './mikrotik.config';
import { MIKROTIK_PROVIDER } from './mikrotik.interface';
import { MikroTikRestProvider } from './mikrotik.provider';
import { MikroTikService } from './mikrotik.service';
import { NetworkService } from './network.service';
@Module({
  providers: [
    MikroTikConfig,
    MikroTikRestProvider,
    { provide: MIKROTIK_PROVIDER, useExisting: MikroTikRestProvider },
    MikroTikService,
    NetworkService,
  ],
  exports: [NetworkService],
})
export class MikroTikModule {}
