import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../src/app';

async function startTestServer() {
  const { app, db } = createApp(':memory:');
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    close: async () => {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
      db.close();
    },
  };
}

async function setOutletOpen(baseUrl: string, outletId: string, isOpen = true) {
  const response = await fetch(
    `${baseUrl}/api/vendor/outlets/${outletId}/availability`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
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

test('outlets start offline and accept orders after the vendor goes live', async () => {
  const srv = await startTestServer();
  try {
    const checkout = () =>
      fetch(`${srv.baseUrl}/api/orders/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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

    await setOutletOpen(srv.baseUrl, 'out-spice-route');
    const liveResponse = await checkout();
    assert.equal(liveResponse.status, 201);
  } finally {
    await srv.close();
  }
});

test('failed payment does not create outlet order book entries', async () => {
  const srv = await startTestServer();
  try {
    await setOutletOpen(srv.baseUrl, 'out-spice-route');
    const checkoutRes = await fetch(`${srv.baseUrl}/api/orders/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
    await setOutletOpen(srv.baseUrl, 'out-spice-route');
    await setOutletOpen(srv.baseUrl, 'out-napoli-slice');
    // Connect to Spice Route SSE order book before placing order
    const sseRes = await fetch(
      `${srv.baseUrl}/api/stream/outlet/out-spice-route`,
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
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
        headers: { 'Content-Type': 'application/json' },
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'COMPLETED' }),
      },
    );
    assert.equal(badRes.status, 409);
  } finally {
    sseAbort.abort();
    await srv.close();
  }
});
