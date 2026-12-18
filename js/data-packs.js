// Booster Pack Definitions for 《百万雄兵》
// Balanced 21-pack lineup aligned with the updated Feature system:
// Core (5) + Era (4, incl. merged 上古) + Region (6, 中亚) + Identity & Prestige (6) = 21 packs

export const PACK_GROUPS = [
  { key: 'core',   label: '核心卡包' },
  { key: 'era',    label: '时代主题' },
  { key: 'region', label: '战区主题' },
  { key: 'role',   label: '身份与威望' },
];

export const PACK_KINDS = {
  // Core & Tier Packs (5)
  base: {
    id: 'base',
    group: 'core',
    name: '基础军需包',
    sub: '全时代古今中外将领',
    cards: 1,
    tier: 'base',
    theme: 'indigo',
    icon: '⚔️',
    weights: null, // uses player level weights
  },
  rare: {
    id: 'rare',
    group: 'core',
    name: '精锐蓝包',
    sub: '必出 R 及以上将领',
    cards: 2,
    tier: 'blue',
    theme: 'cobalt',
    icon: '🛡️',
    weights: [0, 820, 160, 18, 2],
  },
  superRare: {
    id: 'superRare',
    group: 'core',
    name: '名将紫包',
    sub: '必出 SR 及以上史实名将',
    cards: 1,
    tier: 'purple',
    theme: 'royal',
    icon: '👑',
    weights: [0, 0, 910, 80, 10],
  },
  mega: {
    id: 'mega',
    group: 'core',
    name: '五连统帅包',
    sub: '一次开启 5 张 R 及以上将领',
    cards: 5,
    tier: 'purple',
    theme: 'amethyst',
    icon: '🎖️',
    weights: [0, 820, 160, 18, 2],
  },
  goldLegends: {
    id: 'goldLegends',
    group: 'core',
    name: '传奇名将金包',
    sub: '必出 SSR 或 UR 史实名将',
    cards: 1,
    tier: 'gold',
    theme: 'gold',
    icon: '🏛️',
    weights: [0, 0, 0, 95, 5],
    filter: { historicalOnly: true },
  },

  // Region Packs (6 — aligned with Star Map & Sandbox)
  china: {
    id: 'china',
    group: 'region',
    name: '华夏名将包',
    sub: '先秦至现代中华历代名将',
    cards: 3,
    tier: 'normal',
    theme: 'crimson',
    icon: '🐉',
    filter: { region: 'china' },
  },
  europe: {
    id: 'europe',
    group: 'region',
    name: '欧陆风云包',
    sub: '骑士、拿破仑至二战欧陆名将',
    cards: 3,
    tier: 'normal',
    theme: 'navy',
    icon: '🛡️',
    filter: { region: 'europe' },
  },
  med: {
    id: 'med',
    group: 'region',
    name: '地中海帝国包',
    sub: '希腊、罗马、迦太基与中东名将',
    cards: 3,
    tier: 'normal',
    theme: 'teal',
    icon: '🦅',
    filter: { region: 'med' },
  },
  eastasia: {
    id: 'eastasia',
    group: 'region',
    name: '东亚风云包',
    sub: '战国大名、忠武水师与东亚名将',
    cards: 3,
    tier: 'normal',
    theme: 'burgundy',
    icon: '⛩️',
    filter: { region: 'eastasia' },
  },
  steppe: {
    id: 'steppe',
    group: 'region',
    name: '中亚铁骑包',
    sub: '长生天铁骑与中亚大漠雄主',
    cards: 3,
    tier: 'normal',
    theme: 'ochre',
    icon: '🐎',
    filter: { region: 'steppe' },
  },
  americas: {
    id: 'americas',
    group: 'region',
    name: '新大陆将星包',
    sub: '独立战争、南北战争至太平洋名将',
    cards: 3,
    tier: 'normal',
    theme: 'slate',
    icon: '⭐',
    filter: { region: 'americas' },
  },

  // Era Packs (4 — classical now includes merged ancient + classical = 上古)
  classical: {
    id: 'classical',
    group: 'era',
    name: '上古将星包',
    sub: '先秦秦汉、三国、希腊罗马与迦太基',
    cards: 3,
    tier: 'normal',
    theme: 'teal',
    icon: '🏛️',
    filter: { era: 'classical' },
  },
  medieval: {
    id: 'medieval',
    group: 'era',
    name: '中古铁骑包',
    sub: '盛唐两宋、蒙古与十字军',
    cards: 3,
    tier: 'normal',
    theme: 'burgundy',
    icon: '🏰',
    filter: { era: 'medieval' },
  },
  earlymodern: {
    id: 'earlymodern',
    group: 'era',
    name: '近代火药包',
    sub: '明清战国、拿破仑与线列步兵',
    cards: 3,
    tier: 'normal',
    theme: 'navy',
    icon: '💣',
    filter: { era: 'earlymodern' },
  },
  modern: {
    id: 'modern',
    group: 'era',
    name: '现代风云包',
    sub: '一战、二战与现代大兵团名将',
    cards: 3,
    tier: 'normal',
    theme: 'slate',
    icon: '✈️',
    filter: { era: 'modern' },
  },

  // Identity (5 exact role-matched) + Prestige (1) = 6 Packs
  // Keep legacy IDs (command/valor/strategist/logistics/fortune/prestige) for 100% save & trophy compatibility!
  command: {
    id: 'command',
    group: 'role',
    name: '大军统帅包',
    sub: '身份「大军统帅」· 契合中军大帐（统帅）',
    cards: 3,
    tier: 'normal',
    theme: 'bronze',
    icon: '🚩',
    filter: { role: 'marshal' },
  },
  valor: {
    id: 'valor',
    group: 'role',
    name: '陷阵虎将包',
    sub: '身份「陷阵虎将」· 契合前锋营（武勇）',
    cards: 3,
    tier: 'normal',
    theme: 'crimson',
    icon: '🔥',
    filter: { role: 'vanguard' },
  },
  strategist: {
    id: 'strategist',
    group: 'role',
    name: '帷幄军师包',
    sub: '身份「帷幄军师」· 契合参赞幕府（谋略）',
    cards: 3,
    tier: 'normal',
    theme: 'emerald',
    icon: '📜',
    filter: { role: 'advisor' },
  },
  logistics: {
    id: 'logistics',
    group: 'role',
    name: '经略督帅包',
    sub: '身份「经略督帅」· 契合辎重督府（后勤）',
    cards: 3,
    tier: 'normal',
    theme: 'teal',
    icon: '⚙️',
    filter: { role: 'quartermaster' },
  },
  fortune: {
    id: 'fortune',
    group: 'role',
    name: '天命奇才包',
    sub: '身份「天命奇才」· 契合奇兵别部（天运）',
    cards: 3,
    tier: 'normal',
    theme: 'ocean',
    icon: '✨',
    filter: { role: 'destined' },
  },
  prestige: {
    id: 'prestige',
    group: 'role',
    name: '威震天下包',
    sub: '威望 ≥ 120 · 青史留名之显赫名将',
    cards: 3,
    tier: 'normal',
    theme: 'ochre',
    icon: '👑',
    filter: { minStat: { key: 'prestige', val: 120 } },
  },
};

export const SHELF_POOL_BY_TIER = {
  normal: [
    'china', 'europe', 'med', 'eastasia', 'steppe', 'americas',
    'classical', 'medieval', 'earlymodern', 'modern',
    'command', 'valor', 'strategist', 'logistics', 'fortune', 'prestige',
  ],
  blue:   ['rare'],
  purple: ['superRare', 'mega'],
};

// Sqrt-proportional weights based on actual roster pool sizes so small pools (e.g. 中亚 18) don't flood the shelf
export const NORMAL_SHELF_WEIGHTS = {
  europe:      27, // 711
  modern:      24, // 589
  earlymodern: 22, // 478
  valor:       22, // 496
  logistics:   21, // 459
  prestige:    18, // 449
  china:       17, // 300
  classical:   14, // 191 (merged 上古)
  command:     14, // 188
  fortune:     13, // 162
  med:         12, // 151
  americas:    12, // 141
  medieval:    12, // 140
  strategist:  10, // 93
  eastasia:     9, // 77
  steppe:       5, // 18
};

export const SHELF_TIER_WEIGHTS = [
  { tier: 'normal', weight: 46 },
  { tier: 'blue',   weight: 10 },
  { tier: 'purple', weight: 4 },
];
