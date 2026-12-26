import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthedRequest } from '../lib/auth.js';
import {
  addItemToGroup,
  createGroupOrder,
  getGroupOrder,
  removeGroupItem,
  syncGroupToHostCartAndPreview,
} from '../services/groups.js';
import { queryAll, queryOne } from '../db.js';
import { sanitizeCatalogText } from '../lib/sanitize.js';
import { checkDishSafety, normalizeAllergens } from '../lib/guardrails.js';

export const groupsRouter = Router();

// Create a group order (host authenticated)
groupsRouter.post('/', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const title = typeof req.body?.title === 'string' ? req.body.title : undefined;
    const restaurantId =
      typeof req.body?.restaurant_id === 'string' ? req.body.restaurant_id : undefined;
    const group = await createGroupOrder(req.user!, title, restaurantId);
    res.status(201).json(group);
  } catch (err) {
    next(err);
  }
});

// Public shared link lookup (friends don't need an account to view/add!)
groupsRouter.get('/:code', async (req, res, next) => {
  try {
    const group = await getGroupOrder(String(req.params.code));
    res.json(group);
  } catch (err) {
    next(err);
  }
});

// Public menu list for a group order so friends can pick dishes with their own diet/allergens
groupsRouter.get('/:code/menu', async (req, res, next) => {
  try {
    const group = await getGroupOrder(String(req.params.code));
    const restaurantId =
      group.restaurant?.id ||
      (typeof req.query.restaurant_id === 'string' ? req.query.restaurant_id.toUpperCase() : null);

    if (!restaurantId) {
      const rests = await queryAll<{
        id: string;
        name: string;
        cuisine: string;
        rating: number;
      }>('SELECT id, name, cuisine, rating FROM restaurants WHERE LOWER(city) = LOWER(?) AND is_open = 1 ORDER BY rating DESC LIMIT 12', [
        group.city,
      ]);
      res.json({
        restaurants: rests.map((r) => ({
          ...r,
          name: sanitizeCatalogText(r.name, r.name).text,
        })),
        dishes: [],
      });
      return;
    }

    const diet = typeof req.query.diet === 'string' ? req.query.diet : 'nonveg';
    const allergens =
      typeof req.query.allergens === 'string' && req.query.allergens
        ? req.query.allergens.split(',')
        : [];

    const rest = await queryOne<{ id: string; name: string; cuisine: string }>(
      'SELECT id, name, cuisine FROM restaurants WHERE id = ?',
      [restaurantId]
    );
    const dishes = await queryAll<{
      id: string;
      name: string;
      veg_type: string;
      jain_friendly: number;
      spice_level: number;
      allergens_json: string;
      price: number;
      rating: number;
    }>('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC', [restaurantId]);

    res.json({
      restaurant: rest ? { ...rest, name: sanitizeCatalogText(rest.name, rest.name).text } : null,
      dishes: dishes.map((d) => {
        const parsedAllergens = normalizeAllergens(JSON.parse(d.allergens_json || '[]'));
        const safety = checkDishSafety(
          {
            id: d.id,
            name: d.name,
            veg_type: d.veg_type,
            jain_friendly: Boolean(d.jain_friendly),
            allergens: parsedAllergens,
          },
          { diet, allergens }
        );
        return {
          id: d.id,
          name: sanitizeCatalogText(d.name, d.name).text,
          veg_type: d.veg_type,
          jain_friendly: Boolean(d.jain_friendly),
          spice_level: d.spice_level,
          allergens: parsedAllergens,
          price: d.price,
          rating: d.rating,
          safe_for_user: safety.safe,
          safety_reasons: safety.reasons,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

const addGroupItemSchema = z.object({
  participant_name: z.string().min(1).max(40),
  dish_id: z.string().min(1),
  quantity: z.number().int().min(1).max(20).optional().default(1),
  diet: z.string().optional().default('nonveg'),
  allergens: z.array(z.string()).optional().default([]),
});

groupsRouter.post('/:code/items', async (req, res, next) => {
  try {
    const parsed = addGroupItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      return;
    }
    const group = await addItemToGroup(String(req.params.code), parsed.data);
    res.status(201).json(group);
  } catch (err) {
    next(err);
  }
});

groupsRouter.delete('/:code/items/:itemId', async (req, res, next) => {
  try {
    const group = await removeGroupItem(String(req.params.code), String(req.params.itemId));
    res.json(group);
  } catch (err) {
    next(err);
  }
});

groupsRouter.post('/:code/checkout', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const preview = await syncGroupToHostCartAndPreview(req.user!, String(req.params.code));
    res.json(preview);
  } catch (err) {
    next(err);
  }
});
