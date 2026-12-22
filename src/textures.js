import * as THREE from 'three';
import { RNG, seededRng } from './random.js';

export const FACADE_TILE = 25.6; // 8 bays × 3.2 m. Also the vertical floor tile.
export const SHOP_TILE = 12.8; // 4 shopfronts × 3.2 m.

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

function textureFromCanvas(canvas, { repeat = true, srgb = true } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function roundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function speckle(ctx, rng, x, y, w, h, count, alpha = 0.05) {
  for (let i = 0; i < count; i++) {
    const shade = rng.bool(0.5) ? 255 : 0;
    ctx.fillStyle = `rgba(${shade},${shade},${shade},${rng.float(alpha * 0.25, alpha)})`;
    const size = rng.float(0.6, 2.4);
    ctx.fillRect(x + rng.float(0, w), y + rng.float(0, h), size, size);
  }
}

const FACADE_STYLES = {
  limestone: {
    wall: '#c8b89d', dark: '#8b7b62', trim: '#ded0b8', sill: '#bcae95',
    litChance: 0.27, frame: '#6b695e', glass: ['#5b7478', '#4c666b', '#708589'],
  },
  brick: {
    wall: '#a06b55', dark: '#643d31', trim: '#c09a7d', sill: '#b58b72',
    litChance: 0.33, frame: '#46433d', glass: ['#405b5d', '#556860', '#6e5a4e'],
  },
  plaster: {
    wall: '#cabb9f', dark: '#8f7d62', trim: '#e3d7c1', sill: '#b9aa91',
    litChance: 0.28, frame: '#57635b', glass: ['#516b6b', '#40585b', '#758175'],
  },
  concrete: {
    wall: '#b5b1a5', dark: '#7b7b73', trim: '#cfc9bc', sill: '#a5a297',
    litChance: 0.22, frame: '#4c5556', glass: ['#55727b', '#638087', '#48626d'],
  },
  glass: {
    wall: '#677b7e', dark: '#354144', trim: '#96a2a3', sill: '#526467',
    litChance: 0.13, frame: '#3d4849', glass: ['#63888e', '#55757c', '#819a9b'],
  },
};

function drawWall(ctx, style, rng, size) {
  const cfg = FACADE_STYLES[style];
  ctx.fillStyle = cfg.wall;
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, rng, 0, 0, size, size, style === 'glass' ? 1400 : 3200, 0.07);

  if (style === 'brick') {
    ctx.strokeStyle = 'rgba(66,40,32,0.18)';
    ctx.lineWidth = 1;
    for (let y = 0; y < size; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(size, y + 0.5);
      ctx.stroke();
      const offset = (y / 16) % 2 === 0 ? 0 : 15;
      for (let x = offset; x < size; x += 30) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, y);
        ctx.lineTo(x + 0.5, y + 16);
        ctx.stroke();
      }
    }
  } else if (style === 'limestone') {
    ctx.strokeStyle = 'rgba(83,70,51,0.15)';
    ctx.lineWidth = 1.2;
    for (let y = 0; y < size; y += 96) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(size, y + 0.5);
      ctx.stroke();
      for (let x = (y / 96) % 2 ? 48 : 0; x < size; x += 128) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, y);
        ctx.lineTo(x + 0.5, y + 96);
        ctx.stroke();
      }
    }
  } else if (style === 'concrete') {
    ctx.strokeStyle = 'rgba(55,58,55,0.12)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x < size; x += 192) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, size);
      ctx.stroke();
    }
    for (let y = 0; y < size; y += 96) {
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      ctx.fillRect(0, y, size, 3);
    }
  } else if (style === 'plaster') {
    ctx.fillStyle = 'rgba(98,76,52,0.055)';
    for (let i = 0; i < 24; i++) {
      ctx.fillRect(0, rng.float(0, size), size, rng.float(1, 8));
    }
  }

  // Weathering runs from window sills.
  ctx.fillStyle = 'rgba(47,42,34,0.035)';
  for (let i = 0; i < 22; i++) {
    const x = rng.float(0, size);
    ctx.fillRect(x, rng.float(0, size), rng.float(1, 3), rng.float(14, 70));
  }
}

