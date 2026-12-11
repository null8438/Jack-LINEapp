import { useEffect, useState, type ReactNode } from 'react';
import { yen } from '../lib/dates';
import type { Member } from '../lib/types';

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
  onFocus,
  onBlur,
}: {
  value: number | '';
  onChange: (v: number | '') => void;
  placeholder?: string;
  large?: boolean;
  autoFocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
}) {
  return (
    <div className={`amount-input ${large ? 'large' : ''}`}>
      <span className="yen">¥</span>
      <input
        inputMode="numeric"
        pattern="[0-9]*"
        placeholder={placeholder}
        autoFocus={autoFocus}
        onFocus={onFocus}
        onBlur={onBlur}
        value={value === '' ? '' : value.toLocaleString('ja-JP')}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^0-9]/g, '');
          onChange(digits === '' ? '' : Math.min(Number(digits), 99_999_999));
        }}
      />
    </div>
  );
}

/** LINE のアイコン。なければ名前の1文字目 */
export function Face({ member }: { member: Member }) {
  const [broken, setBroken] = useState<string>();
  const url = member.pictureUrl;
  if (url && url.startsWith('https://') && url !== broken) return <img className="face-img" src={url} alt="" onError={() => setBroken(url)} />;
  return <>{member.name.slice(0, 1)}</>;
}

export function Avatar({ member, me }: { member: Member; me?: boolean }) {
  return (
    <span className={`avatar ${me ? 'me' : 'them'}`}>
      <Face member={member} />
    </span>
  );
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

export function Field({ label, children, hint, group }: { label: string; children: ReactNode; hint?: ReactNode; group?: boolean }) {
  // ボタンを並べる欄は <label> にしない（余白をタップすると先頭のボタンが押されるため）
  const Tag = group ? 'div' : 'label';
  return (
    <Tag className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </Tag>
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
export function BalanceDiff({
  before,
  after,
  label = '残高',
  hideDelta,
}: {
  before: number;
  after: number;
  label?: string;
  /** 金額がすぐ近くに出ている所では差分の数字を出さない */
  hideDelta?: boolean;
}) {
  const d = after - before;
  return (
    <div className="balance-diff">
      <span className="bd-label">{label}</span>
      <span className="bd-values">
        <span className={before > 0 ? 'pos' : before < 0 ? 'neg' : ''}>{signed(before)}</span>
        <span className="bd-arrow">→</span>
        <b className={after > 0 ? 'pos' : after < 0 ? 'neg' : ''}>{signed(after)}</b>
      </span>
      {!hideDelta && <span className={`bd-delta ${d > 0 ? 'pos' : d < 0 ? 'neg' : ''}`}>{d === 0 ? '±¥0' : signed(d)}</span>}
    </div>
  );
}

export function Delta({ value }: { value: number }) {
  return <span className={`delta ${value > 0 ? 'pos' : value < 0 ? 'neg' : ''}`}>{value === 0 ? '±¥0' : signed(value)}</span>;
}

/** 画面中央に出る確認ポップアップ */
export function Dialog({
  open,
  title,
  children,
  confirmLabel,
  danger,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [open, onCancel]);
  if (!open) return null;
  return (
    <div className="dialog-backdrop" onClick={onCancel}>
      <div className="dialog" role="alertdialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="dialog-title">{title}</div>
        {children && <div className="dialog-body">{children}</div>}
        <div className="dialog-actions">
          <button className="btn-outline" onClick={onCancel}>
            戻る
          </button>
          <button className={danger ? 'btn-danger' : 'btn-primary'} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** 精算済みのはんこ */
export function Stamp({ big }: { big?: boolean }) {
  return (
    <span className={`stamp ${big ? 'big' : ''}`} aria-label="精算済み">
      済
    </span>
  );
}
