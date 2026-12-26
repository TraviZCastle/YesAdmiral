// Main Application Controller for 《百万雄兵》

import {
  TOTAL_POOL,
  LEVEL_CELLS,
  GIFT_DAILY_LIMIT,
  RARITIES,
  RARITY_INDEX,
  MEDAL_TIERS,
  getCardMedalInfo,
  getPlayerMedalCapInfo,
  getPlayerMedalCapPct,
  getEffectiveCardScore,
  STATS,
  getLevelWeights,
  getPackWeights,
  weightsToProbs,
  getStatRarity,
  computeRankOutOfMillion,
} from './config.js?v=113';
import {
  HISTORICAL_GENERALS,
  HISTORICAL_BY_ID,
  HISTORICAL_BY_NAME,
  HISTORICAL_NAME_ALIASES,
  HISTORICAL_BY_RARITY,
  PROCEDURAL_POOLS,
  PROCEDURAL_QUOTES,
  TALENT_CATALOG,
  loadExtendedRoster,
} from './data-generals.js?v=113';
import { PACK_KINDS, PACK_GROUPS } from './data-packs.js?v=113';
import { TROPHY_TRACKS, TROPHY_TIERS, TROPHY_CATEGORIES, TOTAL_TROPHY_RUNGS, getHonorRank } from './data-trophies.js?v=113';
import {
  loadState,
  saveState,
  createInitialState,
  addPacks,
  getTotalPackCount,
  getOwnedPackTypes,
  openPacks,
  dedupeAndMergeCards,
  syncCardEffectiveScores,
  openAllChests,
  checkAndAwardTrophies,
  getTrophyClaimStatus,
  getTotalClaimableTrophies,
  claimTrophyReward,
  claimAllTrophyRewards,
  compensateDroppedTrophyPacks,
  getMarketAvailability,
  grantDailySandboxPackIfNeeded,
  claimBasicSupply,
  claimLegendsMilestone,
  claimShelfOffer,
  claimAllMarket,
  encodeShareCode,
  redeemShareCode,
  formatSerial,
  computeCardScore,
} from './engine.js?v=113';
import { sound } from './sound.js?v=113';
import { createFullCardElement, createCompactCardElement, renderMedalBadgeHTML, exportCardToPng, getSortedTalents, getCardTalentInfo } from './ui-card.js?v=113';
import { createPackVisualHTML, mountInteractivePack, destroyActivePackRenderer } from './ui-pack.js?v=113';
import { getGeneralFeatures, getFeatureMeta, ROLE_TO_STAT } from './data-features.js?v=113';
import {
  getCloudSession,
  registerAccount,
  loginAccount,
  pushCloudSave,
  pullCloudSave,
  logoutAccount,
  scheduleAutoSync,
} from './cloud-auth.js?v=113';

// Route-level lazy loaders (keep ~172 KB of secondary tab UI off the initial Home critical path!)
let _deckMod = null;
let _starmapMod = null;
let _wordleMod = null;
let _sandboxMod = null;
let _confettiPromise = null;
const loadDeckMod = () => (_deckMod ? Promise.resolve(_deckMod) : import('./ui-deck.js?v=113').then((m) => (_deckMod = m)));
const loadStarMapMod = () => (_starmapMod ? Promise.resolve(_starmapMod) : import('./ui-starmap.js?v=113').then((m) => (_starmapMod = m)));
const loadWordleMod = () => (_wordleMod ? Promise.resolve(_wordleMod) : import('./ui-wordle.js?v=113').then((m) => (_wordleMod = m)));
const loadSandboxMod = () => (_sandboxMod ? Promise.resolve(_sandboxMod) : import('./ui-sandbox.js?v=113').then((m) => (_sandboxMod = m)));

function ensureConfettiLoaded() {
  if (window.confetti) return Promise.resolve(window.confetti);
  if (_confettiPromise) return _confettiPromise;
  _confettiPromise = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = './js/vendor/confetti.browser.min.js';
    s.async = true;
    s.onload = () => resolve(window.confetti || null);
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
  return _confettiPromise;
}

// Fast zero-dependency check matching ui-wordle.js isWordlePendingToday (avoids loading 29 KB ui-wordle.js on Home!)
function isWordlePendingTodayFast(st) {
  const seen = new Set();
  for (const c of st?.cards || []) {
    if (!c?.historical || !c?.name) continue;
    if (c.rarity !== 'SSR' && c.rarity !== 'UR') continue;
    seen.add(c.name);
    if (seen.size >= 50) break;
  }
  if (seen.size < 50) return false;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const w = st?.wordle;
  if (!w || w.date !== today) return true;
  return w.status === 'playing';
}

// Cache trophy claimable badge count so renderChrome() doesn't scan 98 tracks x 1,000 cards on every render!
let _trophyBadgeCacheKey = '';
let _trophyBadgeCacheVal = 0;
function getCachedClaimableTrophies(st) {
  const tClaimed = st.trophyRewardsClaimed || {};
  const tClaimedSum = Object.values(tClaimed).reduce((a, b) => a + (Number(b) || 0), 0);
  const key = `${st.level}|${st.cards?.length || 0}|${st.stats?.packsOpened || 0}|${st.stats?.marketClaims || 0}|${Object.keys(st.trophies || {}).length}|${Object.keys(tClaimed).length}|${tClaimedSum}|${st.decks?.length || 0}`;
  if (key === _trophyBadgeCacheKey) return _trophyBadgeCacheVal;
  _trophyBadgeCacheKey = key;
  _trophyBadgeCacheVal = getTotalClaimableTrophies(st);
  return _trophyBadgeCacheVal;
}

let state = loadState();
sound.enabled = state.settings.sound !== false;

function persistState() {
  saveState(state);
  scheduleAutoSync(
    () => state,
    () => renderCloudBtn(),
    () => {
      renderCloudBtn();
      showToast('云账号登录已过期，请重新登录', 'error');
    }
  );
}

const ui = {
  tab: 'home',
  collectionScope: 'all', // 'all' | 'fav'
  collectionRarity: null, // null | 'N' | 'R' | 'SR' | 'SSR' | 'UR'
  collectionHistorical: false,
  collectionSearch: '',
  collectionSort: 'serial',
  collectionStatsOpen: false,
  trophiesCategory: 'all',
  formationMode: 'decks', // 'decks' | 'sandbox' | 'spar'
  sparMode: 'attack',     // 'attack' | 'defend'
  friendChallenge: null,  // null | { data, slots, lastReport }
  hofExpanded: new Set(),
  detailCardUid: null,
  detailReturnTab: 'collection',
  detailOpenedAt: 0,
  revealQueue: [],
  revealIndex: 0,
  revealSeen: new Set(),
  revealMeta: null,
  revealOpenedAt: 0,
  openingBusy: false,
};

// Apply bottom safe offset ONLY on Netlify Free-tier domains where the Powered by Netlify floating badge renders
if (typeof location !== 'undefined' && location.hostname.endsWith('.netlify.app')) {
  document.body.classList.add('on-netlify');
}

// DOM Shortcuts
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const escapeHTML = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function formatCountdown(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function showToast(msg, tone = 'default') {
  const wrap = $('#toast-container');
  while (wrap.children.length >= 2) {
    wrap.firstElementChild?.remove();
  }
  const el = document.createElement('div');
  el.className = `toast toast-${tone}`;
  el.textContent = msg;
  wrap.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 260);
  }, 2400);
}

// Generic Modal
let modalOnCloseCallback = null;

function openModal(title, bodyHtmlOrEl, opts = {}) {
  modalOnCloseCallback = typeof opts.onClose === 'function' ? opts.onClose : null;
  const card = $('#modal-card');
  if (card) card.classList.toggle('modal-card-wide', Boolean(opts.wide));
  $('#modal-title').textContent = title;
  const body = $('#modal-body');
  if (body.firstElementChild && typeof body.firstElementChild._cleanup === 'function') {
    body.firstElementChild._cleanup();
  }
  body.innerHTML = '';
  if (typeof bodyHtmlOrEl === 'string') {
    body.innerHTML = bodyHtmlOrEl;
  } else if (bodyHtmlOrEl) {
    body.appendChild(bodyHtmlOrEl);
  }
  $('#modal-overlay').classList.remove('hidden');
}

function closeModal() {
  const onClose = modalOnCloseCallback;
  modalOnCloseCallback = null;
  const body = $('#modal-body');
  if (body?.firstElementChild && typeof body.firstElementChild._cleanup === 'function') {
    body.firstElementChild._cleanup();
  }
  const card = $('#modal-card');
  if (card) card.classList.remove('modal-card-wide');
  $('#modal-overlay').classList.add('hidden');
  if (onClose) onClose();
}

async function openWordleModal() {
  sound.playClick();
  const [, wordleMod] = await Promise.all([
    loadExtendedRoster().catch(() => {}),
    loadWordleMod(),
  ]);
  refreshHistoricalSavedCards(state);
  const content = wordleMod.createWordleModalContent(() => state, {
    onStateChanged: (nextWordle) => {
      if (nextWordle && typeof nextWordle === 'object') {
        state.wordle = nextWordle;
      }
      persistState();
      renderChrome();
      renderHome();
    },
    onInspectOwnedCard: (card) => {
      closeModal();
      openCardDetail(card, 'home');
    },
    onToast: (msg, type) => showToast(msg, type),
    onWinCelebration: (target, attempts, rewardGranted) => {
      sound.playRarity('UR');
      triggerRarityConfetti('UR');
      showToast(
        `第 ${attempts} 次命中「${target.name}」${rewardGranted ? '，获得 传奇名将金包 ×1' : ''}`,
        'gold'
      );
    },
  });
  openModal('每日点将', content, { wide: true });
}

// Stat / Score / Talent Inspector Modals
function inspectStat(statKey, card) {
  sound.playClick();
  const statDef = STATS.find((s) => s.key === statKey);
  const val = card.stats[statKey];
  const rar = getStatRarity(val);
  const { rank, percentile } = computeRankOutOfMillion(val);
  openModal(
    `${statDef.label} ${val}${rar ? ` · ${rar}` : ''}`,
    `
      <div class="inspect-box">
        <p class="inspect-desc">${statDef.desc}</p>
        <div class="inspect-rank-card">
          <div class="ir-big">#${rank.toLocaleString()} <span class="ir-of">/ ${TOTAL_POOL.toLocaleString()}</span></div>
          <div class="ir-sub">超越了百万雄兵中 <strong>${percentile.toFixed(2)}%</strong> 的将领</div>
        </div>
      </div>
    `
  );
}

function inspectScore(card) {
  sound.playClick();
  const { rank, percentile } = computeRankOutOfMillion(card.score);
  openModal(
    `综合战力 ${card.score} · ${card.rarity}`,
    `
      <div class="inspect-box">
        <p class="inspect-desc"><strong>${card.name}</strong>（NO. ${formatSerial(card.id)}）的六维属性与将星天赋综合评定。</p>
        <div class="inspect-rank-card">
          <div class="ir-big">#${rank.toLocaleString()} <span class="ir-of">/ ${TOTAL_POOL.toLocaleString()}</span></div>
          <div class="ir-sub">位列古今中外百万雄兵前 <strong>${(100 - percentile).toFixed(2)}%</strong></div>
        </div>
      </div>
    `
  );
}

function inspectMedal(card, capOverride = null) {
  sound.playClick();
  const capInfo = getPlayerMedalCapInfo(state);
  const effectiveCap = capOverride != null ? capOverride : capInfo.capPct;
  const m = getCardMedalInfo(card, effectiveCap);
  const nextNeed = m.nextBonusCopies ? Math.max(0, m.nextBonusCopies - m.copies) : 0;
  const capNote = capInfo.unlocked
    ? `已解锁 +10% 勋阶上限（UR/SSR 达 +6% 及以上 ${capInfo.count6Plus}/${capInfo.needed}）`
    : `当前上限 +5%（拥有 ${capInfo.needed} 位 UR/SSR 达 +6% 及以上解锁 +6%～+10%，进度 ${capInfo.count6Plus}/${capInfo.needed}）`;
  const tierTable = [
    { copies: 1,  label: '未授勋',     range: '1 张',        pct: '+0%',  sample: '<span class="medal-badge medal-gray medal-inline">0 勋</span>', cur: m.copies === 1, reached: true },
    { copies: 2,  label: '精锐蓝勋',   range: '2～4 张（1～3星）',  pct: '+1%',  sample: renderMedalBadgeHTML({ copies: 4 }, { placement: 'inline' }), cur: m.copies >= 2 && m.copies <= 4, reached: m.copies >= 2 },
    { copies: 5,  label: '名将紫勋',   range: '5～7 张（1～3星）',  pct: '+2%',  sample: renderMedalBadgeHTML({ copies: 7 }, { placement: 'inline' }), cur: m.copies >= 5 && m.copies <= 7, reached: m.copies >= 5 },
    { copies: 8,  label: '传奇金勋',   range: '8～10 张（1～3星）', pct: '+3%',  sample: renderMedalBadgeHTML({ copies: 10 }, { placement: 'inline' }), cur: m.copies >= 8 && m.copies <= 10, reached: m.copies >= 8 },
    { copies: 11, label: '幻彩元帅勋', range: '11～13 张（1～3星）', pct: '+4%',  sample: renderMedalBadgeHTML({ copies: 13 }, { placement: 'inline' }), cur: m.copies >= 11 && m.copies <= 13, reached: m.copies >= 11 },
    { copies: 14, label: '幻彩 4～10星', range: '14～20 张',   pct: '+5%',  sample: renderMedalBadgeHTML({ copies: 14 }, { placement: 'inline' }), cur: m.copies >= 14 && m.copies <= 20, reached: m.copies >= 14 },
    { copies: 21, label: '幻彩 11～50星', range: '每增 10 星', pct: '+6%～9%', sample: renderMedalBadgeHTML({ copies: 21 }, { placement: 'inline' }), cur: m.copies >= 21 && m.copies <= 60, reached: m.copies >= 21 },
    { copies: 61, label: '幻彩 51星+', range: '61 张及以上',  pct: '+10% 封顶', sample: renderMedalBadgeHTML({ copies: 61 }, { placement: 'inline' }), cur: m.copies >= 61, reached: m.copies >= 61 },
  ];
  const rowsHtml = tierTable
    .map(
      (t) => `
      <div class="mm-tier-row${t.cur ? ' is-current' : ''}${t.reached ? ' is-reached' : ''}">
        <span class="mm-t-left">${t.sample} <strong>${t.label}</strong></span>
        <span class="mm-t-req">${t.range}</span>
        <span class="mm-t-bonus">${t.pct}</span>
      </div>`
    )
    .join('');
  openModal(
    `百战勋阶 · ${card.name}`,
    `
      <div class="medal-modal">
        <div class="mm-hero">
          ${renderMedalBadgeHTML(card, { placement: 'modal', medalCapPct: effectiveCap }) || '<span class="medal-badge medal-gray medal-modal">0 勋</span>'}
          <div class="mm-hero-title">${m.name} · 生效 <strong>+${m.bonusPct}%</strong>${m.cappedByProgress ? ` <span class="card-sub">（原始 +${m.rawBonusPct}%，受限于 +5% 上限）</span>` : ''}</div>
          <div class="mm-hero-sub">已收集 <strong>${m.copies}</strong> 张${m.isMax ? ' · 已达最高星阶' : ` · 再获 ${nextNeed} 张升至 +${m.rawBonusPct + 1}%`}</div>
          <div class="mm-hero-sub">${capNote}</div>
        </div>
        <div class="mm-tiers-list">${rowsHtml}</div>
        <p class="mm-foot">勋阶加成在每日沙盘演武与好友切磋中均自动生效，不改变史实原六维排名。</p>
      </div>
    `
  );
}

function inspectTalent(talentName, card, opts = {}) {
  sound.playClick();
  const info = getCardTalentInfo(talentName, card);
  openModal(
    talentName,
    `
      <div class="talent-rank-modal">
        <div class="trm-box trm-${info.rarity}">
          <div class="trm-head">
            <span class="rarity-badge rar-${info.rarity}">${info.rarity}</span>
            <span class="trm-top-label">${info.topLabel}</span>
          </div>
          <div class="trm-rank">第 <strong>${info.rank.toLocaleString()}</strong> 名</div>
          <div class="trm-pool">${TOTAL_POOL.toLocaleString()} 位将领</div>
        </div>
        <p class="trm-desc">${info.desc}</p>
      </div>
    `,
    { onClose: opts.onClose }
  );
}

function openAllTalentsModal(card) {
  sound.playClick();
  const sorted = getSortedTalents(card.talents || [], card);
  const wrap = document.createElement('div');
  wrap.className = 'all-talents-modal';
  wrap.innerHTML = `
    <div class="all-talents-grid">
      ${sorted
        .map((t) => {
          const info = getCardTalentInfo(t, card);
          return `
            <button type="button" class="talent-pill talent-${info.rarity}" data-talent="${t}">
              <span class="tp-badge rar-${info.rarity}">${info.rarity}</span>
              <span class="tp-name">${t}</span>
            </button>
          `;
        })
        .join('')}
    </div>
  `;
  wrap.querySelectorAll('.talent-pill').forEach((btn) => {
    btn.addEventListener('click', () =>
      inspectTalent(btn.dataset.talent, card, { onClose: () => openAllTalentsModal(card) })
    );
  });
  openModal('将星天赋', wrap);
}