function drawWindow(ctx, emissiveCtx, rng, cfg, style, x, y, w, h, lit) {
  // Shallow reveal, then a soft sky reflection rather than a black hole.
  ctx.fillStyle = 'rgba(45,40,32,0.26)';
  ctx.fillRect(x - 3, y - 3, w + 6, h + 6);

  const glass = cfg.glass[Math.floor(rng.float(0, cfg.glass.length))];
  const gradient = ctx.createLinearGradient(x, y, x + w * 0.65, y + h);
  gradient.addColorStop(0, glass);
  gradient.addColorStop(0.36, '#40565b');
  gradient.addColorStop(0.47, 'rgba(255,243,220,0.12)');
  gradient.addColorStop(0.52, '#354a4e');
  gradient.addColorStop(1, '#2a3a3d');
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, w, h);

  if (rng.bool(0.3)) {
    ctx.fillStyle = 'rgba(255,198,129,0.1)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w * 0.68, y);
    ctx.lineTo(x, y + h * 0.7);
    ctx.closePath();
    ctx.fill();
  }
  if (rng.bool(0.2)) {
    ctx.fillStyle = 'rgba(241,226,199,0.22)';
    ctx.fillRect(x + w * 0.65, y, w * 0.2, h);
  }
  if (rng.bool(0.12)) {
    ctx.fillStyle = 'rgba(231,220,195,0.28)';
    ctx.fillRect(x + w * 0.1, y + h * 0.18, w * 0.22, h * 0.7);
  }

  // Mullions and frames.
  ctx.strokeStyle = cfg.frame;
  ctx.lineWidth = Math.max(1.4, w * 0.026);
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  ctx.lineWidth = Math.max(0.8, w * 0.014);
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.5, y);
  ctx.lineTo(x + w * 0.5, y + h);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Sill and lintel.
  ctx.fillStyle = cfg.sill;
  ctx.fillRect(x - 7, y + h, w + 14, Math.max(3, h * 0.06));
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(x - 7, y + h, w + 14, 2);
  if (style === 'limestone' || style === 'brick') {
    ctx.fillStyle = cfg.trim;
    ctx.fillRect(x - 8, y - Math.max(4, h * 0.075), w + 16, Math.max(3, h * 0.05));
  }

  if (lit) {
    const warm = rng.pick(['#ffc482', '#ffd8a2', '#f4ad68', '#ffe2b3', '#d7e2d8']);
    const bloom = emissiveCtx.createLinearGradient(x, y, x, y + h);
    bloom.addColorStop(0, warm);
    bloom.addColorStop(1, 'rgba(255,180,110,0.16)');
    emissiveCtx.fillStyle = bloom;
    emissiveCtx.fillRect(x + 2, y + 2, w - 4, h - 4);
    emissiveCtx.fillStyle = 'rgba(50,35,20,0.35)';
    emissiveCtx.fillRect(x + w * 0.5 - 1, y, 2, h);
    if (rng.bool(0.35)) {
      emissiveCtx.fillStyle = 'rgba(31,38,32,0.65)';
      emissiveCtx.fillRect(x + 2, y + h * 0.58, w - 4, h * 0.42);
    }
    // A subtly warmer glass tone in the daytime map.
    ctx.fillStyle = 'rgba(255,185,112,0.24)';
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
  }
}

