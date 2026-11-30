/** Marks a card payment that was charged after its invoice was already paid. */
export const DUPLICATE_PAYMENT_EVENT = 'DUPLICATE_PAYMENT';
export const DUPLICATE_PAYMENT_REASON =
  'Duplicate payment: the invoice was already paid. Refund required.';
