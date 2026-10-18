/* eslint-env jest */
// The Stripe SDK needs its native module; tests use the package's own mock.
jest.mock('@stripe/stripe-react-native', () =>
  require('@stripe/stripe-react-native/jest/mock.js'),
);
