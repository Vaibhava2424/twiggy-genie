import React, { useEffect, useState } from 'react';
import {
  Bike,
  CheckCircle2,
  ChefHat,
  Clock,
  FastForward,
  PackageCheck,
  XCircle,
} from 'lucide-react';
import { api, getStoredToken } from '../api';
import type { OrderDetail, OrderStatus } from '../types';

const STEPS: Array<{ status: OrderStatus; label: string; icon: React.ReactNode }> = [
  { status: 'PLACED', label: 'Placed', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
  { status: 'ACCEPTED', label: 'Accepted', icon: <Clock className="h-3.5 w-3.5" /> },
  { status: 'PREPARING', label: 'Preparing', icon: <ChefHat className="h-3.5 w-3.5" /> },
  { status: 'OUT_FOR_DELIVERY', label: 'On the way', icon: <Bike className="h-3.5 w-3.5" /> },
  { status: 'DELIVERED', label: 'Delivered', icon: <PackageCheck className="h-3.5 w-3.5" /> },
];

export function OrderTracker({
  initialOrder,
  onOrderChange,
}: {
  initialOrder: OrderDetail;
  onOrderChange?: (order: OrderDetail) => void;
}) {
  const [order, setOrder] = useState<OrderDetail>(initialOrder);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setOrder(initialOrder);
  }, [initialOrder.order_id, initialOrder.status]);

  // Subscribe to live SSE status stream (G3)
  useEffect(() => {
    const id = order.order_id;
    if (!id || order.status === 'DELIVERED' || order.status === 'CANCELLED') return;
    const token = getStoredToken();
    if (!token) return;

    const es = new EventSource(
      `/api/orders/${encodeURIComponent(id)}/events?token=${encodeURIComponent(token)}`
    );

    const handleUpdate = (e: MessageEvent) => {
      try {
        const updated = JSON.parse(e.data) as OrderDetail;
        setOrder(updated);
        onOrderChange?.(updated);
      } catch {
        // ignore parse errors
      }
    };

    es.addEventListener('snapshot', handleUpdate);
    es.addEventListener('status', handleUpdate);
    es.addEventListener('complete', (e) => {
      handleUpdate(e as MessageEvent);
      es.close();
    });

    return () => {
      es.close();
    };
  }, [order.order_id, order.status === 'DELIVERED' || order.status === 'CANCELLED']);

  const currentIdx = STEPS.findIndex((s) => s.status === order.status);
  const isCancelled = order.status === 'CANCELLED';
  const canCancel = order.status === 'PLACED' || order.status === 'ACCEPTED';
  const isDone = order.status === 'DELIVERED' || isCancelled;

  const handleCancel = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.cancelOrder(order.order_id, 'Cancelled from live tracker');
      setOrder(updated);
      onOrderChange?.(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel');
    } finally {
      setBusy(false);
    }
  };

  const handleAdvance = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.advanceOrder(order.order_id);
      setOrder(updated);
      onOrderChange?.(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to advance');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 rounded-2xl border border-orange-200/80 bg-gradient-to-br from-white to-orange-50/40 p-4 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-slate-900">{order.order_id}</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                isCancelled
                  ? 'bg-red-100 text-red-700'
                  : order.status === 'DELIVERED'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-brand-100 text-brand-700'
              }`}
            >
              {!isDone && <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-brand-600" />}
              {order.status.replace(/_/g, ' ')}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            {order.restaurant_name} · <span className="font-semibold text-slate-900">₹{order.total}</span>
            {!isDone && order.eta_remaining_minutes !== undefined && (
              <span className="text-slate-500"> · ~{order.eta_remaining_minutes} mins left</span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {!isDone && (
            <button
              type="button"
              onClick={handleAdvance}
              disabled={busy}
              title="Fast-forward simulator step"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-brand-300 hover:text-brand-600 disabled:opacity-50"
            >
              <FastForward className="h-3 w-3" />
              Step
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={handleCancel}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              <XCircle className="h-3 w-3" />
              Cancel
            </button>
          )}
        </div>
      </div>

      {isCancelled ? (
        <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          Order cancelled{order.cancel_reason ? `: ${order.cancel_reason}` : '.'}
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-5 gap-1">
          {STEPS.map((step, idx) => {
            const active = idx <= currentIdx;
            const current = idx === currentIdx;
            return (
              <div key={step.status} className="flex flex-col items-center text-center">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-full border transition-all ${
                    active
                      ? current
                        ? 'border-brand-500 bg-brand-500 text-white shadow-sm ring-4 ring-brand-100'
                        : 'border-leaf-500 bg-leaf-500 text-white'
                      : 'border-slate-200 bg-white text-slate-300'
                  }`}
                >
                  {step.icon}
                </div>
                <span
                  className={`mt-1 text-[10px] font-medium ${
                    active ? 'text-slate-900' : 'text-slate-400'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      <p className="mt-3 text-[10px] text-slate-400">
        Live SSE stream · Delivering to {order.delivery_address}
      </p>
    </div>
  );
}
