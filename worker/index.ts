import { applyAction, initialData, syncSubscriptions, type Action } from '../src/lib/core';
import type { AppData } from '../src/lib/types';
import { STATIC } from './static.gen';

/*
 * ふたり会計 API（Cloudflare Worker + D1）
 *   POST /api/pairs           ペアを作る → { id, secret, version, data }
 *   GET  /api/pair            最新を取得（?today=YYYY-MM-DD&since=版）
 *   POST /api/pair/actions    変更を反映 { actions, today } → { version, data }
 * 認証: Authorization: Bearer <id>.<secret>
 * それ以外のパスはアプリ本体（ビルド時に埋め込んだ静的ファイル）を返す。
 */

// Env（DB, ASSETS）の型は worker-configuration.d.ts（npx wrangler types で生成）

interface PairRow {
  id: string;
  secret_hash: string;
  data: string;
  version: number;
}

const MAX_BODY = 1_000_000;
const MAX_DATA = 1_800_000; // D1 の1行の上限（約2MB）より少し小さく
const MAX_ACTIONS = 200;

const ACTION_TYPES = new Set<Action['type']>([
  'addExpense',
  'deleteExpense',
  'updateExpense',
  'updatePayment',
  'addPayment',
  'deletePayment',
  'saveSubscription',
  'deleteSubscription',
  'updateMember',
  'loadSample',
  'reset',
]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
const err = (status: number, error: string) => json({ error }, status);

const randomId = (bytes: number) => {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

async function sha256(s: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** 長さに関係なく同じ時間で比較する */
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** 日本時間の今日 */
const jstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

/** 端末から送られた「今日」（テスト用に日付を変えられる）。おかしな値なら日本時間の今日 */
const todayFrom = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : jstToday());

async function readBody<T>(req: Request): Promise<T | null> {
  const text = await req.text();
  if (text.length > MAX_BODY) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** 端末から来たデータを、最低限の形に整える（debugToday は端末だけのもの） */
function sanitizeData(d: unknown): AppData {
  const base = initialData();
  if (!d || typeof d !== 'object') return base;
  const x = d as Partial<AppData>;
  return {
    ...base,
    members: x.members && x.members.A && x.members.B ? x.members : base.members,
    expenses: Array.isArray(x.expenses) ? x.expenses : [],
    payments: Array.isArray(x.payments) ? x.payments : [],
    subscriptions: Array.isArray(x.subscriptions) ? x.subscriptions : [],
    subGeneratedKeys: Array.isArray(x.subGeneratedKeys) ? x.subGeneratedKeys : [],
    seq: typeof x.seq === 'number' ? x.seq : 0,
  };
}

async function auth(req: Request, env: Env): Promise<PairRow | Response> {
  const m = /^Bearer ([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(req.headers.get('Authorization') ?? '');
  if (!m) return err(401, 'unauthorized');
  const row = await env.DB.prepare('SELECT id, secret_hash, data, version FROM pairs WHERE id = ?').bind(m[1]).first<PairRow>();
  if (!row || !safeEqual(row.secret_hash, await sha256(m[2]))) return err(401, 'unauthorized');
  return row;
}

/** 楽観的ロック：読んだ版のままなら保存。誰かが先に保存していたら false */
async function save(env: Env, id: string, version: number, data: AppData) {
  const text = JSON.stringify({ ...data, debugToday: undefined });
  if (text.length > MAX_DATA) throw new Error('data too large');
  const res = await env.DB.prepare('UPDATE pairs SET data = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?')
    .bind(text, new Date().toISOString(), id, version)
    .run();
  return res.meta.changes === 1;
}

async function handleApi(req: Request, env: Env, url: URL): Promise<Response> {
  // ペアを作る
  if (url.pathname === '/api/pairs' && req.method === 'POST') {
    const body = await readBody<{ data?: unknown }>(req);
    if (!body) return err(400, 'bad request');
    const id = randomId(9);
    const secret = randomId(24);
    const data = sanitizeData(body.data);
    const now = new Date().toISOString();
    await env.DB.prepare('INSERT INTO pairs (id, secret_hash, data, version, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)')
      .bind(id, await sha256(secret), JSON.stringify(data), now, now)
      .run();
    return json({ id, secret, version: 1, data });
  }

  // 最新を取得（サブスクの引き落とし日が来ていれば、ここで登録して保存）
  if (url.pathname === '/api/pair' && req.method === 'GET') {
    const today = todayFrom(url.searchParams.get('today'));
    for (let attempt = 0; attempt < 5; attempt++) {
      const row = await auth(req, env);
      if (row instanceof Response) return row;
      const data = JSON.parse(row.data) as AppData;
      const synced = syncSubscriptions(data, today);
      if (synced === data) {
        const since = Number(url.searchParams.get('since'));
        if (url.searchParams.has('since') && since === row.version) return json({ version: row.version });
        return json({ version: row.version, data });
      }
      if (await save(env, row.id, row.version, synced)) return json({ version: row.version + 1, data: synced });
    }
    return err(409, 'conflict');
  }

  // 変更を反映
  if (url.pathname === '/api/pair/actions' && req.method === 'POST') {
    const body = await readBody<{ actions?: unknown; today?: unknown }>(req);
    if (!body || !Array.isArray(body.actions) || body.actions.length > MAX_ACTIONS) return err(400, 'bad request');
    const actions = body.actions as Action[];
    if (!actions.every((a) => a && typeof a === 'object' && ACTION_TYPES.has(a.type))) return err(400, 'bad action');
    const today = todayFrom(body.today);
    // 同時に保存されたら読み直してやり直す
    for (let attempt = 0; attempt < 5; attempt++) {
      const row = await auth(req, env);
      if (row instanceof Response) return row;
      let data = JSON.parse(row.data) as AppData;
      try {
        for (const a of actions) data = applyAction(data, a, today);
      } catch {
        return err(400, 'bad action');
      }
      if (await save(env, row.id, row.version, data)) return json({ version: row.version + 1, data });
    }
    return err(409, 'conflict');
  }

  return err(404, 'not found');
}

/** アプリ本体。見つからないパスは index.html（画面の切り替えは端末側で行う） */
function serveStatic(url: URL): Response {
  const hit = STATIC[url.pathname];
  if (!hit && url.pathname.startsWith('/assets/')) return new Response('Not found', { status: 404 });
  const file = hit ?? STATIC['/index.html'];
  return new Response(file.body, {
    headers: {
      'Content-Type': file.type,
      // /assets/ はファイル名に内容のハッシュが入るので長くキャッシュしてよい
      'Cache-Control': url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(req, env, url);
      } catch (e) {
        console.error(e);
        return err(500, 'server error');
      }
    }
    return serveStatic(url);
  },
} satisfies ExportedHandler<Env>;