function addAirConditioner(ctx, rng, x, y) {
  const w = rng.float(20, 29);
  const h = w * 0.62;
  ctx.fillStyle = 'rgba(44,46,42,0.82)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(196,190,175,0.38)';
  ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
  ctx.strokeStyle = 'rgba(45,49,46,0.8)';
  ctx.lineWidth = 1;
  for (let line = 0; line < 3; line++) {
    ctx.beginPath();
    ctx.moveTo(x + 4, y + 5 + line * 5);
    ctx.lineTo(x + w - 4, y + 5 + line * 5);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(50,52,49,0.8)';
  ctx.fillRect(x - 2, y + h, w + 4, 2);
}

export function createFacadeTextures(style, seed) {
  const size = 768;
  const bays = 8;
  const floors = 8;
  const bay = size / bays;
  const floor = size / floors;
  const cfg = FACADE_STYLES[style];
  const rng = seededRng(seed, 910 + Object.keys(FACADE_STYLES).indexOf(style));
  const { canvas, ctx } = makeCanvas(size, size);
  const emissive = makeCanvas(size, size);
  emissive.ctx.fillStyle = '#000';
  emissive.ctx.fillRect(0, 0, size, size);
  drawWall(ctx, style, rng, size);

  for (let row = 0; row < floors; row++) {
    const y0 = row * floor;
    // Every fourth floor has a slightly stronger band — a believable older building.
    if (row % 4 === 3) {
      ctx.fillStyle = 'rgba(50,42,32,0.10)';
      ctx.fillRect(0, y0 + floor - 4, size, 3);
    }
    for (let col = 0; col < bays; col++) {
      const x0 = col * bay;
      const lit = rng.bool(cfg.litChance);
      if (style === 'glass') {
        const inset = 2;
        const paneW = bay - 5;
        const paneH = floor - 8;
        const x = x0 + inset;
        const y = y0 + 5;
        const glass = cfg.glass[Math.floor(rng.float(0, cfg.glass.length))];
        const grad = ctx.createLinearGradient(x, y, x + paneW, y + paneH);
        grad.addColorStop(0, glass);
        grad.addColorStop(0.45, lit ? '#756f5e' : '#4d686f');
        grad.addColorStop(1, '#334a4f');
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, paneW, paneH);
        ctx.fillStyle = 'rgba(255,224,181,0.08)';
        ctx.beginPath();
        ctx.moveTo(x, y + paneH * 0.8);
        ctx.lineTo(x + paneW * 0.72, y);
        ctx.lineTo(x + paneW, y);
        ctx.lineTo(x, y + paneH);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(35,42,43,0.72)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, paneW, paneH);
        if (lit) {
          emissive.ctx.fillStyle = rng.pick(['rgba(255,191,123,0.42)', 'rgba(255,214,167,0.34)']);
          emissive.ctx.fillRect(x + 1, y + 1, paneW - 2, paneH - 2);
        }
        if (rng.bool(0.06)) addAirConditioner(ctx, rng, x + paneW - 22, y + floor - 22);
      } else {
        const marginX = style === 'brick' ? 0.34 : style === 'concrete' ? 0.2 : 0.25;
        const marginTop = style === 'concrete' ? 0.13 : 0.18;
        const winW = bay * (1 - marginX * 2);
        const winH = floor * (style === 'brick' ? 0.54 : 0.56);
        const x = x0 + bay * marginX;
        const y = y0 + floor * marginTop;
        drawWindow(ctx, emissive.ctx, rng, cfg, style, x, y, winW, winH, lit);
        if (rng.bool(style === 'plaster' ? 0.11 : 0.06)) {
          addAirConditioner(ctx, rng, x + winW - 25, y + winH + 8);
        }
        if (style === 'plaster' && rng.bool(0.24)) {
          ctx.fillStyle = cfg.frame;
          ctx.fillRect(x - 10, y, 6, winH);
          ctx.fillRect(x + winW + 4, y, 6, winH);
        }
      }
    }
  }

  // Cornice at the top of the repeating tile helps ledges read at a distance.
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, 0, size, 4);
  ctx.fillStyle = 'rgba(35,30,24,0.12)';
  ctx.fillRect(0, 4, size, 2);

  return {
    map: textureFromCanvas(canvas),
    emissiveMap: textureFromCanvas(emissive.canvas),
  };
}