// Universal Card Detail Opener: remembers exact previous tab so "← 返回" always returns to origin!
function openCardDetail(card, returnTab = ui.tab) {
  sound.playClick();
  ui.detailReturnTab = returnTab;
  ui.detailCardUid = card.uid;
  ui.detailOpenedAt = Date.now();
  ui.tab = 'collection';
  $$('.view').forEach((v) => v.classList.remove('active'));
  $('#view-collection').classList.add('active');
  renderAll();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function closeCardDetail() {
  if (!ui.detailCardUid) return;
  sound.playClick();
  ui.detailCardUid = null;
  if (ui.detailReturnTab && ui.detailReturnTab !== 'collection') {
    const target = ui.detailReturnTab;
    ui.detailReturnTab = 'collection';
    switchTab(target);
    return;
  }
  renderCollection();
}

// ============================================================
// RENDERING: PROGRESSIVE SHELL, NAV & BADGES
// ============================================================
const TROPHIES_UNLOCK_LEVEL = 300;

function renderChrome() {
  const unlockedCore = state.stats.packsOpened > 0 || state.cards.length > 0;
  const unlockedMarket = state.level >= 2;
  const unlockedTrophies = state.level >= TROPHIES_UNLOCK_LEVEL;

  $('#level-bar-wrap').classList.toggle('hidden', !unlockedCore);
  $('#shared-dock').classList.toggle('hidden', !unlockedCore || Boolean(ui.detailCardUid));
  $('#btn-settings').classList.toggle('hidden', Boolean(ui.detailCardUid));
  const wordleBtn = $('#btn-wordle');
  if (wordleBtn) {
    const showWordle = ui.tab === 'home' && !ui.detailCardUid;
    wordleBtn.classList.toggle('hidden', !showWordle);
    const wBadge = $('#wordle-badge');
    if (wBadge) wBadge.classList.toggle('hidden', !isWordlePendingTodayFast(state));
  }
  const tNavBtn = $('#nav-trophies-btn');
  if (tNavBtn) tNavBtn.classList.toggle('hidden', !unlockedTrophies);
  $('#nav-market-btn').classList.toggle('hidden', !unlockedMarket);

  // Exact 100bcards 10-segment XP bar (1 XP = 1 cell, tinted by the rarity of the card that filled it!)
  const tints = Array.isArray(state.xpTints) ? state.xpTints : [];
  $('#level-label').textContent = `Lv ${state.level}`;
  const segWrap = $('#xp-segments');
  segWrap.title = `经验 ${state.xp} / ${LEVEL_CELLS}（N+1 / R+2 / SR+4 / SSR+8 / UR+16）`;
  segWrap.innerHTML = Array.from({ length: LEVEL_CELLS }, (_, i) => {
    if (i < state.xp) {
      const t = typeof tints[i] === 'number' ? tints[i] : 0;
      return `<span class="xp-cell filled xp-t${t}"></span>`;
    }
    return `<span class="xp-cell"></span>`;
  }).join('');

  // Chest badge
  const chestBadge = $('#chest-badge');
  const chestBtn = $('#btn-chest');
  chestBtn.classList.toggle('has-chest', state.chests > 0);
  if (state.chests > 0) {
    chestBadge.textContent = String(state.chests);
    chestBadge.classList.remove('hidden');
  } else {
    chestBadge.classList.add('hidden');
  }

  // Trophies claimable reward badge (only active once Lv 300 unlocked)
  const tBadge = $('#nav-trophies-badge');
  if (tBadge) {
    const tClaimable = unlockedTrophies ? getCachedClaimableTrophies(state) : 0;
    if (tClaimable > 0) {
      tBadge.textContent = String(tClaimable);
      tBadge.classList.remove('hidden');
    } else {
      tBadge.classList.add('hidden');
    }
  }

  // Market badge
  if (unlockedMarket) {
    const avail = getMarketAvailability(state);
    const mBadge = $('#nav-market-badge');
    if (avail.totalClaimable > 0) {
      mBadge.textContent = String(avail.totalClaimable);
      mBadge.classList.remove('hidden');
    } else {
      mBadge.classList.add('hidden');
    }
  }

  // Settings indicator
  renderCloudBtn();

  // Active nav button
  $$('.dock-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === ui.tab);
  });
}

function renderCloudBtn() {
  const settingsBtn = $('#btn-settings');
  if (!settingsBtn) return;
  const session = getCloudSession();
  settingsBtn.classList.toggle('logged-in', Boolean(session?.username));
  settingsBtn.title = session?.username ? `设置（已登录：${session.username}）` : '设置';
}

function switchTab(tab) {
  if (tab === 'trophies' && state.level < TROPHIES_UNLOCK_LEVEL) {
    showToast(`达到 Lv ${TROPHIES_UNLOCK_LEVEL} 解锁军功成就！`);
    return;
  }
  if (tab === 'market' && state.level < 2) {
    showToast('达到 Lv 2 解锁军需补给！');
    return;
  }
  sound.playClick();
  ui.tab = tab;
  ui.detailCardUid = null;
  $$('.view').forEach((v) => v.classList.remove('active'));
  const targetView = $(`#view-${tab}`);
  targetView.classList.add('active');
  renderAll();
  targetView.scrollTop = 0;
  const listMode = $('#collection-list-mode');
  if (listMode) listMode.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: 'instant' });
}

