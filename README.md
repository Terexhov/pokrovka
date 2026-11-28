# Билеты в театр — Telegram Mini App

Витрина репертуара для Telegram: афиша с датами показов, фильтры по сцене, кнопки покупки через внешний виджет. Плюс админка для управления спектаклями, сбор метрик и выгрузка в Excel.

## Стек

- Node.js 20+ и TypeScript
- Express 4
- Prisma 6 + SQLite
- Фронтенд — статические `index.html`, `admin.html`, `admin-metrics.html` и файлы в `public/`
- Загрузка постеров — `multer`, файлы попадают в `uploads/`

## Локальный запуск

```bash
npm install
cp .env.example .env
```

Для локальной разработки в `.env` достаточно:

```dotenv
BOT_TOKEN=dev
ADMIN_PASSWORD=devpass
PORT=3000
PUBLIC_URL=http://localhost:3000
DATABASE_URL="file:./dev.db"
DEV_SKIP_INITDATA=1
```

`DEV_SKIP_INITDATA=1` отключает проверку подписи Telegram — страницы и API работают в обычном браузере. **На продакшене эту переменную задавать нельзя.**

Подготовить базу и запустить:

```bash
npm run db:migrate   # создаёт prisma/dev.db и применяет миграции
npm run db:seed      # опционально: 6 демо-спектаклей с постерами
npm run dev          # tsx watch, перезапуск при изменении src/
```

Приложение будет доступно по адресам:

| Страница | URL |
| --- | --- |
| Витрина | http://localhost:3000/ |
| Админка | http://localhost:3000/admin |
| Метрики | http://localhost:3000/admin/metrics |

Пароль админки — значение `ADMIN_PASSWORD` из `.env` (`devpass` в примере).

## Переменные окружения

| Переменная | Назначение |
| --- | --- |
| `BOT_TOKEN` | Токен бота от @BotFather. Нужен для проверки Telegram `initData`; локально можно поставить заглушку |
| `ADMIN_PASSWORD` | Пароль входа в админку. Им же подписываются cookie сессии |
| `PORT` | Порт HTTP-сервера, по умолчанию `3000` |
| `PUBLIC_URL` | Публичный адрес приложения (зарезервировано, кодом пока не используется) |
| `DATABASE_URL` | Строка подключения Prisma. Для SQLite путь считается от `prisma/schema.prisma` |
| `DEV_SKIP_INITDATA` | `1` — пропускать проверку `initData`. Только для локальной отладки |

## npm-скрипты

| Команда | Что делает |
| --- | --- |
| `npm run dev` | Dev-сервер с автоперезагрузкой |
| `npm run build` | Компиляция TypeScript в `dist/` |
| `npm start` | Запуск собранного сервера (`node dist/server.js`) |
| `npm run db:migrate` | `prisma migrate dev` — миграции для разработки |
| `npm run db:deploy` | `prisma migrate deploy` — миграции для продакшена |
| `npm run db:seed` | Демо-данные (пропускается, если спектакли уже есть) |
| `npm run db:import-afisha` | Заменить репертуар снимком афиши из `prisma/data/afisha.json` |
| `npm run prisma:generate` | Генерация Prisma Client |
| `npm test` | Интеграционные тесты в `tests/` на временной базе |
| `npm run test:metrics` | Проверка сбора метрик и сброса статистики |

Полный сброс локальной базы:

```bash
npx prisma migrate reset   # удалит dev.db и пересоздаст схему
npm run db:seed
```

## API

Публичные запросы требуют заголовок `X-Telegram-Init-Data` с подписанным `initData` (кроме режима `DEV_SKIP_INITDATA=1`).

| Метод | Путь | Описание |
| --- | --- | --- |
| `GET` | `/api/plays` | Афиша. `?start_param=play<id>` — указанный спектакль первым, ниже все будущие показы по хронологии |
| `POST` | `/api/metrics/visit` | Зафиксировать визит (вызывается витриной автоматически) |
| `POST` | `/api/metrics/event` | Событие: `buy_click`, `play_view`, `deeplink_open`, `filter_change` |
| `POST` | `/api/admin/login` | Вход в админку, тело `{ "password": "..." }` |
| `POST` | `/api/admin/logout` | Выход |
| `GET` | `/api/admin/plays` | Все спектакли, включая скрытые |
| `POST` | `/api/admin/plays` | Создать спектакль (multipart/form-data, поле `photo` — до 5 МБ, `startsAt` — ISO-дата, `ageRating` — например `16+`) |
| `PUT` | `/api/admin/plays/:id` | Изменить спектакль |
| `DELETE` | `/api/admin/plays/:id` | Удалить спектакль |
| `GET` | `/api/admin/metrics` | Полная сводка: визиты, пользователи, спектакли, события, фильтры, устройства, источники |
| `DELETE` | `/api/admin/metrics` | Сбросить статистику: удалить все визиты и события (спектакли не затрагиваются) |
| `GET` | `/api/admin/metrics/export` | Выгрузка всех метрик и сырых строк в `.xlsx` |