export function createShopTextures(seed) {
  const width = 1024;
  const height = 512;
  const rng = seededRng(seed, 441);
  const { canvas, ctx } = makeCanvas(width, height);
  const emissive = makeCanvas(width, height);
  emissive.ctx.fillStyle = '#000';
  emissive.ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#554e43';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#423e36';
  ctx.fillRect(0, 0, width, 90);
  speckle(ctx, rng, 0, 0, width, height, 3000, 0.13);

  const bayW = width / 4;
  const palettes = [
    ['#1f3f3a', '#b98555'], ['#6d3930', '#d5b17b'],
    ['#3f3a2e', '#bb7a50'], ['#273b46', '#c4a06c'],
  ];
  for (let i = 0; i < 4; i++) {
    const x = i * bayW;
    const [frame, warm] = rng.pick(palettes);
    // Structural pier.
    ctx.fillStyle = i % 2 ? '#8e806c' : '#776b59';
    ctx.fillRect(x, 90, 15, height - 180);
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.fillRect(x, 90, 3, height - 180);

    // Fascia.
    ctx.fillStyle = frame;
    ctx.fillRect(x + 15, 45, bayW - 15, 100);
    ctx.fillStyle = 'rgba(255,238,201,0.12)';
    ctx.fillRect(x + 15, 50, bayW - 15, 4);

    // Glazing and door.
    const gx = x + 32;
    const gy = 158;
    const gw = bayW - 58;
    const gh = 250;
    const glass = ctx.createLinearGradient(gx, gy, gx + gw, gy + gh);
    glass.addColorStop(0, '#263d3d');
    glass.addColorStop(0.5, rng.bool() ? '#6f5c42' : '#34534e');
    glass.addColorStop(1, '#172624');
    ctx.fillStyle = glass;
    ctx.fillRect(gx, gy, gw, gh);
    ctx.fillStyle = 'rgba(255,201,133,0.32)';
    ctx.fillRect(gx + 25, gy + 54, gw - 50, 7);
    ctx.fillRect(gx + 35, gy + 100, gw - 70, 3);
    ctx.strokeStyle = frame;
    ctx.lineWidth = 10;
    ctx.strokeRect(gx, gy, gw, gh);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(gx + gw * 0.55, gy);
    ctx.lineTo(gx + gw * 0.55, gy + gh);
    ctx.stroke();
    // Door.
    ctx.fillStyle = '#19221f';
    ctx.fillRect(x + bayW - 80, 260, 52, 194);
    ctx.fillStyle = 'rgba(255,201,133,0.22)';
    ctx.fillRect(x + bayW - 72, 300, 36, 112);
    // Doorstep.
    ctx.fillStyle = '#a79880';
    ctx.fillRect(x + bayW - 92, 450, 76, 12);

    // Some warm light spilling into the street.
    const em = emissive.ctx;
    const eg = em.createLinearGradient(gx, gy, gx, gy + gh);
    eg.addColorStop(0, 'rgba(255,201,128,0.52)');
    eg.addColorStop(0.55, 'rgba(255,174,95,0.22)');
    eg.addColorStop(1, 'rgba(255,155,80,0.03)');
    em.fillStyle = eg;
    em.fillRect(gx + 8, gy + 8, gw - 16, gh - 16);
    em.fillStyle = 'rgba(255,220,164,0.55)';
    em.fillRect(gx + 20, gy + 30, gw - 40, 30);
    em.fillStyle = 'rgba(36,27,14,0.8)';
    em.fillRect(gx + gw - 30, gy + 10, 18, gh - 20);

    // Hanging lights inside the shop.
    ctx.fillStyle = 'rgba(255,219,160,0.7)';
    for (let l = 0; l < 2; l++) {
      ctx.beginPath();
      ctx.arc(gx + 38 + l * (gw - 76), gy + 30, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Stone plinth at the foot of the facade.
  ctx.fillStyle = '#817665';
  ctx.fillRect(0, 458, width, 54);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fillRect(0, 458, width, 3);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 506, width, 6);

  return {
    map: textureFromCanvas(canvas),
    emissiveMap: textureFromCanvas(emissive.canvas),
  };
}

export function createPavingTexture(seed) {
  const size = 512;
  const rng = seededRng(seed, 200);
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#b9b0a0';
  ctx.fillRect(0, 0, size, size);
  const paver = size / 4;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const tone = rng.float(0.93, 1.02);
      ctx.fillStyle = `rgba(${Math.floor(194 * tone)}, ${Math.floor(184 * tone)}, ${Math.floor(167 * tone)}, 1)`;
      ctx.fillRect(x * paver + 2, y * paver + 2, paver - 4, paver - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.fillRect(x * paver + 2, y * paver + 2, paver - 4, 2);
    }
  }
  speckle(ctx, rng, 0, 0, size, size, 4600, 0.075);
  // Hairline cracks.
  ctx.strokeStyle = 'rgba(83,75,64,0.16)';
  ctx.lineWidth = 1;
  for (let c = 0; c < 6; c++) {
    let x = rng.float(0, size);
    let y = rng.float(0, size);
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 0; i < 6; i++) {
      x += rng.float(-28, 28);
      y += rng.float(6, 25);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return textureFromCanvas(canvas);
}

export function createAsphaltTexture(seed) {
  const size = 512;
  const rng = seededRng(seed, 80);
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#484b4a';
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, rng, 0, 0, size, size, 9000, 0.11);
  // Faint repair patches and tyre polish.
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = `rgba(24,28,29,${rng.float(0.04, 0.12)})`;
    roundedRect(ctx, rng.float(0, size), rng.float(0, size), rng.float(30, 120), rng.float(18, 80), 7);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(206,195,167,0.035)';
  ctx.fillRect(0, size * 0.2, size, 10);
  ctx.fillRect(0, size * 0.73, size, 5);
  ctx.strokeStyle = 'rgba(19,23,23,0.23)';
  ctx.lineWidth = 1.2;
  for (let c = 0; c < 4; c++) {
    let x = rng.float(0, size);
    let y = rng.float(0, size);
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 0; i < 8; i++) {
      x += rng.float(-34, 34);
      y += rng.float(8, 32);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return textureFromCanvas(canvas);
}

export function createGrassTexture(seed) {
  const size = 512;
  const rng = seededRng(seed, 91);
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#617044';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 17000; i++) {
    const green = rng.float(0.62, 1.15);
    ctx.fillStyle = `rgba(${Math.floor(82 * green)}, ${Math.floor(101 * green)}, ${Math.floor(56 * green)}, ${rng.float(0.18, 0.65)})`;
    const x = rng.float(0, size);
    const y = rng.float(0, size);
    ctx.fillRect(x, y, rng.float(0.7, 2), rng.float(2, 7));
  }
  for (let i = 0; i < 22; i++) {
    ctx.fillStyle = `rgba(181,170,105,${rng.float(0.08, 0.22)})`;
    ctx.beginPath();
    ctx.ellipse(rng.float(0, size), rng.float(0, size), rng.float(8, 35), rng.float(3, 14), rng.float(0, 6.28), 0, Math.PI * 2);
    ctx.fill();
  }
  return textureFromCanvas(canvas);
}

export function createSignAtlas(labels) {
  const cols = 4;
  const rows = 2;
  const cellW = 512;
  const cellH = 256;
  const { canvas, ctx } = makeCanvas(cols * cellW, rows * cellH);
  const rng = new RNG(0x51a7);
  const uvFor = (index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    return {
      u0: col / cols,
      u1: (col + 1) / cols,
      v0: 1 - (row + 1) / rows,
      v1: 1 - row / rows,
    };
  };

  labels.forEach((label, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = col * cellW;
    const y = row * cellH;
    ctx.fillStyle = label.bg;
    ctx.fillRect(x, y, cellW, cellH);
    ctx.strokeStyle = 'rgba(255,244,220,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 15, y + 15, cellW - 30, cellH - 30);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(x + 15, y + 15, 18, cellH - 30);
    ctx.fillStyle = label.accent;
    ctx.fillRect(x + 15, y + 15, 18, cellH - 30);
    // Little paper flecks.
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `rgba(255,255,255,${rng.float(0.008, 0.03)})`;
      ctx.fillRect(x + rng.float(0, cellW), y + rng.float(0, cellH), 2, 2);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = label.fg;
    ctx.font = '600 82px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText(label.title, x + cellW / 2, y + cellH * 0.44, cellW - 90);
    ctx.fillStyle = label.accent;
    ctx.fillRect(x + cellW / 2 - 46, y + 147, 92, 3);
    ctx.fillStyle = label.fg;
    ctx.font = '600 22px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillText(label.sub, x + cellW / 2, y + 182, cellW - 100);
    // Tiny east-facing number stamp.
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.38)';
    ctx.font = '500 16px "Segoe UI", sans-serif';
    ctx.fillText(`NO. ${String(index + 1).padStart(2, '0')}`, x + cellW - 34, y + cellH - 34);
  });

  return { texture: textureFromCanvas(canvas), uvFor };
}

