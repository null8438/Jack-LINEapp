import { type Expense, type MemberId, type Payment, type Shares, type SplitMode, MEMBER_IDS, other } from './types';

/** 1件の立替（相手に返すべきお金） */
export interface DebtItem {
  expenseId: string;
  title: string;
  date: string;
  seq: number;
  debtor: MemberId;
  creditor: MemberId;
  amount: number;
  paid: number;
  remaining: number;
}

export interface Allocation {
  expenseId: string;
  amount: number;
}

export interface PaymentResult {
  allocations: Allocation[];
  /** 相手の過払い（プラス）を打ち消した額 */
  cancelledCredit: number;
  /** 自分のプラスになった額 */
  toCredit: number;
}

export interface Ledger {
  items: DebtItem[];
  /** 過払い分（プラス）。credit.A > 0 なら B は A にその額を返す必要がある */
  credit: Record<MemberId, number>;
  payments: Record<string, PaymentResult>;
}

export function calcShares(amount: number, payer: MemberId, mode: SplitMode, custom?: Shares): Shares {
  if (mode === 'half') {
    const half = Math.floor(amount / 2);
    // 端数は支払った人が負担
    const otherShare = half;
    const payerShare = amount - half;
    return { [payer]: payerShare, [other(payer)]: otherShare } as Shares;
  }
  if (mode === 'A' || mode === 'B') {
    return { A: mode === 'A' ? amount : 0, B: mode === 'B' ? amount : 0 };
  }
  return custom ?? { A: 0, B: 0 };
}

/** 支払った人から見て、相手が返すべき額 */
export function debtOf(e: Pick<Expense, 'payer' | 'shares'>): number {
  return e.shares[other(e.payer)];
}

const byOldest = (a: DebtItem, b: DebtItem) => (a.date === b.date ? a.seq - b.seq : a.date < b.date ? -1 : 1);

/** 古い順に debts へ amount を割り当てる。余りを返す */
function allocate(debts: DebtItem[], amount: number, out: Allocation[]): number {
  let left = amount;
  for (const d of [...debts].sort(byOldest)) {
    if (left <= 0) break;
    if (d.remaining <= 0) continue;
    const use = Math.min(left, d.remaining);
    d.paid += use;
    d.remaining -= use;
    left -= use;
    const prev = out.find((o) => o.expenseId === d.expenseId);
    if (prev) prev.amount += use;
    else out.push({ expenseId: d.expenseId, amount: use });
  }
  return left;
}

/**
 * 登録順（seq）に立替と精算を再生して、現在の状態を計算する。
 * - 精算は「古い順」に立替へ充当
 * - 余った分は相手のプラス（過払い）を先に打ち消し、さらに余ればこちらのプラスになる
 * - プラスは、その人に新しい立替が発生したとき自動で充当される
 * - お互いに未精算があれば自動で相殺する（表示は常に差だけ）
 */
export function computeLedger(expenses: Expense[], payments: Payment[]): Ledger {
  type Ev = { seq: number; e?: Expense; p?: Payment };
  const events: Ev[] = [
    ...expenses.map((e) => ({ seq: e.seq, e })),
    ...payments.map((p) => ({ seq: p.seq, p })),
  ].sort((a, b) => a.seq - b.seq);

  const items: DebtItem[] = [];
  const credit: Record<MemberId, number> = { A: 0, B: 0 };
  const results: Record<string, PaymentResult> = {};
  const openOf = (debtor: MemberId) => items.filter((i) => i.debtor === debtor && i.remaining > 0);

  // 1件ずつ反映する（return で次の記録へ）
  const step = (ev: Ev) => {
    if (ev.e) {
      const e = ev.e;
      const owe = debtOf(e);
      if (owe <= 0) return;
      const debtor = other(e.payer);
      const item: DebtItem = {
        expenseId: e.id,
        title: e.title,
        date: e.date,
        seq: e.seq,
        debtor,
        creditor: e.payer,
        amount: owe,
        paid: 0,
        remaining: owe,
      };
      // プラスがあれば自動で充当
      if (credit[debtor] > 0) {
        const use = Math.min(credit[debtor], owe);
        item.paid += use;
        item.remaining -= use;
        credit[debtor] -= use;
      }
      items.push(item);
      return;
    }

    const p = ev.p!;
    const res: PaymentResult = { allocations: [], cancelledCredit: 0, toCredit: 0 };
    results[p.id] = res;

    const openSum = (m: MemberId) => openOf(m).reduce((t, i) => t + i.remaining, 0);

    if (p.kind === 'offset') {
      // 両方に残っている分までしか相殺しない（履歴の削除などで片方だけ減るのを防ぐ）
      const amt = Math.min(p.amount, openSum('A'), openSum('B'));
      for (const m of MEMBER_IDS) allocate(openOf(m), amt, res.allocations);
      return;
    }

    if (p.kind === 'full') {
      // 全額返金：お互いの未精算を先に相殺してから、差額を支払う
      const offset = Math.min(openSum(p.from), openSum(p.to));
      if (offset > 0) for (const m of MEMBER_IDS) allocate(openOf(m), offset, res.allocations);
    }

    const settleLeftover = (left: number) => {
      if (left <= 0) return;
      const cancel = Math.min(credit[p.to], left);
      credit[p.to] -= cancel;
      res.cancelledCredit = cancel;
      left -= cancel;
      credit[p.from] += left;
      res.toCredit = left;
    };

    if (p.kind === 'select' && p.targetIds) {
      const set = new Set(p.targetIds);
      const selected = openOf(p.from).filter((d) => set.has(d.expenseId));
      const left = allocate(selected, p.amount, res.allocations);
      // 選択分を払ってなお余れば残りに古い順で充当
      settleLeftover(allocate(openOf(p.from), left, res.allocations));
    } else {
      settleLeftover(allocate(openOf(p.from), p.amount, res.allocations));
    }
  };

  // お互いに未精算があれば自動で相殺し、常に「差」だけが残るようにする
  const autoOffset = () => {
    const sumOf = (m: MemberId) => openOf(m).reduce((t, i) => t + i.remaining, 0);
    const amt = Math.min(sumOf('A'), sumOf('B'));
    if (amt > 0) for (const m of MEMBER_IDS) allocate(openOf(m), amt, []);
  };

  for (const ev of events) {
    step(ev);
    autoOffset();
  }

  return { items, credit, payments: results };
}

