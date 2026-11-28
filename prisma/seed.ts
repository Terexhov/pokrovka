import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const PLAYS = [
  {
    title: 'Пиковая дама',
    description: 'Пушкинский сюжет о тайне трёх карт, одержимости и цене мечты. Камерный спектакль на малой сцене.',
    photoUrl: '/static/posters/queen-of-spades.svg',
    widgetUrl: 'https://example.com/tickets/queen-of-spades',
    stage: 'small',
    audience: 'adults',
    ageRating: '12+',
    isCurrent: false,
  },
  {
    title: 'Муха-Цокотуха',
    description: 'Музыкальная сказка Корнея Чуковского о Мухе, которая нашла денежку, и о смелом Комарике.',
    photoUrl: '/static/posters/fly.svg',
    widgetUrl: 'https://example.com/tickets/fly',
    stage: 'small',
    audience: 'kids',
    ageRating: '0+',
    isCurrent: false,
  },
  {
    title: 'Кот в сапогах',
    description: 'Весёлый спектакль по мотивам сказки Перро: младший сын мельника, хитрый кот и маркиз де Карабас.',
    photoUrl: '/static/posters/puss-in-boots.svg',
    widgetUrl: 'https://example.com/tickets/puss-in-boots',
    stage: 'small',
    audience: 'kids',
    ageRating: '0+',
    isCurrent: false,
  },
  {
    title: 'Ревизор',
    description: 'Комедия о том, как уездный город принял мелкого чиновника за столичного ревизора. Гоголь, каким вы его помните.',
    photoUrl: '/static/posters/revizor.svg',
    widgetUrl: 'https://example.com/tickets/revizor',
    stage: 'large',
    audience: 'adults',
    ageRating: '12+',
    isCurrent: false,
  },
  {
    title: 'Три сестры',
    description: 'Чеховская история о трёх сёстрах, которые мечтают о Москве, пока жизнь проходит в провинциальном городе.',
    photoUrl: '/static/posters/three-sisters.svg',
    widgetUrl: 'https://example.com/tickets/three-sisters',
    stage: 'large',
    audience: 'adults',
    ageRating: '16+',
    isCurrent: false,
  },
  {
    title: 'Щелкунчик',
    description: 'Новогодняя сказка о девочке Мари, щелкунчике и королевстве сладостей. Музыка Чайковского и волшебство для всей семьи.',
    photoUrl: '/static/posters/nutcracker.svg',
    widgetUrl: 'https://example.com/tickets/nutcracker',
    stage: 'large',
    audience: 'kids',
    ageRating: '6+',
    isCurrent: true,
  },
] as const;

/**
 * Демо-даты: несколько прошедших показов (витрина их отсекает) и остальные —
 * в пределах текущего месяца, чтобы афиша была непустой.
 */
function demoDates(count: number): Date[] {
  const now = new Date();
  const dates: Date[] = [];

  const pastCount = Math.min(2, Math.floor(count / 3));
  for (let i = pastCount; i > 0; i -= 1) {
    dates.push(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 19, 0));
  }

  const upcomingCount = count - pastCount;
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = Math.max(1, lastDay - now.getDate());

  for (let i = 0; i < upcomingCount; i += 1) {
    const offset = Math.max(1, Math.round(((i + 1) / upcomingCount) * daysLeft));
    dates.push(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 18, 0));
  }

  return dates;
}

async function main() {
  const all = await prisma.play.findMany({ orderBy: { id: 'asc' } });

  if (all.length > 0) {
    // Старые записи без даты получают демо-даты, чтобы афиша не была пустой.
    const withoutDates = all.filter((play) => !play.startsAt);
    const dates = demoDates(withoutDates.length);
    for (let i = 0; i < withoutDates.length; i += 1) {
      await prisma.play.update({ where: { id: withoutDates[i].id }, data: { startsAt: dates[i] } });
    }

    // Заодно проставляем возрастную маркировку известным демо-спектаклям.
    let ratings = 0;
    for (const play of all) {
      const known = PLAYS.find((item) => item.title === play.title);
      if (!known || play.ageRating) continue;
      await prisma.play.update({ where: { id: play.id }, data: { ageRating: known.ageRating } });
      ratings += 1;
    }

    if (!withoutDates.length && !ratings) {
      console.log('Seed skipped: plays already exist');
      return;
    }

    console.log(`Backfilled ${withoutDates.length} dates and ${ratings} age ratings`);
    return;
  }

  const dates = demoDates(PLAYS.length);
  for (let i = 0; i < PLAYS.length; i += 1) {
    await prisma.play.create({ data: { ...PLAYS[i], startsAt: dates[i], published: true } });
  }

  console.log(`Seed done: ${PLAYS.length} plays`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
