'use client';

import { useRouter } from 'next/navigation';
import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from 'react';
import type { State } from '@/app/actions';

type Props = {
  action: (state: State, form: FormData) => Promise<State>;
  submit: string; children?: ReactNode; kind?: 'primary' | 'secondary' | 'danger'; className?: string; reset?: boolean;
};

/** Отправляет форму вручную: при ошибке введённые значения остаются на месте */
export function ActionForm({ action, submit, children, kind = 'primary', className = 'form', reset }: Props) {
  const [state, dispatch, pending] = useActionState(action, {});
  const [tooBig, setTooBig] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok && reset) ref.current?.reset(); }, [state, reset]);
  return (
    <form ref={ref} className={className} action={dispatch} onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      const size = data.getAll('files').reduce((s, f) => s + (f instanceof File ? f.size : 0), 0);
      setTooBig(size > 4 * 1024 * 1024);
      if (size <= 4 * 1024 * 1024) startTransition(() => dispatch(data));
    }}>
      {children}
      {(tooBig || state.error) && <p className="msg error" role="alert">{tooBig ? 'Файлы вместе больше 4 МБ. Уберите лишние или сожмите их.' : state.error}</p>}
      {state.ok && <p className="msg ok" role="status">{state.ok}</p>}
      <button className={`btn ${kind}`} disabled={pending}>{pending ? 'Подождите…' : submit}</button>
    </form>
  );
}

/** Обновляет страницу, когда наступает срок: конверты вскрываются без ручной перезагрузки */
export function RefreshAt({ time }: { time: number }) {
  const router = useRouter();
  useEffect(() => {
    const wait = time - Date.now() + 1000;
    if (wait <= 0 || wait > 2 ** 31 - 1) return;
    const t = setTimeout(() => router.refresh(), wait);
    return () => clearTimeout(t);
  }, [time, router]);
  return null;
}

export function PrintButton() {
  return <button className="btn primary no-print" onClick={() => window.print()}>Распечатать</button>;
}

export function DemoLogin({ accounts, password }: { accounts: { email: string; label: string; hint: string }[]; password: string }) {
  return (
    <section className="demo">
      <h2>Тестовые учётные записи</h2>
      <p className="muted">Нажмите на роль, чтобы подставить почту и пароль. Пароль у всех один: <b>{password}</b></p>
      <ul>
        {accounts.map((a) => (
          <li key={a.email}>
            <button type="button" onClick={() => {
              for (const [n, v] of [['email', a.email], ['password', password]] as const)
                (document.querySelector(`form input[name=${n}]`) as HTMLInputElement).value = v;
              (document.querySelector('form button.primary') as HTMLButtonElement).focus();
            }}>
              <b>{a.label}</b><span>{a.hint}</span><span className="mail">{a.email}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
