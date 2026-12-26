import { Router } from 'express';
import { z } from 'zod';
import {
  createSession,
  createUser,
  findRawUserByEmail,
  requireAuth,
  revokeSession,
  toUserProfile,
  updateUserProfile,
  verifyPassword,
  type AuthedRequest,
} from '../lib/auth.js';

export const authRouter = Router();

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1).max(80).optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional().default('veg'),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().optional().default('Bengaluru'),
  address: z.string().optional(),
  budget: z.number().positive().optional().default(500),
});

authRouter.post('/signup', async (req, res, next) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      return;
    }
    const existing = await findRawUserByEmail(parsed.data.email);
    if (existing) {
      res.status(409).json({ error: 'EMAIL_EXISTS', message: 'An account with this email already exists.' });
      return;
    }
    const user = await createUser(parsed.data);
    const session = await createSession(user.id, 'web');
    res.status(201).json({ token: session.token, expires_at: session.expires_at, user });
  } catch (err) {
    next(err);
  }
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      return;
    }
    const raw = await findRawUserByEmail(parsed.data.email);
    if (!raw || !verifyPassword(parsed.data.password, raw.password_hash)) {
      res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' });
      return;
    }
    const session = await createSession(raw.id, 'web');
    const user = toUserProfile(raw);
    res.json({ token: session.token, expires_at: session.expires_at, user });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    if (req.authToken) await revokeSession(req.authToken);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user, token: req.authToken });
});

const profilePatchSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  city: z.string().optional(),
  address: z.string().min(3).max(240).optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  budget: z.number().positive().max(100000).optional(),
});

authRouter.patch('/profile', requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const parsed = profilePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
      return;
    }
    const updated = await updateUserProfile(req.user!.id, parsed.data);
    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});
