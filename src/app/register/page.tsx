import type { Metadata } from 'next';
import Link from 'next/link';
import { register } from '@/app/actions';
import { ActionForm } from '@/components/form';

export const metadata: Metadata = { title: 'Регистрация поставщика' };

export default function Register() {
  return (
    <main className="narrow">
      <div className="head"><div><h1>Регистрация поставщика</h1><p className="muted">После регистрации администратор проверит компанию. Тендеры видны сразу, подавать предложения можно после допуска.</p></div></div>
      <div className="sheet">
        <ActionForm action={register} submit="Зарегистрировать компанию">
          <label>Название компании<input name="company" required maxLength={200} autoComplete="organization" /></label>
          <div className="cols">
            <label>БИН или ИИН<input name="bin" required inputMode="numeric" pattern="[0-9]{12}" title="12 цифр" maxLength={12} /></label>
            <label>Телефон<input name="phone" type="tel" maxLength={30} autoComplete="tel" /></label>
          </div>
          <label>Контактное лицо<input name="full_name" required maxLength={200} autoComplete="name" /></label>
          <div className="cols">
            <label>Почта<input name="email" type="email" required autoComplete="username" /></label>
            <label>Пароль<input name="password" type="password" required minLength={8} autoComplete="new-password" /><small>Не короче 8 символов</small></label>
          </div>
        </ActionForm>
      </div>
      <p>Уже зарегистрированы? <Link href="/login">Войдите</Link></p>
    </main>
  );
}
