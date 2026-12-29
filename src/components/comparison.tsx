import { proposeWinner, rejectBid } from '@/app/actions';
import { days, money, months, num } from '@/lib/format';
import type { Bid, FileRow, Item, Tender } from '@/lib/tenders';
import { ActionForm } from './form';
import { Files, More } from './ui';

export function Comparison({ t, items, bids, files, canChoose }: { t: Tender; items: Item[]; bids: Bid[]; files: Record<number, FileRow[]>; canChoose: boolean }) {
  const valid = bids.filter((b) => b.score).length;
  return (
    <section className="sheet">
      <h2>Сравнение предложений</h2>
      {bids.map((b) => {
        const s = b.score, over = b.total > t.budget!;
        const needReason = s && (s.rank > 1 || valid === 1 || over);
        const parts = s ? [s.price * t.weight_price, s.delivery * t.weight_delivery, s.warranty * t.weight_warranty].map((x) => x / 100) : [];
        return (
          <article key={b.id} className={`bid ${s ? '' : 'out'} ${b.id === t.winner_bid_id ? 'picked' : ''}`}>
            <div className="bid-main">
              <span className={`rank ${s?.rank === 1 ? 'first' : ''}`} title="Место по баллам">{s?.rank ?? '–'}</span>
              <div><h3>{b.company_name}</h3><small>БИН {b.company_bin}</small></div>
              <div><b>{money(b.total)}</b><small className={over ? 'warn' : ''}>{over ? 'выше' : 'ниже'} бюджета на{' '}{num(Math.abs(Math.round((b.total / t.budget! - 1) * 1000) / 10))}{'\u00a0%'}</small></div>
              <div>{days(b.delivery_days)}<small>поставка</small></div>
              <div>{months(b.warranty_months)}<small>гарантия</small></div>
              <div className="score">{s ? num(s.total) : ''}{s && <small>баллов</small>}</div>
            </div>
            {b.status === 'rejected' && <p style={{ marginTop: 10 }}>Отклонено: {b.rejection_reason}</p>}
            {s && <>
              <div className="bar" aria-hidden="true">{parts.map((p, i) => <i key={i} style={{ width: `${p}%` }} />)}</div>
              <div className="legend"><span>Цена {num(Math.round(parts[0] * 10) / 10)}</span><span>Срок {num(Math.round(parts[1] * 10) / 10)}</span><span>Гарантия {num(Math.round(parts[2] * 10) / 10)}</span></div>
            </>}
            <More title={canChoose && s ? 'Цены по позициям и решение' : 'Цены по позициям'}>
              <table className="table stack">
                <thead><tr><th>Позиция</th><th className="r">Количество</th><th className="r">Цена</th><th className="r">Сумма</th></tr></thead>
                <tbody>{items.map((i) => <tr key={i.id}><td>{i.name}</td><td data-label="Количество" className="r">{num(i.quantity)} {i.unit}</td><td data-label="Цена" className="r">{money(b.prices[i.id])}</td><td data-label="Сумма" className="r">{money(Math.round(b.prices[i.id] * i.quantity * 100) / 100)}</td></tr>)}</tbody>
              </table>
              {b.comment && <p className="pre" style={{ marginTop: 12 }}><span className="muted">Комментарий:</span> {b.comment}</p>}
              {files[b.id]?.length > 0 && <div style={{ marginTop: 12 }}><Files files={files[b.id]} /></div>}
              {canChoose && s && (
                <div className="actions">
                  <ActionForm action={proposeWinner.bind(null, b.id)} submit="Выбрать победителем">
                    <label>{needReason ? 'Обоснование' : 'Обоснование, если нужно'}<textarea name="reason" rows={3} required={!!needReason} maxLength={2000} />
                      {needReason && <small>Нужно, потому что {[s.rank > 1 && 'предложение не первое по баллам', valid === 1 && 'оно единственное', over && 'сумма выше бюджета'].filter(Boolean).join(', ')}.</small>}</label>
                  </ActionForm>
                  <ActionForm action={rejectBid.bind(null, b.id)} submit="Отклонить предложение" kind="danger">
                    <label>Причина отклонения<textarea name="reason" rows={3} required maxLength={2000} /><small>Её увидит поставщик. Баллы остальных пересчитаются.</small></label>
                  </ActionForm>
                </div>
              )}
            </More>
          </article>
        );
      })}
    </section>
  );
}
