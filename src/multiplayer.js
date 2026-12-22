import * as THREE from 'three';
import { DEFAULT_DIFFICULTY, normalizeDifficulty } from './difficulty.js';

export const PARTNER_NAMES = ['玩家 1', '玩家 2'];
const SLOT_STYLES = [
  { coat: 0xe8a160, accent: 0xffd9ad, ring: '#e8a160' },
  { coat: 0x6fb7b0, accent: 0xc4f0ea, ring: '#79d8cc' },
];
const STORAGE_KEY = 'dusktown-mp-room';
// Covers the server's 30 s disconnect grace with a little margin to spare.
const RECONNECT_DELAYS_MS = [400, 800, 1200, 2000, 3000, 4000, 5000, 5000, 5000, 5000];
const LIVENESS_TIMEOUT_MS = 15000;
const LIVENESS_CHECK_MS = 3000;

export function playerName(slot) {
  return PARTNER_NAMES[slot === 1 ? 1 : 0];
}

export function normalizeRoomKey(raw) {
  return String(raw ?? '').trim().replace(/\s+/g, '').toUpperCase();
}

export function buildMpGameUrl(seed) {
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('seed', String(seed));
  url.searchParams.set('mp', '1');
  return url.toString();
}

export function saveStoredRoom(info) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(info));
  } catch { /* storage unavailable */ }
}

export function loadStoredRoom() {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.key !== 'string' || typeof parsed.token !== 'string') return null;
    if (parsed.slot !== 0 && parsed.slot !== 1) return null;
    return {
      key: parsed.key,
      seed: Number(parsed.seed) >>> 0,
      slot: parsed.slot,
      token: parsed.token,
    };
  } catch {
    return null;
  }
}

export function clearStoredRoom() {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch { /* ignore */ }
}

// Pick a second spawn point on the same pavement as city.spawn, clear of every
// collider and at least 1.5 m away from the host so the two never overlap.
export function isSpawnSpotClear(city, x, z) {
  const surface = city.surfaceInfoAt(x, z);
  if (!(surface.height > 0) || surface.type === 'road') return false;
  if (Math.abs(x) > 214 || Math.abs(z) > 214) return false;
  const pad = 0.62;
  for (const collider of city.colliders) {
    if (x > collider.minX - pad && x < collider.maxX + pad
      && z > collider.minZ - pad && z < collider.maxZ + pad) {
      return false;
    }
  }
  return true;
}

export function findSlotSpawn(city, slot) {
  const base = city.spawn;
  if (slot !== 1) return { x: base.x, z: base.z, yaw: base.yaw, pitch: base.pitch };
  const candidates = [];
  // Prefer standing beside the host along the avenue, then sample a ring.
  for (const [dx, dz] of [
    [0, -2.1], [0, 2.1], [0, -2.7], [0, 2.7],
    [-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6], [2.2, 0], [-2.2, 0],
  ]) {
    candidates.push([dx, dz]);
  }
  for (const radius of [1.9, 2.5, 3.1, 3.7]) {
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      candidates.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
    }
  }
  for (const [dx, dz] of candidates) {
    const x = base.x + dx;
    const z = base.z + dz;
    if (Math.hypot(x - base.x, z - base.z) < 1.5) continue;
    if (!isSpawnSpotClear(city, x, z)) continue;
    const dirX = base.x - x;
    const dirZ = base.z - z;
    const length = Math.hypot(dirX, dirZ) || 1;
    // Local forward is (-sin(yaw), -cos(yaw)); turn to face the host.
    const yaw = Math.atan2(-dirX / length, -dirZ / length);
    return { x, z, yaw, pitch: base.pitch };
  }
  return { x: base.x + 1.6, z: base.z, yaw: base.yaw + Math.PI, pitch: base.pitch };
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function makeNameSprite(name, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 72);
  roundRect(ctx, 16, 10, 224, 50, 25);
  ctx.fillStyle = 'rgba(12, 17, 14, 0.74)';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(48, 36, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f4ebd9';
  ctx.font = '600 28px "Microsoft YaHei", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 150, 38);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.3, 0.365, 1);
  sprite.position.y = 2.08;
  return sprite;
}

