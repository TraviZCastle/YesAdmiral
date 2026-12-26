// Daily Tactical Wargame (沙盘演武) for 《百万雄兵》
// - 5 positions mapped 1-to-1 to the 5 identities (distinct names), granting random daily +1~3% to the paired stat (excluding prestige).
// - Daily 天命 (1 of 6 stats, +1~3%, global) & ONE Daily 机缘 (1 from 6 战区 + 5 地形, +1~3%, per-card), symmetrically applied to BOTH sides.
// - Region & Era team synergies: 2/3/4/5 matching cards -> +0.5%/+1%/+1.5%/+2% (only for cards in the group; 5-of-a-kind becomes a 4-char global buff).
// - All 5 positions matching identity -> global 各司其职 +3%.
// - Mobile (<600px): compact Lingyan Pavilion (凌烟阁) .hof-tile layout; Desktop (>=600px): native .binder-card layout.

import { STATS, MEDAL_MAX_BONUS_PCT, MEDAL_COPIES_FOR_BONUS, getCardMedalInfo, getPlayerMedalCapPct } from './config.js?v=113';
import { HISTORICAL_GENERALS } from './data-generals.js?v=113';
import { addPacks, buildHistoricalCard, computeCardScore, encodeDeckCode, decodeDeckCode } from './engine.js?v=113';
import { getGeneralFeatures, getFeatureMeta } from './data-features.js?v=113';
import { createCompactCardElement, renderMedalBadgeHTML } from './ui-card.js?v=113';
import { renderPortraitDataUrl } from './pixel-art.js?v=113';
import { getTodayDateKey } from './ui-wordle.js?v=113';

// 5 distinct battlefield positions unified directly under the 5 identities (excluding 天运); fixed +1% role match
export const SANDBOX_ROLES = [
  { key: 'command_tent',  label: '大军统帅', fitRole: 'marshal',       statKey: 'command',   statLabel: '统帅', roleLabel: '大军统帅' },
  { key: 'vanguard_camp', label: '陷阵虎将', fitRole: 'vanguard',      statKey: 'valor',     statLabel: '武勇', roleLabel: '陷阵虎将' },
  { key: 'counsel_hall',  label: '帷幄军师', fitRole: 'advisor',       statKey: 'strategy',  statLabel: '谋略', roleLabel: '帷幄军师' },
  { key: 'supply_bureau', label: '经略督帅', fitRole: 'quartermaster', statKey: 'logistics', statLabel: '后勤', roleLabel: '经略督帅' },
  { key: 'flank_corps',   label: '威震天下', fitRole: 'destined',      statKey: 'prestige',  statLabel: '威望', roleLabel: '威震天下' },
];

export const SANDBOX_REWARD_PACK = 'goldLegends'; // 传奇名将金包 ×1
export const SANDBOX_STREAK_DAYS = 7;             // 1-week consecutive daily wins
export const SANDBOX_STREAK_REWARD_PACK = 'lucky'; // 幸运包 ×1

// 4-char global titles when all 5 generals share the same Region or Era (+2% global)
export const FULL_REGION_TITLES = {
  china:    '问鼎中原',
  europe:   '欧陆霸主',
  med:      '环海霸权',
  steppe:   '长生天骄',
  eastasia: '海东雄师',
  americas: '新陆雄师',
};

export const FULL_ERA_TITLES = {
  classical:   '上古兵魂',
  medieval:    '铁马金戈',
  earlymodern: '火器时代',
  modern:      '钢铁洪流',
};

export const ALL_ROLES_TITLE = '各司其职';

const REGION_IDS = ['china', 'europe', 'med', 'steppe', 'eastasia', 'americas'];
const TERRAIN_IDS = ['plains', 'mountain', 'fortress', 'water', 'frontier'];
const FORTUNE_POOL = [
  ...REGION_IDS.map((key) => ({ dim: 'region', dimLabel: '战区', key, id: `region:${key}` })),
  ...TERRAIN_IDS.map((key) => ({ dim: 'terrain', dimLabel: '地形', key, id: `terrain:${key}` })),
];

// 6-Branch Counter System (bonus-only, NO penalty, applied symmetrically to both sides)
// - 步战(infantry) > 远战(siege) > 机动(cavalry) > 步战(infantry): +2%
// - 海空(navy) in water terrain ('江海岛屿') > all other branches: +2%
// - 军团(combined) > all other branches (except 谋略, and overridden by 海空 on water): +1%
// - 谋略(strategist) > 军团(combined): +2%
function getSingleBranchBonus(atk, def, terrainKey) {
  if (!atk || !def || atk === def) return 0;
  if (terrainKey === 'water') {
    if (atk === 'navy') return 0.02;
    if (def === 'navy') return 0;
  }
  if (
    (atk === 'infantry' && def === 'siege') ||
    (atk === 'siege' && def === 'cavalry') ||
    (atk === 'cavalry' && def === 'infantry') ||
    (atk === 'strategist' && def === 'combined')
  ) {
    return 0.02;
  }
  if (atk === 'combined' && def !== 'strategist') {
    return 0.01;
  }
  return 0;
}

