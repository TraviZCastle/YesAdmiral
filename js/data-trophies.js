// Multi-tier achievement tracks (军功成就) with 5 color-coded rungs (TW, TB, TP, TO, TX)
// 98 tracks across 5 categories: 征战生涯 / 珍稀六维 / 战区时代 / 兵种专精 / 历史羁绊

export const TROPHY_TIERS = ['TW', 'TB', 'TP', 'TO', 'TX']; // White, Blue, Purple, Orange, Rainbow

export const TROPHY_CATEGORIES = [
  { id: 'all', label: '全部', icon: '🏆' },
  { id: 'bonds', label: '历史羁绊', icon: '🏛️' },
  { id: 'career', label: '征战生涯', icon: '🎖️' },
  { id: 'rarity_stats', label: '珍稀六维', icon: '💎' },
  { id: 'world', label: '战区时代', icon: '🌍' },
  { id: 'branches', label: '兵种专精', icon: '⚔️' },
];

export const HONOR_RANKS = [
  { minPct: 0,  title: '新晋校尉', badge: '🥉' },
  { minPct: 12, title: '讨逆将军', badge: '⚔️' },
  { minPct: 26, title: '征西将军', badge: '🛡️' },
  { minPct: 42, title: '骠骑大将军', badge: '🐎' },
  { minPct: 58, title: '大司马', badge: '👑' },
  { minPct: 75, title: '柱国大元帅', badge: '🌟' },
  { minPct: 90, title: '百万雄兵之主', badge: '🏆' },
];

export function getHonorRank(completedRungs, totalRungs) {
  const pct = totalRungs > 0 ? (completedRungs / totalRungs) * 100 : 0;
  let current = HONOR_RANKS[0];
  for (const r of HONOR_RANKS) {
    if (pct >= r.minPct) current = r;
  }
  return { ...current, pct };
}

// Helpers for clean, fast metric evaluation
function ownedNameSet(s) {
  const set = new Set();
  for (const c of s.cards || []) {
    if (c && c.name) set.add(c.name);
  }
  return set;
}

function uniqueHistoricalCount(s, predicate = null) {
  const set = new Set();
  for (const c of s.cards || []) {
    if (!c || !c.historical) continue;
    if (predicate && !predicate(c)) continue;
    set.add(c.name || c.id);
  }
  return set.size;
}

function uniqueStatMasterCount(s, statKey, threshold = 135) {
  const set = new Set();
  for (const c of s.cards || []) {
    if (!c || !c.stats) continue;
    if ((c.stats[statKey] || 0) >= threshold) {
      set.add(c.name || c.id);
    }
  }
  return set.size;
}

function fullDecksCount(s) {
  const decks = Array.isArray(s.decks) ? s.decks : [];
  let count = 0;
  for (const d of decks) {
    const slots = d?.slots || {};
    const filled = Object.values(slots).filter(Boolean).length;
    if (filled >= 5) count += 1;
  }
  return count;
}

function bestFullDeckPower(s) {
  const decks = Array.isArray(s.decks) ? s.decks : [];
  if (!decks.length) return 0;
  const byUid = new Map((s.cards || []).map((c) => [c.uid, c]));
  let best = 0;
  for (const d of decks) {
    const uids = Object.values(d?.slots || {}).filter(Boolean);
    if (uids.length < 5) continue;
    let sum = 0;
    let valid = 0;
    for (const uid of uids) {
      const card = byUid.get(uid);
      if (card) {
        sum += Number(card.score) || 0;
        valid += 1;
      }
    }
    if (valid >= 5 && sum > best) best = sum;
  }
  return best;
}

