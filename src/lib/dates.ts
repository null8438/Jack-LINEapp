const pad = (n: number) => String(n).padStart(2, '0');

export const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const realToday = () => toDateStr(new Date());

export const lastDayOfMonth = (y: number, m: number) => new Date(y, m, 0).getDate(); // m: 1-12

export const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(Math.min(d, lastDayOfMonth(y, m)))}`;

export function formatDate(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  const w = '日月火水木金土'[new Date(y, m - 1, d).getDay()];
  return `${m}/${d}(${w})`;
}

export function formatMonth(s: string) {
  const [y, m] = s.split('-').map(Number);
  return `${y}年${m}月`;
}

export const yen = (n: number) => `¥${Math.round(n).toLocaleString('ja-JP')}`;
