import { realToday } from './dates';
import { occurrences, subKey } from './subscriptions';
import type { AppData, Expense, Member, MemberId, Payment, Subscription } from './types';

/*
 * データの変更ロジック（React なし）。
 * 端末では即時反映（楽観的更新）に、サーバー（Cloudflare Worker）では保存前の反映に、同じものを使う。
 */

export const initialData = (): AppData => ({
  version: 1,
  members: {
    A: { id: 'A', name: 'たくみ' },
    B: { id: 'B', name: 'パートナー' },
  },
  expenses: [],
  payments: [],
  subscriptions: [],
  subGeneratedKeys: [],
  seq: 0,
});

export type Action =
  | { type: 'addExpense'; expense: Omit<Expense, 'id' | 'seq' | 'createdAt'>; id?: string; at?: string }
  | { type: 'deleteExpense'; id: string }
  | { type: 'updateExpense'; id: string; patch: Partial<Pick<Expense, 'title' | 'amount' | 'payer' | 'splitMode' | 'shares' | 'date'>> }
  | { type: 'updatePayment'; id: string; patch: Partial<Pick<Payment, 'amount' | 'date'>> }
  | { type: 'addPayment'; payment: Omit<Payment, 'id' | 'seq' | 'createdAt'>; id?: string; at?: string }
  | { type: 'deletePayment'; id: string }
  | { type: 'saveSubscription'; sub: Omit<Subscription, 'id' | 'createdAt'> & { id?: string }; newId?: string; at?: string }
  | { type: 'deleteSubscription'; id: string }
  | { type: 'updateMember'; id: MemberId; patch: Partial<Member> };

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const now = () => new Date().toISOString();

/** サブスクの引き落とし日が来ていたら、立替として自動登録する */
export function syncSubscriptions(d: AppData, today = realToday()): AppData {
  const keys = new Set(d.subGeneratedKeys);
  const added: Expense[] = [];
  let seq = d.seq;
  for (const sub of d.subscriptions) {
    if (!sub.active) continue;
    for (const date of occurrences(sub, today)) {
      const key = subKey(sub.id, date);
      if (keys.has(key)) continue;
      keys.add(key);
      added.push({
        id: uid(),
        seq: ++seq,
        title: sub.name,
        amount: sub.amount,
        payer: sub.payer,
        splitMode: sub.splitMode,
        shares: { ...sub.shares },
        date,
        createdAt: now(),
        subscriptionId: sub.id,
      });
    }
  }
  if (!added.length) return d;
  added.sort((a, b) => (a.date < b.date ? -1 : 1)).forEach((e, i) => (e.seq = d.seq + i + 1));
  return { ...d, seq, expenses: [...d.expenses, ...added], subGeneratedKeys: [...keys] };
}

export function reducer(d: AppData, a: Action, today = realToday()): AppData {
  switch (a.type) {
    case 'addExpense': {
      const seq = d.seq + 1;
      return { ...d, seq, expenses: [...d.expenses, { ...a.expense, id: a.id ?? uid(), seq, createdAt: a.at ?? now() }] };
    }
    case 'deleteExpense':
      return { ...d, expenses: d.expenses.filter((e) => e.id !== a.id) };
    // 編集しても登録順（seq）は変えない：精算の充当順が保たれる
    case 'updateExpense':
      return { ...d, expenses: d.expenses.map((e) => (e.id === a.id ? { ...e, ...a.patch } : e)) };
    case 'updatePayment':
      return { ...d, payments: d.payments.map((p) => (p.id === a.id ? { ...p, ...a.patch } : p)) };
    case 'addPayment': {
      const seq = d.seq + 1;
      return { ...d, seq, payments: [...d.payments, { ...a.payment, id: a.id ?? uid(), seq, createdAt: a.at ?? now() }] };
    }
    case 'deletePayment':
      return { ...d, payments: d.payments.filter((p) => p.id !== a.id) };
    case 'saveSubscription': {
      if (a.sub.id) {
        // 編集は今日より後の引き落としから反映（過去分を二重に計上しない）
        const id = a.sub.id;
        const updated = d.subscriptions.map((s) => (s.id === id ? { ...s, ...a.sub, id } : s));
        const sub = updated.find((s) => s.id === id)!;
        const past = occurrences(sub, today).map((date) => subKey(id, date));
        return { ...d, subscriptions: updated, subGeneratedKeys: [...new Set([...d.subGeneratedKeys, ...past])] };
      }
      return { ...d, subscriptions: [...d.subscriptions, { ...a.sub, id: a.newId ?? uid(), createdAt: a.at ?? now() }] };
    }
    case 'deleteSubscription':
      return { ...d, subscriptions: d.subscriptions.filter((s) => s.id !== a.id) };
    case 'updateMember':
      return { ...d, members: { ...d.members, [a.id]: { ...d.members[a.id], ...a.patch } } };
  }
}

/** 1件反映して、サブスクの自動登録まで行う（端末とサーバーで同じ処理） */
export const applyAction = (d: AppData, a: Action, today = realToday()) => syncSubscriptions(reducer(d, a, today), today);

