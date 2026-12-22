import { CITY } from './config.js';

const BOUND = CITY.BLOCK_COUNT * CITY.BLOCK_PITCH;
const WORLD_SIZE = BOUND * 2;
const HALF_SPAN = CITY.BLOCK_SPAN / 2;
const PARK_LAWN = 24.2;
const BASE_SIZE = 1400;
const COMPASS_NAMES = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function compassName(heading) {
  const index = ((Math.round(heading / 45) % 8) + 8) % 8;
  return COMPASS_NAMES[index];
}

// Full-city atlas overlay. The static layout (roads, blocks, buildings, park
// and fountain) is painted once at a fixed high resolution; markers for the
// player, co-op partner and unopened safes are layered on every redraw.
export class BigMap {
  constructor({ city, player, treasure = null }) {
    this.city = city;
    this.player = player;
    this.treasure = treasure;
    this.canvas = document.getElementById('bigMapCanvas');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.placeEl = document.getElementById('bigMapPlace');
    this.metaEl = document.getElementById('bigMapMeta');
    this.partnerLegend = document.getElementById('bigMapPartnerLegend');
    this.scanLegend = document.getElementById('bigMapScanLegend');
    this.base = this._renderBase();
  }

  _scanTargets() {
    const targets = [];
    if (!this.treasure) return targets;
    for (const list of [this.treasure.items, this.treasure.droppedItems]) {
      for (const item of list || []) {
        if (item.collected || item.locked) continue;
        const kind = item.toolId || item.typeId;
        if (kind === 'secretKey' || kind === 'crowbar') targets.push(item);
      }
    }
    return targets;
  }

