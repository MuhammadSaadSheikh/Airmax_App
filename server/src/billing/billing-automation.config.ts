import type { ConfigService } from '@nestjs/config';

export interface BillingAutomationConfig {
  /** Runs the scheduler in this process; manual runs work either way. */
  enabled: boolean;
  intervalMinutes: number;
  /** Issue the next invoice this many days before the current period ends. */
  invoiceLeadDays: number;
  /** New invoices are due this many days after their period starts. */
  paymentTermsDays: number;
  /** Suspending service is a separate, explicit decision. */
  suspensionEnabled: boolean;
  /** Days an invoice may stay overdue before service is suspended. */
  suspensionGraceDays: number;
}

function flag(config: ConfigService, key: string): boolean {
  const value = String(config.get(key) ?? 'false')
    .trim()
    .toLowerCase();
  if (value !== 'true' && value !== 'false')
    throw new Error(`${key} must be true or false`);
  return value === 'true';
}

function wholeNumber(
  config: ConfigService,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = Number(config.get(key) ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(`${key} must be an integer between ${min} and ${max}`);
  return value;
}

export function loadBillingAutomationConfig(
  config: ConfigService,
): BillingAutomationConfig {
  return {
    enabled: flag(config, 'BILLING_AUTOMATION_ENABLED'),
    intervalMinutes: wholeNumber(
      config,
      'BILLING_AUTOMATION_INTERVAL_MINUTES',
      15,
      1,
      1440,
    ),
    invoiceLeadDays: wholeNumber(config, 'BILLING_INVOICE_LEAD_DAYS', 5, 0, 60),
    paymentTermsDays: wholeNumber(
      config,
      'BILLING_PAYMENT_TERMS_DAYS',
      7,
      0,
      60,
    ),
    suspensionEnabled: flag(config, 'BILLING_SUSPENSION_ENABLED'),
    suspensionGraceDays: wholeNumber(
      config,
      'BILLING_SUSPENSION_GRACE_DAYS',
      7,
      0,
      90,
    ),
  };
}
