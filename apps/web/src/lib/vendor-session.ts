const VENDOR_SESSION_KEY = 'shophop_vendor_session';
const ADMIN_SESSION_KEY = 'shophop_admin_session';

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

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return getVendorSession() ?? getAdminSession();
}
