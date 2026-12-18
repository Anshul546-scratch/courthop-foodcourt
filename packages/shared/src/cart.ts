import type { CartItem, CartSummary, OutletCartGroup } from './types.js';

const TAX_RATE = 0.05;
const PLATFORM_FEE_PER_ORDER_CENTS = 1500; // ₹15.00

export function formatMoney(cents: number, currency = 'INR'): string {
  const major = cents / 100;
  if (currency === 'USD') {
    return `$${major.toFixed(2)}`;
  }
  return Number.isInteger(major) ? `₹${major}` : `₹${major.toFixed(2)}`;
}

export function summarizeCart(items: CartItem[]): CartSummary {
  const byOutlet = new Map<string, OutletCartGroup>();

  for (const entry of items) {
    if (entry.quantity <= 0) continue;
    let group = byOutlet.get(entry.outlet.id);
    if (!group) {
      group = {
        outletId: entry.outlet.id,
        outletName: entry.outlet.name,
        stallCode: entry.outlet.stallCode,
        emoji: entry.outlet.emoji,
        estimatedPrepMins: entry.outlet.avgPrepMins,
        items: [],
        subtotalCents: 0,
      };
      byOutlet.set(entry.outlet.id, group);
    }
    group.items.push(entry);
    group.subtotalCents += entry.menuItem.priceCents * entry.quantity;
    group.estimatedPrepMins = Math.max(group.estimatedPrepMins, entry.menuItem.prepMins);
  }

  const groups = Array.from(byOutlet.values());
  const itemCount = groups.reduce(
    (sum, g) => sum + g.items.reduce((s, item) => s + item.quantity, 0),
    0,
  );
  const subtotalCents = groups.reduce((sum, g) => sum + g.subtotalCents, 0);
  const taxCents = Math.round(subtotalCents - subtotalCents / (1 + TAX_RATE));
  const platformFeeCents = groups.length > 0 ? PLATFORM_FEE_PER_ORDER_CENTS : 0;
  const totalCents = subtotalCents + platformFeeCents;

  return {
    groups,
    itemCount,
    outletCount: groups.length,
    subtotalCents,
    taxCents,
    platformFeeCents,
    totalCents,
  };
}
