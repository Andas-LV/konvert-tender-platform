'use client';

import { useState } from 'react';
import { submitBid } from '@/app/actions';
import { money, num } from '@/lib/format';
import type { Bid, Item } from '@/lib/tenders';
import { ActionForm } from './form';

const parse = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.')) || 0;

export function BidForm({ tenderId, items, bid, hasFiles }: { tenderId: number; items: Item[]; bid?: Bid; hasFiles: boolean }) {
  const [prices, setPrices] = useState<Record<number, string>>(
    Object.fromEntries(items.map((i) => [i.id, bid ? String(bid.prices[i.id]).replace('.', ',') : ''])));
  const line = (i: Item) => Math.round(parse(prices[i.id]) * i.quantity * 100) / 100;
  return (
    <ActionForm action={submitBid.bind(null, tenderId)} submit={bid?.status === 'submitted' ? 'Сохранить изменения' : 'Запечатать и подать'}>
      <fieldset>
        <legend>Цены</legend>
        <p className="muted">Цена за единицу в тенге со всеми налогами, доставкой и разгрузкой.</p>
        <table className="table stack">
          <thead><tr><th>Позиция</th><th className="r">Количество</th><th className="r">Цена за единицу, ₸</th><th className="r">Сумма</th></tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td data-label="Позиция">{i.name}</td>
                <td data-label="Количество" className="r">{num(i.quantity)} {i.unit}</td>
                <td data-label="Цена за единицу, ₸" className="r"><input name={`price_${i.id}`} aria-label={`Цена за единицу: ${i.name}`} inputMode="decimal" required
                  value={prices[i.id]} onChange={(e) => setPrices({ ...prices, [i.id]: e.target.value })} /></td>
                <td data-label="Сумма" className="r">{money(line(i))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><th colSpan={3}>Итого</th><td className="r sum">{money(items.reduce((s, i) => s + line(i), 0))}</td></tr></tfoot>
        </table>
      </fieldset>
      <fieldset>
        <legend>Условия</legend>
        <div className="cols">
          <label>Срок поставки, дней<input type="number" name="delivery_days" min={1} max={730} required defaultValue={bid?.delivery_days} /></label>
          <label>Гарантия, месяцев<input type="number" name="warranty_months" min={0} max={120} required defaultValue={bid?.warranty_months ?? 0} /></label>
        </div>
        <label>Комментарий<textarea name="comment" rows={3} maxLength={2000} defaultValue={bid?.comment} /></label>
        <label>Документы<input type="file" name="files" multiple />
          <small>PDF, Word, Excel, PNG, JPG или ZIP, вместе до 5 МБ.{hasFiles && ' Новые файлы заменят загруженные раньше.'}</small></label>
      </fieldset>
    </ActionForm>
  );
}
