// True 84x44 2:1 Dimetric Isometric Pixel-Art Diorama Engine for 《百万雄兵》
// Crafted with the exact pixel-art principles of 100bcards:
// - 84x44 logical ImageData buffer (zero anti-aliasing, upscaled cleanly via pixelated CSS)
// - 2:1 dimetric projection (isoX = 42 + (gx - gy)*4, isoY = -8 + (gx + gy)*2 - z)
// - 4x4 Bayer ordered-dithered sky peeking behind the isometric horizon lip
// - 3-plane hue-shifted lighting (shadows toward #2a2440, highlights toward #ffffff)
// - ZERO black outlines on environment; warm plum-brown #3b2433 outline ONLY on the hero sprite
// - Multiplicative ground shadows (RGB *= 0.80) preserving tile texture underneath
// - Battle-specific isometric 3D landmarks & era-authentic general sprites!

const portraitCache = new Map();

const PX_W = 84;
const PX_H = 44;
const ISO_OX = 42;
const ISO_OY = -8;

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

const WHITE = [255, 255, 255];
const SHADE_PLUM = hexToRgb('#2a2440');
const OUTLINE_CHAR = hexToRgb('#3b2433');
const MUD_BANK = hexToRgb('#5a4030');

function isoX(gx, gy) {
  return Math.round(ISO_OX + (gx - gy) * 4);
}
function isoY(gx, gy, z = 0) {
  return Math.round(ISO_OY + (gx + gy) * 2 - z);
}

// Classify the exact historical & local-featured battle diorama scene (14 diverse biomes!)
function getBattleScene(card) {
  const b = `${card.battle || ''} ${card.name || ''} ${card.period || ''} ${card.faction || ''}`;
  // 1-3: Naval scenes
  if (/赤壁|黄天荡|夷陵/.test(b)) return 'fire_naval';
  if (/中途岛|莱特湾|对马|太平洋|航母|菲律宾海/.test(b)) return 'naval_modern';
  if (card.branch === 'navy' || /海战|水师|台湾|白藤江|亚克兴|特拉法加|鸣梁|采石矶/.test(b)) return 'naval_sail';

  // 4: Alpine / Winter Snow
  if (/阿尔卑斯|莫斯科|抗美援朝|阿登|辽沈|雪山|冰原|埃劳/.test(b)) return 'alpine_snow';

  // 5: Great Wall & Northern Pass (长城关隘)
  if (/雁门|山海关|函谷关|潼关|宁远|虎牢|北击匈奴|长平|镇南关/.test(b)) return 'great_wall';

  // 6: Middle East / North Africa Desert & Oasis (中东北非沙漠)
  if (/哈丁|雅穆克|扎马|托布鲁克|阿拉曼|六日|阿尤布|沙漠|巴勒斯坦/.test(b)) return 'middle_east_desert';

  // 7: Steppe & Nomadic Yurts (草原西域)
  if (/漠北|漠南|野狐岭|安卡拉|斡难河|新疆|戈壁|天山|白登|匈奴|蒙古|帖木儿/.test(b) || card.region === 'steppe') return 'steppe_yurt';

  // 8: Japanese Sengoku Castle & Sakura (日本战国)
  if (/日本战国|川中岛|关原|长筱|三方原|大阪|山崎|小牧|九州/.test(b) || card.region === 'eastasia') return 'sengoku_castle';

  // 9: Jiangnan Bamboo & River Bridge (江南水乡竹林)
  if (/淝水|台州|衡州|桂林|昆仑关|交趾|逍遥津|井冈山|湘鄂西/.test(b)) return 'bamboo_jiangnan';

  // 10: Mountain Cliff & Plank Road (巴蜀/山地隘口)
  if (/北伐中原|长坂|定军山|马陵|小勃律|奠边府|孟良崮|洮西|山地/.test(b)) return 'cliff_mountain';

  // 11: Napoleonic / Gunpowder European Field (欧陆火药炮阵)
  if (/奥斯特里茨|滑铁卢|洛伊滕|博罗季诺|色当|布莱登菲尔德|奥尔施泰特|拿破仑|普鲁士/.test(b)) return 'napoleon_field';

  // 12: Americas Autumn / Colonial Front (美洲秋林/独立南北战争)
  if (/特伦顿|约克镇|钱斯勒斯维尔|维克斯堡|布尔伦|大海进军|美国|联邦军|邦联军/.test(b) || (card.region === 'americas' && card.era !== 'modern')) return 'americas_autumn';

  // 13: Modern WWII Armor & Bunker (现代装甲/阵地)
  if (card.era === 'modern' || /淮海|诺曼底|巴格拉季昂|哈尔科夫|闪电战|维斯瓦|临汾|仁川|缅甸/.test(b)) return 'modern_armor';

  // 14: Classical Med Temple / European Castle / Central Plains
  if (card.region === 'med') return 'med_classical';
  if (card.region === 'europe') return 'europe_castle';
  return 'central_plains';
}

// Ground palettes: [tileA, tileB, seam/accent]
const GROUND_PALS = {
  central_plains:     ['#98b559', '#8ca84f', '#758f3e'],
  great_wall:         ['#9e9378', '#91866c', '#786e56'],
  bamboo_jiangnan:    ['#5db068', '#52a35d', '#3e8749'],
  cliff_mountain:     ['#8ea35b', '#819651', '#6b7d40'],
  sengoku_castle:     ['#72bd5e', '#69b356', '#589c47'],
  steppe_yurt:        ['#c9b86b', '#bdac60', '#a19049'],
  middle_east_desert: ['#e0be79', '#d6b26d', '#ba9450'],
  med_classical:      ['#c2b36e', '#b5a662', '#998b4d'],
  europe_castle:      ['#64a858', '#5b9c50', '#48823e'],
  napoleon_field:     ['#74b357', '#6aa84f', '#568c3e'],
  americas_autumn:    ['#94a852', '#879c49', '#6e8238'],
  modern_armor:       ['#768e5e', '#6d8456', '#5b7047'],
  alpine_snow:        ['#e4eef7', '#d8e6f2', '#bfd3e6'],
  fire_naval:         ['#2a6294', '#245887', '#3f84bd'],
  naval_sail:         ['#2f80c2', '#2975b5', '#4fa0de'],
  naval_modern:       ['#225f94', '#1d5587', '#397db5'],
};

