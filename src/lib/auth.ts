import type { MemberId } from './types';

/*
 * ログイン
 * - VITE_LIFF_ID が未設定 → テスト用のモックログイン（A / B どちらとして入るか選ぶ）
 * - VITE_LIFF_ID を設定 → LIFF SDK で本物の LINE ログイン
 *   （本番では LINE の userId をサーバー側でペア(A/B)に紐付ける）
 */
export const LIFF_ID = import.meta.env.VITE_LIFF_ID as string | undefined;

export interface Session {
  member: MemberId;
  displayName: string;
  pictureUrl?: string;
  lineUserId?: string;
  mock: boolean;
}

const SESSION_KEY = 'futari-kaikei:session';

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function saveSession(s: Session | null) {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* 保存できない環境では無視 */
  }
}

export async function lineLogin(member: MemberId): Promise<Session | null> {
  if (!LIFF_ID) return null;
  const { default: liff } = await import('@line/liff');
  await liff.init({ liffId: LIFF_ID });
  if (!liff.isLoggedIn()) {
    liff.login();
    return null; // リダイレクトされる
  }
  const p = await liff.getProfile();
  return { member, displayName: p.displayName, pictureUrl: p.pictureUrl, lineUserId: p.userId, mock: false };
}

export async function lineLogout() {
  if (!LIFF_ID) return;
  const { default: liff } = await import('@line/liff');
  if (liff.isLoggedIn()) liff.logout();
}
