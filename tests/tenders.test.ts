import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import * as A from '../src/lib/accounts.ts';
import { pool } from '../src/lib/db.ts';
import { hashPassword } from '../src/lib/password.ts';
import * as T from '../src/lib/tenders.ts';

if (!process.env.DATABASE_URL?.endsWith('_test')) throw new Error('Тесты очищают базу: DATABASE_URL должен оканчиваться на _test');

let admin: T.User, buyer: T.User, buyer2: T.User, approver: T.User, a: T.User, b: T.User, pending: T.User;
const password = 'test-password';
const rejects = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, (e) => e instanceof T.RuleError && re.test(e.message));
const input = (over: Partial<T.TenderInput> = {}): T.TenderInput => ({
  title: 'Бумага', category: 'Прочее', description: 'А4', delivery_place: 'Алматы', payment_terms: '10 дней', budget: 1000,
  deadline: new Date(Date.now() + 86_400_000), weight_price: 60, weight_delivery: 25, weight_warranty: 15,
  items: [{ name: 'Пачка', quantity: 2.5, unit: 'шт' }, { name: 'Доставка', quantity: 1, unit: 'услуга' }], ...over });
const published = async (over = {}) => { const id = await T.saveTender(buyer, null, input(over)); await T.publishTender(buyer, id); return id; };
const offer = async (u: T.User, id: number, price = 100, extra: Partial<T.BidInput> = {}, files: T.Upload[] = []) => {
  const items = await T.getItems(id);
  return T.submitBid(u, id, { prices: { [items[0].id]: price, [items[1].id]: 50 }, delivery_days: 10, warranty_months: 12, comment: 'секрет', ...extra }, files);
};
const expire = (id: number) => pool.query(`UPDATE tenders SET deadline = now() - interval '1 second' WHERE id = $1`, [id]);
const get = async (u: T.User, id: number) => (await T.getTender(u, id))!;

before(async () => {
  await pool.query('TRUNCATE users, companies, tenders RESTART IDENTITY CASCADE');
  await pool.query(`INSERT INTO users (email, full_name, role, password_hash) VALUES ('admin@t.kz','Админ','admin',$1)`, [await hashPassword(password)]);
  admin = (await A.findUser('admin@t.kz'))!;
  for (const [n, role] of [['buyer', 'buyer'], ['buyer2', 'buyer'], ['approver', 'approver']])
    await A.createEmployee(admin, { email: `${n}@t.kz`, full_name: n, password, role });
  for (const [i, n] of ['a', 'b', 'p'].entries())
    await A.registerSupplier({ company: `Компания ${n}`, bin: `11111111111${i}`, phone: '', full_name: n, email: `${n}@t.kz`, password });
  for (const n of ['a', 'b']) await A.reviewCompany(admin, (await A.findUser(`${n}@t.kz`))!.company_id!, 'approved', '');
  [buyer, buyer2, approver, a, b, pending] = (await Promise.all(['buyer', 'buyer2', 'approver', 'a', 'b', 'p'].map((n) => A.findUser(`${n}@t.kz`)))) as T.User[];
});
after(() => pool.end());

test('полный сценарий: публикация, предложения, оценка, утверждение, итоги', async () => {
  const id = await published();
  const cheap = await offer(a, id, 100);
  await offer(b, id, 200);
  await expire(id);
  const bids = await T.getBids(buyer, await get(buyer, id));
  assert.deepEqual(bids.map((x) => [x.company_name, x.total, x.score!.rank]), [['Компания a', 300, 1], ['Компания b', 550, 2]]);
  await T.proposeWinner(buyer, cheap, '');
  assert.equal((await get(buyer, id)).phase, 'approval');
  await T.decide(approver, id, true, '');
  const t = await get(b, id);
  assert.equal(t.phase, 'awarded');
  assert.deepEqual(await T.getOutcome(b, t), { winner: 'Компания a', participated: true, won: false, total: 300, rank: 2, of: 2 });
  assert.equal((await T.getOutcome(a, t))!.won, true);
  const outsider = await T.getOutcome(pending, t);
  assert.equal(outsider!.total, null, 'сумму видят только участники');
  assert.match((await A.listNotifications(a))[0].text, /Вы победили/);
  assert.match((await A.listNotifications(b))[0].text, /Подведены итоги/);
});

test('до окончания приёма предложения закрыты для всех сотрудников', async () => {
  const id = await published();
  const bidId = await offer(a, id, 100, {}, [{ name: 'смета.pdf', mime: 'application/pdf', data: Buffer.from('x') }]);
  const [file] = await T.getFiles(a, await get(a, id), bidId);
  for (const u of [buyer, approver, admin]) {
    const t = await get(u, id);
    assert.deepEqual(await T.getBids(u, t), []);
    assert.deepEqual(await T.getFiles(u, t, bidId), []);
    assert.equal(await T.readFile(u, file.id), undefined);
    const log = JSON.stringify(await T.getAudit(u, t));
    assert.ok(!log.includes('Компания a') && !log.includes('300'), 'журнал не раскрывает участника');
  }
  await expire(id);
  assert.equal((await T.getBids(buyer, await get(buyer, id))).length, 1);
  assert.ok(await T.readFile(buyer, file.id));
  assert.match(JSON.stringify(await T.getAudit(buyer, await get(buyer, id))), /Компания a/);
});

