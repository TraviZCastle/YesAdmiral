// Full General Card & Compact Binder Card DOM Renderer
// Matches the tactile linen-parchment aesthetic of 100bcards with zero age fields!

import {
  STATS,
  ERAS,
  REGIONS,
  BRANCHES,
  TOTAL_POOL,
  RARITY_INDEX,
  getStatRarity,
  computeRankOutOfMillion,
  getCardMedalInfo,
} from './config.js?v=113';
import { TALENT_CATALOG, isTalentHistoricalMatch } from './data-generals.js?v=113';
import { formatSerial } from './engine.js?v=113';
import { renderPortraitDataUrl } from './pixel-art.js?v=113';
import { getOrderedFeatureLabels } from './data-features.js?v=113';

function getLabel(list, id) {
  return list.find((x) => x.id === id)?.label || id;
}

function getIcon(list, id) {
  return list.find((x) => x.id === id)?.icon || '';
}

// Build interactive 6-axis hexagonal radar chart SVG
function buildRadarHTML(card) {
  const cx = 130;
  const cy = 96;
  const maxR = 60;
  const angles = STATS.map((_, i) => -Math.PI / 2 + (i * Math.PI * 2) / 6);

  const ringPolys = [0.25, 0.5, 0.75, 1].map((f) => {
    const pts = angles
      .map((a) => `${(cx + Math.cos(a) * maxR * f).toFixed(1)},${(cy + Math.sin(a) * maxR * f).toFixed(1)}`)
      .join(' ');
    return `<polygon class="radar-grid-poly" points="${pts}" fill="none" stroke="rgba(125,105,82,0.22)" stroke-width="1" />`;
  });

  const spokes = angles
    .map(
      (a) =>
        `<line class="radar-axis-line" x1="${cx}" y1="${cy}" x2="${(cx + Math.cos(a) * maxR).toFixed(1)}" y2="${(cy + Math.sin(a) * maxR).toFixed(1)}" stroke="rgba(125,105,82,0.2)" stroke-width="1" />`
    )
    .join('');

  const dataPts = STATS.map((s, i) => {
    const val = card.stats[s.key] || 45;
    const norm = Math.max(0.12, Math.min(1, val / 150));
    const x = cx + Math.cos(angles[i]) * maxR * norm;
    const y = cy + Math.sin(angles[i]) * maxR * norm;
    return { x, y, s, val, rar: getStatRarity(val) };
  });

  const polyStr = dataPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  const dotColors = {
    R: '#2563eb',
    SR: '#7c3aed',
    SSR: '#d97706',
    UR: '#db2777',
  };

  const dots = dataPts
    .map((p) => {
      const fill = p.rar ? dotColors[p.rar] : '#7b5b36';
      const r = p.rar ? 4 : 2.8;
      return `<circle class="radar-dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${fill}" stroke="#f5eee1" stroke-width="1.2" />`;
    })
    .join('');

  // Label buttons positioned around the hexagon
  const labelPositions = [
    { cls: 'pos-top',    key: 'command' },
    { cls: 'pos-tr',     key: 'strategy' },
    { cls: 'pos-br',     key: 'logistics' },
    { cls: 'pos-bottom', key: 'prestige' },
    { cls: 'pos-bl',     key: 'fortune' },
    { cls: 'pos-tl',     key: 'valor' },
  ];

  const labelsHtml = labelPositions
    .map(({ cls, key }) => {
      const s = STATS.find((x) => x.key === key);
      const val = card.stats[key] || 50;
      const rar = getStatRarity(val);
      const badge = rar ? `<span class="mini-rar rar-${rar}">${rar}</span>` : '';
      return `
        <button type="button" class="radar-stat-btn ${cls}" data-stat-key="${key}">
          <span class="rs-label">${s.label}</span>
          <span class="rs-val ${rar ? `txt-${rar}` : ''}">${val}${badge}</span>
        </button>
      `;
    })
    .join('');

  return `
    <div class="radar-wrap">
      <svg class="radar-svg" viewBox="0 0 260 192" aria-hidden="true">
        ${ringPolys.join('')}
        ${spokes}
        <polygon class="radar-data-poly" points="${polyStr}" fill="rgba(167, 119, 47, 0.24)" stroke="#8a5a1c" stroke-width="1.8" stroke-linejoin="round" />
        ${dots}
      </svg>
      ${labelsHtml}
    </div>
  `;
}

