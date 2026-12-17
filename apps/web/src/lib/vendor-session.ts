const VENDOR_SESSION_KEY = 'shophop_vendor_session';

export function getVendorSession(): string | null {
  return window.sessionStorage.getItem(VENDOR_SESSION_KEY);
}

export function setVendorSession(contact: string): void {
  window.sessionStorage.setItem(VENDOR_SESSION_KEY, contact);
}

export function clearVendorSession(): void {
  window.sessionStorage.removeItem(VENDOR_SESSION_KEY);
}
