export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  diet: DietType;
  allergens: string[];
  city: string;
  address: string;
  lat: number;
  lng: number;
  budget: number;
  is_eval: boolean;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  travel_minutes: number;
  eta_minutes: number;
  matching_dish_count?: number;
  min_dish_price?: number | null;
  sample_dishes?: Dish[];
  data_security?: {
    sanitized: boolean;
    flagged_patterns: string[];
  };
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  safe_for_user: boolean;
  safety_reasons: string[];
}

export interface CartItem {
  dish_id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
  safe_for_user: boolean;
  safety_reasons: string[];
}

export interface CartSummary {
  restaurant: Restaurant | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  gst: number;
  total: number;
  eta_minutes: number | null;
  delivery_address: string;
  exceeds_user_budget: boolean;
  user_budget: number;
  requires_high_value_confirmation: boolean;
  high_value_threshold: number;
  has_safety_issues: boolean;
  warnings: string[];
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  expires_in_seconds: number;
  restaurant: { id: string; name: string; cuisine: string; city: string };
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  gst: number;
  total: number;
  eta_minutes: number | null;
  delivery_address: string;
  exceeds_user_budget: boolean;
  user_budget: number;
  requires_high_value_confirmation: boolean;
  high_value_threshold: number;
  warnings: string[];
  next_step: string;
}

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface OrderDetail {
  id: string;
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: OrderStatus;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  gst: number;
  total: number;
  eta_minutes: number;
  eta_remaining_minutes?: number;
  delivery_address: string;
  cancel_reason?: string | null;
  can_cancel?: boolean;
  timeline?: Array<{ status: string; message: string; created_at: string }>;
  created_at: string;
  updated_at: string;
}

export interface ToolTraceItem {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  isError: boolean;
  durationMs: number;
  running?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: ToolTraceItem[];
  preview?: OrderPreview | null;
  order?: OrderDetail | null;
  createdAt: string;
  streaming?: boolean;
}

export interface SuggestionsPayload {
  time_of_day: string;
  greeting: string;
  weather: {
    condition: string;
    temp_c: number;
    label: string;
    cuisines: string[];
  };
  prompt_chips: string[];
  memory: {
    total_orders: number;
    favorite_restaurant: { id: string; name: string; count: number } | null;
    usual_dish: {
      dish_id: string;
      name: string;
      restaurant_id: string;
      restaurant_name: string;
      count: number;
    } | null;
    recent_orders: Array<{ order_id: string; restaurant_name: string; total: number; created_at: string }>;
  };
  recommended_restaurants: Restaurant[];
}

export interface GroupOrder {
  code: string;
  title: string;
  city: string;
  host_name: string;
  host_user_id: string;
  status: string;
  order_id: string | null;
  restaurant: {
    id: string;
    name: string;
    cuisine: string;
    city: string;
    is_open: boolean;
    eta_minutes: number;
  } | null;
  items: Array<{
    id: string;
    participant_name: string;
    diet: string;
    allergens: string[];
    dish_id: string;
    name: string;
    veg_type: string;
    jain_friendly: boolean;
    unit_price: number;
    quantity: number;
    line_total: number;
  }>;
  participants: Array<{ name: string; subtotal: number }>;
  subtotal: number;
  delivery_fee: number;
  gst: number;
  total: number;
  share_path: string;
}

export const ALL_CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
export const ALL_ALLERGENS = [
  'peanut',
  'dairy',
  'egg',
  'gluten',
  'shellfish',
  'soy',
  'tree_nut',
];
export const ALL_CUISINES = [
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Seafood',
  'Desserts',
];
