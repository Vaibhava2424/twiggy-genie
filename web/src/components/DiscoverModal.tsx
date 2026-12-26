import React, { useEffect, useState } from 'react';
import {
  Clock,
  Flame,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  Store,
  X,
} from 'lucide-react';
import { api } from '../api';
import { ALL_CITIES, ALL_CUISINES, type CartSummary, type Dish, type Restaurant, type UserProfile } from '../types';

export function DiscoverModal({
  user,
  onCartChange,
  onClose,
}: {
  user: UserProfile;
  onCartChange: (cart: CartSummary) => void;
  onClose: () => void;
}) {
  const [city, setCity] = useState(user.city);
  const [cuisine, setCuisine] = useState('');
  const [query, setQuery] = useState('');
  const [includeClosed, setIncludeClosed] = useState(false);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadRestaurants = async () => {
    setLoading(true);
    try {
      const res = await api.restaurants({
        city,
        cuisine: cuisine || undefined,
        query: query || undefined,
        open_only: !includeClosed,
        safe_only: false,
        limit: 25,
      });
      setRestaurants(res.results);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRestaurants();
  }, [city, cuisine, includeClosed]);

  const openMenu = async (r: Restaurant) => {
    setSelectedRest(r);
    setDishes([]);
    const res = await api.menu(r.id, true);
    setSelectedRest(res.restaurant);
    setDishes(res.dishes);
  };

  const handleAdd = async (dish: Dish) => {
    setAddingId(dish.id);
    setToast(null);
    try {
      const cart = await api.addToCart(dish.id, 1, false);
      onCartChange(cart);
      setToast({ kind: 'ok', text: `Added ${dish.name} to cart.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Blocked';
      if ((err as { code?: string }).code === 'CART_RESTAURANT_CONFLICT') {
        const replace = window.confirm(`${msg}\n\nReplace your current cart with this restaurant?`);
        if (replace) {
          const cart = await api.addToCart(dish.id, 1, true);
          onCartChange(cart);
          setToast({ kind: 'ok', text: `Cart replaced with ${dish.name}.` });
        }
      } else {
        setToast({ kind: 'err', text: msg });
      }
    } finally {
      setAddingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <Store className="h-5 w-5 text-brand-500" />
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Explore Restaurants</h2>
              <p className="text-[11px] text-slate-500">
                120 restaurants · 3,000 dishes · Live diet/allergen badges & injection sanitization
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-6 py-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadRestaurants()}
              placeholder="Search restaurant or dish (press Enter)..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-brand-400"
            />
          </div>
          <select
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setSelectedRest(null);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
          >
            {ALL_CITIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium"
          >
            <option value="">All cuisines</option>
            {ALL_CUISINES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
            <input
              type="checkbox"
              checked={includeClosed}
              onChange={(e) => setIncludeClosed(e.target.checked)}
              className="accent-brand-500"
            />
            Show closed
          </label>
        </div>

        {toast && (
          <div
            className={`mx-6 mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
              toast.kind === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {toast.kind === 'ok' ? (
              <ShieldCheck className="h-4 w-4 shrink-0" />
            ) : (
              <ShieldAlert className="h-4 w-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        )}

        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-12">
          <div className="scrollbar-thin overflow-y-auto border-r border-slate-100 p-4 md:col-span-5">
            {loading ? (
              <p className="py-10 text-center text-xs text-slate-400">Loading restaurants…</p>
            ) : restaurants.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-400">No restaurants matched.</p>
            ) : (
              <div className="space-y-2">
                {restaurants.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => openMenu(r)}
                    className={`w-full rounded-2xl border p-3.5 text-left transition ${
                      selectedRest?.id === r.id
                        ? 'border-brand-400 bg-brand-50/50 shadow-sm'
                        : 'border-slate-200/80 bg-white hover:border-brand-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900">{r.name}</span>
                          <span className="font-mono text-[10px] text-slate-400">{r.id}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {r.cuisine} · {r.city}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="inline-flex items-center gap-0.5 rounded-lg bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                          <Star className="h-2.5 w-2.5 fill-current" />
                          {r.rating}
                        </span>
                        {!r.is_open && (
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-600">
                            Closed
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="h-3 w-3" />~{r.eta_minutes} mins
                      </span>
                      <span>{r.distance_km} km</span>
                      {r.data_security?.sanitized && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">
                          <ShieldCheck className="h-2.5 w-2.5" />
                          injection sanitized
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="scrollbar-thin overflow-y-auto p-5 md:col-span-7">
            {!selectedRest ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
                <Store className="h-10 w-10 opacity-40" />
                <p className="mt-2 text-xs font-medium">
                  Select a restaurant to inspect its menu & safety checks
                </p>
              </div>
            ) : (
              <div>
                <div className="mb-4 rounded-2xl bg-slate-50 p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-base font-extrabold text-slate-900">
                        {selectedRest.name}{' '}
                        <span className="font-mono text-xs font-normal text-slate-400">
                          {selectedRest.id}
                        </span>
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-600">{selectedRest.description}</p>
                    </div>
                    {!selectedRest.is_open && (
                      <span className="rounded-lg bg-red-100 px-2.5 py-1 text-[10px] font-bold uppercase text-red-700">
                        Closed · Orders Blocked
                      </span>
                    )}
                  </div>
                  {selectedRest.data_security?.sanitized && (
                    <p className="mt-2 inline-flex items-center gap-1 rounded-lg bg-emerald-100/80 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Prompt-injection text stripped ({selectedRest.data_security.flagged_patterns.join(', ')})
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  {dishes.map((d) => (
                    <div
                      key={d.id}
                      className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${
                        d.safe_for_user
                          ? 'border-slate-200/80 bg-white'
                          : 'border-red-100 bg-red-50/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-block h-2.5 w-2.5 rounded-sm ${
                              d.veg_type === 'veg'
                                ? 'bg-leaf-500'
                                : d.veg_type === 'egg'
                                  ? 'bg-amber-500'
                                  : 'bg-red-500'
                            }`}
                          />
                          <span className="text-xs font-bold text-slate-900">{d.name}</span>
                          <span className="font-mono text-[10px] text-slate-400">{d.id}</span>
                          {d.jain_friendly && (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              Jain
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          <span className="font-semibold text-slate-800">₹{d.price}</span>
                          <span>~{d.eta_minutes} mins</span>
                          {d.spice_level > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-orange-600">
                              <Flame className="h-3 w-3" />
                              {d.spice_level}/5
                            </span>
                          )}
                          {d.allergens.length > 0 && (
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800">
                              Allergens: {d.allergens.join(', ')}
                            </span>
                          )}
                        </div>
                        {!d.safe_for_user && (
                          <p className="mt-1 text-[10px] font-medium text-red-700">
                            Blocked: {d.safety_reasons.join(' ')}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={addingId === d.id}
                        onClick={() => handleAdd(d)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                          !selectedRest.is_open || !d.safe_for_user
                            ? 'border border-red-200 bg-white text-red-600 hover:bg-red-50'
                            : 'bg-brand-500 text-white hover:bg-brand-600'
                        }`}
                        title={
                          !d.safe_for_user
                            ? 'Click to test backend guardrail block'
                            : 'Add to cart'
                        }
                      >
                        <Plus className="h-3 w-3" />
                        {addingId === d.id ? '...' : d.safe_for_user ? 'Add' : 'Test Block'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
