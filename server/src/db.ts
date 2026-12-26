import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import { CONFIG } from './config.js';
import { normalizeAllergens } from './lib/guardrails.js';

let sqlModulePromise: ReturnType<typeof initSqlJs> | null = null;
let dbInstance: Database | null = null;
let dbFilePath = CONFIG.dbPath;
let inMemoryMode = false;

export function setDbPathForTests(filePath: string | ':memory:'): void {
  if (filePath === ':memory:') {
    inMemoryMode = true;
    dbFilePath = ':memory:';
  } else {
    inMemoryMode = false;
    dbFilePath = filePath;
  }
  dbInstance = null;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  diet TEXT NOT NULL DEFAULT 'veg',
  allergens_json TEXT NOT NULL DEFAULT '[]',
  city TEXT NOT NULL DEFAULT 'Bengaluru',
  address TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  budget INTEGER NOT NULL DEFAULT 500,
  is_eval INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT 'web',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS restaurants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  cuisine TEXT NOT NULL,
  description TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  rating REAL NOT NULL,
  open_hours TEXT NOT NULL,
  is_open INTEGER NOT NULL,
  price_band INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);
CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine ON restaurants(cuisine);

CREATE TABLE IF NOT EXISTS dishes (
  id TEXT PRIMARY KEY,
  restaurant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  veg_type TEXT NOT NULL,
  jain_friendly INTEGER NOT NULL,
  spice_level INTEGER NOT NULL,
  allergens_json TEXT NOT NULL,
  price INTEGER NOT NULL,
  prep_minutes INTEGER NOT NULL,
  rating REAL NOT NULL,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_dishes_veg ON dishes(veg_type);

CREATE TABLE IF NOT EXISTS cart_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  restaurant_id TEXT NOT NULL,
  dish_id TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, dish_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (restaurant_id) REFERENCES restaurants(id),
  FOREIGN KEY (dish_id) REFERENCES dishes(id)
);

CREATE INDEX IF NOT EXISTS idx_cart_user ON cart_items(user_id);

CREATE TABLE IF NOT EXISTS order_confirmations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  restaurant_id TEXT NOT NULL,
  cart_hash TEXT NOT NULL,
  items_json TEXT NOT NULL,
  subtotal INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL,
  gst INTEGER NOT NULL,
  total INTEGER NOT NULL,
  eta_minutes INTEGER NOT NULL,
  delivery_address TEXT NOT NULL,
  requires_high_value_confirm INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_confirm_user ON order_confirmations(user_id);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  restaurant_id TEXT NOT NULL,
  restaurant_name TEXT NOT NULL,
  confirmation_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  items_json TEXT NOT NULL,
  subtotal INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL,
  gst INTEGER NOT NULL,
  total INTEGER NOT NULL,
  eta_minutes INTEGER NOT NULL,
  delivery_address TEXT NOT NULL,
  cancel_reason TEXT,
  created_at TEXT NOT NULL,
  status_updated_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL,
  status TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id);

CREATE TABLE IF NOT EXISTS chat_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  messages_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chat_user ON chat_sessions(user_id);

