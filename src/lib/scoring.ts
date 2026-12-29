export type Weights = { weight_price: number; weight_delivery: number; weight_warranty: number };
export type Scorable = { id: number; total: number; delivery_days: number; warranty_months: number };
export type Score = { price: number; delivery: number; warranty: number; total: number; rank: number };

/**
 * Балл по каждому критерию: 100 у лучшего предложения, у остальных пропорционально меньше.
 * Цена и срок: минимум / значение. Гарантия: значение / максимум.
 * Если гарантию не дал никто, критерий никого не отличает и все получают 100.
 */
export function scoreBids(bids: Scorable[], w: Weights): Map<number, Score> {
  if (!bids.length) return new Map();
  const minTotal = Math.min(...bids.map((b) => b.total));
  const minDays = Math.min(...bids.map((b) => b.delivery_days));
  const maxWarranty = Math.max(...bids.map((b) => b.warranty_months));
  const round = (n: number) => Math.round(n * 100) / 100;

  const scored = bids.map((b) => {
    const price = (minTotal / b.total) * 100;
    const delivery = (minDays / b.delivery_days) * 100;
    const warranty = maxWarranty ? (b.warranty_months / maxWarranty) * 100 : 100;
    const total = round((price * w.weight_price + delivery * w.weight_delivery + warranty * w.weight_warranty) / 100);
    return { id: b.id, sum: b.total, price: round(price), delivery: round(delivery), warranty: round(warranty), total };
  });
  // при равных баллах выше предложение с меньшей ценой; полностью равные делят место
  scored.sort((a, b) => b.total - a.total || a.sum - b.sum);
  const result = new Map<number, Score>();
  let rank = 0;
  scored.forEach(({ id, sum, ...s }, i) => {
    const prev = scored[i - 1];
    if (!prev || prev.total !== s.total || prev.sum !== sum) rank = i + 1;
    result.set(id, { ...s, rank });
  });
  return result;
}
