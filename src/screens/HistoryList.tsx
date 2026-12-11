import { useMemo, useState } from 'react';
import { ExpenseForm } from '../components/ExpenseForm';
import { AmountInput, BalanceDiff, Delta, Empty, Field, Segmented, Sheet } from '../components/ui';
import { formatDate, formatMonth, yen } from '../lib/dates';
import { balanceHistory, debtOf } from '../lib/ledger';
import { useApp } from '../lib/store';
import type { Expense, Payment } from '../lib/types';
import { other } from '../lib/types';

type Filter = 'all' | 'expense' | 'payment' | 'sub';
type Row = { key: string; date: string; seq: number; e?: Expense; p?: Payment };

const KIND_LABEL: Record<Payment['kind'], string> = {
  amount: '支払い（古い順）',
  select: '支払い（項目指定）',
  full: '全額返金',
  offset: '相殺',
};

/** 履歴一覧（会計タブの中に表示） */
export function HistoryList({ onToast }: { onToast: (msg: string) => void }) {
  const { data, dispatch, ledger, name, me } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<Row | null>(null);

  const rows = useMemo(() => {
    const all: Row[] = [
      ...data.expenses.map((e) => ({ key: e.id, date: e.date, seq: e.seq, e })),
      ...data.payments.map((p) => ({ key: p.id, date: p.date, seq: p.seq, p })),
    ];
    return all
      .filter((r) =>
        filter === 'all' ? true : filter === 'payment' ? !!r.p : filter === 'sub' ? !!r.e?.subscriptionId : !!r.e && !r.e.subscriptionId,
      )
      .sort((a, b) => (a.date === b.date ? b.seq - a.seq : a.date < b.date ? 1 : -1));
  }, [data.expenses, data.payments, filter]);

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
      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'すべて' },
          { value: 'expense', label: '立替' },
          { value: 'payment', label: '会計' },
          { value: 'sub', label: 'サブスク' },
        ]}
      />

      {groups.length === 0 && <Empty icon="🕘">履歴はまだありません</Empty>}

      {groups.map((g) => (
        <section key={g.month} className="history-group">
          <div className="history-month">{formatMonth(g.month)}</div>
          <ul className="history-list">
            {g.rows.map((r) => (
              <li key={r.key}>
                <button className="history-row" onClick={() => setOpen(r)}>
                  {r.e ? <ExpenseLine e={r.e} settled={(itemOf(r.e.id)?.remaining ?? 0) === 0} /> : <PaymentLine p={r.p!} />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <Sheet open={!!open} onClose={close} title={open?.e ? '立替を編集' : '会計を編集'}>
        {open?.e && (
          <>
            <div className="edit-status">
              {open.e.subscriptionId && <span className="tag sub">サブスク</span>}
              <span className="muted small">
                {debtOf(open.e) === 0
                  ? '精算なし'
                  : (() => {
                      const it = itemOf(open.e.id);
                      if (!it) return '';
                      return it.remaining === 0
                        ? '精算済み'
                        : `${name(other(open.e.payer))}の残り ${yen(it.remaining)}（${yen(it.paid)} 支払済）`;
                    })()}
              </span>
            </div>
            <ExpenseForm
              key={open.e.id}
              initial={open.e}
              submitLabel="保存する"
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
              <dt>種類</dt>
              <dd>{KIND_LABEL[open.p.kind]}</dd>
              {open.p.kind !== 'offset' && (
                <>
                  <dt>支払い</dt>
                  <dd>
                    {name(open.p.from)} → {name(open.p.to)}
                  </dd>
                </>
              )}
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
            <div className="muted small">充当先</div>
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
            <BalanceDiff label="この記録によるあなたの残高の変化（保存前）" before={balances[open.key].before} after={balances[open.key].after} />
          </div>
        )}
        <button className={`btn-text danger delete-btn ${armed ? 'armed' : ''}`} onClick={remove}>
          {armed ? 'もう一度タップすると削除します' : 'この記録を削除'}
        </button>
      </Sheet>
    </div>
  );

  function ExpenseLine({ e, settled }: { e: Expense; settled: boolean }) {
    const owe = debtOf(e);
    return (
      <>
        <span className={`h-icon ${e.subscriptionId ? 'sub' : 'expense'}`}>{e.subscriptionId ? '↻' : '¥'}</span>
        <span className="h-main">
          <span className="h-title">
            {e.title}
            {owe > 0 && <span className={`tag ${settled ? 'done' : 'open'}`}>{settled ? '精算済' : '未精算'}</span>}
          </span>
          <span className="h-sub">
            {formatDate(e.date)}・{data.members[e.payer].name}が支払い
            {owe > 0 && `・${data.members[other(e.payer)].name}の負担 ${yen(owe)}`}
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
            {formatDate(p.date)}
            {p.kind !== 'offset' && `・${data.members[p.from].name} → ${data.members[p.to].name}`}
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
      <Field label="金額">
        <AmountInput value={amount} onChange={setAmount} large />
      </Field>
      <Field label="日付">
        <input type="date" className="text-input" value={date} max={today} onChange={(e) => setDate(e.target.value || payment.date)} />
      </Field>
      <button className="btn-primary" disabled={!amount || !changed} onClick={() => amount && onSave({ amount, date })}>
        保存する
      </button>
    </div>
  );
}
