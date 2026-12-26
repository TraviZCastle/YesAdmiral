// Multi-Formation ("布阵") Renderer (Up to 5 Five-Card Decks) + 6-Stat Sum Radar & High-Res Poster PNG Exporter

import { BRANCHES, STATS, getCardMedalInfo, getPlayerMedalCapPct } from './config.js?v=113';
import { formatSerial, encodeDeckCode } from './engine.js?v=113';
import { renderPortraitDataUrl } from './pixel-art.js?v=113';
import { renderMedalBadgeHTML } from './ui-card.js?v=113';

export const MAX_DECKS = 10;

// Encode a 5-card deck into a clean 4×4 uppercase alphanumeric code (XXXX-XXXX-XXXX-XXXX)
export function encodeDeckChallengeCode(_deck, cards) {
  return encodeDeckCode(cards);
}

export const DECK_ROLES = [
  { key: 'command_tent',  label: '大军统帅', icon: '👑', featured: true },
  { key: 'vanguard_camp', label: '陷阵虎将', icon: '⚔️' },
  { key: 'counsel_hall',  label: '帷幄军师', icon: '📜' },
  { key: 'supply_bureau', label: '经略督帅', icon: '🛡️' },
  { key: 'flank_corps',   label: '威震天下', icon: '🚩' },
];

function getBranchLabel(id) {
  return BRANCHES.find((b) => b.id === id)?.label || id;
}

export function getDeckCards(state, deck) {
  const slots = Array.isArray(deck?.slots) ? deck.slots : [null, null, null, null, null];
  return slots.map((uid) => (uid ? state.cards.find((c) => c.uid === uid) || null : null));
}

const HOF_STAT_TITLES = {
  command:   { badge: '👑', role: '统帅绝巅' },
  strategy:  { badge: '📜', role: '谋略绝巅' },
  logistics: { badge: '🌾', role: '后勤绝巅' },
  prestige:  { badge: '🚩', role: '威望绝巅' },
  fortune:   { badge: '✨', role: '天运绝巅' },
  valor:     { badge: '⚔️', role: '武勇绝巅' },
};

function truncateHofName(name, maxLen = 6) {
  const s = String(name || '');
  return s.length > maxLen ? `${s.slice(0, maxLen)}…` : s;
}

