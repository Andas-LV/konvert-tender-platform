import { createHash, randomBytes } from 'node:crypto';
import { one, pool, rows, tx } from './db.ts';
import type { Role } from './format.ts';
import { hashPassword, verifyPassword } from './password.ts';
import { RuleError, type User } from './tenders.ts';

export const SESSION_DAYS = 7;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const clean = (s: string) => s.trim().toLowerCase();

const USER_SQL = `SELECT u.id, u.email, u.full_name, u.role, u.company_id, u.password_hash,
  c.name AS company_name, c.status AS company_status FROM users u LEFT JOIN companies c ON c.id = u.company_id`;
type Row = User & { password_hash: string };
const strip = ({ password_hash: _, ...u }: Row): User => u;

export async function findUser(email: string) {
  const u = await one<Row>(pool, `${USER_SQL} WHERE u.email = $1`, [clean(email)]);
  return u && strip(u);
}

// Подбор пароля: не больше 10 неудач на адрес за 15 минут. Счётчик в памяти, рассчитан на один экземпляр сервиса.
const failures = new Map<string, { n: number; until: number }>();

export async function login(emailRaw: string, password: string): Promise<string> {
  const email = clean(emailRaw);
  const now = Date.now();
  for (const [k, v] of failures) if (v.until < now) failures.delete(k);
  const f = failures.get(email);
  if (f && f.n >= 10) throw new RuleError('Слишком много попыток. Повторите через 15 минут.');
  const u = await one<Row>(pool, `${USER_SQL} WHERE u.email = $1 AND u.is_active`, [email]);
  if (!u || !(await verifyPassword(password, u.password_hash))) {
    failures.set(email, { n: (f?.n ?? 0) + 1, until: now + 15 * 60_000 });
    throw new RuleError('Почта или пароль не подходят.');
  }
  failures.delete(email);
  const token = randomBytes(32).toString('hex');
  await pool.query('DELETE FROM sessions WHERE expires_at < now()');
  await pool.query(`INSERT INTO sessions VALUES ($1, $2, now() + make_interval(days => $3))`, [sha(token), u.id, SESSION_DAYS]);
  return token;
}
export async function userByToken(token: string) {
  const u = await one<Row>(pool, `${USER_SQL} JOIN sessions s ON s.user_id = u.id
    WHERE s.token_hash = $1 AND s.expires_at > now() AND u.is_active`, [sha(token)]);
  return u && strip(u);
}
export const logout = (token: string) => pool.query('DELETE FROM sessions WHERE token_hash = $1', [sha(token)]);

function checkUser(d: { email: string; full_name: string; password: string }) {
  if (!d.full_name.trim()) throw new RuleError('Укажите имя и фамилию.');
  if (!/^\S+@\S+\.\S+$/.test(d.email.trim())) throw new RuleError('Проверьте адрес почты.');
  if (d.password.length < 8) throw new RuleError('Пароль должен быть не короче 8 символов.');
}
async function friendly<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) {
    const constraint = (e as { constraint?: string }).constraint;
    if (constraint === 'users_email_key') throw new RuleError('Эта почта уже зарегистрирована.');
    if (constraint === 'companies_bin_key') throw new RuleError('Компания с таким БИН уже зарегистрирована.');
    throw e;
  }
}

export async function registerSupplier(d: { company: string; bin: string; phone: string; full_name: string; email: string; password: string }) {
  if (!d.company.trim()) throw new RuleError('Укажите название компании.');
  if (!/^\d{12}$/.test(d.bin.trim())) throw new RuleError('БИН состоит из 12 цифр.');
  checkUser(d);
  const hash = await hashPassword(d.password);
  await friendly(() => tx(async (c) => {
    const company = (await one<{ id: number }>(c, 'INSERT INTO companies (name, bin, phone) VALUES ($1,$2,$3) RETURNING id',
      [d.company.trim(), d.bin.trim(), d.phone.trim()]))!;
    await c.query(`INSERT INTO users (email, full_name, role, password_hash, company_id) VALUES ($1,$2,'supplier',$3,$4)`,
      [clean(d.email), d.full_name.trim(), hash, company.id]);
    await c.query(`INSERT INTO notifications (user_id, text, link) SELECT id, $1, '/admin/suppliers' FROM users WHERE role = 'admin' AND is_active`,
      [`Новый поставщик ждёт проверки: ${d.company.trim()}`]);
  }));
}

