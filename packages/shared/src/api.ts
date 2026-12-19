import type {
  CheckoutRequest,
  CheckoutResponse,
  ConfirmPaymentRequest,
  CustomerIdentity,
  CreateMenuItemRequest,
  ExploreFilters,
  ExploreResponse,
  Mall,
  OrderStatus,
  OutletOrderRecord,
  ParentOrder,
  AdminOverview,
  VendorReport,
  VendorApplication,
  VendorApplicationRequest,
  VendorProfile,
} from './types.js';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function createFoodCourtClient(
  baseUrl: string,
  getAuthToken?: (path?: string) => string | null,
) {
  const root = baseUrl.replace(/\/$/, '');

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const token = getAuthToken?.(path);
    const res = await fetch(`${root}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      let message = `Request failed (${res.status})`;
      try {
        const body = (await res.json()) as { error?: string };
        if (body.error) message = body.error;
      } catch {
        // Ignore invalid JSON error bodies
      }
      throw new ApiError(res.status, message);
    }
    return (await res.json()) as T;
  }

  return {
    listMalls: () => request<{ malls: Mall[] }>('/api/malls'),
    listNearbyFoodCourts: (latitude: number, longitude: number) =>
      request<{ foodCourts: Array<Mall & { distanceKm: number }> }>(
        `/api/malls/nearby?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}`,
      ),
    listFoodCourtsByPincode: (pincode: string) =>
      request<{ foodCourts: Mall[] }>(
        `/api/vendor/food-courts?pincode=${encodeURIComponent(pincode)}`,
      ),
    getVendorMenuSuggestions: () =>
      request<{ cuisines: string[]; ingredients: string[] }>('/api/vendor/menu-suggestions'),
    submitVendorApplication: (payload: VendorApplicationRequest) =>
      request<{ application: VendorApplication }>('/api/vendor/applications', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    loginVendor: (loginId: string, password: string) =>
      request<
        | { token: string; status: 'PENDING'; profile: null }
        | { token: string; status: 'APPROVED'; profile: VendorProfile }
      >('/api/vendor/login', {
        method: 'POST',
        body: JSON.stringify({ loginId, password }),
      }),
    getVendorApplicationStatus: () =>
      request<{ outletName: string; status: 'PENDING' | 'APPROVED' | 'REJECTED' }>('/api/vendor/application-status'),
    getVendorProfile: () => request<{ profile: VendorProfile }>('/api/vendor/me'),
    logoutVendor: () => request<{ ok: boolean }>('/api/vendor/logout', { method: 'POST' }),
    updateVendorMenuAvailability: (menuItemId: string, isAvailable: boolean) =>
      request<{ menuItem: VendorProfile['menuItems'][number] }>(
        `/api/vendor/menu-items/${encodeURIComponent(menuItemId)}/availability`,
        { method: 'PATCH', body: JSON.stringify({ isAvailable }) },
      ),
    listVendorOrders: (from?: string) =>
      request<{ orders: OutletOrderRecord[] }>(
        `/api/vendor/orders${from ? `?from=${encodeURIComponent(from)}` : ''}`,
      ),
    getVendorReport: (from: string, to: string) =>
      request<{ report: VendorReport }>(
        `/api/vendor/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      ),
    listVendorReportOrders: (from: string, to: string) =>
      request<{ orders: OutletOrderRecord[] }>(
        `/api/vendor/reports/orders?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      ),
    createVendorMenuItem: (payload: CreateMenuItemRequest) =>
      request<{ menuItem: VendorProfile['menuItems'][number] }>('/api/vendor/menu-items', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    uploadVendorMenuImage: (mimeType: string, imageData: string) =>
      request<{ path: string }>('/api/vendor/menu-images', {
        method: 'POST',
        body: JSON.stringify({ mimeType, imageData }),
      }),
    createVendorStreamToken: () =>
      request<{ token: string }>('/api/vendor/stream-token', { method: 'POST' }),
    loginAdmin: (loginId: string, password: string) =>
      request<{ token: string }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ loginId, password }),
      }),
    listVendorApplications: () =>
      request<{ applications: VendorApplication[] }>('/api/admin/applications'),
    decideVendorApplication: (applicationId: string, decision: 'APPROVED' | 'REJECTED') =>
      request<{ application: VendorApplication }>(
        `/api/admin/applications/${encodeURIComponent(applicationId)}`,
        { method: 'PATCH', body: JSON.stringify({ decision }) },
      ),
    logoutAdmin: () => request<{ ok: boolean }>('/api/admin/logout', { method: 'POST' }),
    getAdminOverview: () => request<{ overview: AdminOverview }>('/api/admin/overview'),
    requestCustomerOtp: (type: 'email' | 'mobile', contact: string) =>
      request<{ ok: boolean; expiresInSeconds: number; testCode?: string }>('/api/customer/otp/request', {
        method: 'POST',
        body: JSON.stringify({ type, contact }),
      }),
    verifyCustomerOtp: (type: 'email' | 'mobile', contact: string, code: string) =>
      request<{ token: string; customer: CustomerIdentity }>('/api/customer/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ type, contact, code }),
      }),
    getCustomer: () =>
      request<{ customer: CustomerIdentity }>('/api/customer/me'),
    logoutCustomer: () =>
      request<{ ok: boolean }>('/api/customer/logout', { method: 'POST' }),
    listCustomerOrders: () =>
      request<{ orders: ParentOrder[] }>('/api/customer/orders'),

    exploreMall: (filters: ExploreFilters) => {
      const params = new URLSearchParams();
      if (filters.search) params.set('search', filters.search);
      if (filters.cuisines.length) params.set('cuisines', filters.cuisines.join(','));
      if (filters.outletIds.length) params.set('outlets', filters.outletIds.join(','));
      if (filters.dietary.length) params.set('dietary', filters.dietary.join(','));
      if (filters.maxPrepMins) params.set('maxPrepMins', String(filters.maxPrepMins));
      if (filters.maxPriceCents) params.set('maxPriceCents', String(filters.maxPriceCents));
      if (filters.openOnly) params.set('openOnly', 'true');
      const qs = params.toString();
      return request<ExploreResponse>(
        `/api/malls/${encodeURIComponent(filters.mallId)}/explore${qs ? `?${qs}` : ''}`,
      );
    },

    checkout: (payload: CheckoutRequest) =>
      request<CheckoutResponse>('/api/orders/checkout', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    confirmPayment: (payload: ConfirmPaymentRequest) =>
      request<{ order: ParentOrder }>('/api/payments/confirm', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    getOrder: (orderId: string) =>
      request<{ order: ParentOrder }>(`/api/orders/${encodeURIComponent(orderId)}`),

    createOrderStreamToken: (orderId: string) =>
      request<{ token: string }>(`/api/orders/${encodeURIComponent(orderId)}/stream-token`, { method: 'POST' }),

    listRecentOrders: () => request<{ orders: ParentOrder[] }>('/api/orders'),

    getOutletOrderBook: (outletId: string) =>
      request<{ orders: OutletOrderRecord[] }>(
        `/api/vendor/outlets/${encodeURIComponent(outletId)}/orders`,
      ),

    updateOutletOrderStatus: (outletOrderId: string, status: OrderStatus) =>
      request<{ outletOrder: OutletOrderRecord }>(
        `/api/vendor/orders/${encodeURIComponent(outletOrderId)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        },
      ),

    toggleOutletOpen: (outletId: string, isOpen: boolean) =>
      request<{ ok: boolean; isOpen: boolean }>(
        `/api/vendor/outlets/${encodeURIComponent(outletId)}/availability`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isOpen }),
        },
      ),

    outletStreamUrl: (outletId: string, token: string) =>
      `${root}/api/stream/outlet/${encodeURIComponent(outletId)}?token=${encodeURIComponent(token)}`,

    orderStreamUrl: (orderId: string, token: string) =>
      `${root}/api/stream/order/${encodeURIComponent(orderId)}?token=${encodeURIComponent(token)}`,
  };
}
