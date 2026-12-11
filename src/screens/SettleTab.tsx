import { useMemo, useState } from 'react';
import { AmountInput, BalanceDiff, Empty, Segmented, Sheet } from '../components/ui';
import { formatDate, yen } from '../lib/dates';
import { previewPayment, type DebtItem } from '../lib/ledger';
import { useApp } from '../lib/store';
import { HistoryList } from './HistoryList';
import type { MemberId, PaymentKind } from '../lib/types';
import { other } from '../lib/types';

type Mode = 'amount' | 'select';

export function SettleTab({ onToast }: { onToast: (msg: string) => void }) {
  const { data, dispatch, me, them, today, summary, ledger, name } = useApp();
  const { iOwe, theyOwe, net, myOpen, theirOpen } = summary;

  // 会計（支払いの記録）は自分が払う分だけ。相手の支払いは相手が自分の画面で記録する
  const payer: MemberId = me;
  const receiver = other(payer);
  const [mode, setMode] = useState<Mode>('amount');
  const [historyOpen, setHistoryOpen] = useState(false);
  // 金額欄：最初は全額が入っている。タップすると空になって自由に入力できる
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState<number | ''>('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<null | { kind: PaymentKind; amount: number; targetIds?: string[] }>(null);

  const payerOpen = payer === me ? myOpen : theirOpen;
  // 全額返金は相殺後の差額
  const payerOwes = Math.max(0, payer === me ? iOwe - theyOwe : theyOwe - iOwe);
  const amount: number | '' = typing ? typed : payerOwes || '';
  const amountKind: PaymentKind = typing ? 'amount' : 'full';
  const selectedTotal = payerOpen.filter((i) => selected.has(i.expenseId)).reduce((s, i) => s + i.remaining, 0);

  const preview = useMemo(() => {
    if (!confirm) return null;
    return previewPayment(data.expenses, data.payments, {
      kind: confirm.kind,
      from: payer,
      to: receiver,
      amount: confirm.amount,
      targetIds: confirm.targetIds,
      date: today,
    });
  }, [confirm, data.expenses, data.payments, payer, receiver, today]);


  const doPay = () => {
    if (!confirm) return;
    dispatch({
      type: 'addPayment',
      payment: { kind: confirm.kind, from: payer, to: receiver, amount: confirm.amount, targetIds: confirm.targetIds, date: today },
    });
    onToast('記録しました');
    setConfirm(null);
    setTyping(false);
    setTyped('');
    setSelected(new Set());
  };

  // 支払いで自分の残高がいくら動くか（相殺は ±0）
  const diffFor = (kind: PaymentKind, amt: number) => (kind === 'offset' ? 0 : payer === me ? amt : -amt);

  const titleOf = (id: string) => ledger.items.find((i) => i.expenseId === id)?.title ?? '（削除済み）';

  return (
    <div className="tab-body">
      {/* 残高カード */}
      <button
        type="button"
        className={`balance-card ${net > 0 ? 'plus' : net < 0 ? 'minus' : 'zero'}`}
        onClick={() => setHistoryOpen(true)}
        aria-label="履歴を見る"
      >
        <span className="balance-chevron" aria-hidden>
          ›
        </span>
        <div className="balance-label">{net > 0 ? `${name(them)}から受け取る` : net < 0 ? `${name(them)}に支払う` : '精算済み'}</div>
        <div className="balance-amount">
          {net > 0 ? '+' : net < 0 ? '−' : ''}
          {yen(Math.abs(net))}
        </div>
      </button>


      {/* 支払い */}
      <section className="card">

        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'amount', label: '金額' },
            { value: 'select', label: '項目' },
          ]}
        />

        {mode === 'amount' ? (
          <div className="pay-amount">
            <AmountInput
              value={amount}
              onChange={setTyped}
              large
              onFocus={() => {
                setTyping(true);
                setTyped('');
              }}
              onBlur={() => typed === '' && setTyping(false)}
            />
            {/* 全額のときは出さない。自分で入力したときだけ、払った後の残高を出す */}
            {typing && !!amount && <BalanceDiff before={net} after={net + diffFor(amountKind, amount)} hideDelta />}
            <button className="btn-primary" disabled={!amount} onClick={() => amount && setConfirm({ kind: amountKind, amount })}>
              支払う
            </button>
          </div>
        ) : (
          <div className="pay-select">
            {payerOpen.length === 0 ? (
              <Empty icon="✓">なし</Empty>
            ) : (
              <>
                <div className="select-all">
                  <button
                    className="btn-text"
                    onClick={() =>
                      setSelected(selected.size === payerOpen.length ? new Set() : new Set(payerOpen.map((i) => i.expenseId)))
                    }
                  >
                    {selected.size === payerOpen.length ? '解除' : 'すべて'}
                  </button>
                </div>
                <ul className="item-list">
                  {payerOpen.map((i) => (
                    <li key={i.expenseId}>
                      <label className="check-row">
                        <input
                          type="checkbox"
                          checked={selected.has(i.expenseId)}
                          onChange={(e) => {
                            const s = new Set(selected);
                            if (e.target.checked) s.add(i.expenseId);
                            else s.delete(i.expenseId);
                            setSelected(s);
                          }}
                        />
                        <DebtRow item={i} />
                      </label>
                    </li>
                  ))}
                </ul>
                <button
                  className="btn-primary"
                  disabled={selectedTotal <= 0}
                  onClick={() => setConfirm({ kind: 'select', amount: selectedTotal, targetIds: [...selected] })}
                >
                  支払う {selectedTotal > 0 && <span className="btn-sub">{yen(selectedTotal)}</span>}
                </button>
              </>
            )}
          </div>
        )}
      </section>

      <Sheet open={historyOpen} onClose={() => setHistoryOpen(false)} title="履歴">
        <HistoryList onToast={onToast} />
      </Sheet>

      <Sheet
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm?.kind === 'full' ? '全額返金' : '支払い'}
      >
        {confirm && preview && (
          <div className="confirm">
            <p className="confirm-head">
              {name(payer)} → {name(receiver)}
              <b className="confirm-amount">{yen(confirm.amount)}</b>
            </p>
            <BalanceDiff before={net} after={net + diffFor(confirm.kind, confirm.amount)} hideDelta />
            <ul className="alloc-list">
              {preview.allocations.map((a, idx) => (
                <li key={a.expenseId + idx}>
                  <span>{titleOf(a.expenseId)}</span>
                  <span>{yen(a.amount)}</span>
                </li>
              ))}
              {preview.cancelledCredit > 0 && (
                <li>
                  <span>{name(receiver)}の過払い分</span>
                  <span>{yen(preview.cancelledCredit)}</span>
                </li>
              )}
              {preview.toCredit > 0 && (
                <li className="plus">
                  <span>過払い（プラス）</span>
                  <span>+{yen(preview.toCredit)}</span>
                </li>
              )}
            </ul>
            <div className="sheet-actions">
              <button className="btn-outline" onClick={() => setConfirm(null)}>
                戻る
              </button>
              <button className="btn-primary" onClick={doPay}>
                確定
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}

export function DebtRow({ item }: { item: DebtItem }) {
  const pct = Math.round((item.paid / item.amount) * 100);
  return (
    <div className="debt-row">
      <div className="debt-main">
        <span className="debt-title">{item.title}</span>
        <span className="debt-date">{formatDate(item.date)}</span>
      </div>
      <div className="debt-right">
        <span className="debt-remaining">{yen(item.remaining)}</span>
        {item.paid > 0 && <span className="debt-partial">{yen(item.paid)}/{yen(item.amount)}</span>}
      </div>
      {item.paid > 0 && (
        <div className="progress">
          <div style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}
