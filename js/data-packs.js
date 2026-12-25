// Booster Pack Definitions for 《百万雄兵》
// Balanced 27-pack lineup aligned with the updated Feature system:
// Core (5) + Era (4, incl. merged 上古) + Region (6, 中亚) + Identity & Fortune (6) + Branch (6) = 27 packs

export const PACK_GROUPS = [
  { key: 'core',   label: '核心卡包' },
  { key: 'era',    label: '时代主题' },
  { key: 'region', label: '战区主题' },
  { key: 'branch', label: '兵种专精' },
  { key: 'role',   label: '身份与威望' },
];

export const PACK_KINDS = {
  // Core & Tier Packs (5 — exclusive reserved color families: Ash-White / Blue / Purple / Gold / Red)
  base: {
    id: 'base',
    group: 'core',
    name: '基础军需包',
    sub: '全时代古今中外将领',
    cards: 1,
    tier: 'base',
    theme: 'silver',
    icon: '⚔️',
    weights: null, // uses player level weights
  },
  rare: {
    id: 'rare',
    group: 'core',
    name: '精锐蓝包',
    sub: '一次开启 3 张 R 及以上将领',
    cards: 3,
    tier: 'blue',
    theme: 'cobalt',
    icon: '🛡️',
    weights: [0, 820, 160, 18, 2],
  },
  superRare: {
    id: 'superRare',
    group: 'core',
    name: '名将紫包',
    sub: '一次开启 3 张 SR 及以上史实名将',
    cards: 3,
    tier: 'purple',
    theme: 'royal',
    icon: '👑',
    weights: [0, 0, 910, 80, 10],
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
  lucky: {
    id: 'lucky',
    group: 'core',
    name: '幸运包',
    sub: '极稀现世 · 30% 1张UR / 70% 3张SSR',
    cards: 1,
    cardsLabel: '1 或 3 张卡',
    tier: 'lucky',
    theme: 'prism',
    icon: '🍀',
    luckyOutcomes: [
      { weight: 30, rarity: 'UR',  count: 1, label: '1 张 UR 兵圣' },
      { weight: 70, rarity: 'SSR', count: 3, label: '3 张 SSR 统帅' },
    ],
  },

  // Region Packs (6 — balanced across Cinnabar / Onyx / Turquoise / Bamboo / Camel-Leather / Terracotta)
  china: {
    id: 'china',
    group: 'region',
    name: '华夏名将包',
    sub: '先秦至现代中华历代名将',
    cards: 3,
    tier: 'normal',
    theme: 'cinnabarLacquer',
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
    theme: 'onyxSteel',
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
    theme: 'turquoise',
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
    theme: 'bambooGreen',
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
    theme: 'camelLeather',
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
    theme: 'terracotta',
    icon: '⭐',
    filter: { region: 'americas' },
  },

  // Era Packs (4 — Bronze-Umber / Forest-Moss / Burnt-Sienna / Olive-Drab)
  classical: {
    id: 'classical',
    group: 'era',
    name: '上古将星包',
    sub: '先秦秦汉、三国、希腊罗马与迦太基',
    cards: 3,
    tier: 'normal',
    theme: 'bronzeUmber',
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
    theme: 'rosewood',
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
    theme: 'burntSienna',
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
    theme: 'oliveDrab',
    icon: '✈️',
    filter: { era: 'modern' },
  },

  // Identity (5 exact role-matched) + Fortune (1) = 6 Packs
  command: {
    id: 'command',
    group: 'role',
    name: '大军统帅包',
    sub: '身份「大军统帅」· 核心属性「统帅」',
    cards: 3,
    tier: 'normal',
    theme: 'obsidianBronze',
    icon: '🚩',
    filter: { role: 'marshal' },
  },
  valor: {
    id: 'valor',
    group: 'role',
    name: '陷阵虎将包',
    sub: '身份「陷阵虎将」· 核心属性「武勇」',
    cards: 3,
    tier: 'normal',
    theme: 'flameOrange',
    icon: '🔥',
    filter: { role: 'vanguard' },
  },
  strategist: {
    id: 'strategist',
    group: 'role',
    name: '帷幄军师包',
    sub: '身份「帷幄军师」· 核心属性「谋略」',
    cards: 3,
    tier: 'normal',
    theme: 'malachite',
    icon: '📜',
    filter: { role: 'advisor' },
  },
  logistics: {
    id: 'logistics',
    group: 'role',
    name: '经略督帅包',
    sub: '身份「经略督帅」· 核心属性「后勤」',
    cards: 3,
    tier: 'normal',
    theme: 'walnutWood',
    icon: '⚙️',
    filter: { role: 'quartermaster' },
  },
  prestige: {
    id: 'prestige',
    group: 'role',
    name: '威震天下包',
    sub: '身份「威震天下」· 核心属性「威望」',
    cards: 3,
    tier: 'normal',
    theme: 'burgundyOnyx',
    icon: '👑',
    filter: { role: 'destined' },
  },
  fortune: {
    id: 'fortune',
    group: 'role',
    name: '天命奇才包',
    sub: '天运 ≥ 120 · 气运加身之奇才名将',
    cards: 3,
    tier: 'normal',
    theme: 'mintJade',
    icon: '✨',
    filter: { minStat: { key: 'fortune', val: 120 } },
  },

  // Branch Specialization Packs (6 — Iron-Olive / Saddle-Copper / Espresso-Iron / Obsidian-Jade / Deep-Teal / Celadon-Sage)
  branch_infantry: {
    id: 'branch_infantry',
    group: 'branch',
    name: '步战精锐包',
    sub: '兵种「步战」· 步阵如山之百战劲旅',
    cards: 3,
    tier: 'normal',
    theme: 'ironCharcoal',
    icon: '🛡️',
    filter: { branch: 'infantry' },
  },
  branch_cavalry: {
    id: 'branch_cavalry',
    group: 'branch',
    name: '机动铁骑包',
    sub: '兵种「机动」· 疾风突击与装甲闪击名将',
    cards: 3,
    tier: 'normal',
    theme: 'saddleCopper',
    icon: '🐎',
    filter: { branch: 'cavalry' },
  },
  branch_siege: {
    id: 'branch_siege',
    group: 'branch',
    name: '远战破阵包',
    sub: '兵种「远战」· 弓弩火炮与攻城拔寨名帅',
    cards: 3,
    tier: 'normal',
    theme: 'espressoIron',
    icon: '🎯',
    filter: { branch: 'siege' },
  },
  branch_combined: {
    id: 'branch_combined',
    group: 'branch',
    name: '军团统御包',
    sub: '兵种「军团」· 统筹大兵团与诸兵协同统帅',
    cards: 3,
    tier: 'normal',
    theme: 'darkMahogany',
    icon: '⚔️',
    filter: { branch: 'combined' },
  },
  branch_navy: {
    id: 'branch_navy',
    group: 'branch',
    name: '海空制霸包',
    sub: '兵种「海空」· 纵横江海与制空决战名将',
    cards: 3,
    tier: 'normal',
    theme: 'deepTeal',
    icon: '⚓',
    filter: { branch: 'navy' },
  },
  branch_strategist: {
    id: 'branch_strategist',
    group: 'branch',
    name: '谋略奇正包',
    sub: '兵种「谋略」· 运筹帷幄与以奇制胜智将',
    cards: 3,
    tier: 'normal',
    theme: 'celadonSage',
    icon: '📜',
    filter: { branch: 'strategist' },
  },
};

export const LUCKY_SPAWN_CHANCE = 0.001; // 0.1% rare spawn rate on shelf refresh & level-up chests

export const SHELF_POOL_BY_TIER = {
  base:   ['base'],
  normal: [
    'china', 'europe', 'med', 'eastasia', 'steppe', 'americas',
    'classical', 'medieval', 'earlymodern', 'modern',
    'branch_infantry', 'branch_cavalry', 'branch_siege', 'branch_combined', 'branch_navy', 'branch_strategist',
    'command', 'valor', 'strategist', 'logistics', 'prestige', 'fortune',
  ],
  blue:   ['rare'],
  purple: ['superRare'],
  gold:   ['goldLegends'],
  lucky:  ['lucky'],
};

// Per-tier unlock wait time when a newly rolled pack appears on a claimed shelf slot
export const SHELF_TIER_COOLDOWN_MS = {
  base:   5 * 60 * 1000,    // 5 分钟（基础军需包 / 白包）
  normal: 15 * 60 * 1000,   // 15 分钟（主题/专精特殊包）
  blue:   15 * 60 * 1000,   // 15 分钟（精锐蓝包）
  purple: 30 * 60 * 1000,   // 30 分钟（名将紫包）
  gold:   60 * 60 * 1000,   // 1 小时（传奇名将金包）
  lucky:  180 * 60 * 1000,  // 3 小时（幸运包）
};

// Sqrt-proportional weights based on actual 1,452 roster pool sizes
export const NORMAL_SHELF_WEIGHTS = {
  europe:            27, // 719
  modern:            24, // 594
  branch_infantry:   23, // 511
  earlymodern:       22, // 493
  logistics:         23, // 551
  valor:             21, // 446
  china:             18, // 314
  branch_navy:       16, // 272
  classical:         14, // 201
  branch_combined:   14, // 201
  branch_cavalry:    14, // 195
  command:           14, // 187
  prestige:          13, // 170
  branch_siege:      13, // 168
  medieval:          13, // 164
  med:               13, // 158
  fortune:           13, // ~160+
  americas:          12, // 144
  branch_strategist: 10, // 105
  strategist:        10, // 98
  eastasia:           9, // 85
  steppe:             6, // 32
};

export const SHELF_TIER_WEIGHTS = [
  { tier: 'base',   weight: 16 },
  { tier: 'normal', weight: 46 },
  { tier: 'blue',   weight: 10 },
  { tier: 'purple', weight: 4.5 },
  { tier: 'gold',   weight: 1.5 },
];
