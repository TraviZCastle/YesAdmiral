// Daily Tactical Wargame (沙盘演武) for 《百万雄兵》
// - 5 positions mapped 1-to-1 to the 5 identities (distinct names), granting random daily +1~3% to the paired stat (excluding prestige).
// - Daily 天命 (1 of 6 stats, +1~3%) & ONE Daily 机缘 (1 from 6 战区 + 5 地形, +1~3%), symmetrically applied to BOTH sides.
// - Mobile (<600px): compact Lingyan Pavilion (凌烟阁) .hof-tile layout; Desktop (>=600px): native .binder-card layout.
// - All active buffs displayed clearly alongside stat values & in card preview modal.

import { STATS } from './config.js?v=71';
import { HISTORICAL_GENERALS } from './data-generals.js?v=71';
import { addPacks, buildHistoricalCard, computeCardScore } from './engine.js?v=71';
import { getGeneralFeatures, getFeatureMeta } from './data-features.js?v=71';
import { createCompactCardElement } from './ui-card.js?v=71';
import { renderPortraitDataUrl } from './pixel-art.js';
import { getTodayDateKey } from './ui-wordle.js?v=71';

// 5 distinct battlefield slot names paired 1-to-1 with the 5 identities (excluding 威望)
export const SANDBOX_ROLES = [
  { key: 'command_tent',  label: '中军大帐', fitRole: 'marshal',       statKey: 'command',   statLabel: '统帅', roleLabel: '大军统帅' },
  { key: 'vanguard_camp', label: '前锋营',   fitRole: 'vanguard',      statKey: 'valor',     statLabel: '武勇', roleLabel: '陷阵虎将' },
  { key: 'counsel_hall',  label: '参赞幕府', fitRole: 'advisor',       statKey: 'strategy',  statLabel: '谋略', roleLabel: '帷幄军师' },
  { key: 'supply_bureau', label: '辎重督府', fitRole: 'quartermaster', statKey: 'logistics', statLabel: '后勤', roleLabel: '经略督帅' },
  { key: 'flank_corps',   label: '奇兵别部', fitRole: 'destined',      statKey: 'fortune',   statLabel: '天运', roleLabel: '天命奇才' },
];

export const SANDBOX_REWARD_PACK = 'goldLegends'; // 传奇名将金包 ×1

const REGION_IDS = ['china', 'europe', 'med', 'steppe', 'eastasia', 'americas'];
const TERRAIN_IDS = ['plains', 'mountain', 'fortress', 'water', 'frontier'];
const FORTUNE_POOL = [
  ...REGION_IDS.map((key) => ({ dim: 'region', dimLabel: '战区', key, id: `region:${key}` })),
  ...TERRAIN_IDS.map((key) => ({ dim: 'terrain', dimLabel: '地形', key, id: `terrain:${key}` })),
];
const ENEMY_ELITE_BONUS = 0;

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

function makeEnemyCardObject(hist, dateKey, slotIdx) {
  const seed = fnv1a(`enemy_${dateKey}_${hist.id}_${slotIdx}`);
  const card = buildHistoricalCard(hist, seed);
  if (hist.baseStats) {
    card.stats = { ...hist.baseStats };
    card.score = computeCardScore(card.stats, card.talents);
  }
  card.rarity = getRarity(hist);
  card.favorite = false;
  card.copies = 1;
  return card;
}

function rollBuffPct(rng) {
  return 1 + Math.floor(rng() * 3); // 1% ~ 3%
}

