import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { TenderForm } from '@/components/tender-form';
import { Files } from '@/components/ui';
import { toLocalInput } from '@/lib/format';
import { requireUser } from '@/lib/session';
import { getFiles, getItems, getTender } from '@/lib/tenders';

export const metadata: Metadata = { title: 'Черновик тендера' };
const ru = (n: number) => String(n).replace('.', ',');

export default async function EditTender({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser('buyer');
  const t = await getTender(user, Number((await params).id));
  if (!t) notFound();
  if (t.phase !== 'draft') redirect(`/tenders/${t.id}`);
  const files = await getFiles(user, t, null);
  return (
    <main className="narrow">
      <div className="head"><h1>Черновик тендера № {t.id}</h1></div>
      <div className="sheet">
        {files.length > 0 && <div style={{ marginBottom: 24 }}><h3>Уже загружены</h3><Files files={files} /></div>}
        <TenderForm id={t.id} initial={{ ...t, budget: ru(t.budget!), deadline: toLocalInput(t.deadline), weights: [t.weight_price, t.weight_delivery, t.weight_warranty],
          items: (await getItems(t.id)).map((i) => ({ name: i.name, quantity: ru(i.quantity), unit: i.unit })) }} />
      </div>
    </main>
  );
}
