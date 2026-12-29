/** Демо-данные. Заполняет только пустую базу, повторный запуск ничего не меняет. */
import { createEmployee, findUser, registerSupplier, reviewCompany } from '../src/lib/accounts.ts';
import { one, pool } from '../src/lib/db.ts';
import { hashPassword } from '../src/lib/password.ts';
import * as T from '../src/lib/tenders.ts';
import { DEMO_PASSWORD as password } from '../src/lib/demo.ts';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const at = (ms: number) => new Date(Math.round((Date.now() + ms) / 600_000) * 600_000);

if ((await one<{ n: number }>(pool, 'SELECT count(*)::int n FROM users'))!.n) {
  console.log('В базе уже есть данные, демо-данные не добавляются.');
} else {
  await pool.query(`INSERT INTO users (email, full_name, role, password_hash) VALUES ('admin@konvert.example','Алия Нурланова','admin',$1)`,
    [await hashPassword(password)]);
  const get = async (e: string) => (await findUser(`${e}@konvert.example`))!;
  const admin = await get('admin');
  await createEmployee(admin, { email: 'buyer@konvert.example', full_name: 'Тимур Касенов', password, role: 'buyer' });
  await createEmployee(admin, { email: 'approver@konvert.example', full_name: 'Елена Ким', password, role: 'approver' });

  const companies = [
    ['supplier1', 'ТОО «Алатау Снаб»', 'Данияр Омаров'], ['supplier2', 'ТОО «СкладТехника»', 'Марина Белова'],
    ['supplier3', 'ТОО «Жетысу Трейд»', 'Асель Жумабаева'], ['supplier4', 'ИП «Мерей»', 'Руслан Ахметов'],
    ['supplier5', 'ТОО «Новый Поставщик»', 'Ольга Лебедева'],
  ];
  for (const [i, [e, company, full_name]] of companies.entries()) {
    await registerSupplier({ company, full_name, password, email: `${e}@konvert.example`, bin: `00000000000${i + 1}`, phone: `+7 700 000 00 0${i + 1}` });
    if (i < 4) await reviewCompany(admin, (await get(e)).company_id!, 'approved', '');
  }
  const [buyer, approver, s1, s2, s3, s4] = await Promise.all(['buyer', 'approver', 'supplier1', 'supplier2', 'supplier3', 'supplier4'].map(get));

  type In = Partial<T.TenderInput> & Pick<T.TenderInput, 'title' | 'category' | 'description' | 'budget' | 'items'>;
  const create = async (d: In, publish = true) => {
    const id = await T.saveTender(buyer, null, { delivery_place: 'Алматы, склад на ул. Складской, 1', payment_terms: 'Оплата в течение 15 рабочих дней после приёмки',
      deadline: at(3 * DAY), weight_price: 60, weight_delivery: 25, weight_warranty: 15, ...d });
    if (publish) await T.publishTender(buyer, id);
    return id;
  };
  const bid = async (u: T.User, id: number, prices: number[], delivery_days: number, warranty_months: number, comment = '') => {
    const items = await T.getItems(id);
    return T.submitBid(u, id, { prices: Object.fromEntries(items.map((i, n) => [i.id, prices[n]])), delivery_days, warranty_months, comment });
  };
  /** Сдвигает историю тендера в прошлое, как будто приём закончился endAgo назад */
  const shift = async (id: number, endAgo: number, length = 5 * DAY) => {
    const start = new Date(Date.now() - endAgo - length), end = new Date(Date.now() - endAgo);
    await pool.query('UPDATE tenders SET deadline = $2, published_at = $3, created_at = $3 WHERE id = $1', [id, end, start]);
    await pool.query('UPDATE bids SET submitted_at = $2::timestamptz + (id % 4 + 1) * interval \'20 hours\' WHERE tender_id = $1', [id, start]);
    await pool.query(`UPDATE audit_log a SET created_at = $2::timestamptz + x.n * interval '20 hours'
      FROM (SELECT id, greatest(row_number() OVER (ORDER BY id) - 2, 0) n FROM audit_log WHERE tender_id = $1) x WHERE x.id = a.id`, [id, start]);
  };

  // 1. Завершён, победитель утверждён
  const uniform = await create({ title: 'Спецодежда для сотрудников склада', category: 'Прочее', budget: 2_400_000,
    description: 'Зимние комплекты для работы на открытой площадке. Размерный ряд передадим победителю.',
    items: [{ name: 'Куртка утеплённая со светоотражающими полосами', quantity: 60, unit: 'шт' }, { name: 'Ботинки с защитным подноском', quantity: 60, unit: 'пара' }] });
  const won = await bid(s1, uniform, [21_500, 14_800], 14, 6, 'Размеры подтвердим за два дня, замена брака за наш счёт.');
  await bid(s3, uniform, [23_900, 15_200], 10, 6);
  await bid(s4, uniform, [22_400, 16_900], 25, 3);
  await shift(uniform, 9 * DAY);
  await T.proposeWinner(buyer, won, 'Лучшая цена и полный размерный ряд.');
  await T.decide(approver, uniform, true, '');
  await pool.query(`UPDATE tenders SET finished_at = now() - interval '7 days' WHERE id = $1`, [uniform]);
  await pool.query(`UPDATE audit_log SET created_at = now() - interval '7 days' WHERE tender_id = $1 AND action LIKE 'Победитель%'`, [uniform]);

  // 2. Ждёт решения руководителя: выбран не самый дешёвый
  const tsd = await create({ title: 'Терминалы сбора данных для склада', category: 'ИТ и связь', budget: 9_000_000,
    weight_price: 50, weight_delivery: 20, weight_warranty: 30,
    description: 'Терминалы со сканером 2D-кодов, защитой IP65 и сменной батареей. Нужны для приёмки и отбора заказов.',
    items: [{ name: 'Терминал сбора данных, 2D-сканер, IP65', quantity: 30, unit: 'шт' }, { name: 'Зарядная станция на 5 мест', quantity: 6, unit: 'шт' }] });
  const tsdWinner = await bid(s2, tsd, [248_000, 96_000], 20, 36, 'Подменный фонд на время ремонта.');
  await bid(s1, tsd, [231_000, 88_000], 45, 12);
  await bid(s4, tsd, [264_000, 90_000], 30, 24);
  await shift(tsd, 1 * DAY);
  await T.proposeWinner(buyer, tsdWinner, 'Гарантия 36 месяцев и подменный фонд снижают риск простоя склада.');

  // 3. Приём закончен, нужно оценить
  const racks = await create({ title: 'Паллетные стеллажи с монтажом', category: 'Складское оборудование', budget: 18_000_000,
    description: 'Фронтальные стеллажи на 480 паллетомест, 4 яруса, нагрузка на ярус от 2 000 кг. Монтаж без остановки работы склада.',
    items: [{ name: 'Секция стеллажа фронтального, 4 яруса', quantity: 60, unit: 'шт' }, { name: 'Защита стойки от удара', quantity: 120, unit: 'шт' }, { name: 'Монтаж и сдача', quantity: 1, unit: 'услуга' }] });
  await bid(s2, racks, [214_000, 9_500, 1_900_000], 30, 60, 'Монтаж ночными сменами. Паспорт и расчёт нагрузок в комплекте.');
  await bid(s1, racks, [198_000, 11_000, 2_300_000], 50, 24);
  await bid(s3, racks, [226_000, 8_900, 1_750_000], 21, 36);
  await bid(s4, racks, [281_000, 12_000, 2_600_000], 60, 12, 'Возможна поставка частями.');
  await shift(racks, 3 * HOUR);

  // 4–5. Идёт приём
  const film = await create({ title: 'Стрейч-плёнка и поддоны на квартал', category: 'Упаковка и расходные материалы', budget: 6_500_000, deadline: at(3 * DAY),
    description: 'Поставка партиями раз в две недели по графику. Первая партия нужна в течение пяти дней после подписания договора.',
    items: [{ name: 'Стрейч-плёнка 500 мм, 20 мкм, рулон 2 кг', quantity: 1800, unit: 'рулон' }, { name: 'Поддон деревянный 1200×800, первый сорт', quantity: 700, unit: 'шт' }] });
  await bid(s1, film, [1_650, 4_200], 5, 0);
  await T.askQuestion(s3, film, 'Можно ли поставить плёнку 23 мкм по цене 20 мкм?');
  await T.askQuestion(s1, film, 'Разгрузка вашими силами или нашими?');
  const q = (await one<{ id: number }>(pool, 'SELECT min(id) id FROM questions'))!;
  await T.answerQuestion(buyer, q.id, 'Да, более плотная плёнка подходит. Количество рулонов и вес должны остаться прежними.');

  await create({ title: 'Техническое обслуживание погрузчиков на год', category: 'Ремонт и обслуживание', budget: 5_200_000, deadline: at(20 * HOUR),
    weight_price: 50, weight_delivery: 40, weight_warranty: 10,
    description: 'Плановое обслуживание 12 электропогрузчиков раз в квартал и срочные выезды. В сроке укажите, через сколько дней готовы начать.',
    items: [{ name: 'Плановое обслуживание погрузчика', quantity: 48, unit: 'выезд' }, { name: 'Срочный выезд механика', quantity: 20, unit: 'выезд' }] });

  // 6. Отменён, 7. Черновик
  const water = await create({ title: 'Питьевая вода для офиса и склада', category: 'Услуги', budget: 900_000,
    description: 'Доставка бутилированной воды два раза в неделю.', items: [{ name: 'Вода 18,9 л', quantity: 1200, unit: 'бутыль' }] });
  await T.closeTender(buyer, water, 'cancelled', 'Вода включена в договор с арендодателем.');
  await create({ title: 'Уборка складских помещений', category: 'Услуги', budget: 3_600_000, deadline: at(10 * DAY),
    description: 'Ежедневная уборка 4 000 м² и генеральная уборка раз в месяц.', items: [{ name: 'Комплексная уборка, 4 000 м²', quantity: 12, unit: 'месяц' }] }, false);

  await pool.query(`UPDATE notifications SET is_read = true WHERE text LIKE 'Новый тендер%' OR link LIKE $1`, [`/tenders/${uniform}`]);
  console.log('Демо-данные добавлены.');
}
await pool.end();
