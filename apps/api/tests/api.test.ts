import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../src/app';
import { hashPassword, issueCustomerSession } from '../src/auth';
import { initDatabase } from '../src/db';
import { verifyCustomerOtp } from '../src/otp';

async function startTestServer(uploadsDir?: string) {
  const previousAdminId = process.env.SHOPHOP_ADMIN_LOGIN_ID;
  const previousAdminPassword = process.env.SHOPHOP_ADMIN_PASSWORD;
  const previousUploadsDir = process.env.SHOPHOP_UPLOADS_DIR;
  process.env.SHOPHOP_ADMIN_LOGIN_ID = 'test-admin';
  process.env.SHOPHOP_ADMIN_PASSWORD = 'test-admin-password';
  if (uploadsDir) process.env.SHOPHOP_UPLOADS_DIR = uploadsDir;
  const { app, db } = createApp(':memory:');
  const customerId = 'test-customer';
  db.prepare(
    'INSERT INTO customers (id, email, phone, display_name, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(customerId, 'customer@example.com', '9876543210', 'Test Customer', new Date().toISOString());
  const customerToken = issueCustomerSession(db, customerId);
  db.prepare(
    'INSERT INTO customers (id, email, phone, display_name, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run('other-customer', 'other@example.com', null, 'Other Customer', new Date().toISOString());
  const otherCustomerToken = issueCustomerSession(db, 'other-customer');
  for (const [loginId, outletId] of [
    ['test-spice', 'out-spice-route'],
    ['test-napoli', 'out-napoli-slice'],
  ]) {
    const { hash, salt } = hashPassword('test-vendor-password');
    db.prepare(
      `INSERT INTO vendor_accounts (login_id, outlet_id, password_hash, password_salt, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(loginId, outletId, hash, salt, new Date().toISOString());
  }
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    db,
    customerToken,
    otherCustomerToken,
    loginVendor: async (loginId = 'test-spice') => {
      const response = await fetch(`${baseUrl}/api/vendor/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId, password: 'test-vendor-password' }),
      });
      assert.equal(response.status, 200);
      return (await response.json() as { token: string }).token;
    },
    close: async () => {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
      db.close();
      if (previousAdminId === undefined) delete process.env.SHOPHOP_ADMIN_LOGIN_ID;
      else process.env.SHOPHOP_ADMIN_LOGIN_ID = previousAdminId;
      if (previousAdminPassword === undefined) delete process.env.SHOPHOP_ADMIN_PASSWORD;
      else process.env.SHOPHOP_ADMIN_PASSWORD = previousAdminPassword;
      if (previousUploadsDir === undefined) delete process.env.SHOPHOP_UPLOADS_DIR;
      else process.env.SHOPHOP_UPLOADS_DIR = previousUploadsDir;
    },
  };
}

async function setOutletOpen(baseUrl: string, token: string, outletId: string, isOpen = true) {
  const response = await fetch(
    `${baseUrl}/api/vendor/outlets/${outletId}/availability`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ isOpen }),
    },
  );
  assert.equal(response.status, 200);
}

test('multi-filter exploration narrows outlets and items accurately', async () => {
  const srv = await startTestServer();
  try {
    const mallsRes = await fetch(`${srv.baseUrl}/api/malls`);
    assert.equal(mallsRes.status, 200);
    const { malls } = (await mallsRes.json()) as { malls: Array<{ id: string }> };
    assert.ok(malls.length >= 2);

    const exploreRes = await fetch(
      `${srv.baseUrl}/api/malls/mall-orion/explore?cuisines=Ramen&dietary=VEGAN`,
    );
    assert.equal(exploreRes.status, 200);
    const data = (await exploreRes.json()) as {
      outlets: Array<{ id: string }>;
      items: Array<{ id: string; name: string; dietaryType: string }>;
    };
    assert.equal(data.outlets.length, 1);
    assert.equal(data.outlets[0].id, 'out-wok-republic');
    assert.equal(data.items.length, 1);
    assert.equal(data.items[0].name, 'Spicy Miso Ramen');
    assert.equal(data.items[0].dietaryType, 'VEGAN');
  } finally {
    await srv.close();
  }
});

