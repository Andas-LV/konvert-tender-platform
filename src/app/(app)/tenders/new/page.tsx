import type { Metadata } from 'next';
import { TenderForm } from '@/components/tender-form';
import { CATEGORIES, toLocalInput } from '@/lib/format';
import { requireUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Новый тендер' };

export default async function NewTender() {
  await requireUser('buyer');
  const deadline = new Date(Date.now() + 7 * 86_400_000);
  return (
    <main className="narrow">
      <div className="head"><div><h1>Новый тендер</h1><p className="muted">Сначала сохранится черновик. Поставщики увидят тендер только после публикации.</p></div></div>
      <div className="sheet"><TenderForm id={null} initial={{ title: '', category: CATEGORIES[0], description: '', delivery_place: '', payment_terms: 'Оплата в течение 15 рабочих дней после приёмки',
        budget: '', deadline: `${toLocalInput(deadline).slice(0, 10)}T18:00`, weights: [60, 25, 15], items: [{ name: '', quantity: '', unit: 'шт' }] }} /></div>
    </main>
  );
}