const BOND_TIERS_BY_SIZE = {
  12: { targets: [3, 6, 9, 12], rewards: ['base', 'rare', 'superRare', 'goldLegends'] },
  10: { targets: [2, 5, 8, 10], rewards: ['base', 'rare', 'superRare', 'goldLegends'] },
  7:  { targets: [3, 5, 7],     rewards: ['rare', 'superRare', 'goldLegends'] },
  6:  { targets: [2, 4, 6],     rewards: ['rare', 'superRare', 'goldLegends'] },
  5:  { targets: [2, 4, 5],     rewards: ['rare', 'superRare', 'goldLegends'] },
  4:  { targets: [2, 4],        rewards: ['superRare', 'goldLegends'] },
  3:  { targets: [2, 3],        rewards: ['superRare', 'goldLegends'] },
  2:  { targets: [2],           rewards: ['goldLegends'] },
};

function makeBondTrack(id, title, subtitle, members) {
  const n = members.length;
  const preset = BOND_TIERS_BY_SIZE[n];
  let targets, rewards;
  if (preset) {
    targets = [...preset.targets];
    rewards = [...preset.rewards];
  } else {
    const half = Math.max(1, Math.floor(n / 2));
    targets = n <= 2 ? [n] : n <= 4 ? [half, n] : [2, Math.ceil(n * 0.6), n];
    rewards = targets.map((_, idx) => (idx === targets.length - 1 ? 'goldLegends' : 'superRare'));
  }
  return {
    id,
    category: 'bonds',
    title,
    bondMembers: members,
    desc: (t) => (t >= members.length ? `${subtitle}（集齐全部 ${members.length} 位）` : `${subtitle}（集齐 ${t} / ${members.length} 位）`),
    targets,
    rewards,
    metric: (s) => {
      const owned = ownedNameSet(s);
      let c = 0;
      for (const m of members) {
        if (owned.has(m)) c += 1;
      }
      return c;
    },
  };
}

