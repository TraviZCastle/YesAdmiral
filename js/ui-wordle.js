// Daily Historical General Wordle (每日点将 · Wordle) for 《百万雄兵》
// Strictly 1 puzzle per day, 6 attempts, drawn from the player's OWN historical general cards.
// Supports searchable dropdown selection; first daily win rewards 传奇名将金包 (goldLegends) ×1.
// Pure 5-Feature + 6-Stat deduction — NO representative battle or quote hints.

import { RARITY_INDEX } from './config.js?v=113';
import { computeCardScore, addPacks } from './engine.js?v=113';
import { HISTORICAL_NAME_ALIASES } from './data-generals.js?v=113';
import { getGeneralFeatures, getFeatureMeta, ROLE_TO_STAT } from './data-features.js?v=113';
import { createFullCardElement } from './ui-card.js?v=113';

export const WORDLE_MAX_ATTEMPTS = 6;
export const WORDLE_MIN_OWNED = 50; // SSR + UR 合计至少 50 位解锁
export const WORDLE_DAILY_CANDIDATES = 50; // 每日精选与谜底五维/总战力最相近的 50 位候选
export const WORDLE_REWARD_PACK = 'goldLegends'; // 传奇名将金包 ×1

const ERA_ORDER = { classical: 0, medieval: 1, earlymodern: 2, modern: 3 };
const STAT_ORDER = ['command', 'valor', 'strategy', 'logistics', 'prestige', 'fortune'];
const STAT_SHORT = {
  command: '统',
  valor: '武',
  strategy: '谋',
  logistics: '后',
  prestige: '威',
  fortune: '运',
};

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function getTodayDateKey(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayDateKey(now = new Date()) {
  return getTodayDateKey(new Date(now.getTime() - 86400000));
}

function fnv1aHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getOwnedHistoricalPool(state) {
  const byName = new Map();
  for (const c of state.cards || []) {
    if (!c || !c.historical || !c.name) continue;
    if (c.rarity !== 'SSR' && c.rarity !== 'UR') continue;
    const prev = byName.get(c.name);
    if (!prev || (c.score || 0) > (prev.score || 0)) {
      byName.set(c.name, c);
    }
  }
  return [...byName.values()].sort(
    (a, b) => (RARITY_INDEX[b.rarity] || 0) - (RARITY_INDEX[a.rarity] || 0) || (b.score || 0) - (a.score || 0) || a.name.localeCompare(b.name, 'zh-CN')
  );
}

function getStatsObj(card) {
  return card?.stats || card?.baseStats || {};
}

function getScore(card) {
  if (typeof card?.score === 'number') return card.score;
  return computeCardScore(getStatsObj(card));
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sortDisplayPool(list) {
  return [...list].sort(
    (a, b) => getScore(b) - getScore(a) || (RARITY_INDEX[b.rarity] || 0) - (RARITY_INDEX[a.rarity] || 0) || a.name.localeCompare(b.name, 'zh-CN')
  );
}

export function ensureWordleState(state) {
  const today = getTodayDateKey();
  if (!state.wordle || typeof state.wordle !== 'object') {
    state.wordle = {
      date: today,
      targetName: null,
      candidates: [],
      guesses: [],
      status: 'playing', // 'playing' | 'won' | 'lost'
      streak: 0,
      bestStreak: 0,
      totalWins: 0,
      totalPlayed: 0,
      lastWinDate: null,
      rewardClaimedDate: null,
    };
  }
  if (state.wordle.date !== today) {
    state.wordle.date = today;
    state.wordle.targetName = null;
    state.wordle.candidates = [];
    state.wordle.guesses = [];
    state.wordle.status = 'playing';
  }
  if (!Array.isArray(state.wordle.candidates)) state.wordle.candidates = [];
  if (!Array.isArray(state.wordle.guesses)) state.wordle.guesses = [];
  return state.wordle;
}

export function isWordlePendingToday(state) {
  const pool = getOwnedHistoricalPool(state);
  if (pool.length < WORDLE_MIN_OWNED) return false;
  const w = ensureWordleState(state);
  return w.status === 'playing';
}

function computeCandidateSimilarity(card, target, tf, tScore, rng) {
  const cf = getGeneralFeatures(card);
  let sim = 0;

  // 5-Feature similarity (era, region, branch, terrain, role)
  const eraDiff = Math.abs((ERA_ORDER[cf.era] ?? 0) - (ERA_ORDER[tf.era] ?? 0));
  if (eraDiff === 0) sim += 22;
  else if (eraDiff === 1) sim += 8;
  if (cf.region === tf.region) sim += 22;
  if (cf.branch === tf.branch) sim += 22;
  if (cf.terrain === tf.terrain) sim += 18;
  if (cf.role === tf.role) sim += 20;

  // Total power similarity (rarity is already tied to score bounds, so no redundant rarity weight)
  const scoreDiff = Math.abs(getScore(card) - tScore);
  sim += Math.max(0, 36 - scoreDiff * 3.2);

  // Gentle daily jitter so distractors vary & target is not trivially deducible as exact centroid
  sim += rng() * 14;
  return sim;
}

function resolveDailyPuzzle(state, pool) {
  const w = ensureWordleState(state);
  if (!pool.length) return { candidates: [], target: null, changed: false };

  const byName = new Map(pool.map((c) => [c.name, c]));
  const canon = (n) => (n ? (HISTORICAL_NAME_ALIASES[n] || n) : n);
  let migrated = false;

  // Migrate any old/renamed general names inside today's wordle state so renames never reset progress
  if (w.targetName) {
    const ct = canon(w.targetName);
    if (ct !== w.targetName) { w.targetName = ct; migrated = true; }
  }
  if (Array.isArray(w.candidates) && w.candidates.length) {
    const nextC = w.candidates.map(canon);
    if (nextC.some((v, i) => v !== w.candidates[i])) { w.candidates = [...new Set(nextC)]; migrated = true; }
  }
  if (Array.isArray(w.guesses) && w.guesses.length) {
    const nextG = w.guesses.map(canon);
    if (nextG.some((v, i) => v !== w.guesses[i])) { w.guesses = [...new Set(nextG)]; migrated = true; }
  }

  const limit = Math.min(WORDLE_DAILY_CANDIDATES, pool.length);
  const savedCands = (w.candidates || []).map((n) => byName.get(n)).filter(Boolean);
  const existingTarget = w.targetName ? byName.get(w.targetName) || null : null;

  // Reuse today's locked candidate list & target when both remain valid (upgrade old <50 playing list smoothly)
  const countOk = w.status !== 'playing' ? savedCands.length > 0 : savedCands.length >= limit;
  if (countOk && existingTarget && savedCands.some((c) => c.name === existingTarget.name)) {
    return { candidates: sortDisplayPool(savedCands), target: existingTarget, changed: migrated };
  }

  const sortedByName = [...pool].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  const poolSig = sortedByName.map((c) => c.name).join('|');

  // 1. Resolve today's target first (preserve existing valid target if already started today)
  let target = existingTarget;
  if (!target) {
    const tIdx = fnv1aHash(`baiwan_wordle_target50_v5_${w.date}_${poolSig}`) % sortedByName.length;
    target = sortedByName[tIdx];
  }

  // 2. Pin target + any prior guesses, then pick the most similar cards by 5-Feature & Total Power
  const pinned = [];
  const pinnedNames = new Set();
  const tryPin = (card) => {
    if (card && !pinnedNames.has(card.name)) {
      pinnedNames.add(card.name);
      pinned.push(card);
    }
  };
  tryPin(target);
  for (const gName of w.guesses) tryPin(byName.get(gName));

  const rng = mulberry32(fnv1aHash(`baiwan_wordle_sim50_v5_${w.date}_${target.name}_${sortedByName.length}`));
  const tf = getGeneralFeatures(target);
  const tScore = getScore(target);

  const rest = sortedByName
    .filter((c) => !pinnedNames.has(c.name))
    .map((c) => ({ c, sim: computeCandidateSimilarity(c, target, tf, tScore, rng) }))
    .sort((a, b) => b.sim - a.sim)
    .map((x) => x.c);

  const picked = [...pinned, ...rest.slice(0, Math.max(0, limit - pinned.length))];
  const candidates = sortDisplayPool(picked);

  w.candidates = candidates.map((c) => c.name);
  w.targetName = target.name;
  return { candidates, target, changed: true };
}

function compareGuess(guess, target) {
  const gf = getGeneralFeatures(guess);
  const tf = getGeneralFeatures(target);
  const gEraIdx = ERA_ORDER[gf.era] ?? 0;
  const tEraIdx = ERA_ORDER[tf.era] ?? 0;

  const gRar = guess.rarity || 'SR';
  const tRar = target.rarity || 'SR';
  const gRarIdx = RARITY_INDEX[gRar] ?? 2;
  const tRarIdx = RARITY_INDEX[tRar] ?? 2;

  const gScore = getScore(guess);
  const tScore = getScore(target);

  const gSt = getStatsObj(guess);
  const tSt = getStatsObj(target);

  const statsComp = STAT_ORDER.map((key) => {
    const gv = gSt[key] ?? 0;
    const tv = tSt[key] ?? 0;
    const diff = tv - gv;
    const cls = diff === 0 ? 'exact' : Math.abs(diff) <= 8 ? 'close' : 'miss';
    const arrow = diff === 0 ? '' : diff > 0 ? '↑' : '↓';
    return { key, short: STAT_SHORT[key], val: gv, cls, arrow };
  });

  return {
    isExact: guess.name === target.name,
    rarity: {
      val: gRar,
      cls: gRarIdx === tRarIdx ? 'exact' : 'close',
      arrow: gRarIdx === tRarIdx ? '' : tRarIdx > gRarIdx ? '↑' : '↓',
    },
    era: {
      val: getFeatureMeta(`era:${gf.era}`)?.label || gf.era,
      cls: gEraIdx === tEraIdx ? 'exact' : Math.abs(tEraIdx - gEraIdx) === 1 ? 'close' : 'miss',
      arrow: gEraIdx === tEraIdx ? '' : tEraIdx > gEraIdx ? '↑' : '↓',
    },
    region: {
      val: getFeatureMeta(`region:${gf.region}`)?.label || gf.region,
      cls: gf.region === tf.region ? 'exact' : 'miss',
    },
    branch: {
      val: getFeatureMeta(`branch:${gf.branch}`)?.label || gf.branch,
      cls: gf.branch === tf.branch ? 'exact' : 'miss',
    },
    terrain: {
      val: (getFeatureMeta(`terrain:${gf.terrain}`)?.label || gf.terrain).slice(0, 2),
      cls: gf.terrain === tf.terrain ? 'exact' : 'miss',
    },
    role: {
      val: (ROLE_TO_STAT[gf.role]?.roleLabel || gf.role).slice(0, 2),
      full: ROLE_TO_STAT[gf.role]?.roleLabel || gf.role,
      cls: gf.role === tf.role ? 'exact' : 'miss',
    },
    score: {
      val: gScore,
      cls: gScore === tScore ? 'exact' : Math.abs(tScore - gScore) <= 4 ? 'close' : 'miss',
      arrow: gScore === tScore ? '' : tScore > gScore ? '↑' : '↓',
    },
    stats: statsComp,
  };
}

function buildShareText(wState, target, pool) {
  const rows = wState.guesses
    .map((name) => {
      const g = pool.find((x) => x.name === name);
      if (!g) return '';
      const c = compareGuess(g, target);
      const idIcons = [c.era.cls, c.region.cls, c.branch.cls, c.terrain.cls, c.role.cls]
        .map((k) => (k === 'exact' ? '🟩' : k === 'close' ? '🟨' : '⬛'))
        .join('');
      const stIcons = c.stats
        .map((s) => (s.cls === 'exact' ? '🟩' : s.cls === 'close' ? '🟨' : '⬛'))
        .join('');
      return `${idIcons} ${stIcons}`;
    })
    .filter(Boolean);

  const attemptStr = wState.status === 'won' ? `${wState.guesses.length}/${WORDLE_MAX_ATTEMPTS}` : `X/${WORDLE_MAX_ATTEMPTS}`;
  return `《百万雄兵》每日点将 ${wState.date} (${attemptStr})\n${rows.join('\n')}`;
}

function formatMsToMidnight() {
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
  const sec = Math.max(0, Math.floor((tomorrow.getTime() - now.getTime()) / 1000));
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function createWordleModalContent(stateOrGetter, callbacks = {}) {
  const { onStateChanged, onInspectOwnedCard, onToast, onWinCelebration } = callbacks;
  const getState = typeof stateOrGetter === 'function' ? stateOrGetter : () => stateOrGetter;
  const wrap = document.createElement('div');
  wrap.className = 'wd-wrap';

  let countdownTimer = null;
  let dropdownOpen = false;
  let pendingPreviewCard = null;
  let searchQuery = '';
  const activeFilters = { era: '', region: '', branch: '', terrain: '', role: '' };

  const FILTER_DIMS = [
    { key: 'era',     label: '时代' },
    { key: 'region',  label: '战区' },
    { key: 'branch',  label: '兵种' },
    { key: 'terrain', label: '地形' },
    { key: 'role',    label: '身份' },
  ];

  const notifyChanged = (w) => {
    if (onStateChanged) onStateChanged(w);
  };

  const cleanup = () => {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  };

  function submitGuess(card, pool, target) {
    const state = getState();
    const w = ensureWordleState(state);
    if (w.status !== 'playing' || !target) return;
    if (w.guesses.includes(card.name)) {
      if (onToast) onToast('已经猜过这位名将了');
      return;
    }

    dropdownOpen = false;
    w.guesses.push(card.name);

    if (card.name === target.name) {
      w.status = 'won';
      w.totalPlayed = (w.totalPlayed || 0) + 1;
      w.totalWins = (w.totalWins || 0) + 1;
      const yest = getYesterdayDateKey();
      w.streak = w.lastWinDate === yest ? (w.streak || 0) + 1 : 1;
      w.bestStreak = Math.max(w.bestStreak || 0, w.streak);
      w.lastWinDate = w.date;

      let rewardGranted = false;
      if (w.rewardClaimedDate !== w.date) {
        w.rewardClaimedDate = w.date;
        addPacks(state, WORDLE_REWARD_PACK, 1);
        rewardGranted = true;
      }
      notifyChanged(w);
      if (onWinCelebration) onWinCelebration(target, w.guesses.length, rewardGranted);
    } else if (w.guesses.length >= WORDLE_MAX_ATTEMPTS) {
      w.status = 'lost';
      w.totalPlayed = (w.totalPlayed || 0) + 1;
      w.streak = 0;
      notifyChanged(w);
    } else {
      notifyChanged(w);
    }

    render();
  }

  function render() {
    cleanup();
    const state = getState();
    const pool = getOwnedHistoricalPool(state);
    const w = ensureWordleState(state);
    const winRate = w.totalPlayed > 0 ? Math.round((w.totalWins / w.totalPlayed) * 100) : 0;

    if (pool.length < WORDLE_MIN_OWNED) {
      wrap.innerHTML = `
        <div class="wd-empty-hint" style="padding:26px 14px">
          <div style="font-size:1.5rem;margin-bottom:6px">🏛️</div>
          <p style="margin:0 0 6px"><strong>已有 SSR/UR 名将不足（${pool.length} / ${WORDLE_MIN_OWNED}）</strong></p>
          <p style="margin:0">每日点将仅从你已收集的 SSR 与 UR 史实名将中出题，两者合计需收集至少 ${WORDLE_MIN_OWNED} 位方可解锁。</p>
        </div>
      `;
      return;
    }

    const prevTarget = w.targetName ? (HISTORICAL_NAME_ALIASES[w.targetName] || w.targetName) : null;
    const { candidates, target, changed } = resolveDailyPuzzle(state, pool);
    if (changed && target) {
      if (prevTarget && prevTarget !== w.targetName && w.status === 'playing') {
        w.guesses = [];
      }
      notifyChanged(w);
    }

    // In-modal card preview before confirming a Wordle guess
    if (w.status === 'playing' && pendingPreviewCard) {
      const cardToConfirm = pendingPreviewCard;
      wrap.innerHTML = `
        <div class="wd-preview-pane">
          <div class="wd-preview-bar">
            <button type="button" id="wd-prev-back" class="pill-btn-white">← 重新选择</button>
            <button type="button" id="wd-prev-confirm" class="pill-btn-primary">确认选择</button>
          </div>
          <div class="wd-preview-mount" id="wd-preview-mount"></div>
        </div>
      `;
      const mount = wrap.querySelector('#wd-preview-mount');
      if (mount) {
        mount.appendChild(createFullCardElement(cardToConfirm, { showMedal: false }));
      }
      wrap.querySelector('#wd-prev-back')?.addEventListener('click', () => {
        pendingPreviewCard = null;
        dropdownOpen = true;
        render();
      });
      wrap.querySelector('#wd-prev-confirm')?.addEventListener('click', (e) => {
        const btn = e.currentTarget;
        if (btn.disabled) return;
        btn.disabled = true;
        pendingPreviewCard = null;
        submitGuess(cardToConfirm, pool, target);
      });
      return;
    }

    const left = Math.max(0, WORDLE_MAX_ATTEMPTS - w.guesses.length);

    const rowsHtml = w.guesses
      .map((name, idx) => {
        const g = pool.find((x) => x.name === name);
        if (!g) return '';
        const c = compareGuess(g, target);
        return `
          <div class="wd-row ${c.isExact ? 'wd-row-win' : ''}">
            <div class="wd-row-head">
              <span class="wd-attempt">#${idx + 1}</span>
              <span class="mini-rar rar-${c.rarity.val}">${c.rarity.val}${c.rarity.arrow}</span>
              <strong class="wd-gname">${esc(g.name)}</strong>
              <span class="wd-score-chip wd-${c.score.cls}">总评 ${c.score.val}${c.score.arrow}</span>
            </div>
            <div class="wd-id-grid wd-id-5">
              <div class="wd-cell wd-${c.era.cls}">
                <span class="wd-clbl">时代</span>
                <span class="wd-cval">${c.era.val.slice(0, 2)}${c.era.arrow}</span>
              </div>
              <div class="wd-cell wd-${c.region.cls}">
                <span class="wd-clbl">战区</span>
                <span class="wd-cval">${c.region.val}</span>
              </div>
              <div class="wd-cell wd-${c.branch.cls}">
                <span class="wd-clbl">兵种</span>
                <span class="wd-cval">${c.branch.val}</span>
              </div>
              <div class="wd-cell wd-${c.terrain.cls}">
                <span class="wd-clbl">地形</span>
                <span class="wd-cval">${c.terrain.val}</span>
              </div>
              <div class="wd-cell wd-${c.role.cls}" title="${esc(c.role.full)}">
                <span class="wd-clbl">身份</span>
                <span class="wd-cval">${c.role.val}</span>
              </div>
            </div>
            <div class="wd-stat-grid">
              ${c.stats
                .map(
                  (s) => `
                <div class="wd-scell wd-${s.cls}">
                  <span class="wd-slbl">${s.short}</span>
                  <span class="wd-sval">${s.val}${s.arrow}</span>
                </div>
              `
                )
                .join('')}
            </div>
          </div>
        `;
      })
      .join('');

    const emptyHint =
      w.guesses.length === 0
        ? `<div class="wd-empty-hint">今日从你已收集的 SSR/UR 名将中精选五维特征与总战力相近的 <strong>${candidates.length}</strong> 位作为候选，谜底就在其中。可按五维筛选或直接下拉选取，推演最终谜底。</div>`
        : '';

    let controlHtml = '';
    if (w.status === 'playing') {
      const hasFilter = Object.values(activeFilters).some(Boolean);
      const candFeats = candidates.map((c) => getGeneralFeatures(c));
      const filterSelectsHtml = FILTER_DIMS.map(({ key, label }) => {
        const vals = [...new Set(candFeats.map((f) => f[key]).filter(Boolean))];
        if (key === 'era') vals.sort((a, b) => (ERA_ORDER[a] ?? 9) - (ERA_ORDER[b] ?? 9));
        const cur = activeFilters[key] || '';
        const optsHtml = vals
          .map((v) => {
            const lbl = key === 'role'
              ? (ROLE_TO_STAT[v]?.roleLabel?.slice(0, 2) || v)
              : key === 'terrain'
                ? (getFeatureMeta(`terrain:${v}`)?.label?.slice(0, 2) || v)
                : (getFeatureMeta(`${key}:${v}`)?.label || v);
            return `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(lbl)}</option>`;
          })
          .join('');
        return `<select class="wd-filter-sel${cur ? ' active' : ''}" data-wd-dim="${key}" aria-label="筛选${label}"><option value="">${label}</option>${optsHtml}</select>`;
      }).join('');

      controlHtml = `
        <div class="wd-input-area">
          <div class="wd-search-wrap">
            <span class="wd-search-ico" aria-hidden="true">🔍</span>
            <input id="wd-search-input" class="wd-search-input" type="search" value="${esc(searchQuery)}" placeholder="搜索或下拉选取今日 ${candidates.length} 位候选（剩 ${left} 次）" autocomplete="off" />
            <button type="button" id="wd-drop-toggle" class="wd-drop-btn" aria-label="展开候选列表">▾</button>
          </div>
          <div class="wd-filters">
            ${filterSelectsHtml}
            ${hasFilter ? `<button type="button" id="wd-filter-reset" class="wd-filter-reset">重置</button>` : ''}
          </div>
          <div id="wd-suggest-list" class="wd-suggest-list hidden"></div>
        </div>
      `;
    } else {
      const tf = getGeneralFeatures(target);
      const tMeta = [
        getFeatureMeta(`era:${tf.era}`)?.label,
        getFeatureMeta(`region:${tf.region}`)?.label,
        getFeatureMeta(`branch:${tf.branch}`)?.label,
        getFeatureMeta(`terrain:${tf.terrain}`)?.label,
        ROLE_TO_STAT[tf.role]?.roleLabel,
      ]
        .filter(Boolean)
        .join(' · ');
      const tSt = getStatsObj(target);
      controlHtml = `
        <div class="wd-result-card ${w.status === 'won' ? 'won' : 'lost'}">
          <div class="wd-res-top">
            <span class="wd-res-badge">${w.status === 'won' ? `第 ${w.guesses.length} 次命中` : '今日机会已用完'}</span>
            <span class="wd-countdown">明日新题 <strong id="wd-cd-txt">${formatMsToMidnight()}</strong></span>
          </div>
          <div class="wd-answer-box">
            <div class="wd-ans-main">
              <span class="mini-rar rar-${target.rarity}">${target.rarity}</span>
              <strong class="wd-ans-name">${esc(target.name)}</strong>
              <span class="wd-ans-score">总评 ${getScore(target)}</span>
            </div>
            <div class="wd-ans-meta">${tMeta}</div>
            <div class="wd-ans-stats">
              ${STAT_ORDER.map((k) => `<span>${STAT_SHORT[k]} <strong>${tSt[k] ?? 0}</strong></span>`).join('')}
            </div>
          </div>
          ${w.status === 'won' ? `<div class="wd-reward-note">今日首胜奖励：传奇名将金包 ×1 已发放到卡包栏</div>` : ''}
          <div class="wd-res-actions">
            <button type="button" id="wd-btn-copy" class="pill-btn-primary">复制战绩</button>
            <button type="button" id="wd-btn-inspect" class="pill-btn-white">查看名将卡</button>
          </div>
        </div>
      `;
    }

    wrap.innerHTML = `
      <div class="wd-stats-bar">
        <div class="wd-stat-pill"><span>日期</span><strong>${w.date}</strong></div>
        <div class="wd-stat-pill"><span>机会</span><strong>${w.guesses.length}/${WORDLE_MAX_ATTEMPTS}</strong></div>
        <div class="wd-stat-pill"><span>连胜</span><strong>${w.streak || 0}</strong></div>
        <div class="wd-stat-pill"><span>胜率</span><strong>${winRate}%</strong></div>
      </div>

      <div class="wd-legend">
        <span><i class="wd-dot exact"></i>一致</span>
        <span><i class="wd-dot close"></i>接近(±8)</span>
        <span><i class="wd-dot miss"></i>不符</span>
        <span>↑目标更高/更晚 · ↓更低/更早</span>
      </div>

      ${controlHtml}

      <div class="wd-board">
        ${emptyHint}
        ${rowsHtml}
      </div>
    `;

    if (w.status === 'playing') {
      const input = wrap.querySelector('#wd-search-input');
      const toggleBtn = wrap.querySelector('#wd-drop-toggle');
      const listEl = wrap.querySelector('#wd-suggest-list');
      const guessedSet = new Set(w.guesses);
      let currentMatches = [];

      const renderDropdown = (forceShow = false) => {
        const q = input.value.trim().toLowerCase();
        searchQuery = input.value;
        const hasFilter = Object.values(activeFilters).some(Boolean);
        if (!forceShow && !dropdownOpen && !q && !hasFilter) {
          listEl.classList.add('hidden');
          return;
        }
        dropdownOpen = true;
        // Filter by selected 5-feature dimensions (keep already-guessed items visible & greyed out)
        const dimFiltered = hasFilter
          ? candidates.filter((c) => {
              const cf = getGeneralFeatures(c);
              return FILTER_DIMS.every(({ key }) => !activeFilters[key] || cf[key] === activeFilters[key]);
            })
          : candidates;

        if (!q) {
          currentMatches = dimFiltered;
        } else {
          const exact = [];
          const sub = [];
          for (const c of dimFiltered) {
            const n = c.name.toLowerCase();
            if (n === q || n.startsWith(q)) exact.push(c);
            else if (`${n} ${c.faction || ''} ${c.period || ''}`.toLowerCase().includes(q)) sub.push(c);
          }
          currentMatches = [...exact, ...sub];
        }

        if (!currentMatches.length) {
          listEl.innerHTML = `<div class="wd-sug-empty">未在今日候选中找到匹配名将</div>`;
          listEl.classList.remove('hidden');
          if (toggleBtn) toggleBtn.textContent = '▴';
          return;
        }

        const countBar = `<div class="wd-sug-count">显示 ${currentMatches.length} / ${candidates.length} 位 · 按总战力降序</div>`;
        listEl.innerHTML = countBar + currentMatches
          .map((c, i) => {
            const cf = getGeneralFeatures(c);
            const isGuessed = guessedSet.has(c.name);
            const sc = getScore(c);
            const eraLbl = getFeatureMeta(`era:${cf.era}`)?.label?.slice(0, 2) || '';
            const regLbl = getFeatureMeta(`region:${cf.region}`)?.label || '';
            const brLbl = getFeatureMeta(`branch:${cf.branch}`)?.label || '';
            const roleLbl = ROLE_TO_STAT[cf.role]?.roleLabel || '';
            const meta = [eraLbl, regLbl, brLbl, roleLbl].filter(Boolean).join(' · ');
            return `
              <button type="button" class="wd-sug-item${isGuessed ? ' guessed' : ''}" data-idx="${i}"${isGuessed ? ' disabled aria-disabled="true"' : ''}>
                <div class="wd-sug-top">
                  <span class="mini-rar rar-${c.rarity}">${c.rarity}</span>
                  <span class="wd-sug-score">${sc}</span>
                  <span class="wd-sug-name">${esc(c.name)}</span>
                  ${isGuessed ? `<span class="wd-sug-done">已选</span>` : ''}
                </div>
                <div class="wd-sug-meta">${esc(meta)}</div>
              </button>
            `;
          })
          .join('');
        listEl.classList.remove('hidden');
        if (toggleBtn) toggleBtn.textContent = '▴';

        listEl.querySelectorAll('.wd-sug-item:not(.guessed)').forEach((btn) => {
          btn.addEventListener('click', () => {
            const chosen = currentMatches[Number(btn.dataset.idx)];
            if (chosen && !guessedSet.has(chosen.name)) {
              pendingPreviewCard = chosen;
              dropdownOpen = false;
              render();
            }
          });
        });
      };

      const closeDropdown = () => {
        dropdownOpen = false;
        listEl.classList.add('hidden');
        if (toggleBtn) toggleBtn.textContent = '▾';
      };

      wrap.querySelectorAll('.wd-filter-sel').forEach((sel) => {
        sel.addEventListener('change', () => {
          activeFilters[sel.dataset.wdDim] = sel.value;
          dropdownOpen = true;
          render();
        });
      });
      wrap.querySelector('#wd-filter-reset')?.addEventListener('click', () => {
        for (const k of Object.keys(activeFilters)) activeFilters[k] = '';
        dropdownOpen = true;
        render();
      });

      input.addEventListener('focus', () => renderDropdown(true));
      input.addEventListener('input', () => renderDropdown(true));
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && currentMatches.length > 0) {
          e.preventDefault();
          const firstAvail = currentMatches.find((c) => !guessedSet.has(c.name));
          if (firstAvail) {
            pendingPreviewCard = firstAvail;
            dropdownOpen = false;
            render();
          }
        } else if (e.key === 'Escape') {
          closeDropdown();
        }
      });
      if (toggleBtn) {
        toggleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (dropdownOpen) closeDropdown();
          else renderDropdown(true);
        });
      }
      if (dropdownOpen) renderDropdown(true);
      wrap.addEventListener('click', (e) => {
        if (!e.target.closest('.wd-input-area')) closeDropdown();
      });
    } else {
      const cdEl = wrap.querySelector('#wd-cd-txt');
      countdownTimer = setInterval(() => {
        if (!document.body.contains(wrap)) {
          cleanup();
          return;
        }
        if (cdEl) cdEl.textContent = formatMsToMidnight();
      }, 1000);

      wrap.querySelector('#wd-btn-copy')?.addEventListener('click', async () => {
        const text = buildShareText(w, target, pool);
        try {
          await navigator.clipboard.writeText(text);
          if (onToast) onToast('战绩已复制到剪贴板', 'gold');
        } catch {
          if (onToast) onToast('复制失败，请手动截图分享');
        }
      });

      wrap.querySelector('#wd-btn-inspect')?.addEventListener('click', () => {
        cleanup();
        if (onInspectOwnedCard) onInspectOwnedCard(target);
      });
    }
  }

  render();
  wrap._cleanup = cleanup;
  return wrap;
}
