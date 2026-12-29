/**
 * Бизнес-правила тендера. Все изменения проходят через этот файл:
 * экраны и server actions сами статусы не меняют и права не проверяют.
 */
import type pg from 'pg';
import { one, pool, rows, tx, type Db } from './db.ts';
import { dateTime, money, type Phase, type Role } from './format.ts';
import { scoreBids, type Score } from './scoring.ts';

export type User = {
  id: number; email: string; full_name: string; role: Role; company_id: number | null;
  company_name: string | null; company_status: 'pending' | 'approved' | 'rejected' | null;
};
export type Tender = {
  id: number; title: string; category: string; description: string; delivery_place: string; payment_terms: string;
  budget: number | null; deadline: Date; weight_price: number; weight_delivery: number; weight_warranty: number;
  phase: Phase; buyer_id: number; buyer_name: string; approver_name: string | null; winner_bid_id: number | null;
  award_reason: string; return_note: string; close_reason: string; published_at: Date | null; finished_at: Date | null;
};
export type Item = { id: number; position: number; name: string; quantity: number; unit: string };
export type Bid = {
  id: number; tender_id: number; company_id: number; company_name: string; company_bin: string; delivery_days: number;
  warranty_months: number; comment: string; total: number; status: 'submitted' | 'withdrawn' | 'rejected';
  rejection_reason: string; submitted_at: Date; prices: Record<string, number>; score?: Score;
};
export type FileRow = { id: number; tender_id: number; bid_id: number | null; name: string; size: number };
export type Upload = { name: string; mime: string; data: Buffer };

/** Ошибка, текст которой можно показать пользователю */
export class RuleError extends Error {}
const fail = (message: string): never => { throw new RuleError(message); };

export const isOpened = (phase: Phase) => ['evaluation', 'approval', 'awarded', 'failed'].includes(phase);

const TENDER_SQL = `
  SELECT t.*, tender_phase(t.status, t.deadline) AS phase, b.full_name AS buyer_name, a.full_name AS approver_name
  FROM tenders t JOIN users b ON b.id = t.buyer_id LEFT JOIN users a ON a.id = t.approver_id`;

/* ---------- служебное ---------- */

async function lockTender(c: pg.PoolClient, id: number): Promise<Tender> {
  // FOR UPDATE выстраивает в очередь одновременные действия с одним тендером
  await c.query('SELECT 1 FROM tenders WHERE id = $1 FOR UPDATE', [id]);
  return (await one<Tender>(c, `${TENDER_SQL} WHERE t.id = $1`, [id])) ?? fail('Тендер не найден.');
}
async function lockOwn(c: pg.PoolClient, user: User, id: number, phases: Phase[], message: string) {
  const t = await lockTender(c, id);
  if (user.role !== 'buyer' || t.buyer_id !== user.id) fail('Это действие доступно только закупщику, который ведёт тендер.');
  if (!phases.includes(t.phase)) fail(message);
  return t;
}
async function audit(db: Db, tenderId: number, userId: number | null, action: string, details = '', sealed = false) {
  await db.query('INSERT INTO audit_log (tender_id, user_id, action, details, sealed) VALUES ($1,$2,$3,$4,$5)',
    [tenderId, userId, action, details, sealed]);
}
async function notify(db: Db, where: string, params: unknown[], text: string, link: string) {
  await db.query(
    `INSERT INTO notifications (user_id, text, link)
     SELECT u.id, $${params.length + 1}, $${params.length + 2} FROM users u WHERE u.is_active AND ${where}`,
    [...params, text, link]);
}
const BIDDERS = `u.company_id IN (SELECT company_id FROM bids WHERE tender_id = $1 AND status <> 'withdrawn')`;

async function saveFiles(c: pg.PoolClient, tenderId: number, bidId: number | null, files: Upload[]) {
  for (const f of files) {
    if (f.data.length > 5 * 1024 * 1024) fail(`Файл «${f.name}» больше 5 МБ.`);
    if (!/\.(pdf|docx?|xlsx?|png|jpe?g|zip)$/i.test(f.name)) fail(`Файл «${f.name}»: подходят PDF, Word, Excel, PNG, JPG и ZIP.`);
    await c.query('INSERT INTO files (tender_id, bid_id, name, mime, size, data) VALUES ($1,$2,$3,$4,$5,$6)',
      [tenderId, bidId, f.name.slice(0, 200), f.mime || 'application/octet-stream', f.data.length, f.data]);
  }
}

/* ---------- чтение: здесь же решается, кто что видит ---------- */

