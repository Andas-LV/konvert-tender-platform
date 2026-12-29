import Link from 'next/link';
import type { ReactNode } from 'react';
import { logout } from '@/app/actions';
import { Envelope } from '@/components/ui';
import { countUnread } from '@/lib/accounts';
import { ROLE } from '@/lib/format';
import { requireUser } from '@/lib/session';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const unread = await countUnread(user);
  return (
    <>
      <header className="top"><div className="in">
        <Link className="brand" href="/tenders"><Envelope size={30} />Конверт</Link>
        <nav aria-label="Основное меню">
          <Link href="/tenders">Тендеры</Link>
          {user.role === 'supplier' && <Link href="/bids">Мои предложения</Link>}
          {user.role === 'admin' && <><Link href="/admin/suppliers">Поставщики</Link><Link href="/admin/users">Пользователи</Link></>}
        </nav>
        <div className="who">
          <Link href="/notifications">Уведомления{unread > 0 && <span className="count">{unread}</span>}</Link>
          <div className="name">{user.full_name}<span>{user.company_name ?? ROLE[user.role]}</span></div>
          <form action={logout}><button>Выйти</button></form>
        </div>
      </div></header>
      {children}
    </>
  );
}