## Структура проекта

```
index.html            витрина (афиша Mini App)
admin.html            админка спектаклей
admin-metrics.html    страница метрик
public/afisha.css     стили витрины
public/app.css        стили админки
public/fonts/         шрифты витрины (Onder, Onest)
public/img/logo.svg   логотип театра
public/video/         MP4-анимации витрины (anim-1.mp4, anim-2.mp4)
public/posters/       демо-постеры (SVG)
src/server.ts         точка входа Express
src/routes/public.ts  публичное API
src/routes/admin.ts   API админки
src/lib/              Prisma, авторизация, проверка Telegram initData
src/lib/metrics.ts    агрегация метрик
src/lib/excel.ts      сборка .xlsx-выгрузки
src/lib/user-agent.ts разбор UA (устройство, браузер, ОС)
prisma/schema.prisma  схема БД
prisma/migrations/    миграции
prisma/seed.ts        демо-данные
uploads/              загруженные постеры
```

## Деплой на VPS

GitHub Pages и другой статический хостинг не подойдут — приложению нужен Node.js-сервер и база.

На сервере (Node.js 20+):

```bash
git clone <repo-url> pokrovka && cd pokrovka

cp .env.example .env
nano .env
```

Продакшен-`.env`:

```dotenv
BOT_TOKEN=<токен бота>
ADMIN_PASSWORD=<сильный пароль>
PORT=3000
PUBLIC_URL=https://ваш-домен.ru
DATABASE_URL="file:./prod.db"
```

Установка, сборка и запуск:

```bash
npm ci
npx prisma generate
npm run db:deploy
npm run build
npm start
```

Демо-данные на продакшене необязательны: `npm run db:seed` (потребуются dev-зависимости, поэтому запускайте до `NODE_ENV=production` или через `npx tsx prisma/seed.ts`).

Автозапуск через pm2:

```bash
npm i -g pm2
pm2 start dist/server.js --name pokrovka
pm2 save && pm2 startup
```

### Nginx и HTTPS

Telegram Mini App открывается только по HTTPS. При `NODE_ENV=production` cookie админки выставляются с флагом `secure`, поэтому без HTTPS вход в админку работать не будет.

```nginx
server {
    server_name ваш-домен.ru;
    client_max_body_size 6m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

```bash
sudo certbot --nginx -d ваш-домен.ru
```

### Что бэкапить

- `prisma/prod.db` — база SQLite
- `uploads/` — загруженные постеры

## Афиша и ссылки на спектакли

- У спектакля есть дата и время показа (`startsAt`) и возрастная маркировка (`ageRating`, например `16+`); обе задаются в админке. На плакате выводится дата («29 ноября») и подпись «СПЕКТАКЛЬ / 16+» (если маркировка не задана — просто «СПЕКТАКЛЬ»).
- Витрина свёрстана по макету Figma: тёмный экран «АФИША» с hero-анимацией (`public/video/anim-2.mp4`), карточками-плакатами (фото, сцена, название, возраст и дата) и фильтрами по сцене (чипы) в залипающей шапке. В футере «О театре» проигрывается вторая анимация — `public/video/anim-1.mp4`.
- Нажатие на карточку открывает экран спектакля: медиа с оверлеем, «О спектакле» с описанием и кнопка с датой и временем. Кнопка даты/времени открывает билетный виджет (`widgetUrl`) через `tg.openLink`; на этом экране показывается нативная кнопка «Назад» Telegram.
- На витрине первым показывается спектакль из ссылки `?startapp=play<id>`, даже если его дата уже прошла; такой плакат подсвечивается акцентной рамкой и прокручивается в видимую область.
- Ниже — все будущие показы по возрастанию даты, включая следующие месяцы (афиша может быть опубликована сразу на декабрь–январь). Прошедшие показы скрыты, спектакли без даты показываются в конце списка. Подзаголовок «Репертуар / …» строится по месяцам, которые есть в выдаче.
- Репертуар можно заменить снимком афиши: `npm run db:import-afisha` читает `prisma/data/afisha.json` (один показ = одна запись) и полностью пересоздаёт список спектаклей. На проде перед этим сделайте бэкап `prisma/prod.db`.
- Ссылку на конкретный спектакль копирует кнопка «Ссылка» в админке: поле «Ссылка на бота» + `?startapp=play<id>`. Для отладки в браузере ссылку можно открыть как `http://localhost:3000/?startapp=play<id>`.
- Шрифты витрины: Onder (SIL OFL) для заголовка «АФИША» и Onest (SIL OFL) вместо коммерческого Cygre из макета. Лицензии лежат в `public/fonts/`.

## Telegram

- В @BotFather укажите URL приложения (Mini App) — он должен совпадать с `PUBLIC_URL` и быть HTTPS.
- Ссылки вида `https://t.me/<бот>/<app>?startapp=play<id>` открывают витрину с нужным спектаклем на первом месте; ссылку удобно копировать из админки (поле «Ссылка на бота»).
