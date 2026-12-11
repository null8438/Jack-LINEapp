import { calcShares } from '../lib/ledger';
import { yen } from '../lib/dates';
import { useApp } from '../lib/store';
import type { MemberId, Shares, SplitMode } from '../lib/types';
import { other } from '../lib/types';
import { AmountInput } from './ui';

/** SplitMode から「誰に」で選ばれている人を求める */
export const forWhom = (mode: SplitMode): MemberId[] => (mode === 'A' || mode === 'B' ? [mode] : ['A', 'B']);

/**
 * 「誰が → 誰に」をアイコンで選ぶ。
 * 誰が：どちらか1人（支払った人）
 * 誰に：1人または2人（その分を負担する人）。2人なら割り勘
 */
export function WhoPicker({
  amount,
  payer,
  mode,
  custom,
  onPayer,
  onSplit,
}: {
  amount: number;
  payer: MemberId;
  mode: SplitMode;
  custom: Shares;
  onPayer: (id: MemberId) => void;
  onSplit: (mode: SplitMode, custom: Shares) => void;
}) {
  const { me, data } = useApp();
  const order: MemberId[] = [me, other(me)];
  const selected = forWhom(mode);
  const shares = calcShares(amount, payer, mode, custom);

  const toggle = (id: MemberId) => {
    if (selected.length === 2) onSplit(other(id), custom); // 2人 → 片方を外す
    else if (selected[0] !== id) onSplit('half', custom); // 1人 → もう1人を足す
    // 最後の1人は外せない
  };

  const Person = ({ id, on, onClick, label }: { id: MemberId; on: boolean; onClick: () => void; label: string }) => (
    <button type="button" className={`who ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on}>
      <span className={`who-face ${id === me ? 'me' : 'them'}`}>
        {data.members[id].name.slice(0, 1)}
        {on && <span className="who-check">✓</span>}
      </span>
      <span className="who-name">{label}</span>
    </button>
  );

  const label = (id: MemberId) => (id === me ? '自分' : data.members[id].name);

  return (
    <div className="who-picker">
      <div className="who-row">
        <div className="who-group">
          <span className="who-title">誰が</span>
          <div className="who-pair">
            {order.map((id) => (
              <Person key={id} id={id} on={payer === id} onClick={() => onPayer(id)} label={label(id)} />
            ))}
          </div>
        </div>
        <span className="who-arrow" aria-hidden>
          →
        </span>
        <div className="who-group">
          <span className="who-title">誰に</span>
          <div className="who-pair">
            {order.map((id) => (
              <Person key={id} id={id} on={selected.includes(id)} onClick={() => toggle(id)} label={label(id)} />
            ))}
          </div>
        </div>
      </div>

      {selected.length === 2 && (
        <div className="who-split">
          <button type="button" className={`chip ${mode === 'half' ? 'active' : ''}`} onClick={() => onSplit('half', custom)}>
            半分ずつ
          </button>
          <button
            type="button"
            className={`chip ${mode === 'custom' ? 'active' : ''}`}
            onClick={() => onSplit('custom', custom.A + custom.B === amount && amount > 0 ? custom : calcShares(amount, payer, 'half'))}
          >
            金額を指定
          </button>
        </div>
      )}

      {mode === 'custom' ? (
        <div className="custom-shares">
          {order.map((id) => (
            <div key={id} className="custom-row">
              <span>{label(id)}の負担</span>
              <AmountInput
                value={custom[id] || ''}
                onChange={(v) => {
                  const n = v === '' ? 0 : Math.min(v, amount);
                  onSplit('custom', { [id]: n, [other(id)]: Math.max(0, amount - n) } as Shares);
                }}
              />
            </div>
          ))}
        </div>
      ) : (
        amount > 0 && (
          <div className="share-preview">
            {order.map((id) => `${label(id)} ${yen(shares[id])}`).join(' ／ ')}
          </div>
        )
      )}
    </div>
  );
}
