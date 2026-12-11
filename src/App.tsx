import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { IconPlus, IconSettings, IconWallet } from './components/icons';
import { Avatar } from './components/ui';
import { clearJoinParam, loadCreds, readJoinParam, saveCreds, type PairCreds } from './lib/api';
import { loadSession, lineLogout, saveSession, type Session } from './lib/auth';
import { formatDate, yen } from './lib/dates';
import { AppProvider, useApp } from './lib/store';
import { other } from './lib/types';
import { AddTab } from './screens/AddTab';
import { LoginScreen } from './screens/LoginScreen';
import { SettingsTab } from './screens/SettingsTab';
import { PairScreen } from './screens/PairScreen';
import { SettleTab } from './screens/SettleTab';

type Tab = 'settle' | 'add' | 'settings';

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const [creds, setCreds] = useState<PairCreds | null>(loadCreds);
  // 招待リンク（?join=）から開いたとき
  const [join, setJoin] = useState(() => {
    const j = readJoinParam();
    const c = loadCreds();
    if (j && c && j.id === c.id) {
      clearJoinParam(); // 自分のペアの招待リンク → そのまま使う
      return null;
    }
    return j;
  });

  const update = (s: Session | null) => {
    saveSession(s);
    setSession(s);
  };

  if (!session) return <LoginScreen onLogin={update} />;

  if (!creds || join) {
    return (
      <PairScreen
        join={join}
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
        onSwitchUser={() => update({ ...session, member: other(session.member), displayName: '', pictureUrl: undefined })}
        onLogout={async () => {
          await lineLogout();
          update(null);
        }}
      />
    </AppProvider>
  );
}

function Main({ session, onSwitchUser, onLogout }: { session: Session; onSwitchUser: () => void; onLogout: () => void }) {
  const { data, me, them, summary, status } = useApp();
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

  const titles: Record<Tab, string> = { settle: '会計', add: '追加', settings: '設定' };

  return (
    <div className="app">
      <header className="app-header">
        <div className="pair">
          <Avatar name={data.members[me].name} url={session.pictureUrl} me />
          <Avatar name={data.members[them].name} />
        </div>
        <h1>{titles[tab]}</h1>
        {/* 会計タブは残高カードがあるので出さない */}
        <div className={`header-balance ${summary.net > 0 ? 'plus' : summary.net < 0 ? 'minus' : ''}`} hidden={tab === 'settle'}>
          {summary.net > 0 ? '+' : summary.net < 0 ? '−' : ''}
          {yen(Math.abs(summary.net))}
        </div>
      </header>
      {(status === 'offline' || status === 'denied') && (
        <div className="sync-banner">{status === 'offline' ? 'オフライン（つながったら送ります）' : '接続できません'}</div>
      )}
      {data.debugToday && <div className="debug-banner">テスト日付 {formatDate(data.debugToday)}</div>}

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
            session={session}
            onToast={showToast}
            onSwitchUser={() => {
              onSwitchUser();
            }}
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