const SKY_PALS = {
  day:   ['#5ba7e6', '#98d0f7', '#d6eefc'],
  dusk:  ['#4e2d4f', '#b8534b', '#f2a866'],
  dawn:  ['#48669c', '#a87d99', '#f7c59c'],
  night: ['#1a2347', '#2b3e73', '#46619c'],
};

// Pixel Buffer Helper with atmospheric tint & multiplicative shadows
class PixelBuffer {
  constructor(tintRgb = null, tintAmt = 0) {
    this.data = new Uint8ClampedArray(PX_W * PX_H * 4);
    this.tintRgb = tintRgb;
    this.tintAmt = tintAmt;
  }

  raw(x, y, rgb) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= PX_W || iy < 0 || iy >= PX_H) return;
    const idx = (iy * PX_W + ix) * 4;
    this.data[idx] = rgb[0];
    this.data[idx + 1] = rgb[1];
    this.data[idx + 2] = rgb[2];
    this.data[idx + 3] = 255;
  }

  set(x, y, rgb) {
    if (this.tintRgb && this.tintAmt > 0) {
      this.raw(x, y, mixRgb(rgb, this.tintRgb, this.tintAmt));
    } else {
      this.raw(x, y, rgb);
    }
  }

  mul(x, y, factor) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= PX_W || iy < 0 || iy >= PX_H) return;
    const idx = (iy * PX_W + ix) * 4;
    this.data[idx] = Math.min(255, Math.round(this.data[idx] * factor));
    this.data[idx + 1] = Math.min(255, Math.round(this.data[idx + 1] * factor));
    this.data[idx + 2] = Math.min(255, Math.round(this.data[idx + 2] * factor));
  }

  // Multiplicative 2-row ground pill shadow (like 100bcards T.shadow)
  shadow(cx, cy, rx = 4) {
    for (let dx = -rx; dx <= rx; dx++) this.mul(cx + dx, cy, 0.80);
    for (let dx = -(rx - 1); dx <= rx - 1; dx++) this.mul(cx + dx, cy + 1, 0.80);
  }

  // Soft glow on ground (for fire/torches at dusk/night)
  glow(cx, cy, r = 4) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r) this.mul(cx + dx, cy + dy, 1.16);
      }
    }
  }

  // True 3-plane 2:1 Isometric Box (ZERO black outlines!)
  isoBox(gx, gy, w, d, h, baseHex, topHex = null, z0 = 0) {
    const base = hexToRgb(baseHex);
    const topC = topHex ? hexToRgb(topHex) : mixRgb(base, WHITE, 0.20);
    const topRim = mixRgb(topC, WHITE, 0.22);
    const leftC = base;
    const spineC = mixRgb(base, WHITE, 0.14);
    const rightC = mixRgb(base, SHADE_PLUM, 0.22);

    // Subtle ground contact shadow beneath right side
    for (let sx = 0; sx < w + d; sx++) {
      const px = isoX(gx + sx * 0.5, gy + d) + 1;
      const py = isoY(gx + sx * 0.5, gy + d, z0) + 1;
      this.mul(px, py, 0.84);
    }

    // Left-front face (facing +gy)
    for (let u = 0; u < w * 4; u++) {
      const px = isoX(gx, gy + d) + u;
      const yBase = isoY(gx, gy + d, z0) + Math.floor(u / 2);
      const isSpine = u === w * 4 - 1;
      for (let k = 0; k < h; k++) {
        this.set(px, yBase - k, isSpine ? spineC : leftC);
      }
    }

    // Right-front face (facing +gx)
    for (let v = 0; v < d * 4; v++) {
      const px = isoX(gx + w, gy + d) + v;
      const yBase = isoY(gx + w, gy + d, z0) - Math.floor(v / 2);
      for (let k = 0; k < h; k++) {
        this.set(px, yBase - k, rightC);
      }
    }

    // Top diamond face at z = z0 + h
    const fx = isoX(gx, gy);
    const fy = isoY(gx, gy, z0 + h);
    for (let gyi = 0; gyi < d * 4; gyi++) {
      for (let gxi = 0; gxi < w * 4; gxi++) {
        const px = fx + gxi - gyi;
        const py = fy + Math.floor((gxi + gyi) / 2);
        const isFrontEdge = gxi === w * 4 - 1 || gyi === d * 4 - 1;
        this.set(px, py, isFrontEdge ? topRim : topC);
      }
    }
  }

  // True 2:1 Isometric Pyramid / Hip Roof (ZERO black outlines!)
  isoRoof(gx, gy, w, d, h, baseHex, z0 = 0) {
    const base = hexToRgb(baseHex);
    const leftC = base;
    const hiC = mixRgb(base, WHITE, 0.25);
    const rightC = mixRgb(base, SHADE_PLUM, 0.24);

    for (let layer = 0; layer < h; layer++) {
      const t = layer / Math.max(1, h);
      const cw = Math.max(0.25, w * (1 - t));
      const cd = Math.max(0.25, d * (1 - t));
      const offX = (w - cw) / 2;
      const offY = (d - cd) / 2;
      const fx = isoX(gx + offX, gy + offY);
      const fy = isoY(gx + offX, gy + offY, z0 + layer);
      const stepsX = Math.max(1, Math.round(cw * 4));
      const stepsY = Math.max(1, Math.round(cd * 4));
      for (let gyi = 0; gyi < stepsY; gyi++) {
        for (let gxi = 0; gxi < stepsX; gxi++) {
          const px = fx + gxi - gyi;
          const py = fy + Math.floor((gxi + gyi) / 2);
          const isLeft = gxi <= gyi;
          const isTopEdge = layer === h - 1 || (gxi === 0 && isLeft);
          this.set(px, py, isTopEdge ? hiC : isLeft ? leftC : rightC);
        }
      }
    }
  }

  // Stamp a compact directional pixel sprite (trees, flowers, props — no black outlines!)
  stamp(x0, y0, rows, pal, rawKeys = '') {
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (ch === '.' || ch === ' ') continue;
        const rgb = pal[ch];
        if (!rgb) continue;
        if (rawKeys.includes(ch)) this.raw(x0 + c, y0 + r, rgb);
        else this.set(x0 + c, y0 + r, rgb);
      }
    }
  }

  toDataUrl() {
    const canvas = document.createElement('canvas');
    canvas.width = PX_W;
    canvas.height = PX_H;
    const ctx = canvas.getContext('2d');
    ctx.putImageData(new ImageData(this.data, PX_W, PX_H), 0, 0);
    return canvas.toDataURL('image/png');
  }
}