test('nearby food court lookup sorts stored map locations by distance', async () => {
  const srv = await startTestServer();
  try {
    const response = await fetch(
      `${srv.baseUrl}/api/malls/nearby?latitude=18.9388&longitude=72.8354`,
    );
    assert.equal(response.status, 200);
    const { foodCourts } = await response.json() as {
      foodCourts: Array<{ id: string; distanceKm: number }>;
    };
    assert.equal(foodCourts[0].id, 'mall-skyline');
    assert.equal(foodCourts[0].distanceKm, 0);
    assert.equal((await fetch(`${srv.baseUrl}/api/malls/nearby?latitude=91&longitude=0`)).status, 400);
  } finally {
    await srv.close();
  }
});

test('test OTP mode uses 123456 only outside production', async () => {
  const oldMode = process.env.SHOPHOP_OTP_TEST_MODE;
  const oldNodeEnv = process.env.NODE_ENV;
  const oldSecret = process.env.SHOPHOP_OTP_SECRET;
  process.env.SHOPHOP_OTP_TEST_MODE = 'true';
  process.env.NODE_ENV = 'test';
  delete process.env.SHOPHOP_OTP_SECRET;
  const srv = await startTestServer();
  try {
    const requested = await fetch(`${srv.baseUrl}/api/customer/otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'email', contact: 'otp@example.com' }),
    });
    assert.equal(requested.status, 200);
    assert.equal((await requested.json() as { testCode: string }).testCode, '123456');
    process.env.NODE_ENV = 'production';
    const productionRequest = await fetch(`${srv.baseUrl}/api/customer/otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'email', contact: 'prod@example.com' }),
    });
    assert.equal(productionRequest.status, 503);
    process.env.NODE_ENV = 'test';
    const verified = await fetch(`${srv.baseUrl}/api/customer/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'email', contact: 'otp@example.com', code: '123456' }),
    });
    assert.equal(verified.status, 200);
  } finally {
    await srv.close();
    if (oldMode === undefined) delete process.env.SHOPHOP_OTP_TEST_MODE;
    else process.env.SHOPHOP_OTP_TEST_MODE = oldMode;
    if (oldNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldNodeEnv;
    if (oldSecret === undefined) delete process.env.SHOPHOP_OTP_SECRET;
    else process.env.SHOPHOP_OTP_SECRET = oldSecret;
  }
});

test('vendor photo upload requires authorization and validates image bytes', async () => {
  const uploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'shophop-upload-test-'));
  const srv = await startTestServer(uploadsDir);
  try {
    const unauthorized = await fetch(`${srv.baseUrl}/api/vendor/menu-images`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mimeType: 'image/png', imageData: 'aGVsbG8=' }),
    });
    assert.equal(unauthorized.status, 401);
    const token = await srv.loginVendor();
    const invalid = await fetch(`${srv.baseUrl}/api/vendor/menu-images`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ mimeType: 'image/png', imageData: 'aGVsbG8=' }),
    });
    assert.equal(invalid.status, 400);
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lWQAAAAASUVORK5CYII=';
    const uploaded = await fetch(`${srv.baseUrl}/api/vendor/menu-images`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ mimeType: 'image/png', imageData: png }),
    });
    assert.equal(uploaded.status, 201);
    const { path: imagePath } = await uploaded.json() as { path: string };
    const imageResponse = await fetch(`${srv.baseUrl}${imagePath}`);
    assert.equal(imageResponse.status, 200);
    assert.equal(imageResponse.headers.get('content-type'), 'image/png');
  } finally {
    await srv.close();
    await fs.rm(uploadsDir, { recursive: true, force: true });
  }
});

test('vendor application requires admin approval before login and outlet creation', async () => {
  const srv = await startTestServer();
  try {
    const courtsResponse = await fetch(
      `${srv.baseUrl}/api/vendor/food-courts?pincode=560066`,
    );
    const courts = await courtsResponse.json() as { foodCourts: Array<{ id: string }> };
    assert.ok(courts.foodCourts.some((court) => court.id === 'mall-orion'));

    const applicationDetails = {
      outletName: 'Test Noodle House',
      outletAddress: 'Unit 12, Level 2',
      pincode: '110001',
      city: 'New Delhi',
      newFoodCourtName: 'Central Delhi Food Hall',
      newFoodCourtAddress: '100 Market Road',
      newFoodCourtLatitude: 28.6329,
      newFoodCourtLongitude: 77.2195,
      cuisines: ['Chinese', 'Noodles'],
      cuisineSubcategories: { Chinese: ['Szechuan', 'Hakka'] },
      contactName: 'Test Owner',
      email: 'owner@example.test',
      phone: '+91 9876543210',
      loginId: 'test-noodles',
      password: 'strong-test-password',
    };
    const invalidApplication = await fetch(`${srv.baseUrl}/api/vendor/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.customerToken}` },
      body: JSON.stringify({ ...applicationDetails, cuisines: [] }),
    });
    assert.equal(invalidApplication.status, 400);

    const applicationResponse = await fetch(`${srv.baseUrl}/api/vendor/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.customerToken}` },
      body: JSON.stringify(applicationDetails),
    });
    assert.equal(applicationResponse.status, 201);
    const { application } = await applicationResponse.json() as {
      application: { id: string; status: string; cuisineSubcategories: Record<string, string[]> };
    };
    assert.equal(application.status, 'PENDING');
    assert.deepEqual(application.cuisineSubcategories, { Chinese: ['Szechuan', 'Hakka'] });
    const duplicateLogin = await fetch(`${srv.baseUrl}/api/vendor/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.customerToken}` },
      body: JSON.stringify({ ...applicationDetails, loginId: 'TEST-NOODLES', outletName: 'Another Outlet' }),
    });
    assert.equal(duplicateLogin.status, 409);

    const pendingLogin = await fetch(`${srv.baseUrl}/api/vendor/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: 'test-noodles', password: 'strong-test-password' }),
    });
    assert.equal(pendingLogin.status, 200);
    const pending = await pendingLogin.json() as { token: string; status: string };
    assert.equal(pending.status, 'PENDING');
    const pendingProfile = await fetch(`${srv.baseUrl}/api/vendor/me`, {
      headers: { Authorization: `Bearer ${pending.token}` },
    });
    assert.equal(pendingProfile.status, 401);
    const applicationStatus = await fetch(`${srv.baseUrl}/api/vendor/application-status`, {
      headers: { Authorization: `Bearer ${pending.token}` },
    });
    assert.equal((await applicationStatus.json() as { status: string }).status, 'PENDING');

    const unauthorizedQueue = await fetch(`${srv.baseUrl}/api/admin/applications`);
    assert.equal(unauthorizedQueue.status, 401);
    const adminLogin = await fetch(`${srv.baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: 'test-admin', password: 'test-admin-password' }),
    });
    assert.equal(adminLogin.status, 200);
    const { token: adminToken } = await adminLogin.json() as { token: string };
    const queueResponse = await fetch(`${srv.baseUrl}/api/admin/applications`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const queue = await queueResponse.json() as {
      applications: Array<{ id: string; status: string; password?: string }>;
    };
    assert.ok(queue.applications.some((item) => item.id === application.id));
    assert.equal(queue.applications.find((item) => item.id === application.id)?.password, undefined);

    const approvalResponse = await fetch(
      `${srv.baseUrl}/api/admin/applications/${application.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ decision: 'APPROVED' }),
      },
    );
    assert.equal(approvalResponse.status, 200);

    const vendorLogin = await fetch(`${srv.baseUrl}/api/vendor/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: 'test-noodles', password: 'strong-test-password' }),
    });
    assert.equal(vendorLogin.status, 200);
    const { token: vendorToken, profile } = await vendorLogin.json() as {
      token: string;
      profile: { outlet: { id: string; isOpen: boolean; cuisineSubcategories: Record<string, string[]> }; mall: { pincode: string; latitude: number | null; longitude: number | null } };
    };
    assert.equal(profile.outlet.isOpen, false);
    assert.equal(profile.mall.pincode, '110001');
    assert.equal(profile.mall.latitude, 28.6329);
    assert.equal(profile.mall.longitude, 77.2195);
    assert.deepEqual(profile.outlet.cuisineSubcategories, { Chinese: ['Szechuan', 'Hakka'] });

    const dish = {
      name: 'Chili Garlic Noodles',
      description: 'Wok tossed noodles',
      category: 'Noodles',
      cuisine: 'Chinese',
      dietaryType: 'VEG',
      priceCents: 18900,
      prepMins: 12,
      ingredients: ['Garlic', 'Noodles'],
    };
    for (const invalidDish of [
      { ...dish, description: '   ' },
      { ...dish, ingredients: [' ', ''] },
    ]) {
      const invalidResponse = await fetch(`${srv.baseUrl}/api/vendor/menu-items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${vendorToken}` },
        body: JSON.stringify(invalidDish),
      });
      assert.equal(invalidResponse.status, 400);
    }

    const menuResponse = await fetch(`${srv.baseUrl}/api/vendor/menu-items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${vendorToken}` },
      body: JSON.stringify(dish),
    });
    assert.equal(menuResponse.status, 201);
    const { menuItem } = await menuResponse.json() as {
      menuItem: { id: string; priceCents: number };
    };
    assert.equal(menuItem.priceCents, 18900);
    const profileResponse = await fetch(`${srv.baseUrl}/api/vendor/me`, {
      headers: { Authorization: `Bearer ${vendorToken}` },
    });
    const refreshedProfile = await profileResponse.json() as {
      profile: { menuItems: Array<{ id: string }> };
    };
    assert.ok(refreshedProfile.profile.menuItems.some((item) => item.id === menuItem.id));
    const suggestions = await fetch(`${srv.baseUrl}/api/vendor/menu-suggestions`);
    const options = await suggestions.json() as { cuisines: string[]; ingredients: string[] };
    assert.ok(options.cuisines.includes('Chinese'));
    assert.ok(options.ingredients.includes('Garlic'));
  } finally {
    await srv.close();
  }
});

test('outlets start offline and accept orders after the vendor goes live', async () => {
  const srv = await startTestServer();
  try {
    const token = await srv.loginVendor();
    const checkout = () =>
      fetch(`${srv.baseUrl}/api/orders/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.customerToken}` },
        body: JSON.stringify({
          mallId: 'mall-orion',
          customerName: 'Aarav',
          customerPhone: '9876543210',
          paymentMethod: 'UPI',
          items: [{ menuItemId: 'item-sr-1', quantity: 1 }],
        }),
      });

    const closedResponse = await checkout();
    assert.equal(closedResponse.status, 409);

    await setOutletOpen(srv.baseUrl, token, 'out-spice-route');
    const liveResponse = await checkout();
    assert.equal(liveResponse.status, 201);
  } finally {
    await srv.close();
  }
});

test('checkout rejects customers without a verified session', async () => {
  const srv = await startTestServer();
  try {
    const response = await fetch(`${srv.baseUrl}/api/orders/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mallId: 'mall-orion',
        customerName: 'Unverified',
        customerPhone: '9876543210',
        paymentMethod: 'UPI',
        items: [{ menuItemId: 'item-sr-1', quantity: 1 }],
      }),
    });
    assert.equal(response.status, 401);
  } finally {
    await srv.close();
  }
});

