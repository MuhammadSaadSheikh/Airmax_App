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