// Build full multi-dimensional, historically-accurate talent list for any card!
// Counts: UR = 20, SSR = 10..15 (<= 15), SR = 5..8, R = 2..4, N = 1..2
// Every picked talent is strictly filtered by era & branch via isTalentHistoricalMatch().
export function getCardTalents(card) {
  if (!card) return [];
  const era = card.era || 'classical';
  const branch = card.branch || 'infantry';
  const rawBase = Array.isArray(card.talents) ? card.talents : [];
  const base = rawBase.filter((name, i) => rawBase.indexOf(name) === i && isTalentHistoricalMatch(name, era, branch));

  const seed = Math.abs((card.historicalId || card.id || 1) * 2654435761) >>> 0;
  let targetCount;
  if (card.rarity === 'UR')       targetCount = 20;
  else if (card.rarity === 'SSR') targetCount = 10 + ((seed >>> 3) % 6); // 10..15 (<= 15)
  else if (card.rarity === 'SR')  targetCount = 5 + ((seed >>> 3) % 4);  // 5..8
  else if (card.rarity === 'R')   targetCount = 2 + ((seed >>> 3) % 3);  // 2..4
  else                            targetCount = 1 + ((seed >>> 3) % 2);  // 1..2

  if (base.length >= targetCount) return base.slice(0, targetCount);

  const result = [...base];
  const seen = new Set(result);

  // Order dimensions by this general's actual stats descending so their strengths come first
  const statOrder = STATS
    .map((s) => ({ key: s.key, val: card.stats?.[s.key] ?? 60 }))
    .sort((a, b) => b.val - a.val);

  // Build dimension-indexed compatible candidates from TALENT_CATALOG (excluding commander-unique signatureOnly skills)
  const dimPools = { command: [], strategy: [], logistics: [], prestige: [], fortune: [], valor: [] };
  for (const [name, meta] of Object.entries(TALENT_CATALOG)) {
    if (meta.signatureOnly) continue;
    if (!isTalentHistoricalMatch(name, era, branch)) continue;
    if (dimPools[meta.stat]) dimPools[meta.stat].push(name);
  }
  // Sort each dim pool deterministically with higher-tier signature talents earlier, R foundational talents later
  for (const dimKey of Object.keys(dimPools)) {
    dimPools[dimKey].sort((a, b) => {
      const ra = RARITY_INDEX[TALENT_CATALOG[a]?.rarity || 'R'] || 1;
      const rb = RARITY_INDEX[TALENT_CATALOG[b]?.rarity || 'R'] || 1;
      if (rb !== ra) return rb - ra;
      // Deterministic shuffle within same base rarity per general
      const ha = ((seed ^ (a.charCodeAt(0) * 131 + a.length * 17)) >>> 0) % 997;
      const hb = ((seed ^ (b.charCodeAt(0) * 131 + b.length * 17)) >>> 0) % 997;
      return ha - hb;
    });
  }

  // Also ensure foundational R-tier talents are reserved for bottom slots on UR/SSR
  const bottomRReserve = card.rarity === 'UR' ? 5 : card.rarity === 'SSR' ? 3 : 0;
  const nonRTarget = Math.max(result.length, targetCount - bottomRReserve);

  const pickNextFromDim = (dimKey, preferR = false) => {
    const candidates = (dimPools[dimKey] || []).filter((n) => !seen.has(n));
    if (!candidates.length) return null;
    if (preferR) {
      const rOnly = candidates.filter((n) => (TALENT_CATALOG[n]?.rarity || 'R') === 'R');
      if (rOnly.length) return rOnly[((seed >>> 7) + dimKey.charCodeAt(0)) % rOnly.length];
    } else {
      const nonR = candidates.filter((n) => (TALENT_CATALOG[n]?.rarity || 'R') !== 'R');
      if (nonR.length) return nonR[0];
    }
    return candidates[0];
  };

  // Pass 1: ensure all 6 dimensions are represented (for upper/mid slots)
  const coveredDims = new Set(result.map((t) => TALENT_CATALOG[t]?.stat).filter(Boolean));
  for (let i = 0; i < statOrder.length && result.length < nonRTarget; i++) {
    const { key } = statOrder[i];
    if (coveredDims.has(key)) continue;
    const picked = pickNextFromDim(key, false);
    if (picked) {
      result.push(picked);
      seen.add(picked);
      coveredDims.add(key);
    }
  }

  // Pass 2: fill up to nonRTarget round-robin across dimensions (strongest dims first)
  let guard = 0;
  while (result.length < nonRTarget && guard < 30) {
    let added = false;
    for (let i = 0; i < statOrder.length && result.length < nonRTarget; i++) {
      const picked = pickNextFromDim(statOrder[i].key, false);
      if (picked) {
        result.push(picked);
        seen.add(picked);
        added = true;
      }
    }
    if (!added) break;
    guard++;
  }

  // Pass 3: fill remaining slots (and bottom foundational R slots!) round-robin across dimensions
  guard = 0;
  while (result.length < targetCount && guard < 40) {
    let added = false;
    for (let i = 0; i < statOrder.length && result.length < targetCount; i++) {
      const picked = pickNextFromDim(statOrder[i].key, result.length >= nonRTarget);
      if (picked) {
        result.push(picked);
        seen.add(picked);
        added = true;
      }
    }
    if (!added) break;
    guard++;
  }

  return result;
}

