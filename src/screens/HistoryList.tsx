import { useMemo, useState } from 'react';
import { ExpenseForm } from '../components/ExpenseForm';
import { AmountInput, BalanceDiff, Delta, Empty, Sheet } from '../components/ui';
import { formatDate, formatMonth, yen } from '../lib/dates';
import { balanceHistory, debtOf } from '../lib/ledger';
import { useApp } from '../lib/store';
import type { Expense, Payment } from '../lib/types';

type Row = { key: string; date: string; seq: number; e?: Expense; p?: Payment };

const KIND_LABEL: Record<Payment['kind'], string> = {
  amount: '支払い',
  select: '支払い',
  full: '全額返金',
  offset: '相殺',
};

/** 履歴一覧（会計タブの中に表示） */
export function HistoryList({ onToast }: { onToast: (msg: string) => void }) {
  const { data, dispatch, ledger, name, me } = useApp();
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

  // 削除は2回タップで確定（誤操作防止）
  const [armed, setArmed] = useState(false);
  const close = () => {
    setOpen(null);
    setArmed(false);
  };

  const remove = () => {
    if (!open) return;
    if (!armed) {
      setArmed(true);
      return;
    }
    setArmed(false);
    if (open.e) dispatch({ type: 'deleteExpense', id: open.e.id });
    if (open.p) dispatch({ type: 'deletePayment', id: open.p.id });
    onToast('削除しました');
    setOpen(null);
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
                  className={`history-row ${r.e && debtOf(r.e) > 0 && (itemOf(r.e.id)?.remaining ?? 0) === 0 ? 'settled' : ''}`}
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
            <div className="edit-status">
              {open.e.subscriptionId && <span className="tag sub">サブスク</span>}
              <span className="muted small">
                {(() => {
                  const it = itemOf(open.e.id);
                  if (!it) return '';
                  return it.remaining === 0 ? '精算済' : `残り ${yen(it.remaining)}`;
                })()}
              </span>
            </div>
            <ExpenseForm
              key={open.e.id}
              initial={open.e}
              submitLabel="保存"
              onSubmit={(v) => {
                dispatch({ type: 'updateExpense', id: open.e!.id, patch: v });
                onToast('保存しました');
                close();
              }}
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
              onSave={(patch) => {
                dispatch({ type: 'updatePayment', id: open.p!.id, patch });
                onToast('保存しました');
                close();
              }}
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
        <button className={`btn-text danger delete-btn ${armed ? 'armed' : ''}`} onClick={remove}>
          {armed ? 'もう一度タップで削除' : '削除'}
        </button>
      </Sheet>
    </div>
  );

  function ExpenseLine({ e }: { e: Expense }) {
    return (
      <>
        <span className={`h-icon ${e.subscriptionId ? 'sub' : 'expense'}`}>{e.subscriptionId ? '↻' : '¥'}</span>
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
