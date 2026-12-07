// Core game configuration & constants for 《百万雄兵》

export const TOTAL_POOL = 1_000_000; // 百万雄兵 (NO. 000001 - NO. 1000000)
export const BASE_START_PACKS = 6;
export const LEVEL_CELLS = 10; // exact 10 cells per level (1 XP = 1 cell, flat per level like 100bcards)
export const LEVEL_CHARGE = [1, 2, 4, 8, 16]; // N +1, R +2, SR +4, SSR +8, UR +16
export const BASIC_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes
export const SHELF_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
export const GIFT_DAILY_LIMIT = 3;
export const SAVE_KEY = 'baiwan_xiongbing_save_v1';

export const RARITIES = [
  { key: 'N',   name: '普通', en: 'Common',     xp: 1,  scoreMin: 0,   poolShare: 1_000_000, color: '#6b6570' },
  { key: 'R',   name: '精锐', en: 'Rare',       xp: 2,  scoreMin: 100, poolShare: 200_000,   color: '#2563eb' },
  { key: 'SR',  name: '名将', en: 'Super Rare', xp: 4,  scoreMin: 120, poolShare: 25_000,    color: '#7c3aed' },
  { key: 'SSR', name: '统帅', en: 'Legend',     xp: 8,  scoreMin: 140, poolShare: 2_500,     color: '#d97706' },
  { key: 'UR',  name: '兵圣', en: 'Mythic',     xp: 16, scoreMin: 160, poolShare: 200,       color: '#db2777' },
];

export const RARITY_INDEX = { N: 0, R: 1, SR: 2, SSR: 3, UR: 4 };

export const STATS = [
  { key: 'command',   label: '统帅', desc: '调度大军、阵型掌控与协同作战能力' },
  { key: 'strategy',  label: '谋略', desc: '兵法奇谋、战局预判与以弱胜强之智' },
  { key: 'logistics', label: '后勤', desc: '军需补给、筑城设防与远程行军组织' },
  { key: 'prestige',  label: '威望', desc: '军心凝聚、名震敌胆与青史留名之望' },
  { key: 'fortune',   label: '天运', desc: '战场天时、绝境逢生与历史机遇眷顾' },
  { key: 'valor',     label: '武勇', desc: '冲锋陷阵、斩将夺旗与临危不惧之勇' },
];

export const ERAS = [
  { id: 'ancient',     label: '上古先秦', range: '公元前3000 - 前221', palette: ['#b86b35', '#d99a5b', '#7b4322'] },
  { id: 'classical',   label: '古典帝国', range: '前221 - 公元500',    palette: ['#2e7d8a', '#5daeb8', '#1b4f59'] },
  { id: 'medieval',    label: '中古铁骑', range: '500 - 1500',        palette: ['#8a2e46', '#c25772', '#521827'] },
  { id: 'earlymodern', label: '火药列强', range: '1500 - 1900',       palette: ['#264273', '#4f73b0', '#162847'] },
  { id: 'modern',      label: '现代风云', range: '1900 - 当代',       palette: ['#355f6b', '#6096a6', '#1e3942'] },
];

export const REGIONS = [
  { id: 'china',    label: '华夏',   icon: '🐉' },
  { id: 'eastasia', label: '东亚',   icon: '⛩️' },
  { id: 'steppe',   label: '草原西域', icon: '🐎' },
  { id: 'europe',   label: '欧洲',   icon: '🛡️' },
  { id: 'med',      label: '地中海与中东', icon: '🦅' },
  { id: 'americas', label: '美洲',   icon: '⭐' },
];

export const BRANCHES = [
  { id: 'infantry', label: '步兵统帅', icon: '🛡️' },
  { id: 'cavalry',  label: '铁骑先锋', icon: '🐎' },
  { id: 'navy',     label: '水师海军', icon: '⚓' },
  { id: 'siege',    label: '攻城炮兵', icon: '💣' },
  { id: 'strategist', label: '军师谋主', icon: '📜' },
  { id: 'combined', label: '诸兵协同', icon: '⚔️' },
];

// Level 1 base weights [N, R, SR, SSR, UR] -> lower SSR/UR drop rates for long-term chase
export const LEVEL_START_WEIGHTS = [86000, 12500, 1400, 90, 10];
export const LEVEL_FULL_WEIGHTS  = [66000, 26000, 7200, 720, 80];

export function getLevelWeights(level) {
  const lv = Math.max(1, level);
  const t = Math.min(1, (lv - 1) / 99);
  const smooth = 1 - Math.pow(1 - t, 1.45);
  return LEVEL_START_WEIGHTS.map((s, i) => {
    const base = s + (LEVEL_FULL_WEIGHTS[i] - s) * smooth;
    if (lv > 100 && i >= 2) {
      const extra = 1 + Math.min(0.4, (lv - 100) * 0.004);
      return base * extra;
    }
    return base;
  });
}

export function weightsToProbs(weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / sum);
}

// Stat value -> rarity badge threshold
export function getStatRarity(val) {
  if (val >= 160) return 'UR';
  if (val >= 140) return 'SSR';
  if (val >= 120) return 'SR';
  if (val >= 100) return 'R';
  return null;
}

// Approximate rank out of 1,000,000 for a given stat or composite score
export function computeRankOutOfMillion(val) {
  // Higher values map exponentially closer to #1
  const clamped = Math.max(1, Math.min(199, val));
  let ratio;
  if (clamped >= 160) {
    ratio = 0.0002 * Math.pow(0.86, clamped - 160);
  } else if (clamped >= 140) {
    ratio = 0.0025 * Math.pow(0.88, clamped - 140);
  } else if (clamped >= 120) {
    ratio = 0.025 * Math.pow(0.89, clamped - 120);
  } else if (clamped >= 100) {
    ratio = 0.20 * Math.pow(0.90, clamped - 100);
  } else {
    ratio = 0.20 + (100 - clamped) / 100 * 0.799;
  }
  const rank = Math.max(1, Math.min(TOTAL_POOL, Math.round(TOTAL_POOL * ratio)));
  const percentile = ((TOTAL_POOL - rank) / TOTAL_POOL) * 100;
  return { rank, percentile };
}

export const CHEST_ODDS = [
  { weight: 66, tier: 'base' },
  { weight: 20, tier: 'normal' },
  { weight: 10, tier: 'blue' },
  { weight: 4,  tier: 'purple' },
];
