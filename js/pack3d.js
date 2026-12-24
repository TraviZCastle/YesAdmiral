// Real WebGL 3D Inflated Foil Booster Pack & Physical Jagged Tear-Open Renderer
// Faithfully recreates the pillowy 3D metallic pouch, 26 sawtooth crimps, 44 vertical seal ribs,
// radiating foil creases, Blinn-Phong specular + Fresnel rim, and two-pass 3D curling tear strip
// from 100bcards-cloud.pages.dev, themed for 《百万雄兵》!

import { PACK_KINDS } from './data-packs.js?v=93';

// 5 Core Reserved Color Families (Ash-White / Blue / Purple / Gold / UR-Prism)
// + 22 Balanced Non-Colliding Special Pack Themes (Cinnabar / Rosewood / Orange-Copper / Umber-Wood / Onyx-Charcoal / Teal / Jade-Green)
export const PACK_THEMES = {
  // === 5 Exclusive Core Packs ===
  silver:          { label: '银霜灰白',   bg: ['#eaedf1', '#c7cdd6', '#8993a3'], glow: '#ffffff', accent: '#64748b', foil: false, light: true },
  cobalt:          { label: '精锐钴蓝',   bg: ['#2563eb', '#1d4ed8', '#0f256e'], glow: '#93c5fd', accent: '#3b82f6', foil: true },
  royal:           { label: '名将皇紫',   bg: ['#9333ea', '#5b21b6', '#2e1065'], glow: '#d8b4fe', accent: '#a855f7', foil: true },
  gold:            { label: '传奇鎏金',   bg: ['#eab308', '#b45309', '#5c2d04'], glow: '#fef08a', accent: '#eab308', foil: true },
  prism:           { label: 'UR 虹彩',    bg: ['#ec4899', '#7c3aed', '#0284c7'], glow: '#fde68a', accent: '#f472b6', foil: true },

  // === 4 Era Packs (Chronicle astrolabe motif) ===
  bronzeUmber:     { label: '古青铜褐',   bg: ['#7c5836', '#4d341c', '#26180b'], glow: '#e0be96', accent: '#9a6b3e', foil: false, pattern: 'chronicle' },
  rosewood:        { label: '紫檀红木',   bg: ['#7a2832', '#4d161e', '#24080c'], glow: '#f3b3bc', accent: '#9e3644', foil: false, pattern: 'chronicle' },
  burntSienna:     { label: '焦赭陶橙',   bg: ['#b54516', '#73270a', '#361004'], glow: '#fdba74', accent: '#d95b26', foil: false, pattern: 'chronicle' },
  oliveDrab:       { label: '军用橄榄绿', bg: ['#4d5d42', '#313d2a', '#182014'], glow: '#c8d6b9', accent: '#657a56', foil: false, pattern: 'chronicle' },

  // === 6 Region Packs (Cartographic contour motif) ===
  cinnabarLacquer: { label: '朱砂漆木',   bg: ['#962f23', '#5e1b14', '#2e0b08'], glow: '#f5b0a6', accent: '#b83c2e', foil: false, pattern: 'theater' },
  onyxSteel:       { label: '玄铁曜黑',   bg: ['#2a2d36', '#191b22', '#0a0b0f'], glow: '#c8d0e0', accent: '#484e5e', foil: false, pattern: 'theater' },
  turquoise:       { label: '孔雀松石青', bg: ['#0e7490', '#094d61', '#042733'], glow: '#67e8f9', accent: '#06b6d4', foil: false, pattern: 'theater' },
  bambooGreen:     { label: '幽篁竹青',   bg: ['#2d6a4f', '#1b4332', '#0b2118'], glow: '#95d5b2', accent: '#40916c', foil: false, pattern: 'theater' },
  camelLeather:    { label: '大漠驼革棕', bg: ['#8c5a2b', '#5c3919', '#2e1b0a'], glow: '#e6c299', accent: '#a86f38', foil: false, pattern: 'theater' },
  terracotta:      { label: '峡谷赤陶橙', bg: ['#c2561a', '#7d330c', '#3b1604'], glow: '#fdba8c', accent: '#de6928', foil: false, pattern: 'theater' },

  // === 6 Branch Packs (Tactical armor diamond-grid motif) ===
  ironCharcoal:    { label: '锻铁墨灰',   bg: ['#36322f', '#221f1d', '#0f0e0d'], glow: '#d6cdc5', accent: '#544e49', foil: false, pattern: 'tactical' },
  saddleCopper:    { label: '赤铜鞍橙',   bg: ['#a84c14', '#6b2d09', '#331303'], glow: '#fdb984', accent: '#c95e1c', foil: false, pattern: 'tactical' },
  espressoIron:    { label: '黑胡桃焦褐', bg: ['#4f3422', '#301f14', '#170e09'], glow: '#d6b69c', accent: '#6b4d37', foil: false, pattern: 'tactical' },
  darkMahogany:    { label: '玄漆暗檀',   bg: ['#5c2620', '#381512', '#1a0807'], glow: '#e8b3ad', accent: '#7d362e', foil: false, pattern: 'tactical' },
  deepTeal:        { label: '深海碧青',   bg: ['#0b6b73', '#07464c', '#032428'], glow: '#7de3eb', accent: '#0e8a94', foil: false, pattern: 'tactical' },
  celadonSage:     { label: '青瓷翠绿',   bg: ['#3b7a57', '#244f38', '#10261b'], glow: '#a7e8c3', accent: '#4d9c70', foil: false, pattern: 'tactical' },

  // === 6 Identity & Fortune Packs (Imperial seal sunburst motif) ===
  obsidianBronze:  { label: '玄黑古铜漆', bg: ['#2b241d', '#1a1510', '#0d0a07'], glow: '#e8c492', accent: '#544535', foil: false, pattern: 'seal' },
  flameOrange:     { label: '烈焰战橘',   bg: ['#d45513', '#8c3208', '#421503'], glow: '#ffc294', accent: '#eb651e', foil: false, pattern: 'seal' },
  malachite:       { label: '孔雀石翠绿', bg: ['#047857', '#065f46', '#022c22'], glow: '#6ee7b7', accent: '#10b981', foil: false, pattern: 'seal' },
  walnutWood:      { label: '胡桃粮木棕', bg: ['#6b4f35', '#45311f', '#21160d'], glow: '#dec1a4', accent: '#876545', foil: false, pattern: 'seal' },
  burgundyOnyx:    { label: '绛墨曜石',   bg: ['#4a1d28', '#2c1018', '#14060a'], glow: '#e6b0bd', accent: '#6e2c3c', foil: false, pattern: 'seal' },
  mintJade:        { label: '灵玉青碧',   bg: ['#148573', '#0d594d', '#052e28'], glow: '#86f2df', accent: '#1aa68f', foil: false, pattern: 'seal' },
};

