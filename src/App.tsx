import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { IconHistory, IconPlus, IconSettings, IconWallet } from './components/icons';
import { Avatar } from './components/ui';
import { loadSession, lineLogout, saveSession, type Session } from './lib/auth';
import { yen } from './lib/dates';
import { AppProvider, useApp } from './lib/store';
import { other } from './lib/types';
import { AddTab } from './screens/AddTab';
import { HistoryTab } from './screens/HistoryTab';
import { LoginScreen } from './screens/LoginScreen';
import { SettingsTab } from './screens/SettingsTab';
import { SettleTab } from './screens/SettleTab';

type Tab = 'settle' | 'add' | 'history' | 'settings';

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);

  const update = (s: Session | null) => {
    saveSession(s);
    setSession(s);
  };

  if (!session) return <LoginScreen onLogin={update} />;

  return (
    <AppProvider me={session.member} key={session.member}>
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
  const { data, me, them, summary } = useApp();
  const [tab, setTab] = useState<Tab>('settle');
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  const titles: Record<Tab, string> = { settle: '会計', add: '追加', history: '履歴', settings: '設定' };

  return (
    <div className="app">
      <header className="app-header">
        <div className="pair">
          <Avatar name={data.members[me].name} url={session.pictureUrl} me />
          <Avatar name={data.members[them].name} />
        </div>
        <h1>{titles[tab]}</h1>
        <div className={`header-balance ${summary.net > 0 ? 'plus' : summary.net < 0 ? 'minus' : ''}`}>
          {summary.net > 0 ? '+' : summary.net < 0 ? '−' : ''}
          {yen(Math.abs(summary.net))}
        </div>
      </header>
      {data.debugToday && <div className="debug-banner">テスト中：今日を {data.debugToday} として表示</div>}

      <main>
        {tab === 'settle' && <SettleTab onToast={showToast} />}
        {tab === 'add' && (
          <AddTab
            onDone={(m) => {
              showToast(m);
              setTab('settle');
            }}
          />
        )}
        {tab === 'history' && <HistoryTab onToast={showToast} />}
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

      {tab !== 'add' && (
        <button className="fab" aria-label="追加" onClick={() => setTab('add')}>
          ＋
        </button>
      )}

      <nav className="tabbar">
        <TabButton active={tab === 'settle'} onClick={() => setTab('settle')} icon={<IconWallet />} label="会計" badge={summary.myOpen.length} />
        <TabButton active={tab === 'add'} onClick={() => setTab('add')} icon={<IconPlus />} label="追加" />
        <TabButton active={tab === 'history'} onClick={() => setTab('history')} icon={<IconHistory />} label="履歴" />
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