// Compute effective rarity & exact 1,000,000 rank for a talent on a specific general!
// Forms a natural rarity pyramid INCLUDING foundational R-tier talents on UR (20) & SSR (10..15):
//   - UR cards: ~3-4 UR, ~5-6 SSR, ~5-6 SR, ~5-6 R (never anachronistic!)
//   - SSR cards: 0-2 UR (170+ peak only), ~4-5 SSR, ~3-4 SR, ~3-4 R
//   - SR cards: strictly 0 UR talents (max SSR if stat >= 150)
//   - R/N cards: max SR / R respectively
export function getCardTalentInfo(talentName, card, knownList = null) {
  const base = TALENT_CATALOG[talentName] || { rarity: 'R', stat: 'command', desc: '沙场历练习得的将星特技。' };
  const statKey = base.stat || 'command';
  const rawStat = card?.stats?.[statKey] ?? card?.score ?? 80;
  const cardRar = card?.rarity || 'R';

  const list = knownList || (card ? getCardTalents(card) : []);
  const total = list.length || 1;
  const idx = list.indexOf(talentName);
  const posRatio = idx >= 0 && total > 1 ? idx / (total - 1) : 0;

  // Signature base talents (original card.talents) get no slot decay unless past the foundational cutoff
  const origCount = Array.isArray(card?.talents) ? card.talents.length : 1;
  let decay = 0;
  let forceMaxR = false;
  if (idx >= origCount) {
    if (posRatio >= 0.72 && (cardRar === 'UR' || cardRar === 'SSR' || cardRar === 'SR')) {
      decay = 36;
      forceMaxR = true; // Guarantee foundational R-tier inclusion!
    } else if (posRatio >= 0.48) {
      decay = 20;
    } else if (posRatio >= 0.24) {
      decay = 10;
    }
  }

  const adjustedStat = Math.max(60, rawStat - decay);

  // Determine rarity from adjusted governing stat (150-point scale)
  let statIdx = 1; // R
  if (adjustedStat >= 135) statIdx = 4;      // UR
  else if (adjustedStat >= 120) statIdx = 3; // SSR
  else if (adjustedStat >= 102) statIdx = 2; // SR

  // Signature slots preserve base catalog rarity floor
  const baseIdx = idx >= 0 && idx < origCount ? (RARITY_INDEX[base.rarity] || 1) : 1;
  let effectiveIdx = Math.max(baseIdx, statIdx);

  if (forceMaxR) {
    effectiveIdx = 1; // Foundational R-tier skill
  } else if (cardRar === 'N') {
    effectiveIdx = 1;
  } else if (cardRar === 'R') {
    effectiveIdx = Math.min(effectiveIdx, rawStat >= 94 && idx === 0 ? 2 : 1);
  } else if (cardRar === 'SR') {
    if (effectiveIdx >= 3) {
      effectiveIdx = (adjustedStat >= 126 && idx < Math.max(2, origCount)) ? 3 : 2;
    }
  } else if (cardRar === 'SSR') {
    // Only iconic 141+ peak stats on top signature slots reach UR
    if (effectiveIdx >= 4 && (adjustedStat < 141 || idx >= Math.max(2, origCount))) {
      effectiveIdx = 3;
    }
  } else if (cardRar === 'UR') {
    // Keep UR tier special: top ~20% (up to 4 talents) reach UR when stat qualifies
    if (effectiveIdx >= 4 && posRatio >= 0.24 && idx >= origCount) {
      effectiveIdx = 3;
    }
  }

  const effectiveRarity = ['N', 'R', 'SR', 'SSR', 'UR'][effectiveIdx] || 'R';

  // Clamp effectiveStat into the rarity's band so rank strictly aligns with rarity tier
  const boundsByRar = {
    R:   [60, 89],
    SR:  [90, 119],
    SSR: [120, 134],
    UR:  [135, 150],
  };
  const [lo, hi] = boundsByRar[effectiveRarity] || [60, 89];
  const effectiveStat = Math.max(lo, Math.min(hi, adjustedStat));
  const { rank: baseRank } = computeRankOutOfMillion(effectiveStat);

  // Tiny deterministic +/-6% tie-breaker per talent name
  let hash = (card?.historicalId || card?.id || 1) * 2654435761;
  for (let i = 0; i < talentName.length; i++) {
    hash = ((hash << 5) - hash + talentName.charCodeAt(i)) >>> 0;
  }
  const jitter = 0.94 + ((hash % 120) / 1000);
  const rank = Math.max(1, Math.min(TOTAL_POOL, Math.round(baseRank * jitter)));

  const topLabels = {
    R:   '百万雄兵排名前 200,000 名',
    SR:  '百万雄兵排名前 1,452 名',
    SSR: '百万雄兵排名前 396 名',
    UR:  '百万雄兵排名前 100 名',
  };
  return {
    name: talentName,
    rarity: effectiveRarity,
    statKey,
    statVal: rawStat,
    rank,
    topLabel: topLabels[effectiveRarity] || topLabels.R,
    desc: base.desc,
  };
}