test('only the latest OTP can be used, and it cannot be replayed', () => {
  const oldSecret = process.env.SHOPHOP_OTP_SECRET;
  process.env.SHOPHOP_OTP_SECRET = 'test-secret';
  const db = initDatabase(':memory:');
  try {
    const hash = (code: string) => crypto.createHmac('sha256', 'test-secret').update(code).digest('hex');
    const insert = db.prepare(
      `INSERT INTO customer_otp_requests (id, contact_type, contact_value, code_hash, expires_at, sent_at)
       VALUES (?, 'email', 'otp@example.com', ?, ?, ?)`,
    );
    const expires = new Date(Date.now() + 600000).toISOString();
    insert.run('old', hash('123456'), expires, new Date(Date.now() - 60000).toISOString());
    insert.run('new', hash('654321'), expires, new Date().toISOString());
    assert.throws(() => verifyCustomerOtp(db, 'email', 'otp@example.com', '123456'));
    assert.equal(verifyCustomerOtp(db, 'email', 'otp@example.com', '654321').email, 'otp@example.com');
    assert.throws(() => verifyCustomerOtp(db, 'email', 'otp@example.com', '123456'));
    assert.throws(() => verifyCustomerOtp(db, 'email', 'otp@example.com', '654321'));
  } finally {
    db.close();
    if (oldSecret === undefined) delete process.env.SHOPHOP_OTP_SECRET;
    else process.env.SHOPHOP_OTP_SECRET = oldSecret;
  }
});

