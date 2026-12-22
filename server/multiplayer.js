// Co-op room server for 晚风小城 · DUSKTOWN.
// Two players on the same LAN join with the same key; the server owns the
// shared city seed, round seed, countdown, shared world events and trades.
import { randomBytes, randomInt } from 'node:crypto';
import os from 'node:os';
import { attachWebSocketServer } from './ws-lite.js';
import { DIFFICULTIES, DEFAULT_DIFFICULTY, normalizeDifficulty } from '../src/difficulty.js';

const ROUND_MS = 600000;
const WISH_LIMIT = 2;
const WISH_MAX_EXTENSION = 120;
// Two-player rooms grant half the solo wish time, so the shared cap is halved too.
const WISH_COOP_SECONDS_SCALE = 0.5;
const WISH_COOP_MAX_EXTENSION = Math.floor(WISH_MAX_EXTENSION * WISH_COOP_SECONDS_SCALE);
const DISCONNECT_GRACE_MS = 30000;
const ROOM_IDLE_MS = 60000;
// Keep finished rooms around much longer: players often put the phone down
// on the results screen, both sockets drop, and returning a minute later
// should restore the results instead of kicking both clients to the intro.
const ROOM_IDLE_ENDED_MS = 5 * 60 * 1000;
const TICK_MS = 200;
const HEARTBEAT_MS = 5000;
// Upper bound on pause refunds one player can claim in a single round.
const REFUND_MAX_TOTAL_MS = 120000;
const AUTH_TIMEOUT_MS = 10000;
const MAX_KEY_LENGTH = 16;

function randomCitySeed() {
  return randomInt(100000, 1000000);
}

function randomToken() {
  return randomBytes(12).toString('hex');
}

function randomRoundSeed() {
  return randomBytes(4).readUInt32BE(0) >>> 0;
}

function difficultyOf(id) {
  return DIFFICULTIES[normalizeDifficulty(id)];
}

// Mirrors wishPreview() in src/collectibles.js so the odds are identical.
// Co-op rooms always roll with the half-time co-op scale.
function wishPreview(value, remainingExtension) {
  const remaining = Math.max(0, Math.min(WISH_MAX_EXTENSION, remainingExtension));
  const amount = Math.max(0, Number(value) || 0);
  const chance = Math.min(0.85, 0.45 + amount / 2000);
  const rawSeconds = Math.min(60, 10 + amount * 0.06);
  const seconds = Math.round(rawSeconds * WISH_COOP_SECONDS_SCALE);
  return { chance, seconds: Math.min(remaining, seconds) };
}

export function normalizeKey(raw) {
  return String(raw ?? '').trim().replace(/\s+/g, '').toUpperCase();
}

function sumBag(bag) {
  let total = 0;
  for (const item of bag || []) total += Number(item?.value) || 0;
  return total;
}

function createSlot() {
  return {
    token: randomToken(),
    ws: null,
    connected: false,
    bag: [],
    bagRev: 0,
    capacity: 40,
    maxScore: 0,
    total: 0,
    ready: false,
    lobbyReady: false,
    collapsed: false,
    abandoned: false,
    graceTimer: null,
  };
}

function buildSnapshot(room, viewerSlot = -1) {
  const round = room.round;
  return {
    roundSeed: round.seed,
    roundIndex: room.roundIndex,
    phase: round.phase,
    difficulty: round.difficulty || room.difficulty,
    startAt: round.startAt,
    endAt: round.endAt,
    serverNow: Date.now(),
    wishExtensionSec: round.wishExtensionSec,
    refundMs: round.refundMs,
    wishesUsed: round.wishesUsed,
    collected: [...round.collected],
    opened: [...round.opened],
    npcTraded: [...round.npcTraded],
    drops: [...round.drops.values()].map((drop) => ({ ...drop })),
    // Only the reconnecting player's own bag is sent; the partner's bag
    // contents never leave the server.
    bags: room.slots.map((slot, index) => (
      index === viewerSlot && slot ? slot.bag.map((item) => ({ ...item })) : []
    )),
    revs: room.slots.map((slot) => slot?.bagRev || 0),
    capacities: room.slots.map((slot) => slot?.capacity || 40),
    maxScores: room.slots.map((slot) => slot?.maxScore || 0),
    scores: room.slots.map((slot) => sumBag(slot?.bag || [])),
    counts: room.slots.map((slot) => slot?.bag?.length || 0),
    endInfo: round.endInfo ? { ...round.endInfo } : null,
  };
}

