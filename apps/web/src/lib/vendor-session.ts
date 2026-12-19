const VENDOR_SESSION_KEY = 'shophop_vendor_session';
const ADMIN_SESSION_KEY = 'shophop_admin_session';
const CUSTOMER_SESSION_KEY = 'shophop_customer_session';

export function getVendorSession(): string | null {
  return window.sessionStorage.getItem(VENDOR_SESSION_KEY);
}

export function setVendorSession(token: string): void {
  window.sessionStorage.setItem(VENDOR_SESSION_KEY, token);
}

export function clearVendorSession(): void {
  window.sessionStorage.removeItem(VENDOR_SESSION_KEY);
}

export function getAdminSession(): string | null {
  return window.sessionStorage.getItem(ADMIN_SESSION_KEY);
}

export function setAdminSession(token: string): void {
  window.sessionStorage.setItem(ADMIN_SESSION_KEY, token);
}

export function clearAdminSession(): void {
  window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
}

export function getCustomerSession(): string | null {
  return window.sessionStorage.getItem(CUSTOMER_SESSION_KEY);
}

export function setCustomerSession(token: string): void {
  window.sessionStorage.setItem(CUSTOMER_SESSION_KEY, token);
}

export function clearCustomerSession(): void {
  window.sessionStorage.removeItem(CUSTOMER_SESSION_KEY);
}

export function getAuthToken(path?: string): string | null {
  if (typeof window === 'undefined') return null;
  if (path?.startsWith('/api/customer/') || path?.startsWith('/api/orders') || path?.startsWith('/api/payments/')) {
    return getCustomerSession();
  }
  if (path?.startsWith('/api/vendor/')) return getVendorSession();
  if (path?.startsWith('/api/admin/')) return getAdminSession();
  return null;
}
