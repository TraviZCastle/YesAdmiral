// Core game configuration & constants for 《百万雄兵》

export const TOTAL_POOL = 1_000_000; // 百万雄兵 (NO. 000001 - NO. 1000000)
export const BASE_START_PACKS = 6;
export const LEVEL_CELLS = 10; // exact 10 cells per level (1 XP = 1 cell, flat per level like 100bcards)
export const LEVEL_CHARGE = [1, 2, 4, 8, 16]; // N +1, R +2, SR +4, SSR +8, UR +16
export const BASIC_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes (5 min per pack × 3 packs)
export const SHELF_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
export const GIFT_DAILY_LIMIT = 3;
export const SAVE_KEY = 'baiwan_xiongbing_save_v1';

export const RARITIES = [
  { key: 'N',   name: '普通', en: 'Common',     xp: 1,  scoreMin: 1,   scoreMax: 59,  poolShare: 1_000_000, color: '#6b6570' },
  { key: 'R',   name: '精锐', en: 'Rare',       xp: 2,  scoreMin: 60,  scoreMax: 89,  poolShare: 200_000,   color: '#2563eb' },
  { key: 'SR',  name: '名将', en: 'Super Rare', xp: 4,  scoreMin: 90,  scoreMax: 119, poolShare: 1_452,     color: '#7c3aed' },
  { key: 'SSR', name: '统帅', en: 'Legend',     xp: 8,  scoreMin: 120, scoreMax: 134, poolShare: 396,       color: '#d97706' },
  { key: 'UR',  name: '兵圣', en: 'Mythic',     xp: 16, scoreMin: 135, scoreMax: 150, poolShare: 100,       color: '#db2777' },
];

export const TIER_SCORE_BOUNDS = {
  N:   [1, 59],
  R:   [60, 89],
  SR:  [90, 119],
  SSR: [120, 134],
  UR:  [135, 150],
};

export const RARITY_INDEX = { N: 0, R: 1, SR: 2, SSR: 3, UR: 4 };

// Duplicate Card Medal System (百战勋阶):
// 1张: 0勋 (+0%)
// 2~4张: 蓝底 1~3星 (+1%)
// 5~7张: 紫底 1~3星 (+2%)
// 8~10张: 金底 1~3星 (+3%)
// 11~13张: 幻彩 1~3星 (+4%)
// 14~20张: 幻彩 4~10星 (+5%, 显示 🎖️×4 ~ 🎖️×10)
// 此后每 10 星 +1%（21~30张 +6%, 31~40张 +7%, 41~50张 +8%, 51~60张 +9%, 61张+ +10% 封顶）
export const MEDAL_MAX_BONUS_PCT = 10;
export const MEDAL_BASE_CAP_PCT = 5; // 未拥有 10 位 UR/SSR 原始 >= +6%（21张+）名将前，勋阶加成封顶 +5%
export const MEDAL_UNLOCK_TIER6_COUNT = 10;
export const MEDAL_MAX_LEVEL = 10; // legacy alias (max bonusPct = 10)
export const MEDAL_TIERS = [
  { key: 'none',   tierIdx: 0, minCopies: 1,  maxCopies: 1,  name: '未授勋',   bonusPct: 0,  cls: 'medal-gray',   rangeLabel: '1 张' },
  { key: 'blue',   tierIdx: 1, minCopies: 2,  maxCopies: 4,  name: '精锐蓝勋', bonusPct: 1,  cls: 'medal-blue',   rangeLabel: '2～4 张（1～3星）' },
  { key: 'purple', tierIdx: 2, minCopies: 5,  maxCopies: 7,  name: '名将紫勋', bonusPct: 2,  cls: 'medal-purple', rangeLabel: '5～7 张（1～3星）' },
  { key: 'gold',   tierIdx: 3, minCopies: 8,  maxCopies: 10, name: '传奇金勋', bonusPct: 3,  cls: 'medal-gold',   rangeLabel: '8～10 张（1～3星）' },
  { key: 'prism',  tierIdx: 4, minCopies: 11, maxCopies: 13, name: '幻彩元帅勋', bonusPct: 4, cls: 'medal-prism',  rangeLabel: '11～13 张（1～3星）' },
  { key: 'prism4', tierIdx: 5, minCopies: 14, maxCopies: 20, name: '幻彩元帅勋', bonusPct: 5, cls: 'medal-prism',  rangeLabel: '14～20 张（4～10星）' },
  { key: 'prism6', tierIdx: 6, minCopies: 21, maxCopies: 60, name: '幻彩元帅勋', bonusPct: 6, cls: 'medal-prism',  rangeLabel: '每增 10 星 +1%（需 10 位 UR/SSR 达 21张+ 解锁）' },
  { key: 'prism10',tierIdx: 7, minCopies: 61, maxCopies: Infinity, name: '幻彩元帅勋', bonusPct: 10, cls: 'medal-prism', rangeLabel: '61 张+（51星+ 封顶）' },
];

