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
    isCurrent: false,
  },
  {
    title: 'Муха-Цокотуха',
    description: 'Музыкальная сказка Корнея Чуковского о Мухе, которая нашла денежку, и о смелом Комарике.',
    photoUrl: '/static/posters/fly.svg',
    widgetUrl: 'https://example.com/tickets/fly',
    stage: 'small',
    audience: 'kids',
    isCurrent: false,
  },
  {
    title: 'Кот в сапогах',
    description: 'Весёлый спектакль по мотивам сказки Перро: младший сын мельника, хитрый кот и маркиз де Карабас.',
    photoUrl: '/static/posters/puss-in-boots.svg',
    widgetUrl: 'https://example.com/tickets/puss-in-boots',
    stage: 'small',
    audience: 'kids',
    isCurrent: false,
  },
  {
    title: 'Ревизор',
    description: 'Комедия о том, как уездный город принял мелкого чиновника за столичного ревизора. Гоголь, каким вы его помните.',
    photoUrl: '/static/posters/revizor.svg',
    widgetUrl: 'https://example.com/tickets/revizor',
    stage: 'large',
    audience: 'adults',
    isCurrent: false,
  },
  {
    title: 'Три сестры',
    description: 'Чеховская история о трёх сёстрах, которые мечтают о Москве, пока жизнь проходит в провинциальном городе.',
    photoUrl: '/static/posters/three-sisters.svg',
    widgetUrl: 'https://example.com/tickets/three-sisters',
    stage: 'large',
    audience: 'adults',
    isCurrent: false,
  },
  {
    title: 'Щелкунчик',
    description: 'Новогодняя сказка о девочке Мари, щелкунчике и королевстве сладостей. Музыка Чайковского и волшебство для всей семьи.',
    photoUrl: '/static/posters/nutcracker.svg',
    widgetUrl: 'https://example.com/tickets/nutcracker',
    stage: 'large',
    audience: 'kids',
    isCurrent: true,
  },
] as const;

async function main() {
  if ((await prisma.play.count()) > 0) {
    console.log('Seed skipped: plays already exist');
    return;
  }

  for (const play of PLAYS) {
    await prisma.play.create({ data: { ...play, published: true } });
  }

  console.log(`Seed done: ${PLAYS.length} plays`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