export function getBranchCounterDelta(branchA, branchB, terrainKey) {
  return [
    getSingleBranchBonus(branchA, branchB, terrainKey),
    getSingleBranchBonus(branchB, branchA, terrainKey),
  ];
}

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function trunc(name, max = 6) {
  const s = String(name || '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function fnv1a(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getRarity(g) {
  return g?.baseRarity || g?.rarity || 'SR';
}

function getStatsObj(g) {
  return g?.stats || g?.baseStats || { command: 90, strategy: 90, logistics: 90, prestige: 90, fortune: 90, valor: 90 };
}

function makeEnemyCardObject(hist, dateKey, slotIdx, copies = 1) {
  const seed = fnv1a(`enemy_${dateKey}_${hist.id}_${slotIdx}`);
  const card = buildHistoricalCard(hist, seed);
  if (hist.baseStats) {
    card.stats = { ...hist.baseStats };
    card.score = computeCardScore(card.stats, card.talents);
  }
  card.rarity = getRarity(hist);
  card.favorite = false;
  card.copies = Math.max(1, Math.floor(Number(copies) || 1));
  return card;
}

function rollBuffPct(rng) {
  return 1 + Math.floor(rng() * 3); // 1% ~ 3%
}

// Benchmark = mean medal-adjusted effective score of the player's Top 10 cards (respecting active medal cap)
function computeTop10EffectiveMeanScore(state, medalCapPct = 5) {
  const effScores = (state?.cards || [])
    .filter(Boolean)
    .map((c) => {
      const sc = typeof c.score === 'number' ? c.score : computeCardScore(getStatsObj(c));
      return sc * (1 + getCardMedalInfo(c, medalCapPct).bonusMult);
    })
    .sort((a, b) => b - a);
  const top = effScores.slice(0, 10);
  if (!top.length) return 100;
  return top.reduce((sum, v) => sum + v, 0) / top.length;
}

// Pick the best medal bonus tier (0%..maxBonusPct) for a candidate general to float with player's Top-10 strength
function assignDynamicMedalForScore(sc, targetMean, maxBonusPct, rng) {
  const cap = Math.max(5, Math.min(MEDAL_MAX_BONUS_PCT, maxBonusPct || 5));
  let bestDiff = Infinity;
  const opts = [];
  for (let pct = 0; pct <= cap; pct++) {
    const eff = sc * (1 + pct * 0.01);
    const diff = Math.abs(eff - targetMean);
    opts.push({ bonusPct: pct, copies: MEDAL_COPIES_FOR_BONUS[pct] || 1, eff, diff });
    if (diff < bestDiff) bestDiff = diff;
  }
  const near = opts.filter((o) => o.diff <= bestDiff + 0.65);
  return near[Math.floor(rng() * near.length)] || opts[0];
}

export function getDailyChallenge(dateKey = getTodayDateKey(), state = null) {
  // Keep first 2 RNG calls identical to engine.js getDailySandboxPack() so Market shelf stays synced
  const rng = seededRng(fnv1a(`baiwan_sandbox_v3_${dateKey}`));

  // 1. Daily 天命: 1 of the 6 stats
  const destinyStat = STATS[Math.floor(rng() * STATS.length)];

  // 2. Daily 机缘: strictly ONE per day (randomly picked from 6 战区 + 5 地形 = 11)
  const pick = FORTUNE_POOL[Math.floor(rng() * FORTUNE_POOL.length)];
  const meta = getFeatureMeta(pick.id);
  const fortune = {
    dim: pick.dim,
    dimLabel: pick.dimLabel,
    key: pick.key,
    label: meta?.label || pick.key,
    short: (meta?.label || pick.key).slice(0, pick.dim === 'terrain' ? 2 : 3),
  };

  // Daily buff percentages: 司职 fixed 1%; 天命 & 机缘 random 1% ~ 3% each (locked per day)
  const buffRng = seededRng(fnv1a(`baiwan_sandbox_buffs_v4_${dateKey}`));
  rollBuffPct(buffRng); // consume 1st roll to preserve existing daily destiny/fortune roll sequence
  const rolePct = 1;
  const destinyPct = rollBuffPct(buffRng);
  const fortunePct = rollBuffPct(buffRng);

  // 3. Per-player personalized 5-general enemy lineup matched to user's Top-10 mean score ± 2
  const sb = state ? ensureSandboxState(state) : null;
  let stateChanged = false;
  let playerSeed = sb?.playerSeed;
  if (!playerSeed) {
    playerSeed = `${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
    if (sb) {
      sb.playerSeed = playerSeed;
      stateChanged = true;
    }
  }

  const medalCapPct = getPlayerMedalCapPct(state);
  const byName = new Map(HISTORICAL_GENERALS.map((g) => [g.name, g]));
  const savedNames = Array.isArray(sb?.enemyNames) && sb.enemyNames.length === 5 ? sb.enemyNames : null;
  const savedCopies = Array.isArray(sb?.enemyCopies) && sb.enemyCopies.length === 5 ? sb.enemyCopies : null;
  const savedGenerals = savedNames ? savedNames.map((n) => byName.get(n)).filter(Boolean) : [];
  // Reuse saved enemy lineup only if v4 (Top-10 benchmark + dynamic medal copies), all 5 resolve, and strictly satisfy all-5 role match
  const savedValid =
    sb?.enemyVer === 4 &&
    savedCopies &&
    savedGenerals.length === 5 &&
    savedGenerals.every((g, i) => getGeneralFeatures(g).role === SANDBOX_ROLES[i].fitRole);
  let chosenGenerals = null;
  let chosenCopies = null;

  if (savedValid) {
    chosenGenerals = savedGenerals;
    chosenCopies = savedCopies.map((c) => Math.max(1, Math.floor(Number(c) || 1)));
  } else {
    const targetMean = computeTop10EffectiveMeanScore(state, medalCapPct);
    const enemyRng = seededRng(fnv1a(`baiwan_sandbox_enemy_v9_${dateKey}_${playerSeed}`));

    // Expand candidate pool across ALL historical generals by dynamically assigning medals (respecting player's active cap!)
    const scoredAll = HISTORICAL_GENERALS.map((g) => {
      const sc = computeCardScore(g.baseStats || {});
      const fit = assignDynamicMedalForScore(sc, targetMean, medalCapPct, enemyRng);
      return {
        g,
        f: getGeneralFeatures(g),
        sc,
        bonusPct: fit.bonusPct,
        copies: fit.copies,
        effSc: fit.eff,
        diff: fit.diff,
      };
    });

    // 50% chance to spawn a thematic full-synergy defender lineup:
    // 25% 5-same-era (五人同时代 +2%), 25% 5-same-region (五人同战区 +2%), 50% mixed lineup
    const themeRoll = enemyRng();
    let themeDim = themeRoll < 0.25 ? 'era' : themeRoll < 0.50 ? 'region' : null;
    let themeVal = null;
    if (themeDim) {
      const themeKeys =
        themeDim === 'era'
          ? ['classical', 'medieval', 'earlymodern', 'modern']
          : ['china', 'europe', 'med', 'steppe', 'eastasia', 'americas'];
      let eligible = [];
      for (const maxRad of [3, 5, 8]) {
        eligible = themeKeys.filter((k) =>
          SANDBOX_ROLES.every((role) =>
            scoredAll.some(
              (x) => x.f[themeDim] === k && x.f.role === role.fitRole && x.diff <= maxRad
            )
          )
        );
        if (eligible.length) break;
      }
      if (eligible.length) {
        // Give today's fortune region 2x weight when rolling a 5-same-region defender
        const weighted = [...eligible];
        if (themeDim === 'region' && fortune.dim === 'region' && eligible.includes(fortune.key)) {
          weighted.push(fortune.key);
        }
        themeVal = weighted[Math.floor(enemyRng() * weighted.length)];
      } else {
        themeDim = null;
      }
    }

    const slotOrder = [0, 1, 2, 3, 4];
    for (let i = slotOrder.length - 1; i > 0; i--) {
      const j = Math.floor(enemyRng() * (i + 1));
      [slotOrder[i], slotOrder[j]] = [slotOrder[j], slotOrder[i]];
    }
    const eliteSlots = new Set(slotOrder.slice(0, 3));

    const used = new Set();
    chosenGenerals = [null, null, null, null, null];
    chosenCopies = [1, 1, 1, 1, 1];
    let eliteRank = 0;

    // Pass 1: 3 buff-fitted slots (top-1 on first 2, top-2 on 3rd); Pass 2: 2 random role-matching slots
    for (const isElitePass of [true, false]) {
      for (const idx of slotOrder) {
        if (eliteSlots.has(idx) !== isElitePass) continue;
        const role = SANDBOX_ROLES[idx];
        let radius = 2.5;
        let cands = [];
        if (themeDim && themeVal) {
          while (cands.length < 2 && radius <= 8) {
            cands = scoredAll.filter(
              (x) =>
                !used.has(x.g.name) &&
                x.f[themeDim] === themeVal &&
                x.f.role === role.fitRole &&
                x.diff <= radius
            );
            radius += 1;
          }
          if (!cands.length) {
            cands = scoredAll
              .filter((x) => !used.has(x.g.name) && x.f[themeDim] === themeVal && x.f.role === role.fitRole)
              .sort((a, b) => a.diff - b.diff)
              .slice(0, 2);
          }
        } else {
          while (cands.length < 3 && radius <= 30) {
            cands = scoredAll.filter(
              (x) => !used.has(x.g.name) && x.f.role === role.fitRole && x.diff <= radius
            );
            radius += 1;
          }
        }
        if (!cands.length) {
          cands = scoredAll.filter((x) => !used.has(x.g.name) && x.f.role === role.fitRole);
        }
        if (!cands.length) {
          cands = scoredAll.filter((x) => !used.has(x.g.name));
        }

        let pickedEntry;
        if (isElitePass) {
          const pickedSoFar = chosenGenerals.filter(Boolean).map((g) => getGeneralFeatures(g));
          const regC = {};
          const eraC = {};
          for (const pf of pickedSoFar) {
            regC[pf.region] = (regC[pf.region] || 0) + 1;
            eraC[pf.era] = (eraC[pf.era] || 0) + 1;
          }
          const ranked = cands
            .map((entry) => {
              const { g, f, sc, bonusPct } = entry;
              const st = getStatsObj(g);
              const base = (st[role.statKey] || 90) * 0.50 + sc * 0.35 + (st[destinyStat.key] || 90) * 0.15;
              const mult =
                1.0 +
                bonusPct * 0.01 +
                (f[fortune.dim] === fortune.key ? fortunePct / 100 : 0) +
                (regC[f.region] || 0) * 0.005 +
                (eraC[f.era] || 0) * 0.005;
              return { entry, score: base * mult };
            })
            .sort((a, b) => b.score - a.score);
          const k = eliteRank < 2 ? 1 : 2;
          eliteRank++;
          const slice = ranked.slice(0, Math.min(k, ranked.length));
          pickedEntry = slice[Math.floor(enemyRng() * slice.length)]?.entry || scoredAll[idx];
        } else {
          pickedEntry = cands[Math.floor(enemyRng() * cands.length)] || scoredAll[idx];
        }
        chosenGenerals[idx] = pickedEntry.g;
        chosenCopies[idx] = pickedEntry.copies || 1;
        used.add(pickedEntry.g.name);
      }
    }

    // Only persist when full extended roster is loaded (avoid locking/overwriting enemies during initial boot)
    const canPersist = HISTORICAL_GENERALS.length >= 500;
    if (sb && canPersist) {
      sb.enemyVer = 4;
      sb.enemyNames = chosenGenerals.map((g) => g.name);
      sb.enemyCopies = chosenCopies;
      sb.lastReport = null;
      stateChanged = true;
    }
  }

  const enemySlots = SANDBOX_ROLES.map((role, idx) => {
    const chosen = chosenGenerals[idx];
    const copies = chosenCopies?.[idx] || 1;
    return {
      slotIdx: idx,
      role,
      card: makeEnemyCardObject(chosen, dateKey, idx, copies),
      features: getGeneralFeatures(chosen),
    };
  });

  return {
    date: dateKey,
    destinyStat,
    fortune,
    rolePct,
    destinyPct,
    fortunePct,
    medalCapPct,
    enemySlots,
    stateChanged,
  };
}

export function ensureSandboxState(state) {
  const today = getTodayDateKey();
  const weekInfo = getWeekInfo(today);
  if (!state.sandbox || typeof state.sandbox !== 'object') {
    state.sandbox = {
      date: today,
      slots: [null, null, null, null, null],
      wonDate: null,
      rewardClaimedDate: null,
      totalWins: 0,
      streak: 0,
      lastWinDate: null,
      weekKey: weekInfo.weekKey,
      weekWinDates: [],
      weeklyRewardClaimedWeek: null,
      lastReport: null,
    };
  }
  const sb = state.sandbox;
  if (!Array.isArray(sb.slots) || sb.slots.length !== 5) {
    sb.slots = [null, null, null, null, null];
  }
  // Reset or migrate Monday–Sunday weekly full-attendance record
  if (sb.weekKey !== weekInfo.weekKey || !Array.isArray(sb.weekWinDates)) {
    const prevDates = Array.isArray(sb.weekWinDates) ? sb.weekWinDates : [];
    const weekSet = new Set(weekInfo.dates);
    const kept = prevDates.filter((d) => weekSet.has(d));
    // Migrate consecutive days from legacy streak within the same Mon-Sun week
    if (!kept.length && sb.lastWinDate && weekSet.has(sb.lastWinDate)) {
      const idx = weekInfo.dates.indexOf(sb.lastWinDate);
      const streakDays = Math.max(1, Math.min(idx + 1, Number(sb.streak) || 1));
      for (let i = idx - streakDays + 1; i <= idx; i++) {
        kept.push(weekInfo.dates[i]);
      }
    }
    if (sb.wonDate && weekSet.has(sb.wonDate) && !kept.includes(sb.wonDate)) {
      kept.push(sb.wonDate);
    }
    sb.weekKey = weekInfo.weekKey;
    sb.weekWinDates = kept;
  }
  if (sb.date !== today) {
    sb.date = today;
    sb.lastReport = null;
    sb.enemyNames = null;
    sb.enemyMedals = null;
    sb.enemyCopies = null;
  }
  return sb;
}

const WEEKDAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function parseDateKeyLocal(dateKey) {
  const [y, m, d] = String(dateKey || getTodayDateKey()).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function getWeekInfo(dateKey = getTodayDateKey()) {
  const dt = parseDateKeyLocal(dateKey);
  const dow = (dt.getDay() + 6) % 7; // 0=Mon .. 6=Sun
  const monday = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() - dow);
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    dates.push(getTodayDateKey(cur));
  }
  return {
    weekKey: dates[0],
    dates,
    dow,
    isSunday: dow === 6,
    labels: WEEKDAY_LABELS,
  };
}

export function getWeeklyAttendanceInfo(state) {
  const sb = ensureSandboxState(state);
  const info = getWeekInfo(sb.date);
  const wonSet = new Set(Array.isArray(sb.weekWinDates) ? sb.weekWinDates : []);
  const days = info.dates.map((dateStr, i) => ({
    date: dateStr,
    label: info.labels[i],
    won: wonSet.has(dateStr),
    isToday: dateStr === sb.date,
    isSunday: i === 6,
  }));
  const count = days.filter((d) => d.won).length;
  const fullAttendance = count >= SANDBOX_STREAK_DAYS;
  const claimed = sb.weeklyRewardClaimedWeek === info.weekKey;
  const claimable = info.isSunday && fullAttendance && !claimed;
  return { ...info, days, count, fullAttendance, claimed, claimable };
}

export function getEffectiveSandboxStreak(state) {
  return getWeeklyAttendanceInfo(state).count;
}

export function isSandboxStreakRewardPending(state) {
  return getWeeklyAttendanceInfo(state).claimable;
}

export function claimSandboxDailyReward(state) {
  const sb = ensureSandboxState(state);
  const claimDaily = sb.wonDate === sb.date && sb.rewardClaimedDate !== sb.date;
  const weekly = getWeeklyAttendanceInfo(state);
  const claimStreak = weekly.claimable;
  if (!claimDaily && !claimStreak) return { claimedDaily: false, claimedStreak: false };
  if (claimDaily) {
    sb.rewardClaimedDate = sb.date;
    addPacks(state, SANDBOX_REWARD_PACK, 1);
  }
  if (claimStreak) {
    sb.weeklyRewardClaimedWeek = weekly.weekKey;
    sb.streakRewardClaimedDate = sb.date;
    addPacks(state, SANDBOX_STREAK_REWARD_PACK, 1);
  }
  return { claimedDaily: claimDaily, claimedStreak: claimStreak };
}

export function validateSandboxLineup(cards) {
  const filled = cards.filter(Boolean);
  const uniqueUids = new Set(filled.map((c) => c.uid));
  if (filled.length < 5) {
    return { valid: false, count: filled.length, reason: `还需选满 5 位将领（当前 ${filled.length}/5）` };
  }
  if (uniqueUids.size < 5) {
    return { valid: false, count: filled.length, reason: '阵容中不能包含重复将领' };
  }
  return { valid: true, count: 5, reason: '' };
}

function formatPctNum(p) {
  return Number.isInteger(p) ? String(p) : p.toFixed(1);
}

// Compute team-wide synergy counts & global buffs (shown on lineup header, NOT repeated on individual cards)
export function getTeamSynergySummary(cards, challenge) {
  const regionCounts = {};
  const eraCounts = {};
  let filled = 0;
  for (const c of cards || []) {
    if (!c) continue;
    filled++;
    const f = getGeneralFeatures(c);
    regionCounts[f.region] = (regionCounts[f.region] || 0) + 1;
    eraCounts[f.era] = (eraCounts[f.era] || 0) + 1;
  }

  const allRolesMatch =
    filled === 5 &&
    SANDBOX_ROLES.every((role, i) => cards[i] && getGeneralFeatures(cards[i]).role === role.fitRole);

  const globalBuffs = [];
  let globalMult = 0;

  // 1. Daily 天命 (applies to all 5 generals -> global buff bar)
  const destinyPct = challenge?.destinyPct ?? 2;
  globalBuffs.push({
    cls: 'gold',
    label: `天命+${destinyPct}%`,
  });

  // 2. 5-of-a-kind Region (+2% global with 4-char title)
  for (const [reg, cnt] of Object.entries(regionCounts)) {
    if (cnt >= 5) {
      globalMult += 0.02;
      globalBuffs.push({
        cls: 'syn-reg',
        label: `${FULL_REGION_TITLES[reg] || reg}+2%`,
      });
    }
  }

  // 3. 5-of-a-kind Era (+2% global with 4-char title)
  for (const [era, cnt] of Object.entries(eraCounts)) {
    if (cnt >= 5) {
      globalMult += 0.02;
      globalBuffs.push({
        cls: 'syn-era',
        label: `${FULL_ERA_TITLES[era] || era}+2%`,
      });
    }
  }

  // 4. All 5 slots match identity (+3% global)
  if (allRolesMatch) {
    globalMult += 0.03;
    globalBuffs.push({
      cls: 'role-full',
      label: `${ALL_ROLES_TITLE}+3%`,
    });
  }

  return { regionCounts, eraCounts, allRolesMatch, globalMult, globalBuffs };
}

// Compute effective stats & list ONLY per-card buffs (team-wide buffs live on lineup header; medal +N% shows inline on score, NOT as a buff pill!)
export function getUnitBuffSummary(card, slotIdx, challenge, teamSyn = null, isEnemy = false) {
  const role = SANDBOX_ROLES[slotIdx];
  const f = getGeneralFeatures(card);
  const raw = getStatsObj(card);
  const eff = { ...raw };
  const buffs = []; // Per-card buffs ONLY: { cls, short, full }

  const rolePct = challenge.rolePct ?? 1;
  const destinyPct = challenge.destinyPct ?? 2;
  const fortunePct = challenge.fortunePct ?? 2;
  const dStat = challenge.destinyStat;

  // Additive stat buffs for 司职 + 天命 on the underlying stat values
  const roleMatch = f.role === role.fitRole;
  const statBonusPct = {};
  if (roleMatch) statBonusPct[role.statKey] = (statBonusPct[role.statKey] || 0) + rolePct;
  statBonusPct[dStat.key] = (statBonusPct[dStat.key] || 0) + destinyPct;
  for (const [k, pct] of Object.entries(statBonusPct)) {
    eff[k] = (raw[k] || 80) * (1 + pct / 100);
  }

  // 0. Per-card 百战勋阶 — ALWAYS FIRST in buff strip, fixed single color, format: 勋阶+3%
  const capPct = isEnemy && challenge?.isFriendChallenge
    ? MEDAL_MAX_BONUS_PCT
    : (challenge?.medalCapPct ?? MEDAL_MAX_BONUS_PCT);
  const medal = getCardMedalInfo(card, capPct);
  let unitMult = 1.0;
  if (medal.bonusPct > 0) {
    unitMult += medal.bonusMult;
    buffs.push({
      cls: 'medal',
      short: `勋阶+${medal.bonusPct}%`,
      full: `勋阶 +${medal.bonusPct}%`,
    });
  }

  // 1. Per-card 司职契合
  if (roleMatch) {
    buffs.push({
      cls: 'good',
      short: `${role.statLabel}+${rolePct}%`,
      full: `${role.statLabel} +${rolePct}%`,
    });
  }

  // 2. Per-card 今日机缘 (display as 机缘+m%, without concrete region/terrain type!)
  const fort = challenge.fortune;
  const fortuneHit = f[fort.dim] === fort.key;
  if (fortuneHit) {
    unitMult += fortunePct / 100;
    buffs.push({
      cls: 'hit',
      short: `机缘+${fortunePct}%`,
      full: `机缘 +${fortunePct}%`,
    });
  }

  // 3. Per-card Region synergy (only for 2~4 matching cards; 5-of-a-kind is global!)
  if (teamSyn) {
    const rk = teamSyn.regionCounts[f.region] || 0;
    if (rk >= 2 && rk <= 4) {
      const pct = (rk - 1) * 0.5;
      unitMult += pct / 100;
      const regLbl = getFeatureMeta(`region:${f.region}`)?.label || f.region;
      buffs.push({
        cls: 'syn-reg',
        short: `${regLbl}+${formatPctNum(pct)}%`,
        full: `${regLbl} +${formatPctNum(pct)}%`,
      });
    }
    const ek = teamSyn.eraCounts[f.era] || 0;
    if (ek >= 2 && ek <= 4) {
      const pct = (ek - 1) * 0.5;
      unitMult += pct / 100;
      const eraLbl = getFeatureMeta(`era:${f.era}`)?.label || f.era;
      buffs.push({
        cls: 'syn-era',
        short: `${eraLbl}+${formatPctNum(pct)}%`,
        full: `${eraLbl} +${formatPctNum(pct)}%`,
      });
    }
  }

  const slotRaw = raw[role.statKey] || 0;
  const slotPct = (roleMatch ? rolePct : 0) + (dStat.key === role.statKey ? destinyPct : 0);
  const slotEff = Math.round(slotRaw * (1 + slotPct / 100));
  const cardScore = typeof card?.score === 'number' ? card.score : computeCardScore(raw);

  return { eff, unitMult, f, buffs, roleMatch, fortuneHit, slotRaw, slotEff, slotPct, cardScore, medalPct: medal.bonusPct, medalCapPct: capPct };
}

// Divine Blessing (神佑) dual-scaling Scheme B (real-time roll per round, symmetric for BOTH player & defender):
// - Trigger probability: clamp(5% + (effFortune - 105) / 900, 1.5%, 10%) -> 项羽(105)=5.0%, 刘秀(150)=10.0%
// - Discrete 4-tier boost strictly in {1, 1.5, 2, 2.5}% based on effFortune:
//   <105 -> 1%, 105~124 -> 1.5%, 125~139 -> 2%, >=140 -> 2.5%
export function getLuckParams(fortuneVal) {
  const f = fortuneVal || 80;
  const prob = Math.max(0.015, Math.min(0.10, 0.05 + (f - 105) / 900));
  const pct = f >= 140 ? 2.5 : f >= 125 ? 2 : f >= 105 ? 1.5 : 1;
  return { prob, pct, expected: prob * (pct / 100) };
}

function rollLuckBonus(fortuneVal) {
  const { prob, pct } = getLuckParams(fortuneVal);
  if (Math.random() < prob) return { delta: pct / 100, pct };
  return { delta: 0, pct: 0 };
}

function calcRoundPower(info, role, dKey, globalMult, branchBonus, luckBonus = 0) {
  // Unified single-round formula (no hidden subKey!): 50% 位置属性 + 35% 总评 + 15% 天命属性
  const base =
    (info.eff[role.statKey] || 80) * 0.50 +
    (info.cardScore || 80) * 0.35 +
    (info.eff[dKey] || 80) * 0.15;
  const mult = info.unitMult + globalMult + branchBonus + luckBonus;
  return Number((base * mult).toFixed(1));
}

export function simulateSandboxBattle(playerCards, challenge) {
  const enemyCards = challenge.enemySlots.map((s) => s.card);
  const dKey = challenge.destinyStat.key;
  const activeTerrain = challenge.fortune.dim === 'terrain' ? challenge.fortune.key : null;
  const rounds = [];
  let myWins = 0;
  let enemyWins = 0;
  let draws = 0;

  const pSyn = getTeamSynergySummary(playerCards, challenge);
  const eSyn = getTeamSynergySummary(enemyCards, challenge);

  const duelOrder = [
    { slotIdx: 1, title: '第一合 · 陷阵虎将' },
    { slotIdx: 3, title: '第二合 · 经略督帅' },
    { slotIdx: 2, title: '第三合 · 帷幄军师' },
    { slotIdx: 4, title: '第四合 · 威震天下' },
    { slotIdx: 0, title: '第五合 · 大军统帅' },
  ];

  for (const cfg of duelOrder) {
    const role = SANDBOX_ROLES[cfg.slotIdx];
    const pCard = playerCards[cfg.slotIdx];
    const eCard = enemyCards[cfg.slotIdx];
    const pInfo = getUnitBuffSummary(pCard, cfg.slotIdx, challenge, pSyn, false);
    const eInfo = getUnitBuffSummary(eCard, cfg.slotIdx, challenge, eSyn, true);

    const [pBrD, eBrD] = getBranchCounterDelta(pInfo.f.branch, eInfo.f.branch, activeTerrain);
    const pLuck = rollLuckBonus(pInfo.eff.fortune);
    const eLuck = rollLuckBonus(eInfo.eff.fortune);

    const myTags = pInfo.buffs.map((b) => b.short);
    const enemyTags = eInfo.buffs.map((b) => b.short);
    if (pBrD > 0) myTags.push(`兵种克制+${Math.round(pBrD * 100)}%`);
    if (eBrD > 0) enemyTags.push(`兵种克制+${Math.round(eBrD * 100)}%`);
    if (pLuck.delta > 0) myTags.push(`神佑+${formatPctNum(pLuck.pct)}%`);
    if (eLuck.delta > 0) enemyTags.push(`神佑+${formatPctNum(eLuck.pct)}%`);

    const myVal = calcRoundPower(pInfo, role, dKey, pSyn.globalMult, pBrD, pLuck.delta);
    const enemyVal = calcRoundPower(eInfo, role, dKey, eSyn.globalMult, eBrD, eLuck.delta);
    const result = myVal > enemyVal ? 'win' : (myVal < enemyVal ? 'lose' : 'draw');
    const win = result === 'win';
    if (result === 'win') myWins++;
    else if (result === 'lose') enemyWins++;
    else draws++;

    rounds.push({
      title: cfg.title,
      subtitle: `${pCard.name} vs ${eCard.name}`,
      myVal,
      enemyVal,
      win,
      result,
      myTags,
      enemyTags,
    });
  }

  // Strict best-of-5 (first to 3 wins): if neither side reaches 3 wins (due to tied rounds), the match is a draw.
  const outcome = myWins >= 3 ? 'win' : (enemyWins >= 3 ? 'lose' : 'draw');

  return {
    victory: outcome === 'win',
    outcome,
    myWins,
    enemyWins,
    draws,
    myGlobalBuffs: pSyn.globalBuffs.map((b) => b.label),
    enemyGlobalBuffs: eSyn.globalBuffs.map((b) => b.label),
    rounds,
  };
}

// Evaluate a single candidate card if placed into `slotIdx` alongside the other currently-slotted teammates
export function evaluatePickerCandidate(card, slotIdx, currentSlots, allCards, challenge) {
  const role = SANDBOX_ROLES[slotIdx];
  const dKey = challenge.destinyStat.key;
  const activeTerrain = challenge.fortune.dim === 'terrain' ? challenge.fortune.key : null;
  const enemy = challenge.isDefendPreview ? null : challenge.enemySlots?.[slotIdx]?.card || null;
  const ef = enemy ? getGeneralFeatures(enemy) : null;

  // Build hypothetical 5-card lineup (respecting swap if card is already in another slot)
  const byUid = new Map((allCards || []).map((c) => [c.uid, c]));
  const hypoUids = Array.isArray(currentSlots) ? [...currentSlots] : [null, null, null, null, null];
  const existIdx = hypoUids.indexOf(card.uid);
  if (existIdx >= 0 && existIdx !== slotIdx) {
    hypoUids[existIdx] = hypoUids[slotIdx] || null;
  }
  hypoUids[slotIdx] = card.uid;
  const hypoCards = hypoUids.map((u) => (u ? byUid.get(u) || null : null));

  const teamSyn = getTeamSynergySummary(hypoCards, challenge);
  const info = getUnitBuffSummary(card, slotIdx, challenge, teamSyn);
  const [brD] = ef ? getBranchCounterDelta(info.f.branch, ef.branch, activeTerrain) : [0];
  const luck = getLuckParams(info.eff.fortune);

  const power = calcRoundPower(info, role, dKey, teamSyn.globalMult, brD, 0);
  const rankScore = calcRoundPower(info, role, dKey, teamSyn.globalMult, brD, luck.expected);

  // Collect ALL active buffs for this candidate in this slot (per-card + counter + team synergy)
  const buffs = [...info.buffs];
  if (brD > 0) {
    buffs.push({ cls: 'gold', short: `克制+${Math.round(brD * 100)}%` });
  }
  const rk = teamSyn.regionCounts[info.f.region] || 0;
  if (rk >= 5) {
    buffs.push({ cls: 'syn-reg', short: `${FULL_REGION_TITLES[info.f.region] || info.f.region}+2%` });
  }
  const ek = teamSyn.eraCounts[info.f.era] || 0;
  if (ek >= 5) {
    buffs.push({ cls: 'syn-era', short: `${FULL_ERA_TITLES[info.f.era] || info.f.era}+2%` });
  }
  if (teamSyn.allRolesMatch) {
    buffs.push({ cls: 'role-full', short: `${ALL_ROLES_TITLE}+3%` });
  }

  return { power, rankScore, buffs, info, brD, teamSyn };
}

// Upgraded Smart Auto-Lineup: generates 2~6 themed presets via per-constraint Top-5 + exact 5x5 assignment
const SMART_PRESET_SPECS = [
  { key: 'role_region', name: '疆域正师' },
  { key: 'role_era',    name: '纪元正师' },
  { key: 'role',        name: '正兵司职' },
  { key: 'region',      name: '同根同源' },
  { key: 'era',         name: '同代风云' },
  { key: 'raw',         name: '王牌混编' },
];

export function buildSmartLineupPresets(allCards, challenge) {
  if (!allCards || allCards.length < 5) return [];
  const dKey = challenge.destinyStat.key;
  const activeTerrain = challenge.fortune.dim === 'terrain' ? challenge.fortune.key : null;

  // Precompute features & single-slot expected score for every owned card across all 5 slots
  const cardFeats = new Map();
  const slotScoreMap = new Map();
  for (const c of allCards) {
    cardFeats.set(c.uid, getGeneralFeatures(c));
    const arr = [0, 0, 0, 0, 0];
    for (let i = 0; i < 5; i++) {
      const role = SANDBOX_ROLES[i];
      const ef = getGeneralFeatures(challenge.enemySlots[i].card);
      const info = getUnitBuffSummary(c, i, challenge, null);
      const [brD] = getBranchCounterDelta(info.f.branch, ef.branch, activeTerrain);
      arr[i] = calcRoundPower(info, role, dKey, 0, brD, getLuckParams(info.eff.fortune).expected);
    }
    slotScoreMap.set(c.uid, arr);
  }

  // Exact optimal 5-slot distinct assignment over top-5 candidates per slot (eliminates greedy slot-stealing)
  const solveExact5 = (filterFn) => {
    const top5 = [];
    for (let i = 0; i < 5; i++) {
      const role = SANDBOX_ROLES[i];
      const cands = allCards
        .filter((c) => filterFn(c, cardFeats.get(c.uid), i, role))
        .sort((a, b) => slotScoreMap.get(b.uid)[i] - slotScoreMap.get(a.uid)[i])
        .slice(0, 5);
      if (!cands.length) return null;
      top5.push(cands);
    }

    let bestScore = -1;
    let bestCards = null;
    const picked = [null, null, null, null, null];
    const used = new Set();

    const dfs = (slotIdx, acc) => {
      if (slotIdx === 5) {
        if (acc > bestScore) {
          bestScore = acc;
          bestCards = [...picked];
        }
        return;
      }
      for (const c of top5[slotIdx]) {
        if (used.has(c.uid)) continue;
        used.add(c.uid);
        picked[slotIdx] = c;
        dfs(slotIdx + 1, acc + slotScoreMap.get(c.uid)[slotIdx]);
        used.delete(c.uid);
      }
    };
    dfs(0, 0);
    return bestCards;
  };

  const evaluateFullLineup = (cards) => {
    if (!cards || cards.length !== 5 || cards.some((c) => !c)) return null;
    const teamSyn = getTeamSynergySummary(cards, challenge);
    let totalPower = 0;
    let rankTotal = 0;
    let fortuneHits = 0;
    let counterHits = 0;
    const members = [];

    for (let i = 0; i < 5; i++) {
      const card = cards[i];
      const role = SANDBOX_ROLES[i];
      const ef = getGeneralFeatures(challenge.enemySlots[i].card);
      const info = getUnitBuffSummary(card, i, challenge, teamSyn);
      const [brD] = getBranchCounterDelta(info.f.branch, ef.branch, activeTerrain);
      const luck = getLuckParams(info.eff.fortune);
      const power = calcRoundPower(info, role, dKey, teamSyn.globalMult, brD, 0);
      totalPower += power;
      rankTotal += calcRoundPower(info, role, dKey, teamSyn.globalMult, brD, luck.expected);
      if (info.fortuneHit) fortuneHits++;
      if (brD > 0) counterHits++;
      const personalBuffs = info.buffs.map((b) => ({ cls: b.cls, short: b.short }));
      if (brD > 0) {
        personalBuffs.push({ cls: 'gold', short: `克制+${Math.round(brD * 100)}%` });
      }
      members.push({
        slotIdx: i,
        role,
        card,
        portraitUrl: renderPortraitDataUrl(card),
        rawScore: info.cardScore,
        medalPct: info.medalPct || 0,
        medalCapPct: info.medalCapPct,
        buffs: personalBuffs,
        power,
      });
    }

    // Build concise preset header buff tags (global buffs + fortune + partial synergies)
    const buffTags = teamSyn.globalBuffs.map((b) => ({ cls: b.cls, label: b.label }));
    if (fortuneHits === 5) {
      buffTags.push({ cls: 'hit', label: `机缘+${challenge.fortunePct}%` });
    } else if (fortuneHits >= 1) {
      buffTags.push({ cls: 'hit', label: `机缘+${challenge.fortunePct}%×${fortuneHits}` });
    }
    const hasFullReg = Object.values(teamSyn.regionCounts).some((v) => v >= 5);
    if (!hasFullReg) {
      for (const [reg, cnt] of Object.entries(teamSyn.regionCounts)) {
        if (cnt >= 2 && cnt <= 4) {
          const lbl = getFeatureMeta(`region:${reg}`)?.label || reg;
          buffTags.push({ cls: 'syn-reg', label: `${lbl}+${formatPctNum((cnt - 1) * 0.5)}%` });
        }
      }
    }
    const hasFullEra = Object.values(teamSyn.eraCounts).some((v) => v >= 5);
    if (!hasFullEra) {
      for (const [era, cnt] of Object.entries(teamSyn.eraCounts)) {
        if (cnt >= 2 && cnt <= 4) {
          const lbl = getFeatureMeta(`era:${era}`)?.label || era;
          buffTags.push({ cls: 'syn-era', label: `${lbl}+${formatPctNum((cnt - 1) * 0.5)}%` });
        }
      }
    }
    if (counterHits >= 1) {
      buffTags.push({ cls: 'gold', label: `兵种克制×${counterHits}` });
    }
    if (!buffTags.length) {
      buffTags.push({ cls: '', label: '纯单卡战力' });
    }

    return {
      uids: cards.map((c) => c.uid),
      totalPower: Number(totalPower.toFixed(1)),
      rankTotal,
      buffTags,
      members,
    };
  };

  const bestThemed = (dim, keys, requireRole) => {
    let bestEv = null;
    for (const k of keys) {
      const cards = solveExact5((_c, f, _i, role) => f[dim] === k && (!requireRole || f.role === role.fitRole));
      if (!cards) continue;
      const ev = evaluateFullLineup(cards);
      if (ev && (!bestEv || ev.rankTotal > bestEv.rankTotal)) {
        bestEv = ev;
      }
    }
    return bestEv;
  };

  const ERA_KEYS = ['classical', 'medieval', 'earlymodern', 'modern'];
  const rawResults = [
    { spec: SMART_PRESET_SPECS[0], ev: bestThemed('region', REGION_IDS, true) },
    { spec: SMART_PRESET_SPECS[1], ev: bestThemed('era', ERA_KEYS, true) },
    { spec: SMART_PRESET_SPECS[2], ev: evaluateFullLineup(solveExact5((_c, f, _i, role) => f.role === role.fitRole)) },
    { spec: SMART_PRESET_SPECS[3], ev: bestThemed('region', REGION_IDS, false) },
    { spec: SMART_PRESET_SPECS[4], ev: bestThemed('era', ERA_KEYS, false) },
    { spec: SMART_PRESET_SPECS[5], ev: evaluateFullLineup(solveExact5(() => true)) },
  ];

  // Deduplicate identical 5-slot lineups (keeping the higher-specificity preset name) and sort by strength
  const seenSigs = new Set();
  const presets = [];
  for (const { spec, ev } of rawResults) {
    if (!ev) continue;
    const sig = ev.uids.join('|');
    if (seenSigs.has(sig)) continue;
    seenSigs.add(sig);
    presets.push({
      key: spec.key,
      name: spec.name,
      ...ev,
    });
  }
  presets.sort((a, b) => b.rankTotal - a.rankTotal);
  return presets;
}

export function buildSmartCounterSlots(allCards, challenge) {
  const presets = buildSmartLineupPresets(allCards, challenge);
  return presets.length ? presets[0].uids : [null, null, null, null, null];
}

// Build interactive Smart Lineup Presets modal content (2~6 collapsible schemes; click title block to expand/collapse)
export function createSmartPresetsModalContent(presets, { onSelectPreset } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sb-presets-modal';

  if (!presets || !presets.length) {
    wrap.innerHTML = `<div class="sm-wall-empty">暂无可生成的配阵方案</div>`;
    return wrap;
  }

  wrap.innerHTML = `
    <p class="modal-lead">已生成 <strong>${presets.length} 套</strong>推荐方案，点击方案标题展开查看将领与个人加成：</p>
    <div class="sb-presets-list">
      ${presets
        .map(
          (p, idx) => `
        <div class="sb-preset-card${idx === 0 ? ' is-top' : ''}" data-preset-idx="${idx}">
          <button type="button" class="sb-preset-head" aria-expanded="false">
            <div class="sb-preset-title-row">
              <span class="sb-preset-num">${idx + 1}</span>
              <strong class="sb-preset-name">${esc(p.name)}</strong>
              ${idx === 0 ? `<span class="sb-preset-rec">推荐</span>` : ''}
              <span class="sb-preset-total">总 ${p.totalPower.toFixed(1)}</span>
              <span class="sb-preset-caret" aria-hidden="true">▾</span>
            </div>
            <div class="sb-preset-buffs">
              ${p.buffTags.map((b) => `<span class="sb-ft-mini ${b.cls}">${esc(b.label)}</span>`).join('')}
            </div>
          </button>
          <div class="sb-preset-body">
            <div class="sb-preset-members">
              ${p.members
                .map(
                  (m) => `
                <div class="sb-pm-row">
                  <img class="sb-pm-icon" src="${m.portraitUrl}" alt="${esc(m.card.name)}" />
                  <span class="sb-pm-name" title="${esc(m.card.name)}">${esc(m.card.name)}${renderMedalBadgeHTML(m.card, { compact: false, placement: 'inline', medalCapPct: m.medalCapPct })}</span>
                  <div class="sb-pm-buffs">
                    ${
                      m.buffs && m.buffs.length
                        ? m.buffs.map((b) => `<span class="sb-ft-mini ${b.cls}">${esc(b.short)}</span>`).join('')
                        : `<span class="sb-pm-nobuff">无个人加成</span>`
                    }
                  </div>
                  <span class="sb-pm-pow" title="卡牌原数值">${m.rawScore}</span>
                </div>
              `
                )
                .join('')}
            </div>
            <button type="button" class="pill-btn-primary sb-preset-apply-btn" data-apply-idx="${idx}">选用此阵</button>
          </div>
        </div>
      `
        )
        .join('')}
    </div>
  `;

  wrap.querySelectorAll('.sb-preset-card').forEach((cardEl) => {
    const headBtn = cardEl.querySelector('.sb-preset-head');
    if (headBtn) {
      headBtn.addEventListener('click', () => {
        const nextOpen = !cardEl.classList.contains('is-open');
        cardEl.classList.toggle('is-open', nextOpen);
        headBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      });
    }
  });

  wrap.querySelectorAll('[data-apply-idx]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.applyIdx);
      const preset = presets[idx];
      if (preset && onSelectPreset) onSelectPreset(preset);
    });
  });

  return wrap;
}

// Build a compact Lingyan Pavilion (凌烟阁) style tile for mobile viewports
function buildHofTileElement({ card, role, slotIdx, challenge, teamSyn, onClick, isEnemy }) {
  const tile = document.createElement('div');
  tile.className = `hof-tile sb-hof-tile ${slotIdx === 4 ? 'sb-hof-last' : ''}`;

  if (!card) {
    tile.classList.add('hof-empty', 'sb-hof-empty');
    tile.innerHTML = `
      <button type="button" class="sb-hof-empty-btn">
        <div class="hof-tile-head">
          <span class="hof-stat-tag">${role.label}</span>
          <span class="hof-stat-val muted">--</span>
        </div>
        <div class="sb-hof-pick-txt">＋ 选择将领</div>
        <div class="sb-tile-buffs">
          <span class="sb-ft-mini">${role.statLabel}+1%</span>
        </div>
      </button>
    `;
    tile.querySelector('button').addEventListener('click', onClick);
    return tile;
  }

  const info = getUnitBuffSummary(card, slotIdx, challenge, teamSyn, isEnemy);
  const pUrl = renderPortraitDataUrl(card);
  const brLabel = getFeatureMeta(`branch:${info.f.branch}`)?.label || '';
  const statDisplay = `${info.slotRaw}`;

  tile.innerHTML = `
    <div class="hof-tile-head">
      <span class="hof-stat-tag">${role.label} · ${role.statLabel}</span>
      <span class="hof-stat-val ${info.slotRaw >= 150 ? 'is-max' : ''}">${statDisplay}</span>
    </div>
    <button type="button" class="hof-top1-btn sb-hof-btn" title="${esc(card.name)}">
      <img class="hof-avatar" src="${pUrl}" alt="${esc(card.name)}" />
      <div class="hof-top1-info">
        <div class="hof-top1-name"><span class="hof-name-txt">${esc(trunc(card.name, 6))}</span>${renderMedalBadgeHTML(card, { compact: false, placement: 'inline', medalCapPct: info.medalCapPct })}</div>
        <div class="hof-top1-sub"><span class="hof-rar-pill rar-${card.rarity}">${card.rarity}</span> 总${card.score} · ${brLabel}</div>
      </div>
    </button>
    ${
      info.buffs.length
        ? `<div class="sb-tile-buffs${info.buffs.length >= 4 ? ' has-4' : ''}">${info.buffs.map((b) => `<span class="sb-ft-mini ${b.cls}">${esc(b.short)}</span>`).join('')}</div>`
        : ''
    }
  `;
  tile.querySelector('.sb-hof-btn').addEventListener('click', onClick);
  return tile;
}

function getRoundResult(r) {
  if (r?.result === 'win' || r?.result === 'draw' || r?.result === 'lose') return r.result;
  return r?.win ? 'win' : 'lose';
}

function getReportOutcome(report) {
  if (report?.outcome === 'win' || report?.outcome === 'draw' || report?.outcome === 'lose') return report.outcome;
  if ((report?.myWins || 0) >= 3) return 'win';
  if ((report?.enemyWins || 0) >= 3) return 'lose';
  return report?.victory ? 'win' : 'lose';
}

function buildRoundRowHTML(r) {
  const res = getRoundResult(r);
  const resLbl = res === 'win' ? '胜' : (res === 'draw' ? '平' : '负');
  return `
    <div class="sb-rr-top">
      <span class="sb-rr-title">${r.title}</span>
      <span class="sb-rr-score ${res}">${r.myVal} : ${r.enemyVal} · ${resLbl}</span>
    </div>
    <div class="sb-rr-sub">${esc(r.subtitle)}</div>
    <div class="sb-rr-sides">
      <div class="sb-rr-tags"><span class="sb-side-lbl">我方</span>${(r.myTags || []).map((t) => `<span class="sb-rtag${t.startsWith('神佑+') ? ' luck' : ''}">${esc(t)}</span>`).join('')}</div>
      <div class="sb-rr-tags"><span class="sb-side-lbl en">敌方</span>${(r.enemyTags || []).map((t) => `<span class="sb-rtag en${t.startsWith('神佑+') ? ' luck' : ''}">${esc(t)}</span>`).join('')}</div>
    </div>
  `;
}

// Create animated popup modal content for Sandbox battle report (rounds revealed one by one)
export function createSandboxReportModalContent(report, opts = {}) {
  const {
    animate = true,
    canClaimReward = false,
    onRoundReveal,
    onRevealComplete,
    onClaimReward,
    onClose,
  } = opts;

  const wrap = document.createElement('div');
  wrap.className = 'sb-battle-modal';
  const rounds = Array.isArray(report?.rounds) ? report.rounds : [];
  const outcome = getReportOutcome(report);
  const totalDraws = typeof report?.draws === 'number'
    ? report.draws
    : rounds.filter((r) => getRoundResult(r) === 'draw').length;

  const verdictText = outcome === 'win' ? '破阵大捷' : (outcome === 'draw' ? '旗鼓相当 · 战平' : '惜败敌阵');
  const subText = outcome === 'win'
    ? '成功击溃今日守擂敌阵'
    : (outcome === 'draw' ? '双方均未满 3 胜，微调阵位或克制即可破阵' : '可调整对位与将领后重新演武');

  const myGlobHtml = (report.myGlobalBuffs || []).length
    ? `<div class="sb-bm-glob"><span class="sb-side-lbl">我阵</span>${report.myGlobalBuffs.map((t) => `<span class="sb-rtag">${esc(t)}</span>`).join('')}</div>`
    : '';
  const enGlobHtml = (report.enemyGlobalBuffs || []).length
    ? `<div class="sb-bm-glob"><span class="sb-side-lbl en">敌阵</span>${report.enemyGlobalBuffs.map((t) => `<span class="sb-rtag en">${esc(t)}</span>`).join('')}</div>`
    : '';

  wrap.innerHTML = `
    <div class="sb-bm-head" id="sb-bm-head">
      <div class="sb-bm-scoreboard">
        <span class="sb-bm-side">我方</span>
        <strong class="sb-bm-num" id="sb-bm-my">${animate ? 0 : report.myWins}</strong>
        <span class="sb-bm-colon">:</span>
        <strong class="sb-bm-num" id="sb-bm-en">${animate ? 0 : report.enemyWins}</strong>
        <span class="sb-bm-side en">敌方</span>
        <span class="sb-bm-draw-pill ${(!animate && totalDraws > 0) ? '' : 'hidden'}" id="sb-bm-draw-pill">${totalDraws}平</span>
      </div>
      <div class="sb-bm-verdict" id="sb-bm-verdict">${animate ? '推演中…' : verdictText}</div>
      <div class="sb-bm-sub" id="sb-bm-sub">${animate ? `共 ${rounds.length} 合逐一结算` : subText}</div>
      ${(myGlobHtml || enGlobHtml) ? `<div class="sb-bm-globs">${myGlobHtml}${enGlobHtml}</div>` : ''}
    </div>
    <div class="sb-bm-rounds sb-rounds-list" id="sb-bm-rounds"></div>
    <div class="sb-bm-foot" id="sb-bm-foot"></div>
  `;

  const headEl = wrap.querySelector('#sb-bm-head');
  const myEl = wrap.querySelector('#sb-bm-my');
  const enEl = wrap.querySelector('#sb-bm-en');
  const drawPillEl = wrap.querySelector('#sb-bm-draw-pill');
  const verdictEl = wrap.querySelector('#sb-bm-verdict');
  const subEl = wrap.querySelector('#sb-bm-sub');
  const listEl = wrap.querySelector('#sb-bm-rounds');
  const footEl = wrap.querySelector('#sb-bm-foot');

  const timers = [];
  let myCount = 0;
  let enCount = 0;
  let drawCount = 0;
  let revealed = 0;
  let finished = false;
  let destroyed = false;

  const clearTimers = () => {
    while (timers.length) clearTimeout(timers.pop());
  };

  const popNum = (el) => {
    if (!el) return;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  };

  const appendRound = (r, isInstant) => {
    const res = getRoundResult(r);
    const row = document.createElement('div');
    row.className = `sb-round-row ${res}${isInstant ? '' : ' sb-round-enter'}`;
    row.innerHTML = buildRoundRowHTML(r);
    listEl.appendChild(row);
    if (res === 'win') {
      myCount++;
      myEl.textContent = String(myCount);
      if (!isInstant) popNum(myEl);
    } else if (res === 'lose') {
      enCount++;
      enEl.textContent = String(enCount);
      if (!isInstant) popNum(enEl);
    } else {
      drawCount++;
      if (drawPillEl) {
        drawPillEl.textContent = `${drawCount}平`;
        drawPillEl.classList.remove('hidden');
        if (!isInstant) popNum(drawPillEl);
      }
    }
    if (!isInstant) {
      row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  };

  const renderFinalFooter = () => {
    if (canClaimReward && outcome === 'win') {
      footEl.innerHTML = `
        <button type="button" id="sb-bm-close" class="pill-btn-white sb-bm-btn">稍后</button>
        <button type="button" id="sb-bm-claim" class="pill-btn-primary sb-bm-btn">领取今日首胜奖励</button>
      `;
      footEl.querySelector('#sb-bm-claim')?.addEventListener('click', () => {
        if (onClaimReward) onClaimReward();
      });
    } else {
      footEl.innerHTML = `
        <button type="button" id="sb-bm-close" class="pill-btn-primary sb-bm-btn sb-bm-btn-full">关闭战报</button>
      `;
    }
    footEl.querySelector('#sb-bm-close')?.addEventListener('click', () => {
      if (onClose) onClose();
    });
  };

  const finish = (triggerCallback) => {
    if (finished || destroyed) return;
    finished = true;
    clearTimers();
    headEl.classList.add(outcome);
    verdictEl.textContent = verdictText;
    verdictEl.classList.add('done');
    subEl.textContent = subText;
    myEl.textContent = String(report.myWins);
    enEl.textContent = String(report.enemyWins);
    if (drawPillEl) {
      drawPillEl.textContent = `${totalDraws}平`;
      drawPillEl.classList.toggle('hidden', totalDraws <= 0);
    }
    renderFinalFooter();
    if (triggerCallback && onRevealComplete) onRevealComplete(report);
  };

  const skipToEnd = () => {
    if (finished || destroyed) return;
    clearTimers();
    while (revealed < rounds.length) {
      appendRound(rounds[revealed], true);
      revealed++;
    }
    listEl.scrollTop = listEl.scrollHeight;
    finish(true);
  };

  if (!animate) {
    for (const r of rounds) {
      appendRound(r, true);
    }
    revealed = rounds.length;
    finish(false);
  } else {
    footEl.innerHTML = `
      <button type="button" id="sb-bm-skip" class="pill-btn-white sb-bm-btn sb-bm-btn-full">跳过动画</button>
    `;
    footEl.querySelector('#sb-bm-skip')?.addEventListener('click', skipToEnd);
    headEl.addEventListener('click', skipToEnd);

    const STEP_MS = 560;
    const INITIAL_MS = 220;
    rounds.forEach((r, idx) => {
      const t = setTimeout(() => {
        if (destroyed || finished) return;
        appendRound(r, false);
        revealed++;
        if (onRoundReveal) onRoundReveal(r, idx);
      }, INITIAL_MS + idx * STEP_MS);
      timers.push(t);
    });
    const endTimer = setTimeout(() => {
      finish(true);
    }, INITIAL_MS + rounds.length * STEP_MS + 320);
    timers.push(endTimer);
  }

  wrap._cleanup = () => {
    destroyed = true;
    clearTimers();
  };

  return wrap;
}

// Build streamlined rules popup content with compact SVG land-triangle diagram
export function createSandboxRulesModalContent() {
  const wrap = document.createElement('div');
  wrap.className = 'sb-rules-modal';

  wrap.innerHTML = `
    <div class="sb-rule-sec">
      <div class="sb-rule-hdr">一、单合结算</div>
      <ul class="sb-rule-list">
        <li>按「陷阵虎将 → 经略督帅 → 帷幄军师 → 威震天下 → 大军统帅」五合逐一对位，同分记平。</li>
      </ul>
    </div>

    <div class="sb-rule-sec">
      <div class="sb-rule-hdr">二、战场加成</div>
      <ul class="sb-rule-list sb-rule-badges">
        <li><span class="sb-ft-mini gold">天命</span>每日随机 1 项六维属性随机获得 <strong class="sb-nowrap">+1～3%</strong>。</li>
        <li><span class="sb-ft-mini hit">机缘</span>适配每日随机战区或地形，全属性随机获得 <strong class="sb-nowrap">+1～3%</strong>。</li>
        <li><span class="sb-ft-mini syn-reg">战区</span><span class="sb-ft-mini syn-era">时代</span>同战区或同时代达 <strong>2 / 3 / 4 / 5 人</strong>，仅组内将领各自 <strong>+0.5% / +1% / +1.5% / +2%</strong>。</li>
        <li><span class="sb-ft-mini good">司职</span>身份与阵位一致，对应主属性 <strong class="sb-nowrap">+1%</strong>（大军统帅→统帅、陷阵虎将→武勇、帷幄军师→谋略、经略督帅→后勤、威震天下→威望）。全阵均契合对应身份，全体 <strong class="sb-nowrap">+3%</strong>。</li>
        <li><span class="sb-ft-mini medal">勋阶</span>重复收集史实名将自动授勋：蓝底 <strong class="sb-nowrap">+1%</strong>、紫底 <strong class="sb-nowrap">+2%</strong>、金底 <strong class="sb-nowrap">+3%</strong>、幻彩 1～3 星 <strong class="sb-nowrap">+4%</strong>、4～10 星 <strong class="sb-nowrap">+5%</strong>，此后每 10 星 <strong class="sb-nowrap">+1%</strong>（拥有 10 位 UR/SSR 达 +6% 及以上解锁，未满 10 位上限 <strong class="sb-nowrap">+5%</strong>，最高 <strong class="sb-nowrap">+10%</strong>）。</li>
        <li><span class="sb-ft-mini luck">神佑</span>根据将领天运触发，极小概率获得 <strong class="sb-nowrap">1%～2.5%</strong> 提升。</li>
      </ul>
    </div>

    <div class="sb-rule-sec">
      <div class="sb-rule-hdr">三、兵种克制</div>
      <div class="sb-counter-grid">
        <div class="sb-tri-box" aria-label="步战克远战，远战克机动，机动克步战，各加2%">
          <svg class="sb-tri-svg" viewBox="0 0 112 96" role="img">
            <defs>
              <marker id="sbTriArrow" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                <path d="M 0 1 L 7 4 L 0 7 z" fill="currentColor"/>
              </marker>
            </defs>
            <!-- Clockwise arrows: 步战(top) -> 远战(right) -> 机动(left) -> 步战(top) -->
            <path d="M 68 24 L 84 62" class="sb-tri-edge" marker-end="url(#sbTriArrow)"/>
            <path d="M 70 76 L 43 76" class="sb-tri-edge" marker-end="url(#sbTriArrow)"/>
            <path d="M 28 62 L 44 24" class="sb-tri-edge" marker-end="url(#sbTriArrow)"/>
            <text x="92" y="45" class="sb-tri-pct">+2%</text>
            <text x="56" y="90" class="sb-tri-pct">+2%</text>
            <text x="20" y="45" class="sb-tri-pct">+2%</text>
            <!-- Nodes -->
            <rect x="37" y="3" width="38" height="20" rx="10" class="sb-tri-node"/>
            <text x="56" y="16.5" class="sb-tri-lbl">步战</text>
            <rect x="72" y="66" width="38" height="20" rx="10" class="sb-tri-node"/>
            <text x="91" y="79.5" class="sb-tri-lbl">远战</text>
            <rect x="2" y="66" width="38" height="20" rx="10" class="sb-tri-node"/>
            <text x="21" y="79.5" class="sb-tri-lbl">机动</text>
          </svg>
        </div>
        <ul class="sb-rule-list sb-counter-notes">
          <li><strong>军团与谋略</strong>：军团克除谋略外其余兵种 <strong>+1%</strong>；谋略克制军团 <strong>+2%</strong>。</li>
          <li><strong>海空制霸</strong>：机缘为「江海岛屿」时克制其余所有兵种 <strong>+2%</strong>。</li>
        </ul>
      </div>
    </div>
  `;
  return wrap;
}

// Decode an uppercase Deck Code preserving exact [0..4] SANDBOX_ROLES slot order
// (matches「我的阵容」&「切磋琢磨 → 配置守擂」1-to-1!)
export function decodeDeckChallengeCode(rawInput) {
  const res = decodeDeckCode(rawInput);
  if (!res.ok) return res;

  return {
    ok: true,
    deckName: res.code,
    hostName: '',
    cards: res.cards.slice(0, 5),
    rawCode: res.code,
  };
}

// Build a Friend Challenge arena reusing TODAY'S exact 天命 & 机缘 with friend's 5 cards as defender
export function buildFriendChallenge(friendData, dateKey = getTodayDateKey(), state = null) {
  const daily = getDailyChallenge(dateKey, state);
  const enemySlots = SANDBOX_ROLES.map((role, idx) => {
    const card = friendData.cards[idx];
    return {
      slotIdx: idx,
      role,
      card,
      features: getGeneralFeatures(card),
    };
  });
  return {
    ...daily,
    enemySlots,
    isFriendChallenge: true,
    friendDeckName: friendData.deckName || friendData.rawCode || '好友阵营',
    friendHostName: friendData.hostName || '',
    stateChanged: false,
  };
}

// Dedicated「切磋琢磨」Tab renderer:
// - Mode 'attack' (攻擂应战): enter opponent deck code -> manual duel reusing today's 天命 & 机缘 (NO Smart Auto-Lineup!)
// - Mode 'defend' (配置守擂): import from「我的阵容」or pick manually -> preview ALL live buffs under today's 天命 & 机缘 -> copy deck code!
export function renderSparView(container, state, callbacks = {}) {
  if (!container) return;
  const {
    sparMode = 'attack',
    onSwitchSparMode,
    friendSession = null,
    onLoadCode,
    onClearCode,
    onImportMyDeck,
    onCopyDefendCode,
    onSaveDefendToDecks,
    onPickSlot,
    onInspectEnemyCard,
    onInspectPlayerSlot,
    onToast,
    onShowBattleReport,
    onShowRules,
    onWinCelebration,
  } = callbacks;

  const sb = ensureSandboxState(state);
  if (!Array.isArray(sb.sparDefendSlots) || sb.sparDefendSlots.length !== 5) {
    sb.sparDefendSlots = [null, null, null, null, null];
  }
  const daily = getDailyChallenge(sb.date, state);
  const isDefend = sparMode === 'defend';
  const hasEnemy = !isDefend && Boolean(friendSession?.data);
  const challenge = isDefend
    ? { ...daily, isDefendPreview: true, stateChanged: false }
    : hasEnemy
    ? buildFriendChallenge(friendSession.data, sb.date, state)
    : daily;

  const renderGlobalStrip = (syn) =>
    syn && syn.globalBuffs.length
      ? `<div class="sb-global-buffs"><span class="sb-gb-lbl">全阵</span>${syn.globalBuffs.map((b) => `<span class="sb-ft-mini ${b.cls}">${esc(b.label)}</span>`).join('')}</div>`
      : '';

  const curCodeVal = hasEnemy ? (friendSession.data.rawCode || '') : '';
  const statusPillText = isDefend ? '守擂配置中' : (hasEnemy ? '擂主已就位' : '待输入阵营码');
  const statusPillDone = isDefend || hasEnemy;

  if (isDefend) {
    const defendCards = sb.sparDefendSlots.map((uid) => (uid ? (state.cards || []).find((c) => c.uid === uid) || null : null));
    const check = validateSandboxLineup(defendCards);
    const defendSyn = getTeamSynergySummary(defendCards, challenge);
    const defendCode = check.valid ? encodeDeckCode(defendCards, getPlayerMedalCapPct(state)) : null;
    const decks = Array.isArray(state.decks) ? state.decks : [];
    const deckOptionsHtml = decks
      .map((d, i) => {
        const cnt = (d.slots || []).filter((uid) => uid && (state.cards || []).some((c) => c.uid === uid)).length;
        return `<option value="${i}">#${i + 1} ${esc(d.name || `第${i + 1}军团`)} (${cnt}/5)</option>`;
      })
      .join('');

    container.innerHTML = `
      <div class="sb-shell is-friend-mode">
        <section class="sb-banner-card">
          <div class="sb-banner-top">
            <h3 class="sb-banner-title">切磋琢磨 · ${challenge.date}</h3>
            <div class="sb-banner-right">
              <span class="sb-status-pill ${statusPillDone ? 'done' : ''}">${statusPillText}</span>
              <button type="button" id="sb-spar-rules" class="sb-rules-btn" title="查看加成与演武规则" aria-label="查看加成与演武规则">?</button>
            </div>
          </div>
          <div class="sb-spar-subtabs" role="tablist">
            <button type="button" class="sb-subtab" data-smode="attack">⚔️ 攻擂应战</button>
            <button type="button" class="sb-subtab active" data-smode="defend">🛡️ 配置守擂</button>
          </div>
          <div class="sb-env-strip sb-env-2">
            <div class="sb-env-box destiny">
              <span class="sb-env-lbl">今日天命</span>
              <strong class="sb-env-val">${challenge.destinyStat.label} +${challenge.destinyPct}%</strong>
            </div>
            <div class="sb-env-box fortune">
              <span class="sb-env-lbl">今日机缘 · ${challenge.fortune.dimLabel}</span>
              <strong class="sb-env-val">${challenge.fortune.label} +${challenge.fortunePct}%</strong>
            </div>
          </div>
        </section>

        <section class="sb-section-card">
          <div class="sb-sec-head">
            <span class="sb-sec-title">我的守擂阵容</span>
            <span class="sb-quota-pill ${check.valid ? 'ok' : ''}">${check.count} / 5</span>
          </div>
          <div class="sb-import-deck-row">
            <select id="sb-spar-deck-select" class="sb-deck-select" aria-label="从我的阵容选取">${deckOptionsHtml}</select>
            <button type="button" id="sb-spar-import-deck" class="pill-btn-white sb-import-deck-btn">从我的阵容载入</button>
          </div>
          ${renderGlobalStrip(defendSyn)}
          <div class="hof-grid sb-hof-grid" id="sb-defend-hof"></div>
          <div class="sb-formation-grid sb-desktop-only" id="sb-defend-grid"></div>
          <div class="sb-actions-row">
            <button type="button" id="sb-defend-save" class="pill-btn-white sb-act-btn" ${check.valid ? '' : 'disabled'}>存至我的阵容</button>
            <button type="button" id="sb-defend-copy" class="pill-btn-primary sb-act-btn" ${check.valid ? '' : 'disabled'}>复制守擂阵营码</button>
          </div>
          ${
            !check.valid
              ? `<div class="sb-hint-warn">${check.reason}</div>`
              : `<div class="sb-hint-ok">当前阵营码：<strong class="sb-code-inline">${esc(defendCode || '')}</strong></div>`
          }
        </section>
      </div>
    `;

    container.querySelectorAll('.sb-subtab').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (onSwitchSparMode) onSwitchSparMode(btn.dataset.smode);
      });
    });
    container.querySelector('#sb-spar-rules')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onShowRules) onShowRules(challenge);
    });
    container.querySelector('#sb-spar-import-deck')?.addEventListener('click', () => {
      const sel = container.querySelector('#sb-spar-deck-select');
      const idx = Number(sel?.value || 0);
      if (onImportMyDeck) onImportMyDeck(idx);
    });
    container.querySelector('#sb-defend-copy')?.addEventListener('click', () => {
      if (check.valid && defendCode && onCopyDefendCode) onCopyDefendCode(defendCode);
    });
    container.querySelector('#sb-defend-save')?.addEventListener('click', () => {
      if (check.valid && onSaveDefendToDecks) onSaveDefendToDecks([...sb.sparDefendSlots]);
    });

    const defendHof = container.querySelector('#sb-defend-hof');
    const defendGrid = container.querySelector('#sb-defend-grid');
    SANDBOX_ROLES.forEach((role, idx) => {
      const card = defendCards[idx];
      const info = card ? getUnitBuffSummary(card, idx, challenge, defendSyn) : null;
      const onTap = card
        ? () => { if (onInspectPlayerSlot) onInspectPlayerSlot(idx, card, challenge, info); }
        : () => { if (onPickSlot) onPickSlot(idx, challenge); };

      if (defendHof) {
        defendHof.appendChild(buildHofTileElement({
          card, role, slotIdx: idx, challenge, teamSyn: defendSyn, onClick: onTap, isEnemy: false,
        }));
      }
      if (defendGrid) {
        const slotWrap = document.createElement('div');
        slotWrap.className = 'sb-card-slot';
        slotWrap.innerHTML = `<div class="sb-pos-hdr"><span class="sb-pos-name">${role.label}</span><span class="sb-pos-fit">${card ? `${role.statLabel} ${info.slotRaw}` : role.roleLabel.slice(0, 2)}</span></div>`;
        if (!card) {
          const emptyBtn = document.createElement('button');
          emptyBtn.type = 'button';
          emptyBtn.className = 'binder-card sb-empty-card';
          emptyBtn.innerHTML = `<span class="sb-add-plus">＋</span><span class="sb-add-lbl">选择将领</span><span class="sb-add-sub">${role.statLabel}+1%</span>`;
          emptyBtn.addEventListener('click', onTap);
          slotWrap.appendChild(emptyBtn);
        } else {
          const cardEl = createCompactCardElement(card, { onClick: onTap, showMedalBadge: true, showScoreMedalPlus: false, medalCapPct: challenge.medalCapPct });
          cardEl.classList.add('sb-compact-card');
          slotWrap.appendChild(cardEl);
          if (info.buffs.length) {
            const bRow = document.createElement('div');
            bRow.className = 'sb-slot-badges';
            bRow.innerHTML = info.buffs.map((b) => `<span class="sb-ft-mini ${b.cls}">${esc(b.short)}</span>`).join('');
            slotWrap.appendChild(bRow);
          }
        }
        defendGrid.appendChild(slotWrap);
      }
    });
    return;
  }

  // Attack mode (攻擂应战)
  const activeSlotUids = hasEnemy ? friendSession.slots : [];
  const activeLastReport = hasEnemy ? friendSession.lastReport : null;
  const playerCards = hasEnemy
    ? activeSlotUids.map((uid) => (uid ? (state.cards || []).find((c) => c.uid === uid) || null : null))
    : [null, null, null, null, null];
  const check = validateSandboxLineup(playerCards);

  const lastOut = activeLastReport ? getReportOutcome(activeLastReport) : null;
  const lastDraws = activeLastReport ? (activeLastReport.draws || 0) : 0;
  const lastLbl = lastOut === 'win' ? '切磋大捷' : (lastOut === 'draw' ? '旗鼓相当' : '惜败对方');
  const lastReportBtnHtml = activeLastReport
    ? `<button type="button" id="sb-spar-last-report" class="sb-last-report-btn ${lastOut}">
        <span>上次战报</span>
        <strong>${lastLbl}（${activeLastReport.myWins} : ${activeLastReport.enemyWins}${lastDraws ? ` · ${lastDraws}平` : ''}）</strong>
        <span class="sb-lr-arrow">查看 ▸</span>
      </button>`
    : '';

  const enemyCards = hasEnemy ? challenge.enemySlots.map((s) => s.card) : [];
  const enemySyn = hasEnemy ? getTeamSynergySummary(enemyCards, challenge) : null;
  const playerSyn = hasEnemy ? getTeamSynergySummary(playerCards, challenge) : null;

  container.innerHTML = `
    <div class="sb-shell is-friend-mode">
      <section class="sb-banner-card">
        <div class="sb-banner-top">
          <h3 class="sb-banner-title">切磋琢磨 · ${challenge.date}</h3>
          <div class="sb-banner-right">
            <span class="sb-status-pill ${statusPillDone ? 'done' : ''}">${statusPillText}</span>
            <button type="button" id="sb-spar-rules" class="sb-rules-btn" title="查看加成与演武规则" aria-label="查看加成与演武规则">?</button>
          </div>
        </div>
        <div class="sb-spar-subtabs" role="tablist">
          <button type="button" class="sb-subtab active" data-smode="attack">⚔️ 攻擂应战</button>
          <button type="button" class="sb-subtab" data-smode="defend">🛡️ 配置守擂</button>
        </div>
        <div class="sb-env-strip sb-env-2">
          <div class="sb-env-box destiny">
            <span class="sb-env-lbl">今日天命</span>
            <strong class="sb-env-val">${challenge.destinyStat.label} +${challenge.destinyPct}%</strong>
          </div>
          <div class="sb-env-box fortune">
            <span class="sb-env-lbl">今日机缘 · ${challenge.fortune.dimLabel}</span>
            <strong class="sb-env-val">${challenge.fortune.label} +${challenge.fortunePct}%</strong>
          </div>
        </div>
        <div class="sb-spar-code-row">
          <input type="text" id="sb-spar-input" class="sb-spar-input" placeholder="输入对方阵营码（如 XXXX-XXXX-XXXX-XXXX）" value="${esc(curCodeVal)}" autocomplete="off" spellcheck="false" />
          <button type="button" id="sb-spar-load" class="pill-btn-primary sb-spar-load-btn">${hasEnemy ? '更换' : '载入'}</button>
          ${hasEnemy ? `<button type="button" id="sb-spar-clear" class="pill-btn-white sb-spar-clear-btn">清空</button>` : ''}
        </div>
        <div id="sb-spar-err" class="friend-code-err hidden"></div>
      </section>

      ${
        !hasEnemy
          ? `<section class="sb-section-card sb-spar-empty">
              <div class="sb-spar-empty-ico" aria-hidden="true">⚔️</div>
              <div class="sb-spar-empty-title">输入好友阵营码即可开启对阵切磋</div>
            </section>`
          : `
      <section class="sb-section-card">
        <div class="sb-sec-head">
          <span class="sb-sec-title">对方擂主阵营</span>
          <span class="sb-quota-pill sb-code-pill">${esc(curCodeVal)}</span>
        </div>
        ${renderGlobalStrip(enemySyn)}
        <div class="hof-grid sb-hof-grid" id="sb-spar-enemy-hof"></div>
        <div class="sb-formation-grid sb-desktop-only" id="sb-spar-enemy-grid"></div>
      </section>

      <section class="sb-section-card">
        <div class="sb-sec-head">
          <span class="sb-sec-title">我方列阵</span>
          <span class="sb-quota-pill ${check.valid ? 'ok' : ''}">${check.count} / 5</span>
        </div>
        ${renderGlobalStrip(playerSyn)}
        <div class="hof-grid sb-hof-grid" id="sb-spar-player-hof"></div>
        <div class="sb-formation-grid sb-desktop-only" id="sb-spar-player-grid"></div>
        <div class="sb-actions-row sb-single-act">
          <button type="button" id="sb-spar-fight" class="pill-btn-primary sb-act-btn" ${check.valid ? '' : 'disabled'}>开始切磋推演</button>
        </div>
        ${
          !check.valid
            ? `<div class="sb-hint-warn">${check.reason}</div>`
            : `<div class="sb-hint-ok">切磋模式禁用智能配阵，请手动调阵破敌</div>`
        }
      </section>

      ${lastReportBtnHtml}
      `
      }
    </div>
  `;

  container.querySelectorAll('.sb-subtab').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (onSwitchSparMode) onSwitchSparMode(btn.dataset.smode);
    });
  });

  const inputEl = container.querySelector('#sb-spar-input');
  const errEl = container.querySelector('#sb-spar-err');
  const triggerLoad = () => {
    const raw = inputEl?.value || '';
    const res = decodeDeckChallengeCode(raw);
    if (!res.ok) {
      if (errEl) {
        errEl.textContent = res.error;
        errEl.classList.remove('hidden');
      }
      return;
    }
    if (errEl) errEl.classList.add('hidden');
    if (onLoadCode) onLoadCode(res);
  };

  container.querySelector('#sb-spar-load')?.addEventListener('click', triggerLoad);
  inputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      triggerLoad();
    }
  });
  container.querySelector('#sb-spar-clear')?.addEventListener('click', () => {
    if (onClearCode) onClearCode();
  });
  container.querySelector('#sb-spar-rules')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (onShowRules) onShowRules(challenge);
  });

  if (!hasEnemy) return;

  // Mount Enemy lineup
  const enemyHof = container.querySelector('#sb-spar-enemy-hof');
  const enemyGrid = container.querySelector('#sb-spar-enemy-grid');
  for (const es of challenge.enemySlots) {
    const info = getUnitBuffSummary(es.card, es.slotIdx, challenge, enemySyn);
    const onInspect = () => { if (onInspectEnemyCard) onInspectEnemyCard(es.card, es.role, info); };
    if (enemyHof) {
      enemyHof.appendChild(buildHofTileElement({
        card: es.card, role: es.role, slotIdx: es.slotIdx, challenge, teamSyn: enemySyn, onClick: onInspect, isEnemy: true,
      }));
    }
    if (enemyGrid) {
      const slotWrap = document.createElement('div');
      slotWrap.className = 'sb-card-slot';
      slotWrap.innerHTML = `<div class="sb-pos-hdr"><span class="sb-pos-name">${es.role.label}</span><span class="sb-pos-fit">${es.role.statLabel} ${info.slotRaw}</span></div>`;
      const enemyCardCap = challenge.isFriendChallenge ? MEDAL_MAX_BONUS_PCT : challenge.medalCapPct;
      const cardEl = createCompactCardElement(es.card, { onClick: onInspect, showMedalBadge: true, showScoreMedalPlus: false, medalCapPct: enemyCardCap });
      cardEl.classList.add('sb-compact-card');
      slotWrap.appendChild(cardEl);
      if (info.buffs.length) {
        const bRow = document.createElement('div');
        bRow.className = 'sb-slot-badges';
        bRow.innerHTML = info.buffs.map((b) => `<span class="sb-ft-mini ${b.cls}">${esc(b.short)}</span>`).join('');
        slotWrap.appendChild(bRow);
      }
      enemyGrid.appendChild(slotWrap);
    }
  }

  // Mount Player lineup
  const playerHof = container.querySelector('#sb-spar-player-hof');
  const playerGrid = container.querySelector('#sb-spar-player-grid');
  SANDBOX_ROLES.forEach((role, idx) => {
    const card = playerCards[idx];
    const info = card ? getUnitBuffSummary(card, idx, challenge, playerSyn) : null;
    const onTap = card
      ? () => { if (onInspectPlayerSlot) onInspectPlayerSlot(idx, card, challenge, info); }
      : () => { if (onPickSlot) onPickSlot(idx, challenge); };

    if (playerHof) {
      playerHof.appendChild(buildHofTileElement({
        card, role, slotIdx: idx, challenge, teamSyn: playerSyn, onClick: onTap, isEnemy: false,
      }));
    }
    if (playerGrid) {
      const slotWrap = document.createElement('div');
      slotWrap.className = 'sb-card-slot';
      slotWrap.innerHTML = `<div class="sb-pos-hdr"><span class="sb-pos-name">${role.label}</span><span class="sb-pos-fit">${card ? `${role.statLabel} ${info.slotRaw}` : role.roleLabel.slice(0, 2)}</span></div>`;
      if (!card) {
        const emptyBtn = document.createElement('button');
        emptyBtn.type = 'button';
        emptyBtn.className = 'binder-card sb-empty-card';
        emptyBtn.innerHTML = `<span class="sb-add-plus">＋</span><span class="sb-add-lbl">选择将领</span><span class="sb-add-sub">${role.statLabel}+1%</span>`;
        emptyBtn.addEventListener('click', onTap);
        slotWrap.appendChild(emptyBtn);
      } else {
        const cardEl = createCompactCardElement(card, { onClick: onTap, showMedalBadge: true, showScoreMedalPlus: false, medalCapPct: challenge.medalCapPct });
        cardEl.classList.add('sb-compact-card');
        slotWrap.appendChild(cardEl);
        if (info.buffs.length) {
          const bRow = document.createElement('div');
          bRow.className = 'sb-slot-badges';
          bRow.innerHTML = info.buffs.map((b) => `<span class="sb-ft-mini ${b.cls}">${esc(b.short)}</span>`).join('');
          slotWrap.appendChild(bRow);
        }
      }
      playerGrid.appendChild(slotWrap);
    }
  });

  container.querySelector('#sb-spar-last-report')?.addEventListener('click', () => {
    if (activeLastReport && onShowBattleReport) {
      onShowBattleReport(activeLastReport, { animate: false, canClaimReward: false });
    }
  });

  container.querySelector('#sb-spar-fight')?.addEventListener('click', () => {
    const latestCards = activeSlotUids.map((uid) => (uid ? (state.cards || []).find((c) => c.uid === uid) || null : null));
    const valid = validateSandboxLineup(latestCards);
    if (!valid.valid) {
      if (onToast) onToast(valid.reason);
      return;
    }
    const report = simulateSandboxBattle(latestCards, challenge);
    friendSession.lastReport = report;
    renderSparView(container, state, callbacks);
    if (onShowBattleReport) {
      onShowBattleReport(report, { animate: true, canClaimReward: false });
    } else if (report.victory && onWinCelebration) {
      onWinCelebration(report);
    }
  });
}

