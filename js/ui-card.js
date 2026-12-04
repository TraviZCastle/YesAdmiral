// Full General Card & Compact Binder Card DOM Renderer
// Matches the tactile linen-parchment aesthetic of 100bcards with zero age fields!

import {
  STATS,
  ERAS,
  REGIONS,
  BRANCHES,
  TOTAL_POOL,
  getStatRarity,
  computeRankOutOfMillion,
} from './config.js';
import { TALENT_CATALOG } from './data-generals.js';
import { formatSerial } from './engine.js';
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

// Build Full Card Element (used in Reveal and Card Detail)
export function createFullCardElement(card, { onStatClick, onTalentClick, onScoreClick } = {}) {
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

  const talentsHtml = (card.talents || []).length
    ? card.talents
        .map((t) => {
          const info = TALENT_CATALOG[t] || { rarity: 'R', desc: '沙场历练习得的将星特技。' };
          return `
            <button type="button" class="talent-pill talent-${info.rarity}" data-talent="${t}">
              <span class="mini-rar rar-${info.rarity}">${info.rarity}</span>
              <span>${t}</span>
            </button>
          `;
        })
        .join('')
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

  el.querySelectorAll('.talent-pill').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (onTalentClick) onTalentClick(btn.dataset.talent, card);
    });
  });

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
      ctx.fillText('将星天赋：' + (card.talents.length ? card.talents.join(' · ') : '无'), 32, 706);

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