// A low-poly stand-in for the other player, dressed in the slot colour.
export class RemotePlayer {
  constructor({ scene, slot = 1, name = null }) {
    this.slot = slot;
    this.name = name || playerName(slot);
    this.style = SLOT_STYLES[slot === 1 ? 1 : 0];
    this.group = new THREE.Group();
    this.group.name = `remote-player-${slot}`;
    this.body = new THREE.Group();
    this.group.add(this.body);

    const coat = new THREE.MeshStandardMaterial({ color: this.style.coat, roughness: 0.72, metalness: 0.05 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x2c3640, roughness: 0.86 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xd9a47c, roughness: 0.72 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a2220, roughness: 0.62 });

    const legGeo = new THREE.BoxGeometry(0.17, 0.74, 0.2);
    legGeo.translate(0, -0.37, 0);
    this.legL = new THREE.Mesh(legGeo, pants);
    this.legL.position.set(-0.12, 0.78, 0);
    this.legR = new THREE.Mesh(legGeo, pants);
    this.legR.position.set(0.12, 0.78, 0);
    this.body.add(this.legL, this.legR);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.36, 5, 10), coat);
    torso.position.y = 1.14;
    this.body.add(torso);

    const armGeo = new THREE.BoxGeometry(0.13, 0.58, 0.15);
    armGeo.translate(0, -0.25, 0);
    this.armL = new THREE.Mesh(armGeo, coat);
    this.armL.position.set(-0.33, 1.4, 0);
    this.armR = new THREE.Mesh(armGeo, coat);
    this.armR.position.set(0.33, 1.4, 0);
    this.body.add(this.armL, this.armR);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 14, 12), skin);
    head.position.y = 1.64;
    head.scale.set(1, 1.05, 0.96);
    this.body.add(head);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.196, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      dark,
    );
    hair.position.set(0, 1.67, 0.015);
    this.body.add(hair);

    const satchel = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.34, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x3a2f27, roughness: 0.82 }),
    );
    satchel.position.set(0, 1.2, 0.28);
    this.body.add(satchel);

    // A small glowing visor at -Z marks the front of the figure.
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.055, 0.03),
      new THREE.MeshStandardMaterial({
        color: this.style.accent,
        emissive: this.style.coat,
        emissiveIntensity: 0.55,
        roughness: 0.4,
      }),
    );
    visor.position.set(0, 1.67, -0.176);
    this.body.add(visor);

    this.group.traverse((object) => {
      if (object.isMesh) {
        object.castShadow = true;
        object.receiveShadow = false;
      }
    });
    this.label = makeNameSprite(this.name, this.style.ring);
    this.group.add(this.label);

    this.target = { x: 0, y: 0.18, z: 0, yaw: 0, moving: false };
    this.hasTarget = false;
    this.yaw = 0;
    this.walkPhase = 0;
    this.walkAmount = 0;
    this.group.visible = false;
    scene?.add(this.group);
  }

  teleport(x, z, yaw = 0, y = null) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const groundY = Number.isFinite(y) ? y : 0.18;
    this.target = { x, y: groundY, z, yaw, moving: false };
    this.hasTarget = true;
    this.yaw = yaw;
    this.walkAmount = 0;
    this.group.position.set(x, groundY, z);
    this.group.rotation.y = yaw;
    this.group.visible = true;
  }

  setTarget(pos) {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return;
    if (!this.hasTarget) {
      this.teleport(pos.x, pos.z, pos.yaw || 0, pos.y ?? 0.18);
      this.target.moving = Boolean(pos.moving);
      return;
    }
    this.target = {
      x: pos.x,
      y: Number.isFinite(pos.y) ? pos.y : 0.18,
      z: pos.z,
      yaw: pos.yaw || 0,
      moving: Boolean(pos.moving),
    };
    this.group.visible = true;
  }

  update(dt, elapsed) {
    if (!this.hasTarget) return;
    const target = this.target;
    const alpha = 1 - Math.exp(-13 * dt);
    this.group.position.x += (target.x - this.group.position.x) * alpha;
    this.group.position.z += (target.z - this.group.position.z) * alpha;
    this.group.position.y += (target.y - this.group.position.y) * alpha;
    let deltaYaw = target.yaw - this.yaw;
    deltaYaw -= Math.PI * 2 * Math.floor((deltaYaw + Math.PI) / (Math.PI * 2));
    this.yaw += deltaYaw * (1 - Math.exp(-14 * dt));
    this.group.rotation.y = this.yaw;

    const move = target.moving ? 1 : 0;
    this.walkAmount += (move - this.walkAmount) * (1 - Math.exp(-10 * dt));
    if (this.walkAmount > 0.01) this.walkPhase += dt * 9.2;
    const swing = Math.sin(this.walkPhase) * 0.55 * this.walkAmount;
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    this.armL.rotation.x = -swing * 0.7;
    this.armR.rotation.x = swing * 0.7;
    this.body.position.y = Math.abs(Math.sin(this.walkPhase)) * 0.028 * this.walkAmount;
    this.label.position.y = 2.08 + Math.sin(elapsed * 1.8 + this.slot) * 0.015;
  }

  setVisible(visible) {
    this.group.visible = Boolean(visible) && this.hasTarget;
  }

  dispose() {
    this.group.parent?.remove(this.group);
    const material = this.label.material;
    material?.map?.dispose();
    material?.dispose();
    this.body.traverse((object) => {
      if (object.isMesh) object.geometry.dispose();
    });
  }
}

