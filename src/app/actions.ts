'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import * as A from '@/lib/accounts';
import { fromLocalInput } from '@/lib/format';
import { COOKIE, requireUser } from '@/lib/session';
import * as T from '@/lib/tenders';

export type State = { error?: string; ok?: string };

const str = (f: FormData, k: string) => String(f.get(k) ?? '');
const int = (f: FormData, k: string) => Number(str(f, k) || NaN);
/** Принимает «1 500,50» и «1500.50» */
const dec = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.') || NaN);
async function uploads(f: FormData): Promise<T.Upload[]> {
  const files = f.getAll('files').filter((x): x is File => x instanceof File && x.size > 0);
  return Promise.all(files.map(async (x) => ({ name: x.name, mime: x.type, data: Buffer.from(await x.arrayBuffer()) })));
}

/** Ошибки бизнес-правил показываем в форме, остальные уходят на общую страницу ошибки */
async function run(fn: () => Promise<unknown>, ok?: string): Promise<State> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof T.RuleError) return { error: e.message };
    throw e;
  }
  revalidatePath('/', 'layout');
  return { ok };
}

export async function login(_: State, f: FormData): Promise<State> {
  const r = await run(async () => {
    const token = await A.login(str(f, 'email'), str(f, 'password'));
    (await cookies()).set(COOKIE, token, {
      httpOnly: true, sameSite: 'lax', path: '/', maxAge: A.SESSION_DAYS * 86400, secure: process.env.COOKIE_SECURE === 'true',
    });
  });
  if (r.error) return r;
  redirect('/tenders');
}
export async function logout() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await A.logout(token);
  jar.delete(COOKIE);
  redirect('/login');
}
export async function register(_: State, f: FormData): Promise<State> {
  const r = await run(() => A.registerSupplier({
    company: str(f, 'company'), bin: str(f, 'bin'), phone: str(f, 'phone'), full_name: str(f, 'full_name'), email: str(f, 'email'), password: str(f, 'password'),
  }));
  return r.error ? r : login({}, f);
}

export async function saveTender(id: number | null, _: State, f: FormData): Promise<State> {
  const user = await requireUser('buyer');
  const names = f.getAll('item_name').map(String), qty = f.getAll('item_qty').map(String), units = f.getAll('item_unit').map(String);
  let saved = 0;
  const r = await run(async () => {
    saved = await T.saveTender(user, id, {
      title: str(f, 'title'), category: str(f, 'category'), description: str(f, 'description'), delivery_place: str(f, 'delivery_place'),
      payment_terms: str(f, 'payment_terms'), budget: dec(str(f, 'budget')), deadline: fromLocalInput(str(f, 'deadline')),
      weight_price: int(f, 'weight_price'), weight_delivery: int(f, 'weight_delivery'), weight_warranty: int(f, 'weight_warranty'),
      items: names.map((name, i) => ({ name, quantity: dec(qty[i]), unit: units[i] })),
    }, await uploads(f));
  });
  if (r.error) return r;
  redirect(`/tenders/${saved}`);
}
export async function publish(id: number, _: State): Promise<State> {
  const u = await requireUser(); return run(() => T.publishTender(u, id));
}
export async function extend(id: number, _: State, f: FormData): Promise<State> {
  const u = await requireUser(); return run(() => T.extendDeadline(u, id, fromLocalInput(str(f, 'deadline'))), 'Срок продлён.');
}
export async function closeEarly(id: number, _: State): Promise<State> {
  const u = await requireUser(); return run(() => T.closeEarlyDemo(u, id));
}
export async function answer(questionId: number, _: State, f: FormData): Promise<State> {
  const u = await requireUser(); return run(() => T.answerQuestion(u, questionId, str(f, 'answer')));
}
export async function rejectBid(bidId: number, _: State, f: FormData): Promise<State> {
  const u = await requireUser(); return run(() => T.rejectBid(u, bidId, str(f, 'reason')));
}
export async function proposeWinner(bidId: number, _: State, f: FormData): Promise<State> {
  const u = await requireUser(); return run(() => T.proposeWinner(u, bidId, str(f, 'reason')));
}
export async function closeTender(id: number, kind: 'cancelled' | 'failed', _: State, f: FormData): Promise<State> {
  const u = await requireUser(); return run(() => T.closeTender(u, id, kind === 'failed' ? 'failed' : 'cancelled', str(f, 'reason')));
}
export async function decide(id: number, approve: boolean, _: State, f: FormData): Promise<State> {
  const u = await requireUser(); return run(() => T.decide(u, id, approve === true, str(f, 'note')));
}
export async function submitBid(tenderId: number, _: State, f: FormData): Promise<State> {
  const user = await requireUser('supplier');
  const prices: Record<number, number> = {};
  for (const [k, v] of f) if (k.startsWith('price_')) prices[Number(k.slice(6))] = dec(String(v));
  const r = await run(async () => T.submitBid(user, tenderId, {
    prices, delivery_days: int(f, 'delivery_days'), warranty_months: int(f, 'warranty_months'), comment: str(f, 'comment'),
  }, await uploads(f)));
  if (r.error) return r;
  redirect(`/tenders/${tenderId}`);
}
export async function withdraw(tenderId: number, _: State): Promise<State> {
  const u = await requireUser(); return run(() => T.withdrawBid(u, tenderId));
}
export async function ask(tenderId: number, _: State, f: FormData): Promise<State> {
  const u = await requireUser(); return run(() => T.askQuestion(u, tenderId, str(f, 'question')), 'Вопрос отправлен.');
}

export async function createEmployee(_: State, f: FormData): Promise<State> {
  const u = await requireUser();
  return run(() => A.createEmployee(u, { email: str(f, 'email'), full_name: str(f, 'full_name'), password: str(f, 'password'), role: str(f, 'role') }), 'Сотрудник добавлен.');
}
export async function setActive(id: number, active: boolean, _: State): Promise<State> {
  const u = await requireUser(); return run(() => A.setUserActive(u, id, active === true));
}
export async function reviewCompany(id: number, status: 'approved' | 'rejected', _: State, f: FormData): Promise<State> {
  const u = await requireUser(); return run(() => A.reviewCompany(u, id, status === 'approved' ? 'approved' : 'rejected', str(f, 'note')));
}
export async function markRead(_: State): Promise<State> {
  const u = await requireUser(); return run(() => A.markRead(u));
}