test('out-of-stock dishes remain visible but cannot be ordered', async () => {
  const srv = await startTestServer();
  try {
    const token = await srv.loginVendor();
    await setOutletOpen(srv.baseUrl, token, 'out-spice-route');
    const changed = await fetch(`${srv.baseUrl}/api/vendor/menu-items/item-sr-1/availability`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ isAvailable: false }),
    });
    assert.equal(changed.status, 200);
    const explore = await fetch(`${srv.baseUrl}/api/malls/mall-orion/explore`);
    const { items } = await explore.json() as { items: Array<{ id: string; isAvailable: boolean }> };
    assert.equal(items.find((item) => item.id === 'item-sr-1')?.isAvailable, false);
    const checkout = await fetch(`${srv.baseUrl}/api/orders/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.customerToken}` },
      body: JSON.stringify({
        mallId: 'mall-orion', customerName: 'Owner', paymentMethod: 'UPI',
        items: [{ menuItemId: 'item-sr-1', quantity: 1 }],
      }),
    });
    assert.equal(checkout.status, 409);
  } finally {
    await srv.close();
  }
});

test('customer orders, payments, and live streams are restricted to the owner', async () => {
  const srv = await startTestServer();
  const abort = new AbortController();
  try {
    const vendor = await srv.loginVendor();
    await setOutletOpen(srv.baseUrl, vendor, 'out-spice-route');
    const checkout = await fetch(`${srv.baseUrl}/api/orders/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.customerToken}` },
      body: JSON.stringify({
        mallId: 'mall-orion', customerName: 'Owner', paymentMethod: 'UPI',
        items: [{ menuItemId: 'item-sr-1', quantity: 1 }],
      }),
    });
    assert.equal(checkout.status, 201);
    const { order, paymentIntent } = await checkout.json() as {
      order: { id: string }; paymentIntent: { paymentId: string };
    };
    assert.equal((await fetch(`${srv.baseUrl}/api/orders`)).status, 401);
    assert.equal((await fetch(`${srv.baseUrl}/api/orders/${order.id}`)).status, 401);
    assert.equal((await fetch(`${srv.baseUrl}/api/stream/order/${order.id}`)).status, 401);
    assert.equal((await fetch(`${srv.baseUrl}/api/orders/${order.id}`, {
      headers: { Authorization: `Bearer ${srv.otherCustomerToken}` },
    })).status, 404);
    assert.equal((await fetch(`${srv.baseUrl}/api/orders/${order.id}/stream-token`, {
      method: 'POST', headers: { Authorization: `Bearer ${srv.otherCustomerToken}` },
    })).status, 404);
    assert.equal((await fetch(`${srv.baseUrl}/api/payments/confirm`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.otherCustomerToken}` },
      body: JSON.stringify({ paymentId: paymentIntent.paymentId, outcome: 'SUCCESS' }),
    })).status, 404);
    assert.equal((await fetch(`${srv.baseUrl}/api/payments/confirm`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${vendor}` },
      body: JSON.stringify({ paymentId: paymentIntent.paymentId, outcome: 'SUCCESS' }),
    })).status, 401);
    const ownOrders = await fetch(`${srv.baseUrl}/api/orders`, {
      headers: { Authorization: `Bearer ${srv.customerToken}` },
    });
    assert.equal((await ownOrders.json() as { orders: unknown[] }).orders.length, 1);
    const streamToken = await fetch(`${srv.baseUrl}/api/orders/${order.id}/stream-token`, {
      method: 'POST', headers: { Authorization: `Bearer ${srv.customerToken}` },
    });
    const { token } = await streamToken.json() as { token: string };
    assert.equal((await fetch(`${srv.baseUrl}/api/stream/order/not-this-order?token=${token}`)).status, 401);
    const stream = await fetch(`${srv.baseUrl}/api/stream/order/${order.id}?token=${token}`, { signal: abort.signal });
    assert.equal(stream.status, 200);
  } finally {
    abort.abort();
    await srv.close();
  }
});

