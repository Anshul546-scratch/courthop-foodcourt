import { createFoodCourtClient } from '@foodcourt/shared';

declare global {
  interface Window {
    __COURTHOP_API_URL__?: string;
  }
}

export function resolveServerApiUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (process.env.API_URL) {
    return process.env.API_URL;
  }
  const apiHost = process.env.API_HOST;
  if (apiHost) {
    if (apiHost.startsWith('http://') || apiHost.startsWith('https://')) {
      return apiHost;
    }
    return apiHost.includes('.')
      ? `https://${apiHost}`
      : `http://${apiHost}:4000`;
  }
  return 'http://localhost:4000';
}

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined' && window.__COURTHOP_API_URL__) {
    return window.__COURTHOP_API_URL__;
  }
  return resolveServerApiUrl();
}

function client() {
  return createFoodCourtClient(getApiBaseUrl());
}

export const apiClient: ReturnType<typeof createFoodCourtClient> = {
  listMalls: () => client().listMalls(),
  exploreMall: (filters) => client().exploreMall(filters),
  checkout: (payload) => client().checkout(payload),
  confirmPayment: (payload) => client().confirmPayment(payload),
  getOrder: (orderId) => client().getOrder(orderId),
  listRecentOrders: () => client().listRecentOrders(),
  getOutletOrderBook: (outletId) => client().getOutletOrderBook(outletId),
  updateOutletOrderStatus: (outletOrderId, status) =>
    client().updateOutletOrderStatus(outletOrderId, status),
  toggleOutletOpen: (outletId, isOpen) =>
    client().toggleOutletOpen(outletId, isOpen),
  outletStreamUrl: (outletId) => client().outletStreamUrl(outletId),
  orderStreamUrl: (orderId) => client().orderStreamUrl(orderId),
};
