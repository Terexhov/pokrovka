export type Stage = 'small' | 'large';
export type Audience = 'kids' | 'adults';

export interface TelegramUser {
  id: number;
  username?: string;
  first_name?: string;
  language_code?: string;
}

export interface VisitBody {
  start_param?: string | null;
  user_agent?: string | null;
}

export interface MetricsResponse {
  total: number;
  last7Days: number;
  topStartParams: Array<{ startParam: string | null; count: number }>;
}
