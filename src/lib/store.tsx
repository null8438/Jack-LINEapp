import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, type PairCreds, type Snapshot } from './api';
import { applyAction, initialData, syncSubscriptions, uid, type Action } from './core';
import { realToday } from './dates';
import { computeLedger, summarize, type Ledger, type Summary } from './ledger';
import type { AppData, MemberId } from './types';
import { other } from './types';

export type { Action } from './core';

/*
 * データはサーバー（Cloudflare D1）が正。
 * 端末では「サーバーの最新」に「まだ送れていない変更」を重ねて表示する（すぐ反映・オフラインでも操作可）。
 * 送れていない変更は端末に保存し、つながったら順に送る。相手の変更は定期的に取りに行く。
 */

export type SyncStatus = 'ok' | 'syncing' | 'offline' | 'denied';

const POLL_MS = 8000;
const RETRY_MS = 5000;

const keys = (pairId: string) => ({
  cache: `futari-kaikei:cache:${pairId}`,
  pending: `futari-kaikei:pending:${pairId}`,
});
const DEBUG_TODAY_KEY = 'futari-kaikei:debugToday';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, v: unknown) {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* 保存できない環境ではメモリ上だけで動く */
  }
}

/** 端末側で id と時刻を付けてから送る（端末とサーバーで同じ id になる） */
function stamp(a: Action): Action {
  const at = new Date().toISOString();
  if (a.type === 'addExpense' || a.type === 'addPayment') return { ...a, id: a.id ?? uid(), at: a.at ?? at };
  if (a.type === 'saveSubscription' && !a.sub.id) return { ...a, newId: a.newId ?? uid(), at: a.at ?? at };
  return a;
}

interface Ctx {
  data: AppData;
  dispatch: (a: Action) => void;
  me: MemberId;
  them: MemberId;
  today: string;
  ledger: Ledger;
  summary: Summary;
  name: (id: MemberId) => string;
  status: SyncStatus;
  creds: PairCreds;
  refresh: () => void;
  /** サーバーから一度でも読み込めたか */
  loaded: boolean;
}

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ me, creds, children }: { me: MemberId; creds: PairCreds; children: ReactNode }) {
  const k = keys(creds.id);
  const [server, setServer] = useState<Snapshot>(() => readJson(k.cache, { version: 0, data: initialData() }));
  const [pending, setPending] = useState<Action[]>(() => readJson(k.pending, []));
  const [debugToday, setDebugToday] = useState<string | undefined>(() => readJson(DEBUG_TODAY_KEY, undefined));
  const [status, setStatus] = useState<SyncStatus>('syncing');
  const today = debugToday || realToday();

  // 最新の値を非同期処理から読むための参照
  const ref = useRef({ server, pending, today, inflight: false });
  ref.current.server = server;
  ref.current.pending = pending;
  ref.current.today = today;

  useEffect(() => writeJson(k.cache, server), [k.cache, server]);
  useEffect(() => writeJson(k.pending, pending.length ? pending : null), [k.pending, pending]);
  useEffect(() => writeJson(DEBUG_TODAY_KEY, debugToday ?? null), [debugToday]);

  const fail = useCallback((e: unknown) => {
    setStatus(e instanceof ApiError && (e.status === 401 || e.status === 404) ? 'denied' : 'offline');
  }, []);

  /** まだ送れていない変更をまとめて送る */
  const flush = useCallback(async () => {
    const r = ref.current;
    if (r.inflight || r.pending.length === 0) return;
    r.inflight = true;
    const batch = r.pending;
    setStatus('syncing');
    try {
      const snap = await api.send(creds, batch, r.today);
      setServer(snap);
      setPending((p) => p.slice(batch.length));
      setStatus('ok');
    } catch (e) {
      fail(e);
    } finally {
      r.inflight = false;
    }
  }, [creds, fail]);

  /** 相手の変更を取りに行く */
  const pull = useCallback(
    async (full = false) => {
      const r = ref.current;
      if (r.inflight || r.pending.length) return;
      r.inflight = true;
      try {
        const res = await api.get(creds, r.today, full ? undefined : r.server.version);
        if (res.data) setServer({ version: res.version, data: res.data });
        setStatus('ok');
      } catch (e) {
        fail(e);
      } finally {
        r.inflight = false;
      }
    },
    [creds, fail],
  );

  // 変更があれば送る。失敗したら少し待って再送
  useEffect(() => {
    if (!pending.length) return;
    if (status === 'offline' || status === 'denied') {
      const t = window.setTimeout(flush, RETRY_MS);
      return () => window.clearTimeout(t);
    }
    void flush();
  }, [pending, status, flush]);

  // 起動時・日付変更時に取得し、その後は定期的に取りに行く
  useEffect(() => {
    void pull(true);
  }, [pull, today]);
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') void pull();
    };
    const t = window.setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('online', tick);
    };
  }, [pull]);

  const dispatch = useCallback((a: Action) => {
    if (a.type === 'setDebugToday') {
      setDebugToday(a.date || undefined);
      return;
    }
    setPending((p) => [...p, stamp(a)]);
  }, []);

  const data = useMemo(() => {
    let d: AppData = { ...server.data, debugToday };
    for (const a of pending) d = applyAction(d, a, today);
    return syncSubscriptions(d, today);
  }, [server, pending, debugToday, today]);

  const value = useMemo<Ctx>(() => {
    const ledger = computeLedger(data.expenses, data.payments);
    return {
      data,
      dispatch,
      me,
      them: other(me),
      today,
      ledger,
      summary: summarize(ledger, me),
      name: (id) => (id === me ? '自分' : data.members[id].name),
      status: pending.length && status === 'ok' ? 'syncing' : status,
      creds,
      refresh: () => void pull(true),
      loaded: server.version > 0,
    };
  }, [data, dispatch, me, today, status, pending.length, creds, pull, server.version]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error('AppProvider missing');
  return c;
}

/** 旧テスト版（端末だけに保存）のデータ。ペアを作るときに引き継ぐ */
export function legacyLocalData(): AppData | null {
  const d = readJson<AppData | null>('futari-kaikei:data:v1', null);
  if (!d) return null;
  const { debugToday: _drop, ...rest } = d;
  return { ...initialData(), ...rest };
}
