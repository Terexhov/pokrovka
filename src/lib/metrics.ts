import { prisma } from './prisma';

const DAY = 24 * 60 * 60 * 1000;
const RAW_LIMIT = 20_000;

const pad = (value: number) => String(value).padStart(2, '0');
const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const toPercent = (part: number, total: number) => (total > 0 ? Number(((part / total) * 100).toFixed(1)) : 0);

export interface BreakdownRow {
  label: string;
  count: number;
}

export interface DailyRow {
  date: string;
  visits: number;
  unique: number;
}

export interface HourlyRow {
  hour: number;
  visits: number;
}

export interface PlayStat {
  playId: number;
  title: string;
  startsAt: string | null;
  published: boolean;
  views: number;
  clicks: number;
  deeplinks: number;
  conversion: number;
}

export interface EventStat {
  type: string;
  count: number;
}

export interface FilterStat {
  filter: string;
  count: number;
}

export interface SourceStat {
  startParam: string;
  label: string;
  visits: number;
  unique: number;
}

export interface UserStat {
  telegramId: string;
  name: string;
  username: string | null;
  visits: number;
  firstSeen: string;
  lastSeen: string;
  isPremium: boolean;
}

export interface VisitRow {
  id: number;
  createdAt: string;
  telegramId: string | null;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  languageCode: string | null;
  isPremium: boolean;
  platform: string | null;
  device: string | null;
  browser: string | null;
  os: string | null;
  timezone: string | null;
  ip: string | null;
  startParam: string | null;
  userAgent: string | null;
}

export interface EventRow {
  id: number;
  createdAt: string;
  telegramId: string | null;
  type: string;
  playId: number | null;
  playTitle: string | null;
  meta: string | null;
  startParam: string | null;
}

export interface MetricsSummary {
  totalVisits: number;
  todayVisits: number;
  visits7Days: number;
  visits30Days: number;
  uniqueUsers: number;
  uniqueUsers7Days: number;
  uniqueUsers30Days: number;
  premiumUsers: number;
  premiumShare: number;
  newUsers7Days: number;
  newUsers30Days: number;
  returningUsers30Days: number;
  avgVisitsPerUser: number;
  playViews: number;
  buyClicks: number;
  conversionRate: number;
  totalEvents: number;
  distinctSources: number;
}

export interface MetricsPayload {
  generatedAt: string;
  summary: MetricsSummary;
  daily: DailyRow[];
  hourly: HourlyRow[];
  plays: PlayStat[];
  events: EventStat[];
  filters: FilterStat[];
  sources: SourceStat[];
  breakdowns: {
    devices: BreakdownRow[];
    platforms: BreakdownRow[];
    browsers: BreakdownRow[];
    os: BreakdownRow[];
    languages: BreakdownRow[];
    timezones: BreakdownRow[];
  };
  topUsers: UserStat[];
  recentVisits: VisitRow[];
  recentEvents: EventRow[];
  raw?: {
    visits: VisitRow[];
    events: EventRow[];
  };
}

const visitSelect = {
  id: true,
  createdAt: true,
  telegramId: true,
  username: true,
  firstName: true,
  lastName: true,
  languageCode: true,
  isPremium: true,
  platform: true,
  device: true,
  browser: true,
  os: true,
  timezone: true,
  ip: true,
  startParam: true,
  userAgent: true,
} as const;

type VisitRecord = {
  id: number;
  createdAt: Date;
  telegramId: string | null;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  languageCode: string | null;
  isPremium: boolean;
  platform: string | null;
  device: string | null;
  browser: string | null;
  os: string | null;
  timezone: string | null;
  ip: string | null;
  startParam: string | null;
  userAgent: string | null;
};

const toVisitRow = (visit: VisitRecord): VisitRow => ({
  ...visit,
  createdAt: visit.createdAt.toISOString(),
});

type EventRecord = {
  id: number;
  createdAt: Date;
  telegramId: string | null;
  type: string;
  playId: number | null;
  meta: string | null;
  startParam: string | null;
};

const toEventRow = (event: EventRecord, playTitles: Map<number, string>): EventRow => ({
  ...event,
  createdAt: event.createdAt.toISOString(),
  playTitle: event.playId === null ? null : playTitles.get(event.playId) ?? `Спектакль #${event.playId}`,
});

const PLAY_START_PARAM = /^play(\d+)$/;