// Sort talents strictly by effective rarity descending (UR -> SSR -> SR -> R), then by rank ascending!
export function getSortedTalents(talents = [], card = null) {
  const list = card ? getCardTalents(card) : [...talents];
  const infoMap = new Map();
  for (const t of list) {
    infoMap.set(t, getCardTalentInfo(t, card, list));
  }
  return list.sort((a, b) => {
    const ia = infoMap.get(a);
    const ib = infoMap.get(b);
    const rd = (RARITY_INDEX[ib.rarity] || 1) - (RARITY_INDEX[ia.rarity] || 1);
    return rd !== 0 ? rd : ia.rank - ib.rank;
  });
}

function truncateDisplayName(name, maxChars = 7) {
  const s = String(name || '');
  return s.length > maxChars ? `${s.slice(0, maxChars - 1)}...` : s;
}

// Build Full Card Element (used in Reveal and Card Detail)
// Render 🎖️ Medal Badge HTML for any card (copies >= 2)
// - 2~4 copies: 蓝底 1~3星 (🎖️ / 🎖️🎖️ / 🎖️🎖️🎖️) -> +1%
// - 5~7 copies: 紫底 1~3星 (🎖️ / 🎖️🎖️ / 🎖️🎖️🎖️) -> +2%
// - 8~10 copies: 金底 1~3星 (🎖️ / 🎖️🎖️ / 🎖️🎖️🎖️) -> +3%
// - 11~13 copies: 幻彩底 1~3星 (🎖️ / 🎖️🎖️ / 🎖️🎖️🎖️) -> +4%
// - 14+ copies: 幻彩底 + 🎖️×stars (4~10星 +5%, 每增10星 +1%, +10%封顶)
export function renderMedalBadgeHTML(card, { compact = false, placement = '', clickable = false, medalCapPct = 10 } = {}) {
  const m = getCardMedalInfo(card, medalCapPct);
  if (m.stars <= 0) return '';
  let inner = '';
  if (m.numeric) {
    inner = `<span class="mb-em">🎖️</span><span class="mb-cnt">×${m.stars}</span>`;
  } else if (compact) {
    inner = `<span class="mb-em">🎖️</span><span class="mb-cnt">×${m.stars}</span>`;
  } else {
    inner = `<span class="mb-em">${'🎖️'.repeat(m.stars)}</span>`;
  }
  const cls = [
    'medal-badge',
    m.cls,
    m.numeric ? 'medal-num' : '',
    compact ? 'medal-compact' : '',
    placement ? `medal-${placement}` : '',
    clickable ? 'is-clickable' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const tip = `${m.name}（已收集 ${m.copies} 张 · 勋阶 +${m.bonusPct}%）`;
  if (clickable) {
    return `<button type="button" class="${cls}" data-medal-btn="1" title="${tip}" aria-label="${tip}">${inner}</button>`;
  }
  return `<span class="${cls}" title="${tip}" aria-label="${tip}">${inner}</span>`;
}

// Create FULL-SIZE Interactive Trading Card DOM element (with pokemon-cards-css holographic foil & 3D tilt)
export function createFullCardElement(
  card,
  { onStatClick, onTalentClick, onMoreTalentsClick, onScoreClick, onMedalClick, showMedal = true, medalCapPct = 10 } = {}
) {
  const el = document.createElement('div');
  el.className = `general-card rarity-${card.rarity}`;

  const portraitUrl = renderPortraitDataUrl(card);
  const featureItems = getOrderedFeatureLabels(card);
  const featureStripHtml = featureItems
    .map((item, idx) => {
      const cls = idx === 3 ? 'cf-tag cf-ter' : idx === 4 ? 'cf-tag cf-rol' : 'cf-tag';
      const tip = item.statLabel ? `${item.dim}：${item.label}（对应${item.statLabel}）` : `${item.dim}：${item.label}`;
      return `<span class="${cls}" title="${tip}">${item.label}</span>`;
    })
    .join('');

  // Rarity-specific FX layers
  let fxHtml = '';
  if (card.rarity === 'SSR') {
    const sparkles = Array.from({ length: 10 }, (_, i) =>
      `<span class="twinkle" style="--tx:${8 + ((i * 29) % 84)}%;--ty:${6 + ((i * 41) % 86)}%;--td:${(i * 0.28).toFixed(2)}s"></span>`
    ).join('');
    fxHtml = `<div class="card-fx-twinkles">${sparkles}</div>`;
  } else if (card.rarity === 'UR') {
    const motes = Array.from({ length: 12 }, (_, i) =>
      `<span class="ur-mote" style="--mx:${6 + ((i * 23) % 88)}%;--md:${(i * 0.35).toFixed(2)}s"></span>`
    ).join('');
    fxHtml = `<div class="foil-skin"></div><div class="ur-motes">${motes}</div>`;
  }

  // Sort talents UR -> SSR -> SR -> R by each general's actual stat proficiency; max 2 rows (4 slots)
  const sortedTalents = getSortedTalents(card.talents || [], card);
  const hasMore = sortedTalents.length > 4;
  const visibleTalents = hasMore ? sortedTalents.slice(0, 3) : sortedTalents;

  const renderPill = (t) => {
    const info = getCardTalentInfo(t, card);
    return `
      <button type="button" class="talent-pill talent-${info.rarity}" data-talent="${t}">
        <span class="tp-badge rar-${info.rarity}">${info.rarity}</span>
        <span class="tp-name">${t}</span>
      </button>
    `;
  };

  const talentsHtml = visibleTalents.length
    ? visibleTalents.map(renderPill).join('') +
      (hasMore
        ? `<button type="button" class="talent-pill talent-more-btn" data-more-talents="1">
             <span>查看更多</span>
             <span class="tp-more-count">${sortedTalents.length}</span>
           </button>`
        : '')
    : `<span class="talent-empty">百战新锐 · 暂无专属天赋</span>`;

  const medalInfo = showMedal ? getCardMedalInfo(card, medalCapPct) : null;
  const medalScorePlusHtml =
    medalInfo && medalInfo.bonusPct > 0
      ? `<span class="card-score-plus">+${medalInfo.bonusPct}%</span>`
      : '';

  el.innerHTML = `
    <div class="card-shell">
      <div class="card-holo-shine"></div>
      <div class="card-holo-glare"></div>
      ${fxHtml}
      <div class="card-portrait-frame">
        <img class="card-portrait-img" src="${portraitUrl}" alt="${card.name}" draggable="false" />
        <div class="portrait-serial">NO. ${formatSerial(card.id)}</div>
        ${showMedal ? renderMedalBadgeHTML(card, { placement: 'portrait', clickable: Boolean(onMedalClick), medalCapPct }) : ''}
      </div>

      <div class="card-body-linen">
        <div class="card-head-row">
          <div class="card-name-group">
            <span class="rarity-badge rar-${card.rarity}">${card.rarity}</span>
            <div class="card-name-stack">
              <h3 class="card-name" title="${card.name}">${truncateDisplayName(card.name, 11)}</h3>
              ${card.subName ? `<div class="card-subname" title="${card.subName}">${card.subName}</div>` : `<div class="card-subname">&nbsp;</div>`}
            </div>
          </div>
          <button type="button" class="card-score-btn txt-${card.rarity}" title="点击查看百万雄兵排名">
            ${card.score}${medalScorePlusHtml}
          </button>
        </div>

        <div class="card-feature-strip" aria-label="名将五维特征（时代、战区、兵种、地形、身份）">
          ${featureStripHtml}
        </div>

        <dl class="military-meta-grid">
          <div class="mm-cell">
            <dt>统兵职衔</dt>
            <dd title="${card.troopScale}">${card.troopScale}</dd>
          </div>
          <div class="mm-cell">
            <dt>代表战役</dt>
            <dd title="${card.battle}">${card.battle}</dd>
          </div>
        </dl>

        <div class="card-quote">「${card.quote}」</div>

        ${buildRadarHTML(card)}

        <div class="card-talents-block">
          <div class="talents-label">将星天赋</div>
          <div class="talents-row">${talentsHtml}</div>
        </div>
      </div>
    </div>
  `;

  // Wire interactive stat/score/talent clicks
  el.querySelectorAll('.radar-stat-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onStatClick) onStatClick(btn.dataset.statKey, card);
    });
  });

  el.querySelectorAll('.talent-pill[data-talent]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onTalentClick) onTalentClick(btn.dataset.talent, card);
    });
  });

  const moreBtn = el.querySelector('.talent-more-btn');
  if (moreBtn) {
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onMoreTalentsClick) onMoreTalentsClick(card);
    });
  }

  const scoreBtn = el.querySelector('.card-score-btn');
  if (scoreBtn) {
    scoreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onScoreClick) onScoreClick(card);
    });
  }

  el.querySelectorAll('[data-medal-btn]').forEach((medalBtn) => {
    medalBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onMedalClick) onMedalClick(card);
    });
  });

  // Interactive 3D tilt + pokemon-cards-css holographic foil pointer tracking
  el.addEventListener('pointermove', (e) => {
    const rect = el.getBoundingClientRect();
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const rx = (py - 0.5) * -12;
    const ry = (px - 0.5) * 14;
    el.style.setProperty('--tilt-x', `${rx.toFixed(2)}deg`);
    el.style.setProperty('--tilt-y', `${ry.toFixed(2)}deg`);
    el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
    el.style.setProperty('--bg-x', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--bg-y', `${(py * 100).toFixed(1)}%`);
    el.style.setProperty('--glare-o', '0.85');
  });
  el.addEventListener('pointerleave', () => {
    el.style.setProperty('--tilt-x', '0deg');
    el.style.setProperty('--tilt-y', '0deg');
    el.style.setProperty('--glare-o', '0');
  });

  return el;
}