// ============================================================
// HOME VIEW
// ============================================================
function renderHome() {
  const owned = getOwnedPackTypes(state);
  const totalPacks = getTotalPackCount(state);

  if (owned.length > 0 && !(state.packs[state.activePack] > 0)) {
    state.activePack = owned[0].id;
  }

  const stageArea = $('#active-pack-area');
  const hint = $('#pack-hint');
  const myPacksWrap = $('#my-packs-wrap');

  if (totalPacks === 0) {
    destroyActivePackRenderer();
    stageArea.innerHTML = `
      <div class="empty-pack-card">
        <div class="ep-icon">📦</div>
        <h3>卡包已全部开启</h3>
        <p>${state.level >= 2 ? '前往「军需」领取免费补给卡包，或等待每 15 分钟轮换货架！' : '领取紧急军需补给，继续召集古今名将！'}</p>
        <div class="ep-actions">
          ${
            state.level >= 2
              ? `<button type="button" id="btn-go-market" class="pill-btn-primary">前往军需处</button>`
              : `<button type="button" id="btn-emergency-packs" class="pill-btn-primary">领取基础军需包 ×3</button>`
          }
        </div>
      </div>
    `;
    hint.classList.add('hidden');
    myPacksWrap.classList.add('hidden');

    const goBtn = stageArea.querySelector('#btn-go-market');
    if (goBtn) goBtn.addEventListener('click', () => switchTab('market'));
    const emBtn = stageArea.querySelector('#btn-emergency-packs');
    if (emBtn) {
      emBtn.addEventListener('click', () => {
        addPacks(state, 'base', 3);
        saveState(state);
        sound.playChest();
        showToast('获得 基础军需包 ×3！');
        renderAll();
      });
    }
    return;
  }

  hint.classList.remove('hidden');
  const activeCount = state.packs[state.activePack] || 0;
  mountInteractivePack(stageArea, state.activePack, activeCount, {
    onPrepareOpen: (qty = 1) => preparePackOpen(state.activePack, qty),
    onTearComplete: (pending) => completePackOpen(pending),
  });

  // My packs tray (shown when owning > 1 pack type)
  if (owned.length > 1) {
    myPacksWrap.classList.remove('hidden');
    $('#all-packs-count').textContent = `×${totalPacks}`;
    const tray = $('#my-packs-tray');
    tray.innerHTML = '';
    for (const item of owned) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tray-pack-item ${item.id === state.activePack ? 'selected' : ''}`;
      btn.innerHTML = `
        ${createPackVisualHTML(item.id, { mini: true })}
        <span class="tray-pack-qty">×${item.count}</span>
      `;
      btn.title = item.def.name;
      btn.addEventListener('click', () => {
        sound.playClick();
        state.activePack = item.id;
        saveState(state);
        renderHome();
      });
      tray.appendChild(btn);
    }
  } else {
    myPacksWrap.classList.add('hidden');
  }
}

function openMultiOpenModal(packId, count) {
  sound.playClick();
  const def = PACK_KINDS[packId];
  const presets = [5, 10].filter((n) => n < count);
  const wrap = document.createElement('div');
  wrap.className = 'multi-modal-body';
  wrap.innerHTML = `
    <p class="modal-lead">选择要连续开启的 <strong>${def.name}</strong> 数量（当前持有 ×${count}）</p>
    <div class="multi-preset-row">
      ${presets.map((n) => `<button type="button" class="pill-btn-white" data-qty="${n}">开启 ${n} 包</button>`).join('')}
      <button type="button" class="pill-btn-primary" data-qty="${count}">全部开启 (×${count})</button>
    </div>
    <div class="multi-custom-row">
      <input type="number" id="multi-custom-input" min="1" max="${count}" value="${Math.min(count, 5)}" />
      <button type="button" id="multi-custom-go" class="pill-btn-white">开启指定数量</button>
    </div>
  `;
  wrap.querySelectorAll('[data-qty]').forEach((b) => {
    b.addEventListener('click', () => {
      const qty = Number(b.dataset.qty);
      closeModal();
      handleOpenPack(packId, qty);
    });
  });
  wrap.querySelector('#multi-custom-go').addEventListener('click', () => {
    const val = Math.max(1, Math.min(count, Number(wrap.querySelector('#multi-custom-input').value) || 1));
    closeModal();
    handleOpenPack(packId, val);
  });
  openModal('连开卡包', wrap);
}

function openAllPacksModal() {
  sound.playClick();
  const owned = getOwnedPackTypes(state);
  const wrap = document.createElement('div');
  wrap.className = 'all-packs-groups';

  for (const grp of PACK_GROUPS) {
    const items = owned.filter((it) => (it.def.group || 'core') === grp.key);
    if (!items.length) continue;
    const sec = document.createElement('div');
    sec.className = 'apg-section';
    sec.innerHTML = `<div class="apg-title">${grp.label}</div>`;
    const grid = document.createElement('div');
    grid.className = 'all-packs-grid';
    for (const item of items) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `all-pack-cell ${item.id === state.activePack ? 'selected' : ''}`;
      cell.innerHTML = `
        ${createPackVisualHTML(item.id, { mini: true })}
        <div class="apc-name">${item.def.name}</div>
        <div class="apc-qty">×${item.count}</div>
      `;
      cell.addEventListener('click', () => {
        sound.playClick();
        state.activePack = item.id;
        saveState(state);
        closeModal();
        renderHome();
      });
      grid.appendChild(cell);
    }
    sec.appendChild(grid);
    wrap.appendChild(sec);
  }
  openModal(`我的卡包 (${getTotalPackCount(state)})`, wrap);
}

function openDropRatesModal() {
  sound.playClick();
  const packDef = PACK_KINDS[state.activePack] || PACK_KINDS.base;

  if (Array.isArray(packDef.luckyOutcomes)) {
    const totW = packDef.luckyOutcomes.reduce((s, o) => s + o.weight, 0) || 100;
    const rows = packDef.luckyOutcomes.map((o) => `
      <div class="rate-row">
        <span class="rarity-badge rar-${o.rarity}">${o.rarity}</span>
        <span class="rate-name">${o.label}</span>
        <span class="rate-xp">整包</span>
        <span class="rate-pct">${((o.weight / totW) * 100).toFixed(0)}%</span>
      </div>
    `).join('');

    openModal(
      `掉率说明 · ${packDef.name}`,
      `
        <div class="rates-modal">
          <p class="modal-lead">当前卡包：<strong>${packDef.name}</strong>（整包二选一随机开出）</p>
          <div class="rates-list">${rows}</div>
          <div class="rates-note">
            <div>• 军需货架刷新与升级宝箱开启时，均有 <strong>0.1%</strong> 极稀有概率刷出幸运包。</div>
            <div>• 每日沙盘演武周一至周日 <strong>7 天全勤</strong>，每周日结算必赠幸运包 ×1。</div>
            <div>• 开出 SSR / UR 时 100% 优先抽取尚未收录的史实名将。</div>
          </div>
        </div>
      `
    );
    return;
  }

  const weights = getPackWeights(packDef, state.level);
  const probs = weightsToProbs(weights);

  const rows = RARITIES.map((r, i) => `
    <div class="rate-row">
      <span class="rarity-badge rar-${r.key}">${r.key}</span>
      <span class="rate-name">${r.name}</span>
      <span class="rate-xp">+${r.xp} XP</span>
      <span class="rate-pct">${(probs[i] * 100).toFixed(probs[i] < 0.01 ? 3 : 2)}%</span>
    </div>
  `).join('');

  openModal(
    `掉率说明 · Lv ${state.level}`,
    `
      <div class="rates-modal">
        <p class="modal-lead">当前卡包：<strong>${packDef.name}</strong>（${packDef.sub}）</p>
        <div class="rates-list">${rows}</div>
        <div class="rates-note">
          <div>• 每升 1 级自动获得 1 个<strong>升级宝箱</strong>，并提升卡包的稀有掉率（Lv.1000 封顶）。</div>
          <div>• 内置 R / SR / UR 三重保底机制（UR 保底进度：${state.pity.urCount} / 500）。</div>
          <div>• 全卡池共收录 <strong>1,000,000</strong> 名古今中外将领，含 <strong>${HISTORICAL_GENERALS.length}</strong> 位青史留名的史实名将。</div>
        </div>
      </div>
    `
  );
}

// ============================================================
// PACK OPENING & 3D CARD REVEAL STACK
// ============================================================
// Pre-roll on grip/tap/multi-open so tear glow & volumetric rays match the best card's rarity!
function preparePackOpen(packId, qty = 1) {
  if (ui.openingBusy) return null;
  ui.openingBusy = true;
  sound.playTear();

  const res = openPacks(state, packId, qty);
  if (!res) {
    ui.openingBusy = false;
    return null;
  }
  const bestTier = res.cards.reduce((m, c) => Math.max(m, RARITY_INDEX[c.rarity] || 0), 0);
  return { res, bestTier };
}

function completePackOpen(pending) {
  if (!pending || !pending.res) {
    ui.openingBusy = false;
    renderAll();
    return;
  }
  ui.revealQueue = pending.res.cards;
  ui.revealIndex = 0;
  ui.revealSeen = new Set();
  ui.revealMeta = pending.res;
  renderChrome();
  showRevealCard(0);
}

function handleOpenPack(packId, qty = 1) {
  if (ui.openingBusy) return;
  ui.openingBusy = true;
  sound.playTear();

  const res = openPacks(state, packId, qty);
  if (!res) {
    ui.openingBusy = false;
    return;
  }

  ui.revealQueue = res.cards;
  ui.revealIndex = 0;
  ui.revealSeen = new Set();
  ui.revealMeta = res;

  renderChrome();
  showRevealCard(0);
}

function triggerRarityConfetti(rarity) {
  const confetti = window.confetti;
  if (!confetti) {
    ensureConfettiLoaded().then((fn) => {
      if (fn) triggerRarityConfetti(rarity);
    });
    return;
  }
  if (rarity === 'R') {
    confetti({
      particleCount: 28,
      spread: 56,
      startVelocity: 26,
      origin: { y: 0.56 },
      colors: ['#60a5fa', '#2563eb', '#dbeafe', '#ffffff'],
      zIndex: 250,
    });
  } else if (rarity === 'SR') {
    confetti({
      particleCount: 54,
      spread: 74,
      startVelocity: 34,
      origin: { y: 0.54 },
      colors: ['#c084fc', '#7c3aed', '#f3e8ff', '#fde047'],
      zIndex: 250,
    });
  } else if (rarity === 'SSR') {
    const goldCols = ['#fde047', '#f59e0b', '#fffbeb', '#f97316'];
    confetti({ particleCount: 70, angle: 60, spread: 62, origin: { x: 0.15, y: 0.65 }, colors: goldCols, zIndex: 250 });
    confetti({ particleCount: 70, angle: 120, spread: 62, origin: { x: 0.85, y: 0.65 }, colors: goldCols, zIndex: 250 });
  } else if (rarity === 'UR') {
    const holoCols = ['#f472b6', '#38bdf8', '#fde047', '#a78bfa', '#34d399', '#ffffff'];
    confetti({ particleCount: 95, spread: 105, startVelocity: 42, origin: { y: 0.52 }, colors: holoCols, zIndex: 250 });
    setTimeout(() => {
      confetti({ particleCount: 65, angle: 60, spread: 70, origin: { x: 0.1, y: 0.68 }, colors: holoCols, zIndex: 250 });
      confetti({ particleCount: 65, angle: 120, spread: 70, origin: { x: 0.9, y: 0.68 }, colors: holoCols, zIndex: 250 });
    }, 220);
  }
}

function spawnCeremonyFX(rarity, layer) {
  // Soft screen flash
  const flash = document.createElement('div');
  flash.className = `reveal-flash flash-${rarity}`;
  layer.appendChild(flash);
  setTimeout(() => flash.remove(), 950);

  // Concentric shockwave ripples (2 for R, 3 for SR, 4 for SSR/UR)
  const ringCount = rarity === 'UR' || rarity === 'SSR' ? 4 : rarity === 'SR' ? 3 : rarity === 'R' ? 2 : 1;
  for (let i = 0; i < ringCount; i++) {
    const ring = document.createElement('div');
    ring.className = `reveal-shockwave shock-${rarity}`;
    ring.style.animationDelay = `${i * 95}ms`;
    layer.appendChild(ring);
  }

  // Sweeping diagonal energy ribbons for SR / SSR / UR
  if (rarity === 'SR' || rarity === 'SSR' || rarity === 'UR') {
    for (let i = 0; i < 2; i++) {
      const band = document.createElement('div');
      band.className = `reveal-energy-band band-${rarity} band-idx-${i}`;
      layer.appendChild(band);
    }
  }

  // Rotating god-rays for SSR / UR
  if (rarity === 'SSR' || rarity === 'UR') {
    const rays = document.createElement('div');
    rays.className = `reveal-godrays rays-${rarity}`;
    layer.appendChild(rays);
  }
}

function showRevealCard(idx, { dir = 0 } = {}) {
  const overlay = $('#reveal-overlay');
  if (overlay.classList.contains('hidden')) {
    ui.revealOpenedAt = Date.now();
  }
  overlay.classList.remove('hidden');

  const card = ui.revealQueue[idx];
  if (!card) return;
  ui.revealIndex = idx;
  const alreadySeen = ui.revealSeen.has(idx);
  ui.revealSeen.add(idx);

  const total = ui.revealQueue.length;
  const counter = $('#reveal-counter');
  const dotsWrap = $('#reveal-dots');
  const skipBtn = $('#btn-reveal-skip');
  const nextBtn = $('#btn-reveal-next');
  const slot = $('#reveal-card-slot');
  slot.classList.toggle('swipeable', total > 1);
  slot.style.transform = '';
  slot.style.transition = '';

  if (total > 1) {
    counter.textContent = `${idx + 1} / ${total} · 左右滑动切换`;
    counter.classList.remove('hidden');
    skipBtn.classList.remove('hidden');
    nextBtn.textContent = idx < total - 1 ? '下一张' : '查看汇总';
    const dotCount = Math.min(total, 16);
    const currentDot = total <= 16 ? idx : Math.min(dotCount - 1, Math.round((idx / (total - 1)) * (dotCount - 1)));
    dotsWrap.innerHTML = Array.from({ length: dotCount }, (_, i) => {
      const targetIdx = total <= 16 ? i : Math.round((i / (dotCount - 1)) * (total - 1));
      const cls = i === currentDot ? 'rdot active current' : (i < currentDot ? 'rdot active' : 'rdot');
      return `<button type="button" class="${cls}" data-reveal-idx="${targetIdx}" aria-label="第 ${targetIdx + 1} 张"></button>`;
    }).join('');
    dotsWrap.querySelectorAll('.rdot').forEach((dotBtn) => {
      dotBtn.addEventListener('click', () => {
        const target = Number(dotBtn.dataset.revealIdx);
        if (!Number.isNaN(target) && target !== ui.revealIndex) {
          showRevealCard(target, { dir: target > ui.revealIndex ? 1 : -1 });
        }
      });
    });
    dotsWrap.classList.remove('hidden');
  } else {
    counter.classList.add('hidden');
    dotsWrap.classList.add('hidden');
    skipBtn.classList.add('hidden');
    nextBtn.textContent = '收下卡牌';
  }

  slot.innerHTML = '';
  const flipper = document.createElement('div');
  flipper.className = `card-flipper rarity-glow-${card.rarity}`;

  // 3D physical card edge thickness slices strictly sandwiched between back (+3px) and front (-3px)!
  const edgeHtml = [1, 0, -1]
    .map((z) => `<div class="card-edge-slice edge-${card.rarity}" style="transform:translateZ(${z}px)"></div>`)
    .join('');

  const back = document.createElement('div');
  back.className = `card-back-face rarity-back-${card.rarity}`;
  back.innerHTML = `
    <div class="cb-filigree"></div>
    <div class="cb-inner">
      <div class="cb-ring">
        <svg viewBox="0 0 64 64" width="54" height="54" aria-hidden="true">
          <path d="M16 50 L48 14 M48 50 L16 14" stroke="#fde68a" stroke-width="3" stroke-linecap="round"/>
          <path d="M32 16 L46 23 V35 C46 44, 39 50, 32 53 C25 50, 18 44, 18 35 V23 Z" fill="rgba(20,14,34,0.85)" stroke="#fde68a" stroke-width="2.2"/>
          <polygon points="32,26 34.5,32 41,32.5 36,36.5 37.5,43 32,39.5 26.5,43 28,36.5 23,32.5 29.5,32" fill="#fde68a"/>
        </svg>
      </div>
      <div class="cb-title">百万雄兵</div>
      <div class="cb-rarity-hint">${card.rarity}</div>
    </div>
  `;

  const front = document.createElement('div');
  front.className = 'card-front-face';
  const cardEl = createFullCardElement(card, {
    onStatClick: inspectStat,
    onTalentClick: inspectTalent,
    onMoreTalentsClick: openAllTalentsModal,
    onScoreClick: inspectScore,
    onMedalClick: inspectMedal,
    medalCapPct: getPlayerMedalCapPct(state),
  });
  // Diagonal metallic light-sweep overlay triggered right as front face reveals!
  const sweep = document.createElement('div');
  sweep.className = `flip-glare-sweep sweep-${card.rarity}`;
  cardEl.querySelector('.card-shell')?.appendChild(sweep);

  // UR holographic dissolve veil
  let dissolveVeil = null;
  if (card.rarity === 'UR') {
    dissolveVeil = document.createElement('div');
    dissolveVeil.className = 'ur-dissolve-veil';
    cardEl.querySelector('.card-shell')?.appendChild(dissolveVeil);
  }

  front.appendChild(cardEl);

  flipper.innerHTML = edgeHtml;
  flipper.appendChild(back);
  flipper.appendChild(front);
  slot.appendChild(flipper);

  // Per-Rarity Reveal Ceremonies with 3D pitch, light-sweep, camera thump & idle sway!
  const gsap = window.gsap;
  const backdrop = overlay.querySelector('.reveal-backdrop');
  const stage = overlay.querySelector('.reveal-stage');
  const layer = $('#reveal-fx-layer');
  layer.innerHTML = '';

  const dimAlpha = { N: 0.45, R: 0.56, SR: 0.70, SSR: 0.80, UR: 0.90 }[card.rarity] || 0.55;
  if (backdrop) backdrop.style.background = `rgba(16, 11, 24, ${dimAlpha})`;

  if (alreadySeen) {
    sound.playClick();
    front.style.visibility = 'visible';
    back.style.visibility = 'hidden';
    if (gsap) {
      gsap.set(flipper, { rotateY: 180, rotateX: 0 });
      const slideX = dir !== 0 ? dir * 56 : 0;
      gsap.fromTo(
        flipper,
        { x: slideX, opacity: 0.4, scale: 0.96 },
        {
          x: 0,
          opacity: 1,
          scale: 1,
          duration: 0.22,
          ease: 'power2.out',
          onComplete: () => flipper.classList.add('settled-sway'),
        }
      );
    } else {
      flipper.classList.add('flipped');
    }
    return;
  }

  sound.playFlip();
  if (gsap) {
    // Strictly swap front/back visibility at 90deg edge-on so mirrored card NEVER bleeds
    const syncFaceVisibility = () => {
      const deg = Number(gsap.getProperty(flipper, 'rotateY')) || 0;
      const showingFront = Math.cos((deg * Math.PI) / 180) < 0;
      front.style.visibility = showingFront ? 'visible' : 'hidden';
      back.style.visibility = showingFront ? 'hidden' : 'visible';
    };

    const triggerFrontGlareAndIdle = (withThump = false) => {
      sweep.classList.add('go');
      if (withThump && stage) {
        gsap.fromTo(stage, { y: 0 }, { y: 4, duration: 0.06, yoyo: true, repeat: 3, ease: 'power1.inOut' });
      }
      // Subtle floating 3D sway once settled
      flipper.classList.add('settled-sway');
    };

    const tl = gsap.timeline();

    if (card.rarity === 'N') {
      gsap.set(flipper, { rotateY: 180, rotateX: 8 });
      syncFaceVisibility();
      tl.fromTo(
        flipper,
        { y: 38, scale: 0.92, opacity: 0, rotateX: 12 },
        {
          y: 0, scale: 1, opacity: 1, rotateX: 0, duration: 0.52, ease: 'power3.out',
          onStart: () => sound.playRarity('N'),
          onComplete: () => triggerFrontGlareAndIdle(false),
        }
      );
    } else if (card.rarity === 'R') {
      gsap.set(flipper, { rotateY: 0, rotateX: 14 });
      syncFaceVisibility();
      tl.fromTo(
        flipper,
        { y: 65, scale: 0.80, opacity: 0, rotateY: 0, rotateX: 16 },
        {
          y: 0, scale: 1, opacity: 1, rotateY: 180, rotateX: 0, duration: 0.96, ease: 'back.out(1.25)',
          onUpdate: syncFaceVisibility,
          onComplete: () => {
            syncFaceVisibility();
            triggerFrontGlareAndIdle(false);
          },
          onStart: () => {
            setTimeout(() => {
              sound.playRarity('R');
              spawnCeremonyFX('R', layer);
              triggerRarityConfetti('R');
            }, 380);
          },
        }
      );
    } else if (card.rarity === 'SR') {
      gsap.set(flipper, { rotateY: -180, rotateX: 20 });
      syncFaceVisibility();
      spawnCeremonyFX('SR', layer);
      tl.fromTo(
        flipper,
        { y: 125, scale: 0.58, opacity: 0, rotateY: -180, rotateX: 22 },
        {
          y: 0, scale: 1, opacity: 1, rotateY: 180, rotateX: 0, duration: 1.28, ease: 'back.out(1.22)',
          onUpdate: syncFaceVisibility,
          onComplete: () => {
            syncFaceVisibility();
            triggerFrontGlareAndIdle(true);
          },
          onStart: () => {
            setTimeout(() => {
              sound.playRarity('SR');
              triggerRarityConfetti('SR');
            }, 620);
          },
        }
      );
    } else {
      // SSR / UR: Dramatic Splash + 540° Bloom-Spin + Impact Thump + UR Holographic Dissolve Veil!
      const splash = document.createElement('div');
      splash.className = `rarity-splash splash-${card.rarity}`;
      splash.textContent = card.rarity;
      layer.appendChild(splash);

      gsap.set(flipper, { opacity: 0, scale: 0.38, y: 95, rotateY: -360, rotateX: 24 });
      syncFaceVisibility();

      tl.fromTo(splash, { scale: 0.45, opacity: 0 }, { scale: 1.18, opacity: 1, duration: 0.42, ease: 'back.out(1.8)' })
        .to(splash, { scale: 1.55, opacity: 0, duration: 0.38, delay: 0.42, ease: 'power2.in', onComplete: () => splash.remove() })
        .to(flipper, {
          y: 0,
          scale: 1,
          opacity: 1,
          rotateY: 180,
          rotateX: 0,
          duration: 1.4,
          ease: 'back.out(1.18)',
          onUpdate: syncFaceVisibility,
          onStart: () => {
            sound.playRarity(card.rarity);
            spawnCeremonyFX(card.rarity, layer);
            triggerRarityConfetti(card.rarity);
          },
          onComplete: () => {
            syncFaceVisibility();
            triggerFrontGlareAndIdle(true);
            if (dissolveVeil) {
              dissolveVeil.classList.add('dissolve');
              setTimeout(() => dissolveVeil.remove(), 1250);
            }
          },
        }, '-=0.22');
    }
  } else {
    front.style.visibility = 'visible';
    back.style.visibility = 'hidden';
    flipper.classList.add('flipped');
    sound.playRarity(card.rarity);
    spawnCeremonyFX(card.rarity, layer);
    triggerRarityConfetti(card.rarity);
  }
}

function finishReveal(showBatchSummary = false) {
  $('#reveal-overlay').classList.add('hidden');
  ui.openingBusy = false;

  const meta = ui.revealMeta;
  renderAll();

  if (meta?.leveledUp) {
    showToast(`🎉 统帅升级至 Lv ${meta.newLevel}！获得升级宝箱 ×${meta.chestsGained}`, 'gold');
    if ((meta.prevLevel || 0) < TROPHIES_UNLOCK_LEVEL && meta.newLevel >= TROPHIES_UNLOCK_LEVEL) {
      showToast('🏆 军功成就系统已解锁！', 'gold');
    }
  }
  if (state.level >= TROPHIES_UNLOCK_LEVEL && meta?.newlyUnlockedTrophies?.length) {
    for (const tr of meta.newlyUnlockedTrophies.slice(0, 2)) {
      showToast(`🏆 达成成就「${tr.track.title}」！`, 'gold');
    }
  }
  const promotedCards = (ui.revealQueue || []).filter((c) => c?.medalPromoted);
  if (promotedCards.length === 1) {
    const pc = promotedCards[0];
    const pm = getCardMedalInfo(pc, getPlayerMedalCapPct(state));
    showToast(`🎖️ 勋阶晋升！「${pc.name}」升至 ${pm.name}（+${pm.bonusPct}%）`, 'gold');
  } else if (promotedCards.length > 1) {
    showToast(`🎖️ 本次共有 ${promotedCards.length} 位名将晋升勋阶！`, 'gold');
  }
  persistState();

  if (showBatchSummary && ui.revealQueue.length > 1) {
    openBatchSummaryModal(ui.revealQueue, meta);
  }
}

function openBatchSummaryModal(cards, meta) {
  const sorted = [...cards].sort((a, b) => {
    const rd = RARITY_INDEX[b.rarity] - RARITY_INDEX[a.rarity];
    return rd !== 0 ? rd : b.score - a.score;
  });

  const wrap = document.createElement('div');
  wrap.className = 'batch-summary';
  wrap.innerHTML = `
    <div class="batch-stats-bar">
      <span>共获得 <strong>${cards.length}</strong> 名将领</span>
      <span>经验 <strong>+${meta?.xpGained || 0} XP</strong></span>
    </div>
    <div class="batch-grid"></div>
  `;
  const grid = wrap.querySelector('.batch-grid');
  const medalCapPct = getPlayerMedalCapPct(state);
  for (const c of sorted) {
    grid.appendChild(
      createCompactCardElement(c, {
        showNew: true,
        medalCapPct,
        onClick: (clicked) => {
          closeModal();
          openCardDetail(clicked, ui.tab);
        },
      })
    );
  }
  openModal('开包结算', wrap);
}

// Chest Opening: 1 click opens ALL accumulated chests at once!
function handleOpenChest() {
  if (state.chests <= 0) {
    const need = Math.max(1, LEVEL_CELLS - state.xp);
    showToast(`还差 ${need} 点经验升级即可获得免费宝箱！`);
    return;
  }
  const result = openAllChests(state);
  if (!result) return;
  persistState();

  sound.playChest();
  renderAll();

  // Animate flying reward pack (using the highest-tier pack pulled)
  const layer = $('#flight-layer');
  const flyer = document.createElement('div');
  flyer.className = 'flying-pack-fx';
  flyer.innerHTML = createPackVisualHTML(result.bestPackId, { mini: true });
  layer.appendChild(flyer);
  setTimeout(() => flyer.remove(), 950);

  if (result.count === 1) {
    const first = result.rewards[0];
    showToast(`🧰 开启宝箱！获得 ${first.packDef.name} ×1`, 'gold');
  } else {
    const summary = result.rewards
      .slice(0, 4)
      .map((r) => `${r.packDef.name}×${r.qty}`)
      .join('、');
    const more = result.rewards.length > 4 ? ` 等共 ${result.count} 个卡包` : '';
    showToast(`🧰 一键开启 ${result.count} 个宝箱！获得 ${summary}${more}`, 'gold');
  }
}

// ============================================================
// COLLECTION VIEW (Binder + Stats + Detail Subview)
// ============================================================
function renderCollection() {
  refreshHistoricalSavedCards(state, { syncCloud: true });
  const listMode = $('#collection-list-mode');
  const detailMode = $('#collection-detail-mode');

  if (ui.detailCardUid) {
    const card = state.cards.find((c) => c.uid === ui.detailCardUid);
    if (!card) {
      ui.detailCardUid = null;
    } else {
      listMode.classList.add('hidden');
      detailMode.classList.remove('hidden');
      renderCardDetail(card);
      return;
    }
  }

  listMode.classList.remove('hidden');
  detailMode.classList.add('hidden');

  const favCount = state.cards.filter((c) => c.favorite).length;
  $('#collection-meta').textContent = `${state.cards.length} 张卡牌 · ${favCount} 收藏`;

  const uniqueHist = new Set(state.cards.filter((c) => c.historical).map((c) => c.id)).size;
  $('#historical-count-pill').textContent = `${uniqueHist} / ${HISTORICAL_GENERALS.length}`;

  // Sync toggle active classes
  $('#filter-scope-all').classList.toggle('active', ui.collectionScope === 'all');
  $('#filter-scope-fav').classList.toggle('active', ui.collectionScope === 'fav');
  const smScopeBtn = $('#filter-scope-starmap');
  if (smScopeBtn) smScopeBtn.classList.toggle('active', ui.collectionScope === 'starmap');
  $('#btn-filter-historical').classList.toggle('active', ui.collectionHistorical);
  $('#btn-toggle-stats').classList.toggle('active', ui.collectionStatsOpen);
  $$('.rarity-pill').forEach((p) => {
    p.classList.toggle('active', ui.collectionRarity === p.dataset.rarity);
  });

  const isStarMap = ui.collectionScope === 'starmap';
  const filterControls = $('#collection-filter-controls');
  const statsPanel = $('#collection-stats-panel');
  const starMapPanel = $('#collection-starmap-panel');
  const grid = $('#collection-grid');
  const empty = $('#collection-empty');

  if (filterControls) filterControls.classList.toggle('hidden', isStarMap);
  if (starMapPanel) starMapPanel.classList.toggle('hidden', !isStarMap);

  if (isStarMap) {
    statsPanel.classList.add('hidden');
    grid.classList.add('hidden');
    empty.classList.add('hidden');
    const mountStarMap = (smMod) => {
      if (ui.tab !== 'collection' || ui.collectionScope !== 'starmap') return;
      smMod.renderStarMapView(starMapPanel, state, {
        onInspectCard: (card) => openCardDetail(card, 'collection'),
        onToggleFav: (c, btn) => {
          sound.playClick();
          c.favorite = !c.favorite;
          btn.classList.toggle('active', c.favorite);
          btn.textContent = c.favorite ? '♥' : '♡';
          const unlocked = checkAndAwardTrophies(state);
          persistState();
          const fc = state.cards.filter((x) => x.favorite).length;
          $('#collection-meta').textContent = `${state.cards.length} 张卡牌 · ${fc} 收藏`;
          if (state.level >= TROPHIES_UNLOCK_LEVEL && unlocked.length) {
            showToast(`🏆 达成成就「${unlocked[0].track.title}」！`, 'gold');
          }
        },
        onMissingClick: (info) =>
          showToast(`尚未点亮该 ${info.rarity} 史实将星（${info.region} · ${info.era}），继续开包收集！`),
      });
    };
    if (_starmapMod) {
      mountStarMap(_starmapMod);
    } else {
      loadStarMapMod().then(mountStarMap);
    }
    return;
  }

  grid.classList.remove('hidden');

  // Stats expandable panel
  statsPanel.classList.toggle('hidden', !ui.collectionStatsOpen);
  if (ui.collectionStatsOpen) {
    renderCollectionStatsPanel(statsPanel, uniqueHist);
  }

  // Filter & Sort cards
  const q = ui.collectionSearch.trim().toLowerCase();
  let filtered = state.cards.filter((c) => {
    if (ui.collectionScope === 'fav' && !c.favorite) return false;
    if (ui.collectionRarity && c.rarity !== ui.collectionRarity) return false;
    if (ui.collectionHistorical && !c.historical) return false;
    if (q) {
      const hay = `${c.name} ${c.subName || ''} ${c.period} ${c.faction} ${c.battle} ${formatSerial(c.id)} ${(c.talents || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  syncCardEffectiveScores(state);
  const colMedalCap = getPlayerMedalCapPct(state);
  const effOf = (c) => (typeof c.effectiveScore === 'number' ? c.effectiveScore : getEffectiveCardScore(c, colMedalCap));

  filtered.sort((a, b) => {
    const s = ui.collectionSort;
    if (s === 'serial') return (a.id || 0) - (b.id || 0);
    if (s === 'newest') return (b.obtainedAt || 0) - (a.obtainedAt || 0);
    if (s === 'oldest') return (a.obtainedAt || 0) - (b.obtainedAt || 0);
    if (s === 'score') {
      const diff = effOf(b) - effOf(a);
      if (Math.abs(diff) > 1e-6) return diff;
      return (b.score || 0) - (a.score || 0) || (a.id || 0) - (b.id || 0);
    }
    if (s === 'medal') {
      const ma = getCardMedalInfo(a, colMedalCap);
      const mb = getCardMedalInfo(b, colMedalCap);
      if (mb.bonusPct !== ma.bonusPct) return mb.bonusPct - ma.bonusPct;
      if (mb.copies !== ma.copies) return mb.copies - ma.copies;
      const diff = effOf(b) - effOf(a);
      if (Math.abs(diff) > 1e-6) return diff;
      return (a.id || 0) - (b.id || 0);
    }
    if (s === 'rarity') {
      const rd = RARITY_INDEX[b.rarity] - RARITY_INDEX[a.rarity];
      if (rd !== 0) return rd;
      const diff = effOf(b) - effOf(a);
      if (Math.abs(diff) > 1e-6) return diff;
      return (a.id || 0) - (b.id || 0);
    }
    if (s.startsWith('stat_')) {
      const k = s.slice(5);
      return (b.stats[k] || 0) - (a.stats[k] || 0);
    }
    return 0;
  });

  grid.innerHTML = '';

  if (filtered.length === 0) {
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  const frag = document.createDocumentFragment();
  for (const card of filtered.slice(0, 180)) {
    frag.appendChild(
      createCompactCardElement(card, {
        medalCapPct: colMedalCap,
        onClick: (c) => openCardDetail(c, 'collection'),
        onToggleFav: (c, btn) => {
          sound.playClick();
          c.favorite = !c.favorite;
          btn.classList.toggle('active', c.favorite);
          btn.textContent = c.favorite ? '♥' : '♡';
          const unlocked = checkAndAwardTrophies(state);
          persistState();
          const fc = state.cards.filter((x) => x.favorite).length;
          $('#collection-meta').textContent = `${state.cards.length} 张卡牌 · ${fc} 收藏`;
          if (state.level >= TROPHIES_UNLOCK_LEVEL && unlocked.length) {
            const tr = unlocked[0];
            showToast(`🏆 达成成就「${tr.track.title}」！`, 'gold');
          }
        },
      })
    );
  }
  grid.appendChild(frag);
}

function renderCollectionStatsPanel(container, uniqueHist) {
  const histPct = ((uniqueHist / HISTORICAL_GENERALS.length) * 100).toFixed(1);
  const counts = { N: 0, R: 0, SR: 0, SSR: 0, UR: 0 };
  state.cards.forEach((c) => {
    if (counts[c.rarity] !== undefined) counts[c.rarity]++;
  });

  const bestOf = (fn) => {
    if (!state.cards.length) return null;
    return state.cards.reduce((best, c) => (fn(c) > fn(best) ? c : best), state.cards[0]);
  };

  const champions = [
    { label: '最高总评', card: bestOf((c) => c.score), val: (c) => c.score },
    { label: '统帅之最', card: bestOf((c) => c.stats.command), val: (c) => c.stats.command },
    { label: '武勇之最', card: bestOf((c) => c.stats.valor), val: (c) => c.stats.valor },
    { label: '谋略之最', card: bestOf((c) => c.stats.strategy), val: (c) => c.stats.strategy },
    { label: '天运之最', card: bestOf((c) => c.stats.fortune), val: (c) => c.stats.fortune },
  ].filter((x) => x.card);

  container.innerHTML = `
    <div class="sp-block">
      <div class="sp-row-head">
        <span>🏛 史实名将收集进度</span>
        <strong>${uniqueHist} / ${HISTORICAL_GENERALS.length} (${histPct}%)</strong>
      </div>
      <div class="sp-progress-bar"><div class="sp-progress-fill" style="width:${histPct}%"></div></div>
    </div>

    <div class="sp-block">
      <div class="sp-label">稀有度分布</div>
      <div class="sp-rarity-grid">
        ${RARITIES.map((r) => `
          <div class="sp-rar-cell">
            <span class="mini-rar rar-${r.key}">${r.key}</span>
            <strong>${counts[r.key]}</strong>
          </div>
        `).join('')}
      </div>
    </div>

    ${
      champions.length
        ? `
      <div class="sp-block">
        <div class="sp-label">军团之最（点击查看）</div>
        <div class="sp-champions">
          ${champions
            .map(
              (ch) => `
            <button type="button" class="champ-chip" data-uid="${ch.card.uid}">
              <span class="champ-lbl">${ch.label}</span>
              <span class="champ-name">${ch.card.name}</span>
              <strong class="champ-val txt-${ch.card.rarity}">${ch.val(ch.card)}</strong>
            </button>
          `
            )
            .join('')}
        </div>
      </div>`
        : ''
    }
  `;

  container.querySelectorAll('.champ-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const card = state.cards.find((c) => c.uid === btn.dataset.uid);
      if (card) openCardDetail(card, 'collection');
    });
  });
}

function renderCardDetail(card) {
  $('#btn-detail-back').textContent = '← 返回';
  const favBtn = $('#btn-detail-fav');
  favBtn.textContent = card.favorite ? '♥' : '♡';
  favBtn.classList.toggle('active', card.favorite);

  const mount = $('#detail-card-mount');
  mount.innerHTML = '';
  mount.appendChild(
    createFullCardElement(card, {
      onStatClick: inspectStat,
      onTalentClick: inspectTalent,
      onMoreTalentsClick: openAllTalentsModal,
      onScoreClick: inspectScore,
      onMedalClick: inspectMedal,
      medalCapPct: getPlayerMedalCapPct(state),
    })
  );
}

function openShareCardModal(card) {
  sound.playClick();
  const code = encodeShareCode(card);
  const wrap = document.createElement('div');
  wrap.className = 'share-modal';
  wrap.innerHTML = `
    <p class="modal-lead">将此分享码发送给好友，好友可在底部「🎁 赠礼」中兑换 <strong>${card.name}</strong>！</p>
    <div class="share-code-box">
      <input type="text" readonly value="${code}" id="share-code-input" />
      <button type="button" id="btn-copy-code" class="pill-btn-primary">复制</button>
    </div>
    <div class="share-actions-row">
      <button type="button" id="btn-download-png" class="pill-btn-white">🖼️ 导出高清名将卡 PNG</button>
    </div>
  `;
  wrap.querySelector('#btn-copy-code').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code);
      showToast('已复制名将分享码！');
    } catch {
      wrap.querySelector('#share-code-input').select();
      document.execCommand('copy');
      showToast('已复制名将分享码！');
    }
  });
  wrap.querySelector('#btn-download-png').addEventListener('click', async () => {
    const dataUrl = await exportCardToPng(card);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `百万雄兵_${card.name}_NO${formatSerial(card.id)}.png`;
    a.click();
    showToast('名将卡图片已导出！');
  });
  openModal(`分享 · ${card.name}`, wrap);
}

