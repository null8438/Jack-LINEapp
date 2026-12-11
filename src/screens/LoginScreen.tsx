import { useState } from 'react';
import { LIFF_ID, lineLogin, type Session } from '../lib/auth';

export function LoginScreen({ onLogin, error }: { onLogin: (s: Session) => void; error?: string }) {
  const [busy, setBusy] = useState(false);

  // どちらの人か（A/B）はペアを作る・参加するときに決まる
  const login = async () => {
    if (LIFF_ID) {
      setBusy(true);
      await lineLogin().catch(() => setBusy(false)); // LINE のログイン画面へ移動する
      return;
    }
    onLogin({ member: 'A', displayName: '', mock: true });
  };

  return (
    <div className="login">
      <div className="login-hero">
        <div className="login-logo">¥</div>
        <h1>ふたり会計</h1>
        <p>2人の割り勘</p>
      </div>
      <div className="login-actions">
        {error && <p className="login-note error">{error}</p>}
        <button className="btn-line" onClick={login} disabled={busy}>
          <span className="line-mark">LINE</span>
          LINEでログイン
        </button>
        {!LIFF_ID && <p className="login-note">テスト版</p>}
      </div>
    </div>
  );
}

/** LINE の準備中 */
export function Splash() {
  return (
    <div className="login">
      <div className="login-hero">
        <div className="login-logo">¥</div>
        <h1>ふたり会計</h1>
      </div>
    </div>
  );
}