export type TenderListRow = Tender & { bid_count: number; my_bid_status: Bid['status'] | null };

export async function listTenders(user: User): Promise<TenderListRow[]> {
  const list = await rows<TenderListRow>(pool, `
    SELECT x.*,
      (SELECT count(*)::int FROM bids WHERE tender_id = x.id AND status <> 'withdrawn') AS bid_count,
      (SELECT status FROM bids WHERE tender_id = x.id AND company_id = $1) AS my_bid_status
    FROM (${TENDER_SQL}) x
    ORDER BY x.phase IN ('awarded','failed','cancelled'),
      CASE WHEN x.phase IN ('awarded','failed','cancelled') THEN x.finished_at END DESC, x.deadline`, [user.company_id]);
  return list.filter((t) => canSee(user, t)).map((t) => hideInternal(user, t));
}

function canSee(user: User, t: Tender) {
  if (t.phase === 'draft') return t.buyer_id === user.id;
  return true;
}
/** Бюджет и внутренние комментарии поставщикам не отдаём вообще, а не просто прячем на экране */
function hideInternal<T extends Tender>(user: User, t: T): T {
  if (user.role !== 'supplier') return t;
  return { ...t, budget: null, return_note: '', award_reason: '', approver_name: null,
    ...('bid_count' in t ? { bid_count: 0 } : {}) };
}

export async function getTender(user: User, id: number): Promise<Tender | undefined> {
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return undefined;
  const t = await one<Tender>(pool, `${TENDER_SQL} WHERE t.id = $1`, [id]);
  return t && canSee(user, t) ? hideInternal(user, t) : undefined;
}

export const getItems = (tenderId: number) =>
  rows<Item>(pool, 'SELECT * FROM tender_items WHERE tender_id = $1 ORDER BY position', [tenderId]);

export async function countBids(tenderId: number) {
  return (await one<{ n: number }>(pool,
    `SELECT count(*)::int n FROM bids WHERE tender_id = $1 AND status <> 'withdrawn'`, [tenderId]))!.n;
}

const BID_SQL = `
  SELECT b.*, c.name AS company_name, c.bin AS company_bin,
    (SELECT json_object_agg(item_id, price) FROM bid_items WHERE bid_id = b.id) AS prices
  FROM bids b JOIN companies c ON c.id = b.company_id`;

async function rankedBids(db: Db, t: Tender): Promise<Bid[]> {
  const bids = await rows<Bid>(db, `${BID_SQL} WHERE b.tender_id = $1 AND b.status <> 'withdrawn'`, [t.id]);
  const scores = scoreBids(bids.filter((b) => b.status === 'submitted'), t);
  return bids.map((b) => ({ ...b, score: scores.get(b.id) }))
    .sort((a, b) => (a.score?.rank ?? 999) - (b.score?.rank ?? 999) || a.id - b.id);
}

/** Предложения для сотрудников компании. До окончания приёма не отдаются никому. */
export async function getBids(user: User, t: Tender): Promise<Bid[]> {
  if (user.role === 'supplier' || !isOpened(t.phase)) return [];
  return rankedBids(pool, t);
}

export const getMyBid = (user: User, tenderId: number) =>
  one<Bid>(pool, `${BID_SQL} WHERE b.tender_id = $1 AND b.company_id = $2`, [tenderId, user.company_id]);

/** Что поставщик-участник узнаёт об итоге: победитель, сумма и собственное место */
export async function getOutcome(user: User, t: Tender) {
  if (t.phase !== 'awarded') return undefined;
  const bids = await rankedBids(pool, t);
  const mine = bids.find((b) => b.company_id === user.company_id);
  const winner = bids.find((b) => b.id === t.winner_bid_id)!;
  return {
    winner: winner.company_name, participated: !!mine, won: mine?.id === winner.id,
    total: mine ? winner.total : null, rank: mine?.score?.rank ?? null, of: bids.filter((b) => b.score).length,
  };
}

export type MyBidRow = Bid & { title: string; phase: Phase; deadline: Date; won: boolean };
export const listMyBids = (user: User) => rows<MyBidRow>(pool, `
  SELECT b.*, t.title, t.deadline, tender_phase(t.status, t.deadline) AS phase,
    (t.status = 'awarded' AND t.winner_bid_id = b.id) AS won
  FROM bids b JOIN tenders t ON t.id = b.tender_id WHERE b.company_id = $1 ORDER BY b.submitted_at DESC`, [user.company_id]);

