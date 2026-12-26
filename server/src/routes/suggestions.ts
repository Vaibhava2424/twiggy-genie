import { Router } from 'express';
import { requireAuth, type AuthedRequest } from '../lib/auth.js';
import { getPersonalizedSuggestions } from '../services/suggestions.js';

export const suggestionsRouter = Router();
suggestionsRouter.use(requireAuth);

suggestionsRouter.get('/', async (req: AuthedRequest, res, next) => {
  try {
    const data = await getPersonalizedSuggestions(req.user!);
    res.json(data);
  } catch (err) {
    next(err);
  }
});
