import { seedCatalogIfNeeded, queryOne } from './db.js';
import { hashPassword } from './lib/auth.js';
import { getCityCentroid } from './lib/geo.js';
import { runWrite } from './db.js';

async function main() {
  const result = await seedCatalogIfNeeded(true);
  console.log(
    `[seed] Seeded ${result.restaurants} restaurants and ${result.dishes} dishes (updated=${result.seeded}).`
  );

  // Seed a friendly demo account for quick local login
  const demoEmail = 'demo@twiggy.app';
  const existing = await queryOne<{ id: string }>('SELECT id FROM users WHERE email = ?', [
    demoEmail,
  ]);
  if (!existing) {
    const now = new Date().toISOString();
    const cityInfo = getCityCentroid('Bengaluru');
    await runWrite(
      `INSERT INTO users
        (id, email, name, password_hash, diet, allergens_json, city, address, lat, lng, budget, is_eval, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        'usr_demo_aarav',
        demoEmail,
        'Aarav Mehta',
        hashPassword('twiggy123'),
        'veg',
        JSON.stringify(['peanut']),
        'Bengaluru',
        cityInfo.defaultAddress,
        cityInfo.lat,
        cityInfo.lng,
        500,
        now,
        now,
      ]
    );
    console.log('[seed] Created demo user demo@twiggy.app / twiggy123 (veg, no peanut, Bengaluru).');
  }
}

main().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exit(1);
});