// Build Compact Binder Card (for Collection Grid, Batch Results & Sandbox Desktop)
export function createCompactCardElement(
  card,
  { onClick, onToggleFav, showNew = false, showMedalBadge = true, showScoreMedalPlus = true, medalCapPct = 10 } = {}
) {
  const el = document.createElement('article');
  el.className = `binder-card rarity-${card.rarity}`;

  const portraitUrl = renderPortraitDataUrl(card);
  const branchLabel = getLabel(BRANCHES, card.branch);
  const medalInfo = getCardMedalInfo(card, medalCapPct);

  el.innerHTML = `
    <div class="binder-portrait">
      <img src="${portraitUrl}" alt="${card.name}" loading="lazy" draggable="false" />
      <span class="binder-serial">NO. ${formatSerial(card.id)}</span>
      <span class="binder-score-pill rar-${card.rarity}">${card.rarity} ${card.score}${showScoreMedalPlus && medalInfo.bonusPct > 0 ? `<span class="score-medal-plus"> +${medalInfo.bonusPct}%</span>` : ''}</span>
      ${showNew && card._isNew ? `<span class="binder-new-tag">NEW</span>` : ''}
      ${showMedalBadge ? renderMedalBadgeHTML(card, { placement: 'binder', medalCapPct }) : ''}
    </div>
    <div class="binder-info">
      <div class="binder-text">
        <div class="binder-name" title="${card.name}">${truncateDisplayName(card.name, 7)}</div>
        <div class="binder-sub" title="${card.faction} · ${branchLabel}">${card.faction} · ${branchLabel}</div>
      </div>
      ${
        onToggleFav
          ? `<button type="button" class="binder-fav-btn ${card.favorite ? 'active' : ''}" aria-label="收藏">${card.favorite ? '♥' : '♡'}</button>`
          : ''
      }
    </div>
  `;

  el.addEventListener('click', () => {
    if (onClick) onClick(card);
  });

  const favBtn = el.querySelector('.binder-fav-btn');
  if (favBtn && onToggleFav) {
    favBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleFav(card, favBtn);
    });
  }

  return el;
}

