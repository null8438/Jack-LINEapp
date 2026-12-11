import { ymd } from './dates';
import type { Subscription } from './types';

/** startDate 〜 today の間の引き落とし日を列挙する */
export function occurrences(sub: Subscription, today: string): string[] {
  const out: string[] = [];
  const [sy, sm] = sub.startDate.split('-').map(Number);
  const [ty] = today.split('-').map(Number);

  if (sub.cycle === 'monthly') {
    let y = sy;
    let m = sm;
    for (let i = 0; i < 1200; i++) {
      const d = ymd(y, m, sub.billingDay);
      if (d > today) break;
      if (d >= sub.startDate) out.push(d);
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
  } else {
    const bm = sub.billingMonth ?? sm;
    for (let y = sy; y <= ty; y++) {
      const d = ymd(y, bm, sub.billingDay);
      if (d > today) break;
      if (d >= sub.startDate) out.push(d);
    }
  }
  return out;
}

/** 次回の引き落とし日 */
export function nextOccurrence(sub: Subscription, today: string): string {
  const [ty] = today.split('-').map(Number);
  const far = `${ty + 2}-12-31`;
  return occurrences(sub, far).find((d) => d > today) ?? '';
}

export const subKey = (subId: string, date: string) => `${subId}@${date}`;

export const cycleLabel = (s: Pick<Subscription, 'cycle' | 'billingDay' | 'billingMonth'>) =>
  s.cycle === 'monthly' ? `毎月${s.billingDay}日` : `毎年${s.billingMonth}月${s.billingDay}日`;
