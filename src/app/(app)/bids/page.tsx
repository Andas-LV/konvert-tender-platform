import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge } from '@/components/ui';
import { dateTime, money } from '@/lib/format';
import { requireUser } from '@/lib/session';
import { listMyBids, type MyBidRow } from '@/lib/tenders';

export const metadata: Metadata = { title: 'Мои предложения' };
const result = (b: MyBidRow) => b.status === 'withdrawn' ? 'Отозвано' : b.won ? 'Победа' : b.phase === 'cancelled' || b.phase === 'failed' ? 'Без победителя'
  : b.status === 'rejected' ? 'Отклонено' : b.phase === 'awarded' ? 'Выбран другой участник' : 'Участвует';

export default async function MyBids() {
  const list = await listMyBids(await requireUser('supplier'));
  return (
    <main>
      <div className="head"><h1>Мои предложения</h1></div>
      {list.length ? <div className="sheet"><table className="table stack">
        <thead><tr><th>Тендер</th><th className="r">Сумма</th><th>Подано</th><th>Этап</th><th>Результат</th></tr></thead>
        <tbody>{list.map((b) => <tr key={b.id}><td><Link href={`/tenders/${b.tender_id}`}>{b.title}</Link></td><td data-label="Сумма" className="r">{money(b.total)}</td><td data-label="Подано">{dateTime(b.submitted_at)}</td><td data-label="Этап"><Badge phase={b.phase} /></td><td data-label="Результат">{b.won ? <b>{result(b)}</b> : result(b)}</td></tr>)}</tbody>
      </table></div> : <div className="sheet empty"><h2>Вы ещё не подавали предложений</h2><p className="muted">Выберите тендер, в котором идёт приём.</p><Link className="btn primary" href="/tenders?phase=published">Посмотреть тендеры</Link></div>}
    </main>
  );
}
