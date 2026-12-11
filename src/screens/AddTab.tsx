import { useState } from 'react';
import { AmountInput, Field, Segmented, SplitPicker } from '../components/ui';
import { yen } from '../lib/dates';
import { calcShares } from '../lib/ledger';
import { useApp } from '../lib/store';
import type { MemberId, Shares, SplitMode } from '../lib/types';
import { other } from '../lib/types';

const QUICK_TITLES = ['食費', '外食', '日用品', '家賃', '光熱費', '交通費', '旅行', 'その他'];

export function AddTab({ onDone }: { onDone: (msg: string) => void }) {
  const { dispatch, me, today, name } = useApp();
  const [amount, setAmount] = useState<number | ''>('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today);
  const [payer, setPayer] = useState<MemberId>(me);
  const [mode, setMode] = useState<SplitMode>('half');
  const [custom, setCustom] = useState<Shares>({ A: 0, B: 0 });

  const amt = amount || 0;
  const shares = calcShares(amt, payer, mode, custom);
  const debt = shares[other(payer)];
  const customOk = mode !== 'custom' || shares.A + shares.B === amt;
  const canSave = amt > 0 && title.trim() !== '' && customOk;

  const save = () => {
    if (!canSave) return;
    dispatch({ type: 'addExpense', expense: { title: title.trim(), amount: amt, payer, splitMode: mode, shares, date } });
    onDone(`「${title.trim()}」を登録しました`);
  };

  return (
    <div className="tab-body">
      <section className="card">
        <div className="card-title">立替を登録</div>
        <Field label="金額">
          <AmountInput value={amount} onChange={setAmount} large autoFocus />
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

        <Field label="支払った人">
          <Segmented
            value={payer}
            onChange={setPayer}
            options={[
              { value: 'A', label: name('A') },
              { value: 'B', label: name('B') },
            ]}
          />
        </Field>

        <Field label="割る人">
          <SplitPicker
            amount={amt}
            payer={payer}
            mode={mode}
            custom={custom}
            name={name}
            onChange={(m, c) => {
              setMode(m);
              setCustom(c);
            }}
          />
        </Field>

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

        <button className="btn-primary" disabled={!canSave} onClick={save}>
          登録する
        </button>
      </section>
    </div>
  );
}
