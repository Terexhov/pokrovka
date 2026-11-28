export type Stage = 'small' | 'large';
export type Audience = 'kids' | 'adults';

export interface TelegramUser {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  language_code?: string;
  is_premium?: boolean;
  is_bot?: boolean;
}

export interface VisitBody {
  start_param?: string | null;
  user_agent?: string | null;
  platform?: string | null;
  timezone?: string | null;
}

export interface EventBody {
  type?: string;
  play_id?: number | string | null;
  meta?: string | null;
  start_param?: string | null;
}
