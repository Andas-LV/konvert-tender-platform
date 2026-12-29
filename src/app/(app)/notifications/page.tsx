import type { Metadata } from 'next';
import Link from 'next/link';
import { markRead } from '@/app/actions';
import { ActionForm } from '@/components/form';
import { listNotifications } from '@/lib/accounts';
import { dateTime } from '@/lib/format';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Уведомления' };

export default async function Notifications() {
  const list = await listNotifications(await requireUser());
  return (
    <main className="narrow">
      <div className="head"><h1>Уведомления</h1>{list.some((n) => !n.is_read) && <ActionForm action={markRead} submit="Отметить прочитанными" kind="secondary" />}</div>
      {list.length ? <div className="sheet"><ul className="notes">{list.map((n) => <li key={n.id} className={n.is_read ? '' : 'new'}><Link href={n.link}>{n.text}</Link><span className="muted">{dateTime(n.created_at)}</span></li>)}</ul></div>
        : <div className="sheet empty"><h2>Уведомлений нет</h2><p className="muted">Здесь появятся новости о тендерах, в которых вы участвуете.</p></div>}
    </main>
  );
}