export function createMultiplayerServer() {
  const rooms = new Map();

  const sendToWs = (ws, msg) => {
    try {
      ws?.send(JSON.stringify(msg));
    } catch { /* socket already closed */ }
  };

  const sendToSlot = (slot, msg) => {
    if (!slot?.ws || !slot.connected) return;
    sendToWs(slot.ws, msg);
  };

  const rejectSocket = (ws, code, message) => {
    sendToWs(ws, { t: 'error', code, message });
    try {
      ws.close(4009);
    } catch { /* ignore */ }
  };

  const broadcast = (room, msg, exceptSlot = -1) => {
    room.slots.forEach((slot, index) => {
      if (!slot || index === exceptSlot) return;
      sendToSlot(slot, msg);
    });
  };

  const clearSlotTimers = (slot) => {
    if (slot?.graceTimer) {
      clearTimeout(slot.graceTimer);
      slot.graceTimer = null;
    }
  };

  const cleanupRoom = (room) => {
    clearSlotTimers(room.slots[0]);
    clearSlotTimers(room.slots[1]);
    if (room.destroyTimer) {
      clearTimeout(room.destroyTimer);
      room.destroyTimer = null;
    }
  };

  const scheduleDestroy = (room) => {
    if (room.destroyTimer) clearTimeout(room.destroyTimer);
    const delay = room.phase === 'ended' ? ROOM_IDLE_ENDED_MS : ROOM_IDLE_MS;
    room.destroyTimer = setTimeout(() => {
      room.destroyTimer = null;
      if (room.slots.every((slot) => !slot || !slot.connected)) {
        cleanupRoom(room);
        rooms.delete(room.key);
      }
    }, delay);
  };

  const bindSlot = (ws, room, slotIndex) => {
    const slot = room.slots[slotIndex];
    slot.ws = ws;
    slot.connected = true;
    ws.ctx = { room, slotIndex };
    if (ws.authTimer) {
      clearTimeout(ws.authTimer);
      ws.authTimer = null;
    }
    clearSlotTimers(slot);
    if (room.destroyTimer) {
      clearTimeout(room.destroyTimer);
      room.destroyTimer = null;
    }
  };

  const startRound = (room) => {
    room.roundIndex += 1;
    const now = Date.now();
    room.difficulty = normalizeDifficulty(room.difficulty);
    const round = {
      seed: randomRoundSeed(),
      difficulty: room.difficulty,
      startAt: now + 250,
      endAt: now + 250 + ROUND_MS,
      wishExtensionSec: 0,
      wishesUsed: 0,
      refundMs: 0,
      refundBySlot: [0, 0],
      phase: 'playing',
      collected: new Set(),
      opened: new Set(),
      unlockLocks: new Map(),
      npcTraded: new Set(),
      drops: new Map(),
      nextDropId: 0,
      endInfo: null,
      abandonedSlot: null,
    };
    room.round = round;
    room.phase = 'playing';
    for (const slot of room.slots) {
      if (!slot) continue;
      clearSlotTimers(slot);
      slot.bag = [];
      slot.bagRev = 0;
      slot.capacity = 40;
      slot.maxScore = 0;
      slot.total = 0;
      slot.ready = false;
      slot.lobbyReady = false;
      slot.collapsed = false;
      slot.abandoned = false;
    }
    broadcast(room, {
      t: 'roundStart',
      roundSeed: round.seed,
      roundIndex: room.roundIndex,
      difficulty: round.difficulty,
      startAt: round.startAt,
      endAt: round.endAt,
      serverNow: now,
      wishExtensionSec: 0,
      refundMs: 0,
      wishesUsed: 0,
    });
  };

  const endRound = (room, reason, collapsedSlot = null) => {
    const round = room.round;
    if (!round || round.phase !== 'playing') return;
    round.phase = 'ended';
    room.phase = 'ended';
    const difficulty = normalizeDifficulty(round.difficulty || room.difficulty);
    const coefficient = difficultyOf(difficulty).coefficient;
    const scores = room.slots.map((slot, index) => (
      index === collapsedSlot ? 0 : sumBag(slot?.bag || [])
    ));
    const finalScore = 0.6 * (scores[0] + scores[1]) * coefficient;
    const maxScores = room.slots.map((slot) => slot?.maxScore || 0);
    const now = Date.now();
    round.endInfo = {
      t: 'roundEnd',
      reason,
      collapsedSlot,
      abandonedSlot: round.abandonedSlot ?? null,
      difficulty,
      coefficient,
      scores,
      finalScore,
      maxScores,
      remaining: Math.max(0, (round.endAt - now) / 1000),
      serverNow: now,
    };
    for (const slot of room.slots) {
      if (slot) slot.ready = false;
    }
    broadcast(room, round.endInfo);
  };

  // Both players clicked “再来一局”: instead of starting the next round
  // immediately, move the room back into a staging lobby so the host can
  // re-pick the difficulty; both then confirm with lobbyReady to start.
  const openRematchStaging = (room) => {
    room.phase = 'rematch';
    room.round = null;
    for (const entry of room.slots) {
      if (!entry) continue;
      entry.ready = false;
      entry.lobbyReady = false;
    }
    broadcast(room, {
      t: 'rematchStaging',
      key: room.key,
      seed: room.seed,
      roundIndex: room.roundIndex,
      difficulty: normalizeDifficulty(room.difficulty),
    });
  };

  const handleJoin = (ws, msg) => {
    if (ws.ctx) return;
    const key = normalizeKey(msg.key);
    if (!key || key.length > MAX_KEY_LENGTH) {
      rejectSocket(ws, 'badkey', '密钥需为 1–16 个字符，不能包含空格');
      return;
    }
    let room = rooms.get(key);
    if (!room) {
      room = {
        key,
        seed: randomCitySeed(),
        phase: 'lobby',
        slots: [createSlot(), null],
        round: null,
        roundIndex: 0,
        difficulty: DEFAULT_DIFFICULTY,
        destroyTimer: null,
      };
      rooms.set(key, room);
      bindSlot(ws, room, 0);
      sendToSlot(room.slots[0], {
        t: 'waiting',
        key,
        seed: room.seed,
        slot: 0,
        token: room.slots[0].token,
      });
      return;
    }
    const noneConnected = room.slots.every((slot) => !slot || !slot.connected);
    if ((room.phase === 'lobby' || room.phase === 'starting' || room.phase === 'citylobby'
      || room.phase === 'rematch') && noneConnected) {
      // Everyone left the lobby (or abandoned the page reload); start fresh.
      cleanupRoom(room);
      room.phase = 'lobby';
      room.round = null;
      room.seed = randomCitySeed();
      room.slots = [createSlot(), null];
      room.roundIndex = 0;
      room.difficulty = DEFAULT_DIFFICULTY;
      bindSlot(ws, room, 0);
      sendToSlot(room.slots[0], {
        t: 'waiting',
        key,
        seed: room.seed,
        slot: 0,
        token: room.slots[0].token,
      });
      return;
    }
    if (room.phase === 'lobby' && !room.slots[1]) {
      room.slots[1] = createSlot();
      bindSlot(ws, room, 1);
      room.phase = 'starting';
      // Tokens are per-slot; send the start signal individually.
      sendToSlot(room.slots[0], { t: 'start', key, seed: room.seed, slot: 0, token: room.slots[0].token });
      sendToSlot(room.slots[1], { t: 'start', key, seed: room.seed, slot: 1, token: room.slots[1].token });
      return;
    }
    if (room.phase === 'starting' || room.phase === 'citylobby' || room.phase === 'rematch') {
      // One side never made it back after the start/new-city redirect; let a
      // newcomer claim the empty seat with a fresh token so the room is not
      // stuck waiting forever.
      const openIndex = room.slots.findIndex((slot) => slot && !slot.connected);
      if (openIndex >= 0) {
        const replacement = createSlot();
        room.slots[openIndex] = replacement;
        bindSlot(ws, room, openIndex);
        sendToSlot(replacement, {
          t: 'start',
          key: room.key,
          seed: room.seed,
          slot: openIndex,
          token: replacement.token,
        });
        return;
      }
    }
    rejectSocket(ws, 'full', room.phase === 'lobby'
      ? '这个密钥的队伍已经满员了，换一个密钥试试'
      : '这个密钥的队伍正在游戏中，换一个密钥试试');
  };

  const handleRejoin = (ws, msg) => {
    const key = normalizeKey(msg.key);
    const slotIndex = msg.slot === 1 ? 1 : msg.slot === 0 ? 0 : -1;
    const room = rooms.get(key);
    const slot = slotIndex >= 0 ? room?.slots[slotIndex] : null;
    if (!room || !slot || slot.token !== msg.token || slot.abandoned) {
      rejectSocket(ws, 'expired', '队伍已解散，请重新组队');
      return;
    }
    if (slot.ws && slot.ws !== ws) {
      const previous = slot.ws;
      previous.ctx = null;
      try {
        previous.close(4000);
      } catch { /* ignore */ }
    }
    bindSlot(ws, room, slotIndex);
    const partnerIndex = 1 - slotIndex;
    const partner = room.slots[partnerIndex];
    const partnerConnected = Boolean(partner?.connected);
    const readyMsg = {
      t: 'ready',
      key: room.key,
      seed: room.seed,
      slot: slotIndex,
      partnerConnected,
      phase: room.phase,
      roundIndex: room.roundIndex,
      difficulty: normalizeDifficulty(room.difficulty),
      ready: room.slots.map((entry) => Boolean(entry?.lobbyReady)),
    };
    if ((room.phase === 'playing' || room.phase === 'ended') && room.round) {
      readyMsg.snapshot = buildSnapshot(room, slotIndex);
    }
    sendToSlot(slot, readyMsg);
    if (partnerConnected) sendToSlot(partner, { t: 'partnerBack' });
    // The first pairing ('starting'), a city change ('citylobby') and a
    // rematch ('rematch') all wait in the staging lobby until each player
    // sends lobbyReady.
  };

  const handleClose = (ws) => {
    const ctx = ws.ctx;
    if (!ctx) return;
    ws.ctx = null;
    const { room, slotIndex } = ctx;
    const slot = room.slots[slotIndex];
    if (!slot || slot.ws !== ws) return;
    slot.connected = false;
    slot.ws = null;
    if (room.round?.unlockLocks) {
      const released = [];
      for (const [key, holder] of room.round.unlockLocks) {
        if (holder === slotIndex) {
          room.round.unlockLocks.delete(key);
          released.push(key);
        }
      }
      for (const key of released) {
        sendToSlot(room.slots[1 - slotIndex], { t: 'unlockCancel', key, slot: slotIndex });
      }
    }
    if (room.phase === 'playing') {
      broadcast(room, { t: 'partnerLeft' }, slotIndex);
      clearSlotTimers(slot);
      slot.graceTimer = setTimeout(() => {
        slot.graceTimer = null;
        if (room.slots[slotIndex] !== slot || slot.connected) return;
        if (room.phase === 'playing') endRound(room, 'left', null);
      }, DISCONNECT_GRACE_MS);
    } else if (room.phase === 'starting' || room.phase === 'citylobby' || room.phase === 'rematch') {
      broadcast(room, { t: 'partnerLeft' }, slotIndex);
    }
    if (room.slots.every((entry) => !entry || !entry.connected)) {
      scheduleDestroy(room);
    }
  };

  const handleMessage = (ws, raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg.t !== 'string') return;
    if (msg.t === 'join') {
      handleJoin(ws, msg);
      return;
    }
    if (msg.t === 'rejoin') {
      handleRejoin(ws, msg);
      return;
    }
    const ctx = ws.ctx;
    if (!ctx) return;
    const { room, slotIndex } = ctx;
    const slot = room.slots[slotIndex];
    const partnerSlot = room.slots[1 - slotIndex];
    const round = room.round;
    const requirePlaying = () => room.phase === 'playing' && round && round.phase === 'playing';

    switch (msg.t) {
      case 'pos': {
        if (!round || !slot?.connected) break;
        const x = Number(msg.x);
        const y = Number(msg.y);
        const z = Number(msg.z);
        const yaw = Number(msg.yaw);
        if (![x, y, z, yaw].every(Number.isFinite)) break;
        sendToSlot(partnerSlot, {
          t: 'pos',
          x,
          y,
          z,
          yaw,
          moving: Boolean(msg.moving),
        });
        break;
      }
      case 'bag': {
        if (!slot) break;
        const rev = Number(msg.rev);
        if (!Number.isFinite(rev) || rev <= slot.bagRev) break;
        const items = Array.isArray(msg.items)
          ? msg.items.slice(0, 60).map((item) => ({
            typeId: String(item?.typeId || ''),
            value: Number(item?.value) || 0,
          })).filter((item) => item.typeId)
          : [];
        slot.bag = items;
        slot.bagRev = rev;
        slot.capacity = Math.max(1, Math.min(60, Math.round(Number(msg.capacity) || 40)));
        slot.maxScore = Math.max(0, Number(msg.maxScore) || 0);
        slot.total = Math.max(0, Math.round(Number(msg.total) || 0));
        // Share only the aggregate score/count so the partner's scoreboard
        // stays live without ever sending the partner's bag contents.
        if (requirePlaying()) {
          sendToSlot(partnerSlot, {
            t: 'bagScore',
            slot: slotIndex,
            rev,
            score: sumBag(items),
            count: items.length,
            capacity: slot.capacity,
            maxScore: slot.maxScore,
            total: slot.total,
          });
        }
        break;
      }
      case 'leave': {
        // Explicit exit from the pause card: release the seat, end the round
        // immediately so the remaining teammate gets settled right away, and
        // detach the socket so its close event does not start a grace timer.
        if (!slot) break;
        clearSlotTimers(slot);
        if (round?.unlockLocks) {
          const released = [];
          for (const [key, holder] of round.unlockLocks) {
            if (holder === slotIndex) {
              round.unlockLocks.delete(key);
              released.push(key);
            }
          }
          for (const key of released) {
            sendToSlot(partnerSlot, { t: 'unlockCancel', key, slot: slotIndex });
          }
        }
        slot.connected = false;
        slot.ws = null;
        slot.abandoned = true;
        ws.ctx = null;
        if (room.phase === 'playing' && round && round.phase === 'playing') {
          round.abandonedSlot = slotIndex;
          endRound(room, 'left', null);
        } else if (room.phase === 'starting' || room.phase === 'citylobby' || room.phase === 'rematch') {
          broadcast(room, { t: 'partnerLeft', permanent: true }, slotIndex);
        }
        if (room.slots.every((entry) => !entry || !entry.connected)) scheduleDestroy(room);
        break;
      }
      case 'pickup': {
        if (!requirePlaying()) break;
        const itemId = Number(msg.itemId);
        if (!Number.isInteger(itemId) || itemId < 0) break;
        if (round.collected.has(itemId)) {
          sendToSlot(slot, { t: 'pickupDenied', itemId });
          break;
        }
        round.collected.add(itemId);
        sendToSlot(partnerSlot, {
          t: 'pickup',
          itemId,
          kind: String(msg.kind || 'bag'),
          slot: slotIndex,
        });
        break;
      }
      case 'drop': {
        if (!requirePlaying()) break;
        const typeId = String(msg.typeId || '');
        if (!typeId) break;
        const x = Number(msg.x);
        const z = Number(msg.z);
        if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 230 || Math.abs(z) > 230) break;
        const itemId = 100000 + round.nextDropId;
        round.nextDropId += 1;
        const drop = {
          itemId,
          typeId,
          slot: slotIndex,
          x,
          z,
          y: Number.isFinite(Number(msg.y)) ? Number(msg.y) : 0.2,
          yaw: Number.isFinite(Number(msg.yaw)) ? Number(msg.yaw) : 0,
        };
        round.drops.set(itemId, drop);
        broadcast(room, { t: 'worldDrop', ...drop });
        break;
      }
      case 'unlockStart': {
        if (!requirePlaying()) break;
        const key = String(msg.key || '');
        if (!key) break;
        if (round.opened.has(key)) {
          sendToSlot(slot, { t: 'containerOpened', key, viaTool: false, slot: null, synced: true });
          break;
        }
        const holder = round.unlockLocks.get(key);
        if (holder != null && holder !== slotIndex) {
          const holderConnected = Boolean(room.slots[holder]?.connected);
          if (holderConnected) {
            sendToSlot(slot, { t: 'unlockDenied', key });
            break;
          }
          round.unlockLocks.delete(key);
        }
        round.unlockLocks.set(key, slotIndex);
        sendToSlot(partnerSlot, {
          t: 'unlockStart',
          key,
          slot: slotIndex,
          duration: Number(msg.duration) || 0,
        });
        break;
      }
      case 'unlockCancel': {
        if (!round) break;
        const key = String(msg.key || '');
        if (round.unlockLocks.get(key) === slotIndex) {
          round.unlockLocks.delete(key);
          sendToSlot(partnerSlot, { t: 'unlockCancel', key, slot: slotIndex });
        }
        break;
      }
      case 'containerOpened': {
        if (!requirePlaying()) break;
        const key = String(msg.key || '');
        if (!key) break;
        const already = round.opened.has(key);
        round.opened.add(key);
        round.unlockLocks.delete(key);
        broadcast(room, {
          t: 'containerOpened',
          key,
          viaTool: Boolean(msg.viaTool),
          slot: slotIndex,
          synced: already,
        });
        break;
      }
      case 'npcTrade': {
        if (!requirePlaying()) break;
        const npcIndex = Number(msg.npcIndex);
        if (!Number.isInteger(npcIndex) || npcIndex < 0 || npcIndex > 64) break;
        if (round.npcTraded.has(npcIndex)) {
          sendToSlot(slot, { t: 'npcDenied', npcIndex, reason: 'traded' });
          break;
        }
        const bagIndex = Number(msg.bagIndex);
        if (!Number.isInteger(bagIndex) || slot.bag[bagIndex]?.typeId !== msg.wantsTypeId) {
          sendToSlot(slot, { t: 'npcDenied', npcIndex, reason: 'changed' });
          break;
        }
        round.npcTraded.add(npcIndex);
        broadcast(room, {
          t: 'npcTraded',
          npcIndex,
          slot: slotIndex,
          bagIndex,
          wantsTypeId: String(msg.wantsTypeId || ''),
          offerTypeId: String(msg.offerTypeId || ''),
        });
        break;
      }
      case 'wish': {
        if (!requirePlaying()) break;
        const remaining = WISH_COOP_MAX_EXTENSION - round.wishExtensionSec;
        if (round.wishesUsed >= WISH_LIMIT || remaining <= 0) {
          sendToSlot(slot, { t: 'wishDenied', reason: 'limit' });
          break;
        }
        const value = Math.max(0, Number(msg.value) || 0);
        const bagIndex = Number(msg.bagIndex);
        const preview = wishPreview(value, remaining);
        const success = Math.random() < preview.chance;
        const gained = success ? Math.max(1, preview.seconds) : 0;
        round.wishesUsed += 1;
        if (gained > 0) {
          round.wishExtensionSec = Math.min(WISH_COOP_MAX_EXTENSION, round.wishExtensionSec + gained);
          round.endAt += gained * 1000;
        }
        broadcast(room, {
          t: 'wishResult',
          slot: slotIndex,
          bagIndex,
          typeId: String(msg.typeId || ''),
          value,
          success,
          seconds: gained,
          wishesUsed: round.wishesUsed,
          wishExtensionSec: round.wishExtensionSec,
          endAt: round.endAt,
          refundMs: round.refundMs,
          serverNow: Date.now(),
        });
        break;
      }
      case 'refund': {
        if (!requirePlaying()) break;
        const ms = Math.max(0, Math.min(600000, Number(msg.ms) || 0));
        const used = round.refundBySlot[slotIndex] || 0;
        const allowed = Math.max(0, REFUND_MAX_TOTAL_MS - used);
        const added = Math.min(Math.round(ms / 2), allowed);
        if (added <= 0) break;
        round.refundBySlot[slotIndex] = used + added;
        round.refundMs += added;
        round.endAt += added;
        broadcast(room, {
          t: 'timerSync',
          endAt: round.endAt,
          wishExtensionSec: round.wishExtensionSec,
          refundMs: round.refundMs,
          wishesUsed: round.wishesUsed,
          serverNow: Date.now(),
          addedMs: added,
          slot: slotIndex,
        });
        break;
      }
      case 'complete': {
        if (requirePlaying()) endRound(room, 'complete', null);
        break;
      }
      case 'collapse': {
        if (requirePlaying()) endRound(room, 'health', slotIndex);
        break;
      }
      case 'roundReady': {
        if (room.phase !== 'ended' || !round || !slot) break;
        if (room.slots[1 - slotIndex]?.abandoned) {
          sendToSlot(slot, { t: 'rematchDenied', reason: 'partner-exited' });
          break;
        }
        slot.ready = true;
        broadcast(room, { t: 'readyState', ready: room.slots.map((entry) => Boolean(entry?.ready)) });
        if (room.slots[0]?.ready && room.slots[1]?.ready) openRematchStaging(room);
        break;
      }
      case 'setDifficulty': {
        // Only the host (slot 0) picks the round difficulty, and only while
        // the room is waiting in the staging lobby before a round starts.
        if (slotIndex !== 0) break;
        if (room.phase !== 'starting' && room.phase !== 'citylobby' && room.phase !== 'rematch') break;
        const next = normalizeDifficulty(msg.difficulty);
        if (next === room.difficulty) break;
        room.difficulty = next;
        broadcast(room, { t: 'difficultyState', difficulty: next, slot: slotIndex });
        break;
      }
      case 'lobbyReady': {
        if ((room.phase !== 'citylobby' && room.phase !== 'starting' && room.phase !== 'rematch')
          || !slot || slot.lobbyReady) break;
        slot.lobbyReady = true;
        broadcast(room, { t: 'lobbyReadyState', ready: room.slots.map((entry) => Boolean(entry?.lobbyReady)) });
        if (room.slots[0]?.lobbyReady && room.slots[1]?.lobbyReady) startRound(room);
        break;
      }
      case 'newCity': {
        if (!slot || (room.phase !== 'playing' && room.phase !== 'ended')) break;
        room.seed = randomCitySeed();
        room.phase = 'citylobby';
        room.round = null;
        room.roundIndex = 0;
        for (const entry of room.slots) {
          if (!entry) continue;
          entry.ready = false;
          entry.lobbyReady = false;
          entry.bag = [];
          entry.bagRev = 0;
          entry.capacity = 40;
          entry.maxScore = 0;
          entry.total = 0;
          entry.collapsed = false;
        }
        broadcast(room, { t: 'cityNew', seed: room.seed });
        break;
      }
      default:
        break;
    }
  };

  const onConnection = (ws) => {
    ws.authTimer = setTimeout(() => {
      ws.authTimer = null;
      if (ws.ctx) return;
      sendToWs(ws, { t: 'error', code: 'timeout', message: '连接超时，请重试' });
      try {
        ws.close(4008);
      } catch { /* ignore */ }
    }, AUTH_TIMEOUT_MS);
    ws.authTimer.unref?.();
    ws.on('message', (raw) => handleMessage(ws, raw));
    ws.on('close', () => {
      if (ws.authTimer) {
        clearTimeout(ws.authTimer);
        ws.authTimer = null;
      }
      handleClose(ws);
    });
  };

  const tickTimer = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      const round = room.round;
      if (room.phase === 'playing' && round && round.phase === 'playing' && now >= round.endAt) {
        endRound(room, 'time', null);
      }
    }
  }, TICK_MS);
  tickTimer.unref?.();

  // Application-level heartbeat so clients can tell a silent connection drop
  // apart from an idle one (browsers do not expose protocol pong events).
  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      for (const slot of room.slots) {
        sendToSlot(slot, { t: 'hb', serverNow: now });
      }
    }
  }, HEARTBEAT_MS);
  heartbeatTimer.unref?.();

  return {
    rooms,
    handleConnection: onConnection,
    dispose: () => {
      clearInterval(tickTimer);
      clearInterval(heartbeatTimer);
      for (const room of rooms.values()) cleanupRoom(room);
      rooms.clear();
    },
  };
}

