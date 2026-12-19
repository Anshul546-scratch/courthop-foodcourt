import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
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
import { isOtpTestMode, sendCustomerOtp, verifyCustomerOtp } from './otp.js';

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
  app.use(express.json({ limit: '3mb' }));
  const uploadsDir = process.env.SHOPHOP_UPLOADS_DIR ?? path.join(process.cwd(), 'uploads');
  app.use('/uploads', express.static(uploadsDir, { index: false, maxAge: '7d', immutable: true }));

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

  app.get('/api/malls/nearby', (req, res, next) => {
    try {
      const latitude = Number(req.query.latitude);
      const longitude = Number(req.query.longitude);
      res.json({ foodCourts: service.listNearbyFoodCourts(latitude, longitude) });
    } catch (error) {
      next(error);
    }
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
      res.json({
        ok: true,
        expiresInSeconds: 600,
        ...(isOtpTestMode() ? { testCode: '123456' } : {}),
      });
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

  app.get('/api/vendor/menu-suggestions', (_req, res) => {
    res.json(service.getVendorMenuSuggestions());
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
      res.json(service.loginVendor(req.body?.loginId, req.body?.password));
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/vendor/application-status', (req, res) => {
    const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
    const applicationId = token ? resolveSession(db, token, 'VENDOR_PENDING') : undefined;
    if (!applicationId) {
      res.status(401).json({ error: 'Vendor sign-in required' });
      return;
    }
    const application = db.prepare(
      'SELECT outlet_name, status FROM vendor_applications WHERE id = ?',
    ).get(applicationId) as { outlet_name: string; status: string } | undefined;
    if (!application) {
      res.status(401).json({ error: 'Application no longer exists' });
      return;
    }
    res.json({ outletName: application.outlet_name, status: application.status });
  });

  app.post('/api/vendor/logout', (req, res) => {
    const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token || (!resolveSession(db, token, 'VENDOR') && !resolveSession(db, token, 'VENDOR_PENDING'))) {
      res.status(401).json({ error: 'Vendor sign-in required' });
      return;
    }
    revokeSession(db, token);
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

  app.post('/api/vendor/menu-images', requireVendor, async (req, res, next) => {
    try {
      const { mimeType, imageData } = req.body ?? {};
      const extensions: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
      };
      if (typeof mimeType !== 'string' || !extensions[mimeType] ||
          typeof imageData !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(imageData)) {
        throw new ServiceError(400, 'Upload a JPEG, PNG, or WebP image');
      }
      const buffer = Buffer.from(imageData, 'base64');
      if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
        throw new ServiceError(413, 'Image must be no larger than 2 MB');
      }
      const validSignature = mimeType === 'image/png'
        ? buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : mimeType === 'image/jpeg'
          ? buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
          : buffer.toString('ascii', 0, 4) === 'RIFF' &&
            buffer.toString('ascii', 8, 12) === 'WEBP';
      if (!validSignature) throw new ServiceError(400, 'Image content does not match the selected image type');
      await fs.mkdir(uploadsDir, { recursive: true });
      const filename = `${crypto.randomBytes(16).toString('hex')}.${extensions[mimeType]}`;
      await fs.writeFile(path.join(uploadsDir, filename), buffer, { flag: 'wx' });
      res.status(201).json({ path: `/uploads/${filename}` });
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

  app.get('/api/vendor/reports/orders', requireVendor, (req, res, next) => {
    try {
      if (typeof req.query.from !== 'string' || typeof req.query.to !== 'string') {
        throw new ServiceError(400, 'from and to dates are required');
      }
      res.json({ orders: service.listVendorReportOrders(
        (req as AuthenticatedRequest).vendorOutletId!, req.query.from, req.query.to,
      ) });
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

  app.post('/api/payments/confirm', requireCustomer, (req, res, next) => {
    try {
      service.assertCustomerPayment((req as AuthenticatedRequest).customerId!, req.body?.paymentId);
      const order = service.confirmPayment(req.body);
      res.json({ order });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/orders', requireCustomer, (req, res) => {
    res.json({ orders: service.listCustomerOrdersById((req as AuthenticatedRequest).customerId!) });
  });

  app.get('/api/orders/:orderId', requireCustomer, (req, res, next) => {
    try {
      service.assertCustomerOrder((req as AuthenticatedRequest).customerId!, req.params.orderId);
      const order = service.getOrder(req.params.orderId);
      res.json({ order });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders/:orderId/stream-token', requireCustomer, (req, res, next) => {
    try {
      res.json({ token: service.createCustomerStreamToken(
        (req as AuthenticatedRequest).customerId!, req.params.orderId,
      ) });
    } catch (error) {
      next(error);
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
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    if (!service.isCustomerStreamTokenValid(req.params.orderId, token)) {
      res.status(401).end();
      return;
    }
    const unsubscribe = hub.subscribeOrder(req.params.orderId, res);
    req.on('close', unsubscribe);
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ServiceError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    if (typeof err === 'object' && err !== null &&
        'type' in err && err.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request body is too large' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return { app, db, service, hub };
}
