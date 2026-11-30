export * from './animation';
export * from './colors';
export * from './gradients';
export * from './layout';
export * from './radius';
export * from './shadows';
export * from './spacing';
export * from './typography';

export const money = (value: number) => `Rs. ${value.toLocaleString('en-PK')}`;

/** '2026-08-25T23:59:59Z' → '25 Aug 2026'; anything unparseable is shown as is. */
export const formatDate = (value: string | null | undefined) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
};

/** Short ticket label: 'complaint-2054' → '#2054', a UUID → '#3F2A9C1B'. */
export const ticketLabel = (id: string) => {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id))
    return `#${id.slice(0, 8).toUpperCase()}`;
  const digits = /(\d+)$/.exec(id)?.[1];
  return digits ? `#${digits}` : id;
};

/** 'STRIPE_CARD' / 'card' → 'Stripe card payment' / 'Card payment'. */
export const paymentTitle = (method: string) => {
  const words = method.replace(/_/g, ' ').trim().toLowerCase();
  const label = words.charAt(0).toUpperCase() + words.slice(1);
  return /payment/i.test(label) ? label : `${label} payment`;
};
