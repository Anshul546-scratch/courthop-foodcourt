import { createFoodCourtClient } from '@foodcourt/shared';
import { getAuthToken } from './vendor-session';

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
  return createFoodCourtClient(getApiBaseUrl(), getAuthToken);
}

export const apiClient: ReturnType<typeof createFoodCourtClient> = {
  listMalls: () => client().listMalls(),
  listFoodCourtsByPincode: (pincode) => client().listFoodCourtsByPincode(pincode),
  submitVendorApplication: (payload) => client().submitVendorApplication(payload),
  loginVendor: (loginId, password) => client().loginVendor(loginId, password),
  getVendorProfile: () => client().getVendorProfile(),
  logoutVendor: () => client().logoutVendor(),
  createVendorMenuItem: (payload) => client().createVendorMenuItem(payload),
  createVendorStreamToken: () => client().createVendorStreamToken(),
  loginAdmin: (loginId, password) => client().loginAdmin(loginId, password),
  listVendorApplications: () => client().listVendorApplications(),
  decideVendorApplication: (applicationId, decision) =>
    client().decideVendorApplication(applicationId, decision),
  logoutAdmin: () => client().logoutAdmin(),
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
  outletStreamUrl: (outletId, token) => client().outletStreamUrl(outletId, token),
  orderStreamUrl: (orderId) => client().orderStreamUrl(orderId),
};