function breakdown(rows: Array<{ label: string | null; count: number }>, limit = 20): BreakdownRow[] {
  return rows
    .map((row) => ({ label: row.label || 'Неизвестно', count: row.count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export async function buildMetrics(options: { includeRaw?: boolean } = {}): Promise<MetricsPayload> {
  const now = new Date();
  const since7 = new Date(now.getTime() - 7 * DAY);
  const since30 = new Date(now.getTime() - 30 * DAY);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const [
    totalVisits,
    todayVisits,
    visits7Days,
    visits30Days,
    uniqueAll,
    unique7,
    unique30,
    premiumUsers,
    firstSeenRows,
    startRows,
    eventsByType,
    playEventRows,
    filterRows,
    visits30,
    recentVisits,
    playRows,
    topUserRows,
    deviceRows,
    platformRows,
    browserRows,
    osRows,
    languageRows,
    timezoneRows,
    totalEvents,
    recentEventRows,
  ] = await Promise.all([
    prisma.visit.count(),
    prisma.visit.count({ where: { createdAt: { gte: todayStart } } }),
    prisma.visit.count({ where: { createdAt: { gte: since7 } } }),
    prisma.visit.count({ where: { createdAt: { gte: since30 } } }),
    prisma.visit.groupBy({ by: ['telegramId'], where: { telegramId: { not: null } } }),
    prisma.visit.groupBy({
      by: ['telegramId'],
      where: { telegramId: { not: null }, createdAt: { gte: since7 } },
    }),
    prisma.visit.groupBy({
      by: ['telegramId'],
      where: { telegramId: { not: null }, createdAt: { gte: since30 } },
    }),
    prisma.visit.groupBy({
      by: ['telegramId'],
      where: { telegramId: { not: null }, isPremium: true },
    }),
    prisma.visit.groupBy({
      by: ['telegramId'],
      where: { telegramId: { not: null } },
      _min: { createdAt: true },
    }),
    prisma.visit.findMany({
      where: { startParam: { not: null } },
      select: { startParam: true, telegramId: true },
    }),
    prisma.event.groupBy({ by: ['type'], _count: { _all: true } }),
    prisma.event.groupBy({
      by: ['type', 'playId'],
      where: { playId: { not: null } },
      _count: { _all: true },
    }),
    prisma.event.groupBy({
      by: ['meta'],
      where: { type: 'filter_change', meta: { not: null } },
      _count: { _all: true },
    }),
    prisma.visit.findMany({
      where: { createdAt: { gte: since30 } },
      select: { createdAt: true, telegramId: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.visit.findMany({ select: visitSelect, orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.play.findMany({ select: { id: true, title: true, startsAt: true, published: true } }),
    prisma.visit.groupBy({
      by: ['telegramId'],
      where: { telegramId: { not: null } },
      _count: { _all: true },
      _min: { createdAt: true },
      _max: { createdAt: true, username: true, firstName: true, lastName: true },
      orderBy: { _count: { telegramId: 'desc' } },
      take: 10,
    }),
    prisma.visit.groupBy({ by: ['device'], _count: { _all: true } }),
    prisma.visit.groupBy({ by: ['platform'], _count: { _all: true } }),
    prisma.visit.groupBy({ by: ['browser'], _count: { _all: true } }),
    prisma.visit.groupBy({ by: ['os'], _count: { _all: true } }),
    prisma.visit.groupBy({ by: ['languageCode'], _count: { _all: true } }),
    prisma.visit.groupBy({ by: ['timezone'], _count: { _all: true } }),
    prisma.event.count(),
    prisma.event.findMany({
      select: { id: true, createdAt: true, telegramId: true, type: true, playId: true, meta: true, startParam: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
  ]);

  const playTitles = new Map(playRows.map((play) => [play.id, play.title]));
  const premiumIds = new Set(premiumUsers.map((row) => row.telegramId).filter((id): id is string => id !== null));

  const eventCounts = new Map<string, number>();
  for (const row of eventsByType) eventCounts.set(row.type, row._count._all);

  const buyClicks = eventCounts.get('buy_click') ?? 0;
  const playViews = eventCounts.get('play_view') ?? 0;

  const countPlayEvent = (type: string, playId: number) => {
    const row = playEventRows.find((item) => item.type === type && item.playId === playId);
    return row?._count._all ?? 0;
  };

  // Источники перехода: визиты и уникальные пользователи по каждому start_param.
  const sourceMap = new Map<string, { visits: number; users: Set<string> }>();
  const deeplinkMap = new Map<number, { visits: number; users: Set<string> }>();
  for (const row of startRows) {
    const key = row.startParam;
    if (!key) continue;

    const source = sourceMap.get(key) ?? { visits: 0, users: new Set<string>() };
    source.visits += 1;
    if (row.telegramId) source.users.add(row.telegramId);
    sourceMap.set(key, source);

    const match = PLAY_START_PARAM.exec(key);
    if (match) {
      const playId = Number(match[1]);
      const link = deeplinkMap.get(playId) ?? { visits: 0, users: new Set<string>() };
      link.visits += 1;
      if (row.telegramId) link.users.add(row.telegramId);
      deeplinkMap.set(playId, link);
    }
  }

  const sources: SourceStat[] = [...sourceMap.entries()]
    .map(([startParam, value]) => {
      const match = PLAY_START_PARAM.exec(startParam);
      const title = match ? playTitles.get(Number(match[1])) : undefined;
      return {
        startParam,
        label: title ? `Спектакль «${title}»` : startParam,
        visits: value.visits,
        unique: value.users.size,
      };
    })
    .sort((a, b) => b.visits - a.visits);

  const plays: PlayStat[] = playRows
    .map((play) => {
      const views = countPlayEvent('play_view', play.id);
      const clicks = countPlayEvent('buy_click', play.id);
      return {
        playId: play.id,
        title: play.title,
        startsAt: play.startsAt ? play.startsAt.toISOString() : null,
        published: play.published,
        views,
        clicks,
        deeplinks: deeplinkMap.get(play.id)?.visits ?? 0,
        conversion: toPercent(clicks, views),
      };
    })
    .sort((a, b) => b.clicks - a.clicks || b.views - a.views || a.title.localeCompare(b.title, 'ru'));

  const filters: FilterStat[] = filterRows
    .map((row) => ({ filter: row.meta ?? 'Неизвестно', count: row._count._all }))
    .sort((a, b) => b.count - a.count);

  // Визиты по дням и часам за последние 30 дней.
  const dailyMap = new Map<string, { visits: number; users: Set<string> }>();
  for (let offset = 29; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    dailyMap.set(dayKey(date), { visits: 0, users: new Set<string>() });
  }
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, visits: 0 }));

  for (const visit of visits30) {
    const bucket = dailyMap.get(dayKey(visit.createdAt));
    if (bucket) {
      bucket.visits += 1;
      if (visit.telegramId) bucket.users.add(visit.telegramId);
    }
    hourly[visit.createdAt.getHours()].visits += 1;
  }

  const daily: DailyRow[] = [...dailyMap.entries()].map(([date, value]) => ({
    date,
    visits: value.visits,
    unique: value.users.size,
  }));

  const newUsers7Days = firstSeenRows.filter(
    (row) => row._min.createdAt !== null && row._min.createdAt >= since7,
  ).length;
  const newUsers30Days = firstSeenRows.filter(
    (row) => row._min.createdAt !== null && row._min.createdAt >= since30,
  ).length;

  const uniqueUsers = uniqueAll.length;

  const summary: MetricsSummary = {
    totalVisits,
    todayVisits,
    visits7Days,
    visits30Days,
    uniqueUsers,
    uniqueUsers7Days: unique7.length,
    uniqueUsers30Days: unique30.length,
    premiumUsers: premiumIds.size,
    premiumShare: toPercent(premiumIds.size, uniqueUsers),
    newUsers7Days,
    newUsers30Days,
    returningUsers30Days: Math.max(0, unique30.length - newUsers30Days),
    avgVisitsPerUser: uniqueUsers > 0 ? Number((totalVisits / uniqueUsers).toFixed(2)) : 0,
    playViews,
    buyClicks,
    conversionRate: toPercent(buyClicks, totalVisits),
    totalEvents,
    distinctSources: sourceMap.size,
  };

  const topUsers: UserStat[] = topUserRows.map((row) => ({
    telegramId: row.telegramId ?? '',
    name: [row._max.firstName, row._max.lastName].filter(Boolean).join(' ') || row._max.username || 'Без имени',
    username: row._max.username ?? null,
    visits: row._count._all,
    firstSeen: (row._min.createdAt ?? now).toISOString(),
    lastSeen: (row._max.createdAt ?? now).toISOString(),
    isPremium: row.telegramId !== null && premiumIds.has(row.telegramId),
  }));

  const payload: MetricsPayload = {
    generatedAt: now.toISOString(),
    summary,
    daily,
    hourly,
    plays,
    events: [...eventCounts.entries()]
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count),
    filters,
    sources,
    breakdowns: {
      devices: breakdown(deviceRows.map((row) => ({ label: row.device, count: row._count._all }))),
      platforms: breakdown(platformRows.map((row) => ({ label: row.platform, count: row._count._all }))),
      browsers: breakdown(browserRows.map((row) => ({ label: row.browser, count: row._count._all }))),
      os: breakdown(osRows.map((row) => ({ label: row.os, count: row._count._all }))),
      languages: breakdown(languageRows.map((row) => ({ label: row.languageCode, count: row._count._all }))),
      timezones: breakdown(timezoneRows.map((row) => ({ label: row.timezone, count: row._count._all }))),
    },
    topUsers,
    recentVisits: recentVisits.map(toVisitRow),
    recentEvents: recentEventRows.map((event) => toEventRow(event, playTitles)),
  };

  if (options.includeRaw) {
    const [rawVisits, rawEvents] = await Promise.all([
      prisma.visit.findMany({
        select: visitSelect,
        orderBy: { createdAt: 'desc' },
        take: RAW_LIMIT,
      }),
      prisma.event.findMany({
        select: { id: true, createdAt: true, telegramId: true, type: true, playId: true, meta: true, startParam: true },
        orderBy: { createdAt: 'desc' },
        take: RAW_LIMIT,
      }),
    ]);

    payload.raw = {
      visits: rawVisits.map(toVisitRow),
      events: rawEvents.map((event) => toEventRow(event, playTitles)),
    };
  }

  return payload;
}
