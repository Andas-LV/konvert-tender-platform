'use client';

import { useState } from 'react';
import { saveTender } from '@/app/actions';
import { CATEGORIES } from '@/lib/format';
import { ActionForm } from './form';

type Row = { key: number; name: string; quantity: string; unit: string };
export type TenderFormValues = {
  title: string; category: string; description: string; delivery_place: string; payment_terms: string; budget: string; deadline: string;
  weights: [number, number, number]; items: Omit<Row, 'key'>[];
};

export function TenderForm({ id, initial }: { id: number | null; initial: TenderFormValues }) {
  const [items, setItems] = useState<Row[]>(initial.items.map((x, key) => ({ ...x, key })));
  const [w, setW] = useState(initial.weights);
  const sum = w[0] + w[1] + w[2];
  const criteria = [['weight_price', 'Цена'], ['weight_delivery', 'Срок поставки'], ['weight_warranty', 'Гарантия']] as const;
  return (
    <ActionForm action={saveTender.bind(null, id)} submit="Сохранить черновик">
      <fieldset>
        <legend>Что закупаем</legend>
        <label>Название<input name="title" defaultValue={initial.title} required maxLength={200} placeholder="Например, паллетные стеллажи с монтажом" /></label>
        <label>Категория<select name="category" defaultValue={initial.category}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Описание и требования<textarea name="description" rows={5} defaultValue={initial.description} required maxLength={5000} /></label>
      </fieldset>

      <fieldset>
        <legend>Позиции</legend>
        {items.map((it, n) => (
          <div className="item-row" key={it.key}>
            <label>Наименование<input name="item_name" defaultValue={it.name} required maxLength={300} /></label>
            <label>Количество<input name="item_qty" defaultValue={it.quantity} required inputMode="decimal" /></label>
            <label>Единица<input name="item_unit" defaultValue={it.unit} required maxLength={30} /></label>
            <button type="button" className="btn link" disabled={items.length === 1} aria-label={`Удалить позицию ${n + 1}`}
              onClick={() => setItems(items.filter((x) => x.key !== it.key))}>Удалить</button>
          </div>
        ))}
        <button type="button" className="btn secondary" onClick={() =>
          setItems([...items, { key: Math.max(...items.map((x) => x.key)) + 1, name: '', quantity: '', unit: 'шт' }])}>Добавить позицию</button>
      </fieldset>

      <fieldset>
        <legend>Условия</legend>
        <label>Место поставки<input name="delivery_place" defaultValue={initial.delivery_place} required maxLength={300} /></label>
        <label>Условия оплаты<input name="payment_terms" defaultValue={initial.payment_terms} required maxLength={300} /></label>
        <div className="cols">
          <label>Плановый бюджет, ₸<input name="budget" defaultValue={initial.budget} required inputMode="decimal" /><small>Поставщики его не увидят</small></label>
          <label>Приём предложений до<input type="datetime-local" name="deadline" defaultValue={initial.deadline} required /><small>Время Казахстана, UTC+5</small></label>
        </div>
        <label>Документы<input type="file" name="files" multiple /><small>PDF, Word, Excel, PNG, JPG или ZIP, вместе до 5 МБ</small></label>
      </fieldset>

      <fieldset>
        <legend>Как оцениваем</legend>
        <p className="muted">Поставщики увидят веса до подачи предложения. В сумме должно быть 100 %.</p>
        <div className="cols three">
          {criteria.map(([name, label], i) => (
            <label key={name}>{label}, %<input type="number" name={name} min={0} max={100} value={Number.isNaN(w[i]) ? '' : w[i]} required
              onChange={(e) => setW(w.map((x, j) => (j === i ? e.target.valueAsNumber : x)) as typeof w)} /></label>
          ))}
        </div>
        <p className={sum === 100 ? 'muted' : 'warn'}>Сумма весов: {Number.isNaN(sum) ? 'заполните все поля' : `${sum} %`}</p>
      </fieldset>
    </ActionForm>
  );
}
