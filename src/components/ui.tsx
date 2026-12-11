import { useEffect, type ReactNode } from 'react';
import type { MemberId, Shares, SplitMode } from '../lib/types';
import { calcShares } from '../lib/ledger';
import { yen } from '../lib/dates';

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          className={o.value === value ? 'active' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function AmountInput({
  value,
  onChange,
  placeholder = '0',
  large,
  autoFocus,
}: {
  value: number | '';
  onChange: (v: number | '') => void;
  placeholder?: string;
  large?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <div className={`amount-input ${large ? 'large' : ''}`}>
      <span className="yen">¥</span>
      <input
        inputMode="numeric"
        pattern="[0-9]*"
        placeholder={placeholder}
        autoFocus={autoFocus}
        value={value === '' ? '' : value.toLocaleString('ja-JP')}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^0-9]/g, '');
          onChange(digits === '' ? '' : Math.min(Number(digits), 99_999_999));
        }}
      />
    </div>
  );
}

export function Avatar({ name, url, me }: { name: string; url?: string; me?: boolean }) {
  if (url) return <img className="avatar" src={url} alt="" />;
  return <span className={`avatar ${me ? 'me' : 'them'}`}>{name.slice(0, 1)}</span>;
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-handle" />
        <div className="sheet-title">{title}</div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

/** 割る人の選択（2人で割る / どちらかが全額 / 金額指定） */
export function SplitPicker({
  amount,
  payer,
  mode,
  custom,
  onChange,
  name,
}: {
  amount: number;
  payer: MemberId;
  mode: SplitMode;
  custom: Shares;
  onChange: (mode: SplitMode, custom: Shares) => void;
  name: (id: MemberId) => string;
}) {
  const shares = calcShares(amount, payer, mode, custom);
  const customSum = custom.A + custom.B;
  return (
    <div className="split-picker">
      <div className="chips">
        {(
          [
            ['half', '2人で割る'],
            ['A', `${name('A')}だけ`],
            ['B', `${name('B')}だけ`],
            ['custom', '金額を指定'],
          ] as [SplitMode, string][]
        ).map(([v, l]) => (
          <button
            key={v}
            type="button"
            className={`chip ${mode === v ? 'active' : ''}`}
            onClick={() => onChange(v, v === 'custom' && customSum === 0 ? calcShares(amount, payer, 'half') : custom)}
          >
            {l}
          </button>
        ))}
      </div>
      {mode === 'custom' ? (
        <div className="custom-shares">
          {(['A', 'B'] as MemberId[]).map((id) => (
            <div key={id} className="custom-row">
              <span>{name(id)}の負担</span>
              <AmountInput
                value={custom[id] || ''}
                onChange={(v) => {
                  const n = v === '' ? 0 : Math.min(v, amount);
                  const otherId = id === 'A' ? 'B' : 'A';
                  onChange('custom', { [id]: n, [otherId]: Math.max(0, amount - n) } as Shares);
                }}
              />
            </div>
          ))}
        </div>
      ) : (
        amount > 0 && (
          <div className="share-preview">
            {name('A')} {yen(shares.A)} ／ {name('B')} {yen(shares.B)}
          </div>
        )
      )}
    </div>
  );
}

export function Empty({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <div>{children}</div>
    </div>
  );
}

const signed = (n: number) => (n > 0 ? `+${yen(n)}` : n < 0 ? `−${yen(-n)}` : yen(0));

/** 残高の差分：「−¥3,590 → −¥2,390（+¥1,200）」 */
export function BalanceDiff({ before, after, label = 'あなたの残高' }: { before: number; after: number; label?: string }) {
  const d = after - before;
  return (
    <div className="balance-diff">
      <span className="bd-label">{label}</span>
      <span className="bd-values">
        <span className={before > 0 ? 'pos' : before < 0 ? 'neg' : ''}>{signed(before)}</span>
        <span className="bd-arrow">→</span>
        <b className={after > 0 ? 'pos' : after < 0 ? 'neg' : ''}>{signed(after)}</b>
      </span>
      <span className={`bd-delta ${d > 0 ? 'pos' : d < 0 ? 'neg' : ''}`}>{d === 0 ? '±¥0' : signed(d)}</span>
    </div>
  );
}

export function Delta({ value }: { value: number }) {
  return <span className={`delta ${value > 0 ? 'pos' : value < 0 ? 'neg' : ''}`}>{value === 0 ? '±¥0' : signed(value)}</span>;
}