export const PACK_MARK_MAP = {
  base: '兵',
  rare: '锐',
  superRare: '将',
  goldLegends: '圣',
  lucky: '幸',
  china: '华',
  europe: '欧',
  med: '海',
  eastasia: '东',
  steppe: '亚',
  americas: '美',
  classical: '古',
  medieval: '中',
  earlymodern: '近',
  modern: '现',
  command: '统',
  valor: '勇',
  strategist: '谋',
  logistics: '粮',
  prestige: '威',
  fortune: '运',
  branch_infantry: '步',
  branch_cavalry: '骑',
  branch_siege: '远',
  branch_combined: '军',
  branch_navy: '舰',
  branch_strategist: '奇',
};

export const TIER_GLOW_RGB = [
  [0.95, 0.92, 0.85], // N - warm silver
  [0.38, 0.68, 1.00], // R - cobalt blue
  [0.75, 0.45, 1.00], // SR - royal purple
  [1.00, 0.82, 0.28], // SSR - radiant gold
  [1.00, 0.48, 0.86], // UR - prism magenta/rainbow
];

const VS_SRC = `
precision highp float;
attribute vec2 aUv;
attribute float aSide;

uniform float uAspect;
uniform float uYaw;
uniform float uPitch;
uniform float uRoll;
uniform float uTear;
uniform float uKappa;
uniform float uFly;
uniform float uPass;

varying vec2 vUv;
varying float vSide;
varying float vJag;
varying vec3 vPos;

float tri(float x) {
  return abs(fract(x) * 2.0 - 1.0);
}

float pillow(vec2 uv) {
  float ux = abs(2.0 * uv.x - 1.0);
  float fu = pow(max(1.0 - ux * ux * ux, 0.0), 0.7);
  float gv = smoothstep(0.085, 0.22, uv.y) * smoothstep(0.915, 0.78, uv.y);
  return 0.004 + 0.172 * fu * gv;
}

float jagAt(float u) {
  return 0.118 + 0.008 * (tri(23.7 * u) - 0.5) + 0.005 * (tri(61.3 * u + 0.3) - 0.5);
}

mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c,0.0,s, 0.0,1.0,0.0, -s,0.0,c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0,0.0,0.0, 0.0,c,-s, 0.0,s,c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c,-s,0.0, s,c,0.0, 0.0,0.0,1.0); }

void main() {
  vUv = aUv;
  vSide = aSide;
  float jag = jagAt(aUv.x);
  vJag = jag;

  float HH = 1.4423;
  vec3 p = vec3(
    (aUv.x * 2.0 - 1.0),
    (1.0 - aUv.y * 2.0) * HH,
    aSide * pillow(aUv)
  );

  // Pass 1: Top torn strip curls backward in 3D & flies off at completion
  if (uPass > 0.5 && aUv.y <= jag + 0.006 && aUv.x <= uTear + 0.02) {
    float d = max(0.0, uTear - aUv.x);
    float th = uKappa * d * 2.2;
    float curlX = d * (1.0 - cos(th)) * 0.45;
    float curlY = d * sin(th) * 0.35;
    float curlZ = d * (0.28 + 0.32 * sin(th));
    p.x += curlX + uFly * 1.55;
    p.y += curlY + uFly * 2.25;
    p.z += curlZ + uFly * 0.85;
  }

  vec3 q = rotZ(uRoll) * rotX(uPitch) * rotY(uYaw) * p;
  vPos = q;
  float w = 8.8 - q.z;
  gl_Position = vec4(q.x * 4.25 / uAspect, q.y * 4.25, -q.z * 0.25, w);
}
`;