test('поставщик не видит чужих предложений, файлов, бюджета и числа участников', async () => {
  const id = await published();
  const bidId = await offer(a, id, 100, {}, [{ name: 'смета.pdf', mime: 'application/pdf', data: Buffer.from('x') }]);
  const [file] = await T.getFiles(a, await get(a, id), bidId);
  for (const step of ['приём', 'оценка']) {
    const t = await get(b, id);
    assert.equal(t.budget, null, step);
    assert.deepEqual(await T.getBids(b, t), []);
    assert.equal(await T.getMyBid(b, id), undefined);
    assert.equal(await T.readFile(b, file.id), undefined);
    assert.deepEqual(await T.getAudit(b, t), []);
    assert.equal((await T.listTenders(b)).find((x) => x.id === id)!.bid_count, 0);
    await expire(id);
  }
});

test('после срока нельзя подать, изменить, отозвать предложение и задать вопрос', async () => {
  const id = await published();
  await offer(a, id);
  await expire(id);
  await rejects(offer(b, id), /закрыт/);
  await rejects(offer(a, id, 1), /закрыт/);
  await rejects(T.withdrawBid(a, id), /закрыт/);
  await rejects(T.askQuestion(a, id, '?'), /закрыт/);
  await rejects(T.extendDeadline(buyer, id, new Date(Date.now() + 1e9)), /идущий/);
});

test('предложение можно изменить, отозвать и подать снова: в базе одна запись', async () => {
  const id = await published();
  const first = await offer(a, id, 100);
  assert.equal(await offer(a, id, 90), first);
  assert.equal((await T.getMyBid(a, id))!.total, 275);
  await T.withdrawBid(a, id);
  assert.equal(await T.countBids(id), 0);
  await rejects(T.withdrawBid(a, id), /нет/);
  assert.equal(await offer(a, id, 80), first);
  assert.equal(await T.countBids(id), 1);
});

test('одновременная подача с двух вкладок не создаёт дублей', async () => {
  const id = await published();
  await Promise.all([offer(a, id, 100), offer(a, id, 100), offer(a, id, 100)]);
  assert.equal(await T.countBids(id), 1);
});

test('участвуют только допущенные компании', async () => {
  const id = await published();
  await rejects(offer(pending, id), /допущенные/);
  await rejects(offer(buyer, id), /только поставщику/);
});

test('проверка цен и условий предложения', async () => {
  const id = await published();
  for (const p of [0, -5, NaN, 1e12]) await rejects(offer(a, id, p), /цену/);
  await rejects(offer(a, id, 1, { delivery_days: 0 }), /Срок поставки/);
  await rejects(offer(a, id, 1, { warranty_months: 1.5 }), /Гарантия/);
  await rejects(offer(a, id, 1, {}, [{ name: 'run.exe', mime: '', data: Buffer.from('x') }]), /подходят/);
  assert.equal(await T.countBids(id), 0, 'ошибка файла откатывает всё предложение');
});

test('черновик видит и меняет только автор, после публикации условия не меняются', async () => {
  const id = await T.saveTender(buyer, null, input());
  for (const u of [buyer2, approver, admin, a]) assert.equal(await T.getTender(u, id), undefined);
  await rejects(T.saveTender(buyer2, id, input()), /ведёт/);
  await rejects(T.publishTender(buyer2, id), /ведёт/);
  await T.publishTender(buyer, id);
  await rejects(T.saveTender(buyer, id, input()), /черновике/);
  await rejects(T.publishTender(buyer, id), /уже/);
});

test('проверка условий тендера', async () => {
  await rejects(T.saveTender(buyer, null, input({ weight_price: 70 })), /100/);
  await rejects(T.saveTender(buyer, null, input({ items: [] })), /позицию/);
  await rejects(T.saveTender(buyer, null, input({ budget: NaN })), /бюджет/);
  await rejects(T.saveTender(buyer, null, input({ deadline: new Date('x') })), /срок/);
  await rejects(T.saveTender(a, null, input()), /закупщик/);
  const id = await T.saveTender(buyer, null, input({ deadline: new Date(Date.now() + 60_000) }));
  await rejects(T.publishTender(buyer, id), /5 минут/);
});

test('обоснование: не первое место, единственный участник, выше бюджета', async () => {
  let id = await published();
  await offer(a, id, 100);
  const worse = await offer(b, id, 200);
  await rejects(T.proposeWinner(buyer, worse, ''), /этапе оценки/);
  await expire(id);
  await rejects(T.proposeWinner(buyer2, worse, 'x'), /ведёт/);
  await rejects(T.proposeWinner(buyer, worse, ' '), /не первое/);
  await T.proposeWinner(buyer, worse, 'Нужен именно этот производитель');

  id = await published();
  const only = await offer(a, id, 100);
  await expire(id);
  await rejects(T.proposeWinner(buyer, only, ''), /единственное/);

  id = await published({ budget: 100 });
  const over = await offer(a, id, 100);
  await offer(b, id, 200);
  await expire(id);
  await rejects(T.proposeWinner(buyer, over, ''), /бюджета/);
});