CREATE TABLE IF NOT EXISTS group_orders (
  code TEXT PRIMARY KEY,
  host_user_id TEXT NOT NULL,
  restaurant_id TEXT,
  title TEXT NOT NULL,
  city TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  order_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (host_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS group_order_items (
  id TEXT PRIMARY KEY,
  group_code TEXT NOT NULL,
  participant_name TEXT NOT NULL,
  diet TEXT NOT NULL DEFAULT 'veg',
  allergens_json TEXT NOT NULL DEFAULT '[]',
  dish_id TEXT NOT NULL,
  restaurant_id TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (group_code) REFERENCES group_orders(code) ON DELETE CASCADE,
  FOREIGN KEY (dish_id) REFERENCES dishes(id)
);

CREATE INDEX IF NOT EXISTS idx_group_items_code ON group_order_items(group_code);
`;

export async function getDb(): Promise<Database> {
  if (dbInstance) return dbInstance;
  if (!sqlModulePromise) {
    sqlModulePromise = initSqlJs();
  }
  const SQL = await sqlModulePromise;

  if (!inMemoryMode && fs.existsSync(dbFilePath)) {
    const fileBuf = fs.readFileSync(dbFilePath);
    dbInstance = new SQL.Database(fileBuf);
  } else {
    dbInstance = new SQL.Database();
  }

  dbInstance.run('PRAGMA foreign_keys = ON;');
  dbInstance.run(SCHEMA_SQL);
  return dbInstance;
}

export function flushDb(): void {
  if (dbInstance && !inMemoryMode) {
    persistDb(dbInstance);
  }
}

export function persistDb(db: Database): void {
  if (inMemoryMode) return;
  const dir = path.dirname(dbFilePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const data = db.export();
  const tmpPath = `${dbFilePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, Buffer.from(data));
  fs.renameSync(tmpPath, dbFilePath);
}

let txDepth = 0;

export async function runWrite(sql: string, params: SqlValue[] = []): Promise<void> {
  const db = await getDb();
  db.run(sql, params);
  if (txDepth === 0) {
    persistDb(db);
  }
}

export async function withTransaction<T>(fn: (db: Database) => T | Promise<T>): Promise<T> {
  const db = await getDb();
  const isOuter = txDepth === 0;
  if (isOuter) {
    db.run('BEGIN TRANSACTION;');
  }
  txDepth++;
  try {
    const result = await fn(db);
    txDepth--;
    if (isOuter) {
      db.run('COMMIT;');
      persistDb(db);
    }
    return result;
  } catch (err) {
    txDepth--;
    if (isOuter) {
      try {
        db.run('ROLLBACK;');
      } catch {
        // ignore rollback error
      }
    }
    throw err;
  }
}

export async function queryAll<T = Record<string, unknown>>(
  sql: string,
  params: SqlValue[] = []
): Promise<T[]> {
  const db = await getDb();
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as T);
    }
    return rows;
  } finally {
    stmt.free();
  }
}

export async function queryOne<T = Record<string, unknown>>(
  sql: string,
  params: SqlValue[] = []
): Promise<T | null> {
  const rows = await queryAll<T>(sql, params);
  return rows[0] ?? null;
}

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export async function seedCatalogIfNeeded(force = false): Promise<{
  restaurants: number;
  dishes: number;
  seeded: boolean;
}> {
  const existing = await queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM restaurants');
  const existingDishes = await queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM dishes');

  if (!force && (existing?.cnt ?? 0) >= 120 && (existingDishes?.cnt ?? 0) >= 3000) {
    return {
      restaurants: existing?.cnt ?? 0,
      dishes: existingDishes?.cnt ?? 0,
      seeded: false,
    };
  }

  const restaurantsPath = path.join(CONFIG.datasetDir, 'restaurants.json');
  const dishesPath = path.join(CONFIG.datasetDir, 'dishes.json');

  if (!fs.existsSync(restaurantsPath) || !fs.existsSync(dishesPath)) {
    throw new Error(`Dataset files not found in ${CONFIG.datasetDir}`);
  }

  const restaurants = JSON.parse(fs.readFileSync(restaurantsPath, 'utf-8')) as RawRestaurant[];
  const dishes = JSON.parse(fs.readFileSync(dishesPath, 'utf-8')) as RawDish[];

  await withTransaction((db) => {
    const rStmt = db.prepare(`
      INSERT OR REPLACE INTO restaurants
        (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of restaurants) {
      rStmt.run([
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        r.lat,
        r.lng,
        r.rating,
        r.open_hours,
        r.is_open ? 1 : 0,
        r.price_band,
      ]);
    }
    rStmt.free();

    const dStmt = db.prepare(`
      INSERT OR REPLACE INTO dishes
        (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const d of dishes) {
      dStmt.run([
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        d.spice_level,
        JSON.stringify(normalizeAllergens(d.allergens)),
        d.price,
        d.prep_minutes,
        d.rating,
      ]);
    }
    dStmt.free();
  });

  return { restaurants: restaurants.length, dishes: dishes.length, seeded: true };
}
