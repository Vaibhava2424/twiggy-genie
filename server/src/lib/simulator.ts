import { EventEmitter } from 'node:events';
import { CONFIG } from '../config.js';
import { queryAll, queryOne, withTransaction } from '../db.js';

export const ORDER_LIFECYCLE = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export type OrderStatus = (typeof ORDER_LIFECYCLE)[number] | 'CANCELLED';

const STATUS_MESSAGES: Record<OrderStatus, string> = {
  PLACED: 'Order placed and sent to the restaurant.',
  ACCEPTED: 'Restaurant accepted your order.',
  PREPARING: 'Kitchen is freshly preparing your dishes.',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way.',
  DELIVERED: 'Order delivered. Enjoy your meal!',
  CANCELLED: 'Order was cancelled.',
};

export interface OrderUpdateEvent {
  order_id: string;
  user_id: string;
  status: OrderStatus;
  message: string;
  created_at: string;
}

class OrderEventBus extends EventEmitter {}
export const orderEvents = new OrderEventBus();
orderEvents.setMaxListeners(100);

let simulatorTimer: NodeJS.Timeout | null = null;

export function getNextOrderStatus(current: string): OrderStatus | null {
  const idx = ORDER_LIFECYCLE.indexOf(current as (typeof ORDER_LIFECYCLE)[number]);
  if (idx === -1 || idx >= ORDER_LIFECYCLE.length - 1) return null;
  return ORDER_LIFECYCLE[idx + 1];
}

export async function advanceOrderStatus(
  orderId: string,
  expectedUserId?: string
): Promise<OrderUpdateEvent | null> {
  const row = await queryOne<{ id: string; user_id: string; status: string }>(
    expectedUserId
      ? 'SELECT id, user_id, status FROM orders WHERE id = ? AND user_id = ?'
      : 'SELECT id, user_id, status FROM orders WHERE id = ?',
    expectedUserId ? [orderId, expectedUserId] : [orderId]
  );
  if (!row) return null;

  const next = getNextOrderStatus(row.status);
  if (!next) return null;

  const now = new Date().toISOString();
  const message = STATUS_MESSAGES[next];

  await withTransaction((db) => {
    db.run(
      'UPDATE orders SET status = ?, status_updated_at = ?, updated_at = ? WHERE id = ?',
      [next, now, now, row.id]
    );
    db.run(
      'INSERT INTO order_events (order_id, status, message, created_at) VALUES (?, ?, ?, ?)',
      [row.id, next, message, now]
    );
  });

  const evt: OrderUpdateEvent = {
    order_id: row.id,
    user_id: row.user_id,
    status: next,
    message,
    created_at: now,
  };
  orderEvents.emit(`order:${row.id}`, evt);
  orderEvents.emit(`user:${row.user_id}`, evt);
  return evt;
}

export async function tickOrderSimulator(): Promise<number> {
  const cutoffMs = Date.now() - CONFIG.orderStepSeconds * 1000;
  const activeOrders = await queryAll<{
    id: string;
    user_id: string;
    status: string;
    status_updated_at: string;
  }>(
    `SELECT id, user_id, status, status_updated_at
     FROM orders
     WHERE status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY')`
  );

  let advanced = 0;
  for (const order of activeOrders) {
    const lastMs = new Date(order.status_updated_at).getTime();
    if (Number.isFinite(lastMs) && lastMs <= cutoffMs) {
      const evt = await advanceOrderStatus(order.id);
      if (evt) advanced++;
    }
  }
  return advanced;
}

export function startOrderSimulator(): void {
  if (simulatorTimer) return;
  const pollMs = Math.max(1500, Math.min(4000, Math.floor((CONFIG.orderStepSeconds * 1000) / 3)));
  simulatorTimer = setInterval(() => {
    tickOrderSimulator().catch((err) => {
      console.error('[simulator] tick error:', err);
    });
  }, pollMs);
  simulatorTimer.unref();
}

export function stopOrderSimulator(): void {
  if (simulatorTimer) {
    clearInterval(simulatorTimer);
    simulatorTimer = null;
  }
}

export function getStatusMessage(status: OrderStatus): string {
  return STATUS_MESSAGES[status] || `Order status updated to ${status}.`;
}