const FS_SRC = `
precision highp float;

uniform sampler2D uTex;
uniform float uTear;
uniform float uPass;
uniform float uAlpha;
uniform vec3 uGlow;
uniform float uTime;

varying vec2 vUv;
varying float vSide;
varying float vJag;
varying vec3 vPos;

float tri(float x) {
  return abs(fract(x) * 2.0 - 1.0);
}

float pillow(vec2 uv) {
  float ux = abs(2.0 * uv.x - 1.0);
  float fu = pow(max(1.0 - ux * ux * ux, 0.0), 0.7);
  float gv = smoothstep(0.085, 0.22, uv.y) * smoothstep(0.915, 0.78, uv.y);
  return 0.004 + 0.172 * fu * gv;
}

// Procedural normal height map: pillow curvature + 44 crimp ribs + tension creases + center medallion relief
float heightAt(vec2 uv, float side) {
  float h = pillow(uv);
  float seal = 1.0 - smoothstep(0.083, 0.094, uv.y) * smoothstep(0.917, 0.906, uv.y);
  // 44 embossed vertical crimp ribs on top & bottom seals
  h += seal * 0.0068 * sin(uv.x * 276.46);
  // Radiating foil tension wrinkles near seals
  float dS = min(abs(uv.y - 0.09), abs(uv.y - 0.91));
  h += (1.0 - seal) * 0.0026 * sin(uv.x * 58.0 + sin(uv.y * 9.0) * 1.6) * exp(-dS * 11.0);
  // Subtle organic foil belly undulation
  h += 0.0032 * sin(uv.x * 7.0 + uv.y * 5.0 + sin(uv.y * 11.0) * 2.0);
  // Embossed 3D circular medallion bump on front center
  if (side > 0.0) {
    vec2 gc = (uv - vec2(0.5, 0.435)) * vec2(1.0, 1.4423) / 0.285;
    float r2 = dot(gc, gc);
    if (r2 < 1.0) {
      h += 0.12 * sqrt(max(0.0, 1.0 - r2));
    }
  }
  return h * side;
}

void main() {
  // 26 sawtooth serrated notches along top and bottom crimp edges
  float zz = 0.0115 * tri(vUv.x * 26.0);
  if (vUv.y < zz || vUv.y > 1.0 - zz) discard;

  bool inStrip = (vUv.y < vJag);
  if (uPass < 0.5) {
    // Body pass: cut away the torn portion of the top strip
    if (inStrip && vUv.x < uTear) discard;
  } else {
    // Top strip pass: render only the torn strip piece
    if (!inStrip || vUv.x > uTear) discard;
  }

  // Central-difference surface normal
  float eps = 0.004;
  float hL = heightAt(vUv - vec2(eps, 0.0), vSide);
  float hR = heightAt(vUv + vec2(eps, 0.0), vSide);
  float hD = heightAt(vUv - vec2(0.0, eps), vSide);
  float hU = heightAt(vUv + vec2(0.0, eps), vSide);
  vec3 N = normalize(vec3((hL - hR) / (2.0 * eps) * 0.42, (hU - hD) / (2.0 * eps) * 0.42, vSide));
  if (!gl_FrontFacing) N = -N;

  vec3 base = texture2D(uTex, vUv).rgb;
  // Backside or exposed interior of torn pouch is bright silver metallic foil lit by rarity glow
  if (vSide < 0.0 || !gl_FrontFacing) {
    base = mix(vec3(0.76, 0.78, 0.84), uGlow, 0.42);
  }

  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L1 = normalize(vec3(-0.5, 0.75, 0.82));
  vec3 L2 = normalize(vec3(0.75, 0.15, 0.52));

  float diff1 = max(dot(N, L1), 0.0);
  float diff2 = max(dot(N, L2), 0.0);

  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);
  float spec1 = pow(max(dot(N, H1), 0.0), 68.0) * 1.05 + pow(max(dot(N, H1), 0.0), 18.0) * 0.24;
  float spec2 = pow(max(dot(N, H2), 0.0), 36.0) * 0.42;

  // Reflected diagonal foil sheen bands
  vec3 R = reflect(-V, N);
  float sheen = pow(max(0.0, sin((R.x * 3.2 + R.y * 2.1 + uTime * 0.45) * 3.14159)), 6.0) * 0.18;

  // Cool Fresnel rim highlight along pillow shoulders
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
  vec3 rimCol = vec3(0.66, 0.74, 1.0) * fresnel * 0.42;

  vec3 col = base * (0.46 + 0.58 * diff1 + 0.22 * diff2)
           + vec3(1.0, 0.98, 0.94) * (spec1 + spec2 + sheen)
           + rimCol;

  // Crisp glowing torn foil lip along the jagged seam when tearing!
  if (uTear > 0.01 && vUv.x <= uTear + 0.025) {
    float lip = smoothstep(0.012, 0.0, abs(vUv.y - vJag));
    col += mix(vec3(1.0), uGlow, 0.65) * lip * 1.15;
  }

  gl_FragColor = vec4(col, uAlpha);
}
`;

// Paint high-res 512x740 2D artwork texture for a military booster pack (matches 100bcards' paintLabel!)
const textureCanvasCache = new Map();

