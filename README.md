# Билеты в театр — Telegram Mini App

Витрина репертуара для Telegram: текущий спектакль, фильтры по сцене и аудитории, кнопки покупки через внешний виджет. Плюс админка для управления спектаклями и метрики переходов.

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
| `npm run prisma:generate` | Генерация Prisma Client |

Полный сброс локальной базы:

```bash
npx prisma migrate reset   # удалит dev.db и пересоздаст схему
npm run db:seed
```

## API

Публичные запросы требуют заголовок `X-Telegram-Init-Data` с подписанным `initData` (кроме режима `DEV_SKIP_INITDATA=1`).

| Метод | Путь | Описание |
| --- | --- | --- |
| `GET` | `/api/plays` | Опубликованные спектакли |
| `POST` | `/api/metrics/visit` | Зафиксировать визит (вызывается витриной автоматически) |
| `POST` | `/api/admin/login` | Вход в админку, тело `{ "password": "..." }` |
| `POST` | `/api/admin/logout` | Выход |
| `GET` | `/api/admin/plays` | Все спектакли, включая скрытые |
| `POST` | `/api/admin/plays` | Создать спектакль (multipart/form-data, поле `photo` — до 5 МБ) |
| `PUT` | `/api/admin/plays/:id` | Изменить спектакль |
| `DELETE` | `/api/admin/plays/:id` | Удалить спектакль |
| `GET` | `/api/admin/metrics` | Всего визитов, за 7 дней, топ `start_param` |

## Структура проекта

```
index.html            витрина
admin.html            админка спектаклей
admin-metrics.html    страница метрик
public/app.css        стили
public/posters/       демо-постеры (SVG)
src/server.ts         точка входа Express
src/routes/public.ts  публичное API
src/routes/admin.ts   API админки
src/lib/              Prisma, авторизация, проверка Telegram initData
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

## Telegram

- В @BotFather укажите URL приложения (Mini App) — он должен совпадать с `PUBLIC_URL` и быть HTTPS.
- Ссылки вида `https://t.me/<бот>?startapp=play<id>` открывают витрину и подсвечивают нужный спектакль; ссылку удобно копировать из админки (поле «Ссылка на бота»).
