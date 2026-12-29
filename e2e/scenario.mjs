/** Полный сценарий в браузере на демо-данных. Снимает скриншоты в /e2e/out. Запуск описан в README. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000', PASSWORD = 'Konvert-2026', run = Date.now().toString().slice(-8);
mkdirSync('out', { recursive: true });
const browser = await chromium.launch();
const problems = [];
const shot = async (p, name, fullPage = false) => { await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: `out/${name}.png`, fullPage }); };
const noOverflow = async (p, name) => { const x = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (x > 0) problems.push(`${name}: ширина больше экрана на ${x}px`); };

async function open(email, mobile = false) {
  const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1360, height: 850 }, deviceScaleFactor: 1.5, locale: 'ru-RU', timezoneId: 'Asia/Almaty' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6_000);
  p.on('pageerror', (e) => problems.push(`${email}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) problems.push(`${email}: ${m.text()}`); });
  p.on('response', (r) => { if (r.status() >= 500) problems.push(`${r.status()} ${r.url()}`); });
  if (email) {
    await p.goto(`${BASE}/login`);
    await p.fill('[name=email]', email.includes('@') ? email : `${email}@konvert.example`);
    await p.fill('[name=password]', PASSWORD);
    await p.click('text="Войти"');
    await p.waitForURL('**/tenders');
  }
  return p;
}
const sees = (p, text) => p.getByText(text).first().waitFor();
const btn = (p, name) => p.getByRole('button', { name, exact: true });

const guest = await open('');
await guest.goto(`${BASE}/tenders`);
await guest.waitForURL('**/login');
await shot(guest, '01-login');
await guest.fill('[name=email]', 'buyer@konvert.example'); await guest.fill('[name=password]', 'wrong');
await guest.click('text="Войти"'); await sees(guest, 'Почта или пароль не подходят.');
assert.equal(await guest.inputValue('[name=email]'), 'buyer@konvert.example', 'почта сохраняется после ошибки');

const [admin, buyer, approver, s1] = await Promise.all(['admin', 'buyer', 'approver', 'supplier1'].map((x) => open(x)));

// регистрация и допуск нового поставщика (с телефона)
const fresh = await open('', true);
await fresh.goto(`${BASE}/register`);
for (const [k, v] of Object.entries({ company: `ТОО «Тележки и Ко»`, bin: `9999${run}`, phone: '+7 700 000 00 99', full_name: 'Арман Сериков', email: `new${run}@konvert.example`, password: PASSWORD })) await fresh.fill(`[name=${k}]`, v);
await fresh.click('text="Зарегистрировать компанию"');
await fresh.waitForURL('**/tenders'); await sees(fresh, 'Администратор проверяет вашу компанию');
await admin.goto(`${BASE}/admin/suppliers`);
await shot(admin, '02-suppliers');
await admin.locator('section', { hasText: `9999${run}` }).getByRole('button', { name: 'Допустить к тендерам' }).click();
await admin.locator('section', { hasText: `9999${run}` }).getByText('Допущен', { exact: true }).waitFor();

// закупщик создаёт тендер
await shot(buyer, '03-buyer-list'); await noOverflow(buyer, 'список');
await buyer.click('text="Создать тендер"');
const title = 'Гидравлические тележки для склада';
await buyer.fill('[name=title]', title);
await buyer.fill('textarea[name=description]', 'Гидравлические тележки для работы с европоддонами.\nНужен паспорт изделия на русском языке.');
await buyer.fill('[name=item_name]', 'Тележка гидравлическая, 2 500 кг'); await buyer.fill('[name=item_qty]', '10');
await buyer.click('text="Добавить позицию"');
await buyer.locator('[name=item_name]').nth(1).fill('Комплект запасных колёс'); await buyer.locator('[name=item_qty]').nth(1).fill('10');
await buyer.fill('[name=delivery_place]', 'Алматы, склад на ул. Складской, 1'); await buyer.fill('[name=budget]', '2 000 000');
await buyer.setInputFiles('[name=files]', { name: 'Техническое задание.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 demo') });
await shot(buyer, '04-tender-form', true);
await buyer.fill('[name=weight_price]', '70');
await sees(buyer, 'Сумма весов: 110 %');
await buyer.click('text="Сохранить черновик"'); await sees(buyer, 'Веса критериев в сумме должны давать 100 %.');
assert.equal(await buyer.inputValue('[name=title]'), title, 'форма не очищается после ошибки');
await buyer.fill('[name=weight_price]', '60');
await buyer.click('text="Сохранить черновик"');
await buyer.waitForURL(/tenders\/\d+$/);
const url = buyer.url(), id = url.split('/').pop();
await s1.goto(url); await sees(s1, 'Страница не найдена');
await btn(buyer, 'Опубликовать').click(); await sees(buyer, 'Предложений пока нет');

// вопрос и ответ
await s1.goto(url); await s1.fill('[name=question]', 'Подойдут тележки с резиновыми колёсами?'); await btn(s1, 'Задать вопрос').click(); await sees(s1, 'Вопрос отправлен.');
await buyer.reload(); await buyer.fill('[name=answer]', 'Нет, нужны полиуретановые: пол с покрытием.'); await btn(buyer, 'Ответить всем').click(); await sees(buyer, 'полиуретановые');

