export class PaymentCancelledError extends Error {
  constructor() {
    super('Payment was cancelled.');
    this.name = 'PaymentCancelledError';
  }
}

export class PaymentSheetFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentSheetFailedError';
  }
}
