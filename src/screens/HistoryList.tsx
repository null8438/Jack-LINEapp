import { useMemo, useState } from 'react';
import { ExpenseForm, type ExpenseValues } from '../components/ExpenseForm';
import { AmountInput, BalanceDiff, Delta, Dialog, Empty, Sheet, Stamp } from '../components/ui';
import { formatDate, formatMonth, yen } from '../lib/dates';
import { balanceHistory, debtOf, netDelta } from '../lib/ledger';
import { useApp } from '../lib/store';
import type { Expense, MemberId, Payment, Shares } from '../lib/types';
import { other } from '../lib/types';

type Row = { key: string; date: string; seq: number; e?: Expense; p?: Payment };
type PaymentPatch = { amount: number; date: string };
type Pending = { type: 'expense'; patch: ExpenseValues } | { type: 'payment'; patch: PaymentPatch } | { type: 'delete' };

const KIND_LABEL: Record<Payment['kind'], string> = {
  amount: '支払い',
  select: '支払い',
  full: '全額返金',
  offset: '相殺',
};

/** 履歴一覧（会計タブの中に表示） */
export function HistoryList({ onToast }: { onToast: (msg: string) => void }) {
  const { data, dispatch, ledger, name, me, summary } = useApp();
  const [open, setOpen] = useState<Row | null>(null);

  const rows = useMemo(() => {
    const all: Row[] = [
      ...data.expenses.map((e) => ({ key: e.id, date: e.date, seq: e.seq, e })),
      ...data.payments.map((p) => ({ key: p.id, date: p.date, seq: p.seq, p })),
    ];
    return all
      .sort((a, b) => (a.date === b.date ? b.seq - a.seq : a.date < b.date ? 1 : -1));
  }, [data.expenses, data.payments]);

  const groups = useMemo(() => {
    const g: { month: string; rows: Row[] }[] = [];
    for (const r of rows) {
      const m = r.date.slice(0, 7);
      if (g[g.length - 1]?.month !== m) g.push({ month: m, rows: [] });
      g[g.length - 1].rows.push(r);
    }
    return g;
  }, [rows]);

  const balances = useMemo(() => balanceHistory(data.expenses, data.payments, me), [data.expenses, data.payments, me]);

  const itemOf = (id: string) => ledger.items.find((i) => i.expenseId === id);
  const titleOf = (id: string) => data.expenses.find((e) => e.id === id)?.title ?? '（削除済み）';

  const settledOf = (e: Expense) => debtOf(e) > 0 && (itemOf(e.id)?.remaining ?? 0) === 0;

  // 保存・削除は最後に確認ポップアップを出す
  const [pending, setPending] = useState<Pending | null>(null);
  const close = () => {
    setOpen(null);
    setPending(null);
  };

  const sharesText = (sh: Shares) => ([me, other(me)] as MemberId[]).map((id) => `${name(id)} ${yen(sh[id])}`).join(' / ');

  /** 変更点の一覧 [項目, 前, 後] */
  const changesOf = (p: Pending): [string, string, string][] => {
    const out: [string, string, string][] = [];
    const add = (label: string, a: string, b: string) => a !== b && out.push([label, a, b]);
    if (p.type === 'expense' && open?.e) {
      const e = open.e;
      add('登録名', e.title, p.patch.title);
      add('金額', yen(e.amount), yen(p.patch.amount));
      add('払った人', name(e.payer), name(p.patch.payer));
      add('負担', sharesText(e.shares), sharesText(p.patch.shares));
      add('日付', formatDate(e.date), formatDate(p.patch.date));
    }
    if (p.type === 'payment' && open?.p) {
      add('金額', yen(open.p.amount), yen(p.patch.amount));
      add('日付', formatDate(open.p.date), formatDate(p.patch.date));
    }
    return out;
  };

  /** 確定した場合の自分の残高 */
  const netAfter = (p: Pending) => {
    if (!open) return summary.net;
    const oldDelta = netDelta(open, me);
    if (p.type === 'delete') return summary.net - oldDelta;
    const next = p.type === 'expense' ? { e: { ...open.e!, ...p.patch } } : { p: { ...open.p!, ...p.patch } };
    return summary.net - oldDelta + netDelta(next, me);
  };

  const ask = (p: Pending) => {
    if (p.type !== 'delete' && changesOf(p).length === 0) {
      onToast('変更なし');
      close();
      return;
    }
    setPending(p);
  };

  const commit = () => {
    if (!open || !pending) return;
    if (pending.type === 'delete') {
      if (open.e) dispatch({ type: 'deleteExpense', id: open.e.id });
      if (open.p) dispatch({ type: 'deletePayment', id: open.p.id });
      onToast('削除しました');
    } else if (pending.type === 'expense') {
      dispatch({ type: 'updateExpense', id: open.e!.id, patch: pending.patch });
      onToast('保存しました');
    } else {
      dispatch({ type: 'updatePayment', id: open.p!.id, patch: pending.patch });
      onToast('保存しました');
    }
    close();
  };

  return (
    <div className="history-section">
      {groups.length === 0 && <Empty icon="🕘">なし</Empty>}

      {groups.map((g) => (
        <section key={g.month} className="history-group">
          <div className="history-month">{formatMonth(g.month)}</div>
          <ul className="history-list">
            {g.rows.map((r) => (
              <li key={r.key}>
                <button
                  className={`history-row ${r.e && settledOf(r.e) ? 'settled' : ''}`}
                  onClick={() => setOpen(r)}
                >
                  {r.e ? <ExpenseLine e={r.e} /> : <PaymentLine p={r.p!} />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <Sheet open={!!open} onClose={close} title="編集">
        {open?.e && (
          <>
            {settledOf(open.e) ? (
              <div className="settled-banner">
                <Stamp big />
                <span>精算済み</span>
              </div>
            ) : (
              (itemOf(open.e.id)?.remaining ?? 0) > 0 && (
                <div className="edit-status">
                  <span className="tag open">残り {yen(itemOf(open.e.id)!.remaining)}</span>
                </div>
              )
            )}
            {open.e.subscriptionId && (
              <div className="edit-status">
                <span className="tag sub">サブスク</span>
              </div>
            )}
            <ExpenseForm
              key={open.e.id}
              initial={open.e}
              submitLabel="保存"
              onSubmit={(v) => ask({ type: 'expense', patch: v })}
            />
          </>
        )}
        {open?.p && (
          <>
            <dl className="detail">
              <dt>{KIND_LABEL[open.p.kind]}</dt>
              <dd>
                {name(open.p.from)} → {name(open.p.to)}
              </dd>
            </dl>
            <PaymentEditor
              key={open.p.id}
              payment={open.p}
              onSave={(patch) => ask({ type: 'payment', patch })}
            />
            <ul className="alloc-list">
              {ledger.payments[open.p.id]?.allocations.map((a, i) => (
                <li key={a.expenseId + i}>
                  <span>{titleOf(a.expenseId)}</span>
                  <span>{yen(a.amount)}</span>
                </li>
              ))}
              {(ledger.payments[open.p.id]?.cancelledCredit ?? 0) > 0 && (
                <li>
                  <span>{name(open.p.to)}のプラスを返す</span>
                  <span>{yen(ledger.payments[open.p.id].cancelledCredit)}</span>
                </li>
              )}
              {(ledger.payments[open.p.id]?.toCredit ?? 0) > 0 && (
                <li className="plus">
                  <span>{name(open.p.from)}のプラス</span>
                  <span>+{yen(ledger.payments[open.p.id].toCredit)}</span>
                </li>
              )}
            </ul>
          </>
        )}
        {open && balances[open.key] && (
          <div className="edit-diff">
            <BalanceDiff label="残高" before={balances[open.key].before} after={balances[open.key].after} hideDelta={!!open.p} />
          </div>
        )}
        <button className="btn-text danger delete-btn" onClick={() => setPending({ type: 'delete' })}>
          削除
        </button>
      </Sheet>

      <Dialog
        open={!!pending}
        title={pending?.type === 'delete' ? '削除しますか？' : '保存しますか？'}
        confirmLabel={pending?.type === 'delete' ? '削除' : '保存'}
        danger={pending?.type === 'delete'}
        onCancel={() => setPending(null)}
        onConfirm={commit}
      >
        {pending && (
          <>
            {pending.type === 'delete' ? (
              <p className="dialog-target">{open?.e ? `${open.e.title} ${yen(open.e.amount)}` : open?.p ? `${KIND_LABEL[open.p.kind]} ${yen(open.p.amount)}` : ''}</p>
            ) : (
              <ul className="change-list">
                {changesOf(pending).map(([label, a, b]) => (
                  <li key={label}>
                    <span className="cl-label">{label}</span>
                    <span className="cl-before">{a}</span>
                    <span className="cl-after">→ {b}</span>
                  </li>
                ))}
              </ul>
            )}
            {netAfter(pending) !== summary.net && <BalanceDiff before={summary.net} after={netAfter(pending)} hideDelta />}
          </>
        )}
      </Dialog>
    </div>
  );

  function ExpenseLine({ e }: { e: Expense }) {
    return (
      <>
        <span className={`h-icon ${e.subscriptionId ? 'sub' : 'expense'}`}>
          {e.subscriptionId ? '↻' : '¥'}
          {settledOf(e) && <Stamp />}
        </span>
        <span className="h-main">
          <span className="h-title">
            {e.title}
          </span>
          <span className="h-sub">
            {formatDate(e.date)}・{name(e.payer)}
          </span>
        </span>
        <Right id={e.id} amount={yen(e.amount)} />
      </>
    );
  }

  function Right({ id, amount, payment }: { id: string; amount: string; payment?: boolean }) {
    const b = balances[id];
    return (
      <span className="h-right">
        <span className={`h-amount ${payment ? 'payment' : ''}`}>{amount}</span>
        {b && <Delta value={b.delta} />}
      </span>
    );
  }

  function PaymentLine({ p }: { p: Payment }) {
    return (
      <>
        <span className="h-icon payment">⇄</span>
        <span className="h-main">
          <span className="h-title">{KIND_LABEL[p.kind]}</span>
          <span className="h-sub">
            {formatDate(p.date)}・{name(p.from)}
          </span>
        </span>
        <Right id={p.id} amount={yen(p.amount)} payment />
      </>
    );
  }
}

/** 会計（支払い）の金額と日付の編集 */
function PaymentEditor({ payment, onSave }: { payment: Payment; onSave: (patch: { amount: number; date: string }) => void }) {
  const { today } = useApp();
  const [amount, setAmount] = useState<number | ''>(payment.amount);
  const [date, setDate] = useState(payment.date);
  const changed = amount !== payment.amount || date !== payment.date;
  return (
    <div className="expense-form">
      <AmountInput value={amount} onChange={setAmount} large />
      <input type="date" className="text-input" aria-label="日付" value={date} max={today} onChange={(e) => setDate(e.target.value || payment.date)} />
      <button className="btn-primary" disabled={!amount || !changed} onClick={() => amount && onSave({ amount, date })}>
        保存
      </button>
    </div>
  );
}
