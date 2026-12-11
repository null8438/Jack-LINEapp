import { useState } from 'react';
import { yen } from '../lib/dates';
import { calcShares } from '../lib/ledger';
import { useApp } from '../lib/store';
import type { Expense, MemberId, Shares, SplitMode } from '../lib/types';
import { other } from '../lib/types';
import { AmountInput, Field } from './ui';
import { WhoPicker } from './WhoPicker';

const QUICK_TITLES = ['食費', '外食', '日用品', '家賃', '光熱費', '交通費', '旅行', 'その他'];

export type ExpenseValues = Pick<Expense, 'title' | 'amount' | 'payer' | 'splitMode' | 'shares' | 'date'>;

/** 立替の入力フォーム（追加タブと履歴の編集で共通） */
export function ExpenseForm({
  initial,
  submitLabel,
  onSubmit,
  autoFocus,
}: {
  initial?: Expense;
  submitLabel: string;
  onSubmit: (v: ExpenseValues) => void;
  autoFocus?: boolean;
}) {
  const { me, today, name } = useApp();
  const [amount, setAmount] = useState<number | ''>(initial?.amount ?? '');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [date, setDate] = useState(initial?.date ?? today);
  const [payer, setPayer] = useState<MemberId>(initial?.payer ?? me);
  // 誰に：デフォルトは2人（割り勘）
  const [mode, setMode] = useState<SplitMode>(initial?.splitMode ?? 'half');
  const [custom, setCustom] = useState<Shares>(initial?.splitMode === 'custom' ? initial.shares : { A: 0, B: 0 });

  const amt = amount || 0;
  const shares = calcShares(amt, payer, mode, custom);
  const debt = shares[other(payer)];
  const customOk = mode !== 'custom' || shares.A + shares.B === amt;
  const canSave = amt > 0 && title.trim() !== '' && customOk;

  return (
    <div className="expense-form">
      <Field label="金額">
        <AmountInput value={amount} onChange={setAmount} large autoFocus={autoFocus} />
      </Field>

      <Field label="登録名">
        <input className="text-input" placeholder="例：スーパー、電気代" value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <div className="chips quick">
        {QUICK_TITLES.map((t) => (
          <button key={t} type="button" className={`chip ${title === t ? 'active' : ''}`} onClick={() => setTitle(t)}>
            {t}
          </button>
        ))}
      </div>

      <WhoPicker
        amount={amt}
        payer={payer}
        mode={mode}
        custom={custom}
        onPayer={setPayer}
        onSplit={(m, c) => {
          setMode(m);
          setCustom(c);
        }}
      />

      <Field label="日付">
        <input type="date" className="text-input" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} />
      </Field>

      {amt > 0 && (
        <div className={`result-preview ${debt > 0 ? '' : 'none'}`}>
          {!customOk
            ? `負担額の合計を ${yen(amt)} にしてください`
            : debt > 0
              ? `${name(other(payer))}が${name(payer)}に ${yen(debt)} 払います`
              : '精算は発生しません（記録のみ）'}
        </div>
      )}

      <button
        className="btn-primary"
        disabled={!canSave}
        onClick={() => canSave && onSubmit({ title: title.trim(), amount: amt, payer, splitMode: mode, shares, date })}
      >
        {submitLabel}
      </button>
    </div>
  );
}