export type Question = { id: number; question: string; answer: string | null; created_at: Date; mine: boolean };
/** Автор вопроса не раскрывается ни поставщикам, ни закупщику */
export const getQuestions = (user: User, tenderId: number) => rows<Question>(pool, `
  SELECT id, question, answer, created_at, company_id IS NOT DISTINCT FROM $2 AS mine
  FROM questions WHERE tender_id = $1 ORDER BY created_at`, [tenderId, user.company_id]);

export async function getFiles(user: User, t: Tender, bidId: number | null): Promise<FileRow[]> {
  const list = await rows<FileRow & { company_id: number | null }>(pool, `
    SELECT f.id, f.tender_id, f.bid_id, f.name, f.size, b.company_id FROM files f LEFT JOIN bids b ON b.id = f.bid_id
    WHERE f.tender_id = $1 AND f.bid_id IS NOT DISTINCT FROM $2 ORDER BY f.id`, [t.id, bidId]);
  return list.filter((f) => canReadFile(user, t, f));
}
function canReadFile(user: User, t: Tender, f: { bid_id: number | null; company_id: number | null }) {
  if (!f.bid_id) return true;
  return user.role === 'supplier' ? f.company_id === user.company_id : isOpened(t.phase);
}
export async function readFile(user: User, id: number) {
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return undefined;
  const f = await one<{ tender_id: number; bid_id: number | null; company_id: number | null; name: string; mime: string; data: Buffer }>(
    pool, 'SELECT f.*, b.company_id FROM files f LEFT JOIN bids b ON b.id = f.bid_id WHERE f.id = $1', [id]);
  const t = f && (await getTender(user, f.tender_id));
  return t && canReadFile(user, t, f) ? f : undefined;
}

export type AuditRow = { id: number; action: string; details: string; created_at: Date; full_name: string | null };
export async function getAudit(user: User, t: Tender): Promise<AuditRow[]> {
  if (user.role === 'supplier') return [];
  return rows<AuditRow>(pool, `
    SELECT a.id, a.action, a.created_at,
      CASE WHEN a.sealed AND NOT $2 THEN '' ELSE a.details END AS details,
      CASE WHEN a.sealed AND NOT $2 THEN 'Скрыто до вскрытия' ELSE u.full_name END AS full_name
    FROM audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE a.tender_id = $1 ORDER BY a.id`, [t.id, isOpened(t.phase)]);
}

/* ---------- закупщик ---------- */

export type TenderInput = {
  title: string; category: string; description: string; delivery_place: string; payment_terms: string;
  budget: number; deadline: Date; weight_price: number; weight_delivery: number; weight_warranty: number;
  items: { name: string; quantity: number; unit: string }[];
};

function checkTender(d: TenderInput) {
  for (const [v, label] of [[d.title, 'название'], [d.category, 'категорию'], [d.description, 'описание'],
    [d.delivery_place, 'место поставки'], [d.payment_terms, 'условия оплаты']] as const) {
    if (!v.trim()) fail(`Укажите ${label}.`);
  }
  if (!(d.budget > 0 && d.budget < 1e12)) fail('Плановый бюджет должен быть больше нуля.');
  if (isNaN(d.deadline.getTime())) fail('Укажите срок окончания приёма.');
  const w = [d.weight_price, d.weight_delivery, d.weight_warranty];
  if (w.some((x) => !Number.isInteger(x) || x < 0 || x > 100) || w[0] + w[1] + w[2] !== 100) fail('Веса критериев в сумме должны давать 100 %.');
  if (!d.items.length) fail('Добавьте хотя бы одну позицию.');
  if (d.items.length > 100) fail('В одном тендере может быть не больше 100 позиций.');
  d.items.forEach((i, n) => {
    if (!i.name.trim() || !i.unit.trim() || !(i.quantity >= 0.001 && i.quantity < 1e9))
      fail(`Позиция ${n + 1}: укажите наименование, количество больше нуля и единицу измерения.`);
  });
}

