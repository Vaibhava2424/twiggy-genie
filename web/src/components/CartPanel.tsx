import React, { useState } from 'react';
import {
  AlertTriangle,
  Flame,
  MapPin,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../api';
import type { CartSummary, OrderDetail, OrderPreview } from '../types';

export function CartPanel({
  cart,
  preview,
  onCartChange,
  onPreviewChange,
  onOrderPlaced,
  onStartGroup,
}: {
  cart: CartSummary | null;
  preview: OrderPreview | null;
  onCartChange: (cart: CartSummary) => void;
  onPreviewChange: (preview: OrderPreview | null) => void;
  onOrderPlaced: (order: OrderDetail) => void;
  onStartGroup: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQty = async (dishId: string, nextQty: number) => {
    setBusy(true);
    setError(null);
    onPreviewChange(null);
    setHighValueChecked(false);
    try {
      const updated =
        nextQty <= 0 ? await api.removeCartItem(dishId) : await api.updateCartItem(dishId, nextQty);
      onCartChange(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update cart');
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    setBusy(true);
    setError(null);
    onPreviewChange(null);
    setHighValueChecked(false);
    try {
      const updated = await api.clearCart();
      onCartChange(updated);
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    setBusy(true);
    setError(null);
    setHighValueChecked(false);
    try {
      const prev = await api.previewOrder();
      onPreviewChange(prev);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not preview order');
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const order = await api.placeOrder(
        preview.confirmation_id,
        preview.requires_high_value_confirmation ? highValueChecked : false
      );
      onPreviewChange(null);
      setHighValueChecked(false);
      const freshCart = await api.cart();
      onCartChange(freshCart);
      onOrderPlaced(order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not place order');
    } finally {
      setBusy(false);
    }
  };

  const empty = !cart || cart.items.length === 0;

  return (
    <aside className="flex h-full flex-col border-l border-slate-200/80 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <ShoppingBag className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Live Cart</h2>
            <p className="text-[11px] text-slate-500">
              {empty ? 'No items yet' : `${cart.item_count} item${cart.item_count > 1 ? 's' : ''}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onStartGroup}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
          >
            <Users className="h-3.5 w-3.5" />
            Group
          </button>
          {!empty && (
            <button
              type="button"
              onClick={handleClear}
              disabled={busy}
              title="Clear cart"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto px-4 py-3">
        {empty ? (
          <div className="flex h-full flex-col items-center justify-center py-12 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-brand-500">
              <ShoppingBag className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-700">Your cart is empty</p>
            <p className="mt-1 max-w-[220px] text-xs text-slate-500">
              Ask Genie for something spicy, Jain, budget-friendly, or browse the menu.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {cart.restaurant && (
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">{cart.restaurant.name}</span>
                  <span className="text-[11px] font-semibold text-brand-600">
                    ~{cart.eta_minutes} mins
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {cart.restaurant.cuisine} · {cart.restaurant.distance_km} km away
                </p>
              </div>
            )}

            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/70 bg-white">
              {cart.items.map((item) => (
                <div key={item.dish_id} className="flex items-start justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-block h-2.5 w-2.5 shrink-0 rounded-sm border ${
                          item.veg_type === 'veg'
                            ? 'border-leaf-600 bg-leaf-500'
                            : item.veg_type === 'egg'
                              ? 'border-amber-600 bg-amber-500'
                              : 'border-red-600 bg-red-500'
                        }`}
                      />
                      <span className="truncate text-xs font-semibold text-slate-900">
                        {item.name}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                      <span>₹{item.unit_price}</span>
                      {item.jain_friendly && (
                        <span className="rounded bg-emerald-50 px-1 py-0.5 font-semibold text-emerald-700">
                          Jain
                        </span>
                      )}
                      {item.spice_level >= 3 && (
                        <span className="inline-flex items-center gap-0.5 text-orange-600">
                          <Flame className="h-2.5 w-2.5" />
                          {item.spice_level}/5
                        </span>
                      )}
                      {item.safe_for_user ? (
                        <span className="inline-flex items-center gap-0.5 text-emerald-600">
                          <ShieldCheck className="h-2.5 w-2.5" />
                          safe
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-red-600">
                          <ShieldAlert className="h-2.5 w-2.5" />
                          blocked
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQty(item.dish_id, item.quantity - 1)}
                        className="rounded p-1 text-slate-600 hover:bg-white"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center text-xs font-bold">{item.quantity}</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQty(item.dish_id, item.quantity + 1)}
                        className="rounded p-1 text-slate-600 hover:bg-white"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="text-xs font-bold text-slate-900">₹{item.line_total}</span>
                  </div>
                </div>
              ))}
            </div>

            {cart.warnings.length > 0 && (
              <div className="space-y-1.5">
                {cart.warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                      cart.requires_high_value_confirmation || cart.has_safety_issues
                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : 'border-orange-200 bg-orange-50 text-orange-800'
                    }`}
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Delivery fee</span>
                <span>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>GST (5%)</span>
                <span>₹{cart.gst}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-slate-900">
                <span>Total</span>
                <span>₹{cart.total}</span>
              </div>
            </div>

            <div className="flex items-start gap-1.5 px-1 text-[11px] text-slate-500">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>{cart.delivery_address}</span>
            </div>

            {preview && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-900">Preview Ready</span>
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-emerald-700">
                    {preview.confirmation_id.slice(0, 14)}…
                  </code>
                </div>
                <p className="mt-1 text-[11px] text-emerald-800">
                  Bound to your current cart. Expires in {Math.round(preview.expires_in_seconds / 60)}{' '}
                  min.
                </p>

                {preview.requires_high_value_confirmation && (
                  <label className="mt-2.5 flex cursor-pointer items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] font-medium text-amber-900">
                    <input
                      type="checkbox"
                      checked={highValueChecked}
                      onChange={(e) => setHighValueChecked(e.target.checked)}
                      className="mt-0.5 accent-brand-600"
                    />
                    <span>
                      I explicitly confirm placing this high-value order of{' '}
                      <strong>₹{preview.total}</strong> (&gt; ₹{preview.high_value_threshold}).
                    </span>
                  </label>
                )}
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}
          </div>
        )}
      </div>

      {!empty && (
        <div className="border-t border-slate-100 p-4">
          {!preview ? (
            <button
              type="button"
              disabled={busy || cart.has_safety_issues}
              onClick={handlePreview}
              className="w-full rounded-xl bg-slate-900 py-3 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              {busy ? 'Validating cart…' : `Preview Order · ₹${cart.total}`}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || (preview.requires_high_value_confirmation && !highValueChecked)}
              onClick={handlePlaceOrder}
              className="w-full rounded-xl bg-brand-500 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-brand-600 disabled:opacity-50"
            >
              {busy ? 'Placing order…' : `Confirm & Place Order · ₹${preview.total}`}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
