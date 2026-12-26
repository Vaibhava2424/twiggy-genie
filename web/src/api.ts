import type {
  CartSummary,
  ChatMessage,
  Dish,
  GroupOrder,
  OrderDetail,
  OrderPreview,
  Restaurant,
  SuggestionsPayload,
  UserProfile,
} from './types';

const TOKEN_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Request failed (${res.status})`) as Error & {
      code?: string;
      status?: number;
      details?: unknown;
    };
    err.code = data.error;
    err.status = res.status;
    err.details = data;
    throw err;
  }
  return data as T;
}

export const api = {
  health: () =>
    apiFetch<{
      ok: boolean;
      agent_mode: 'llm' | 'demo-fallback';
      llm_provider: string;
      llm_model: string;
      high_value_threshold: number;
      order_step_seconds: number;
    }>('/health'),

  me: () => apiFetch<{ user: UserProfile; token: string }>('/api/auth/me'),

  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  signup: (payload: {
    email: string;
    password: string;
    name: string;
    diet: string;
    allergens: string[];
    city: string;
    budget: number;
  }) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => apiFetch('/api/auth/logout', { method: 'POST' }),

  updateProfile: (patch: Partial<UserProfile>) =>
    apiFetch<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  suggestions: () => apiFetch<SuggestionsPayload>('/api/suggestions'),

  restaurants: (params: Record<string, string | number | boolean | undefined> = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    return apiFetch<{ city: string; total_matches: number; results: Restaurant[] }>(
      `/api/restaurants?${qs.toString()}`
    );
  },

  menu: (restaurantId: string, includeUnsafe = true) =>
    apiFetch<{
      restaurant: Restaurant;
      dishes: Dish[];
      total_dishes: number;
      filtered_unsafe_count: number;
    }>(`/api/restaurants/${restaurantId}/menu?include_unsafe=${includeUnsafe}`),

  cart: () => apiFetch<CartSummary>('/api/cart'),

  addToCart: (dish_id: string, quantity = 1, replace_cart = false) =>
    apiFetch<CartSummary>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity, replace_cart }),
    }),

  updateCartItem: (dish_id: string, quantity: number) =>
    apiFetch<CartSummary>(`/api/cart/items/${dish_id}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),

  removeCartItem: (dish_id: string) =>
    apiFetch<CartSummary>(`/api/cart/items/${dish_id}`, { method: 'DELETE' }),

  clearCart: () => apiFetch<CartSummary>('/api/cart', { method: 'DELETE' }),

  previewOrder: () => apiFetch<OrderPreview>('/api/orders/preview', { method: 'POST' }),

  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    apiFetch<OrderDetail>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),

  listOrders: () => apiFetch<{ orders: OrderDetail[] }>('/api/orders'),

  trackOrder: (orderId: string) => apiFetch<OrderDetail>(`/api/orders/${orderId}`),

  cancelOrder: (orderId: string, reason?: string) =>
    apiFetch<OrderDetail>(`/api/orders/${orderId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  advanceOrder: (orderId: string) =>
    apiFetch<OrderDetail>(`/api/orders/${orderId}/advance`, { method: 'POST' }),

  listSessions: () =>
    apiFetch<{ sessions: Array<{ id: string; title: string; updated_at: string }> }>(
      '/api/chat/sessions'
    ),

  getSession: (id: string) =>
    apiFetch<{ id: string; title: string; messages: ChatMessage[] }>(`/api/chat/sessions/${id}`),

  deleteSession: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/chat/sessions/${id}`, { method: 'DELETE' }),

  createGroup: (title?: string, restaurant_id?: string) =>
    apiFetch<GroupOrder>('/api/groups', {
      method: 'POST',
      body: JSON.stringify({ title, restaurant_id }),
    }),

  getGroup: (code: string) => apiFetch<GroupOrder>(`/api/groups/${code}`),

  groupMenu: (code: string, restaurantId?: string, diet = 'nonveg', allergens: string[] = []) => {
    const qs = new URLSearchParams({ diet, allergens: allergens.join(',') });
    if (restaurantId) qs.set('restaurant_id', restaurantId);
    return apiFetch<{
      restaurants?: Array<{ id: string; name: string; cuisine: string; rating: number }>;
      restaurant?: { id: string; name: string; cuisine: string } | null;
      dishes: Dish[];
    }>(`/api/groups/${code}/menu?${qs.toString()}`);
  },

  addGroupItem: (
    code: string,
    payload: {
      participant_name: string;
      dish_id: string;
      quantity: number;
      diet: string;
      allergens: string[];
    }
  ) =>
    apiFetch<GroupOrder>(`/api/groups/${code}/items`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  removeGroupItem: (code: string, itemId: string) =>
    apiFetch<GroupOrder>(`/api/groups/${code}/items/${itemId}`, { method: 'DELETE' }),

  checkoutGroup: (code: string) =>
    apiFetch<OrderPreview>(`/api/groups/${code}/checkout`, { method: 'POST' }),
};

export interface StreamCallbacks {
  onMeta?: (data: Record<string, unknown>) => void;
  onToolStart?: (data: { id: string; name: string; args: Record<string, unknown> }) => void;
  onToolEnd?: (data: {
    id: string;
    name: string;
    args: Record<string, unknown>;
    result: Record<string, unknown>;
    isError: boolean;
    durationMs: number;
  }) => void;
  onTextDelta?: (delta: string) => void;
  onCartUpdate?: (cart: CartSummary) => void;
  onPreviewCard?: (preview: OrderPreview) => void;
  onOrderPlaced?: (order: OrderDetail) => void;
  onDone?: (data: {
    session_id: string;
    message: ChatMessage;
    metrics: Record<string, unknown>;
  }) => void;
  onError?: (message: string) => void;
}

export async function streamGenieChat(
  message: string,
  sessionId: string | null,
  callbacks: StreamCallbacks
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, session_id: sessionId }),
  });

  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({ message: `Chat failed (${res.status})` }));
    callbacks.onError?.(err.message || 'Streaming request failed');
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() || '';

    for (const block of blocks) {
      const lines = block.split('\n');
      let event = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(dataStr);
      } catch {
        continue;
      }

      if (event === 'meta') callbacks.onMeta?.(parsed);
      else if (event === 'tool_start')
        callbacks.onToolStart?.(parsed as { id: string; name: string; args: Record<string, unknown> });
      else if (event === 'tool_end')
        callbacks.onToolEnd?.(parsed as Parameters<NonNullable<StreamCallbacks['onToolEnd']>>[0]);
      else if (event === 'text_delta') callbacks.onTextDelta?.(String(parsed.delta || ''));
      else if (event === 'cart_update') callbacks.onCartUpdate?.(parsed as unknown as CartSummary);
      else if (event === 'preview_card') callbacks.onPreviewCard?.(parsed as unknown as OrderPreview);
      else if (event === 'order_placed') callbacks.onOrderPlaced?.(parsed as unknown as OrderDetail);
      else if (event === 'done')
        callbacks.onDone?.(parsed as Parameters<NonNullable<StreamCallbacks['onDone']>>[0]);
      else if (event === 'error') callbacks.onError?.(String(parsed.message || 'Agent error'));
    }
  }
}