// ============================================================
// FORMATION VIEW (布阵 — up to 5 decks, picks from full 图鉴)
// ============================================================
function renderFormation() {
  if (!Array.isArray(state.decks) || state.decks.length === 0) {
    state.decks = [{ id: 'deck_1', name: '我的百万雄兵', slots: [null, null, null, null, null] }];
  }
  const isSandbox = ui.formationMode === 'sandbox';
  const isSpar = ui.formationMode === 'spar';
  const decksBtn = $('#formation-mode-decks');
  const sbBtn = $('#formation-mode-sandbox');
  const sparBtn = $('#formation-mode-spar');
  if (decksBtn) decksBtn.classList.toggle('active', !isSandbox && !isSpar);
  if (sbBtn) sbBtn.classList.toggle('active', isSandbox);
  if (sparBtn) sparBtn.classList.toggle('active', isSpar);

  const hofContainer = $('#formation-hof-panel');
  const deckContainer = $('#formation-deck-panel');
  const sbContainer = $('#formation-sandbox-panel');
  const sparContainer = $('#formation-spar-panel');

  if (hofContainer) hofContainer.classList.toggle('hidden', isSandbox || isSpar);
  if (deckContainer) deckContainer.classList.toggle('hidden', isSandbox || isSpar);
  if (sbContainer) sbContainer.classList.toggle('hidden', !isSandbox);
  if (sparContainer) sparContainer.classList.toggle('hidden', !isSpar);

  if (isSpar) {
    $('#formation-summary').textContent = ui.sparMode === 'defend' ? '配置守擂' : '好友切磋';
    const fMeta = $('#view-formation .section-meta');
    if (fMeta) {
      fMeta.textContent = ui.sparMode === 'defend'
        ? '预览守擂阵容在今日天命与机缘下的全部加成并生成阵营码'
        : '输入对方阵营码，复用今日天命与机缘手动切磋';
    }
    const mountSpar = (sbMod) => {
      if (ui.tab !== 'formation' || ui.formationMode !== 'spar') return;
      sbMod.renderSparView(sparContainer, state, {
        sparMode: ui.sparMode,
        onSwitchSparMode: (mode) => {
          sound.playClick();
          ui.sparMode = mode === 'defend' ? 'defend' : 'attack';
          renderFormation();
        },
        friendSession: ui.friendChallenge,
        onLoadCode: (res) => {
          sound.playClick();
          const sb = sbMod.ensureSandboxState(state);
          const prevSlots = ui.friendChallenge?.slots;
          ui.friendChallenge = {
            data: res,
            slots: Array.isArray(prevSlots) && prevSlots.length === 5
              ? [...prevSlots]
              : (Array.isArray(sb.slots) && sb.slots.length === 5 ? [...sb.slots] : [null, null, null, null, null]),
            lastReport: null,
          };
          showToast(`已载入对方阵营（${res.rawCode}），请手动调阵切磋！`, 'gold');
          renderFormation();
        },
        onClearCode: () => {
          sound.playClick();
          ui.friendChallenge = null;
          renderFormation();
        },
        onImportMyDeck: (deckIdx) => {
          const deck = state.decks?.[deckIdx];
          if (!deck) return;
          sound.playClick();
          const sb = sbMod.ensureSandboxState(state);
          sb.sparDefendSlots = Array.isArray(deck.slots) && deck.slots.length === 5
            ? [...deck.slots]
            : [null, null, null, null, null];
          persistState();
          showToast(`已载入「${deck.name || `第${deckIdx + 1}军团`}」至守擂阵容`, 'gold');
          renderFormation();
        },
        onCopyDefendCode: async (code) => {
          sound.playClick();
          try {
            await navigator.clipboard.writeText(code);
            showToast(`已复制守擂阵营码：${code}`, 'gold');
          } catch {
            openModal(
              '复制守擂阵营码',
              `<div class="friend-code-modal"><p class="modal-lead">请复制下方阵营码发送给好友（好友进入「布阵 → 切磋琢磨」粘贴即可应战）：</p><input type="text" class="sb-spar-input" readonly value="${escapeHTML(code)}" /></div>`
            );
          }
        },
        onSaveDefendToDecks: async (slotUids) => {
          const deckMod = await loadDeckMod();
          sound.playClick();
          if (state.decks.length >= deckMod.MAX_DECKS) {
            showToast(`最多可保存 ${deckMod.MAX_DECKS} 套阵容，请先在「我的阵容」中删除旧阵容`);
            return;
          }
          const cnNums = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
          const nextNum = state.decks.length + 1;
          state.decks.push({
            id: `deck_${Date.now()}`,
            name: `守擂第${cnNums[nextNum - 1] || nextNum}阵`,
            slots: [...slotUids],
          });
          persistState();
          showToast(`已保存至「我的阵容」（${state.decks.length} / ${deckMod.MAX_DECKS}）`, 'gold');
          renderFormation();
        },
        onPickSlot: (slotIdx, challenge) => openSandboxPickerModal(slotIdx, challenge),
        onInspectEnemyCard: (enemyCard, role, buffInfo) => openSandboxCardPreviewModal(enemyCard, `对方 · ${role.label}`, buffInfo),
        onInspectPlayerSlot: (slotIdx, card, challenge, buffInfo) => openSandboxPlayerSlotModal(slotIdx, card, challenge, buffInfo),
        onToast: (msg, type) => showToast(msg, type),
        onWinCelebration: () => {
          sound.playRarity('UR');
          triggerRarityConfetti('UR');
        },
        onShowBattleReport: (report, opts) => openSandboxBattleReportModal(report, opts),
        onShowRules: (challenge) => {
          sound.playClick();
          openModal('沙盘演武 · 加成规则', sbMod.createSandboxRulesModalContent(challenge), { wide: true });
        },
      });
    };
    if (_sandboxMod) {
      mountSpar(_sandboxMod);
    } else {
      loadSandboxMod().then(mountSpar);
    }
    return;
  }

  if (isSandbox) {
    $('#formation-summary').textContent = '每日破阵';
    const fMeta = $('#view-formation .section-meta');
    if (fMeta) fMeta.textContent = '五将对位破阵，巧用天命与机缘';
    const mountSandbox = (sbMod) => {
      if (ui.tab !== 'formation' || ui.formationMode !== 'sandbox') return;
      sbMod.renderSandboxView(sbContainer, state, {
        onPickSlot: (slotIdx, challenge) => openSandboxPickerModal(slotIdx, challenge),
        onInspectEnemyCard: (enemyCard, role, buffInfo) => openSandboxCardPreviewModal(enemyCard, `敌阵 · ${role.label}`, buffInfo),
        onInspectPlayerSlot: (slotIdx, card, challenge, buffInfo) => openSandboxPlayerSlotModal(slotIdx, card, challenge, buffInfo),
        onStateChanged: () => {
          persistState();
          renderChrome();
          renderHome();
        },
        onToast: (msg, type) => showToast(msg, type),
        onWinCelebration: () => {
          sound.playRarity('UR');
          triggerRarityConfetti('UR');
        },
        onShowBattleReport: (report, opts) => openSandboxBattleReportModal(report, opts),
        onShowRules: (challenge) => {
          sound.playClick();
          openModal('沙盘演武 · 加成规则', sbMod.createSandboxRulesModalContent(challenge), { wide: true });
        },
        onOpenSmartPresets: (presets) => {
          sound.playClick();
          const content = sbMod.createSmartPresetsModalContent(presets, {
            onSelectPreset: (preset) => {
              sound.playClick();
              const sb = sbMod.ensureSandboxState(state);
              sb.slots = [...preset.uids];
              sb.lastReport = null;
              persistState();
              closeModal();
              showToast(`已选用「${preset.name}」`, 'gold');
              renderFormation();
            },
          });
          openModal('智能配阵方案', content, { wide: true });
        },
        onPromptClaimReward: (_sb, report) => openSandboxRewardClaimModal(report),
      });
    };
    if (_sandboxMod) {
      mountSandbox(_sandboxMod);
    } else {
      loadSandboxMod().then(mountSandbox);
    }
    return;
  }

  const mountDecks = (deckMod) => {
    if (ui.tab !== 'formation' || ui.formationMode === 'sandbox') return;
    $('#formation-summary').textContent = `${state.decks.length} / ${deckMod.MAX_DECKS} 阵容`;
    const fMeta = $('#view-formation .section-meta');
    if (fMeta) fMeta.textContent = '遴选五将排兵布阵，生成专属海报';

    if (hofContainer) {
      deckMod.renderHallOfFame(hofContainer, state, {
        expandedStats: ui.hofExpanded,
        onToggleStat: (statKey) => {
          sound.playClick();
          if (ui.hofExpanded.has(statKey)) ui.hofExpanded.delete(statKey);
          else ui.hofExpanded.add(statKey);
          renderFormation();
        },
        onToggleAll: (expand) => {
          sound.playClick();
          ui.hofExpanded.clear();
          if (expand) {
            STATS.forEach((st) => ui.hofExpanded.add(st.key));
          }
          renderFormation();
        },
        onInspectCard: (uid) => {
          const card = state.cards.find((c) => c.uid === uid);
          if (card) openCardDetail(card, 'formation');
        },
      });
    }

    deckMod.renderFormationsView($('#formation-deck-panel'), state, {
      onPickSlot: (deckIdx, slotIdx) => openDeckPickerModal(deckIdx, slotIdx),
      onRemoveSlot: (deckIdx, slotIdx) => {
        sound.playClick();
        if (state.decks[deckIdx]) {
          state.decks[deckIdx].slots[slotIdx] = null;
          persistState();
          renderFormation();
        }
      },
      onInspectCard: (c) => openCardDetail(c, 'formation'),
      onRenameDeck: (deckIdx, name) => {
        if (state.decks[deckIdx]) {
          state.decks[deckIdx].name = name;
          persistState();
          showToast(`阵容名称已更新为「${name}」`);
        }
      },
      onDeleteDeck: (deckIdx) => {
        if (state.decks.length <= 1) return;
        sound.playClick();
        const removed = state.decks.splice(deckIdx, 1)[0];
        persistState();
        renderFormation();
        showToast(`已删除阵容「${removed?.name || ''}」`);
      },
      onAddDeck: () => {
        if (state.decks.length >= deckMod.MAX_DECKS) return;
        sound.playClick();
        const cnNums = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
        const nextNum = state.decks.length + 1;
        state.decks.push({
          id: `deck_${Date.now()}`,
          name: `第${cnNums[nextNum - 1] || nextNum}军团`,
          slots: [null, null, null, null, null],
        });
        persistState();
        renderFormation();
        showToast(`已新增阵容（${state.decks.length} / ${deckMod.MAX_DECKS}）`, 'gold');
      },
      onExportPng: (deckIdx) => openDeckPosterModal(deckIdx),
      onGoHome: () => switchTab('home'),
    });
  };
  if (_deckMod) {
    mountDecks(_deckMod);
  } else {
    loadDeckMod().then(mountDecks);
  }
}

