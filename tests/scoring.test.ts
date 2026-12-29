import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scoreBids } from '../src/lib/scoring.ts';

const w = { weight_price: 60, weight_delivery: 25, weight_warranty: 15 };
const bid = (id: number, total: number, delivery_days: number, warranty_months: number) => ({ id, total, delivery_days, warranty_months });

test('баллы считаются по формуле из требований', () => {
  const s = scoreBids([bid(1, 100, 10, 12), bid(2, 200, 5, 24)], w);
  // 1: 100*0,6 + 50*0,25 + 50*0,15 = 80; 2: 50*0,6 + 100*0,25 + 100*0,15 = 70
  assert.deepEqual(s.get(1), { price: 100, delivery: 50, warranty: 50, total: 80, rank: 1 });
  assert.deepEqual(s.get(2), { price: 50, delivery: 100, warranty: 100, total: 70, rank: 2 });
});
test('если гарантии нет ни у кого, деления на ноль нет', () => {
  assert.equal(scoreBids([bid(1, 100, 10, 0)], w).get(1)!.total, 100);
});
test('при равных баллах выше дешёвое, одинаковые делят место', () => {
  const s = scoreBids([bid(1, 200, 5, 0), bid(2, 100, 10, 0), bid(3, 100, 10, 0)], { weight_price: 50, weight_delivery: 50, weight_warranty: 0 });
  assert.deepEqual([s.get(2)!.rank, s.get(3)!.rank, s.get(1)!.rank], [1, 1, 3]);
});
test('пустой список', () => assert.equal(scoreBids([], w).size, 0));