export async function saveTender(user: User, id: number | null, d: TenderInput, files: Upload[] = []): Promise<number> {
  if (user.role !== 'buyer') fail('Создавать тендеры может только закупщик.');
  checkTender(d);
  return tx(async (c) => {
    const values = [d.title.trim(), d.category, d.description.trim(), d.delivery_place.trim(), d.payment_terms.trim(),
      d.budget, d.deadline, d.weight_price, d.weight_delivery, d.weight_warranty];
    if (id) {
      await lockOwn(c, user, id, ['draft'], 'Менять условия можно только в черновике.');
      await c.query(`UPDATE tenders SET title=$1, category=$2, description=$3, delivery_place=$4, payment_terms=$5, budget=$6,
        deadline=$7, weight_price=$8, weight_delivery=$9, weight_warranty=$10 WHERE id=$11`, [...values, id]);
      await c.query('DELETE FROM tender_items WHERE tender_id = $1', [id]);
    } else {
      id = (await one<{ id: number }>(c, `INSERT INTO tenders (title, category, description, delivery_place, payment_terms, budget,
        deadline, weight_price, weight_delivery, weight_warranty, buyer_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`, [...values, user.id]))!.id;
      await audit(c, id, user.id, 'Создан черновик');
    }
    for (const [n, i] of d.items.entries())
      await c.query('INSERT INTO tender_items (tender_id, position, name, quantity, unit) VALUES ($1,$2,$3,$4,$5)',
        [id, n + 1, i.name.trim(), i.quantity, i.unit.trim()]);
    await saveFiles(c, id, null, files);
    return id;
  });
}

export const publishTender = (user: User, id: number) => tx(async (c) => {
  const t = await lockOwn(c, user, id, ['draft'], 'Тендер уже опубликован.');
  if (t.deadline.getTime() < Date.now() + 5 * 60_000) fail('До окончания приёма должно оставаться не меньше 5 минут. Измените срок в черновике.');
  await c.query(`UPDATE tenders SET status = 'published', published_at = now() WHERE id = $1`, [id]);
  await audit(c, id, user.id, 'Тендер опубликован', `Приём до ${dateTime(t.deadline)}`);
  await notify(c, `u.role = 'supplier' AND u.company_id IN (SELECT id FROM companies WHERE status = 'approved')`, [],
    `Новый тендер: «${t.title}»`, `/tenders/${id}`);
});

export const extendDeadline = (user: User, id: number, deadline: Date) => tx(async (c) => {
  const t = await lockOwn(c, user, id, ['published'], 'Продлить можно только идущий приём предложений.');
  if (isNaN(deadline.getTime()) || deadline <= t.deadline) fail('Новый срок должен быть позже текущего.');
  await c.query('UPDATE tenders SET deadline = $2 WHERE id = $1', [id, deadline]);
  await audit(c, id, user.id, 'Срок приёма продлён', `С ${dateTime(t.deadline)} до ${dateTime(deadline)}`);
  await notify(c, BIDDERS, [id], `Срок приёма продлён до ${dateTime(deadline)}: «${t.title}»`, `/tenders/${id}`);
});

/** Только для показа: ждать настоящего срока при проверке неудобно. В рабочем режиме недоступно. */
export const closeEarlyDemo = (user: User, id: number) => tx(async (c) => {
  if (process.env.DEMO_MODE !== 'true') fail('Досрочное завершение доступно только в демо-режиме.');
  await lockOwn(c, user, id, ['published'], 'Приём предложений уже завершён.');
  await c.query('UPDATE tenders SET deadline = now() WHERE id = $1', [id]);
  await audit(c, id, user.id, 'Приём завершён досрочно', 'Демо-режим');
});

export const answerQuestion = (user: User, questionId: number, answer: string) => tx(async (c) => {
  const q = (await one<{ tender_id: number; company_id: number; answer: string | null }>(c,
    'SELECT * FROM questions WHERE id = $1', [questionId])) ?? fail('Вопрос не найден.');
  const t = await lockOwn(c, user, q.tender_id, ['published'], 'Отвечать можно, пока идёт приём предложений.');
  if (!answer.trim()) fail('Напишите ответ.');
  const r = await c.query('UPDATE questions SET answer = $2, answered_at = now() WHERE id = $1 AND answer IS NULL', [questionId, answer.trim()]);
  if (!r.rowCount) fail('На этот вопрос уже ответили.');
  await audit(c, t.id, user.id, 'Дан ответ на вопрос');
  await notify(c, 'u.company_id = $1', [q.company_id], `Ответ на ваш вопрос: «${t.title}»`, `/tenders/${t.id}`);
});

