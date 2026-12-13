import type { Response } from 'express';
import type { OrderStreamEvent, OutletOrderRecord } from '@foodcourt/shared';

export class OrderEventHub {
  private outletClients = new Map<string, Set<Response>>();
  private orderClients = new Map<string, Set<Response>>();

  subscribeOutlet(outletId: string, res: Response): () => void {
    return this.addClient(this.outletClients, outletId, res);
  }

  subscribeOrder(parentOrderId: string, res: Response): () => void {
    return this.addClient(this.orderClients, parentOrderId, res);
  }

  broadcastOutletOrder(type: 'order.created' | 'order.updated', outletOrder: OutletOrderRecord) {
    const payload: OrderStreamEvent = { type, outletOrder };
    this.sendToChannel(this.outletClients, outletOrder.outletId, payload);
    this.sendToChannel(this.orderClients, outletOrder.parentOrderId, payload);
  }

  private addClient(map: Map<string, Set<Response>>, key: string, res: Response): () => void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let set = map.get(key);
    if (!set) {
      set = new Set();
      map.set(key, set);
    }
    set.add(res);

    const connected: OrderStreamEvent = {
      type: 'connected',
      timestamp: new Date().toISOString(),
    };
    res.write(`data: ${JSON.stringify(connected)}\n\n`);

    const keepAlive = setInterval(() => {
      res.write(`: heartbeat\n\n`);
    }, 20000);

    return () => {
      clearInterval(keepAlive);
      const current = map.get(key);
      if (current) {
        current.delete(res);
        if (current.size === 0) map.delete(key);
      }
    };
  }

  private sendToChannel(
    map: Map<string, Set<Response>>,
    key: string,
    event: OrderStreamEvent,
  ) {
    const clients = map.get(key);
    if (!clients || clients.size === 0) return;
    const frame = `data: ${JSON.stringify(event)}\n\n`;
    for (const client of clients) {
      client.write(frame);
    }
  }
}
