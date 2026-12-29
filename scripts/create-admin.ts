/** Первый администратор для рабочей установки без демо-данных: ADMIN_EMAIL и ADMIN_PASSWORD берутся из окружения. */
import { pool } from '../src/lib/db.ts';
import { hashPassword } from '../src/lib/password.ts';

const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
if (!email || !password || password.length < 8) {
  console.error('Задайте ADMIN_EMAIL и ADMIN_PASSWORD (не короче 8 символов).');
  process.exit(1);
}
await pool.query(`INSERT INTO users (email, full_name, role, password_hash) VALUES ($1, 'Администратор', 'admin', $2)`,
  [email.trim().toLowerCase(), await hashPassword(password)]);
console.log('Администратор создан.');
await pool.end();