/* ---------- администратор ---------- */

const admin = (u: User) => { if (u.role !== 'admin') throw new RuleError('Действие доступно только администратору.'); };

export type UserRow = { id: number; email: string; full_name: string; role: Role; is_active: boolean; company_name: string | null };
export async function listUsers(actor: User) {
  admin(actor);
  return rows<UserRow>(pool, `SELECT u.id, u.email, u.full_name, u.role, u.is_active, c.name AS company_name
    FROM users u LEFT JOIN companies c ON c.id = u.company_id ORDER BY u.role = 'supplier', u.full_name`);
}
export async function createEmployee(actor: User, d: { email: string; full_name: string; password: string; role: string }) {
  admin(actor);
  checkUser(d);
  if (!['admin', 'buyer', 'approver'].includes(d.role)) throw new RuleError('Выберите роль.');
  const hash = await hashPassword(d.password);
  await friendly(() => pool.query('INSERT INTO users (email, full_name, role, password_hash) VALUES ($1,$2,$3,$4)',
    [clean(d.email), d.full_name.trim(), d.role, hash]));
}
export async function setUserActive(actor: User, id: number, active: boolean) {
  admin(actor);
  if (id === actor.id) throw new RuleError('Нельзя заблокировать самого себя.');
  await pool.query('UPDATE users SET is_active = $2 WHERE id = $1', [id, active]);
  if (!active) await pool.query('DELETE FROM sessions WHERE user_id = $1', [id]);
}

export type CompanyRow = { id: number; name: string; bin: string; phone: string; status: 'pending' | 'approved' | 'rejected'; status_note: string; created_at: Date; contact: string; email: string; bids: number };
export async function listCompanies(actor: User) {
  admin(actor);
  return rows<CompanyRow>(pool, `SELECT c.*, u.full_name AS contact, u.email,
      (SELECT count(*)::int FROM bids WHERE company_id = c.id AND status <> 'withdrawn') AS bids
    FROM companies c JOIN LATERAL (SELECT * FROM users WHERE company_id = c.id ORDER BY id LIMIT 1) u ON true
    ORDER BY c.status <> 'pending', c.name`);
}
export async function reviewCompany(actor: User, id: number, status: 'approved' | 'rejected', note: string) {
  admin(actor);
  if (status === 'rejected' && !note.trim()) throw new RuleError('Укажите причину: её увидит поставщик.');
  await tx(async (c) => {
    await c.query('UPDATE companies SET status = $2, status_note = $3 WHERE id = $1', [id, status, status === 'approved' ? '' : note.trim()]);
    await c.query('INSERT INTO notifications (user_id, text, link) SELECT id, $2, $3 FROM users WHERE company_id = $1',
      [id, status === 'approved' ? 'Компания допущена к тендерам, можно подавать предложения' : `Компания не допущена: ${note.trim()}`, '/tenders']);
  });
}

/* ---------- уведомления ---------- */

export type Notification = { id: number; text: string; link: string; is_read: boolean; created_at: Date };
export const listNotifications = (u: User) =>
  rows<Notification>(pool, 'SELECT * FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 50', [u.id]);
export const countUnread = async (u: User) =>
  (await one<{ n: number }>(pool, 'SELECT count(*)::int n FROM notifications WHERE user_id = $1 AND NOT is_read', [u.id]))!.n;
export const markRead = (u: User) => pool.query('UPDATE notifications SET is_read = true WHERE user_id = $1', [u.id]);
