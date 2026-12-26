import crypto from 'node:crypto';
import { queryAll, queryOne, runWrite, withTransaction } from '../db.js';
import type { UserProfile } from '../lib/auth.js';
import { computeDeliveryFee, computeGst, haversineKm, travelMinutes } from '../lib/geo.js';
import { checkDishSafety, normalizeAllergens, normalizeDiet } from '../lib/guardrails.js';
import { sanitizeCatalogText } from '../lib/sanitize.js';
import { CommerceError, previewOrder } from './commerce.js';

interface RawGroupRow {
  code: string;
  host_user_id: string;
  restaurant_id: string | null;
  title: string;
  city: string;
  status: string;
  order_id: string | null;
  created_at: string;
  updated_at: string;
}

export async function createGroupOrder(user: UserProfile, title?: string, restaurantId?: string) {
  const code = `GRP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();
  let restId: string | null = null;
  if (restaurantId) {
    const rest = await queryOne<{ id: string; is_open: number }>(
      'SELECT id, is_open FROM restaurants WHERE id = ?',
      [restaurantId.trim().toUpperCase()]
    );
    if (!rest) {
      throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant ${restaurantId} not found.`, 404);
    }
    if (!rest.is_open) {
      throw new CommerceError('RESTAURANT_CLOSED', 'Cannot start a group order at a closed restaurant.', 400);
    }
    restId = rest.id;
  }

  await runWrite(
    `INSERT INTO group_orders (code, host_user_id, restaurant_id, title, city, status, order_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'OPEN', NULL, ?, ?)`,
    [code, user.id, restId, (title || `${user.name}'s Group Order`).slice(0, 80), user.city, now, now]
  );

  return getGroupOrder(code);
}

export async function getGroupOrder(code: string) {
  const normalized = code.trim().toUpperCase();
  const group = await queryOne<RawGroupRow>('SELECT * FROM group_orders WHERE code = ?', [normalized]);
  if (!group) {
    throw new CommerceError('GROUP_NOT_FOUND', `Group order ${code} not found.`, 404);
  }

  const host = await queryOne<{ name: string; lat: number; lng: number }>(
    'SELECT name, lat, lng FROM users WHERE id = ?',
    [group.host_user_id]
  );

  let restaurant: {
    id: string;
    name: string;
    cuisine: string;
    city: string;
    is_open: boolean;
    eta_minutes: number;
  } | null = null;
  let distanceKm = 3;

  if (group.restaurant_id) {
    const r = await queryOne<{
      id: string;
      name: string;
      cuisine: string;
      city: string;
      is_open: number;
      lat: number;
      lng: number;
    }>('SELECT id, name, cuisine, city, is_open, lat, lng FROM restaurants WHERE id = ?', [
      group.restaurant_id,
    ]);
    if (r) {
      if (host) {
        distanceKm = haversineKm({ lat: host.lat, lng: host.lng }, { lat: r.lat, lng: r.lng });
      }
      restaurant = {
        id: r.id,
        name: sanitizeCatalogText(r.name, r.name).text,
        cuisine: r.cuisine,
        city: r.city,
        is_open: Boolean(r.is_open),
        eta_minutes: 18 + travelMinutes(distanceKm),
      };
    }
  }

  const itemRows = await queryAll<{
    id: string;
    participant_name: string;
    diet: string;
    allergens_json: string;
    dish_id: string;
    quantity: number;
    name: string;
    price: number;
    veg_type: string;
    jain_friendly: number;
  }>(
    `SELECT gi.id, gi.participant_name, gi.diet, gi.allergens_json, gi.dish_id, gi.quantity,
            d.name, d.price, d.veg_type, d.jain_friendly
     FROM group_order_items gi
     JOIN dishes d ON d.id = gi.dish_id
     WHERE gi.group_code = ?
     ORDER BY gi.created_at ASC`,
    [normalized]
  );

  const items = itemRows.map((i) => ({
    id: i.id,
    participant_name: i.participant_name,
    diet: i.diet,
    allergens: JSON.parse(i.allergens_json || '[]') as string[],
    dish_id: i.dish_id,
    name: sanitizeCatalogText(i.name, i.name).text,
    veg_type: i.veg_type,
    jain_friendly: Boolean(i.jain_friendly),
    unit_price: Number(i.price),
    quantity: Number(i.quantity),
    line_total: Number(i.price) * Number(i.quantity),
  }));

  const subtotal = items.reduce((s, i) => s + i.line_total, 0);
  const deliveryFee = items.length > 0 ? computeDeliveryFee(subtotal, distanceKm) : 0;
  const gst = computeGst(subtotal);
  const total = subtotal + deliveryFee + gst;

  const participantTotals = new Map<string, number>();
  for (const item of items) {
    participantTotals.set(
      item.participant_name,
      (participantTotals.get(item.participant_name) || 0) + item.line_total
    );
  }

  return {
    code: group.code,
    title: group.title,
    city: group.city,
    host_name: host?.name || 'Host',
    host_user_id: group.host_user_id,
    status: group.status,
    order_id: group.order_id,
    restaurant,
    items,
    participants: Array.from(participantTotals.entries()).map(([name, amount]) => ({
      name,
      subtotal: amount,
    })),
    subtotal,
    delivery_fee: deliveryFee,
    gst,
    total,
    share_path: `/?group=${group.code}`,
    created_at: group.created_at,
  };
}

