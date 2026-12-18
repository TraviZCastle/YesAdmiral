// Daily Tactical Wargame (沙盘演武) for 《百万雄兵》
// - 5 positions mapped 1-to-1 to the 5 identities (distinct names), granting +5% to the paired stat (excluding prestige).
// - Daily 天命 (1 of 6 stats, +5%) & Daily 机缘 (1 战区 +4% & 1 地形 +4%), symmetrically applied to BOTH sides.
// - 6-branch tactical counter system (+6% / -4%), applied symmetrically (not printed as a rule wall).
// - NO UR/SSR count limits; higher enemy difficulty (elite top-UR + smart slot fit + 守擂精锐 +7%).
// - Both enemy & player lineups render native createCompactCardElement binder cards; click to inspect/swap.
// - First daily win triggers a celebratory modal popup to manually claim 传奇名将金包 ×1.

import { STATS } from './config.js?v=64';
import { HISTORICAL_GENERALS } from './data-generals.js?v=64';
import { addPacks, buildHistoricalCard, computeCardScore } from './engine.js?v=65';
import { getGeneralFeatures, getFeatureMeta, ROLE_TO_STAT } from './data-features.js?v=64';
import { createCompactCardElement } from './ui-card.js?v=64';
import { getTodayDateKey } from './ui-wordle.js?v=64';

// 5 distinct battlefield slot names paired 1-to-1 with the 5 identities (excluding 威望)
export const SANDBOX_ROLES = [
  { key: 'command_tent', label: '中军大帐', fitRole: 'marshal',       statKey: 'command',   statLabel: '统帅', roleLabel: '大军统帅' },
  { key: 'vanguard_camp',label: '前锋营',   fitRole: 'vanguard',      statKey: 'valor',     statLabel: '武勇', roleLabel: '陷阵虎将' },
  { key: 'counsel_hall', label: '参赞幕府', fitRole: 'advisor',       statKey: 'strategy',  statLabel: '谋略', roleLabel: '帷幄军师' },
  { key: 'supply_bureau',label: '辎重督府', fitRole: 'quartermaster', statKey: 'logistics', statLabel: '后勤', roleLabel: '经略督帅' },
  { key: 'flank_corps',  label: '奇兵别部', fitRole: 'destined',      statKey: 'fortune',   statLabel: '天运', roleLabel: '天命奇才' },
];

export const SANDBOX_REWARD_PACK = 'goldLegends'; // 传奇名将金包 ×1

const REGION_IDS = ['china', 'europe', 'med', 'steppe', 'eastasia', 'americas'];
const TERRAIN_IDS = ['plains', 'mountain', 'fortress', 'water', 'frontier'];
const ENEMY_ELITE_BONUS = 0.045; // Challenging yet beatable via smart 5-slot fit, 天命/机缘 & branch counters

// 6-Branch Counter System (applied symmetrically to both sides)
// Returns [deltaForA, deltaForB] (e.g. +0.06 / -0.04)
export function getBranchCounterDelta(branchA, branchB, terrainKey) {
  if (branchA === branchB) return [0, 0];
  // Naval dominance in 江海岛屿 terrain
  if (terrainKey === 'water') {
    if (branchA === 'navy') return [0.06, -0.04];
    if (branchB === 'navy') return [-0.04, 0.06];
  }
  const strong = {
    cavalry:    ['siege', 'strategist'],
    infantry:   ['cavalry'],
    siege:      ['infantry'],
    strategist: ['infantry', 'combined'],
    navy:       ['siege'],
    combined:   [],
  };
  if (strong[branchA]?.includes(branchB)) return [0.06, -0.04];
  if (strong[branchB]?.includes(branchA)) return [-0.04, 0.06];
  // Combined arms gently resists & edges cavalry
  if (branchA === 'combined' && branchB === 'cavalry') return [0.04, -0.02];
  if (branchB === 'combined' && branchA === 'cavalry') return [-0.02, 0.04];
  return [0, 0];
}

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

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
  // Lock exact calibrated baseStats so enemy card matches historical reference cleanly
  if (hist.baseStats) {
    card.stats = { ...hist.baseStats };
    card.score = computeCardScore(card.stats, card.talents);
  }
  card.rarity = getRarity(hist);
  card.favorite = false;
  card.copies = 1;
  return card;
}