// Formation Picker Modal: pick ANY general from 图鉴 (with search & rarity filter!)
async function openDeckPickerModal(deckIdx, slotIdx) {
  sound.playClick();
  const deckMod = await loadDeckMod();
  const deck = state.decks[deckIdx];
  if (!deck) return;
  const role = deckMod.DECK_ROLES[slotIdx];
  syncCardEffectiveScores(state);
  const allCards = [...state.cards].sort(
    (a, b) => RARITY_INDEX[b.rarity] - RARITY_INDEX[a.rarity] || (b.effectiveScore ?? b.score) - (a.effectiveScore ?? a.score)
  );

  const wrap = document.createElement('div');
  wrap.className = 'deck-picker-modal';

  if (allCards.length === 0) {
    wrap.innerHTML = `
      <div class="empty-state" style="padding:24px 8px">
        <div class="empty-icon">⚔️</div>
        <p>图鉴中还没有任何将领！</p>
        <p style="font-size:0.8rem;margin-top:6px">请先回到主页开启卡包，召集将领后再来排兵布阵。</p>
        <button type="button" id="btn-picker-go-home" class="pill-btn-primary" style="margin-top:14px">去主页开包</button>
      </div>
    `;
    wrap.querySelector('#btn-picker-go-home').addEventListener('click', () => {
      closeModal();
      switchTab('home');
    });
    openModal(`选择${role.label}（来自图鉴）`, wrap);
    return;
  }

  let query = '';
  let rarityFilter = null;

  wrap.innerHTML = `
    <p class="modal-lead">为「<strong>${deck.name}</strong>」从图鉴收录的 <strong>${allCards.length}</strong> 位将领中选择 <strong>${role.icon} ${role.label}</strong>：</p>
    <div class="picker-filter-bar">
      <input type="search" id="picker-search" class="picker-search-input" placeholder="搜索姓名、阵营、战役..." autocomplete="off" />
      <div class="picker-rar-row">
        <button type="button" class="picker-rar-btn active" data-r="">全部</button>
        <button type="button" class="picker-rar-btn" data-r="UR">UR</button>
        <button type="button" class="picker-rar-btn" data-r="SSR">SSR</button>
        <button type="button" class="picker-rar-btn" data-r="SR">SR</button>
        <button type="button" class="picker-rar-btn" data-r="R">R</button>
        <button type="button" class="picker-rar-btn" data-r="N">N</button>
      </div>
    </div>
    <div class="deck-picker-grid" id="picker-cards-grid"></div>
  `;

  const grid = wrap.querySelector('#picker-cards-grid');

  const renderGrid = () => {
    grid.innerHTML = '';
    const q = query.trim().toLowerCase();
    const list = allCards.filter((c) => {
      if (rarityFilter && c.rarity !== rarityFilter) return false;
      if (q) {
        const hay = `${c.name} ${c.faction} ${c.period} ${c.battle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (list.length === 0) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;padding:24px 0">没有匹配的将领</div>`;
      return;
    }
    const deckPickerCap = getPlayerMedalCapPct(state);
    for (const card of list.slice(0, 80)) {
      const existingIdx = deck.slots.indexOf(card.uid);
      const el = createCompactCardElement(card, {
        medalCapPct: deckPickerCap,
        onClick: () => {
          sound.playClick();
          if (existingIdx !== -1 && existingIdx !== slotIdx) {
            deck.slots[existingIdx] = deck.slots[slotIdx] || null;
          }
          deck.slots[slotIdx] = card.uid;
          persistState();
          closeModal();
          renderFormation();
          showToast(`已将「${card.name}」编入${role.label}阵位！`, 'gold');
        },
      });
      if (existingIdx !== -1) {
        const tag = document.createElement('span');
        tag.className = 'picker-in-deck-tag';
        tag.textContent = existingIdx === slotIdx ? '当前阵位' : `已在${deckMod.DECK_ROLES[existingIdx].label}`;
        el.querySelector('.binder-portrait')?.appendChild(tag);
      }
      grid.appendChild(el);
    }
  };

  wrap.querySelector('#picker-search').addEventListener('input', (e) => {
    query = e.target.value;
    renderGrid();
  });
  wrap.querySelectorAll('.picker-rar-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      rarityFilter = btn.dataset.r || null;
      wrap.querySelectorAll('.picker-rar-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderGrid();
    });
  });

  renderGrid();
  openModal(`选择${role.label}（来自图鉴）`, wrap);
}

function renderSandboxBuffBar(buffInfo) {
  if (!buffInfo || !buffInfo.buffs?.length) return null;
  const bar = document.createElement('div');
  bar.className = 'sb-preview-buffs';
  bar.innerHTML = buffInfo.buffs
    .map((b) => `<span class="sb-ft-mini ${b.cls}">${escapeHTML(b.full)}</span>`)
    .join('');
  return bar;
}

// Sandbox Enemy Card Preview Modal (full native card + active Sandbox buffs!)
function openSandboxCardPreviewModal(card, title, buffInfo = null) {
  sound.playClick();
  const wrap = document.createElement('div');
  wrap.className = 'sb-preview-modal';
  const buffBar = renderSandboxBuffBar(buffInfo);
  if (buffBar) wrap.appendChild(buffBar);
  wrap.appendChild(
    createFullCardElement(card, {
      onStatClick: inspectStat,
      onTalentClick: inspectTalent,
      onMoreTalentsClick: openAllTalentsModal,
      onScoreClick: inspectScore,
      onMedalClick: inspectMedal,
      medalCapPct: getPlayerMedalCapPct(state),
    })
  );
  openModal(title, wrap, { wide: true });
}

// Sandbox Player Slot Modal: active buffs + swap/remove buttons + full card
async function openSandboxPlayerSlotModal(slotIdx, card, challenge, buffInfo = null) {
  sound.playClick();
  const sbMod = await loadSandboxMod();
  const role = sbMod.SANDBOX_ROLES[slotIdx];
  const wrap = document.createElement('div');
  wrap.className = 'sb-preview-modal';

  const actions = document.createElement('div');
  actions.className = 'sb-preview-actions';
  actions.innerHTML = `
    <button type="button" id="sb-prev-swap" class="pill-btn-primary">更换将领</button>
    <button type="button" id="sb-prev-remove" class="pill-btn-white">卸下</button>
  `;
  actions.querySelector('#sb-prev-swap').addEventListener('click', () => {
    closeModal();
    openSandboxPickerModal(slotIdx, challenge);
  });
  actions.querySelector('#sb-prev-remove').addEventListener('click', () => {
    sound.playClick();
    if (challenge?.isDefendPreview) {
      const sb = sbMod.ensureSandboxState(state);
      if (!Array.isArray(sb.sparDefendSlots) || sb.sparDefendSlots.length !== 5) sb.sparDefendSlots = [null, null, null, null, null];
      sb.sparDefendSlots[slotIdx] = null;
      persistState();
    } else if (challenge?.isFriendChallenge && ui.friendChallenge) {
      ui.friendChallenge.slots[slotIdx] = null;
      ui.friendChallenge.lastReport = null;
    } else {
      const sb = sbMod.ensureSandboxState(state);
      sb.slots[slotIdx] = null;
      sb.lastReport = null;
      persistState();
    }
    closeModal();
    renderFormation();
  });
  wrap.appendChild(actions);

  const buffBar = renderSandboxBuffBar(buffInfo);
  if (buffBar) wrap.appendChild(buffBar);

  wrap.appendChild(
    createFullCardElement(card, {
      onStatClick: inspectStat,
      onTalentClick: inspectTalent,
      onMoreTalentsClick: openAllTalentsModal,
      onScoreClick: inspectScore,
      onMedalClick: inspectMedal,
      medalCapPct: getPlayerMedalCapPct(state),
    })
  );
  openModal(`我方 · ${role.label}`, wrap, { wide: true });
}

// Sandbox Battle Report Popup Modal (rounds revealed one by one)
async function openSandboxBattleReportModal(report, { animate = true, canClaimReward = false } = {}) {
  sound.playClick();
  const sbMod = await loadSandboxMod();
  const content = sbMod.createSandboxReportModalContent(report, {
    animate,
    canClaimReward,
    onRoundReveal: (round) => {
      if (round.result === 'win' || (!round.result && round.win)) {
        sound.playFlip();
      } else if (round.result === 'draw') {
        sound.playTone(392, 0.1, 'sine', 0.05);
      } else {
        sound.playTone(220, 0.1, 'triangle', 0.055);
      }
    },
    onRevealComplete: (rep) => {
      if (rep.victory) {
        sound.playRarity('UR');
        triggerRarityConfetti('UR');
      } else if (rep.outcome === 'draw') {
        sound.playTone(330, 0.14, 'sine', 0.055);
      } else {
        sound.playTone(185, 0.18, 'sine', 0.06);
      }
    },
    onClaimReward: () => {
      openSandboxRewardClaimModal(report);
    },
    onClose: () => {
      closeModal();
    },
  });
  openModal('沙盘推演战报', content, { wide: true });
}

// Sandbox First-Win & Sunday Full-Attendance Reward Popup Modal (manual claim of 金包 ×1 + 周日全勤 幸运包 ×1)
async function openSandboxRewardClaimModal(report) {
  const sbMod = await loadSandboxMod();
  const sb = sbMod.ensureSandboxState(state);
  const dailyPending = sb.wonDate === sb.date && sb.rewardClaimedDate !== sb.date;
  const streakPending = sbMod.isSandboxStreakRewardPending(state);
  const wrap = document.createElement('div');
  wrap.className = 'sb-reward-modal';
  const scoreTxt = report ? `${report.myWins} : ${report.enemyWins}` : '大捷';

  const packsHtml = [
    dailyPending ? `<div class="sb-rew-pack">${createPackVisualHTML('goldLegends', { mini: true })}</div>` : '',
    streakPending ? `<div class="sb-rew-pack">${createPackVisualHTML('lucky', { mini: true })}</div>` : '',
  ]
    .filter(Boolean)
    .join('');

  const itemsHtml = [
    dailyPending ? `<div class="sb-rew-item">传奇名将金包 ×1</div>` : '',
    streakPending ? `<div class="sb-rew-item sb-rew-lucky">本周 7 天全勤 · 幸运包 ×1</div>` : '',
  ]
    .filter(Boolean)
    .join('');

  const titleTxt =
    streakPending && dailyPending
      ? '破阵首胜 & 周日全勤达成'
      : streakPending
      ? '周日全勤达成'
      : `沙盘破阵首胜（${scoreTxt}）`;

  const btnTxt =
    streakPending && dailyPending
      ? '全部领取（金包 + 幸运包）'
      : streakPending
      ? '领取周日全勤幸运包'
      : '领取传奇名将金包';

  wrap.innerHTML = `
    <div class="sb-rew-packs-row">${packsHtml || `<div class="sb-rew-pack">${createPackVisualHTML('goldLegends', { mini: true })}</div>`}</div>
    <h4 class="sb-rew-title">${titleTxt}</h4>
    <p class="sb-rew-desc">${streakPending ? '周一至周日 7 天全勤破阵！周日结算额外获赠稀世幸运包！' : '恭喜击溃今日守擂敌阵！请点击下方按钮领取今日首胜奖励：'}</p>
    <div class="sb-rew-items-list">${itemsHtml || `<div class="sb-rew-item">传奇名将金包 ×1</div>`}</div>
    <button type="button" id="sb-btn-do-claim" class="pill-btn-primary sb-rew-btn">${btnTxt}</button>
  `;
  wrap.querySelector('#sb-btn-do-claim').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (btn.disabled) return;
    btn.disabled = true;
    const res = sbMod.claimSandboxDailyReward(state);
    if (res?.claimedDaily || res?.claimedStreak) {
      persistState();
      sound.playChest?.();
      triggerRarityConfetti('UR');
      const parts = [];
      if (res.claimedDaily) parts.push('传奇名将金包 ×1');
      if (res.claimedStreak) parts.push('幸运包 ×1');
      showToast(`已领取 ${parts.join(' + ')}`, 'gold');
    }
    closeModal();
    renderAll();
  });
  openModal(streakPending ? '周日全勤奖励' : '今日首胜奖励', wrap);
}

