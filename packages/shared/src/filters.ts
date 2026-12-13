import type { ExploreFilters, MenuItem, Outlet } from './types.js';

export function filterOutletsAndItems(
  outlets: Outlet[],
  items: MenuItem[],
  filters: ExploreFilters,
) {
  const outletMap = new Map(outlets.map((o) => [o.id, o]));
  const query = filters.search?.trim().toLowerCase() ?? '';

  const matchingOutlets = outlets.filter((outlet) => {
    if (filters.openOnly && !outlet.isOpen) return false;
    if (filters.outletIds.length > 0 && !filters.outletIds.includes(outlet.id)) {
      return false;
    }
    if (
      filters.cuisines.length > 0 &&
      !outlet.cuisines.some((c) => filters.cuisines.includes(c))
    ) {
      return false;
    }
    if (filters.maxPrepMins && outlet.avgPrepMins > filters.maxPrepMins) {
      return false;
    }
    return true;
  });

  const matchingItems = items
    .filter((item) => {
      const outlet = outletMap.get(item.outletId);
      if (!outlet) return false;
      if (filters.openOnly && !outlet.isOpen) return false;
      if (filters.outletIds.length > 0 && !filters.outletIds.includes(item.outletId)) {
        return false;
      }
      if (filters.cuisines.length > 0 && !filters.cuisines.includes(item.cuisine)) {
        return false;
      }
      if (filters.dietary.length > 0 && !filters.dietary.includes(item.dietaryType)) {
        return false;
      }
      if (filters.maxPrepMins && item.prepMins > filters.maxPrepMins) {
        return false;
      }
      if (filters.maxPriceCents && item.priceCents > filters.maxPriceCents) {
        return false;
      }
      if (query) {
        const haystack = `${item.name} ${item.description} ${item.cuisine} ${item.category} ${outlet.name} ${outlet.stallCode}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
    .map((item) => {
      const outlet = outletMap.get(item.outletId)!;
      return {
        ...item,
        outletName: outlet.name,
        stallCode: outlet.stallCode,
        outletOpen: outlet.isOpen,
      };
    });

  // Also refine outlets when search/dietary/price narrows down to outlets with matching dishes
  const outletIdsWithItems = new Set(matchingItems.map((i) => i.outletId));
  const hasItemSpecificFilter =
    Boolean(query) || filters.dietary.length > 0 || Boolean(filters.maxPriceCents);

  const finalOutlets = hasItemSpecificFilter
    ? matchingOutlets.filter(
        (o) =>
          outletIdsWithItems.has(o.id) ||
          (query &&
            `${o.name} ${o.tagline} ${o.cuisines.join(' ')}`.toLowerCase().includes(query)),
      )
    : matchingOutlets;

  return {
    outlets: finalOutlets,
    items: matchingItems,
  };
}
