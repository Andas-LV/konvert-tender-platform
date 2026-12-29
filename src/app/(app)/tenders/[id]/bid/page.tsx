import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { BidForm } from '@/components/bid-form';
import { dateTime } from '@/lib/format';
import { requireUser } from '@/lib/session';
import { getFiles, getItems, getMyBid, getTender } from '@/lib/tenders';

export const metadata: Metadata = { title: 'Предложение' };

export default async function BidPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser('supplier');
  const t = await getTender(user, Number((await params).id));
  if (!t) notFound();
  if (t.phase !== 'published' || user.company_status !== 'approved') redirect(`/tenders/${t.id}`);
  const bid = await getMyBid(user, t.id);
  const files = bid ? await getFiles(user, t, bid.id) : [];
  return (
    <main className="narrow">
      <div className="head"><div><h1>Предложение: {t.title}</h1>
        <p className="muted">До {dateTime(t.deadline)} его можно изменить или отозвать. До этого момента цены не увидит никто, включая закупщика.</p></div></div>
      <div className="sheet"><BidForm tenderId={t.id} items={await getItems(t.id)} bid={bid} hasFiles={files.length > 0} /></div>
      <Link href={`/tenders/${t.id}`}>Вернуться к тендеру</Link>
    </main>
  );
}