// Sandbox Picker Modal: pick ANY owned card with ALL live buffs (司职/机缘/兵种克制/战区协同/时代协同/全司职) & expected power
async function openSandboxPickerModal(slotIdx, challenge) {
  sound.playClick();
  const sbMod = await loadSandboxMod();
  const sb = sbMod.ensureSandboxState(state);
  const isDefend = Boolean(challenge?.isDefendPreview);
  if (isDefend && (!Array.isArray(sb.sparDefendSlots) || sb.sparDefendSlots.length !== 5)) {
    sb.sparDefendSlots = [null, null, null, null, null];
  }
  const isFriend = !isDefend && Boolean(challenge?.isFriendChallenge && ui.friendChallenge);
  const activeSlots = isDefend ? sb.sparDefendSlots : (isFriend ? ui.friendChallenge.slots : sb.slots);
  const role = sbMod.SANDBOX_ROLES[slotIdx];
  const enemy = isDefend ? null : (challenge.enemySlots?.[slotIdx]?.card || null);
  const enemyFeat = enemy ? getGeneralFeatures(enemy) : null;
  const enemyBrLabel = enemyFeat ? (getFeatureMeta(`branch:${enemyFeat.branch}`)?.label || '') : '';
  const otherUids = new Set(activeSlots.filter((u, i) => u && i !== slotIdx));

  const evalMap = new Map();
  for (const c of state.cards) {
    evalMap.set(c.uid, sbMod.evaluatePickerCandidate(c, slotIdx, activeSlots, state.cards, challenge));
  }
  const allCards = [...state.cards].sort((a, b) => (evalMap.get(b.uid)?.rankScore || 0) - (evalMap.get(a.uid)?.rankScore || 0));

  const wrap = document.createElement('div');
  wrap.className = 'deck-picker-modal';

  if (allCards.length === 0) {
    wrap.innerHTML = `<div class="empty-state" style="padding:20px 8px"><p>图鉴中还没有将领，请先回主页开包。</p></div>`;
    openModal(`选将 · ${role.label}`, wrap);
    return;
  }

  let query = '';
  let rarityFilter = '';

  const leadSuffix = enemy
    ? ` · 对位 <strong>${escapeHTML(enemy.name)}</strong>${enemyBrLabel ? `（${enemyBrLabel}）` : ''}`
    : ' · 配置守擂阵容';

  wrap.innerHTML = `
    <p class="modal-lead"><strong>${role.label}</strong>（${role.statLabel}+${challenge.rolePct ?? 1}%）${leadSuffix}</p>
    <div class="picker-filter-bar">
      <input type="search" id="sb-picker-search" class="picker-search-input" placeholder="搜索姓名、时代、战区、兵种、地形、身份..." autocomplete="off" />
      <div class="picker-rar-row">
        <button type="button" class="picker-rar-btn active" data-r="">全部</button>
        <button type="button" class="picker-rar-btn" data-r="UR">UR</button>
        <button type="button" class="picker-rar-btn" data-r="SSR">SSR</button>
        <button type="button" class="picker-rar-btn" data-r="SR">SR</button>
      </div>
    </div>
    <div class="sb-picker-list" id="sb-picker-list"></div>
  `;

  const listEl = wrap.querySelector('#sb-picker-list');
  const renderList = () => {
    const q = query.trim().toLowerCase();
    const list = allCards.filter((c) => {
      if (rarityFilter && c.rarity !== rarityFilter) return false;
      if (q) {
        const f = getGeneralFeatures(c);
        const fText = [
          getFeatureMeta(`era:${f.era}`)?.label,
          getFeatureMeta(`region:${f.region}`)?.label,
          getFeatureMeta(`branch:${f.branch}`)?.label,
          getFeatureMeta(`terrain:${f.terrain}`)?.label,
          ROLE_TO_STAT[f.role]?.roleLabel,
        ].join(' ');
        if (!`${c.name} ${c.faction || ''} ${fText}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });

    if (!list.length) {
      listEl.innerHTML = `<div class="sm-wall-empty">暂无符合条件的将领</div>`;
      return;
    }

    const pickerCap = getPlayerMedalCapPct(state);
    listEl.innerHTML = list.slice(0, 80).map((c) => {
      const ev = evalMap.get(c.uid);
      const f = ev?.info?.f || getGeneralFeatures(c);
      const inOther = otherUids.has(c.uid);
      const isCur = activeSlots[slotIdx] === c.uid;
      const buffsHtml = (ev?.buffs || [])
        .map((b) => `<span class="sb-ft-mini ${b.cls}">${escapeHTML(b.short)}</span>`)
        .join('');
      return `
        <button type="button" class="sb-pick-row ${isCur ? 'current' : ''}" data-uid="${c.uid}">
          <span class="mini-rar rar-${c.rarity}">${c.rarity}</span>
          <div class="sb-pr-info">
            <div class="sb-pr-top">
              <strong class="sb-pr-name" title="${escapeHTML(c.name)}">${escapeHTML(c.name)}</strong>${renderMedalBadgeHTML(c, { compact: false, placement: 'inline', medalCapPct: pickerCap })}
              <span class="sb-pr-eval" title="计入全部加成后的预期单合战力">${ev ? ev.power.toFixed(1) : c.score}</span>
            </div>
            <div class="sb-pr-subrow">
              <span class="sb-pr-score">总${c.score} · ${role.statLabel}${c.stats?.[role.statKey] ?? 0}</span>
              ${inOther ? `<span class="sb-ft-mini">已上阵(互换)</span>` : ''}
            </div>
            <div class="sb-pr-tags">
              <span class="sb-ft-mini">${getFeatureMeta(`era:${f.era}`)?.label || ''}</span>
              <span class="sb-ft-mini">${getFeatureMeta(`region:${f.region}`)?.label || ''}</span>
              <span class="sb-ft-mini">${getFeatureMeta(`branch:${f.branch}`)?.label || ''}</span>
              <span class="sb-ft-mini">${getFeatureMeta(`terrain:${f.terrain}`)?.label || ''}</span>
              <span class="sb-ft-mini">${ROLE_TO_STAT[f.role]?.roleLabel || ''}</span>
            </div>
            ${buffsHtml ? `<div class="sb-pr-buffs">${buffsHtml}</div>` : ''}
          </div>
        </button>
      `;
    }).join('');

    listEl.querySelectorAll('.sb-pick-row').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.dataset.uid;
        const existIdx = activeSlots.indexOf(uid);
        if (existIdx >= 0 && existIdx !== slotIdx) {
          activeSlots[existIdx] = activeSlots[slotIdx];
        }
        activeSlots[slotIdx] = uid;
        if (isDefend) {
          persistState();
        } else if (isFriend) {
          ui.friendChallenge.lastReport = null;
        } else {
          sb.lastReport = null;
          persistState();
        }
        closeModal();
        renderFormation();
      });
    });
  };

  wrap.querySelector('#sb-picker-search').addEventListener('input', (e) => {
    query = e.target.value;
    renderList();
  });
  wrap.querySelectorAll('.picker-rar-btn').forEach((b) => {
    b.addEventListener('click', () => {
      wrap.querySelectorAll('.picker-rar-btn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      rarityFilter = b.dataset.r;
      renderList();
    });
  });

  renderList();
  openModal(`选将 · ${role.label}`, wrap, { wide: true });
}

async function openDeckPosterModal(deckIdx) {
  const deckMod = await loadDeckMod();
  const deck = state.decks[deckIdx];
  if (!deck) return;
  sound.playClick();
  const dataUrl = await deckMod.exportDeckToPng(state, deck);
  const wrap = document.createElement('div');
  wrap.className = 'deck-poster-modal';
  wrap.innerHTML = `
    <p class="modal-lead">高清阵容海报（1280×940，含五将六维综合雷达图）已生成，可一键下载保存！</p>
    <div class="deck-poster-preview">
      <img src="${dataUrl}" alt="${deck.name}" />
    </div>
    <div class="deck-poster-actions">
      <button type="button" id="btn-save-deck-png" class="pill-btn-primary">⬇️ 下载高清海报 PNG</button>
    </div>
  `;
  wrap.querySelector('#btn-save-deck-png').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `百万雄兵_${deck.name || '我的阵容'}.png`;
    a.click();
    showToast('阵容高清海报已下载！', 'gold');
  });
  openModal(`阵容海报 · ${deck.name}`, wrap);
}

async function copyDeckChallengeCode(deckIdx) {
  const deckMod = await loadDeckMod();
  await loadExtendedRoster().catch(() => {});
  const deck = state.decks[deckIdx];
  if (!deck) return;
  const slots = deckMod.getDeckCards(state, deck);
  const filled = slots.filter(Boolean);
  if (filled.length < 5) {
    showToast('请先编满 5 位将领后再复制阵营码');
    return;
  }
  sound.playClick();
  const code = deckMod.encodeDeckChallengeCode(deck, filled);
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
    showToast(`已复制阵营码：${code}`, 'gold');
  } catch {
    openModal(
      `复制阵营码 · ${deck.name || '我的阵容'}`,
      `<div class="friend-code-modal"><p class="modal-lead">请复制下方阵营码发送给好友（好友进入「布阵 → 切磋琢磨」粘贴即可应战）：</p><input type="text" class="sb-spar-input" readonly value="${escapeHTML(code)}" /></div>`
    );
  }
}

async function copyDeckTextSummary(deckIdx) {
  const deckMod = await loadDeckMod();
  const deck = state.decks[deckIdx];
  if (!deck) return;
  const slots = deckMod.getDeckCards(state, deck);
  const filled = slots.filter(Boolean);
  if (!filled.length) return;
  const total = filled.reduce((s, c) => s + c.score, 0);
  const lines = [
    `⚔️ 【${deck.name || '我的百万雄兵'}】 总战力 ${total}`,
    ...slots
      .map((c, i) => (c ? `${deckMod.DECK_ROLES[i].icon} ${deckMod.DECK_ROLES[i].label}：${c.name} [${c.rarity} ${c.score}]（${c.faction} · ${c.battle}）` : null))
      .filter(Boolean),
    `👉 在线抽卡布阵：https://yesadmiral.vercel.app`,
  ];
  const text = lines.join('\n');
  try {
    await navigator.clipboard.writeText(text);
    showToast('已复制阵容战报到剪贴板！');
  } catch {
    showToast('复制失败，请手动截图分享', 'error');
  }
}

// ============================================================
// TROPHIES VIEW
// ============================================================
function renderTrophies() {
  // Compensate any packs silently dropped on v50/v51 due to legacy invalid reward pack IDs
  const compensated = compensateDroppedTrophyPacks(state);
  if (compensated > 0) {
    persistState();
    showToast(`🎁 已自动补发此前漏发的 ${compensated} 个成就卡包！`, 'gold');
  }
  // Auto-evaluate newly added tracks (e.g. historical bonds & high-level milestones) for existing accounts
  const newlyUnlocked = checkAndAwardTrophies(state);
  if (newlyUnlocked.length > 0) {
    persistState();
  }

  let completedRungs = 0;
  for (const track of TROPHY_TRACKS) {
    const claimed = typeof state.trophies[track.id] === 'number' ? state.trophies[track.id] : -1;
    completedRungs += Math.min(claimed + 1, track.targets.length);
  }
  $('#trophies-summary').textContent = `${completedRungs} / ${TOTAL_TROPHY_RUNGS}`;
  const trophiesMeta = $('#trophies-meta');
  if (trophiesMeta) {
    trophiesMeta.textContent = `共 ${TROPHY_TRACKS.length} 项军功 · 累计已开 ${state.stats.packsOpened} 包`;
  }

  // Honor Rank Banner + Claim All button
  const totalClaimable = getTotalClaimableTrophies(state);
  const honorEl = $('#trophies-honor-banner');
  if (honorEl) {
    const rank = getHonorRank(completedRungs, TOTAL_TROPHY_RUNGS);
    honorEl.innerHTML = `
      <div class="honor-left">
        <span class="honor-badge" aria-hidden="true">${rank.badge}</span>
        <div>
          <div class="honor-label">当前统帅勋衔</div>
          <div class="honor-title">${rank.title}</div>
        </div>
      </div>
      <div class="honor-right">
        ${
          totalClaimable > 0
            ? `<button type="button" id="btn-claim-all-trophies" class="trophy-claim-all-btn">🎁 一键领 ${totalClaimable} 包</button>`
            : `<div class="honor-pct">${rank.pct.toFixed(0)}%</div>
               <div class="honor-bar"><div class="honor-bar-fill" style="width:${rank.pct.toFixed(1)}%"></div></div>`
        }
      </div>
    `;
    const claimAllBtn = honorEl.querySelector('#btn-claim-all-trophies');
    if (claimAllBtn) {
      claimAllBtn.addEventListener('click', () => {
        const res = claimAllTrophyRewards(state);
        if (res.totalPacks > 0) {
          persistState();
          sound.playChest?.();
          showToast(`🎁 已领取 ${res.trackCount} 项成就奖励，共获得 ${res.totalPacks} 个卡包！`, 'gold');
          renderAll();
        }
      });
    }
  }

  // Category filter pills
  const catRow = $('#trophies-cat-row');
  if (catRow) {
    catRow.innerHTML = '';
    for (const cat of TROPHY_CATEGORIES) {
      const catTracks = cat.id === 'all' ? TROPHY_TRACKS : TROPHY_TRACKS.filter((t) => t.category === cat.id);
      const catDone = catTracks.filter((t) => {
        const cl = typeof state.trophies[t.id] === 'number' ? state.trophies[t.id] : -1;
        return cl >= t.targets.length - 1;
      }).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `trophy-cat-pill ${ui.trophiesCategory === cat.id ? 'active' : ''}`;
      btn.innerHTML = `<span>${cat.icon} ${cat.label}</span><span class="tcp-cnt">${catDone}/${catTracks.length}</span>`;
      btn.addEventListener('click', () => {
        sound.playClick();
        ui.trophiesCategory = cat.id;
        renderTrophies();
      });
      catRow.appendChild(btn);
    }
  }

  const list = $('#trophies-list');
  list.innerHTML = '';

  const ownedNames = new Set((state.cards || []).map((c) => c?.name).filter(Boolean));
  const filteredTracks = ui.trophiesCategory === 'all'
    ? TROPHY_TRACKS
    : TROPHY_TRACKS.filter((t) => t.category === ui.trophiesCategory);

  const sorted = [...filteredTracks].sort((a, b) => {
    const sa = getTrophyClaimStatus(state, a);
    const sb = getTrophyClaimStatus(state, b);
    // 1. Claimable rewards always float to the top!
    if ((sa.pendingCount > 0) !== (sb.pendingCount > 0)) return sa.pendingCount > 0 ? -1 : 1;
    // 2. Fully completed & claimed sink to the bottom
    const aDone = sa.unlocked >= a.targets.length - 1 && sa.pendingCount === 0;
    const bDone = sb.unlocked >= b.targets.length - 1 && sb.pendingCount === 0;
    if (aDone !== bDone) return aDone ? 1 : -1;
    // 3. Otherwise sort by highest progress ratio
    const aNext = a.targets[Math.min(sa.unlocked + 1, a.targets.length - 1)];
    const bNext = b.targets[Math.min(sb.unlocked + 1, b.targets.length - 1)];
    return sb.val / bNext - sa.val / aNext;
  });

  for (const track of sorted) {
    const st = getTrophyClaimStatus(state, track);
    const val = st.val;
    const unlocked = st.unlocked;
    const pendingCount = st.pendingCount;
    const allDone = unlocked >= track.targets.length - 1 && pendingCount === 0;
    const nextIdx = Math.min(unlocked + 1, track.targets.length - 1);
    const target = track.targets[nextIdx];
    const pct = Math.min(100, (val / target) * 100);
    const rewardPackName = PACK_KINDS[st.nextRewardPackId]?.name || '精锐卡包';

    const dots = track.targets
      .map((_, i) => {
        const tierCls = TROPHY_TIERS[Math.min(i, TROPHY_TIERS.length - 1)];
        return `<span class="trophy-dot ${i <= unlocked ? `lit tier-${tierCls}` : ''}"></span>`;
      })
      .join('');

    const tierKey = unlocked >= 0 ? TROPHY_TIERS[Math.min(unlocked, 4)] : 'LOCKED';
    const cupSvg = `
      <svg class="trophy-svg cup-${tierKey}" viewBox="0 0 36 36" aria-hidden="true">
        <path class="ts-body" d="M10 6h16v9c0 4.6-3.4 8.2-8 8.6-4.6-.4-8-4-8-8.6V6z"/>
        <path class="ts-handle" d="M10 9H6.5c0 4.5 2 7 4.5 7.5M26 9h3.5c0 4.5-2 7-4.5 7.5" fill="none" stroke-width="2.2" stroke-linecap="round"/>
        <rect class="ts-stem" x="16" y="23" width="4" height="5" rx="1"/>
        <path class="ts-base" d="M11 28h14a2 2 0 0 1 2 2v1H9v-1a2 2 0 0 1 2-2z"/>
        <polygon class="ts-star" points="18,9.5 19.3,12.2 22.2,12.6 20.1,14.6 20.6,17.5 18,16.1 15.4,17.5 15.9,14.6 13.8,12.6 16.7,12.2"/>
      </svg>
    `;

    const bondHtml = Array.isArray(track.bondMembers)
      ? `<div class="bond-members-row">${track.bondMembers
          .map((m) => {
            const has = ownedNames.has(m);
            return `<span class="bond-chip ${has ? 'owned' : 'missing'}">${has ? '✓ ' : ''}${escapeHTML(m)}</span>`;
          })
          .join('')}</div>`
      : '';

    const rightSlotHtml = pendingCount > 0
      ? `<button type="button" class="trophy-claim-btn" data-track-id="${track.id}">🎁 领取${pendingCount > 1 ? ` ×${pendingCount}` : ''}</button>`
      : allDone
        ? '<span class="trophy-done-pill">✓ 已领满</span>'
        : `<div class="trophy-progress-col"><span>${Math.min(val, target)}/${target}</span><span class="trophy-reward-hint">🎁 ${escapeHTML(rewardPackName)}</span></div>`;

    const card = document.createElement('div');
    card.className = `trophy-row ${allDone ? 'completed' : ''} ${pendingCount > 0 ? 'claimable' : ''} ${track.bondMembers ? 'is-bond' : ''}`;
    card.innerHTML = `
      <div class="trophy-cup-wrap cup-bg-${tierKey}">${cupSvg}</div>
      <div class="trophy-main">
        <div class="trophy-head">
          <strong class="trophy-title">${track.title}</strong>
          <div class="trophy-dots">${dots}</div>
        </div>
        <div class="trophy-desc">${track.desc(target)}</div>
        <div class="trophy-bar"><div class="trophy-bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
        ${bondHtml}
      </div>
      <div class="trophy-count">${rightSlotHtml}</div>
    `;
    const claimBtn = card.querySelector('.trophy-claim-btn');
    if (claimBtn) {
      claimBtn.addEventListener('click', (e) => {
        const btn = e.currentTarget;
        if (btn.disabled) return;
        btn.disabled = true;
        const res = claimTrophyReward(state, track.id);
        if (res && res.totalPacks > 0) {
          persistState();
          sound.playChest?.();
          const summary = Object.entries(res.packCounts)
            .map(([pid, qty]) => `${PACK_KINDS[pid]?.name || '卡包'} ×${qty}`)
            .join('、');
          showToast(`🎁 领取「${track.title}」奖励：${summary}`, 'gold');
          renderAll();
        } else {
          btn.disabled = false;
        }
      });
    }
    list.appendChild(card);
  }
}

// ============================================================
// MARKET VIEW
// ============================================================
let lastMarketRenderKey = '';
let lastShelfIdsKey = '';
let isPointerDown = false;
let pointerResetTimer = null;
let pendingMarketRefresh = false;

function renderMarket() {
  const avail = getMarketAvailability(state);
  const now = Date.now();
  const shelfSig = (state.market.shelfOffers || []).map((o) => `${o.slotId}:${now >= (o.unlockAt || 0) ? 1 : 0}`).join('|');
  lastMarketRenderKey = `${shelfSig}|${avail.basicReady ? 1 : 0}|${avail.legendsPendingCount}|${avail.unclaimedShelf.length}`;
  const scEl = $('#shelf-countdown');
  if (scEl) {
    scEl.textContent = avail.nextShelfUnlockMs > 0 ? `最快 ${formatCountdown(avail.nextShelfUnlockMs)} 解锁` : '全部可领取';
  }

  const claimAllBtn = $('#btn-claim-all');
  if (avail.totalClaimable > 0) {
    $('#claim-all-count').textContent = String(avail.totalClaimable);
    claimAllBtn.classList.remove('hidden');
  } else {
    claimAllBtn.classList.add('hidden');
  }

  // Featured top banners: Golden Legends Pack + Basic Pack ×3
  const featured = $('#market-featured');
  featured.innerHTML = `
    <div class="market-banner banner-gold">
      <div class="mb-pack">${createPackVisualHTML('goldLegends', { mini: true })}</div>
      <div class="mb-info">
        <h3>传奇名将金包${avail.legendsPendingCount > 1 ? ` <span class="mb-qty">×${avail.legendsPendingCount}</span>` : ''}</h3>
        <p>${avail.legendsReady ? `已达 Lv ${avail.nextLegendsMilestone}，可免费领取${avail.legendsPendingCount > 1 ? ` ${avail.legendsPendingCount} 个` : ''}！` : `达到 Lv ${avail.nextLegendsMilestone} 免费领取`}</p>
        <button type="button" id="btn-claim-legends" class="mb-action-btn ${avail.legendsReady ? 'ready' : 'locked'}" ${avail.legendsReady ? '' : 'disabled'}>
          ${avail.legendsReady ? '免费领取' : `Lv ${avail.nextLegendsMilestone} 解锁`}
          ${avail.legendsPendingCount > 0 ? `<span class="badge-red btn-corner-badge">${avail.legendsPendingCount}</span>` : ''}
        </button>
      </div>
    </div>

    <div class="market-banner banner-light">
      <div class="mb-pack">${createPackVisualHTML('base', { mini: true })}</div>
      <div class="mb-info">
        <h3>基础军需包 <span class="mb-qty">×3</span></h3>
        <p id="basic-cooldown-desc">${avail.basicReady ? '每 15 分钟免费补给一次（5 分钟/包）' : `补给冷却中 · ${formatCountdown(avail.basicRemainingMs)}`}</p>
        <button type="button" id="btn-claim-basic" class="mb-action-btn ${avail.basicReady ? 'ready-dark' : 'locked-light'}" ${avail.basicReady ? '' : 'disabled'}>
          <span id="basic-cooldown-btn-text">${avail.basicReady ? '免费领取' : formatCountdown(avail.basicRemainingMs)}</span>
          ${avail.basicReady ? `<span class="badge-red btn-corner-badge">1</span>` : ''}
        </button>
      </div>
    </div>
  `;

  featured.querySelector('#btn-claim-legends')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (btn.disabled) return;
    btn.disabled = true;
    let count = 0;
    while (claimLegendsMilestone(state)) count += 1;
    if (count > 0) {
      persistState();
      sound.playChest();
      showToast(`获得 传奇名将金包 ×${count}！`, 'gold');
      renderAll();
    } else {
      btn.disabled = false;
    }
  });

  featured.querySelector('#btn-claim-basic')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (btn.disabled) return;
    btn.disabled = true;
    if (claimBasicSupply(state)) {
      persistState();
      sound.playChest();
      showToast('获得 基础军需包 ×3！');
      renderAll();
    } else {
      btn.disabled = false;
    }
  });

  // Independent 6-slot Shelf (claiming immediately spawns a new locked pack with rarity-scaled unlock countdown!)
  const shelf = $('#market-shelf');
  const shelfIdsKey = (state.market.shelfOffers || []).map((o) => o.slotId).join(',');
  if (shelfIdsKey !== lastShelfIdsKey || shelf.children.length !== state.market.shelfOffers.length) {
    lastShelfIdsKey = shelfIdsKey;
    shelf.innerHTML = '';
    for (const offer of state.market.shelfOffers) {
      const def = PACK_KINDS[offer.packId] || PACK_KINDS.base;
      const remMs = Math.max(0, (offer.unlockAt || 0) - now);
      const locked = remMs > 0;
      const tile = document.createElement('div');
      tile.className = `shelf-tile tier-${offer.tier}${locked ? ' locked' : ''}`;
      tile.dataset.slotId = offer.slotId;
      tile.innerHTML = `
        <div class="st-pack">
          ${createPackVisualHTML(offer.packId, { mini: true })}
          ${locked ? `<span class="st-lock-overlay" aria-label="锁定中">🔒</span>` : ''}
        </div>
        <div class="st-name">${def.name}</div>
        <button type="button" class="st-btn${locked ? ' is-locked' : ''}" ${locked ? 'disabled' : ''}>
          ${locked ? formatCountdown(remMs) : '领取'}
        </button>
      `;
      tile.querySelector('.st-btn').addEventListener('click', (e) => {
        const btn = e.currentTarget;
        if (btn.disabled) return;
        btn.disabled = true;
        const res = claimShelfOffer(state, offer.slotId);
        if (res?.claimed) {
          persistState();
          sound.playChest();
          showToast(`获得 ${def.name} ×1！`);
          renderAll();
        } else {
          btn.disabled = false;
        }
      });
      shelf.appendChild(tile);
    }
  } else {
    for (const offer of state.market.shelfOffers) {
      const remMs = Math.max(0, (offer.unlockAt || 0) - now);
      const locked = remMs > 0;
      const tile = shelf.querySelector(`[data-slot-id="${offer.slotId}"]`);
      if (!tile) continue;
      tile.classList.toggle('locked', locked);
      const packWrap = tile.querySelector('.st-pack');
      const lockEl = packWrap?.querySelector('.st-lock-overlay');
      if (locked && !lockEl && packWrap) {
        const sp = document.createElement('span');
        sp.className = 'st-lock-overlay';
        sp.setAttribute('aria-label', '锁定中');
        sp.textContent = '🔒';
        packWrap.appendChild(sp);
      } else if (!locked && lockEl) {
        lockEl.remove();
      }
      const btn = tile.querySelector('.st-btn');
      if (btn) {
        btn.disabled = locked;
        btn.classList.toggle('is-locked', locked);
        btn.textContent = locked ? formatCountdown(remMs) : '领取';
      }
    }
  }
}

