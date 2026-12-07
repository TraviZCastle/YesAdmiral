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
} from './config.js';
import { TALENT_CATALOG } from './data-generals.js?v=19';
import { formatSerial } from './engine.js?v=19';
import { renderPortraitDataUrl } from './pixel-art.js';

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
    return `<polygon points="${pts}" fill="none" stroke="rgba(125,105,82,0.22)" stroke-width="1" />`;
  });

  const spokes = angles
    .map(
      (a) =>
        `<line x1="${cx}" y1="${cy}" x2="${(cx + Math.cos(a) * maxR).toFixed(1)}" y2="${(cy + Math.sin(a) * maxR).toFixed(1)}" stroke="rgba(125,105,82,0.2)" stroke-width="1" />`
    )
    .join('');

  const dataPts = STATS.map((s, i) => {
    const val = card.stats[s.key] || 50;
    const norm = Math.max(0.12, Math.min(1, val / 185));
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
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${fill}" stroke="#f5eee1" stroke-width="1.2" />`;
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
        <polygon points="${polyStr}" fill="rgba(167, 119, 47, 0.24)" stroke="#8a5a1c" stroke-width="1.8" stroke-linejoin="round" />
        ${dots}
      </svg>
      ${labelsHtml}
    </div>
  `;
}

// Dimension-indexed talent pools for multi-dimensional coverage (filtered by era & branch)
const DIM_TALENT_POOLS = {
  command:   ['大军统筹', '兵种协同', '治军严明', '纪律铁军', '步骑协同', '铁壁防御', '渡河强攻', '山地作战'],
  strategy:  ['料敌先机', '声东击西', '围点打援', '奇袭专家', '隐忍待机', '斥候耳目', '夜战好手', '游击袭扰'],
  logistics: ['千里转饷', '粮道统筹', '筑城大师', '坚壁清野', '军工革新', '长途奔袭', '屯田足食', '炮火覆盖'],
  prestige:  ['威震敌胆', '军魂凝心', '号令诸侯', '合纵联军'],
  fortune:   ['天时借势', '绝境翻盘', '临危不乱', '逢凶化吉'],
  valor:     ['万夫莫敌', '破阵尖刀', '先登死士', '阵前斗将', '骑兵冲锋', '百步穿杨', '箭阵齐射'],
};

const ANCIENT_ONLY_TALENTS = new Set(['步骑协同', '屯田足食', '箭阵齐射', '百步穿杨', '骑兵冲锋']);
const MODERN_ONLY_TALENTS = new Set(['炮火覆盖', '军工革新']);

// Build full multi-dimensional talent list for any card (works for both new & previously saved cards!)
// UR: 8–10 talents covering all 6 dimensions; SSR: 5–6; SR: 3–4; R: 2; N: 1
export function getCardTalents(card) {
  if (!card) return [];
  const base = Array.isArray(card.talents) ? [...card.talents] : [];
  const targetByRar = { N: 1, R: 2, SR: 3, SSR: 5, UR: 8 };
  const extraByRar  = { N: 0, R: 0, SR: 1, SSR: 1, UR: 2 };
  const seed = (card.historicalId || card.id || 1) * 2654435761;
  const targetCount = (targetByRar[card.rarity] || 2) + (extraByRar[card.rarity] ? (seed >>> 3) % (extraByRar[card.rarity] + 1) : 0);

  if (base.length >= targetCount) return base;

  const isModern = card.era === 'modern';
  const isAncient = card.era === 'ancient' || card.era === 'classical' || card.era === 'medieval';
  const isNavy = card.branch === 'navy';

  const result = [...base];
  const seen = new Set(result);

  // Order dimensions by this general's actual stats descending so their strengths get covered first
  const statOrder = STATS
    .map((s) => ({ key: s.key, val: card.stats?.[s.key] ?? 60 }))
    .sort((a, b) => b.val - a.val);

  const pickFromDim = (dimKey, offset = 0) => {
    const pool = (DIM_TALENT_POOLS[dimKey] || []).filter((name) => {
      if (seen.has(name)) return false;
      if (isModern && ANCIENT_ONLY_TALENTS.has(name)) return false;
      if (isAncient && MODERN_ONLY_TALENTS.has(name)) return false;
      if (name === '水战统帅' && !isNavy) return false;
      return true;
    });
    if (!pool.length) return null;
    const idx = ((seed >>> 5) + offset * 7 + dimKey.charCodeAt(0)) % pool.length;
    return pool[idx];
  };

  // Pass 1: ensure coverage across distinct dimensions (UR covers all 6; SSR covers top 4-5; SR covers top 3)
  const coveredDims = new Set(result.map((t) => TALENT_CATALOG[t]?.stat).filter(Boolean));
  for (let i = 0; i < statOrder.length && result.length < targetCount; i++) {
    const { key } = statOrder[i];
    if (coveredDims.has(key)) continue;
    const picked = pickFromDim(key, i);
    if (picked) {
      result.push(picked);
      seen.add(picked);
      coveredDims.add(key);
    }
  }

  // Pass 2: fill remaining slots on the general's highest dimensions (so UR/SSR show deep mastery)
  let round = 1;
  while (result.length < targetCount && round <= 4) {
    let added = false;
    for (let i = 0; i < statOrder.length && result.length < targetCount; i++) {
      const picked = pickFromDim(statOrder[i].key, round * 13 + i);
      if (picked) {
        result.push(picked);
        seen.add(picked);
        added = true;
      }
    }
    if (!added) break;
    round++;
  }

  return result;
}

// Compute effective rarity & exact 1,000,000 rank for a talent on a specific general!
// Strictly calibrated by BOTH the general's governing stat AND the card's rarity tier:
//   - UR cards: can reach UR (stat >= 160 or UR signature talent)
//   - SSR cards: capped at SSR, except extreme 170+ specialty stats (e.g. 吕布 武勇 182 -> UR ~#7)
//   - SR cards: strictly capped at SSR (ZERO UR talents!), SSR requires stat >= 150
//   - R cards: strictly capped at SR; N cards: strictly capped at R
export function getCardTalentInfo(talentName, card) {
  const base = TALENT_CATALOG[talentName] || { rarity: 'R', stat: 'command', desc: '沙场历练习得的将星特技。' };
  const statKey = base.stat || 'command';
  const statVal = card?.stats?.[statKey] ?? card?.score ?? 80;
  const cardRar = card?.rarity || 'R';

  // Determine talent rarity from governing stat
  let statIdx = 1; // R
  if (statVal >= 160) statIdx = 4;      // UR
  else if (statVal >= 140) statIdx = 3; // SSR
  else if (statVal >= 120) statIdx = 2; // SR

  // Base catalog rarity (signature talents carry inherent prestige on high-tier cards)
  const baseIdx = RARITY_INDEX[base.rarity] || 1;
  let effectiveIdx = Math.max(baseIdx, statIdx);

  // Enforce strict card-tier calibration so SR never gets UR talents!
  if (cardRar === 'N') {
    effectiveIdx = 1; // R max
  } else if (cardRar === 'R') {
    effectiveIdx = Math.min(effectiveIdx, statVal >= 130 ? 2 : 1); // SR max
  } else if (cardRar === 'SR') {
    // SR cards NEVER get UR talents; SSR only when governing stat is truly standout (>= 150)
    if (effectiveIdx >= 3) {
      effectiveIdx = statVal >= 150 ? 3 : 2;
    }
  } else if (cardRar === 'SSR') {
    // SSR cards reach UR only on iconic 170+ peak stats (like 吕布 武勇 182, 关羽 威望 178/武勇 170)
    if (effectiveIdx >= 4 && statVal < 170) {
      effectiveIdx = 3;
    }
  }
  // UR cards keep full access to UR (effectiveIdx up to 4)

  const effectiveRarity = ['N', 'R', 'SR', 'SSR', 'UR'][effectiveIdx] || 'R';

  // Clamp effectiveStat into the rarity's band so a capped SR talent never outranks UR legends
  const boundsByRar = {
    R:   [100, 119],
    SR:  [120, 139],
    SSR: [140, 159],
    UR:  [160, 198],
  };
  const [lo, hi] = boundsByRar[effectiveRarity] || [100, 119];
  const effectiveStat = Math.max(lo, Math.min(hi, statVal));
  const { rank: baseRank } = computeRankOutOfMillion(effectiveStat);

  // Tiny deterministic +/-6% tie-breaker per talent name so two talents on the same stat don't tie identically
  let hash = (card?.historicalId || card?.id || 1) * 2654435761;
  for (let i = 0; i < talentName.length; i++) {
    hash = ((hash << 5) - hash + talentName.charCodeAt(i)) >>> 0;
  }
  const jitter = 0.94 + ((hash % 120) / 1000);
  const rank = Math.max(1, Math.min(TOTAL_POOL, Math.round(baseRank * jitter)));

  const topLabels = {
    R:   '百万雄兵排名前 5 分之一',
    SR:  '百万雄兵排名前 40 分之一',
    SSR: '百万雄兵排名前 400 分之一',
    UR:  '百万雄兵排名前 5000 分之一',
  };
  return {
    name: talentName,
    rarity: effectiveRarity,
    statKey,
    statVal,
    rank,
    topLabel: topLabels[effectiveRarity] || topLabels.R,
    desc: base.desc,
  };
}

// Sort talents strictly by effective rarity descending (UR -> SSR -> SR -> R), then by rank ascending!
// Automatically uses multi-dimensional expanded talents when `card` is provided.
export function getSortedTalents(talents = [], card = null) {
  const list = card ? getCardTalents(card) : [...talents];
  return list.sort((a, b) => {
    const ia = getCardTalentInfo(a, card);
    const ib = getCardTalentInfo(b, card);
    const rd = (RARITY_INDEX[ib.rarity] || 1) - (RARITY_INDEX[ia.rarity] || 1);
    return rd !== 0 ? rd : ia.rank - ib.rank;
  });
}

// Build Full Card Element (used in Reveal and Card Detail)
export function createFullCardElement(card, { onStatClick, onTalentClick, onMoreTalentsClick, onScoreClick } = {}) {
  const el = document.createElement('div');
  el.className = `general-card rarity-${card.rarity}`;

  const portraitUrl = renderPortraitDataUrl(card);
  const eraLabel = getLabel(ERAS, card.era);
  const regionLabel = getLabel(REGIONS, card.region);
  const branchLabel = getLabel(BRANCHES, card.branch);
  const branchIcon = getIcon(BRANCHES, card.branch);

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

  el.innerHTML = `
    <div class="card-shell">
      <div class="card-holo-shine"></div>
      <div class="card-holo-glare"></div>
      ${fxHtml}
      <div class="card-portrait-frame">
        <img class="card-portrait-img" src="${portraitUrl}" alt="${card.name}" draggable="false" />
        <div class="portrait-serial">NO. ${formatSerial(card.id)}</div>
        ${card.historical ? `<div class="portrait-hist-badge">🏛 史实名将</div>` : ''}
      </div>

      <div class="card-body-linen">
        <div class="card-head-row">
          <div class="card-name-group">
            <span class="rarity-badge rar-${card.rarity}">${card.rarity}</span>
            <div class="card-name-stack">
              <h3 class="card-name">${card.name}</h3>
              ${card.subName ? `<div class="card-subname">${card.subName}</div>` : ''}
            </div>
          </div>
          <button type="button" class="card-score-btn txt-${card.rarity}" title="点击查看百万雄兵排名">
            ${card.score}
          </button>
        </div>

        <div class="card-origin-lines">
          <div>${[card.period, card.faction, regionLabel].filter((v, i, arr) => v && arr.indexOf(v) === i).join(' · ')}</div>
          <div>${eraLabel} · ${branchIcon} ${branchLabel}</div>
        </div>

        <dl class="military-meta-grid">
          <div class="mm-cell">
            <dt>统兵职衔</dt>
            <dd>${card.troopScale}</dd>
          </div>
          <div class="mm-cell">
            <dt>代表战役</dt>
            <dd>${card.battle}</dd>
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

// Build Compact Binder Card (for Collection Grid & Batch Results)
export function createCompactCardElement(card, { onClick, onToggleFav, showNew = false } = {}) {
  const el = document.createElement('article');
  el.className = `binder-card rarity-${card.rarity}`;

  const portraitUrl = renderPortraitDataUrl(card);
  const branchLabel = getLabel(BRANCHES, card.branch);

  el.innerHTML = `
    <div class="binder-portrait">
      <img src="${portraitUrl}" alt="${card.name}" loading="lazy" draggable="false" />
      <span class="binder-serial">NO. ${formatSerial(card.id)}</span>
      <span class="binder-score-pill rar-${card.rarity}">${card.rarity} ${card.score}</span>
      ${showNew && card._isNew ? `<span class="binder-new-tag">NEW</span>` : ''}
      ${card.historical ? `<span class="binder-hist-dot" title="史实名将">🏛</span>` : ''}
    </div>
    <div class="binder-info">
      <div class="binder-text">
        <div class="binder-name">${card.name}</div>
        <div class="binder-sub">${card.faction} · ${branchLabel}</div>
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
        ctx.fillRect(x + 124, y - 14, Math.min(118, (card.stats[s.key] / 185) * 118), 12);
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
