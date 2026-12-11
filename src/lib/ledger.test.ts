import { describe, expect, it } from 'vitest';
import { balanceHistory, calcShares, computeLedger, summarize } from './ledger';
import { occurrences } from './subscriptions';
import type { Expense, MemberId, Payment, Subscription } from './types';

let seq = 0;
const exp = (id: string, amount: number, payer: MemberId, date: string): Expense => ({
  id, seq: ++seq, title: id, amount, payer, splitMode: 'half', shares: calcShares(amount, payer, 'half'), date, createdAt: '',
});
const pay = (id: string, from: MemberId, amount: number, extra: Partial<Payment> = {}): Payment => ({
  id, seq: ++seq, kind: 'amount', from, to: from === 'A' ? 'B' : 'A', amount, date: '2026-12-01', createdAt: '', ...extra,
});

describe('calcShares', () => {
  it('端数は支払った人が負担', () => {
    expect(calcShares(1001, 'A', 'half')).toEqual({ A: 501, B: 500 });
  });
  it('片方だけ負担', () => {
    expect(calcShares(1000, 'A', 'B')).toEqual({ A: 0, B: 1000 });
  });
});

describe('computeLedger', () => {
  it('金額入力は古い順に充当（日付順）', () => {
    const es = [exp('new', 2000, 'A', '2026-11-20'), exp('old', 1000, 'A', '2026-11-01')];
    const l = computeLedger(es, [pay('p', 'B', 700)]);
    expect(l.items.find((i) => i.expenseId === 'old')!.remaining).toBe(0);
    expect(l.items.find((i) => i.expenseId === 'new')!.remaining).toBe(800);
  });

  it('多く払った分はプラスになり、次の立替に自動充当', () => {
    const es = [exp('e1', 1000, 'A', '2026-11-01')];
    const ps = [pay('p', 'B', 800)];
    let l = computeLedger(es, ps);
    expect(l.credit.B).toBe(300);
    expect(summarize(l, 'B').net).toBe(300);
    l = computeLedger([...es, exp('e2', 1000, 'A', '2026-11-05')], ps);
    expect(l.credit.B).toBe(0);
    expect(l.items.find((i) => i.expenseId === 'e2')!.remaining).toBe(200);
  });

  it('項目選択は選んだ項目にだけ充当', () => {
    const es = [exp('a', 1000, 'A', '2026-11-01'), exp('b', 2000, 'A', '2026-11-02')];
    const l = computeLedger(es, [pay('p', 'B', 1000, { kind: 'select', targetIds: ['b'] })]);
    expect(l.items.find((i) => i.expenseId === 'a')!.remaining).toBe(500);
    expect(l.items.find((i) => i.expenseId === 'b')!.remaining).toBe(0);
  });

  it('相手のプラスは返済で打ち消される', () => {
    const es = [exp('e1', 1000, 'A', '2026-11-01')];
    const l = computeLedger(es, [pay('p1', 'B', 1500), pay('p2', 'A', 1000)]);
    expect(l.credit).toEqual({ A: 0, B: 0 });
    expect(summarize(l, 'A').net).toBe(0);
  });

  it('お互いの立替は自動で相殺され、差だけが残る', () => {
    const es = [exp('a', 2000, 'A', '2026-11-01'), exp('b', 600, 'B', '2026-11-02')];
    const l = computeLedger(es, []);
    const s = summarize(l, 'A');
    expect(s.theyOwe).toBe(700);
    expect(s.iOwe).toBe(0);
    expect(s.myOpen).toHaveLength(0);
    expect(s.theirOpen.map((i) => i.remaining)).toEqual([700]);
  });

  it('過去の相殺記録があっても残高は変わらない', () => {
    const es = [exp('a', 1000, 'A', '2026-11-01'), exp('b', 600, 'B', '2026-11-02')];
    const l = computeLedger(es, [pay('o', 'A', 300, { kind: 'offset' })]);
    const s = summarize(l, 'A');
    expect(s.theyOwe).toBe(200);
    expect(s.iOwe).toBe(0);
  });
});

describe('全額返金', () => {
  it('相殺してから差額を払い、残高ゼロになる', () => {
    const es = [exp('a', 2000, 'A', '2026-11-01'), exp('b', 600, 'B', '2026-11-02')];
    const l = computeLedger(es, [pay('f', 'B', 700, { kind: 'full' })]);
    const s = summarize(l, 'B');
    expect(s.iOwe).toBe(0);
    expect(s.theyOwe).toBe(0);
    expect(l.credit).toEqual({ A: 0, B: 0 });
  });
});

describe('差分', () => {
  it('各記録の差分の合計が現在の残高になる', () => {
    const es = [exp('a', 2000, 'A', '2026-11-01'), exp('b', 600, 'B', '2026-11-02')];
    const ps = [pay('p1', 'B', 1500), pay('o', 'A', 100, { kind: 'offset' }), pay('f', 'B', 0, { kind: 'full' })];
    const h = balanceHistory(es, ps, 'A');
    expect(h.a.delta).toBe(1000);
    expect(h.b.delta).toBe(-300);
    expect(h.p1.delta).toBe(-1500);
    expect(h.o.delta).toBe(0);
    const total = Object.values(h).reduce((s, x) => s + x.delta, 0);
    expect(total).toBe(summarize(computeLedger(es, ps), 'A').net);
  });
});

describe('occurrences', () => {
  const sub = (p: Partial<Subscription>): Subscription => ({
    id: 's', name: 's', amount: 1000, payer: 'A', splitMode: 'half', shares: { A: 500, B: 500 },
    cycle: 'monthly', billingDay: 31, startDate: '2026-01-15', active: true, createdAt: '', ...p,
  });
  it('毎月・月末クランプ', () => {
    expect(occurrences(sub({}), '2026-03-31')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });
  it('開始日より前は含めない', () => {
    expect(occurrences(sub({ billingDay: 10 }), '2026-03-09')).toEqual(['2026-02-10']);
  });
  it('毎年', () => {
    expect(occurrences(sub({ cycle: 'yearly', billingMonth: 4, billingDay: 1 }), '2027-05-01')).toEqual(['2026-04-01', '2027-04-01']);
  });
});
