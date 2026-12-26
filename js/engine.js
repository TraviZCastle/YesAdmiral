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
  MEDAL_MAX_LEVEL,
  getCardMedalInfo,
  getPlayerMedalCapPct,
  getEffectiveCardScore,
  STATS,
  ERAS,
  REGIONS,
  BRANCHES,
  CHEST_ODDS,
  getLevelWeights,
  getPackWeights,
  weightsToProbs,
} from './config.js?v=113';
import {
  HISTORICAL_GENERALS,
  HISTORICAL_BY_ID,
  HISTORICAL_BY_NAME,
  HISTORICAL_BY_RARITY,
  PROCEDURAL_POOLS,
  PROCEDURAL_QUOTES,
  TROOP_SCALES_BY_RARITY,
  TALENTS_BY_RARITY,
  TALENT_CATALOG,
} from './data-generals.js?v=113';
import { PACK_KINDS, SHELF_POOL_BY_TIER, SHELF_TIER_WEIGHTS, SHELF_TIER_COOLDOWN_MS, NORMAL_SHELF_WEIGHTS, LUCKY_SPAWN_CHANCE } from './data-packs.js?v=113';
import { TROPHY_TRACKS } from './data-trophies.js?v=113';
import { getGeneralFeatures, normEra, normBranch, ROLE_TO_STAT } from './data-features.js?v=113';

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

function rollSingleShelfOffer(slotIndex, usedPackIds, { locked = false, rng = Math.random } = {}) {
  const now = Date.now();
  let tier;
  let packId;
  if (!usedPackIds.has('lucky') && rng() < LUCKY_SPAWN_CHANCE) {
    tier = 'lucky';
    packId = 'lucky';
  } else {
    const tierObj = pickWeighted(SHELF_TIER_WEIGHTS, rng);
    tier = tierObj.tier;
    if (tier === 'normal') {
      packId = pickWeightedNormalPack(rng, usedPackIds);
    } else {
      const candidates = SHELF_POOL_BY_TIER[tier] || ['rare'];
      packId = candidates[Math.floor(rng() * candidates.length)];
      if (usedPackIds.has(packId) && tier !== 'blue' && tier !== 'purple' && tier !== 'gold') {
        packId = pickWeightedNormalPack(rng, usedPackIds);
        tier = 'normal';
      }
    }
  }
  const cooldown = SHELF_TIER_COOLDOWN_MS[tier] || (5 * 60 * 1000);
  return {
    slotId: `s${slotIndex}_${now}_${Math.floor(rng() * 1e6)}`,
    slotIndex,
    packId,
    tier,
    unlockAt: locked ? now + cooldown : 0,
  };
}

export function generateShelfOffers(seedBucket = null) {
  const rng = seedBucket != null ? mulberry32(seedBucket * 48271 + 1337) : Math.random;
  const offers = [];
  const used = new Set();
  for (let i = 0; i < 6; i++) {
    const offer = rollSingleShelfOffer(i, used, { locked: false, rng });
    used.add(offer.packId);
    offers.push(offer);
  }
  return offers;
}