export interface Summary {
  /** me が相手に払うべき額（立替の残り + 相手のプラス） */
  iOwe: number;
  /** 相手が me に払うべき額 */
  theyOwe: number;
  /** プラスなら受け取る側、マイナスなら払う側 */
  net: number;
  myOpen: DebtItem[];
  theirOpen: DebtItem[];
}

export function summarize(ledger: Ledger, me: MemberId): Summary {
  const them = other(me);
  const myOpen = ledger.items.filter((i) => i.debtor === me && i.remaining > 0).sort(byOldest);
  const theirOpen = ledger.items.filter((i) => i.debtor === them && i.remaining > 0).sort(byOldest);
  const sum = (xs: DebtItem[]) => xs.reduce((s, x) => s + x.remaining, 0);
  const iOwe = sum(myOpen) + ledger.credit[them];
  const theyOwe = sum(theirOpen) + ledger.credit[me];
  return { iOwe, theyOwe, net: theyOwe - iOwe, myOpen, theirOpen };
}

/** 支払いのプレビュー（保存せずに結果を見る） */
export function previewPayment(
  expenses: Expense[],
  payments: Payment[],
  draft: Omit<Payment, 'id' | 'seq' | 'createdAt'>,
): PaymentResult {
  const seq = Math.max(0, ...expenses.map((e) => e.seq), ...payments.map((p) => p.seq)) + 1;
  const p: Payment = { ...draft, id: '__preview__', seq, createdAt: '' };
  return computeLedger(expenses, [...payments, p]).payments[p.id];
}

/**
 * 1件の記録で me の残高（プラス＝受け取る）がいくら動くか。
 * 立替：自分が払えば相手の負担分だけ増え、相手が払えば自分の負担分だけ減る。
 * 支払い：払った人は支払額だけ増え、受け取った人は減る（相殺は ±0）。
 */
export function netDelta(ev: { e?: Expense; p?: Payment }, me: MemberId): number {
  if (ev.e) return ev.e.payer === me ? ev.e.shares[other(me)] : -ev.e.shares[me];
  const p = ev.p!;
  if (p.kind === 'offset') return 0;
  return p.from === me ? p.amount : -p.amount;
}

/** 日付順に並べたときの、各記録の差分と記録後の残高 */
export function balanceHistory(expenses: Expense[], payments: Payment[], me: MemberId) {
  const evs = [
    ...expenses.map((e) => ({ id: e.id, date: e.date, seq: e.seq, e })),
    ...payments.map((p) => ({ id: p.id, date: p.date, seq: p.seq, p })),
  ].sort((a, b) => (a.date === b.date ? a.seq - b.seq : a.date < b.date ? -1 : 1));
  const out: Record<string, { delta: number; before: number; after: number }> = {};
  let bal = 0;
  for (const ev of evs) {
    const delta = netDelta(ev, me);
    out[ev.id] = { delta, before: bal, after: bal + delta };
    bal += delta;
  }
  return out;
}
