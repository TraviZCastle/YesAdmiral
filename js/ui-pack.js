// 3D WebGL Foil Booster Pack Mount + Mini Pack Renderer (Faithful to 100bcards-cloud.pages.dev)

import { PACK_KINDS } from './data-packs.js?v=106';
import { Pack3DRenderer, TearRibbonsFX, getPackMiniArtworkUrl } from './pack3d.js?v=106';

let activeRenderer = null;
let ribbonsFX = null;
let lastPackId = null;
let activeMount = null; // { container, packId, count, torn, updateInPlace }

export function destroyActivePackRenderer() {
  if (activeRenderer) {
    activeRenderer.destroy();
    activeRenderer = null;
  }
  activeMount = null;
}

function ensureRibbonsFX() {
  if (!ribbonsFX) {
    const c = document.getElementById('ribbons-canvas');
    if (c) ribbonsFX = new TearRibbonsFX(c);
  }
  return ribbonsFX;
}

// Mini SVG emblem for small pack thumbnails (My Packs tray & Market cards)
function getPackEmblemSVG(packId) {
  if (packId === 'gold' || packId === 'goldLegends' || packId === 'historical') {
    return `<svg viewBox="0 0 64 64" class="emblem-svg" aria-hidden="true">
      <path d="M16 46 C10 34, 12 20, 22 14 C18 24, 18 34, 24 44 Z" fill="#ffe58f"/>
      <path d="M48 46 C54 34, 52 20, 42 14 C46 24, 46 34, 40 44 Z" fill="#ffe58f"/>
      <path d="M22 38 L25 22 L32 29 L39 22 L42 38 Z" fill="#fff4c2" stroke="#f5c049" stroke-width="1.5" stroke-linejoin="round"/>
      <circle cx="32" cy="17" r="3.5" fill="#fff7d6"/>
    </svg>`;
  }
  if (packId === 'navy') {
    return `<svg viewBox="0 0 64 64" class="emblem-svg" aria-hidden="true">
      <circle cx="32" cy="16" r="5" fill="none" stroke="#e0f2fe" stroke-width="3"/>
      <path d="M32 21 V48 M22 27 H42 M16 37 C16 47, 25 51, 32 51 C39 51, 48 47, 48 37" fill="none" stroke="#e0f2fe" stroke-width="3.5" stroke-linecap="round"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 64 64" class="emblem-svg" aria-hidden="true">
    <path d="M16 50 L48 14 M48 50 L16 14" stroke="#f8fafc" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M32 18 L45 24 V35 C45 43, 39 49, 32 52 C25 49, 19 43, 19 35 V24 Z" fill="rgba(18,14,32,0.8)" stroke="#fde68a" stroke-width="2.2"/>
    <polygon points="32,26 34.5,32 41,32.5 36,36.5 37.5,43 32,39.5 26.5,43 28,36.5 23,32.5 29.5,32" fill="#fde68a"/>
  </svg>`;
}

export function createPackVisualHTML(packId, { mini = false } = {}) {
  const def = PACK_KINDS[packId] || PACK_KINDS.base;
  const artUrl = getPackMiniArtworkUrl(def.id);
  return `
    <div class="foil-pack-art ${mini ? 'foil-pack-mini' : ''}" data-pack-id="${def.id}">
      <img class="pack-art-img" src="${artUrl}" alt="${def.name}" draggable="false" />
    </div>
  `;
}

// Mounts the WebGL 3D inflated foil pouch with real drag-right / tap tear-open choreography!
// Reuses the live WebGL context & compiled shader when switching packs or updating counts (0ms, no flicker!).
export function mountInteractivePack(container, packId, count, { onPrepareOpen, onTearComplete, onMultiOpen }) {
  if (
    activeMount &&
    activeMount.container === container &&
    !activeMount.torn &&
    activeRenderer &&
    !activeRenderer.destroyed &&
    container.querySelector('#pack3d-canvas')
  ) {
    activeMount.updateInPlace(packId, count, { onPrepareOpen, onTearComplete, onMultiOpen });
    return;
  }

  if (activeRenderer) {
    activeRenderer.destroy();
    activeRenderer = null;
  }
  activeMount = null;

  let curPackId = packId;
  let curCount = count;
  let cbPrepare = onPrepareOpen;
  let cbTearComplete = onTearComplete;
  const def = PACK_KINDS[curPackId] || PACK_KINDS.base;
  const didSwap = lastPackId && lastPackId !== curPackId;
  lastPackId = curPackId;

  container.innerHTML = `
    <div class="hero-pack-wrap">
      <div class="pack-wrap-3d" id="pack-wrap-3d">
        <div class="pack-ground-shadow"></div>
        <canvas id="pack3d-canvas" class="pack3d-canvas"></canvas>
        <button type="button" class="pouch-hit" id="hero-pack-trigger" aria-label="开启 ${def.name}">
          <span class="pouch-mouth" id="pouch-mouth"></span>
          <span class="tear-comet-hint" id="tear-comet-hint" aria-hidden="true"></span>
        </button>
      </div>
      <div id="hero-pack-count-slot">
        ${
          curCount > 1
            ? `<button type="button" id="btn-multi-open" class="multi-open-pill" aria-label="连开 ${curCount} 包">×${curCount}</button>`
            : `<div class="pack-count-badge">×${curCount}</div>`
        }
      </div>
    </div>
  `;

  const wrap3d = container.querySelector('#pack-wrap-3d');
  const canvas = container.querySelector('#pack3d-canvas');
  const trigger = container.querySelector('#hero-pack-trigger');
  const countSlot = container.querySelector('#hero-pack-count-slot');
  const hintComet = container.querySelector('#tear-comet-hint');

  const renderer = new Pack3DRenderer(canvas);
  activeRenderer = renderer;
  renderer.setPack(curPackId, didSwap);
  const ribbons = ensureRibbonsFX();

  const TIER_CSS = [
    ['rgba(255,250,235,0.9)', 'rgba(235,228,210,0.5)'],
    ['rgba(120,185,255,0.95)', 'rgba(59,130,246,0.6)'],
    ['rgba(216,160,255,0.95)', 'rgba(139,92,246,0.65)'],
    ['rgba(255,232,120,0.98)', 'rgba(245,158,11,0.75)'],
    ['rgba(255,150,235,0.98)', 'rgba(56,189,248,0.8)'],
  ];

  let dragging = false;
  let startX = 0;
  let startY = 0;
  let moved = false;
  let torn = false;
  let pending = null;
  let currentProgress = 0;
  let tearAnimRaf = null;
  let tearQty = 1;

  const ensurePending = (qty = tearQty) => {
    if (!pending && cbPrepare) {
      pending = cbPrepare(qty);
      if (pending) {
        const tier = pending.bestTier || 0;
        renderer.setGlowTier(tier);
        if (ribbons) ribbons.setTier(tier);
        const [g1, g2] = TIER_CSS[tier] || TIER_CSS[0];
        wrap3d.style.setProperty('--glow', g1);
        wrap3d.style.setProperty('--glow2', g2);
      }
    }
    return pending;
  };

  const setTearProgress = (p) => {
    currentProgress = Math.max(0, Math.min(1, p));
    renderer.tear = currentProgress;
    wrap3d.style.setProperty('--tear', `${(currentProgress * 100).toFixed(1)}%`);
    wrap3d.style.setProperty('--shine', String(Math.min(1, currentProgress * 1.4)));
    if (ribbons) {
      const rect = trigger.getBoundingClientRect();
      ribbons.setProgress(currentProgress, rect.left + rect.width * Math.max(0.15, currentProgress * 0.85), rect.top + rect.height * 0.13);
    }
  };

  const finishTear = () => {
    if (torn) return;
    torn = true;
    if (activeMount) activeMount.torn = true;
    hintComet.classList.add('hidden');
    wrap3d.classList.add('torn');
    renderer.targetFace = 1;
    setTearProgress(1);

    const data = ensurePending();
    if (ribbons) ribbons.triggerBurst(60 + (data?.bestTier || 0) * 24);

    // Phase: Torn top strip flies off (420ms) while pouch lifts then drops out (pack-out)
    const start = performance.now();
    const flyLoop = (now) => {
      const t = Math.min(1, (now - start) / 420);
      renderer.fly = Math.pow(t, 1.4);
      if (t < 1 && !renderer.destroyed) {
        requestAnimationFrame(flyLoop);
      }
    };
    requestAnimationFrame(flyLoop);

    wrap3d.classList.add('pack-exiting');
    setTimeout(() => {
      if (ribbons) ribbons.reset();
      if (cbTearComplete) cbTearComplete(data);
    }, 450);
  };

  // Auto-tear on tap or Multi-open (680ms smooth ease-in-out — matching 100bcards!)
  const runAutoTear = (qty = 1) => {
    if (torn) return;
    tearQty = qty;
    ensurePending(qty);
    hintComet.classList.add('hidden');
    wrap3d.classList.add('gripped');
    renderer.targetFace = 1;
    const t0 = performance.now();
    const dur = 680;
    const step = (now) => {
      if (torn || renderer.destroyed) return;
      const raw = Math.min(1, (now - t0) / dur);
      const eased = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
      setTearProgress(eased);
      if (raw < 1) {
        tearAnimRaf = requestAnimationFrame(step);
      } else {
        finishTear();
      }
    };
    tearAnimRaf = requestAnimationFrame(step);
  };

  // Spring back if user releases drag before 100%
  const springBack = () => {
    const startP = currentProgress;
    const t0 = performance.now();
    const step = (now) => {
      if (dragging || torn || renderer.destroyed) return;
      const dt = (now - t0) / 1000;
      const decay = (1 + 14 * dt) * Math.exp(-14 * dt);
      const next = startP * decay;
      if (next < 0.006) {
        setTearProgress(0);
        wrap3d.classList.remove('gripped');
        renderer.targetFace = 0;
        if (ribbons) ribbons.reset();
        return;
      }
      setTearProgress(next);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  trigger.addEventListener('pointermove', (e) => {
    const rect = trigger.getBoundingClientRect();
    if (!dragging && !torn) {
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      renderer.pointerYaw = nx * 0.45;
      renderer.pointerPitch = -ny * 0.25;
      return;
    }
    if (!dragging || torn) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > 6) moved = true;
    if (dx > 6 && Math.abs(dx) >= Math.abs(dy) * 0.55) {
      ensurePending();
      hintComet.classList.add('hidden');
      const span = Math.max(96, Math.min(170, rect.width * 0.72));
      const p = Math.min(1, dx / span);
      setTearProgress(p);
      if (p >= 0.98) {
        dragging = false;
        finishTear();
      }
    }
  });

  trigger.addEventListener('pointerleave', () => {
    renderer.pointerYaw = 0;
    renderer.pointerPitch = 0;
  });

  trigger.addEventListener('pointerdown', (e) => {
    if (torn || (e.button !== 0 && e.pointerType === 'mouse')) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    wrap3d.classList.add('gripped');
    renderer.targetFace = 1;
    trigger.setPointerCapture(e.pointerId);
  });

  const endPointer = () => {
    if (!dragging) return;
    dragging = false;
    if (torn) return;
    if (!moved) {
      runAutoTear();
    } else if (currentProgress < 0.98) {
      springBack();
    }
  };

  trigger.addEventListener('pointerup', endPointer);
  trigger.addEventListener('pointercancel', endPointer);
  trigger.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      runAutoTear();
    }
  });

  const bindMultiBtn = () => {
    const multiBtn = countSlot.querySelector('#btn-multi-open');
    if (multiBtn) {
      multiBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (torn) return;
        if (tearAnimRaf) cancelAnimationFrame(tearAnimRaf);
        // Directly tear open the pack on stage and sequentially reveal all opened packs!
        runAutoTear(curCount);
      });
    }
  };
  bindMultiBtn();

  activeMount = {
    container,
    packId: curPackId,
    count: curCount,
    torn: false,
    updateInPlace(nextPackId, nextCount, cbs) {
      cbPrepare = cbs.onPrepareOpen;
      cbTearComplete = cbs.onTearComplete;
      if (nextPackId !== curPackId) {
        curPackId = nextPackId;
        lastPackId = nextPackId;
        activeMount.packId = nextPackId;
        const nextDef = PACK_KINDS[nextPackId] || PACK_KINDS.base;
        trigger.setAttribute('aria-label', `开启 ${nextDef.name}`);
        renderer.setPack(nextPackId, true);
      }
      if (nextCount !== curCount) {
        curCount = nextCount;
        activeMount.count = nextCount;
        countSlot.innerHTML =
          curCount > 1
            ? `<button type="button" id="btn-multi-open" class="multi-open-pill" aria-label="连开 ${curCount} 包">×${curCount}</button>`
            : `<div class="pack-count-badge">×${curCount}</div>`;
        bindMultiBtn();
      }
    },
  };
}