// предложения
async function bid(p, price, daysN, warranty, name) {
  await p.goto(`${url}/bid`);
  const inputs = p.locator('[name^=price_]');
  await inputs.nth(0).fill(price); await inputs.nth(1).fill('12 500,50');
  await p.fill('[name=delivery_days]', daysN); await p.fill('[name=warranty_months]', warranty);
  await p.setInputFiles('[name=files]', { name: 'Паспорт изделия.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 demo') });
  if (!name) {
    await p.setInputFiles('[name=files]', { name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(6_000_000) });
    await btn(p, 'Запечатать и подать').click(); await sees(p, 'Файлы вместе больше 4 МБ');
    await p.setInputFiles('[name=files]', []);
  }
  if (name) { await noOverflow(p, name); await shot(p, name, true); }
  await btn(p, 'Запечатать и подать').click();
  await p.waitForURL(url); await sees(p, 'Запечатано');
}
await bid(fresh, '140 000', '7', '12', '05-bid-mobile');
await shot(fresh, '06-sealed-mobile'); await noOverflow(fresh, 'карточка на телефоне');
await bid(s1, '125 000', '20', '12');
await shot(s1, '07-supplier-sealed');
await buyer.reload(); await sees(buyer, 'Получено: 2 предложения');
const html = await buyer.content();
assert.ok(!html.includes('Тележки и Ко') && !/1.375.005/.test(html), 'до вскрытия имён и цен нет даже в коде страницы');
await shot(buyer, '08-sealed');

// вскрытие и выбор
await buyer.click('text="Завершить приём сейчас (демо)"'); await btn(buyer, 'Завершить приём').click(); await sees(buyer, 'Сравнение предложений');
await fresh.goto(`${url}/bid`); await fresh.waitForURL(url); await sees(fresh, 'Приём окончен');
const second = buyer.locator('.bid').nth(1);
await second.locator('summary').click();
assert.ok(await second.locator('[name=reason]').first().getAttribute('required') !== null, 'для второго места обоснование обязательно');
const first = buyer.locator('.bid').first();
await first.locator('summary').click(); await btn(first, 'Выбрать победителем').click(); await sees(buyer, 'Решение принимает руководитель закупок.');
await approver.goto(url); await approver.click('text="Вернуть на оценку"'); await approver.fill('[name=note]', 'Уточните срок поставки у победителя.'); await btn(approver, 'Вернуть закупщику').click(); await sees(approver, 'Закупщик сравнивает предложения.');
await buyer.reload(); await sees(buyer, 'Руководитель вернул тендер на оценку');
await first.locator('summary').click(); await btn(first, 'Выбрать победителем').click(); await sees(buyer, 'Решение принимает');
await approver.reload(); await btn(approver, 'Утвердить победителя').click(); await sees(approver, 'Экономия к бюджету');
await approver.click('text="Открыть протокол"'); await sees(approver, 'Протокол выбора победителя'); await shot(approver, '11-protocol', true);
await Promise.all([fresh, s1].map((p) => p.goto(url)));
const texts = await Promise.all([fresh, s1].map((p) => p.textContent('main')));
assert.equal(texts.filter((x) => x.includes('Ваша компания победила')).length, 1);
assert.equal(texts.filter((x) => x.includes('Победитель:')).length, 1);
await shot(texts[0].includes('победила') ? fresh : s1, '12-winner');

// экраны демо-данных и доступ
await buyer.goto(`${BASE}/tenders`); await buyer.click('text="Паллетные стеллажи с монтажом"'); await sees(buyer, 'Сравнение предложений'); await shot(buyer, '09-comparison'); await noOverflow(buyer, 'сравнение');
await approver.goto(`${BASE}/tenders`); await approver.click('text="Терминалы сбора данных для склада"'); await sees(approver, 'Утвердить победителя'); await shot(approver, '10-approval');
await admin.goto(`${BASE}/admin/users`); await shot(admin, '13-users');
for (const path of ['/admin/users', '/tenders/new', `/tenders/${id}/protocol`]) { await s1.goto(BASE + path); await s1.waitForURL('**/tenders'); }
for (const path of ['/tenders/999999', '/tenders/abc', '/files/999999']) assert.equal((await s1.request.get(BASE + path)).status(), 404, path);
assert.equal((await guest.request.get(`${BASE}/files/1`)).status(), 404, 'файл без входа');
await s1.goto(`${BASE}/bids`); await shot(s1, '14-my-bids');

// все экраны на телефоне
const mob = { buyer: ['/tenders', '/tenders/new', '/tenders/3', `/tenders/${id}`, `/tenders/${id}/protocol`, '/notifications'], supplier1: ['/tenders', '/bids', '/tenders/4'], admin: ['/admin/users', '/admin/suppliers'] };
await Promise.all(Object.entries(mob).map(async ([u, paths]) => { const p = await open(u, true); for (const x of paths) { await p.goto(BASE + x); await noOverflow(p, `${u} ${x}`); if (x === '/tenders/3') await shot(p, '15-comparison-mobile', true); if (u === 'admin' && x === '/admin/users') await shot(p, '16-users-mobile'); } }));

await browser.close();
if (problems.length) { console.error('Проблемы:\n' + [...new Set(problems)].join('\n')); process.exit(1); }
console.log('Сценарий пройден.');
