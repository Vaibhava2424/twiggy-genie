import React, { useEffect, useState } from 'react';
import { Check, Copy, Plus, Trash2, Users, X } from 'lucide-react';
import { api } from '../api';
import {
  ALL_ALLERGENS,
  type DietType,
  type Dish,
  type GroupOrder,
  type OrderPreview,
  type UserProfile,
} from '../types';

export function GroupOrderModal({
  initialCode,
  user,
  onCheckoutPreview,
  onClose,
}: {
  initialCode: string | null;
  user: UserProfile | null;
  onCheckoutPreview?: (preview: OrderPreview) => void;
  onClose: () => void;
}) {
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [restaurants, setRestaurants] = useState<
    Array<{ id: string; name: string; cuisine: string; rating: number }>
  >([]);
  const [selectedRestId, setSelectedRestId] = useState<string>('');
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [participantName, setParticipantName] = useState(user?.name || '');
  const [diet, setDiet] = useState<DietType>(user?.diet || 'veg');
  const [allergens, setAllergens] = useState<string[]>(user?.allergens || []);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadGroup = async (code: string) => {
    const g = await api.getGroup(code);
    setGroup(g);
    const menu = await api.groupMenu(code, g.restaurant?.id || selectedRestId || undefined, diet, allergens);
    if (menu.restaurants) setRestaurants(menu.restaurants);
    setDishes(menu.dishes || []);
    if (g.restaurant?.id) setSelectedRestId(g.restaurant.id);
  };

  useEffect(() => {
    if (initialCode) {
      loadGroup(initialCode).catch((err) => setError(err.message));
    }
  }, [initialCode]);

  useEffect(() => {
    if (group) {
      api
        .groupMenu(group.code, group.restaurant?.id || selectedRestId || undefined, diet, allergens)
        .then((menu) => {
          if (menu.restaurants) setRestaurants(menu.restaurants);
          setDishes(menu.dishes || []);
        })
        .catch(() => {});
    }
  }, [group?.code, selectedRestId, diet, allergens.join(',')]);

  const handleCreate = async () => {
    setBusy(true);
    setError(null);
    try {
      const g = await api.createGroup(`${user?.name || 'Team'}'s Group Order`);
      setGroup(g);
      window.history.replaceState(null, '', `/?group=${g.code}`);
      const menu = await api.groupMenu(g.code, undefined, diet, allergens);
      if (menu.restaurants) setRestaurants(menu.restaurants);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group');
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = async (dish: Dish) => {
    if (!group) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.addGroupItem(group.code, {
        participant_name: participantName.trim() || 'Friend',
        dish_id: dish.id,
        quantity: 1,
        diet,
        allergens,
      });
      setGroup(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Blocked by guardrails');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (itemId: string) => {
    if (!group) return;
    const updated = await api.removeGroupItem(group.code, itemId);
    setGroup(updated);
  };

  const handleCheckout = async () => {
    if (!group) return;
    setBusy(true);
    setError(null);
    try {
      const preview = await api.checkoutGroup(group.code);
      onCheckoutPreview?.(preview);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to checkout group');
    } finally {
      setBusy(false);
    }
  };

  const shareUrl = group ? `${window.location.origin}/?group=${group.code}` : '';

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-brand-500" />
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                {group ? group.title : 'Group Order (Shared Link)'}
              </h2>
              <p className="text-[11px] text-slate-500">
                Friends add dishes from the link with their own diet & allergen guardrails.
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

        <div className="scrollbar-thin flex-1 overflow-y-auto p-6">
          {!group ? (
            <div className="py-10 text-center">
              <Users className="mx-auto h-10 w-10 text-brand-500" />
              <h3 className="mt-3 text-base font-bold text-slate-900">Order together in one basket</h3>
              <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
                Generate a shareable link. Everyone picks their own name, diet, and allergens before
                adding dishes.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={handleCreate}
                className="mt-5 rounded-xl bg-brand-500 px-6 py-2.5 text-xs font-bold text-white hover:bg-brand-600 disabled:opacity-50"
              >
                {busy ? 'Creating…' : 'Create Shareable Group Link'}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-orange-200 bg-orange-50/60 p-3">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase text-brand-700">
                    Share this link · Code {group.code}
                  </span>
                  <p className="truncate font-mono text-xs text-slate-700">{shareUrl}</p>
                </div>
                <button
                  type="button"
                  onClick={copyLink}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm hover:bg-slate-50"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-leaf-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy link'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <input
                  placeholder="Your name (e.g. Priya)"
                  value={participantName}
                  onChange={(e) => setParticipantName(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-brand-400"
                />
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as DietType)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                >
                  <option value="veg">My diet: Vegetarian</option>
                  <option value="jain">My diet: Jain</option>
                  <option value="eggetarian">My diet: Eggetarian</option>
                  <option value="nonveg">My diet: Non-Veg</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {ALL_ALLERGENS.map((a) => {
                  const active = allergens.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() =>
                        setAllergens((prev) =>
                          prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
                        )
                      }
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                        active
                          ? 'border-red-300 bg-red-50 text-red-700'
                          : 'border-slate-200 text-slate-500'
                      }`}
                    >
                      {active ? 'No ' : '+ '}
                      {a.replace('_', ' ')}
                    </button>
                  );
                })}
              </div>

              {!group.restaurant && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Pick a restaurant to lock this group order
                  </label>
                  <select
                    value={selectedRestId}
                    onChange={(e) => setSelectedRestId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  >
                    <option value="">Choose restaurant…</option>
                    {restaurants.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} — {r.cuisine} (★ {r.rating})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {dishes.length > 0 && (
                <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-2xl border border-slate-200 p-2.5">
                  {dishes.slice(0, 18).map((d) => (
                    <div
                      key={d.id}
                      className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs ${
                        d.safe_for_user ? 'bg-slate-50' : 'bg-red-50/60'
                      }`}
                    >
                      <div>
                        <span className="font-semibold text-slate-900">{d.name}</span>
                        <span className="ml-2 text-slate-500">₹{d.price}</span>
                        {!d.safe_for_user && (
                          <span className="ml-2 text-[10px] font-semibold text-red-600">
                            (blocked for your diet/allergen)
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleAdd(d)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-brand-600 disabled:opacity-40"
                      >
                        <Plus className="h-3 w-3" /> Add
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 p-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">
                    Group Basket ({group.items.length} entries)
                  </h4>
                  <span className="text-xs font-extrabold text-slate-900">Total ₹{group.total}</span>
                </div>
                {group.items.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-400">No items added yet.</p>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    {group.items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between text-xs">
                        <span>
                          <span className="font-semibold text-brand-700">
                            {item.participant_name}
                          </span>
                          : {item.name} ×{item.quantity}
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="font-semibold">₹{item.line_total}</span>
                          <button
                            type="button"
                            onClick={() => handleRemove(item.id)}
                            className="text-slate-400 hover:text-red-500"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}

              {user && group.host_user_id === user.id && group.items.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCheckout}
                  className="w-full rounded-xl bg-brand-500 py-3 text-xs font-bold text-white hover:bg-brand-600 disabled:opacity-50"
                >
                  Load into Host Cart & Preview Order · ₹{group.total}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