export const rejectBid = (user: User, bidId: number, reason: string) => tx(async (c) => {
  const b = (await one<{ tender_id: number }>(c, 'SELECT tender_id FROM bids WHERE id = $1', [bidId])) ?? fail('Предложение не найдено.');
  await lockOwn(c, user, b.tender_id, ['evaluation'], 'Отклонять предложения можно только на этапе оценки.');
  if (!reason.trim()) fail('Укажите причину отклонения: её увидит поставщик.');
  const r = await one<{ name: string }>(c, `UPDATE bids SET status = 'rejected', rejection_reason = $2 FROM companies c
    WHERE bids.id = $1 AND bids.status = 'submitted' AND c.id = bids.company_id RETURNING c.name`, [bidId, reason.trim()]);
  if (!r) fail('Это предложение уже отклонено или отозвано.');
  await audit(c, b.tender_id, user.id, 'Предложение отклонено', `${r!.name}: ${reason.trim()}`);
});

export const proposeWinner = (user: User, bidId: number, reason: string) => tx(async (c) => {
  const b = (await one<{ tender_id: number }>(c, 'SELECT tender_id FROM bids WHERE id = $1', [bidId])) ?? fail('Предложение не найдено.');
  const t = await lockOwn(c, user, b.tender_id, ['evaluation'], 'Выбрать победителя можно только на этапе оценки.');
  const bids = (await rankedBids(c, t)).filter((x) => x.score);
  const bid = bids.find((x) => x.id === bidId) ?? fail('Отклонённое или отозванное предложение не может победить.');
  if (!reason.trim()) {
    if (bid.score!.rank > 1) fail('Вы выбираете не первое по баллам предложение. Напишите обоснование.');
    if (bids.length === 1) fail('Предложение единственное. Напишите, почему его можно принять без сравнения.');
    if (bid.total > t.budget!) fail('Сумма выше планового бюджета. Напишите обоснование.');
  }
  await c.query(`UPDATE tenders SET status = 'approval', winner_bid_id = $2, award_reason = $3, return_note = '' WHERE id = $1`,
    [t.id, bidId, reason.trim()]);
  await audit(c, t.id, user.id, 'Победитель предложен на утверждение', `${bid.company_name}, ${money(bid.total)}`);
  await notify(c, `u.role = 'approver'`, [], `Нужно утвердить победителя: «${t.title}»`, `/tenders/${t.id}`);
});

export const closeTender = (user: User, id: number, kind: 'cancelled' | 'failed', reason: string) => tx(async (c) => {
  const t = await lockOwn(c, user, id, kind === 'failed' ? ['evaluation'] : ['published', 'evaluation'],
    kind === 'failed' ? 'Признать несостоявшимся можно только на этапе оценки.' : 'Этот тендер уже нельзя отменить.');
  if (!reason.trim()) fail('Укажите причину: её увидят участники.');
  await c.query('UPDATE tenders SET status = $2, close_reason = $3, finished_at = now() WHERE id = $1', [id, kind, reason.trim()]);
  const label = kind === 'failed' ? 'Тендер не состоялся' : 'Тендер отменён';
  await audit(c, id, user.id, label, reason.trim());
  await notify(c, BIDDERS, [id], `${label}: «${t.title}»`, `/tenders/${id}`);
});

/* ---------- руководитель закупок ---------- */

export const decide = (user: User, id: number, approve: boolean, note: string) => tx(async (c) => {
  if (user.role !== 'approver') fail('Утверждать победителя может только руководитель закупок.');
  const t = await lockTender(c, id);
  if (t.phase !== 'approval') fail('Этот тендер сейчас не на утверждении.');
  if (!approve) {
    if (!note.trim()) fail('Напишите, что нужно исправить.');
    await c.query(`UPDATE tenders SET status = 'published', winner_bid_id = NULL, award_reason = '', return_note = $2 WHERE id = $1`, [id, note.trim()]);
    await audit(c, id, user.id, 'Возвращено на оценку', note.trim());
    await notify(c, 'u.id = $1', [t.buyer_id], `Руководитель вернул тендер на оценку: «${t.title}»`, `/tenders/${id}`);
    return;
  }
  await c.query(`UPDATE tenders SET status = 'awarded', approver_id = $2, finished_at = now() WHERE id = $1`, [id, user.id]);
  await audit(c, id, user.id, 'Победитель утверждён');
  await notify(c, 'u.id = $1', [t.buyer_id], `Победитель утверждён: «${t.title}»`, `/tenders/${id}`);
  const WON = 'u.company_id = (SELECT company_id FROM bids WHERE id = $1)';
  await notify(c, WON, [t.winner_bid_id], `Вы победили в тендере «${t.title}»`, `/tenders/${id}`);
  await notify(c, `${BIDDERS} AND NOT (u.company_id = (SELECT company_id FROM bids WHERE id = $2))`, [id, t.winner_bid_id],
    `Подведены итоги тендера «${t.title}»`, `/tenders/${id}`);
});

