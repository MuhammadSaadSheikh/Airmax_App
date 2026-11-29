import { Module } from '@nestjs/common';
import { MikroTikConfig } from './mikrotik.config';
import { MIKROTIK_PROVIDER } from './mikrotik.interface';
import { MikroTikRestProvider } from './mikrotik.provider';
import { MikroTikService } from './mikrotik.service';
import { NetworkService } from './network.service';
import { SubscriptionNetworkSync } from './subscription-network-sync.service';
@Module({
  providers: [
    MikroTikConfig,
    MikroTikRestProvider,
    { provide: MIKROTIK_PROVIDER, useExisting: MikroTikRestProvider },
    MikroTikService,
    NetworkService,
    SubscriptionNetworkSync,
  ],
  exports: [NetworkService, SubscriptionNetworkSync],
})
export class MikroTikModule {}