export function getDailyChallenge(dateKey = getTodayDateKey()) {
  const rng = seededRng(fnv1a(`baiwan_sandbox_v2_${dateKey}`));

  // 1. Daily 天命: 1 of the 6 stats (+5%)
  const destinyStat = STATS[Math.floor(rng() * STATS.length)];

  // 2. Daily 机缘: 1 战区 (+4%) + 1 地形 (+4%)
  const destinyRegionKey = REGION_IDS[Math.floor(rng() * REGION_IDS.length)];
  const destinyTerrainKey = TERRAIN_IDS[Math.floor(rng() * TERRAIN_IDS.length)];
  const destinyRegion = getFeatureMeta(`region:${destinyRegionKey}`);
  const destinyTerrain = getFeatureMeta(`terrain:${destinyTerrainKey}`);

  // 3. Elite 5-UR enemy lineup (picked from top 48 highest-rated URs, fitting the 5 slots & daily env!)
  const urPool = HISTORICAL_GENERALS
    .filter((g) => getRarity(g) === 'UR')
    .sort((a, b) => computeCardScore(b.baseStats || {}) - computeCardScore(a.baseStats || {}) || a.name.localeCompare(b.name, 'zh-CN'));
  const elitePool = urPool.slice(0, Math.min(48, urPool.length));

  const used = new Set();
  const enemySlots = SANDBOX_ROLES.map((role, idx) => {
    const cands = elitePool.filter((g) => !used.has(g.name));
    const scored = cands.map((g) => {
      const f = getGeneralFeatures(g);
      const st = getStatsObj(g);
      let w = (st[role.statKey] || 100) * 1.1 + (st[destinyStat.key] || 100) * 0.4;
      if (f.role === role.fitRole) w += 14;
      if (f.region === destinyRegionKey) w += 6;
      if (f.terrain === destinyTerrainKey) w += 6;
      // Add controlled daily jitter so the lineup varies fresh every day while staying elite
      w += rng() * 22;
      return { g, w };
    }).sort((a, b) => b.w - a.w);

    const pickFrom = scored.slice(0, Math.min(4, scored.length));
    const chosen = pickFrom[Math.floor(rng() * pickFrom.length)]?.g || urPool[idx];
    used.add(chosen.name);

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
    destinyRegionKey,
    destinyRegion,
    destinyTerrainKey,
    destinyTerrain,
    enemySlots,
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
  }
  return state.sandbox;
}

export function isSandboxPendingReward(state) {
  const sb = ensureSandboxState(state);
  return sb.wonDate === sb.date && sb.rewardClaimedDate !== sb.date;
}

export function claimSandboxDailyReward(state) {
  const sb = ensureSandboxState(state);
  if (sb.wonDate !== sb.date || sb.rewardClaimedDate === sb.date) return false;
  sb.rewardClaimedDate = sb.date;
  addPacks(state, SANDBOX_REWARD_PACK, 1);
  return true;
}

// Validate player lineup: any 5 distinct owned cards (NO UR/SSR count limit!)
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

// Compute effective 6 stats for a unit on a specific slot (symmetrical for both sides!)
function getEffectiveStats(card, slotIdx, challenge) {
  const role = SANDBOX_ROLES[slotIdx];
  const f = getGeneralFeatures(card);
  const raw = getStatsObj(card);
  const eff = { ...raw };
  const tags = [];

  // 1. Slot <-> Identity fit: +5% to the paired stat (excluding prestige)
  const roleMatch = f.role === role.fitRole;
  if (roleMatch) {
    eff[role.statKey] = (eff[role.statKey] || 80) * 1.05;
    tags.push(`司职契合(${role.statLabel}+5%)`);
  }

  // 2. Daily 天命: +5% to the designated stat
  const dKey = challenge.destinyStat.key;
  eff[dKey] = (eff[dKey] || 80) * 1.05;

  // 3. Daily 机缘: 战区 (+4%) & 地形 (+4%)
  let envMult = 1.0;
  const regHit = f.region === challenge.destinyRegionKey;
  const terHit = f.terrain === challenge.destinyTerrainKey;
  if (regHit) {
    envMult += 0.04;
    tags.push(`${challenge.destinyRegion.label}+4%`);
  }
  if (terHit) {
    envMult += 0.04;
    tags.push(`${challenge.destinyTerrain.label.slice(0, 2)}+4%`);
  }

  return { eff, envMult, f, tags, roleMatch, regHit, terHit };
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
  const labels = [];
  for (const [fid, cnt] of Object.entries(counts)) {
    if (cnt >= 3) {
      bonus += 0.03;
      labels.push(`${getFeatureMeta(fid)?.label}×${cnt}`);
    } else if (cnt === 2) {
      bonus += 0.015;
    }
  }
  return { bonus: Math.min(0.06, bonus), labels: labels.slice(0, 2) };
}

// 5-Round Symmetrical Tactical Duel (Best of 5 — corresponds to the 5 positions!)
export function simulateSandboxBattle(playerCards, challenge) {
  const enemyCards = challenge.enemySlots.map((s) => s.card);
  const dKey = challenge.destinyStat.key;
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
    const pInfo = getEffectiveStats(pCard, cfg.slotIdx, challenge);
    const eInfo = getEffectiveStats(eCard, cfg.slotIdx, challenge);

    const [pBrD, eBrD] = getBranchCounterDelta(pInfo.f.branch, eInfo.f.branch, challenge.destinyTerrainKey);

    const calcBase = (eff) => {
      if (cfg.isFinal) {
        return eff[cfg.statKey] * 0.45 + eff[cfg.subKey] * 0.25 + eff[dKey] * 0.30;
      }
      return eff[cfg.statKey] * 0.62 + eff[cfg.subKey] * 0.20 + eff[dKey] * 0.18;
    };

    let pMult = pInfo.envMult + pBrD + mySynergy.bonus * 0.5;
    let eMult = eInfo.envMult + eBrD + enSynergy.bonus * 0.5 + ENEMY_ELITE_BONUS;

    const myTags = [...pInfo.tags];
    const enemyTags = [...eInfo.tags];
    if (pBrD > 0) myTags.push(`兵种克制+${Math.round(pBrD * 100)}%`);
    if (eBrD > 0) enemyTags.push(`兵种克制+${Math.round(eBrD * 100)}%`);

    if (cfg.isFinal) {
      // Momentum from first 4 rounds (+3% per round won)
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

  return {
    victory: myWins >= 3,
    myWins,
    enemyWins,
    rounds,
  };
}

// Smart Auto-Counter Lineup Builder (unrestricted UR/SSR, targets optimal 5-slot identity & branch counters!)
export function buildSmartCounterSlots(allCards, challenge) {
  if (!allCards || allCards.length < 5) return [null, null, null, null, null];
  const used = new Set();
  const result = [null, null, null, null, null];

  // Fill decisive slots first (0, 2, 1, 3, 4)
  for (const slotIdx of [0, 2, 1, 3, 4]) {
    const role = SANDBOX_ROLES[slotIdx];
    const enemy = challenge.enemySlots[slotIdx].card;
    const ef = getGeneralFeatures(enemy);
    const cands = allCards.filter((c) => !used.has(c.uid));
    cands.sort((a, b) => {
      const scoreOf = (c) => {
        const info = getEffectiveStats(c, slotIdx, challenge);
        const [brD] = getBranchCounterDelta(info.f.branch, ef.branch, challenge.destinyTerrainKey);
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

export function renderSandboxView(container, state, callbacks = {}) {
  if (!container) return;
  const {
    onPickSlot,
    onInspectEnemyCard,
    onInspectPlayerSlot,
    onStateChanged,
    onToast,
    onPromptClaimReward,
    onWinCelebration,
  } = callbacks;

  const sb = ensureSandboxState(state);
  const challenge = getDailyChallenge(sb.date);
  const playerCards = sb.slots.map((uid) => (uid ? (state.cards || []).find((c) => c.uid === uid) || null : null));
  const check = validateSandboxLineup(playerCards);
  const wonToday = sb.wonDate === sb.date;
  const rewardPending = wonToday && sb.rewardClaimedDate !== sb.date;

  let reportHtml = '';
  if (sb.lastReport) {
    const rep = sb.lastReport;
    reportHtml = `
      <section class="sb-report-card ${rep.victory ? 'win' : 'lose'}">
        <div class="sb-rep-head">
          <div class="sb-rep-verdict">${rep.victory ? `破阵大捷（${rep.myWins} : ${rep.enemyWins}）` : `惜败敌阵（${rep.myWins} : ${rep.enemyWins}）`}</div>
          <div class="sb-rep-sub">${rep.victory ? '成功击溃今日守擂五虎阵' : '可点击敌我将领卡牌查看五维属性，调整对位后重新演武'}</div>
        </div>
        <div class="sb-rounds-list">
          ${rep.rounds
            .map(
              (r) => `
            <div class="sb-round-row ${r.win ? 'win' : 'lose'}">
              <div class="sb-rr-top">
                <span class="sb-rr-title">${r.title}</span>
                <span class="sb-rr-score ${r.win ? 'win' : 'lose'}">${r.myVal} : ${r.enemyVal} · ${r.win ? '胜' : '负'}</span>
              </div>
              <div class="sb-rr-sub">${esc(r.subtitle)}</div>
              ${
                r.myTags.length || r.enemyTags.length
                  ? `<div class="sb-rr-sides">
                      ${r.myTags.length ? `<div class="sb-rr-tags"><span class="sb-side-lbl">我方</span>${r.myTags.map((t) => `<span class="sb-rtag">${esc(t)}</span>`).join('')}</div>` : ''}
                      ${r.enemyTags.length ? `<div class="sb-rr-tags"><span class="sb-side-lbl en">敌方</span>${r.enemyTags.map((t) => `<span class="sb-rtag en">${esc(t)}</span>`).join('')}</div>` : ''}
                    </div>`
                  : ''
              }
            </div>
          `
            )
            .join('')}
        </div>
      </section>
    `;
  }

  container.innerHTML = `
    <div class="sb-shell">
      <section class="sb-banner-card">
        <div class="sb-banner-top">
          <div>
            <h3 class="sb-banner-title">每日沙盘演武 · ${challenge.date}</h3>
            <div class="sb-banner-sub">五合三胜 · 自由列阵（天命、机缘与兵种克制对双方均生效）</div>
          </div>
          <span class="sb-status-pill ${wonToday ? 'done' : ''}">${wonToday ? '今日已破阵' : `连胜 ${sb.streak || 0}`}</span>
        </div>
        <div class="sb-env-strip sb-env-3">
          <div class="sb-env-box destiny">
            <span class="sb-env-lbl">今日天命 (+5%)</span>
            <strong class="sb-env-val">${challenge.destinyStat.label}</strong>
          </div>
          <div class="sb-env-box region">
            <span class="sb-env-lbl">机缘 · 战区 (+4%)</span>
            <strong class="sb-env-val">${challenge.destinyRegion.label}</strong>
          </div>
          <div class="sb-env-box terrain">
            <span class="sb-env-lbl">机缘 · 地形 (+4%)</span>
            <strong class="sb-env-val">${challenge.destinyTerrain.label}</strong>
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
          <span class="sb-sec-title">今日守擂敌阵（全 UR）</span>
          <span class="sb-sec-meta">点击卡牌查看属性</span>
        </div>
        <div class="sb-formation-grid" id="sb-enemy-grid"></div>
      </section>

      <section class="sb-section-card">
        <div class="sb-sec-head">
          <span class="sb-sec-title">我方列阵</span>
          <span class="sb-quota-pill ${check.valid ? 'ok' : ''}">${check.count} / 5</span>
        </div>
        <div class="sb-formation-grid" id="sb-player-grid"></div>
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

      ${reportHtml}
    </div>
  `;

  // Mount native binder cards for Enemy 5-UR lineup
  const enemyGrid = container.querySelector('#sb-enemy-grid');
  if (enemyGrid) {
    for (const es of challenge.enemySlots) {
      const slotWrap = document.createElement('div');
      slotWrap.className = 'sb-card-slot';
      const f = es.features;
      const roleFit = f.role === es.role.fitRole;
      const badges = [];
      if (roleFit) badges.push(`<span class="sb-ft-mini good">${es.role.statLabel}+5%</span>`);
      if (f.region === challenge.destinyRegionKey) badges.push(`<span class="sb-ft-mini gold">${challenge.destinyRegion.label}</span>`);
      if (f.terrain === challenge.destinyTerrainKey) badges.push(`<span class="sb-ft-mini hit">${challenge.destinyTerrain.label.slice(0, 2)}</span>`);

      slotWrap.innerHTML = `<div class="sb-pos-hdr"><span class="sb-pos-name">${es.role.label}</span></div>`;
      const cardEl = createCompactCardElement(es.card, {
        onClick: (c) => { if (onInspectEnemyCard) onInspectEnemyCard(c, es.role); },
      });
      cardEl.classList.add('sb-compact-card');
      slotWrap.appendChild(cardEl);
      if (badges.length) {
        const bRow = document.createElement('div');
        bRow.className = 'sb-slot-badges';
        bRow.innerHTML = badges.join('');
        slotWrap.appendChild(bRow);
      }
      enemyGrid.appendChild(slotWrap);
    }
  }

  // Mount native binder cards (or empty picker tiles) for Player 5-slot lineup
  const playerGrid = container.querySelector('#sb-player-grid');
  if (playerGrid) {
    SANDBOX_ROLES.forEach((role, idx) => {
      const card = playerCards[idx];
      const slotWrap = document.createElement('div');
      slotWrap.className = 'sb-card-slot';
      slotWrap.innerHTML = `<div class="sb-pos-hdr"><span class="sb-pos-name">${role.label}</span><span class="sb-pos-fit">${role.roleLabel.slice(0, 2)}</span></div>`;

      if (!card) {
        const emptyBtn = document.createElement('button');
        emptyBtn.type = 'button';
        emptyBtn.className = 'binder-card sb-empty-card';
        emptyBtn.innerHTML = `<span class="sb-add-plus">＋</span><span class="sb-add-lbl">选择将领</span><span class="sb-add-sub">${role.roleLabel} · ${role.statLabel}+5%</span>`;
        emptyBtn.addEventListener('click', () => { if (onPickSlot) onPickSlot(idx, challenge); });
        slotWrap.appendChild(emptyBtn);
      } else {
        const f = getGeneralFeatures(card);
        const badges = [];
        if (f.role === role.fitRole) badges.push(`<span class="sb-ft-mini good">${role.statLabel}+5%</span>`);
        if (f.region === challenge.destinyRegionKey) badges.push(`<span class="sb-ft-mini gold">${challenge.destinyRegion.label}</span>`);
        if (f.terrain === challenge.destinyTerrainKey) badges.push(`<span class="sb-ft-mini hit">${challenge.destinyTerrain.label.slice(0, 2)}</span>`);

        const cardEl = createCompactCardElement(card, {
          onClick: (c) => { if (onInspectPlayerSlot) onInspectPlayerSlot(idx, c, challenge); },
        });
        cardEl.classList.add('sb-compact-card');
        slotWrap.appendChild(cardEl);
        if (badges.length) {
          const bRow = document.createElement('div');
          bRow.className = 'sb-slot-badges';
          bRow.innerHTML = badges.join('');
          slotWrap.appendChild(bRow);
        }
      }
      playerGrid.appendChild(slotWrap);
    });
  }

  // Pending reward banner button
  container.querySelector('#sb-btn-claim-banner')?.addEventListener('click', () => {
    if (onPromptClaimReward) onPromptClaimReward(sb, sb.lastReport);
  });

  // Smart auto-fill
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

  // Simulate battle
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
      if (onStateChanged) onStateChanged();
      renderSandboxView(container, state, callbacks);
      if (onWinCelebration) onWinCelebration(report);
      // Prompt manual claim modal popup for first daily win!
      if (sb.rewardClaimedDate !== sb.date && onPromptClaimReward) {
        onPromptClaimReward(sb, report);
      }
    } else {
      if (onStateChanged) onStateChanged();
      renderSandboxView(container, state, callbacks);
      if (onToast) onToast(`演武 ${report.myWins}:${report.enemyWins} 惜败，可查看敌我将领属性后变阵再战`);
    }
  });
}
