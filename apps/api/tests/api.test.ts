import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../src/app';
import { hashPassword, issueCustomerSession } from '../src/auth';

async function startTestServer() {
  const previousAdminId = process.env.SHOPHOP_ADMIN_LOGIN_ID;
  const previousAdminPassword = process.env.SHOPHOP_ADMIN_PASSWORD;
  process.env.SHOPHOP_ADMIN_LOGIN_ID = 'test-admin';
  process.env.SHOPHOP_ADMIN_PASSWORD = 'test-admin-password';
  const { app, db } = createApp(':memory:');
  const customerId = 'test-customer';
  db.prepare(
    'INSERT INTO customers (id, email, phone, display_name, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(customerId, 'customer@example.com', '9876543210', 'Test Customer', new Date().toISOString());
  const customerToken = issueCustomerSession(db, customerId);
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
    customerToken,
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

test('vendor application requires admin approval before login and outlet creation', async () => {
  const srv = await startTestServer();
  try {
    const courtsResponse = await fetch(
      `${srv.baseUrl}/api/vendor/food-courts?pincode=560066`,
    );
    const courts = await courtsResponse.json() as { foodCourts: Array<{ id: string }> };
    assert.ok(courts.foodCourts.some((court) => court.id === 'mall-orion'));

    const applicationResponse = await fetch(`${srv.baseUrl}/api/vendor/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${srv.customerToken}` },
      body: JSON.stringify({
        outletName: 'Test Noodle House',
        outletAddress: 'Unit 12, Level 2',
        pincode: '110001',
        city: 'New Delhi',
        newFoodCourtName: 'Central Delhi Food Hall',
        newFoodCourtAddress: '100 Market Road',
        cuisines: ['Chinese', 'Noodles'],
        contactName: 'Test Owner',
        email: 'owner@example.test',
        phone: '+91 9876543210',
        loginId: 'test-noodles',
        password: 'strong-test-password',
      }),
    });
    assert.equal(applicationResponse.status, 201);
    const { application } = await applicationResponse.json() as {
      application: { id: string; status: string };
    };
    assert.equal(application.status, 'PENDING');

    const pendingLogin = await fetch(`${srv.baseUrl}/api/vendor/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId: 'test-noodles', password: 'strong-test-password' }),
    });
    assert.equal(pendingLogin.status, 403);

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
      profile: { outlet: { id: string; isOpen: boolean }; mall: { pincode: string } };
    };
    assert.equal(profile.outlet.isOpen, false);
    assert.equal(profile.mall.pincode, '110001');

    const menuResponse = await fetch(`${srv.baseUrl}/api/vendor/menu-items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${vendorToken}` },
      body: JSON.stringify({
        name: 'Chili Garlic Noodles',
        description: 'Wok tossed noodles',
        category: 'Noodles',
        cuisine: 'Chinese',
        dietaryType: 'VEG',
        priceCents: 18900,
        prepMins: 12,
      }),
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${spiceToken}` },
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
