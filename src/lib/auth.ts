import type { MemberId } from './types';

/*
 * ログイン
 * - VITE_LIFF_ID が未設定 → テスト用のモックログイン
 * - VITE_LIFF_ID を設定 → LIFF SDK で本物の LINE ログイン。LINE のアイコンと名前を使う
 */
export const LIFF_ID = (import.meta.env.VITE_LIFF_ID as string | undefined) || undefined;

export interface Session {
  member: MemberId;
  displayName: string;
  pictureUrl?: string;
  lineUserId?: string;
  mock: boolean;
}

export interface LineProfile {
  userId: string;
  displayName: string;
  pictureUrl?: string;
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

let ready: Promise<typeof import('@line/liff').default> | null = null;

/** LIFF を準備する（1回だけ） */
function getLiff() {
  ready ??= import('@line/liff').then(async ({ default: liff }) => {
    await liff.init({ liffId: LIFF_ID! });
    return liff;
  });
  return ready;
}

/** 起動時に呼ぶ。LINE にログイン済みならプロフィールを返す（LINE アプリ内では常にログイン済み） */
export async function initLine(): Promise<LineProfile | null> {
  if (!LIFF_ID) return null;
  // LINE から応答がないときに準備中のまま止まらないようにする
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 15000));
  const liff = await Promise.race([getLiff(), timeout]);
  if (!liff.isLoggedIn()) return null;
  const p = await liff.getProfile();
  return { userId: p.userId, displayName: p.displayName, pictureUrl: p.pictureUrl };
}

/** LINE のログイン画面へ（戻ってきたら initLine でプロフィールが取れる） */
export async function lineLogin() {
  const liff = await getLiff();
  // 招待リンク（?join=）から来たときも、ログイン後に同じ URL へ戻す
  if (!liff.isLoggedIn()) liff.login({ redirectUri: location.href });
}

export async function lineLogout() {
  if (!LIFF_ID) return;
  const liff = await getLiff();
  if (liff.isLoggedIn() && !liff.isInClient()) liff.logout();
}
