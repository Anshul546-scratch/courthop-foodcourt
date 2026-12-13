import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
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
} from '@foodcourt/shared';
import type { PaymentProvider } from './payments.js';
import type { OrderEventHub } from './sse.js';

const TAX_RATE = 0.05;
const PLATFORM_FEE_CENTS = 1500;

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
      .prepare('SELECT id, name, city, floor_summary, open_hours, currency FROM malls ORDER BY name')
      .all() as Array<{
      id: string;
      name: string;
      city: string;
      floor_summary: string;
      open_hours: string;
      currency: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      floorSummary: r.floor_summary,
      openHours: r.open_hours,
      currency: r.currency,
    }));
  }

  exploreMall(filters: ExploreFilters): ExploreResponse {
    const mallRow = this.db
      .prepare('SELECT id, name, city, floor_summary, open_hours, currency FROM malls WHERE id = ?')
      .get(filters.mallId) as
      | {
          id: string;
          name: string;
          city: string;
          floor_summary: string;
          open_hours: string;
          currency: string;
        }
      | undefined;

    if (!mallRow) {
      throw new ServiceError(404, 'Mall not found');
    }

    const mall: Mall = {
      id: mallRow.id,
      name: mallRow.name,
      city: mallRow.city,
      floorSummary: mallRow.floor_summary,
      openHours: mallRow.open_hours,
      currency: mallRow.currency,
    };

    const outletRows = this.db
      .prepare(
        `SELECT id, mall_id, name, slug, stall_code, tagline, cuisines_json,
                rating, review_count, avg_prep_mins, is_open, banner_color, emoji
         FROM outlets WHERE mall_id = ? ORDER BY stall_code`,
      )
      .all(filters.mallId) as Array<{
      id: string;
      mall_id: string;
      name: string;
      slug: string;
      stall_code: string;
      tagline: string;
      cuisines_json: string;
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
      slug: o.slug,
      stallCode: o.stall_code,
      tagline: o.tagline,
      cuisines: JSON.parse(o.cuisines_json) as string[],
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
                m.dietary_type, m.price_cents, m.prep_mins, m.is_bestseller, m.is_available
         FROM menu_items m
         JOIN outlets o ON o.id = m.outlet_id
         WHERE o.mall_id = ? AND m.is_available = 1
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

  createCheckout(req: CheckoutRequest): CheckoutResponse {
    if (!req.customerName?.trim() || !req.customerPhone?.trim()) {
      throw new ServiceError(400, 'Customer name and phone are required');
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
    const taxCents = Math.round(subtotalCents * TAX_RATE);
    const platformFeeCents = PLATFORM_FEE_CENTS;
    const totalCents = subtotalCents + taxCents + platformFeeCents;

    const orderId = `ord_${crypto.randomBytes(6).toString('hex')}`;
    const paymentId = `pay_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const intent = this.paymentProvider.createIntent(totalCents, mall.currency, req.paymentMethod);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO orders (
            id, mall_id, customer_name, customer_phone, subtotal_cents,
            tax_cents, platform_fee_cents, total_cents, payment_status,
            cart_snapshot_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
        )
        .run(
          orderId,
          req.mallId,
          req.customerName.trim(),
          req.customerPhone.trim(),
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
    return this.queryOutletOrders('oo.outlet_id = ?', outletId);
  }

  updateOutletOrderStatus(outletOrderId: string, nextStatus: OrderStatus): OutletOrderRecord {
    const existing = this.db
      .prepare('SELECT id, status FROM outlet_orders WHERE id = ?')
      .get(outletOrderId) as { id: string; status: OrderStatus } | undefined;

    if (!existing) {
      throw new ServiceError(404, 'Outlet order not found');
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

  toggleOutletOpen(outletId: string, isOpen: boolean): { ok: boolean; isOpen: boolean } {
    const result = this.db
      .prepare('UPDATE outlets SET is_open = ? WHERE id = ?')
      .run(isOpen ? 1 : 0, outletId);
    if (result.changes === 0) {
      throw new ServiceError(404, 'Outlet not found');
    }
    return { ok: true, isOpen };
  }

  private getOutletOrderById(outletOrderId: string): OutletOrderRecord | undefined {
    const list = this.queryOutletOrders('oo.id = ?', outletOrderId);
    return list[0];
  }

  private queryOutletOrders(whereClause: string, param: string): OutletOrderRecord[] {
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
      .all(param) as Array<{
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
