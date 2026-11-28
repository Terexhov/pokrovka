-- AlterTable
ALTER TABLE "plays" ADD COLUMN "starts_at" DATETIME;

-- CreateTable
CREATE TABLE "events" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "telegram_id" TEXT,
    "type" TEXT NOT NULL,
    "play_id" INTEGER,
    "meta" TEXT,
    "start_param" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_visits" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "telegram_id" TEXT,
    "username" TEXT,
    "first_name" TEXT,
    "last_name" TEXT,
    "language_code" TEXT,
    "is_premium" BOOLEAN NOT NULL DEFAULT false,
    "platform" TEXT,
    "timezone" TEXT,
    "ip" TEXT,
    "device" TEXT,
    "browser" TEXT,
    "os" TEXT,
    "start_param" TEXT,
    "user_agent" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_visits" ("created_at", "first_name", "id", "language_code", "start_param", "telegram_id", "user_agent", "username") SELECT "created_at", "first_name", "id", "language_code", "start_param", "telegram_id", "user_agent", "username" FROM "visits";
DROP TABLE "visits";
ALTER TABLE "new_visits" RENAME TO "visits";
CREATE INDEX "visits_created_at_idx" ON "visits"("created_at");
CREATE INDEX "visits_telegram_id_idx" ON "visits"("telegram_id");
CREATE INDEX "visits_is_premium_idx" ON "visits"("is_premium");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "events_type_created_at_idx" ON "events"("type", "created_at");

-- CreateIndex
CREATE INDEX "events_play_id_idx" ON "events"("play_id");

-- CreateIndex
CREATE INDEX "events_telegram_id_idx" ON "events"("telegram_id");

-- CreateIndex
CREATE INDEX "plays_starts_at_idx" ON "plays"("starts_at");