  _renderBase() {
    const size = BASE_SIZE;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const scale = size / WORLD_SIZE;
    const wx = (x) => (x + BOUND) * scale;
    const wz = (z) => (z + BOUND) * scale;
    const blockSpan = CITY.BLOCK_SPAN * scale;
    const hairline = Math.max(1, size / 1400);

    const asphalt = ctx.createLinearGradient(0, 0, size, size);
    asphalt.addColorStop(0, '#1c2421');
    asphalt.addColorStop(0.55, '#18201d');
    asphalt.addColorStop(1, '#131917');
    ctx.fillStyle = asphalt;
    ctx.fillRect(0, 0, size, size);

    // Dashed centre lines along every street between the blocks.
    ctx.save();
    ctx.strokeStyle = 'rgba(232, 220, 194, 0.1)';
    ctx.lineWidth = Math.max(1.2, size / 1050);
    ctx.setLineDash([size * 0.008, size * 0.011]);
    for (let k = -CITY.BLOCK_COUNT + 1; k < CITY.BLOCK_COUNT; k++) {
      const p = wx(k * CITY.BLOCK_PITCH);
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
    ctx.restore();

    for (const block of this.city.mapBlocks) {
      const x = wx(block.cx - HALF_SPAN);
      const z = wz(block.cz - HALF_SPAN);
      const s = blockSpan;
      const radius = size * 0.0035;

      // Sidewalk slab.
      ctx.fillStyle = block.park ? '#394134' : '#343b34';
      drawRoundedRect(ctx, x, z, s, s, radius);
      ctx.fill();
      ctx.strokeStyle = 'rgba(241, 232, 215, 0.09)';
      ctx.lineWidth = hairline;
      ctx.stroke();

      if (block.park) {
        const inset = ((CITY.BLOCK_SPAN - PARK_LAWN) / 2) * scale;
        ctx.fillStyle = '#4a5f37';
        drawRoundedRect(ctx, x + inset, z + inset, s - inset * 2, s - inset * 2, radius);
        ctx.fill();
        ctx.strokeStyle = 'rgba(216, 226, 188, 0.14)';
        ctx.stroke();

        // Loose ring of tree crowns around the lawn.
        const cx = x + s / 2;
        const cz = z + s / 2;
        for (let i = 0; i < 11; i++) {
          const angle = (i / 11) * Math.PI * 2 + 0.3;
          const ring = 9.4 * scale;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(angle) * ring, cz + Math.sin(angle) * ring, 0.95 * scale, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(26, 42, 22, 0.72)';
          ctx.fill();
        }

        // Fountain basin.
        const fx = wx(block.cx);
        const fz = wz(block.cz);
        const fr = 4.35 * scale;
        ctx.beginPath();
        ctx.arc(fx, fz, fr, 0, Math.PI * 2);
        ctx.fillStyle = '#6f978f';
        ctx.fill();
        ctx.lineWidth = Math.max(1.6, size / 700);
        ctx.strokeStyle = 'rgba(228, 216, 192, 0.78)';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(fx, fz, 1.45 * scale, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(228, 238, 234, 0.8)';
        ctx.fill();
      } else {
        for (const building of block.buildings) {
          const bx = wx(building.minX);
          const bz = wz(building.minZ);
          const bw = (building.maxX - building.minX) * scale;
          const bd = (building.maxZ - building.minZ) * scale;
          const shade = Math.max(0.25, Math.min(0.58, 0.6 - building.height / 380));
          const lift = 0.7 + shade * 0.55;
          const r = Math.round(126 * lift + shade * 16);
          const g = Math.round(112 * lift + shade * 14);
          const b = Math.round(92 * lift + shade * 12);

          ctx.fillStyle = 'rgba(6, 10, 8, 0.36)';
          drawRoundedRect(ctx, bx + size * 0.0022, bz + size * 0.0022, bw, bd, radius * 0.75);
          ctx.fill();

          ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
          drawRoundedRect(ctx, bx, bz, bw, bd, radius * 0.75);
          ctx.fill();
          ctx.strokeStyle = 'rgba(18, 24, 20, 0.5)';
          ctx.lineWidth = hairline;
          ctx.stroke();
        }
      }
    }

    // Soft edge falloff keeps attention inside the city and finishes the frame.
    const vignette = ctx.createRadialGradient(size / 2, size / 2, size * 0.32, size / 2, size / 2, size * 0.74);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(1, 'rgba(4, 8, 7, 0.44)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, size, size);
    return canvas;
  }

  _drawStreetLabels(ctx, w, h) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(241, 232, 215, 0.34)';
    ctx.font = '600 10px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';

    ctx.save();
    ctx.translate(w / 2, h * 0.135);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('中央大道', 0, 0);
    ctx.restore();

    ctx.fillText('晚风大道', w * 0.85, h / 2);

    const park = this.city.mapBlocks.find((block) => block.park);
    if (park) {
      const bx = ((park.cx - HALF_SPAN + BOUND) / WORLD_SIZE) * w;
      const bz = ((park.cz - HALF_SPAN + BOUND) / WORLD_SIZE) * h;
      ctx.textAlign = 'left';
      ctx.font = '600 9px "Iowan Old Style", "Palatino Linotype", "Songti SC", "STSong", "SimSun", Georgia, serif';
      ctx.fillStyle = 'rgba(240, 236, 208, 0.86)';
      ctx.shadowColor = 'rgba(6, 12, 9, 0.9)';
      ctx.shadowBlur = 3;
      ctx.fillText('槐树公园', bx + 6, bz + 8);
    }
    ctx.restore();
  }

  _drawTag(ctx, x, y, text, style, w, h, offset = 28) {
    ctx.save();
    ctx.font = '600 11px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
    const tw = ctx.measureText(text).width + 14;
    const th = 18;
    const tx = Math.max(4, Math.min(w - tw - 4, x - tw / 2));
    let ty = y - offset - th;
    if (ty < 4) ty = y + offset;
    ty = Math.max(4, Math.min(h - th - 4, ty));
    drawRoundedRect(ctx, tx, ty, tw, th, 9);
    ctx.fillStyle = style.bg;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = style.border;
    ctx.stroke();
    ctx.fillStyle = style.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, tx + tw / 2, ty + th / 2 + 0.5);
    ctx.restore();
  }

  draw({ partnerPos = null, now = performance.now(), scanActive = false } = {}) {
    if (!this.ctx || !this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const cssW = rect.width;
    const cssH = rect.height;
    if (cssW < 2 || cssH < 2) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.max(1, Math.round(cssW * dpr));
    const bh = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.drawImage(this.base, 0, 0, cssW, cssH);

    const mx = (x) => ((x + BOUND) / WORLD_SIZE) * cssW;
    const my = (z) => ((z + BOUND) / WORLD_SIZE) * cssH;
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.005);

    this._drawStreetLabels(ctx, cssW, cssH);

    // Unopened safes share the minimap's amber diamond language.
    if (this.treasure?.safes?.length) {
      for (const safe of this.treasure.safes) {
        if (safe.opened) continue;
        const sx = mx(safe.x);
        const sy = my(safe.z);
        const r = safe.unlocking ? 5 + pulse * 1.4 : 4.2;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = safe.unlocking
          ? `rgba(255, 214, 154, ${0.78 + pulse * 0.22})`
          : 'rgba(232, 176, 94, 0.92)';
        ctx.fillRect(-r, -r, r * 2, r * 2);
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = 'rgba(28, 20, 12, 0.9)';
        ctx.strokeRect(-r, -r, r * 2, r * 2);
        ctx.restore();
      }
    }

    // Handheld scanner: while active, mark every uncollected crowbar (coral
    // square) and secret key (gold ring) across the whole city. These sit
    // above the safe diamonds so they stay readable in dense districts.
    if (scanActive) {
      for (const item of this._scanTargets()) {
        const tx = mx(item.x);
        const ty = my(item.z);
        const kind = item.toolId || item.typeId;
        if (kind === 'secretKey') {
          ctx.save();
          ctx.fillStyle = `rgba(255, 209, 102, ${0.16 + pulse * 0.12})`;
          ctx.beginPath();
          ctx.arc(tx, ty, 10 + pulse * 2.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffd166';
          ctx.beginPath();
          ctx.arc(tx, ty, 4.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = 'rgba(34, 24, 8, 0.94)';
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.save();
          ctx.fillStyle = `rgba(255, 138, 92, ${0.16 + pulse * 0.12})`;
          ctx.beginPath();
          ctx.arc(tx, ty, 9.4 + pulse * 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ff8a5c';
          ctx.fillRect(tx - 4, ty - 4, 8, 8);
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = 'rgba(34, 14, 8, 0.94)';
          ctx.strokeRect(tx - 4, ty - 4, 8, 8);
          ctx.restore();
        }
      }
    }
    if (this.scanLegend) this.scanLegend.hidden = !scanActive;

    // Co-op teammate: teal dot and tag, matching the minimap colour.
    if (partnerPos) {
      const tx = mx(partnerPos.x);
      const ty = my(partnerPos.z);
      ctx.save();
      ctx.beginPath();
      ctx.arc(tx, ty, 12, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(121, 216, 204, 0.22)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(tx, ty, 5.4, 0, Math.PI * 2);
      ctx.fillStyle = '#79d8cc';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = 'rgba(12, 26, 24, 0.9)';
      ctx.stroke();
      ctx.restore();
      this._drawTag(ctx, tx, ty, '队友', {
        bg: 'rgba(11, 24, 22, 0.9)',
        color: '#a9ece3',
        border: 'rgba(121, 216, 204, 0.7)',
      }, cssW, cssH, 22);
    }
    if (this.partnerLegend) this.partnerLegend.hidden = !partnerPos;

    const p = this.player.pos;
    const px = mx(p.x);
    const py = my(p.z);

    // Player marker: pulsing amber halo, heading arrow and name tag.
    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, 19 + pulse * 7, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(240, 161, 95, ${0.1 + pulse * 0.1})`;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, 15.5, 0, Math.PI * 2);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(240, 161, 95, 0.58)';
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((this.player.heading * Math.PI) / 180);
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(8.5, 9);
    ctx.lineTo(0, 5.2);
    ctx.lineTo(-8.5, 9);
    ctx.closePath();
    ctx.shadowColor = 'rgba(240, 161, 95, 0.7)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#ffb066';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = 'rgba(26, 16, 9, 0.92)';
    ctx.stroke();
    ctx.restore();

    this._drawTag(ctx, px, py, '你', {
      bg: 'rgba(17, 23, 20, 0.9)',
      color: '#ffd0a0',
      border: 'rgba(240, 161, 95, 0.75)',
    }, cssW, cssH, 29);

    if (this.placeEl) {
      const place = this.city.nearestPlace(p.x, p.z);
      this.placeEl.textContent = place.primary === place.secondary
        ? place.primary
        : `${place.primary} · ${place.secondary}`;
    }
    if (this.metaEl) {
      const heading = ((this.player.heading % 360) + 360) % 360;
      const degree = String(Math.round(heading) % 360).padStart(3, '0');
      this.metaEl.textContent = `晚风城区 · ${CITY.BLOCK_COUNT * 2} × ${CITY.BLOCK_COUNT * 2} 街区 · 面朝${compassName(heading)} ${degree}°`;
    }
  }
}
