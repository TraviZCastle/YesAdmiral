// 5-Card General Lineup ("我的武将阵容") Renderer, Favorite Picker & High-Res Poster PNG Exporter

import { BRANCHES, STATS } from './config.js';
import { formatSerial } from './engine.js';
import { renderPortraitDataUrl } from './pixel-art.js';

export const DECK_ROLES = [
  { key: 'vanguard',  label: '先锋', icon: '🐎' },
  { key: 'left',      label: '左翼', icon: '🛡️' },
  { key: 'commander', label: '主帅', icon: '👑', featured: true },
  { key: 'strategist', label: '军师', icon: '📜' },
  { key: 'right',     label: '右翼', icon: '⚔️' },
];

function getBranchLabel(id) {
  return BRANCHES.find((b) => b.id === id)?.label || id;
}

export function getDeckCards(state) {
  const deck = Array.isArray(state.deck) ? state.deck : [null, null, null, null, null];
  return deck.map((uid) => (uid ? state.cards.find((c) => c.uid === uid) || null : null));
}

export function renderDeckView(container, state, { onPickSlot, onRemoveSlot, onInspectCard, onRenameDeck, onExportPng, onCopySummary, onGoCollection }) {
  const slots = getDeckCards(state);
  const filled = slots.filter(Boolean);
  const totalScore = filled.reduce((s, c) => s + (c.score || 0), 0);
  const avgScore = filled.length ? Math.round(totalScore / filled.length) : 0;
  const totalCards = state.cards.length;

  // Compute average 6-stat profile across filled slots
  const avgStats = {};
  for (const st of STATS) {
    avgStats[st.key] = filled.length
      ? Math.round(filled.reduce((sum, c) => sum + (c.stats[st.key] || 0), 0) / filled.length)
      : 0;
  }

  container.innerHTML = `
    <div class="deck-stage-card">
      <div class="deck-stage-head">
        <div class="deck-title-edit">
          <input type="text" id="deck-name-input" class="deck-name-input" maxlength="16" value="${(state.deckName || '我的百万雄兵').replace(/"/g, '&quot;')}" aria-label="阵容名称" />
          <span class="deck-edit-hint" title="点击修改军团名称">✎</span>
        </div>
        <div class="deck-power-badges">
          <span class="dp-pill">已编入 <strong>${filled.length} / 5</strong></span>
          <span class="dp-pill dp-gold">总战力 <strong>${totalScore}</strong></span>
          ${filled.length ? `<span class="dp-pill">均评 <strong>${avgScore}</strong></span>` : ''}
        </div>
      </div>

      <div class="deck-slots-grid" id="deck-slots-grid"></div>

      ${
        filled.length > 0
          ? `
        <div class="deck-stat-strip">
          ${STATS.map((s) => `
            <div class="dss-item">
              <span class="dss-lbl">${s.label}</span>
              <strong class="dss-val">${avgStats[s.key]}</strong>
            </div>
          `).join('')}
        </div>`
          : `
        <div class="deck-empty-tip">
          从「图鉴」中挑选最多 <strong>5 位名将</strong> 排兵布阵（当前图鉴已收录 ${totalCards} 位将领）。
          ${totalCards === 0 ? `<button type="button" id="btn-deck-go-all" class="link-inline-btn">去主页开启卡包</button>` : ''}
        </div>`
      }

      <div class="deck-actions-row">
        <button type="button" id="btn-export-deck-png" class="pill-btn-primary" ${filled.length === 0 ? 'disabled' : ''}>
          🖼️ 生成并下载阵容海报 (PNG)
        </button>
        <button type="button" id="btn-copy-deck-text" class="pill-btn-white" ${filled.length === 0 ? 'disabled' : ''}>
          📋 复制阵容战报
        </button>
      </div>
    </div>
  `;

  const grid = container.querySelector('#deck-slots-grid');
  slots.forEach((card, idx) => {
    const role = DECK_ROLES[idx];
    const slotEl = document.createElement('div');
    slotEl.className = `deck-slot ${role.featured ? 'slot-featured' : ''} ${card ? `slot-filled rarity-${card.rarity}` : 'slot-empty'}`;

    if (card) {
      const portrait = renderPortraitDataUrl(card);
      slotEl.innerHTML = `
        <div class="ds-role-ribbon">${role.icon} ${role.label}</div>
        <div class="ds-card-inner">
          <div class="ds-portrait">
            <img src="${portrait}" alt="${card.name}" draggable="false" />
            <span class="ds-rar-pill rar-${card.rarity}">${card.rarity} ${card.score}</span>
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
        onPickSlot && onPickSlot(idx);
      });
      slotEl.querySelector('[data-act="remove"]').addEventListener('click', (e) => {
        e.stopPropagation();
        onRemoveSlot && onRemoveSlot(idx);
      });
    } else {
      slotEl.innerHTML = `
        <div class="ds-role-ribbon">${role.icon} ${role.label}</div>
        <button type="button" class="ds-empty-btn">
          <span class="ds-plus">＋</span>
          <span class="ds-empty-lbl">从图鉴选将</span>
        </button>
      `;
      slotEl.querySelector('.ds-empty-btn').addEventListener('click', () => onPickSlot && onPickSlot(idx));
    }
    grid.appendChild(slotEl);
  });

  const nameInput = container.querySelector('#deck-name-input');
  nameInput.addEventListener('change', (e) => {
    const val = e.target.value.trim() || '我的百万雄兵';
    e.target.value = val;
    if (onRenameDeck) onRenameDeck(val);
  });

  container.querySelector('#btn-export-deck-png')?.addEventListener('click', () => {
    if (onExportPng) onExportPng();
  });
  container.querySelector('#btn-copy-deck-text')?.addEventListener('click', () => {
    if (onCopySummary) onCopySummary();
  });
  container.querySelector('#btn-deck-go-all')?.addEventListener('click', () => {
    if (onGoCollection) onGoCollection();
  });
}

// Render a 1280 x 760 High-Resolution Showcase Poster PNG of the 5-card General Deck!
export async function exportDeckToPng(state) {
  const slots = getDeckCards(state);
  const filled = slots.filter(Boolean);
  const totalScore = filled.reduce((s, c) => s + (c.score || 0), 0);
  const avgScore = filled.length ? Math.round(totalScore / filled.length) : 0;

  const W = 1280;
  const H = 760;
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
  ctx.fillText('百万雄兵 · 名将阵容殿堂', 54, 72);

  ctx.fillStyle = '#221b25';
  ctx.font = '900 44px -apple-system, "PingFang SC", sans-serif';
  ctx.fillText(state.deckName || '我的百万雄兵', 54, 126);

  // Right stats badge
  ctx.textAlign = 'right';
  ctx.fillStyle = '#855618';
  ctx.font = '900 32px ui-monospace, monospace';
  ctx.fillText(`总战力 ${totalScore}`, W - 54, 96);
  ctx.fillStyle = '#6f6575';
  ctx.font = '700 18px -apple-system, "PingFang SC", sans-serif';
  ctx.fillText(`出战 ${filled.length} / 5 将  ·  均评 ${avgScore}`, W - 54, 128);

  // Divider line
  const divGrad = ctx.createLinearGradient(54, 0, W - 54, 0);
  divGrad.addColorStop(0, 'rgba(167, 119, 47, 0.65)');
  divGrad.addColorStop(1, 'rgba(167, 119, 47, 0.08)');
  ctx.fillStyle = divGrad;
  ctx.fillRect(54, 148, W - 108, 2);

  // Preload portrait images for all filled slots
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

  // 3. Draw 5 Showcase General Cards across the center
  const borderColors = {
    N:   ['#d6cfc2', '#afa799'],
    R:   ['#5e9cff', '#1d4fc0'],
    SR:  ['#c194ff', '#5a2ac0'],
    SSR: ['#ffe58f', '#c96a08'],
    UR:  ['#ff70d9', '#38bdf8'],
  };

  const cardW = 216;
  const cardH = 420;
  const gap = 22;
  const startX = (W - (cardW * 5 + gap * 4)) / 2;
  const baseY = 196;

  slots.forEach((card, i) => {
    const role = DECK_ROLES[i];
    const x = startX + i * (cardW + gap);
    const y = role.featured ? baseY - 16 : baseY + 6;

    // Role pill above card
    ctx.fillStyle = role.featured ? '#855618' : '#231b28';
    ctx.beginPath();
    ctx.roundRect(x + 48, y - 30, cardW - 96, 24, 12);
    ctx.fill();
    ctx.fillStyle = '#fff6e0';
    ctx.font = '800 13px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${role.label}`, x + cardW / 2, y - 14);

    if (!card) {
      // Empty gilded dashed slot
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

    // Soft drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(26, 20, 36, 0.24)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 12;
    const [c1, c2] = borderColors[card.rarity] || borderColors.N;
    const bGrad = ctx.createLinearGradient(x, y, x + cardW, y + cardH);
    bGrad.addColorStop(0, c1);
    bGrad.addColorStop(1, c2);
    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 16);
    ctx.fill();
    ctx.restore();

    // Parchment body
    ctx.fillStyle = '#f5eee1';
    ctx.beginPath();
    ctx.roundRect(x + 7, y + 7, cardW - 14, cardH - 14, 11);
    ctx.fill();

    // Portrait (crisp pixelated!)
    const img = loadedImgs[i];
    const px = x + 13;
    const py = y + 13;
    const pw = cardW - 26;
    const ph = 112;
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 7);
      ctx.clip();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, px, py, pw, ph);
      ctx.restore();
    }

    // Serial & Rarity pill
    ctx.fillStyle = 'rgba(18, 14, 24, 0.72)';
    ctx.beginPath();
    ctx.roundRect(px + 5, py + ph - 22, 74, 17, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 10px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`NO.${formatSerial(card.id)}`, px + 9, py + ph - 10);

    // Name + Rarity + Score
    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.roundRect(px, py + ph + 12, 38, 22, 5);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 12px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(card.rarity, px + 19, py + ph + 27);

    ctx.fillStyle = '#221b25';
    ctx.font = '900 18px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    const shortName = card.name.length > 6 ? card.name.slice(0, 6) + '…' : card.name;
    ctx.fillText(shortName, px + 44, py + ph + 29);

    ctx.fillStyle = c2;
    ctx.font = '900 20px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(card.score), px + pw, py + ph + 29);

    // Faction & Battle
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6f6575';
    ctx.font = '600 12px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(`${card.faction} · ${getBranchLabel(card.branch)}`, px, py + ph + 52);
    ctx.fillStyle = '#3d3342';
    ctx.font = '700 12px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(`战役：${card.battle}`, px, py + ph + 72);

    // 6-stat mini bars
    STATS.forEach((st, si) => {
      const sy = py + ph + 98 + si * 24;
      const val = card.stats[st.key] || 50;
      ctx.fillStyle = '#7a7180';
      ctx.font = '600 11px -apple-system, "PingFang SC", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(st.label, px, sy);

      ctx.fillStyle = 'rgba(138, 90, 28, 0.16)';
      ctx.fillRect(px + 34, sy - 9, pw - 66, 8);
      ctx.fillStyle = val >= 140 ? '#d97706' : val >= 120 ? '#7c3aed' : '#a7772f';
      ctx.fillRect(px + 34, sy - 9, Math.min(pw - 66, (val / 185) * (pw - 66)), 8);

      ctx.fillStyle = '#221b25';
      ctx.font = '800 11px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(String(val), px + pw, sy);
    });

    // Top talent badge at bottom
    if (card.talents && card.talents[0]) {
      ctx.fillStyle = '#231b28';
      ctx.beginPath();
      ctx.roundRect(px, y + cardH - 36, pw, 22, 6);
      ctx.fill();
      ctx.fillStyle = '#ffe58f';
      ctx.font = '700 11px -apple-system, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`★ ${card.talents.slice(0, 2).join(' · ')}`, px + pw / 2, y + cardH - 21);
    }
  });

  // 4. Footer Watermark
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8a5a1c';
  ctx.font = '800 16px -apple-system, "PingFang SC", sans-serif';
  ctx.fillText('《百万雄兵》 古今中外军事将领集换卡', 54, H - 46);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#7a7180';
  ctx.font = '600 15px ui-monospace, monospace';
  ctx.fillText('yesadmiral.netlify.app', W - 54, H - 46);

  return canvas.toDataURL('image/png');
}
