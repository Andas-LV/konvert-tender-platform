import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge } from '@/components/ui';
import { dateTime, money, offers, PHASE, timeLeft, type Phase } from '@/lib/format';
import { requireUser } from '@/lib/session';
import { listTenders, type TenderListRow, type User } from '@/lib/tenders';

export const metadata: Metadata = { title: 'Тендеры' };

/** Что ждёт действия именно этого пользователя */
function isMine(user: User, t: TenderListRow) {
  if (user.role === 'buyer') return t.buyer_id === user.id && ['draft', 'evaluation'].includes(t.phase);
  if (user.role === 'approver') return t.phase === 'approval';
  if (user.role === 'supplier') return t.phase === 'published' && user.company_status === 'approved' && t.my_bid_status !== 'submitted';
  return false;
}
const MINE = { buyer: 'Нужно ваше решение', approver: 'Ждут утверждения', supplier: 'Можно подать предложение', admin: '' };
const BID = { submitted: 'Вы подали предложение', withdrawn: 'Вы отозвали предложение', rejected: 'Ваше предложение отклонено' };

function List({ user, list }: { user: User; list: TenderListRow[] }) {
  return (
    <ul className="tenders">
      {list.map((t) => (
        <li key={t.id}>
          <div><h3><Link href={`/tenders/${t.id}`}>{t.title}</Link></h3><span className="muted">№ {t.id}, {t.category.toLowerCase().replace('ит и', 'ИТ и').replace('гсм', 'ГСМ')}</span></div>
          <div className="side">
            {t.phase === 'published' ? <>Осталось: {timeLeft(t.deadline)}<br /><span className="muted">до {dateTime(t.deadline)}</span></>
              : t.phase === 'draft' ? <span className="muted">Не опубликован</span>
              : <span className="muted">{t.finished_at ? `Завершён ${dateTime(t.finished_at)}` : `Приём окончен ${dateTime(t.deadline)}`}</span>}
          </div>
          <div className="side">
            <Badge phase={t.phase} />
            <div className="muted">{user.role === 'supplier' ? t.my_bid_status && BID[t.my_bid_status]
              : t.phase === 'draft' ? money(t.budget!) : offers(t.bid_count)}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default async function Tenders({ searchParams }: { searchParams: Promise<{ q?: string | string[]; phase?: string | string[] }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = typeof sp.q === 'string' ? sp.q.trim() : '', phase = typeof sp.phase === 'string' ? sp.phase : '';
  const all = await listTenders(user);
  const found = all.filter((t) => (!phase || t.phase === phase) && `${t.id} ${t.title} ${t.category}`.toLowerCase().includes(q.toLowerCase()));
  const mine = found.filter((t) => isMine(user, t)), rest = found.filter((t) => !isMine(user, t));
  return (
    <main>
      <div className="head"><h1>Тендеры</h1>{user.role === 'buyer' && <Link className="btn primary" href="/tenders/new">Создать тендер</Link>}</div>
      {user.role === 'supplier' && user.company_status === 'pending' && <p className="notice">Администратор проверяет вашу компанию. После допуска вы сможете подавать предложения.</p>}
      {user.role === 'supplier' && user.company_status === 'rejected' && <p className="notice bad">Компания не допущена к тендерам. Причина указана в <Link href="/notifications">уведомлениях</Link>.</p>}
      <form className="filters">
        <input name="q" defaultValue={q} placeholder="Название, категория или номер" aria-label="Поиск" />
        <select name="phase" defaultValue={phase} aria-label="Этап"><option value="">Все этапы</option>
          {(Object.keys(PHASE) as Phase[]).filter((p) => p !== 'draft' || user.role === 'buyer').map((p) => <option key={p} value={p}>{PHASE[p]}</option>)}</select>
        <button className="btn secondary">Найти</button>
      </form>
      {mine.length > 0 && <><h2 className="list-title">{MINE[user.role]}</h2><List user={user} list={mine} /></>}
      {rest.length > 0 && <>{mine.length > 0 && <h2 className="list-title">Остальные</h2>}<List user={user} list={rest} /></>}
      {!found.length && <div className="sheet empty"><h2>{all.length ? 'Ничего не нашлось' : 'Тендеров пока нет'}</h2>
        <p className="muted">{all.length ? 'Измените запрос или выберите другой этап.' : user.role === 'buyer' ? 'Создайте первый: опишите, что нужно купить, и задайте срок приёма.' : 'Когда появится новый тендер, вы получите уведомление.'}</p>
        {all.length > 0 && <Link className="btn secondary" href="/tenders">Показать все</Link>}</div>}
    </main>
  );
}
