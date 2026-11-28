export type DeviceType = 'ios' | 'android' | 'desktop' | 'other';

export interface UserAgentInfo {
  device: DeviceType;
  browser: string;
  os: string;
}

const hasAny = (haystack: string, ...needles: string[]) => needles.some((needle) => haystack.includes(needle));

/**
 * Разбирает User-Agent (и подсказку Telegram WebApp.platform) в нормализованные
 * поля для аналитики. Значения пишутся в БД как есть и группируются в метриках.
 */
export function parseUserAgent(rawUserAgent?: string | null, platform?: string | null): UserAgentInfo {
  const ua = (rawUserAgent ?? '').toLowerCase();
  const pf = (platform ?? '').toLowerCase();

  let os = 'Другое';
  if (pf === 'ios' || hasAny(ua, 'iphone', 'ipad', 'ipod')) os = 'iOS';
  else if (pf === 'android' || ua.includes('android')) os = 'Android';
  else if (ua.includes('windows')) os = 'Windows';
  else if (hasAny(ua, 'macintosh', 'mac os x')) os = 'macOS';
  else if (ua.includes('linux')) os = 'Linux';

  let device: DeviceType = 'other';
  if (os === 'iOS') device = 'ios';
  else if (os === 'Android') device = 'android';
  else if (os === 'Windows' || os === 'macOS' || os === 'Linux') device = 'desktop';

  let browser = 'Другое';
  if (ua.includes('telegram')) browser = 'Telegram';
  else if (hasAny(ua, 'edg/', 'edgios', 'edga')) browser = 'Edge';
  else if (hasAny(ua, 'opr/', 'opera mini', 'opera')) browser = 'Opera';
  else if (ua.includes('yabrowser')) browser = 'Yandex';
  else if (ua.includes('samsungbrowser')) browser = 'Samsung';
  else if (hasAny(ua, 'firefox', 'fxios')) browser = 'Firefox';
  else if (hasAny(ua, 'crios', 'chrome', 'chromium')) browser = 'Chrome';
  else if (ua.includes('safari')) browser = 'Safari';
  else if (pf && !ua) browser = 'Telegram';

  return { device, browser, os };
}