test('vendor order dashboard is limited to 30 days while reports include older orders', async () => {
  const srv = await startTestServer();
  try {
    const token = await srv.loginVendor();
    await setOutletOpen(srv.baseUrl, token, 'out-spice-route');
    const checkout = await fetch(`${srv.baseUrl}/api/orders/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.customerToken}` },
      body: JSON.stringify({
        mallId: 'mall-orion', customerName: 'Owner', paymentMethod: 'UPI',
        items: [{ menuItemId: 'item-sr-1', quantity: 1 }],
      }),
    });
    const { paymentIntent } = await checkout.json() as { paymentIntent: { paymentId: string } };
    const confirm = await fetch(`${srv.baseUrl}/api/payments/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.customerToken}` },
      body: JSON.stringify({ paymentId: paymentIntent.paymentId, outcome: 'SUCCESS' }),
    });
    assert.equal(confirm.status, 200);
    const old = new Date(Date.now() - 45 * 86400000).toISOString();
    srv.db.prepare('UPDATE outlet_orders SET created_at = ?').run(old);
    const headers = { Authorization: `Bearer ${token}` };
    const dashboard = await fetch(`${srv.baseUrl}/api/vendor/outlets/out-spice-route/orders`, { headers });
    assert.equal((await dashboard.json() as { orders: unknown[] }).orders.length, 0);
    const from = encodeURIComponent(new Date(Date.now() - 60 * 86400000).toISOString());
    const to = encodeURIComponent(new Date().toISOString());
    const report = await fetch(`${srv.baseUrl}/api/vendor/reports/orders?from=${from}&to=${to}`, { headers });
    assert.equal((await report.json() as { orders: unknown[] }).orders.length, 1);
  } finally {
    await srv.close();
  }
});