export const MEDAL_COPIES_FOR_BONUS = [1, 2, 5, 8, 11, 14, 21, 31, 41, 51, 61];

export function getPlayerMedalCapInfo(stateOrCards) {
  const cards = Array.isArray(stateOrCards) ? stateOrCards : (stateOrCards?.cards || []);
  let count6Plus = 0;
  for (const c of cards) {
    if (!c || !c.historical) continue;
    if (c.rarity !== 'UR' && c.rarity !== 'SSR') continue;
    if ((Number(c.copies) || 1) >= 21) count6Plus += 1;
  }
  const unlocked = count6Plus >= MEDAL_UNLOCK_TIER6_COUNT;
  return {
    capPct: unlocked ? MEDAL_MAX_BONUS_PCT : MEDAL_BASE_CAP_PCT,
    count6Plus,
    needed: MEDAL_UNLOCK_TIER6_COUNT,
    unlocked,
  };
}

export function getPlayerMedalCapPct(stateOrCards) {
  return getPlayerMedalCapInfo(stateOrCards).capPct;
}

export function getEffectiveCardScore(card, medalCapPct = MEDAL_MAX_BONUS_PCT) {
  const base = Number(card?.score) || 0;
  const m = getCardMedalInfo(card, medalCapPct);
  return Number((base * (1 + m.bonusMult)).toFixed(4));
}

export function getCardMedalInfo(cardOrCopies, maxBonusPct = MEDAL_MAX_BONUS_PCT) {
  const copies = Math.max(
    1,
    Math.floor(typeof cardOrCopies === 'number' ? cardOrCopies : (cardOrCopies?.copies || 1))
  );
  const capPct = Math.max(MEDAL_BASE_CAP_PCT, Math.min(MEDAL_MAX_BONUS_PCT, Number(maxBonusPct) || MEDAL_MAX_BONUS_PCT));
  if (copies <= 1) {
    return {
      copies: 1,
      tierKey: 'none',
      tierIdx: 0,
      stars: 0,
      level: 0,
      name: '未授勋',
      cls: 'medal-gray',
      rawBonusPct: 0,
      bonusPct: 0,
      bonusMult: 0,
      capPct,
      cappedByProgress: false,
      numeric: false,
      isMax: false,
      nextBonusCopies: 2,
    };
  }
  if (copies <= 4) {
    return {
      copies,
      tierKey: 'blue',
      tierIdx: 1,
      stars: copies - 1, // 1..3
      level: 1,
      name: `精锐蓝勋 ${copies - 1}星`,
      cls: 'medal-blue',
      rawBonusPct: 1,
      bonusPct: 1,
      bonusMult: 0.01,
      capPct,
      cappedByProgress: false,
      numeric: false,
      isMax: false,
      nextBonusCopies: 5,
    };
  }
  if (copies <= 7) {
    return {
      copies,
      tierKey: 'purple',
      tierIdx: 2,
      stars: copies - 4, // 1..3
      level: 2,
      name: `名将紫勋 ${copies - 4}星`,
      cls: 'medal-purple',
      rawBonusPct: 2,
      bonusPct: 2,
      bonusMult: 0.02,
      capPct,
      cappedByProgress: false,
      numeric: false,
      isMax: false,
      nextBonusCopies: 8,
    };
  }
  if (copies <= 10) {
    return {
      copies,
      tierKey: 'gold',
      tierIdx: 3,
      stars: copies - 7, // 1..3
      level: 3,
      name: `传奇金勋 ${copies - 7}星`,
      cls: 'medal-gold',
      rawBonusPct: 3,
      bonusPct: 3,
      bonusMult: 0.03,
      capPct,
      cappedByProgress: false,
      numeric: false,
      isMax: false,
      nextBonusCopies: 11,
    };
  }
  const stars = copies - 10; // 11->1, 12->2, 13->3, 14->4, 20->10, 21->11, 61->51
  let rawBonusPct = 4;
  let nextBonusCopies = 14;
  if (stars >= 4) {
    const extraSteps = Math.floor((stars - 1) / 10); // 4..10 -> 0 (+5%), 11..20 -> 1 (+6%), ..., 51+ -> 5 (+10%)
    rawBonusPct = Math.min(MEDAL_MAX_BONUS_PCT, 5 + extraSteps);
    nextBonusCopies = rawBonusPct >= MEDAL_MAX_BONUS_PCT ? null : 10 + (extraSteps + 1) * 10 + 1;
  }
  const bonusPct = Math.min(rawBonusPct, capPct);
  return {
    copies,
    tierKey: 'prism',
    tierIdx: 4,
    stars,
    level: bonusPct,
    name: `幻彩元帅勋 ${stars}星`,
    cls: 'medal-prism',
    rawBonusPct,
    bonusPct,
    bonusMult: bonusPct / 100,
    capPct,
    cappedByProgress: rawBonusPct > bonusPct,
    numeric: stars >= 4,
    isMax: rawBonusPct >= MEDAL_MAX_BONUS_PCT,
    nextBonusCopies,
  };
}

