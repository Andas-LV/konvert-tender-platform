import { readdir, readFile } from 'node:fs/promises';
import { pool, tx } from '../src/lib/db.ts';

const dir = new URL('../db/', import.meta.url);
await pool.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
for (const name of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
  await tx(async (c) => {
    if ((await c.query('SELECT 1 FROM migrations WHERE name = $1', [name])).rowCount) return;
    await c.query(await readFile(new URL(name, dir), 'utf8'));
    await c.query('INSERT INTO migrations (name) VALUES ($1)', [name]);
    console.log(`Миграция применена: ${name}`);
  });
}
await pool.end();
