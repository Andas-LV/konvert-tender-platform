export const TZ = 'Asia/Almaty';

export type Role = 'admin' | 'buyer' | 'approver' | 'supplier';
export type Phase = 'draft' | 'published' | 'evaluation' | 'approval' | 'awarded' | 'failed' | 'cancelled';

export const ROLE: Record<Role, string> = {
  admin: 'Администратор', buyer: 'Закупщик', approver: 'Руководитель закупок', supplier: 'Поставщик',
};
export const PHASE: Record<Phase, string> = {
  draft: 'Черновик', published: 'Приём предложений', evaluation: 'Оценка', approval: 'На утверждении',
  awarded: 'Победитель выбран', failed: 'Не состоялся', cancelled: 'Отменён',
};
export const COMPANY_STATUS = { pending: 'На проверке', approved: 'Допущен', rejected: 'Отклонён' } as const;
export const CATEGORIES = ['Складское оборудование', 'Транспорт и ГСМ', 'Упаковка и расходные материалы',
  'ИТ и связь', 'Ремонт и обслуживание', 'Услуги', 'Прочее'];

const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
export const num = (n: number) => nf.format(n);
const cents = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (n: number) => `${(Number.isInteger(n) ? nf : cents).format(n)}\u00a0₸`;

const df = new Intl.DateTimeFormat('ru-RU', {
  timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
});
export const dateTime = (d: Date) => df.format(d);

/** Дата для поля datetime-local во времени Казахстана */
export const toLocalInput = (d: Date) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' }).format(d).replace(' ', 'T');
/** В Казахстане с 2024 года единое время UTC+5 */
export const fromLocalInput = (s: string) => new Date(`${s}:00+05:00`);

export function plural(n: number, forms: [string, string, string]) {
  const a = n % 10, b = n % 100;
  const form = a === 1 && b !== 11 ? forms[0] : a >= 2 && a <= 4 && (b < 12 || b > 14) ? forms[1] : forms[2];
  return `${num(n)} ${form}`;
}
export const days = (n: number) => plural(n, ['день', 'дня', 'дней']);
export const months = (n: number) => plural(n, ['месяц', 'месяца', 'месяцев']);
export const offers = (n: number) => plural(n, ['предложение', 'предложения', 'предложений']);

export function timeLeft(deadline: Date, now = new Date()) {
  const min = Math.floor((deadline.getTime() - now.getTime()) / 60000);
  if (min < 1) return 'меньше минуты';
  if (min < 60) return plural(min, ['минута', 'минуты', 'минут']);
  if (min < 48 * 60) return plural(Math.floor(min / 60), ['час', 'часа', 'часов']);
  return days(Math.floor(min / 1440));
}