function computeTop10MeanScore(state) {
  const scores = (state?.cards || [])
    .filter(Boolean)
    .map((c) => (typeof c.score === 'number' ? c.score : computeCardScore(getStatsObj(c))))
    .sort((a, b) => b - a);
  const top = scores.slice(0, 10);
  if (!top.length) return 100;
  return top.reduce((sum, v) => sum + v, 0) / top.length;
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

  // Daily random buff percentages (1% ~ 3% each, locked per day)
  const buffRng = seededRng(fnv1a(`baiwan_sandbox_buffs_v4_${dateKey}`));
  const rolePct = rollBuffPct(buffRng);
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

  const byName = new Map(HISTORICAL_GENERALS.map((g) => [g.name, g]));
  const savedNames = Array.isArray(sb?.enemyNames) && sb.enemyNames.length === 5 ? sb.enemyNames : null;
  const savedGenerals = savedNames ? savedNames.map((n) => byName.get(n)).filter(Boolean) : [];
  let chosenGenerals = null;

  if (savedGenerals.length === 5) {
    chosenGenerals = savedGenerals;
  } else {
    const targetMean = computeTop10MeanScore(state);
    const scoredAll = HISTORICAL_GENERALS.map((g) => ({ g, sc: computeCardScore(g.baseStats || {}) }));
    let radius = 2;
    let pool = scoredAll.filter((x) => Math.abs(x.sc - targetMean) <= radius);
    while (pool.length < 5 && radius <= 24) {
      radius += 1;
      pool = scoredAll.filter((x) => Math.abs(x.sc - targetMean) <= radius);
    }
    if (pool.length < 5) {
      pool = [...scoredAll]
        .sort((a, b) => Math.abs(a.sc - targetMean) - Math.abs(b.sc - targetMean))
        .slice(0, Math.min(15, scoredAll.length));
    }

    const enemyRng = seededRng(fnv1a(`baiwan_sandbox_enemy_v4_${dateKey}_${playerSeed}`));
    const used = new Set();
    chosenGenerals = SANDBOX_ROLES.map((role, idx) => {
      const cands = pool.filter((x) => !used.has(x.g.name));
      const ranked = cands
        .map(({ g }) => {
          const f = getGeneralFeatures(g);
          const st = getStatsObj(g);
          let w = (st[role.statKey] || 90) * 0.45 + (f.role === role.fitRole ? 10 : 0) + enemyRng() * 40;
          return { g, w };
        })
        .sort((a, b) => b.w - a.w);
      const topSlice = ranked.slice(0, Math.min(6, ranked.length));
      const chosen = topSlice[Math.floor(enemyRng() * topSlice.length)]?.g || HISTORICAL_GENERALS[idx];
      used.add(chosen.name);
      return chosen;
    });

    // Only persist when full extended roster is loaded (avoid locking/overwriting enemies during initial boot)
    const canPersist = HISTORICAL_GENERALS.length >= 500;
    if (sb && canPersist) {
      sb.enemyNames = chosenGenerals.map((g) => g.name);
      sb.lastReport = null;
      stateChanged = true;
    }
  }

  const enemySlots = SANDBOX_ROLES.map((role, idx) => {
    const chosen = chosenGenerals[idx];
    return {
      slotIdx: idx,
      role,
      card: makeEnemyCardObject(chosen, dateKey, idx),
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
    enemySlots,
    stateChanged,
  };
}

export function ensureSandboxState(state) {
  const today = getTodayDateKey();
  if (!state.sandbox || typeof state.sandbox !== 'object') {
    state.sandbox = {
      date: today,
      slots: [null, null, null, null, null],
      wonDate: null,
      rewardClaimedDate: null,
      totalWins: 0,
      streak: 0,
      lastWinDate: null,
      lastReport: null,
    };
  }
  if (!Array.isArray(state.sandbox.slots) || state.sandbox.slots.length !== 5) {
    state.sandbox.slots = [null, null, null, null, null];
  }
  if (state.sandbox.date !== today) {
    state.sandbox.date = today;
    state.sandbox.lastReport = null;
    state.sandbox.enemyNames = null;
  }
  return state.sandbox;
}

export function claimSandboxDailyReward(state) {
  const sb = ensureSandboxState(state);
  if (sb.wonDate !== sb.date || sb.rewardClaimedDate === sb.date) return false;
  sb.rewardClaimedDate = sb.date;
  addPacks(state, SANDBOX_REWARD_PACK, 1);
  return true;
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

// Compute effective stats & list ALL active buffs for a unit on a slot (symmetrical for both sides!)
export function getUnitBuffSummary(card, slotIdx, challenge) {
  const role = SANDBOX_ROLES[slotIdx];
  const f = getGeneralFeatures(card);
  const raw = getStatsObj(card);
  const eff = { ...raw };
  const buffs = []; // { cls, short, full }

  const rolePct = challenge.rolePct ?? 2;
  const destinyPct = challenge.destinyPct ?? 2;
  const fortunePct = challenge.fortunePct ?? 2;

  // 1. Slot <-> Identity fit: +1~3% to the paired stat
  const roleMatch = f.role === role.fitRole;
  if (roleMatch) {
    eff[role.statKey] = (eff[role.statKey] || 80) * (1 + rolePct / 100);
    buffs.push({
      cls: 'good',
      short: `司职·${role.statLabel}+${rolePct}%`,
      full: `司职契合（${role.roleLabel}）：${role.statLabel} +${rolePct}%`,
    });
  }

  // 2. Daily 天命: +1~3% to the designated stat (applies to both sides)
  const dStat = challenge.destinyStat;
  eff[dStat.key] = (eff[dStat.key] || 80) * (1 + destinyPct / 100);
  buffs.push({
    cls: 'gold',
    short: `${dStat.label}+${destinyPct}%`,
    full: `今日天命：${dStat.label} +${destinyPct}%`,
  });

  // 3. Single Daily 机缘 (战区 OR 地形, +1~3% total efficiency)
  const fort = challenge.fortune;
  let envMult = 1.0;
  const fortuneHit = f[fort.dim] === fort.key;
  if (fortuneHit) {
    envMult += fortunePct / 100;
    buffs.push({
      cls: 'hit',
      short: `机缘·${fort.short}+${fortunePct}%`,
      full: `今日机缘（${fort.dimLabel}·${fort.label}）：全效能 +${fortunePct}%`,
    });
  }

  // Compute buffed display stat for the slot's governing stat
  const slotRaw = raw[role.statKey] || 0;
  const slotPct = (roleMatch ? rolePct : 0) + (dStat.key === role.statKey ? destinyPct : 0);
  const slotEff = Math.round(slotRaw * (1 + slotPct / 100));

  return { eff, envMult, f, buffs, roleMatch, fortuneHit, slotRaw, slotEff, slotPct };
}

function computeTeamSynergy(cards) {
  const counts = {};
  for (const c of cards) {
    const f = getGeneralFeatures(c);
    for (const dim of ['region', 'era', 'branch']) {
      const id = `${dim}:${f[dim]}`;
      counts[id] = (counts[id] || 0) + 1;
    }
  }
  let bonus = 0;
  for (const cnt of Object.values(counts)) {
    if (cnt >= 3) bonus += 0.03;
    else if (cnt === 2) bonus += 0.015;
  }
  return Math.min(0.06, bonus);
}

export function simulateSandboxBattle(playerCards, challenge) {
  const enemyCards = challenge.enemySlots.map((s) => s.card);
  const dKey = challenge.destinyStat.key;
  const activeTerrain = challenge.fortune.dim === 'terrain' ? challenge.fortune.key : null;
  const rounds = [];
  let myWins = 0;
  let enemyWins = 0;

  const mySynergy = computeTeamSynergy(playerCards);
  const enSynergy = computeTeamSynergy(enemyCards);

  const duelOrder = [
    { slotIdx: 2, title: '第一合 · 参赞幕府', statKey: 'strategy',  subKey: 'fortune' },
    { slotIdx: 1, title: '第二合 · 前锋营',   statKey: 'valor',     subKey: 'command' },
    { slotIdx: 3, title: '第三合 · 辎重督府', statKey: 'logistics', subKey: 'command' },
    { slotIdx: 4, title: '第四合 · 奇兵别部', statKey: 'fortune',   subKey: 'strategy' },
    { slotIdx: 0, title: '第五合 · 中军大帐', statKey: 'command',   subKey: 'prestige', isFinal: true },
  ];

  for (const cfg of duelOrder) {
    const pCard = playerCards[cfg.slotIdx];
    const eCard = enemyCards[cfg.slotIdx];
    const pInfo = getUnitBuffSummary(pCard, cfg.slotIdx, challenge);
    const eInfo = getUnitBuffSummary(eCard, cfg.slotIdx, challenge);

    const [pBrD, eBrD] = getBranchCounterDelta(pInfo.f.branch, eInfo.f.branch, activeTerrain);

    const calcBase = (eff) => {
      if (cfg.isFinal) {
        return eff[cfg.statKey] * 0.45 + eff[cfg.subKey] * 0.25 + eff[dKey] * 0.30;
      }
      return eff[cfg.statKey] * 0.62 + eff[cfg.subKey] * 0.20 + eff[dKey] * 0.18;
    };

    let pMult = pInfo.envMult + pBrD + mySynergy * 0.5;
    let eMult = eInfo.envMult + eBrD + enSynergy * 0.5 + ENEMY_ELITE_BONUS;

    const myTags = pInfo.buffs.map((b) => b.short);
    const enemyTags = eInfo.buffs.map((b) => b.short);
    if (pBrD > 0) myTags.push(`兵种克制+${Math.round(pBrD * 100)}%`);
    if (eBrD > 0) enemyTags.push(`兵种克制+${Math.round(eBrD * 100)}%`);

    if (cfg.isFinal) {
      if (myWins > 0) {
        pMult += myWins * 0.03;
        myTags.push(`势能+${myWins * 3}%`);
      }
      if (enemyWins > 0) {
        eMult += enemyWins * 0.03;
        enemyTags.push(`势能+${enemyWins * 3}%`);
      }
    }

    const myVal = Number((calcBase(pInfo.eff) * pMult).toFixed(1));
    const enemyVal = Number((calcBase(eInfo.eff) * eMult).toFixed(1));
    const win = myVal > enemyVal;
    if (win) myWins++;
    else enemyWins++;

    rounds.push({
      title: cfg.title,
      subtitle: `${pCard.name} vs ${eCard.name}`,
      myVal,
      enemyVal,
      win,
      myTags,
      enemyTags,
    });
  }

  return { victory: myWins >= 3, myWins, enemyWins, rounds };
}

export function buildSmartCounterSlots(allCards, challenge) {
  if (!allCards || allCards.length < 5) return [null, null, null, null, null];
  const used = new Set();
  const result = [null, null, null, null, null];
  const activeTerrain = challenge.fortune.dim === 'terrain' ? challenge.fortune.key : null;

  for (const slotIdx of [0, 2, 1, 3, 4]) {
    const role = SANDBOX_ROLES[slotIdx];
    const enemy = challenge.enemySlots[slotIdx].card;
    const ef = getGeneralFeatures(enemy);
    const cands = allCards.filter((c) => !used.has(c.uid));
    cands.sort((a, b) => {
      const scoreOf = (c) => {
        const info = getUnitBuffSummary(c, slotIdx, challenge);
        const [brD] = getBranchCounterDelta(info.f.branch, ef.branch, activeTerrain);
        return (info.eff[role.statKey] * 0.65 + info.eff[challenge.destinyStat.key] * 0.35) * (info.envMult + brD);
      };
      return scoreOf(b) - scoreOf(a);
    });
    if (cands[0]) {
      result[slotIdx] = cands[0].uid;
      used.add(cands[0].uid);
    }
  }
  return result;
}

// Build a compact Lingyan Pavilion (凌烟阁) style tile for mobile viewports
function buildHofTileElement({ card, role, slotIdx, challenge, onClick, isEnemy }) {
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
          <span class="sb-ft-mini">${role.roleLabel} · ${role.statLabel}+${challenge.rolePct ?? 2}%</span>
        </div>
      </button>
    `;
    tile.querySelector('button').addEventListener('click', onClick);
    return tile;
  }

  const info = getUnitBuffSummary(card, slotIdx, challenge);
  const pUrl = renderPortraitDataUrl(card);
  const brLabel = getFeatureMeta(`branch:${info.f.branch}`)?.label || '';
  const statDisplay = info.slotPct > 0
    ? `${info.slotRaw}<span class="sb-stat-plus">+${info.slotPct}%</span>`
    : `${info.slotRaw}`;

  tile.innerHTML = `
    <div class="hof-tile-head">
      <span class="hof-stat-tag">${role.label} · ${role.statLabel}</span>
      <span class="hof-stat-val ${info.slotRaw >= 150 ? 'is-max' : ''}">${statDisplay}</span>
    </div>
    <button type="button" class="hof-top1-btn sb-hof-btn" title="${esc(card.name)}">
      <img class="hof-avatar" src="${pUrl}" alt="${esc(card.name)}" />
      <div class="hof-top1-info">
        <div class="hof-top1-name">${esc(trunc(card.name, 6))}</div>
        <div class="hof-top1-sub"><span class="hof-rar-pill rar-${card.rarity}">${card.rarity}</span> 总${card.score} · ${brLabel}</div>
      </div>
    </button>
    <div class="sb-tile-buffs">
      ${info.buffs.map((b) => `<span class="sb-ft-mini ${b.cls}">${esc(b.short)}</span>`).join('')}
    </div>
  `;
  tile.querySelector('.sb-hof-btn').addEventListener('click', onClick);
  return tile;
}

function buildRoundRowHTML(r) {
  return `
    <div class="sb-rr-top">
      <span class="sb-rr-title">${r.title}</span>
      <span class="sb-rr-score ${r.win ? 'win' : 'lose'}">${r.myVal} : ${r.enemyVal} · ${r.win ? '胜' : '负'}</span>
    </div>
    <div class="sb-rr-sub">${esc(r.subtitle)}</div>
    <div class="sb-rr-sides">
      <div class="sb-rr-tags"><span class="sb-side-lbl">我方</span>${(r.myTags || []).map((t) => `<span class="sb-rtag">${esc(t)}</span>`).join('')}</div>
      <div class="sb-rr-tags"><span class="sb-side-lbl en">敌方</span>${(r.enemyTags || []).map((t) => `<span class="sb-rtag en">${esc(t)}</span>`).join('')}</div>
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

  wrap.innerHTML = `
    <div class="sb-bm-head" id="sb-bm-head">
      <div class="sb-bm-scoreboard">
        <span class="sb-bm-side">我方</span>
        <strong class="sb-bm-num" id="sb-bm-my">${animate ? 0 : report.myWins}</strong>
        <span class="sb-bm-colon">:</span>
        <strong class="sb-bm-num" id="sb-bm-en">${animate ? 0 : report.enemyWins}</strong>
        <span class="sb-bm-side en">敌方</span>
      </div>
      <div class="sb-bm-verdict" id="sb-bm-verdict">${animate ? '推演中…' : (report.victory ? '破阵大捷' : '惜败敌阵')}</div>
      <div class="sb-bm-sub" id="sb-bm-sub">${animate ? `共 ${rounds.length} 合逐一结算` : (report.victory ? '成功击溃今日守擂敌阵' : '可调整对位与将领后重新演武')}</div>
    </div>
    <div class="sb-bm-rounds sb-rounds-list" id="sb-bm-rounds"></div>
    <div class="sb-bm-foot" id="sb-bm-foot"></div>
  `;

  const headEl = wrap.querySelector('#sb-bm-head');
  const myEl = wrap.querySelector('#sb-bm-my');
  const enEl = wrap.querySelector('#sb-bm-en');
  const verdictEl = wrap.querySelector('#sb-bm-verdict');
  const subEl = wrap.querySelector('#sb-bm-sub');
  const listEl = wrap.querySelector('#sb-bm-rounds');
  const footEl = wrap.querySelector('#sb-bm-foot');

  const timers = [];
  let myCount = 0;
  let enCount = 0;
  let revealed = 0;
  let finished = false;
  let destroyed = false;

  const clearTimers = () => {
    while (timers.length) clearTimeout(timers.pop());
  };

  const popNum = (el) => {
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  };

  const appendRound = (r, isInstant) => {
    const row = document.createElement('div');
    row.className = `sb-round-row ${r.win ? 'win' : 'lose'}${isInstant ? '' : ' sb-round-enter'}`;
    row.innerHTML = buildRoundRowHTML(r);
    listEl.appendChild(row);
    if (r.win) {
      myCount++;
      myEl.textContent = String(myCount);
      if (!isInstant) popNum(myEl);
    } else {
      enCount++;
      enEl.textContent = String(enCount);
      if (!isInstant) popNum(enEl);
    }
    if (!isInstant) {
      row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  };

  const renderFinalFooter = () => {
    if (canClaimReward && report.victory) {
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
    headEl.classList.add(report.victory ? 'win' : 'lose');
    verdictEl.textContent = report.victory ? '破阵大捷' : '惜败敌阵';
    verdictEl.classList.add('done');
    subEl.textContent = report.victory ? '成功击溃今日守擂敌阵' : '可调整对位与将领后重新演武';
    myEl.textContent = String(report.myWins);
    enEl.textContent = String(report.enemyWins);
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

export function renderSandboxView(container, state, callbacks = {}) {
  if (!container) return;
  const {
    onPickSlot,
    onInspectEnemyCard,
    onInspectPlayerSlot,
    onStateChanged,
    onToast,
    onPromptClaimReward,
    onShowBattleReport,
    onWinCelebration,
  } = callbacks;

  const sb = ensureSandboxState(state);
  const challenge = getDailyChallenge(sb.date, state);
  if (challenge.stateChanged && onStateChanged) onStateChanged();
  const playerCards = sb.slots.map((uid) => (uid ? (state.cards || []).find((c) => c.uid === uid) || null : null));
  const check = validateSandboxLineup(playerCards);
  const wonToday = sb.wonDate === sb.date;
  const rewardPending = wonToday && sb.rewardClaimedDate !== sb.date;

  const lastReportBtnHtml = sb.lastReport
    ? `<button type="button" id="sb-btn-last-report" class="sb-last-report-btn ${sb.lastReport.victory ? 'win' : 'lose'}">
        <span>上次战报</span>
        <strong>${sb.lastReport.victory ? '破阵大捷' : '惜败敌阵'}（${sb.lastReport.myWins} : ${sb.lastReport.enemyWins}）</strong>
        <span class="sb-lr-arrow">查看 ▸</span>
      </button>`
    : '';

  container.innerHTML = `
    <div class="sb-shell">
      <section class="sb-banner-card">
        <div class="sb-banner-top">
          <h3 class="sb-banner-title">每日沙盘演武 · ${challenge.date}</h3>
          <span class="sb-status-pill ${wonToday ? 'done' : ''}">${wonToday ? '今日已破阵' : `连胜 ${sb.streak || 0}`}</span>
        </div>
        <div class="sb-env-strip sb-env-2">
          <div class="sb-env-box destiny">
            <span class="sb-env-lbl">今日天命（${challenge.destinyStat.label} +${challenge.destinyPct}%）</span>
            <strong class="sb-env-val">${challenge.destinyStat.label}</strong>
          </div>
          <div class="sb-env-box fortune">
            <span class="sb-env-lbl">今日机缘 · ${challenge.fortune.dimLabel}（+${challenge.fortunePct}%）</span>
            <strong class="sb-env-val">${challenge.fortune.label}</strong>
          </div>
        </div>
        ${
          rewardPending
            ? `<button type="button" id="sb-btn-claim-banner" class="pill-btn-primary sb-claim-banner-btn">领取今日首胜奖励：传奇名将金包 ×1</button>`
            : ''
        }
      </section>

      <section class="sb-section-card">
        <div class="sb-sec-head">
          <span class="sb-sec-title">今日守擂敌阵</span>
        </div>
        <div class="hof-grid sb-hof-grid" id="sb-enemy-hof"></div>
        <div class="sb-formation-grid sb-desktop-only" id="sb-enemy-grid"></div>
      </section>

      <section class="sb-section-card">
        <div class="sb-sec-head">
          <span class="sb-sec-title">我方列阵</span>
          <span class="sb-quota-pill ${check.valid ? 'ok' : ''}">${check.count} / 5</span>
        </div>
        <div class="hof-grid sb-hof-grid" id="sb-player-hof"></div>
        <div class="sb-formation-grid sb-desktop-only" id="sb-player-grid"></div>
        <div class="sb-actions-row">
          <button type="button" id="sb-btn-auto" class="pill-btn-white sb-act-btn">智能配阵</button>
          <button type="button" id="sb-btn-fight" class="pill-btn-primary sb-act-btn" ${check.valid ? '' : 'disabled'}>开始沙盘推演</button>
        </div>
        ${
          !check.valid
            ? `<div class="sb-hint-warn">${check.reason}</div>`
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
    const info = getUnitBuffSummary(es.card, es.slotIdx, challenge);
    const onInspect = () => { if (onInspectEnemyCard) onInspectEnemyCard(es.card, es.role, info); };

    if (enemyHof) {
      enemyHof.appendChild(buildHofTileElement({
        card: es.card, role: es.role, slotIdx: es.slotIdx, challenge, onClick: onInspect, isEnemy: true,
      }));
    }
    if (enemyGrid) {
      const slotWrap = document.createElement('div');
      slotWrap.className = 'sb-card-slot';
      slotWrap.innerHTML = `<div class="sb-pos-hdr"><span class="sb-pos-name">${es.role.label}</span><span class="sb-pos-fit">${es.role.statLabel} ${info.slotRaw}${info.slotPct ? ` +${info.slotPct}%` : ''}</span></div>`;
      const cardEl = createCompactCardElement(es.card, { onClick: onInspect });
      cardEl.classList.add('sb-compact-card');
      slotWrap.appendChild(cardEl);
      const bRow = document.createElement('div');
      bRow.className = 'sb-slot-badges';
      bRow.innerHTML = info.buffs.map((b) => `<span class="sb-ft-mini ${b.cls}">${esc(b.short)}</span>`).join('');
      slotWrap.appendChild(bRow);
      enemyGrid.appendChild(slotWrap);
    }
  }

  // Mount Player lineup (Mobile: Lingyan .hof-tile; Desktop: native .binder-card)
  const playerHof = container.querySelector('#sb-player-hof');
  const playerGrid = container.querySelector('#sb-player-grid');
  SANDBOX_ROLES.forEach((role, idx) => {
    const card = playerCards[idx];
    const info = card ? getUnitBuffSummary(card, idx, challenge) : null;
    const onTap = card
      ? () => { if (onInspectPlayerSlot) onInspectPlayerSlot(idx, card, challenge, info); }
      : () => { if (onPickSlot) onPickSlot(idx, challenge); };

    if (playerHof) {
      playerHof.appendChild(buildHofTileElement({
        card, role, slotIdx: idx, challenge, onClick: onTap, isEnemy: false,
      }));
    }
    if (playerGrid) {
      const slotWrap = document.createElement('div');
      slotWrap.className = 'sb-card-slot';
      slotWrap.innerHTML = `<div class="sb-pos-hdr"><span class="sb-pos-name">${role.label}</span><span class="sb-pos-fit">${card ? `${role.statLabel} ${info.slotRaw}${info.slotPct ? ` +${info.slotPct}%` : ''}` : role.roleLabel.slice(0, 2)}</span></div>`;
      if (!card) {
        const emptyBtn = document.createElement('button');
        emptyBtn.type = 'button';
        emptyBtn.className = 'binder-card sb-empty-card';
        emptyBtn.innerHTML = `<span class="sb-add-plus">＋</span><span class="sb-add-lbl">选择将领</span><span class="sb-add-sub">${role.roleLabel} · ${role.statLabel}+${challenge.rolePct ?? 2}%</span>`;
        emptyBtn.addEventListener('click', onTap);
        slotWrap.appendChild(emptyBtn);
      } else {
        const cardEl = createCompactCardElement(card, { onClick: onTap });
        cardEl.classList.add('sb-compact-card');
        slotWrap.appendChild(cardEl);
        const bRow = document.createElement('div');
        bRow.className = 'sb-slot-badges';
        bRow.innerHTML = info.buffs.map((b) => `<span class="sb-ft-mini ${b.cls}">${esc(b.short)}</span>`).join('');
        slotWrap.appendChild(bRow);
      }
      playerGrid.appendChild(slotWrap);
    }
  });

  container.querySelector('#sb-btn-claim-banner')?.addEventListener('click', () => {
    if (onPromptClaimReward) onPromptClaimReward(sb, sb.lastReport);
  });

  container.querySelector('#sb-btn-last-report')?.addEventListener('click', () => {
    if (sb.lastReport && onShowBattleReport) {
      onShowBattleReport(sb.lastReport, { animate: false, canClaimReward: rewardPending });
    }
  });

  container.querySelector('#sb-btn-auto')?.addEventListener('click', () => {
    if ((state.cards || []).length < 5) {
      if (onToast) onToast('图鉴中至少需要 5 位将领才能列阵演武');
      return;
    }
    sb.slots = buildSmartCounterSlots(state.cards, challenge);
    sb.lastReport = null;
    if (onStateChanged) onStateChanged();
    if (onToast) onToast('已按今日天命、机缘与司职契合生成推荐阵容', 'gold');
    renderSandboxView(container, state, callbacks);
  });

  container.querySelector('#sb-btn-fight')?.addEventListener('click', () => {
    const latestCards = sb.slots.map((uid) => (state.cards || []).find((c) => c.uid === uid) || null);
    const valid = validateSandboxLineup(latestCards);
    if (!valid.valid) {
      if (onToast) onToast(valid.reason);
      return;
    }
    const report = simulateSandboxBattle(latestCards, challenge);
    sb.lastReport = report;
    if (report.victory) {
      const firstWinToday = sb.wonDate !== sb.date;
      sb.wonDate = sb.date;
      if (firstWinToday) {
        sb.totalWins = (sb.totalWins || 0) + 1;
        const yest = getTodayDateKey(new Date(Date.now() - 86400000));
        sb.streak = sb.lastWinDate === yest ? (sb.streak || 0) + 1 : 1;
        sb.lastWinDate = sb.date;
      }
    }
    const canClaimReward = report.victory && sb.rewardClaimedDate !== sb.date;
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
