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

  // 払う人：基本は払う側（マイナスの人）
  const [payer, setPayer] = useState<MemberId>(net > 0 ? them : me);
  const receiver = other(payer);
  const [mode, setMode] = useState<Mode>('amount');
  const [view, setView] = useState<'history' | 'open'>('history');
  const [amount, setAmount] = useState<number | ''>('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<null | { kind: PaymentKind; amount: number; targetIds?: string[] }>(null);

  const payerOpen = payer === me ? myOpen : theirOpen;
  // 全額返金は相殺後の差額
  const payerOwes = Math.max(0, payer === me ? iOwe - theyOwe : theyOwe - iOwe);
  const selectedTotal = payerOpen.filter((i) => selected.has(i.expenseId)).reduce((s, i) => s + i.remaining, 0);
  const offsetAmount = Math.min(
    myOpen.reduce((s, i) => s + i.remaining, 0),
    theirOpen.reduce((s, i) => s + i.remaining, 0),
  );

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

  const amountPreview = useMemo(() => {
    if (mode !== 'amount' || !amount) return null;
    return previewPayment(data.expenses, data.payments, { kind: 'amount', from: payer, to: receiver, amount, date: today });
  }, [mode, amount, data.expenses, data.payments, payer, receiver, today]);

  const doPay = () => {
    if (!confirm) return;
    dispatch({
      type: 'addPayment',
      payment: { kind: confirm.kind, from: payer, to: receiver, amount: confirm.amount, targetIds: confirm.targetIds, date: today },
    });
    onToast(confirm.kind === 'offset' ? '相殺しました' : `${yen(confirm.amount)} の支払いを記録しました`);
    setConfirm(null);
    setAmount('');
    setSelected(new Set());
  };

  // 支払いで自分の残高がいくら動くか（相殺は ±0）
  const diffFor = (kind: PaymentKind, amt: number) => (kind === 'offset' ? 0 : payer === me ? amt : -amt);

  const titleOf = (id: string) => ledger.items.find((i) => i.expenseId === id)?.title ?? '（削除済み）';

  return (
    <div className="tab-body">
      {/* 残高カード */}
      <section className={`balance-card ${net > 0 ? 'plus' : net < 0 ? 'minus' : 'zero'}`}>
        <div className="balance-label">{net > 0 ? `${name(them)}から受け取る` : net < 0 ? `${name(them)}に支払う` : '精算済み'}</div>
        <div className="balance-amount">
          {net > 0 ? '+' : net < 0 ? '−' : ''}
          {yen(Math.abs(net))}
        </div>
        <div className="balance-sub">
          <span>あなたが払う分 {yen(iOwe)}</span>
          <span>受け取る分 {yen(theyOwe)}</span>
        </div>
        {(ledger.credit[me] > 0 || ledger.credit[them] > 0) && (
          <div className="balance-credit">
            {ledger.credit[me] > 0 && <>あなたのプラス（多く払った分）{yen(ledger.credit[me])}</>}
            {ledger.credit[them] > 0 && <>{name(them)}のプラス（多く払った分）{yen(ledger.credit[them])}</>}
          </div>
        )}
      </section>

      {offsetAmount > 0 && (
        <section className="card notice">
          <div>
            お互いに未精算があります。<b>{yen(offsetAmount)}</b> ずつ相殺できます。
          </div>
          <button className="btn-small" onClick={() => setConfirm({ kind: 'offset', amount: offsetAmount })}>
            相殺する
          </button>
        </section>
      )}

      {/* 支払い */}
      <section className="card">
        <div className="card-title">会計する</div>
        <div className="payer-row">
          <span className="muted">払う人</span>
          <Segmented
            value={payer}
            onChange={(v) => {
              setPayer(v);
              setSelected(new Set());
            }}
            options={[
              { value: me, label: '自分が払う' },
              { value: them, label: `${data.members[them].name}が払う` },
            ]}
          />
        </div>

        <button
          className="btn-primary full-refund"
          disabled={payerOwes <= 0}
          onClick={() => setConfirm({ kind: 'full', amount: payerOwes })}
        >
          全額返金する {payerOwes > 0 && <span className="btn-sub">{yen(payerOwes)}</span>}
        </button>

        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'amount', label: '金額を入力' },
            { value: 'select', label: '項目を選んで払う' },
          ]}
        />

        {mode === 'amount' ? (
          <div className="pay-amount">
            <AmountInput value={amount} onChange={setAmount} large />
            <p className="muted small">古い順に支払ったことになります。多く払った分はプラスになります。</p>
            {!!amount && <BalanceDiff before={net} after={net + diffFor('amount', amount)} />}
            {amountPreview && (
              <ul className="alloc-list">
                {amountPreview.allocations.map((a) => (
                  <li key={a.expenseId}>
                    <span>{titleOf(a.expenseId)}</span>
                    <span>{yen(a.amount)}</span>
                  </li>
                ))}
                {amountPreview.cancelledCredit > 0 && (
                  <li>
                    <span>{name(receiver)}のプラスを返す</span>
                    <span>{yen(amountPreview.cancelledCredit)}</span>
                  </li>
                )}
                {amountPreview.toCredit > 0 && (
                  <li className="plus">
                    <span>{name(payer)}のプラスになる</span>
                    <span>+{yen(amountPreview.toCredit)}</span>
                  </li>
                )}
              </ul>
            )}
            <button className="btn-primary" disabled={!amount} onClick={() => amount && setConfirm({ kind: 'amount', amount })}>
              支払う
            </button>
          </div>
        ) : (
          <div className="pay-select">
            {payerOpen.length === 0 ? (
              <Empty icon="✓">{name(payer)}の未精算の項目はありません</Empty>
            ) : (
              <>
                <div className="select-all">
                  <button
                    className="btn-text"
                    onClick={() =>
                      setSelected(selected.size === payerOpen.length ? new Set() : new Set(payerOpen.map((i) => i.expenseId)))
                    }
                  >
                    {selected.size === payerOpen.length ? 'すべて解除' : 'すべて選択'}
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
                  選択した{selected.size}件を支払う {selectedTotal > 0 && <span className="btn-sub">{yen(selectedTotal)}</span>}
                </button>
              </>
            )}
          </div>
        )}
      </section>

      {/* 履歴・未精算 */}
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'history', label: '履歴' },
          { value: 'open', label: `未精算 ${myOpen.length + theirOpen.length}件` },
        ]}
      />
      {view === 'history' ? (
        <HistoryList onToast={onToast} />
      ) : (
        <>
          <section className="card">
            <div className="card-title">
              あなたが払う項目 <span className="count">{myOpen.length}</span>
            </div>
            {myOpen.length ? (
              <ul className="item-list">
                {myOpen.map((i) => (
                  <li key={i.expenseId}>
                    <DebtRow item={i} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">ありません</p>
            )}
          </section>
          <section className="card">
            <div className="card-title">
              {data.members[them].name}から受け取る項目 <span className="count">{theirOpen.length}</span>
            </div>
            {theirOpen.length ? (
              <ul className="item-list">
                {theirOpen.map((i) => (
                  <li key={i.expenseId}>
                    <DebtRow item={i} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">ありません</p>
            )}
          </section>
        </>
      )}

      <Sheet
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm?.kind === 'offset' ? '相殺の確認' : confirm?.kind === 'full' ? '全額返金の確認' : '支払いの確認'}
      >
        {confirm && preview && (
          <div className="confirm">
            {confirm.kind === 'full' && offsetAmount > 0 && (
              <p className="muted small">お互いの未精算 {yen(offsetAmount)} を相殺したうえで、差額を支払います。</p>
            )}
            {confirm.kind === 'offset' ? (
              <p>
                お互いの未精算を <b>{yen(confirm.amount)}</b> ずつ相殺します。
              </p>
            ) : (
              <p className="confirm-head">
                {name(payer)} → {name(receiver)}
                <b className="confirm-amount">{yen(confirm.amount)}</b>
              </p>
            )}
            <BalanceDiff before={net} after={net + diffFor(confirm.kind, confirm.amount)} />
            <ul className="alloc-list">
              {preview.allocations.map((a, idx) => (
                <li key={a.expenseId + idx}>
                  <span>{titleOf(a.expenseId)}</span>
                  <span>{yen(a.amount)}</span>
                </li>
              ))}
              {preview.cancelledCredit > 0 && (
                <li>
                  <span>{name(receiver)}のプラスを返す</span>
                  <span>{yen(preview.cancelledCredit)}</span>
                </li>
              )}
              {preview.toCredit > 0 && (
                <li className="plus">
                  <span>{name(payer)}のプラスになる</span>
                  <span>+{yen(preview.toCredit)}</span>
                </li>
              )}
            </ul>
            <div className="sheet-actions">
              <button className="btn-outline" onClick={() => setConfirm(null)}>
                キャンセル
              </button>
              <button className="btn-primary" onClick={doPay}>
                確定する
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
        {item.paid > 0 && <span className="debt-partial">一部支払済 {yen(item.paid)}/{yen(item.amount)}</span>}
      </div>
      {item.paid > 0 && (
        <div className="progress">
          <div style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}