// Directional 3-4 tone tree sprites (zero black outlines — exactly like 100bcards!)
const SPR_TREE_ROUND = [
  '.GGg..',
  'GGggd.',
  'GggddD',
  '.gdDD.',
  '..o...',
  '..o...',
];
const SPR_TREE_PINE = [
  '..G...',
  '.GGg..',
  '.Gggd.',
  'GGggdd',
  'GggdDD',
  '..o...',
  '..o...',
];
const SPR_PALM = [
  'G.g.G.',
  '.GgG..',
  '..o...',
  '..o...',
  '...o..',
];
const SPR_FIRE = [
  '..y..',
  '.yOy.',
  'rOYOr',
  '.rOr.',
];

// Mirrored 5-char half-templates -> 10px wide cute chibi general with warm #3b2433 outline!
const HERO_HEAD_HALF = [
  '..kkk',
  '.khhh',
  'khHhh',
  'kssss',
  'ksess',
  'kpsss',
  '.ksss',
  '..kkk',
];
// Classic Armored / Lamellar Body
const HERO_BODY_ARMOR = [
  '.kAAA',
  'kcaAA',
  'kcaBb',
  '.kAAA',
  '.kll.',
];
// Modern Winter Greatcoat / Cotton Overcoat (棉大衣 + 毛领!)
const HERO_BODY_COAT = [
  '.kFFF',
  'kAAAA',
  'kAABb',
  'kAAAA',
  '.kll.',
];
// Modern Tactical Field Uniform / Naval Coat (现代化战术服装 / 军礼服!)
const HERO_BODY_UNIFORM = [
  '.kAAa',
  'kAaaA',
  'kAABb',
  '.kAAa',
  '.kll.',
];
// Scholar-General Cloth Robe / 布甲儒袍 (诸葛亮 / 孙武 / 军师)
const HERO_BODY_ROBE = [
  '.kAAa',
  'kAAaA',
  'kABbA',
  'kAAAA',
  '.kll.',
];

