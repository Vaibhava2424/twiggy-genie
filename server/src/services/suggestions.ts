import type { UserProfile } from '../lib/auth.js';
import { queryAll } from '../db.js';
import { searchRestaurants, type CartItemSummary } from './commerce.js';

export interface ContextWeather {
  condition: string;
  temp_c: number;
  label: string;
  cuisines: string[];
}

export function getTimeAndWeatherContext(city: string): {
  time_of_day: string;
  greeting: string;
  weather: ContextWeather;
  prompt_chips: string[];
} {
  const hour = new Date().getHours();
  let timeOfDay = 'evening';
  let greeting = 'Good evening';
  let timeCuisines = ['North Indian', 'Biryani', 'Street Food'];

  if (hour >= 5 && hour < 11) {
    timeOfDay = 'breakfast';
    greeting = 'Good morning';
    timeCuisines = ['South Indian', 'Healthy'];
  } else if (hour >= 11 && hour < 16) {
    timeOfDay = 'lunch';
    greeting = 'Good afternoon';
    timeCuisines = ['South Indian', 'Biryani', 'Healthy'];
  } else if (hour >= 16 && hour < 19) {
    timeOfDay = 'snacks';
    greeting = 'Chai-time cravings';
    timeCuisines = ['Street Food', 'Desserts', 'Chinese'];
  } else if (hour >= 22 || hour < 5) {
    timeOfDay = 'late_night';
    greeting = 'Late-night bites';
    timeCuisines = ['Biryani', 'Chinese', 'Desserts'];
  }

  // Deterministic city weather profile suited for local demo without external API failures
  const cityWeather: Record<string, ContextWeather> = {
    Bengaluru: {
      condition: 'light_rain',
      temp_c: 22,
      label: 'Light rain · 22°C',
      cuisines: ['Street Food', 'South Indian', 'Chinese'],
    },
    Mumbai: {
      condition: 'humid_breeze',
      temp_c: 29,
      label: 'Sea breeze · 29°C',
      cuisines: ['Street Food', 'Seafood', 'Healthy'],
    },
    Delhi: {
      condition: 'cool_evening',
      temp_c: 19,
      label: 'Crisp & cool · 19°C',
      cuisines: ['North Indian', 'Biryani', 'Desserts'],
    },
    Hyderabad: {
      condition: 'warm',
      temp_c: 31,
      label: 'Warm · 31°C',
      cuisines: ['Biryani', 'South Indian', 'Desserts'],
    },
    Chennai: {
      condition: 'coastal_warm',
      temp_c: 30,
      label: 'Coastal warm · 30°C',
      cuisines: ['South Indian', 'Seafood', 'Healthy'],
    },
    Pune: {
      condition: 'pleasant',
      temp_c: 24,
      label: 'Pleasant · 24°C',
      cuisines: ['Street Food', 'North Indian', 'Desserts'],
    },
  };

  const weather = cityWeather[city] || {
    condition: 'pleasant',
    temp_c: 25,
    label: 'Pleasant · 25°C',
    cuisines: timeCuisines,
  };

  const promptChips =
    timeOfDay === 'breakfast'
      ? ['Quick South Indian breakfast under ₹250', 'Light healthy bowl under 25 mins']
      : weather.condition === 'light_rain'
        ? ['Something hot & spicy under ₹300 in 30 mins', 'Kuch garma garam snacks bhejo under ₹250']
        : ['Something spicy under ₹300 that arrives in 30 min', 'Top rated dinner under ₹400'];

  return {
    time_of_day: timeOfDay,
    greeting,
    weather: { ...weather, cuisines: Array.from(new Set([...timeCuisines, ...weather.cuisines])) },
    prompt_chips: promptChips,
  };
}

export async function getUserMemorySummary(user: UserProfile) {
  const rows = await queryAll<{
    id: string;
    restaurant_id: string;
    restaurant_name: string;
    items_json: string;
    total: number;
    created_at: string;
  }>(
    `SELECT id, restaurant_id, restaurant_name, items_json, total, created_at
     FROM orders
     WHERE user_id = ? AND status != 'CANCELLED'
     ORDER BY created_at DESC
     LIMIT 20`,
    [user.id]
  );

  if (rows.length === 0) {
    return {
      total_orders: 0,
      favorite_restaurant: null,
      usual_dish: null,
      recent_orders: [],
    };
  }

  const restCounts = new Map<string, { id: string; name: string; count: number }>();
  const dishCounts = new Map<string, { dish_id: string; name: string; restaurant_id: string; restaurant_name: string; count: number }>();

  for (const r of rows) {
    const prevR = restCounts.get(r.restaurant_id);
    restCounts.set(r.restaurant_id, {
      id: r.restaurant_id,
      name: r.restaurant_name,
      count: (prevR?.count || 0) + 1,
    });
    const items = JSON.parse(r.items_json || '[]') as CartItemSummary[];
    for (const item of items) {
      const prevD = dishCounts.get(item.dish_id);
      dishCounts.set(item.dish_id, {
        dish_id: item.dish_id,
        name: item.name,
        restaurant_id: r.restaurant_id,
        restaurant_name: r.restaurant_name,
        count: (prevD?.count || 0) + item.quantity,
      });
    }
  }

  const favRest = Array.from(restCounts.values()).sort((a, b) => b.count - a.count)[0] || null;
  const usualDish = Array.from(dishCounts.values()).sort((a, b) => b.count - a.count)[0] || null;

  return {
    total_orders: rows.length,
    favorite_restaurant: favRest,
    usual_dish: usualDish,
    recent_orders: rows.slice(0, 3).map((r) => ({
      order_id: r.id,
      restaurant_name: r.restaurant_name,
      total: r.total,
      created_at: r.created_at,
    })),
  };
}

export async function getPersonalizedSuggestions(user: UserProfile) {
  const ctx = getTimeAndWeatherContext(user.city);
  const memory = await getUserMemorySummary(user);
  const primaryCuisine = ctx.weather.cuisines[0];

  const picked = await searchRestaurants(user, {
    cuisine: primaryCuisine,
    max_price: Math.min(user.budget, 400),
    open_only: true,
    safe_only: true,
    limit: 4,
  });

  // Fallback without cuisine filter if nothing matches strict diet/allergens
  const suggestions =
    picked.results.length > 0
      ? picked.results
      : (
          await searchRestaurants(user, {
            max_price: Math.min(user.budget, 450),
            open_only: true,
            safe_only: true,
            limit: 4,
          })
        ).results;

  return {
    ...ctx,
    memory,
    recommended_restaurants: suggestions,
  };
}
