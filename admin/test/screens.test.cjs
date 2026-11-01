require('./register.cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const Module = require('node:module');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
let state;
const load = Module._load;
Module._load = function (name, parent, main) {
  if (name === '@/lib/use-api')
    return {
      useApi: path => {
        state.requested = path;
        return state;
      },
    };
  return load.call(this, name, parent, main);
};
const { Foundation } = require('../components/foundation.tsx');
const CustomerPage = require('../app/(dashboard)/customers/page.tsx').default;
const ComplaintPage = require('../app/(dashboard)/complaints/page.tsx').default;
const PaymentPage = require('../app/(dashboard)/payments/page.tsx').default;
const PackagePage = require('../app/(dashboard)/packages/page.tsx').default;
const render = Component =>
  renderToStaticMarkup(React.createElement(Component));
test('overview renders five backend metrics without static trends', () => {
  state = {
    data: {
      customers: 5,
      subscriptions: 4,
      revenue: '500.25',
      complaints: 2,
      technicians: 3,
    },
  };
  const html = render(Foundation);
  assert.equal(state.requested, '/reports/foundation');
  for (const text of [
    'customers',
    'subscriptions',
    '500.25',
    'complaints',
    'technicians',
  ])
    assert.ok(html.includes(text));
  assert.ok(!html.includes('8.42M'));
  assert.ok(!html.includes('99.92%'));
});
test('customer loading, failure, empty and populated states use the existing table shell', () => {
  state = { loading: true };
  assert.match(render(CustomerPage), /Loading/);
  state = { error: 'Network unavailable' };
  assert.match(render(CustomerPage), /role="alert"/);
  state = { data: [] };
  assert.match(render(CustomerPage), /No records found/);
  state = {
    data: [
      {
        id: 'customer-id',
        name: 'Live Customer',
        accountNumber: 'ACC-1',
        connectionId: null,
        phone: '+923001234567',
        status: 'ACTIVE',
      },
    ],
  };
  const html = render(CustomerPage);
  assert.match(html, /Live Customer/);
  assert.match(html, /\/customers\/customer-id/);
  assert.match(html, /Search name, account, connection or phone/);
  assert.equal(state.requested, '/admin/customers?limit=25');
});
test('complaint and payment rows consume their actual summary DTO fields', () => {
  state = {
    data: [
      {
        id: 'ticket',
        ticketNumber: 123,
        customer: { name: 'Live Customer' },
        title: null,
        category: 'NO_INTERNET',
        technician: null,
        status: 'ASSIGNED',
      },
    ],
  };
  const complaint = render(ComplaintPage);
  assert.match(complaint, /NO_INTERNET/);
  assert.match(complaint, /Unassigned/);
  assert.match(complaint, /ASSIGNED/);
  state = {
    data: [
      {
        id: 'payment',
        invoiceNumber: 'INV-1',
        customer: { name: 'Payer' },
        amount: '45.01',
        paymentMethod: 'BANK_TRANSFER',
        status: 'SUCCESS',
      },
    ],
  };
  const payment = render(PaymentPage);
  assert.match(payment, /INV-1/);
  assert.match(payment, /45.01/);
  assert.match(payment, /BANK_TRANSFER/);
});
test('package screen renders prices and billing periods instead of invented subscriber counts', () => {
  state = {
    data: [
      {
        id: 'package',
        name: 'Live Package',
        speedMbps: 75,
        price: '1500',
        billingPeriod: 'MONTHLY',
        status: 'ACTIVE',
      },
    ],
  };
  const html = render(PackagePage);
  assert.match(html, /Live Package/);
  assert.match(html, /75 Mbps/);
  assert.match(html, /MONTHLY/);
  assert.ok(!html.includes('Subscribers'));
});