test('failed payment does not create outlet order book entries', async () => {
  const srv = await startTestServer();
  try {
    const token = await srv.loginVendor();
    await setOutletOpen(srv.baseUrl, token, 'out-spice-route');
    const checkoutRes = await fetch(`${srv.baseUrl}/api/orders/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.customerToken}` },
      body: JSON.stringify({
        mallId: 'mall-orion',
        customerName: 'Aarav',
        customerPhone: '9876543210',
        paymentMethod: 'UPI',
        items: [{ menuItemId: 'item-sr-1', quantity: 1 }],
      }),
    });
    assert.equal(checkoutRes.status, 201);
    const { paymentIntent } = (await checkoutRes.json()) as {
      paymentIntent: { paymentId: string };
    };

    const confirmRes = await fetch(`${srv.baseUrl}/api/payments/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.customerToken}` },
      body: JSON.stringify({
        paymentId: paymentIntent.paymentId,
        outcome: 'FAILED',
      }),
    });
    assert.equal(confirmRes.status, 200);
    const { order } = (await confirmRes.json()) as {
      order: { paymentStatus: string; outletOrders: unknown[] };
    };
    assert.equal(order.paymentStatus, 'FAILED');
    assert.equal(order.outletOrders.length, 0);

    const vendorRes = await fetch(
      `${srv.baseUrl}/api/vendor/outlets/out-spice-route/orders`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const vendorData = (await vendorRes.json()) as { orders: unknown[] };
    assert.equal(vendorData.orders.length, 0);
  } finally {
    await srv.close();
  }
});