function drawHeroGeneral(B, card, cx, groundY, scene) {
  B.shadow(cx + 5, groundY, 5);

  const isModern = card.era === 'modern';
  const isEarlyModernWest = card.era === 'earlymodern' && (card.region === 'europe' || card.region === 'americas');
  const isNavalUnit = card.branch === 'navy';
  const isStrategist = card.branch === 'strategist' && !isModern;
  const isSnow = scene === 'alpine_snow';

  // Historically accurate outfit palette by era, climate, region & branch!
  let bodyTemplate = HERO_BODY_ARMOR;
  let A = '#848c99', a = '#b8c0cc', c = '#7d4a3c', h = '#5a505c', H = '#8c808f', F = '#d8d2c5', BCol = '#473124', bCol = '#ffe082';

  if (isModern) {
    if (isSnow) {
      // Winter Cotton Overcoat / Greatcoat (棉大衣 + 绒毛领)
      bodyTemplate = HERO_BODY_COAT;
      A = card.region === 'china' ? '#6b7556' : card.region === 'americas' ? '#6e654d' : '#5e665c';
      a = '#8b9474';
      F = '#dcd6c8'; // Warm fur collar
      h = '#545c48'; H = '#8a947a';
    } else if (isNavalUnit) {
      // Modern Naval Admiral Uniform (深蓝/白色海军将官服)
      bodyTemplate = HERO_BODY_UNIFORM;
      A = '#213555'; a = '#f2efe9'; BCol = '#182438'; bCol = '#ffe082';
      h = '#f5f2eb'; H = '#ffffff';
    } else {
      // Modern Tactical Field Uniform (橄榄绿/卡其/野战灰现代化战术服装)
      bodyTemplate = HERO_BODY_UNIFORM;
      A = card.region === 'china' ? '#586e4c' : card.region === 'europe' ? '#556159' : '#6b6e52';
      a = '#8c8868'; // Tactical chest harness / webbing
      BCol = '#3b3228'; bCol = '#d4b46a';
      h = '#485942'; H = '#6d8064';
      if (/蒙哥马利/.test(card.name || '')) { h = '#2c2f38'; H = '#4c5263'; } // Beret!
    }
  } else if (isEarlyModernWest) {
    // 17th-19th Century Tailored Military Coat (双排扣军礼服 + 交叉武装带)
    bodyTemplate = HERO_BODY_UNIFORM;
    A = card.faction === '英国' || card.faction === '英国皇家海军' ? '#b52b2b' : '#263d6e';
    a = '#f2ede2'; // White cross-straps / lapels
    h = '#202636'; H = '#45506b'; // Bicorne / Tricorne hat
    bCol = '#ffe082';
  } else if (isStrategist) {
    // Ancient / Medieval Cloth Robe / 布甲儒袍
    bodyTemplate = HERO_BODY_ROBE;
    A = card.rarity === 'UR' ? '#ece5d5' : card.rarity === 'SSR' ? '#d9cfb8' : '#7b8a99';
    a = card.region === 'china' ? '#3d4f6e' : '#5a436e';
    h = '#2b2430'; H = '#5c4f66';
    bCol = '#e6b84c';
  } else if (card.region === 'steppe' || (card.region === 'med' && card.era === 'medieval')) {
    // Cloth/Leather Lamellar Coat (草原皮甲 / 阿尤布布面锁子甲)
    bodyTemplate = HERO_BODY_COAT;
    A = card.region === 'steppe' ? '#7a5234' : '#c9b88c';
    a = '#b8864b';
    F = '#e8dfd0'; // Fur trim / turban scarf
    h = card.region === 'med' ? '#f2ead8' : '#6b482e';
    H = '#ffffff';
  } else {
    // Ancient / Classical / Medieval Metal Armor (明光铠 / 山文甲 / 罗马板甲 / 骑士铠甲)
    const armorByRar = {
      N:   { A: '#848c99', a: '#b8c0cc', c: '#7d4a3c', h: '#68707d', H: '#9ea7b5' },
      R:   { A: '#386fd4', a: '#7fb5ff', c: '#23468a', h: '#2b55a8', H: '#6ca4f5' },
      SR:  { A: '#773fd1', a: '#ba8eff', c: '#4c208c', h: '#5b2ca8', H: '#a575f0' },
      SSR: { A: '#d4921c', a: '#ffe484', c: '#b82129', h: '#c48112', H: '#ffe68c' },
      UR:  { A: '#e09e22', a: '#fff3b8', c: '#c41d48', h: '#d48d17', H: '#82f5ff' },
    }[card.rarity] || { A: '#848c99', a: '#b8c0cc', c: '#7d4a3c', h: '#68707d', H: '#9ea7b5' };
    ({ A, a, c, h, H } = armorByRar);
  }

  const skin = hexToRgb('#f5c99f');
  const pal = {
    k: OUTLINE_CHAR,
    s: skin,
    e: OUTLINE_CHAR,
    p: mixRgb(skin, hexToRgb('#ff7a8a'), 0.42),
    h: hexToRgb(h),
    H: hexToRgb(H),
    A: hexToRgb(A),
    a: hexToRgb(a),
    c: hexToRgb(c),
    F: hexToRgb(F),
    B: hexToRgb(BCol),
    b: hexToRgb(bCol),
    l: hexToRgb('#332622'),
  };

  // Warhorse ONLY for pre-modern cavalry (NEVER for modern tank/armored generals like Patton/Guderian/Rommel!)
  if (card.branch === 'cavalry' && !isModern) {
    const hBody = hexToRgb('#8a5836');
    const hDark = mixRgb(hBody, SHADE_PLUM, 0.25);
    const hHi = mixRgb(hBody, WHITE, 0.18);
    B.shadow(cx - 3, groundY, 4);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 7; x++) B.set(cx - 6 + x, groundY - 6 + y, y === 0 ? hHi : hBody);
    }
    B.set(cx - 7, groundY - 8, hBody);
    B.set(cx - 6, groundY - 8, hHi);
    B.set(cx - 7, groundY - 7, hBody);
    B.set(cx - 6, groundY - 7, OUTLINE_CHAR);
    B.set(cx - 5, groundY - 2, hDark); B.set(cx - 5, groundY - 1, hDark);
    B.set(cx - 1, groundY - 2, hDark); B.set(cx - 1, groundY - 1, hDark);
  }

  const headY = groundY - 12;
  const bodyY = groundY - 5;

  const mirror = (halfRows) => halfRows.map((r) => r + [...r].reverse().join(''));
  B.stamp(cx, headY, mirror(HERO_HEAD_HALF), pal);
  B.stamp(cx, bodyY, mirror(bodyTemplate), pal);

  // Era-specific headgear crest / insignia
  if (isModern) {
    // Golden officer cap star / badge (NO feather plumes!)
    B.raw(cx + 4, headY + 1, hexToRgb('#ffe58f'));
    B.raw(cx + 5, headY + 1, hexToRgb('#ffe58f'));
  } else if (!isEarlyModernWest && !isStrategist) {
    const plumeCol = hexToRgb(card.region === 'med' || card.region === 'china' ? '#d9382e' : a);
    B.set(cx + 4, headY - 1, plumeCol);
    B.set(cx + 5, headY - 1, mixRgb(plumeCol, WHITE, 0.25));
    if (card.rarity === 'SSR' || card.rarity === 'UR') {
      B.raw(cx + 4, headY - 2, hexToRgb('#ffe88a'));
      B.raw(cx + 5, headY - 2, hexToRgb('#ffe88a'));
    }
  }

  // Historically Accurate Handheld Equipment (ZERO cold weapons for modern generals!)
  if (isModern) {
    if (card.branch === 'infantry' || card.branch === 'cavalry') {
      // Field Binoculars + Tactical Radio Antenna / Map Case (望远镜与战术电台!)
      B.set(cx + 10, bodyY + 1, hexToRgb('#2d333b'));
      B.set(cx + 11, bodyY + 1, hexToRgb('#4c5663'));
      B.set(cx + 10, bodyY + 2, hexToRgb('#60a5fa')); // Binocular lens glint
      B.set(cx + 11, bodyY + 2, hexToRgb('#2d333b'));
      // Slender radio antenna behind shoulder
      for (let y = headY - 3; y <= bodyY; y++) B.set(cx + 11, y, hexToRgb('#3d454f'));
    } else {
      // Rolled Tactical Map & Command Baton (作战地图与元帅指挥棒)
      B.set(cx + 10, bodyY, hexToRgb('#f5efe0'));
      B.set(cx + 11, bodyY, hexToRgb('#e6dcc5'));
      B.set(cx + 10, bodyY + 1, hexToRgb('#d4c5a3'));
      B.set(cx + 10, bodyY + 2, hexToRgb('#c99738'));
    }
  } else if (isEarlyModernWest) {
    // Brass Spyglass / Telescope (黄铜单筒望远镜)
    B.set(cx + 10, bodyY, hexToRgb('#e8b948'));
    B.set(cx + 11, bodyY, hexToRgb('#ffe08a'));
    B.set(cx + 12, bodyY, hexToRgb('#94c5f8'));
    B.set(cx + 10, bodyY + 1, hexToRgb('#6b4423'));
  } else if (isStrategist) {
    // White Feather Fan / Bamboo Scroll (羽扇 / 兵书竹简)
    B.set(cx + 10, bodyY, hexToRgb('#f5efe0'));
    B.set(cx + 11, bodyY, hexToRgb('#ffffff'));
    B.set(cx + 10, bodyY + 1, hexToRgb('#e6dcc5'));
    B.set(cx + 10, bodyY + 2, hexToRgb('#8a5a2b'));
  } else {
    // Pre-Modern Cold Weapon: Spear / Halberd + Small Pennon
    const pole = hexToRgb('#8a5e34');
    const tip = hexToRgb('#edf4fa');
    for (let y = headY - 2; y <= groundY; y++) B.set(cx + 10, y, pole);
    B.raw(cx + 10, headY - 3, tip);
    B.raw(cx + 10, headY - 2, tip);
    const flagCol = hexToRgb(card.region === 'china' || card.region === 'med' ? '#d6332c' : '#2d5ec4');
    B.set(cx + 11, headY - 1, flagCol);
    B.set(cx + 12, headY - 1, flagCol);
    B.set(cx + 11, headY, mixRgb(flagCol, WHITE, 0.25));
  }
}