export function createGlowTexture() {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,245,213,0.95)');
  grad.addColorStop(0.45, 'rgba(255,194,116,0.42)');
  grad.addColorStop(1, 'rgba(255,166,80,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * A floating "!" billboard for the ten traders. Drawn with paths instead of a
 * font so the marker keeps the same silhouette on every platform. The
 * canvas-to-sprite route is the standard three.js CanvasTexture pattern.
 */
export function createExclamationTexture() {
  const width = 128;
  const height = 192;
  const { canvas, ctx } = makeCanvas(width, height);
  const cx = width / 2;

  const glow = ctx.createRadialGradient(cx, 96, 6, cx, 96, 84);
  glow.addColorStop(0, 'rgba(255,214,150,0.55)');
  glow.addColorStop(0.5, 'rgba(255,188,104,0.18)');
  glow.addColorStop(1, 'rgba(255,174,86,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const bar = new Path2D();
  bar.moveTo(cx - 12, 28);
  bar.quadraticCurveTo(cx, 18, cx + 12, 28);
  bar.lineTo(cx + 8, 116);
  bar.quadraticCurveTo(cx, 126, cx - 8, 116);
  bar.closePath();

  const dot = new Path2D();
  dot.arc(cx, 153, 13, 0, Math.PI * 2);

  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(37,23,11,0.82)';
  ctx.lineWidth = 9;
  ctx.stroke(bar);
  ctx.stroke(dot);

  const fill = ctx.createLinearGradient(0, 20, 0, 170);
  fill.addColorStop(0, '#fff5d6');
  fill.addColorStop(0.5, '#ffd28d');
  fill.addColorStop(1, '#e79a58');
  ctx.fillStyle = fill;
  ctx.fill(bar);
  ctx.fill(dot);

  ctx.fillStyle = 'rgba(255,250,232,0.7)';
  ctx.beginPath();
  ctx.ellipse(cx - 4, 48, 2.6, 10, -0.1, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** A cheap painted-sky environment for glass and car reflections. */
export function createEnvironmentTexture() {
  const width = 1024;
  const height = 512;
  const { canvas, ctx } = makeCanvas(width, height);
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#7d9cb7');
  sky.addColorStop(0.42, '#bdb4aa');
  sky.addColorStop(0.52, '#f1c997');
  sky.addColorStop(0.57, '#806f5c');
  sky.addColorStop(1, '#343630');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  const sun = ctx.createRadialGradient(width * 0.22, height * 0.44, 4, width * 0.22, height * 0.44, 150);
  sun.addColorStop(0, 'rgba(255,247,220,1)');
  sun.addColorStop(0.08, 'rgba(255,217,160,0.92)');
  sun.addColorStop(0.35, 'rgba(255,186,119,0.28)');
  sun.addColorStop(1, 'rgba(255,186,119,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createSunTexture() {
  return createGlowTexture();
}
