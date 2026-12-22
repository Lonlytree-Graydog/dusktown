import * as THREE from 'three';
import { CITY } from './config.js';
import { RNG } from './random.js';
import { ITEM_TYPES } from './collectibles.js';
import { MeshBatch, makeMesh } from './geometry.js';

const HALF_BLOCK = CITY.BLOCK_SPAN / 2;
const HALF_BUILD = HALF_BLOCK - CITY.SIDEWALK_MARGIN;

// Thirty wall-hugging barter machines. Their backs sit 2 cm off a ground-floor
// facade, so the cabinet never floats away from the building and the remaining
// pavement stays wide enough for the player and the walker loops.
export const VENDING_RULES = Object.freeze({
  count: 30,
  width: 1.0,
  depth: 0.62,
  height: 1.76,
  wallGap: 0.02,
  interactRange: 2.75,
  minFacing: 0.28,
  // Balance valve for the blind barter: when the listed values of the wanted
  // trinket and the capsule differ by more than this gap, the machine is
  // single-use for the round. Closer pairs stay unlimited.
  singleTradeValueGap: 1000,
});

const COUNT = VENDING_RULES.count;
const SINGLE_TRADE_VALUE_GAP = VENDING_RULES.singleTradeValueGap;
const WIDTH = VENDING_RULES.width;
const DEPTH = VENDING_RULES.depth;
const HEIGHT = VENDING_RULES.height;
const WALL_GAP = VENDING_RULES.wallGap;
const INTERACT_RANGE = VENDING_RULES.interactRange;
const MIN_FACING = VENDING_RULES.minFacing;
const PANEL_WIDTH = 0.96;
const PANEL_HEIGHT = 1.68;
const PANEL_BOTTOM = 0.10;
const FACE_MARGIN = 0.85;
const PATH_CLEARANCE = 0.58;
const APPROACH_CLEARANCE = 0.5;

const PANEL_COLS = 6;
const PANEL_ROWS = 5;
const PANEL_CELL_W = 256;
const PANEL_CELL_H = 448;

const BODY_METAL = '#1c2421';
const BODY_METAL_TOP = '#2a3430';

const PALETTES = Object.freeze([
  { body: '#31544c', light: '#477a6c', accent: '#f0bd77', glass: '#1a3331' },
  { body: '#633c35', light: '#8a5448', accent: '#f2c58c', glass: '#35201d' },
  { body: '#2e4357', light: '#48647c', accent: '#9fd6cf', glass: '#182b36' },
  { body: '#5b5434', light: '#7f754b', accent: '#f4d69a', glass: '#2f2c18' },
  { body: '#4a3a57', light: '#675073', accent: '#e9b7a0', glass: '#271d30' },
  { body: '#5f4a32', light: '#826b49', accent: '#f0c583', glass: '#322618' },
]);

const CAPSULE_COLORS = ['#c98d5c', '#7f9c8c', '#b56f62', '#8b8fa9', '#c9a45f'];

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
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

export function vendingValueGap(wantsDef, offerDef) {
  return Math.abs((Number(wantsDef?.value) || 0) - (Number(offerDef?.value) || 0));
}

export function isVendingSingleTrade(wantsDef, offerDef) {
  return vendingValueGap(wantsDef, offerDef) > SINGLE_TRADE_VALUE_GAP;
}

