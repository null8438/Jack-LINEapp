import { useState } from 'react';
import { LIFF_ID, lineLogin, type Session } from '../lib/auth';
import type { MemberId } from '../lib/types';

export function LoginScreen({ onLogin }: { onLogin: (s: Session) => void }) {
  const [step, setStep] = useState<'top' | 'pick'>('top');
  const [busy, setBusy] = useState(false);

  const login = async (member: MemberId) => {
    if (LIFF_ID) {
      setBusy(true);
      const s = await lineLogin(member);
      setBusy(false);
      if (s) onLogin(s);
      return;
    }
    onLogin({ member, displayName: member === 'A' ? 'たくみ' : 'パートナー', mock: true });
  };

  return (
    <div className="login">
      <div className="login-hero">
        <div className="login-logo">¥</div>
        <h1>ふたり会計</h1>
        <p>2人の立替・割り勘・サブスクを
          <br />
          かんたんに精算</p>
      </div>

      {step === 'top' ? (
        <div className="login-actions">
          <button className="btn-line" onClick={() => setStep('pick')} disabled={busy}>
            <span className="line-mark">LINE</span>
            LINEでログイン
          </button>
          {!LIFF_ID && <p className="login-note">テスト版：実際のLINE認証は行いません</p>}
        </div>
      ) : (
        <div className="login-actions">
          <p className="login-pick-title">どちらのユーザーとして使いますか？</p>
          <button className="btn-outline" onClick={() => login('A')}>
            ユーザーA（たくみ）
          </button>
          <button className="btn-outline" onClick={() => login('B')}>
            ユーザーB（パートナー）
          </button>
          <button className="btn-text" onClick={() => setStep('top')}>
            戻る
          </button>
          <p className="login-note">
            本番ではLINEアカウントと招待リンクで自動的にペアになります。
            <br />
            テストでは設定タブからいつでも切り替えできます。
          </p>
        </div>
      )}
    </div>
  );
}