// Export a downloadable 600x820 high-res PNG share card
export function exportCardToPng(card) {
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 820;
  const ctx = canvas.getContext('2d');

  // Outer border color by rarity
  const borderColors = {
    N: ['#d6cfc2', '#b8b0a2'],
    R: ['#5a9bff', '#1d4fc0'],
    SR: ['#b384ff', '#5a2ac0'],
    SSR: ['#ffe08a', '#c96a08'],
    UR: ['#ff7ee2', '#38bdf8'],
  };
  const [c1, c2] = borderColors[card.rarity] || borderColors.N;
  const grad = ctx.createLinearGradient(0, 0, 600, 820);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 600, 820);

  // Inner parchment body
  ctx.fillStyle = '#f5eee1';
  ctx.fillRect(18, 18, 564, 784);

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 32, 32, 536, 286);

      // Serial overlay
      ctx.fillStyle = 'rgba(20,16,24,0.68)';
      ctx.fillRect(42, 42, 134, 28);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px monospace';
      ctx.fillText(`NO. ${formatSerial(card.id)}`, 52, 61);

      // Rarity + Name + Score
      ctx.fillStyle = c2;
      ctx.fillRect(32, 338, 56, 36);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(card.rarity, 60, 363);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#221b25';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(card.name, 102, 366);

      ctx.textAlign = 'right';
      ctx.fillStyle = c2;
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText(String(card.score), 566, 368);

      // Sub info
      ctx.textAlign = 'left';
      ctx.fillStyle = '#6f6575';
      ctx.font = '18px sans-serif';
      ctx.fillText(`${card.period} · ${card.faction} · ${getLabel(BRANCHES, card.branch)}`, 32, 404);
      ctx.fillText(`统兵：${card.troopScale}   |   代表战役：${card.battle}`, 32, 434);

      // Quote
      ctx.fillStyle = '#3d3342';
      ctx.font = 'italic 17px sans-serif';
      ctx.fillText(`「${card.quote.slice(0, 30)}」`, 32, 474);

      // 6 stats list
      ctx.font = 'bold 19px sans-serif';
      STATS.forEach((s, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = 36 + col * 270;
        const y = 526 + row * 48;
        ctx.fillStyle = '#7b7280';
        ctx.fillText(s.label, x, y);
        ctx.fillStyle = '#221b25';
        ctx.fillText(String(card.stats[s.key]), x + 76, y);
        // mini bar
        ctx.fillStyle = 'rgba(138,90,28,0.18)';
        ctx.fillRect(x + 124, y - 14, 118, 12);
        ctx.fillStyle = '#a7772f';
        ctx.fillRect(x + 124, y - 14, Math.min(118, (card.stats[s.key] / 150) * 118), 12);
      });

      // Talents
      ctx.fillStyle = '#7b7280';
      ctx.font = '16px sans-serif';
      const pngTalents = getSortedTalents(card.talents || [], card);
      const talentLine = pngTalents.length
        ? pngTalents.slice(0, 5).join(' · ') + (pngTalents.length > 5 ? ` 等${pngTalents.length}项` : '')
        : '无';
      ctx.fillText('将星天赋：' + talentLine, 32, 706);

      // Footer branding
      ctx.fillStyle = '#a7772f';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('百万雄兵 · 古今中外军事将领集换卡', 32, 774);
      ctx.textAlign = 'right';
      const { rank } = computeRankOutOfMillion(card.score);
      ctx.fillStyle = '#6f6575';
      ctx.font = '15px monospace';
      ctx.fillText(`#${rank.toLocaleString()} / ${TOTAL_POOL.toLocaleString()}`, 566, 774);

      resolve(canvas.toDataURL('image/png'));
    };
    img.src = renderPortraitDataUrl(card);
  });
}
