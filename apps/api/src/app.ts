import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import type { DietaryType, OrderStatus } from '@foodcourt/shared';
import { initDatabase } from './db.js';
import { SandboxPaymentProvider } from './payments.js';
import { FoodCourtService, ServiceError } from './service.js';
import { OrderEventHub } from './sse.js';

function parseCsv(value: unknown): string[] {
  if (typeof value !== 'string' || !value.trim()) return [];
  return value
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

export function createApp(dbPath: string) {
  const db = initDatabase(dbPath);
  const hub = new OrderEventHub();
  const paymentProvider = new SandboxPaymentProvider();
  const service = new FoodCourtService(db, paymentProvider, hub);

  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/malls', (_req, res) => {
    res.json({ malls: service.listMalls() });
  });

  app.get('/api/malls/:mallId/explore', (req, res, next) => {
    try {
      const maxPrepRaw = req.query.maxPrepMins ? Number(req.query.maxPrepMins) : undefined;
      const maxPriceRaw = req.query.maxPriceCents ? Number(req.query.maxPriceCents) : undefined;

      const data = service.exploreMall({
        mallId: req.params.mallId,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        cuisines: parseCsv(req.query.cuisines),
        outletIds: parseCsv(req.query.outlets),
        dietary: parseCsv(req.query.dietary) as DietaryType[],
        maxPrepMins: Number.isFinite(maxPrepRaw) ? maxPrepRaw : undefined,
        maxPriceCents: Number.isFinite(maxPriceRaw) ? maxPriceRaw : undefined,
        openOnly: req.query.openOnly === 'true',
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders/checkout', (req, res, next) => {
    try {
      const result = service.createCheckout(req.body);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/payments/confirm', (req, res, next) => {
    try {
      const order = service.confirmPayment(req.body);
      res.json({ order });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/orders', (_req, res) => {
    res.json({ orders: service.listRecentOrders() });
  });

  app.get('/api/orders/:orderId', (req, res, next) => {
    try {
      const order = service.getOrder(req.params.orderId);
      res.json({ order });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/vendor/outlets/:outletId/orders', (req, res, next) => {
    try {
      const orders = service.getOutletOrderBook(req.params.outletId);
      res.json({ orders });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/vendor/orders/:outletOrderId/status', (req, res, next) => {
    try {
      const status = req.body?.status as OrderStatus;
      if (!status) {
        throw new ServiceError(400, 'status is required');
      }
      const outletOrder = service.updateOutletOrderStatus(req.params.outletOrderId, status);
      res.json({ outletOrder });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/vendor/outlets/:outletId/availability', (req, res, next) => {
    try {
      const isOpen = Boolean(req.body?.isOpen);
      res.json(service.toggleOutletOpen(req.params.outletId, isOpen));
    } catch (err) {
      next(err);
    }
  });

  // Real-time SSE streams for Outlet Order Books & Customer Order Trackers
  app.get('/api/stream/outlet/:outletId', (req, res) => {
    const unsubscribe = hub.subscribeOutlet(req.params.outletId, res);
    req.on('close', unsubscribe);
  });

  app.get('/api/stream/order/:orderId', (req, res) => {
    const unsubscribe = hub.subscribeOrder(req.params.orderId, res);
    req.on('close', unsubscribe);
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ServiceError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return { app, db, service, hub };
}
