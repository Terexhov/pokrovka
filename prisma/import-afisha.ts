import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface AfishaEntry {
  title: string;
  description: string;
  photoUrl?: string | null;
  widgetUrl: string;
  stage: 'small' | 'large';
  audience: 'kids' | 'adults';
  ageRating?: string | null;
  startsAt: string;
}

interface AfishaFile {
  plays: AfishaEntry[];
}

/**
 * Заменяет репертуар в БД снимком афиши из prisma/data/afisha.json.
 * Один показ = одна запись. Перед запуском на проде сделайте бэкап базы:
 *   cp prisma/prod.db prisma/prod.db.bak-$(date +%Y%m%d-%H%M%S)
 */
async function main() {
  const file = path.join(__dirname, 'data', 'afisha.json');
  const payload = JSON.parse(fs.readFileSync(file, 'utf8')) as AfishaFile;
  const entries = payload.plays ?? [];

  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error(`Нет спектаклей для импорта: ${file}`);
  }

  const prepared = entries.map((entry, index) => {
    const startsAt = new Date(entry.startsAt);
    if (Number.isNaN(startsAt.getTime())) {
      throw new Error(`Неверная дата в записи ${index}: ${entry.startsAt}`);
    }
    if (entry.stage !== 'small' && entry.stage !== 'large') {
      throw new Error(`Неверная сцена в записи ${index}: ${entry.stage}`);
    }
    if (entry.audience !== 'kids' && entry.audience !== 'adults') {
      throw new Error(`Неверная аудитория в записи ${index}: ${entry.audience}`);
    }
    const widget = new URL(entry.widgetUrl);
    if (widget.protocol !== 'https:' && widget.protocol !== 'http:') {
      throw new Error(`Неверная ссылка на виджет в записи ${index}: ${entry.widgetUrl}`);
    }
    if (!entry.title.trim()) {
      throw new Error(`Пустое название в записи ${index}`);
    }

    return {
      title: entry.title.trim(),
      description: (entry.description ?? '').trim(),
      photoUrl: entry.photoUrl?.trim() || null,
      widgetUrl: entry.widgetUrl.trim(),
      stage: entry.stage,
      audience: entry.audience,
      ageRating: entry.ageRating?.trim() || null,
      startsAt,
      isCurrent: false,
      published: true,
    };
  });

  prepared.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const removed = await prisma.play.count();

  await prisma.$transaction(async (tx) => {
    await tx.play.deleteMany();
    for (const data of prepared) {
      await tx.play.create({ data });
    }
  });

  console.log(`Импорт афиши: удалено ${removed}, добавлено ${prepared.length}`);
  console.log(
    `Показы: ${prepared[0].startsAt.toISOString()} — ${prepared[prepared.length - 1].startsAt.toISOString()}`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
