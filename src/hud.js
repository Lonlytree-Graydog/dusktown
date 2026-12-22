import { CITY } from './config.js';

const BOUND = CITY.BLOCK_COUNT * CITY.BLOCK_PITCH;
const WORLD_SIZE = BOUND * 2;

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export class HUD {
  constructor({ city, player, treasure = null }) {
    this.city = city;
    this.player = player;
    this.treasure = treasure;
    this.revealTreasure = false;
    this.scanActive = false;
    this.partnerPos = null;
    this.hud = document.getElementById('hud');
    this.compass = document.getElementById('compassCanvas');
    this.minimap = document.getElementById('minimapCanvas');
    this.placePrimary = document.getElementById('placePrimary');
    this.placeSecondary = document.getElementById('placeSecondary');
    this.motionState = document.getElementById('motionState');
    this.headingLabel = document.getElementById('headingLabel');
    this.clock = document.getElementById('hudClock');
    this.compassCtx = this.compass.getContext('2d');
    this.minimapCtx = this.minimap.getContext('2d');
    this.lastMapUpdate = 0;
    this.lastPlaceUpdate = 0;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this._sizeCanvases();
    this.mapCanvas = this._renderMap();
    this._lastPlace = '';
  }

  _sizeCanvases() {
    const cw = 320;
    const ch = 38;
    this.compass.width = cw * this.dpr;
    this.compass.height = ch * this.dpr;
    this.compass.style.width = `${cw}px`;
    this.compass.style.height = `${ch}px`;
    const mw = 166;
    this.minimap.width = mw * this.dpr;
    this.minimap.height = mw * this.dpr;
    this.minimap.style.width = `${mw}px`;
    this.minimap.style.height = `${mw}px`;
    this.mapSize = 1100;
  }

  _renderMap() {
    const size = this.mapSize;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const scale = size / WORLD_SIZE;
    const wx = (x) => (x + BOUND) * scale;
    const wz = (z) => (z + BOUND) * scale;

    ctx.fillStyle = '#222726';
    ctx.fillRect(0, 0, size, size);
    // Faint grid outside the playable blocks.
    ctx.strokeStyle = 'rgba(220,205,176,0.02)';
    ctx.lineWidth = 1;
    for (let i = -5; i <= 5; i++) {
      const p = wx(i * CITY.BLOCK_PITCH);
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, wz(i * CITY.BLOCK_PITCH));
      ctx.lineTo(size, wz(i * CITY.BLOCK_PITCH));
      ctx.stroke();
    }

    for (const block of this.city.mapBlocks) {
      const x = wx(block.cx - CITY.BLOCK_SPAN / 2);
      const z = wz(block.cz - CITY.BLOCK_SPAN / 2);
      const s = CITY.BLOCK_SPAN * scale;
      ctx.fillStyle = block.park ? '#465b3a' : '#56544a';
      ctx.fillRect(x, z, s, s);
      if (block.park) {
        // The park is a continuous lawn with only a sidewalk border, so the
        // minimap no longer draws the old cross-shaped internal footpaths.
        ctx.fillStyle = '#5b584e';
        ctx.fillRect(x, z, s, s);
        const inset = 3.4 * scale;
        ctx.fillStyle = '#50663c';
        ctx.fillRect(x + inset, z + inset, s - inset * 2, s - inset * 2);
        ctx.strokeStyle = 'rgba(218, 207, 183, 0.16)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + inset, z + inset, s - inset * 2, s - inset * 2);
        ctx.fillStyle = '#7c9d95';
        ctx.beginPath();
        ctx.arc(x + s / 2, z + s / 2, 3.2 * scale, 0, Math.PI * 2);
        ctx.fill();
      } else {
        for (const building of block.buildings) {
          const bx = wx(building.minX);
          const bz = wz(building.minZ);
          const bw = (building.maxX - building.minX) * scale;
          const bd = (building.maxZ - building.minZ) * scale;
          const shade = Math.max(0.25, Math.min(0.58, 0.6 - building.height / 380));
          ctx.fillStyle = `rgba(${Math.round(158 + shade * 35)}, ${Math.round(147 + shade * 35)}, ${Math.round(127 + shade * 35)}, 0.88)`;
          drawRoundedRect(ctx, bx, bz, bw, bd, 1.5);
          ctx.fill();
        }
      }
    }

    const vignette = ctx.createRadialGradient(size / 2, size / 2, size * 0.2, size / 2, size / 2, size * 0.72);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(7,10,10,0.55)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, size, size);
    return canvas;
  }

  drawCompass() {
    const ctx = this.compassCtx;
    const dpr = this.dpr;
    const w = 320;
    const h = 38;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const heading = this.player.heading;
    const centerX = w / 2;
    const pxPerDeg = 2.45;
    const normalized = (deg) => ((deg % 360) + 360) % 360;
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const rounded = Math.round(heading / 5) * 5;
    for (let delta = -62; delta <= 62; delta += 5) {
      const deg = normalized(rounded + delta);
      const relative = ((deg - heading + 540) % 360) - 180;
      const x = centerX + relative * pxPerDeg;
      if (x < 8 || x > w - 8) continue;
      const major = deg % 45 === 0;
      const fade = 1 - Math.min(1, Math.abs(x - centerX) / (w * 0.5));
      ctx.fillStyle = `rgba(244,235,217,${0.42 + fade * 0.55})`;
      ctx.fillRect(x - (major ? 0.8 : 0.45), 7, major ? 1.6 : 0.9, major ? 8 : 4);
      if (major) {
        ctx.fillStyle = `rgba(244,235,217,${0.74 + fade * 0.26})`;
        ctx.font = '650 11.5px "Segoe UI", "Microsoft YaHei", sans-serif';
        ctx.fillText(names[deg] || '', x, 25);
      }
    }
    // Centre caret.
    ctx.fillStyle = '#e8a160';
    ctx.beginPath();
    ctx.moveTo(centerX - 4, 36);
    ctx.lineTo(centerX + 4, 36);
    ctx.lineTo(centerX, 31);
    ctx.closePath();
    ctx.fill();
  }

  setTreasureReveal(active) {
    const next = Boolean(active);
    if (this.revealTreasure === next) return;
    this.revealTreasure = next;
    this.lastMapUpdate = -Infinity;
  }

  setScanActive(active) {
    const next = Boolean(active);
    if (this.scanActive === next) return;
    this.scanActive = next;
    this.lastMapUpdate = -Infinity;
  }

  // Ground tools the handheld scanner tracks: every crowbar and secret key
  // still lying in the world (locked container loot is excluded).
  getScanTargets() {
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

  drawMinimap() {
    const ctx = this.minimapCtx;
    const dpr = this.dpr;
    const cssSize = 166;
    const size = cssSize * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssSize, cssSize);
    const p = this.player.pos;
    const viewRadius = 92;
    const mapScale = this.mapSize / WORLD_SIZE;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cssSize / 2, cssSize / 2, cssSize / 2 - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#1c2221';
    ctx.fillRect(0, 0, cssSize, cssSize);
    const sx = (p.x - viewRadius + BOUND) * mapScale;
    const sy = (p.z - viewRadius + BOUND) * mapScale;
    const sw = (viewRadius * 2) * mapScale;
    const sh = (viewRadius * 2) * mapScale;
    ctx.drawImage(this.mapCanvas, sx, sy, sw, sh, 0, 0, cssSize, cssSize);
    const shade = ctx.createRadialGradient(cssSize / 2, cssSize / 2, cssSize * 0.2, cssSize / 2, cssSize / 2, cssSize / 2);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(7,9,9,0.7)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, cssSize, cssSize);
    ctx.restore();

    const cx = cssSize / 2;
    const cy = cssSize / 2;
    const dotScale = cssSize / (viewRadius * 2);
    const revealRadius = viewRadius - 8;

    // Safes are the main reason to look down alleys, so their rough positions
    // stay on the minimap. Opened boxes are removed; a box being cracked pulses.
    if (this.treasure?.safes?.length) {
      const pulse = 0.5 + Math.sin(performance.now() * 0.006) * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, cssSize / 2 - 3, 0, Math.PI * 2);
      ctx.clip();
      for (const safe of this.treasure.safes) {
        if (safe.opened) continue;
        const dx = safe.x - p.x;
        const dz = safe.z - p.z;
        if (dx * dx + dz * dz > revealRadius * revealRadius) continue;
        const x = cx + dx * dotScale;
        const y = cy + dz * dotScale;
        const size = safe.unlocking ? 2.8 + pulse * 1.1 : 2.4;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = safe.unlocking
          ? `rgba(255,214,154,${0.74 + pulse * 0.26})`
          : 'rgba(232,176,94,0.92)';
        ctx.fillRect(-size, -size, size * 2, size * 2);
        ctx.lineWidth = 0.9;
        ctx.strokeStyle = 'rgba(28,20,12,0.9)';
        ctx.strokeRect(-size, -size, size * 2, size * 2);
        ctx.restore();
      }
      ctx.restore();
    }

    // The last thirty seconds are a hunt: reveal nearby uncollected trinkets
    // as red dots on the minimap. Coordinates share the north-up map crop.
    if (this.revealTreasure && this.treasure) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, cssSize / 2 - 3, 0, Math.PI * 2);
      ctx.clip();
      for (const item of this.treasure.items) {
        if (item.collected || item.locked) continue;
        const dx = item.x - p.x;
        const dz = item.z - p.z;
        if (dx * dx + dz * dz > revealRadius * revealRadius) continue;
        const x = cx + dx * dotScale;
        const y = cy + dz * dotScale;
        ctx.fillStyle = 'rgba(255,82,63,0.26)';
        ctx.beginPath();
        ctx.arc(x, y, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff5948';
        ctx.beginPath();
        ctx.arc(x, y, 2.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = 'rgba(25,12,10,0.88)';
        ctx.stroke();
      }
      ctx.restore();
    }

    // Handheld scanner: the minimap keeps its usual local crop, and marks the
    // scanned crowbars (coral squares) and secret keys (gold circles) that
    // fall inside the visible area. Targets outside it are only on the big map.
    if (this.scanActive && this.treasure) {
      const pulse = 0.5 + Math.sin(performance.now() * 0.008) * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, cssSize / 2 - 3, 0, Math.PI * 2);
      ctx.clip();
      for (const item of this.getScanTargets()) {
        const dx = item.x - p.x;
        const dz = item.z - p.z;
        if (dx * dx + dz * dz > revealRadius * revealRadius) continue;
        const x = cx + dx * dotScale;
        const y = cy + dz * dotScale;
        const kind = item.toolId || item.typeId;
        if (kind === 'secretKey') {
          ctx.fillStyle = `rgba(255, 209, 102, ${0.22 + pulse * 0.14})`;
          ctx.beginPath();
          ctx.arc(x, y, 5.2 + pulse * 0.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffd166';
          ctx.beginPath();
          ctx.arc(x, y, 2.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 0.8;
          ctx.strokeStyle = 'rgba(34, 24, 8, 0.92)';
          ctx.stroke();
        } else {
          ctx.fillStyle = `rgba(255, 138, 92, ${0.22 + pulse * 0.14})`;
          ctx.beginPath();
          ctx.arc(x, y, 4.9 + pulse * 0.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ff8a5c';
          ctx.fillRect(x - 2.4, y - 2.4, 4.8, 4.8);
          ctx.lineWidth = 0.8;
          ctx.strokeStyle = 'rgba(34, 14, 8, 0.92)';
          ctx.strokeRect(x - 2.4, y - 2.4, 4.8, 4.8);
        }
      }
      ctx.restore();
    }

    // Co-op teammate marker: teal, so it never reads as loot or a safe. Inside
    // the map it is a dot; once the teammate leaves the visible radius, a teal
    // arrow sits on the rim pointing the way instead of vanishing.
    if (this.partnerPos) {
      const dx = this.partnerPos.x - p.x;
      const dz = this.partnerPos.z - p.z;
      const x = cx + dx * dotScale;
      const y = cy + dz * dotScale;
      const rimRadius = cssSize / 2 - 3;
      if (Math.hypot(x - cx, y - cy) <= rimRadius) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, rimRadius, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = 'rgba(121, 216, 204, 0.24)';
        ctx.beginPath();
        ctx.arc(x, y, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#79d8cc';
        ctx.beginPath();
        ctx.arc(x, y, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = 'rgba(12, 26, 24, 0.9)';
        ctx.stroke();
        ctx.restore();
      } else {
        const angle = Math.atan2(y - cy, x - cx);
        const edgeX = cx + Math.cos(angle) * (rimRadius - 7.5);
        const edgeY = cy + Math.sin(angle) * (rimRadius - 7.5);
        ctx.save();
        ctx.translate(edgeX, edgeY);
        ctx.rotate(angle + Math.PI / 2);
        ctx.fillStyle = 'rgba(121, 216, 204, 0.24)';
        ctx.beginPath();
        ctx.arc(0, 0.5, 7.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#79d8cc';
        ctx.shadowColor = 'rgba(121, 216, 204, 0.65)';
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.moveTo(0, -7.6);
        ctx.lineTo(4.8, 4.4);
        ctx.lineTo(0, 2.2);
        ctx.lineTo(-4.8, 4.4);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(12, 26, 24, 0.9)';
        ctx.stroke();
        ctx.restore();
      }
    }

    // Player heading marker (north-up map, rotate the arrow with the view).
    ctx.save();
    ctx.translate(cssSize / 2, cssSize / 2);
    ctx.rotate((this.player.heading * Math.PI) / 180);
    ctx.fillStyle = '#f0a15f';
    ctx.shadowColor = 'rgba(240,161,95,0.55)';
    ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(5.3, 5.5);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.3, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Crosshair ticks on the map's rim.
    ctx.strokeStyle = 'rgba(241,232,213,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cssSize / 2, cssSize / 2, cssSize / 2 - 2.5, 0, Math.PI * 2);
    ctx.stroke();

    this.headingLabel.textContent = `${this._compassName(this.player.heading)} · ${String(Math.round(this.player.heading)).padStart(3, '0')}°`;
  }

  _compassName(heading) {
    const names = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
    return names[Math.round(heading / 45) % 8];
  }

  update(dt, elapsed) {
    this.drawCompass();
    if (elapsed - this.lastMapUpdate > 0.062) {
      this.lastMapUpdate = elapsed;
      this.drawMinimap();
    }
    if (elapsed - this.lastPlaceUpdate > 0.2) {
      this.lastPlaceUpdate = elapsed;
      const place = this.city.nearestPlace(this.player.pos.x, this.player.pos.z);
      if (place.primary !== this._lastPlace || place.secondary !== this._lastSecondary) {
        this._lastPlace = place.primary;
        this._lastSecondary = place.secondary;
        this.placePrimary.textContent = place.primary;
        this.placeSecondary.textContent = place.secondary;
      }
      const state = this.player.state;
      const stateName = state === 'air' ? '半空中' : state === 'run' ? '疾行' : state === 'walk' ? '散步' : '驻足';
      this.motionState.textContent = stateName;
    }
    if (this.clock) {
      const seconds = (17 * 3600 + 46 * 60 + Math.floor(elapsed * 0.6)) % 86400;
      const hh = String(Math.floor(seconds / 3600)).padStart(2, '0');
      const mm = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
      this.clock.textContent = `${hh}:${mm}`;
    }
  }

  show() {
    this.hud.classList.add('is-visible');
    this.hud.setAttribute('aria-hidden', 'false');
  }

  hide() {
    this.hud.classList.remove('is-visible');
    this.hud.setAttribute('aria-hidden', 'true');
  }
}
