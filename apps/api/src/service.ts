import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  type AdminOverview,
  type CreateMenuItemRequest,
  filterOutletsAndItems,
  type CheckoutRequest,
  type CheckoutResponse,
  type ConfirmPaymentRequest,
  type DietaryType,
  type ExploreFilters,
  type ExploreResponse,
  type Mall,
  type MenuItem,
  type OrderItemRecord,
  type OrderStatus,
  type Outlet,
  type OutletOrderRecord,
  type ParentOrder,
  type PaymentMethod,
  type PaymentRecord,
  type PaymentStatus,
  type VendorApplication,
  type VendorApplicationRequest,
  type VendorProfile,
  type VendorReport,
} from '@foodcourt/shared';
import type { PaymentProvider } from './payments.js';
import type { OrderEventHub } from './sse.js';
import { hashPassword, issueSession, verifyPassword } from './auth.js';

const TAX_RATE = 0.05;
const PLATFORM_FEE_CENTS = 1500;

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  NEW: ['ACCEPTED', 'PREPARING', 'REJECTED'],
  ACCEPTED: ['PREPARING', 'READY_FOR_PICKUP', 'REJECTED'],
  PREPARING: ['READY_FOR_PICKUP'],
  READY_FOR_PICKUP: ['COMPLETED'],
  COMPLETED: [],
  REJECTED: [],
};

interface CartSnapshotItem {
  menuItemId: string;
  outletId: string;
  outletName: string;
  stallCode: string;
  itemName: string;
  quantity: number;
  unitPriceCents: number;
  prepMins: number;
  notes?: string;
}

export class ServiceError extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'ServiceError';
  }
}

export class FoodCourtService {
  constructor(
    private db: DatabaseSync,
    private paymentProvider: PaymentProvider,
    private hub: OrderEventHub,
  ) {}

