import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthedRequest } from '../lib/auth.js';
import { advanceOrderStatus, orderEvents, type OrderUpdateEvent } from '../lib/simulator.js';
import {
  addToCart,
  cancelOrder,
  clearCart,
  CommerceError,
  getMenu,
  getRestaurantById,
  listOrders,
  placeOrder,
  previewOrder,
  removeFromCart,
  searchRestaurants,
  trackOrder,
  updateCartItemQuantity,
  viewCart,
} from '../services/commerce.js';

export const commerceRouter = Router();

commerceRouter.use(requireAuth);

commerceRouter.get('/restaurants', async (req: AuthedRequest, res, next) => {
  try {
    const q = req.query;
    const result = await searchRestaurants(req.user!, {
      query: typeof q.query === 'string' ? q.query : undefined,
      city: typeof q.city === 'string' ? q.city : undefined,
      cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_rating: q.min_rating ? Number(q.min_rating) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
      veg_only: q.veg_only === 'true',
      jain_only: q.jain_only === 'true',
      spice_min: q.spice_min ? Number(q.spice_min) : undefined,
      open_only: q.open_only !== 'false',
      safe_only: q.safe_only !== 'false',
      limit: q.limit ? Number(q.limit) : 20,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/restaurants/:id', async (req: AuthedRequest, res, next) => {
  try {
    const restaurant = await getRestaurantById(req.user!, String(req.params.id));
    res.json({ restaurant });
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/restaurants/:id/menu', async (req: AuthedRequest, res, next) => {
  try {
    const q = req.query;
    const menu = await getMenu(req.user!, String(req.params.id), {
      query: typeof q.query === 'string' ? q.query : undefined,
      veg_type: typeof q.veg_type === 'string' ? q.veg_type : undefined,
      jain_only: q.jain_only === 'true',
      max_price: q.max_price ? Number(q.max_price) : undefined,
      spice_min: q.spice_min ? Number(q.spice_min) : undefined,
      spice_max: q.spice_max ? Number(q.spice_max) : undefined,
      include_unsafe: q.include_unsafe === 'true',
    });
    res.json(menu);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/cart', async (req: AuthedRequest, res, next) => {
  try {
    const cart = await viewCart(req.user!);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

const addCartSchema = z.object({
  dish_id: z.string().min(1),
  quantity: z.number().int().min(1).max(50).optional().default(1),
  replace_cart: z.boolean().optional().default(false),
});

commerceRouter.post('/cart/items', async (req: AuthedRequest, res, next) => {
  try {
    const parsed = addCartSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      return;
    }
    const cart = await addToCart(
      req.user!,
      parsed.data.dish_id,
      parsed.data.quantity,
      parsed.data.replace_cart
    );
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.patch('/cart/items/:dishId', async (req: AuthedRequest, res, next) => {
  try {
    const qty = Number(req.body?.quantity);
    const cart = await updateCartItemQuantity(req.user!, String(req.params.dishId), qty);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.delete('/cart/items/:dishId', async (req: AuthedRequest, res, next) => {
  try {
    const cart = await removeFromCart(req.user!, String(req.params.dishId));
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.delete('/cart', async (req: AuthedRequest, res, next) => {
  try {
    const cart = await clearCart(req.user!);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders/preview', async (req: AuthedRequest, res, next) => {
  try {
    const preview = await previewOrder(req.user!);
    res.json(preview);
  } catch (err) {
    next(err);
  }
});

const placeOrderSchema = z.object({
  confirmation_id: z.string().min(1),
  confirm_high_value: z.boolean().optional().default(false),
});

commerceRouter.post('/orders', async (req: AuthedRequest, res, next) => {
  try {
    const parsed = placeOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new CommerceError('CONFIRMATION_REQUIRED', 'confirmation_id is required.', 400);
    }
    const order = await placeOrder(
      req.user!,
      parsed.data.confirmation_id,
      parsed.data.confirm_high_value
    );
    res.status(201).json(order);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/orders', async (req: AuthedRequest, res, next) => {
  try {
    const orders = await listOrders(req.user!, req.query.limit ? Number(req.query.limit) : 15);
    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/orders/:id', async (req: AuthedRequest, res, next) => {
  try {
    const order = await trackOrder(req.user!, String(req.params.id));
    res.json(order);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders/:id/cancel', async (req: AuthedRequest, res, next) => {
  try {
    const order = await cancelOrder(
      req.user!,
      String(req.params.id),
      typeof req.body?.reason === 'string' ? req.body.reason : undefined
    );
    res.json(order);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders/:id/advance', async (req: AuthedRequest, res, next) => {
  try {
    const evt = await advanceOrderStatus(String(req.params.id).toUpperCase(), req.user!.id);
    if (!evt) {
      res.status(409).json({ error: 'CANNOT_ADVANCE', message: 'Order cannot advance further.' });
      return;
    }
    const order = await trackOrder(req.user!, String(req.params.id));
    res.json(order);
  } catch (err) {
    next(err);
  }
});

/** SSE live order tracking stream pushed directly into the Genie chat UI (G3). */
commerceRouter.get('/orders/:id/events', async (req: AuthedRequest, res, next) => {
  try {
    const orderId = String(req.params.id).toUpperCase();
    const initial = await trackOrder(req.user!, orderId);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    send('snapshot', initial);

    const onUpdate = async (evt: OrderUpdateEvent) => {
      if (evt.user_id !== req.user!.id) return;
      try {
        const updated = await trackOrder(req.user!, orderId);
        send('status', updated);
        if (updated.status === 'DELIVERED' || updated.status === 'CANCELLED') {
          send('complete', updated);
        }
      } catch {
        // ignore
      }
    };

    const channel = `order:${orderId}`;
    orderEvents.on(channel, onUpdate);

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      orderEvents.off(channel, onUpdate);
    });
  } catch (err) {
    next(err);
  }
});
