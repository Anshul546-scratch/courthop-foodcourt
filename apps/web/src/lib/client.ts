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
  listNearbyFoodCourts: (latitude, longitude) => client().listNearbyFoodCourts(latitude, longitude),
  listFoodCourtsByPincode: (pincode) => client().listFoodCourtsByPincode(pincode),
  getVendorMenuSuggestions: () => client().getVendorMenuSuggestions(),
  submitVendorApplication: (payload) => client().submitVendorApplication(payload),
  loginVendor: (loginId, password) => client().loginVendor(loginId, password),
  getVendorApplicationStatus: () => client().getVendorApplicationStatus(),
  getVendorProfile: () => client().getVendorProfile(),
  logoutVendor: () => client().logoutVendor(),
  updateVendorMenuAvailability: (menuItemId, isAvailable) =>
    client().updateVendorMenuAvailability(menuItemId, isAvailable),
  listVendorOrders: (from) => client().listVendorOrders(from),
  getVendorReport: (from, to) => client().getVendorReport(from, to),
  listVendorReportOrders: (from, to) => client().listVendorReportOrders(from, to),
  createVendorMenuItem: (payload) => client().createVendorMenuItem(payload),
  uploadVendorMenuImage: (mimeType, imageData) => client().uploadVendorMenuImage(mimeType, imageData),
  createVendorStreamToken: () => client().createVendorStreamToken(),
  loginAdmin: (loginId, password) => client().loginAdmin(loginId, password),
  listVendorApplications: () => client().listVendorApplications(),
  decideVendorApplication: (applicationId, decision) =>
    client().decideVendorApplication(applicationId, decision),
  logoutAdmin: () => client().logoutAdmin(),
  getAdminOverview: () => client().getAdminOverview(),
  requestCustomerOtp: (type, contact) => client().requestCustomerOtp(type, contact),
  verifyCustomerOtp: (type, contact, code) =>
    client().verifyCustomerOtp(type, contact, code),
  getCustomer: () => client().getCustomer(),
  logoutCustomer: () => client().logoutCustomer(),
  listCustomerOrders: () => client().listCustomerOrders(),
  exploreMall: (filters) => client().exploreMall(filters),
  checkout: (payload) => client().checkout(payload),
  confirmPayment: (payload) => client().confirmPayment(payload),
  getOrder: (orderId) => client().getOrder(orderId),
  createOrderStreamToken: (orderId) => client().createOrderStreamToken(orderId),
  listRecentOrders: () => client().listRecentOrders(),
  getOutletOrderBook: (outletId) => client().getOutletOrderBook(outletId),
  updateOutletOrderStatus: (outletOrderId, status) =>
    client().updateOutletOrderStatus(outletOrderId, status),
  toggleOutletOpen: (outletId, isOpen) =>
    client().toggleOutletOpen(outletId, isOpen),
  outletStreamUrl: (outletId, token) => client().outletStreamUrl(outletId, token),
  orderStreamUrl: (orderId, token) => client().orderStreamUrl(orderId, token),
};