// Render "凌烟阁 · 六维榜" (Auto-ranked Top 5 per stat; shows #1 by default, expandable/collapsible)
export function renderHallOfFame(container, state, { expandedStats, onToggleStat, onToggleAll, onInspectCard }) {
  if (!container) return;
  const cards = Array.isArray(state.cards) ? state.cards : [];
  const allExpanded = STATS.every((st) => expandedStats.has(st.key));

  // Deduplicate by general name for historical cards (keep highest stat per dimension dynamically)
  const topByStat = {};
  for (const st of STATS) {
    const sorted = [...cards].sort((a, b) => {
      const diff = (b.stats?.[st.key] || 0) - (a.stats?.[st.key] || 0);
      if (diff !== 0) return diff;
      const scDiff = (b.score || 0) - (a.score || 0);
      if (scDiff !== 0) return scDiff;
      return (a.id || 0) - (b.id || 0);
    });
    const uniqueTop = [];
    const seen = new Set();
    for (const c of sorted) {
      const key = c.historical && c.name ? `h:${c.name}` : `u:${c.uid}`;
      if (seen.has(key)) continue;
      seen.add(key);
      uniqueTop.push(c);
      if (uniqueTop.length >= 5) break;
    }
    topByStat[st.key] = uniqueTop;
  }

  const tilesHtml = STATS.map((st) => {
    const meta = HOF_STAT_TITLES[st.key] || { badge: '⭐', role: st.label };
    const list = topByStat[st.key] || [];
    const top1 = list[0] || null;
    const runners = list.slice(1, 5);
    const isOpen = expandedStats.has(st.key);

    if (!top1) {
      return `
        <div class="hof-tile hof-empty">
          <div class="hof-tile-head">
            <span class="hof-stat-tag">${meta.badge} ${st.label}</span>
            <span class="hof-stat-val muted">--</span>
          </div>
          <div class="hof-empty-txt">暂无将领</div>
        </div>
      `;
    }

    const pUrl = renderPortraitDataUrl(top1);
    const topVal = top1.stats?.[st.key] || 0;
    const runnersHtml = runners.length > 0
      ? `<div class="hof-runners ${isOpen ? '' : 'hidden'}">
          ${runners
            .map((c, idx) => {
              const v = c.stats?.[st.key] || 0;
              return `
                <button type="button" class="hof-runner-row" data-hof-uid="${c.uid}" title="${c.name}">
                  <span class="hof-rank-num">${idx + 2}</span>
                  <span class="hof-rar-dot rar-${c.rarity}"></span>
                  <span class="hof-runner-name">${truncateHofName(c.name, 6)}</span>
                  <span class="hof-runner-val">${v}</span>
                </button>
              `;
            })
            .join('')}
        </div>`
      : '';

    return `
      <div class="hof-tile ${isOpen ? 'expanded' : ''}" data-stat-key="${st.key}">
        <div class="hof-tile-head">
          <span class="hof-stat-tag">${meta.badge} ${st.label}</span>
          <span class="hof-stat-val ${topVal >= 150 ? 'is-max' : ''}">${topVal}</span>
        </div>
        <div class="hof-top1-row">
          <button type="button" class="hof-top1-btn" data-hof-uid="${top1.uid}" title="查看 ${top1.name}">
            <img class="hof-avatar" src="${pUrl}" alt="${top1.name}" />
            <div class="hof-top1-info">
              <div class="hof-top1-name">${truncateHofName(top1.name, 6)}${renderMedalBadgeHTML(top1, { compact: false, placement: 'inline', medalCapPct: getPlayerMedalCapPct(state) })}</div>
              <div class="hof-top1-sub"><span class="hof-rar-pill rar-${top1.rarity}">${top1.rarity}</span> 总${top1.score}</div>
            </div>
          </button>
          ${
            runners.length > 0
              ? `<button type="button" class="hof-toggle-btn" data-toggle-stat="${st.key}" aria-expanded="${isOpen}" title="${isOpen ? '收起' : '展开前五'}">${isOpen ? '▴' : '▾'}</button>`
              : ''
          }
        </div>
        ${runnersHtml}
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="hof-card">
      <div class="hof-header">
        <div class="hof-title-wrap">
          <span class="hof-crown" aria-hidden="true">🏛️</span>
          <div>
            <div class="hof-title">凌烟阁 · 六维榜</div>
            <div class="hof-sub">自动收录麾下各维单项前五名将</div>
          </div>
        </div>
        ${
          cards.length > 1
            ? `<button type="button" id="btn-hof-toggle-all" class="hof-all-btn">${allExpanded ? '收起全部 ▴' : '展开前五 ▾'}</button>`
            : ''
        }
      </div>
      <div class="hof-grid">${tilesHtml}</div>
    </div>
  `;

  const allBtn = container.querySelector('#btn-hof-toggle-all');
  if (allBtn) {
    allBtn.addEventListener('click', () => onToggleAll(!allExpanded));
  }
  container.querySelectorAll('[data-toggle-stat]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleStat(btn.dataset.toggleStat);
    });
  });
  container.querySelectorAll('[data-hof-uid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.hofUid;
      if (uid && onInspectCard) onInspectCard(uid);
    });
  });
}

export function computeDeckSumStats(filledCards) {
  const sumStats = {};
  for (const st of STATS) {
    sumStats[st.key] = filledCards.reduce((acc, c) => acc + (c.stats[st.key] || 0), 0);
  }
  return sumStats;
}

