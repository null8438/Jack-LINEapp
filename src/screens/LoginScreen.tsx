import { useState } from 'react';
import { LIFF_ID, lineLogin, type Session } from '../lib/auth';

export function LoginScreen({ onLogin }: { onLogin: (s: Session) => void }) {
  const [busy, setBusy] = useState(false);

  // どちらの人か（A/B）はペアを作る・参加するときに決まる
  const login = async () => {
    if (LIFF_ID) {
      setBusy(true);
      const s = await lineLogin('A');
      setBusy(false);
      if (s) onLogin(s);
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
        <button className="btn-line" onClick={login} disabled={busy}>
          <span className="line-mark">LINE</span>
          LINEでログイン
        </button>
        {!LIFF_ID && <p className="login-note">テスト版</p>}
      </div>
    </div>
  );
}
