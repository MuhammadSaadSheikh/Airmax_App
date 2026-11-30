jest.mock('react-native-css-interop/jsx-runtime', () =>
  jest.requireActual('react/jsx-runtime'),
);
// Shared components pull in navigation and native modules; plain hosts keep
// this test about the cards' own logic.
jest.mock('@/components', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const host =
    (name: string) =>
    ({ children }: { children?: React.ReactNode }) =>
      React.createElement(name, null, children);
  const button = ({ title }: { title: string }) =>
    React.createElement('Button', null, title);
  return {
    AppIcon: host('Icon'),
    AppText: host('Text'),
    GradientBackground: host('Gradient'),
    Surface: host('Surface'),
    StatusBadge: host('Badge'),
    PrimaryButton: button,
    SecondaryButton: button,
  };
});

import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { CurrentBillCard } from '@/features/billing/components/CurrentBillCard';
import { CurrentPlanCard } from '@/features/customer/components/CurrentPlanCard';
import type { CurrentBillSnapshot } from '@/services/billing';
import type { CurrentPlan } from '@/services/network';

async function render(element: React.ReactElement) {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(element);
  });
  return renderer;
}

const texts = (renderer: ReactTestRenderer) =>
  renderer.root
    .findAll(node => typeof node.props.children === 'string')
    .map(node => node.props.children as string);

function bill(currentAmount: number): CurrentBillSnapshot {
  return {
    invoice: { id: 'invoice-1' },
    summary: {
      currentAmount,
      status: currentAmount > 0 ? 'pending' : 'paid',
      dueDate: '2027-01-05T00:00:00.000Z',
      daysRemaining: 7,
    },
  } as unknown as CurrentBillSnapshot;
}

const plan: CurrentPlan = {
  id: 'package-1',
  name: 'Fiber 30',
  speedMbps: 30,
  monthlyPrice: 3000,
  expiryDate: 'No scheduled expiry',
  remainingDays: 0,
  openEnded: true,
};

describe('customer home cards', () => {
  it('offers Pay now only while something is due', async () => {
    const due = await render(
      <CurrentBillCard
        bill={bill(3000)}
        onPay={jest.fn()}
        onInvoice={jest.fn()}
      />,
    );
    expect(texts(due)).toContain('Pay now');

    const settled = await render(
      <CurrentBillCard
        bill={bill(0)}
        onPay={jest.fn()}
        onInvoice={jest.fn()}
      />,
    );
    expect(texts(settled)).not.toContain('Pay now');
    expect(texts(settled)).toEqual(
      expect.arrayContaining(['Nothing due', 'View invoice']),
    );
  });

  it.each([
    ['an open-ended subscription', plan, 'No expiry'],
    [
      'an expired one',
      { ...plan, openEnded: false, expired: true, expiryDate: '1 Nov 2026' },
      'Expired',
    ],
    [
      'one with days left',
      { ...plan, openEnded: false, remainingDays: 12 },
      '12 days left',
    ],
  ])('labels %s', async (_case, value, label) => {
    const card = await render(
      <CurrentPlanCard
        plan={value}
        onUpgrade={jest.fn()}
        onRenew={jest.fn()}
      />,
    );
    expect(texts(card)).toContain(label);
    expect(texts(card)).not.toContain('Ends today');
  });
});