/* ---------- поставщик ---------- */

export type BidInput = { prices: Record<number, number>; delivery_days: number; warranty_months: number; comment: string };

async function lockForSupplier(c: pg.PoolClient, user: User, id: number) {
  if (user.role !== 'supplier') fail('Это действие доступно только поставщику.');
  const t = await lockTender(c, id);
  // допуск перечитываем из базы: его могли отозвать, пока форма была открыта
  const company = await one<{ status: string }>(c, 'SELECT status FROM companies WHERE id = $1', [user.company_id]);
  if (company?.status !== 'approved') fail('Участвовать могут только компании, допущенные администратором.');
  if (t.phase !== 'published') fail('Приём предложений по этому тендеру закрыт.');
  return t;
}

export const submitBid = (user: User, tenderId: number, d: BidInput, files: Upload[] = []) => tx(async (c) => {
  const t = await lockForSupplier(c, user, tenderId);
  const items = await rows<Item>(c, 'SELECT * FROM tender_items WHERE tender_id = $1 ORDER BY position', [tenderId]);
  for (const i of items)
    if (!(d.prices[i.id] >= 0.01 && d.prices[i.id] < 1e10)) fail(`Укажите цену за единицу: «${i.name}».`);
  if (!Number.isInteger(d.delivery_days) || d.delivery_days < 1 || d.delivery_days > 730) fail('Срок поставки: от 1 до 730 дней.');
  if (!Number.isInteger(d.warranty_months) || d.warranty_months < 0 || d.warranty_months > 120) fail('Гарантия: от 0 до 120 месяцев.');
  // сумму считает сервер, значение из браузера не принимается
  const total = Math.round(items.reduce((s, i) => s + Math.round(d.prices[i.id] * i.quantity * 100), 0)) / 100;
  if (!(total > 0 && total < 1e13)) fail('Проверьте цены: сумма предложения вне допустимых пределов.');
  const existed = await one<{ status: string }>(c, 'SELECT status FROM bids WHERE tender_id = $1 AND company_id = $2', [tenderId, user.company_id]);
  const bid = (await one<{ id: number }>(c, `
    INSERT INTO bids (tender_id, company_id, user_id, delivery_days, warranty_months, comment, total) VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT (tender_id, company_id) DO UPDATE SET user_id = $3, delivery_days = $4, warranty_months = $5, comment = $6,
      total = $7, status = 'submitted', submitted_at = now() RETURNING id`,
    [tenderId, user.company_id, user.id, d.delivery_days, d.warranty_months, d.comment.trim(), total]))!;
  await c.query('DELETE FROM bid_items WHERE bid_id = $1', [bid.id]);
  for (const i of items) await c.query('INSERT INTO bid_items VALUES ($1,$2,$3)', [bid.id, i.id, d.prices[i.id]]);
  if (files.length) await c.query('DELETE FROM files WHERE bid_id = $1', [bid.id]);
  await saveFiles(c, tenderId, bid.id, files);
  const changed = existed?.status === 'submitted';
  await audit(c, tenderId, user.id, changed ? 'Предложение изменено' : 'Получено предложение', `${user.company_name}, ${money(total)}`, true);
  if (!changed) await notify(c, 'u.id = $1', [t.buyer_id], `Получено предложение: «${t.title}»`, `/tenders/${tenderId}`);
  return bid.id;
});

export const withdrawBid = (user: User, tenderId: number) => tx(async (c) => {
  await lockForSupplier(c, user, tenderId);
  const r = await c.query(`UPDATE bids SET status = 'withdrawn' WHERE tender_id = $1 AND company_id = $2 AND status = 'submitted'`,
    [tenderId, user.company_id]);
  if (!r.rowCount) fail('Действующего предложения нет.');
  await audit(c, tenderId, user.id, 'Предложение отозвано', user.company_name ?? '', true);
});

export const askQuestion = (user: User, tenderId: number, text: string) => tx(async (c) => {
  const t = await lockForSupplier(c, user, tenderId);
  if (!text.trim()) fail('Напишите вопрос.');
  await c.query('INSERT INTO questions (tender_id, company_id, question) VALUES ($1,$2,$3)', [tenderId, user.company_id, text.trim().slice(0, 2000)]);
  await audit(c, tenderId, user.id, 'Задан вопрос', '', true);
  await notify(c, 'u.id = $1', [t.buyer_id], `Новый вопрос по тендеру «${t.title}»`, `/tenders/${tenderId}`);
});
