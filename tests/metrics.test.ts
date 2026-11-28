import assert from 'node:assert/strict';
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';

const execFileAsync = promisify(execFile);

const ROOT = path.resolve(__dirname, '..');
const BOT_TOKEN = 'test-bot-token';
const ADMIN_PASSWORD = 'test-admin-pass';

interface ApiResult {
  status: number;
  headers: Headers;
  text: string;
  json: any;
}

/** Подпись initData по алгоритму Telegram WebApp — та же, что проверяет сервер. */
function signedInitData(user: Record<string, unknown>, authDate = Math.floor(Date.now() / 1000)): string {
  const params = new URLSearchParams({
    auth_date: String(authDate),
    query_id: 'test-query',
    user: JSON.stringify(user),
  });

  const dataCheckString = [...params.entries()]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  params.set('hash', hash);

  return params.toString();
}

async function waitForServer(url: string, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Сервер ещё поднимается.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`server did not start at ${url}`);
}

test('метрики собираются и сбрасываются корректно', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pokrovka-metrics-'));
  const dbUrl = `file:${path.join(tempDir, 'test.db')}`;
  const port = 39000 + Math.floor(Math.random() * 1000);
  const base = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    DATABASE_URL: dbUrl,
    PORT: String(port),
    BOT_TOKEN,
    ADMIN_PASSWORD,
    DEV_SKIP_INITDATA: '0',
  };

  await execFileAsync(path.join(ROOT, 'node_modules/.bin/prisma'), ['migrate', 'deploy'], {
    cwd: ROOT,
    env,
  });

  let server: ChildProcess | undefined;
  const cleanup = () => {
    server?.kill('SIGTERM');
    fs.rmSync(tempDir, { recursive: true, force: true });
  };

  try {
    server = spawn(path.join(ROOT, 'node_modules/.bin/tsx'), ['src/server.ts'], {
      cwd: ROOT,
      env,
      stdio: 'ignore',
    });
    await waitForServer(base + '/');

    const request = async (
      method: string,
      url: string,
      options: { body?: unknown; cookie?: string; initData?: string } = {},
    ): Promise<ApiResult> => {
      const headers: Record<string, string> = {};
      if (options.body !== undefined) headers['Content-Type'] = 'application/json';
      if (options.cookie) headers.Cookie = options.cookie;
      if (options.initData) headers['X-Telegram-Init-Data'] = options.initData;

      const response = await fetch(base + url, {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
      const text = await response.text();
      let json: any = null;
      try {
        json = JSON.parse(text);
      } catch {
        // 204 и HTML-страницы не парсятся.
      }
      return { status: response.status, headers: response.headers, text, json };
    };

    // --- Авторизация в админке ---
    const login = await request('POST', '/api/admin/login', { body: { password: ADMIN_PASSWORD } });
    assert.equal(login.status, 204);
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
    assert.match(cookie, /^admin_session=/);

    // --- Подготовка спектаклей ---
    const createPlay = async (title: string, stage: string) => {
      const response = await request('POST', '/api/admin/plays', {
        cookie,
        body: { title, widgetUrl: `https://widgets.example/${title}`, stage, audience: 'kids', published: 'true' },
      });
      assert.equal(response.status, 201, response.text);
      return response.json.id as number;
    };
    const playOne = await createPlay('Щелкунчик', 'small');
    const playTwo = await createPlay('Ревизор', 'large');

    // --- Отправка визитов и событий от трёх пользователей ---
    const userA = signedInitData({
      id: 101, username: 'alice', first_name: 'Алиса', last_name: 'Иванова',
      language_code: 'ru', is_premium: true,
    });
    const userB = signedInitData({
      id: 102, username: 'bob', first_name: 'Боб', language_code: 'en', is_premium: false,
    });
    const userC = signedInitData({
      id: 103, first_name: 'Гость', language_code: 'ru', is_premium: false,
    });

    const visit = (initData: string, body: Record<string, unknown>) =>
      request('POST', '/api/metrics/visit', { initData, body });
    const event = (initData: string, body: Record<string, unknown>) =>
      request('POST', '/api/metrics/event', { initData, body });

    const iosUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) CriOS/120.0 Mobile/15E148';
    const androidUa = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';
    const desktopUa = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';

    assert.equal((await visit(userA, {
      start_param: `play${playOne}`, platform: 'ios', timezone: 'Europe/Moscow', user_agent: iosUa,
    })).status, 204);
    assert.equal((await visit(userA, { start_param: `play${playOne}`, platform: 'ios', user_agent: iosUa })).status, 204);
    assert.equal((await visit(userB, {
      start_param: `play${playTwo}`, platform: 'android', timezone: 'Europe/Berlin', user_agent: androidUa,
    })).status, 204);
    assert.equal((await visit(userC, { platform: 'tdesktop', timezone: 'UTC', user_agent: desktopUa })).status, 204);

    assert.equal((await event(userA, { type: 'play_view', play_id: playOne, start_param: `play${playOne}` })).status, 204);
    assert.equal((await event(userA, { type: 'buy_click', play_id: playOne, meta: 'poster', start_param: `play${playOne}` })).status, 204);
    assert.equal((await event(userB, { type: 'play_view', play_id: playTwo, start_param: `play${playTwo}` })).status, 204);
    assert.equal((await event(userB, { type: 'filter_change', meta: 'stage=small' })).status, 204);
    assert.equal((await event(userC, { type: 'deeplink_open', play_id: playTwo, meta: 'start_param' })).status, 204);

    await t.test('невалидная подпись и пустое событие отклоняются', async () => {
      assert.equal((await request('POST', '/api/metrics/visit', {
        initData: 'auth_date=1&user=%7B%22id%22%3A1%7D&hash=deadbeef',
        body: {},
      })).status, 401);
      assert.equal((await event(userA, { type: '   ' })).status, 400);
    });

    const metricsResponse = await request('GET', '/api/admin/metrics', { cookie });
    assert.equal(metricsResponse.status, 200);
    const metrics = metricsResponse.json;

    await t.test('сводка считается по визитам и событиям', () => {
      const s = metrics.summary;
      assert.equal(s.totalVisits, 4);
      assert.equal(s.todayVisits, 4);
      assert.equal(s.visits7Days, 4);
      assert.equal(s.visits30Days, 4);
      assert.equal(s.uniqueUsers, 3);
      assert.equal(s.uniqueUsers7Days, 3);
      assert.equal(s.uniqueUsers30Days, 3);
      assert.equal(s.premiumUsers, 1);
      assert.equal(s.premiumShare, 33.3);
      assert.equal(s.newUsers7Days, 3);
      assert.equal(s.newUsers30Days, 3);
      assert.equal(s.returningUsers30Days, 0);
      assert.equal(s.avgVisitsPerUser, 1.33);
      assert.equal(s.playViews, 2);
      assert.equal(s.buyClicks, 1);
      assert.equal(s.conversionRate, 25);
      assert.equal(s.totalEvents, 5);
      assert.equal(s.distinctSources, 2);
    });

    await t.test('разрезы по дням, часам и источникам корректны', () => {
      assert.equal(metrics.daily.length, 30);
      const today = metrics.daily[metrics.daily.length - 1];
      assert.equal(today.visits, 4);
      assert.equal(today.unique, 3);
      assert.equal(metrics.daily.reduce((sum: number, row: { visits: number }) => sum + row.visits, 0), 4);
      assert.equal(metrics.hourly.reduce((sum: number, row: { visits: number }) => sum + row.visits, 0), 4);

      const bySource = new Map(metrics.sources.map((row: any) => [row.startParam, row]));
      assert.deepEqual(bySource.get(`play${playOne}`), {
        startParam: `play${playOne}`, label: 'Спектакль «Щелкунчик»', visits: 2, unique: 1,
      });
      assert.deepEqual(bySource.get(`play${playTwo}`), {
        startParam: `play${playTwo}`, label: 'Спектакль «Ревизор»', visits: 1, unique: 1,
      });
    });

    await t.test('статистика по спектаклям и событиям сходится', () => {
      const plays = new Map<number, any>(metrics.plays.map((row: any) => [row.playId, row]));
      assert.deepEqual(
        (({ views, clicks, deeplinks, conversion }) => ({ views, clicks, deeplinks, conversion }))(plays.get(playOne)),
        { views: 1, clicks: 1, deeplinks: 2, conversion: 100 },
      );
      assert.deepEqual(
        (({ views, clicks, deeplinks, conversion }) => ({ views, clicks, deeplinks, conversion }))(plays.get(playTwo)),
        { views: 1, clicks: 0, deeplinks: 1, conversion: 0 },
      );

      const events = new Map(metrics.events.map((row: any) => [row.type, row.count]));
      assert.deepEqual(Object.fromEntries(events), {
        play_view: 2, buy_click: 1, filter_change: 1, deeplink_open: 1,
      });
      assert.deepEqual(metrics.filters, [{ filter: 'stage=small', count: 1 }]);
    });

    await t.test('аудитории и пользователи определяются из initData и User-Agent', () => {
      const devices = new Map(metrics.breakdowns.devices.map((row: any) => [row.label, row.count]));
      assert.equal(devices.get('ios'), 2);
      assert.equal(devices.get('android'), 1);
      assert.equal(devices.get('desktop'), 1);

      const platforms = new Map(metrics.breakdowns.platforms.map((row: any) => [row.label, row.count]));
      assert.equal(platforms.get('ios'), 2);
      assert.equal(platforms.get('android'), 1);
      assert.equal(platforms.get('tdesktop'), 1);

      const languages = new Map(metrics.breakdowns.languages.map((row: any) => [row.label, row.count]));
      assert.equal(languages.get('ru'), 3);
      assert.equal(languages.get('en'), 1);

      const timezones = new Map(metrics.breakdowns.timezones.map((row: any) => [row.label, row.count]));
      assert.equal(timezones.get('Europe/Moscow'), 1);
      assert.equal(timezones.get('Europe/Berlin'), 1);
      assert.equal(timezones.get('UTC'), 1);
      // Второй визит отправлен без timezone — попадает в «Неизвестно».
      assert.equal(timezones.get('Неизвестно'), 1);

      const top = metrics.topUsers[0];
      assert.equal(top.telegramId, '101');
      assert.equal(top.visits, 2);
      assert.equal(top.username, 'alice');
      assert.equal(top.isPremium, true);
      assert.equal(metrics.recentVisits.length, 4);
      assert.equal(metrics.recentEvents.length, 5);
    });

    await t.test('сброс удаляет визиты и события, но не спектакли', async () => {
      assert.equal((await request('DELETE', '/api/admin/metrics')).status, 401);

      const reset = await request('DELETE', '/api/admin/metrics', { cookie });
      assert.equal(reset.status, 200, reset.text);
      assert.deepEqual(reset.json, { deleted: { visits: 4, events: 5 } });

      const after = (await request('GET', '/api/admin/metrics', { cookie })).json;
      assert.equal(after.summary.totalVisits, 0);
      assert.equal(after.summary.totalEvents, 0);
      assert.equal(after.summary.uniqueUsers, 0);
      assert.equal(after.daily.length, 30);
      assert.equal(after.hourly.reduce((sum: number, row: { visits: number }) => sum + row.visits, 0), 0);

      const plays = await request('GET', '/api/admin/plays', { cookie });
      assert.equal(plays.status, 200);
      assert.deepEqual(plays.json.map((play: any) => play.title).sort(), ['Ревизор', 'Щелкунчик']);
    });
  } finally {
    cleanup();
  }
});
