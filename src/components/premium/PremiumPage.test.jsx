// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ isPremium: false, profile: { plan: 'free' } }) }));
vi.mock('../../services/couponService', () => ({ redeemCoupon: vi.fn() }));
vi.mock('../../services/paymentService', () => ({ startCheckout: vi.fn(), requestPurchaseInquiry: vi.fn() }));

import CheckoutPage from './CheckoutPage';
import PremiumPage from './PremiumPage';
import { PREMIUM_FEATURES } from '../../utils/constants';

describe('what Premium includes', () => {
  let root;
  beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });
  const render = (page) => {
    root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() => root.render(<MemoryRouter>{page}</MemoryRouter>));
  };

  it('names the simulator next to the price and in the comparison, for Premium only', () => {
    render(<PremiumPage />);
    expect(document.body.textContent).toContain('סימולטור מסחר: סוחרים על גרף מהעבר נר אחרי נר, עם AI');
    const feature = PREMIUM_FEATURES.find((f) => f.title.startsWith('סימולטור'));
    expect(feature).toMatchObject({ free: '—', premium: 'כלול' });
    expect(document.body.textContent).toContain(feature.title);
  });

  it('gives every feature of the comparison an icon', () => {
    render(<PremiumPage />);
    for (const { title } of PREMIUM_FEATURES) {
      const cell = [...document.querySelectorAll('*')].filter((el) => el.textContent.trim() === title && el.children.length === 0)[0];
      expect(cell, title).toBeDefined();
      expect(cell.parentElement.querySelector('svg'), title).not.toBeNull();
    }
  });

  it('names it before paying too', () => {
    render(<CheckoutPage />);
    expect(document.querySelector('details').textContent).toContain('סימולטור מסחר');
  });
});