// Inline SVG 6-Axis Radar Chart for the combined 5-card deck stats
function buildDeckRadarSVG(sumStats) {
  const cx = 110;
  const cy = 92;
  const maxR = 58;
  const maxScale = 750; // 5 generals * 150 max stat
  const angles = STATS.map((_, i) => -Math.PI / 2 + (i * Math.PI * 2) / 6);

  const rings = [0.25, 0.5, 0.75, 1]
    .map((f) => {
      const pts = angles
        .map((a) => `${(cx + Math.cos(a) * maxR * f).toFixed(1)},${(cy + Math.sin(a) * maxR * f).toFixed(1)}`)
        .join(' ');
      return `<polygon class="radar-grid-poly" points="${pts}" fill="none" stroke="rgba(125,105,82,0.22)" stroke-width="1" />`;
    })
    .join('');

  const spokes = angles
    .map(
      (a) =>
        `<line class="radar-axis-line" x1="${cx}" y1="${cy}" x2="${(cx + Math.cos(a) * maxR).toFixed(1)}" y2="${(cy + Math.sin(a) * maxR).toFixed(1)}" stroke="rgba(125,105,82,0.2)" stroke-width="1" />`
    )
    .join('');

  const dataPts = STATS.map((st, i) => {
    const val = sumStats[st.key] || 0;
    const norm = Math.max(0.08, Math.min(1, val / maxScale));
    return {
      x: cx + Math.cos(angles[i]) * maxR * norm,
      y: cy + Math.sin(angles[i]) * maxR * norm,
      lx: cx + Math.cos(angles[i]) * (maxR + 18),
      ly: cy + Math.sin(angles[i]) * (maxR + 15),
      label: st.label,
      val,
    };
  });

  const poly = dataPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const dots = dataPts
    .map((p) => `<circle class="radar-dot deck-radar-dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2" fill="#a7772f" stroke="#faf7f0" stroke-width="1.2" />`)
    .join('');
  const labels = dataPts
    .map(
      (p) =>
        `<text class="radar-axis-label" x="${p.lx.toFixed(1)}" y="${p.ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="10" font-weight="800" fill="#6f6575">${p.label}</text>`
    )
    .join('');

  return `
    <svg class="deck-radar-svg" viewBox="0 0 220 184" aria-label="阵容六维综合雷达图">
      ${rings}
      ${spokes}
      <polygon class="radar-data-poly" points="${poly}" fill="rgba(167, 119, 47, 0.28)" stroke="#8a5a1c" stroke-width="1.8" stroke-linejoin="round" />
      ${dots}
      ${labels}
    </svg>
  `;
}

