import { useEffect, useState } from 'react';
import { Invite } from '../components/Invite';
import { api, type PairCreds } from '../lib/api';
import { initialData } from '../lib/core';
import { legacyLocalData } from '../lib/store';
import type { AppData, MemberId } from '../lib/types';

/**
 * ペア（2人）の設定。
 * - 招待リンクから開いた → どちらとして参加するか選ぶ
 * - それ以外 → 新しく始めて、相手に招待リンクを送る
 */
export function PairScreen({
  join,
  onReady,
  onCancel,
}: {
  join: { id: string; secret: string } | null;
  onReady: (c: PairCreds) => void;
  onCancel?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [joinData, setJoinData] = useState<AppData | null>(null);
  const [created, setCreated] = useState<PairCreds | null>(null);

  useEffect(() => {
    if (!join) return;
    api
      .get({ ...join, member: 'B' }, new Date().toISOString().slice(0, 10))
      .then((r) => setJoinData(r.data ?? null))
      .catch(() => setError('招待リンクが無効です'));
  }, [join]);

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await api.createPair(legacyLocalData() ?? initialData());
      setCreated({ id: r.id, secret: r.secret, member: 'A' });
    } catch {
      setError('つながりません。もう一度お試しください');
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <div className="login">
        <div className="login-hero">
          <div className="login-logo">¥</div>
          <h1>パートナーを招待</h1>
        </div>
        <div className="login-actions">
          <Invite creds={created} />
          <button className="btn-text" onClick={() => onReady(created)}>
            あとで
          </button>
        </div>
      </div>
    );
  }

  if (join) {
    const pick = (member: MemberId) => onReady({ ...join, member });
    return (
      <div className="login">
        <div className="login-hero">
          <div className="login-logo">¥</div>
          <h1>招待されています</h1>
          <p>{joinData ? `${joinData.members.A.name} とのふたり会計` : error || '読み込み中…'}</p>
        </div>
        <div className="login-actions">
          {joinData && (
            <>
              <p className="login-pick-title">あなたはどちら？</p>
              <button className="btn-primary" onClick={() => pick('B')}>
                {joinData.members.B.name}
              </button>
              <button className="btn-outline" onClick={() => pick('A')}>
                {joinData.members.A.name}
              </button>
            </>
          )}
          {onCancel && (
            <button className="btn-text" onClick={onCancel}>
              参加しない
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="login">
      <div className="login-hero">
        <div className="login-logo">¥</div>
        <h1>ふたり会計</h1>
        <p>はじめて使う人が「はじめる」を押して、相手に招待リンクを送ってください</p>
      </div>
      <div className="login-actions">
        {error && <p className="login-note error">{error}</p>}
        <button className="btn-primary" onClick={start} disabled={busy}>
          {busy ? '準備中…' : 'はじめる'}
        </button>
        <p className="login-note">招待された人は、届いたリンクから開いてください</p>
      </div>
    </div>
  );
}