// ============================================================
// SETTINGS & GIFTS MODALS
// ============================================================
function openSettingsModal() {
  sound.playClick();
  const session = getCloudSession();
  const unlockedCore = state.stats.packsOpened > 0 || state.cards.length > 0;
  const wrap = document.createElement('div');
  wrap.className = 'settings-modal';
  wrap.innerHTML = `
    <div class="settings-summary-strip">
      <div class="settings-stat-box">
        <div class="settings-stat-val">${state.stats.packsOpened}</div>
        <div class="settings-stat-lbl">已开卡包</div>
      </div>
      <div class="settings-stat-box">
        <div class="settings-stat-val">${state.cards.length}</div>
        <div class="settings-stat-lbl">收录名将</div>
      </div>
      <div class="settings-stat-box">
        <div class="settings-stat-val">Lv ${state.level}</div>
        <div class="settings-stat-lbl">统帅等级</div>
      </div>
    </div>
    <div class="settings-list">
      <button type="button" id="btn-settings-cloud" class="settings-row-btn ${session?.username ? 'logged-in' : ''}">
        <span>☁️ 云账号</span>
        <span class="settings-row-sub">${session?.username ? escapeHTML(session.username) + ' · 已同步' : '未登录 · 点击登录/注册'}</span>
      </button>
      ${
        unlockedCore
          ? `<button type="button" id="btn-settings-gifts" class="settings-row-btn">
              <span>🎁 赠礼兑换</span>
              <span class="settings-row-sub">兑换好友分享码</span>
            </button>`
          : ''
      }
      <button type="button" id="btn-settings-sound" class="settings-row-btn">
        <span>${sound.enabled ? '🔊 音效' : '🔇 音效'}</span>
        <span class="settings-row-sub">${sound.enabled ? '已开启' : '已静音'}</span>
      </button>
    </div>
  `;

  wrap.querySelector('#btn-settings-cloud').addEventListener('click', () => {
    openCloudAuthModal();
  });

  const giftsBtn = wrap.querySelector('#btn-settings-gifts');
  if (giftsBtn) {
    giftsBtn.addEventListener('click', () => {
      openGiftsModal();
    });
  }

  const soundBtn = wrap.querySelector('#btn-settings-sound');
  soundBtn.addEventListener('click', () => {
    sound.enabled = !sound.enabled;
    state.settings.sound = sound.enabled;
    saveState(state);
    if (sound.enabled) sound.playClick();
    soundBtn.innerHTML = `
      <span>${sound.enabled ? '🔊 音效' : '🔇 音效'}</span>
      <span class="settings-row-sub">${sound.enabled ? '已开启' : '已静音'}</span>
    `;
    renderChrome();
  });

  openModal('设置', wrap);
}

function openGiftsModal() {
  sound.playClick();
  const remaining = Math.max(0, GIFT_DAILY_LIMIT - (state.gifts.count || 0));
  const wrap = document.createElement('div');
  wrap.className = 'gifts-modal';
  wrap.innerHTML = `
    <p class="modal-lead">粘贴好友分享的名将分享码（如 <code>7K4M-9P2X-V8QF-3W6N</code>），即可直接收录该名将！今日剩余次数：<strong>${remaining} / ${GIFT_DAILY_LIMIT}</strong></p>
    <div class="share-code-box">
      <input type="text" id="gift-code-input" placeholder="输入 XXXX-XXXX-XXXX-XXXX 分享码" autocomplete="off" spellcheck="false" />
      <button type="button" id="btn-redeem-gift" class="pill-btn-primary">兑换</button>
    </div>
    <div id="gift-feedback" class="gift-feedback"></div>
  `;

  wrap.querySelector('#btn-redeem-gift').addEventListener('click', () => {
    const code = wrap.querySelector('#gift-code-input').value;
    const res = redeemShareCode(state, code);
    const fb = wrap.querySelector('#gift-feedback');
    if (!res.ok) {
      fb.textContent = res.error;
      fb.className = 'gift-feedback err';
      return;
    }
    closeModal();
    sound.playRarity(res.card.rarity);
    ui.revealQueue = [res.card];
    ui.revealIndex = 0;
    ui.revealMeta = { xpGained: 0 };
    renderAll();
    showRevealCard(0);
    showToast(`🎁 成功兑换名将「${res.card.name}」！`, 'gold');
  });

  openModal('🎁 赠礼兑换', wrap);
}

// ============================================================
// CLOUD ACCOUNT MODAL (Register / Login / Multi-Device Sync)
// ============================================================
function openCloudAuthModal() {
  sound.playClick();
  const session = getCloudSession();
  const wrap = document.createElement('div');
  wrap.className = 'cloud-auth-modal';

  if (session?.username) {
    const timeStr = session.lastSyncAt ? new Date(session.lastSyncAt).toLocaleString('zh-CN') : '尚未同步';
    wrap.innerHTML = `
      <div class="cloud-status-card">
        <div class="cs-user">☁️ 当前账号：<strong>${session.username}</strong></div>
        <div class="cs-meta">上次同步：${timeStr}</div>
        <div class="cs-meta">本地进度：Lv ${state.level} · ${state.cards.length} 张将领 · 已开 ${state.stats.packsOpened} 包</div>
      </div>
      <div class="save-actions-grid" style="margin-top:14px">
        <button type="button" id="btn-cloud-push" class="pill-btn-primary">☁️ 立即上传同步</button>
        <button type="button" id="btn-cloud-pull" class="pill-btn-white">📥 拉取云端进度</button>
      </div>
      <div style="margin-top:12px;text-align:center">
        <button type="button" id="btn-cloud-logout" class="pill-btn-danger">退出登录</button>
      </div>
    `;
    wrap.querySelector('#btn-cloud-push').addEventListener('click', async () => {
      try {
        await pushCloudSave(state);
        renderCloudBtn();
        showToast('☁️ 已将当前进度同步至云端！', 'gold');
        openCloudAuthModal();
      } catch (e) {
        showToast(e.message, 'error');
      }
    });
    wrap.querySelector('#btn-cloud-pull').addEventListener('click', async () => {
      try {
        const res = await pullCloudSave();
        if (res?.state) {
          state = { ...createInitialState(), ...res.state };
          await loadExtendedRoster().catch(() => {});
          const repaired = refreshHistoricalSavedCards(state, { syncCloud: true, force: true });
          const cloudDailyGift = grantDailySandboxPackIfNeeded(state);
          if (cloudDailyGift) {
            persistState();
            showToast(`🎁 今日沙盘主题包「${cloudDailyGift.packDef.name} ×1」已直接发放至卡包`, 'gold');
          } else if (!repaired) {
            saveState(state);
          }
          renderAll();
          closeModal();
          showToast(`📥 已拉取账号「${session.username}」的最新云端进度！`, 'gold');
        } else {
          showToast('云端暂无存档，请先上传当前进度');
        }
      } catch (e) {
        showToast(e.message, 'error');
      }
    });
    wrap.querySelector('#btn-cloud-logout').addEventListener('click', () => {
      logoutAccount();
      renderCloudBtn();
      closeModal();
      showToast('已退出云账号（本地进度仍保留）');
    });
    openModal('☁️ 云账号与多端同步', wrap);
    return;
  }

  let mode = 'login';
  const renderForm = () => {
    wrap.innerHTML = `
      <div class="auth-tabs">
        <button type="button" class="auth-tab ${mode === 'login' ? 'active' : ''}" data-mode="login">账号登录</button>
        <button type="button" class="auth-tab ${mode === 'register' ? 'active' : ''}" data-mode="register">注册新账号</button>
      </div>
      <p class="modal-lead">${
        mode === 'login'
          ? '登录账号后将自动拉取云端进度，支持手机、电脑多端实时同步。'
          : '注册后将自动把你当前的本地图鉴与布阵进度绑定并同步到云端！'
      }</p>
      <form id="cloud-auth-form" class="auth-form">
        <input type="text" id="auth-username" class="auth-input" placeholder="账号名（2-20位字母/数字/中文）" autocomplete="username" required />
        <input type="password" id="auth-password" class="auth-input" placeholder="密码（至少4位）" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required />
        ${mode === 'register' ? `<input type="password" id="auth-password2" class="auth-input" placeholder="再次确认密码" autocomplete="new-password" required />` : ''}
        <div id="auth-err" class="gift-feedback err"></div>
        <button type="submit" id="auth-submit-btn" class="pill-btn-primary" style="width:100%;margin-top:4px">
          ${mode === 'login' ? '立即登录并同步' : '注册并上传当前进度'}
        </button>
      </form>
    `;
    wrap.querySelectorAll('.auth-tab').forEach((t) => {
      t.addEventListener('click', () => {
        mode = t.dataset.mode;
        renderForm();
      });
    });
    wrap.querySelector('#cloud-auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const u = wrap.querySelector('#auth-username').value.trim();
      const p = wrap.querySelector('#auth-password').value;
      const errEl = wrap.querySelector('#auth-err');
      const submitBtn = wrap.querySelector('#auth-submit-btn');
      errEl.textContent = '';

      if (mode === 'register') {
        const p2 = wrap.querySelector('#auth-password2').value;
        if (p !== p2) {
          errEl.textContent = '两次输入的密码不一致';
          return;
        }
      }

      submitBtn.disabled = true;
      submitBtn.textContent = mode === 'login' ? '登录中...' : '注册中...';
      try {
        if (mode === 'register') {
          const sess = await registerAccount(u, p, state);
          renderAll();
          sound.playChest?.();
          const safeUser = String(sess.username || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
          const successWrap = document.createElement('div');
          successWrap.className = 'auth-success-modal';
          successWrap.innerHTML = `
            <div class="auth-success-badge" aria-hidden="true">✓</div>
            <div class="auth-success-title">用户创建完成</div>
            <p class="auth-success-sub">你的云端档案已建立并自动同步本地进度，点击下方按钮立即以已登录状态进入游戏。</p>
            <div class="cloud-status-card auth-success-card">
              <div class="cs-user">☁️ 当前账号：<strong>${safeUser}</strong></div>
              <div class="cs-meta">登录状态：已自动登录 · 多端云同步已开启</div>
              <div class="cs-meta">绑定进度：Lv ${state.level} · ${state.cards.length} 张将领 · 已开 ${state.stats.packsOpened} 包</div>
            </div>
            <button type="button" id="btn-auth-enter" class="pill-btn-primary" style="width:100%;margin-top:14px">
              确定并进入（已登录）
            </button>
          `;
          successWrap.querySelector('#btn-auth-enter').addEventListener('click', () => {
            sound.playClick();
            renderAll();
            closeModal();
            showToast(`☁️ 已登录账号「${sess.username}」`, 'gold');
          });
          openModal('🎉 账号创建完成', successWrap);
        } else {
          const res = await loginAccount(u, p);
          if (res.state) {
            state = { ...createInitialState(), ...res.state };
            await loadExtendedRoster().catch(() => {});
            const repaired = refreshHistoricalSavedCards(state, { syncCloud: true, force: true });
            if (!repaired) saveState(state);
          } else {
            await pushCloudSave(state);
          }
          renderAll();
          closeModal();
          showToast(`☁️ 欢迎回来「${res.session.username}」，云端进度已同步！`, 'gold');
        }
      } catch (err) {
        errEl.textContent = err.message || '操作失败，请重试';
        submitBtn.disabled = false;
        submitBtn.textContent = mode === 'login' ? '立即登录并同步' : '注册并上传当前进度';
      }
    });
  };
  renderForm();
  openModal('☁️ 云账号与多端同步', wrap);
}

// ============================================================
// MAIN RENDER & EVENT WIRING
// ============================================================
function renderAll() {
  renderChrome();
  if (ui.tab === 'home') renderHome();
  else if (ui.tab === 'collection') renderCollection();
  else if (ui.tab === 'formation') renderFormation();
  else if (ui.tab === 'trophies') renderTrophies();
  else if (ui.tab === 'market') renderMarket();
}