export function renderFormationsView(
  container,
  state,
  { onPickSlot, onRemoveSlot, onInspectCard, onRenameDeck, onDeleteDeck, onAddDeck, onExportPng, onGoHome }
) {
  const decks = state.decks || [];
  const medalCapPct = getPlayerMedalCapPct(state);
  container.innerHTML = '';

  decks.forEach((deck, deckIdx) => {
    const slots = getDeckCards(state, deck);
    const filled = slots.filter(Boolean);
    const totalScore = filled.reduce((s, c) => s + (c.score || 0), 0);
    const avgScore = filled.length ? Math.round(totalScore / filled.length) : 0;
    const sumStats = computeDeckSumStats(filled);

    const cardEl = document.createElement('section');
    cardEl.className = 'deck-stage-card';
    cardEl.innerHTML = `
      <div class="deck-stage-head">
        <div class="deck-title-edit">
          <span class="deck-index-badge">#${deckIdx + 1}</span>
          <input type="text" class="deck-name-input" maxlength="16" value="${(deck.name || '我的百万雄兵').replace(/"/g, '&quot;')}" aria-label="阵容名称" />
          <span class="deck-edit-hint" title="点击修改阵容名称">✎</span>
        </div>
        <div class="deck-head-right">
          <div class="deck-power-badges">
            <span class="dp-pill">已编入 <strong>${filled.length} / 5</strong></span>
            <span class="dp-pill dp-gold">总战力 <strong>${totalScore}</strong></span>
            ${filled.length ? `<span class="dp-pill">均评 <strong>${avgScore}</strong></span>` : ''}
          </div>
          ${
            decks.length > 1
              ? `<button type="button" class="deck-delete-btn" title="删除当前阵容" aria-label="删除当前阵容">✕</button>`
              : ''
          }
        </div>
      </div>

      <div class="deck-slots-grid"></div>

      ${
        filled.length > 0
          ? `
        <div class="deck-summary-visual">
          <div class="deck-radar-box">${buildDeckRadarSVG(sumStats)}</div>
          <div class="deck-sum-stats-panel">
            <div class="dssp-title">六维属性总和</div>
            <div class="deck-stat-strip">
              ${STATS.map((s) => `
                <div class="dss-item">
                  <span class="dss-lbl">${s.label}</span>
                  <strong class="dss-val">${sumStats[s.key]}</strong>
                </div>
              `).join('')}
            </div>
          </div>
        </div>`
          : `
        <div class="deck-empty-tip">
          从「图鉴」中挑选最多 <strong>5 位名将</strong> 排兵布阵（当前图鉴已收录 ${state.cards.length} 位将领）。
          ${state.cards.length === 0 ? `<button type="button" class="link-inline-btn btn-deck-go-home">去主页开启卡包</button>` : ''}
        </div>`
      }

      <div class="deck-actions-row">
        <button type="button" class="pill-btn-primary btn-export-deck-png" ${filled.length === 0 ? 'disabled' : ''}>
          🖼️ 生成并下载阵容海报 (PNG)
        </button>
      </div>
    `;

    const grid = cardEl.querySelector('.deck-slots-grid');
    slots.forEach((card, slotIdx) => {
      const role = DECK_ROLES[slotIdx];
      const slotEl = document.createElement('div');
      slotEl.className = `deck-slot ${role.featured ? 'slot-featured' : ''} ${card ? `slot-filled rarity-${card.rarity}` : 'slot-empty'}`;

      if (card) {
        const portrait = renderPortraitDataUrl(card);
        const dm = getCardMedalInfo(card, medalCapPct);
        slotEl.innerHTML = `
          <div class="ds-role-ribbon">${role.icon} ${role.label}</div>
          <div class="ds-card-inner">
            <div class="ds-portrait">
              <img src="${portrait}" alt="${card.name}" draggable="false" />
              ${renderMedalBadgeHTML(card, { placement: 'binder', medalCapPct })}
              <span class="binder-score-pill rar-${card.rarity}">${card.rarity} ${card.score}${dm.bonusPct > 0 ? `<span class="score-medal-plus"> +${dm.bonusPct}%</span>` : ''}</span>
            </div>
            <div class="ds-meta">
              <div class="ds-name">${card.name}</div>
              <div class="ds-sub">${card.faction} · ${getBranchLabel(card.branch)}</div>
            </div>
            <div class="ds-slot-btns">
              <button type="button" class="ds-mini-btn" data-act="swap">更换</button>
              <button type="button" class="ds-mini-btn ds-remove" data-act="remove">移出</button>
            </div>
          </div>
        `;
        slotEl.querySelector('.ds-portrait').addEventListener('click', () => onInspectCard && onInspectCard(card));
        slotEl.querySelector('[data-act="swap"]').addEventListener('click', (e) => {
          e.stopPropagation();
          onPickSlot && onPickSlot(deckIdx, slotIdx);
        });
        slotEl.querySelector('[data-act="remove"]').addEventListener('click', (e) => {
          e.stopPropagation();
          onRemoveSlot && onRemoveSlot(deckIdx, slotIdx);
        });
      } else {
        slotEl.innerHTML = `
          <div class="ds-role-ribbon">${role.icon} ${role.label}</div>
          <button type="button" class="ds-empty-btn">
            <span class="ds-plus">＋</span>
            <span class="ds-empty-lbl">从图鉴选将</span>
          </button>
        `;
        slotEl.querySelector('.ds-empty-btn').addEventListener('click', () => onPickSlot && onPickSlot(deckIdx, slotIdx));
      }
      grid.appendChild(slotEl);
    });

    const nameInput = cardEl.querySelector('.deck-name-input');
    nameInput.addEventListener('change', (e) => {
      const val = e.target.value.trim() || `第${deckIdx + 1}军团`;
      e.target.value = val;
      if (onRenameDeck) onRenameDeck(deckIdx, val);
    });

    cardEl.querySelector('.deck-delete-btn')?.addEventListener('click', () => {
      if (onDeleteDeck) onDeleteDeck(deckIdx);
    });
    cardEl.querySelector('.btn-export-deck-png')?.addEventListener('click', () => {
      if (onExportPng) onExportPng(deckIdx);
    });
    cardEl.querySelector('.btn-deck-go-home')?.addEventListener('click', () => {
      if (onGoHome) onGoHome();
    });

    container.appendChild(cardEl);
  });

  // "+" Add New Deck Button below (up to 5 decks max)
  if (decks.length < MAX_DECKS) {
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.id = 'btn-add-deck';
    addBtn.className = 'add-deck-btn';
    addBtn.innerHTML = `
      <span class="add-deck-plus">＋</span>
      <span>新增阵容（${decks.length} / ${MAX_DECKS}）</span>
    `;
    addBtn.addEventListener('click', () => onAddDeck && onAddDeck());
    container.appendChild(addBtn);
  }
}