// Directly grant today's Sandbox featured themed pack (×1) straight to the player's inventory once per day
export function grantDailySandboxPackIfNeeded(state) {
  if (!state || !(state.level >= 2 || (state.stats?.packsOpened || 0) > 0)) return null;
  const now = new Date();
  const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (!state.market || typeof state.market !== 'object') state.market = createInitialState().market;
  if (state.market.dailySandboxPackDate === dateKey) return null;

  const packId = getDailySandboxFeaturedPackId();
  const packDef = PACK_KINDS[packId];
  if (!packDef) return null;
  state.market.dailySandboxPackDate = dateKey;
  addPacks(state, packId, 1);
  saveState(state);
  return { packId, packDef, dateKey };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw);
    const base = createInitialState();
    // Migrate legacy single `deck` + `deckName` into `decks` array (1..10 decks)
    let decks = Array.isArray(parsed.decks) && parsed.decks.length
      ? parsed.decks.slice(0, 10).map((d, i) => ({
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
  if (!state.market || typeof state.market !== 'object') {
    state.market = createInitialState().market;
  }
  const offers = Array.isArray(state.market.shelfOffers) ? state.market.shelfOffers : [];
  const legacyClaimed = new Set(Array.isArray(state.market.claimedShelfIds) ? state.market.claimedShelfIds : []);
  // Migrate from old global-bucket / sandboxFeatured shelf format to 6 independent per-slot timers
  const needsMigration =
    offers.length !== 6 ||
    offers.some((o) => !o || !PACK_KINDS[o.packId] || typeof o.unlockAt !== 'number' || o.sandboxFeatured);

  if (needsMigration) {
    const used = new Set();
    const next = [];
    for (let i = 0; i < 6; i++) {
      const prev = offers[i];
      if (prev && PACK_KINDS[prev.packId] && !prev.sandboxFeatured && !legacyClaimed.has(prev.slotId) && !used.has(prev.packId)) {
        used.add(prev.packId);
        next.push({
          slotId: prev.slotId || `s${i}_${Date.now()}_${i}`,
          slotIndex: i,
          packId: prev.packId,
          tier: prev.tier || PACK_KINDS[prev.packId].tier || 'normal',
          unlockAt: typeof prev.unlockAt === 'number' ? prev.unlockAt : 0,
        });
      } else {
        const rolled = rollSingleShelfOffer(i, used, { locked: false });
        used.add(rolled.packId);
        next.push(rolled);
      }
    }
    state.market.shelfOffers = next;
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

export function syncCardEffectiveScores(state) {
  if (!state || !Array.isArray(state.cards)) return false;
  const cap = getPlayerMedalCapPct(state);
  let changed = false;
  for (const c of state.cards) {
    if (!c) continue;
    const eff = getEffectiveCardScore(c, cap);
    if (c.effectiveScore !== eff) {
      c.effectiveScore = eff;
      changed = true;
    }
  }
  return changed;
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
  syncCardEffectiveScores(state);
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
          const prevCopies = Math.max(1, Number(existing.copies) || 1);
          const prevMedal = getCardMedalInfo(prevCopies);
          existing.copies = prevCopies + 1;
          const nextMedal = getCardMedalInfo(existing.copies);
          if ((card.score || 0) > (existing.score || 0)) {
            existing.stats = { ...card.stats };
            existing.score = card.score;
          }
          card.copies = existing.copies;
          card.medalPromoted = nextMedal.bonusPct > prevMedal.bonusPct || nextMedal.stars !== prevMedal.stars;
          card.medalBonusIncreased = nextMedal.bonusPct > prevMedal.bonusPct;
          card.medalLevelAfter = nextMedal.bonusPct;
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

  syncCardEffectiveScores(state);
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

// Market helpers (per-slot independent unlock cooldowns by pack rarity)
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
    (o) => now >= (o.unlockAt || 0)
  );
  const lockedMsList = state.market.shelfOffers
    .map((o) => Math.max(0, (o.unlockAt || 0) - now))
    .filter((ms) => ms > 0);
  const nextShelfUnlockMs = lockedMsList.length ? Math.min(...lockedMsList) : 0;

  const totalClaimable = (basicReady ? 1 : 0) + legendsPendingCount + unclaimedShelf.length;

  return {
    basicReady,
    basicRemainingMs,
    legendsReady,
    legendsPendingCount,
    nextLegendsMilestone,
    unclaimedShelf,
    totalClaimable,
    shelfResetMs: nextShelfUnlockMs,
    nextShelfUnlockMs,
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
  const now = Date.now();
  const idx = state.market.shelfOffers.findIndex((o) => o.slotId === slotId);
  if (idx < 0) return null;
  const offer = state.market.shelfOffers[idx];
  if (now < (offer.unlockAt || 0)) return null;

  addPacks(state, offer.packId, 1);
  state.stats.marketClaims += 1;
  checkAndAwardTrophies(state);

  // Immediately roll a brand-new replacement pack for this slot in a locked state with rarity-scaled unlock countdown!
  const otherPackIds = new Set(
    state.market.shelfOffers.filter((_, i) => i !== idx).map((o) => o.packId)
  );
  const nextOffer = rollSingleShelfOffer(idx, otherPackIds, { locked: true });
  state.market.shelfOffers[idx] = nextOffer;

  saveState(state);
  return { claimed: offer, nextOffer };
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
  const readyIds = avail.unclaimedShelf.map((o) => o.slotId);
  for (const sid of readyIds) {
    const res = claimShelfOffer(state, sid);
    if (res?.claimed) {
      claimed.push(res.claimed.packId);
    }
  }
  return claimed;
}

// ============================================================
// UNIFIED MILITARY CIPHER CODES (Crockford Base32, 4×4 groups)
// - Card Share Code : 4×4 (16 chars, 80 bits, type=1) -> XXXX-XXXX-XXXX-XXXX
// - Historical Deck : 4×4 (16 chars, 80 bits, type=2) -> XXXX-XXXX-XXXX-XXXX
// - Mixed R/N Deck  : 4×9 (36 chars, 180 bits, type=3) -> 9 groups of 4
// ============================================================
const CODE_ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_MAP = (() => {
  const m = Object.create(null);
  for (let i = 0; i < CODE_ALPHA.length; i++) m[CODE_ALPHA[i]] = i;
  m.I = 1; m.L = 1; m.O = 0;
  return m;
})();

const CODE_ERAS = ['classical', 'medieval', 'earlymodern', 'modern'];
const CODE_REGIONS = ['china', 'europe', 'med', 'eastasia', 'steppe', 'americas'];
const CODE_BRANCHES = ['infantry', 'cavalry', 'navy', 'siege', 'strategist', 'combined'];

function crc16BigInt(val, bitLen) {
  let crc = 0xffff;
  const bytes = Math.ceil(bitLen / 8);
  for (let i = bytes - 1; i >= 0; i--) {
    const b = Number((val >> BigInt(i * 8)) & 0xffn);
    crc ^= b << 8;
    for (let k = 0; k < 8; k++) {
      crc = (crc & 0x8000) ? (((crc << 1) ^ 0x1021) & 0xffff) : ((crc << 1) & 0xffff);
    }
  }
  return crc;
}

function buildCipherMask(crc16, payloadBits) {
  let s = ((crc16 ^ 0xa55a) * 2654435761) >>> 0;
  let mask = 0n;
  let bits = 0;
  while (bits < payloadBits) {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const chunk = BigInt(((t ^ (t >>> 14)) >>> 0) & 0xffff);
    const take = Math.min(16, payloadBits - bits);
    mask = (mask << BigInt(take)) | (chunk & ((1n << BigInt(take)) - 1n));
    bits += take;
  }
  return mask;
}

function encodeCipherBase32(payload, payloadBits) {
  const crc = crc16BigInt(payload, payloadBits);
  const masked = payload ^ buildCipherMask(crc, payloadBits);
  const full = (masked << 16n) | BigInt(crc);
  const totalChars = (payloadBits + 16) / 5;
  let raw = '';
  for (let i = totalChars - 1; i >= 0; i--) {
    const idx = Number((full >> BigInt(i * 5)) & 31n);
    raw += CODE_ALPHA[idx];
  }
  return raw.match(/.{1,4}/g).join('-');
}

function extractCipherCode(rawInput) {
  const up = String(rawInput || '').toUpperCase();
  const m40 = up.match(/(?:[0-9A-Z]{4}-){9}[0-9A-Z]{4}/);
  if (m40) return m40[0].replace(/-/g, '');
  const m36 = up.match(/(?:[0-9A-Z]{4}-){8}[0-9A-Z]{4}/);
  if (m36) return m36[0].replace(/-/g, '');
  const m20 = up.match(/(?:[0-9A-Z]{4}-){4}[0-9A-Z]{4}/);
  if (m20) return m20[0].replace(/-/g, '');
  const m16 = up.match(/(?:[0-9A-Z]{4}-){3}[0-9A-Z]{4}/);
  if (m16) return m16[0].replace(/-/g, '');
  const cleaned = up.replace(/[^0-9A-Z]/g, '');
  if ([16, 20, 36, 40].includes(cleaned.length)) return cleaned;
  return null;
}

function decodeCipherBase32(rawInput) {
  const cleaned = extractCipherCode(rawInput);
  if (!cleaned || ![16, 20, 36, 40].includes(cleaned.length)) return null;
  let full = 0n;
  for (let i = 0; i < cleaned.length; i++) {
    const v = CODE_MAP[cleaned[i]];
    if (v === undefined) return null;
    full = (full << 5n) | BigInt(v);
  }
  const totalBits = cleaned.length * 5;
  const payloadBits = totalBits - 16;
  const crc = Number(full & 0xffffn);
  const masked = full >> 16n;
  const payload = masked ^ buildCipherMask(crc, payloadBits);
  if (crc16BigInt(payload, payloadBits) !== crc) return null;
  const type = Number((payload >> BigInt(payloadBits - 4)) & 0xfn);
  return {
    type,
    payload,
    payloadBits,
    formatted: cleaned.match(/.{1,4}/g).join('-'),
  };
}

// Card Share Code: strict 4×4 uppercase alphanumeric (XXXX-XXXX-XXXX-XXXX)
export function encodeShareCode(card) {
  const isHist = card.historical ? 1n : 0n;
  const canonId = card.historical && card.name && HISTORICAL_BY_NAME.has(card.name)
    ? HISTORICAL_BY_NAME.get(card.name).id
    : (Number(card.id) || 1);
  const idBits = BigInt(canonId & 0xfffff);
  const rarIdx = BigInt(Math.max(0, Math.min(4, RARITY_INDEX[card.rarity] ?? 1)));
  const eraIdx = BigInt(Math.max(0, CODE_ERAS.indexOf(normEra(card.era))));
  const regIdx = BigInt(Math.max(0, CODE_REGIONS.indexOf(card.region || 'china')));
  const brIdx = BigInt(Math.max(0, CODE_BRANCHES.indexOf(normBranch(card.branch))));
  const salt = BigInt(((canonId * 2654435761) >>> 4) & 0xfffffff);

  const payload =
    (1n << 60n) |
    (isHist << 59n) |
    (idBits << 39n) |
    (rarIdx << 36n) |
    (eraIdx << 34n) |
    (regIdx << 31n) |
    (brIdx << 28n) |
    salt;
  return encodeCipherBase32(payload, 64);
}

// 5-bit medal copies packing (0..31) preserving exact 1..21 copies AND 6%~10% tiers!
// Respects host's active medalCapPct (capped at 5% -> max 20 copies until host unlocks 10x +6% generals)
function encodeMedalCopies5(card, medalCapPct = 10) {
  let c = Math.max(1, Math.floor(card?.copies || 1));
  if (medalCapPct <= 5 && c > 20) c = 20;
  if (c <= 21) return c - 1; // 0..20 -> exact 1..21 copies
  if (c <= 30) return 21;    // +6% (11~20星)
  if (c <= 40) return 22;    // +7% (21~30星)
  if (c <= 50) return 23;    // +8% (31~40星)
  if (c <= 60) return 24;    // +9% (41~50星)
  return 25;                 // +10% (51星+ 封顶)
}

function decodeMedalCopies5(code5) {
  const v = Number(code5) || 0;
  if (v <= 20) return v + 1;
  if (v === 21) return 21;
  if (v === 22) return 31;
  if (v === 23) return 41;
  if (v === 24) return 51;
  return 61;
}

// Deck Challenge Code: uppercase alphanumeric packing 5 generals + 5 exact medal ranks
// - 5 historical generals -> type 6 (4b type + 5*11b IDs + 5*5b medals = 84b payload + 16b CRC = 20 chars)
// - Mixed fallback -> type 5 (40 chars)
// - Backward compatible with legacy type 2 (16 chars), type 4 (20 chars), & type 3 (36 chars)
export function encodeDeckCode(cards, medalCapPct = 10) {
  const filled = (cards || []).filter(Boolean).slice(0, 5);
  if (filled.length < 5) return null;

  const resolved = filled.map((c) => {
    const hist = c.historical
      ? ((c.name && HISTORICAL_BY_NAME.get(c.name)) || HISTORICAL_BY_ID.get(Number(c.id)) || null)
      : null;
    const med5 = encodeMedalCopies5(c, medalCapPct);
    return { card: c, hist, med5 };
  });

  if (resolved.every((x) => x.hist && x.hist.id >= 1 && x.hist.id <= 2047)) {
    const ids = resolved.map((x) => BigInt(x.hist.id & 0x7ff));
    const meds = resolved.map((x) => BigInt(x.med5 & 0x1f));
    const payload =
      (6n << 80n) |
      (ids[0] << 69n) |
      (ids[1] << 58n) |
      (ids[2] << 47n) |
      (ids[3] << 36n) |
      (ids[4] << 25n) |
      (meds[0] << 20n) |
      (meds[1] << 15n) |
      (meds[2] << 10n) |
      (meds[3] << 5n) |
      meds[4];
    return encodeCipherBase32(payload, 84);
  }

  let payload = 5n;
  for (const { card, hist, med5 } of resolved) {
    const isHist = hist ? 1n : 0n;
    const idVal = BigInt((hist ? hist.id : (Number(card.id) || 20001)) & 0xfffff);
    const rarIdx = BigInt(Math.max(0, Math.min(4, RARITY_INDEX[card.rarity] ?? 1)));
    const eraIdx = BigInt(Math.max(0, CODE_ERAS.indexOf(normEra(card.era))));
    const regIdx = BigInt(Math.max(0, CODE_REGIONS.indexOf(card.region || 'china')));
    const brIdx = BigInt(Math.max(0, CODE_BRANCHES.indexOf(normBranch(card.branch))));
    const medBits = BigInt(Math.min(7, med5 > 0 ? Math.min(7, getCardMedalInfo(card).bonusPct) : 0));
    const slot35 =
      (isHist << 34n) |
      (idVal << 14n) |
      (rarIdx << 11n) |
      (eraIdx << 9n) |
      (regIdx << 6n) |
      (brIdx << 3n) |
      medBits;
    payload = (payload << 35n) | slot35;
  }
  payload = payload << 5n;
  return encodeCipherBase32(payload, 184);
}

export function decodeDeckCode(rawInput) {
  const dec = decodeCipherBase32(rawInput);
  if (!dec) {
    return { ok: false, error: '无效的阵营码，请检查是否输入完整' };
  }
  if (dec.type === 1) {
    return { ok: false, error: '这是单张名将分享码，请到「设置 → 兑换分享码」领取！' };
  }

  const cards = [];
  if (dec.type === 6 && dec.payloadBits === 84) {
    const idShifts = [69n, 58n, 47n, 36n, 25n];
    const medShifts = [20n, 15n, 10n, 5n, 0n];
    for (let i = 0; i < 5; i++) {
      const id = Number((dec.payload >> idShifts[i]) & 0x7ffn);
      const med5 = Number((dec.payload >> medShifts[i]) & 0x1fn);
      const hist = HISTORICAL_BY_ID.get(id);
      if (!hist) {
        return { ok: false, error: `阵营码中的第 ${i + 1} 位名将（#${id}）尚未就绪，请稍候片刻重试` };
      }
      const card = buildHistoricalCard(hist, id * 997 + i * 31);
      if (hist.baseStats) {
        card.stats = { ...hist.baseStats };
        card.score = computeCardScore(card.stats, card.talents);
      }
      card.rarity = hist.baseRarity || card.rarity;
      card.favorite = false;
      card.copies = decodeMedalCopies5(med5);
      cards.push(card);
    }
    return { ok: true, code: dec.formatted, cards };
  }

  if (dec.type === 4 && dec.payloadBits === 84) {
    const idShifts = [69n, 58n, 47n, 36n, 25n];
    const medShifts = [22n, 19n, 16n, 13n, 10n];
    for (let i = 0; i < 5; i++) {
      const id = Number((dec.payload >> idShifts[i]) & 0x7ffn);
      const medalLv = Math.min(MEDAL_MAX_LEVEL, Number((dec.payload >> medShifts[i]) & 0x7n));
      const hist = HISTORICAL_BY_ID.get(id);
      if (!hist) {
        return { ok: false, error: `阵营码中的第 ${i + 1} 位名将（#${id}）尚未就绪，请稍候片刻重试` };
      }
      const card = buildHistoricalCard(hist, id * 997 + i * 31);
      if (hist.baseStats) {
        card.stats = { ...hist.baseStats };
        card.score = computeCardScore(card.stats, card.talents);
      }
      card.rarity = hist.baseRarity || card.rarity;
      card.favorite = false;
      card.copies = 1 + medalLv;
      cards.push(card);
    }
    return { ok: true, code: dec.formatted, cards };
  }

  if (dec.type === 2 && dec.payloadBits === 64) {
    const shifts = [49n, 38n, 27n, 16n, 5n];
    for (let i = 0; i < 5; i++) {
      const id = Number((dec.payload >> shifts[i]) & 0x7ffn);
      const hist = HISTORICAL_BY_ID.get(id);
      if (!hist) {
        return { ok: false, error: `阵营码中的第 ${i + 1} 位名将（#${id}）尚未就绪，请稍候片刻重试` };
      }
      const card = buildHistoricalCard(hist, id * 997 + i * 31);
      if (hist.baseStats) {
        card.stats = { ...hist.baseStats };
        card.score = computeCardScore(card.stats, card.talents);
      }
      card.rarity = hist.baseRarity || card.rarity;
      card.favorite = false;
      card.copies = 1;
      cards.push(card);
    }
    return { ok: true, code: dec.formatted, cards };
  }

  if (dec.type === 5 && dec.payloadBits === 184) {
    const body = dec.payload >> 5n;
    for (let i = 0; i < 5; i++) {
      const shift = BigInt((4 - i) * 35);
      const slot = (body >> shift) & 0x7ffffffffn;
      const isHist = Number((slot >> 34n) & 1n);
      const id = Number((slot >> 14n) & 0xfffffn);
      const rarIdx = Number((slot >> 11n) & 7n);
      const eraIdx = Number((slot >> 9n) & 3n);
      const regIdx = Number((slot >> 6n) & 7n);
      const brIdx = Number((slot >> 3n) & 7n);
      const medalLv = Math.min(MEDAL_MAX_LEVEL, Number(slot & 7n));
      const rarKey = RARITIES[rarIdx]?.key || 'R';
      if (isHist && HISTORICAL_BY_ID.has(id)) {
        const hist = HISTORICAL_BY_ID.get(id);
        const card = buildHistoricalCard(hist, id * 997 + i * 31);
        if (hist.baseStats) {
          card.stats = { ...hist.baseStats };
          card.score = computeCardScore(card.stats, card.talents);
        }
        card.rarity = hist.baseRarity || card.rarity;
        card.favorite = false;
        card.copies = 1 + medalLv;
        cards.push(card);
      } else {
        const card = buildProceduralCard(
          rarKey,
          {
            era: CODE_ERAS[eraIdx] || 'classical',
            region: CODE_REGIONS[regIdx] || 'china',
            branch: CODE_BRANCHES[brIdx] || 'combined',
          },
          Math.max(20001, Math.min(TOTAL_POOL, id))
        );
        card.copies = 1 + medalLv;
        cards.push(card);
      }
    }
    return { ok: true, code: dec.formatted, cards };
  }

  if (dec.type === 3 && dec.payloadBits === 164) {
    for (let i = 0; i < 5; i++) {
      const shift = BigInt((4 - i) * 32);
      const slot = (dec.payload >> shift) & 0xffffffffn;
      const isHist = Number((slot >> 31n) & 1n);
      const id = Number((slot >> 11n) & 0xfffffn);
      const rarIdx = Number((slot >> 8n) & 7n);
      const eraIdx = Number((slot >> 6n) & 3n);
      const regIdx = Number((slot >> 3n) & 7n);
      const brIdx = Number(slot & 7n);
      const rarKey = RARITIES[rarIdx]?.key || 'R';
      if (isHist && HISTORICAL_BY_ID.has(id)) {
        const hist = HISTORICAL_BY_ID.get(id);
        const card = buildHistoricalCard(hist, id * 997 + i * 31);
        if (hist.baseStats) {
          card.stats = { ...hist.baseStats };
          card.score = computeCardScore(card.stats, card.talents);
        }
        card.rarity = hist.baseRarity || card.rarity;
        card.favorite = false;
        card.copies = 1;
        cards.push(card);
      } else {
        const card = buildProceduralCard(
          rarKey,
          {
            era: CODE_ERAS[eraIdx] || 'classical',
            region: CODE_REGIONS[regIdx] || 'china',
            branch: CODE_BRANCHES[brIdx] || 'combined',
          },
          Math.max(20001, Math.min(TOTAL_POOL, id))
        );
        cards.push(card);
      }
    }
    return { ok: true, code: dec.formatted, cards };
  }

  return { ok: false, error: '无法识别该阵营码类型，请确认复制完整' };
}

export function redeemShareCode(state, rawCode) {
  const input = (rawCode || '').trim();
  const today = todayKey();
  if (state.gifts.date !== today) {
    state.gifts.date = today;
    state.gifts.count = 0;
  }
  if (state.gifts.count >= GIFT_DAILY_LIMIT) {
    return { ok: false, error: `今日已领取 ${GIFT_DAILY_LIMIT} 次赠礼，请明日再来！` };
  }

  let canonicalCode = '';
  let payload = null;

  const dec = decodeCipherBase32(input);
  if (dec) {
    if (dec.type === 2 || dec.type === 3 || dec.type === 4 || dec.type === 5 || dec.type === 6) {
      return { ok: false, error: '这是五将阵营码，请前往「布阵 → 切磋琢磨」输入应战！' };
    }
    if (dec.type !== 1 || dec.payloadBits !== 64) {
      return { ok: false, error: '无效的名将分享码，请检查是否输入完整（如 XXXX-XXXX-XXXX-XXXX）' };
    }
    canonicalCode = dec.formatted;
    const h = Number((dec.payload >> 59n) & 1n);
    const id = Number((dec.payload >> 39n) & 0xfffffn);
    const rarIdx = Number((dec.payload >> 36n) & 7n);
    const eraIdx = Number((dec.payload >> 34n) & 3n);
    const regIdx = Number((dec.payload >> 31n) & 7n);
    const brIdx = Number((dec.payload >> 28n) & 7n);
    payload = {
      h,
      id,
      r: RARITIES[rarIdx]?.key || 'R',
      e: CODE_ERAS[eraIdx] || 'classical',
      g: CODE_REGIONS[regIdx] || 'china',
      b: CODE_BRANCHES[brIdx] || 'combined',
    };
  } else {
    // Backwards compatibility for legacy BWXB-... share codes
    const mLegacy = input.match(/BWXB-[A-Za-z0-9_-]+/);
    if (!mLegacy) {
      return { ok: false, error: '无效的名将分享码，请检查是否输入完整（如 XXXX-XXXX-XXXX-XXXX）' };
    }
    canonicalCode = mLegacy[0];
    try {
      let b64 = canonicalCode.slice(5).replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      payload = JSON.parse(decodeURIComponent(escape(atob(b64))));
    } catch {
      return { ok: false, error: '无法解析该分享码，请检查是否复制完整' };
    }
  }

  if (state.gifts.redeemedCodes.includes(canonicalCode)) {
    return { ok: false, error: '你已经领取过这张名将分享卡了' };
  }
  try {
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
    state.gifts.redeemedCodes.push(canonicalCode);
    if (state.gifts.redeemedCodes.length > 200) {
      state.gifts.redeemedCodes = state.gifts.redeemedCodes.slice(-200);
    }
    syncCardEffectiveScores(state);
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