export async function addItemToGroup(
  code: string,
  input: {
    participant_name: string;
    dish_id: string;
    quantity?: number;
    diet?: string;
    allergens?: string[];
  }
) {
  const normalized = code.trim().toUpperCase();
  const group = await queryOne<RawGroupRow>('SELECT * FROM group_orders WHERE code = ?', [normalized]);
  if (!group) {
    throw new CommerceError('GROUP_NOT_FOUND', `Group order ${code} not found.`, 404);
  }
  if (group.status !== 'OPEN') {
    throw new CommerceError('GROUP_CLOSED', 'This group order has already been checked out.', 409);
  }

  const dishId = input.dish_id.trim().toUpperCase();
  const dish = await queryOne<{
    id: string;
    restaurant_id: string;
    name: string;
    veg_type: string;
    jain_friendly: number;
    allergens_json: string;
  }>('SELECT id, restaurant_id, name, veg_type, jain_friendly, allergens_json FROM dishes WHERE id = ?', [
    dishId,
  ]);
  if (!dish) {
    throw new CommerceError('DISH_NOT_FOUND', `Dish ${dishId} not found.`, 404);
  }

  const rest = await queryOne<{ id: string; name: string; is_open: number }>(
    'SELECT id, name, is_open FROM restaurants WHERE id = ?',
    [dish.restaurant_id]
  );
  if (!rest || !rest.is_open) {
    throw new CommerceError('RESTAURANT_CLOSED', `${rest?.name || dish.restaurant_id} is closed.`, 400);
  }

  if (group.restaurant_id && group.restaurant_id !== dish.restaurant_id) {
    throw new CommerceError(
      'GROUP_RESTAURANT_CONFLICT',
      `This group order is locked to restaurant ${group.restaurant_id}.`,
      409
    );
  }

  const diet = normalizeDiet(input.diet || 'nonveg');
  const allergens = normalizeAllergens(input.allergens || []);
  const dishAllergens = normalizeAllergens(JSON.parse(dish.allergens_json || '[]'));
  const safety = checkDishSafety(
    {
      id: dish.id,
      name: dish.name,
      veg_type: dish.veg_type,
      jain_friendly: Boolean(dish.jain_friendly),
      allergens: dishAllergens,
    },
    { diet, allergens }
  );
  if (!safety.safe) {
    throw new CommerceError(
      'PARTICIPANT_GUARDRAIL_BLOCKED',
      `Blocked for ${input.participant_name}: ${safety.reasons.join(' ')}`,
      400,
      { violations: safety.violations }
    );
  }

  const qty = Math.max(1, Math.min(20, Math.floor(Number(input.quantity || 1))));
  const now = new Date().toISOString();
  await withTransaction((db) => {
    if (!group.restaurant_id) {
      db.run('UPDATE group_orders SET restaurant_id = ?, updated_at = ? WHERE code = ?', [
        dish.restaurant_id,
        now,
        normalized,
      ]);
    }
    db.run(
      `INSERT INTO group_order_items
        (id, group_code, participant_name, diet, allergens_json, dish_id, restaurant_id, quantity, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        `gi_${crypto.randomBytes(6).toString('hex')}`,
        normalized,
        input.participant_name.trim().slice(0, 40) || 'Friend',
        diet,
        JSON.stringify(allergens),
        dish.id,
        dish.restaurant_id,
        qty,
        now,
      ]
    );
  });

  return getGroupOrder(normalized);
}

export async function removeGroupItem(code: string, itemId: string) {
  const normalized = code.trim().toUpperCase();
  const group = await queryOne<RawGroupRow>('SELECT * FROM group_orders WHERE code = ?', [normalized]);
  if (!group) {
    throw new CommerceError('GROUP_NOT_FOUND', `Group order ${code} not found.`, 404);
  }
  if (group.status !== 'OPEN') {
    throw new CommerceError('GROUP_CLOSED', 'Cannot modify items after a group order is checked out.', 409);
  }
  await runWrite('DELETE FROM group_order_items WHERE group_code = ? AND id = ?', [
    normalized,
    itemId,
  ]);
  return getGroupOrder(normalized);
}

/** Loads group items into host cart and returns an order preview confirmation_id. */
export async function syncGroupToHostCartAndPreview(user: UserProfile, code: string) {
  const group = await getGroupOrder(code);
  if (group.host_user_id !== user.id) {
    throw new CommerceError('FORBIDDEN', 'Only the group order host can check out.', 403);
  }
  if (group.items.length === 0 || !group.restaurant) {
    throw new CommerceError('EMPTY_GROUP', 'Add at least one item before checking out.', 400);
  }

  // Merge duplicate dish_ids
  const merged = new Map<string, number>();
  for (const i of group.items) {
    merged.set(i.dish_id, (merged.get(i.dish_id) || 0) + i.quantity);
  }

  const now = new Date().toISOString();
  await withTransaction((db) => {
    db.run('DELETE FROM cart_items WHERE user_id = ?', [user.id]);
    for (const [dishId, qty] of merged.entries()) {
      db.run(
        `INSERT INTO cart_items (id, user_id, restaurant_id, dish_id, quantity, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [`ci_${crypto.randomBytes(8).toString('hex')}`, user.id, group.restaurant!.id, dishId, qty, now, now]
      );
    }
  });

  const preview = await previewOrder(user);
  await runWrite('UPDATE group_orders SET status = ?, updated_at = ? WHERE code = ?', [
    'IN_CHECKOUT',
    new Date().toISOString(),
    group.code,
  ]);
  return preview;
}
