import { LIFF_ID } from './auth';
import type { Action } from './core';
import type { AppData, MemberId } from './types';

/*
 * Cloudflare Worker の API（/api/*）を呼ぶ。
 * ペア（2人のデータ）は id と secret で識別する。secret は招待リンクにだけ載せ、サーバーにはハッシュで保存される。
 */

export interface PairCreds {
  id: string;
  secret: string;
  member: MemberId;
}

export interface Snapshot {
  version: number;
  data: AppData;
}

const CREDS_KEY = 'futari-kaikei:pair';

export function loadCreds(): PairCreds | null {
  try {
    const raw = localStorage.getItem(CREDS_KEY);
    return raw ? (JSON.parse(raw) as PairCreds) : null;
  } catch {
    return null;
  }
}

export function saveCreds(c: PairCreds | null) {
  try {
    if (c) localStorage.setItem(CREDS_KEY, JSON.stringify(c));
    else localStorage.removeItem(CREDS_KEY);
  } catch {
    /* 保存できない環境では無視 */
  }
}

/** 招待リンク：?join=<id>.<secret> */
/** 招待リンク。LINE ログインがあるときは LINE の中でアプリとして開く URL にする */
export const inviteUrl = (c: Pick<PairCreds, 'id' | 'secret'>) =>
  `${LIFF_ID ? `https://liff.line.me/${LIFF_ID}` : `${location.origin}${location.pathname}`}?join=${encodeURIComponent(`${c.id}.${c.secret}`)}`;

export function readJoinParam(): { id: string; secret: string } | null {
  const q = new URLSearchParams(location.search);
  let v = q.get('join');
  // LINE から開いた直後は ?liff.state=%3Fjoin%3D... の形で届くことがある
  const st = q.get('liff.state');
  if (!v && st) v = new URLSearchParams(st.slice(st.indexOf('?') + 1)).get('join');
  if (!v) return null;
  const i = v.indexOf('.');
  if (i <= 0) return null;
  return { id: v.slice(0, i), secret: v.slice(i + 1) };
}

export function clearJoinParam() {
  const u = new URL(location.href);
  u.searchParams.delete('join');
  history.replaceState(null, '', u.toString());
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit & { creds?: Pick<PairCreds, 'id' | 'secret'> } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (init.creds) headers.set('Authorization', `Bearer ${init.creds.id}.${init.creds.secret}`);
  const res = await fetch(`/api${path}`, { ...init, headers });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      msg = ((await res.json()) as { error?: string }).error ?? msg;
    } catch {
      /* JSON でない */
    }
    throw new ApiError(res.status, msg);
  }
  return (await res.json()) as T;
}

export const api = {
  /** 新しいペアを作る（今の端末のデータを最初のデータにする） */
  createPair: (data: AppData) =>
    call<Snapshot & { id: string; secret: string }>('/pairs', { method: 'POST', body: JSON.stringify({ data }) }),

  /** 最新を取得。since と同じ版なら data を省略して返す */
  get: (creds: PairCreds, today: string, since?: number) =>
    call<{ version: number; data?: AppData }>(`/pair?today=${today}${since != null ? `&since=${since}` : ''}`, { creds }),

  /** 変更を送る */
  send: (creds: PairCreds, actions: Action[], today: string) =>
    call<Snapshot>('/pair/actions', { method: 'POST', creds, body: JSON.stringify({ actions, today }) }),
};