// Render a 1280 x 940 High-Resolution Showcase Poster PNG of the 5-card Deck + Combined 6-Stat Radar Chart!
export async function exportDeckToPng(state, deck) {
  const slots = getDeckCards(state, deck);
  const filled = slots.filter(Boolean);
  const totalScore = filled.reduce((s, c) => s + (c.score || 0), 0);
  const avgScore = filled.length ? Math.round(totalScore / filled.length) : 0;
  const sumStats = computeDeckSumStats(filled);

  const W = 1280;
  const H = 940;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 1. Warm archival paper background + subtle grid
  ctx.fillStyle = '#efeee9';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(34, 27, 37, 0.045)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y < H; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }

  // Gilded museum double frame
  ctx.strokeStyle = 'rgba(167, 119, 47, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 20, W - 40, H - 40);
  ctx.strokeStyle = 'rgba(167, 119, 47, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  // 2. Header Banner
  ctx.fillStyle = '#a7772f';
  ctx.font = '900 22px -apple-system, "PingFang SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('百万雄兵 · 名将布阵殿堂', 54, 70);

  ctx.fillStyle = '#221b25';
  ctx.font = '900 44px -apple-system, "PingFang SC", sans-serif';
  ctx.fillText(deck?.name || '我的百万雄兵', 54, 124);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#855618';
  ctx.font = '900 32px ui-monospace, monospace';
  ctx.fillText(`总战力 ${totalScore}`, W - 54, 94);
  ctx.fillStyle = '#6f6575';
  ctx.font = '700 18px -apple-system, "PingFang SC", sans-serif';
  ctx.fillText(`出战 ${filled.length} / 5 将  ·  均评 ${avgScore}`, W - 54, 126);

  const divGrad = ctx.createLinearGradient(54, 0, W - 54, 0);
  divGrad.addColorStop(0, 'rgba(167, 119, 47, 0.65)');
  divGrad.addColorStop(1, 'rgba(167, 119, 47, 0.08)');
  ctx.fillStyle = divGrad;
  ctx.fillRect(54, 146, W - 108, 2);

  // Preload portraits
  const loadedImgs = await Promise.all(
    slots.map((card) => {
      if (!card) return Promise.resolve(null);
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = renderPortraitDataUrl(card);
      });
    })
  );

  // 3. Draw 5 Showcase General Cards
  const borderColors = {
    N:   ['#d6cfc2', '#afa799'],
    R:   ['#5e9cff', '#1d4fc0'],
    SR:  ['#c194ff', '#5a2ac0'],
    SSR: ['#ffe58f', '#c96a08'],
    UR:  ['#ff70d9', '#38bdf8'],
  };

  const cardW = 216;
  const cardH = 408;
  const gap = 22;
  const startX = (W - (cardW * 5 + gap * 4)) / 2;
  const baseY = 194;

  slots.forEach((card, i) => {
    const role = DECK_ROLES[i];
    const x = startX + i * (cardW + gap);
    const y = role.featured ? baseY - 14 : baseY + 6;

    ctx.fillStyle = role.featured ? '#855618' : '#231b28';
    ctx.beginPath();
    ctx.roundRect(x + 34, y - 30, cardW - 68, 24, 12);
    ctx.fill();
    ctx.fillStyle = '#fff6e0';
    ctx.font = '800 13px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(role.label, x + cardW / 2, y - 14);

    if (!card) {
      ctx.save();
      ctx.strokeStyle = 'rgba(167, 119, 47, 0.35)';
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, 16);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fill();
      ctx.fillStyle = '#9c92a0';
      ctx.font = '700 16px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText('虚位以待', x + cardW / 2, y + cardH / 2);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.shadowColor = 'rgba(26, 20, 36, 0.24)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 10;
    const [c1, c2] = borderColors[card.rarity] || borderColors.N;
    const bGrad = ctx.createLinearGradient(x, y, x + cardW, y + cardH);
    bGrad.addColorStop(0, c1);
    bGrad.addColorStop(1, c2);
    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 16);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#f5eee1';
    ctx.beginPath();
    ctx.roundRect(x + 7, y + 7, cardW - 14, cardH - 14, 11);
    ctx.fill();

    const img = loadedImgs[i];
    const px = x + 13;
    const py = y + 13;
    const pw = cardW - 26;
    const ph = 110;
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 7);
      ctx.clip();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, px, py, pw, ph);
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(18, 14, 24, 0.72)';
    ctx.beginPath();
    ctx.roundRect(px + 5, py + ph - 22, 74, 17, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 10px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`NO.${formatSerial(card.id)}`, px + 9, py + ph - 10);

    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.roundRect(px, py + ph + 10, 38, 22, 5);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 12px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(card.rarity, px + 19, py + ph + 25);

    ctx.fillStyle = '#221b25';
    ctx.font = '900 18px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    const shortName = card.name.length > 6 ? card.name.slice(0, 6) + '…' : card.name;
    ctx.fillText(shortName, px + 44, py + ph + 27);

    ctx.fillStyle = c2;
    ctx.font = '900 20px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(card.score), px + pw, py + ph + 27);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#6f6575';
    ctx.font = '600 12px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(`${card.faction} · ${getBranchLabel(card.branch)}`, px, py + ph + 49);
    ctx.fillStyle = '#3d3342';
    ctx.font = '700 12px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(`战役：${card.battle}`, px, py + ph + 68);

    STATS.forEach((st, si) => {
      const sy = py + ph + 92 + si * 23;
      const val = card.stats[st.key] || 50;
      ctx.fillStyle = '#7a7180';
      ctx.font = '600 11px -apple-system, "PingFang SC", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(st.label, px, sy);

      ctx.fillStyle = 'rgba(138, 90, 28, 0.16)';
      ctx.fillRect(px + 34, sy - 9, pw - 66, 8);
      ctx.fillStyle = val >= 120 ? '#d97706' : val >= 102 ? '#7c3aed' : '#a7772f';
      ctx.fillRect(px + 34, sy - 9, Math.min(pw - 66, (val / 185) * (pw - 66)), 8);

      ctx.fillStyle = '#221b25';
      ctx.font = '800 11px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(String(val), px + pw, sy);
    });

    if (card.talents && card.talents[0]) {
      ctx.fillStyle = '#231b28';
      ctx.beginPath();
      ctx.roundRect(px, y + cardH - 34, pw, 22, 6);
      ctx.fill();
      ctx.fillStyle = '#ffe58f';
      ctx.font = '700 11px -apple-system, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`★ ${card.talents.slice(0, 2).join(' · ')}`, px + pw / 2, y + cardH - 19);
    }
  });

  // 4. Combined 6-Stat Radar Chart & Sum Summary Panel at Bottom!
  const panelX = 54;
  const panelY = 636;
  const panelW = W - 108;
  const panelH = 224;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.strokeStyle = 'rgba(167, 119, 47, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(panelX, panelY, panelW, panelH, 18);
  ctx.fill();
  ctx.stroke();

  // Left: Hexagonal 6-Stat Combined Radar Chart
  const rcx = panelX + 210;
  const rcy = panelY + 114;
  const maxR = 74;
  const maxSumScale = 860;
  const angles = STATS.map((_, i) => -Math.PI / 2 + (i * Math.PI * 2) / 6);

  // Concentric hexagon rings
  ctx.strokeStyle = 'rgba(125, 105, 82, 0.24)';
  ctx.lineWidth = 1.2;
  for (const f of [0.25, 0.5, 0.75, 1]) {
    ctx.beginPath();
    angles.forEach((a, idx) => {
      const rx = rcx + Math.cos(a) * maxR * f;
      const ry = rcy + Math.sin(a) * maxR * f;
      if (idx === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    });
    ctx.closePath();
    ctx.stroke();
  }
  // Spokes
  angles.forEach((a) => {
    ctx.beginPath();
    ctx.moveTo(rcx, rcy);
    ctx.lineTo(rcx + Math.cos(a) * maxR, rcy + Math.sin(a) * maxR);
    ctx.stroke();
  });
  // Data polygon
  const rPts = STATS.map((st, i) => {
    const v = sumStats[st.key] || 0;
    const norm = Math.max(0.1, Math.min(1, v / maxSumScale));
    return { x: rcx + Math.cos(angles[i]) * maxR * norm, y: rcy + Math.sin(angles[i]) * maxR * norm, st, v };
  });
  ctx.beginPath();
  rPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = 'rgba(167, 119, 47, 0.28)';
  ctx.fill();
  ctx.strokeStyle = '#855618';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Vertex dots & axis labels
  rPts.forEach((p, i) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#a7772f';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const lx = rcx + Math.cos(angles[i]) * (maxR + 26);
    const ly = rcy + Math.sin(angles[i]) * (maxR + 20);
    ctx.fillStyle = '#221b25';
    ctx.font = '800 14px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.st.label, lx, ly);
  });

  // Right: 6-Stat Sum Breakdown Bars
  const bx = panelX + 430;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#855618';
  ctx.font = '900 20px -apple-system, "PingFang SC", sans-serif';
  ctx.fillText('五将六维综合实力（总和）', bx, panelY + 42);

  STATS.forEach((st, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const sx = bx + col * 350;
    const sy = panelY + 86 + row * 48;
    const val = sumStats[st.key] || 0;

    ctx.fillStyle = '#6f6575';
    ctx.font = '700 16px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(st.label, sx, sy);

    ctx.fillStyle = 'rgba(138, 90, 28, 0.16)';
    ctx.beginPath();
    ctx.roundRect(sx + 52, sy - 13, 196, 13, 6);
    ctx.fill();

    ctx.fillStyle = val >= 720 ? '#d97706' : val >= 600 ? '#7c3aed' : '#a7772f';
    ctx.beginPath();
    ctx.roundRect(sx + 52, sy - 13, Math.min(196, (val / maxSumScale) * 196), 13, 6);
    ctx.fill();

    ctx.fillStyle = '#221b25';
    ctx.font = '900 18px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(val), sx + 308, sy);
  });

  // 5. Footer Watermark
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8a5a1c';
  ctx.font = '800 16px -apple-system, "PingFang SC", sans-serif';
  ctx.fillText('《百万雄兵》 古今中外军事将领集换卡', 54, H - 40);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#7a7180';
  ctx.font = '600 15px ui-monospace, monospace';
  ctx.fillText('yesadmiral.netlify.app', W - 54, H - 40);

  return canvas.toDataURL('image/png');
}