function buildPackTextureCanvas(packId) {
  if (textureCanvasCache.has(packId)) return textureCanvasCache.get(packId);

  const def = PACK_KINDS[packId] || PACK_KINDS.base;
  const theme = PACK_THEMES[def.theme] || PACK_THEMES.silver;
  const isLight = Boolean(theme.light);

  const W = 512;
  const H = 740;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // 1. Metallic foil gradient background
  const bg = ctx.createLinearGradient(0, 0, W * 0.35, H);
  bg.addColorStop(0, theme.bg[0]);
  bg.addColorStop(0.55, theme.bg[1]);
  bg.addColorStop(1, theme.bg[2]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Bespoke geometric group motif for special packs (distinct silhouette texture per pack category!)
  if (theme.pattern) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 66, W, H - 132);
    ctx.clip();
    const pcx = W * 0.5;
    const pcy = H * 0.435;
    ctx.strokeStyle = 'rgba(255, 250, 232, 0.11)';
    ctx.lineWidth = 1.6;
    if (theme.pattern === 'chronicle') {
      // Concentric astrolabe rings & 24 chronicle ticks
      for (const r of [165, 210, 255, 305]) {
        ctx.beginPath();
        ctx.arc(pcx, pcy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI * 2) / 24;
        ctx.beginPath();
        ctx.moveTo(pcx + Math.cos(a) * 165, pcy + Math.sin(a) * 165);
        ctx.lineTo(pcx + Math.cos(a) * 210, pcy + Math.sin(a) * 210);
        ctx.stroke();
      }
    } else if (theme.pattern === 'theater') {
      // Cartographic latitude/longitude arcs across the pouch
      for (let y = 110; y <= H - 110; y += 54) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.quadraticCurveTo(W * 0.5, y + (y < pcy ? -22 : 22), W, y);
        ctx.stroke();
      }
      for (let x = 64; x <= W - 64; x += 76) {
        ctx.beginPath();
        ctx.moveTo(x, 66);
        ctx.quadraticCurveTo(x + (x < pcx ? -24 : 24), pcy, x, H - 66);
        ctx.stroke();
      }
    } else if (theme.pattern === 'tactical') {
      // Diagonal armor diamond weave
      const step = 46;
      for (let d = -H; d < W + H; d += step) {
        ctx.beginPath();
        ctx.moveTo(d, 66);
        ctx.lineTo(d + H, H - 66);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(d, H - 66);
        ctx.lineTo(d + H, 66);
        ctx.stroke();
      }
    } else if (theme.pattern === 'seal') {
      // Imperial seal corner frame + subtle 16-ray sunburst
      ctx.strokeRect(24, 84, W - 48, H - 168);
      ctx.strokeRect(34, 94, W - 68, H - 188);
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI * 2) / 16;
        ctx.beginPath();
        ctx.moveTo(pcx + Math.cos(a) * 145, pcy + Math.sin(a) * 145);
        ctx.lineTo(pcx + Math.cos(a) * 340, pcy + Math.sin(a) * 340);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Radial central nebula / battlefield aura
  const neb = ctx.createRadialGradient(W * 0.5, H * 0.435, 10, W * 0.5, H * 0.435, W * 0.54);
  neb.addColorStop(0, isLight ? 'rgba(255, 255, 255, 0.55)' : 'rgba(255, 245, 215, 0.28)');
  neb.addColorStop(0.45, isLight ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.06)');
  neb.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = neb;
  ctx.fillRect(0, 0, W, H);

  // Prismatic diagonal foil bands for rare/gold/purple/lucky packs
  if (theme.foil) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    const prism = ctx.createLinearGradient(0, 0, W, H);
    prism.addColorStop(0.0, 'rgba(255,255,255,0.45)');
    prism.addColorStop(0.25, 'rgba(130,220,255,0.35)');
    prism.addColorStop(0.5, 'rgba(255,240,160,0.42)');
    prism.addColorStop(0.75, 'rgba(255,140,220,0.35)');
    prism.addColorStop(1.0, 'rgba(255,255,255,0.45)');
    ctx.fillStyle = prism;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // Starfield & 4-point foil sparkles
  let seed = packId.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 17) >>> 0;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 65; i++) {
    const sx = rand() * W;
    const sy = 70 + rand() * (H - 140);
    const sr = 0.9 + rand() * 2.2;
    ctx.fillStyle = isLight
      ? `rgba(40, 48, 62, ${(0.12 + rand() * 0.24).toFixed(2)})`
      : `rgba(255,255,255,${(0.25 + rand() * 0.65).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  // 4-point sparkles
  for (let i = 0; i < 8; i++) {
    const sx = 44 + rand() * (W - 88);
    const sy = 110 + rand() * (H - 220);
    const sz = 6 + rand() * 10;
    ctx.fillStyle = isLight ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(sx, sy - sz);
    ctx.quadraticCurveTo(sx, sy, sx + sz, sy);
    ctx.quadraticCurveTo(sx, sy, sx, sy + sz);
    ctx.quadraticCurveTo(sx, sy, sx - sz, sy);
    ctx.quadraticCurveTo(sx, sy, sx, sy - sz);
    ctx.fill();
  }

  // 2. Top & bottom crimp seal bars
  ctx.fillStyle = isLight ? 'rgba(42, 50, 64, 0.28)' : 'rgba(10, 8, 22, 0.34)';
  ctx.fillRect(0, 0, W, 64);
  ctx.fillRect(0, H - 64, W, 64);
  ctx.fillStyle = isLight ? 'rgba(30, 41, 59, 0.25)' : 'rgba(255, 255, 255, 0.25)';
  ctx.fillRect(0, 64, W, 2);
  ctx.fillRect(0, H - 66, W, 2);

  // 3. Top-right card-count pill ("1 张卡" / "3 张卡" / "1 或 3 张卡")
  const pillText = def.cardsLabel || `${def.cards} 张卡`;
  ctx.font = '900 24px -apple-system, "PingFang SC", sans-serif';
  const tw = ctx.measureText(pillText).width;
  const pw = tw + 34;
  const px = W - pw - 26;
  const py = 92;
  ctx.fillStyle = isLight ? 'rgba(30, 36, 48, 0.88)' : 'rgba(255, 255, 255, 0.94)';
  ctx.beginPath();
  ctx.roundRect(px, py, pw, 42, 21);
  ctx.fill();
  ctx.fillStyle = isLight ? '#f8fafc' : '#1d1726';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(pillText, px + pw / 2, py + 22);

  // 4. Center 3D Embossed Military Medallion (matches the globe position at y = 43.5%)
  const cx = W * 0.5;
  const cy = H * 0.435;
  const rad = 132;

  // Outer luminous halo
  const halo = ctx.createRadialGradient(cx, cy, rad * 0.72, cx, cy, rad * 1.38);
  halo.addColorStop(0, isLight ? 'rgba(30, 41, 59, 0.22)' : 'rgba(255, 240, 195, 0.48)');
  halo.addColorStop(1, 'rgba(255, 240, 195, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, rad * 1.38, 0, Math.PI * 2);
  ctx.fill();

  // Metallic sphere medallion base
  const sphere = ctx.createRadialGradient(cx - 38, cy - 42, 16, cx, cy, rad);
  if (isLight) {
    sphere.addColorStop(0, '#f8fafc');
    sphere.addColorStop(0.32, '#94a3b8');
    sphere.addColorStop(0.75, '#475569');
    sphere.addColorStop(1, '#1e293b');
  } else {
    sphere.addColorStop(0, '#fff7dc');
    sphere.addColorStop(0.28, theme.glow);
    sphere.addColorStop(0.72, theme.bg[0]);
    sphere.addColorStop(1, '#120d21');
  }
  ctx.fillStyle = sphere;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.fill();

  // Embossed double laurel/compass rings
  const ringCol = isLight ? 'rgba(241, 245, 249, 0.92)' : 'rgba(255, 244, 204, 0.82)';
  ctx.strokeStyle = ringCol;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, rad - 8, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = isLight ? 'rgba(241, 245, 249, 0.42)' : 'rgba(255, 244, 204, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, rad - 22, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp vector crossed halberds & imperial shield inside medallion
  const metalInk = isLight ? '#f1f5f9' : '#ffe58f';
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = isLight ? '#ffffff' : '#fff9e6';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-64, 62); ctx.lineTo(64, -62);
  ctx.moveTo(64, 62);  ctx.lineTo(-64, -62);
  ctx.stroke();

  // Halberd spear tips
  ctx.fillStyle = metalInk;
  const drawTip = (tx, ty, flip) => {
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - 18 * flip, ty + 8);
    ctx.lineTo(tx - 8 * flip, ty + 22);
    ctx.closePath();
    ctx.fill();
  };
  drawTip(72, -70, 1);
  drawTip(-72, -70, -1);

  // Center Heraldic Shield
  ctx.fillStyle = isLight ? 'rgba(30, 41, 59, 0.92)' : 'rgba(22, 16, 36, 0.88)';
  ctx.strokeStyle = metalInk;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, -50);
  ctx.lineTo(44, -30);
  ctx.lineTo(44, 8);
  ctx.quadraticCurveTo(44, 46, 0, 64);
  ctx.quadraticCurveTo(-44, 46, -44, 8);
  ctx.lineTo(-44, -30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Calligraphic emblem inside shield (unique per pack!)
  ctx.fillStyle = metalInk;
  ctx.font = '900 48px "Songti SC", "STSong", "PingFang SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const mark = PACK_MARK_MAP[def.id] || '将';
  ctx.fillText(mark, 0, 6);
  ctx.restore();

  // 5. Centered dark title pill
  const title = def.name;
  ctx.font = '900 34px -apple-system, "PingFang SC", sans-serif';
  const tWidth = Math.max(240, ctx.measureText(title).width + 64);
  const bx = (W - tWidth) / 2;
  const by = 486;
  ctx.fillStyle = isLight ? 'rgba(24, 30, 42, 0.86)' : 'rgba(18, 14, 30, 0.62)';
  ctx.beginPath();
  ctx.roundRect(bx, by, tWidth, 64, 18);
  ctx.fill();
  ctx.strokeStyle = isLight ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, W / 2, by + 33);

  // 6. Bottom N / R / SR / SSR / UR rarity chip row
  const chips = [
    { lbl: 'N',   col: '#a8a29e' },
    { lbl: 'R',   col: '#3b82f6' },
    { lbl: 'SR',  col: '#8b5cf6' },
    { lbl: 'SSR', col: '#d97706' },
    { lbl: 'UR',  col: '#ec4899' },
  ];
  const chipW = 46;
  const chipGap = 10;
  const rowW = chips.length * chipW + (chips.length - 1) * chipGap;
  let rx = (W - rowW) / 2;
  const ry = 584;
  ctx.font = '900 18px -apple-system, sans-serif';
  for (const ch of chips) {
    ctx.fillStyle = ch.col;
    ctx.beginPath();
    ctx.roundRect(rx, ry, chipW, 32, 7);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(ch.lbl, rx + chipW / 2, ry + 17);
    rx += chipW + chipGap;
  }

  textureCanvasCache.set(packId, c);
  return c;
}

const miniArtworkUrlCache = new Map();
let _supportsWebPEncode = null;
function supportsWebPEncode() {
  if (_supportsWebPEncode !== null) return _supportsWebPEncode;
  try {
    const t = document.createElement('canvas');
    t.width = 2;
    t.height = 2;
    _supportsWebPEncode = t.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    _supportsWebPEncode = false;
  }
  return _supportsWebPEncode;
}

// Generates a static 2D foil pack image matching the exact 3D pack artwork & sawtooth silhouette
// Pure static color shading for metallic material (no animation, matte crimp seal bars)
export function getPackMiniArtworkUrl(packId) {
  if (miniArtworkUrlCache.has(packId)) return miniArtworkUrlCache.get(packId);

  const src = buildPackTextureCanvas(packId);
  const W = 256;
  const H = 370;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Exact 26-tooth sawtooth serrated silhouette matching the 3D WebGL shader
  const teeth = 26;
  const toothH = H * 0.0115;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, toothH);
  for (let i = 0; i < teeth; i++) {
    const xMid = ((i + 0.5) / teeth) * W;
    const xEnd = ((i + 1) / teeth) * W;
    ctx.lineTo(xMid, 0);
    ctx.lineTo(xEnd, toothH);
  }
  ctx.lineTo(W, H - toothH);
  for (let i = teeth - 1; i >= 0; i--) {
    const xMid = ((i + 0.5) / teeth) * W;
    const xStart = (i / teeth) * W;
    ctx.lineTo(xMid, H);
    ctx.lineTo(xStart, H - toothH);
  }
  ctx.closePath();
  ctx.clip();

  // 1. Identical pack artwork from the 3D pack
  ctx.drawImage(src, 0, 0, W, H);

  // 2. Matte vertical crimp ribs on top & bottom seals (no metallic reflection)
  const sealH = Math.round(H * (64 / 740));
  const drawMatteSeal = (y0) => {
    for (let i = 0; i < 44; i++) {
      const rx = (i / 44) * W;
      const rw = W / 88;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.fillRect(rx, y0, rw, sealH);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.fillRect(rx + rw, y0, rw, sealH);
    }
  };
  drawMatteSeal(0);
  drawMatteSeal(H - sealH);

  // 3. Static metallic pillow color shading on pack body ONLY (strictly excludes top/bottom crimp seals)
  const bodyY = sealH;
  const bodyH = H - sealH * 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, bodyY, W, bodyH);
  ctx.clip();

  // Horizontal pillow curvature + brushed metallic tonal band (static color only)
  const horiz = ctx.createLinearGradient(0, 0, W, 0);
  horiz.addColorStop(0.00, 'rgba(8, 6, 18, 0.36)');
  horiz.addColorStop(0.11, 'rgba(255, 250, 238, 0.16)');
  horiz.addColorStop(0.24, 'rgba(255, 255, 255, 0.03)');
  horiz.addColorStop(0.46, 'rgba(255, 248, 228, 0.14)');
  horiz.addColorStop(0.70, 'rgba(10, 8, 22, 0.06)');
  horiz.addColorStop(0.88, 'rgba(255, 248, 232, 0.11)');
  horiz.addColorStop(1.00, 'rgba(8, 6, 18, 0.42)');
  ctx.fillStyle = horiz;
  ctx.fillRect(0, bodyY, W, bodyH);

  // Diagonal static metallic sheen (no animation)
  const diag = ctx.createLinearGradient(0, bodyY, W, bodyY + bodyH);
  diag.addColorStop(0.00, 'rgba(255, 255, 255, 0.08)');
  diag.addColorStop(0.26, 'rgba(255, 250, 235, 0.20)');
  diag.addColorStop(0.42, 'rgba(255, 255, 255, 0.00)');
  diag.addColorStop(0.78, 'rgba(0, 0, 0, 0.08)');
  diag.addColorStop(1.00, 'rgba(0, 0, 0, 0.26)');
  ctx.fillStyle = diag;
  ctx.fillRect(0, bodyY, W, bodyH);

  // Soft pillow top/bottom tuck shading near seals
  const vert = ctx.createLinearGradient(0, bodyY, 0, bodyY + bodyH);
  vert.addColorStop(0.00, 'rgba(0, 0, 0, 0.20)');
  vert.addColorStop(0.09, 'rgba(255, 255, 255, 0.10)');
  vert.addColorStop(0.22, 'rgba(255, 255, 255, 0.00)');
  vert.addColorStop(0.85, 'rgba(0, 0, 0, 0.00)');
  vert.addColorStop(1.00, 'rgba(0, 0, 0, 0.26)');
  ctx.fillStyle = vert;
  ctx.fillRect(0, bodyY, W, bodyH);

  ctx.restore();
  ctx.restore();

  const url = supportsWebPEncode() ? c.toDataURL('image/webp', 0.90) : c.toDataURL('image/png');
  miniArtworkUrlCache.set(packId, url);
  return url;
}

export class Pack3DRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!this.gl) return;

    const gl = this.gl;
    this.prog = this._createProgram(VS_SRC, FS_SRC);
    this.locs = {
      aUv: gl.getAttribLocation(this.prog, 'aUv'),
      aSide: gl.getAttribLocation(this.prog, 'aSide'),
      uAspect: gl.getUniformLocation(this.prog, 'uAspect'),
      uYaw: gl.getUniformLocation(this.prog, 'uYaw'),
      uPitch: gl.getUniformLocation(this.prog, 'uPitch'),
      uRoll: gl.getUniformLocation(this.prog, 'uRoll'),
      uTear: gl.getUniformLocation(this.prog, 'uTear'),
      uKappa: gl.getUniformLocation(this.prog, 'uKappa'),
      uFly: gl.getUniformLocation(this.prog, 'uFly'),
      uPass: gl.getUniformLocation(this.prog, 'uPass'),
      uAlpha: gl.getUniformLocation(this.prog, 'uAlpha'),
      uGlow: gl.getUniformLocation(this.prog, 'uGlow'),
      uTime: gl.getUniformLocation(this.prog, 'uTime'),
      uTex: gl.getUniformLocation(this.prog, 'uTex'),
    };

    this._buildMesh(40, 64);

    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    // State
    this.tear = 0;
    this.fly = 0;
    this.alpha = 1;
    this.face = 0; // 0 = idle sway, 1 = locked front-on during grip/tear
    this.targetFace = 0;
    this.spin = 0; // pack-swap spin-in inertia
    this.glow = TIER_GLOW_RGB[0];
    this.pointerYaw = 0;
    this.pointerPitch = 0;
    this.destroyed = false;
    this._lastT = performance.now();
    this._startT = this._lastT;

    this._raf = requestAnimationFrame((now) => this._loop(now));
  }

  _createProgram(vsSrc, fsSrc) {
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error('Pack3D shader error:', gl.getShaderInfoLog(s));
      }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error('Pack3D link error:', gl.getProgramInfoLog(p));
    }
    return p;
  }

  _buildMesh(NU, NV) {
    const gl = this.gl;
    const verts = [];
    const indices = [];
    let vOff = 0;

    for (const side of [1, -1]) {
      for (let j = 0; j <= NV; j++) {
        const v = j / NV;
        for (let i = 0; i <= NU; i++) {
          const u = i / NU;
          verts.push(u, v, side);
        }
      }
      const stride = NU + 1;
      for (let j = 0; j < NV; j++) {
        for (let i = 0; i < NU; i++) {
          const a = vOff + j * stride + i;
          const b = a + 1;
          const c = a + stride;
          const d = c + 1;
          if (side > 0) {
            indices.push(a, c, b, b, c, d);
          } else {
            indices.push(a, b, c, b, d, c);
          }
        }
      }
      vOff += (NU + 1) * (NV + 1);
    }

    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

    this.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    this.indexCount = indices.length;
  }

  setPack(packId, withSpin = false) {
    if (!this.gl) return;
    const gl = this.gl;
    const texCanvas = buildPackTextureCanvas(packId);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texCanvas);
    if (withSpin) this.spin = Math.PI * 1.4;
  }

  setGlowTier(tierIdx) {
    this.glow = TIER_GLOW_RGB[Math.max(0, Math.min(4, tierIdx))] || TIER_GLOW_RGB[0];
  }

  destroy() {
    this.destroyed = true;
    if (this._raf) cancelAnimationFrame(this._raf);
  }

  _loop(now) {
    if (this.destroyed || !this.gl) return;
    const dt = Math.min(0.05, (now - this._lastT) / 1000);
    this._lastT = now;
    const t = (now - this._startT) / 1000;

    // Smoothly lerp face lock & pack-swap spin
    this.face += (this.targetFace - this.face) * (1 - Math.exp(-dt * 11));
    this.spin *= Math.exp(-dt * 4.2);

    this.render(t);
    this._raf = requestAnimationFrame((n) => this._loop(n));
  }

  render(t) {
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);

    gl.enableVertexAttribArray(this.locs.aUv);
    gl.vertexAttribPointer(this.locs.aUv, 2, gl.FLOAT, false, 12, 0);
    gl.enableVertexAttribArray(this.locs.aSide);
    gl.vertexAttribPointer(this.locs.aSide, 1, gl.FLOAT, false, 12, 8);

    const loose = 1 - this.face;
    const yaw = loose * (0.36 * Math.sin(t * 0.9) + this.pointerYaw) + this.spin;
    const pitch = loose * (0.08 * Math.sin(t * 0.65 + 1.0) - 0.04 + this.pointerPitch);
    const roll = loose * -0.065;

    gl.uniform1f(this.locs.uAspect, w / h);
    gl.uniform1f(this.locs.uYaw, yaw);
    gl.uniform1f(this.locs.uPitch, pitch);
    gl.uniform1f(this.locs.uRoll, roll);
    gl.uniform1f(this.locs.uTear, this.tear);
    gl.uniform1f(this.locs.uKappa, 0.55 + 1.25 * this.tear);
    gl.uniform3fv(this.locs.uGlow, this.glow);
    gl.uniform1f(this.locs.uTime, t);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(this.locs.uTex, 0);

    // Pass 0: Main pouch body
    gl.uniform1f(this.locs.uPass, 0.0);
    gl.uniform1f(this.locs.uFly, 0.0);
    gl.uniform1f(this.locs.uAlpha, this.alpha);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);

    // Pass 1: Torn top strip curling backward & flying off
    if (this.tear > 0.005 && this.fly < 0.99) {
      gl.uniform1f(this.locs.uPass, 1.0);
      gl.uniform1f(this.locs.uFly, this.fly);
      gl.uniform1f(this.locs.uAlpha, Math.max(0, 1 - this.fly));
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
    }
  }
}

// Volumetric Light Rays & Rising Motes Canvas (matches 100bcards' #ribbons!)
export class TearRibbonsFX {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.motes = [];
    this.progress = 0;
    this.burst = 0;
    this.color = 'rgba(255, 240, 195,';
    this.originX = 0.5;
    this.originY = 0.36;
    this.active = false;
    this._raf = null;
    this._lastT = performance.now();
  }

  setTier(tierIdx) {
    const cols = [
      'rgba(245, 238, 220,', // N
      'rgba(96, 165, 250,',  // R
      'rgba(192, 132, 252,', // SR
      'rgba(253, 224, 71,',  // SSR
      'rgba(244, 114, 182,', // UR
    ];
    this.color = cols[Math.max(0, Math.min(4, tierIdx))] || cols[0];
  }

  setProgress(p, ox, oy) {
    this.progress = Math.max(0, Math.min(1, p));
    if (typeof ox === 'number') this.originX = ox;
    if (typeof oy === 'number') this.originY = oy;
    if (p > 0.02) {
      this._ensureLoop();
      // Emit rising tear sparks along the opening mouth
      if (Math.random() < 0.65) {
        this.motes.push({
          x: this.originX + (Math.random() - 0.5) * 140 * p,
          y: this.originY + (Math.random() - 0.5) * 14,
          vx: (Math.random() - 0.5) * 80,
          vy: -(90 + Math.random() * 180),
          life: 1,
          size: 2 + Math.random() * 3.2,
        });
      }
    }
  }

  triggerBurst(count = 90) {
    this.burst = 1;
    this._ensureLoop();
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI + Math.random() * Math.PI * 2;
      const spd = 160 + Math.random() * 520;
      this.motes.push({
        x: this.originX + (Math.random() - 0.5) * 120,
        y: this.originY,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 90,
        life: 1,
        size: 2.2 + Math.random() * 4,
      });
    }
  }

  reset() {
    this.progress = 0;
    this.burst = 0;
  }

  _ensureLoop() {
    if (this.active) return;
    this.active = true;
    this._lastT = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - this._lastT) / 1000);
      this._lastT = now;
      this._draw(dt);
      if (this.progress > 0.01 || this.burst > 0.01 || this.motes.length > 0) {
        this._raf = requestAnimationFrame(tick);
      } else {
        this.active = false;
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      }
    };
    this._raf = requestAnimationFrame(tick);
  }

  _draw(dt) {
    const c = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(window.innerWidth * dpr);
    const h = Math.round(window.innerHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    this.burst = Math.max(0, this.burst - dt * 2.1);

    // 11 fanning volumetric light beams erupting from the torn seal!
    const intensity = Math.max(this.progress, this.burst);
    if (intensity > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rayCount = 11;
      for (let i = 0; i < rayCount; i++) {
        const frac = (i / (rayCount - 1)) - 0.5;
        const ang = -Math.PI / 2 + frac * (1.25 + this.burst * 0.65);
        const len = (180 + intensity * 340) * (0.75 + 0.25 * Math.cos(i * 1.9));
        const spread = 0.045 + intensity * 0.04;
        const g = ctx.createLinearGradient(
          this.originX, this.originY,
          this.originX + Math.cos(ang) * len,
          this.originY + Math.sin(ang) * len
        );
        g.addColorStop(0, `${this.color} ${(0.34 * intensity).toFixed(2)})`);
        g.addColorStop(1, `${this.color} 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(this.originX, this.originY);
        ctx.lineTo(this.originX + Math.cos(ang - spread) * len, this.originY + Math.sin(ang - spread) * len);
        ctx.lineTo(this.originX + Math.cos(ang + spread) * len, this.originY + Math.sin(ang + spread) * len);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Update & draw glowing motes
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.vy += 180 * dt;
      m.life -= dt * 1.35;
      if (m.life <= 0) {
        this.motes.splice(i, 1);
        continue;
      }
      ctx.fillStyle = `${this.color} ${m.life.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.size * m.life, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
