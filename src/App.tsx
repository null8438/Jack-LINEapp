import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { IconPlus, IconSettings, IconWallet } from './components/icons';
import { Avatar } from './components/ui';
import { clearJoinParam, loadCreds, readJoinParam, saveCreds, type PairCreds } from './lib/api';
import { initLine, LIFF_ID, loadSession, lineLogout, saveSession, type Session } from './lib/auth';
import { yen } from './lib/dates';
import { AppProvider, useApp } from './lib/store';
import type { Member } from './lib/types';
import { AddTab } from './screens/AddTab';
import { LoginScreen, Splash } from './screens/LoginScreen';
import { SettingsTab } from './screens/SettingsTab';
import { PairScreen } from './screens/PairScreen';
import { SettleTab } from './screens/SettleTab';

type Tab = 'settle' | 'add' | 'settings';

/** 招待リンク（?join=）から開いたとき */
function initialJoin() {
  const j = readJoinParam();
  const c = loadCreds();
  if (j && c && j.id === c.id) {
    clearJoinParam(); // 自分のペアの招待リンク → そのまま使う
    return null;
  }
  return j;
}

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const [creds, setCreds] = useState<PairCreds | null>(loadCreds);
  // LINE ログインのときは LIFF の準備が終わってから URL を読む
  const [booting, setBooting] = useState(!!LIFF_ID);
  const [lineError, setLineError] = useState('');
  const [join, setJoin] = useState(() => (LIFF_ID ? null : initialJoin()));

  const update = (s: Session | null) => {
    saveSession(s);
    setSession(s);
  };

  useEffect(() => {
    if (!LIFF_ID) return;
    initLine()
      .then((p) => {
        if (!p) return;
        // LINE のアイコン・名前は毎回最新にする
        const prev = loadSession();
        const member = prev?.lineUserId === p.userId ? prev.member : (loadCreds()?.member ?? 'A');
        update({ member, displayName: p.displayName, pictureUrl: p.pictureUrl, lineUserId: p.userId, mock: false });
      })
      .catch(() => setLineError('LINEに接続できません'))
      .finally(() => {
        setJoin(initialJoin());
        setBooting(false);
      });
  }, []);

  if (booting) return <Splash />;
  if (!session) return <LoginScreen onLogin={update} error={lineError} />;

  if (!creds || join) {
    return (
      <PairScreen
        join={join}
        session={session}
        onCancel={
          creds
            ? () => {
                clearJoinParam();
                setJoin(null);
              }
            : undefined
        }
        onReady={(c) => {
          saveCreds(c);
          setCreds(c);
          clearJoinParam();
          setJoin(null);
          update({ ...session, member: c.member });
        }}
      />
    );
  }

  return (
    <AppProvider me={session.member} creds={creds} key={`${creds.id}:${session.member}`}>
      <Main
        session={session}
        onReset={() => {
          // ペアが消えた・使えなくなったとき：この端末のペア情報を消して最初から
          for (const k of [`futari-kaikei:cache:${creds.id}`, `futari-kaikei:pending:${creds.id}`]) localStorage.removeItem(k);
          saveCreds(null);
          setCreds(null);
        }}
        onLogout={async () => {
          await lineLogout();
          update(null);
        }}
      />
    </AppProvider>
  );
}

function Main({ session, onLogout, onReset }: { session: Session; onLogout: () => void; onReset: () => void }) {
  const { data, dispatch, me, them, summary, status, loaded } = useApp();
  // リンクを開いたら最初は追加タブ
  const [tab, setTab] = useState<Tab>('add');
  const [toast, setToast] = useState<string | null>(null);
  const [addKey, setAddKey] = useState(0);
  const timer = useRef<number | undefined>(undefined);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  // LINE のアイコン・名前を共有データに入れる（相手の画面にも出る）
  const mine = data.members[me];
  const theirs = data.members[them];
  useEffect(() => {
    const uid = session.lineUserId;
    if (!uid || !loaded) return;
    const patch: Partial<Member> = {};
    if (mine.lineUserId !== uid) {
      // はじめて紐付けるときだけ LINE の名前にする（あとで設定で変えた名前は上書きしない）
      patch.lineUserId = uid;
      if (session.displayName) patch.name = session.displayName.slice(0, 20);
    }
    if ((session.pictureUrl ?? '') !== (mine.pictureUrl ?? '')) patch.pictureUrl = session.pictureUrl ?? '';
    if (Object.keys(patch).length) dispatch({ type: 'updateMember', id: me, patch });
  }, [session, loaded, me, mine.lineUserId, mine.pictureUrl, theirs.lineUserId, dispatch]);

  const titles: Record<Tab, string> = { settle: '会計', add: '追加', settings: '設定' };

  if (status === 'denied') {
    return (
      <div className="login">
        <div className="login-hero">
          <div className="login-logo">¥</div>
          <h1>データが見つかりません</h1>
          <p>削除されたか、使えなくなりました</p>
        </div>
        <div className="login-actions">
          <button className="btn-primary" onClick={onReset}>
            最初からはじめる
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="pair">
          <Avatar member={mine} me />
          <Avatar member={theirs} />
        </div>
        <h1>{titles[tab]}</h1>
        {/* 会計タブは残高カードがあるので出さない */}
        <div className={`header-balance ${summary.net > 0 ? 'plus' : summary.net < 0 ? 'minus' : ''}`} hidden={tab === 'settle'}>
          {summary.net > 0 ? '+' : summary.net < 0 ? '−' : ''}
          {yen(Math.abs(summary.net))}
        </div>
      </header>
      {status === 'offline' && <div className="sync-banner">オフライン（つながったら送ります）</div>}

      <main>
        {tab === 'settle' && <SettleTab onToast={showToast} />}
        {tab === 'add' && (
          <AddTab
            key={addKey}
            onDone={(m) => {
              // 登録後も追加タブのまま。フォームを空にして続けて入力できるようにする
              showToast(m);
              setAddKey((k) => k + 1);
            }}
          />
        )}
        {tab === 'settings' && (
          <SettingsTab
            onToast={showToast}
            onLogout={onLogout}
          />
        )}
      </main>

      <nav className="tabbar">
        <TabButton active={tab === 'settle'} onClick={() => setTab('settle')} icon={<IconWallet />} label="会計" badge={summary.myOpen.length} />
        <button className={`tab tab-add ${tab === 'add' ? 'active' : ''}`} onClick={() => setTab('add')} aria-label="追加" aria-current={tab === 'add' ? 'page' : undefined}>
          <span className="add-circle">
            <IconPlus />
          </span>
          <span className="tab-label">追加</span>
        </button>
        <TabButton active={tab === 'settings'} onClick={() => setTab('settings')} icon={<IconSettings />} label="設定" />
      </nav>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function TabButton({ active, onClick, icon, label, badge }: { active: boolean; onClick: () => void; icon: ReactNode; label: string; badge?: number }) {
  return (
    <button className={`tab ${active ? 'active' : ''}`} onClick={onClick} aria-current={active ? 'page' : undefined}>
      <span className="tab-icon">
        {icon}
        {!!badge && <span className="badge">{badge}</span>}
      </span>
      <span className="tab-label">{label}</span>
    </button>
  );
}
