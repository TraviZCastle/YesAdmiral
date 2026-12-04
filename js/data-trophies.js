// Multi-tier achievement tracks (军功成就) with 5 color-coded rungs (TW, TB, TP, TO, TX)
// Completing each rung automatically awards a themed military pack!

export const TROPHY_TIERS = ['TW', 'TB', 'TP', 'TO', 'TX']; // White, Blue, Purple, Orange, Rainbow

export const TROPHY_TRACKS = [
  {
    id: 'packs_opened',
    title: '开疆拓土',
    desc: (t) => `累计开启 ${t} 个卡包`,
    targets: [10, 30, 80, 200, 500],
    rewards: ['rare', 'chinaRare', 'historical', 'mega', 'goldLegends'],
    metric: (s) => s.stats.packsOpened,
  },
  {
    id: 'collection_size',
    title: '点将成军',
    desc: (t) => `图鉴收录 ${t} 名不同将领`,
    targets: [10, 30, 75, 150, 300],
    rewards: ['china', 'rare', 'historical', 'mega', 'gold'],
    metric: (s) => s.cards.length,
  },
  {
    id: 'player_level',
    title: '登坛拜将',
    desc: (t) => `统帅等级达到 Lv ${t}`,
    targets: [3, 8, 15, 30, 50],
    rewards: ['rare', 'europeRare', 'superRare', 'mega', 'goldLegends'],
    metric: (s) => s.level,
  },
  {
    id: 'historical_count',
    title: '青史留名',
    desc: (t) => `收集 ${t} 位史实名将`,
    targets: [3, 10, 25, 50, 80],
    rewards: ['historical', 'historical', 'goldLegends', 'goldLegends', 'goldLegends'],
    metric: (s) => new Set(s.cards.filter((c) => c.historical).map((c) => c.id)).size,
  },
  {
    id: 'full_house',
    title: '五阶齐备',
    desc: (t) => `集齐 ${t} 种不同稀有度卡牌`,
    targets: [2, 3, 4, 5],
    rewards: ['base', 'rare', 'superRare', 'goldLegends'],
    metric: (s) => new Set(s.cards.map((c) => c.rarity)).size,
  },
  {
    id: 'rarity_R',
    title: '精锐云集',
    desc: (t) => `拥有 ${t} 张 R 或以上卡牌`,
    targets: [5, 20, 50, 120, 250],
    rewards: ['rare', 'chinaRare', 'superRare', 'mega', 'gold'],
    metric: (s) => s.cards.filter((c) => ['R', 'SR', 'SSR', 'UR'].includes(c.rarity)).length,
  },
  {
    id: 'rarity_SR',
    title: '名将如云',
    desc: (t) => `拥有 ${t} 张 SR 或以上卡牌`,
    targets: [2, 8, 20, 50, 100],
    rewards: ['superRare', 'historical', 'mega', 'gold', 'goldLegends'],
    metric: (s) => s.cards.filter((c) => ['SR', 'SSR', 'UR'].includes(c.rarity)).length,
  },
  {
    id: 'rarity_SSR',
    title: '统帅辈出',
    desc: (t) => `拥有 ${t} 张 SSR 或以上卡牌`,
    targets: [1, 3, 8, 20, 40],
    rewards: ['historical', 'gold', 'goldLegends', 'goldLegends', 'goldLegends'],
    metric: (s) => s.cards.filter((c) => ['SSR', 'UR'].includes(c.rarity)).length,
  },
  {
    id: 'rarity_UR',
    title: '兵圣降世',
    desc: (t) => `拥有 ${t} 张 UR 兵圣卡牌`,
    targets: [1, 3, 6, 12],
    rewards: ['goldLegends', 'goldLegends', 'goldLegends', 'goldLegends'],
    metric: (s) => s.cards.filter((c) => c.rarity === 'UR').length,
  },
  {
    id: 'pack_taster',
    title: '博采众长',
    desc: (t) => `开启过 ${t} 种不同类型的卡包`,
    targets: [3, 6, 10, 15, 20],
    rewards: ['rare', 'historical', 'superRare', 'mega', 'gold'],
    metric: (s) => Object.keys(s.stats.packKindsOpened || {}).length,
  },
  {
    id: 'all_regions',
    title: '横扫六合',
    desc: (t) => `收集来自 ${t} 个不同战区的将领`,
    targets: [2, 4, 6],
    rewards: ['rare', 'historical', 'gold'],
    metric: (s) => new Set(s.cards.map((c) => c.region)).size,
  },
  {
    id: 'all_eras',
    title: '纵贯古今',
    desc: (t) => `收集跨越 ${t} 个不同时代的将领`,
    targets: [2, 3, 5],
    rewards: ['rare', 'superRare', 'gold'],
    metric: (s) => new Set(s.cards.map((c) => c.era)).size,
  },
  {
    id: 'talents_collected',
    title: '百战奇谋',
    desc: (t) => `解锁 ${t} 种不同的将星天赋`,
    targets: [8, 18, 30, 45],
    rewards: ['strategist', 'rare', 'historical', 'gold'],
    metric: (s) => {
      const set = new Set();
      s.cards.forEach((c) => (c.talents || []).forEach((tl) => set.add(tl)));
      return set.size;
    },
  },
  {
    id: 'hot_streak',
    title: '势如破竹',
    desc: (t) => `连续 ${t} 包开出 R 及以上将领`,
    targets: [3, 5, 8, 12],
    rewards: ['rare', 'superRare', 'mega', 'gold'],
    metric: (s) => s.stats.bestHotStreak || 0,
  },
  {
    id: 'market_claims',
    title: '兵马未动',
    desc: (t) => `在军需处累计领取 ${t} 次补给`,
    targets: [3, 12, 30, 60, 120],
    rewards: ['cavalry', 'rare', 'historical', 'mega', 'gold'],
    metric: (s) => s.stats.marketClaims || 0,
  },
  {
    id: 'favorites_count',
    title: '帐下亲信',
    desc: (t) => `收藏 ${t} 位心仪将领`,
    targets: [1, 5, 15, 30],
    rewards: ['base', 'rare', 'historical', 'superRare'],
    metric: (s) => s.cards.filter((c) => c.favorite).length,
  },
];

export const TOTAL_TROPHY_RUNGS = TROPHY_TRACKS.reduce((sum, tr) => sum + tr.targets.length, 0);