export const STATS = [
  { key: 'command',   label: '统帅', desc: '调度大军、阵型掌控与协同作战能力' },
  { key: 'strategy',  label: '谋略', desc: '兵法奇谋、战局预判与以弱胜强之智' },
  { key: 'logistics', label: '后勤', desc: '军需补给、筑城设防与远程行军组织' },
  { key: 'prestige',  label: '威望', desc: '军心凝聚、名震敌胆与青史留名之望' },
  { key: 'fortune',   label: '天运', desc: '战场天时、绝境逢生与历史机遇眷顾' },
  { key: 'valor',     label: '武勇', desc: '冲锋陷阵、斩将夺旗与临危不惧之勇' },
];

export const ERAS = [
  { id: 'ancient',     label: '上古', range: '公元前3000 - 前221', palette: ['#b86b35', '#d99a5b', '#7b4322'] },
  { id: 'classical',   label: '古典帝国', range: '前221 - 公元500',    palette: ['#2e7d8a', '#5daeb8', '#1b4f59'] },
  { id: 'medieval',    label: '中古铁骑', range: '500 - 1500',        palette: ['#8a2e46', '#c25772', '#521827'] },
  { id: 'earlymodern', label: '火药列强', range: '1500 - 1900',       palette: ['#264273', '#4f73b0', '#162847'] },
  { id: 'modern',      label: '现代风云', range: '1900 - 当代',       palette: ['#355f6b', '#6096a6', '#1e3942'] },
];

export const REGIONS = [
  { id: 'china',    label: '华夏',   icon: '🐉' },
  { id: 'eastasia', label: '东亚',   icon: '⛩️' },
  { id: 'steppe',   label: '中亚', icon: '🐎' },
  { id: 'europe',   label: '欧洲',   icon: '🛡️' },
  { id: 'med',      label: '地中海与中东', icon: '🦅' },
  { id: 'americas', label: '美洲',   icon: '⭐' },
];

export const BRANCHES = [
  { id: 'infantry', label: '步战', icon: '🛡️' },
  { id: 'cavalry',  label: '机动', icon: '🐎' },
  { id: 'navy',     label: '海空', icon: '⚓' },
  { id: 'siege',    label: '远战', icon: '🎯' },
  { id: 'strategist', label: '谋略', icon: '📜' },
  { id: 'combined', label: '军团', icon: '⚔️' },
];

// Level milestone weights [N, R, SR, SSR, UR] (all sum to 100,000 for exact percentage calibration)
// Lv.1   -> UR 0.01%
// Lv.100 -> UR 0.10%
// Lv.250 -> UR 0.25%
// Lv.1000+ (hard cap, no further growth after Lv.1000) -> UR 1.00%
export const LEVEL_START_WEIGHTS = [86000, 12500,  1400,   90,   10];
export const LEVEL_100_WEIGHTS   = [65800, 26000,  7200,  900,  100];
export const LEVEL_250_WEIGHTS   = [57000, 29750, 11000, 2000,  250];
export const LEVEL_1000_WEIGHTS  = [42000, 33000, 18000, 6000, 1000];
export const LEVEL_FULL_WEIGHTS  = LEVEL_100_WEIGHTS; // legacy alias

export function getLevelWeights(level) {
  const lv = Math.max(1, Math.min(1000, level));
  if (lv <= 100) {
    const t = (lv - 1) / 99;
    const smooth = 1 - Math.pow(1 - t, 1.35);
    return LEVEL_START_WEIGHTS.map((s, i) => s + (LEVEL_100_WEIGHTS[i] - s) * smooth);
  }
  if (lv <= 250) {
    const t = (lv - 100) / 150;
    const smooth = 1 - Math.pow(1 - t, 1.15);
    return LEVEL_100_WEIGHTS.map((s, i) => s + (LEVEL_250_WEIGHTS[i] - s) * smooth);
  }
  const t = (lv - 250) / 750;
  const smooth = 1 - Math.pow(1 - t, 1.4);
  return LEVEL_250_WEIGHTS.map((s, i) => s + (LEVEL_1000_WEIGHTS[i] - s) * smooth);
}

