import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import type { DietaryType, OrderStatus } from '@foodcourt/shared';
import { initDatabase } from './db.js';
import { SandboxPaymentProvider } from './payments.js';
import { FoodCourtService, ServiceError } from './service.js';
import { OrderEventHub } from './sse.js';
import {
  constantTimeEqual,
  issueCustomerSession,
  issueSession,
  resolveCustomerSession,
  resolveSession,
  revokeCustomerSession,
  revokeSession,
} from './auth.js';
import { sendCustomerOtp, verifyCustomerOtp } from './otp.js';

type AuthenticatedRequest = Request & {
  vendorOutletId?: string;
  authToken?: string;
  customerId?: string;
};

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

  const requireVendor = (req: Request, res: Response, next: NextFunction) => {
    const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
    const outletId = token ? resolveSession(db, token, 'VENDOR') : undefined;
    if (!outletId) {
      res.status(401).json({ error: 'Vendor sign-in required' });
      return;
    }
    const authenticated = req as AuthenticatedRequest;
    authenticated.vendorOutletId = outletId;
    authenticated.authToken = token;
    next();
  };
  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
    const subjectId = token ? resolveSession(db, token, 'ADMIN') : undefined;
    if (!subjectId) {
      res.status(401).json({ error: 'ShopHop admin sign-in required' });
      return;
    }
    next();
  };
  const requireCustomer = (req: Request, res: Response, next: NextFunction) => {
    const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
    const customerId = token ? resolveCustomerSession(db, token) : undefined;
    if (!customerId) {
      res.status(401).json({ error: 'Customer verification required' });
      return;
    }
    (req as AuthenticatedRequest).customerId = customerId;
    (req as AuthenticatedRequest).authToken = token;
    next();
  };

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/malls', (_req, res) => {
    res.json({ malls: service.listMalls() });
  });

  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    res.json({ overview: service.getAdminOverview() });
  });

  app.post('/api/customer/otp/request', async (req, res, next) => {
    try {
      const { type, contact } = req.body ?? {};
      if (type !== 'email' && type !== 'mobile') {
        throw new ServiceError(400, 'type must be email or mobile');
      }
      if (typeof contact !== 'string') throw new ServiceError(400, 'contact is required');
      await sendCustomerOtp(db, type, contact);
      res.json({ ok: true, expiresInSeconds: 600 });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/customer/otp/verify', (req, res, next) => {
    try {
      const { type, contact, code } = req.body ?? {};
      if (type !== 'email' && type !== 'mobile') {
        throw new ServiceError(400, 'type must be email or mobile');
      }
      if (typeof contact !== 'string' || typeof code !== 'string') {
        throw new ServiceError(400, 'contact and verification code are required');
      }
      const customer = verifyCustomerOtp(db, type, contact, code);
      const token = issueCustomerSession(db, customer.id);
      res.json({ token, customer });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/customer/me', requireCustomer, (req, res) => {
    const customerId = (req as AuthenticatedRequest).customerId!;
    const customer = db.prepare(
      'SELECT id, email, phone, display_name FROM customers WHERE id = ?',
    ).get(customerId) as { id: string; email: string | null; phone: string | null; display_name: string };
    res.json({
      customer: {
        id: customer.id,
        email: customer.email,
        phone: customer.phone,
        displayName: customer.display_name,
      },
    });
  });

  app.post('/api/customer/logout', requireCustomer, (req, res) => {
    const token = (req as AuthenticatedRequest).authToken;
    if (token) revokeCustomerSession(db, token);
    res.json({ ok: true });
  });

  app.get('/api/customer/orders', requireCustomer, (req, res) => {
    const customerId = (req as AuthenticatedRequest).customerId!;
    res.json({ orders: service.listCustomerOrdersById(customerId) });
  });

  app.get('/api/vendor/food-courts', (req, res) => {
    const pincode = typeof req.query.pincode === 'string' ? req.query.pincode : '';
    res.json({ foodCourts: service.listFoodCourtsByPincode(pincode) });
  });

  app.post('/api/vendor/applications', (req, res, next) => {
    try {
      const application = service.createVendorApplication(req.body);
      res.status(201).json({ application });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/vendor/login', (req, res, next) => {
    try {
      const { token, profile } = service.loginVendor(req.body?.loginId, req.body?.password);
      res.json({ token, profile });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/vendor/logout', requireVendor, (req, res) => {
    const token = (req as AuthenticatedRequest).authToken;
    if (token) revokeSession(db, token);
    res.json({ ok: true });
  });

  app.get('/api/vendor/me', requireVendor, (req, res, next) => {
    try {
      const outletId = (req as AuthenticatedRequest).vendorOutletId!;
      const account = db.prepare(
        'SELECT login_id FROM vendor_accounts WHERE outlet_id = ?',
      ).get(outletId) as { login_id: string } | undefined;
      if (!account) throw new ServiceError(401, 'Vendor account is no longer active');
      res.json({ profile: service.getVendorProfile(outletId, account.login_id) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/vendor/menu-items', requireVendor, (req, res, next) => {
    try {
      const outletId = (req as AuthenticatedRequest).vendorOutletId!;
      const menuItem = service.createVendorMenuItem(outletId, req.body);
      res.status(201).json({ menuItem });
    } catch (error) {
      next(error);
    }
  });

  app.patch('/api/vendor/menu-items/:menuItemId/availability', requireVendor, (req, res, next) => {
    try {
      if (typeof req.body?.isAvailable !== 'boolean') {
        throw new ServiceError(400, 'isAvailable must be a boolean');
      }
      const menuItem = service.updateVendorMenuAvailability(
        (req as AuthenticatedRequest).vendorOutletId!,
        req.params.menuItemId,
        req.body.isAvailable,
      );
      res.json({ menuItem });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/vendor/orders', requireVendor, (req, res, next) => {
    try {
      const from = typeof req.query.from === 'string' ? req.query.from : undefined;
      res.json({
        orders: service.listVendorOrders((req as AuthenticatedRequest).vendorOutletId!, from),
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/vendor/reports', requireVendor, (req, res, next) => {
    try {
      if (typeof req.query.from !== 'string' || typeof req.query.to !== 'string') {
        throw new ServiceError(400, 'from and to dates are required');
      }
      res.json({
        report: service.getVendorReport(
          (req as AuthenticatedRequest).vendorOutletId!,
          req.query.from,
          req.query.to,
        ),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/vendor/stream-token', requireVendor, (req, res) => {
    const outletId = (req as AuthenticatedRequest).vendorOutletId!;
    res.json({ token: service.createVendorStreamToken(outletId) });
  });

  app.post('/api/admin/login', (req, res) => {
    const adminLoginId = process.env.SHOPHOP_ADMIN_LOGIN_ID?.trim().toLowerCase();
    const adminPassword = process.env.SHOPHOP_ADMIN_PASSWORD;
    if (!adminLoginId || !adminPassword) {
      res.status(503).json({
        error: 'Admin access is not configured. Set SHOPHOP_ADMIN_LOGIN_ID and SHOPHOP_ADMIN_PASSWORD on the API service.',
      });
      return;
    }
    const loginId = typeof req.body?.loginId === 'string' ? req.body.loginId.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!constantTimeEqual(loginId, adminLoginId) || !constantTimeEqual(password, adminPassword)) {
      res.status(401).json({ error: 'Invalid admin login ID or password' });
      return;
    }
    res.json({ token: issueSession(db, 'ADMIN', adminLoginId) });
  });

  app.post('/api/admin/logout', requireAdmin, (req, res) => {
    const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
    if (token) revokeSession(db, token);
    res.json({ ok: true });
  });

  app.get('/api/admin/applications', requireAdmin, (_req, res) => {
    res.json({ applications: service.listVendorApplications() });
  });

  app.patch('/api/admin/applications/:applicationId', requireAdmin, (req, res, next) => {
    try {
      const decision = req.body?.decision;
      if (decision !== 'APPROVED' && decision !== 'REJECTED') {
        throw new ServiceError(400, 'decision must be APPROVED or REJECTED');
      }
      const application = service.decideVendorApplication(req.params.applicationId, decision);
      res.json({ application });
    } catch (error) {
      next(error);
    }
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

  app.post('/api/orders/checkout', requireCustomer, (req, res, next) => {
    try {
      const customerId = (req as AuthenticatedRequest).customerId!;
      const result = service.createCheckout(req.body, customerId);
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

  app.get('/api/vendor/outlets/:outletId/orders', requireVendor, (req, res, next) => {
    try {
      if ((req as AuthenticatedRequest).vendorOutletId !== req.params.outletId) {
        throw new ServiceError(403, 'This outlet does not belong to your account');
      }
      const orders = service.getOutletOrderBook(req.params.outletId);
      res.json({ orders });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/vendor/orders/:outletOrderId/status', requireVendor, (req, res, next) => {
    try {
      const status = req.body?.status as OrderStatus;
      if (!status) {
        throw new ServiceError(400, 'status is required');
      }
      const outletOrder = service.updateOutletOrderStatus(
        req.params.outletOrderId,
        status,
        (req as AuthenticatedRequest).vendorOutletId,
      );
      res.json({ outletOrder });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/vendor/outlets/:outletId/availability', requireVendor, (req, res, next) => {
    try {
      if (typeof req.body?.isOpen !== 'boolean') {
        throw new ServiceError(400, 'isOpen must be a boolean');
      }
      const isOpen = req.body.isOpen;
      res.json(service.toggleOutletOpen(
        req.params.outletId,
        isOpen,
        (req as AuthenticatedRequest).vendorOutletId,
      ));
    } catch (err) {
      next(err);
    }
  });

  // Real-time SSE streams for Outlet Order Books & Customer Order Trackers
  app.get('/api/stream/outlet/:outletId', (req, res) => {
    const streamToken = typeof req.query.token === 'string' ? req.query.token : '';
    if (!service.isVendorStreamTokenValid(req.params.outletId, streamToken)) {
      res.status(401).end();
      return;
    }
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
