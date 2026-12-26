import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { CONFIG } from '../config.js';
import { queryOne, runWrite } from '../db.js';
import { getCityCentroid, normalizeCity } from './geo.js';
import { normalizeAllergens, normalizeDiet, type DietType } from './guardrails.js';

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
  created_at: string;
  updated_at: string;
}

interface RawUserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  diet: string;
  allergens_json: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  budget: number;
  is_eval: number;
  created_at: string;
  updated_at: string;
}

export interface AuthedRequest extends Request {
  user?: UserProfile;
  authToken?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function toUserProfile(row: RawUserRow): UserProfile {
  let allergens: string[] = [];
  try {
    allergens = normalizeAllergens(JSON.parse(row.allergens_json || '[]'));
  } catch {
    allergens = [];
  }
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    diet: normalizeDiet(row.diet),
    allergens,
    city: normalizeCity(row.city),
    address: row.address,
    lat: Number(row.lat),
    lng: Number(row.lng),
    budget: Number(row.budget),
    is_eval: Boolean(row.is_eval),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function createSession(userId: string, label = 'web'): Promise<{ token: string; expires_at: string }> {
  const token = `twg_${crypto.randomBytes(24).toString('base64url')}`;
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CONFIG.sessionTtlHours * 3600 * 1000);
  await runWrite(
    `INSERT INTO sessions (token_hash, user_id, label, created_at, expires_at) VALUES (?, ?, ?, ?, ?)`,
    [tokenHash, userId, label, now.toISOString(), expiresAt.toISOString()]
  );
  return { token, expires_at: expiresAt.toISOString() };
}

export async function revokeSession(token: string): Promise<void> {
  await runWrite('DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)]);
}

export async function getUserByToken(token: string | null | undefined): Promise<UserProfile | null> {
  if (!token) return null;
  const trimmed = token.trim();
  if (!trimmed) return null;
  const tokenHash = hashToken(trimmed);
  const row = await queryOne<RawUserRow & { expires_at: string }>(
    `SELECT u.*, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash]
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await runWrite('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
    return null;
  }
  return toUserProfile(row);
}

export async function getUserById(userId: string): Promise<UserProfile | null> {
  const row = await queryOne<RawUserRow>('SELECT * FROM users WHERE id = ?', [userId]);
  return row ? toUserProfile(row) : null;
}

export async function createUser(input: {
  email: string;
  name?: string;
  password: string;
  diet?: string;
  allergens?: string[];
  city?: string;
  address?: string;
  lat?: number;
  lng?: number;
  budget?: number;
  isEval?: boolean;
}): Promise<UserProfile> {
  const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const city = normalizeCity(input.city);
  const centroid = getCityCentroid(city);
  const diet = normalizeDiet(input.diet);
  const allergens = normalizeAllergens(input.allergens);
  const address = input.address?.trim() || centroid.defaultAddress;
  const lat = typeof input.lat === 'number' && Number.isFinite(input.lat) ? input.lat : centroid.lat;
  const lng = typeof input.lng === 'number' && Number.isFinite(input.lng) ? input.lng : centroid.lng;
  const budget =
    typeof input.budget === 'number' && Number.isFinite(input.budget) && input.budget > 0
      ? Math.round(input.budget)
      : 500;
  const now = new Date().toISOString();
  const email = input.email.trim().toLowerCase();
  const name = input.name?.trim() || email.split('@')[0] || 'Twiggy User';

  await runWrite(
    `INSERT INTO users
      (id, email, name, password_hash, diet, allergens_json, city, address, lat, lng, budget, is_eval, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      email,
      name,
      hashPassword(input.password),
      diet,
      JSON.stringify(allergens),
      city,
      address,
      lat,
      lng,
      budget,
      input.isEval ? 1 : 0,
      now,
      now,
    ]
  );

  const created = await getUserById(id);
  if (!created) throw new Error('Failed to load newly created user.');
  return created;
}

export async function updateUserProfile(
  userId: string,
  patch: {
    name?: string;
    diet?: string;
    allergens?: string[];
    city?: string;
    address?: string;
    lat?: number;
    lng?: number;
    budget?: number;
  }
): Promise<UserProfile> {
  const existing = await getUserById(userId);
  if (!existing) throw new Error('User not found');

  const city = patch.city ? normalizeCity(patch.city) : existing.city;
  const cityChanged = city !== existing.city;
  const centroid = getCityCentroid(city);

  const name = patch.name?.trim() || existing.name;
  const diet = patch.diet !== undefined ? normalizeDiet(patch.diet) : existing.diet;
  const allergens =
    patch.allergens !== undefined ? normalizeAllergens(patch.allergens) : existing.allergens;
  const address = patch.address?.trim() || (cityChanged ? centroid.defaultAddress : existing.address);
  const lat =
    typeof patch.lat === 'number' && Number.isFinite(patch.lat)
      ? patch.lat
      : cityChanged
        ? centroid.lat
        : existing.lat;
  const lng =
    typeof patch.lng === 'number' && Number.isFinite(patch.lng)
      ? patch.lng
      : cityChanged
        ? centroid.lng
        : existing.lng;
  const budget =
    typeof patch.budget === 'number' && Number.isFinite(patch.budget) && patch.budget > 0
      ? Math.round(patch.budget)
      : existing.budget;
  const now = new Date().toISOString();

  await runWrite(
    `UPDATE users
     SET name = ?, diet = ?, allergens_json = ?, city = ?, address = ?, lat = ?, lng = ?, budget = ?, updated_at = ?
     WHERE id = ?`,
    [name, diet, JSON.stringify(allergens), city, address, lat, lng, budget, now, userId]
  );

  const updated = await getUserById(userId);
  if (!updated) throw new Error('Failed to load updated profile');
  return updated;
}

export function extractBearerToken(req: Request, allowQueryParam = true): string | null {
  const header = req.headers.authorization;
  if (header && header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim();
  }
  // Support query token ONLY for EventSource SSE streams where custom headers are unavailable
  if (allowQueryParam) {
    const queryToken = req.query.token;
    if (typeof queryToken === 'string' && queryToken.trim()) {
      return queryToken.trim();
    }
  }
  return null;
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req);
    const user = await getUserByToken(token);
    if (!user || !token) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Valid Bearer token required. Sign in or call POST /api/eval/token.',
      });
      return;
    }
    req.user = user;
    req.authToken = token;
    next();
  } catch (err) {
    next(err);
  }
}

export async function findRawUserByEmail(email: string): Promise<RawUserRow | null> {
  return queryOne<RawUserRow>('SELECT * FROM users WHERE email = ?', [email.trim().toLowerCase()]);
}
