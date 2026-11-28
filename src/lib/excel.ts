import ExcelJS from 'exceljs';
import type { BreakdownRow, MetricsPayload } from './metrics';

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF9C2B2B' },
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  color: { argb: 'FFFFFFFF' },
};

const pad = (value: number) => String(value).padStart(2, '0');

function formatDateTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function createSheet(
  workbook: ExcelJS.Workbook,
  name: string,
  headers: string[],
  widths?: number[],
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(name);
  sheet.columns = headers.map((header, index) => ({
    header,
    width: widths?.[index] ?? 20,
  }));

  const headerRow = sheet.getRow(1);
  headerRow.font = HEADER_FONT;
  headerRow.fill = HEADER_FILL;
  headerRow.alignment = { vertical: 'middle' };
  headerRow.height = 20;

  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };

  return sheet;
}

function addBreakdownSection(
  sheet: ExcelJS.Worksheet,
  title: string,
  rows: BreakdownRow[],
): void {
  const titleRow = sheet.addRow([title, 'Визитов']);
  titleRow.font = { bold: true };
  if (!rows.length) {
    sheet.addRow(['—', 0]);
  } else {
    for (const row of rows) sheet.addRow([row.label, row.count]);
  }
  sheet.addRow([]);
}

export async function buildMetricsWorkbook(data: MetricsPayload): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Pokrovka Tickets';
  workbook.created = new Date(data.generatedAt);

  const { summary } = data;

  const summarySheet = createSheet(workbook, 'Сводка', ['Показатель', 'Значение'], [42, 24]);
  summarySheet.addRows([
    ['Дата и время выгрузки', formatDateTime(data.generatedAt)],
    ['Всего визитов', summary.totalVisits],
    ['Визитов сегодня', summary.todayVisits],
    ['Визитов за 7 дней', summary.visits7Days],
    ['Визитов за 30 дней', summary.visits30Days],
    ['Уникальных пользователей', summary.uniqueUsers],
    ['Уникальных за 7 дней', summary.uniqueUsers7Days],
    ['Уникальных за 30 дней', summary.uniqueUsers30Days],
    ['Пользователей Telegram Premium', summary.premiumUsers],
    ['Доля Premium, %', summary.premiumShare],
    ['Новых пользователей за 7 дней', summary.newUsers7Days],
    ['Новых пользователей за 30 дней', summary.newUsers30Days],
    ['Вернувшихся за 30 дней', summary.returningUsers30Days],
    ['Визитов на пользователя', summary.avgVisitsPerUser],
    ['Просмотров карточек', summary.playViews],
    ['Кликов «Купить билет»', summary.buyClicks],
    ['Конверсия в клик, %', summary.conversionRate],
    ['Всего событий', summary.totalEvents],
    ['Разных start_param', summary.distinctSources],
  ]);

  const dailySheet = createSheet(workbook, 'По дням', ['Дата', 'Визиты', 'Уникальные'], [16, 12, 14]);
  for (const row of data.daily) dailySheet.addRow([row.date, row.visits, row.unique]);

  const hourlySheet = createSheet(workbook, 'По часам', ['Час', 'Визиты'], [10, 12]);
  for (const row of data.hourly) hourlySheet.addRow([`${pad(row.hour)}:00`, row.visits]);

  const playsSheet = createSheet(
    workbook,
    'По спектаклям',
    ['ID', 'Спектакль', 'Дата показа', 'Опубликован', 'Просмотры', 'Клики', 'Переходы по ссылке', 'Конверсия, %'],
    [8, 28, 18, 12, 12, 10, 18, 14],
  );
  for (const play of data.plays) {
    playsSheet.addRow([
      play.playId,
      play.title,
      formatDateTime(play.startsAt),
      play.published ? 'да' : 'нет',
      play.views,
      play.clicks,
      play.deeplinks,
      play.conversion,
    ]);
  }

  const eventsSheet = createSheet(workbook, 'События по типам', ['Тип события', 'Количество'], [28, 14]);
  for (const row of data.events) eventsSheet.addRow([row.type, row.count]);

  const filtersSheet = createSheet(workbook, 'Фильтры', ['Фильтр', 'Количество'], [28, 14]);
  for (const row of data.filters) filtersSheet.addRow([row.filter, row.count]);

  const sourcesSheet = createSheet(
    workbook,
    'Источники',
    ['start_param', 'Источник', 'Визиты', 'Уникальные'],
    [24, 34, 12, 14],
  );
  for (const row of data.sources) sourcesSheet.addRow([row.startParam, row.label, row.visits, row.unique]);

  const audienceSheet = workbook.addWorksheet('Аудитории');
  audienceSheet.columns = [
    { header: 'Значение', width: 28 },
    { header: 'Визитов', width: 14 },
  ];
  const audienceHeader = audienceSheet.getRow(1);
  audienceHeader.font = HEADER_FONT;
  audienceHeader.fill = HEADER_FILL;
  addBreakdownSection(audienceSheet, 'Устройства', data.breakdowns.devices);
  addBreakdownSection(audienceSheet, 'Платформы Telegram', data.breakdowns.platforms);
  addBreakdownSection(audienceSheet, 'Браузеры', data.breakdowns.browsers);
  addBreakdownSection(audienceSheet, 'ОС', data.breakdowns.os);
  addBreakdownSection(audienceSheet, 'Языки', data.breakdowns.languages);
  addBreakdownSection(audienceSheet, 'Часовые пояса', data.breakdowns.timezones);

  const usersSheet = createSheet(
    workbook,
    'Пользователи',
    ['Telegram ID', 'Имя', 'Username', 'Premium', 'Визитов', 'Первый визит', 'Последний визит'],
    [16, 26, 20, 10, 10, 18, 18],
  );
  for (const user of data.topUsers) {
    usersSheet.addRow([
      user.telegramId,
      user.name,
      user.username ?? '',
      user.isPremium ? 'да' : 'нет',
      user.visits,
      formatDateTime(user.firstSeen),
      formatDateTime(user.lastSeen),
    ]);
  }

  const visitsSheet = createSheet(
    workbook,
    'Визиты',
    [
      'ID',
      'Дата и время',
      'Telegram ID',
      'Username',
      'Имя',
      'Фамилия',
      'Язык',
      'Premium',
      'Платформа',
      'Устройство',
      'Браузер',
      'ОС',
      'Часовой пояс',
      'IP',
      'start_param',
      'User-Agent',
    ],
    [8, 18, 16, 20, 20, 20, 10, 10, 14, 12, 12, 12, 18, 18, 20, 60],
  );
  for (const visit of data.raw?.visits ?? data.recentVisits) {
    visitsSheet.addRow([
      visit.id,
      formatDateTime(visit.createdAt),
      visit.telegramId ?? '',
      visit.username ?? '',
      visit.firstName ?? '',
      visit.lastName ?? '',
      visit.languageCode ?? '',
      visit.isPremium ? 'да' : 'нет',
      visit.platform ?? '',
      visit.device ?? '',
      visit.browser ?? '',
      visit.os ?? '',
      visit.timezone ?? '',
      visit.ip ?? '',
      visit.startParam ?? '',
      visit.userAgent ?? '',
    ]);
  }

  const rawEventsSheet = createSheet(
    workbook,
    'События',
    ['ID', 'Дата и время', 'Telegram ID', 'Тип', 'ID спектакля', 'Спектакль', 'Мета', 'start_param'],
    [8, 18, 16, 18, 12, 28, 24, 20],
  );
  for (const event of data.raw?.events ?? data.recentEvents) {
    rawEventsSheet.addRow([
      event.id,
      formatDateTime(event.createdAt),
      event.telegramId ?? '',
      event.type,
      event.playId ?? '',
      event.playTitle ?? '',
      event.meta ?? '',
      event.startParam ?? '',
    ]);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