function wsUrl() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/__mp`;
}

export class MultiplayerClient {
  constructor() {
    this.ws = null;
    this.mode = 'idle'; // idle | lobby | game
    this.active = false;
    this.key = '';
    this.seed = 0;
    this.slot = 0;
    this.token = '';
    this.partnerConnected = false;
    this.phase = 'lobby';
    this.roundIndex = 0;
    this.difficulty = DEFAULT_DIFFICULTY;
    this.clockOffset = 0;
    this.timer = { endAt: 0, refundMs: 0, wishExtensionSec: 0, wishesUsed: 0 };
    this.partnerPos = { x: null, y: 0, z: null, yaw: 0, moving: false };
    this.localBagRev = 0;
    this.lastPosSentAt = 0;
    this.onMessage = null;
    this.onDisconnect = null;
    this.navigating = false;
    this.reconnectInfo = null;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.closedByUs = false;
    this.lastServerAt = 0;
    this.livenessTimer = null;
    this.outageNotified = false;
    this.reconnectGaveUp = false;
    this.lobbyError = false;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) this.checkLiveness();
      });
    }
  }

  startLiveness() {
    this.clearLiveness();
    this.lastServerAt = Date.now();
    this.livenessTimer = window.setInterval(() => this.checkLiveness(), LIVENESS_CHECK_MS);
  }

  clearLiveness() {
    if (this.livenessTimer) {
      window.clearInterval(this.livenessTimer);
      this.livenessTimer = null;
    }
  }

  checkLiveness() {
    const ws = this.ws;
    if (!ws) return;
    if (ws.readyState !== WebSocket.OPEN && ws.readyState !== WebSocket.CONNECTING) return;
    if (Date.now() - this.lastServerAt <= LIVENESS_TIMEOUT_MS) return;
    try { ws.close(); } catch { /* ignore */ }
  }

  get partnerSlot() {
    return 1 - this.slot;
  }

  setClock(serverNow) {
    if (Number.isFinite(serverNow)) this.clockOffset = serverNow - Date.now();
  }

  serverNow() {
    return Date.now() + this.clockOffset;
  }

  remainingSeconds() {
    if (!this.timer.endAt) return 0;
    return Math.max(0, (this.timer.endAt - this.serverNow()) / 1000);
  }

  totalSeconds() {
    return 600 + (this.timer.wishExtensionSec || 0) + (this.timer.refundMs || 0) / 1000;
  }

  applyTimer(msg) {
    if (Number.isFinite(msg.serverNow)) this.setClock(msg.serverNow);
    if (Number.isFinite(msg.endAt)) this.timer.endAt = msg.endAt;
    if (Number.isFinite(msg.refundMs)) this.timer.refundMs = msg.refundMs;
    if (Number.isFinite(msg.wishExtensionSec)) this.timer.wishExtensionSec = msg.wishExtensionSec;
    if (Number.isFinite(msg.wishesUsed)) this.timer.wishesUsed = msg.wishesUsed;
  }

  joinLobby(key, { onMessage, onDisconnect } = {}) {
    this.close();
    this.closedByUs = false;
    this.mode = 'lobby';
    this.active = false;
    this.key = key;
    this.navigating = false;
    this.onMessage = onMessage;
    this.onDisconnect = onDisconnect;
    this.reconnectAttempts = 0;
    this.outageNotified = false;
    this.reconnectGaveUp = false;
    this.lobbyError = false;
    const ws = new WebSocket(wsUrl());
    this.ws = ws;
    this.startLiveness();
    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this.lastServerAt = Date.now();
      ws.send(JSON.stringify({ t: 'join', key }));
    });
    ws.addEventListener('message', (event) => {
      if (this.ws !== ws) return;
      this.handleRaw(event.data);
    });
    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.clearLiveness();
      if (this.mode === 'lobby' && !this.navigating && !this.lobbyError) this.onDisconnect?.();
    });
    ws.addEventListener('error', () => { /* close follows */ });
  }

  rejoin(info, { onMessage } = {}) {
    this.close();
    this.closedByUs = false;
    this.mode = 'game';
    this.key = info.key;
    this.seed = info.seed;
    this.slot = info.slot;
    this.token = info.token;
    this.reconnectInfo = { ...info };
    this.reconnectAttempts = 0;
    this.outageNotified = false;
    this.reconnectGaveUp = false;
    this.onMessage = onMessage;
    this.openGameSocket();
  }

  openGameSocket() {
    this.clearReconnectTimer();
    const previous = this.ws;
    this.ws = null;
    if (previous) {
      try { previous.close(); } catch { /* ignore */ }
    }
    const ws = new WebSocket(wsUrl());
    this.ws = ws;
    this.startLiveness();
    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this.lastServerAt = Date.now();
      ws.send(JSON.stringify({
        t: 'rejoin', key: this.key, slot: this.slot, token: this.token,
      }));
    });
    ws.addEventListener('message', (event) => {
      if (this.ws !== ws) return;
      this.handleRaw(event.data);
    });
    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.clearLiveness();
      if (this.mode === 'game' && !this.closedByUs) {
        if (!this.outageNotified) {
          this.outageNotified = true;
          this.onMessage?.({ t: 'socketClosed' });
        }
        this.scheduleReconnect();
      }
    });
    ws.addEventListener('error', () => { /* close follows */ });
  }

  scheduleReconnect() {
    if (this.reconnectTimer || !this.reconnectInfo || this.reconnectGaveUp) return;
    const delay = RECONNECT_DELAYS_MS[this.reconnectAttempts];
    if (delay == null) {
      this.reconnectGaveUp = true;
      this.onMessage?.({ t: 'socketGaveUp' });
      return;
    }
    this.reconnectAttempts += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.mode === 'game' && !this.closedByUs) this.openGameSocket();
    }, delay);
  }

  clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  close() {
    this.closedByUs = true;
    this.clearReconnectTimer();
    this.clearLiveness();
    const previous = this.ws;
    this.ws = null;
    if (previous) {
      try { previous.close(); } catch { /* ignore */ }
    }
    this.active = false;
    this.mode = 'idle';
  }

  send(t, payload = {}) {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify({ t, ...payload }));
      return true;
    } catch {
      return false;
    }
  }

  sendBag({ items, capacity, maxScore, total }) {
    if (!this.active || this.mode !== 'game') return;
    this.localBagRev += 1;
    this.send('bag', {
      rev: this.localBagRev,
      items: items.map((item) => ({ typeId: item.typeId, value: item.value })),
      capacity,
      maxScore,
      total,
    });
  }

  sendPos(player) {
    if (!this.active || !player) return;
    const now = performance.now();
    if (now - this.lastPosSentAt < 65) return;
    this.lastPosSentAt = now;
    this.send('pos', {
      x: player.pos.x,
      y: player.pos.y,
      z: player.pos.z,
      yaw: player.yaw,
      moving: player.speed > 0.35,
    });
  }

  resetRoundState() {
    this.timer = { endAt: 0, refundMs: 0, wishExtensionSec: 0, wishesUsed: 0 };
    this.partnerPos = { x: null, y: 0, z: null, yaw: 0, moving: false };
    this.localBagRev = 0;
    this.lastPosSentAt = 0;
  }

  handleRaw(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg.t !== 'string') return;
    this.lastServerAt = Date.now();
    switch (msg.t) {
      case 'ready':
        this.reconnectAttempts = 0;
        this.outageNotified = false;
        this.reconnectGaveUp = false;
        this.active = true;
        this.phase = msg.phase;
        this.slot = msg.slot;
        this.key = msg.key;
        this.seed = msg.seed;
        this.partnerConnected = Boolean(msg.partnerConnected);
        this.roundIndex = msg.roundIndex || 0;
        if (msg.difficulty) this.difficulty = normalizeDifficulty(msg.difficulty);
        break;
      case 'start':
      case 'cityNew':
        this.navigating = true;
        break;
      case 'roundStart':
        this.phase = 'playing';
        this.roundIndex = msg.roundIndex || 0;
        this.difficulty = normalizeDifficulty(msg.difficulty);
        this.partnerConnected = true;
        this.timer = {
          endAt: msg.endAt,
          refundMs: msg.refundMs || 0,
          wishExtensionSec: msg.wishExtensionSec || 0,
          wishesUsed: msg.wishesUsed || 0,
        };
        this.setClock(msg.serverNow);
        break;
      case 'pos':
        this.partnerPos = {
          x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw, moving: Boolean(msg.moving),
        };
        break;
      case 'wishResult':
      case 'timerSync':
        this.applyTimer(msg);
        break;
      case 'roundEnd':
        this.phase = 'ended';
        this.setClock(msg.serverNow);
        this.partnerConnected = msg.abandonedSlot == null;
        if (msg.difficulty) this.difficulty = normalizeDifficulty(msg.difficulty);
        break;
      case 'rematchStaging':
        this.phase = 'rematch';
        if (msg.difficulty) this.difficulty = normalizeDifficulty(msg.difficulty);
        break;
      case 'difficultyState':
        this.difficulty = normalizeDifficulty(msg.difficulty);
        break;
      case 'partnerLeft':
        this.partnerConnected = false;
        break;
      case 'partnerBack':
        this.partnerConnected = true;
        break;
      case 'error':
        if (this.mode === 'lobby') this.lobbyError = true;
        if (msg.code === 'expired') {
          this.closedByUs = true;
          this.reconnectInfo = null;
          this.active = false;
          clearStoredRoom();
        }
        break;
      default:
        break;
    }
    this.onMessage?.(msg);
  }
}
