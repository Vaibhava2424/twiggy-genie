import React, { useState } from 'react';
import { Check, Copy, LogOut, ShieldCheck, Terminal, X } from 'lucide-react';
import { api, getStoredToken } from '../api';
import { ALL_ALLERGENS, ALL_CITIES, type DietType, type UserProfile } from '../types';

export function ProfileModal({
  user,
  onSave,
  onLogout,
  onClose,
}: {
  user: UserProfile;
  onSave: (updated: UserProfile) => void;
  onLogout: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(user.name);
  const [diet, setDiet] = useState<DietType>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [budget, setBudget] = useState(user.budget);
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const token = getStoredToken() || '';
  const mcpUrl = `${window.location.origin}/mcp`;

  const mcpConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );

  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const toggleAllergen = (a: string) =>
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSavedMsg(null);
    try {
      const res = await api.updateProfile({ name, diet, allergens, city, address, budget });
      onSave(res.user);
      setSavedMsg('Profile & safety guardrails updated.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="scrollbar-thin max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white shadow-2xl">
        <div className="sticky top-0 flex items-center justify-between border-b border-slate-100 bg-white px-6 py-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-brand-500" />
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Profile & MCP Setup</h2>
              <p className="text-[11px] text-slate-500">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-6">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-400"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-400"
              >
                {ALL_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Delivery Address
            </label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Dietary preference
              </label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as DietType)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-400"
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain (strict)</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Default Budget (₹)
              </label>
              <input
                type="number"
                min={100}
                max={50000}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-400"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Blocked Allergens (enforced in code on add / preview / place)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_ALLERGENS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? 'border-red-300 bg-red-50 text-red-700'
                        : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    {active ? '✕ ' : '+ '}
                    {a.replace('_', ' ')}
                  </button>
                );
              })}
            </div>
          </div>

          {savedMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
              {savedMsg}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-red-50 hover:text-red-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-brand-500 px-5 py-2.5 text-xs font-bold text-white hover:bg-brand-600 disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save Guardrails'}
            </button>
          </div>
        </form>

        <div className="border-t border-slate-100 bg-slate-50 p-6">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Terminal className="h-4 w-4 text-brand-600" />
              Connect Claude Desktop, Cursor, or MCP Inspector
            </span>
            <button
              type="button"
              onClick={() => copy('mcp', mcpConfigSnippet)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-brand-300"
            >
              {copiedKey === 'mcp' ? (
                <>
                  <Check className="h-3 w-3 text-leaf-600" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" /> Copy config
                </>
              )}
            </button>
          </div>
          <pre className="mt-2.5 max-h-44 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[10px] leading-relaxed text-emerald-200">
            {mcpConfigSnippet}
          </pre>
          <p className="mt-2 text-[11px] text-slate-500">
            Remote endpoint: <code className="font-mono font-semibold">{mcpUrl}</code> (Streamable
            HTTP with per-user Bearer token).
          </p>
        </div>
      </div>
    </div>
  );
}
