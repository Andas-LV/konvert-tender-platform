import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/form';
import { dateTime, days, money, months, num } from '@/lib/format';
import { requireUser } from '@/lib/session';
import { getBids, getItems, getTender } from '@/lib/tenders';

export const metadata: Metadata = { title: 'Протокол' };

export default async function Protocol({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser('buyer', 'approver', 'admin');
  const t = await getTender(user, Number((await params).id));
  if (!t || t.phase !== 'awarded') notFound();
  const [bids, items] = await Promise.all([getBids(user, t), getItems(t.id)]);
  const w = bids.find((b) => b.id === t.winner_bid_id)!;
  return (
    <main className="narrow">
      <p className="no-print" style={{ marginBottom: 16 }}><Link href={`/tenders/${t.id}`}>Вернуться к тендеру</Link></p>
      <div className="sheet">
        <h1>Протокол выбора победителя</h1>
        <dl className="facts" style={{ marginBottom: 28 }}>
          <dt>Тендер</dt><dd>№ {t.id}, {t.title}</dd>
          <dt>Опубликован</dt><dd>{dateTime(t.published_at!)}</dd>
          <dt>Приём окончен</dt><dd>{dateTime(t.deadline)}</dd>
          <dt>Критерии</dt><dd>цена {t.weight_price} %, срок {t.weight_delivery} %, гарантия {t.weight_warranty} %</dd>
          <dt>Плановый бюджет</dt><dd>{money(t.budget!)}</dd>
        </dl>
        <h2>Участники</h2>
        <table className="table stack" style={{ marginBottom: 28 }}>
          <thead><tr><th>Компания</th><th className="r">Сумма</th><th className="r">Срок</th><th className="r">Гарантия</th><th className="r">Баллы</th></tr></thead>
          <tbody>{bids.map((b) => <tr key={b.id}><td>{b.company_name}<br /><small>БИН {b.company_bin}{b.rejection_reason && `. Отклонено: ${b.rejection_reason}`}</small></td><td data-label="Сумма" className="r">{money(b.total)}</td><td data-label="Срок" className="r">{days(b.delivery_days)}</td><td data-label="Гарантия" className="r">{months(b.warranty_months)}</td><td data-label="Баллы" className="r">{b.score ? num(b.score.total) : '–'}</td></tr>)}</tbody>
        </table>
        <h2>Решение</h2>
        <p style={{ margin: '12px 0' }}>Победитель: <b>{w.company_name}</b>, сумма <b>{money(w.total)}</b>.{t.award_reason && ` Обоснование: ${t.award_reason}`}</p>
        <table className="table stack">
          <thead><tr><th>Позиция</th><th className="r">Количество</th><th className="r">Цена</th></tr></thead>
          <tbody>{items.map((i) => <tr key={i.id}><td>{i.name}</td><td data-label="Количество" className="r">{num(i.quantity)} {i.unit}</td><td data-label="Цена" className="r">{money(w.prices[i.id])}</td></tr>)}</tbody>
        </table>
        <dl className="facts" style={{ marginTop: 28 }}><dt>Предложил</dt><dd>{t.buyer_name}</dd><dt>Утвердил</dt><dd>{t.approver_name}, {dateTime(t.finished_at!)}</dd></dl>
      </div>
      <PrintButton />
    </main>
  );
}
