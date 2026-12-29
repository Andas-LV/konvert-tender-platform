import type { Metadata } from 'next';
import { reviewCompany } from '@/app/actions';
import { ActionForm } from '@/components/form';
import { More } from '@/components/ui';
import { listCompanies } from '@/lib/accounts';
import { COMPANY_STATUS, dateTime, offers } from '@/lib/format';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Поставщики' };

export default async function Suppliers() {
  const list = await listCompanies(await requireUser('admin'));
  return (
    <main className="narrow">
      <div className="head"><div><h1>Поставщики</h1><p className="muted">Подавать предложения могут только допущенные компании.</p></div></div>
      {list.map((c) => (
        <section className="sheet" key={c.id}>
          <div className="head" style={{ marginBottom: 0 }}><h2>{c.name}</h2><span className={`badge ${c.status}`}>{COMPANY_STATUS[c.status]}</span></div>
          <dl className="facts" style={{ marginBottom: 16 }}><dt>БИН или ИИН</dt><dd>{c.bin}</dd><dt>Контакт</dt><dd>{c.contact}, {c.email}{c.phone && `, ${c.phone}`}</dd><dt>Регистрация</dt><dd>{dateTime(c.created_at)}</dd><dt>Участие</dt><dd>{offers(c.bids)}</dd>
            {c.status_note && <><dt>Причина отказа</dt><dd>{c.status_note}</dd></>}</dl>
          {c.status !== 'approved' && <ActionForm action={reviewCompany.bind(null, c.id, 'approved')} submit="Допустить к тендерам" />}
          {c.status !== 'rejected' && <More title={c.status === 'approved' ? 'Отозвать допуск' : 'Отклонить'}><ActionForm action={reviewCompany.bind(null, c.id, 'rejected')} submit={c.status === 'approved' ? 'Отозвать допуск' : 'Отклонить'} kind="danger"><label>Причина, её увидит поставщик<textarea name="note" rows={2} required maxLength={1000} /></label></ActionForm></More>}
        </section>
      ))}
    </main>
  );
}
