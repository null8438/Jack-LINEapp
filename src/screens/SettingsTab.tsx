import { useState } from 'react';
import { AmountInput, Avatar, Field, Segmented, Sheet } from '../components/ui';
import { Invite } from '../components/Invite';
import { WhoPicker } from '../components/WhoPicker';
import type { Session } from '../lib/auth';
import { formatDate, realToday, yen } from '../lib/dates';
import { calcShares } from '../lib/ledger';
import { useApp } from '../lib/store';
import { cycleLabel, nextOccurrence } from '../lib/subscriptions';
import type { Cycle, MemberId, Shares, SplitMode, Subscription } from '../lib/types';

export function SettingsTab({
  session,
  onSwitchUser,
  onLogout,
  onToast,
}: {
  session: Session;
  onSwitchUser: () => void;
  onLogout: () => void;
  onToast: (m: string) => void;
}) {
  const { data, dispatch, me, them, today, name, creds } = useApp();
  const [editing, setEditing] = useState<Partial<Subscription> | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="tab-body">
      <section className="card">
        <div className="card-title">名前</div>
        {([me, them] as MemberId[]).map((id) => (
          <div key={id} className="name-row">
            <Avatar name={data.members[id].name} url={id === me ? session.pictureUrl : undefined} me={id === me} />
            <input
              className="text-input"
              aria-label={id === me ? '自分の名前' : '相手の名前'}
              value={data.members[id].name}
              maxLength={12}
              onChange={(e) => dispatch({ type: 'updateMember', id, patch: { name: e.target.value } })}
            />
          </div>
        ))}
      </section>

      <section className="card">
        <div className="card-title">招待</div>
        <Invite creds={creds} />
      </section>

      <section className="card">
        <div className="card-title-row">
          <div className="card-title">サブスク</div>
          <button className="btn-small" onClick={() => setEditing({})}>
            ＋ 追加
          </button>
        </div>
        {data.subscriptions.length === 0 ? (
          <p className="muted small">なし</p>
        ) : (
          <ul className="sub-list">
            {data.subscriptions.map((s) => (
              <li key={s.id}>
                <button className="sub-row" onClick={() => setEditing(s)}>
                  <span className="h-icon sub">↻</span>
                  <span className="h-main">
                    <span className="h-title">
                      {s.name}
                      {!s.active && <span className="tag">停止中</span>}
                    </span>
                    <span className="h-sub">
                      {cycleLabel(s)}・{name(s.payer)}
                      {s.active && nextOccurrence(s, today) && `・次回 ${formatDate(nextOccurrence(s, today))}`}
                    </span>
                  </span>
                  <span className="h-amount">{yen(s.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card test-tools">
        <div className="card-title">テスト</div>
        <button className="btn-outline" onClick={onSwitchUser}>
          {data.members[them].name}の画面へ
        </button>
        <Field group label="今日の日付">
          <div className="row">
            <input
              type="date"
              className="text-input"
              value={today}
              onChange={(e) => dispatch({ type: 'setDebugToday', date: e.target.value === realToday() ? undefined : e.target.value })}
            />
            {data.debugToday && (
              <button className="btn-small" onClick={() => dispatch({ type: 'setDebugToday' })}>
                戻す
              </button>
            )}
          </div>
        </Field>
        <button
          className="btn-outline"
          onClick={() => {
            dispatch({ type: 'loadSample' });
            onToast('入れました');
          }}
        >
          サンプルを入れる
        </button>
        <button className="btn-danger-outline" onClick={() => setConfirmReset(true)}>
          全削除
        </button>
      </section>

      <button className="btn-text logout" onClick={onLogout}>
        ログアウト
      </button>

      <Sheet open={confirmReset} onClose={() => setConfirmReset(false)} title="全削除">
        <p>元に戻せません。</p>
        <div className="sheet-actions">
          <button className="btn-outline" onClick={() => setConfirmReset(false)}>
            戻る
          </button>
          <button
            className="btn-danger"
            onClick={() => {
              dispatch({ type: 'reset' });
              setConfirmReset(false);
              onToast('削除しました');
            }}
          >
            削除
          </button>
        </div>
      </Sheet>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title="サブスク">
        {editing && (
          <SubscriptionForm
            initial={editing}
            onCancel={() => setEditing(null)}
            onSave={(sub) => {
              dispatch({ type: 'saveSubscription', sub });
              setEditing(null);
              onToast(editing.id ? '保存しました' : '追加しました');
            }}
            onDelete={
              editing.id
                ? () => {
                    dispatch({ type: 'deleteSubscription', id: editing.id! });
                    setEditing(null);
                    onToast('削除しました');
                  }
                : undefined
            }
            defaultPayer={me}
            today={today}
          />
        )}
      </Sheet>
    </div>
  );
}

function SubscriptionForm({
  initial,
  onSave,
  onCancel,
  onDelete,
  defaultPayer,
  today,
}: {
  initial: Partial<Subscription>;
  onSave: (s: Omit<Subscription, 'id' | 'createdAt'> & { id?: string }) => void;
  onCancel: () => void;
  onDelete?: () => void;
  defaultPayer: MemberId;
  today: string;
}) {
  const [subName, setSubName] = useState(initial.name ?? '');
  const [amount, setAmount] = useState<number | ''>(initial.amount ?? '');
  const [payer, setPayer] = useState<MemberId>(initial.payer ?? defaultPayer);
  const [mode, setMode] = useState<SplitMode>(initial.splitMode ?? 'half');
  const [custom, setCustom] = useState<Shares>(initial.shares ?? { A: 0, B: 0 });
  const [cycle, setCycle] = useState<Cycle>(initial.cycle ?? 'monthly');
  const [billingDay, setBillingDay] = useState<number>(initial.billingDay ?? Number(today.slice(8)));
  const [billingMonth, setBillingMonth] = useState<number>(initial.billingMonth ?? Number(today.slice(5, 7)));
  const [startDate, setStartDate] = useState(initial.startDate ?? today);
  const [active, setActive] = useState(initial.active ?? true);

  const amt = amount || 0;
  const shares = calcShares(amt, payer, mode, custom);
  const ok = subName.trim() && amt > 0 && (mode !== 'custom' || shares.A + shares.B === amt);

  return (
    <div className="sub-form">
      <input className="text-input" placeholder="サブスク名" aria-label="サブスク名" value={subName} maxLength={40} onChange={(e) => setSubName(e.target.value)} />
      <AmountInput value={amount} onChange={setAmount} />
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
      <Segmented
          value={cycle}
          onChange={setCycle}
          options={[
            { value: 'monthly', label: '毎月' },
            { value: 'yearly', label: '毎年' },
          ]}
        />
      <Field label="引き落とし日" group>
        <div className="row">
          {cycle === 'yearly' && (
            <select className="text-input" value={billingMonth} onChange={(e) => setBillingMonth(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1}月
                </option>
              ))}
            </select>
          )}
          <select className="text-input" value={billingDay} onChange={(e) => setBillingDay(Number(e.target.value))}>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}日
              </option>
            ))}
          </select>
        </div>
      </Field>
      <Field label="開始日">
        <input type="date" className="text-input" value={startDate} onChange={(e) => setStartDate(e.target.value || today)} />
      </Field>
      {initial.id && (
        <label className="check-row toggle">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span>有効</span>
        </label>
      )}
      <div className="sheet-actions">
        <button className="btn-outline" onClick={onCancel}>
          戻る
        </button>
        <button
          className="btn-primary"
          disabled={!ok}
          onClick={() =>
            ok &&
            onSave({
              id: initial.id,
              name: subName.trim(),
              amount: amt,
              payer,
              splitMode: mode,
              shares,
              cycle,
              billingDay,
              billingMonth: cycle === 'yearly' ? billingMonth : undefined,
              startDate,
              active,
            })
          }
        >
          保存
        </button>
      </div>
      {onDelete && (
        <button className="btn-text danger" onClick={onDelete}>
          削除
        </button>
      )}
    </div>
  );
}
