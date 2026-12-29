import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { login } from '@/app/actions';
import { ActionForm, DemoLogin } from '@/components/form';
import { Envelope } from '@/components/ui';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '@/lib/demo';
import { currentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Вход' };

export default async function Login() {
  if (await currentUser()) redirect('/tenders');
  return (
    <div className="gate">
      <div className="pitch">
        <span className="brand"><Envelope size={34} />Конверт</span>
        <div>
          <h1>Цены закрыты до конца приёма</h1>
          <p>Компания объявляет тендер, поставщики подают запечатанные предложения. Они открываются одновременно, когда срок истёк.</p>
        </div>
        <div className="pile"><Envelope size={150} /><Envelope size={150} /><Envelope size={150} /></div>
      </div>
      <main className="panel">
        <h2>Вход</h2>
        <ActionForm action={login} submit="Войти">
          <label>Почта<input name="email" type="email" autoComplete="username" required /></label>
          <label>Пароль<input name="password" type="password" autoComplete="current-password" required /></label>
        </ActionForm>
        <p>Вы поставщик и ещё не работали с нами? <Link href="/register">Зарегистрируйте компанию</Link></p>
        {process.env.DEMO_MODE === 'true' && <DemoLogin accounts={DEMO_ACCOUNTS} password={DEMO_PASSWORD} />}
      </main>
    </div>
  );
}
