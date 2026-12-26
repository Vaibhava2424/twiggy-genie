import React, { useEffect, useRef, useState } from 'react';
import {
  CloudRain,
  Compass,
  Mic,
  MicOff,
  Plus,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  User,
  Users,
  Volume2,
  VolumeX,
  History,
  X,
} from 'lucide-react';
import { api, getStoredToken, setStoredToken, streamGenieChat } from './api';
import { AuthModal } from './components/AuthModal';
import { CartPanel } from './components/CartPanel';
import { DiscoverModal } from './components/DiscoverModal';
import { GroupOrderModal } from './components/GroupOrderModal';
import { OrderTracker } from './components/OrderTracker';
import { ProfileModal } from './components/ProfileModal';
import { ToolTrace } from './components/ToolTrace';
import type {
  CartSummary,
  ChatMessage,
  OrderDetail,
  OrderPreview,
  SuggestionsPayload,
  UserProfile,
} from './types';

function renderRichText(content: string) {
  const lines = content.split('\n');
  return lines.map((line, i) => {
    const html = line
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code class="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">$1</code>');
    if (line.trim().startsWith('- ')) {
      return (
        <li
          key={i}
          className="ml-4 list-disc"
          dangerouslySetInnerHTML={{ __html: html.replace(/^\s*-\s+/, '') }}
        />
      );
    }
    return (
      <p
        key={i}
        className={line.trim() === '' ? 'h-2' : 'leading-relaxed'}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  });
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [agentMode, setAgentMode] = useState<'llm' | 'demo-fallback'>('demo-fallback');
  const [agentModel, setAgentModel] = useState('');

  const [cart, setCart] = useState<CartSummary | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionsPayload | null>(null);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);

  const [showProfile, setShowProfile] = useState(false);
  const [showDiscover, setShowDiscover] = useState(false);
  const [showMobileCart, setShowMobileCart] = useState(false);
  const [groupModalCode, setGroupModalCode] = useState<string | null | undefined>(undefined);

  // Voice ordering (Bonus: Web Speech API speech in + speech out)
  const [listening, setListening] = useState(false);
  const [voiceReply, setVoiceReply] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  // Detect shared group link on load (/?group=GRP-XXXX)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const grp = params.get('group');
    if (grp) setGroupModalCode(grp.toUpperCase());
  }, []);

  useEffect(() => {
    api
      .health()
      .then((h) => {
        setAgentMode(h.agent_mode);
        setAgentModel(h.llm_model);
      })
      .catch(() => {});

    const token = getStoredToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    api
      .me()
      .then((res) => {
        setUser(res.user);
      })
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  const hydrateUserData = async () => {
    try {
      const [c, s] = await Promise.all([api.cart(), api.suggestions()]);
      setCart(c);
      setSuggestions(s);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (user) hydrateUserData();
  }, [user?.id, user?.city, user?.diet, user?.allergens.join(',')]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  const speak = (text: string) => {
    if (!voiceReply || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const plain = text.replace(/[*_`#]/g, '').slice(0, 260);
    const utter = new SpeechSynthesisUtterance(plain);
    utter.lang = 'en-IN';
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  };

  const toggleMic = () => {
    const SR =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SR) {
      alert('Voice input requires Chrome or Edge (Web Speech API).');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new (SR as new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      start: () => void;
      stop: () => void;
      onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onend: (() => void) | null;
      onerror: (() => void) | null;
    })();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput(transcript);
        sendMessage(transcript);
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const sendMessage = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || streaming || !user) return;
    setInput('');

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    const tempAssistantId = `a_${Date.now()}`;
    const placeholder: ChatMessage = {
      id: tempAssistantId,
      role: 'assistant',
      content: '',
      toolCalls: [],
      createdAt: new Date().toISOString(),
      streaming: true,
    };

    setMessages((prev) => [...prev, userMsg, placeholder]);
    setStreaming(true);

    try {
      await streamGenieChat(text, sessionId, {
        onMeta: (meta) => {
          if (meta.mode === 'llm' || meta.mode === 'demo-fallback') {
            setAgentMode(meta.mode);
          }
          if (typeof meta.model === 'string') setAgentModel(meta.model);
        },
        onToolStart: (tc) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId
                ? {
                    ...m,
                    toolCalls: [
                      ...(m.toolCalls || []),
                      { ...tc, result: {}, isError: false, durationMs: 0, running: true },
                    ],
                  }
                : m
            )
          );
        },
        onToolEnd: (tc) => {
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== tempAssistantId) return m;
              const existing = m.toolCalls || [];
              const idx = existing.findIndex((x) => x.id === tc.id);
              const nextCalls =
                idx >= 0
                  ? existing.map((x, i) => (i === idx ? { ...tc, running: false } : x))
                  : [...existing, { ...tc, running: false }];
              return { ...m, toolCalls: nextCalls };
            })
          );
        },
        onTextDelta: (delta) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId ? { ...m, content: m.content + delta } : m
            )
          );
        },
        onCartUpdate: (updatedCart) => {
          setCart(updatedCart);
        },
        onPreviewCard: (p) => {
          setPreview(p);
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAssistantId ? { ...m, preview: p } : m))
          );
        },
        onOrderPlaced: (ord) => {
          setPreview(null);
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAssistantId ? { ...m, order: ord } : m))
          );
          api.suggestions().then(setSuggestions).catch(() => {});
        },
        onDone: (data) => {
          setSessionId(data.session_id);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId
                ? {
                    ...data.message,
                    streaming: false,
                  }
                : m
            )
          );
          speak(data.message.content);
        },
        onError: (msg) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId
                ? { ...m, content: `Sorry, something went wrong: ${msg}`, streaming: false }
                : m
            )
          );
        },
      });
    } finally {
      setStreaming(false);
    }
  };

  const handleOrderPlacedFromCart = (order: OrderDetail) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `ord_msg_${Date.now()}`,
        role: 'assistant',
        content: `Order **${order.order_id}** placed at **${order.restaurant_name}** for **₹${order.total}**. Streaming live status updates below:`,
        order,
        createdAt: new Date().toISOString(),
      },
    ]);
    api.suggestions().then(setSuggestions).catch(() => {});
  };

  const handleNewChat = () => {
    setSessionId(null);
    setMessages([]);
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setStoredToken(null);
    setUser(null);
    setCart(null);
    setPreview(null);
    setMessages([]);
    setShowProfile(false);
  };

  if (!authChecked) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#faf8f5] text-sm font-medium text-slate-500">
        Loading Twiggy Genie…
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#faf8f5]">
      {/* Top Navbar */}
      <header className="flex shrink-0 items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 py-2.5 backdrop-blur-md md:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-amber-500 text-white shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold tracking-tight text-slate-900">
                Twiggy Genie
              </span>
              <span
                title={`Agent model: ${agentModel}`}
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  agentMode === 'llm'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {agentMode === 'llm' ? 'LLM Live' : 'Demo Agent'}
              </span>
            </div>
            {user && (
              <p className="flex items-center gap-1 text-[11px] text-slate-500">
                <ShieldCheck className="h-3 w-3 text-leaf-600" />
                <span className="font-semibold uppercase text-slate-700">{user.diet}</span>
                {user.allergens.length > 0 && (
                  <span>· No {user.allergens.join(', ')}</span>
                )}
                <span>· {user.city}</span>
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleNewChat}
            className="hidden items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:inline-flex"
          >
            <Plus className="h-3.5 w-3.5" />
            New Chat
          </button>
          <button
            type="button"
            onClick={() => setShowDiscover(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-brand-300 hover:text-brand-700"
          >
            <Compass className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Menu</span>
          </button>
          <button
            type="button"
            onClick={() => setGroupModalCode(null)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-brand-300 hover:text-brand-700"
          >
            <Users className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Group</span>
          </button>
          <button
            type="button"
            onClick={() => setShowMobileCart(true)}
            className="relative inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-brand-300 hover:text-brand-700 lg:hidden"
            title="Open live cart"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            {cart && cart.item_count > 0 && (
              <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white">
                {cart.item_count}
              </span>
            )}
          </button>
          {user && (
            <button
              type="button"
              onClick={() => setShowProfile(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <User className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{user.name.split(' ')[0]} · MCP</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Split Layout: Chat + Live Cart */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        {/* Chat Column */}
        <main className="flex min-h-0 flex-col lg:col-span-8">
          <div className="scrollbar-thin flex-1 overflow-y-auto px-4 py-6 md:px-8">
            <div className="mx-auto max-w-3xl">
              {messages.length === 0 ? (
                <div className="py-6">
                  {suggestions && (
                    <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-semibold text-brand-700">
                      <CloudRain className="h-3.5 w-3.5" />
                      {suggestions.greeting} · {suggestions.weather.label} · {user?.city}
                    </div>
                  )}

                  <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 md:text-4xl">
                    What are you craving today?
                  </h1>
                  <p className="mt-2 max-w-xl text-sm text-slate-600">
                    Order in English or Hinglish — by voice or text. Every cart action runs through
                    Twiggy’s authenticated MCP tools with hard diet, allergen, budget, and
                    prompt-injection guardrails.
                  </p>

                  {/* Smart prompt chips */}
                  <div className="mt-6 flex flex-wrap gap-2">
                    {[
                      'Order something spicy under 300 that arrives in 30 minutes',
                      'Kuch garma garam snacks bhejo under 250',
                      'I want prawn curry',
                      'Something nice',
                      'Order 10 paneer biryanis for the office',
                      ...(suggestions?.memory?.usual_dish
                        ? [`Order my usual from ${suggestions.memory.usual_dish.restaurant_name}`]
                        : []),
                    ].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => sendMessage(chip)}
                        className="rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>

                  {/* Weather / Time recommendations */}
                  {suggestions && suggestions.recommended_restaurants.length > 0 && (
                    <div className="mt-8">
                      <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                        <History className="h-3.5 w-3.5 text-brand-500" />
                        Picked for {suggestions.time_of_day.replace('_', ' ')} & your safe profile
                      </h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {suggestions.recommended_restaurants.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() =>
                              sendMessage(`Show me something safe from ${r.name} (${r.id})`)
                            }
                            className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-card transition hover:-translate-y-0.5 hover:border-brand-300"
                          >
                            <div className="flex items-start justify-between">
                              <div>
                                <p className="text-sm font-bold text-slate-900">{r.name}</p>
                                <p className="text-xs text-slate-500">
                                  {r.cuisine} · ~{r.eta_minutes} mins
                                </p>
                              </div>
                              <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
                                ★ {r.rating}
                              </span>
                            </div>
                            {r.sample_dishes?.[0] && (
                              <p className="mt-2 truncate text-[11px] font-medium text-brand-700">
                                Safe pick: {r.sample_dishes[0].name} · ₹{r.sample_dishes[0].price}
                              </p>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
                          msg.role === 'user'
                            ? 'bg-slate-900 text-white'
                            : 'w-full border border-slate-200/80 bg-white text-slate-800'
                        }`}
                      >
                        {msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0 && (
                          <ToolTrace calls={msg.toolCalls} />
                        )}

                        <div className="space-y-1 text-[13.5px]">
                          {msg.content ? (
                            renderRichText(msg.content)
                          ) : msg.streaming ? (
                            <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                              <span className="h-2 w-2 animate-pulse-soft rounded-full bg-brand-500" />
                              Calling Twiggy MCP tools…
                            </span>
                          ) : null}
                        </div>

                        {msg.role === 'assistant' && msg.order && (
                          <OrderTracker
                            initialOrder={msg.order}
                            onOrderChange={(updated) => {
                              setMessages((prev) =>
                                prev.map((m) =>
                                  m.id === msg.id ? { ...m, order: updated } : m
                                )
                              );
                            }}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                  <div ref={scrollEndRef} />
                </div>
              )}
            </div>
          </div>

          {/* Chat Composer */}
          <div className="shrink-0 border-t border-slate-200/80 bg-white/95 px-4 py-3 backdrop-blur-md md:px-8">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="mx-auto flex max-w-3xl items-center gap-2"
            >
              <button
                type="button"
                onClick={toggleMic}
                title="Voice ordering (speak in English/Hinglish)"
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition ${
                  listening
                    ? 'animate-pulse border-red-300 bg-red-500 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-brand-300 hover:text-brand-600'
                }`}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>

              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={streaming}
                placeholder='Try: "order something spicy under 300 in 30 mins" or "make it two"'
                className="h-11 flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm outline-none transition focus:border-brand-400 focus:bg-white focus:ring-2 focus:ring-brand-100"
              />

              <button
                type="button"
                onClick={() => setVoiceReply((v) => !v)}
                title={voiceReply ? 'Mute voice replies' : 'Speak Genie replies aloud'}
                className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition sm:flex ${
                  voiceReply
                    ? 'border-brand-300 bg-brand-50 text-brand-700'
                    : 'border-slate-200 bg-slate-50 text-slate-400 hover:text-slate-700'
                }`}
              >
                {voiceReply ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>

              <button
                type="submit"
                disabled={streaming || !input.trim()}
                className="flex h-11 items-center gap-1.5 rounded-2xl bg-brand-500 px-5 text-xs font-bold text-white shadow-sm transition hover:bg-brand-600 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Send
              </button>
            </form>
          </div>
        </main>

        {/* Live Cart Panel (Desktop) */}
        <div className="hidden min-h-0 lg:col-span-4 lg:block">
          <CartPanel
            cart={cart}
            preview={preview}
            onCartChange={setCart}
            onPreviewChange={setPreview}
            onOrderPlaced={handleOrderPlacedFromCart}
            onStartGroup={() => setGroupModalCode(null)}
          />
        </div>
      </div>

      {/* Mobile Live Cart Slide-Over Drawer */}
      {showMobileCart && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-sm lg:hidden">
          <div className="relative flex h-full w-full max-w-sm flex-col bg-white shadow-2xl">
            <button
              type="button"
              onClick={() => setShowMobileCart(false)}
              className="absolute right-3 top-3 z-10 rounded-xl bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200"
              aria-label="Close cart"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="min-h-0 flex-1 pt-2">
              <CartPanel
                cart={cart}
                preview={preview}
                onCartChange={setCart}
                onPreviewChange={setPreview}
                onOrderPlaced={(ord) => {
                  handleOrderPlacedFromCart(ord);
                  setShowMobileCart(false);
                }}
                onStartGroup={() => {
                  setShowMobileCart(false);
                  setGroupModalCode(null);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {!user && groupModalCode === undefined && (
        <AuthModal
          onAuthed={(u) => {
            setUser(u);
          }}
        />
      )}

      {showProfile && user && (
        <ProfileModal
          user={user}
          onSave={(u) => {
            setUser(u);
            hydrateUserData();
          }}
          onLogout={handleLogout}
          onClose={() => setShowProfile(false)}
        />
      )}

      {showDiscover && user && (
        <DiscoverModal
          user={user}
          onCartChange={setCart}
          onClose={() => setShowDiscover(false)}
        />
      )}

      {groupModalCode !== undefined && (
        <GroupOrderModal
          initialCode={groupModalCode}
          user={user}
          onCheckoutPreview={(p) => {
            setPreview(p);
            hydrateUserData();
          }}
          onClose={() => {
            setGroupModalCode(undefined);
            if (window.location.search.includes('group=')) {
              window.history.replaceState(null, '', '/');
            }
          }}
        />
      )}
    </div>
  );
}
