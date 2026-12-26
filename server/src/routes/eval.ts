import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { createSession, createUser } from '../lib/auth.js';

export const evalRouter = Router();

const evalProfileSchema = z.object({
  diet: z.string().optional().default('veg'),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().optional().default('Bengaluru'),
  budget: z.coerce.number().positive().optional().default(500),
  address: z.string().optional(),
  name: z.string().optional(),
});

/**
 * Required automated-evaluation contract:
 * POST /api/eval/token with {"diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": [...], "city": "...", "budget": 500}
 * Creates a fresh isolated user with that profile and returns {"token": "..."} usable as the MCP bearer token.
 */
evalRouter.post('/token', async (req, res, next) => {
  try {
    const parsed = evalProfileSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'INVALID_PROFILE',
        message: 'Invalid eval profile payload.',
        issues: parsed.error.issues,
      });
      return;
    }

    const nonce = crypto.randomBytes(6).toString('hex');
    const user = await createUser({
      email: `eval-${nonce}@eval.twiggy.local`,
      name: parsed.data.name || `Eval User (${parsed.data.diet})`,
      password: crypto.randomBytes(18).toString('hex'),
      diet: parsed.data.diet,
      allergens: parsed.data.allergens,
      city: parsed.data.city,
      address: parsed.data.address,
      budget: parsed.data.budget,
      isEval: true,
    });

    const session = await createSession(user.id, 'eval');
    res.status(201).json({
      token: session.token,
      expires_at: session.expires_at,
      user: {
        id: user.id,
        diet: user.diet,
        allergens: user.allergens,
        city: user.city,
        address: user.address,
        budget: user.budget,
      },
    });
  } catch (err) {
    next(err);
  }
});
