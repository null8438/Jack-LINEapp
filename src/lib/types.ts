export type MemberId = 'A' | 'B';
export const MEMBER_IDS: MemberId[] = ['A', 'B'];
export const other = (id: MemberId): MemberId => (id === 'A' ? 'B' : 'A');

export interface Member {
  id: MemberId;
  name: string;
  /** LINEログイン時に紐付くユーザーID（本番用） */
  lineUserId?: string;
  pictureUrl?: string;
}

/** 割り方。half=2人で割る / A,B=その人が全額負担 / custom=金額指定 */
export type SplitMode = 'half' | MemberId | 'custom';

export type Shares = Record<MemberId, number>;

export interface Expense {
  id: string;
  seq: number;
  title: string;
  amount: number;
  payer: MemberId;
  splitMode: SplitMode;
  /** 各自の負担額。合計 = amount */
  shares: Shares;
  /** 支払日 YYYY-MM-DD */
  date: string;
  createdAt: string;
  subscriptionId?: string;
}

export type PaymentKind = 'amount' | 'select' | 'full' | 'offset';

export interface Payment {
  id: string;
  seq: number;
  kind: PaymentKind;
  /** offset の場合は使わない */
  from: MemberId;
  to: MemberId;
  amount: number;
  /** kind=select のとき対象の expense id */
  targetIds?: string[];
  date: string;
  createdAt: string;
}

export type Cycle = 'monthly' | 'yearly';

export interface Subscription {
  id: string;
  name: string;
  amount: number;
  payer: MemberId;
  splitMode: SplitMode;
  shares: Shares;
  cycle: Cycle;
  /** 引き落とし日 1-31（月末より大きい場合は月末） */
  billingDay: number;
  /** cycle=yearly のときの引き落とし月 1-12 */
  billingMonth?: number;
  /** 開始日 YYYY-MM-DD */
  startDate: string;
  active: boolean;
  createdAt: string;
}

export interface AppData {
  version: 1;
  members: Record<MemberId, Member>;
  expenses: Expense[];
  payments: Payment[];
  subscriptions: Subscription[];
  /** 生成済みサブスク請求のキー（削除しても再生成しないため） */
  subGeneratedKeys: string[];
  seq: number;
  /** テスト用：今日の日付を上書き */
  debugToday?: string;
}
