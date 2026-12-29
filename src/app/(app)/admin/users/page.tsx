import type { Metadata } from 'next';
import { createEmployee, setActive } from '@/app/actions';
import { ActionForm } from '@/components/form';
import { listUsers } from '@/lib/accounts';
import { ROLE } from '@/lib/format';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Пользователи' };

export default async function Users() {
  const me = await requireUser('admin');
  const list = await listUsers(me);
  return (
    <main>
      <div className="head"><h1>Пользователи</h1></div>
      <div className="layout">
        <div className="sheet"><table className="table stack">
          <thead><tr><th>Имя</th><th>Роль</th><th>Доступ</th></tr></thead>
          <tbody>{list.map((u) => <tr key={u.id}><td>{u.full_name}<br /><small>{u.email}</small></td><td data-label="Роль">{ROLE[u.role]}{u.company_name && <><br /><small>{u.company_name}</small></>}</td>
            <td data-label="Доступ">{u.id === me.id ? 'Это вы' : <ActionForm action={setActive.bind(null, u.id, !u.is_active)} submit={u.is_active ? 'Заблокировать' : 'Разблокировать'} kind={u.is_active ? 'danger' : 'secondary'} />}</td></tr>)}</tbody>
        </table></div>
        <aside className="sheet"><h2>Новый сотрудник</h2>
          <ActionForm action={createEmployee} submit="Добавить" reset>
            <label>Имя и фамилия<input name="full_name" required maxLength={200} /></label>
            <label>Почта<input name="email" type="email" required /></label>
            <label>Роль<select name="role"><option value="buyer">Закупщик</option><option value="approver">Руководитель закупок</option><option value="admin">Администратор</option></select></label>
            <label>Временный пароль<input name="password" required minLength={8} autoComplete="off" /></label>
          </ActionForm></aside>
      </div>
    </main>
  );
}
