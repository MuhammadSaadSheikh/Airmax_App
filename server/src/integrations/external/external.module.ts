import { EmailOtpService } from './email-otp.service';
import { Module } from '@nestjs/common';
import { MikroTikModule } from '../mikrotik/mikrotik.module';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { OTP_DELIVERY_PROVIDER } from '../../common/security/otp-delivery.provider';
import { ExternalConfig } from './external.config';
import {
  PAYMENT_PROVIDER,
  EMAIL_PROVIDER,
  SMS_PROVIDER,
  PUSH_PROVIDER,
  STORAGE_PROVIDER,
} from './providers';
import { StripePaymentProvider } from './stripe-payment.provider';
import { FcmPushProvider } from './fcm-push.provider';
import { AndroidGatewaySmsProvider } from './android-sms-gateway.provider';
import {
  CommunicationService,
  ExternalOtpDeliveryProvider,
  ResendEmailProvider,
  TwilioSmsProvider,
} from './communication.service';
import {
  ExternalNotificationService,
  OneSignalPushProvider,
} from './notification.service';
import { S3StorageProvider, StorageService } from './storage.service';
import { ExternalPaymentService } from './external-payment.service';
import { WebhookService } from './webhook.service';
import {
  CustomerCheckoutController,
  ExternalPaymentController,
  ExternalWebhookController,
} from './external.controller';
@Module({
  imports: [MikroTikModule],
  controllers: [
    ExternalPaymentController,
    CustomerCheckoutController,
    ExternalWebhookController,
  ],
  providers: [
    EmailOtpService,
    ExternalConfig,
    StripePaymentProvider,
    ResendEmailProvider,
    TwilioSmsProvider,
    AndroidGatewaySmsProvider,
    ExternalOtpDeliveryProvider,
    OneSignalPushProvider,
    FcmPushProvider,
    S3StorageProvider,
    { provide: PAYMENT_PROVIDER, useExisting: StripePaymentProvider },
    { provide: EMAIL_PROVIDER, useExisting: ResendEmailProvider },
    { provide: SMS_PROVIDER, useExisting: TwilioSmsProvider },
    {
      provide: PUSH_PROVIDER,
      inject: [ExternalConfig, OneSignalPushProvider, FcmPushProvider],
      useFactory: (
        config: ExternalConfig,
        oneSignal: OneSignalPushProvider,
        fcm: FcmPushProvider,
      ) => (config.get('PUSH_PROVIDER') === 'fcm' ? fcm : oneSignal),
    },
    { provide: STORAGE_PROVIDER, useExisting: S3StorageProvider },
    {
      provide: OTP_DELIVERY_PROVIDER,
      useExisting: ExternalOtpDeliveryProvider,
    },
    CommunicationService,
    ExternalNotificationService,
    StorageService,
    ExternalPaymentService,
    WebhookService,
    JwtAuthGuard,
    RolesGuard,
  ],
  exports: [
    EmailOtpService,
    OTP_DELIVERY_PROVIDER,
    ExternalOtpDeliveryProvider,
    CommunicationService,
    ExternalNotificationService,
    StorageService,
    ExternalPaymentService,
    ExternalConfig,
    PUSH_PROVIDER,
  ],
})
export class ExternalModule {}
