// Core Game Engine for 《百万雄兵》
// Handles state, save/load, gacha + 3-pity, 1,000,000 commander generation, XP/Level/Chests, Market, Trophies & Share Codes.

import {
  TOTAL_POOL,
  BASE_START_PACKS,
  LEVEL_CELLS,
  LEVEL_CHARGE,
  BASIC_COOLDOWN_MS,
  SHELF_INTERVAL_MS,
  GIFT_DAILY_LIMIT,
  SAVE_KEY,
  RARITIES,
  RARITY_INDEX,
  TIER_SCORE_BOUNDS,
  STATS,
  ERAS,
  REGIONS,
  BRANCHES,
  CHEST_ODDS,
  getLevelWeights,
  getPackWeights,
  weightsToProbs,
} from './config.js?v=87';
import {
  HISTORICAL_GENERALS,
  HISTORICAL_BY_ID,
  HISTORICAL_BY_RARITY,
  PROCEDURAL_POOLS,
  PROCEDURAL_QUOTES,
  TROOP_SCALES_BY_RARITY,
  TALENTS_BY_RARITY,
  TALENT_CATALOG,
} from './data-generals.js?v=87';
import { PACK_KINDS, SHELF_POOL_BY_TIER, SHELF_TIER_WEIGHTS, NORMAL_SHELF_WEIGHTS, LUCKY_SPAWN_CHANCE } from './data-packs.js?v=87';
import { TROPHY_TRACKS } from './data-trophies.js?v=87';
import { getGeneralFeatures, normEra, normBranch, ROLE_TO_STAT } from './data-features.js?v=87';