export function renderPortraitDataUrl(card) {
  const scene = getBattleScene(card);
  const cacheKey = `dimetric_v4_${card.id}_${card.rarity}_${scene}_${card.branch}`;
  if (portraitCache.has(cacheKey)) return portraitCache.get(cacheKey);

  const rng = seededRng(card.id * 9973 + 53);
  const isFire = scene === 'fire_naval';
  const isNaval = isFire || scene === 'naval_sail' || scene === 'naval_modern';
  const timeOfDay = isFire ? 'dusk' : (card.rarity === 'UR' && rng() < 0.35 ? 'dawn' : 'day');
  const tintMap = {
    day: [null, 0],
    dawn: [hexToRgb('#ffc8c0'), 0.08],
    dusk: [hexToRgb('#e8785a'), 0.14],
    night: [hexToRgb('#22307a'), 0.30],
  };
  const [tintRgb, tintAmt] = tintMap[timeOfDay];
  const B = new PixelBuffer(tintRgb, tintAmt);

  // ============================================================
  // 1. BAYER-DITHERED SKY + ISOMETRIC GROUND PLANE
  // ============================================================
  const skyStops = SKY_PALS[timeOfDay].map(hexToRgb);
  const gPal = (GROUND_PALS[scene] || GROUND_PALS.central_plains).map(hexToRgb);

  for (let y = 0; y < PX_H; y++) {
    for (let x = 0; x < PX_W; x++) {
      // Isometric horizon lip! Only top corners show sky, 88% is rich 3/4 isometric terrain!
      const lipY = Math.floor(Math.abs(x + 0.5 - ISO_OX) / 2 + ISO_OY);
      if (y < lipY) {
        const t = Math.max(0, Math.min(1, y / 15));
        const seg = t < 0.5 ? 0 : 1;
        const localT = seg === 0 ? t * 2 : (t - 0.5) * 2;
        const bayerVal = BAYER4[y & 3][x & 3] / 16;
        const col = localT > bayerVal ? skyStops[seg + 1] : skyStops[seg];
        B.raw(x, y, col);
        continue;
      }

      // Inverse map pixel -> isometric grid (gx, gy)
      const u = (x + 0.5 - ISO_OX) / 4;
      const v = (y + 0.5 - ISO_OY) / 2;
      const gx = (u + v) / 2;
      const gy = (v - u) / 2;
      const cx = Math.floor(gx);
      const cy = Math.floor(gy);
      const fx = gx - cx;
      const fy = gy - cy;

      // Subtle checkerboard + 13% tile seam + micro-speckles (just like 100bcards!)
      let col = ((cx + cy) & 1) ? gPal[0] : gPal[1];
      if (!isNaval && (fx < 0.13 || fy < 0.13)) {
        col = mixRgb(col, gPal[2], 0.35);
      }

      // Diagonal stone/dirt battlefield road + center plaza courtyard where hero stands
      if (!isNaval) {
        const onPlaza = gx >= 8.5 && gx <= 12.5 && gy >= 8.5 && gy <= 12.5;
        const onRoad = Math.abs(gy - 10.5) < 0.72 || Math.abs(gx - 10.5) < 0.72;
        if (onPlaza) {
          const stoneA = hexToRgb(scene === 'alpine_snow' ? '#cad5e0' : '#d6cab6');
          const stoneB = hexToRgb(scene === 'alpine_snow' ? '#bcc8d4' : '#c9bca6');
          col = ((cx + cy) & 1) ? stoneA : stoneB;
          if (fx < 0.12 || fy < 0.12) col = mixRgb(col, SHADE_PLUM, 0.14);
        } else if (onRoad) {
          col = hexToRgb(scene === 'desert_steppe' ? '#e5ce97' : scene === 'alpine_snow' ? '#c8d8e6' : '#ddd0b6');
        }
      } else {
        // Animated-style deterministic water glints
        const h = (x * 3 + y * 11 + card.id * 5) % 31;
        if (h === 0) col = hexToRgb('#b8e4f8');
        else if (h === 1) col = mixRgb(col, SHADE_PLUM, 0.16);
      }

      // Horizon lip +25% white rim
      if (y === lipY) col = mixRgb(col, WHITE, 0.25);

      // Tiny organic ground speckles (~3.5%)
      const sp = ((x * 73 + y * 137 + card.id) & 31);
      if (!isNaval && sp === 0) col = mixRgb(col, WHITE, 0.08);
      else if (!isNaval && sp === 1) col = mixRgb(col, gPal[2], 0.25);

      B.set(x, y, col);
    }
  }

  // Sun / Clouds in sky corners
  B.raw(74, 3, hexToRgb('#fff5c2')); B.raw(75, 3, hexToRgb('#ffffff'));
  B.raw(74, 4, hexToRgb('#ffe89e')); B.raw(75, 4, hexToRgb('#fff5c2'));

  // Organic isometric pond on lower-right for non-naval land scenes
  if (!isNaval && scene !== 'alpine_snow') {
    for (let y = 26; y <= 41; y++) {
      for (let x = 56; x <= 78; x++) {
        const dx = (x - 67) / 9;
        const dy = (y - 34) / 5;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1.15 && d2 >= 0.88) {
          B.set(x, y, mixRgb(gPal[2], MUD_BANK, 0.45)); // muddy bank
        } else if (d2 < 0.88) {
          let wc = d2 > 0.62 ? hexToRgb('#4fa0d8') : hexToRgb('#3584c4');
          if ((x * 5 + y * 13) % 19 === 0) wc = hexToRgb('#bce6fa');
          B.raw(x, y, wc);
        }
      }
    }
  }

  // ============================================================
  // 2. BACK-TO-FRONT ISOMETRIC 3D LANDMARKS (Zero black outlines!)
  // ============================================================
  // Back-center Mountain Peak (gx=3, gy=3) — iconic 100bcards silhouette!
  if (!isNaval) {
    const mCol = (scene === 'middle_east_desert' || scene === 'steppe_yurt') ? '#b89462'
      : scene === 'great_wall' ? '#7d7466'
      : scene === 'cliff_mountain' ? '#6a7c54'
      : '#6c8296';
    B.isoRoof(2.5, 2.5, 4, 4, 12, mCol, 0);
    if (scene !== 'middle_east_desert') {
      B.isoRoof(3.5, 3.5, 2, 2, 5, '#eef5fa', 7); // Snow cap!
    }
  }

  const treePalGreen  = { G: hexToRgb('#78c45e'), g: hexToRgb('#4f9e46'), d: hexToRgb('#347335'), D: hexToRgb('#244f28'), o: hexToRgb('#734d30') };
  const treePalBamboo = { G: hexToRgb('#9be870'), g: hexToRgb('#59bd57'), d: hexToRgb('#2e8540'), D: hexToRgb('#1e5c2e'), o: hexToRgb('#659440') };
  const treePalAutumn = { G: hexToRgb('#ffba59'), g: hexToRgb('#e67635'), d: hexToRgb('#b84426'), D: hexToRgb('#7a2618'), o: hexToRgb('#6b442a') };
  const treePalSnow   = { G: hexToRgb('#ffffff'), g: hexToRgb('#d4e8f7'), d: hexToRgb('#8eb2cc'), D: hexToRgb('#5a7e99'), o: hexToRgb('#6b4d36') };
  const treePalSakura = { G: hexToRgb('#ffd6e7'), g: hexToRgb('#f59ebe'), d: hexToRgb('#d46a92'), D: hexToRgb('#9c4466'), o: hexToRgb('#6e4830') };
  const firePal       = { y: hexToRgb('#fff3a1'), Y: hexToRgb('#ffe066'), O: hexToRgb('#ff922b'), r: hexToRgb('#e03e2d') };

  if (isNaval) {
    if (scene === 'naval_modern') {
      B.isoBox(7, 7, 7, 7, 3, '#636e7a', '#7c8794', 0);
      B.isoBox(9, 3, 2, 3, 9, '#7a8694', '#9aa6b5', 3);
      B.isoBox(9.5, 4, 1, 1, 4, '#4e5863', '#6b7785', 12);
    } else {
      B.isoBox(7.5, 7.5, 6, 6, 3, '#8f6038', '#ad7949', 0);
      B.isoBox(2.5, 7, 2.5, 3.5, 3, '#784e2c', '#9c6a3e', 0);
      B.isoBox(3.5, 8.2, 0.5, 0.5, 8, '#5c3a1e', '#5c3a1e', 3);
      B.isoBox(3.8, 7.2, 0.4, 2.4, 5, '#f2ead8', '#ffffff', 5);
      B.isoBox(7.5, 2.5, 3, 2.5, 3, '#784e2c', '#9c6a3e', 0);
      if (isFire) {
        B.stamp(16, 15, SPR_FIRE, firePal, 'yYOr');
        B.stamp(24, 12, SPR_FIRE, firePal, 'yYOr');
        B.stamp(58, 12, SPR_FIRE, firePal, 'yYOr');
        B.glow(20, 18, 6);
        B.glow(60, 15, 6);
      }
    }
  } else if (scene === 'great_wall') {
    // Iconic Great Wall Battlements + Beacon Fire Tower (烽火台!)
    B.isoBox(1.4, 6.2, 4.4, 1.4, 6, '#aba396', '#c9c1b2', 0);
    B.isoBox(1.4, 6.2, 0.8, 0.8, 2, '#91897c', '#c9c1b2', 6);
    B.isoBox(3.4, 6.2, 0.8, 0.8, 2, '#91897c', '#c9c1b2', 6);
    B.isoBox(7.2, 1.8, 2.8, 2.8, 8, '#aba396', '#c9c1b2', 0);
    B.isoBox(7.6, 2.2, 2.0, 2.0, 3, '#8c8477', '#b5ada0', 8);
    // Blazing Signal Beacon Fire on top of the Great Wall tower!
    B.stamp(55, 8, SPR_FIRE, firePal, 'yYOr');
    B.stamp(10, 32, SPR_TREE_PINE, treePalGreen);
  } else if (scene === 'bamboo_jiangnan') {
    // Jiangnan White-Walled Black-Tiled Pavilion + Lush Bamboo Groves
    B.isoBox(2.0, 7.2, 2.8, 2.4, 4, '#f2ede2', '#ffffff', 0);
    B.isoRoof(1.6, 6.8, 3.6, 3.2, 4, '#363b47', 4);
    B.isoBox(7.8, 2.4, 2.2, 2.2, 3, '#f2ede2', '#ffffff', 0);
    B.isoRoof(7.5, 2.1, 2.8, 2.8, 3, '#363b47', 3);
    B.stamp(10, 29, SPR_TREE_PINE, treePalBamboo);
    B.stamp(17, 32, SPR_TREE_PINE, treePalBamboo);
    B.stamp(66, 20, SPR_TREE_PINE, treePalBamboo);
    B.stamp(74, 24, SPR_TREE_PINE, treePalBamboo);
  } else if (scene === 'cliff_mountain') {
    // Steep Terraced Mountain Cliffs + Wooden Watchtower & Pine Forest
    B.isoBox(1.5, 6.5, 3.4, 3.0, 6, '#8c7e65', '#a6987e', 0);
    B.isoBox(2.0, 7.0, 2.2, 2.0, 4, '#b83c32', '#d6564b', 6);
    B.isoBox(7.6, 2.0, 3.0, 2.8, 7, '#7d725d', '#998d76', 0);
    B.stamp(10, 31, SPR_TREE_PINE, treePalGreen);
    B.stamp(22, 28, SPR_TREE_PINE, treePalGreen);
    B.stamp(68, 22, SPR_TREE_PINE, treePalGreen);
  } else if (scene === 'sengoku_castle') {
    B.isoBox(7.5, 2, 3, 3, 4, '#c4bdb0', '#d9d2c5', 0);
    B.isoBox(7.8, 2.3, 2.4, 2.4, 4, '#f2ede2', '#ffffff', 4);
    B.isoRoof(7.3, 1.8, 3.4, 3.4, 4, '#3a3f4a', 7);
    B.isoBox(8.2, 2.7, 1.6, 1.6, 3, '#f2ede2', '#ffffff', 10);
    B.isoRoof(7.8, 2.3, 2.4, 2.4, 4, '#3a3f4a', 12);
    B.isoBox(2, 7.5, 2.8, 2.6, 4, '#ebe3d3', '#f5eee0', 0);
    B.isoRoof(1.7, 7.2, 3.4, 3.2, 4, '#474c57', 4);
    B.stamp(12, 28, SPR_TREE_ROUND, treePalSakura);
    B.stamp(66, 20, SPR_TREE_ROUND, treePalSakura);
    B.stamp(74, 25, SPR_TREE_ROUND, treePalSakura);
  } else if (scene === 'steppe_yurt') {
    B.isoBox(2.2, 7.5, 2.4, 2.4, 3, '#ede4d2', '#f7f0e2', 0);
    B.isoRoof(2.0, 7.3, 2.8, 2.8, 4, '#2b6cb0', 3);
    B.isoBox(8.0, 2.4, 2.4, 2.4, 3, '#ede4d2', '#f7f0e2', 0);
    B.isoRoof(7.8, 2.2, 2.8, 2.8, 4, '#c74c3e', 3);
    B.stamp(14, 30, SPR_TREE_ROUND, treePalAutumn);
  } else if (scene === 'middle_east_desert') {
    // Sandstone Domed Citadel + Minaret + Desert Palms (plus tank for Alamein/Tobruk!)
    B.isoBox(7.4, 2.0, 3.2, 3.0, 6, '#e6d2a8', '#f5e6c4', 0);
    B.isoRoof(7.8, 2.4, 2.2, 2.2, 4, '#d49d3b', 6);
    B.isoBox(9.8, 1.8, 1.0, 1.0, 10, '#e6d2a8', '#f5e6c4', 0);
    if (card.era === 'modern') {
      B.isoBox(2.0, 7.6, 2.8, 2.0, 3, '#c7ad79', '#dec695', 1);
      B.isoBox(2.6, 8.0, 1.5, 1.3, 2, '#d4bc8c', '#ebd5a9', 4);
      B.isoBox(4.1, 8.5, 1.6, 0.3, 1, '#8c7751', '#a69068', 5);
    } else {
      B.isoBox(2.0, 7.4, 2.8, 2.4, 5, '#e0c89b', '#f2dfc0', 0);
      B.isoRoof(2.2, 7.6, 2.2, 2.0, 3, '#c97838', 5);
    }
    B.stamp(14, 30, SPR_PALM, treePalGreen);
    B.stamp(62, 25, SPR_PALM, treePalGreen);
  } else if (scene === 'napoleon_field') {
    // European Chateau + Brass Field Cannon & Gunpowder Smoke!
    B.isoBox(7.6, 2.2, 3.0, 2.4, 5, '#ede5d5', '#faf4e8', 0);
    B.isoRoof(7.4, 2.0, 3.4, 2.8, 4, '#3d506b', 5);
    // Brass Field Artillery Cannon on left
    B.isoBox(2.4, 7.8, 2.2, 1.2, 2, '#5c4028', '#7d593a', 1);
    B.isoBox(3.4, 8.1, 1.8, 0.6, 1, '#c99738', '#f2c864', 3);
    // White gunpowder smoke puff
    B.set(27, 25, WHITE); B.set(28, 24, WHITE); B.set(29, 25, hexToRgb('#dce4ed'));
    B.stamp(10, 30, SPR_TREE_ROUND, treePalGreen);
    B.stamp(72, 22, SPR_TREE_ROUND, treePalGreen);
  } else if (scene === 'americas_autumn') {
    // Colonial Brick Fort + Vivid Autumn Maple Foliage!
    B.isoBox(2.0, 7.4, 3.0, 2.4, 5, '#a84e3d', '#c76956', 0);
    B.isoRoof(1.8, 7.2, 3.4, 2.8, 3, '#474f5c', 5);
    B.isoBox(7.8, 2.4, 2.4, 2.2, 4, '#e8dfd1', '#f7f1e6', 0);
    B.isoRoof(7.6, 2.2, 2.8, 2.6, 3, '#8f3a2b', 4);
    B.stamp(10, 29, SPR_TREE_ROUND, treePalAutumn);
    B.stamp(20, 32, SPR_TREE_ROUND, treePalAutumn);
    B.stamp(68, 21, SPR_TREE_ROUND, treePalAutumn);
    B.stamp(76, 25, SPR_TREE_ROUND, treePalGreen);
  } else if (scene === 'alpine_snow') {
    B.stamp(12, 18, SPR_TREE_PINE, treePalSnow);
    B.stamp(22, 24, SPR_TREE_PINE, treePalSnow);
    B.stamp(64, 16, SPR_TREE_PINE, treePalSnow);
    B.stamp(74, 24, SPR_TREE_PINE, treePalSnow);
    B.stamp(10, 32, SPR_TREE_PINE, treePalSnow);
    if (/汉尼拔/.test(card.name || '')) {
      B.isoBox(2.4, 7.6, 2.4, 1.8, 4, '#7d828c', '#9ca2ad', 2);
      B.isoBox(2.8, 7.8, 1.4, 1.2, 3, '#b83227', '#e04f43', 6);
    } else if (card.era === 'modern') {
      B.isoBox(2.0, 7.6, 2.8, 2.0, 3, '#cfd8e0', '#eef4fa', 1);
      B.isoBox(2.6, 8.0, 1.5, 1.3, 2, '#dce4ec', '#ffffff', 4);
      B.isoBox(4.1, 8.5, 1.6, 0.3, 1, '#586673', '#7a8a99', 5);
    } else {
      B.isoBox(7.8, 2.6, 2.4, 2.4, 3, '#d6dfe8', '#edf4fa', 0);
      B.isoRoof(7.6, 2.4, 2.8, 2.8, 4, '#8c9eb0', 3);
    }
  } else if (scene === 'modern_armor') {
    B.isoBox(2.0, 7.6, 2.8, 2.0, 3, '#5c6e54', '#768a6d', 1);
    B.isoBox(2.6, 8.0, 1.5, 1.3, 2, '#6b8062', '#899e7f', 4);
    B.isoBox(4.1, 8.5, 1.6, 0.3, 1, '#434f3d', '#586651', 5);
    B.isoBox(7.8, 2.5, 2.8, 2.2, 3, '#a89779', '#c4b393', 0);
    B.stamp(10, 32, SPR_TREE_PINE, treePalGreen);
    B.stamp(72, 20, SPR_TREE_PINE, treePalGreen);
  } else if (scene === 'med_classical') {
    B.isoBox(2.0, 7.4, 3.0, 2.4, 5, '#efe7d6', '#ffffff', 0);
    B.isoRoof(1.8, 7.2, 3.4, 2.8, 4, '#c75a3e', 5);
    B.isoBox(7.8, 2.4, 2.6, 2.2, 4, '#ebe0cc', '#f7f0e2', 0);
    B.isoRoof(7.6, 2.2, 3.0, 2.6, 3, '#c75a3e', 4);
    B.stamp(62, 18, SPR_TREE_PINE, treePalGreen);
    B.stamp(72, 22, SPR_TREE_PINE, treePalGreen);
  } else if (scene === 'europe_castle') {
    B.isoBox(2.0, 7.4, 2.8, 2.6, 6, '#c4c9cf', '#dce0e6', 0);
    B.isoRoof(1.8, 7.2, 3.2, 3.0, 4, '#43587a', 6);
    B.isoBox(8.0, 2.4, 2.2, 2.2, 5, '#c4c9cf', '#dce0e6', 0);
    B.isoRoof(7.8, 2.2, 2.6, 2.6, 4, '#8a3a3a', 5);
    B.stamp(9, 28, SPR_TREE_ROUND, treePalGreen);
    B.stamp(74, 22, SPR_TREE_PINE, treePalGreen);
  } else {
    // Central Plains Ancient China Battlefield (Pagoda + Crimson War Pavilion)
    B.isoBox(7.8, 2.2, 2.4, 2.4, 3, '#e8e0d0', '#f5eee0', 0);
    B.isoRoof(7.4, 1.8, 3.2, 3.2, 3, '#3c404a', 3);
    B.isoBox(8.2, 2.6, 1.6, 1.6, 3, '#e8e0d0', '#f5eee0', 6);
    B.isoRoof(7.8, 2.2, 2.4, 2.4, 3, '#3c404a', 9);
    B.isoBox(2.0, 7.4, 2.8, 2.4, 4, '#ebe3d3', '#f5eee0', 0);
    B.isoRoof(1.7, 7.1, 3.4, 3.0, 4, '#b83c32', 4);
    B.stamp(9, 28, SPR_TREE_ROUND, treePalGreen);
    B.stamp(20, 31, SPR_TREE_PINE, treePalGreen);
    B.stamp(74, 22, SPR_TREE_ROUND, treePalGreen);
  }

  // ============================================================
  // 3. HERO GENERAL SPRITE AT FRONT-CENTER (x=37, groundY=34)
  // ============================================================
  drawHeroGeneral(B, card, 37, 34, scene);

  // ============================================================
  // 4. RARITY SPARKLE MOTES (emissive B.raw for SSR / UR)
  // ============================================================
  if (card.rarity === 'SSR' || card.rarity === 'UR') {
    const spCols = card.rarity === 'UR'
      ? [hexToRgb('#ffffff'), hexToRgb('#ffe88a'), hexToRgb('#7ef9ff'), hexToRgb('#ff9ce6')]
      : [hexToRgb('#ffffff'), hexToRgb('#ffe88a')];
    for (let i = 0; i < (card.rarity === 'UR' ? 12 : 7); i++) {
      const sx = 5 + Math.floor(rng() * (PX_W - 10));
      const sy = 4 + Math.floor(rng() * (PX_H - 8));
      B.raw(sx, sy, spCols[i % spCols.length]);
    }
  }

  const url = B.toDataUrl();
  portraitCache.set(cacheKey, url);
  return url;
}