test('multi-outlet checkout routes split sub-orders and streams live SSE events', async () => {
  const srv = await startTestServer();
  const sseAbort = new AbortController();
  try {
    const spiceToken = await srv.loginVendor();
    const napoliToken = await srv.loginVendor('test-napoli');
    await setOutletOpen(srv.baseUrl, spiceToken, 'out-spice-route');
    await setOutletOpen(srv.baseUrl, napoliToken, 'out-napoli-slice');
    const streamTokenResponse = await fetch(`${srv.baseUrl}/api/vendor/stream-token`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${spiceToken}` },
    });
    const { token: streamToken } = await streamTokenResponse.json() as { token: string };
    // Connect to Spice Route SSE order book before placing order
    const sseRes = await fetch(
      `${srv.baseUrl}/api/stream/outlet/out-spice-route?token=${encodeURIComponent(streamToken)}`,
      { signal: sseAbort.signal },
    );
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();

    async function readNextEvent(): Promise<{ type: string; outletOrder?: { id: string; status: string } }> {
      let buffer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) throw new Error('SSE stream ended unexpectedly');
        buffer += decoder.decode(value, { stream: true });
        const idx = buffer.indexOf('\n\n');
        if (idx !== -1) {
          const chunk = buffer.slice(0, idx);
          const dataLine = chunk
            .split('\n')
            .find((line) => line.startsWith('data: '));
          if (dataLine) {
            return JSON.parse(dataLine.slice(6));
          }
          buffer = buffer.slice(idx + 2);
        }
      }
    }

    const connectedEvt = await readNextEvent();
    assert.equal(connectedEvt.type, 'connected');

    // Place a single multi-outlet order across Spice Route + Napoli Woodfire
    const checkoutRes = await fetch(`${srv.baseUrl}/api/orders/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.customerToken}` },
      body: JSON.stringify({
        mallId: 'mall-orion',
        customerName: 'Diya',
        customerPhone: '9988776655',
        paymentMethod: 'CARD',
        items: [
          { menuItemId: 'item-sr-2', quantity: 1, notes: 'Less spicy' },
          { menuItemId: 'item-np-1', quantity: 2 },
        ],
      }),
    });
    assert.equal(checkoutRes.status, 201);
    const { paymentIntent } = (await checkoutRes.json()) as {
      paymentIntent: { paymentId: string };
    };

    const confirmRes = await fetch(`${srv.baseUrl}/api/payments/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.customerToken}` },
      body: JSON.stringify({
        paymentId: paymentIntent.paymentId,
        outcome: 'SUCCESS',
      }),
    });
    assert.equal(confirmRes.status, 200);
    const { order } = (await confirmRes.json()) as {
      order: {
        paymentStatus: string;
        outletOrders: Array<{
          id: string;
          outletId: string;
          pickupToken: string;
          status: string;
        }>;
      };
    };
    assert.equal(order.paymentStatus, 'PAID');
    assert.equal(order.outletOrders.length, 2);

    const spiceSubOrder = order.outletOrders.find(
      (o) => o.outletId === 'out-spice-route',
    )!;
    const napoliSubOrder = order.outletOrders.find(
      (o) => o.outletId === 'out-napoli-slice',
    )!;
    assert.ok(spiceSubOrder.pickupToken.startsWith('FC01-'));
    assert.ok(napoliSubOrder.pickupToken.startsWith('FC03-'));

    // Verify Spice Route SSE received order.created automatically
    const createdEvt = await readNextEvent();
    assert.equal(createdEvt.type, 'order.created');
    assert.equal(createdEvt.outletOrder?.id, spiceSubOrder.id);

    // Advance Spice Route order through kitchen workflow
    const prepRes = await fetch(
      `${srv.baseUrl}/api/vendor/orders/${spiceSubOrder.id}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${spiceToken}` },
        body: JSON.stringify({ status: 'PREPARING' }),
      },
    );
    assert.equal(prepRes.status, 200);

    const updatedEvt = await readNextEvent();
    assert.equal(updatedEvt.type, 'order.updated');
    assert.equal(updatedEvt.outletOrder?.status, 'PREPARING');

    // Invalid transition COMPLETED from PREPARING directly should fail
    const badRes = await fetch(
      `${srv.baseUrl}/api/vendor/orders/${spiceSubOrder.id}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${spiceToken}` },
        body: JSON.stringify({ status: 'COMPLETED' }),
      },
    );
    assert.equal(badRes.status, 409);
  } finally {
    sseAbort.abort();
    await srv.close();
  }
});