// Seeded PRNG (mulberry32) so any commander ID 1..1,000,000 can be generated deterministically
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted(items, rng = Math.random) {
  const total = items.reduce((s, x) => s + x.weight, 0);
  let r = rng() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

function pickIndexByWeights(weights, rng = Math.random) {
  const sum = weights.reduce((a, b) => a + b, 0);
  let r = rng() * sum;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return weights.length - 1;
}

export function formatSerial(id) {
  return String(id).padStart(6, '0');
}

export function computeCardScore(stats, _talents = []) {
  const c = stats.command ?? 60;
  const s = stats.strategy ?? 60;
  const l = stats.logistics ?? 60;
  const p = stats.prestige ?? 60;
  const f = stats.fortune ?? 60;
  const v = stats.valor ?? 60;
  return Math.max(1, Math.min(150, Math.round(c * 0.28 + s * 0.24 + l * 0.14 + p * 0.16 + f * 0.08 + v * 0.10)));
}

// Build a card from a curated historical general
export function buildHistoricalCard(hist, uidSeed = Date.now()) {
  const rng = mulberry32((hist.id * 9973) ^ (uidSeed & 0xffff));
  // Slight +/-1 natural variance while strictly preserving 150-point cap (only base=150 reaches 150)
  const stats = {};
  for (const s of STATS) {
    const base = hist.baseStats[s.key];
    if (base >= 150) {
      stats[s.key] = 150;
    } else {
      const jitter = Math.round((rng() - 0.5) * 2);
      stats[s.key] = Math.max(20, Math.min(149, base + jitter));
    }
  }
  let score = computeCardScore(stats, hist.talents);
  const [sLo, sHi] = TIER_SCORE_BOUNDS[hist.baseRarity] || [90, 119];
  // Ensure tiny ±1 jitter never crosses a strict tier boundary (e.g. SSR 135 or UR 134 or SR 120)
  if (score < sLo || score > sHi) {
    for (const s of STATS) stats[s.key] = hist.baseStats[s.key];
    score = Math.max(sLo, Math.min(sHi, computeCardScore(stats, hist.talents)));
  }
  return {
    uid: `h_${hist.id}_${uidSeed}_${Math.floor(rng() * 1e6)}`,
    id: hist.id,
    historical: true,
    name: hist.name,
    subName: hist.subName,
    era: hist.era,
    period: hist.period,
    region: hist.region,
    faction: hist.faction,
    branch: hist.branch,
    troopScale: hist.troopScale,
    battle: hist.battle,
    quote: hist.quote,
    rarity: hist.baseRarity,
    stats,
    score,
    talents: [...hist.talents],
    obtainedAt: Date.now(),
    favorite: false,
  };
}

// Build a procedural general from the remaining 1,000,000 pool (IDs 20001..1000000)
export function buildProceduralCard(rarityKey, filter = {}, forcedId = null) {
  const id = forcedId || (20001 + Math.floor(Math.random() * (TOTAL_POOL - 20000)));
  const rng = mulberry32(id * 2654435761);

  const eraObj = filter.era
    ? ERAS.find((e) => e.id === filter.era) || ERAS[0]
    : ERAS[Math.floor(rng() * ERAS.length)];
  const regionObj = filter.region
    ? REGIONS.find((r) => r.id === filter.region) || REGIONS[0]
    : REGIONS[Math.floor(rng() * REGIONS.length)];
  const branchObj = filter.branch
    ? BRANCHES.find((b) => b.id === filter.branch) || BRANCHES[0]
    : BRANCHES[Math.floor(rng() * BRANCHES.length)];

  const pool = PROCEDURAL_POOLS[regionObj.id] || PROCEDURAL_POOLS.china;
  const surname = pool.surnames[Math.floor(rng() * pool.surnames.length)];
  const given = pool.given[Math.floor(rng() * pool.given.length)];
  const name = (regionObj.id === 'china' || regionObj.id === 'eastasia')
    ? `${surname}${given}`
    : `${given}·${surname}`;

  const factions = pool.factions[eraObj.id] || pool.factions.medieval;
  const faction = factions[Math.floor(rng() * factions.length)];
  const period = pool.periods[eraObj.id] || eraObj.label;
  const battle = pool.battles[Math.floor(rng() * pool.battles.length)];
  const quote = PROCEDURAL_QUOTES[Math.floor(rng() * PROCEDURAL_QUOTES.length)];
  const scales = TROOP_SCALES_BY_RARITY[rarityKey] || TROOP_SCALES_BY_RARITY.N;
  const troopScale = scales[Math.floor(rng() * scales.length)];

  // Strict closed-interval 150-point scale:
  // N: 1-59 | R: 60-89 | SR: 90-119 | SSR: 120-134 | UR: 135-150
  const ranges = {
    N:   [22, 57],
    R:   [60, 88],
    SR:  [90, 118],
    SSR: [120, 133],
    UR:  [135, 149],
  };
  const [lo, hi] = ranges[rarityKey] || ranges.N;
  const tierStatCap = { N: 64, R: 94, SR: 124, SSR: 140, UR: 149 }[rarityKey] || 64;
  const [tierScoreMin, tierScoreCap] = TIER_SCORE_BOUNDS[rarityKey] || [1, 59];
  const stats = {};
  for (const s of STATS) {
    let val = Math.round(lo + rng() * (hi - lo));
    // Branch affinity bonus (150-point scale)
    if (branchObj.id === 'cavalry' && s.key === 'valor') val += 4;
    if (branchObj.id === 'strategist' && s.key === 'strategy') val += 5;
    if (branchObj.id === 'navy' && s.key === 'logistics') val += 4;
    if (branchObj.id === 'infantry' && s.key === 'command') val += 4;
    if (branchObj.id === 'siege' && s.key === 'logistics') val += 4;
    if (branchObj.id === 'combined' && s.key === 'command') val += 4;
    stats[s.key] = Math.max(lo, Math.min(tierStatCap, val));
  }

  // Honor filter.role affinity on procedural R/N cards so they lean toward the identity's stat
  if (filter.role && ROLE_TO_STAT[filter.role]) {
    const sk = ROLE_TO_STAT[filter.role].stat;
    stats[sk] = Math.min(tierStatCap, (stats[sk] || lo) + 4);
  }
  // Honor minStat filter if present (clamped to rarity's 150-point cap!)
  if (filter.minStat) {
    const target = Math.min(tierStatCap, filter.minStat.val + Math.floor(rng() * 6));
    stats[filter.minStat.key] = Math.max(stats[filter.minStat.key], target);
  }

  // Enforce strict closed-interval score bounds for every procedural card
  let rawScore = computeCardScore(stats);
  let guard = 0;
  while (rawScore > tierScoreCap && guard < 40) {
    const hiKey = STATS.reduce((best, s) => (stats[s.key] > stats[best] ? s.key : best), STATS[0].key);
    stats[hiKey] = Math.max(1, stats[hiKey] - 1);
    rawScore = computeCardScore(stats);
    guard++;
  }
  guard = 0;
  while (rawScore < tierScoreMin && guard < 40) {
    const loKey = STATS.reduce((best, s) => (stats[s.key] < stats[best] ? s.key : best), STATS[0].key);
    stats[loKey] = Math.min(tierStatCap, stats[loKey] + 1);
    rawScore = computeCardScore(stats);
    guard++;
  }

  // Pick 1–3 talents suited to rarity
  const talents = [];
  const pickUnique = (arr) => {
    for (let tries = 0; tries < 8; tries++) {
      const t = arr[Math.floor(rng() * arr.length)];
      if (!talents.includes(t)) {
        talents.push(t);
        return;
      }
    }
  };
  if (rarityKey === 'UR') {
    pickUnique(TALENTS_BY_RARITY.UR);
    pickUnique(TALENTS_BY_RARITY.SSR);
    pickUnique(TALENTS_BY_RARITY.SR);
  } else if (rarityKey === 'SSR') {
    pickUnique(TALENTS_BY_RARITY.SSR);
    pickUnique(TALENTS_BY_RARITY.SR);
    pickUnique(TALENTS_BY_RARITY.R);
  } else if (rarityKey === 'SR') {
    pickUnique(TALENTS_BY_RARITY.SR);
    pickUnique(TALENTS_BY_RARITY.R);
  } else if (rarityKey === 'R') {
    pickUnique(TALENTS_BY_RARITY.R);
    if (rng() < 0.35) pickUnique(TALENTS_BY_RARITY.SR);
  } else {
    if (rng() < 0.55) pickUnique(TALENTS_BY_RARITY.R);
  }

  const score = computeCardScore(stats, talents);
  return {
    uid: `p_${id}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
    id,
    historical: false,
    name,
    subName: `${period} · ${branchObj.label}`,
    era: eraObj.id,
    period,
    region: regionObj.id,
    faction,
    branch: branchObj.id,
    troopScale,
    battle,
    quote,
    rarity: rarityKey,
    stats,
    score,
    talents,
    obtainedAt: Date.now(),
    favorite: false,
  };
}

export function createInitialState() {
  const now = Date.now();
  return {
    version: 1,
    level: 1,
    xp: 0,
    xpTints: [],
    chests: 0,
    activePack: 'base',
    packs: { base: BASE_START_PACKS },
    cards: [],
    decks: [
      { id: 'deck_1', name: '我的百万雄兵', slots: [null, null, null, null, null] },
    ],
    pity: { rMiss: 0, srMiss: 0, urCount: 0 },
    market: {
      lastBasicClaimAt: 0,
      legendsClaimedMilestone: 0, // highest milestone level claimed (10, 20, 30...)
      shelfBucket: Math.floor(now / SHELF_INTERVAL_MS),
      shelfOffers: generateShelfOffers(Math.floor(now / SHELF_INTERVAL_MS)),
      claimedShelfIds: [],
    },
    trophies: {}, // trackId -> highest unlocked rung index (-1 or undefined = none)
    trophyRewardsClaimed: {}, // trackId -> highest manually claimed reward rung index (-1 = none)
    gifts: {
      date: todayKey(),
      count: 0,
      redeemedCodes: [],
    },
    settings: {
      sound: true,
    },
    stats: {
      packsOpened: 0,
      packKindsOpened: {},
      currentHotStreak: 0,
      bestHotStreak: 0,
      marketClaims: 0,
    },
  };
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// Deterministic daily Sandbox-linked pack ID (matches ui-sandbox.js v3 seed without circular import)
function getDailySandboxFeaturedPackId() {
  const now = new Date();
  const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const str = `baiwan_sandbox_v3_${dateKey}`;
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rng = mulberry32(h >>> 0);
  const statPackMap = { command: 'command', valor: 'valor', strategy: 'strategist', logistics: 'logistics', prestige: 'prestige', fortune: 'fortune' };
  const destinyStat = STATS[Math.floor(rng() * STATS.length)];
  const fortunePool = [
    'region:china', 'region:europe', 'region:med', 'region:steppe', 'region:eastasia', 'region:americas',
    'terrain:plains', 'terrain:mountain', 'terrain:fortress', 'terrain:water', 'terrain:frontier',
  ];
  const pick = fortunePool[Math.floor(rng() * fortunePool.length)];
  if (pick.startsWith('region:')) {
    const regKey = pick.slice(7);
    if (PACK_KINDS[regKey]) return regKey;
  }
  return statPackMap[destinyStat?.key] || 'command';
}

function pickWeightedNormalPack(rng, used) {
  const items = SHELF_POOL_BY_TIER.normal
    .filter((id) => !used.has(id))
    .map((id) => ({ id, weight: NORMAL_SHELF_WEIGHTS[id] || 10 }));
  const pool = items.length
    ? items
    : SHELF_POOL_BY_TIER.normal.map((id) => ({ id, weight: NORMAL_SHELF_WEIGHTS[id] || 10 }));
  return pickWeighted(pool, rng).id;
}

export function generateShelfOffers(bucket) {
  const rng = mulberry32(bucket * 48271 + 1337);
  const offers = [];
  const used = new Set();

  // Slot 0: Fixed daily Sandbox-linked themed pack
  const featuredId = getDailySandboxFeaturedPackId();
  used.add(featuredId);
  offers.push({
    slotId: `${bucket}_0`,
    packId: featuredId,
    tier: 'normal',
    sandboxFeatured: true,
  });

  // 0.1% rare chance per shelf refresh to spawn a Lucky Pack in one of slots 1..5
  const luckySlot = rng() < LUCKY_SPAWN_CHANCE ? 1 + Math.floor(rng() * 5) : -1;

  // Slots 1..5: Weighted by tier, with normal packs weighted by sqrt(poolSize)
  for (let i = 1; i < 6; i++) {
    if (i === luckySlot) {
      used.add('lucky');
      offers.push({
        slotId: `${bucket}_${i}`,
        packId: 'lucky',
        tier: 'lucky',
      });
      continue;
    }
    const tierObj = pickWeighted(SHELF_TIER_WEIGHTS, rng);
    let packId;
    if (tierObj.tier === 'normal') {
      packId = pickWeightedNormalPack(rng, used);
    } else {
      const candidates = SHELF_POOL_BY_TIER[tierObj.tier];
      packId = candidates[Math.floor(rng() * candidates.length)];
      for (let t = 0; t < 6 && used.has(packId); t++) {
        packId = candidates[Math.floor(rng() * candidates.length)];
      }
    }
    used.add(packId);
    offers.push({
      slotId: `${bucket}_${i}`,
      packId,
      tier: tierObj.tier,
    });
  }
  return offers;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw);
    const base = createInitialState();
    // Migrate legacy single `deck` + `deckName` into `decks` array (1..5 decks)
    let decks = Array.isArray(parsed.decks) && parsed.decks.length
      ? parsed.decks.slice(0, 5).map((d, i) => ({
          id: d.id || `deck_${i + 1}`,
          name: typeof d.name === 'string' && d.name.trim() ? d.name : `第${i + 1}军团`,
          slots: Array.isArray(d.slots) && d.slots.length === 5 ? d.slots : [null, null, null, null, null],
        }))
      : [
          {
            id: 'deck_1',
            name: typeof parsed.deckName === 'string' && parsed.deckName.trim() ? parsed.deckName : '我的百万雄兵',
            slots: Array.isArray(parsed.deck) && parsed.deck.length === 5 ? parsed.deck : [null, null, null, null, null],
          },
        ];

    const merged = {
      ...base,
      ...parsed,
      xpTints: Array.isArray(parsed.xpTints) ? parsed.xpTints.slice(0, LEVEL_CELLS) : [],
      decks,
      pity: { ...base.pity, ...(parsed.pity || {}) },
      market: { ...base.market, ...(parsed.market || {}) },
      gifts: { ...base.gifts, ...(parsed.gifts || {}) },
      settings: { ...base.settings, ...(parsed.settings || {}) },
      stats: { ...base.stats, ...(parsed.stats || {}) },
    };
    // Migrate removed legacy mega packs into superRare so players keep full value
    if (merged.packs && merged.packs.mega > 0) {
      merged.packs.superRare = (merged.packs.superRare || 0) + merged.packs.mega;
      delete merged.packs.mega;
    }
    // Remove deprecated pack IDs (ancient / historical) cleanly if present in older saves
    for (const pid of Object.keys(merged.packs || {})) {
      if (!PACK_KINDS[pid]) delete merged.packs[pid];
    }
    if (!PACK_KINDS[merged.activePack]) {
      const rem = getOwnedPackTypes(merged);
      merged.activePack = rem.length ? rem[0].id : 'base';
    }
    if (merged.market.shelfOffers?.some((o) => !PACK_KINDS[o.packId])) {
      merged.market.shelfOffers = generateShelfOffers(merged.market.shelfBucket || Math.floor(Date.now() / SHELF_INTERVAL_MS));
    }
    // Clamp xp to 0..9 in case an older save had xp >= 10
    if (merged.xp >= LEVEL_CELLS) {
      merged.xp = merged.xp % LEVEL_CELLS;
      merged.xpTints = Array(merged.xp).fill(0);
    }
    refreshShelfIfNeeded(merged);
    return merged;
  } catch {
    return createInitialState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Save failed:', e);
  }
}

export function refreshShelfIfNeeded(state) {
  const bucket = Math.floor(Date.now() / SHELF_INTERVAL_MS);
  if (state.market.shelfBucket !== bucket || !state.market.shelfOffers?.length) {
    state.market.shelfBucket = bucket;
    state.market.shelfOffers = generateShelfOffers(bucket);
    state.market.claimedShelfIds = [];
    return true;
  }
  return false;
}

export function addPacks(state, packId, qty = 1) {
  if (!PACK_KINDS[packId] || qty <= 0) return;
  state.packs[packId] = (state.packs[packId] || 0) + qty;
  if (!state.activePack || !(state.packs[state.activePack] > 0)) {
    state.activePack = packId;
  }
}

export function getTotalPackCount(state) {
  return Object.values(state.packs).reduce((s, n) => s + (n > 0 ? n : 0), 0);
}

export function getOwnedPackTypes(state) {
  return Object.entries(state.packs)
    .filter(([, count]) => count > 0)
    .map(([id, count]) => ({ id, count, def: PACK_KINDS[id] }))
    .filter((x) => x.def);
}

// Draw a single card of a specific rarityKey, updating pity counters & prioritizing unowned historical generals
function drawCardOfRarity(state, rarityKey, filter = {}) {
  const rIdx = RARITY_INDEX[rarityKey] ?? 0;

  // Update pity counters
  if (rIdx >= 1) state.pity.rMiss = 0;
  else state.pity.rMiss++;

  if (rIdx >= 2) state.pity.srMiss = 0;
  else state.pity.srMiss++;

  if (rIdx === 4) state.pity.urCount = 0;
  else state.pity.urCount++;

  // IRONCLAD RULE: SR, SSR, and UR MUST ALWAYS be verified real historical generals!
  // R and N use procedural 百万雄兵 commanders.
  const isHistoricalTier = rarityKey === 'UR' || rarityKey === 'SSR' || rarityKey === 'SR';
  if (isHistoricalTier || filter.historicalOnly) {
    const tierBucket = HISTORICAL_BY_RARITY[rarityKey] || HISTORICAL_GENERALS;
    const matchFilter = (g) => {
      if (filter.region && g.region !== filter.region) return false;
      if (filter.era && normEra(g.era) !== normEra(filter.era)) return false;
      if (filter.branch && normBranch(g.branch) !== normBranch(filter.branch)) return false;
      if (filter.role && getGeneralFeatures(g).role !== filter.role) return false;
      if (filter.minStat && (g.baseStats?.[filter.minStat.key] || 0) < filter.minStat.val) return false;
      return true;
    };

    let pool = tierBucket.filter(matchFilter);
    if (pool.length === 0 && filter.minStat) {
      // Relax minStat first while preserving region/era/branch
      pool = tierBucket.filter((g) => {
        if (filter.region && g.region !== filter.region) return false;
        if (filter.era && normEra(g.era) !== normEra(filter.era)) return false;
        if (filter.branch && normBranch(g.branch) !== normBranch(filter.branch)) return false;
        return true;
      });
    }
    if (pool.length === 0) {
      pool = tierBucket.length > 0 ? tierBucket : HISTORICAL_GENERALS;
    }

    // 100% prioritize uncollected historical generals until the filtered pool is exhausted!
    const ownedHistNames = new Set(state.cards.filter((c) => c.historical && c.name).map((c) => c.name));
    const ownedHistIds = new Set(state.cards.filter((c) => c.historical).map((c) => c.id));
    const unowned = pool.filter((g) => !ownedHistNames.has(g.name) && !ownedHistIds.has(g.id));
    const pickFrom = unowned.length > 0 ? unowned : pool;
    const chosen = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    return buildHistoricalCard(chosen, Date.now() + Math.floor(Math.random() * 99999));
  }

  return buildProceduralCard(rarityKey, filter);
}

// Roll a single card from a pack kind, applying pity & historical chance
function rollOneCard(state, packDef) {
  const baseWeights = getPackWeights(packDef, state.level);

  // Apply R pity & SR pity if pack can drop lower rarities
  const w = [...baseWeights];
  if (w[0] > 0) {
    const rBoost = Math.min(0.8, state.pity.rMiss * 0.2);
    w[1] *= 1 + rBoost * 2.5;
  }
  if (w[0] > 0 || w[1] > 0) {
    const srBoost = Math.min(0.5, state.pity.srMiss * 0.02);
    w[2] *= 1 + srBoost * 4;
  }

  let rIdx = pickIndexByWeights(w);
  // UR pity after 500 draws
  if (state.pity.urCount >= 500 && w[4] > 0) {
    rIdx = 4;
  }

  const rarityKey = RARITIES[rIdx].key;
  return drawCardOfRarity(state, rarityKey, packDef.filter || {});
}

// Exact 100bcards gainExp(tier) helper: [1, 2, 4, 8, 16] XP per tier, flat 10 cells/level with color tints
export function gainExp(state, tierIdx) {
  if (!Array.isArray(state.xpTints)) state.xpTints = [];
  const amt = LEVEL_CHARGE[tierIdx] || 0;
  let chestsGained = 0;
  const levelUp = () => {
    state.xp = 0;
    state.xpTints = [];
    state.level += 1;
    state.chests += 1;
    chestsGained += 1;
  };
  for (let n = amt; n > 0; n--) {
    if (state.xp >= LEVEL_CELLS) levelUp();
    state.xp += 1;
    state.xpTints.push(tierIdx);
  }
  if (state.xp >= LEVEL_CELLS) levelUp();
  return { xpAdded: amt, chestsGained };
}

// Merge duplicate historical generals into a single binder entry with copies counter (keeps best stats & preserves deck slots)
export function dedupeAndMergeCards(state) {
  if (!state || !Array.isArray(state.cards) || state.cards.length <= 1) return false;
  const byName = new Map();
  const uidRemap = new Map();
  const kept = [];
  let changed = false;

  for (const card of state.cards) {
    if (!card) continue;
    if (!card.historical || !card.name) {
      kept.push(card);
      continue;
    }
    const existing = byName.get(card.name);
    if (!existing) {
      if (!card.copies || card.copies < 1) card.copies = 1;
      byName.set(card.name, card);
      kept.push(card);
    } else {
      changed = true;
      const addCopies = Math.max(1, Number(card.copies) || 1);
      existing.copies = Math.max(1, Number(existing.copies) || 1) + addCopies;
      existing.favorite = Boolean(existing.favorite || card.favorite);
      if ((card.score || 0) > (existing.score || 0) && card.stats) {
        existing.stats = { ...card.stats };
        existing.score = card.score;
      }
      if (card.obtainedAt && (!existing.obtainedAt || card.obtainedAt < existing.obtainedAt)) {
        existing.obtainedAt = card.obtainedAt;
      }
      if (card.uid && existing.uid && card.uid !== existing.uid) {
        uidRemap.set(card.uid, existing.uid);
      }
    }
  }

  if (changed) {
    state.cards = kept;
    if (uidRemap.size > 0 && Array.isArray(state.decks)) {
      for (const deck of state.decks) {
        if (!deck?.slots) continue;
        for (const roleKey of Object.keys(deck.slots)) {
          const oldUid = deck.slots[roleKey];
          if (oldUid && uidRemap.has(oldUid)) {
            deck.slots[roleKey] = uidRemap.get(oldUid);
          }
        }
      }
    }
  }
  return changed;
}

// Open N packs of packId; returns { cards, xpGained, leveledUp, chestsGained, newlyUnlockedTrophies }
export function openPacks(state, packId, qty = 1) {
  const packDef = PACK_KINDS[packId];
  const available = state.packs[packId] || 0;
  const count = Math.min(available, Math.max(1, qty));
  if (!packDef || count <= 0) return null;

  state.packs[packId] -= count;
  if (state.packs[packId] <= 0) {
    delete state.packs[packId];
    const remaining = getOwnedPackTypes(state);
    state.activePack = remaining.length > 0 ? remaining[0].id : 'base';
  }

  const prevNames = new Set(state.cards.filter((c) => c.historical && c.name).map((c) => c.name));
  const prevIds = new Set(state.cards.map((c) => c.id));
  const drawn = [];
  const prevLevel = state.level;
  let xpGained = 0;
  let chestsGained = 0;

  for (let p = 0; p < count; p++) {
    state.stats.packsOpened += 1;
    state.stats.packKindsOpened[packId] = (state.stats.packKindsOpened[packId] || 0) + 1;

    let packBestRarity = 0;
    const luckyOutcome = Array.isArray(packDef.luckyOutcomes)
      ? pickWeighted(packDef.luckyOutcomes)
      : null;
    const cardsInPack = luckyOutcome ? luckyOutcome.count : packDef.cards;
    for (let c = 0; c < cardsInPack; c++) {
      const card = luckyOutcome
        ? drawCardOfRarity(state, luckyOutcome.rarity, packDef.filter || {})
        : rollOneCard(state, packDef);
      const isNew = card.historical ? !prevNames.has(card.name) : !prevIds.has(card.id);
      if (card.historical && card.name) prevNames.add(card.name);
      prevIds.add(card.id);
      card._isNew = isNew;
      drawn.push(card);

      if (card.historical && card.name) {
        const existing = state.cards.find((x) => x.historical && x.name === card.name);
        if (existing) {
          existing.copies = Math.max(1, Number(existing.copies) || 1) + 1;
          if ((card.score || 0) > (existing.score || 0)) {
            existing.stats = { ...card.stats };
            existing.score = card.score;
          }
          card.copies = existing.copies;
        } else {
          card.copies = 1;
          state.cards.unshift(card);
        }
      } else {
        state.cards.unshift(card);
      }

      const rIdx = RARITY_INDEX[card.rarity] || 0;
      if (rIdx > packBestRarity) packBestRarity = rIdx;
      const g = gainExp(state, rIdx);
      xpGained += g.xpAdded;
      chestsGained += g.chestsGained;
    }

    if (packBestRarity >= 1) {
      state.stats.currentHotStreak = (state.stats.currentHotStreak || 0) + 1;
      state.stats.bestHotStreak = Math.max(state.stats.bestHotStreak || 0, state.stats.currentHotStreak);
    } else {
      state.stats.currentHotStreak = 0;
    }
  }

  const newlyUnlockedTrophies = state.level >= 300 ? checkAndAwardTrophies(state) : [];
  // Trophy milestone completions also grant tier XP once unlocked at Lv 300
  for (const tr of newlyUnlockedTrophies) {
    const g = gainExp(state, Math.min(4, tr.rung));
    xpGained += g.xpAdded;
    chestsGained += g.chestsGained;
  }
  saveState(state);

  return {
    cards: drawn,
    xpGained,
    leveledUp: state.level > prevLevel,
    prevLevel,
    newLevel: state.level,
    chestsGained,
    newlyUnlockedTrophies,
  };
}

export function openAllChests(state) {
  if (state.chests <= 0) return null;
  const count = state.chests;
  state.chests = 0;
  const countsByPack = {};
  let bestPackId = 'base';
  const tierRank = { base: 0, normal: 1, blue: 2, purple: 3, gold: 4, lucky: 5 };
  let bestTierRank = -1;

  for (let i = 0; i < count; i++) {
    let packId = 'base';
    let rollTier = 'base';
    if (Math.random() < LUCKY_SPAWN_CHANCE) {
      packId = 'lucky';
      rollTier = 'lucky';
    } else {
      const roll = pickWeighted(CHEST_ODDS);
      rollTier = roll.tier;
      if (roll.tier !== 'base') {
        if (roll.tier === 'normal') {
          packId = pickWeightedNormalPack(Math.random, new Set());
        } else {
          const pool = SHELF_POOL_BY_TIER[roll.tier] || ['base'];
          packId = pool[Math.floor(Math.random() * pool.length)];
        }
      }
    }
    addPacks(state, packId, 1);
    countsByPack[packId] = (countsByPack[packId] || 0) + 1;
    if ((tierRank[rollTier] || 0) > bestTierRank) {
      bestTierRank = tierRank[rollTier] || 0;
      bestPackId = packId;
    }
  }
  saveState(state);
  return {
    count,
    bestPackId,
    rewards: Object.entries(countsByPack).map(([packId, qty]) => ({
      packId,
      qty,
      packDef: PACK_KINDS[packId],
    })),
  };
}

export function checkAndAwardTrophies(state) {
  const unlocked = [];
  for (const track of TROPHY_TRACKS) {
    const val = track.metric(state);
    const prevRung = typeof state.trophies[track.id] === 'number' ? state.trophies[track.id] : -1;
    let highest = prevRung;
    for (let i = prevRung + 1; i < track.targets.length; i++) {
      if (val >= track.targets[i]) {
        highest = i;
        // Trophies are pure honor milestones (no free pack rewards)
        unlocked.push({
          track,
          rung: i,
          target: track.targets[i],
        });
      }
    }
    if (highest > prevRung) {
      state.trophies[track.id] = highest;
    }
  }
  return unlocked;
}

const LEGACY_PACK_REMAP = {
  mega: 'superRare',
  historical: 'superRare',
  gold: 'goldLegends',
  chinaRare: 'china',
  europeRare: 'europe',
  ancient: 'classical',
  cavalry: 'steppe',
  infantry: 'command',
  navy: 'med',
  siege: 'logistics',
};

export function resolveRewardPackId(packId) {
  if (packId && PACK_KINDS[packId]) return packId;
  const mapped = LEGACY_PACK_REMAP[packId];
  if (mapped && PACK_KINDS[mapped]) return mapped;
  return 'superRare';
}

export function getTrophyClaimStatus(state, track) {
  if (!state.trophyRewardsClaimed || typeof state.trophyRewardsClaimed !== 'object') {
    state.trophyRewardsClaimed = {};
  }
  const val = track.metric(state);
  let unlocked = typeof state.trophies?.[track.id] === 'number' ? state.trophies[track.id] : -1;
  for (let i = unlocked + 1; i < track.targets.length; i++) {
    if (val >= track.targets[i]) unlocked = i;
  }
  unlocked = Math.min(unlocked, track.targets.length - 1);
  const claimed = typeof state.trophyRewardsClaimed[track.id] === 'number'
    ? Math.min(state.trophyRewardsClaimed[track.id], unlocked)
    : -1;
  const pendingCount = Math.max(0, unlocked - claimed);
  const rawNextPackId = pendingCount > 0
    ? (track.rewards[claimed + 1] || 'rare')
    : (track.rewards[Math.min(unlocked + 1, track.rewards.length - 1)] || 'rare');
  const nextRewardPackId = resolveRewardPackId(rawNextPackId);
  return { val, unlocked, claimed, pendingCount, nextRewardPackId };
}

export function getTotalClaimableTrophies(state) {
  let total = 0;
  for (const track of TROPHY_TRACKS) {
    total += getTrophyClaimStatus(state, track).pendingCount;
  }
  return total;
}

export function claimTrophyReward(state, trackId) {
  const track = TROPHY_TRACKS.find((t) => t.id === trackId);
  if (!track) return null;
  if (!state.trophyRewardsClaimed || typeof state.trophyRewardsClaimed !== 'object') {
    state.trophyRewardsClaimed = {};
  }
  const status = getTrophyClaimStatus(state, track);
  if (status.pendingCount <= 0) return null;

  const packCounts = {};
  for (let i = status.claimed + 1; i <= status.unlocked; i++) {
    const packId = resolveRewardPackId(track.rewards[i] || track.rewards[track.rewards.length - 1] || 'rare');
    addPacks(state, packId, 1);
    packCounts[packId] = (packCounts[packId] || 0) + 1;
  }
  state.trophies[track.id] = status.unlocked;
  state.trophyRewardsClaimed[track.id] = status.unlocked;
  saveState(state);
  return { track, packCounts, totalPacks: status.pendingCount };
}

// One-time compensation for players who clicked claim on v50/v51 when 9 invalid pack IDs were silently dropped
const LEGACY_DROPPED_RUNGS = {
  packs_opened: [1, 2],
  collection_size: [2, 4],
  player_level: [1],
  historical_count: [0, 1],
  market_claims: [0, 2, 4],
  pack_taster: [1, 4],
  hot_streak: [3],
  favorites_count: [],
  formations_built: [],
  elite_legion_power: [2, 3],
  rarity_R: [1, 4],
  rarity_SR: [1, 3],
  rarity_SSR: [0],
  talents_collected: [2, 3],
  stat_master_command: [2, 3],
  stat_master_strategy: [2, 3],
  stat_master_logistics: [2, 3],
  stat_master_prestige: [2, 3],
  stat_master_fortune: [2, 3],
  stat_master_valor: [2, 3],
  all_regions: [1, 2],
  all_eras: [2],
  region_china: [1, 2, 3],
  region_europe: [1, 2, 3],
  region_med: [2, 3],
  region_steppe: [2, 3],
  region_eastasia: [2, 3],
  region_americas: [2, 3],
  era_ancient_classical: [0, 2, 3],
  era_medieval_earlymodern: [2, 3],
  era_modern: [2, 3],
  branch_cavalry: [0, 2, 3],
  branch_infantry: [0, 2, 3],
  branch_navy: [0, 2, 3],
  branch_strategist: [2, 3],
  branch_siege: [0, 2, 3],
  branch_combined: [2, 3],
};

export function compensateDroppedTrophyPacks(state) {
  if (!state || state.trophyBugCompensatedV52) return 0;
  const claimedMap = state.trophyRewardsClaimed;
  if (!claimedMap || typeof claimedMap !== 'object' || Object.keys(claimedMap).length === 0) {
    state.trophyBugCompensatedV52 = true;
    return 0;
  }
  let granted = 0;
  for (const track of TROPHY_TRACKS) {
    const cl = claimedMap[track.id];
    if (typeof cl !== 'number' || cl < 0) continue;
    const droppedIdxs = track.category === 'bonds'
      ? Array.from({ length: Math.max(0, track.targets.length - 1) }, (_, idx) => idx)
      : (LEGACY_DROPPED_RUNGS[track.id] || []);
    for (const idx of droppedIdxs) {
      if (idx <= cl && idx < track.rewards.length) {
        const pid = resolveRewardPackId(track.rewards[idx]);
        addPacks(state, pid, 1);
        granted += 1;
      }
    }
  }
  state.trophyBugCompensatedV52 = true;
  if (granted > 0) saveState(state);
  return granted;
}

export function claimAllTrophyRewards(state) {
  const packCounts = {};
  let totalPacks = 0;
  let trackCount = 0;
  for (const track of TROPHY_TRACKS) {
    const res = claimTrophyReward(state, track.id);
    if (res && res.totalPacks > 0) {
      trackCount += 1;
      totalPacks += res.totalPacks;
      for (const [pid, qty] of Object.entries(res.packCounts)) {
        packCounts[pid] = (packCounts[pid] || 0) + qty;
      }
    }
  }
  if (totalPacks > 0) saveState(state);
  return { packCounts, totalPacks, trackCount };
}

// Market helpers
export function getMarketAvailability(state) {
  refreshShelfIfNeeded(state);
  const now = Date.now();
  const basicRemainingMs = Math.max(0, BASIC_COOLDOWN_MS - (now - (state.market.lastBasicClaimAt || 0)));
  const basicReady = basicRemainingMs === 0;

  const claimedMilestone = state.market.legendsClaimedMilestone || 0;
  const nextLegendsMilestone = claimedMilestone + 10;
  const legendsPendingCount = Math.max(0, Math.floor((state.level - claimedMilestone) / 10));
  const legendsReady = legendsPendingCount > 0;

  const unclaimedShelf = state.market.shelfOffers.filter(
    (o) => !state.market.claimedShelfIds.includes(o.slotId)
  );

  const totalClaimable = (basicReady ? 1 : 0) + legendsPendingCount + unclaimedShelf.length;
  const shelfResetMs = SHELF_INTERVAL_MS - (now % SHELF_INTERVAL_MS);

  return {
    basicReady,
    basicRemainingMs,
    legendsReady,
    legendsPendingCount,
    nextLegendsMilestone,
    unclaimedShelf,
    totalClaimable,
    shelfResetMs,
  };
}

export function claimBasicSupply(state) {
  const avail = getMarketAvailability(state);
  if (!avail.basicReady) return false;
  state.market.lastBasicClaimAt = Date.now();
  addPacks(state, 'base', 3);
  state.stats.marketClaims += 1;
  checkAndAwardTrophies(state);
  saveState(state);
  return true;
}

export function claimLegendsMilestone(state) {
  const avail = getMarketAvailability(state);
  if (!avail.legendsReady) return false;
  state.market.legendsClaimedMilestone = avail.nextLegendsMilestone;
  addPacks(state, 'goldLegends', 1);
  state.stats.marketClaims += 1;
  checkAndAwardTrophies(state);
  saveState(state);
  return true;
}

export function claimShelfOffer(state, slotId) {
  refreshShelfIfNeeded(state);
  if (state.market.claimedShelfIds.includes(slotId)) return null;
  const offer = state.market.shelfOffers.find((o) => o.slotId === slotId);
  if (!offer) return null;
  state.market.claimedShelfIds.push(slotId);
  addPacks(state, offer.packId, 1);
  state.stats.marketClaims += 1;
  checkAndAwardTrophies(state);
  saveState(state);
  return offer;
}

export function claimAllMarket(state) {
  const claimed = [];
  const avail = getMarketAvailability(state);
  while (claimLegendsMilestone(state)) {
    claimed.push('goldLegends');
  }
  if (avail.basicReady && claimBasicSupply(state)) {
    claimed.push('base×3');
  }
  for (const offer of avail.unclaimedShelf) {
    if (claimShelfOffer(state, offer.slotId)) {
      claimed.push(offer.packId);
    }
  }
  return claimed;
}

// Share Code encoding & decoding (compact base64url JSON prefixed with BWXB-)
export function encodeShareCode(card) {
  const payload = card.historical
    ? { h: 1, id: card.id, r: card.rarity }
    : { h: 0, id: card.id, r: card.rarity, e: card.era, g: card.region, b: card.branch };
  const json = JSON.stringify(payload);
  const b64 = btoa(unescape(encodeURIComponent(json)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `BWXB-${b64}`;
}

export function redeemShareCode(state, rawCode) {
  const code = (rawCode || '').trim();
  if (!code.startsWith('BWXB-')) {
    return { ok: false, error: '无效的名将分享码格式（应以 BWXB- 开头）' };
  }
  const today = todayKey();
  if (state.gifts.date !== today) {
    state.gifts.date = today;
    state.gifts.count = 0;
  }
  if (state.gifts.count >= GIFT_DAILY_LIMIT) {
    return { ok: false, error: `今日已领取 ${GIFT_DAILY_LIMIT} 次赠礼，请明日再来！` };
  }
  if (state.gifts.redeemedCodes.includes(code)) {
    return { ok: false, error: '你已经领取过这张名将分享卡了' };
  }
  try {
    let b64 = code.slice(5).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const payload = JSON.parse(decodeURIComponent(escape(atob(b64))));
    let card;
    if (payload.h === 1 && HISTORICAL_BY_ID.has(payload.id)) {
      card = buildHistoricalCard(HISTORICAL_BY_ID.get(payload.id), Date.now());
    } else if (payload.id >= 1001 && payload.id <= TOTAL_POOL) {
      card = buildProceduralCard(payload.r || 'R', {
        era: payload.e,
        region: payload.g,
        branch: payload.b,
      }, payload.id);
    } else {
      return { ok: false, error: '分享码内的将领编号无效' };
    }
    card._isNew = card.historical
      ? !state.cards.some((c) => c.historical && c.name === card.name)
      : !state.cards.some((c) => c.id === card.id);
    if (card.historical && card.name) {
      const existing = state.cards.find((x) => x.historical && x.name === card.name);
      if (existing) {
        existing.copies = Math.max(1, Number(existing.copies) || 1) + 1;
        if ((card.score || 0) > (existing.score || 0)) {
          existing.stats = { ...card.stats };
          existing.score = card.score;
        }
        card.copies = existing.copies;
      } else {
        card.copies = 1;
        state.cards.unshift(card);
      }
    } else {
      state.cards.unshift(card);
    }
    state.gifts.count += 1;
    state.gifts.redeemedCodes.push(code);
    checkAndAwardTrophies(state);
    saveState(state);
    return { ok: true, card };
  } catch {
    return { ok: false, error: '无法解析该分享码，请检查是否复制完整' };
  }
}

export function exportCardsCSV(state) {
  const headers = ['编号', '姓名', '稀有度', '总评', '史实', '时代', '阵营', '兵种', '代表战役', '统帅', '谋略', '后勤', '威望', '天运', '武勇', '天赋'];
  const rows = state.cards.map((c) => [
    formatSerial(c.id),
    c.name,
    c.rarity,
    c.score,
    c.historical ? '是' : '否',
    c.period,
    c.faction,
    c.branch,
    c.battle,
    c.stats.command,
    c.stats.strategy,
    c.stats.logistics,
    c.stats.prestige,
    c.stats.fortune,
    c.stats.valor,
    (c.talents || []).join('/'),
  ]);
  return [headers, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
}