function colorTriplet(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

function scaleColor(triplet, factor) {
  return triplet.map((value) => Math.min(1, value * factor));
}

function segmentIntersectsRect(ax, az, bx, bz, minX, minZ, maxX, maxZ) {
  // Liang–Barsky clip: true when any part of the segment lies in the rect.
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dz = bz - az;
  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return clip(-dx, ax - minX)
    && clip(dx, maxX - ax)
    && clip(-dz, az - minZ)
    && clip(dz, maxZ - az)
    && t0 <= t1;
}

export class VendingMachines {
  constructor({ scene, city, seed, pedestrians }) {
    this.scene = scene;
    this.city = city;
    this.seed = seed;
    this.pedestrians = pedestrians || null;
    this.group = new THREE.Group();
    this.group.name = 'vending-machines';
    scene.add(this.group);
    this.machines = [];
    this.colliders = [];

    this._placeMachines();

    const { canvas, ctx } = makeCanvas(PANEL_CELL_W * PANEL_COLS, PANEL_CELL_H * PANEL_ROWS);
    this.panelCanvas = canvas;
    this.panelCtx = ctx;
    this.panelTexture = new THREE.CanvasTexture(canvas);
    this.panelTexture.colorSpace = THREE.SRGBColorSpace;
    this.panelTexture.anisotropy = 8;
    this.panelTexture.minFilter = THREE.LinearMipmapLinearFilter;
    this.panelTexture.magFilter = THREE.LinearFilter;
    this.panelTexture.needsUpdate = true;

    this._buildMeshes();
    this.beginRound(seed);
  }

  // ------------------------------------------------------------------ layout

  _placeMachines() {
    const rng = new RNG((this.seed ^ 0x5e1d1a7) >>> 0);
    const candidates = this._collectCandidates(rng);
    if (candidates.length === 0) return;

    const chosen = [];
    const usedBlocks = new Set();

    // Start with a machine close to the spawn so the mechanic is discoverable,
    // then repeatedly pick the eligible block farthest from everything already
    // chosen. That spreads all thirty across the whole map instead of letting
    // them bunch around the centre.
    const nearSpawn = candidates
      .filter((candidate) => candidate.distance > 6)
      .sort((a, b) => a.distance - b.distance)[0];
    if (nearSpawn) {
      chosen.push(nearSpawn);
      usedBlocks.add(nearSpawn.blockId);
    }

    while (chosen.length < COUNT) {
      let best = null;
      let bestScore = -Infinity;
      for (const candidate of candidates) {
        if (usedBlocks.has(candidate.blockId)) continue;
        let nearest = Infinity;
        for (const machine of chosen) {
          nearest = Math.min(nearest, Math.hypot(candidate.x - machine.x, candidate.z - machine.z));
        }
        const score = nearest + rng.float(0, 0.02);
        if (score > bestScore) {
          bestScore = score;
          best = candidate;
        }
      }
      if (!best) break;
      chosen.push(best);
      usedBlocks.add(best.blockId);
    }

    // A second machine on an already used block is a last resort only.
    if (chosen.length < COUNT) {
      for (const candidate of rng.shuffle([...candidates])) {
        if (chosen.length >= COUNT) break;
        if (chosen.some((other) => Math.hypot(candidate.x - other.x, candidate.z - other.z) < 5)) continue;
        chosen.push(candidate);
      }
    }

    const paletteOrder = rng.shuffle(PALETTES.map((_, index) => index));
    this.machines = chosen.slice(0, COUNT).map((spot, index) => {
      const palette = PALETTES[paletteOrder[index % paletteOrder.length]];
      const machine = {
        id: index,
        npcIndex: 3000 + index,
        x: spot.x,
        z: spot.z,
        baseY: CITY.SIDEWALK_HEIGHT,
        yaw: spot.yaw,
        normalX: spot.normalX,
        normalZ: spot.normalZ,
        axis: spot.axis,
        frontX: spot.x + spot.normalX * (DEPTH / 2),
        frontZ: spot.z + spot.normalZ * (DEPTH / 2),
        palette,
        paletteIndex: paletteOrder[index % paletteOrder.length],
        trade: null,
        traded: false,
        talking: false,
        received: null,
        marker: null,
        // Unlimited machines never flip `traded`; a single-use machine sets it
        // after its one exchange so the shared target finder skips it for the
        // rest of the round, just like a spent resident.
        singleTrade: false,
      };
      const halfX = spot.axis === 'x' ? (DEPTH + 0.06) / 2 : (WIDTH + 0.04) / 2;
      const halfZ = spot.axis === 'x' ? (WIDTH + 0.04) / 2 : (DEPTH + 0.06) / 2;
      const collider = {
        minX: spot.x - halfX,
        maxX: spot.x + halfX,
        minZ: spot.z - halfZ,
        maxZ: spot.z + halfZ,
        kind: 'vending',
      };
      machine.collider = collider;
      this.city.colliders.push(collider);
      this.colliders.push(collider);
      return machine;
    });
  }

  _collectCandidates(rng) {
    const candidates = [];
    for (const block of this.city.mapBlocks) {
      if (block.park) continue;
      const envelope = {
        minX: block.cx - HALF_BUILD,
        maxX: block.cx + HALF_BUILD,
        minZ: block.cz - HALF_BUILD,
        maxZ: block.cz + HALF_BUILD,
      };
      const blockId = `${block.cx},${block.cz}`;
      for (const rect of block.buildings) {
        const faces = [
          { axis: 'x', normalX: 1, normalZ: 0, wall: rect.maxX, span: rect.maxZ - rect.minZ, along: (rect.minZ + rect.maxZ) / 2, dist: envelope.maxX - rect.maxX },
          { axis: 'x', normalX: -1, normalZ: 0, wall: rect.minX, span: rect.maxZ - rect.minZ, along: (rect.minZ + rect.maxZ) / 2, dist: rect.minX - envelope.minX },
          { axis: 'z', normalX: 0, normalZ: 1, wall: rect.maxZ, span: rect.maxX - rect.minX, along: (rect.minX + rect.maxX) / 2, dist: envelope.maxZ - rect.maxZ },
          { axis: 'z', normalX: 0, normalZ: -1, wall: rect.minZ, span: rect.maxX - rect.minX, along: (rect.minX + rect.maxX) / 2, dist: rect.minZ - envelope.minZ },
        ];
        for (const face of faces) {
          if (face.dist < -0.05 || face.dist > 1.1) continue;
          if (face.span < WIDTH + FACE_MARGIN * 2) continue;
          const usable = face.span - WIDTH - FACE_MARGIN * 2;
          if (usable < 0) continue;
          const steps = Math.min(4, Math.max(1, Math.floor(usable / 2.4) + 1));
          for (let i = 0; i < steps; i++) {
            const along = -usable / 2 + (usable * (i + 0.5)) / steps + rng.float(-0.22, 0.22);
            const clamped = Math.max(-usable / 2, Math.min(usable / 2, along));
            const spot = this._makeSpot(face, clamped);
            if (!this._spotClear(spot)) continue;
            candidates.push({ ...spot, blockId, distance: Math.hypot(spot.x - this.city.spawn.x, spot.z - this.city.spawn.z) });
          }
        }
      }
    }
    return candidates;
  }

  _makeSpot(face, alongOffset) {
    const normalX = face.normalX;
    const normalZ = face.normalZ;
    const yaw = Math.atan2(normalX, normalZ);
    const alongX = normalZ === 0 ? 0 : 1;
    const alongZ = normalX === 0 ? 0 : 1;
    const x = (normalX !== 0 ? face.wall + normalX * (WALL_GAP + DEPTH / 2) : face.along + alongOffset * alongX);
    const z = (normalZ !== 0 ? face.wall + normalZ * (WALL_GAP + DEPTH / 2) : face.along + alongOffset * alongZ);
    return {
      x, z, yaw, axis: face.axis, normalX, normalZ,
      halfX: face.axis === 'x' ? DEPTH / 2 : WIDTH / 2,
      halfZ: face.axis === 'x' ? WIDTH / 2 : DEPTH / 2,
    };
  }

  _spotClear(spot) {
    const surface = this.city.surfaceInfoAt(spot.x, spot.z);
    if (surface.type !== 'pavement') return false;
    if (Math.hypot(spot.x - this.city.spawn.x, spot.z - this.city.spawn.z) < 5.5) return false;

    const halfX = spot.halfX;
    const halfZ = spot.halfZ;
    const minX = spot.x - halfX;
    const maxX = spot.x + halfX;
    const minZ = spot.z - halfZ;
    const maxZ = spot.z + halfZ;

    for (const collider of this.city.colliders) {
      // The machine's back is 2 cm from the host wall. Building boxes are the
      // only thing allowed that close; every other prop needs breathing room.
      const padding = collider.kind === 'building' || collider.kind === 'fountain' ? 0 : 0.14;
      if (minX - padding < collider.maxX && maxX + padding > collider.minX
        && minZ - padding < collider.maxZ && maxZ + padding > collider.minZ) {
        return false;
      }
    }

    // Do not hang the cabinet under an awning or across its sign line.
    for (const awning of this.city.awnings || []) {
      if (minX - 0.12 < awning.maxX && maxX + 0.12 > awning.minX
        && minZ - 0.12 < awning.maxZ && maxZ + 0.12 > awning.minZ) {
        return false;
      }
    }

    // Keep the whole cabinet at least one body's width away from every walker
    // loop. Pedestrians follow fixed rails and do not collide with street props.
    for (const path of this.pedestrians?.paths || []) {
      for (const segment of path.segments) {
        const bx = segment.a[0] + segment.dx;
        const bz = segment.a[1] + segment.dz;
        if (segmentIntersectsRect(
          segment.a[0], segment.a[1], bx, bz,
          minX - PATH_CLEARANCE, minZ - PATH_CLEARANCE,
          maxX + PATH_CLEARANCE, maxZ + PATH_CLEARANCE,
        )) return false;
      }
    }

    // A player-sized standing patch in front of the machine must be free.
    const frontX = spot.x + spot.normalX * (DEPTH / 2 + 0.9);
    const frontZ = spot.z + spot.normalZ * (DEPTH / 2 + 0.9);
    if (this.city.surfaceInfoAt(frontX, frontZ).type !== 'pavement') return false;
    for (const collider of this.city.colliders) {
      if (frontX > collider.minX - APPROACH_CLEARANCE && frontX < collider.maxX + APPROACH_CLEARANCE
        && frontZ > collider.minZ - APPROACH_CLEARANCE && frontZ < collider.maxZ + APPROACH_CLEARANCE) {
        return false;
      }
    }
    return true;
  }

  // ------------------------------------------------------------------ visuals

  _buildMeshes() {
    const bodyBatch = new MeshBatch();
    const panelBatch = new MeshBatch();
    for (const machine of this.machines) {
      const body = colorTriplet(machine.palette.body);
      const plinth = colorTriplet(BODY_METAL);
      const cap = colorTriplet(BODY_METAL_TOP);
      const y0 = machine.baseY;
      bodyBatch.addSolidBox(
        machine.x, y0, machine.z,
        WIDTH + 0.06, 0.07, DEPTH + 0.06,
        plinth, { yaw: machine.yaw },
      );
      bodyBatch.addSolidBox(
        machine.x, y0 + 0.07, machine.z,
        WIDTH, HEIGHT - 0.07, DEPTH,
        body,
        { topColor: scaleColor(body, 1.22), yaw: machine.yaw },
      );
      bodyBatch.addSolidBox(
        machine.x, y0 + HEIGHT, machine.z,
        WIDTH + 0.05, 0.06, DEPTH + 0.05,
        cap,
        { topColor: scaleColor(cap, 1.3), yaw: machine.yaw },
      );

      const col = machine.id % PANEL_COLS;
      const row = Math.floor(machine.id / PANEL_COLS);
      const uv = {
        u0: col / PANEL_COLS,
        u1: (col + 1) / PANEL_COLS,
        v0: 1 - (row + 1) / PANEL_ROWS,
        v1: 1 - row / PANEL_ROWS,
      };
      panelBatch.addSign(
        machine.x,
        y0 + PANEL_BOTTOM + PANEL_HEIGHT / 2,
        machine.z,
        [machine.normalX, 0, machine.normalZ],
        PANEL_WIDTH,
        PANEL_HEIGHT,
        uv,
        DEPTH / 2 + 0.007,
      );
    }

    this.bodyMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.52,
      metalness: 0.32,
      envMapIntensity: 0.7,
    });
    this.panelMaterial = new THREE.MeshStandardMaterial({
      map: this.panelTexture,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.panelTexture,
      emissiveIntensity: 0.46,
      roughness: 0.46,
      metalness: 0.06,
      envMapIntensity: 0.32,
    });
    this.bodyMesh = makeMesh(bodyBatch, this.bodyMaterial);
    this.panelMesh = makeMesh(panelBatch, this.panelMaterial, { castShadow: false, receiveShadow: false });
    if (this.bodyMesh) this.group.add(this.bodyMesh);
    if (this.panelMesh) this.group.add(this.panelMesh);
    this._drawAllPanels();
  }

  _drawAllPanels() {
    if (!this.panelCtx) return;
    for (const machine of this.machines) this._drawPanel(machine);
    this.panelTexture.needsUpdate = true;
  }

  _drawPanel(machine) {
    const ctx = this.panelCtx;
    const col = machine.id % PANEL_COLS;
    const row = Math.floor(machine.id / PANEL_COLS);
    const ox = col * PANEL_CELL_W;
    const oy = row * PANEL_CELL_H;
    const w = PANEL_CELL_W;
    const h = PANEL_CELL_H;
    const palette = machine.palette;
    const singleTrade = Boolean(machine.trade?.singleTrade);

    ctx.save();
    ctx.translate(ox, oy);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();

    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, palette.light);
    bg.addColorStop(0.58, palette.body);
    bg.addColorStop(1, '#1c2724');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Painted-metal speckle.
    const rng = new RNG(0x51f7 + machine.id * 977);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(255,255,255,${rng.float(0.008, 0.035)})`;
      ctx.fillRect(rng.float(0, w), rng.float(0, h), rng.float(0.6, 2.2), rng.float(0.6, 2.2));
    }
    ctx.strokeStyle = 'rgba(9,14,12,0.62)';
    ctx.lineWidth = 5;
    ctx.strokeRect(2.5, 2.5, w - 5, h - 5);
    ctx.strokeStyle = 'rgba(255,244,222,0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(9.5, 9.5, w - 19, h - 19);

    // Header plate.
    ctx.fillStyle = 'rgba(8,14,12,0.46)';
    roundedRect(ctx, 14, 14, w - 28, 66, 5);
    ctx.fill();
    ctx.fillStyle = palette.accent;
    ctx.fillRect(14, 14, w - 28, 3);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f6ead4';
    ctx.font = '700 25px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText('晚风交换社', 26, 51, 150);
    ctx.fillStyle = 'rgba(246,234,212,0.6)';
    ctx.font = '600 9.5px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillText('BARTER VENDING', 27, 68);
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.accent;
    ctx.font = '600 9px "Segoe UI", monospace';
    ctx.fillText(`NO. ${String(machine.id + 1).padStart(2, '0')}`, w - 24, 51);
    ctx.fillStyle = 'rgba(246,234,212,0.42)';
    ctx.font = '500 8px "Segoe UI", sans-serif';
    ctx.fillText(singleTrade ? 'ONE TIME ONLY' : 'ONE FOR ONE', w - 24, 68);

    // Glass cabinet.
    ctx.save();
    roundedRect(ctx, 16, 92, w - 32, 198, 10);
    ctx.clip();
    const glass = ctx.createLinearGradient(16, 92, w - 16, 290);
    glass.addColorStop(0, palette.glass);
    glass.addColorStop(0.55, '#0d1918');
    glass.addColorStop(1, '#152220');
    ctx.fillStyle = glass;
    ctx.fillRect(16, 92, w - 32, 198);

    // Shelves.
    ctx.fillStyle = 'rgba(226,203,166,0.2)';
    for (const shelfY of [151, 208, 264]) {
      ctx.fillRect(20, shelfY, w - 40, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(20, shelfY + 2, w - 40, 3);
      ctx.fillStyle = 'rgba(226,203,166,0.2)';
    }

    // Capsules — shape only, deliberately unrelated to the hidden offer.
    const capsuleRng = new RNG(0x77aa + machine.id * 13);
    for (let rowIndex = 0; rowIndex < 3; rowIndex++) {
      const baseY = 151 + rowIndex * 57;
      for (let i = 0; i < 4; i++) {
        const x = 38 + i * 48 + capsuleRng.float(-3, 3);
        const y = baseY - 34;
        const cw = 24;
        const ch = 32;
        ctx.fillStyle = 'rgba(241,226,196,0.78)';
        roundedRect(ctx, x, y, cw, ch * 0.52, 10);
        ctx.fill();
        ctx.fillStyle = CAPSULE_COLORS[(machine.id + rowIndex + i) % CAPSULE_COLORS.length];
        roundedRect(ctx, x, y + ch * 0.46, cw, ch * 0.54, 10);
        ctx.fill();
        ctx.strokeStyle = 'rgba(30,25,18,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + ch * 0.5);
        ctx.lineTo(x + cw - 2, y + ch * 0.5);
        ctx.stroke();
      }
    }

    // Glass reflection.
    ctx.fillStyle = 'rgba(220,243,239,0.07)';
    ctx.beginPath();
    ctx.moveTo(46, 92);
    ctx.lineTo(96, 92);
    ctx.lineTo(30, 290);
    ctx.lineTo(16, 290);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    ctx.beginPath();
    ctx.moveTo(150, 92);
    ctx.lineTo(172, 92);
    ctx.lineTo(112, 290);
    ctx.lineTo(96, 290);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(240,220,185,0.24)';
    ctx.lineWidth = 2;
    roundedRect(ctx, 16, 92, w - 32, 198, 10);
    ctx.stroke();

    // Request display.
    const def = machine.trade?.wantsDef;
    const itemColor = def?.color || palette.accent;
    ctx.fillStyle = '#081311';
    roundedRect(ctx, 16, 302, w - 32, 46, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,189,119,0.32)';
    ctx.lineWidth = 1;
    roundedRect(ctx, 16.5, 302.5, w - 33, 45, 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(34, 325, 5, 0, Math.PI * 2);
    ctx.fillStyle = itemColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f0b878';
    ctx.font = '600 20px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText(`收 ${def?.name || '未知小物'}`, 48, 326, 158);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(240,184,120,0.44)';
    ctx.font = '500 8px "Segoe UI", monospace';
    ctx.fillStyle = singleTrade ? 'rgba(240,184,120,0.9)' : 'rgba(240,184,120,0.44)';
    ctx.fillText('1 件', w - 26, 310);
    ctx.fillStyle = singleTrade ? 'rgba(240,184,120,0.95)' : 'rgba(240,184,120,0.34)';
    ctx.fillText(singleTrade ? '限 1 次' : '换 1 枚', w - 26, 338);

    // Dispensing slot.
    ctx.fillStyle = '#060b0a';
    roundedRect(ctx, 26, 358, w - 52, 48, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.5;
    roundedRect(ctx, 28, 360, w - 56, 44, 6);
    ctx.stroke();
    ctx.fillStyle = 'rgba(230,214,184,0.18)';
    ctx.fillRect(34, 366, w - 68, 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(246,234,212,0.32)';
    ctx.font = '500 10px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText('取 物 口', w / 2, 388);

    // Footer etched rule.
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(246,234,212,0.34)';
    ctx.font = '500 9px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillText(singleTrade ? '以物易物 · 不找零 · 本机限换一次' : '以物易物 · 不找零 · 不论价', w / 2, 430);
    ctx.strokeStyle = 'rgba(246,234,212,0.1)';
    ctx.beginPath();
    ctx.moveTo(58, 414);
    ctx.lineTo(w - 58, 414);
    ctx.stroke();

    // Screws keep the cabinet reading as a built object up close.
    for (const [sx, sy] of [[14, 14], [w - 14, 14], [14, h - 14], [w - 14, h - 14]]) {
      ctx.beginPath();
      ctx.arc(sx, sy, 2.1, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(220,204,174,0.26)';
      ctx.fill();
    }

    ctx.restore();
  }

  // ------------------------------------------------------------------ rounds

  beginRound(seed) {
    const rng = new RNG(((seed >>> 0) ^ 0x6d2b79f5) >>> 0);
    const typeIds = Object.keys(ITEM_TYPES).filter((typeId) => {
      const def = ITEM_TYPES[typeId];
      return def && !def.safeOnly && def.kind !== 'tool' && def.kind !== 'equip';
    });
    if (typeIds.length === 0) return;
    // Dealt from two shuffled decks: across the thirty machines most trinket
    // types appear once as a request and once as a possible capsule prize.
    // A machine keeps the same request and capsule type all round, but never
    // runs out — the player may feed it as many matching trinkets as they find.
    const wantsOrder = rng.shuffle([...typeIds]);
    const offersOrder = rng.shuffle([...typeIds]);

    this.machines.forEach((machine, index) => {
      const wantsTypeId = wantsOrder[index % wantsOrder.length];
      let offerTypeId = offersOrder[index % offersOrder.length];
      if (offerTypeId === wantsTypeId) {
        for (let step = 1; step < offersOrder.length; step++) {
          const candidate = offersOrder[(index + step) % offersOrder.length];
          if (candidate !== wantsTypeId) {
            offerTypeId = candidate;
            break;
          }
        }
      }
      const wantsDef = ITEM_TYPES[wantsTypeId];
      const offerDef = ITEM_TYPES[offerTypeId];
      const valueGap = vendingValueGap(wantsDef, offerDef);
      const singleTrade = valueGap > SINGLE_TRADE_VALUE_GAP;
      machine.traded = false;
      machine.talking = false;
      machine.received = null;
      machine.singleTrade = singleTrade;
      machine.trade = {
        isVending: true,
        singleTrade,
        valueGap,
        id: `vending-${machine.id}`,
        name: `自动售卖机 · ${String(machine.id + 1).padStart(2, '0')}`,
        role: singleTrade ? '街边以物易物机 · 本局限换一次' : '街边以物易物机 · 一件换一件',
        avatar: '售',
        wantsTypeId,
        wantsDef,
        offerTypeId,
        offerDef,
        speech: singleTrade
          ? [
            '咚——日光灯管在机器里轻轻震了一下，像是在清嗓子。',
            `面板亮起：本机只收「${wantsDef.name}」一件。`,
            '玻璃柜里码着一排封着蜡纸的胶囊，外壳上没有写里面是什么。',
            `取物口亮着，面板角落却标着“限 1 次”——索取与回礼的价值差超过 ${SINGLE_TRADE_VALUE_GAP}，机器只肯做这一笔买卖。换，还是不换？`,
          ]
          : [
            '咚——日光灯管在机器里轻轻震了一下，像是在清嗓子。',
            `面板亮起：本机只收「${wantsDef.name}」一件。`,
            '玻璃柜里码着一排封着蜡纸的胶囊，外壳上没有写里面是什么。',
            '取物口亮着，嗡鸣声慢慢沉下去。换多少次都行——换，还是不换？',
          ],
        waitLine: `面板闪了闪：「没有${wantsDef.name}，交易不成立。」`,
        offerLine: singleTrade
          ? `取物口里递出一枚封好的蜡纸胶囊。摇一摇，里面的分量说不准是纸、是铁，还是一小段晚风。这台机器索取与回礼的价值差超过 ${SINGLE_TRADE_VALUE_GAP}，本局只肯换这一次。`
          : '取物口里递出一枚封好的蜡纸胶囊。摇一摇，里面的分量说不准是纸、是铁，还是一小段晚风。机器不限交换次数，只要投得进它要的那一件。',
        thanks: singleTrade
          ? '胶囊“咔哒”一声落进取物口，纸壳上还带着机器呼出的热气。面板暗下一格：本机只换这一次，已经用完了。'
          : '胶囊“咔哒”一声落进取物口，纸壳上还带着机器呼出的热气。机器重新亮起，等着下一件。',
      };
      this._drawPanel(machine);
    });
    if (this.panelTexture) this.panelTexture.needsUpdate = true;
  }

  get offerTypeIds() {
    return this.machines.map((machine) => machine.trade?.offerTypeId).filter(Boolean);
  }

  get offerDefs() {
    return this.machines.map((machine) => machine.trade?.offerDef).filter(Boolean);
  }

  // Same aiming rules as the marked residents: inside the short radius, in
  // front of the view, and with the smallest off-centre offset winning.
  findTalkTarget(camera) {
    if (!camera || this.machines.length === 0) return null;
    this.cameraWorld = this.cameraWorld || new THREE.Vector3();
    this.forward = this.forward || new THREE.Vector3();
    camera.getWorldPosition(this.cameraWorld);
    camera.getWorldDirection(this.forward);
    let fx = this.forward.x;
    let fz = this.forward.z;
    const headingLength = Math.hypot(fx, fz);
    const hasHeading = headingLength > 1e-3;
    if (hasHeading) {
      fx /= headingLength;
      fz /= headingLength;
    }
    let best = null;
    let bestScore = Infinity;
    const rangeSq = INTERACT_RANGE * INTERACT_RANGE;
    for (const machine of this.machines) {
      if (!machine.trade || machine.traded || machine.talking) continue;
      const dx = machine.frontX - this.cameraWorld.x;
      const dz = machine.frontZ - this.cameraWorld.z;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq > rangeSq) continue;
      const distance = Math.sqrt(distanceSq);
      let offCentre = 0;
      if (hasHeading && distance > 1e-3) {
        const facing = (dx * fx + dz * fz) / distance;
        if (facing < MIN_FACING) continue;
        offCentre = 1 - Math.max(-1, Math.min(1, facing));
      }
      const score = offCentre * 4 + distance * 0.04;
      if (score < bestScore) {
        bestScore = score;
        best = machine;
      }
    }
    return best;
  }

  dispose() {
    for (const collider of this.colliders) {
      const index = this.city.colliders.indexOf(collider);
      if (index >= 0) this.city.colliders.splice(index, 1);
    }
    if (this.bodyMesh) {
      this.bodyMesh.geometry.dispose();
      this.bodyMaterial.dispose();
    }
    if (this.panelMesh) {
      this.panelMesh.geometry.dispose();
      this.panelMaterial.dispose();
      this.panelTexture.dispose();
    }
    this.scene.remove(this.group);
  }
}