  listMalls(): Mall[] {
    const rows = this.db
      .prepare('SELECT id, name, city, pincode, address, floor_summary, open_hours, currency, latitude, longitude FROM malls ORDER BY name')
      .all() as Array<{
      id: string;
      name: string;
      city: string;
      pincode: string;
      address: string;
      floor_summary: string;
      open_hours: string;
      currency: string;
      latitude: number | null;
      longitude: number | null;
    }>;

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      pincode: r.pincode,
      address: r.address,
      floorSummary: r.floor_summary,
      openHours: r.open_hours,
      currency: r.currency,
      latitude: r.latitude,
      longitude: r.longitude,
    }));
  }

  listNearbyFoodCourts(latitude: number, longitude: number): Array<Mall & { distanceKm: number }> {
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new ServiceError(400, 'A valid latitude and longitude are required');
    }
    return this.listMalls()
      .filter((mall): mall is Mall & { latitude: number; longitude: number } =>
        typeof mall.latitude === 'number' && typeof mall.longitude === 'number')
      .map((mall) => ({
        ...mall,
        distanceKm: Math.round(haversineKm(latitude, longitude, mall.latitude, mall.longitude) * 10) / 10,
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }

  exploreMall(filters: ExploreFilters): ExploreResponse {
    const mallRow = this.db
      .prepare('SELECT id, name, city, pincode, address, floor_summary, open_hours, currency, latitude, longitude FROM malls WHERE id = ?')
      .get(filters.mallId) as
      | {
          id: string;
          name: string;
          city: string;
          pincode: string;
          address: string;
          floor_summary: string;
          open_hours: string;
          currency: string;
          latitude: number | null;
          longitude: number | null;
        }
      | undefined;

    if (!mallRow) {
      throw new ServiceError(404, 'Mall not found');
    }

    const mall: Mall = {
      id: mallRow.id,
      name: mallRow.name,
      city: mallRow.city,
      pincode: mallRow.pincode,
      address: mallRow.address,
      floorSummary: mallRow.floor_summary,
      openHours: mallRow.open_hours,
      currency: mallRow.currency,
      latitude: mallRow.latitude,
      longitude: mallRow.longitude,
    };

    const outletRows = this.db
      .prepare(
        `SELECT id, mall_id, name, address, slug, stall_code, tagline, cuisines_json,
                cuisine_subcategories_json,
                rating, review_count, avg_prep_mins, is_open, banner_color, emoji
         FROM outlets WHERE mall_id = ? ORDER BY stall_code`,
      )
      .all(filters.mallId) as Array<{
      id: string;
      mall_id: string;
      name: string;
      address: string;
      slug: string;
      stall_code: string;
      tagline: string;
      cuisines_json: string;
      cuisine_subcategories_json: string;
      rating: number;
      review_count: number;
      avg_prep_mins: number;
      is_open: number;
      banner_color: string;
      emoji: string;
    }>;

    const outlets: Outlet[] = outletRows.map((o) => ({
      id: o.id,
      mallId: o.mall_id,
      name: o.name,
      address: o.address,
      slug: o.slug,
      stallCode: o.stall_code,
      tagline: o.tagline,
      cuisines: JSON.parse(o.cuisines_json) as string[],
      cuisineSubcategories: JSON.parse(o.cuisine_subcategories_json) as Record<string, string[]>,
      rating: o.rating,
      reviewCount: o.review_count,
      avgPrepMins: o.avg_prep_mins,
      isOpen: Boolean(o.is_open),
      bannerColor: o.banner_color,
      emoji: o.emoji,
    }));

    const itemRows = this.db
      .prepare(
        `SELECT m.id, m.outlet_id, m.name, m.description, m.category, m.cuisine,
                m.dietary_type, m.price_cents, m.prep_mins, m.is_bestseller, m.is_available,
                m.image_url, m.ingredients_json, m.allergens_json
         FROM menu_items m
         JOIN outlets o ON o.id = m.outlet_id
         WHERE o.mall_id = ?
         ORDER BY m.is_bestseller DESC, m.name`,
      )
      .all(filters.mallId) as Array<{
      id: string;
      outlet_id: string;
      name: string;
      description: string;
      category: string;
      cuisine: string;
      dietary_type: DietaryType;
      price_cents: number;
      prep_mins: number;
      is_bestseller: number;
      is_available: number;
      image_url: string | null;
      ingredients_json: string;
      allergens_json: string;
    }>;

    const items: MenuItem[] = itemRows.map((m) => ({
      id: m.id,
      outletId: m.outlet_id,
      name: m.name,
      description: m.description,
      category: m.category,
      cuisine: m.cuisine,
      dietaryType: m.dietary_type,
      priceCents: m.price_cents,
      prepMins: m.prep_mins,
      isBestseller: Boolean(m.is_bestseller),
      isAvailable: Boolean(m.is_available),
      imageUrl: m.image_url ?? undefined,
      ingredients: JSON.parse(m.ingredients_json) as string[],
      allergens: JSON.parse(m.allergens_json) as string[],
    }));

    const cuisineSet = new Set<string>();
    for (const o of outlets) {
      for (const c of o.cuisines) cuisineSet.add(c);
    }
    for (const i of items) cuisineSet.add(i.cuisine);

    const filtered = filterOutletsAndItems(outlets, items, filters);

    return {
      mall,
      outlets: filtered.outlets,
      items: filtered.items,
      availableCuisines: Array.from(cuisineSet).sort(),
    };
  }

  createCheckout(req: CheckoutRequest, authenticatedCustomerId?: string): CheckoutResponse {
    let customerName = req.customerName?.trim() ?? '';
    let customerContact = req.customerPhone?.trim() ?? req.customerEmail?.trim() ?? '';
    if (authenticatedCustomerId) {
      const customer = this.db.prepare(
        'SELECT email, phone, display_name FROM customers WHERE id = ?',
      ).get(authenticatedCustomerId) as
        | { email: string | null; phone: string | null; display_name: string }
        | undefined;
      if (!customer) throw new ServiceError(401, 'Customer session is no longer valid');
      customerName = customerName || customer.display_name || 'ShopHop customer';
      customerContact = customer.phone ?? customer.email ?? '';
    }
    if (!customerName || !customerContact) {
      throw new ServiceError(400, 'Sign in and provide your name to place this order');
    }
    if (!req.items || req.items.length === 0) {
      throw new ServiceError(400, 'Cart cannot be empty');
    }

    const mall = this.db
      .prepare('SELECT id, currency FROM malls WHERE id = ?')
      .get(req.mallId) as { id: string; currency: string } | undefined;
    if (!mall) {
      throw new ServiceError(404, 'Mall not found');
    }

    const getMenuItem = this.db.prepare(
      `SELECT m.id, m.outlet_id, m.name, m.price_cents, m.prep_mins, m.is_available,
              o.mall_id, o.name AS outlet_name, o.stall_code, o.is_open
       FROM menu_items m
       JOIN outlets o ON o.id = m.outlet_id
       WHERE m.id = ?`,
    );

    const snapshot: CartSnapshotItem[] = [];
    for (const entry of req.items) {
      if (!Number.isInteger(entry.quantity) || entry.quantity <= 0) {
        throw new ServiceError(400, 'Item quantity must be a positive integer');
      }
      const row = getMenuItem.get(entry.menuItemId) as
        | {
            id: string;
            outlet_id: string;
            name: string;
            price_cents: number;
            prep_mins: number;
            is_available: number;
            mall_id: string;
            outlet_name: string;
            stall_code: string;
            is_open: number;
          }
        | undefined;

      if (!row) {
        throw new ServiceError(400, `Menu item ${entry.menuItemId} does not exist`);
      }
      if (row.mall_id !== req.mallId) {
        throw new ServiceError(400, `${row.name} does not belong to the selected mall`);
      }
      if (!row.is_open) {
        throw new ServiceError(409, `${row.outlet_name} is currently closed`);
      }
      if (!row.is_available) {
        throw new ServiceError(409, `${row.name} is currently unavailable`);
      }

      snapshot.push({
        menuItemId: row.id,
        outletId: row.outlet_id,
        outletName: row.outlet_name,
        stallCode: row.stall_code,
        itemName: row.name,
        quantity: entry.quantity,
        unitPriceCents: row.price_cents,
        prepMins: row.prep_mins,
        notes: entry.notes?.trim() || undefined,
      });
    }

    const subtotalCents = snapshot.reduce(
      (sum, item) => sum + item.unitPriceCents * item.quantity,
      0,
    );
    const taxCents = Math.round(subtotalCents - subtotalCents / (1 + TAX_RATE));
    const platformFeeCents = PLATFORM_FEE_CENTS;
    const totalCents = subtotalCents + platformFeeCents;

    const orderId = `ord_${crypto.randomBytes(6).toString('hex')}`;
    const paymentId = `pay_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const intent = this.paymentProvider.createIntent(totalCents, mall.currency, req.paymentMethod);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO orders (
            id, mall_id, customer_id, customer_name, customer_phone, subtotal_cents,
            tax_cents, platform_fee_cents, total_cents, payment_status,
            cart_snapshot_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
        )
        .run(
          orderId,
          req.mallId,
          authenticatedCustomerId ?? null,
          customerName,
          customerContact,
          subtotalCents,
          taxCents,
          platformFeeCents,
          totalCents,
          JSON.stringify(snapshot),
          now,
        );

      this.db
        .prepare(
          `INSERT INTO payments (
            id, parent_order_id, provider, method, status, amount_cents, provider_ref, created_at
          ) VALUES (?, ?, ?, ?, 'PENDING', ?, ?, ?)`,
        )
        .run(
          paymentId,
          orderId,
          intent.provider,
          req.paymentMethod,
          totalCents,
          intent.providerRef,
          now,
        );

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return {
      order: this.getOrder(orderId),
      paymentIntent: {
        paymentId,
        provider: intent.provider,
        amountCents: totalCents,
        currency: mall.currency,
        method: req.paymentMethod,
      },
    };
  }

  confirmPayment(req: ConfirmPaymentRequest): ParentOrder {
    const payment = this.db
      .prepare(
        `SELECT id, parent_order_id, provider, method, status, amount_cents, provider_ref
         FROM payments WHERE id = ?`,
      )
      .get(req.paymentId) as
      | {
          id: string;
          parent_order_id: string;
          provider: string;
          method: PaymentMethod;
          status: PaymentStatus;
          amount_cents: number;
          provider_ref: string;
        }
      | undefined;

    if (!payment) {
      throw new ServiceError(404, 'Payment record not found');
    }

    if (payment.status === 'PAID') {
      return this.getOrder(payment.parent_order_id);
    }

    const orderRow = this.db
      .prepare('SELECT id, cart_snapshot_json FROM orders WHERE id = ?')
      .get(payment.parent_order_id) as
      | { id: string; cart_snapshot_json: string }
      | undefined;

    if (!orderRow) {
      throw new ServiceError(404, 'Parent order not found');
    }

    const verification = this.paymentProvider.verifyPayment(payment.provider_ref, req.outcome);
    const chosenMethod = req.method ?? payment.method;
    const now = new Date().toISOString();

    if (verification.status === 'FAILED') {
      this.db.exec('BEGIN IMMEDIATE');
      try {
        this.db
          .prepare("UPDATE payments SET status = 'FAILED', method = ? WHERE id = ?")
          .run(chosenMethod, payment.id);
        this.db
          .prepare("UPDATE orders SET payment_status = 'FAILED' WHERE id = ?")
          .run(orderRow.id);
        this.db.exec('COMMIT');
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }
      return this.getOrder(orderRow.id);
    }

    // Group snapshot items by outlet and route atomically to each outlet's order book
    const snapshot = JSON.parse(orderRow.cart_snapshot_json) as CartSnapshotItem[];
    const byOutlet = new Map<string, CartSnapshotItem[]>();
    for (const item of snapshot) {
      const list = byOutlet.get(item.outletId) ?? [];
      list.push(item);
      byOutlet.set(item.outletId, list);
    }

    const createdOutletOrderIds: string[] = [];

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare("UPDATE payments SET status = 'PAID', method = ? WHERE id = ?")
        .run(chosenMethod, payment.id);
      this.db
        .prepare("UPDATE orders SET payment_status = 'PAID' WHERE id = ?")
        .run(orderRow.id);

      const getCounter = this.db.prepare(
        'SELECT next_seq FROM token_counters WHERE outlet_id = ?',
      );
      const bumpCounter = this.db.prepare(
        'UPDATE token_counters SET next_seq = next_seq + 1 WHERE outlet_id = ?',
      );
      const insertOutletOrder = this.db.prepare(
        `INSERT INTO outlet_orders (
          id, parent_order_id, outlet_id, pickup_token, status,
          subtotal_cents, estimated_prep_mins, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'NEW', ?, ?, ?, ?)`,
      );
      const insertOrderItem = this.db.prepare(
        `INSERT INTO order_items (
          id, outlet_order_id, menu_item_id, item_name, quantity, unit_price_cents, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );

      for (const [outletId, items] of byOutlet.entries()) {
        const counterRow = getCounter.get(outletId) as { next_seq: number } | undefined;
        const seq = counterRow ? counterRow.next_seq : 101;
        if (counterRow) {
          bumpCounter.run(outletId);
        }

        const stallPrefix = items[0].stallCode.replace(/[^A-Z0-9]/gi, '');
        const pickupToken = `${stallPrefix}-${seq}`;
        const outletOrderId = `oo_${crypto.randomBytes(6).toString('hex')}`;
        const subtotal = items.reduce(
          (sum, item) => sum + item.unitPriceCents * item.quantity,
          0,
        );
        const estimatedPrep = Math.max(...items.map((item) => item.prepMins));

        insertOutletOrder.run(
          outletOrderId,
          orderRow.id,
          outletId,
          pickupToken,
          subtotal,
          estimatedPrep,
          now,
          now,
        );

        for (const item of items) {
          insertOrderItem.run(
            `oi_${crypto.randomBytes(6).toString('hex')}`,
            outletOrderId,
            item.menuItemId,
            item.itemName,
            item.quantity,
            item.unitPriceCents,
            item.notes ?? null,
          );
        }

        createdOutletOrderIds.push(outletOrderId);
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    // Broadcast live to each outlet's Order Book and customer order tracker
    for (const id of createdOutletOrderIds) {
      const record = this.getOutletOrderById(id);
      if (record) {
        this.hub.broadcastOutletOrder('order.created', record);
      }
    }

    return this.getOrder(orderRow.id);
  }

  getOrder(orderId: string): ParentOrder {
    const row = this.db
      .prepare(
        `SELECT o.id, o.mall_id, m.name AS mall_name, o.customer_name, o.customer_phone,
                o.subtotal_cents, o.tax_cents, o.platform_fee_cents, o.total_cents,
                o.payment_status, o.created_at
         FROM orders o
         JOIN malls m ON m.id = o.mall_id
         WHERE o.id = ?`,
      )
      .get(orderId) as
      | {
          id: string;
          mall_id: string;
          mall_name: string;
          customer_name: string;
          customer_phone: string;
          subtotal_cents: number;
          tax_cents: number;
          platform_fee_cents: number;
          total_cents: number;
          payment_status: PaymentStatus;
          created_at: string;
        }
      | undefined;

    if (!row) {
      throw new ServiceError(404, 'Order not found');
    }

    const payRow = this.db
      .prepare(
        `SELECT id, parent_order_id, provider, method, status, amount_cents, provider_ref, created_at
         FROM payments WHERE parent_order_id = ?`,
      )
      .get(orderId) as
      | {
          id: string;
          parent_order_id: string;
          provider: string;
          method: PaymentMethod;
          status: PaymentStatus;
          amount_cents: number;
          provider_ref: string;
          created_at: string;
        }
      | undefined;

    const payment: PaymentRecord | null = payRow
      ? {
          id: payRow.id,
          parentOrderId: payRow.parent_order_id,
          provider: payRow.provider,
          method: payRow.method,
          status: payRow.status,
          amountCents: payRow.amount_cents,
          providerRef: payRow.provider_ref,
          createdAt: payRow.created_at,
        }
      : null;

    const outletOrders = this.queryOutletOrders('oo.parent_order_id = ?', orderId);

    return {
      id: row.id,
      mallId: row.mall_id,
      mallName: row.mall_name,
      customerName: row.customer_name,
      customerPhone: row.customer_phone,
      subtotalCents: row.subtotal_cents,
      taxCents: row.tax_cents,
      platformFeeCents: row.platform_fee_cents,
      totalCents: row.total_cents,
      paymentStatus: row.payment_status,
      createdAt: row.created_at,
      payment,
      outletOrders,
    };
  }

  listRecentOrders(): ParentOrder[] {
    const rows = this.db
      .prepare('SELECT id FROM orders ORDER BY created_at DESC LIMIT 20')
      .all() as Array<{ id: string }>;
    return rows.map((r) => this.getOrder(r.id));
  }

  getOutletOrderBook(outletId: string): OutletOrderRecord[] {
    const exists = this.db.prepare('SELECT id FROM outlets WHERE id = ?').get(outletId);
    if (!exists) {
      throw new ServiceError(404, 'Outlet not found');
    }
    const earliest = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    return this.queryOutletOrders('oo.outlet_id = ? AND oo.created_at >= ?', outletId, earliest);
  }

  updateOutletOrderStatus(
    outletOrderId: string,
    nextStatus: OrderStatus,
    expectedOutletId?: string,
  ): OutletOrderRecord {
    const existing = this.db
      .prepare('SELECT id, status, outlet_id FROM outlet_orders WHERE id = ?')
      .get(outletOrderId) as { id: string; status: OrderStatus; outlet_id: string } | undefined;

    if (!existing) {
      throw new ServiceError(404, 'Outlet order not found');
    }
    if (expectedOutletId && existing.outlet_id !== expectedOutletId) {
      throw new ServiceError(403, 'This order does not belong to your outlet');
    }

    const allowed = ALLOWED_TRANSITIONS[existing.status] ?? [];
    if (!allowed.includes(nextStatus)) {
      throw new ServiceError(
        409,
        `Cannot transition order from ${existing.status} to ${nextStatus}`,
      );
    }

    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE outlet_orders SET status = ?, updated_at = ? WHERE id = ?')
      .run(nextStatus, now, outletOrderId);

    const updated = this.getOutletOrderById(outletOrderId)!;
    this.hub.broadcastOutletOrder('order.updated', updated);
    return updated;
  }

  toggleOutletOpen(
    outletId: string,
    isOpen: boolean,
    expectedOutletId?: string,
  ): { ok: boolean; isOpen: boolean } {
    if (expectedOutletId && outletId !== expectedOutletId) {
      throw new ServiceError(403, 'This outlet does not belong to your account');
    }
    const result = this.db
      .prepare('UPDATE outlets SET is_open = ? WHERE id = ?')
      .run(isOpen ? 1 : 0, outletId);
    if (result.changes === 0) {
      throw new ServiceError(404, 'Outlet not found');
    }
    return { ok: true, isOpen };
  }

  listFoodCourtsByPincode(pincode: string): Mall[] {
    return this.listMalls().filter((mall) => mall.pincode === pincode);
  }

  createVendorApplication(input: VendorApplicationRequest): VendorApplication {
    if (!input || typeof input !== 'object') {
      throw new ServiceError(400, 'Application details are required');
    }
    const textFields = [
      input.outletName,
      input.outletAddress,
      input.pincode,
      input.city,
      input.contactName,
      input.email,
      input.phone,
      input.loginId,
    ];
    if (textFields.some((value) => typeof value !== 'string')) {
      throw new ServiceError(400, 'Application fields must be text');
    }
    const outletName = input.outletName?.trim();
    const outletAddress = input.outletAddress?.trim();
    const pincode = input.pincode?.trim();
    const city = input.city?.trim();
    const loginId = input.loginId?.trim().toLowerCase();
    const newFoodCourtName =
      typeof input.newFoodCourtName === 'string' ? input.newFoodCourtName.trim() : '';
    const newFoodCourtAddress =
      typeof input.newFoodCourtAddress === 'string' ? input.newFoodCourtAddress.trim() : '';
    const newFoodCourtLatitude = input.newFoodCourtLatitude;
    const newFoodCourtLongitude = input.newFoodCourtLongitude;
    if (!Array.isArray(input.cuisines) || input.cuisines.some((cuisine) => typeof cuisine !== 'string')) {
      throw new ServiceError(400, 'Cuisines must be a list of names');
    }
    const cuisines = Array.isArray(input.cuisines)
      ? [...new Set(input.cuisines.map((cuisine) => cuisine.trim()).filter(Boolean))]
      : [];
    const subcategories = input.cuisineSubcategories ?? {};
    if (!subcategories || typeof subcategories !== 'object' || Array.isArray(subcategories)) {
      throw new ServiceError(400, 'Cuisine subcategories must be grouped by cuisine');
    }
    const cuisineSubcategories: Record<string, string[]> = {};
    for (const [cuisine, values] of Object.entries(subcategories)) {
      if (!cuisines.some((entry) => entry.toLowerCase() === cuisine.toLowerCase()) ||
          !Array.isArray(values) || values.length > 20 ||
          values.some((value) => typeof value !== 'string' || value.trim().length > 40)) {
        throw new ServiceError(400, 'Cuisine subcategories must reference a cuisine and contain valid names');
      }
      cuisineSubcategories[cuisine] = [...new Set(values.map((value) => value.trim()).filter(Boolean))];
    }
    if ((newFoodCourtLatitude !== undefined || newFoodCourtLongitude !== undefined) &&
        (!Number.isFinite(newFoodCourtLatitude) || newFoodCourtLatitude! < -90 || newFoodCourtLatitude! > 90 ||
         !Number.isFinite(newFoodCourtLongitude) || newFoodCourtLongitude! < -180 || newFoodCourtLongitude! > 180)) {
      throw new ServiceError(400, 'Food court coordinates must include a valid latitude and longitude');
    }

    if (!outletName || !outletAddress || !city || !/^\d{6}$/.test(pincode ?? '')) {
      throw new ServiceError(400, 'Outlet name, address, city, and a valid 6-digit pincode are required');
    }
    if (!/^[a-z0-9._-]{4,32}$/.test(loginId ?? '')) {
      throw new ServiceError(400, 'Login ID must be 4–32 characters using letters, numbers, dot, underscore, or hyphen');
    }
    if (typeof input.password !== 'string' || input.password.length < 10 || input.password.length > 128) {
      throw new ServiceError(400, 'Password must be between 10 and 128 characters');
    }
    const phoneDigits = typeof input.phone === 'string' ? input.phone.replace(/\D/g, '') : '';
    if (!input.contactName?.trim() || input.contactName.trim().length > 80 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email ?? '') ||
        !/^\+?[0-9\s()-]{8,18}$/.test(input.phone ?? '') ||
        phoneDigits.length < 8 || phoneDigits.length > 15) {
      throw new ServiceError(400, 'Contact name, valid email, and mobile number are required');
    }
    if (cuisines.length === 0 || cuisines.length > 12 || cuisines.some((cuisine) => cuisine.length > 40)) {
      throw new ServiceError(400, 'Add 1–12 cuisines (up to 40 characters each)');
    }

    let mallId: string | null = null;
    if (input.mallId) {
      const mall = this.db
        .prepare('SELECT id FROM malls WHERE id = ? AND pincode = ?')
        .get(input.mallId, pincode) as { id: string } | undefined;
      if (!mall) {
        throw new ServiceError(400, 'Selected food court is not available for this pincode');
      }
      mallId = mall.id;
    } else if (!newFoodCourtName || !newFoodCourtAddress) {
      throw new ServiceError(400, 'Select a food court or provide the new food court name and address');
    }

    const existing = this.db
      .prepare(
        `SELECT login_id FROM vendor_accounts WHERE login_id = ? COLLATE NOCASE
         UNION ALL
         SELECT login_id FROM vendor_applications WHERE login_id = ? COLLATE NOCASE LIMIT 1`,
      )
      .get(loginId, loginId);
    if (existing) throw new ServiceError(409, 'That login ID is already in use');

    const { hash, salt } = hashPassword(input.password);
    const id = `application_${crypto.randomBytes(8).toString('hex')}`;
    this.db.prepare(
      `INSERT INTO vendor_applications (
        id, outlet_name, outlet_address, pincode, city, mall_id,
        new_food_court_name, new_food_court_address, new_food_court_latitude,
        new_food_court_longitude, cuisines_json, cuisine_subcategories_json,
        contact_name, email, phone, login_id, password_hash, password_salt,
        status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
    ).run(
      id,
      outletName,
      outletAddress,
      pincode,
      city,
      mallId,
      newFoodCourtName || null,
      newFoodCourtAddress || null,
      newFoodCourtLatitude ?? null,
      newFoodCourtLongitude ?? null,
      JSON.stringify(cuisines),
      JSON.stringify(cuisineSubcategories),
      input.contactName.trim(),
      input.email.trim().toLowerCase(),
      input.phone.trim(),
      loginId,
      hash,
      salt,
      new Date().toISOString(),
    );
    return this.getVendorApplication(id);
  }

  loginVendor(loginId: string, password: string):
    | { token: string; status: 'PENDING'; profile: null }
    | { token: string; status: 'APPROVED'; profile: VendorProfile } {
    const normalizedLoginId =
      typeof loginId === 'string' ? loginId.trim().toLowerCase() : '';
    if (!normalizedLoginId || typeof password !== 'string' || password.length === 0) {
      throw new ServiceError(400, 'Login ID and password are required');
    }
    const account = this.db
      .prepare(
        `SELECT login_id, outlet_id, password_hash, password_salt
         FROM vendor_accounts WHERE login_id = ? COLLATE NOCASE`,
      )
      .get(normalizedLoginId) as
      | { login_id: string; outlet_id: string; password_hash: string; password_salt: string }
      | undefined;
    if (!account) {
      const application = this.db.prepare(
        `SELECT id, password_hash, password_salt, status FROM vendor_applications
         WHERE login_id = ? COLLATE NOCASE`,
      ).get(normalizedLoginId) as
        | { id: string; password_hash: string; password_salt: string; status: VendorApplication['status'] }
        | undefined;
      if (application && verifyPassword(password, application.password_hash, application.password_salt)) {
        if (application.status === 'PENDING') {
          return {
            token: issueSession(this.db, 'VENDOR_PENDING', application.id),
            status: 'PENDING',
            profile: null,
          };
        }
        if (application.status === 'REJECTED') {
          throw new ServiceError(403, 'Your outlet application was not approved');
        }
      }
      throw new ServiceError(401, 'Invalid login ID or password');
    }
    if (!verifyPassword(password, account.password_hash, account.password_salt)) {
      throw new ServiceError(401, 'Invalid login ID or password');
    }
    const token = issueSession(this.db, 'VENDOR', account.outlet_id);
    return { token, status: 'APPROVED', profile: this.getVendorProfile(account.outlet_id, account.login_id) };
  }

  getVendorProfile(outletId: string, loginId: string): VendorProfile {
    const row = this.db
      .prepare(
        `SELECT o.id, o.mall_id, o.name, o.address, o.slug, o.stall_code,
                o.tagline, o.cuisines_json, o.cuisine_subcategories_json, o.rating, o.review_count,
                o.avg_prep_mins, o.is_open, o.banner_color, o.emoji,
                m.name AS mall_name, m.city, m.pincode, m.address AS mall_address,
                m.floor_summary, m.open_hours, m.currency,
                m.latitude AS mall_latitude, m.longitude AS mall_longitude
         FROM outlets o JOIN malls m ON m.id = o.mall_id WHERE o.id = ?`,
      )
      .get(outletId) as
      | {
          id: string; mall_id: string; name: string; address: string; slug: string;
          stall_code: string; tagline: string; cuisines_json: string; cuisine_subcategories_json: string; rating: number;
          review_count: number; avg_prep_mins: number; is_open: number;
          banner_color: string; emoji: string; mall_name: string; city: string;
          pincode: string; mall_address: string; floor_summary: string;
          open_hours: string; currency: string;
          mall_latitude: number | null; mall_longitude: number | null;
        }
      | undefined;
    if (!row) throw new ServiceError(404, 'Vendor outlet not found');
    const menuItems = this.db
      .prepare(
        `SELECT id, outlet_id, name, description, category, cuisine, dietary_type,
                price_cents, prep_mins, is_bestseller, is_available,
                image_url, ingredients_json, allergens_json
         FROM menu_items WHERE outlet_id = ? ORDER BY name`,
      )
      .all(outletId) as Array<{
      id: string; outlet_id: string; name: string; description: string;
      category: string; cuisine: string; dietary_type: DietaryType;
      price_cents: number; prep_mins: number; is_bestseller: number; is_available: number;
      image_url: string | null; ingredients_json: string; allergens_json: string;
    }>;
    return {
      loginId,
      outlet: {
        id: row.id,
        mallId: row.mall_id,
        name: row.name,
        address: row.address,
        slug: row.slug,
        stallCode: row.stall_code,
        tagline: row.tagline,
        cuisines: JSON.parse(row.cuisines_json) as string[],
        cuisineSubcategories: JSON.parse(row.cuisine_subcategories_json) as Record<string, string[]>,
        rating: row.rating,
        reviewCount: row.review_count,
        avgPrepMins: row.avg_prep_mins,
        isOpen: Boolean(row.is_open),
        bannerColor: row.banner_color,
        emoji: row.emoji,
      },
      mall: {
        id: row.mall_id,
        name: row.mall_name,
        city: row.city,
        pincode: row.pincode,
        address: row.mall_address,
        floorSummary: row.floor_summary,
        openHours: row.open_hours,
        currency: row.currency,
        latitude: row.mall_latitude,
        longitude: row.mall_longitude,
      },
      menuItems: menuItems.map((item) => ({
        id: item.id,
        outletId: item.outlet_id,
        name: item.name,
        description: item.description,
        category: item.category,
        cuisine: item.cuisine,
        dietaryType: item.dietary_type,
        priceCents: item.price_cents,
        prepMins: item.prep_mins,
        isBestseller: Boolean(item.is_bestseller),
        isAvailable: Boolean(item.is_available),
        imageUrl: item.image_url ?? undefined,
        ingredients: JSON.parse(item.ingredients_json) as string[],
        allergens: JSON.parse(item.allergens_json) as string[],
      })),
    };
  }

  createVendorMenuItem(outletId: string, item: CreateMenuItemRequest): MenuItem {
    if (!item || typeof item !== 'object') {
      throw new ServiceError(400, 'Dish details are required');
    }
    if ([item.name, item.description ?? '', item.category, item.cuisine]
      .some((value) => typeof value !== 'string')) {
      throw new ServiceError(400, 'Dish fields must be text');
    }
    const name = item.name?.trim();
    const description = item.description?.trim();
    const category = item.category?.trim();
    const cuisine = item.cuisine?.trim();
    const ingredients = item.ingredients ?? [];
    const allergens = item.allergens ?? [];
    if (!name || name.length > 80 || !description || description.length > 300 ||
        !category || category.length > 50 ||
        !cuisine || cuisine.length > 40 || !Number.isInteger(item.priceCents) ||
        item.priceCents < 1 || !Number.isInteger(item.prepMins) ||
        item.prepMins < 1 || item.prepMins > 240 ||
        !['VEG', 'NON_VEG', 'VEGAN'].includes(item.dietaryType) ||
        !Array.isArray(ingredients) || !Array.isArray(allergens) ||
        !ingredients.some((entry) => typeof entry === 'string' && entry.trim().length > 0) ||
        ingredients.some((entry) => typeof entry !== 'string' || entry.length > 80) ||
        allergens.some((entry) => typeof entry !== 'string' || entry.length > 40) ||
        (item.imageUrl !== undefined && (typeof item.imageUrl !== 'string' || item.imageUrl.length > 2048))) {
      throw new ServiceError(400, 'Provide a valid dish name, description, at least one ingredient, category, cuisine, dietary type, price, and prep time');
    }
    const outlet = this.db
      .prepare('SELECT cuisines_json FROM outlets WHERE id = ?')
      .get(outletId) as { cuisines_json: string } | undefined;
    if (!outlet) throw new ServiceError(404, 'Outlet not found');
    const cuisines = JSON.parse(outlet.cuisines_json) as string[];
    if (!cuisines.some((existing) => existing.toLowerCase() === cuisine.toLowerCase())) {
      cuisines.push(cuisine);
      this.db.prepare('UPDATE outlets SET cuisines_json = ? WHERE id = ?')
        .run(JSON.stringify(cuisines), outletId);
    }
    const id = `item_${crypto.randomBytes(8).toString('hex')}`;
    this.db.prepare(
      `INSERT INTO menu_items (
        id, outlet_id, name, description, category, cuisine, dietary_type,
        price_cents, prep_mins, is_bestseller, is_available, image_url,
        ingredients_json, allergens_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?)`,
    ).run(
      id, outletId, name, description, category, cuisine, item.dietaryType,
      item.priceCents, item.prepMins, item.imageUrl ?? null,
      JSON.stringify([...new Set(ingredients.map((entry) => entry.trim()).filter(Boolean))]),
      JSON.stringify([...new Set(allergens.map((entry) => entry.trim()).filter(Boolean))]),
    );
    return {
      id,
      outletId,
      name,
      description,
      category,
      cuisine,
      dietaryType: item.dietaryType,
      priceCents: item.priceCents,
      prepMins: item.prepMins,
      isBestseller: false,
      isAvailable: true,
      imageUrl: item.imageUrl,
      ingredients,
      allergens,
    };
  }

  updateVendorMenuAvailability(
    outletId: string,
    menuItemId: string,
    isAvailable: boolean,
  ): MenuItem {
    const result = this.db.prepare(
      'UPDATE menu_items SET is_available = ? WHERE id = ? AND outlet_id = ?',
    ).run(isAvailable ? 1 : 0, menuItemId, outletId);
    if (!result.changes) throw new ServiceError(404, 'Menu item not found');
    const login = this.db.prepare('SELECT login_id FROM vendor_accounts WHERE outlet_id = ?')
      .get(outletId) as { login_id: string } | undefined;
    if (!login) throw new ServiceError(404, 'Vendor account not found');
    const profile = this.getVendorProfile(outletId, login.login_id);
    const item = profile.menuItems.find((entry) => entry.id === menuItemId);
    if (!item) throw new ServiceError(404, 'Menu item not found');
    return item;
  }

  listVendorOrders(outletId: string, from?: string): OutletOrderRecord[] {
    if (from && !Number.isFinite(Date.parse(from))) {
      throw new ServiceError(400, 'Invalid order date');
    }
    const earliest = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const start = from && Date.parse(from) > Date.parse(earliest) ? new Date(from).toISOString() : earliest;
    return this.queryOutletOrders('oo.outlet_id = ? AND oo.created_at >= ?', outletId, start);
  }

  getVendorReport(outletId: string, from: string, to: string): VendorReport {
    const start = Date.parse(from);
    const end = Date.parse(to);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end ||
        end - start > 366 * 24 * 60 * 60 * 1000) {
      throw new ServiceError(400, 'Select a valid report period of up to 366 days');
    }

    const startIso = new Date(start).toISOString();
    const endIso = new Date(end).toISOString();
    const row = this.db.prepare(
      `SELECT COUNT(*) AS order_count,
              SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_count,
              SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) AS rejected_count,
              SUM(CASE WHEN status != 'REJECTED' THEN subtotal_cents ELSE 0 END) AS sales_cents
       FROM outlet_orders WHERE outlet_id = ? AND created_at >= ? AND created_at <= ?`,
    ).get(outletId, startIso, endIso) as {
      order_count: number;
      completed_count: number | null;
      rejected_count: number | null;
      sales_cents: number | null;
    };
    const items = this.db.prepare(
      `SELECT SUM(oi.quantity) AS items_sold FROM order_items oi
       JOIN outlet_orders oo ON oo.id = oi.outlet_order_id
       WHERE oo.outlet_id = ? AND oo.created_at >= ? AND oo.created_at <= ?
         AND oo.status != 'REJECTED'`,
    ).get(outletId, startIso, endIso) as { items_sold: number | null };
    return {
      from: startIso,
      to: endIso,
      orderCount: row.order_count,
      completedCount: row.completed_count ?? 0,
      rejectedCount: row.rejected_count ?? 0,
      salesCents: row.sales_cents ?? 0,
      itemsSold: items.items_sold ?? 0,
    };
  }

  listVendorReportOrders(outletId: string, from: string, to: string): OutletOrderRecord[] {
    const report = this.getVendorReport(outletId, from, to);
    return this.queryOutletOrders(
      'oo.outlet_id = ? AND oo.created_at >= ? AND oo.created_at <= ?',
      outletId, report.from, report.to,
    );
  }

  getVendorMenuSuggestions(): { cuisines: string[]; ingredients: string[] } {
    const cuisineRows = this.db.prepare(
      'SELECT cuisines_json FROM outlets',
    ).all() as Array<{ cuisines_json: string }>;
    const ingredientRows = this.db.prepare(
      'SELECT ingredients_json FROM menu_items',
    ).all() as Array<{ ingredients_json: string }>;
    return {
      cuisines: [...new Set(cuisineRows.flatMap((row) => JSON.parse(row.cuisines_json) as string[]))]
        .sort((a, b) => a.localeCompare(b)),
      ingredients: [...new Set(ingredientRows.flatMap((row) => JSON.parse(row.ingredients_json) as string[]))]
        .sort((a, b) => a.localeCompare(b)),
    };
  }

  getAdminOverview(): AdminOverview {
    const customers = this.db.prepare(
      'SELECT id, email, phone, created_at FROM customers ORDER BY created_at DESC',
    ).all() as Array<{ id: string; email: string | null; phone: string | null; created_at: string }>;
    const outlets = this.db.prepare(
      `SELECT o.id, o.name, o.stall_code, m.name AS mall_name, o.is_open,
              CASE WHEN va.outlet_id IS NULL THEN 0 ELSE 1 END AS approved
       FROM outlets o JOIN malls m ON m.id = o.mall_id
       LEFT JOIN vendor_accounts va ON va.outlet_id = o.id ORDER BY m.name, o.name`,
    ).all() as Array<{
      id: string; name: string; stall_code: string; mall_name: string;
      is_open: number; approved: number;
    }>;
    return {
      customers: customers.map((customer) => ({
        id: customer.id,
        email: customer.email,
        phone: customer.phone,
        createdAt: customer.created_at,
      })),
      outlets: outlets.map((outlet) => ({
        id: outlet.id,
        name: outlet.name,
        stallCode: outlet.stall_code,
        mallName: outlet.mall_name,
        isOpen: Boolean(outlet.is_open),
        approved: Boolean(outlet.approved),
      })),
      foodCourts: this.listMalls(),
      pendingApplications: this.listVendorApplications().filter((entry) => entry.status === 'PENDING').length,
    };
  }

  listCustomerOrdersById(customerId: string): ParentOrder[] {
    const rows = this.db.prepare(
      'SELECT id FROM orders WHERE customer_id = ? ORDER BY created_at DESC',
    ).all(customerId) as Array<{ id: string }>;
    return rows.map(({ id }) => this.getOrder(id));
  }

  assertCustomerOrder(customerId: string, orderId: string): void {
    const order = this.db.prepare('SELECT id FROM orders WHERE id = ? AND customer_id = ?')
      .get(orderId, customerId);
    if (!order) throw new ServiceError(404, 'Order not found');
  }

  assertCustomerPayment(customerId: string, paymentId: unknown): void {
    if (typeof paymentId !== 'string') throw new ServiceError(400, 'Payment ID is required');
    const payment = this.db.prepare(
      `SELECT p.id FROM payments p JOIN orders o ON o.id = p.parent_order_id
       WHERE p.id = ? AND o.customer_id = ?`,
    ).get(paymentId, customerId);
    if (!payment) throw new ServiceError(404, 'Payment not found');
  }

  createCustomerStreamToken(customerId: string, orderId: string): string {
    this.assertCustomerOrder(customerId, orderId);
    this.db.prepare('DELETE FROM customer_stream_tokens WHERE expires_at <= ?')
      .run(new Date().toISOString());
    const token = crypto.randomBytes(32).toString('base64url');
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    this.db.prepare(
      'INSERT INTO customer_stream_tokens (token_hash, order_id, expires_at) VALUES (?, ?, ?)',
    ).run(hash, orderId, new Date(Date.now() + 60 * 60 * 1000).toISOString());
    return token;
  }

  isCustomerStreamTokenValid(orderId: string, token: string): boolean {
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    return Boolean(this.db.prepare(
      'SELECT 1 FROM customer_stream_tokens WHERE token_hash = ? AND order_id = ? AND expires_at > ?',
    ).get(hash, orderId, new Date().toISOString()));
  }

  createVendorStreamToken(outletId: string): string {
    this.db.prepare('DELETE FROM vendor_stream_tokens WHERE expires_at <= ?')
      .run(new Date().toISOString());
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    this.db.prepare(
      'INSERT INTO vendor_stream_tokens (token_hash, outlet_id, expires_at) VALUES (?, ?, ?)',
    ).run(tokenHash, outletId, expiresAt);
    return token;
  }

  isVendorStreamTokenValid(outletId: string, token: string): boolean {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const row = this.db.prepare(
      `SELECT 1 FROM vendor_stream_tokens
       WHERE token_hash = ? AND outlet_id = ? AND expires_at > ?`,
    ).get(tokenHash, outletId, new Date().toISOString());
    return Boolean(row);
  }

  listVendorApplications(): VendorApplication[] {
    const rows = this.db.prepare(
      `SELECT a.id, a.outlet_name, a.outlet_address, a.pincode, a.city, a.mall_id,
              m.name AS food_court_name, a.new_food_court_name, a.new_food_court_address,
              a.new_food_court_latitude, a.new_food_court_longitude,
              a.cuisines_json, a.cuisine_subcategories_json, a.contact_name, a.email, a.phone, a.login_id,
              a.status, a.created_at
       FROM vendor_applications a LEFT JOIN malls m ON m.id = a.mall_id
       ORDER BY CASE a.status WHEN 'PENDING' THEN 0 ELSE 1 END, a.created_at DESC`,
    ).all() as Array<{
      id: string; outlet_name: string; outlet_address: string; pincode: string;
      city: string; mall_id: string | null; food_court_name: string | null;
      new_food_court_name: string | null; new_food_court_address: string | null;
      new_food_court_latitude: number | null; new_food_court_longitude: number | null;
      cuisines_json: string; cuisine_subcategories_json: string;
      contact_name: string; email: string; phone: string;
      login_id: string; status: VendorApplication['status']; created_at: string;
    }>;
    return rows.map((row) => ({
      id: row.id,
      outletName: row.outlet_name,
      outletAddress: row.outlet_address,
      pincode: row.pincode,
      city: row.city,
      mallId: row.mall_id,
      foodCourtName: row.food_court_name,
      newFoodCourtName: row.new_food_court_name,
      newFoodCourtAddress: row.new_food_court_address,
      newFoodCourtLatitude: row.new_food_court_latitude,
      newFoodCourtLongitude: row.new_food_court_longitude,
      cuisines: JSON.parse(row.cuisines_json) as string[],
      cuisineSubcategories: JSON.parse(row.cuisine_subcategories_json) as Record<string, string[]>,
      contactName: row.contact_name,
      email: row.email,
      phone: row.phone,
      loginId: row.login_id,
      status: row.status,
      createdAt: row.created_at,
    }));
  }

  decideVendorApplication(applicationId: string, decision: 'APPROVED' | 'REJECTED'): VendorApplication {
    const application = this.db.prepare(
      `SELECT id, outlet_name, outlet_address, pincode, city, mall_id,
              new_food_court_name, new_food_court_address,
              new_food_court_latitude, new_food_court_longitude,
              cuisines_json, cuisine_subcategories_json,
              login_id, password_hash, password_salt, status
       FROM vendor_applications WHERE id = ?`,
    ).get(applicationId) as
      | {
          id: string; outlet_name: string; outlet_address: string; pincode: string;
          city: string; mall_id: string | null; new_food_court_name: string | null;
          new_food_court_address: string | null; new_food_court_latitude: number | null;
          new_food_court_longitude: number | null; cuisines_json: string;
          cuisine_subcategories_json: string;
          login_id: string; password_hash: string; password_salt: string;
          status: VendorApplication['status'];
        }
      | undefined;
    if (!application) throw new ServiceError(404, 'Application not found');
    if (application.status !== 'PENDING') {
      throw new ServiceError(409, 'This application has already been reviewed');
    }
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (decision === 'APPROVED') {
        let mallId = application.mall_id;
        if (mallId) {
          const mallExists = this.db.prepare(
            'SELECT id FROM malls WHERE id = ? AND pincode = ?',
          ).get(mallId, application.pincode);
          if (!mallExists) throw new ServiceError(409, 'Selected food court no longer exists');
        } else {
          mallId = `mall_${crypto.randomBytes(8).toString('hex')}`;
          const address = application.new_food_court_address ?? '';
          this.db.prepare(
            `INSERT INTO malls (
              id, name, city, pincode, address, floor_summary, open_hours, currency,
              latitude, longitude
            ) VALUES (?, ?, ?, ?, ?, ?, '10:00 AM – 11:00 PM', 'INR', ?, ?)`,
          ).run(
            mallId,
            application.new_food_court_name,
            application.city,
            application.pincode,
            address,
            address,
            application.new_food_court_latitude,
            application.new_food_court_longitude,
          );
        }
        const outletId = `out_${crypto.randomBytes(8).toString('hex')}`;
        const suffix = outletId.slice(-6).toUpperCase();
        const slug = application.outlet_name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        this.db.prepare(
          `INSERT INTO outlets (
            id, mall_id, name, address, slug, stall_code, tagline, cuisines_json,
            cuisine_subcategories_json,
            rating, review_count, avg_prep_mins, is_open, banner_color, emoji
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 15, 0, '#EA580C', '🍽️')`,
        ).run(
          outletId,
          mallId,
          application.outlet_name,
          application.outlet_address,
          `${slug}-${suffix.toLowerCase()}`,
          `SH-${suffix}`,
          'New ShopHop outlet',
          application.cuisines_json,
          application.cuisine_subcategories_json,
        );
        this.db.prepare(
          'INSERT INTO token_counters (outlet_id, next_seq) VALUES (?, 101)',
        ).run(outletId);
        this.db.prepare(
          `INSERT INTO vendor_accounts (login_id, outlet_id, password_hash, password_salt, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(application.login_id, outletId, application.password_hash, application.password_salt, now);
        this.db.prepare(
          `UPDATE vendor_applications
           SET status = ?, mall_id = ?, reviewed_at = ?, password_hash = '', password_salt = ''
           WHERE id = ?`,
        ).run(decision, mallId, now, applicationId);
      } else {
        this.db.prepare(
          `UPDATE vendor_applications
           SET status = ?, reviewed_at = ?, password_hash = '', password_salt = ''
           WHERE id = ?`,
        ).run(decision, now, applicationId);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return this.getVendorApplication(applicationId);
  }

  private getVendorApplication(applicationId: string): VendorApplication {
    const application = this.listVendorApplications().find((entry) => entry.id === applicationId);
    if (!application) throw new ServiceError(404, 'Application not found');
    return application;
  }

  private getOutletOrderById(outletOrderId: string): OutletOrderRecord | undefined {
    const list = this.queryOutletOrders('oo.id = ?', outletOrderId);
    return list[0];
  }

  private queryOutletOrders(whereClause: string, ...params: string[]): OutletOrderRecord[] {
    const rows = this.db
      .prepare(
        `SELECT oo.id, oo.parent_order_id, oo.outlet_id, o.name AS outlet_name,
                o.stall_code, oo.pickup_token, oo.status, oo.subtotal_cents,
                oo.estimated_prep_mins, p.customer_name, p.customer_phone,
                oo.created_at, oo.updated_at
         FROM outlet_orders oo
         JOIN outlets o ON o.id = oo.outlet_id
         JOIN orders p ON p.id = oo.parent_order_id
         WHERE ${whereClause}
         ORDER BY oo.created_at DESC`,
      )
      .all(...params) as Array<{
      id: string;
      parent_order_id: string;
      outlet_id: string;
      outlet_name: string;
      stall_code: string;
      pickup_token: string;
      status: OrderStatus;
      subtotal_cents: number;
      estimated_prep_mins: number;
      customer_name: string;
      customer_phone: string;
      created_at: string;
      updated_at: string;
    }>;

    const getItems = this.db.prepare(
      `SELECT id, outlet_order_id, menu_item_id, item_name, quantity, unit_price_cents, notes
       FROM order_items WHERE outlet_order_id = ?`,
    );

    return rows.map((r) => {
      const itemRows = getItems.all(r.id) as Array<{
        id: string;
        outlet_order_id: string;
        menu_item_id: string;
        item_name: string;
        quantity: number;
        unit_price_cents: number;
        notes: string | null;
      }>;

      const items: OrderItemRecord[] = itemRows.map((i) => ({
        id: i.id,
        outletOrderId: i.outlet_order_id,
        menuItemId: i.menu_item_id,
        itemName: i.item_name,
        quantity: i.quantity,
        unitPriceCents: i.unit_price_cents,
        notes: i.notes ?? undefined,
      }));

      return {
        id: r.id,
        parentOrderId: r.parent_order_id,
        outletId: r.outlet_id,
        outletName: r.outlet_name,
        stallCode: r.stall_code,
        pickupToken: r.pickup_token,
        status: r.status,
        subtotalCents: r.subtotal_cents,
        estimatedPrepMins: r.estimated_prep_mins,
        customerName: r.customer_name,
        customerPhone: r.customer_phone,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        items,
      };
    });
  }
}