export function attachMultiplayer(httpServer) {
  const server = createMultiplayerServer();
  attachWebSocketServer(httpServer, {
    path: '/__mp',
    onConnection: server.handleConnection,
  });
  httpServer.once?.('close', () => server.dispose());
  return server;
}

export function listLanAddresses() {
  const entries = [];
  let interfaces = {};
  try {
    interfaces = os.networkInterfaces();
  } catch { /* ignore */ }
  for (const [name, list] of Object.entries(interfaces)) {
    for (const info of list || []) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue;
      const virtual = /vethernet|hyper-v|wsl|vmware|virtualbox|vbox|docker|tailscale|zerotier|loopback|bluetooth/i.test(name);
      let rank = 3;
      if (virtual) rank = 4;
      else if (info.address.startsWith('192.168.')) rank = 0;
      else if (info.address.startsWith('10.')) rank = 1;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(info.address)) rank = 2;
      entries.push({ address: info.address, rank });
    }
  }
  entries.sort((a, b) => a.rank - b.rank);
  return [...new Set(entries.map((entry) => entry.address))];
}

export function infoMiddleware(req, res, next) {
  const pathname = String(req.url || '').split('?')[0];
  if (pathname !== '/__mp/info') return next();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end();
    return;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ addresses: listLanAddresses() }));
}

export function multiplayerPlugin() {
  const attachedServers = new WeakSet();
  const attach = (server) => {
    if (server.middlewares && !server.__dusktownInfoRoute) {
      server.__dusktownInfoRoute = true;
      server.middlewares.use(infoMiddleware);
    }
    if (!server.httpServer || attachedServers.has(server.httpServer)) return;
    attachedServers.add(server.httpServer);
    attachMultiplayer(server.httpServer);
  };
  return {
    name: 'dusktown-multiplayer',
    configureServer: attach,
    configurePreviewServer: attach,
  };
}