export function renderSandboxView(container, state, callbacks = {}) {
  if (!container) return;
  const {
    friendSession = null,
    onPickSlot,
    onInspectEnemyCard,
    onInspectPlayerSlot,
    onStateChanged,
    onToast,
    onPromptClaimReward,
    onShowBattleReport,
    onShowRules,
    onOpenSmartPresets,
    onOpenFriendChallenge,
    onExitFriendChallenge,
    onWinCelebration,
  } = callbacks;

  const sb = ensureSandboxState(state);
  const isFriend = Boolean(friendSession?.data);
  const challenge = isFriend
    ? buildFriendChallenge(friendSession.data, sb.date, state)
    : getDailyChallenge(sb.date, state);
  if (!isFriend && challenge.stateChanged && onStateChanged) onStateChanged();

  const activeSlotUids = isFriend ? friendSession.slots : sb.slots;
  const activeLastReport = isFriend ? friendSession.lastReport : sb.lastReport;
  const playerCards = activeSlotUids.map((uid) => (uid ? (state.cards || []).find((c) => c.uid === uid) || null : null));
  const check = validateSandboxLineup(playerCards);
  const wonToday = !isFriend && sb.wonDate === sb.date;
  const dailyPending = wonToday && sb.rewardClaimedDate !== sb.date;
  const weeklyInfo = !isFriend ? getWeeklyAttendanceInfo(state) : null;
  const streakPending = !isFriend && Boolean(weeklyInfo?.claimable);
  const rewardPending = dailyPending || streakPending;
  const claimBannerText =
    dailyPending && streakPending
      ? '领取今日首胜金包 + 周日全勤幸运包'
      : streakPending
      ? '领取周日全勤奖励：幸运包 ×1'
      : '领取今日首胜奖励：传奇名将金包 ×1';

  const lastOut = activeLastReport ? getReportOutcome(activeLastReport) : null;
  const lastDraws = activeLastReport ? (activeLastReport.draws || 0) : 0;
  const lastLbl = lastOut === 'win' ? '破阵大捷' : (lastOut === 'draw' ? '旗鼓相当' : '惜败敌阵');
  const lastReportBtnHtml = activeLastReport
    ? `<button type="button" id="sb-btn-last-report" class="sb-last-report-btn ${lastOut}">
        <span>上次战报</span>
        <strong>${lastLbl}（${activeLastReport.myWins} : ${activeLastReport.enemyWins}${lastDraws ? ` · ${lastDraws}平` : ''}）</strong>
        <span class="sb-lr-arrow">查看 ▸</span>
      </button>`
    : '';

  const enemyCards = challenge.enemySlots.map((s) => s.card);
  const enemySyn = getTeamSynergySummary(enemyCards, challenge);
  const playerSyn = getTeamSynergySummary(playerCards, challenge);

  const renderGlobalStrip = (syn) =>
    syn.globalBuffs.length
      ? `<div class="sb-global-buffs"><span class="sb-gb-lbl">全阵</span>${syn.globalBuffs.map((b) => `<span class="sb-ft-mini ${b.cls}">${esc(b.label)}</span>`).join('')}</div>`
      : '';

  const friendHostBadge = challenge.friendHostName ? ` · ${esc(challenge.friendHostName)}` : '';
  const bannerTitleHtml = isFriend
    ? `好友擂台 · ${esc(challenge.friendDeckName)}${friendHostBadge}`
    : `每日沙盘演武 · ${challenge.date}`;

  container.innerHTML = `
    <div class="sb-shell${isFriend ? ' is-friend-mode' : ''}">
      <section class="sb-banner-card">
        <div class="sb-banner-top">
          <h3 class="sb-banner-title">${bannerTitleHtml}</h3>
          <div class="sb-banner-right">
            ${
              isFriend
                ? `<button type="button" id="sb-btn-exit-friend" class="sb-friend-exit-btn">← 返回今日演武</button>`
                : `<span class="sb-status-pill ${wonToday ? 'done' : ''}">${wonToday ? '今日已破阵' : '今日待破阵'}</span>`
            }
            <button type="button" id="sb-btn-rules" class="sb-rules-btn" title="查看加成与演武规则" aria-label="查看加成与演武规则">?</button>
          </div>
        </div>
        <div class="sb-env-strip sb-env-2">
          <div class="sb-env-box destiny">
            <span class="sb-env-lbl">今日天命</span>
            <strong class="sb-env-val">${challenge.destinyStat.label} +${challenge.destinyPct}%</strong>
          </div>
          <div class="sb-env-box fortune">
            <span class="sb-env-lbl">今日机缘 · ${challenge.fortune.dimLabel}</span>
            <strong class="sb-env-val">${challenge.fortune.label} +${challenge.fortunePct}%</strong>
          </div>
        </div>
        ${
          !isFriend && weeklyInfo
            ? `<div class="sb-streak-strip">
                <span class="sb-streak-lbl">周日结算 · 全勤幸运包</span>
                <div class="sb-streak-dots" aria-label="本周全勤进度 ${weeklyInfo.count} / 7 天">
                  ${weeklyInfo.days
                    .map(
                      (d) =>
                        `<span class="sb-sdot${d.won ? ' lit' : ''}${d.isToday ? ' today' : ''}${d.isSunday ? ' goal' : ''}" title="${d.date}${d.won ? ' 已破阵' : ''}">${d.label}</span>`
                    )
                    .join('')}
                </div>
                <strong class="sb-streak-cnt">${weeklyInfo.claimed ? '已领' : `${weeklyInfo.count}/7`}</strong>
              </div>`
            : ''
        }
        ${
          rewardPending
            ? `<button type="button" id="sb-btn-claim-banner" class="pill-btn-primary sb-claim-banner-btn">${claimBannerText}</button>`
            : ''
        }
      </section>

      <section class="sb-section-card">
        <div class="sb-sec-head">
          <span class="sb-sec-title">${isFriend ? `好友擂主 · ${esc(challenge.friendDeckName)}` : '今日守擂敌阵'}</span>
        </div>
        ${renderGlobalStrip(enemySyn)}
        <div class="hof-grid sb-hof-grid" id="sb-enemy-hof"></div>
        <div class="sb-formation-grid sb-desktop-only" id="sb-enemy-grid"></div>
      </section>

      <section class="sb-section-card">
        <div class="sb-sec-head">
          <span class="sb-sec-title">我方列阵</span>
          <span class="sb-quota-pill ${check.valid ? 'ok' : ''}">${check.count} / 5</span>
        </div>
        ${renderGlobalStrip(playerSyn)}
        <div class="hof-grid sb-hof-grid" id="sb-player-hof"></div>
        <div class="sb-formation-grid sb-desktop-only" id="sb-player-grid"></div>
        <div class="sb-actions-row${isFriend ? ' sb-single-act' : ''}">
          ${!isFriend ? `<button type="button" id="sb-btn-auto" class="pill-btn-white sb-act-btn">智能配阵</button>` : ''}
          <button type="button" id="sb-btn-fight" class="pill-btn-primary sb-act-btn" ${check.valid ? '' : 'disabled'}>${isFriend ? '发起好友挑战' : '开始沙盘推演'}</button>
        </div>
        ${
          !check.valid
            ? `<div class="sb-hint-warn">${check.reason}</div>`
            : isFriend
            ? `<div class="sb-hint-ok">好友擂台禁用智能配阵，请手动调阵攻擂</div>`
            : `<div class="sb-hint-ok">${wonToday ? '今日首胜已完成，可继续自由变阵演练' : '今日首胜可领取传奇名将金包 ×1'}</div>`
        }
      </section>

      ${lastReportBtnHtml}
    </div>
  `;

  // Mount Enemy lineup (Mobile: Lingyan .hof-tile; Desktop: native .binder-card)
  const enemyHof = container.querySelector('#sb-enemy-hof');
  const enemyGrid = container.querySelector('#sb-enemy-grid');
  for (const es of challenge.enemySlots) {
    const info = getUnitBuffSummary(es.card, es.slotIdx, challenge, enemySyn);
    const onInspect = () => { if (onInspectEnemyCard) onInspectEnemyCard(es.card, es.role, info); };

    if (enemyHof) {
      enemyHof.appendChild(buildHofTileElement({
        card: es.card, role: es.role, slotIdx: es.slotIdx, challenge, teamSyn: enemySyn, onClick: onInspect, isEnemy: true,
      }));
    }
    if (enemyGrid) {
      const slotWrap = document.createElement('div');
      slotWrap.className = 'sb-card-slot';
      slotWrap.innerHTML = `<div class="sb-pos-hdr"><span class="sb-pos-name">${es.role.label}</span><span class="sb-pos-fit">${es.role.statLabel} ${info.slotRaw}</span></div>`;
      const enemyCardCap = challenge.isFriendChallenge ? MEDAL_MAX_BONUS_PCT : challenge.medalCapPct;
      const cardEl = createCompactCardElement(es.card, { onClick: onInspect, showMedalBadge: true, showScoreMedalPlus: false, medalCapPct: enemyCardCap });
      cardEl.classList.add('sb-compact-card');
      slotWrap.appendChild(cardEl);
      if (info.buffs.length) {
        const bRow = document.createElement('div');
        bRow.className = 'sb-slot-badges';
        bRow.innerHTML = info.buffs.map((b) => `<span class="sb-ft-mini ${b.cls}">${esc(b.short)}</span>`).join('');
        slotWrap.appendChild(bRow);
      }
      enemyGrid.appendChild(slotWrap);
    }
  }

  // Mount Player lineup (Mobile: Lingyan .hof-tile; Desktop: native .binder-card)
  const playerHof = container.querySelector('#sb-player-hof');
  const playerGrid = container.querySelector('#sb-player-grid');
  SANDBOX_ROLES.forEach((role, idx) => {
    const card = playerCards[idx];
    const info = card ? getUnitBuffSummary(card, idx, challenge, playerSyn) : null;
    const onTap = card
      ? () => { if (onInspectPlayerSlot) onInspectPlayerSlot(idx, card, challenge, info); }
      : () => { if (onPickSlot) onPickSlot(idx, challenge); };

    if (playerHof) {
      playerHof.appendChild(buildHofTileElement({
        card, role, slotIdx: idx, challenge, teamSyn: playerSyn, onClick: onTap, isEnemy: false,
      }));
    }
    if (playerGrid) {
      const slotWrap = document.createElement('div');
      slotWrap.className = 'sb-card-slot';
      slotWrap.innerHTML = `<div class="sb-pos-hdr"><span class="sb-pos-name">${role.label}</span><span class="sb-pos-fit">${card ? `${role.statLabel} ${info.slotRaw}` : role.roleLabel.slice(0, 2)}</span></div>`;
      if (!card) {
        const emptyBtn = document.createElement('button');
        emptyBtn.type = 'button';
        emptyBtn.className = 'binder-card sb-empty-card';
        emptyBtn.innerHTML = `<span class="sb-add-plus">＋</span><span class="sb-add-lbl">选择将领</span><span class="sb-add-sub">${role.statLabel}+1%</span>`;
        emptyBtn.addEventListener('click', onTap);
        slotWrap.appendChild(emptyBtn);
      } else {
        const cardEl = createCompactCardElement(card, { onClick: onTap, showMedalBadge: true, showScoreMedalPlus: false, medalCapPct: challenge.medalCapPct });
        cardEl.classList.add('sb-compact-card');
        slotWrap.appendChild(cardEl);
        if (info.buffs.length) {
          const bRow = document.createElement('div');
          bRow.className = 'sb-slot-badges';
          bRow.innerHTML = info.buffs.map((b) => `<span class="sb-ft-mini ${b.cls}">${esc(b.short)}</span>`).join('');
          slotWrap.appendChild(bRow);
        }
      }
      playerGrid.appendChild(slotWrap);
    }
  });

  container.querySelector('#sb-btn-rules')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (onShowRules) onShowRules(challenge);
  });

  container.querySelector('#sb-btn-friend-enter')?.addEventListener('click', () => {
    if (onOpenFriendChallenge) onOpenFriendChallenge();
  });

  container.querySelector('#sb-btn-exit-friend')?.addEventListener('click', () => {
    if (onExitFriendChallenge) onExitFriendChallenge();
  });

  container.querySelector('#sb-btn-claim-banner')?.addEventListener('click', () => {
    if (onPromptClaimReward) onPromptClaimReward(sb, sb.lastReport);
  });

  container.querySelector('#sb-btn-last-report')?.addEventListener('click', () => {
    if (activeLastReport && onShowBattleReport) {
      onShowBattleReport(activeLastReport, { animate: false, canClaimReward: !isFriend && rewardPending });
    }
  });

  container.querySelector('#sb-btn-auto')?.addEventListener('click', () => {
    if (isFriend) return;
    if ((state.cards || []).length < 5) {
      if (onToast) onToast('图鉴中至少需要 5 位将领才能列阵演武');
      return;
    }
    const presets = buildSmartLineupPresets(state.cards, challenge);
    if (!presets.length) {
      if (onToast) onToast('图鉴中至少需要 5 位将领才能列阵演武');
      return;
    }
    if (onOpenSmartPresets) {
      onOpenSmartPresets(presets, challenge);
      return;
    }
    sb.slots = presets[0].uids;
    sb.lastReport = null;
    if (onStateChanged) onStateChanged();
    if (onToast) onToast(`已选用「${presets[0].name}」`, 'gold');
    renderSandboxView(container, state, callbacks);
  });

  container.querySelector('#sb-btn-fight')?.addEventListener('click', () => {
    const latestCards = activeSlotUids.map((uid) => (state.cards || []).find((c) => c.uid === uid) || null);
    const valid = validateSandboxLineup(latestCards);
    if (!valid.valid) {
      if (onToast) onToast(valid.reason);
      return;
    }
    const report = simulateSandboxBattle(latestCards, challenge);
    if (isFriend) {
      friendSession.lastReport = report;
      renderSandboxView(container, state, callbacks);
      if (onShowBattleReport) {
        onShowBattleReport(report, { animate: true, canClaimReward: false });
      } else if (report.victory && onWinCelebration) {
        onWinCelebration(report);
      }
      return;
    }

    sb.lastReport = report;
    if (report.victory) {
      const firstWinToday = sb.wonDate !== sb.date;
      sb.wonDate = sb.date;
      if (!Array.isArray(sb.weekWinDates)) sb.weekWinDates = [];
      if (!sb.weekWinDates.includes(sb.date)) sb.weekWinDates.push(sb.date);
      if (firstWinToday) {
        sb.totalWins = (sb.totalWins || 0) + 1;
        const yest = getTodayDateKey(new Date(Date.now() - 86400000));
        sb.streak = sb.lastWinDate === yest ? (sb.streak || 0) + 1 : 1;
        sb.lastWinDate = sb.date;
      }
    }
    const canClaimReward =
      report.victory &&
      (sb.rewardClaimedDate !== sb.date || isSandboxStreakRewardPending(state));
    if (onStateChanged) onStateChanged();
    renderSandboxView(container, state, callbacks);
    if (onShowBattleReport) {
      onShowBattleReport(report, { animate: true, canClaimReward });
    } else if (report.victory) {
      if (onWinCelebration) onWinCelebration(report);
      if (canClaimReward && onPromptClaimReward) onPromptClaimReward(sb, report);
    }
  });
}