function bindEvents() {
  // Bottom Nav
  $$('.dock-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Home controls
  $('#btn-drop-rates').addEventListener('click', openDropRatesModal);
  $('#btn-chest').addEventListener('click', handleOpenChest);
  $('#btn-all-packs').addEventListener('click', openAllPacksModal);

  // Reveal overlay
  $('#btn-reveal-next').addEventListener('click', () => {
    if (ui.revealIndex < ui.revealQueue.length - 1) {
      showRevealCard(ui.revealIndex + 1, { dir: 1 });
    } else {
      finishReveal(ui.revealQueue.length > 1);
    }
  });
  $('#btn-reveal-skip').addEventListener('click', () => {
    sound.playClick();
    finishReveal(true);
  });

  // Multi-card reveal horizontal swipe (touch & mouse drag) + keyboard arrows
  const revealSlot = $('#reveal-card-slot');
  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeDx = 0;
  let swipeTracking = false;
  let swipeAxis = null; // 'x' | 'y' | null
  let suppressNextClick = false;

  const onSwipeStart = (x, y) => {
    if (ui.revealQueue.length <= 1) return;
    swipeStartX = x;
    swipeStartY = y;
    swipeDx = 0;
    swipeTracking = true;
    swipeAxis = null;
    revealSlot.style.transition = 'none';
  };
  const onSwipeMove = (x, y) => {
    if (!swipeTracking) return;
    const dx = x - swipeStartX;
    const dy = y - swipeStartY;
    if (!swipeAxis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      swipeAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    }
    if (swipeAxis === 'x') {
      swipeDx = dx;
      const atEdge = (dx > 0 && ui.revealIndex === 0) || (dx < 0 && ui.revealIndex === ui.revealQueue.length - 1);
      const damped = atEdge ? dx * 0.28 : dx * 0.65;
      revealSlot.style.transform = `translate3d(${damped}px, 0, 0)`;
    }
  };
  const onSwipeEnd = () => {
    if (!swipeTracking) return;
    swipeTracking = false;
    const threshold = 42;
    if (swipeAxis === 'x' && Math.abs(swipeDx) > 12) {
      suppressNextClick = true;
      setTimeout(() => { suppressNextClick = false; }, 120);
    }
    if (swipeAxis === 'x' && swipeDx <= -threshold && ui.revealIndex < ui.revealQueue.length - 1) {
      showRevealCard(ui.revealIndex + 1, { dir: 1 });
      return;
    }
    if (swipeAxis === 'x' && swipeDx >= threshold && ui.revealIndex > 0) {
      showRevealCard(ui.revealIndex - 1, { dir: -1 });
      return;
    }
    revealSlot.style.transition = 'transform 0.2s ease';
    revealSlot.style.transform = 'translate3d(0, 0, 0)';
  };

  revealSlot.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) onSwipeStart(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  revealSlot.addEventListener('touchmove', (e) => {
    if (e.touches.length === 1) onSwipeMove(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  revealSlot.addEventListener('touchend', onSwipeEnd, { passive: true });
  revealSlot.addEventListener('touchcancel', onSwipeEnd, { passive: true });

  revealSlot.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return;
    onSwipeStart(e.clientX, e.clientY);
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || !swipeTracking) return;
    onSwipeMove(e.clientX, e.clientY);
  });
  window.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch' || !swipeTracking) return;
    onSwipeEnd();
  });
  revealSlot.addEventListener('click', (e) => {
    if (suppressNextClick) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);

  // Clicking blank area outside the revealed card / action controls exits reveal detail
  const revealOverlay = $('#reveal-overlay');
  let revealBackdropDown = false;
  const isRevealOutsideTarget = (target) =>
    Boolean(target) && !target.closest('#reveal-card-slot, .reveal-actions, #reveal-dots, #reveal-counter');
  revealOverlay.addEventListener('pointerdown', (e) => {
    revealBackdropDown =
      $('#modal-overlay').classList.contains('hidden') && isRevealOutsideTarget(e.target);
  });
  revealOverlay.addEventListener('click', (e) => {
    const armed = revealBackdropDown;
    revealBackdropDown = false;
    if (!armed || suppressNextClick) return;
    if (!$('#modal-overlay').classList.contains('hidden')) return;
    if (Date.now() - (ui.revealOpenedAt || 0) < 450) return;
    if (!isRevealOutsideTarget(e.target)) return;
    sound.playClick();
    finishReveal(ui.revealQueue.length > 1);
  });

  window.addEventListener('keydown', (e) => {
    const overlay = $('#reveal-overlay');
    if (!overlay || overlay.classList.contains('hidden') || ui.revealQueue.length <= 1) return;
    if (e.key === 'ArrowRight' && ui.revealIndex < ui.revealQueue.length - 1) {
      showRevealCard(ui.revealIndex + 1, { dir: 1 });
    } else if (e.key === 'ArrowLeft' && ui.revealIndex > 0) {
      showRevealCard(ui.revealIndex - 1, { dir: -1 });
    }
  });

  // Collection filters
  $('#filter-scope-all').addEventListener('click', () => {
    sound.playClick();
    ui.collectionScope = 'all';
    renderCollection();
  });
  $('#filter-scope-fav').addEventListener('click', () => {
    sound.playClick();
    ui.collectionScope = 'fav';
    renderCollection();
  });
  const smScopeBtn = $('#filter-scope-starmap');
  if (smScopeBtn) {
    smScopeBtn.addEventListener('click', () => {
      sound.playClick();
      ui.collectionScope = 'starmap';
      renderCollection();
      if (HISTORICAL_GENERALS.length < 500) {
        loadExtendedRoster()
          .then(() => {
            refreshHistoricalSavedCards(state);
            if (ui.tab === 'collection' && ui.collectionScope === 'starmap') renderCollection();
          })
          .catch(() => {});
      }
    });
  }
  $$('.rarity-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      sound.playClick();
      const r = pill.dataset.rarity;
      ui.collectionRarity = ui.collectionRarity === r ? null : r;
      renderCollection();
    });
  });
  $('#collection-search').addEventListener('input', (e) => {
    ui.collectionSearch = e.target.value;
    renderCollection();
  });
  // Custom Archival Sort Dropdown
  const sortTrigger = $('#btn-sort-trigger');
  const sortMenu = $('#sort-menu');
  const sortLabel = $('#sort-trigger-label');
  const closeSortMenu = () => {
    sortMenu.classList.add('hidden');
    sortTrigger.setAttribute('aria-expanded', 'false');
  };
  sortTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    sound.playClick();
    const opening = sortMenu.classList.contains('hidden');
    sortMenu.classList.toggle('hidden', !opening);
    sortTrigger.setAttribute('aria-expanded', String(opening));
  });
  $$('.sort-option').forEach((opt) => {
    opt.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.playClick();
      ui.collectionSort = opt.dataset.value;
      sortLabel.textContent = opt.querySelector('span')?.textContent || '编号排序';
      $$('.sort-option').forEach((o) => o.classList.toggle('active', o === opt));
      closeSortMenu();
      renderCollection();
    });
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#sort-dropdown')) closeSortMenu();
  });
  $('#btn-filter-historical').addEventListener('click', () => {
    sound.playClick();
    ui.collectionHistorical = !ui.collectionHistorical;
    renderCollection();
  });
  $('#btn-toggle-stats').addEventListener('click', () => {
    sound.playClick();
    ui.collectionStatsOpen = !ui.collectionStatsOpen;
    renderCollection();
  });

  // Collection detail back -> return to source tab (formation or collection!)
  $('#btn-detail-back').addEventListener('click', closeCardDetail);

  // Clicking blank area outside the card in detail mode also exits card detail
  let detailBackdropDown = false;
  const isDetailOutsideTarget = (target) =>
    Boolean(target) &&
    !target.closest(
      '#detail-card-mount .general-card, .detail-topbar, .detail-bottom-actions, #modal-overlay, #reveal-overlay, #level-bar-wrap, button, a, input, select, textarea'
    );
  document.addEventListener('pointerdown', (e) => {
    detailBackdropDown =
      Boolean(ui.detailCardUid) &&
      ui.tab === 'collection' &&
      $('#modal-overlay').classList.contains('hidden') &&
      $('#reveal-overlay').classList.contains('hidden') &&
      isDetailOutsideTarget(e.target);
  });
  document.addEventListener('click', (e) => {
    const armed = detailBackdropDown;
    detailBackdropDown = false;
    if (!armed || !ui.detailCardUid || ui.tab !== 'collection') return;
    if (!$('#modal-overlay').classList.contains('hidden')) return;
    if (!$('#reveal-overlay').classList.contains('hidden')) return;
    if (Date.now() - (ui.detailOpenedAt || 0) < 200) return;
    if (!isDetailOutsideTarget(e.target)) return;
    closeCardDetail();
  });
  $('#btn-detail-fav').addEventListener('click', () => {
    const card = state.cards.find((c) => c.uid === ui.detailCardUid);
    if (!card) return;
    sound.playClick();
    card.favorite = !card.favorite;
    const unlocked = checkAndAwardTrophies(state);
    persistState();
    renderCardDetail(card);
    if (state.level >= TROPHIES_UNLOCK_LEVEL && unlocked.length) {
      const tr = unlocked[0];
      showToast(`🏆 达成成就「${tr.track.title}」！`, 'gold');
    }
  });
  $('#btn-detail-share').addEventListener('click', () => {
    const card = state.cards.find((c) => c.uid === ui.detailCardUid);
    if (card) openShareCardModal(card);
  });

  // Market Claim All
  $('#btn-claim-all').addEventListener('click', () => {
    const claimed = claimAllMarket(state);
    if (claimed.length) {
      persistState();
      sound.playChest();
      showToast(`✨ 一键领取了 ${claimed.length} 项军需补给！`, 'gold');
      renderAll();
    }
  });

  // Formation mode toggle (我的阵容 | 沙盘演武 | 切磋琢磨)
  const fmDecks = $('#formation-mode-decks');
  const fmSb = $('#formation-mode-sandbox');
  const fmSpar = $('#formation-mode-spar');
  if (fmDecks) {
    fmDecks.addEventListener('click', () => {
      sound.playClick();
      ui.formationMode = 'decks';
      renderFormation();
    });
  }
  if (fmSb) {
    fmSb.addEventListener('click', async () => {
      sound.playClick();
      await loadExtendedRoster().catch(() => {});
      ui.formationMode = 'sandbox';
      renderFormation();
    });
  }
  if (fmSpar) {
    fmSpar.addEventListener('click', async () => {
      sound.playClick();
      await loadExtendedRoster().catch(() => {});
      ui.formationMode = 'spar';
      renderFormation();
    });
  }

  // Top-left Daily Wordle & Top-right Settings buttons
  const wordleBtn = $('#btn-wordle');
  if (wordleBtn) wordleBtn.addEventListener('click', openWordleModal);
  $('#btn-settings').addEventListener('click', openSettingsModal);

  // Modal close
  $('#btn-modal-close').addEventListener('click', closeModal);
  $('#modal-backdrop').addEventListener('click', closeModal);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  // Track active pointer/touch so background 1s ticks NEVER detach a button mid-tap (eliminates iOS double-tap!)
  window.addEventListener('pointerdown', () => {
    isPointerDown = true;
    clearTimeout(pointerResetTimer);
    pointerResetTimer = setTimeout(() => { isPointerDown = false; }, 800);
  }, { passive: true });
  const endPointer = () => {
    isPointerDown = false;
    clearTimeout(pointerResetTimer);
    if (pendingMarketRefresh && ui.tab === 'market') {
      pendingMarketRefresh = false;
      setTimeout(() => { if (ui.tab === 'market' && !isPointerDown) renderMarket(); }, 120);
    }
  };
  window.addEventListener('pointerup', endPointer, { passive: true });
  window.addEventListener('pointercancel', endPointer, { passive: true });

  // Live 1-second timer for Market cooldowns & per-slot shelf unlocks (text-only tick; full re-render deferred while touching!)
  setInterval(() => {
    if (state.level >= 2) {
      if (!isPointerDown) renderChrome();
      if (ui.tab === 'market') {
        const avail = getMarketAvailability(state);
        const now = Date.now();
        const shelfSig = (state.market.shelfOffers || []).map((o) => `${o.slotId}:${now >= (o.unlockAt || 0) ? 1 : 0}`).join('|');
        const key = `${shelfSig}|${avail.basicReady ? 1 : 0}|${avail.legendsPendingCount}|${avail.unclaimedShelf.length}`;
        if (key !== lastMarketRenderKey) {
          if (isPointerDown) pendingMarketRefresh = true;
          else renderMarket();
        } else {
          const sc = $('#shelf-countdown');
          if (sc) {
            sc.textContent = avail.nextShelfUnlockMs > 0 ? `最快 ${formatCountdown(avail.nextShelfUnlockMs)} 解锁` : '全部可领取';
          }
          if (!avail.basicReady) {
            const desc = $('#basic-cooldown-desc');
            const btnTxt = $('#basic-cooldown-btn-text');
            if (desc) desc.textContent = `补给冷却中 · ${formatCountdown(avail.basicRemainingMs)}`;
            if (btnTxt) btnTxt.textContent = formatCountdown(avail.basicRemainingMs);
          }
          const shelfEl = $('#market-shelf');
          if (shelfEl) {
            for (const offer of state.market.shelfOffers || []) {
              const remMs = Math.max(0, (offer.unlockAt || 0) - now);
              if (remMs > 0) {
                const btn = shelfEl.querySelector(`[data-slot-id="${offer.slotId}"] .st-btn`);
                if (btn) btn.textContent = formatCountdown(remMs);
              }
            }
          }
        }
      }
    }
  }, 1000);
}

let lastRepairedStateRef = null;
let lastRepairedRosterSize = 0;

// Auto-repair previously pulled historical cards and replace any purged non-general cards (e.g. monarchs/politicians) with verified same-rarity generals!
function refreshHistoricalSavedCards(st, { syncCloud = false, force = false } = {}) {
  if (!st || !Array.isArray(st.cards)) return false;
  if (!force && st === lastRepairedStateRef && HISTORICAL_BY_ID.size === lastRepairedRosterSize) {
    return false;
  }
  const rosterLoaded = HISTORICAL_BY_ID.size > 134;
  const ownedIds = new Set(st.cards.map((c) => Number(c?.id)).filter((n) => Number.isFinite(n)));
  let dirty = false;
  const fields = ['name', 'troopScale', 'battle', 'subName', 'branch', 'quote', 'faction', 'period', 'era', 'region'];

  for (const card of st.cards) {
    if (!card) continue;

    // Migrate saved R & N cards strictly into closed intervals:
    // R: score 60-89 (stats 60-94) | N: score 1-59 (stats 18-64)
    if (card.rarity === 'N' || card.rarity === 'R') {
      const isR = card.rarity === 'R';
      const maxCap = isR ? 94 : 64;
      const maxScore = isR ? 89 : 59;
      const minFloor = isR ? 60 : 18;
      const minScore = isR ? 60 : 1;
      if (card.stats) {
        const vals = STATS.map((s) => Number(card.stats[s.key]) || 0);
        const maxV = Math.max(...vals);
        const minV = Math.min(...vals);
        const curScore = Number(card.score) || 0;
        const needsScale = maxV > maxCap || minV < minFloor || curScore > maxScore || curScore < minScore;
        if (needsScale) {
          const oldHi = Math.max(maxV, isR ? 96 : 78);
          const oldLo = Math.min(minV, isR ? 70 : 30);
          const span = Math.max(1, oldHi - oldLo);
          const targetHi = isR ? 88 : 58;
          for (const s of STATS) {
            const oldV = Number(card.stats[s.key]) || oldLo;
            const norm = (oldV - oldLo) / span;
            card.stats[s.key] = Math.max(minFloor, Math.min(maxCap, Math.round(minFloor + norm * (targetHi - minFloor))));
          }
          card.score = Math.max(minScore, Math.min(maxScore, computeCardScore(card.stats, card.talents)));
          dirty = true;
        }
      }
      if (isR) {
        const hasOldPlaceholder = /战史|战争史/.test(String(card.battle || '')) || /史实档案：/.test(String(card.quote || ''));
        if (hasOldPlaceholder) {
          const pool = PROCEDURAL_POOLS[card.region] || PROCEDURAL_POOLS.china;
          const seed = Math.abs(Number(card.id) || 1);
          card.battle = pool.battles[seed % pool.battles.length];
          card.quote = PROCEDURAL_QUOTES[seed % PROCEDURAL_QUOTES.length];
          dirty = true;
        }
      }
      continue;
    }

    const numId = Number(card.id);
    // Match by canonical general name FIRST (resolving shortened names & removed duplicate aliases!)
    const canonName = card.name ? (HISTORICAL_NAME_ALIASES[card.name] || card.name) : null;
    const isKnownAlias = Boolean(card.name && HISTORICAL_NAME_ALIASES[card.name]);
    let hist = canonName ? (HISTORICAL_BY_NAME.get(canonName) || null) : null;
    if (!hist && isKnownAlias && !rosterLoaded) continue;
    if (!hist && (card.historical || (Number.isFinite(numId) && numId > 0 && numId <= 20000))) {
      hist = HISTORICAL_BY_ID.get(numId) || null;
    }

    // If roster is loaded and this SR/SSR/UR card was purged (e.g. 朝鲜世祖, 尼古拉斯·林德利·洛佩斯, non-generals), replace it cleanly with a verified general of the same rarity!
    if (!hist && rosterLoaded && (card.rarity === 'UR' || card.rarity === 'SSR' || card.rarity === 'SR')) {
      const bucket = HISTORICAL_BY_RARITY[card.rarity] || HISTORICAL_GENERALS;
      if (bucket.length > 0) {
        const unowned = bucket.filter((g) => !ownedIds.has(g.id));
        const sameRegion = (unowned.length ? unowned : bucket).filter((g) => g.region === card.region);
        const pickFrom = sameRegion.length ? sameRegion : (unowned.length ? unowned : bucket);
        let h = Math.abs(numId || 1) * 2654435761;
        const uidStr = String(card.uid || card.name || '');
        for (let i = 0; i < uidStr.length; i++) h = ((h << 5) - h + uidStr.charCodeAt(i)) >>> 0;
        hist = pickFrom[h % pickFrom.length];
        if (hist) ownedIds.add(hist.id);
      }
    }

    if (!hist) continue;
    if (!card.historical) {
      card.historical = true;
      dirty = true;
    }
    if (card.id !== hist.id) {
      card.id = hist.id;
      dirty = true;
    }
    if (hist.baseRarity && card.rarity !== hist.baseRarity) {
      card.rarity = hist.baseRarity;
      dirty = true;
    }
    for (const f of fields) {
      if (hist[f] && card[f] !== hist[f]) {
        card[f] = hist[f];
        dirty = true;
      }
    }
    if (Array.isArray(hist.talents)) {
      const a = JSON.stringify(card.talents || []);
      const b = JSON.stringify(hist.talents);
      if (a !== b) {
        card.talents = [...hist.talents];
        dirty = true;
      }
    }
    // Sync stats & score if this historical card's saved stats drifted significantly from the calibrated historical profile
    if (hist.baseStats && card.stats) {
      const statKeys = ['command', 'strategy', 'logistics', 'prestige', 'fortune', 'valor'];
      const drifted = statKeys.some((k) => Math.abs((card.stats[k] || 0) - (hist.baseStats[k] || 0)) > 1);
      const [bLo, bHi] = card.rarity === 'UR' ? [135, 150] : card.rarity === 'SSR' ? [120, 134] : [90, 119];
      const outOfBounds = (card.score || 0) < bLo || (card.score || 0) > bHi;
      if (drifted || outOfBounds) {
        for (const k of statKeys) card.stats[k] = hist.baseStats[k];
        card.score = Math.max(bLo, Math.min(bHi, computeCardScore(card.stats, card.talents || [])));
        dirty = true;
      }
    }
  }
  if (dedupeAndMergeCards(st)) {
    dirty = true;
  }
  lastRepairedStateRef = st;
  lastRepairedRosterSize = HISTORICAL_BY_ID.size;
  if (dirty) {
    if (syncCloud && getCloudSession()?.token) {
      persistState();
    } else {
      saveState(st);
    }
  }
  return dirty;
}

bindEvents();
refreshHistoricalSavedCards(state);
const dailySbGift = grantDailySandboxPackIfNeeded(state);
renderAll();
if (dailySbGift) {
  showToast(`🎁 今日沙盘主题包「${dailySbGift.packDef.name} ×1」已直接发放至卡包`, 'gold');
}

// Defer extended roster fetch & secondary tab warmups until AFTER initial first paint!
const scheduleAfterPaint = (fn) => {
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => setTimeout(fn, 0));
  } else {
    setTimeout(fn, 0);
  }
};

scheduleAfterPaint(() => {
  loadExtendedRoster()
    .then(() => {
      const dirty = refreshHistoricalSavedCards(state, { syncCloud: true, force: true });
      // Avoid redundant Home re-render if nothing changed on the Home screen!
      if (dirty || ui.tab !== 'home') {
        renderAll();
      } else {
        renderChrome();
      }
    })
    .catch(() => {});

  // Quietly warm secondary UI modules & confetti during browser idle time so tab switching stays instant
  const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 1400));
  idle(() => {
    ensureConfettiLoaded();
    loadDeckMod().catch(() => {});
    loadSandboxMod().catch(() => {});
  });
});

// Auto-pull latest cloud save on boot if already signed in on this device
if (getCloudSession()?.token) {
  pullCloudSave()
    .then(async (res) => {
      if (res?.state && typeof res.state.level === 'number') {
        const localPacks = state.stats?.packsOpened || 0;
        const cloudPacks = res.state.stats?.packsOpened || 0;
        if (cloudPacks >= localPacks) {
          const prevWordle = state.wordle;
          const prevSandbox = state.sandbox;
          state = { ...createInitialState(), ...res.state };
          // Preserve whichever daily Wordle / Sandbox record has more progress when cloud & local share the same day
          if (prevWordle && (!state.wordle || prevWordle.date === state.wordle.date)) {
            const cw = state.wordle || {};
            const pDone = prevWordle.status === 'won' || prevWordle.status === 'lost';
            const cDone = cw.status === 'won' || cw.status === 'lost';
            const pCnt = Array.isArray(prevWordle.guesses) ? prevWordle.guesses.length : 0;
            const cCnt = Array.isArray(cw.guesses) ? cw.guesses.length : 0;
            if ((pDone && !cDone) || (pDone === cDone && pCnt > cCnt) || (pCnt === cCnt && !cw.targetName && prevWordle.targetName)) {
              state.wordle = prevWordle;
            }
          }
          if (prevSandbox && state.sandbox && prevSandbox.date === state.sandbox.date) {
            if (prevSandbox.wonDate === prevSandbox.date && state.sandbox.wonDate !== prevSandbox.date) {
              state.sandbox = { ...state.sandbox, ...prevSandbox };
            }
          }
          await loadExtendedRoster().catch(() => {});
          const repaired = refreshHistoricalSavedCards(state, { syncCloud: true, force: true });
          const cloudDailyGift = grantDailySandboxPackIfNeeded(state);
          if (cloudDailyGift) {
            persistState();
            showToast(`🎁 今日沙盘主题包「${cloudDailyGift.packDef.name} ×1」已直接发放至卡包`, 'gold');
          } else if (!repaired) {
            saveState(state);
          }
          renderAll();
        }
      }
    })
    .catch(() => {});
}
