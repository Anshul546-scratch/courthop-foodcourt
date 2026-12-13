import type {
  CheckoutRequest,
  CheckoutResponse,
  ConfirmPaymentRequest,
  ExploreFilters,
  ExploreResponse,
  Mall,
  OrderStatus,
  OutletOrderRecord,
  ParentOrder,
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

export function createFoodCourtClient(baseUrl: string) {
  const root = baseUrl.replace(/\/$/, '');

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${root}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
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

    outletStreamUrl: (outletId: string) =>
      `${root}/api/stream/outlet/${encodeURIComponent(outletId)}`,

    orderStreamUrl: (orderId: string) =>
      `${root}/api/stream/order/${encodeURIComponent(orderId)}`,
  };
}