test('отклонённое предложение выбывает из расчёта и не может победить', async () => {
  const id = await published();
  const x = await offer(a, id, 100);
  await offer(b, id, 200);
  await expire(id);
  await rejects(T.rejectBid(buyer, x, ''), /причину/);
  await T.rejectBid(buyer, x, 'Нет сертификата');
  const bids = await T.getBids(buyer, await get(buyer, id));
  assert.equal(bids[0].company_name, 'Компания b');
  assert.equal(bids[0].score!.price, 100);
  assert.equal(bids[1].score, undefined);
  await rejects(T.proposeWinner(buyer, x, 'всё равно'), /не может победить/);
});

test('утверждает только руководитель, возврат снимает выбор', async () => {
  const id = await published();
  const x = await offer(a, id, 100);
  await offer(b, id, 200);
  await expire(id);
  await rejects(T.decide(approver, id, true, ''), /не на утверждении/);
  await T.proposeWinner(buyer, x, '');
  await rejects(T.decide(buyer, id, true, ''), /руководитель/);
  await rejects(T.decide(approver, id, false, ''), /исправить/);
  await T.decide(approver, id, false, 'Уточните гарантию');
  const t = await get(buyer, id);
  assert.deepEqual([t.phase, t.winner_bid_id, t.return_note], ['evaluation', null, 'Уточните гарантию']);
  assert.equal((await get(a, id)).return_note, '', 'поставщик не видит внутренний комментарий');
  await T.proposeWinner(buyer, x, '');
  const both = await Promise.allSettled([T.decide(approver, id, true, ''), T.decide(approver, id, true, '')]);
  assert.equal(both.filter((r) => r.status === 'fulfilled').length, 1, 'двойное нажатие утверждает один раз');
});

test('отмена и несостоявшийся тендер', async () => {
  let id = await published();
  await rejects(T.closeTender(buyer, id, 'failed', 'x'), /этапе оценки/);
  await rejects(T.closeTender(buyer, id, 'cancelled', ''), /причину/);
  await T.closeTender(buyer, id, 'cancelled', 'Не нужно');
  await rejects(offer(a, id), /закрыт/);
  id = await published();
  await expire(id);
  await T.closeTender(buyer, id, 'failed', 'Нет предложений');
  await rejects(T.closeTender(buyer, id, 'cancelled', 'x'), /нельзя/);
});

test('вопросы анонимны, ответ виден всем', async () => {
  const id = await published();
  await T.askQuestion(a, id, 'Какая плотность?');
  const [q] = await T.getQuestions(buyer, id);
  assert.ok(!('company_id' in q) && !q.mine);
  await rejects(T.answerQuestion(buyer2, q.id, '80'), /ведёт/);
  await T.answerQuestion(buyer, q.id, '80 г/м²');
  await rejects(T.answerQuestion(buyer, q.id, 'ещё'), /уже ответили/);
  assert.equal((await T.getQuestions(b, id))[0].answer, '80 г/м²');
});

test('продление срока и досрочное завершение только в демо-режиме', async () => {
  const id = await published();
  const t = await get(buyer, id);
  await rejects(T.extendDeadline(buyer, id, new Date(t.deadline.getTime() - 1000)), /позже/);
  await T.extendDeadline(buyer, id, new Date(t.deadline.getTime() + 1000));
  process.env.DEMO_MODE = 'false';
  await rejects(T.closeEarlyDemo(buyer, id), /демо/);
  process.env.DEMO_MODE = 'true';
  await T.closeEarlyDemo(buyer, id);
  assert.equal((await get(buyer, id)).phase, 'evaluation');
});

test('вход, блокировка и подбор пароля', async () => {
  const token = await A.login(' BUYER2@t.kz ', password);
  assert.equal((await A.userByToken(token))!.id, buyer2.id);
  await A.setUserActive(admin, buyer2.id, false);
  assert.equal(await A.userByToken(token), undefined, 'блокировка завершает сеанс');
  await rejects(A.login('buyer2@t.kz', password), /не подходят/);
  await rejects(A.setUserActive(admin, admin.id, false), /самого себя/);
  await rejects(A.listUsers(buyer), /администратору/);
  for (let i = 0; i < 10; i++) await rejects(A.login('ghost@t.kz', 'x'), /не подходят/);
  await rejects(A.login('ghost@t.kz', 'x'), /Слишком много/);
});

test('регистрация: повтор почты и БИН, неверный БИН', async () => {
  const d = { company: 'X', bin: '999999999999', phone: '', full_name: 'X', email: 'x@t.kz', password };
  await rejects(A.registerSupplier({ ...d, bin: '123' }), /12 цифр/);
  await rejects(A.registerSupplier({ ...d, password: 'short' }), /8 символов/);
  await rejects(A.registerSupplier({ ...d, bin: '111111111110' }), /БИН/);
  await rejects(A.registerSupplier({ ...d, email: 'A@t.kz' }), /почта/);
});
