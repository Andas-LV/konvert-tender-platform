import { pool } from '@/lib/db';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { await pool.query('SELECT 1'); return new Response('ok'); } catch { return new Response('db unavailable', { status: 503 }); }
}