export const TROPHY_TRACKS = [
  // ============================================================
  // 1. 征战生涯 (career) — 10 tracks
  // ============================================================
  {
    id: 'packs_opened',
    category: 'career',
    title: '开疆拓土',
    desc: (t) => `累计开启 ${t} 个卡包`,
    targets: [10, 50, 200, 500, 1000],
    rewards: ['base', 'rare', 'superRare', 'superRare', 'goldLegends'],
    metric: (s) => s.stats.packsOpened || 0,
  },
  {
    id: 'collection_size',
    category: 'career',
    title: '点将成军',
    desc: (t) => `图鉴收录 ${t} 张将领卡牌`,
    targets: [10, 50, 200, 600, 1400],
    rewards: ['base', 'rare', 'superRare', 'superRare', 'goldLegends'],
    metric: (s) => (s.cards || []).length,
  },
  {
    id: 'player_level',
    category: 'career',
    title: '登坛拜将',
    desc: (t) => `统帅等级达到 Lv ${t}`,
    targets: [5, 20, 80, 200, 500],
    rewards: ['base', 'rare', 'superRare', 'superRare', 'goldLegends'],
    metric: (s) => s.level || 1,
  },
  {
    id: 'historical_count',
    category: 'career',
    title: '青史留名',
    desc: (t) => `收集 ${t} 位不同史实名将`,
    targets: [5, 30, 120, 400, 1000],
    rewards: ['base', 'rare', 'superRare', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s),
  },
  {
    id: 'market_claims',
    category: 'career',
    title: '兵马未动',
    desc: (t) => `在军需处累计领取 ${t} 次补给`,
    targets: [5, 20, 60, 150, 400],
    rewards: ['base', 'rare', 'superRare', 'superRare', 'goldLegends'],
    metric: (s) => s.stats.marketClaims || 0,
  },
  {
    id: 'pack_taster',
    category: 'career',
    title: '博采众长',
    desc: (t) => `开启过 ${t} 种不同类型的卡包`,
    targets: [3, 6, 10, 15, 20],
    rewards: ['base', 'rare', 'superRare', 'superRare', 'goldLegends'],
    metric: (s) => Object.keys(s.stats.packKindsOpened || {}).length,
  },
  {
    id: 'hot_streak',
    category: 'career',
    title: '势如破竹',
    desc: (t) => `连续 ${t} 包开出 R 及以上将领`,
    targets: [3, 5, 8, 12, 20],
    rewards: ['base', 'rare', 'superRare', 'superRare', 'goldLegends'],
    metric: (s) => s.stats.bestHotStreak || 0,
  },
  {
    id: 'favorites_count',
    category: 'career',
    title: '帐下亲信',
    desc: () => '收藏 1 位心仪将领',
    targets: [1],
    rewards: ['base'],
    metric: (s) => (s.cards || []).filter((c) => c.favorite).length,
  },
  {
    id: 'formations_built',
    category: 'career',
    title: '排兵布阵',
    desc: () => '编成 1 支满编五将阵容',
    targets: [1],
    rewards: ['rare'],
    metric: (s) => fullDecksCount(s),
  },
  {
    id: 'elite_legion_power',
    category: 'career',
    title: '王牌军团',
    desc: (t) => `单支满编阵容总战力达到 ${t}`,
    targets: [500, 600, 660, 695, 715],
    rewards: ['base', 'rare', 'superRare', 'superRare', 'goldLegends'],
    metric: (s) => bestFullDeckPower(s),
  },

  // ============================================================
  // 2. 珍稀与六维 (rarity_stats) — 12 tracks
  // ============================================================
  {
    id: 'full_house',
    category: 'rarity_stats',
    title: '五阶齐备',
    desc: (t) => `集齐 ${t} 种不同稀有度卡牌`,
    targets: [2, 3, 4, 5],
    rewards: ['base', 'rare', 'superRare', 'goldLegends'],
    metric: (s) => new Set((s.cards || []).map((c) => c.rarity)).size,
  },
  {
    id: 'rarity_R',
    category: 'rarity_stats',
    title: '精锐云集',
    desc: (t) => `拥有 ${t} 张 R 或以上卡牌`,
    targets: [10, 50, 150, 400, 1000],
    rewards: ['base', 'rare', 'superRare', 'superRare', 'goldLegends'],
    metric: (s) => (s.cards || []).filter((c) => ['R', 'SR', 'SSR', 'UR'].includes(c.rarity)).length,
  },
  {
    id: 'rarity_SR',
    category: 'rarity_stats',
    title: '名将如云',
    desc: (t) => `拥有 ${t} 张 SR 或以上卡牌`,
    targets: [5, 30, 100, 300, 800],
    rewards: ['base', 'rare', 'superRare', 'superRare', 'goldLegends'],
    metric: (s) => (s.cards || []).filter((c) => ['SR', 'SSR', 'UR'].includes(c.rarity)).length,
  },
  {
    id: 'rarity_SSR',
    category: 'rarity_stats',
    title: '统帅辈出',
    desc: (t) => `拥有 ${t} 张 SSR 或以上卡牌`,
    targets: [1, 10, 40, 100, 200],
    rewards: ['base', 'rare', 'superRare', 'superRare', 'goldLegends'],
    metric: (s) => (s.cards || []).filter((c) => ['SSR', 'UR'].includes(c.rarity)).length,
  },
  {
    id: 'rarity_UR',
    category: 'rarity_stats',
    title: '兵圣降世',
    desc: (t) => `收集 ${t} 位不同 UR 兵圣将领`,
    targets: [1, 5, 15, 40, 80],
    rewards: ['base', 'rare', 'superRare', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.rarity === 'UR'),
  },
  {
    id: 'talents_collected',
    category: 'rarity_stats',
    title: '百战奇谋',
    desc: (t) => `解锁 ${t} 种不同的将星天赋`,
    targets: [10, 25, 45, 70, 90],
    rewards: ['base', 'rare', 'superRare', 'superRare', 'goldLegends'],
    metric: (s) => {
      const set = new Set();
      (s.cards || []).forEach((c) => (c.talents || []).forEach((tl) => set.add(tl)));
      return set.size;
    },
  },
  {
    id: 'stat_master_command',
    category: 'rarity_stats',
    title: '统御天下',
    desc: (t) => `拥有 ${t} 位统帅 ≥ 135 的名将`,
    targets: [1, 5, 15, 35, 60],
    rewards: ['base', 'rare', 'command', 'superRare', 'goldLegends'],
    metric: (s) => uniqueStatMasterCount(s, 'command', 135),
  },
  {
    id: 'stat_master_strategy',
    category: 'rarity_stats',
    title: '神机妙算',
    desc: (t) => `拥有 ${t} 位谋略 ≥ 135 的名将`,
    targets: [1, 5, 15, 35, 60],
    rewards: ['base', 'rare', 'strategist', 'superRare', 'goldLegends'],
    metric: (s) => uniqueStatMasterCount(s, 'strategy', 135),
  },
  {
    id: 'stat_master_logistics',
    category: 'rarity_stats',
    title: '萧何转饷',
    desc: (t) => `拥有 ${t} 位后勤 ≥ 135 的名将`,
    targets: [1, 5, 15, 35, 60],
    rewards: ['base', 'rare', 'logistics', 'superRare', 'goldLegends'],
    metric: (s) => uniqueStatMasterCount(s, 'logistics', 135),
  },
  {
    id: 'stat_master_prestige',
    category: 'rarity_stats',
    title: '威震四海',
    desc: (t) => `拥有 ${t} 位威望 ≥ 135 的名将`,
    targets: [1, 5, 15, 35, 60],
    rewards: ['base', 'rare', 'prestige', 'superRare', 'goldLegends'],
    metric: (s) => uniqueStatMasterCount(s, 'prestige', 135),
  },
  {
    id: 'stat_master_fortune',
    category: 'rarity_stats',
    title: '天命所归',
    desc: (t) => `拥有 ${t} 位天运 ≥ 135 的名将`,
    targets: [1, 5, 15, 35, 60],
    rewards: ['base', 'rare', 'fortune', 'superRare', 'goldLegends'],
    metric: (s) => uniqueStatMasterCount(s, 'fortune', 135),
  },
  {
    id: 'stat_master_valor',
    category: 'rarity_stats',
    title: '万人之敌',
    desc: (t) => `拥有 ${t} 位武勇 ≥ 135 的名将`,
    targets: [1, 5, 15, 35, 60],
    rewards: ['base', 'rare', 'valor', 'superRare', 'goldLegends'],
    metric: (s) => uniqueStatMasterCount(s, 'valor', 135),
  },

  // ============================================================
  // 3. 战区与时代 (world) — 11 tracks
  // ============================================================
  {
    id: 'all_regions',
    category: 'world',
    title: '横扫六合',
    desc: (t) => `收集来自 ${t} 个不同战区的将领`,
    targets: [2, 4, 6],
    rewards: ['rare', 'superRare', 'goldLegends'],
    metric: (s) => new Set((s.cards || []).map((c) => c.region)).size,
  },
  {
    id: 'all_eras',
    category: 'world',
    title: '纵贯古今',
    desc: (t) => `收集跨越 ${t} 个不同时代的将领`,
    targets: [2, 3, 4],
    rewards: ['rare', 'superRare', 'goldLegends'],
    metric: (s) => new Set((s.cards || []).map((c) => (c.era === 'ancient' ? 'classical' : c.era)).filter(Boolean)).size,
  },
  {
    id: 'region_china',
    category: 'world',
    title: '华夏柱石',
    desc: (t) => `收集 ${t} 位华夏战区史实名将`,
    targets: [5, 25, 75, 160, 260],
    rewards: ['base', 'rare', 'china', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.region === 'china'),
  },
  {
    id: 'region_europe',
    category: 'world',
    title: '欧陆雄狮',
    desc: (t) => `收集 ${t} 位欧洲战区史实名将`,
    targets: [5, 25, 80, 180, 300],
    rewards: ['base', 'rare', 'europe', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.region === 'europe'),
  },
  {
    id: 'region_med',
    category: 'world',
    title: '地中海霸主',
    desc: (t) => `收集 ${t} 位地中海与中东史实名将`,
    targets: [3, 15, 45, 90, 140],
    rewards: ['base', 'rare', 'med', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.region === 'med'),
  },
  {
    id: 'region_steppe',
    category: 'world',
    title: '中亚铁骑',
    desc: (t) => `收集 ${t} 位中亚史实名将`,
    targets: [2, 6, 12, 20, 26],
    rewards: ['base', 'rare', 'steppe', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.region === 'steppe'),
  },
  {
    id: 'region_eastasia',
    category: 'world',
    title: '东亚风云',
    desc: (t) => `收集 ${t} 位东亚战区史实名将`,
    targets: [3, 10, 25, 50, 75],
    rewards: ['base', 'rare', 'eastasia', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.region === 'eastasia'),
  },
  {
    id: 'region_americas',
    category: 'world',
    title: '新大陆星火',
    desc: (t) => `收集 ${t} 位美洲战区史实名将`,
    targets: [3, 10, 25, 50, 75],
    rewards: ['base', 'rare', 'americas', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.region === 'americas'),
  },
  {
    id: 'era_ancient_classical',
    category: 'world',
    title: '上古先声',
    desc: (t) => `收集 ${t} 位上古/古典时代史实名将`,
    targets: [5, 25, 65, 120, 170],
    rewards: ['base', 'rare', 'classical', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.era === 'ancient' || c.era === 'classical'),
  },
  {
    id: 'era_medieval_earlymodern',
    category: 'world',
    title: '中古铁血',
    desc: (t) => `收集 ${t} 位中古/近代时代史实名将`,
    targets: [5, 30, 100, 220, 400],
    rewards: ['base', 'rare', 'medieval', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.era === 'medieval' || c.era === 'earlymodern'),
  },
  {
    id: 'era_modern',
    category: 'world',
    title: '现代雷霆',
    desc: (t) => `收集 ${t} 位现代史实名将`,
    targets: [5, 25, 80, 180, 320],
    rewards: ['base', 'rare', 'modern', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.era === 'modern'),
  },

  // ============================================================
  // 4. 兵种专精 (branches) — 6 tracks
  // ============================================================
  {
    id: 'branch_cavalry',
    category: 'branches',
    title: '迅疾如风',
    desc: (t) => `收集 ${t} 位机动系史实名将`,
    targets: [5, 20, 55, 110, 160],
    rewards: ['base', 'rare', 'branch_cavalry', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.branch === 'cavalry'),
  },
  {
    id: 'branch_infantry',
    category: 'branches',
    title: '步阵如山',
    desc: (t) => `收集 ${t} 位步战系史实名将`,
    targets: [5, 25, 75, 160, 280],
    rewards: ['base', 'rare', 'branch_infantry', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.branch === 'infantry'),
  },
  {
    id: 'branch_navy',
    category: 'branches',
    title: '海空制霸',
    desc: (t) => `收集 ${t} 位海空系史实名将`,
    targets: [3, 10, 25, 50, 85],
    rewards: ['base', 'rare', 'branch_navy', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.branch === 'navy'),
  },
  {
    id: 'branch_strategist',
    category: 'branches',
    title: '运筹帷幄',
    desc: (t) => `收集 ${t} 位谋略系史实名将`,
    targets: [3, 8, 15, 24, 32],
    rewards: ['base', 'rare', 'branch_strategist', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.branch === 'strategist'),
  },
  {
    id: 'branch_siege',
    category: 'branches',
    title: '远程破阵',
    desc: (t) => `收集 ${t} 位远战系史实名将`,
    targets: [5, 18, 45, 85, 130],
    rewards: ['base', 'rare', 'branch_siege', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.branch === 'siege' || c.branch === 'artillery'),
  },
  {
    id: 'branch_combined',
    category: 'branches',
    title: '军团统御',
    desc: (t) => `收集 ${t} 位军团系史实名将`,
    targets: [5, 20, 55, 110, 170],
    rewards: ['base', 'rare', 'branch_combined', 'superRare', 'goldLegends'],
    metric: (s) => uniqueHistoricalCount(s, (c) => c.branch === 'combined'),
  },

  // ============================================================
  // 5. 历史名将羁绊 (bonds) — 59 iconic historical set-collections
  // ============================================================
  makeBondTrack('bond_six_peaks', '六维登峰', '六维唯一满分传奇', ['拿破仑', '孙武', '艾森豪威尔', '成吉思汗', '刘秀', '项羽']),
  makeBondTrack('bond_warring_four', '战国四大名将', '千古兵家四柱', ['白起', '王翦', '廉颇', '李牧']),
  makeBondTrack('bond_chu_han_clash', '楚汉争锋', '秦末楚汉群雄与战场死敌', ['刘邦', '项羽', '韩信', '章邯', '英布', '彭越']),
  makeBondTrack('bond_han_twins', '帝国双璧', '封狼居胥、漠北扬威', ['卫青', '霍去病']),
  makeBondTrack('bond_han_founding', '大汉肇基', '运筹决胜、暗度陈仓', ['刘邦', '韩信', '张良']),
  makeBondTrack('bond_three_kingdoms', '三国争雄', '赤壁官渡、名帅辈出', ['曹操', '诸葛亮', '周瑜', '司马懿', '关羽', '张辽']),
  makeBondTrack('bond_five_tigers', '五虎上将', '蜀汉前、右、左、后与顺平名将', ['关羽', '张飞', '马超', '黄忠', '赵云']),
  makeBondTrack('bond_five_elites', '五子良将', '曹魏外姓五大名将', ['张辽', '乐进', '于禁', '张郃', '徐晃']),
  makeBondTrack('bond_wu_twelve_tigers', '江东十二虎臣', '东吴十二位猛将虎臣', ['程普', '黄盖', '韩当', '蒋钦', '周泰', '陈武', '董袭', '甘宁', '凌统', '徐盛', '潘璋', '丁奉']),
  makeBondTrack('bond_hebei_four_pillars', '河北四庭柱', '袁绍麾下四大名将', ['颜良', '文丑', '张郃', '高览']),
  makeBondTrack('bond_wu_four_governors', '东吴四大都督', '江东四代大都督', ['周瑜', '鲁肃', '吕蒙', '陆逊']),
  makeBondTrack('bond_wei_royal_generals', '曹魏宗室名将', '曹氏夏侯氏军团柱石', ['夏侯惇', '夏侯渊', '曹仁', '曹真']),
  makeBondTrack('bond_yuntai_generals', '云台名将', '东汉中兴云台群英', ['刘秀', '邓禹', '吴汉', '冯异', '岑彭', '耿弇']),
  makeBondTrack('bond_han_wu_expedition', '汉武北伐名将', '漠北封狼与西域靖边', ['卫青', '霍去病', '李广', '赵充国']),
  makeBondTrack('bond_jin_north_south', '魏晋南北朝', '淝水之战与府兵开宗', ['谢玄', '刘裕', '拓跋焘', '宇文泰', '陈庆之']),
  makeBondTrack('bond_tang_pillars', '大唐军神', '贞观盛世与再造唐室', ['李世民', '李靖', '苏定方', '郭子仪']),
  makeBondTrack('bond_tang_lingyan', '盛唐凌烟', '大唐开国与开边群英', ['李世民', '李靖', '尉迟恭', '秦琼', '李勣', '薛仁贵']),
  makeBondTrack('bond_five_dynasties', '五代雄主', '乱世亲征、终结藩镇', ['李存勖', '柴荣', '赵匡胤']),
  makeBondTrack('bond_khitan_legends', '契丹雄风', '大辽太祖、燕云军神与西辽菊儿汗', ['耶律阿保机', '耶律休哥', '耶律大石']),
  makeBondTrack('bond_jurchen_iron', '女真铁骑', '金初灭辽伐宋五巨头', ['完颜阿骨打', '完颜宗翰', '完颜宗望', '完颜宗弼', '完颜娄室']),
  makeBondTrack('bond_song_four_generals', '南宋中兴四将', '顺昌郾城、力保半壁', ['岳飞', '韩世忠', '刘锜', '吴玠']),
  makeBondTrack('bond_song_loyal', '两宋忠勇', '平定四方与保境安民', ['狄青', '曹彬', '宗泽', '岳飞', '韩世忠']),
  makeBondTrack('bond_ming_founding', '大明龙兴', '北伐元都、五出漠北', ['朱元璋', '徐达', '常遇春', '朱棣']),
  makeBondTrack('bond_late_ming_loyalists', '明末抗清忠烈', '关宁铁壁与江南孤忠', ['袁崇焕', '孙承宗', '卢象升', '李定国', '史可法']),
  makeBondTrack('bond_coastal_defense', '抗倭海防', '东南御倭与海疆铁壁', ['戚继光', '俞大猷', '郑成功', '李舜臣']),
  makeBondTrack('bond_imjin_war', '万历朝鲜名将', '壬辰抗倭与半岛决战诸将', ['李舜臣', '李如松', '陈璘', '立花宗茂', '加藤清正']),
  makeBondTrack('bond_qing_founders', '大清雄主', '萨尔浒松锦与三征噶尔丹', ['努尔哈赤', '皇太极', '多尔衮', '康熙']),
  makeBondTrack('bond_late_qing', '晚清砥柱', '收复新疆与镇南关大捷', ['曾国藩', '左宗棠', '冯子材']),
  makeBondTrack('bond_anti_japanese_heroes', '抗战铁军名将', '正面会战与敌后英烈', ['张自忠', '薛岳', '孙立人', '王耀武', '戴安澜', '左权', '彭雪枫']),
  makeBondTrack('bond_ten_marshals', '开国十大元帅', '共和国十位开国元帅', ['朱德', '彭德怀', '林彪', '刘伯承', '贺龙', '陈毅', '罗荣桓', '徐向前', '聂荣臻', '叶剑英']),
  makeBondTrack('bond_ten_senior_generals', '开国十大将', '共和国十位开国大将', ['粟裕', '徐海东', '黄克诚', '陈赓', '谭政', '萧劲光', '张云逸', '罗瑞卿', '王树声', '许光达']),
  makeBondTrack('bond_macedon_duo', '马其顿双雄', '父创方阵、子扫波斯', ['腓力二世', '亚历山大大帝']),
  makeBondTrack('bond_persian_emperors', '波斯双帝', '阿契美尼德开国与全盛万王之王', ['居鲁士大帝', '大流士一世']),
  makeBondTrack('bond_classical_greece', '古典希腊名帅', '马拉松、萨拉米斯与留克特拉', ['地米斯托克利', '米太亚德', '伊巴密浓达', '亚历山大大帝', '吕山德']),
  makeBondTrack('bond_western_four', '西洋四大名帅', '西方军事史四座丰碑', ['亚历山大大帝', '汉尼拔', '凯撒', '拿破仑']),
  makeBondTrack('bond_roman_republic_hegemony', '罗马霸权缔造者', '军制改革与内战双雄', ['马略', '苏拉', '凯撒', '庞培', '阿格里帕']),
  makeBondTrack('bond_roman_pillars', '罗马帝国柱石', '从共和国到拜占庭的军团脊梁', ['凯撒', '大西庇阿', '奥勒良', '君士坦丁大帝', '贝利撒留']),
  makeBondTrack('bond_justinian_twins', '查士丁尼双璧', '拜占庭光复西罗马的两代不败名帅', ['贝利撒留', '纳尔西斯']),
  makeBondTrack('bond_arab_conquerors', '阿拉伯征服四帅', '横扫叙利亚、埃及、波斯与伊比利亚', ['哈立德', '阿姆鲁', '瓦卡斯', '塔里克']),
  makeBondTrack('bond_steppe_conquerors', '草原天骄', '横扫欧亚的铁骑统帅', ['成吉思汗', '速不台', '拔都', '帖木儿']),
  makeBondTrack('bond_golden_family', '黄金家族', '成吉思汗与蒙古帝国三代核心统治者', ['成吉思汗', '拖雷', '拔都', '旭烈兀', '忽必烈']),
  makeBondTrack('bond_crescent_cross', '新月与十字', '地中海与近东百年争锋', ['萨拉丁', '狮心王理查', '拜巴尔一世', '穆罕默德二世', '苏莱曼大帝']),
  makeBondTrack('bond_napoleon_marshals', '法兰西雄鹰', '拿破仑帝国元帅团', ['拿破仑', '马塞纳', '内伊', '缪拉']),
  makeBondTrack('bond_anti_napoleon_coalition', '反法同盟名帅', '滑铁卢与莱比锡决战统帅', ['威灵顿公爵', '布吕歇尔', '库图佐夫', '卡尔大公', '巴格拉季昂']),
  makeBondTrack('bond_europe_earlymodern', '欧陆近代名帅', '三十年战争至拿破仑时代名将', ['古斯塔夫二世', '腓特烈大帝', '欧根亲王', '苏沃洛夫', '威灵顿公爵', '约翰·丘吉尔']),
  makeBondTrack('bond_age_of_sail', '风帆海权争霸', '英西、英荷与英法三百年海权传奇', ['德雷克', '特隆普', '德·鲁伊特', '纳尔逊']),
  makeBondTrack('bond_us_civil_war', '南北战争名帅', '联邦与邦联双壁', ['格兰特', '谢尔曼', '罗伯特·李', '石墙杰克逊']),
  makeBondTrack('bond_south_america_liberators', '南美解放三杰', '安第斯翻越与南美独立建国三雄', ['玻利瓦尔', '圣马丁', '苏克雷']),
  makeBondTrack('bond_ww1_marshals', '一战铁血元帅', '马恩河、东线与中东决战', ['福煦', '兴登堡', '鲁登道夫', '马肯森', '勃鲁西洛夫', '阿伦比']),
  makeBondTrack('bond_ww2_soviet_marshals', '二战苏联元帅团', '斯大林格勒至攻克柏林', ['朱可夫', '罗科索夫斯基', '华西列夫斯基', '科涅夫', '崔可夫', '瓦图京']),
  makeBondTrack('bond_ww2_western_allies', '美英盟军名将', '诺曼底、北非与缅甸决胜', ['艾森豪威尔', '马歇尔', '巴顿', '布拉德利', '蒙哥马利', '斯利姆']),
  makeBondTrack('bond_us_five_stars', '美国二战五星上将', '二战美军陆海空五星统帅全集', ['马歇尔', '麦克阿瑟', '艾森豪威尔', '亨利·阿诺德', '尼米兹', '欧内斯特·金', '哈尔西']),
  makeBondTrack('bond_pacific_naval_air', '太平洋海空名将', '中途岛与莱特湾航母决战', ['尼米兹', '斯普鲁恩斯', '哈尔西', '麦克阿瑟']),
  makeBondTrack('bond_armor_blitz', '装甲闪电', '二战机动装甲战代表将领', ['曼施坦因', '古德里安', '隆美尔']),
  makeBondTrack('bond_sea_lords', '天下海权', '决胜大洋的传奇海军统帅', ['纳尔逊', '李舜臣', '尼米兹', '郑成功']),
  makeBondTrack('bond_americas_legends', '新大陆名帅', '南北美洲独立与内战统帅', ['华盛顿', '格兰特', '罗伯特·李', '玻利瓦尔']),
  makeBondTrack('bond_sengoku_lords', '东亚战国雄主', '川中岛与关原群雄', ['织田信长', '丰臣秀吉', '德川家康', '武田信玄', '上杉谦信']),
  makeBondTrack('bond_korean_guardians', '半岛护国名帅', '高句丽至朝鲜王朝五代军神', ['广开土大王', '乙支文德', '姜邯赞', '李成桂', '李舜臣']),
  makeBondTrack('bond_vietnam_three_eras', '越南三代名帅', '白藤江、升龙奇袭与奠边府', ['陈兴道', '阮惠', '武元甲']),
];

export const TOTAL_TROPHY_RUNGS = TROPHY_TRACKS.reduce((sum, tr) => sum + tr.targets.length, 0);
