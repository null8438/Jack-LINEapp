import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';
import { realToday } from './dates';
import { computeLedger, summarize, type Ledger, type Summary } from './ledger';
import { occurrences, subKey } from './subscriptions';
import type { AppData, Expense, Member, MemberId, Payment, Subscription } from './types';
import { other } from './types';

/*
 * いまはブラウザの localStorage に保存するテスト版。
 * 本番（Cloudflare）では、この reducer の各 action を Workers API + D1 に置き換える想定。
 */
const STORAGE_KEY = 'futari-kaikei:data:v1';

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
  | { type: 'addExpense'; expense: Omit<Expense, 'id' | 'seq' | 'createdAt'> }
  | { type: 'deleteExpense'; id: string }
  | { type: 'updateExpense'; id: string; patch: Partial<Pick<Expense, 'title' | 'amount' | 'payer' | 'splitMode' | 'shares' | 'date'>> }
  | { type: 'updatePayment'; id: string; patch: Partial<Pick<Payment, 'amount' | 'date'>> }
  | { type: 'addPayment'; payment: Omit<Payment, 'id' | 'seq' | 'createdAt'> }
  | { type: 'deletePayment'; id: string }
  | { type: 'saveSubscription'; sub: Omit<Subscription, 'id' | 'createdAt'> & { id?: string } }
  | { type: 'deleteSubscription'; id: string }
  | { type: 'updateMember'; id: MemberId; patch: Partial<Member> }
  | { type: 'setDebugToday'; date?: string }
  | { type: 'loadSample' }
  | { type: 'reset' };

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const now = () => new Date().toISOString();

export const todayOf = (d: AppData) => d.debugToday || realToday();

/** サブスクの引き落とし日が来ていたら、立替として自動登録する */
export function syncSubscriptions(d: AppData): AppData {
  const today = todayOf(d);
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

function reducer(d: AppData, a: Action): AppData {
  switch (a.type) {
    case 'addExpense': {
      const seq = d.seq + 1;
      return { ...d, seq, expenses: [...d.expenses, { ...a.expense, id: uid(), seq, createdAt: now() }] };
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
      return { ...d, seq, payments: [...d.payments, { ...a.payment, id: uid(), seq, createdAt: now() }] };
    }
    case 'deletePayment':
      return { ...d, payments: d.payments.filter((p) => p.id !== a.id) };
    case 'saveSubscription': {
      if (a.sub.id) {
        // 編集は今日より後の引き落としから反映（過去分を二重に計上しない）
        const id = a.sub.id;
        const updated = d.subscriptions.map((s) => (s.id === id ? { ...s, ...a.sub, id } : s));
        const sub = updated.find((s) => s.id === id)!;
        const past = occurrences(sub, todayOf(d)).map((date) => subKey(id, date));
        return { ...d, subscriptions: updated, subGeneratedKeys: [...new Set([...d.subGeneratedKeys, ...past])] };
      }
      return { ...d, subscriptions: [...d.subscriptions, { ...a.sub, id: uid(), createdAt: now() }] };
    }
    case 'deleteSubscription':
      return { ...d, subscriptions: d.subscriptions.filter((s) => s.id !== a.id) };
    case 'updateMember':
      return { ...d, members: { ...d.members, [a.id]: { ...d.members[a.id], ...a.patch } } };
    case 'setDebugToday':
      return { ...d, debugToday: a.date || undefined };
    case 'loadSample':
      return sampleData(d);
    case 'reset':
      return { ...initialData(), members: d.members };
  }
}

const rootReducer = (d: AppData, a: Action) => syncSubscriptions(reducer(d, a));

function load(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return syncSubscriptions({ ...initialData(), ...JSON.parse(raw) });
  } catch {
    /* 破損していたら初期化 */
  }
  return initialData();
}

/** 挙動確認用のサンプルデータ */
function sampleData(d: AppData): AppData {
  const today = todayOf(d);
  const [y, m] = today.split('-').map(Number);
  const prev = (back: number, day: number) => {
    const dt = new Date(y, m - 1 - back, day);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  };
  let base: AppData = { ...initialData(), members: d.members, debugToday: d.debugToday };
  const add = (title: string, amount: number, payer: MemberId, date: string) => {
    const half = Math.floor(amount / 2);
    base = reducer(base, {
      type: 'addExpense',
      expense: { title, amount, payer, splitMode: 'half', shares: { [payer]: amount - half, [other(payer)]: half } as Record<MemberId, number>, date },
    });
  };
  add('スーパー（食材）', 4280, 'A', prev(1, 3));
  add('電気代', 7600, 'A', prev(1, 12));
  add('外食ランチ', 3300, 'B', prev(1, 20));
  add('日用品', 1980, 'A', prev(0, 2));
  add('映画', 3800, 'A', prev(0, Math.max(1, Number(today.slice(8)) - 1)));
  base = reducer(base, {
    type: 'saveSubscription',
    sub: {
      name: 'Netflix',
      amount: 1590,
      payer: 'A',
      splitMode: 'half',
      shares: { A: 795, B: 795 },
      cycle: 'monthly',
      billingDay: 15,
      startDate: prev(2, 1),
      active: true,
    },
  });
  return syncSubscriptions(base);
}

interface Ctx {
  data: AppData;
  dispatch: (a: Action) => void;
  me: MemberId;
  them: MemberId;
  today: string;
  ledger: Ledger;
  summary: Summary;
  name: (id: MemberId) => string;
}

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ me, children }: { me: MemberId; children: ReactNode }) {
  const [data, dispatch] = useReducer(rootReducer, undefined, load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* 保存できない環境ではメモリ上だけで動く */
    }
  }, [data]);

  const value = useMemo<Ctx>(() => {
    const ledger = computeLedger(data.expenses, data.payments);
    return {
      data,
      dispatch,
      me,
      them: other(me),
      today: todayOf(data),
      ledger,
      summary: summarize(ledger, me),
      name: (id) => (id === me ? `${data.members[id].name}（自分）` : data.members[id].name),
    };
  }, [data, me]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error('AppProvider missing');
  return c;
}
