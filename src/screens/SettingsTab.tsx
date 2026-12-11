import { useState } from 'react';
import { AmountInput, Avatar, Empty, Field, Segmented, Sheet, SplitPicker } from '../components/ui';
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
  const { data, dispatch, me, them, today, name } = useApp();
  const [editing, setEditing] = useState<Partial<Subscription> | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="tab-body">
      <section className="card profile">
        <Avatar name={data.members[me].name} url={session.pictureUrl} me />
        <div>
          <div className="profile-name">{data.members[me].name}</div>
          <div className="muted small">{session.mock ? 'テストログイン中' : 'LINEでログイン中'}</div>
        </div>
      </section>

      <section className="card">
        <div className="card-title">メンバー</div>
        {(['A', 'B'] as MemberId[]).map((id) => (
          <Field key={id} label={id === me ? 'あなたの表示名' : 'パートナーの表示名'}>
            <input
              className="text-input"
              value={data.members[id].name}
              maxLength={12}
              onChange={(e) => dispatch({ type: 'updateMember', id, patch: { name: e.target.value } })}
            />
          </Field>
        ))}
        <button className="btn-outline" onClick={() => onToast('招待リンクは本番版で使えます')}>
          LINEでパートナーを招待
        </button>
      </section>

      <section className="card">
        <div className="card-title-row">
          <div className="card-title">サブスク</div>
          <button className="btn-small" onClick={() => setEditing({})}>
            ＋ サブスク追加
          </button>
        </div>
        {data.subscriptions.length === 0 ? (
          <Empty icon="↻">
            2人で使っていて片方が払っているサブスクを登録すると、
            <br />
            引き落とし日に自動で立替が追加されます
          </Empty>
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
                      {cycleLabel(s)}・{data.members[s.payer].name}が支払い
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
        <div className="card-title">テスト用ツール</div>
        <button className="btn-outline" onClick={onSwitchUser}>
          {data.members[them].name}の画面に切り替える
        </button>
        <Field label="今日の日付（サブスクの自動計上を確認）" hint={data.debugToday ? '日付をシミュレーション中' : '実際の日付を使用中'}>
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
            onToast('サンプルデータを入れました');
          }}
        >
          サンプルデータを入れる
        </button>
        <button className="btn-danger-outline" onClick={() => setConfirmReset(true)}>
          データをすべて削除
        </button>
      </section>

      <button className="btn-text logout" onClick={onLogout}>
        ログアウト
      </button>

      <Sheet open={confirmReset} onClose={() => setConfirmReset(false)} title="データをすべて削除">
        <p>立替・会計・サブスクの記録をすべて削除します。元に戻せません。</p>
        <div className="sheet-actions">
          <button className="btn-outline" onClick={() => setConfirmReset(false)}>
            キャンセル
          </button>
          <button
            className="btn-danger"
            onClick={() => {
              dispatch({ type: 'reset' });
              setConfirmReset(false);
              onToast('削除しました');
            }}
          >
            削除する
          </button>
        </div>
      </Sheet>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'サブスクを編集' : 'サブスク追加'}>
        {editing && (
          <SubscriptionForm
            initial={editing}
            onCancel={() => setEditing(null)}
            onSave={(sub) => {
              dispatch({ type: 'saveSubscription', sub });
              setEditing(null);
              onToast(editing.id ? '保存しました' : `「${sub.name}」を追加しました`);
            }}
            onDelete={
              editing.id
                ? () => {
                    dispatch({ type: 'deleteSubscription', id: editing.id! });
                    setEditing(null);
                    onToast('サブスクを削除しました（登録済みの立替は残ります）');
                  }
                : undefined
            }
            defaultPayer={me}
            today={today}
            name={name}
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
  name,
}: {
  initial: Partial<Subscription>;
  onSave: (s: Omit<Subscription, 'id' | 'createdAt'> & { id?: string }) => void;
  onCancel: () => void;
  onDelete?: () => void;
  defaultPayer: MemberId;
  today: string;
  name: (id: MemberId) => string;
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
      <Field label="サブスク名">
        <input className="text-input" placeholder="例：Netflix、Spotify" value={subName} maxLength={40} onChange={(e) => setSubName(e.target.value)} />
      </Field>
      <Field label="金額">
        <AmountInput value={amount} onChange={setAmount} />
      </Field>
      <Field label="支払う人">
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
      <Field label="周期">
        <Segmented
          value={cycle}
          onChange={setCycle}
          options={[
            { value: 'monthly', label: '毎月' },
            { value: 'yearly', label: '毎年' },
          ]}
        />
      </Field>
      <Field label="引き落とし日" hint="29〜31日は、その日がない月は月末になります">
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
      <Field label="開始日" hint="開始日以降の引き落とし日に、自動で立替が登録されます">
        <input type="date" className="text-input" value={startDate} onChange={(e) => setStartDate(e.target.value || today)} />
      </Field>
      {initial.id && (
        <label className="check-row toggle">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span>有効（オフにすると自動登録を停止）</span>
        </label>
      )}
      <div className="sheet-actions">
        <button className="btn-outline" onClick={onCancel}>
          キャンセル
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
          このサブスクを削除
        </button>
      )}
    </div>
  );
}