// Normalized level progress [0..1] from Lv.1 to Lv.1000 (capped at Lv.1000) for special packs
function getLevelBonusProgress(level) {
  const lv = Math.max(1, Math.min(1000, level));
  if (lv <= 100) {
    return 0.20 * (1 - Math.pow(1 - (lv - 1) / 99, 1.35));
  }
  if (lv <= 250) {
    return 0.20 + 0.25 * (1 - Math.pow(1 - (lv - 100) / 150, 1.15));
  }
  return 0.45 + 0.55 * (1 - Math.pow(1 - (lv - 250) / 750, 1.4));
}

// Exact Lv.1000 cap target distributions (sum = 1000) for tiered & special themed packs:
// - rare & all themed special packs (tier === 'normal'): UR 0.20% -> 1.50% (R+ guaranteed, identical to Blue Pack!)
// - superRare (名将紫包): UR 1.00% -> 2.50%
// - goldLegends (传奇名将金包): UR 5.00% -> 7.50%
export const RARE_START_WEIGHTS = [0, 820, 160, 18, 2];
export const PACK_1000_WEIGHTS = {
  rare:        [0, 690, 230,  65, 15],
  superRare:   [0,   0, 825, 150, 25],
  goldLegends: [0,   0,   0, 925, 75],
};

// Effective weights for ANY pack at a given player level (hard capped at Lv.1000)
export function getPackWeights(packDef, level) {
  // All themed special packs (tier === 'normal': 战区/时代/身份/兵种) share exact Blue Pack (rare) drop rates!
  const isSpecialNormal = packDef?.tier === 'normal';
  const rawStart = packDef?.weights || (isSpecialNormal ? RARE_START_WEIGHTS : null);
  if (!rawStart) return getLevelWeights(level);
  const p = getLevelBonusProgress(level);
  const baseSum = rawStart.reduce((a, b) => a + b, 0) || 1;
  const startNorm = rawStart.map((w) => (w / baseSum) * 1000);
  const endNorm = PACK_1000_WEIGHTS[packDef.id] || (isSpecialNormal ? PACK_1000_WEIGHTS.rare : null);
  if (endNorm) {
    return startNorm.map((s, i) => s + (endNorm[i] - s) * p);
  }
  return startNorm;
}

export function weightsToProbs(weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / sum);
}

// Stat value -> rarity badge threshold (strict closed-interval 150-point scale: 1-59 N, 60-89 R, 90-119 SR, 120-134 SSR, 135-150 UR)
export function getStatRarity(val) {
  if (val >= 135) return 'UR';
  if (val >= 120) return 'SSR';
  if (val >= 90) return 'SR';
  if (val >= 60) return 'R';
  return null;
}

// Approximate rank out of 1,000,000 calibrated to exact roster tier anchors:
// 150 -> #1 | 135 (UR) -> #100 | 120 (SSR) -> #396 | 90 (SR) -> #1,452 | 60 (R) -> #200,000 | 1 (N) -> #1,000,000
export function computeRankOutOfMillion(val) {
  const clamped = Math.max(1, Math.min(150, val));
  let rankRaw;
  if (clamped >= 135) {
    rankRaw = 100 * Math.pow(1 / 100, (clamped - 135) / 15);
  } else if (clamped >= 120) {
    rankRaw = 396 * Math.pow(100 / 396, (clamped - 120) / 15);
  } else if (clamped >= 90) {
    rankRaw = 1452 * Math.pow(396 / 1452, (clamped - 90) / 30);
  } else if (clamped >= 60) {
    rankRaw = 200000 * Math.pow(1452 / 200000, (clamped - 60) / 30);
  } else {
    rankRaw = 200000 + ((60 - clamped) / 59) * (TOTAL_POOL - 200000);
  }
  const rank = Math.max(1, Math.min(TOTAL_POOL, Math.round(rankRaw)));
  const percentile = ((TOTAL_POOL - rank) / TOTAL_POOL) * 100;
  return { rank, percentile };
}

export const CHEST_ODDS = [
  { weight: 66, tier: 'base' },
  { weight: 20, tier: 'normal' },
  { weight: 10, tier: 'blue' },
  { weight: 4,  tier: 'purple' },
];
