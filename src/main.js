import './style.css';
import * as THREE from 'three';
import { ProceduralCity } from './city.js';
import { Player } from './player.js';
import { Traffic } from './traffic.js';
import { Pedestrians } from './pedestrians.js';
import { CityAudio } from './audio.js';
import { HUD } from './hud.js';
import { Sky } from './sky.js';
import { PALETTE } from './config.js';
import { LookGuard } from './look-guard.js';
import { DialogueRunner } from './dialogue.js';
import {
  Collectibles, EQUIP_SLOTS, ITEM_TYPES, SCANNER_RULES, SPAWN_RULES, TOOL_TYPES, WISH_RULES,
  roundToSignificant, wishPreview,
} from './collectibles.js';
import { TRADE_RULES } from './traders.js';
import { initSpawnInfo } from './spawn-info.js';
import { BigMap } from './bigmap.js';
import { VendingMachines, VENDING_RULES } from './vending.js';
import { parseSeedFromUrl, makeRandomSeed, writeSeedToUrl } from './random.js';
import {
  DIFFICULTIES, DIFFICULTY_ORDER, DEFAULT_DIFFICULTY, difficultyDef, formatCoefficient, normalizeDifficulty,
} from './difficulty.js';
import {
  MultiplayerClient, RemotePlayer, buildMpGameUrl, clearStoredRoom,
  findSlotSpawn, loadStoredRoom, normalizeRoomKey, playerName, saveStoredRoom,
} from './multiplayer.js';

const $ = (id) => document.getElementById(id);
const ROUND_SECONDS = 600;
const CURRENCY_MARK = '¤';
const MAX_HEALTH = 100;
const OBSTACLE_DAMAGE = 5;
const CAR_DAMAGE = 15;
const SPRINT_DAMAGE_MULTIPLIER = 2;
const DAMAGE_COOLDOWN = 0.75;
const SCANNER_REVEAL_SECONDS = 20;
const CAR_HIT_DROP_COUNT = 5;
const SKY_FALL_MAX_HEALTH_LOSS = 15;
const SKY_LOW_MAX_HEALTH_THRESHOLD = 50;
// Sprint breathing starts only after holding near-top running speed for
// three full seconds; dipping below the speed ratio resets the hold timer.
const SPRINT_BREATH_SPEED_RATIO = 0.97;
const SPRINT_BREATH_HOLD_SECONDS = 3;
const TOUCH_CANCEL_HOLD_MS = 2000;
const TOOL_SLOTS = ['secretKey', 'crowbar', 'scanner', 'firstAid'];
const seed = parseSeedFromUrl();
const seedText = String(seed).padStart(6, '0').replace(/^(\d{3})(\d{3})$/, '$1 $2');
// Phones report coarse/no-hover normally, but a hovering stylus or a desktop-
// style mode can flip that; a touch-capable mobile UA still counts as touch so
// those devices keep the touch controls, rotate gate and fullscreen handling.
const isTouch = window.matchMedia('(pointer: coarse) and (hover: none)').matches
  || (navigator.maxTouchPoints > 0 && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''));
// The Android app injects the native audio bridge (MainActivity ->
// LowLatencyAudio); it only exists inside the in-app WebView.
const IS_ANDROID_APP = Boolean(window.DuskTownAudio);
if (isTouch) {
  document.body.classList.add('is-touch');
  const note = document.querySelector('.seed-note');
  if (note) note.innerHTML = '<span class="pulse-dot"></span>横屏游玩 · 左侧任意处按住拖动摇杆（推到底自动疾走）· 右侧滑动环视 · 直接点按小物、容器、居民、售卖机或水池互动 · 道具点右侧栏使用';
  const mapFootHint = document.querySelector('.big-map-foot span:last-child');
  if (mapFootHint) mapFootHint.textContent = '点按右上角 × 或背景关闭';
}

const dom = {
  loading: $('loading'),
  intro: $('intro'),
  pause: $('pause'),
  hud: $('hud'),
  startBtn: $('startBtn'),
  randomIntroBtn: $('randomIntroBtn'),
  resumeBtn: $('resumeBtn'),
  pauseRandomBtn: $('pauseRandomBtn'),
  pauseBtn: $('pauseBtn'),
  pauseScoreBtn: $('pauseScoreBtn'),
  pauseExitBtn: $('pauseExitBtn'),
  pauseExitNote: $('pauseExitNote'),
  muteBtn: $('muteBtn'),
  pauseSoundBtn: $('pauseSoundBtn'),
  soundLabBtn: $('soundLabBtn'),
  soundLab: $('soundLab'),
  soundLabClose: $('soundLabClose'),
  soundLabBackdrop: $('soundLabBackdrop'),
  soundLabMute: $('soundLabMute'),
  sfxVolume: $('sfxVolume'),
  sfxVolumeValue: $('sfxVolumeValue'),
  bobToggle: $('bobToggle'),
  seedLabel: $('seedLabel'),
  pauseSeed: $('pauseSeed'),
  hudSeed: $('hudSeed'),
  hudSpeedValue: $('hudSpeedValue'),
  toast: $('toast'),
  joystick: $('joystick'),
  joystickKnob: $('joystickKnob'),
  jumpBtn: $('jumpBtn'),
  collectBtn: $('collectBtn'),
  roundHud: $('roundHud'),
  healthBlock: $('healthBlock'),
  healthValue: $('healthValue'),
  healthMax: $('healthMax'),
  healthFill: $('healthFill'),
  damageVignette: $('damageVignette'),
  roundTime: $('roundTime'),
  roundWishBonus: $('roundWishBonus'),
  roundScore: $('roundScore'),
  roundCount: $('roundCount'),
  roundCap: $('roundCap'),
  roundProgress: $('roundProgress'),
  roundDifficulty: $('roundDifficulty'),
  roundDifficultyName: $('roundDifficultyName'),
  roundDifficultyCoef: $('roundDifficultyCoef'),
  bagBtn: $('bagBtn'),
  reticle: $('reticle'),
  tapRipple: $('tapRipple'),
  rotateGate: $('rotateGate'),
  pickupPrompt: $('pickupPrompt'),
  pickupKey: document.querySelector('#pickupPrompt kbd'),
  pickupAction: $('pickupAction'),
  pickupName: $('pickupName'),
  pickupValue: $('pickupValue'),
  pickupFlash: $('pickupFlash'),
  safeScan: $('safeScan'),
  safeScanValue: $('safeScanValue'),
  toolHud: $('toolHud'),
  toolList: $('toolList'),
  toolLabel: $('toolLabel'),
  equipBlock: $('equipBlock'),
  equipSlots: $('equipSlots'),
  equipSwap: $('equipSwap'),
  equipSwapChoices: $('equipSwapChoices'),
  equipSwapCancel: $('equipSwapCancel'),
  scanStatus: $('scanStatus'),
  scanTime: $('scanTime'),
  safeStatus: $('safeStatus'),
  safeStatusLabel: $('safeStatusLabel'),
  safeStatusTime: $('safeStatusTime'),
  safeStatusTrack: $('safeStatusTrack'),
  safeStatusFill: $('safeStatusFill'),
  safeStatusHint: $('safeStatusHint'),
  backpack: $('backpack'),
  backpackCard: $('backpackCard'),
  bagGrid: $('bagGrid'),
  bagScore: $('bagScore'),
  bagCount: $('bagCount'),
  bagKicker: $('bagKicker'),
  bagTitle: $('bagTitle'),
  bagLede: $('bagLede'),
  bagHint: $('bagHint'),
  bagSubmit: $('bagSubmit'),
  bagDiscard: $('bagDiscard'),
  bagClose: $('bagClose'),
  npcDialog: $('npcDialog'),
  npcDialogKicker: $('npcDialogKicker'),
  npcAvatar: $('npcAvatar'),
  npcName: $('npcName'),
  npcRole: $('npcRole'),
  npcWantIcon: $('npcWantIcon'),
  npcWantName: $('npcWantName'),
  npcOffer: $('npcOffer'),
  npcNote: $('npcNote'),
  npcTalk: $('npcTalk'),
  npcTalkKicker: $('npcTalkKicker'),
  npcTalkAvatar: $('npcTalkAvatar'),
  npcTalkName: $('npcTalkName'),
  npcTalkRole: $('npcTalkRole'),
  npcTalkSpeech: $('npcTalkSpeech'),
  npcTalkChoices: $('npcTalkChoices'),
  npcTalkHint: $('npcTalkHint'),
  bigMap: $('bigMap'),
  bigMapCanvas: $('bigMapCanvas'),
  bigMapClose: $('bigMapClose'),
  bigMapBackdrop: $('bigMapBackdrop'),
  minimapBtn: $('minimapBtn'),
  scoreboard: $('scoreboard'),
  scoreboardBackdrop: $('scoreboardBackdrop'),
  scoreboardClose: $('scoreboardClose'),
  scoreboardDone: $('scoreboardDone'),
  scoreboardDoneLabel: $('scoreboardDoneLabel'),
  scoreboardSub: $('scoreboardSub'),
  scoreboardHint: $('scoreboardHint'),
  scoreboardNote: $('scoreboardNote'),
  scoreSelfName: $('scoreSelfName'),
  scoreSelfValue: $('scoreSelfValue'),
  scoreSelfCount: $('scoreSelfCount'),
  scorePartnerCard: $('scorePartnerCard'),
  scorePartnerName: $('scorePartnerName'),
  scorePartnerState: $('scorePartnerState'),
  scorePartnerValue: $('scorePartnerValue'),
  scorePartnerCount: $('scorePartnerCount'),
  scorePartnerMeta: $('scorePartnerMeta'),
  scoreTeamSum: $('scoreTeamSum'),
  scoreTeamFinalLabel: $('scoreTeamFinalLabel'),
  scoreTeamFinal: $('scoreTeamFinal'),
  results: $('results'),
  resultsCard: $('resultsCard'),
  resultKicker: $('resultKicker'),
  resultRank: $('resultRank'),
  resultTitle: $('resultTitle'),
  resultQuote: $('resultQuote'),
  resultScore: $('resultScore'),
  resultCollected: $('resultCollected'),
  resultTime: $('resultTime'),
  resultPercent: $('resultPercent'),
  resultHint: $('resultHint'),
  replayBtn: $('replayBtn'),
  resultsNewCityBtn: $('resultsNewCityBtn'),
  resultsExitBtn: $('resultsExitBtn'),
  openCoopBtn: $('openCoopBtn'),
  coopLobby: $('coopLobby'),
  coopCloseBtn: $('coopCloseBtn'),
  coopEntry: $('coopEntry'),
  coopWaiting: $('coopWaiting'),
  coopStaging: $('coopStaging'),
  coopCreateKey: $('coopCreateKey'),
  coopRerollBtn: $('coopRerollBtn'),
  coopCreateBtn: $('coopCreateBtn'),
  coopRoomKey: $('coopRoomKey'),
  coopWaitingText: $('coopWaitingText'),
  coopCityLabel: $('coopCityLabel'),
  coopCitySeed: $('coopCitySeed'),
  coopStagingNote: $('coopStagingNote'),
  coopMemberSelf: $('coopMemberSelf'),
  coopMemberPartner: $('coopMemberPartner'),
  coopSelfName: $('coopSelfName'),
  coopSelfState: $('coopSelfState'),
  coopPartnerName: $('coopPartnerName'),
  coopPartnerState: $('coopPartnerState'),
  coopLeaveBtn: $('coopLeaveBtn'),
  coopReadyBtn: $('coopReadyBtn'),
  mpKeyInput: $('mpKeyInput'),
  mpJoinBtn: $('mpJoinBtn'),
  mpInvite: $('mpInvite'),
  mpInviteUrl: $('mpInviteUrl'),
  mpCopyInviteBtn: $('mpCopyInviteBtn'),
  mpCancelWaitBtn: $('mpCancelWaitBtn'),
  mpStatus: $('mpStatus'),
  resultScoreLabel: $('resultScoreLabel'),
  resultTeam: $('resultTeam'),
  resultNameA: $('resultNameA'),
  resultNameB: $('resultNameB'),
  resultScoreA: $('resultScoreA'),
  resultScoreB: $('resultScoreB'),
  resultTeamSum: $('resultTeamSum'),
  resultTeamCoefOp: $('resultTeamCoefOp'),
  resultTeamFinal: $('resultTeamFinal'),
  soloDifficultyDesc: $('soloDifficultyDesc'),
  soloDifficultyOptions: $('soloDifficultyOptions'),
  coopDifficultyDesc: $('coopDifficultyDesc'),
  coopDifficultyOptions: $('coopDifficultyOptions'),
};

dom.seedLabel.textContent = seedText;
dom.pauseSeed.textContent = seedText;
dom.hudSeed.textContent = seedText;

// Preserve the generated city in the address bar for sharing and repeat visits.
{
  const url = new URL(window.location.href);
  if (!url.searchParams.has('seed')) {
    url.searchParams.set('seed', String(seed));
    window.history.replaceState({}, '', url);
  }
}

let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });
} catch (error) {
  console.error(error);
  dom.loading.innerHTML = '<p>这座城市需要 WebGL 才能生长</p><small>请尝试开启浏览器硬件加速后重新加载</small>';
  throw error;
}
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.65 : 1.8));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.14;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.domElement.setAttribute('aria-label', '晚风小城三维场景');
$('world').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(PALETTE.fog);
scene.fog = new THREE.Fog(0xe7c4a1, 105, 580);

const camera = new THREE.PerspectiveCamera(67, window.innerWidth / window.innerHeight, 0.08, 1700);
camera.rotation.order = 'YXZ';

const sunDirection = new THREE.Vector3(-0.47, 0.245, 0.85).normalize();
const sky = new Sky({
  sunDirection,
  colors: {
    top: '#587f9f',
    horizon: '#f4bd88',
    ground: '#746151',
    sun: '#ffd19a',
    cloud: '#f2d4c2',
  },
});
scene.add(sky.mesh);

const hemisphere = new THREE.HemisphereLight(0xb9d0e0, 0x6b5a47, 1.5);
scene.add(hemisphere);

const sunLight = new THREE.DirectionalLight(0xffcb96, 3.0);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -128;
sunLight.shadow.camera.right = 128;
sunLight.shadow.camera.top = 128;
sunLight.shadow.camera.bottom = -128;
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 430;
sunLight.shadow.bias = -0.00025;
sunLight.shadow.normalBias = 0.055;
sunLight.target.position.set(0, 0, 0);
scene.add(sunLight, sunLight.target);

// A cool, shadowless fill keeps the north-facing street fronts from going flat.
const fill = new THREE.DirectionalLight(0x9cb5c7, 0.42);
fill.position.set(0.76, 0.42, -0.48).multiplyScalar(150);
scene.add(fill);

let previousFrameTime = performance.now();
let elapsedTime = 0;
const audio = new CityAudio();
// Latency used for rhythmic sounds (footsteps) when the audio engine reports
// none: touch browsers get a mild guess; the Android app's native mixer
// reports its own AudioTrack latency. Measured values always win.
audio.fallbackLatency = isTouch ? 0.04 : 0;

// Pickup feedback shared by bag / tool / equip pickups, first-aid use and the
// equipment swap.
function pickupCue(points) {
  audio.pickup(points);
}

// Mobile engines only let an AudioContext start, or recover after a
// background interruption / screen lock / another app taking over audio,
// inside a user gesture. Some also refuse a context created from a delayed
// synthetic `click`, so listen for the earliest real touch/pointer/key events
// in the capture phase and unlock/resume there. `start()` turns on ambience;
// `unlock()` merely wakes an existing (or about-to-be-created) context.
for (const type of ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown']) {
  window.addEventListener(type, () => audio.unlock(), { capture: true, passive: true });
}
// Mobile browsers only grant fullscreen and an orientation lock inside a user
// gesture. Ask on the first real tap anywhere in the page (the rotate gate
// included): Chrome then goes fullscreen and locks to landscape, which turns
// the page sideways even while the phone is still held upright. The in-app
// Android build is already fullscreen and landscape via its manifest.
let lastFullscreenRequestAt = 0;
function ensureMobileFullscreen() {
  if (!isTouch || IS_ANDROID_APP) return;
  if (document.fullscreenElement || document.webkitFullscreenElement) return;
  const now = performance.now();
  if (now - lastFullscreenRequestAt < 600) return;
  lastFullscreenRequestAt = now;
  requestLandscapeMode();
}
for (const type of ['click', 'touchend']) {
  window.addEventListener(type, (event) => {
    if (event.isTrusted) ensureMobileFullscreen();
  }, { capture: true, passive: true });
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') audio.resume();
});
window.addEventListener('pageshow', () => audio.resume());
window.addEventListener('focus', () => audio.resume());
document.addEventListener('WeixinJSBridgeReady', () => audio.unlock());
let city = null;
let player = null;
let traffic = null;
let pedestrians = null;
let vending = null;
let hud = null;
let bigMap = null;
let mapOpen = false;
let mapRelock = false;
let mapPauseStartedAt = 0;
let lastBigMapDraw = -Infinity;
let gameActive = false;
let pointerLocked = false;
let introTimeout = 0;
let toastTimeout = 0;
let dragging = false;
let lastMouseX = 0;
let lastMouseY = 0;
let touchLookId = null;
let joystickPointer = null;
// Scene touches currently held on the canvas: pointerId -> tracking record.
// A short, nearly stationary touch counts as a tap and interacts with whatever
// is under the finger; anything longer or further becomes a camera drag.
const canvasPointers = new Map();
const TAP_SLOP_PX = 12;
// Generous enough that a tap still counts on a phone having a laggy frame
// between finger-down and finger-up; dragging is ruled out by TAP_SLOP_PX.
const TAP_MAX_MS = 1000;
// After a scene tap the browser still synthesizes a compatibility click at the
// finger position. When the tap just opened a panel under that spot, the ghost
// click would hit the fresh UI (close a dialogue, press a choice), so the
// first click inside this window is swallowed.
let suppressClickUntil = 0;
const GHOST_CLICK_WINDOW_MS = 500;
let dialogueOpenedAt = 0;
let lastTouchDebug = null;
// Touch drags rotate the camera a little faster than the mouse baseline: a
// thumb has less travel than a mouse across a desk.
const TOUCH_LOOK_SENSITIVITY = 2.2;
let tapRippleClearTimer = 0;
const tapProject = new THREE.Vector3();
const tapCameraPos = new THREE.Vector3();
const tapCameraForward = new THREE.Vector3();
const tapCameraRight = new THREE.Vector3();
let ready = false;
let muted = false;
let treasure = null;
let roundStarted = false;
let roundEnded = false;
let bagOpen = false;
let roundRemaining = ROUND_SECONDS;
let lastRoundSecond = -1;
let promptKey = '';
let safeScanKey = '';
let pickupFlashTimer = 0;
let scoreDisplayValue = 0;
let scoreRollAnimation = null;
let scoreRollFrame = 0;
let bagSelectedIndex = -1;
let uiReleasedLock = false;
let dialogueOpen = false;
let dialogueToBag = false;
let dialogueResume = true;
let activeNpc = null;
let talkTarget = null;
const dialogueRunner = new DialogueRunner({});
let scannerRevealRemaining = 0;
let sprintBreathHold = 0;
let safeCancelHold = null;
let safeCancelTimer = 0;
let toolUiKey = '';
let equipUiKey = '';
let equipSwapOpen = false;
let equipSwapCandidate = null;
let equipSwapPauseStartedAt = 0;
let health = MAX_HEALTH;
let maxHealth = MAX_HEALTH;
let skyMaxHealthPenalty = 0;
let lastHudSpeedText = '';
let lastImpactTime = -Infinity;
let damageFlashTimer = 0;
const lookGuard = new LookGuard();
const mp = new MultiplayerClient();
let remotePlayer = null;
let pendingNpcRequest = null;
let pendingWishRequest = null;
let localReady = false;
let mpCollapseSent = false;
let mpCompleteSent = false;
let bagPauseStartedAt = 0;
let menuPauseStartedAt = 0;
let scoreboardOpen = false;
let scoreboardFromPause = false;
let mpPartnerAbandoned = false;
let partnerStats = { score: 0, count: 0, capacity: 40, maxScore: 0, rev: 0 };
const DIFFICULTY_STORAGE_KEY = 'dusktown.soloDifficulty';
let soloDifficulty = readStoredSoloDifficulty();
let coopDifficulty = DEFAULT_DIFFICULTY;
let activeDifficultyId = soloDifficulty;

const RANK_DEFS = [
  { minScore: 25000, letter: 'S', title: '晚风鉴定家', quote: '你几乎听清了这座城所有细小的回声。' },
  { minScore: 15000, letter: 'A', title: '黄昏拾光者', quote: '你很会在街角停下，也很会把故事带走。' },
  { minScore: 10000, letter: 'B', title: '街巷收藏家', quote: '长椅下、灯影里，已经有不少东西认得你了。' },
  { minScore: 5001, letter: 'C', title: '慢行发现者', quote: '你捡起了几段小小的晚风，城市还想给你更多。' },
  { minScore: 0, letter: 'D', title: '初来乍到', quote: '下次记得低头看看花池背面和长椅下面。' },
];

function readStoredSoloDifficulty() {
  try {
    return normalizeDifficulty(window.localStorage.getItem(DIFFICULTY_STORAGE_KEY));
  } catch {
    return DEFAULT_DIFFICULTY;
  }
}

function storeSoloDifficulty(id) {
  try { window.localStorage.setItem(DIFFICULTY_STORAGE_KEY, id); } catch { /* ignore */ }
}

function activeDifficulty() {
  return difficultyDef(activeDifficultyId);
}

function firstAidHealAmount(def = TOOL_TYPES.firstAid) {
  const base = Number(def?.heal) || 20;
  const multiplier = Number(activeDifficulty().firstAidHealMultiplier) || 1;
  return Math.max(1, Math.round(base * multiplier));
}

function renderSoloDifficulty() {
  const def = difficultyDef(soloDifficulty);
  for (const button of dom.soloDifficultyOptions?.querySelectorAll('[data-difficulty]') || []) {
    const active = button.dataset.difficulty === def.id;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-checked', String(active));
  }
  if (dom.soloDifficultyDesc) {
    dom.soloDifficultyDesc.textContent = `${def.name} · ${def.rulesText} · 得分系数 ${formatCoefficient(def.coefficient)}`;
  }
}

function renderCoopDifficulty() {
  const def = difficultyDef(coopDifficulty);
  const isHost = mp.mode === 'game' && mp.slot === 0;
  for (const button of dom.coopDifficultyOptions?.querySelectorAll('[data-difficulty]') || []) {
    const active = button.dataset.difficulty === def.id;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-checked', String(active));
    button.disabled = !isHost;
  }
  if (dom.coopDifficultyDesc) {
    dom.coopDifficultyDesc.textContent = isHost
      ? `你是房主 · ${def.name} · ${def.rulesText} · 得分系数 ${formatCoefficient(def.coefficient)}`
      : `由房主选择 · 当前 ${def.name} · 得分系数 ${formatCoefficient(def.coefficient)}`;
  }
}

function setSoloDifficulty(id) {
  const next = normalizeDifficulty(id);
  if (next === soloDifficulty) return;
  soloDifficulty = next;
  storeSoloDifficulty(next);
  renderSoloDifficulty();
}

// Push the round's difficulty into every system it modifies. Container rules
// live on the treasure getters, so this must run after (or before) resetItems;
// Collectibles keeps the flags across layouts.
function applyDifficultyEffects() {
  const def = activeDifficulty();
  const skyMode = Boolean(def.skyWorld);
  if (!skyMode) skyMaxHealthPenalty = 0;
  maxHealth = Math.max(
    0,
    Math.round(MAX_HEALTH * def.maxHealthMultiplier) - (skyMode ? skyMaxHealthPenalty : 0),
  );
  if (city) city.setSkyMode(skyMode);
  if (traffic) traffic.setSkyMode(skyMode);
  if (sky) sky.setBelowSky(skyMode);
  if (scene.background && scene.background.isColor) {
    scene.background.set(skyMode ? 0x9fb7cf : PALETTE.fog);
  }
  if (scene.fog) scene.fog.color.set(skyMode ? 0xd9c6bd : 0xe7c4a1);
  if (treasure) {
    treasure.setDifficultyRules({
      allSafesNeedKey: def.allSafesNeedKey,
      manholesNeedCrowbar: def.manholesNeedCrowbar,
    });
  }
  if (player) {
    const lowSkyHealth = skyMode && maxHealth < SKY_LOW_MAX_HEALTH_THRESHOLD;
    player.setBaseSpeedMultiplier(def.speedMultiplier);
    player.setSprintLocked(lowSkyHealth);
    applyEquipmentEffects();
  }
  updateHealthHud();
  updateToolBar();
}

function updateHudSpeed() {
  if (!dom.hudSpeedValue || !player) return;
  const speed = Math.hypot(player.vel.x, player.vel.z);
  const text = speed < 0.05 ? '0.0' : speed.toFixed(1);
  if (text === lastHudSpeedText) return;
  lastHudSpeedText = text;
  dom.hudSpeedValue.textContent = text;
}

function formatRoundTime(value) {
  const seconds = Math.max(0, Math.ceil(value));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function formatValue(value) {
  return Math.round(value).toLocaleString('en-US');
}

function formatValueCompact(value) {
  if (value >= 1000) {
    return `${(value / 1000).toFixed(value >= 10000 ? 1 : 2).replace(/\.?0+$/, '')}k`;
  }
  return String(Math.round(value));
}

function formatCurrency(value) {
  return `${CURRENCY_MARK} ${formatValue(value)}`;
}

function formatFinalScore(value) {
  const rounded = Math.round(value * 10) / 10;
  if (Number.isInteger(rounded)) return formatValue(rounded);
  return rounded.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function containerKey(container) {
  return `${container.kind}:${container.id}`;
}

function showToast(message, duration = 2800) {
  window.clearTimeout(toastTimeout);
  dom.toast.textContent = message;
  dom.toast.classList.add('is-visible');
  toastTimeout = window.setTimeout(() => dom.toast.classList.remove('is-visible'), duration);
}

function hideToast() {
  window.clearTimeout(toastTimeout);
  dom.toast.classList.remove('is-visible');
}

function updateMuteUI() {
  dom.muteBtn.classList.toggle('is-muted', muted);
  dom.muteBtn.setAttribute('aria-pressed', String(muted));
  dom.muteBtn.setAttribute('aria-label', muted ? '开启音效' : '关闭音效');
  dom.muteBtn.querySelector('span').textContent = muted ? '静音' : '音效';
  dom.pauseSoundBtn.textContent = muted ? '音效：关' : '音效：开';
  if (dom.soundLabMute) {
    dom.soundLabMute.textContent = muted ? '已静音' : '静音';
    dom.soundLabMute.setAttribute('aria-pressed', String(muted));
    dom.soundLabMute.classList.toggle('is-on', muted);
  }
}

function toggleMute(force) {
  muted = typeof force === 'boolean' ? force : !muted;
  audio.setMuted(muted);
  updateMuteUI();
}

// ------------------------------------------------- intro sound settings (volume + audition)

const SFX_VOLUME_KEY = 'dusktown.sfxVolume';

function readStoredVolume() {
  try {
    const raw = window.localStorage.getItem(SFX_VOLUME_KEY);
    if (raw == null) return 1;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1;
  } catch {
    return 1;
  }
}

let sfxVolume = readStoredVolume();
audio.setVolume(sfxVolume);

function updateVolumeUI() {
  if (dom.sfxVolume) dom.sfxVolume.value = String(Math.round(sfxVolume * 100));
  if (dom.sfxVolumeValue) dom.sfxVolumeValue.textContent = `${Math.round(sfxVolume * 100)}%`;
}

let soundPreviewTimer = 0;
let soundPreviewSource = null;
let soundLabOpen = false;

// Each audition button calls the real in-game sound method, so what you hear
// in the menu is exactly what plays during the round. Looping sounds
// (container work loops, ambience) run for about three seconds and then stop.
const SOUND_PREVIEW_KEYS = {
  'open:safe': ['safe'],
  'open:manhole': ['manhole'],
  'open:package': ['package'],
  'open:trash-can': ['trash-can'],
  'work:safe': ['safe-work'],
  'work:manhole': ['manhole-work'],
  'work:package': ['package-work'],
  'work:trash-can': ['trash-can-work'],
  sprintBreath: ['sprint-breath'],
  'step:pavement': ['step-stone-1', 'step-stone-2', 'step-stone-3', 'step-stone-4'],
  'step:park': ['step-sand-1', 'step-sand-2', 'step-sand-3', 'step-sand-4'],
  'step:road': ['step-stone-1', 'step-stone-2', 'step-stone-3', 'step-stone-4'],
  land: ['land-1', 'land-2'],
  impact: ['hit-1', 'hit-2'],
  pickup: ['pickup-1', 'pickup-2'],
  uiClick: ['ui-click'],
  talk: ['talk'],
  vending: ['vending'],
  trade: ['trade'],
  'wish:ok': ['wish-success'],
  'wish:fail': ['wish-fail'],
  roundEnd: ['round-end'],
  ambience: ['ambience'],
};

// Stop a looping audition (container work loop / ambience) started from the
// menu. Previews are played as standalone looping sources rather than through
// the gameplay unlock state, so the frame loop can never cut them short.
function stopSoundPreview() {
  window.clearTimeout(soundPreviewTimer);
  if (soundPreviewSource) {
    try { soundPreviewSource.stop(); } catch { /* already finished */ }
    soundPreviewSource = null;
  }
  audio.stopUnlockWork();
}

function previewLoopSound(name) {
  stopSoundPreview();
  soundPreviewSource = audio.preview(name, 3.2);
}

const SOUND_PREVIEWS = {
  'open:safe': () => audio.safeOpen('safe'),
  'open:manhole': () => audio.safeOpen('manhole'),
  'open:package': () => audio.safeOpen('package'),
  'open:trash-can': () => audio.safeOpen('trash-can'),
  'work:safe': () => previewLoopSound('safe-work'),
  'work:manhole': () => previewLoopSound('manhole-work'),
  'work:package': () => previewLoopSound('package-work'),
  'work:trash-can': () => previewLoopSound('trash-can-work'),
  sprintBreath: () => previewLoopSound('sprint-breath'),
  'step:pavement': () => audio.step({ surface: 'pavement', speed: 4.1, pan: 0 }),
  'step:park': () => audio.step({ surface: 'park', speed: 4.1, pan: 0 }),
  'step:road': () => audio.step({ surface: 'road', speed: 4.1, pan: 0 }),
  land: () => audio.land(8),
  impact: () => audio.impact(1),
  pickup: () => audio.pickup(2),
  uiClick: () => audio.uiClick(),
  talk: () => audio.talk(),
  vending: () => audio.vending(),
  trade: () => audio.trade(),
  'wish:ok': () => audio.wish(true),
  'wish:fail': () => audio.wish(false),
  roundEnd: () => audio.roundEnd(),
  ambience: () => previewLoopSound('ambience'),
};

async function previewSoundFromButton(button) {
  const token = button?.dataset?.preview;
  const play = SOUND_PREVIEWS[token];
  if (!play) return;
  button.classList.add('is-loading');
  try {
    await audio.waitForSamples(SOUND_PREVIEW_KEYS[token] || []);
  } finally {
    button.classList.remove('is-loading');
  }
  play();
}

function openSoundLab() {
  if (!dom.soundLab) return;
  soundLabOpen = true;
  updateVolumeUI();
  dom.soundLab.hidden = false;
  dom.soundLabBtn?.setAttribute('aria-expanded', 'true');
  window.setTimeout(() => dom.soundLabClose?.focus({ preventScroll: true }), 40);
}

function closeSoundLab() {
  if (!dom.soundLab || dom.soundLab.hidden) return;
  soundLabOpen = false;
  dom.soundLab.hidden = true;
  dom.soundLabBtn?.setAttribute('aria-expanded', 'false');
  stopSoundPreview();
}

function hasWantedItem(npc = activeNpc) {
  if (!treasure || !npc?.trade) return false;
  return treasure.collected.some((item) => item.typeId === npc.trade.wantsTypeId);
}

// Machine names end in digits; a readable gap keeps the sentence from running
// the serial number into the verb. Resident names don't need it.
function tradeSubject(trade) {
  return trade.isVending ? `${trade.name} ` : trade.name;
}

function isNearFountain() {
  if (!city?.fountain || !player) return false;
  const dx = city.fountain.x - player.pos.x;
  const dz = city.fountain.z - player.pos.z;
  const distance = Math.hypot(dx, dz);
  if (distance > WISH_RULES.interactRange) return false;
  // Beside the basin rim the wish prompt is always available. In the outer
  // ring the player also has to be looking towards the pool, so the trigger
  // area hugs the fountain instead of covering the surrounding lawn.
  if (distance <= WISH_RULES.closeRange || distance < 1e-3) return true;
  const fx = -Math.sin(player.yaw);
  const fz = -Math.cos(player.yaw);
  const facing = (dx * fx + dz * fz) / distance;
  return facing >= WISH_RULES.minFacing;
}

// Co-op rooms grant half the solo wish time and half the extension cap.
function wishSecondsScale() {
  return mp.active ? WISH_RULES.coopSecondsScale : 1;
}

function wishMaxExtension() {
  return Math.floor(WISH_RULES.maxExtension * wishSecondsScale());
}

function remainingWishExtension() {
  return treasure ? Math.max(0, wishMaxExtension() - (treasure.wishExtension || 0)) : 0;
}

function wishesLeft() {
  return treasure ? Math.max(0, WISH_RULES.limit - (treasure.wishesUsed || 0)) : 0;
}

function setBagActionLabel(label) {
  if (!dom.bagSubmit) return;
  if (dom.bagSubmit.dataset.actionLabel === label) return;
  dom.bagSubmit.dataset.actionLabel = label;
  dom.bagSubmit.innerHTML = `${label} <kbd>Y</kbd>`;
}

function updateScanStatus() {
  if (!dom.toolHud || !dom.toolList || !dom.scanStatus) return;
  const active = scannerRevealRemaining > 0 && roundStarted && !roundEnded;
  dom.scanStatus.hidden = !active;
  if (active) dom.scanTime.textContent = String(Math.ceil(scannerRevealRemaining));
  const hasTools = dom.toolList.childElementCount > 0;
  const hasEquip = (treasure?.equipCount || 0) > 0;
  const visible = hasEquip || hasTools || active;
  dom.toolHud.hidden = !visible;
  dom.toolHud.setAttribute('aria-hidden', String(!visible));
  if (dom.toolLabel) dom.toolLabel.hidden = !hasTools;
}

function equipEffectLabel(def) {
  if (def.bagBonus) return `+${def.bagBonus} 格`;
  if (def.damageReduction) return `-${Math.round(def.damageReduction * 100)}%`;
  if (def.sprintBonus) return `+${Math.round(def.sprintBonus * 100)}%`;
  if (def.unlockSpeedup) return `-${Math.round(def.unlockSpeedup * 100)}%`;
  if (def.safeValueScan) return '扫描';
  return '';
}

// Push the worn equipment into the systems it modifies (run speed, damage,
// unlock timers read the treasure getters directly).
function applyEquipmentEffects() {
  if (!player || !treasure) return;
  player.setSprintSpeedMultiplier(treasure.sprintSpeedMultiplier);
}

function updateEquipHud() {
  if (!dom.equipBlock || !dom.equipSlots || !treasure) return;
  const equipped = treasure.equipped || [];
  if (!equipped.some(Boolean)) {
    dom.equipBlock.hidden = true;
    equipUiKey = '';
    updateScanStatus();
    return;
  }
  const key = equipped
    .map((item) => (item ? `${item.equipId}:${item.id ?? ''}:${item.def.bagBonus || 0}` : '-'))
    .join('|');
  if (key !== equipUiKey) {
    equipUiKey = key;
    const fragment = document.createDocumentFragment();
    equipped.forEach((item, index) => {
      const slot = document.createElement('div');
      slot.className = 'equip-slot';
      slot.dataset.equipSlot = String(index);
      if (!item) {
        slot.classList.add('is-empty');
        const icon = document.createElement('span');
        icon.className = 'equip-slot-icon';
        icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
        const copy = document.createElement('span');
        copy.className = 'tool-slot-copy';
        const name = document.createElement('strong');
        name.textContent = '空装备栏';
        const hint = document.createElement('small');
        hint.textContent = '还能再装备一件';
        copy.append(name, hint);
        slot.append(icon, copy);
        slot.title = `装备栏 ${index + 1} · 空`;
        slot.setAttribute('aria-label', `装备栏 ${index + 1}：空`);
        fragment.appendChild(slot);
        return;
      }
      slot.style.setProperty('--tool-color', item.def.color);
      const icon = document.createElement('span');
      icon.className = 'equip-slot-icon';
      icon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${item.def.icon}</svg>`;
      const copy = document.createElement('span');
      copy.className = 'tool-slot-copy';
      const name = document.createElement('strong');
      name.textContent = item.def.name;
      const hint = document.createElement('small');
      hint.textContent = item.def.hint;
      copy.append(name, hint);
      const state = document.createElement('span');
      state.className = 'equip-slot-state';
      state.textContent = equipEffectLabel(item.def);
      slot.append(icon, copy, state);
      slot.title = `装备栏 ${index + 1} · ${item.def.name} · ${item.def.hint}`;
      slot.setAttribute('aria-label', `装备栏 ${index + 1}：${item.def.name}，${item.def.hint}`);
      fragment.appendChild(slot);
    });
    dom.equipSlots.replaceChildren(fragment);
  }
  dom.equipBlock.hidden = false;
  updateScanStatus();
}

function syncCapacityUI() {
  if (!treasure) return;
  const capacity = treasure.capacity;
  if (dom.roundCap) dom.roundCap.textContent = `/${capacity}`;
  if (dom.bagLede && !activeNpc) {
    dom.bagLede.textContent = `${capacity} 格背包；选中低价值小物后${isTouch ? '点“丢弃”' : '按 Q 丢弃'}，为新的发现腾出位置。头顶带感叹号的居民与贴墙的自动售卖机都收旧物换旧物；走到公园中央水池旁，还能投入小物许愿延长搜索时间。`;
  }
  if (dom.bagGrid) dom.bagGrid.setAttribute('aria-label', `${capacity}格背包`);
  if (dom.bagCount) {
    dom.bagCount.textContent = `${treasure.collected.length} / ${capacity}`;
  }
}

function updateToolBar() {
  if (!dom.toolHud || !dom.toolList || !treasure) return;
  const entries = TOOL_SLOTS
    .map((id) => {
      const def = TOOL_TYPES[id];
      const count = treasure.toolCounts?.[id] || 0;
      const hintText = id === 'firstAid' ? `回复 ${firstAidHealAmount(def)} 点生命` : def.hint;
      return { id, def, count, hintText };
    })
    .filter((entry) => entry.count > 0);
  const key = entries.map((entry) => `${entry.id}:${entry.count}:${entry.hintText}`).join('|');
  if (dom.toolLabel) dom.toolLabel.hidden = entries.length === 0;
  if (entries.length === 0) {
    toolUiKey = '';
    dom.toolList.replaceChildren();
    updateScanStatus();
    return;
  }
  if (key !== toolUiKey) {
    toolUiKey = key;
    const fragment = document.createDocumentFragment();
    for (const { id, def, count, hintText } of entries) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tool-slot';
      button.dataset.tool = id;
      button.style.setProperty('--tool-color', def.color);
      button.title = `${def.name} · ${hintText}`;
      button.setAttribute('aria-label', `${def.name}，${hintText}，剩余 ${count}，按数字 ${def.slot} 使用`);
      const kbd = document.createElement('kbd');
      kbd.textContent = String(def.slot);
      const icon = document.createElement('span');
      icon.className = 'tool-slot-icon';
      icon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${def.icon}</svg>`;
      const copy = document.createElement('span');
      copy.className = 'tool-slot-copy';
      const name = document.createElement('strong');
      name.textContent = def.name;
      const hint = document.createElement('small');
      hint.textContent = hintText;
      copy.append(name, hint);
      const countEl = document.createElement('span');
      countEl.className = 'tool-slot-count';
      countEl.textContent = `×${count}`;
      button.append(kbd, icon, copy, countEl);
      fragment.appendChild(button);
    }
    dom.toolList.replaceChildren(fragment);
  }
  updateScanStatus();
}

function useToolById(toolId, target = null) {
  if (!gameActive || !roundStarted || roundEnded || bagOpen || dialogueOpen || !treasure) return;
  const def = TOOL_TYPES[toolId];
  if (!def || (treasure.toolCounts?.[toolId] || 0) <= 0) return;
  if (toolId === 'firstAid') {
    if (health >= maxHealth) {
      // Never burn a kit at full health; keep it for a real hit.
      audio.uiClick();
      showToast('生命值已满 · 急救包先留着', 2200);
      return;
    }
    const healed = treasure.useTool(toolId, elapsedTime, target);
    if (!healed.ok) return;
    const before = health;
    health = Math.min(maxHealth, health + firstAidHealAmount(def));
    updateHealthHud();
    updateToolBar();
    pickupCue(2);
    showToast(`使用${def.name} · 生命 +${Math.round(health - before)}（${Math.round(health)} / ${maxHealth}）`, 2600);
    return;
  }
  let result = treasure.useTool(toolId, elapsedTime, target);
  if (!result.ok && result.reason === 'no-target' && isTouch && !target) {
    // On touch screens the toolbar is tapped directly: pick the closest
    // matching lock in reach instead of asking the player to aim first.
    const kind = toolId === 'secretKey' ? 'safe' : 'manhole';
    const nearby = nearestTappableContainer(kind, 0.2);
    if (nearby) result = treasure.useTool(toolId, elapsedTime, nearby);
  }
  if (!result.ok) {
    if (result.reason === 'no-target') {
      if (isTouch) {
        showToast(toolId === 'secretKey'
          ? '走到保险箱旁再点按保密钥匙，或直接点按锁住的保险箱'
          : '走到井盖旁再点按撬棍，或直接点按井盖', 2400);
      } else {
        showToast(toolId === 'secretKey' ? '先用准星对准保险箱，再按 1' : '先用准星对准井盖，再按 2', 2300);
      }
    }
    return;
  }
  if (toolId === 'scanner') {
    scannerRevealRemaining = SCANNER_REVEAL_SECONDS;
    updateToolBar();
    updateRoundHud();
    audio.uiClick();
    showToast('手持探测单元已启动 · 20 秒内在大地图与附近小地图标出撬棍与保密钥匙', 3000);
    return;
  }
  // The opened-container event on the next frame releases the movement lock
  // and announces which lock the tool bypassed.
  updateToolBar();
}

function updateHealthHud() {
  const value = Math.max(0, Math.round(health));
  const max = Math.max(0, Math.round(maxHealth));
  dom.healthValue.textContent = String(value);
  if (dom.healthMax) dom.healthMax.textContent = `/${max}`;
  const width = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  dom.healthFill.style.width = `${width}%`;
  dom.healthBlock.setAttribute('aria-valuenow', String(value));
  dom.healthBlock.setAttribute('aria-valuemax', String(max));
  dom.healthBlock.classList.toggle('is-low', max > 0 && value <= max * 0.3);
}

function flashDamage() {
  window.clearTimeout(damageFlashTimer);
  dom.damageVignette.classList.add('is-visible');
  dom.healthBlock.classList.remove('is-hit');
  void dom.healthBlock.offsetWidth;
  dom.healthBlock.classList.add('is-hit');
  damageFlashTimer = window.setTimeout(() => {
    dom.damageVignette.classList.remove('is-visible');
    dom.healthBlock.classList.remove('is-hit');
  }, 280);
}

function handlePlayerImpact({ type, sprinting, collider, afterVoidFall = false }) {
  if (!gameActive || !roundStarted || roundEnded || bagOpen || health <= 0) return;
  // A void fall always resolves through the fixed max-health penalty in
  // handleVoidRespawn; collisions while falling over the void (or on the
  // respawn frame) must not stack extra damage, knockback or drops on top.
  if (afterVoidFall) return;
  // Wall time keeps the invulnerability window stable even if a frame stalls.
  const now = performance.now() / 1000;
  if (now - lastImpactTime < DAMAGE_COOLDOWN) return;
  lastImpactTime = now;

  const base = type === 'car' ? CAR_DAMAGE : OBSTACLE_DAMAGE;
  // The thick cotton coat halves every hit (5 → 2.5, 15 → 7.5, sprint doubles).
  const coatMultiplier = treasure?.damageTakenMultiplier ?? 1;
  const damage = (sprinting ? base * SPRINT_DAMAGE_MULTIPLIER : base) * coatMultiplier;
  health = Math.max(0, health - damage);
  updateHealthHud();
  flashDamage();
  audio.impact(type === 'car' ? 1 : 0.45);

  // Only a moving car (type 'car'; parked cars report as 'obstacle') shakes
  // loose a handful of backpack items. Sky difficulty disables car-hit drops
  // entirely.
  const skyMode = Boolean(activeDifficulty().skyWorld);
  if (type === 'car' && !skyMode) dropRandomBagItemsOnCarHit();

  // A moving car physically launches the player. The direction is dominated by
  // the car's travel vector so the body carries forward with its momentum,
  // with only a small radial nudge away from the car's centre.
  if (type === 'car' && collider) {
    const awayX = player.pos.x - (collider.x ?? player.pos.x);
    const awayZ = player.pos.z - (collider.z ?? player.pos.z);
    const awayLength = Math.hypot(awayX, awayZ);
    let dirX = (collider.dirX ?? 0) * 1.5;
    let dirZ = (collider.dirZ ?? 0) * 1.5;
    if (awayLength > 0.001) {
      dirX += (awayX / awayLength) * 0.35;
      dirZ += (awayZ / awayLength) * 0.35;
    }
    if (Math.hypot(dirX, dirZ) < 0.01) {
      dirX = Math.sin(player.yaw);
      dirZ = Math.cos(player.yaw);
    }
    const carSpeed = Math.max(0, Math.min(12, collider.speed ?? 0));
    player.applyKnockback({
      dirX,
      dirZ,
      force: 7.2 + carSpeed * 1.05,
      lift: 5.7 + carSpeed * 0.22,
      stun: 0.95,
      ignoreCollider: collider,
    });
  }

  if (health <= 0) triggerPlayerCollapse();
}

function triggerPlayerCollapse() {
  if (roundEnded) return;
  // Collapsing forfeits the collapser's takings, not just this pickup.
  health = 0;
  if (treasure) {
    treasure.score = 0;
    updateRoundHud();
  }
  updateHealthHud();
  if (mp.active) reportCollapse();
  else endRound('health');
}

function handleVoidRespawn() {
  if (!gameActive || !roundStarted || roundEnded) return;
  const def = activeDifficulty();
  if (!def.skyWorld) return;
  const previousMaxHealth = maxHealth;
  skyMaxHealthPenalty += SKY_FALL_MAX_HEALTH_LOSS;
  applyDifficultyEffects();
  if (health > maxHealth) health = Math.max(0, maxHealth);
  updateHealthHud();
  if (maxHealth <= 0) {
    triggerPlayerCollapse();
    return;
  }
  flashDamage();
  audio.impact(0.6);
  const sprintLockedNow = maxHealth < SKY_LOW_MAX_HEALTH_THRESHOLD;
  const crossedLockThreshold = sprintLockedNow && previousMaxHealth >= SKY_LOW_MAX_HEALTH_THRESHOLD;
  showToast(
    crossedLockThreshold
      ? `坠落惩罚 · 生命上限 -${SKY_FALL_MAX_HEALTH_LOSS}（${maxHealth}）· 无法冲刺`
      : `坠落惩罚 · 生命上限 -${SKY_FALL_MAX_HEALTH_LOSS}（${maxHealth}）`,
    3000,
  );
}

function reportCollapse() {
  if (!mp.active || !roundStarted || roundEnded || mpCollapseSent) return;
  mpCollapseSent = true;
  mp.send('collapse', {});
}

function reportRoundComplete() {
  if (!roundStarted || roundEnded) return;
  if (mp.active) {
    if (mpCompleteSent) return;
    mpCompleteSent = true;
    mp.send('complete', {});
    return;
  }
  endRound('complete');
}

function paintScore(value) {
  dom.roundScore.textContent = formatValue(value);
  dom.roundScore.title = formatCurrency(value);
}

function stopScoreRoll() {
  if (scoreRollFrame) window.cancelAnimationFrame(scoreRollFrame);
  scoreRollFrame = 0;
  scoreRollAnimation = null;
}

function stepScoreRoll() {
  const animation = scoreRollAnimation;
  if (!animation) {
    scoreRollFrame = 0;
    return;
  }
  // Wall-clock progress keeps the roll duration honest even when a frame is
  // delayed; clamp so a stale rAF timestamp can never show a negative value.
  const elapsed = performance.now() - animation.start;
  const t = Math.min(1, Math.max(0, elapsed / animation.duration));
  const eased = 1 - (1 - t) ** 3;
  scoreDisplayValue = animation.from + (animation.to - animation.from) * eased;
  paintScore(Math.round(scoreDisplayValue));
  if (t < 1) {
    scoreRollFrame = window.requestAnimationFrame(stepScoreRoll);
  } else {
    scoreDisplayValue = animation.to;
    paintScore(animation.to);
    scoreRollAnimation = null;
    scoreRollFrame = 0;
  }
}

function setScoreDisplay(target, { instant = false } = {}) {
  const value = Math.max(0, Math.round(target));
  if (instant) {
    stopScoreRoll();
    scoreDisplayValue = value;
    paintScore(value);
    return;
  }
  // A per-second HUD refresh must not restart an animation that is already
  // heading for the same value.
  if (scoreRollAnimation && scoreRollAnimation.to === value) return;
  if (!scoreRollAnimation && Math.round(scoreDisplayValue) === value) {
    scoreDisplayValue = value;
    paintScore(value);
    return;
  }
  const from = scoreDisplayValue;
  const distance = Math.abs(value - from);
  if (distance < 0.5) {
    stopScoreRoll();
    scoreDisplayValue = value;
    paintScore(value);
    return;
  }
  // Longer jumps get a slightly longer roll so individual digits stay legible.
  const duration = Math.min(680, 380 + Math.log10(distance + 1) * 105);
  scoreRollAnimation = { from, to: value, start: performance.now(), duration };
  if (!scoreRollFrame) scoreRollFrame = window.requestAnimationFrame(stepScoreRoll);
}

function updateRoundHud({ instantScore = false } = {}) {
  if (!treasure) return;
  const seconds = Math.ceil(roundRemaining);
  const totalSeconds = mp.active && roundStarted
    ? Math.max(1, mp.totalSeconds())
    : ROUND_SECONDS + (treasure.wishExtension || 0);
  dom.roundTime.textContent = formatRoundTime(roundRemaining);
  if (dom.roundWishBonus) {
    const extension = treasure.wishExtension || 0;
    dom.roundWishBonus.hidden = extension <= 0;
    dom.roundWishBonus.textContent = extension > 0 ? `许愿 +${formatRoundTime(extension)}` : '';
  }
  setScoreDisplay(treasure.score, { instant: instantScore });
  dom.roundCount.textContent = String(treasure.collected.length);
  const diff = activeDifficulty();
  if (dom.roundDifficultyName) dom.roundDifficultyName.textContent = `${diff.name}难度`;
  if (dom.roundDifficultyCoef) dom.roundDifficultyCoef.textContent = `得分 ${formatCoefficient(diff.coefficient)}`;
  if (dom.roundDifficulty) {
    dom.roundDifficulty.dataset.difficulty = diff.id;
    dom.roundDifficulty.title = `${diff.name}难度：${diff.rulesText} · 最终得分系数 ${formatCoefficient(diff.coefficient)}`;
  }
  dom.roundProgress.style.width = `${Math.max(0, Math.min(100, (roundRemaining / totalSeconds) * 100))}%`;
  dom.roundHud.classList.toggle('is-urgent', roundRemaining <= 60 && roundRemaining > 0 && !roundEnded);
  hud?.setTreasureReveal(roundStarted && !roundEnded && roundRemaining <= 30);
  hud?.setScanActive(roundStarted && !roundEnded && scannerRevealRemaining > 0);
  updateScanStatus();
  lastRoundSecond = seconds;
}

function hidePickupPrompt() {
  dom.pickupPrompt.classList.remove('is-visible');
  dom.reticle.classList.remove('is-targeting');
  dom.collectBtn.classList.remove('is-visible');
  promptKey = '';
}

function showPickupPrompt({ key, action, name, value, keyLabel = 'E' }) {
  if (key === promptKey && dom.pickupPrompt.classList.contains('is-visible')) return;
  promptKey = key;
  dom.pickupKey.textContent = keyLabel;
  dom.pickupAction.textContent = action;
  dom.pickupName.textContent = name;
  dom.pickupValue.textContent = value;
  dom.collectBtn.textContent = action;
  dom.pickupPrompt.classList.add('is-visible');
  dom.reticle.classList.add('is-targeting');
  dom.collectBtn.classList.add('is-visible');
}

// ------------------------------------------------------ direct touch tapping

// A small ripple confirms where the finger landed: amber for something that
// can be touched right now, a faint ring for empty scenery.
function spawnTapRipple(clientX, clientY, hit) {
  const el = dom.tapRipple;
  if (!el) return;
  window.clearTimeout(tapRippleClearTimer);
  el.classList.remove('is-visible', 'is-hit', 'is-miss');
  el.style.left = `${clientX}px`;
  el.style.top = `${clientY}px`;
  // Force a style flush so the animation restarts on rapid consecutive taps.
  void el.offsetWidth;
  el.classList.add(hit ? 'is-hit' : 'is-miss', 'is-visible');
  tapRippleClearTimer = window.setTimeout(() => {
    el.classList.remove('is-visible');
  }, 600);
}

// Project a world point into CSS pixels relative to the viewport. Returns
// null when the point sits behind the camera.
function projectTapPoint(x, y, z, view) {
  const dx = x - tapCameraPos.x;
  const dy = y - tapCameraPos.y;
  const dz = z - tapCameraPos.z;
  const along = dx * tapCameraForward.x
    + dy * tapCameraForward.y
    + dz * tapCameraForward.z;
  if (along <= 0.12) return null;
  tapProject.set(x, y, z).project(camera);
  return {
    x: view.left + (tapProject.x * 0.5 + 0.5) * view.width,
    y: view.top + (0.5 - tapProject.y * 0.5) * view.height,
  };
}

function pointToSegmentDistance(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const lengthSq = vx * vx + vy * vy;
  let t = lengthSq > 1e-6 ? ((px - ax) * vx + (py - ay) * vy) / lengthSq : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

// 2D segment vs axis-aligned footprint test (slab method). Endpoints touching
// the box rim do not count, so a target standing flush against a wall is fine.
function segmentIntersectsFootprint(ax, az, bx, bz, minX, minZ, maxX, maxZ) {
  const dx = bx - ax;
  const dz = bz - az;
  let tMin = 0;
  let tMax = 1;
  if (Math.abs(dx) < 1e-9) {
    if (ax < minX || ax > maxX) return false;
  } else {
    let t1 = (minX - ax) / dx;
    let t2 = (maxX - ax) / dx;
    if (t1 > t2) { const swap = t1; t1 = t2; t2 = swap; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }
  if (Math.abs(dz) < 1e-9) {
    if (az < minZ || az > maxZ) return false;
  } else {
    let t1 = (minZ - az) / dz;
    let t2 = (maxZ - az) / dz;
    if (t1 > t2) { const swap = t1; t1 = t2; t2 = swap; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }
  return tMax > 1e-4 && tMin < 1 - 1e-4;
}

// Keeps a tap from reaching through a building wall or the fountain basin to
// something standing on the far side.
function tapLineBlocked(ax, az, bx, bz) {
  const colliders = city?.colliders;
  if (!colliders) return false;
  for (const collider of colliders) {
    if (collider.kind !== 'building' && collider.kind !== 'fountain') continue;
    if (segmentIntersectsFootprint(ax, az, bx, bz, collider.minX, collider.minZ, collider.maxX, collider.maxZ)) {
      return true;
    }
  }
  return false;
}

function nearestTappableContainer(kind, reach = 1) {
  if (!treasure || !player) return null;
  let best = null;
  let bestDistance = Infinity;
  for (const container of treasure.containers) {
    if (container.kind !== kind || container.opened || container.unlocking) continue;
    if (container === treasure.unlockingContainer) continue;
    const distance = Math.hypot(container.x - player.pos.x, container.z - player.pos.z);
    if (distance > container.interactRange + 0.05 + reach) continue;
    if (tapLineBlocked(player.pos.x, player.pos.z, container.x, container.z)) continue;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = container;
    }
  }
  return best;
}

// Resolve what a finger at (clientX, clientY) is pointing at. Every kind of
// interactable is projected into screen space and matched against the finger
// position, so no reticle alignment is needed. Returns null when the tap
// landed on empty scenery; otherwise `{ kind, inReach, ... }`.
function findTouchTarget(clientX, clientY) {
  if (!treasure || !player || !city) return null;
  const view = renderer.domElement.getBoundingClientRect();
  if (view.width <= 0 || view.height <= 0) return null;
  camera.updateMatrixWorld();
  camera.getWorldPosition(tapCameraPos);
  camera.getWorldDirection(tapCameraForward);
  const px = player.pos.x;
  const pz = player.pos.z;
  let best = null;
  let bestScore = Infinity;
  let nearestFar = null;
  let farScore = Infinity;

  const offerNear = (score, target) => {
    if (score <= 1 && score < bestScore) {
      bestScore = score;
      best = target;
    }
  };
  const offerFar = (score, target) => {
    if (score <= 1 && score < farScore) {
      farScore = score;
      nearestFar = target;
    }
  };

  // Ground loot and dropped items.
  const itemRange = SPAWN_RULES.itemInteractRange;
  for (const list of [treasure.items, treasure.droppedItems]) {
    if (!list) continue;
    for (const item of list) {
      if (item.collected || item.locked) continue;
      const p = projectTapPoint(item.x, item.baseY + 0.1, item.z, view);
      if (!p) continue;
      const d = Math.hypot(p.x - clientX, p.y - clientY);
      const reach = Math.hypot(item.x - px, item.z - pz);
      const inReach = reach <= itemRange
        && Math.abs(item.baseY - player.pos.y) <= 2.4
        && !tapLineBlocked(px, pz, item.x, item.z);
      if (inReach) {
        offerNear(d / 50, { kind: 'item', item, inReach: true });
      } else if (reach <= itemRange + 6) {
        offerFar(d / 68, { kind: 'item', item, inReach: false });
      }
    }
  }

  // Safes, parcels, trash cans and manhole covers.
  for (const container of treasure.containers) {
    if (container.opened || container.unlocking) continue;
    if (container === treasure.unlockingContainer) continue;
    const p = projectTapPoint(container.x, container.baseY + container.focusHeight, container.z, view);
    if (!p) continue;
    const d = Math.hypot(p.x - clientX, p.y - clientY);
    const reach = Math.hypot(container.x - px, container.z - pz);
    const radius = container.kind === 'manhole' ? 58 : 52;
    const inReach = reach <= container.interactRange + 0.05
      && Math.abs(container.baseY - player.pos.y) <= 2.4
      && !tapLineBlocked(px, pz, container.x, container.z);
    if (inReach) {
      offerNear(d / radius, { kind: 'container', container, inReach: true });
    } else if (reach <= container.interactRange + 6) {
      offerFar(d / (radius + 16), { kind: 'container', container, inReach: false });
    }
  }

  // Marked residents ("!" above their heads).
  for (const npc of pedestrians?.npcs || []) {
    if (!npc.trade || npc.traded || npc.talking) continue;
    if (!Number.isFinite(npc.x) || !Number.isFinite(npc.z)) continue;
    const scale = npc.scale || 1;
    const feet = projectTapPoint(npc.x, npc.level + 0.12, npc.z, view);
    const head = projectTapPoint(npc.x, npc.level + 1.75 * scale + 0.6, npc.z, view);
    if (!feet || !head) continue;
    const d = pointToSegmentDistance(clientX, clientY, feet.x, feet.y, head.x, head.y);
    const reach = Math.hypot(npc.x - px, npc.z - pz);
    const inReach = reach <= TRADE_RULES.interactRange + 0.05
      && Math.abs(npc.level - player.pos.y) <= 2.4
      && !tapLineBlocked(px, pz, npc.x, npc.z);
    if (inReach) {
      offerNear(d / 36, { kind: 'npc', npc, inReach: true });
    } else if (reach <= TRADE_RULES.interactRange + 6) {
      offerFar(d / 50, { kind: 'npc', npc, inReach: false });
    }
  }

  // Wall-hugging vending machines: match the projected front panel.
  const machineRange = VENDING_RULES.interactRange;
  for (const machine of vending?.machines || []) {
    if (!machine.trade || machine.traded || machine.talking) continue;
    const halfW = VENDING_RULES.width / 2;
    const alongX = machine.axis === 'x';
    const sideX = alongX ? 0 : halfW;
    const sideZ = alongX ? halfW : 0;
    const baseY = machine.baseY || 0;
    const topY = baseY + VENDING_RULES.height;
    const corners = [
      projectTapPoint(machine.frontX - sideX, baseY, machine.frontZ - sideZ, view),
      projectTapPoint(machine.frontX + sideX, baseY, machine.frontZ + sideZ, view),
      projectTapPoint(machine.frontX - sideX, topY, machine.frontZ - sideZ, view),
      projectTapPoint(machine.frontX + sideX, topY, machine.frontZ + sideZ, view),
    ];
    if (corners.some((corner) => !corner)) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const corner of corners) {
      minX = Math.min(minX, corner.x);
      maxX = Math.max(maxX, corner.x);
      minY = Math.min(minY, corner.y);
      maxY = Math.max(maxY, corner.y);
    }
    const dx = Math.max(minX - clientX, 0, clientX - maxX);
    const dy = Math.max(minY - clientY, 0, clientY - maxY);
    const d = Math.hypot(dx, dy);
    const reach = Math.hypot(machine.frontX - px, machine.frontZ - pz);
    const inReach = reach <= machineRange + 0.05
      && Math.abs(baseY - player.pos.y) <= 2.4
      && !tapLineBlocked(px, pz, machine.frontX, machine.frontZ);
    if (inReach) {
      // Inside the cabinet scores 0.32 so a small item right in front of it
      // still wins when the finger lands on that item.
      offerNear(0.32 + Math.min(1, d / 18) * 0.64, { kind: 'machine', machine, inReach: true });
    } else if (reach <= machineRange + 6) {
      offerFar(0.32 + Math.min(1, d / 26) * 0.64, { kind: 'machine', machine, inReach: false });
    }
  }

  // The central fountain: the basin reads as a wide ellipse on screen.
  const fountain = city.fountain;
  if (fountain) {
    const anchorY = 0.9;
    const center = projectTapPoint(fountain.x, anchorY, fountain.z, view);
    if (center) {
      tapCameraRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      let rx = tapCameraRight.x;
      let rz = tapCameraRight.z;
      const rightLength = Math.hypot(rx, rz) || 1;
      rx /= rightLength;
      rz /= rightLength;
      let fx = -rz;
      let fz = rx;
      if ((fountain.x - tapCameraPos.x) * fx + (fountain.z - tapCameraPos.z) * fz < 0) {
        fx = -fx;
        fz = -fz;
      }
      const radius = fountain.radius - 0.2;
      const sideEdge = projectTapPoint(fountain.x + rx * radius, anchorY, fountain.z + rz * radius, view);
      const farEdge = projectTapPoint(fountain.x + fx * radius, anchorY, fountain.z + fz * radius, view);
      const nearEdge = projectTapPoint(fountain.x - fx * radius, anchorY, fountain.z - fz * radius, view);
      if (sideEdge && farEdge && nearEdge) {
        const rxPx = Math.max(46, Math.hypot(sideEdge.x - center.x, sideEdge.y - center.y));
        const ryPx = Math.max(26, Math.max(Math.abs(farEdge.y - center.y), Math.abs(nearEdge.y - center.y)) + 12);
        const nx = (clientX - center.x) / rxPx;
        const ny = (clientY - center.y) / ryPx;
        const ellipse = Math.hypot(nx, ny);
        const reach = Math.hypot(fountain.x - px, fountain.z - pz);
        const inReach = reach <= WISH_RULES.interactRange + 0.05;
        if (inReach) {
          offerNear(0.42 + ellipse * 0.5, { kind: 'fountain', inReach: true });
        } else if (reach <= WISH_RULES.interactRange + 6) {
          offerFar(0.42 + ellipse * 0.5, { kind: 'fountain', inReach: false });
        }
      }
    }
  }

  return best || nearestFar;
}

// A direct tap: interact with whatever was touched, or tell the player to
// step closer when it is visible but out of reach.
function handleSceneTap(clientX, clientY) {
  if (!gameActive || !ready || !player || !treasure) return;
  if (bagOpen || dialogueOpen || mapOpen || equipSwapOpen || roundEnded || treasure.unlockingContainer) return;
  const hit = findTouchTarget(clientX, clientY);
  if (!hit) {
    spawnTapRipple(clientX, clientY, false);
    return;
  }
  spawnTapRipple(clientX, clientY, true);
  if (!hit.inReach) {
    audio.uiClick();
    showToast(hit.kind === 'fountain' ? '再靠近水池一些，就能投入小物许愿' : '再走近一点，才能碰到它', 1600);
    return;
  }
  navigator.vibrate?.(10);
  handleCollect(hit);
}

function updateSafeStatus(gameplay) {
  const container = gameplay && treasure ? treasure.unlockingContainer : null;
  if (!container) {
    if (safeCancelHold) resetSafeCancelHold();
    // No local unlock in progress (opened, cancelled, paused, bag/dialogue/map
    // open): silence the working sound immediately. Skip this on the intro
    // screen before any round has started, where the sound-lab dialog auditions
    // the work loops and the frame loop must not cut them off.
    if (gameActive || roundStarted) audio.stopUnlockWork();
    if (dom.safeStatus.classList.contains('is-visible')) {
      dom.safeStatus.classList.remove('is-visible');
      dom.safeStatus.setAttribute('aria-hidden', 'true');
    }
    return;
  }
  const progress = Math.max(0, Math.min(1, container.progress / container.duration));
  // Keep the kind-specific working sound (lock picking, crowbar scrape, …)
  // going while the local player waits out the unlock.
  audio.updateUnlockWork(container.kind, progress);
  const verb = container.kind === 'package' ? '开锁中'
    : container.kind === 'manhole' ? '撬开中'
      : container.kind === 'trash-can' ? '翻找中' : '解锁中';
  dom.safeStatus.classList.add('is-visible');
  dom.safeStatus.setAttribute('aria-hidden', 'false');
  dom.safeStatusLabel.textContent = `${container.label}${verb} · 原地等待`;
  dom.safeStatusTime.textContent = `${Math.max(0, container.duration - container.progress).toFixed(1)} 秒`;
  dom.safeStatusFill.style.width = `${progress * 100}%`;
  dom.safeStatusTrack.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
}

// Touch devices have no X key: holding the countdown card for two seconds
// cancels the standing unlock instead. Progress fills a coral strip along the
// bottom edge and the hint counts down so the press feels deliberate.
function clearSafeCancelTimer() {
  if (safeCancelTimer) {
    window.clearTimeout(safeCancelTimer);
    safeCancelTimer = 0;
  }
}

function resetSafeCancelHold() {
  const hold = safeCancelHold;
  safeCancelHold = null;
  clearSafeCancelTimer();
  dom.safeStatus.classList.remove('is-cancelling');
  dom.safeStatus.style.removeProperty('--cancel-hold');
  if (dom.safeStatusHint) dom.safeStatusHint.textContent = '长按弹窗 2 秒取消';
  if (hold?.pointerId != null) {
    try { dom.safeStatus.releasePointerCapture?.(hold.pointerId); } catch { /* ignore */ }
  }
}

function finishSafeCancelHold() {
  if (!safeCancelHold) return;
  const container = treasure?.unlockingContainer;
  if (!isTouch || !gameActive || !roundStarted || roundEnded || !container
    || bagOpen || dialogueOpen || mapOpen || equipSwapOpen) {
    resetSafeCancelHold();
    return;
  }
  const pointerId = safeCancelHold.pointerId;
  safeCancelHold = null;
  clearSafeCancelTimer();
  dom.safeStatus.classList.remove('is-cancelling');
  dom.safeStatus.style.removeProperty('--cancel-hold');
  if (dom.safeStatusHint) dom.safeStatusHint.textContent = '长按弹窗 2 秒取消';
  try { dom.safeStatus.releasePointerCapture?.(pointerId); } catch { /* ignore */ }
  navigator.vibrate?.(22);
  cancelUnlock();
}

function beginSafeCancelHold(event) {
  if (!isTouch || event.pointerType === 'mouse') return;
  if (safeCancelHold) return;
  if (!gameActive || !roundStarted || roundEnded || bagOpen || dialogueOpen || mapOpen || equipSwapOpen) return;
  if (!treasure?.unlockingContainer) return;
  event.preventDefault();
  event.stopPropagation();
  safeCancelHold = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    startedAt: performance.now(),
  };
  safeCancelTimer = window.setTimeout(finishSafeCancelHold, TOUCH_CANCEL_HOLD_MS);
  try { dom.safeStatus.setPointerCapture?.(event.pointerId); } catch { /* ignore */ }
  dom.safeStatus.classList.add('is-cancelling');
  dom.safeStatus.style.setProperty('--cancel-hold', '0');
  if (dom.safeStatusHint) dom.safeStatusHint.textContent = '长按弹窗 2 秒取消';
  navigator.vibrate?.(8);
}

function moveSafeCancelHold(event) {
  if (!safeCancelHold || event.pointerId !== safeCancelHold.pointerId) return;
  const distance = Math.hypot(event.clientX - safeCancelHold.startX, event.clientY - safeCancelHold.startY);
  if (distance > 26) {
    resetSafeCancelHold();
    return;
  }
  event.preventDefault();
}

function endSafeCancelHold(event) {
  if (!safeCancelHold || event.pointerId !== safeCancelHold.pointerId) return;
  event.preventDefault?.();
  resetSafeCancelHold();
}

function updateSafeCancelHold() {
  if (!safeCancelHold) return;
  const container = treasure?.unlockingContainer;
  if (!isTouch || !gameActive || !roundStarted || roundEnded || !container
    || bagOpen || dialogueOpen || mapOpen || equipSwapOpen) {
    resetSafeCancelHold();
    return;
  }
  const elapsed = Math.max(0, performance.now() - safeCancelHold.startedAt);
  const progress = Math.min(1, elapsed / TOUCH_CANCEL_HOLD_MS);
  dom.safeStatus.style.setProperty('--cancel-hold', progress.toFixed(3));
  if (dom.safeStatusHint) {
    const left = Math.max(0, TOUCH_CANCEL_HOLD_MS - elapsed) / 1000;
    dom.safeStatusHint.textContent = elapsed >= 400
      ? `继续按住 · 再 ${left.toFixed(1)} 秒取消`
      : '长按弹窗 2 秒取消';
  }
  if (elapsed >= TOUCH_CANCEL_HOLD_MS) finishSafeCancelHold();
}

function hideSafeScan() {
  if (!dom.safeScan) return;
  dom.safeScan.classList.remove('is-visible');
  dom.safeScan.setAttribute('aria-hidden', 'true');
  dom.reticle.classList.remove('is-scanning');
  safeScanKey = '';
}

function updateSafeScan(gameplay) {
  if (!dom.safeScan || !dom.safeScanValue) return;
  const safe = gameplay && treasure && treasure.hasSafeValueScanner ? treasure.scannedSafe : null;
  if (!safe) {
    if (dom.safeScan.classList.contains('is-visible')) hideSafeScan();
    return;
  }
  const approx = roundToSignificant(safe.totalValue, SCANNER_RULES.significantDigits);
  const text = `≈ ${approx.toLocaleString('en-US', { maximumFractionDigits: 1 })}${CURRENCY_MARK}`;
  const key = `${safe.id}:${text}`;
  if (key !== safeScanKey) {
    safeScanKey = key;
    dom.safeScanValue.textContent = text;
    dom.safeScan.setAttribute('aria-label', `小型扫描仪：保险箱内物品约值 ${text}`);
  }
  dom.safeScan.classList.add('is-visible');
  dom.safeScan.setAttribute('aria-hidden', 'false');
  dom.reticle.classList.add('is-scanning');
}

function updateInteractionPrompt(gameplay) {
  updateSafeStatus(gameplay);
  updateSafeScan(gameplay);
  if (!gameplay || !treasure || bagOpen || roundEnded) {
    hidePickupPrompt();
    return;
  }
  if (treasure.unlockingContainer) {
    hidePickupPrompt();
    return;
  }
  const item = treasure.focused;
  if (item) {
    const equipUniqueBlocked = item.isEquip && treasure.isUniqueEquipBlocked(item);
    const equipFull = item.isEquip && !treasure.hasFreeEquipSlot;
    showPickupPrompt({
      key: `item:${item.id}:${item.isEquip ? `${treasure.equipCount}:${equipUniqueBlocked ? 1 : 0}` : ''}`,
      action: item.isEquip ? (equipUniqueBlocked ? '已装备' : equipFull ? '替换' : '装备') : '拾取',
      name: item.def.name,
      value: item.isEquip
        ? (equipUniqueBlocked
          ? `不能同时装备两${item.def.unique}${item.def.name}`
          : equipFull
            ? `装备栏已满 · 按 E 选择替换（${item.def.hint}）`
            : `装备栏 · ${item.def.hint}`)
        : item.isTool
          ? `功能道具 · 按 ${item.def.slot} 使用`
          : `+${formatCurrency(item.def.value)}`,
    });
    return;
  }
  const container = treasure.focusedContainer;
  if (container) {
    if (container.requiresKey) {
      const keys = treasure.toolCounts?.secretKey || 0;
      showPickupPrompt({
        key: `${container.kind}:${container.id}:key:${keys > 0}`,
        action: '需要钥匙',
        name: container.label,
        value: keys > 0
          ? (isTouch ? '点按右侧保密钥匙或保险箱' : '按 1 使用保密钥匙')
          : '先找到保密钥匙',
        keyLabel: '1',
      });
      return;
    }
    if (container.requiresCrowbar) {
      const bars = treasure.toolCounts?.crowbar || 0;
      showPickupPrompt({
        key: `${container.kind}:${container.id}:crowbar:${bars > 0}`,
        action: '需要撬棍',
        name: container.label,
        value: bars > 0
          ? (isTouch ? '点按右侧撬棍或井盖' : '按 2 使用撬棍')
          : '先找到撬棍',
        keyLabel: '2',
      });
      return;
    }
    const isPackage = container.kind === 'package';
    const isManhole = container.kind === 'manhole';
    const isTrashCan = container.kind === 'trash-can';
    const waitSeconds = treasure.unlockDurationFor(container);
    showPickupPrompt({
      key: `${container.kind}:${container.id}:${waitSeconds}`,
      action: isManhole ? '撬开' : isPackage ? '开锁' : isTrashCan ? '翻找' : '开启',
      name: container.label,
      value: isPackage || isManhole || isTrashCan
        ? `固定 ${Math.round(waitSeconds)} 秒`
        : `约 ${Math.round(waitSeconds)} 秒`,
    });
    return;
  }
  if (talkTarget) {
    const machine = talkTarget.trade.isVending;
    showPickupPrompt({
      key: `npc:${talkTarget.npcIndex}:${talkTarget.trade.wantsTypeId}:${talkTarget.trade.offerTypeId}`,
      action: machine ? '使用' : '交谈',
      name: talkTarget.trade.name,
      value: machine
        ? `收「${talkTarget.trade.wantsDef.name}」· 换 1 枚封签胶囊${talkTarget.trade.singleTrade ? ' · 本机限换 1 次' : ''}`
        : `${talkTarget.trade.role} · 以物易物`,
    });
    return;
  }
  if (isNearFountain() && wishesLeft() > 0 && remainingWishExtension() > 0) {
    showPickupPrompt({
      key: `wish:${wishesLeft()}:${treasure.collected.length > 0 ? 'bag' : 'empty'}`,
      action: '许愿',
      name: '中央水池',
      value: treasure.collected.length > 0
        ? (isTouch
          ? `点按水池打开背包投入小物 · 剩 ${wishesLeft()} 次`
          : `按 E 打开背包投入小物 · 剩 ${wishesLeft()} 次`)
        : '背包里没有可投入的小物',
    });
    return;
  }
  hidePickupPrompt();
}

function showPickupFlash(item) {
  window.clearTimeout(pickupFlashTimer);
  dom.pickupFlash.textContent = item.isEquip
    ? `${item.def.name} · 已装备`
    : item.isTool
      ? `${item.def.name} · 已收入功能栏`
      : `+${formatCurrency(item.def.value)} · ${item.def.name}`;
  dom.pickupFlash.classList.remove('is-visible');
  // Force the short floating animation to restart on rapid consecutive picks.
  void dom.pickupFlash.offsetWidth;
  dom.pickupFlash.classList.add('is-visible');
  pickupFlashTimer = window.setTimeout(() => {
    dom.pickupFlash.classList.remove('is-visible');
  }, 1050);
}

function updateBagHint() {
  if (!treasure || !dom.bagHint) return;
  const selected = bagSelectedIndex >= 0 ? treasure.collected[bagSelectedIndex] : null;
  const trade = activeNpc?.trade || null;
  const wantedName = trade?.wantsDef?.name || '';
  const matches = Boolean(selected && trade && !activeNpc.traded
    && selected.typeId === trade.wantsTypeId);
  const nearFountain = !trade && isNearFountain();
  const left = wishesLeft();
  const extensionLeft = remainingWishExtension();
  const canWish = Boolean(selected) && nearFountain && left > 0 && extensionLeft > 0
    && !treasure.unlockingContainer && !pendingWishRequest;
  const discardHint = isTouch ? '点“丢弃”' : '按 Q 丢弃';

  if (trade) {
    const vending = Boolean(trade.isVending);
    const single = Boolean(trade.singleTrade);
    setBagActionLabel('提交');
    if (activeNpc.pendingTrade) {
      dom.bagSubmit.disabled = true;
      dom.bagSubmit.title = '等待队友与居民交换的确认…';
      dom.bagDiscard.disabled = true;
      dom.bagHint.textContent = `正在确认与${trade.name}的交换……`;
      return;
    }
    dom.bagSubmit.disabled = !matches;
    dom.bagSubmit.title = activeNpc.traded
      ? (vending ? '这台机器只换一次，已经用完了' : '这次交换已经完成了')
      : !selected
        ? `先在背包里选中${wantedName}`
        : matches
          ? (vending
            ? `把${wantedName}投进${trade.name}，换走一枚封签胶囊${single ? '（本机限换 1 次）' : ''}`
            : `把${wantedName}交给${trade.name}，换走对方答应的东西`)
          : `${tradeSubject(trade)}要的是${wantedName}，不是${selected.def.name}`;
    if (activeNpc.traded) {
      dom.bagHint.textContent = vending
        ? '这台机器只换一次 · 交换完成，关闭背包即可离开'
        : '交换完成 · 关闭背包即可继续寻找';
    } else if (vending && activeNpc.received && !matches) {
      const received = activeNpc.received;
      dom.bagHint.textContent = hasWantedItem(activeNpc)
        ? `已换到${received.def.name} · 机器不限次数：再选中${wantedName}可继续投入，或关闭背包离开`
        : `已换到${received.def.name} · 背包里没有更多${wantedName}了 · 关闭背包离开`;
    } else if (selected) {
      dom.bagHint.textContent = matches
        ? `已选：${selected.def.name} · 点击“提交”完成交换${single ? '（本机限换 1 次）' : ''} · ${discardHint}`
        : `已选：${selected.def.name} · ${tradeSubject(trade)}要的是${wantedName} · ${discardHint}`;
    } else if (!hasWantedItem(activeNpc)) {
      dom.bagHint.textContent = `${tradeSubject(trade)}想要${wantedName} · 你暂时没有 · 关闭背包去街上找找`;
    } else {
      dom.bagHint.textContent = single
        ? `选中背包里的${wantedName}，再点击“提交”换走对方的东西 · 本机只换 1 次`
        : `选中背包里的${wantedName}，再点击“提交”换走对方的东西`;
    }
  } else if (nearFountain) {
    setBagActionLabel('许愿');
    dom.bagSubmit.disabled = !canWish;
    dom.bagSubmit.title = left <= 0 || extensionLeft <= 0
      ? '本轮许愿次数或延长额度已用完'
      : selected
        ? '投入选中的小物许愿 · 价值越高，回应概率与时长越高'
        : '先在背包里选中一件要投入的小物';
    if (pendingWishRequest) {
      dom.bagHint.textContent = '正在向中央水池许愿……';
    } else if (selected) {
      let text = `已选：${selected.def.name} · ${formatCurrency(selected.def.value)} · ${discardHint} · 再次点击取消`;
      if (canWish) {
        const preview = wishPreview(selected.def.value, extensionLeft, wishSecondsScale());
        text = `已选：${selected.def.name} · ${formatCurrency(selected.def.value)} · 许愿 ${Math.round(preview.chance * 100)}% 概率回应，约 +${preview.seconds} 秒 · ${discardHint}`;
      } else if (treasure.unlockingContainer) {
        text = isTouch
          ? '正在开启容器 · 长按读秒弹窗 2 秒取消后再来许愿'
          : '正在开启容器 · 先按 X 取消，再来许愿';
      } else if (left <= 0 || extensionLeft <= 0) {
        text = `已选：${selected.def.name} · ${formatCurrency(selected.def.value)} · 本轮许愿次数或延长额度已用完 · ${discardHint}`;
      }
      dom.bagHint.textContent = text;
    } else if (left > 0 && extensionLeft > 0) {
      const maxMinutes = Math.max(1, Math.round(wishMaxExtension() / 60));
      const coopNote = mp.active ? '（双人模式为单人时长的一半）' : '';
      dom.bagHint.textContent = `中央水池 · 选中一件小物后点击“许愿”投入 · 剩 ${left} 次 · 两次合计最多延长 ${maxMinutes} 分钟${coopNote}`;
    } else {
      dom.bagHint.textContent = '中央水池 · 本轮许愿次数或延长额度已用完';
    }
  } else {
    setBagActionLabel('提交');
    dom.bagSubmit.disabled = true;
    dom.bagSubmit.title = '走到公园中央水池旁许愿，或与带感叹号的人交谈后提交交换';
    if (selected) {
      dom.bagHint.textContent = `已选：${selected.def.name} · ${formatCurrency(selected.def.value)} · ${discardHint} · 再次点击取消`;
    } else if (treasure.collected.length >= treasure.capacity) {
      dom.bagHint.textContent = isTouch
        ? '背包已满 · 点击选中小物，再点“丢弃”腾出格子'
        : '背包已满 · 方向键或点击选中小物，再按 Q 丢弃';
    } else {
      dom.bagHint.textContent = isTouch
        ? '点击选中一件小物 · 选中后可点“丢弃”放回脚下'
        : '方向键或点击选中 · 按 Q 丢弃低价值小物';
    }
  }
  if (dom.bagDiscard) dom.bagDiscard.disabled = !selected;
}

function renderBag() {
  if (!treasure) return;
  const capacity = treasure.capacity;
  dom.bagScore.textContent = formatValue(treasure.score);
  dom.bagCount.textContent = `${treasure.collected.length} / ${capacity}`;
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < capacity; i++) {
    const slot = document.createElement('div');
    slot.className = 'bag-slot';
    slot.dataset.index = String(i + 1).padStart(2, '0');
    slot.dataset.slotIndex = String(i);
    const item = treasure.collected[i];
    if (!item) {
      slot.classList.add('is-empty');
    } else {
      slot.classList.add('has-item');
      if (i === bagSelectedIndex) slot.classList.add('is-selected');
      if (item.def.value >= 400) slot.classList.add('is-rare');
      slot.style.setProperty('--item-color', item.def.color);
      slot.title = `${item.def.name} · ${formatCurrency(item.def.value)}`;
      slot.setAttribute('aria-label', slot.title);
      slot.setAttribute('aria-selected', String(i === bagSelectedIndex));
      slot.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${item.def.icon}</svg><span class="slot-points">+${formatValueCompact(item.def.value)}</span><span class="slot-name">${item.def.name}</span>`;
    }
    fragment.appendChild(slot);
  }
  dom.bagGrid.replaceChildren(fragment);
  updateBagHint();
}

function selectBagSlot(index) {
  if (!bagOpen || !treasure) return;
  if (!Number.isInteger(index) || index < 0 || index >= treasure.collected.length) return;
  // Clicking the already-selected slot clears the focus.
  bagSelectedIndex = bagSelectedIndex === index ? -1 : index;
  renderBag();
}

function moveBagSelection(dx, dy) {
  if (!bagOpen || !treasure || treasure.collected.length === 0) return;
  if (bagSelectedIndex < 0) {
    bagSelectedIndex = 0;
  } else {
    const next = bagSelectedIndex + dx + dy * 10;
    if (next < 0 || next >= treasure.collected.length) return;
    bagSelectedIndex = next;
  }
  renderBag();
}

function findDropSpot(extraDrops = []) {
  const fx = -Math.sin(player.yaw);
  const fz = -Math.cos(player.yaw);
  const rx = Math.cos(player.yaw);
  const rz = -Math.sin(player.yaw);
  const px = player.pos.x;
  const pz = player.pos.z;
  const angles = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2,
    3 * Math.PI / 4, -3 * Math.PI / 4, Math.PI];
  const radii = [0.85, 1.2, 1.55, 0.6, 1.9];
  const valid = (x, z, allowRoad) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (Math.abs(x) > 214 || Math.abs(z) > 214) return false;
    const surface = city.surfaceInfoAt(x, z);
    if (surface.height == null) return false;
    if (surface.type === 'crosswalk') return false;
    if (!allowRoad && surface.type === 'road') return false;
    for (const collider of city.colliders) {
      if (x > collider.minX - 0.22 && x < collider.maxX + 0.22
        && z > collider.minZ - 0.22 && z < collider.maxZ + 0.22) {
        return false;
      }
    }
    return true;
  };
  // Keep several dropped items from piling up on one point: measure the gap to
  // every other uncollected drop already on the ground.
  const clearance = (x, z) => {
    let min = Infinity;
    for (const drop of treasure?.droppedItems || []) {
      if (drop.collected) continue;
      const distance = Math.hypot(x - drop.x, z - drop.z);
      if (distance < min) min = distance;
    }
    for (const drop of extraDrops) {
      const distance = Math.hypot(x - drop.x, z - drop.z);
      if (distance < min) min = distance;
    }
    return min;
  };
  const makeSpot = (x, z, angle) => {
    const groundY = city.surfaceHeightAt(x, z);
    return {
      x,
      z,
      y: (groundY == null ? 0 : groundY) + 0.02,
      yaw: player.yaw + 0.6 + angle * 0.4,
    };
  };
  // Scatter around the player: first look for pavement spots that leave room
  // for other drops, then relax onto the road / tighter gaps, and finally pick
  // whichever candidate is farthest from existing drops.
  for (const allowRoad of [false, true]) {
    for (const minGap of [0.55, 0.34]) {
      for (const radius of radii) {
        for (const angle of angles) {
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const x = px + (fx * cos + rx * sin) * radius;
          const z = pz + (fz * cos + rz * sin) * radius;
          if (!valid(x, z, allowRoad)) continue;
          if (clearance(x, z) < minGap) continue;
          return makeSpot(x, z, angle);
        }
      }
    }
  }
  let best = null;
  let bestClearance = -Infinity;
  for (const radius of radii) {
    for (const angle of angles) {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const x = px + (fx * cos + rx * sin) * radius;
      const z = pz + (fz * cos + rz * sin) * radius;
      if (!valid(x, z, true)) continue;
      const gap = clearance(x, z);
      if (gap > bestClearance) {
        bestClearance = gap;
        best = makeSpot(x, z, angle);
      }
    }
  }
  if (best) return best;
  const safeX = Number.isFinite(player.lastSafeX) ? player.lastSafeX : city.spawn.x;
  const safeZ = Number.isFinite(player.lastSafeZ) ? player.lastSafeZ : city.spawn.z;
  if (valid(safeX, safeZ, true)) return makeSpot(safeX, safeZ, 0);
  const spawnHeight = city.surfaceHeightAt(city.spawn.x, city.spawn.z);
  return {
    x: city.spawn.x,
    z: city.spawn.z,
    y: (spawnHeight == null ? 0 : spawnHeight) + 0.02,
    yaw: player.yaw,
  };
}

// A moving car knocks up to five random backpack trinkets loose. Each drop
// reuses the regular at-feet placement (so co-op mirrors it through the server
// and the items stay pickable); dropped items are display/pickup objects only
// and are never registered as colliders, so cars and walking are unaffected.
function dropRandomBagItemsOnCarHit(count = CAR_HIT_DROP_COUNT) {
  if (!treasure || !Array.isArray(treasure.collected)) return [];
  const total = treasure.collected.length;
  const dropCount = Math.min(count, total);
  if (dropCount <= 0) return [];
  const indices = Array.from({ length: total }, (_, index) => index);
  for (let i = 0; i < dropCount; i += 1) {
    const j = i + Math.floor(Math.random() * (total - i));
    const swap = indices[i];
    indices[i] = indices[j];
    indices[j] = swap;
  }
  // Remove from the highest slot first so earlier indices remain valid.
  const picks = indices.slice(0, dropCount).sort((a, b) => b - a);
  const extraDrops = [];
  const dropped = [];
  for (const index of picks) {
    const item = treasure.discardAt(index);
    if (!item) continue;
    dropItemAtFeet(item.typeId, extraDrops);
    dropped.push(item);
  }
  if (dropped.length > 0) {
    bagSelectedIndex = -1;
    if (bagOpen) renderBag();
    updateRoundHud();
    if (mp.active) sendBagUpdate();
    showToast(`被车撞到 · 背包里掉出了 ${dropped.length} 件物品，散落在脚边可以捡回`, 3000);
  }
  return dropped;
}

// Set one item down at the player's feet. In co-op the server assigns the
// shared drop id and mirrors it to the partner via `worldDrop`; in solo the
// dropped item is created locally. `extraDrops` lets a batch of drops reserve
// spots that have not arrived back from the server yet.
function dropItemAtFeet(typeId, extraDrops = []) {
  const spot = findDropSpot(extraDrops);
  const drop = { typeId, x: spot.x, z: spot.z, y: spot.y, yaw: spot.yaw };
  if (mp.active) {
    mp.send('drop', drop);
  } else {
    treasure.addDroppedItem({ ...drop, slot: null });
  }
  extraDrops.push(drop);
  return drop;
}

function discardSelectedBagItem() {
  if (!bagOpen || !treasure) return;
  if (activeNpc?.pendingTrade || pendingWishRequest) return;
  const selected = treasure.collected[bagSelectedIndex];
  if (!selected) return;
  // Discarding respawns the item beside the player's feet instead of
  // destroying it, in both solo and co-op. Anyone can pick it up again; in
  // co-op this is also how items are handed over to the teammate.
  const droppedItem = treasure.discardAt(bagSelectedIndex);
  if (!droppedItem) return;
  bagSelectedIndex = Math.min(bagSelectedIndex, treasure.collected.length - 1);
  if (treasure.collected.length === 0) bagSelectedIndex = -1;
  dropItemAtFeet(droppedItem.typeId);
  if (mp.active) {
    showToast(`已把 ${droppedItem.def.name} 放在脚下 · 靠近即可捡走，队友也能直接捡`, 2800);
    sendBagUpdate();
  } else {
    showToast(`已把 ${droppedItem.def.name} 放在脚下 · 靠近按 E 可以重新捡起`, 2600);
  }
  renderBag();
  updateRoundHud();
  audio.uiClick();
}

// ---------------------------------------------------- two-slot equipment bar

function renderEquipSwap() {
  if (!dom.equipSwapChoices || !treasure) return;
  const fragment = document.createDocumentFragment();
  (treasure.equipped || []).forEach((item, index) => {
    if (!item) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'equip-swap-option';
    button.dataset.equipSlot = String(index);
    button.style.setProperty('--tool-color', item.def.color);
    const kbd = document.createElement('kbd');
    kbd.textContent = String(index + 1);
    const icon = document.createElement('span');
    icon.className = 'equip-slot-icon';
    icon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${item.def.icon}</svg>`;
    const copy = document.createElement('span');
    copy.className = 'tool-slot-copy';
    const name = document.createElement('strong');
    name.textContent = item.def.name;
    const hint = document.createElement('small');
    hint.textContent = `装备栏 ${index + 1} · ${item.def.hint}`;
    copy.append(name, hint);
    const state = document.createElement('span');
    state.className = 'equip-slot-state';
    state.textContent = '替换';
    button.append(kbd, icon, copy, state);
    button.setAttribute('aria-label', `用${equipSwapCandidate?.def.name || '新装备'}替换装备栏 ${index + 1} 的${item.def.name}`);
    fragment.appendChild(button);
  });
  dom.equipSwapChoices.replaceChildren(fragment);
}

function openEquipSwap(item) {
  if (!item || !item.isEquip || item.collected || equipSwapOpen) return;
  if (!gameActive || !roundStarted || roundEnded || !treasure || treasure.hasFreeEquipSlot) return;
  if (treasure.isUniqueEquipBlocked(item)) return;
  equipSwapOpen = true;
  equipSwapCandidate = item;
  equipSwapPauseStartedAt = mp.active && roundStarted && !roundEnded ? performance.now() : 0;
  hidePickupPrompt();
  player.setTouchMove(0, 0);
  dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
  player.setActive(false);
  renderEquipSwap();
  dom.equipSwap.hidden = false;
  audio.uiClick();
  if (document.pointerLockElement) {
    uiReleasedLock = true;
    document.exitPointerLock();
  }
  window.setTimeout(() => dom.equipSwapChoices?.querySelector('button')?.focus({ preventScroll: true }), 40);
}

function closeEquipSwap({ resume = true } = {}) {
  if (!equipSwapOpen) return;
  const pauseElapsed = equipSwapPauseStartedAt ? performance.now() - equipSwapPauseStartedAt : 0;
  equipSwapPauseStartedAt = 0;
  equipSwapOpen = false;
  equipSwapCandidate = null;
  dom.equipSwap.hidden = true;
  hidePickupPrompt();
  if (mp.active && roundStarted && !roundEnded && pauseElapsed > 80) {
    mp.send('refund', { ms: Math.round(pauseElapsed) });
    showToast(`选择替换装备期间联机计时仍在继续 · 已补回 ${((pauseElapsed / 2) / 1000).toFixed(1)} 秒`, 2600);
  }
  if (resume && gameActive && !roundEnded) {
    player.setActive(true);
    if (!isTouch) {
      lookGuard.prime();
      requestPointerLock();
    }
  }
}

function chooseEquipSwapSlot(slotIndex) {
  if (!equipSwapOpen || !treasure) return;
  const item = equipSwapCandidate;
  const slot = Math.trunc(Number(slotIndex));
  closeEquipSwap({ resume: false });
  if (!item || item.collected || slot < 0 || slot >= EQUIP_SLOTS) {
    if (item?.collected) showToast(`${item.def.name}已经被队友先拿走了`, 2600);
    if (gameActive && !roundEnded) {
      player.setActive(true);
      if (!isTouch) {
        lookGuard.prime();
        requestPointerLock();
      }
    }
    return;
  }
  const result = treasure.equipToSlot(item, slot);
  if (!result) {
    if (item.def?.unique && treasure.isUniqueEquipBlocked(item)) {
      showToast(`已经装备了${item.def.name} · 不能同时装备两${item.def.unique}${item.def.name}`, 2800);
    }
    if (gameActive && !roundEnded) {
      player.setActive(true);
      if (!isTouch) {
        lookGuard.prime();
        requestPointerLock();
      }
    }
    return;
  }
  const extraDrops = [];
  if (result.replaced) dropItemAtFeet(result.replaced.typeId, extraDrops);
  const droppedNames = [];
  for (const overflow of result.overflow) {
    dropItemAtFeet(overflow.typeId, extraDrops);
    droppedNames.push(overflow.def.name);
  }
  pickupCue(3);
  applyEquipmentEffects();
  updateRoundHud();
  showPickupFlash(item);
  updateEquipHud();
  syncCapacityUI();
  updateBagHint();
  if (mp.active) {
    mp.send('pickup', { itemId: item.id, kind: 'equip' });
    sendBagUpdate();
  }
  let message = `${item.def.name}已装备`;
  if (result.replaced) message += ` · 替换下${result.replaced.def.name}（已放在脚下）`;
  if (result.overflow.length > 0) {
    message += ` · 背包缩减至 ${result.capacity} 格，自动放下 ${result.overflow.length} 件小物（${droppedNames.join('、')}）`;
  }
  showToast(message, 4600);
  if (gameActive && !roundEnded) {
    player.setActive(true);
    if (!isTouch) {
      lookGuard.prime();
      requestPointerLock();
    }
  }
}

function renderNpcDialog() {
  if (!dom.npcDialog || !treasure) return;
  if (!activeNpc?.trade) {
    dom.npcDialog.hidden = true;
    dom.backpackCard?.classList.remove('is-trading');
    if (dom.bagKicker) dom.bagKicker.textContent = 'INVENTORY / 局内背包';
    if (dom.bagTitle) dom.bagTitle.textContent = '今晚拾获';
    if (dom.bagClose) dom.bagClose.innerHTML = '继续寻找 <kbd>B</kbd>';
    if (dom.bagLede) {
      dom.bagLede.textContent = `${treasure.capacity} 格背包；选中低价值小物后按 Q 丢弃，为新的发现腾出位置。头顶带感叹号的居民与贴墙的自动售卖机都收旧物换旧物；走到公园中央水池旁，还能投入小物许愿延长搜索时间。`;
    }
    return;
  }
  const trade = activeNpc.trade;
  const isVending = Boolean(trade.isVending);
  const single = Boolean(trade.singleTrade);
  // Residents trade once per round, so their "done" flag sticks. Vending
  // machines whose value gap exceeds the balance threshold also trade once;
  // the rest trade without limit, and `received` only remembers the latest
  // capsule for this bag session and is cleared when the bag closes.
  const showResult = isVending ? Boolean(activeNpc.received) : activeNpc.traded;
  const wantedName = trade.wantsDef.name;
  dom.npcDialog.hidden = false;
  dom.backpackCard?.classList.add('is-trading');
  if (dom.bagKicker) dom.bagKicker.textContent = 'EXCHANGE / 以物易物';
  if (dom.bagTitle) dom.bagTitle.textContent = isVending ? '投币口 · 以物易物' : '以物易物';
  if (dom.bagClose) dom.bagClose.innerHTML = isVending ? '离开机器 <kbd>B</kbd>' : '结束交谈 <kbd>B</kbd>';
  if (dom.npcDialogKicker) {
    dom.npcDialogKicker.textContent = isVending ? 'VENDING / 自动售卖机' : 'TRADER / 交换对象';
  }
  if (dom.bagLede) {
    if (isVending) {
      const gapText = String(VENDING_RULES.singleTradeValueGap);
      dom.bagLede.textContent = showResult
        ? (single
          ? `${tradeSubject(trade)}收下了${wantedName}，封签胶囊里的东西已经落进背包。这台机器的价值差超过 ${gapText}，本局只换一次，已经用完了。`
          : `${tradeSubject(trade)}收下了${wantedName}，封签胶囊里的东西已经落进背包。机器不限次数，还可以继续投。`)
        : (single
          ? `${tradeSubject(trade)}只收${wantedName}，换出一枚不知道内容的封签胶囊。这台机器的索取与回礼价值差超过 ${gapText}，本局只能换一次。`
          : `${tradeSubject(trade)}只收${wantedName}，换出一枚不知道内容的封签胶囊。不限交换次数，机器不按价值估价：拆开可能亏损，也可能捡到宝贝。`);
    } else {
      dom.bagLede.textContent = activeNpc.traded
        ? `${tradeSubject(trade)}收下了${wantedName}，换给你的东西已经放进背包。`
        : `${tradeSubject(trade)}想用一件东西换你的${wantedName}。对方不肯先说那值多少——只能从描述里判断。`;
    }
  }
  dom.npcAvatar.textContent = trade.avatar;
  dom.npcName.textContent = trade.name;
  dom.npcRole.textContent = trade.role;
  dom.npcWantIcon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${trade.wantsDef.icon}</svg>`;
  dom.npcWantName.textContent = wantedName;
  if (showResult) {
    dom.npcOffer.textContent = trade.thanks;
    const received = activeNpc.received;
    dom.npcNote.textContent = received
      ? (isVending
        ? (single
          ? `已换到${received.def.name}（${formatCurrency(received.def.value)}）· 本机限换 1 次，已经用完了`
          : `已换到${received.def.name}（${formatCurrency(received.def.value)}）· 机器不限次数，可继续投入${wantedName}`)
        : `交换完成 · 你换到了${received.def.name}（${formatCurrency(received.def.value)}）`)
      : (isVending ? '刚刚完成了一次交换' : '这次交换已经完成了');
  } else {
    dom.npcOffer.textContent = trade.offerLine;
    if (isVending) {
      dom.npcNote.textContent = hasWantedItem(activeNpc)
        ? `搜索计时暂停 · 选中${wantedName}后点击“提交”，投进机器 · ${single ? '本机限换 1 次' : '不限次数'}`
        : `搜索计时暂停 · 你暂时没有${wantedName}；这台机器只认这一件`;
    } else {
      dom.npcNote.textContent = hasWantedItem(activeNpc)
        ? `交谈期间搜索计时暂停 · 选中${wantedName}后点击“提交”`
        : `交谈期间搜索计时暂停 · 你暂时没有${wantedName}，可以先去找找`;
    }
  }
}

// Submit the selected bag item to the trader currently in conversation. The
// trader only accepts the exact trinket they asked for; the item they hand back
// was described only in dialogue, never priced.
function submitSelectedBagItem() {
  if (!gameActive || !roundStarted || roundEnded || !bagOpen || !treasure) return;
  if (!activeNpc?.trade) {
    audio.uiClick();
    showToast('先和头顶带感叹号的人交谈，才能在背包里提交交换', 2800);
    return;
  }
  if (activeNpc.traded) {
    audio.uiClick();
    showToast(activeNpc.trade?.isVending ? '这台机器只换一次，已经用完了' : '这次交换已经完成了', 2200);
    return;
  }
  const trade = activeNpc.trade;
  const selected = treasure.collected[bagSelectedIndex];
  if (!selected) {
    audio.uiClick();
    showToast(`先在背包里选中${trade.wantsDef.name}`, 2400);
    return;
  }
  if (selected.typeId !== trade.wantsTypeId) {
    audio.uiClick();
    showToast(`${tradeSubject(trade)}要的是${trade.wantsDef.name}，不是${selected.def.name}`, 2800);
    return;
  }
  if (mp.active && !trade.isVending) {
    // Shared world: each resident trades once per round for the whole team.
    // Ask the server first so both players cannot claim the same resident.
    if (activeNpc.pendingTrade || pendingNpcRequest) return;
    const request = {
      npcIndex: activeNpc.npcIndex,
      bagIndex: bagSelectedIndex,
      wantsTypeId: trade.wantsTypeId,
      offerTypeId: trade.offerTypeId,
    };
    activeNpc.pendingTrade = true;
    pendingNpcRequest = { ...request, npc: activeNpc, trade };
    mp.send('npcTrade', request);
    updateBagHint();
    return;
  }
  const result = treasure.acceptTrade(bagSelectedIndex, trade.offerTypeId);
  if (!result) return;
  bagSelectedIndex = treasure.collected.length - 1;
  if (!trade.isVending || trade.singleTrade) {
    activeNpc.traded = true;
    activeNpc.talking = false;
    if (activeNpc.marker) activeNpc.marker.visible = false;
  }
  activeNpc.received = result.received;
  audio.trade();
  renderBag();
  renderNpcDialog();
  updateRoundHud();
  showToast(
    `以物易物完成 · 你换到了${result.received.def.name} · ${formatCurrency(result.received.def.value)}${trade.isVending && trade.singleTrade ? ' · 本机限换 1 次，已用完' : ''}`,
    4200,
  );
  sendBagUpdate();
}

// Offer the selected bag item to the central fountain. The offering leaves the
// bag either way; only a successful wish adds search time, capped at the
// round's two-minute allowance.
function wishSelectedBagItem() {
  if (!gameActive || !roundStarted || roundEnded || !bagOpen || !treasure) return;
  if (activeNpc?.trade) return;
  if (!isNearFountain()) {
    audio.uiClick();
    showToast('需要走到公园中央水池旁，才能投入许愿', 2800);
    return;
  }
  if (treasure.unlockingContainer) {
    showToast(isTouch
      ? '正在开启容器 · 长按读秒弹窗 2 秒取消后再来许愿'
      : '正在开启容器 · 先按 X 取消，再来许愿', 2600);
    return;
  }
  if (wishesLeft() <= 0 || remainingWishExtension() <= 0) {
    audio.uiClick();
    showToast(`中央水池的愿望已用完 · 本轮最多投入 ${WISH_RULES.limit} 次，合计延长 ${wishMaxExtension()} 秒`, 3200);
    return;
  }
  const selected = treasure.collected[bagSelectedIndex];
  if (!selected) {
    audio.uiClick();
    showToast('先在背包里选中一件要投入的小物', 2400);
    return;
  }
  if (mp.active) {
    // Shared fountain: the server rolls the wish and extends the team clock.
    if (pendingWishRequest) return;
    pendingWishRequest = {
      bagIndex: bagSelectedIndex,
      typeId: selected.typeId,
      name: selected.def.name,
    };
    mp.send('wish', {
      bagIndex: bagSelectedIndex,
      typeId: selected.typeId,
      value: selected.def.value,
    });
    updateBagHint();
    return;
  }
  const result = treasure.wishAt(bagSelectedIndex);
  if (!result.ok) {
    audio.uiClick();
    showToast(result.reason === 'empty'
      ? '先在背包里选中一件要投入的小物'
      : '本轮许愿次数或延长额度已用完', 2600);
    return;
  }
  bagSelectedIndex = -1;
  if (result.success) {
    roundRemaining = Math.min(
      ROUND_SECONDS + WISH_RULES.maxExtension,
      roundRemaining + result.seconds,
    );
    audio.wish(true);
    showToast(
      `晚风回应了愿望 · ${result.item.def.name}换来 ${result.seconds} 秒 · 累计 +${treasure.wishExtension} 秒 · 剩余 ${formatRoundTime(roundRemaining)}`,
      4200,
    );
  } else {
    audio.wish(false);
    showToast(`水面沉默了一会儿 · ${result.item.def.name}沉入池底，搜索时间没有变化`, 3600);
  }
  renderBag();
  updateRoundHud();
}

// The single bag action button is contextual: trade submission while talking
// to a marked resident, the fountain wish while in range of the fountain.
function performBagAction() {
  if (activeNpc?.trade) {
    submitSelectedBagItem();
    return;
  }
  if (isNearFountain()) {
    wishSelectedBagItem();
    return;
  }
  audio.uiClick();
  showToast('走到公园中央水池旁可以许愿；与带感叹号的人交谈后可以提交交换', 3000);
}

// A normal bag opens with B; a trade bag is opened from a conversation and
// keeps that trader's request pinned above the grid until it closes.
function openBag({ npc = null } = {}) {
  if (!gameActive || !roundStarted || roundEnded || bagOpen) return;
  activeNpc = npc || null;
  if (activeNpc) activeNpc.talking = true;
  bagOpen = true;
  bagSelectedIndex = -1;
  if (mp.active && roundStarted && !roundEnded) bagPauseStartedAt = performance.now();
  hidePickupPrompt();
  player.setTouchMove(0, 0);
  dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
  player.setActive(false);
  renderBag();
  renderNpcDialog();
  dom.backpack.hidden = false;
  audio.uiClick();
  if (document.pointerLockElement) {
    uiReleasedLock = true;
    document.exitPointerLock();
  }
  window.setTimeout(() => dom.bagClose.focus({ preventScroll: true }), 40);
}

function closeBag({ resume = true } = {}) {
  if (!bagOpen) return;
  const pauseElapsed = bagPauseStartedAt ? performance.now() - bagPauseStartedAt : 0;
  bagPauseStartedAt = 0;
  bagOpen = false;
  bagSelectedIndex = -1;
  dom.backpack.hidden = true;
  hidePickupPrompt();
  const npc = activeNpc;
  activeNpc = null;
  if (npc?.trade?.isVending) {
    // Clear only this session's last-capsule note so the next approach starts
    // fresh. Single-use machines keep `traded` set by their one exchange and
    // stay spent until the next round re-deals the machines.
    npc.talking = false;
    npc.received = null;
  } else if (npc && !npc.traded) {
    npc.talking = false;
    if (npc.marker) npc.marker.visible = true;
  }
  renderNpcDialog();
  if (mp.active && roundStarted && !roundEnded && pauseElapsed > 80) {
    // The shared clock kept running while the bag was open; refund half of
    // that window to the whole team once the bag closes.
    mp.send('refund', { ms: Math.round(pauseElapsed) });
    showToast(`背包期间联机计时仍在继续 · 已补回 ${((pauseElapsed / 2) / 1000).toFixed(1)} 秒`, 2600);
  }
  if (resume && gameActive && !roundEnded) {
    player.setActive(true);
    if (!isTouch) {
      lookGuard.prime();
      requestPointerLock();
    }
  }
}

// Full-city atlas: M (or clicking the round minimap) opens it over the world.
// Like the bag, it freezes movement and the solo countdown; in co-op the
// server clock keeps running and half of the open window is refunded on close.
function drawBigMap() {
  if (!bigMap) return;
  const partnerPos = mp.active && mp.partnerConnected && mp.partnerPos.x != null
    ? { x: mp.partnerPos.x, z: mp.partnerPos.z }
    : null;
  bigMap.draw({
    partnerPos,
    now: performance.now(),
    scanActive: Boolean(roundStarted && !roundEnded && scannerRevealRemaining > 0),
  });
}

function openBigMap() {
  if (!ready || !player || !gameActive || !roundStarted || roundEnded) return;
  if (mapOpen || bagOpen || dialogueOpen || !dom.bigMap) return;
  mapOpen = true;
  dragging = false;
  hidePickupPrompt();
  player.setTouchMove(0, 0);
  dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
  player.setActive(false);
  mapPauseStartedAt = mp.active && roundStarted && !roundEnded ? performance.now() : 0;
  lastBigMapDraw = -Infinity;
  dom.bigMap.hidden = false;
  drawBigMap();
  audio.uiClick();
  if (document.pointerLockElement) {
    uiReleasedLock = true;
    mapRelock = true;
    document.exitPointerLock();
  } else {
    mapRelock = false;
  }
  window.setTimeout(() => dom.bigMapClose?.focus({ preventScroll: true }), 40);
}

function closeBigMap({ resume = true } = {}) {
  if (!mapOpen) return;
  const pauseElapsed = mapPauseStartedAt ? performance.now() - mapPauseStartedAt : 0;
  mapPauseStartedAt = 0;
  const shouldRelock = mapRelock;
  mapRelock = false;
  mapOpen = false;
  if (dom.bigMap) dom.bigMap.hidden = true;
  hidePickupPrompt();
  if (mp.active && roundStarted && !roundEnded && pauseElapsed > 80) {
    mp.send('refund', { ms: Math.round(pauseElapsed) });
    showToast(`查看地图期间联机计时仍在继续 · 已补回 ${((pauseElapsed / 2) / 1000).toFixed(1)} 秒`, 2600);
  }
  if (resume && gameActive && !roundEnded) {
    player.setActive(true);
    if (!isTouch && shouldRelock) {
      lookGuard.prime();
      requestPointerLock();
    }
  }
}

function toggleBigMap() {
  if (mapOpen) closeBigMap();
  else openBigMap();
}

function buildNpcDialogue(npc) {
  const trade = npc.trade;
  const wantedName = trade.wantsDef.name;
  const canTrade = hasWantedItem(npc);
  const submitLabel = trade.isVending
    ? `打开背包，把${wantedName}投进机器`
    : `打开背包，把${wantedName}交给对方`;
  return {
    start: {
      speaker: trade.name,
      text: canTrade ? trade.speech : [...trade.speech.slice(0, -1), trade.waitLine],
      choices: [
        {
          label: canTrade ? submitLabel : `背包里没有${wantedName}`,
          disabled: !canTrade,
          effect: () => {
            dialogueToBag = true;
            openBag({ npc });
          },
        },
        { label: trade.isVending ? '先不投' : '先不换' },
      ],
    },
  };
}

function renderNpcTalk(node, choices) {
  if (!dialogueOpen || !activeNpc?.trade) return;
  const trade = activeNpc.trade;
  dom.npcTalkAvatar.textContent = trade.avatar;
  dom.npcTalkName.textContent = trade.name;
  dom.npcTalkRole.textContent = trade.role;
  if (dom.npcTalkKicker) {
    dom.npcTalkKicker.textContent = trade.isVending ? 'VENDING / 自动售卖机' : 'CONVERSATION / 交谈';
  }
  if (dom.npcTalkHint) {
    dom.npcTalkHint.innerHTML = isTouch
      ? '点按下方选项继续 · 点按卡片外空白处离开'
      : (trade.isVending
        ? '交易不占探索时间 · <kbd>Esc</kbd> 先不投 · 数字键选择'
        : '交谈不占探索时间 · <kbd>Esc</kbd> 先不换 · 数字键选择');
  }
  const lines = Array.isArray(node.text) ? node.text : [node.text];
  dom.npcTalkSpeech.replaceChildren(...lines.map((line) => {
    const paragraph = document.createElement('p');
    paragraph.textContent = line;
    return paragraph;
  }));
  const fragment = document.createDocumentFragment();
  choices.forEach((choice, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `btn ${index === 0 ? 'btn-primary' : 'btn-ghost'}`;
    button.disabled = dialogueRunner.isDisabled(choice);
    const key = document.createElement('kbd');
    key.textContent = String(index + 1);
    const label = document.createElement('span');
    label.textContent = choice.label;
    button.append(key, label);
    button.addEventListener('click', () => dialogueRunner.choose(index));
    fragment.appendChild(button);
  });
  dom.npcTalkChoices.replaceChildren(fragment);
  dom.npcTalk.hidden = false;
  window.setTimeout(() => {
    const first = dom.npcTalkChoices.querySelector('button:not(:disabled)');
    first?.focus({ preventScroll: true });
  }, 40);
}

function finishDialogue() {
  if (!dialogueOpen) return;
  dialogueOpen = false;
  dom.npcTalk.hidden = true;
  dom.npcTalkSpeech.replaceChildren();
  dom.npcTalkChoices.replaceChildren();
  if (dialogueToBag) {
    // The bag panel has already taken over; keep the trader pinned until the
    // bag closes so the marker stays out of the way.
    dialogueToBag = false;
    return;
  }
  const npc = activeNpc;
  activeNpc = null;
  if (npc && !npc.traded) {
    npc.talking = false;
    if (npc.marker) npc.marker.visible = true;
  }
  if (dialogueResume && gameActive && !roundEnded && !bagOpen) {
    player.setActive(true);
    if (!isTouch) {
      lookGuard.prime();
      requestPointerLock();
    }
  }
}

function closeDialogue({ resume = true } = {}) {
  if (!dialogueOpen) return;
  dialogueResume = resume;
  dialogueToBag = false;
  if (dialogueRunner.active) dialogueRunner.end();
  else finishDialogue();
}

function openDialogue(npc) {
  if (!gameActive || !roundStarted || roundEnded || bagOpen || dialogueOpen) return;
  if (!npc?.trade || npc.traded || treasure?.unlockingContainer) return;
  activeNpc = npc;
  npc.talking = true;
  if (npc.marker) npc.marker.visible = false;
  dialogueOpen = true;
  dialogueOpenedAt = performance.now();
  dialogueToBag = false;
  dialogueResume = true;
  hidePickupPrompt();
  player.setTouchMove(0, 0);
  dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
  player.setActive(false);
  if (npc.trade.isVending) audio.vending();
  else audio.talk();
  if (document.pointerLockElement) {
    uiReleasedLock = true;
    document.exitPointerLock();
  }
  dialogueRunner.start(buildNpcDialogue(npc));
}

dialogueRunner.onNode = (node, choices) => renderNpcTalk(node, choices);
dialogueRunner.onEnd = () => finishDialogue();

// "E" at the fountain opens the bag instead of unlocking anything; the bag's
// contextual action button then performs the actual offering.
function openWishBag() {
  if (!treasure) return;
  if (wishesLeft() <= 0 || remainingWishExtension() <= 0) {
    audio.uiClick();
    showToast(`中央水池的愿望已用完 · 本轮最多投入 ${WISH_RULES.limit} 次，合计延长 ${wishMaxExtension()} 秒`, 3200);
    return;
  }
  if (treasure.collected.length === 0) {
    audio.uiClick();
    showToast('背包里没有可投入的小物 · 先找到一件再来许愿', 3000);
    return;
  }
  openBag();
}

function startRoundState(roundSeedOverride = null) {
  roundStarted = true;
  roundEnded = false;
  if (safeCancelHold) resetSafeCancelHold();
  bagOpen = false;
  mapOpen = false;
  mapRelock = false;
  mapPauseStartedAt = 0;
  equipSwapOpen = false;
  equipSwapCandidate = null;
  equipSwapPauseStartedAt = 0;
  if (dom.equipSwap) dom.equipSwap.hidden = true;
  bagSelectedIndex = -1;
  dialogueOpen = false;
  dialogueToBag = false;
  activeNpc = null;
  talkTarget = null;
  uiReleasedLock = false;
  pendingNpcRequest = null;
  pendingWishRequest = null;
  localReady = false;
  mpCollapseSent = false;
  mpCompleteSent = false;
  bagPauseStartedAt = 0;
  menuPauseStartedAt = 0;
  roundRemaining = ROUND_SECONDS;
  lastRoundSecond = -1;
  activeDifficultyId = normalizeDifficulty(mp.active ? coopDifficulty : soloDifficulty);
  skyMaxHealthPenalty = 0;
  applyDifficultyEffects();
  health = maxHealth;
  lastImpactTime = -Infinity;
  window.clearTimeout(damageFlashTimer);
  dom.damageVignette.classList.remove('is-visible');
  dom.healthBlock.classList.remove('is-hit', 'is-low');
  dom.roundHud.classList.remove('is-urgent');
  player.resetImpacts();
  player.setMovementLocked(false);
  updateHealthHud();
  player.setTouchMove(0, 0);
  dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
  dom.backpack.hidden = true;
  dom.npcTalk.hidden = true;
  if (dom.bigMap) dom.bigMap.hidden = true;
  dom.results.hidden = true;
  dom.pause.hidden = true;
  scoreboardOpen = false;
  scoreboardFromPause = false;
  if (dom.scoreboard) dom.scoreboard.hidden = true;
  mpPartnerAbandoned = false;
  partnerStats = { score: 0, count: 0, capacity: 40, maxScore: 0, rev: 0 };
  scannerRevealRemaining = 0;
  sprintBreathHold = 0;
  treasure.resetItems(roundSeedOverride);
  // Re-deal the ten traders' and thirty vending machines' offers from the new
  // layout, then let the score ceiling account for those extra bag items.
  pedestrians?.beginRound(treasure.roundSeed);
  vending?.beginRound(treasure.roundSeed);
  treasure.setTradeOfferTypes([
    ...(pedestrians?.npcs || []).map((npc) => npc.trade?.offerTypeId).filter(Boolean),
    ...(vending?.offerTypeIds || []),
  ]);
  treasure.update(0, elapsedTime, camera, false);
  hidePickupPrompt();
  renderNpcDialog();
  equipUiKey = '';
  applyEquipmentEffects();
  updateEquipHud();
  syncCapacityUI();
  updateToolBar();
  hideSafeScan();
  // A new round starts from zero; never roll down from the previous run.
  updateRoundHud({ instantScore: true });
}

// Interact with the aimed target (E key / action button) or, for a direct
// touch tap, with the explicitly tapped `override`:
//   { kind: 'item', item } | { kind: 'container', container }
//   { kind: 'npc', npc }   | { kind: 'machine', machine } | { kind: 'fountain' }
function handleCollect(override = null) {
  if (!gameActive || !roundStarted || roundEnded || bagOpen || dialogueOpen || equipSwapOpen || !treasure) return;
  const explicitItem = override?.kind === 'item' ? override.item : null;
  const explicitContainer = override?.kind === 'container' ? override.container : null;
  const explicitTalker = override?.kind === 'npc' ? override.npc
    : override?.kind === 'machine' ? override.machine : null;
  const fullBagHint = isTouch
    ? '背包已满 · 点开背包，选中小物后点“丢弃”腾出格子'
    : '背包已满 · 按 B 打开背包，选中小物后按 Q 丢弃';
  // An explicit (tapped) target never falls back to whatever the reticle
  // happens to be aiming at.
  const focused = override ? explicitItem : treasure.focused;
  if (focused && (focused.collected || focused.locked)) return;
  if (focused?.isEquip && treasure.isUniqueEquipBlocked(focused)) {
    // The side bag and the universal lockpick may only be worn once each.
    audio.uiClick();
    showToast(`已经装备了${focused.def.name} · 不能同时装备两${focused.def.unique}${focused.def.name}`, 2800);
    return;
  }
  if (focused?.isEquip && !treasure.hasFreeEquipSlot) {
    // Both equipment slots are full: open the chooser so the player picks
    // which worn piece to swap out. The pickup is only committed on choice.
    openEquipSwap(focused);
    return;
  }
  if (focused && !focused.isTool && !focused.isEquip && treasure.collected.length >= treasure.capacity) {
    audio.uiClick();
    showToast(fullBagHint, 3000);
    return;
  }
  const item = treasure.collectFocused(focused || null);
  if (item) {
    if (item.isEquip) {
      pickupCue(3);
      hidePickupPrompt();
      updateRoundHud();
      showPickupFlash(item);
      applyEquipmentEffects();
      updateEquipHud();
      syncCapacityUI();
      updateBagHint();
      const capacityNote = item.def.bagBonus ? ` · 背包扩展到 ${treasure.capacity} 格` : '';
      showToast(`${item.def.name}已装备 · ${item.def.hint}${capacityNote}`, 3000);
      if (mp.active) {
        mp.send('pickup', { itemId: item.id, kind: 'equip' });
        sendBagUpdate();
      }
      return;
    }
    if (item.isTool) {
      pickupCue(item.toolId === 'crowbar' ? 2 : 3);
      hidePickupPrompt();
      showPickupFlash(item);
      updateToolBar();
      showToast(
        isTouch
          ? `${item.def.name}已收入功能栏 · 点按右侧栏使用`
          : `${item.def.name}已收入功能栏 · 按 ${item.def.slot} 使用`,
        2600,
      );
      if (mp.active) mp.send('pickup', { itemId: item.id, kind: 'tool' });
      return;
    }
    const tier = item.def.value >= 1000 ? 4 : item.def.value >= 200 ? 3 : item.def.value >= 35 ? 2 : 1;
    pickupCue(tier);
    hidePickupPrompt();
    updateRoundHud();
    showPickupFlash(item);
    if (mp.active) {
      mp.send('pickup', { itemId: item.id, kind: 'bag' });
      sendBagUpdate();
    }
    if (treasure.foundCount >= treasure.total) {
      reportRoundComplete();
    } else if (treasure.collected.length >= treasure.capacity) {
      showToast(fullBagHint, 3000);
    }
    return;
  }
  const lockedContainer = override ? explicitContainer : treasure.focusedContainer;
  if (lockedContainer?.requiresKey && !lockedContainer.opened) {
    const keys = treasure.toolCounts?.secretKey || 0;
    if (explicitContainer && keys > 0) {
      // Direct tap on the key-only safe: use the key in hand straight away.
      useToolById('secretKey', explicitContainer);
      return;
    }
    audio.uiClick();
    showToast(
      keys > 0
        ? (isTouch
          ? '这只保险箱的锁芯只能由保密钥匙打开 · 点按右侧保密钥匙，或直接点按保险箱'
          : '这只保险箱的锁芯只能由保密钥匙打开 · 按 1 使用')
        : '这只保险箱锁死了 · 需要先找到保密钥匙',
      3000,
    );
    return;
  }
  if (lockedContainer?.requiresCrowbar && !lockedContainer.opened) {
    const bars = treasure.toolCounts?.crowbar || 0;
    if (explicitContainer && bars > 0) {
      // Direct tap on a bolted manhole: pry it with the crowbar in hand.
      useToolById('crowbar', explicitContainer);
      return;
    }
    audio.uiClick();
    showToast(
      bars > 0
        ? (isTouch
          ? '这只井盖只能由撬棍撬开 · 点按右侧撬棍，或直接点按井盖'
          : '这只井盖只能由撬棍撬开 · 按 2 使用')
        : '这只井盖卡死了 · 需要先找到撬棍',
      3000,
    );
    return;
  }
  const container = treasure.startFocusedUnlock(lockedContainer || null);
  if (container) {
    if (mp.active) mp.send('unlockStart', { key: containerKey(container), duration: container.duration });
    // Opening a lock is a standing task: the player must wait it out in place.
    player.setMovementLocked(true);
    player.setTouchMove(0, 0);
    dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
    audio.safeStart(container.kind);
    hidePickupPrompt();
    const verb = container.kind === 'package' ? '开锁中'
      : container.kind === 'manhole' ? '撬开中'
        : container.kind === 'trash-can' ? '翻找中' : '开启中';
    const wait = container.kind === 'package' || container.kind === 'manhole'
      || container.kind === 'trash-can'
      ? `固定 ${Math.round(container.duration)} 秒`
      : `约 ${Math.round(container.duration)} 秒`;
    showToast(
      isTouch
        ? `${container.label}${verb} · 原地等待${wait} · 长按读秒弹窗 2 秒可取消`
        : `${container.label}${verb} · 原地等待${wait} · 按 X 可取消`,
      3200,
    );
    return;
  }
  if (explicitTalker) {
    if (!explicitTalker.traded && !explicitTalker.talking && explicitTalker.trade) {
      openDialogue(explicitTalker);
    }
    return;
  }
  if (override?.kind === 'fountain') {
    if (isNearFountain()) openWishBag();
    return;
  }
  if (treasure.unlockingContainer) return;
  if (talkTarget && !talkTarget.traded) {
    openDialogue(talkTarget);
    return;
  }
  if (isNearFountain()) openWishBag();
}

function cancelUnlock() {
  if (safeCancelHold) resetSafeCancelHold();
  if (!gameActive || roundEnded || bagOpen || !treasure) return;
  const container = treasure.cancelUnlock();
  if (!container) return;
  if (mp.active) mp.send('unlockCancel', { key: containerKey(container) });
  player.setMovementLocked(false);
  player.setTouchMove(0, 0);
  dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
  hidePickupPrompt();
  updateSafeStatus(false);
  audio.stopUnlockWork();
  audio.uiClick();
  showToast(`已取消${container.label}开启 · 已读秒数清零`, 2400);
}

function handleTreasureEvents() {
  if (!treasure) return;
  for (const event of treasure.consumeEvents()) {
    if (event.type === 'container-opened') {
      const container = event.container;
      const remote = Boolean(event.remote);
      const quiet = Boolean(event.quiet);
      // Only the local player's own opening makes a sound: a partner's
      // remote unlock/opening (or a snapshot restore) must stay silent here.
      if (!quiet && !remote) audio.safeOpen(container.kind);
      if (!remote) audio.stopUnlockWork();
      if (!remote) player.setMovementLocked(false);
      const count = container.items.filter((item) => !item.collected).length;
      const place = container.kind === 'package' ? '包裹上方'
        : container.kind === 'manhole' ? '井口上方'
          : container.kind === 'trash-can' ? '桶口上方' : '箱口上方';
      let opened;
      if (remote) {
        opened = `队友打开了${container.label}`;
      } else if (event.viaTool) {
        opened = container.kind === 'safe' ? '保密钥匙打开了保险箱'
          : container.kind === 'manhole' ? '撬棍撬开了井盖'
            : `${container.label}打开了`;
      } else {
        opened = container.kind === 'manhole' ? '井盖撬开了' : `${container.label}打开了`;
      }
      if (!quiet) showToast(`${opened} · ${count} 件小物浮在${place}`, 3000);
      if (!remote && mp.active) {
        mp.send('containerOpened', { key: containerKey(container), viaTool: Boolean(event.viaTool) });
      }
    }
  }
}

function renderResults(reason, mpEnd = null) {
  if (mp.active && mpEnd) {
    const def = difficultyDef(mpEnd.difficulty || coopDifficulty || activeDifficultyId);
    const coefficient = Number.isFinite(mpEnd.coefficient) ? mpEnd.coefficient : def.coefficient;
    const coefText = String(coefficient);
    const scores = Array.isArray(mpEnd.scores) ? mpEnd.scores : [0, 0];
    const s0 = Number(scores[0]) || 0;
    const s1 = Number(scores[1]) || 0;
    const finalScore = Number.isFinite(mpEnd.finalScore)
      ? mpEnd.finalScore
      : 0.6 * (s0 + s1) * coefficient;
    const collapsed = reason === 'health';
    const ownSlot = mp.slot;
    const partnerExited = mpEnd.abandonedSlot != null && mpEnd.abandonedSlot !== ownSlot;
    const maxScores = Array.isArray(mpEnd.maxScores) ? mpEnd.maxScores : [treasure.maxScore, 0];
    const teamMax = 0.6 * ((Number(maxScores[0]) || 0) + (Number(maxScores[1]) || 0)) * coefficient;
    const percent = collapsed && finalScore <= 0
      ? 0
      : (teamMax > 0 ? Math.round((finalScore / teamMax) * 100) : 0);
    const rank = collapsed && finalScore <= 0
      ? { letter: 'F', title: '晚风里的跌倒', quote: '生命归零，这一局的拾获不再计入金额。' }
      : RANK_DEFS.find((entry) => finalScore >= entry.minScore) || RANK_DEFS[RANK_DEFS.length - 1];
    let quote = rank.quote;
    if (collapsed) {
      const ownCollapsed = mpEnd.collapsedSlot === ownSlot;
      quote = ownCollapsed
        ? '你的生命归零，个人得分清零；最终得分 = 队友得分 × 0.6 × 难度系数。'
        : '队友的生命归零，ta 的个人得分清零；最终得分 = 你的得分 × 0.6 × 难度系数。';
    }
    dom.resultsCard.dataset.rank = rank.letter;
    dom.resultKicker.textContent = collapsed
      ? (mpEnd.collapsedSlot === ownSlot ? 'COLLAPSED / 生命归零' : 'TEAMMATE DOWN / 队友倒下')
      : reason === 'complete'
        ? 'ALL FOUND / 全部找齐'
        : reason === 'left'
          ? (partnerExited ? 'TEAMMATE EXITED / 队友已退出' : 'TEAMMATE LEFT / 队友掉线')
          : 'TIME UP / 时间到';
    dom.resultRank.textContent = rank.letter;
    dom.resultTitle.textContent = rank.title;
    dom.resultQuote.textContent = quote;
    dom.resultScore.textContent = formatFinalScore(finalScore);
    const casual = coefficient === 1;
    if (dom.resultScoreLabel) {
      dom.resultScoreLabel.textContent = casual
        ? '双人最终得分 = (两人得分之和) × 0.6'
        : `双人最终得分 = (两人得分之和) × 0.6 × 难度系数 ${coefText}`;
    }
    if (dom.resultTeam) {
      dom.resultTeam.hidden = false;
      if (dom.resultNameA) dom.resultNameA.textContent = playerName(0);
      if (dom.resultNameB) dom.resultNameB.textContent = playerName(1);
      if (dom.resultScoreA) dom.resultScoreA.textContent = formatValue(s0);
      if (dom.resultScoreB) dom.resultScoreB.textContent = formatValue(s1);
      if (dom.resultTeamSum) dom.resultTeamSum.textContent = formatValue(s0 + s1);
      if (dom.resultTeamCoefOp) dom.resultTeamCoefOp.textContent = casual ? '× 0.6' : `× 0.6 × ${coefText}`;
      if (dom.resultTeamFinal) dom.resultTeamFinal.textContent = formatFinalScore(finalScore);
    }
    dom.resultCollected.textContent = `${treasure.collected.length} / ${treasure.capacity}`;
    const endRemaining = Number.isFinite(mpEnd.remaining) ? mpEnd.remaining : roundRemaining;
    dom.resultTime.textContent = formatRoundTime(endRemaining);
    dom.resultPercent.textContent = `${percent}%`;
    dom.resultHint.textContent = collapsed
      ? `${def.name}难度（得分系数 ×${coefText}）· 生命不会恢复 · 一人生命归零时个人得分清零，回合立即结束，最终得分按另一人的得分折算后再乘难度系数`
      : partnerExited
        ? `${def.name}难度（得分系数 ×${coefText}）· 队友主动退出了本局，已按当前双方得分直接结算；点击“返回主界面”可重新组队`
        : `${def.name}难度（得分系数 ×${coefText}）· 最终得分 = 两人本局得分之和 × 0.6 × ${coefText} · 双方都点“再来一局”后回到准备界面重新选择难度，再点“开始下一局”；开背包或暂停时计时不停，恢复时补回一半`;
    if (partnerExited) {
      dom.replayBtn.disabled = false;
      setReplayButtonContent('返回主界面', '↗');
      if (dom.resultsNewCityBtn) dom.resultsNewCityBtn.hidden = true;
    } else {
      resetReplayButton();
    }
    if (dom.resultsExitBtn) dom.resultsExitBtn.hidden = true;
    dom.results.hidden = false;
    return;
  }
  const def = activeDifficulty();
  const coefficient = def.coefficient;
  const coefText = String(coefficient);
  const casual = coefficient === 1;
  const rawScore = treasure.score;
  const collapsed = reason === 'health';
  const finalScore = collapsed ? 0 : rawScore * coefficient;
  const ratio = treasure.maxScore > 0 ? rawScore / treasure.maxScore : 0;
  const percent = collapsed ? 0 : Math.round(ratio * 100);
  const rank = collapsed
    ? { letter: 'F', title: '晚风里的跌倒', quote: '生命归零，这一局拾到的一切都不再计入金额。' }
    : RANK_DEFS.find((entry) => finalScore >= entry.minScore) || RANK_DEFS[RANK_DEFS.length - 1];
  dom.resultsCard.dataset.rank = rank.letter;
  dom.resultKicker.textContent = collapsed
    ? 'COLLAPSED / 生命归零'
    : reason === 'complete'
      ? 'ALL FOUND / 全部找齐'
      : 'TIME UP / 时间到';
  dom.resultRank.textContent = rank.letter;
  dom.resultTitle.textContent = rank.title;
  dom.resultQuote.textContent = rank.quote;
  dom.resultScore.textContent = formatFinalScore(finalScore);
  if (dom.resultScoreLabel) {
    dom.resultScoreLabel.textContent = casual ? '本局总估值' : `总估值 × 难度系数 ${coefText}`;
  }
  if (dom.resultTeam) dom.resultTeam.hidden = true;
  dom.resultCollected.textContent = `${treasure.collected.length} / ${treasure.capacity}`;
  dom.resultTime.textContent = formatRoundTime(roundRemaining);
  dom.resultPercent.textContent = `${percent}%`;
  if (collapsed) {
    dom.resultHint.textContent = def.skyWorld
      ? `${def.name}难度（得分系数 ×${coefText}）· 坠落会扣除生命上限，上限降到 0 或以下即判负；生命不会恢复`
      : casual
        ? '生命不会恢复 · 靠近车流时别疾跑，静止的车同样会挡住去路'
        : `${def.name}难度（得分系数 ×${coefText}）· 生命不会恢复 · 靠近车流时别疾跑，静止的车同样会挡住去路`;
  } else if (casual) {
    dom.resultHint.textContent = `背包只有 ${treasure.capacity} 格 · 保留哪些小物，决定了这趟晚风的估值`;
  } else {
    const rules = def.id === 'hard'
      ? '移速上限 80% · 生命上限 50% · 急救包回血减半'
      : def.id === 'sky'
        ? '车道悬空见天空 · 车辆悬浮无轮 · 斑马线可通行时淡入 · 坠落扣 15 生命上限 · 上限 <50 无法冲刺 · 上限 ≤0 判负 · 保险箱需保密钥匙 · 井盖需撬棍'
        : '保险箱需保密钥匙 · 井盖需撬棍';
    dom.resultHint.textContent = `${def.name}难度 · ${rules} · 最终得分 = 总估值 ${formatValue(rawScore)} × ${coefText} = ${formatFinalScore(finalScore)}，评级按最终得分分档`;
  }
  resetReplayButton();
  if (dom.resultsExitBtn) dom.resultsExitBtn.hidden = false;
  dom.results.hidden = false;
}

function endRound(reason, mpEnd = null) {
  if (!roundStarted || roundEnded) return;
  roundEnded = true;
  if (safeCancelHold) resetSafeCancelHold();
  scannerRevealRemaining = 0;
  bagSelectedIndex = -1;
  bagPauseStartedAt = 0;
  menuPauseStartedAt = 0;
  pendingNpcRequest = null;
  pendingWishRequest = null;
  if (scoreboardOpen) closeScoreboard({ resume: false });
  if (mapOpen) closeBigMap({ resume: false });
  if (bagOpen) closeBag({ resume: false });
  if (dialogueOpen) closeDialogue({ resume: false });
  if (equipSwapOpen) closeEquipSwap({ resume: false });
  dom.npcTalk.hidden = true;
  hidePickupPrompt();
  hideSafeScan();
  gameActive = false;
  player.setActive(false);
  player.setTouchMove(0, 0);
  dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
  dragging = false;
  touchLookId = null;
  lookGuard.reset();
  document.body.classList.remove('playing');
  hud.hide();
  dom.pause.hidden = true;
  if (document.pointerLockElement) document.exitPointerLock();
  hideToast();
  audio.roundEnd();
  renderResults(reason, mpEnd);
  window.setTimeout(() => dom.replayBtn.focus({ preventScroll: true }), 80);
}

function restartRound() {
  if (!ready || !treasure) return;
  if (mp.active) {
    if (roundEnded && mpPartnerAbandoned) {
      exitToMainMenu({ notice: '队友已退出 · 已返回主界面' });
      return;
    }
    if (roundEnded && !localReady) {
      localReady = true;
      mp.send('roundReady', {});
      dom.replayBtn.disabled = true;
      const label = dom.replayBtn.querySelector('span');
      if (label) label.textContent = '等待队友…';
      showToast('已准备 · 等待队友返回准备界面', 2600);
    }
    return;
  }
  audio.start();
  dom.results.hidden = true;
  dom.intro.hidden = true;
  dom.pause.hidden = true;
  gameActive = true;
  document.body.classList.add('playing');
  player.setView({
    x: city.spawn.x,
    z: city.spawn.z,
    yaw: city.spawn.yaw,
    pitch: city.spawn.pitch,
  });
  player.setActive(true);
  startRoundState();
  hud.show();
  hud.update(0.016, elapsedTime);
  if (!isTouch) {
    lookGuard.prime();
    requestPointerLock();
  }
  hideToast();
}

function reportPointerLockFailure() {
  if (gameActive && !pointerLocked) {
    showToast('鼠标锁定不可用 · 按住左键拖动环视 · Esc 暂停并释放', 3600);
  }
}

function requestPointerLock() {
  if (isTouch) return;
  const element = renderer.domElement;
  if (!element.requestPointerLock) {
    showToast('当前浏览器不支持鼠标锁定 · 按住左键拖动环视');
    return;
  }

  // Raw input avoids the OS acceleration curve, whose non-linearity is felt as
  // an extra camera lurch when sweeping a full 360 degrees. On fractional
  // display scaling (125%/150%, common on high-DPI laptops) the raw path has
  // been implicated in Windows cursor-confinement bugs, so use the standard
  // pointer lock there; the look guard still smooths the input.
  const deviceScale = window.devicePixelRatio || 1;
  const useRawInput = Math.abs(deviceScale - 1) < 0.01;
  try {
    const result = useRawInput
      ? element.requestPointerLock({ unadjustedMovement: true })
      : element.requestPointerLock();
    if (result && typeof result.catch === 'function') {
      result.catch((error) => {
        // Older engines reject the options dictionary. Retry with the plain
        // API so pointer lock still works there.
        if (useRawInput && (error?.name === 'NotSupportedError' || error?.name === 'TypeError')) {
          try {
            const fallback = element.requestPointerLock();
            if (fallback && typeof fallback.catch === 'function') fallback.catch(reportPointerLockFailure);
          } catch {
            reportPointerLockFailure();
          }
        } else {
          reportPointerLockFailure();
        }
      });
    }
  } catch {
    try {
      const fallback = element.requestPointerLock();
      if (fallback && typeof fallback.catch === 'function') fallback.catch(reportPointerLockFailure);
    } catch {
      reportPointerLockFailure();
    }
  }
}

// ------------------------------------------------- landscape-first mobile UI

const portraitQuery = window.matchMedia('(orientation: portrait)');
let orientationBlocked = false;

function isPortraitBlocked() {
  return isTouch && portraitQuery.matches;
}

function resetTouchInputs() {
  canvasPointers.clear();
  touchLookId = null;
  releaseJoystick();
}

// Phones must play in landscape: while the device is held upright a full-screen
// gate covers the game and any running round is paused. Rotating back to
// landscape lifts the gate (a paused round then shows the pause card).
function syncOrientationGate() {
  const blocked = isPortraitBlocked();
  document.body.classList.toggle('is-portrait', blocked);
  dom.rotateGate?.setAttribute('aria-hidden', String(!blocked));
  if (blocked === orientationBlocked) return;
  orientationBlocked = blocked;
  if (blocked) {
    resetTouchInputs();
    if (gameActive) pauseGame();
    if (player) {
      player.setTouchMove(0, 0);
      dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
    }
  }
}

function lockScreenOrientation() {
  if (!isTouch) return;
  const attempt = () => {
    try {
      const result = screen.orientation?.lock?.('landscape');
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // Unsupported (e.g. iOS Safari); the rotate gate covers that case.
    }
  };
  attempt();
  // Some Android browsers only accept the lock a beat after fullscreenchange.
  window.setTimeout(attempt, 250);
}

// Ask for fullscreen and lock to landscape on the user gesture that enters or
// resumes the round. Every step is best-effort: browsers that refuse simply
// stay in the normal landscape viewport.
function requestLandscapeMode() {
  if (!isTouch) return;
  const root = document.documentElement;
  const alreadyFullscreen = document.fullscreenElement || document.webkitFullscreenElement;
  if (alreadyFullscreen) {
    lockScreenOrientation();
    return;
  }
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  if (!request) {
    lockScreenOrientation();
    return;
  }
  let result = null;
  try {
    result = request.call(root, { navigationUI: 'hide' });
  } catch {
    // Older engines reject the options dictionary; retry the plain API.
    try { result = request.call(root); } catch { result = null; }
  }
  if (result && typeof result.then === 'function') {
    result.then(lockScreenOrientation).catch(lockScreenOrientation);
  } else {
    window.setTimeout(lockScreenOrientation, 150);
  }
}

function enterGame({ fromResume = false } = {}) {
  if (!ready || gameActive) return;
  if (isPortraitBlocked()) {
    syncOrientationGate();
    return;
  }
  // Wake/start audio first, while the tap's user activation is still fresh:
  // the fullscreen/orientation request on touch devices can interfere with
  // audio unlocking on some mobile browsers.
  audio.start();
  if (isTouch) requestLandscapeMode();
  let refundNotice = '';
  if (fromResume && mp.active && menuPauseStartedAt) {
    const pauseElapsed = performance.now() - menuPauseStartedAt;
    menuPauseStartedAt = 0;
    if (roundStarted && !roundEnded && pauseElapsed > 80) {
      mp.send('refund', { ms: Math.round(pauseElapsed) });
      refundNotice = `暂停期间联机计时仍在继续 · 已补回 ${((pauseElapsed / 2) / 1000).toFixed(1)} 秒`;
    }
  }
  gameActive = true;
  if (!roundStarted) startRoundState();
  player.setActive(true);
  document.body.classList.add('playing');
  hud.show();
  hud.update(0.016, elapsedTime);
  dom.pause.hidden = true;
  dom.results.hidden = true;
  dom.intro.classList.add('is-leaving');
  window.clearTimeout(introTimeout);
  introTimeout = window.setTimeout(() => {
    dom.intro.hidden = true;
  }, 720);
  if (!isTouch) {
    lookGuard.prime();
    requestPointerLock();
    window.setTimeout(() => {
      if (gameActive && !pointerLocked && document.visibilityState === 'visible') {
        showToast('按住左键拖动也可环视 · 点击画面重新锁定 · Esc 释放', 3800);
      }
    }, 780);
  }
  if (fromResume) hideToast();
  if (refundNotice) showToast(refundNotice, 2800);
}

function pauseGame() {
  if (!gameActive) return;
  if (safeCancelHold) resetSafeCancelHold();
  if (mapOpen) closeBigMap({ resume: false });
  if (bagOpen) closeBag({ resume: false });
  if (dialogueOpen) closeDialogue({ resume: false });
  if (equipSwapOpen) closeEquipSwap({ resume: false });
  if (mp.active && roundStarted && !roundEnded && !menuPauseStartedAt) {
    menuPauseStartedAt = performance.now();
  }
  hidePickupPrompt();
  hideSafeScan();
  gameActive = false;
  player.setActive(false);
  lookGuard.reset();
  dragging = false;
  resetTouchInputs();
  player.setTouchMove(0, 0);
  dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
  hud.hide();
  document.body.classList.remove('playing');
  if (document.pointerLockElement) {
    document.exitPointerLock();
  }
  if (dom.pauseScoreBtn) dom.pauseScoreBtn.hidden = !(mp.active && roundStarted && !roundEnded);
  if (dom.pauseExitNote) dom.pauseExitNote.hidden = !mp.active;
  dom.pause.hidden = false;
  hideToast();
  window.setTimeout(() => dom.resumeBtn.focus({ preventScroll: true }), 40);
}

// ----------------------------------------------------- co-op scoreboard / exit

function renderScoreboard() {
  if (!dom.scoreboard || !treasure) return;
  const def = activeDifficulty();
  const coefficient = def.coefficient;
  const coefText = String(coefficient);
  const selfScore = Math.max(0, Math.round(treasure.score));
  const partnerScore = Math.max(0, Math.round(Number(partnerStats.score) || 0));
  const partnerCapacity = Math.max(1, Math.round(Number(partnerStats.capacity) || 40));
  const partnerCount = Math.max(0, Math.round(Number(partnerStats.count) || 0));
  const total = selfScore + partnerScore;
  const finalScore = 0.6 * total * coefficient;
  const partnerState = mpPartnerAbandoned ? 'exited' : mp.partnerConnected ? 'online' : 'offline';
  if (dom.scoreSelfName) dom.scoreSelfName.textContent = `${playerName(mp.slot)}（你）`;
  if (dom.scorePartnerName) dom.scorePartnerName.textContent = `${playerName(mp.partnerSlot)}（队友）`;
  if (dom.scoreSelfValue) dom.scoreSelfValue.textContent = formatValue(selfScore);
  if (dom.scorePartnerValue) dom.scorePartnerValue.textContent = formatValue(partnerScore);
  if (dom.scoreSelfCount) dom.scoreSelfCount.textContent = `${treasure.collected.length} / ${treasure.capacity}`;
  if (dom.scorePartnerCount) dom.scorePartnerCount.textContent = `${partnerCount} / ${partnerCapacity}`;
  if (dom.scorePartnerCard) dom.scorePartnerCard.dataset.state = partnerState;
  if (dom.scorePartnerState) {
    dom.scorePartnerState.dataset.state = partnerState === 'online' ? 'online' : 'offline';
    dom.scorePartnerState.textContent = partnerState === 'exited' ? '已退出'
      : partnerState === 'online' ? '在线' : '重连中…';
  }
  if (dom.scorePartnerMeta) {
    dom.scorePartnerMeta.textContent = partnerState === 'online'
      ? '晚风币 · 队友当前背包估值'
      : partnerState === 'exited'
        ? '晚风币 · 队友已退出队伍'
        : '晚风币 · 队友掉线，显示最后一次同步的积分';
  }
  if (dom.scoreTeamSum) dom.scoreTeamSum.textContent = formatValue(total);
  if (dom.scoreTeamFinal) dom.scoreTeamFinal.textContent = formatFinalScore(finalScore);
  if (dom.scoreTeamFinalLabel) {
    dom.scoreTeamFinalLabel.textContent = coefficient === 1
      ? '预计最终得分 × 0.6'
      : `预计最终得分 × 0.6 × ${coefText}`;
  }
  if (dom.scoreboardNote) {
    dom.scoreboardNote.textContent = `${def.name}难度（得分系数 ×${coefText}）· 最终得分 = (两人得分之和) × 0.6 × ${coefText} · 队友积分实时同步`;
  }
  const fromPause = scoreboardFromPause;
  if (dom.scoreboardDoneLabel) dom.scoreboardDoneLabel.textContent = fromPause ? '返回暂停' : '继续漫游';
  if (dom.scoreboardHint) {
    dom.scoreboardHint.textContent = isTouch
      ? (fromPause ? '点按右上角 × 或“返回暂停”回到暂停页' : '点按右上角 × 或“继续漫游”回到游戏')
      : (fromPause ? '按 F / Esc 或“返回暂停”回到暂停页' : '按 F / Esc 或“继续漫游”回到游戏');
  }
  if (dom.scoreboardSub) {
    dom.scoreboardSub.textContent = '查看期间按暂停处理 · 联机计时在关闭后补回一半';
  }
}

function openScoreboard({ fromPause = false } = {}) {
  if (!ready || !mp.active || !roundStarted || roundEnded || scoreboardOpen) return false;
  if (fromPause) {
    if (gameActive || !dom.pause || dom.pause.hidden) return false;
  } else {
    if (!gameActive || bagOpen || dialogueOpen || mapOpen || equipSwapOpen) return false;
    pauseGame();
  }
  scoreboardFromPause = Boolean(fromPause);
  scoreboardOpen = true;
  dom.pause.hidden = true;
  dom.scoreboard.hidden = false;
  renderScoreboard();
  audio.uiClick();
  window.setTimeout(() => dom.scoreboardDone?.focus({ preventScroll: true }), 40);
  return true;
}

function closeScoreboard({ resume = true } = {}) {
  if (!scoreboardOpen) return;
  const fromPause = scoreboardFromPause;
  scoreboardOpen = false;
  scoreboardFromPause = false;
  if (dom.scoreboard) dom.scoreboard.hidden = true;
  if (!resume) return;
  audio.uiClick();
  if (fromPause) {
    dom.pause.hidden = false;
    if (dom.pauseScoreBtn) dom.pauseScoreBtn.hidden = !(mp.active && roundStarted && !roundEnded);
    window.setTimeout(() => dom.pauseScoreBtn?.focus({ preventScroll: true }), 40);
  } else {
    enterGame({ fromResume: true });
  }
}

// Leave the round for the main menu. In co-op the server is told explicitly so
// the partner is settled on the spot instead of waiting out a disconnect grace.
function exitToMainMenu({ notice = '' } = {}) {
  if (!ready) return;
  if (safeCancelHold) resetSafeCancelHold();
  const wasCoop = mp.active || mp.mode === 'game';
  if (scoreboardOpen) closeScoreboard({ resume: false });
  mapOpen = false;
  mapRelock = false;
  mapPauseStartedAt = 0;
  if (dom.bigMap) dom.bigMap.hidden = true;
  if (bagOpen) closeBag({ resume: false });
  bagOpen = false;
  bagPauseStartedAt = 0;
  if (dom.backpack) dom.backpack.hidden = true;
  if (dialogueOpen) closeDialogue({ resume: false });
  dialogueOpen = false;
  if (dom.npcTalk) dom.npcTalk.hidden = true;
  if (equipSwapOpen) closeEquipSwap({ resume: false });
  equipSwapOpen = false;
  equipSwapPauseStartedAt = 0;
  pendingNpcRequest = null;
  pendingWishRequest = null;
  if (treasure?.unlockingContainer) {
    const container = treasure.cancelUnlock();
    if (wasCoop && container && roundStarted && !roundEnded) {
      mp.send('unlockCancel', { key: containerKey(container) });
    }
  }
  if (wasCoop) {
    if (mp.active && roundStarted && !roundEnded) sendBagUpdate();
    mp.send('leave', {});
  }
  bagSelectedIndex = -1;
  roundStarted = false;
  roundEnded = false;
  gameActive = false;
  scannerRevealRemaining = 0;
  sprintBreathHold = 0;
  menuPauseStartedAt = 0;
  lastImpactTime = -Infinity;
  window.clearTimeout(damageFlashTimer);
  dom.damageVignette?.classList.remove('is-visible');
  dom.healthBlock?.classList.remove('is-hit', 'is-low');
  dom.roundHud?.classList.remove('is-urgent');
  hidePickupPrompt();
  hideSafeScan();
  dragging = false;
  touchLookId = null;
  resetTouchInputs();
  lookGuard.reset();
  if (player) {
    player.setActive(false);
    player.setTouchMove(0, 0);
    player.setMovementLocked(false);
    player.resetImpacts();
    player.setView({
      x: city.spawn.x,
      z: city.spawn.z,
      yaw: city.spawn.yaw,
      pitch: city.spawn.pitch,
    });
  }
  dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
  hud?.hide();
  stopScoreRoll();
  scoreDisplayValue = 0;
  audio.setSprintBreathing(false);
  audio.stopUnlockWork();
  audio.stopAmbience();
  dom.pause.hidden = true;
  dom.results.hidden = true;
  if (dom.equipSwap) dom.equipSwap.hidden = true;
  if (document.pointerLockElement) {
    uiReleasedLock = true;
    document.exitPointerLock();
  }
  document.body.classList.remove('playing');
  window.clearTimeout(introTimeout);
  dom.intro.hidden = false;
  dom.intro.classList.remove('is-leaving');
  window.clearTimeout(toastTimeout);
  dom.toast.classList.remove('is-visible');
  if (wasCoop) {
    mp.close();
    clearStoredRoom();
    closeCoopOverlay();
    localReady = false;
    mpCollapseSent = false;
    mpCompleteSent = false;
    mpPartnerAbandoned = false;
    partnerStats = { score: 0, count: 0, capacity: 40, maxScore: 0, rev: 0 };
    if (remotePlayer) {
      remotePlayer.dispose();
      remotePlayer = null;
    }
    resetReplayButton();
  }
  {
    const url = new URL(window.location.href);
    url.searchParams.delete('mp');
    url.searchParams.delete('room');
    url.searchParams.delete('play');
    url.searchParams.set('seed', String(seed));
    window.history.replaceState({}, '', url);
  }
  if (notice) showToast(notice, 2800);
  window.setTimeout(() => dom.startBtn?.focus({ preventScroll: true }), 60);
}

function newCity() {
  if (mp.active) {
    if (mp.send('newCity', {})) showToast('正在和队友换一座城…', 2000);
    return;
  }
  writeSeedToUrl(makeRandomSeed());
}

// ------------------------------------------------------------ co-op mode

const MP_DEFAULT_STATUS = '两台电脑打开同一网址，输入相同的密钥即可在同一座小城里会合';
const MP_KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MP_LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
let mpInviteUrl = '';
let mpLanAddresses = null;
let coopView = 'closed'; // closed | entry | waiting | staging
let coopWaitingKey = '';
let coopSelfReady = false;
let coopPartnerReady = false;
let coopPartnerGone = false;
let coopStagingMode = 'initial'; // initial | city | replay

function setMpStatus(text, tone = '') {
  if (!dom.mpStatus) return;
  dom.mpStatus.textContent = text;
  dom.mpStatus.dataset.tone = tone;
}

function randomRoomKey(length = 6) {
  const bytes = new Uint8Array(length);
  if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
  else for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  let key = '';
  for (let i = 0; i < length; i++) key += MP_KEY_ALPHABET[bytes[i] % MP_KEY_ALPHABET.length];
  return key;
}

function hideMpInvite() {
  mpInviteUrl = '';
  if (dom.mpInvite) dom.mpInvite.hidden = true;
}

async function loadLanAddresses() {
  if (Array.isArray(mpLanAddresses)) return mpLanAddresses;
  try {
    const response = await fetch('/__mp/info', { cache: 'no-store' });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const data = await response.json();
    mpLanAddresses = Array.isArray(data?.addresses)
      ? data.addresses.filter((address) => typeof address === 'string' && address)
      : [];
  } catch {
    mpLanAddresses = [];
  }
  return mpLanAddresses;
}

function buildInviteUrl(key, addresses = []) {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', key);
  if (MP_LOCAL_HOSTS.has(url.hostname) && addresses.length) url.hostname = addresses[0];
  return url.toString();
}

async function showMpInvite(key) {
  const addresses = await loadLanAddresses();
  if (mp.mode !== 'lobby' || mp.key !== key || coopView !== 'waiting') return;
  mpInviteUrl = buildInviteUrl(key, addresses);
  if (dom.mpInviteUrl) dom.mpInviteUrl.textContent = mpInviteUrl;
  if (dom.mpInvite) dom.mpInvite.hidden = false;
  const needsManualHint = MP_LOCAL_HOSTS.has(window.location.hostname) && addresses.length === 0;
  if (dom.coopWaitingText) {
    dom.coopWaitingText.textContent = needsManualHint
      ? '等待另一台电脑加入…（未检测到局域网地址，请把本页地址和密钥告诉队友）'
      : '等待另一台电脑加入…（也可把邀请链接发给队友）';
  }
}

async function copyMpInvite() {
  if (!mpInviteUrl) return;
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(mpInviteUrl);
      copied = true;
    }
  } catch { /* clipboard API needs a secure context; fall back below */ }
  if (!copied) {
    try {
      const area = document.createElement('textarea');
      area.value = mpInviteUrl;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      copied = document.execCommand('copy');
      area.remove();
    } catch {
      copied = false;
    }
  }
  if (copied) {
    showToast('邀请链接已复制 · 发给队友打开即可加入', 2400);
  } else {
    dom.mpInviteUrl?.focus?.();
    setMpStatus('复制失败 · 请手动选中上面的邀请链接复制', 'error');
  }
}

function ensureCreateKey() {
  if (dom.coopCreateKey && !dom.coopCreateKey.value) dom.coopCreateKey.value = randomRoomKey();
}

function extractRoomKey(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  if (/[?&]room=|^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text, window.location.href);
      const key = normalizeRoomKey(url.searchParams.get('room') || '');
      if (key) return key;
    } catch { /* fall through to plain normalization */ }
  }
  return normalizeRoomKey(text);
}

function setCoopView(view) {
  coopView = view;
  if (dom.coopLobby) dom.coopLobby.hidden = view === 'closed';
  if (dom.coopEntry) dom.coopEntry.hidden = view !== 'entry';
  if (dom.coopWaiting) dom.coopWaiting.hidden = view !== 'waiting';
  if (dom.coopStaging) dom.coopStaging.hidden = view !== 'staging';
  const closable = view === 'entry' || (view === 'waiting' && mp.mode === 'lobby');
  if (dom.coopCloseBtn) dom.coopCloseBtn.hidden = !closable;
}

function openCoopEntry() {
  ensureCreateKey();
  hideMpInvite();
  setCoopView('entry');
  setMpStatus(MP_DEFAULT_STATUS, '');
}

function closeCoopLobby() {
  if (mp.mode === 'lobby') mp.close();
  hideMpInvite();
  setCoopView('closed');
}

function enterCoopWaiting({ key, text, cancelLabel }) {
  coopWaitingKey = key;
  if (dom.coopRoomKey) dom.coopRoomKey.textContent = key || '—';
  if (dom.coopWaitingText) dom.coopWaitingText.textContent = text;
  if (dom.mpCancelWaitBtn) dom.mpCancelWaitBtn.textContent = cancelLabel;
  if (dom.mpInvite) dom.mpInvite.hidden = true;
  mpInviteUrl = '';
  setMpStatus('', '');
  setCoopView('waiting');
}

function renderCoopStaging() {
  const initial = coopStagingMode === 'initial';
  const replay = coopStagingMode === 'replay';
  const readyText = initial ? '进入小城' : replay ? '开始下一局' : '进入新城';
  const selfLabel = coopSelfReady ? '已准备 · 等待队友' : '未准备';
  const partnerLabel = coopPartnerGone
    ? '掉线了 · 等待重新连接…'
    : !mp.partnerConnected
      ? '等待进入…'
      : coopPartnerReady
        ? (coopSelfReady ? '已准备 · 即将开始' : '已准备')
        : '未准备';
  if (dom.coopCityLabel) dom.coopCityLabel.textContent = coopStagingMode === 'city' ? '新城种子' : '城市种子';
  if (dom.coopStagingNote) {
    dom.coopStagingNote.textContent = initial
      ? '队伍已集齐。由房主在准备界面确定难度，双方都点击“进入小城”后，才会一起开始本局。'
      : replay
        ? '上一局已结束。难度已保留，房主可以在准备界面重新选择；双方都点击“开始下一局”后，才会一起开始下一局。'
        : '新城市已经生成。由房主在准备界面确定难度，双方都点击“进入新城”后，才会一起开始新的一局。';
  }
  if (dom.coopSelfName) dom.coopSelfName.textContent = `${playerName(mp.slot)}（你）`;
  if (dom.coopPartnerName) dom.coopPartnerName.textContent = `${playerName(mp.partnerSlot)}（队友）`;
  if (dom.coopSelfState) dom.coopSelfState.textContent = selfLabel;
  if (dom.coopPartnerState) dom.coopPartnerState.textContent = partnerLabel;
  if (dom.coopMemberSelf) dom.coopMemberSelf.dataset.state = coopSelfReady ? 'ready' : 'idle';
  if (dom.coopMemberPartner) {
    dom.coopMemberPartner.dataset.state = coopPartnerGone
      ? 'offline'
      : !mp.partnerConnected ? 'waiting' : coopPartnerReady ? 'ready' : 'idle';
  }
  if (dom.coopReadyBtn) {
    dom.coopReadyBtn.disabled = coopSelfReady;
    const label = dom.coopReadyBtn.querySelector('span');
    if (label) label.textContent = coopSelfReady ? '等待队友…' : readyText;
  }
  renderCoopDifficulty();
}

function enterCoopStaging({
  mode = 'city',
  citySeed,
  selfReady = false,
  partnerReady = false,
}) {
  coopStagingMode = mode === 'initial' ? 'initial' : mode === 'replay' ? 'replay' : 'city';
  if (dom.coopCitySeed) dom.coopCitySeed.textContent = String(citySeed);
  coopSelfReady = Boolean(selfReady);
  coopPartnerReady = Boolean(partnerReady);
  coopPartnerGone = false;
  renderCoopStaging();
  setMpStatus('', '');
  setCoopView('staging');
}

function readyCoopStaging() {
  if (coopView !== 'staging' || coopSelfReady) return;
  if (mp.send('lobbyReady', {})) {
    coopSelfReady = true;
    renderCoopStaging();
  }
}

function closeCoopOverlay() {
  hideMpInvite();
  coopSelfReady = false;
  coopPartnerReady = false;
  coopPartnerGone = false;
  setCoopView('closed');
}

function leaveCoopTeam() {
  mp.close();
  clearStoredRoom();
  closeCoopOverlay();
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('seed', String(seed));
  window.location.href = url.toString();
}

function createCoopTeam() {
  let key = normalizeRoomKey(dom.coopCreateKey?.value || '');
  if (!key) {
    key = randomRoomKey();
    if (dom.coopCreateKey) dom.coopCreateKey.value = key;
  }
  if (key.length > 16) {
    setMpStatus('密钥最多 16 个字符', 'error');
    dom.coopCreateKey?.focus();
    return;
  }
  if (dom.coopCreateKey) dom.coopCreateKey.value = key;
  startLobbyJoin(key);
}

function joinCoopTeam() {
  if (mp.mode === 'game') return;
  const key = extractRoomKey(dom.mpKeyInput?.value || '');
  if (!key) {
    setMpStatus('请先输入或粘贴队友给你的组队密钥', 'error');
    dom.mpKeyInput?.focus();
    return;
  }
  if (key.length > 16) {
    setMpStatus('密钥最多 16 个字符，也可以直接粘贴整条邀请链接', 'error');
    return;
  }
  startLobbyJoin(key);
}

function startLobbyJoin(key) {
  if (mp.mode === 'game') return;
  if (!key || key.length > 16) {
    setMpStatus('密钥需为 1–16 个字符', 'error');
    return;
  }
  enterCoopWaiting({ key, text: '正在连接组队服务器…', cancelLabel: '取消等待' });
  mp.joinLobby(key, {
    onMessage: handleLobbyMessage,
    onDisconnect: () => {
      if (coopView !== 'waiting') return;
      hideMpInvite();
      setCoopView('entry');
      setMpStatus('与组队服务器的连接断开了，请重试', 'error');
    },
  });
}

function cancelMpWait() {
  if (mp.mode === 'lobby') {
    mp.close();
    hideMpInvite();
    setCoopView('entry');
    setMpStatus(MP_DEFAULT_STATUS, '');
    dom.mpKeyInput?.focus();
    return;
  }
  if (mp.mode === 'game' && (mp.phase === 'starting' || mp.phase === 'citylobby' || mp.phase === 'rematch')) {
    leaveCoopTeam();
  }
}

function handleLobbyMessage(msg) {
  if (msg.t === 'waiting') {
    coopWaitingKey = msg.key;
    if (dom.coopRoomKey) dom.coopRoomKey.textContent = msg.key;
    enterCoopWaiting({ key: msg.key, text: '等待另一台电脑加入…', cancelLabel: '取消等待' });
    showMpInvite(msg.key);
    return;
  }
  if (msg.t === 'start') {
    hideMpInvite();
    if (dom.coopWaitingText) dom.coopWaitingText.textContent = '队友已加入 · 正在一起进入小城…';
    saveStoredRoom({ key: msg.key, seed: msg.seed, slot: msg.slot, token: msg.token });
    setMpStatus('队友已加入 · 正在一起进入小城…', 'busy');
    window.location.href = buildMpGameUrl(msg.seed);
    return;
  }
  if (msg.t === 'error') {
    hideMpInvite();
    setCoopView('entry');
    setMpStatus(msg.message || '组队失败，请换一个密钥重试', 'error');
  }
}

function getSlotSpawn(slot) {
  return findSlotSpawn(city, slot);
}

function ensureRemotePlayer() {
  if (remotePlayer || !mp.active || !scene) return;
  remotePlayer = new RemotePlayer({
    scene,
    slot: mp.partnerSlot,
    name: playerName(mp.partnerSlot),
  });
}

function sendBagUpdate() {
  if (!mp.active || !treasure) return;
  mp.sendBag({
    items: treasure.collected.map((item) => ({ typeId: item.typeId, value: item.def.value })),
    capacity: treasure.capacity,
    maxScore: treasure.maxScore,
    total: treasure.total,
  });
}

function setReplayButtonContent(label, arrow = '↻') {
  if (!dom.replayBtn) return;
  const labelEl = dom.replayBtn.querySelector('span');
  const arrowEl = dom.replayBtn.querySelector('.btn-arrow');
  if (labelEl) labelEl.textContent = label;
  if (arrowEl) arrowEl.textContent = arrow;
}

function resetReplayButton() {
  localReady = false;
  if (!dom.replayBtn) return;
  dom.replayBtn.disabled = false;
  setReplayButtonContent('再来一局', '↻');
  if (dom.resultsNewCityBtn) dom.resultsNewCityBtn.hidden = false;
}

function enterMultiplayerGameplay({ requestLock = false, notice = '' } = {}) {
  // Co-op rounds are started by a server message rather than a tap on the
  // start button, so the ambience has to be kicked off here as well. If the
  // context is still suspended the global gesture listeners resume it on the
  // first touch or key press.
  audio.start();
  closeCoopOverlay();
  dom.results.hidden = true;
  dom.intro.hidden = true;
  dom.intro.classList.add('is-leaving');
  dom.pause.hidden = true;
  gameActive = true;
  document.body.classList.add('playing');
  player.setActive(true);
  hud.show();
  hud.update(0.016, elapsedTime);
  if (requestLock && !isTouch) {
    lookGuard.prime();
    requestPointerLock();
  }
  if (notice) showToast(notice, 4200);
}

function beginMultiplayerRound(msg, { fromRestart = false } = {}) {
  if (msg.difficulty) coopDifficulty = normalizeDifficulty(msg.difficulty);
  ensureRemotePlayer();
  resetReplayButton();
  mp.resetRoundState();
  mp.timer = {
    endAt: msg.endAt,
    refundMs: msg.refundMs || 0,
    wishExtensionSec: msg.wishExtensionSec || 0,
    wishesUsed: msg.wishesUsed || 0,
  };
  mp.setClock(msg.serverNow);
  mp.roundIndex = msg.roundIndex || mp.roundIndex;
  const spawn = getSlotSpawn(mp.slot);
  const partnerSpawn = getSlotSpawn(mp.partnerSlot);
  player.setView({ x: spawn.x, z: spawn.z, yaw: spawn.yaw, pitch: spawn.pitch });
  startRoundState(msg.roundSeed >>> 0);
  roundRemaining = mp.remainingSeconds();
  lastRoundSecond = -1;
  updateRoundHud({ instantScore: true });
  if (remotePlayer) {
    const ground = city.surfaceHeightAt(partnerSpawn.x, partnerSpawn.z);
    remotePlayer.teleport(partnerSpawn.x, partnerSpawn.z, partnerSpawn.yaw, ground);
  }
  sendBagUpdate();
  const roundDiff = activeDifficulty();
  enterMultiplayerGameplay({
    requestLock: fromRestart && !isTouch,
    notice: fromRestart
      ? `新的一局开始 · ${roundDiff.name}难度（得分系数 ${formatCoefficient(roundDiff.coefficient)}）· 与队友继续寻物`
      : `已和${playerName(mp.partnerSlot)}会合 · ${roundDiff.name}难度（得分系数 ${formatCoefficient(roundDiff.coefficient)}）· 靠近对方按 E 查看背包并交换 · 点击画面锁定鼠标`,
  });
}

function applyMpSnapshot(readyMsg) {
  const snap = readyMsg.snapshot;
  if (!snap) return;
  if (snap.difficulty || readyMsg.difficulty) {
    coopDifficulty = normalizeDifficulty(snap.difficulty || readyMsg.difficulty);
  }
  ensureRemotePlayer();
  const mySlot = mp.slot;
  const other = mp.partnerSlot;
  const sameRound = roundStarted && !roundEnded
    && mp.roundIndex === snap.roundIndex
    && treasure.roundSeed === (snap.roundSeed >>> 0);
  const spawn = getSlotSpawn(mySlot);
  const partnerSpawn = getSlotSpawn(other);
  mp.roundIndex = snap.roundIndex || 0;
  mp.timer = {
    endAt: snap.endAt,
    refundMs: snap.refundMs || 0,
    wishExtensionSec: snap.wishExtensionSec || 0,
    wishesUsed: snap.wishesUsed || 0,
  };
  mp.setClock(snap.serverNow);
  mp.localBagRev = snap.revs?.[mySlot] || 0;
  mp.partnerPos = { x: null, y: 0, z: null, yaw: 0, moving: false };
  if (!sameRound) {
    player.setView({ x: spawn.x, z: spawn.z, yaw: spawn.yaw, pitch: spawn.pitch });
    startRoundState(snap.roundSeed >>> 0);
  }
  for (const drop of snap.drops || []) {
    treasure.addDroppedItem(drop);
  }
  for (const key of snap.opened || []) {
    treasure.applyRemoteContainerOpened(key, { instant: true });
  }
  let found = 0;
  for (const itemId of snap.collected || []) {
    const result = treasure.applyRemotePickup(itemId, { silent: true });
    if (result && result.countsForFound) found += 1;
  }
  treasure.foundCount = found;
  handleTreasureEvents();
  for (const npcIndex of snap.npcTraded || []) {
    const npc = (pedestrians?.npcs || []).find((entry) => entry.npcIndex === npcIndex);
    if (!npc) continue;
    npc.traded = true;
    npc.talking = false;
    if (npc.marker) npc.marker.visible = false;
  }
  if (snap.capacities?.[mySlot]) treasure.setCapacity(snap.capacities[mySlot]);
  treasure.setCollectedFromList(snap.bags?.[mySlot] || []);
  treasure.setWishState(snap.wishesUsed || 0, snap.wishExtensionSec || 0);
  bagSelectedIndex = -1;
  applyEquipmentEffects();
  updateEquipHud();
  syncCapacityUI();
  updateToolBar();
  if (remotePlayer) {
    const ground = city.surfaceHeightAt(partnerSpawn.x, partnerSpawn.z);
    remotePlayer.teleport(partnerSpawn.x, partnerSpawn.z, partnerSpawn.yaw, ground);
  }
  partnerStats = {
    score: Math.max(0, Number(snap.scores?.[other]) || 0),
    count: Math.max(0, Number(snap.counts?.[other]) || 0),
    capacity: Math.max(1, Number(snap.capacities?.[other]) || 40),
    maxScore: Math.max(0, Number(snap.maxScores?.[other]) || 0),
    rev: Number(snap.revs?.[other]) || 0,
  };
  mpPartnerAbandoned = Boolean(
    snap.endInfo && snap.endInfo.abandonedSlot != null && snap.endInfo.abandonedSlot !== mySlot,
  );
  if (snap.phase === 'ended' && snap.endInfo) {
    roundStarted = true;
    roundEnded = false;
    gameActive = true;
    document.body.classList.add('playing');
    hud.show();
    endRound(snap.endInfo.reason, snap.endInfo);
    return;
  }
  roundRemaining = mp.remainingSeconds();
  lastRoundSecond = -1;
  updateRoundHud({ instantScore: true });
  sendBagUpdate();
  enterMultiplayerGameplay({
    notice: sameRound
      ? '已重新连接队伍并同步进度 · 点击画面锁定鼠标'
      : '已回到队伍并同步进度 · 点击画面锁定鼠标',
  });
}

function handleMpMessage(msg) {
  switch (msg.t) {
    case 'ready': {
      if (msg.difficulty) coopDifficulty = normalizeDifficulty(msg.difficulty);
      ensureRemotePlayer();
      if (msg.snapshot) {
        applyMpSnapshot(msg);
        break;
      }
      if (!roundStarted) {
        const spawn = getSlotSpawn(mp.slot);
        player.setView({ x: spawn.x, z: spawn.z, yaw: spawn.yaw, pitch: spawn.pitch });
      }
      if (msg.phase === 'citylobby' || msg.phase === 'starting' || msg.phase === 'rematch') {
        enterCoopStaging({
          mode: msg.phase === 'citylobby' ? 'city' : msg.phase === 'rematch' ? 'replay' : 'initial',
          citySeed: msg.seed,
          selfReady: Boolean(msg.ready?.[mp.slot]),
          partnerReady: Boolean(msg.ready?.[mp.partnerSlot]),
        });
      } else {
        enterCoopWaiting({
          key: msg.key || mp.key,
          text: msg.partnerConnected ? '队友正在进入小城…' : '等待队友进入小城…',
          cancelLabel: '退出队伍',
        });
      }
      break;
    }
    case 'roundStart': {
      const fromRestart = roundEnded || roundStarted;
      beginMultiplayerRound(msg, { fromRestart });
      break;
    }
    case 'rematchStaging': {
      if (msg.difficulty) coopDifficulty = normalizeDifficulty(msg.difficulty);
      localReady = false;
      mpPartnerAbandoned = false;
      resetReplayButton();
      if (dom.results) dom.results.hidden = true;
      hideToast();
      enterCoopStaging({
        mode: 'replay',
        citySeed: msg.seed ?? seed,
        selfReady: Boolean(msg.ready?.[mp.slot]),
        partnerReady: Boolean(msg.ready?.[mp.partnerSlot]),
      });
      break;
    }
    case 'difficultyState': {
      coopDifficulty = normalizeDifficulty(msg.difficulty);
      if (coopView === 'staging') {
        renderCoopStaging();
        if (msg.slot !== mp.slot) {
          const diff = difficultyDef(coopDifficulty);
          showToast(`房主把难度设为${diff.name}（得分系数 ${formatCoefficient(diff.coefficient)}）`, 2400);
        }
      }
      break;
    }
    case 'pos':
      remotePlayer?.setTarget(mp.partnerPos);
      break;
    case 'bagScore': {
      if (msg.slot !== mp.partnerSlot) break;
      const rev = Number(msg.rev) || 0;
      if (rev < partnerStats.rev) break;
      partnerStats = {
        score: Math.max(0, Number(msg.score) || 0),
        count: Math.max(0, Math.round(Number(msg.count) || 0)),
        capacity: Math.max(1, Math.round(Number(msg.capacity) || 40)),
        maxScore: Math.max(0, Number(msg.maxScore) || 0),
        rev,
      };
      if (scoreboardOpen) renderScoreboard();
      break;
    }
    case 'pickup': {
      const result = treasure.applyRemotePickup(msg.itemId, {});
      if (result) {
        if (result.countsForFound) {
          treasure.foundCount += 1;
          if (treasure.foundCount >= treasure.total) reportRoundComplete();
        }
        hidePickupPrompt();
      }
      break;
    }
    case 'pickupDenied': {
      const item = treasure.revertPickup(msg.itemId);
      if (!item) break;
      if (item.isEquip) {
        applyEquipmentEffects();
        updateEquipHud();
        syncCapacityUI();
      }
      if (item.isTool) updateToolBar();
      bagSelectedIndex = Math.min(bagSelectedIndex, Math.max(-1, treasure.collected.length - 1));
      if (bagOpen) renderBag();
      updateRoundHud();
      sendBagUpdate();
      showToast(`${item.def.name}已经被队友先拿走了`, 2600);
      break;
    }
    case 'worldDrop': {
      const item = treasure.addDroppedItem(msg);
      if (item && msg.slot !== mp.slot) {
        showToast(`${playerName(msg.slot)}把${item.def.name}放在了脚下 · 靠近可拾取`, 2600);
      }
      break;
    }
    case 'unlockStart': {
      treasure.applyRemoteUnlockStart(msg.key, msg.duration);
      break;
    }
    case 'unlockCancel': {
      treasure.applyRemoteUnlockCancel(msg.key);
      break;
    }
    case 'unlockDenied': {
      const container = treasure.containerByKey(msg.key);
      if (!container) break;
      treasure.cancelUnlock();
      player.setMovementLocked(false);
      player.setTouchMove(0, 0);
      dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
      hidePickupPrompt();
      updateSafeStatus(false);
      showToast('队友正在开启这个容器 · 换一个目标吧', 2600);
      break;
    }
    case 'containerOpened': {
      const container = treasure.containerByKey(msg.key);
      if (!container) break;
      if (container.opened) break;
      treasure.applyRemoteContainerOpened(msg.key, {
        viaTool: Boolean(msg.viaTool),
        elapsed: elapsedTime,
        instant: false,
      });
      handleTreasureEvents();
      break;
    }
    case 'npcTraded': {
      const npc = (pedestrians?.npcs || []).find((entry) => entry.npcIndex === msg.npcIndex);
      if (!npc) break;
      if (msg.slot === mp.slot) {
        const pending = pendingNpcRequest && pendingNpcRequest.npcIndex === msg.npcIndex
          ? pendingNpcRequest
          : null;
        pendingNpcRequest = null;
        npc.pendingTrade = false;
        let index = pending ? pending.bagIndex : msg.bagIndex;
        const wantsTypeId = pending?.wantsTypeId || msg.wantsTypeId || npc.trade?.wantsTypeId;
        if (treasure.collected[index]?.typeId !== wantsTypeId) {
          index = treasure.collected.findIndex((item) => item.typeId === wantsTypeId);
        }
        const offerTypeId = pending?.offerTypeId || msg.offerTypeId;
        const result = index >= 0 ? treasure.acceptTrade(index, offerTypeId) : null;
        npc.traded = true;
        npc.talking = false;
        if (npc.marker) npc.marker.visible = false;
        if (result) {
          bagSelectedIndex = treasure.collected.length - 1;
          npc.received = result.received;
          audio.trade();
          renderBag();
          renderNpcDialog();
          updateRoundHud();
          showToast(`以物易物完成 · 你换到了${result.received.def.name} · ${formatCurrency(result.received.def.value)}`, 4200);
          sendBagUpdate();
        } else {
          if (activeNpc === npc) {
            if (bagOpen) closeBag();
            else if (dialogueOpen) closeDialogue();
          }
          showToast('背包里的物品变了，交换没有完成', 2600);
        }
      } else {
        const wasEngaged = activeNpc === npc;
        npc.traded = true;
        npc.talking = false;
        if (npc.marker) npc.marker.visible = false;
        if (wasEngaged) {
          if (bagOpen) closeBag();
          else if (dialogueOpen) closeDialogue();
        }
        showToast(`队友和${npc.trade?.name || '居民'}完成了以物易物`, 2600);
      }
      break;
    }
    case 'npcDenied': {
      const npc = (pedestrians?.npcs || []).find((entry) => entry.npcIndex === msg.npcIndex);
      pendingNpcRequest = null;
      if (npc) {
        npc.pendingTrade = false;
        if (msg.reason === 'traded') {
          npc.traded = true;
          npc.talking = false;
          if (npc.marker) npc.marker.visible = false;
          showToast('队友已经和这位居民交换过了', 2800);
        } else {
          showToast('背包里的物品变了，请重新选择', 2400);
        }
      }
      if (bagOpen) {
        renderBag();
        renderNpcDialog();
      }
      break;
    }
    case 'wishResult': {
      const pending = pendingWishRequest;
      if (msg.slot === mp.slot) pendingWishRequest = null;
      treasure.setWishState(msg.wishesUsed, msg.wishExtensionSec);
      const name = ITEM_TYPES[msg.typeId]?.name || pending?.name || '小物';
      if (msg.slot === mp.slot) {
        let index = pending ? pending.bagIndex : msg.bagIndex;
        if (treasure.collected[index]?.typeId !== msg.typeId) {
          index = treasure.collected.findIndex((item) => item.typeId === msg.typeId);
        }
        if (index >= 0) treasure.discardAt(index);
        bagSelectedIndex = -1;
        if (msg.success) {
          audio.wish(true);
          showToast(`晚风回应了愿望 · ${name}换来 ${msg.seconds} 秒 · 累计 +${treasure.wishExtension} 秒 · 剩余 ${formatRoundTime(mp.remainingSeconds())}`, 4200);
        } else {
          audio.wish(false);
          showToast(`水面沉默了一会儿 · ${name}沉入池底，搜索时间没有变化`, 3600);
        }
        sendBagUpdate();
      } else if (msg.success) {
        showToast(`队友投入${name}许愿成功 · 全队搜索时间 +${msg.seconds} 秒`, 3200);
      } else {
        showToast(`队友投入${name}许愿，水面没有回应`, 2600);
      }
      roundRemaining = mp.remainingSeconds();
      lastRoundSecond = -1;
      if (bagOpen) renderBag();
      updateRoundHud();
      break;
    }
    case 'wishDenied': {
      pendingWishRequest = null;
      showToast('本轮许愿次数或延长额度已用完', 2600);
      if (bagOpen) renderBag();
      updateRoundHud();
      break;
    }
    case 'timerSync': {
      treasure.setWishState(msg.wishesUsed, msg.wishExtensionSec);
      roundRemaining = mp.remainingSeconds();
      lastRoundSecond = -1;
      updateRoundHud();
      if (msg.slot !== mp.slot && msg.addedMs > 0) {
        showToast(`队友暂停/查看背包后补回 ${(msg.addedMs / 1000).toFixed(1)} 秒`, 2400);
      }
      break;
    }
    case 'readyState':
      break;
    case 'lobbyReadyState': {
      if (coopView !== 'staging') break;
      coopSelfReady = Boolean(msg.ready?.[mp.slot]);
      coopPartnerReady = Boolean(msg.ready?.[mp.partnerSlot]);
      renderCoopStaging();
      break;
    }
    case 'partnerLeft': {
      if (coopView === 'staging') {
        coopPartnerGone = true;
        renderCoopStaging();
        break;
      }
      if (coopView === 'waiting' && mp.phase !== 'playing') {
        if (dom.coopWaitingText) dom.coopWaitingText.textContent = '队友掉线了 · 等待重新连接…';
        break;
      }
      showToast('队友掉线了 · 等待重连（联机计时仍在继续）', 3200);
      if (scoreboardOpen) renderScoreboard();
      break;
    }
    case 'partnerBack': {
      if (coopView === 'staging') {
        coopPartnerGone = false;
        renderCoopStaging();
        break;
      }
      if (coopView === 'waiting' && mp.phase !== 'playing') {
        if (dom.coopWaitingText) dom.coopWaitingText.textContent = '队友已重新连接…';
        break;
      }
      showToast('队友已重新连接', 2200);
      if (scoreboardOpen) renderScoreboard();
      break;
    }
    case 'roundEnd': {
      if (msg.difficulty) coopDifficulty = normalizeDifficulty(msg.difficulty);
      if (msg.abandonedSlot != null) {
        mpPartnerAbandoned = msg.abandonedSlot !== mp.slot;
        mp.partnerConnected = false;
      }
      endRound(msg.reason, msg);
      break;
    }
    case 'rematchDenied': {
      if (msg.reason === 'partner-exited') {
        mpPartnerAbandoned = true;
        mp.partnerConnected = false;
        dom.replayBtn.disabled = false;
        setReplayButtonContent('返回主界面', '↗');
        if (dom.resultsNewCityBtn) dom.resultsNewCityBtn.hidden = true;
        showToast('队友已退出队伍 · 无法再来一局，点击“返回主界面”可重新组队', 3600);
      } else {
        resetReplayButton();
        showToast('暂时无法再来一局', 2800);
      }
      break;
    }
    case 'cityNew': {
      const stored = loadStoredRoom();
      if (stored) saveStoredRoom({ ...stored, seed: msg.seed });
      mp.navigating = true;
      gameActive = false;
      showToast('队友发起了换城 · 正在生成新的城市…', 2200);
      window.location.href = buildMpGameUrl(msg.seed);
      break;
    }
    case 'error': {
      if (msg.code === 'expired') {
        mp.close();
        clearStoredRoom();
        scoreboardOpen = false;
        scoreboardFromPause = false;
        if (dom.scoreboard) dom.scoreboard.hidden = true;
        mpPartnerAbandoned = false;
        if (remotePlayer) remotePlayer.setVisible(false);
        mapOpen = false;
        mapRelock = false;
        mapPauseStartedAt = 0;
        if (dom.bigMap) dom.bigMap.hidden = true;
        gameActive = false;
        roundStarted = false;
        roundEnded = true;
        document.body.classList.remove('playing');
        hud.hide();
        dom.results.hidden = true;
        dom.pause.hidden = true;
        audio.setSprintBreathing(false);
        audio.stopUnlockWork();
        audio.stopAmbience();
        dom.intro.hidden = false;
        dom.intro.classList.remove('is-leaving');
        if (dom.mpJoinBtn) dom.mpJoinBtn.disabled = false;
        closeCoopOverlay();
        showToast(msg.message || '队伍已解散，请重新组队', 3600);
      }
      break;
    }
    case 'socketClosed': {
      showToast('与服务器的连接断开 · 正在重连…', 2600);
      break;
    }
    case 'socketGaveUp': {
      showToast('无法重新连接队伍 · 请刷新页面', 4200);
      break;
    }
    default:
      break;
  }
}

dom.startBtn.addEventListener('click', () => enterGame());
dom.resumeBtn.addEventListener('click', () => enterGame({ fromResume: true }));
dom.randomIntroBtn.addEventListener('click', newCity);
dom.pauseRandomBtn.addEventListener('click', newCity);
dom.pauseBtn.addEventListener('click', pauseGame);
dom.pauseScoreBtn?.addEventListener('click', () => openScoreboard({ fromPause: true }));
dom.pauseExitBtn?.addEventListener('click', () => {
  const notice = mp.active ? '已退出到主界面 · 队友已收到本局结算' : '已退出到主界面';
  exitToMainMenu({ notice });
});
dom.scoreboardClose?.addEventListener('click', () => closeScoreboard());
dom.scoreboardDone?.addEventListener('click', () => closeScoreboard());
dom.scoreboardBackdrop?.addEventListener('click', () => closeScoreboard());
dom.muteBtn.addEventListener('click', () => toggleMute());
dom.pauseSoundBtn.addEventListener('click', () => toggleMute());
dom.soundLabBtn?.addEventListener('click', openSoundLab);
dom.soundLabClose?.addEventListener('click', closeSoundLab);
dom.soundLabBackdrop?.addEventListener('click', closeSoundLab);
dom.soundLabMute?.addEventListener('click', () => toggleMute());
dom.soundLab?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-preview]');
  if (button) previewSoundFromButton(button);
});
dom.sfxVolume?.addEventListener('input', () => {
  sfxVolume = Math.max(0, Math.min(1, Number(dom.sfxVolume.value) / 100));
  audio.setVolume(sfxVolume);
  updateVolumeUI();
  try { window.localStorage.setItem(SFX_VOLUME_KEY, String(sfxVolume)); } catch { /* ignore */ }
});
dom.sfxVolume?.addEventListener('change', () => {
  // A short click demonstrates the chosen level once the slider is released.
  audio.waitForSamples(['ui-click']).then(() => audio.uiClick());
});
dom.bobToggle.addEventListener('change', () => {
  if (player) player.bobEnabled = dom.bobToggle.checked;
});
dom.bagBtn.addEventListener('click', () => {
  if (bagOpen) closeBag();
  else openBag();
});
dom.bagClose.addEventListener('click', () => closeBag());
dom.bigMapClose?.addEventListener('click', () => closeBigMap());
dom.bigMapBackdrop?.addEventListener('click', () => closeBigMap());
dom.minimapBtn?.addEventListener('click', () => toggleBigMap());
dom.bagDiscard.addEventListener('click', () => discardSelectedBagItem());
dom.bagSubmit?.addEventListener('click', performBagAction);
dom.equipSwapChoices?.addEventListener('click', (event) => {
  const option = event.target.closest('[data-equip-slot]');
  if (!option) return;
  chooseEquipSwapSlot(Number(option.dataset.equipSlot));
});
dom.equipSwapCancel?.addEventListener('click', () => closeEquipSwap());
dom.npcTalk?.addEventListener('click', (event) => {
  // Clicking the dimmed space outside the card ends the conversation; clicks
  // inside the card are handled by the choice buttons. A click arriving in
  // the first moments belongs to the tap that opened the card, not to the
  // player asking to leave.
  if (event.target !== dom.npcTalk) return;
  if (performance.now() - dialogueOpenedAt < GHOST_CLICK_WINDOW_MS + 100) return;
  closeDialogue();
});
dom.bagGrid.addEventListener('click', (event) => {
  if (!bagOpen) return;
  const slot = event.target.closest('.bag-slot');
  if (!slot) return;
  selectBagSlot(Number(slot.dataset.slotIndex));
});
dom.collectBtn.addEventListener('pointerdown', (event) => {
  event.preventDefault();
  event.stopPropagation();
  handleCollect();
});
dom.safeStatus.addEventListener('pointerdown', beginSafeCancelHold, { passive: false });
dom.safeStatus.addEventListener('pointermove', moveSafeCancelHold, { passive: false });
dom.safeStatus.addEventListener('pointerup', endSafeCancelHold);
dom.safeStatus.addEventListener('pointercancel', endSafeCancelHold);
dom.safeStatus.addEventListener('lostpointercapture', endSafeCancelHold);
dom.safeStatus.addEventListener('contextmenu', (event) => event.preventDefault());
if (dom.toolList) {
  dom.toolList.addEventListener('pointerdown', (event) => {
    const button = event.target.closest('[data-tool]');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    useToolById(button.dataset.tool);
  });
}
dom.replayBtn.addEventListener('click', restartRound);
dom.resultsNewCityBtn.addEventListener('click', newCity);
dom.resultsExitBtn?.addEventListener('click', () => {
  audio.uiClick();
  exitToMainMenu();
});
dom.soloDifficultyOptions?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-difficulty]');
  if (!button) return;
  setSoloDifficulty(button.dataset.difficulty);
  audio.uiClick();
});
dom.coopDifficultyOptions?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-difficulty]');
  if (!button || button.disabled) return;
  if (mp.mode !== 'game' || mp.slot !== 0) return;
  if (mp.phase !== 'starting' && mp.phase !== 'citylobby' && mp.phase !== 'rematch') return;
  const next = normalizeDifficulty(button.dataset.difficulty);
  if (next === coopDifficulty) return;
  audio.uiClick();
  mp.send('setDifficulty', { difficulty: next });
});
dom.openCoopBtn?.addEventListener('click', openCoopEntry);
dom.coopCloseBtn?.addEventListener('click', closeCoopLobby);
dom.coopRerollBtn?.addEventListener('click', () => {
  if (dom.coopCreateKey) dom.coopCreateKey.value = randomRoomKey();
});
dom.coopCreateBtn?.addEventListener('click', createCoopTeam);
dom.mpJoinBtn?.addEventListener('click', joinCoopTeam);
dom.mpCopyInviteBtn?.addEventListener('click', copyMpInvite);
dom.mpCancelWaitBtn?.addEventListener('click', cancelMpWait);
dom.coopReadyBtn?.addEventListener('click', readyCoopStaging);
dom.coopLeaveBtn?.addEventListener('click', leaveCoopTeam);
dom.mpKeyInput?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    joinCoopTeam();
  }
});

document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === renderer.domElement;
  if (pointerLocked) {
    uiReleasedLock = false;
    hideToast();
    dragging = false;
    // The first delta after a lock acquisition is often the cursor's jump to
    // the lock centre, not real mouse motion.
    lookGuard.arm();
  } else {
    lookGuard.reset();
    if (uiReleasedLock) {
      uiReleasedLock = false;
      return;
    }
    if (gameActive && !bagOpen && !dialogueOpen && !mapOpen) pauseGame();
  }
});

document.addEventListener('pointerlockerror', () => {
  if (gameActive) showToast('鼠标锁定不可用 · 按住左键拖动环视', 3600);
});

document.addEventListener('keydown', (event) => {
  if (scoreboardOpen) {
    if (event.code === 'KeyF' || event.code === 'Escape') {
      event.preventDefault();
      if (!event.repeat) closeScoreboard();
    }
    return;
  }
  if (soundLabOpen) {
    if (event.code === 'Escape') {
      event.preventDefault();
      closeSoundLab();
    }
    return;
  }
  if (mapOpen) {
    if (event.code === 'Escape' || event.code === 'KeyM') {
      event.preventDefault();
      if (!event.repeat) closeBigMap();
    }
    return;
  }
  if (equipSwapOpen) {
    if (event.code === 'Digit1' || event.code === 'Numpad1') {
      event.preventDefault();
      if (!event.repeat) chooseEquipSwapSlot(0);
      return;
    }
    if (event.code === 'Digit2' || event.code === 'Numpad2') {
      event.preventDefault();
      if (!event.repeat) chooseEquipSwapSlot(1);
      return;
    }
    if (event.code === 'Escape') {
      event.preventDefault();
      if (!event.repeat) closeEquipSwap();
      return;
    }
    if (event.code === 'KeyE' || event.code === 'Enter') {
      event.preventDefault();
      return;
    }
    return;
  }
  if (event.code === 'Escape' && gameActive) {
    event.preventDefault();
    if (bagOpen) closeBag();
    else if (dialogueOpen) closeDialogue();
    else pauseGame();
    return;
  }
  if (event.code === 'KeyF' && !isTouch && !event.repeat && mp.active
    && roundStarted && !roundEnded) {
    if (gameActive && !bagOpen && !dialogueOpen && !mapOpen && !equipSwapOpen) {
      event.preventDefault();
      openScoreboard();
      return;
    }
    if (!gameActive && dom.pause && !dom.pause.hidden) {
      event.preventDefault();
      openScoreboard({ fromPause: true });
      return;
    }
  }
  if (dialogueOpen) {
    if (event.code === 'Digit1' || event.code === 'Numpad1') {
      event.preventDefault();
      if (!event.repeat) dialogueRunner.choose(0);
      return;
    }
    if (event.code === 'Digit2' || event.code === 'Numpad2') {
      event.preventDefault();
      if (!event.repeat) dialogueRunner.choose(1);
      return;
    }
    if (event.code === 'KeyE') {
      // After reading the pitch, E goes straight for the bag.
      event.preventDefault();
      if (!event.repeat) dialogueRunner.choose(0);
      return;
    }
    if (event.code === 'KeyB' || event.code === 'Tab') {
      event.preventDefault();
      return;
    }
    if (event.code === 'KeyN') toggleMute();
    return;
  }
  if (event.code === 'KeyX' && gameActive && !bagOpen && treasure?.unlockingContainer) {
    event.preventDefault();
    if (!event.repeat) cancelUnlock();
    return;
  }
  if (bagOpen) {
    if (event.code === 'KeyB' || event.code === 'Tab') {
      event.preventDefault();
      if (!event.repeat) closeBag();
      return;
    }
    if (event.code === 'ArrowLeft' || event.code === 'ArrowRight'
      || event.code === 'ArrowUp' || event.code === 'ArrowDown') {
      event.preventDefault();
      const dx = event.code === 'ArrowLeft' ? -1 : event.code === 'ArrowRight' ? 1 : 0;
      const dy = event.code === 'ArrowUp' ? -1 : event.code === 'ArrowDown' ? 1 : 0;
      moveBagSelection(dx, dy);
      return;
    }
    if (event.code === 'KeyQ') {
      event.preventDefault();
      if (!event.repeat) discardSelectedBagItem();
      return;
    }
    if (event.code === 'KeyY') {
      event.preventDefault();
      if (!event.repeat) performBagAction();
      return;
    }
    return;
  }
  if (event.code === 'KeyB' || event.code === 'Tab') {
    if (gameActive && !roundEnded) {
      event.preventDefault();
      if (!event.repeat) openBag();
    }
    return;
  }
  if (event.code === 'KeyM' && gameActive && !roundEnded) {
    event.preventDefault();
    if (!event.repeat) toggleBigMap();
    return;
  }
  const toolId = event.code === 'Digit1' || event.code === 'Numpad1' ? 'secretKey'
    : event.code === 'Digit2' || event.code === 'Numpad2' ? 'crowbar'
      : event.code === 'Digit3' || event.code === 'Numpad3' ? 'scanner'
        : event.code === 'Digit4' || event.code === 'Numpad4' ? 'firstAid' : null;
  if (toolId && gameActive && !roundEnded) {
    event.preventDefault();
    if (!event.repeat) useToolById(toolId);
    return;
  }
  if (event.code === 'KeyE' && gameActive && !roundEnded) {
    event.preventDefault();
    if (!event.repeat) handleCollect();
    return;
  }
  if (event.code === 'KeyN' && gameActive) {
    toggleMute();
  }
  if (event.code === 'Enter' && !gameActive && !dom.pause.hidden) {
    enterGame({ fromResume: true });
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && gameActive) pauseGame();
});

window.addEventListener('blur', () => {
  dragging = false;
  lookGuard.reset();
  // Alt-tabbing away must release the pointer lock. Otherwise the OS can keep
  // the hidden cursor confined to the game window while the user works in
  // another application, which feels like the mouse is trapped in one region.
  if (gameActive) pauseGame();
});

window.addEventListener('focus', () => {
  if (gameActive && pointerLocked) lookGuard.arm();
});

// Desktop mouse look: pointer lock when possible, click-and-drag as a fallback.
renderer.domElement.addEventListener('mousedown', (event) => {
  if (!gameActive || isTouch) return;
  if (event.button !== 0) return;
  if (!pointerLocked) {
    dragging = true;
    lastMouseX = event.clientX;
    lastMouseY = event.clientY;
    lookGuard.prime();
    requestPointerLock();
  }
});

window.addEventListener('mouseup', () => {
  dragging = false;
});

document.addEventListener('mousemove', (event) => {
  if (!gameActive || isTouch) return;
  let dx;
  let dy;
  if (pointerLocked) {
    dx = Number.isFinite(event.movementX) ? event.movementX : 0;
    dy = Number.isFinite(event.movementY) ? event.movementY : 0;
  } else if (dragging) {
    dx = event.clientX - lastMouseX;
    dy = event.clientY - lastMouseY;
    lastMouseX = event.clientX;
    lastMouseY = event.clientY;
  } else {
    return;
  }
  const clean = lookGuard.apply(dx, dy, performance.now());
  if (clean.x !== 0 || clean.y !== 0) {
    player.addLook(clean.x, clean.y);
  }
});

renderer.domElement.addEventListener('contextmenu', (event) => event.preventDefault());

// Touch on the scene canvas. The screen is split into two halves:
//  - Left half: a floating joystick. Its base appears wherever the thumb
//    lands and stays anchored there for the whole press, so sliding the thumb
//    never drags the centre along. Pushing the knob towards the rim sprints.
//  - Right half: dragging rotates the camera.
// On either half, a short touch that ends where it began (without dragging)
// is a tap that interacts with whatever sits under the finger.
const JOYSTICK_ZONE_RATIO = 0.5;
const JOYSTICK_KNOB_TRAVEL = 0.31;
// Sprint engages near the rim (82%) and only releases below 74%, so a thumb
// resting on the ring does not flicker in and out of sprint every frame.
const JOYSTICK_SPRINT_RATIO = 0.82;
const JOYSTICK_SPRINT_RELEASE_RATIO = 0.74;
// A left-side touch only becomes a visible joystick once the thumb slides
// this far from where it landed; a quick tap to pick up an item therefore
// interacts with the scene without ever flashing a joystick under the finger.
const JOYSTICK_SHOW_SLOP_PX = 7;
// On curved-edge (waterfall) screens and under Android's edge back gesture the
// outermost strip of the glass belongs to the system or to palm grazes. Touches
// that start there are ignored, so the joystick and camera never jump.
const EDGE_TOUCH_GUARD_PX = 16;

function isEdgeGuardTouch(clientX) {
  return clientX < EDGE_TOUCH_GUARD_PX || clientX > window.innerWidth - EDGE_TOUCH_GUARD_PX;
}

let joystickBaseX = 0;
let joystickBaseY = 0;
let joystickSprinting = false;
let joystickVisible = false;
let lastSprintCharge = -1;

// Called when the thumb actually starts sliding: the base is the original
// press-down anchor, never the current finger position.
function showFloatingJoystick() {
  joystickVisible = true;
  joystickSprinting = false;
  lastSprintCharge = -1;
  dom.joystick.classList.add('is-floating');
  dom.joystick.classList.remove('is-sprint');
  dom.joystick.style.left = `${joystickBaseX}px`;
  dom.joystick.style.top = `${joystickBaseY}px`;
  dom.joystick.style.setProperty('--sprint-charge', '0');
  dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
}

function hideFloatingJoystick() {
  joystickVisible = false;
  joystickSprinting = false;
  lastSprintCharge = -1;
  dom.joystick.classList.remove('is-floating', 'is-sprint');
  dom.joystick.style.left = '';
  dom.joystick.style.top = '';
  dom.joystick.style.removeProperty('--sprint-charge');
  dom.joystickKnob.style.transform = 'translate(-50%, -50%)';
}

function releaseJoystick() {
  joystickPointer = null;
  hideFloatingJoystick();
  if (player) player.setTouchMove(0, 0, false);
}

// dx / dy are always measured from the press-down anchor (never from the
// moving knob), so the stick direction stays relative to where the thumb began.
function moveJoystickFromBase(clientX, clientY) {
  const width = dom.joystick.offsetWidth || 100;
  const limit = width * JOYSTICK_KNOB_TRAVEL;
  let dx = clientX - joystickBaseX;
  let dy = clientY - joystickBaseY;
  const length = Math.hypot(dx, dy);
  if (length > limit) {
    dx = (dx / length) * limit;
    dy = (dy / length) * limit;
  }
  dom.joystickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  const ratio = Math.min(1, length / limit);
  const sprint = !player?.sprintLocked && (joystickSprinting
    ? ratio >= JOYSTICK_SPRINT_RELEASE_RATIO
    : ratio >= JOYSTICK_SPRINT_RATIO);
  if (sprint !== joystickSprinting) {
    joystickSprinting = sprint;
    lastSprintCharge = -1;
    dom.joystick.classList.toggle('is-sprint', sprint);
    if (sprint) {
      dom.joystick.style.setProperty('--sprint-charge', '0');
      navigator.vibrate?.(8);
    }
  }
  player.setTouchMove(dx / limit, -dy / limit, sprint);
}

renderer.domElement.addEventListener('pointerdown', (event) => {
  if (!gameActive || event.pointerType !== 'touch') return;
  if (bagOpen || dialogueOpen || mapOpen || roundEnded) return;
  if (isEdgeGuardTouch(event.clientX)) return;
  const state = {
    startX: event.clientX,
    startY: event.clientY,
    lastX: event.clientX,
    lastY: event.clientY,
    // Touch timestamps rather than handler time: a busy main thread may
    // deliver the matching pointerup late, but the tap itself was quick.
    startTime: event.timeStamp,
    travel: 0,
  };
  canvasPointers.set(event.pointerId, state);
  if (event.clientX < window.innerWidth * JOYSTICK_ZONE_RATIO && joystickPointer == null) {
    // Arm the floating joystick silently; it only appears once the thumb
    // slides, so a tap on a nearby item shows no joystick at all.
    joystickPointer = event.pointerId;
    joystickBaseX = event.clientX;
    joystickBaseY = event.clientY;
    joystickVisible = false;
    joystickSprinting = false;
    renderer.domElement.setPointerCapture?.(event.pointerId);
    return;
  }
  if (event.clientX >= window.innerWidth * JOYSTICK_ZONE_RATIO && touchLookId == null) {
    touchLookId = event.pointerId;
    renderer.domElement.setPointerCapture?.(event.pointerId);
  }
});
renderer.domElement.addEventListener('pointermove', (event) => {
  const state = canvasPointers.get(event.pointerId);
  if (!state) return;
  const dx = event.clientX - state.lastX;
  const dy = event.clientY - state.lastY;
  state.lastX = event.clientX;
  state.lastY = event.clientY;
  state.travel += Math.hypot(dx, dy);
  if (event.pointerId === joystickPointer) {
    if (!joystickVisible) {
      const fromBase = Math.hypot(event.clientX - joystickBaseX, event.clientY - joystickBaseY);
      if (fromBase < JOYSTICK_SHOW_SLOP_PX) return;
      showFloatingJoystick();
    }
    moveJoystickFromBase(event.clientX, event.clientY);
    return;
  }
  if (event.pointerId !== touchLookId) return;
  player.addLook(dx, dy, TOUCH_LOOK_SENSITIVITY);
});
const endCanvasTouch = (event) => {
  const state = canvasPointers.get(event.pointerId);
  if (!state) return;
  canvasPointers.delete(event.pointerId);
  if (event.pointerId === touchLookId) touchLookId = null;
  if (event.pointerId === joystickPointer) releaseJoystick();
  if (!gameActive || event.type !== 'pointerup') return;
  const travel = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
  const held = event.timeStamp - state.startTime;
  lastTouchDebug = {
    type: event.type, travel, total: state.travel, held, tap: false,
  };
  if (travel > TAP_SLOP_PX || state.travel > TAP_SLOP_PX * 1.8 || held > TAP_MAX_MS) return;
  lastTouchDebug.tap = true;
  // The tap's own compatibility click arrives right after this handler; keep
  // it away from any panel the tap is about to open under the finger.
  suppressClickUntil = performance.now() + GHOST_CLICK_WINDOW_MS;
  handleSceneTap(event.clientX, event.clientY);
};
document.addEventListener('click', (event) => {
  if (!event.isTrusted || performance.now() >= suppressClickUntil) return;
  suppressClickUntil = 0;
  event.preventDefault();
  event.stopPropagation();
}, true);
renderer.domElement.addEventListener('pointerup', endCanvasTouch);
renderer.domElement.addEventListener('pointercancel', endCanvasTouch);

dom.jumpBtn.addEventListener('pointerdown', (event) => {
  if (!gameActive || bagOpen || roundEnded) return;
  event.preventDefault();
  player.triggerJump();
  navigator.vibrate?.(12);
});

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.65 : 1.8));
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  if (mapOpen) drawBigMap();
}
window.addEventListener('resize', resize);
if (portraitQuery.addEventListener) portraitQuery.addEventListener('change', syncOrientationGate);
else portraitQuery.addListener?.(syncOrientationGate);
window.addEventListener('orientationchange', () => {
  window.setTimeout(syncOrientationGate, 80);
});
const onFullscreenChange = () => {
  if (isTouch && (document.fullscreenElement || document.webkitFullscreenElement)) lockScreenOrientation();
};
document.addEventListener('fullscreenchange', onFullscreenChange);
document.addEventListener('webkitfullscreenchange', onFullscreenChange);

function updateSunlight() {
  const snap = 6;
  const px = Math.round(player.pos.x / snap) * snap;
  const pz = Math.round(player.pos.z / snap) * snap;
  sunLight.target.position.set(px, 0, pz);
  sunLight.position.set(
    px + sunDirection.x * 178,
    sunDirection.y * 178,
    pz + sunDirection.z * 178,
  );
  sunLight.target.updateMatrixWorld();
}

function animate(now = performance.now()) {
  requestAnimationFrame(animate);
  const dt = Math.min(Math.max(0, now - previousFrameTime) / 1000, 0.05);
  previousFrameTime = now;
  elapsedTime += dt;
  updateSafeCancelHold();
  // While the results card covers the city, freeze the 3D world: the last
  // rendered frame stays as a static backdrop and phones no longer burn GPU
  // memory rendering a live WebGL canvas under a full-screen blur, which can
  // make mobile browsers drop the tab exactly when the results appear.
  if (roundEnded && dom.results && !dom.results.hidden) {
    if (sprintBreathHold !== 0 || audio.sprintBreathSource) {
      sprintBreathHold = 0;
      audio.setSprintBreathing(false);
    }
    return;
  }
  if (traffic) traffic.update(dt, elapsedTime);
  if (pedestrians) pedestrians.update(dt, elapsedTime, player?.pos);

  const gameplay = gameActive && player && roundStarted && !roundEnded
    && !bagOpen && !dialogueOpen && !mapOpen && !equipSwapOpen;
  if (gameplay) {
    player.setDynamicColliders(traffic?.colliders, pedestrians?.colliders);
    player.update(dt, elapsedTime);
    updateHudSpeed();
    // Layer the breathing loop over footsteps only after the player has held
    // near-top running speed (97% of the current max, shoes included) for
    // three full seconds. Slowing below the ratio, stopping or getting staggered
    // resets the hold timer and fades the loop out.
    const atTopSpeed = !player.movementLocked
      && !player.sprintLocked
      && player.knockbackTime <= 0
      && player.speed >= player.maxRunSpeed * SPRINT_BREATH_SPEED_RATIO;
    if (atTopSpeed) {
      sprintBreathHold = Math.min(SPRINT_BREATH_HOLD_SECONDS, sprintBreathHold + dt);
    } else {
      sprintBreathHold = 0;
    }
    audio.setSprintBreathing(sprintBreathHold >= SPRINT_BREATH_HOLD_SECONDS);
    // Feed the touch sprint wind-up to the joystick glow: the knob fills up as
    // the player builds speed towards a full sprint.
    if (isTouch && joystickSprinting) {
      const charge = Math.round((player.touchSprintRamp || 0) * 20) / 20;
      if (charge !== lastSprintCharge) {
        lastSprintCharge = charge;
        dom.joystick.style.setProperty('--sprint-charge', charge.toFixed(2));
      }
    }
    hud.update(dt, elapsedTime);
    talkTarget = treasure?.unlockingContainer
      ? null
      : pedestrians?.findTalkTarget(camera) || vending?.findTalkTarget(camera) || null;
  } else {
    talkTarget = null;
    sprintBreathHold = 0;
    audio.setSprintBreathing(false);
  }

  if (mp.active && remotePlayer) {
    if (mp.partnerPos.x != null) remotePlayer.setTarget(mp.partnerPos);
    remotePlayer.update(dt, elapsedTime);
  }
  if (hud) {
    hud.partnerPos = mp.active && mp.partnerConnected && mp.partnerPos.x != null
      ? { x: mp.partnerPos.x, z: mp.partnerPos.z }
      : null;
  }
  if (mapOpen && bigMap && elapsedTime - lastBigMapDraw > 0.08) {
    lastBigMapDraw = elapsedTime;
    drawBigMap();
  }
  if (mp.active) {
    if (roundStarted && !roundEnded && player) mp.sendPos(player);
    if (roundStarted && !roundEnded) {
      // Co-op countdown: the server owns the end time. It keeps ticking while
      // the bag, a dialogue or the pause card is open, and half of that window
      // is refunded when the UI closes.
      roundRemaining = mp.remainingSeconds();
      const second = Math.ceil(roundRemaining);
      if (second !== lastRoundSecond) updateRoundHud();
    }
  }

  if (treasure) {
    treasure.update(dt, elapsedTime, camera, Boolean(gameplay));
    handleTreasureEvents();
    updateInteractionPrompt(Boolean(gameplay));
  }

  if (gameplay) {
    if (scannerRevealRemaining > 0) {
      scannerRevealRemaining = Math.max(0, scannerRevealRemaining - dt);
      if (scannerRevealRemaining === 0) updateRoundHud();
    }
    if (!mp.active) {
      roundRemaining = Math.max(0, roundRemaining - dt);
      const second = Math.ceil(roundRemaining);
      if (second !== lastRoundSecond) updateRoundHud();
      if (roundRemaining <= 0) {
        endRound('time');
      } else if (treasure && treasure.foundCount >= treasure.total) {
        endRound('complete');
      }
    }
  }

  if (city) city.update(dt, elapsedTime);
  sky.update(camera, elapsedTime);
  if (player) updateSunlight();
  renderer.render(scene, camera);
}

async function boot() {
  updateMuteUI();
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 30)));
  const started = performance.now();

  city = new ProceduralCity({ scene, seed });
  scene.environment = city.environment;
  scene.environmentIntensity = 0.7;
  player = new Player({
    camera,
    city,
    audio,
    canvas: renderer.domElement,
    spawn: city.spawn,
    onImpact: handlePlayerImpact,
    onVoidRespawn: handleVoidRespawn,
  });
  traffic = new Traffic({ scene, seed, city, player });
  pedestrians = new Pedestrians({ scene, seed, traffic });
  // Vending machines are static street furniture: place them before the
  // per-round loot so safes, parcels, covers and piles all spawn around them.
  vending = new VendingMachines({ scene, city, seed, pedestrians });
  treasure = new Collectibles({ scene, city, seed });
  initSpawnInfo(treasure, vending);
  renderSoloDifficulty();
  applyDifficultyEffects();
  hud = new HUD({ city, player, treasure });
  bigMap = new BigMap({ city, player, treasure });
  hud.update(0, 0);
  updateEquipHud();
  syncCapacityUI();
  updateToolBar();
  updateRoundHud();
  updateSunlight();

  // Draw once behind the loading veil so the intro reveal is seamless.
  renderer.render(scene, camera);
  player.syncCamera();
  renderer.render(scene, camera);

  await new Promise((resolve) => {
    const wait = Math.max(0, 720 - (performance.now() - started));
    window.setTimeout(resolve, wait);
  });

  ready = true;
  dom.loading.classList.add('is-done');
  dom.intro.classList.add('is-ready');
  window.setTimeout(() => { dom.loading.hidden = true; }, 1000);
  previousFrameTime = performance.now();
  elapsedTime = 0;
  animate();

  const params = new URLSearchParams(window.location.search);
  if (params.get('play') === '1') {
    audio.start();
    dom.loading.hidden = true;
    dom.intro.hidden = true;
    startRoundState();
    gameActive = true;
    player.setActive(true);
    document.body.classList.add('playing');
    hud.show();
    hud.update(0.016, 0);
    if (!isTouch) showToast('点击画面锁定鼠标 · 按住左键拖动环视 · Esc 释放', 4600);
  }
  if (params.get('mp') === '1') {
    const storedRoom = loadStoredRoom();
    if (storedRoom && Number(storedRoom.seed) === Number(seed)) {
      setMpStatus('正在连接队伍…', 'busy');
      mp.rejoin(storedRoom, { onMessage: handleMpMessage });
    } else {
      clearStoredRoom();
      const url = new URL(window.location.href);
      url.searchParams.delete('mp');
      window.history.replaceState({}, '', url);
    }
  }
  const roomParam = params.get('room');
  if (roomParam) {
    const inviteKey = extractRoomKey(roomParam);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url);
    openCoopEntry();
    if (inviteKey.length > 16) {
      setMpStatus('邀请链接里的密钥超过 16 个字符，请手动输入正确的密钥', 'error');
    } else if (inviteKey && params.get('mp') !== '1') {
      if (dom.mpKeyInput) dom.mpKeyInput.value = inviteKey;
      startLobbyJoin(inviteKey);
    } else if (inviteKey && dom.mpKeyInput) {
      dom.mpKeyInput.value = inviteKey;
    }
  }

  window.__dusk = {
    seed, scene, camera, renderer, city, player, traffic, pedestrians, treasure, vending, hud, bigMap, sky, lookGuard, audio,
    get active() { return gameActive; },
    get round() {
      return {
        started: roundStarted,
        ended: roundEnded,
        bagOpen,
        dialogueOpen,
        mapOpen,
        remaining: roundRemaining,
        difficulty: activeDifficultyId,
      };
    },
    get difficulty() {
      const def = activeDifficulty();
      return {
        id: def.id,
        name: def.name,
        coefficient: def.coefficient,
        speedMultiplier: def.speedMultiplier,
        maxHealthMultiplier: def.maxHealthMultiplier,
        firstAidHealMultiplier: def.firstAidHealMultiplier,
        firstAidHeal: firstAidHealAmount(),
        allSafesNeedKey: def.allSafesNeedKey,
        manholesNeedCrowbar: def.manholesNeedCrowbar,
        skyWorld: Boolean(def.skyWorld),
        maxHealthPenalty: skyMaxHealthPenalty,
        solo: soloDifficulty,
        coop: coopDifficulty,
        active: activeDifficultyId,
        maxHealth,
        maxRunSpeed: player?.maxRunSpeed,
        baseSpeedMultiplier: player?.baseSpeedMultiplier,
        sprintSpeedMultiplier: player?.sprintSpeedMultiplier,
        sprintLocked: Boolean(player?.sprintLocked),
      };
    },
    get difficulties() { return DIFFICULTY_ORDER.map((id) => ({ ...DIFFICULTIES[id] })); },
    setDifficulty: (id) => {
      const next = normalizeDifficulty(id);
      setSoloDifficulty(next);
      activeDifficultyId = next;
      applyDifficultyEffects();
      if (roundStarted && !roundEnded) health = Math.min(health, maxHealth);
      updateHealthHud();
      updateRoundHud();
      return activeDifficultyId;
    },
    get dialogue() {
      return {
        open: dialogueOpen,
        npc: activeNpc?.trade
          ? {
            name: activeNpc.trade.name,
            wantsTypeId: activeNpc.trade.wantsTypeId,
            offerTypeId: activeNpc.trade.offerTypeId,
            traded: activeNpc.traded,
          }
          : null,
      };
    },
    get npcs() {
      return (pedestrians?.npcs || []).map((npc) => ({
        name: npc.trade?.name,
        x: npc.x,
        z: npc.z,
        traded: npc.traded,
        wantsTypeId: npc.trade?.wantsTypeId,
        offerTypeId: npc.trade?.offerTypeId,
        markerVisible: Boolean(npc.marker?.visible),
      }));
    },
    get talkTarget() {
      return talkTarget?.trade ? { name: talkTarget.trade.name, x: talkTarget.x, z: talkTarget.z } : null;
    },
    get vendingList() {
      return (vending?.machines || []).map((machine) => ({
        name: machine.trade?.name,
        x: machine.x,
        z: machine.z,
        frontX: machine.frontX,
        frontZ: machine.frontZ,
        yaw: machine.yaw,
        traded: machine.traded,
        singleTrade: Boolean(machine.trade?.singleTrade),
        valueGap: machine.trade?.valueGap ?? 0,
        wantsTypeId: machine.trade?.wantsTypeId,
        offerTypeId: machine.trade?.offerTypeId,
      }));
    },
    talk: () => { if (talkTarget) openDialogue(talkTarget); },
    trade: submitSelectedBagItem,
    get nearFountain() { return isNearFountain(); },
    get wishes() {
      return treasure
        ? {
          used: treasure.wishesUsed,
          extension: treasure.wishExtension,
          maxExtension: wishMaxExtension(),
          remaining: Math.max(0, wishMaxExtension() - treasure.wishExtension),
        }
        : null;
    },
    wish: wishSelectedBagItem,
    bagAction: performBagAction,
    get health() { return health; },
    get healthMax() { return maxHealth; },
    get tools() { return treasure ? { ...treasure.toolCounts } : {}; },
    get equipped() {
      return (treasure?.equipped || []).map((item) => (
        item ? { equipId: item.equipId, name: item.def.name, hint: item.def.hint } : null
      ));
    },
    get equipSwapOpen() { return equipSwapOpen; },
    chooseEquipSlot: (slotIndex) => chooseEquipSwapSlot(slotIndex),
    get sprintBreath() {
      return {
        hold: sprintBreathHold,
        holdSeconds: SPRINT_BREATH_HOLD_SECONDS,
        speedRatio: SPRINT_BREATH_SPEED_RATIO,
        active: Boolean(audio?.sprintBreathSource),
      };
    },
    get scanRemaining() { return scannerRevealRemaining; },
    get safeScan() {
      const safe = treasure?.scannedSafe || null;
      return {
        visible: Boolean(dom.safeScan?.classList.contains('is-visible')),
        scanning: Boolean(dom.reticle?.classList.contains('is-scanning')),
        safeId: safe ? safe.id : null,
        totalValue: safe ? safe.totalValue : null,
        approxValue: safe ? roundToSignificant(safe.totalValue, SCANNER_RULES.significantDigits) : null,
        text: dom.safeScanValue?.textContent || '',
        hasScanner: Boolean(treasure?.hasSafeValueScanner),
      };
    },
    get safeCancel() {
      const elapsed = safeCancelHold ? Math.max(0, performance.now() - safeCancelHold.startedAt) : 0;
      return {
        holdMs: TOUCH_CANCEL_HOLD_MS,
        holding: Boolean(safeCancelHold),
        elapsed,
        progress: Math.min(1, elapsed / TOUCH_CANCEL_HOLD_MS),
        cancellingClass: dom.safeStatus.classList.contains('is-cancelling'),
        hint: dom.safeStatusHint?.textContent || '',
        visible: dom.safeStatus.classList.contains('is-visible'),
      };
    },
    tickSafeCancelHold: () => updateSafeCancelHold(),
    setScanRemaining: (value) => {
      scannerRevealRemaining = Math.max(0, Number(value) || 0);
      updateRoundHud();
    },
    useTool: (toolId) => useToolById(toolId),
    setHealth: (value) => {
      health = Math.max(0, Math.min(maxHealth, Number(value) || 0));
      updateHealthHud();
    },
    enter: enterGame,
    pause: pauseGame,
    newCity,
    openBag,
    closeBag,
    openBigMap,
    closeBigMap,
    collect: handleCollect,
    tapTargetAt: (x, y) => {
      const hit = findTouchTarget(x, y);
      return hit ? { kind: hit.kind, inReach: hit.inReach } : null;
    },
    tapAt: (x, y) => handleSceneTap(x, y),
    get portraitBlocked() { return isPortraitBlocked(); },
    get lastTouch() { return lastTouchDebug; },
    get joystick() {
      if (!player) return null;
      return {
        active: joystickPointer != null,
        baseX: joystickBaseX,
        baseY: joystickBaseY,
        x: player.touchX,
        y: player.touchY,
        sprint: player.touchSprint,
        ramp: player.touchSprintRamp,
        speed: Math.hypot(player.vel.x, player.vel.z),
        floating: joystickVisible,
      };
    },
    get mp() {
      return {
        active: mp.active,
        mode: mp.mode,
        key: mp.key,
        seed: mp.seed,
        slot: mp.slot,
        roundIndex: mp.roundIndex,
        phase: mp.phase,
        coopView,
        selfReady: coopSelfReady,
        partnerReady: coopPartnerReady,
        partnerGone: coopPartnerGone,
        partnerConnected: mp.partnerConnected,
        partnerPos: { ...mp.partnerPos },
        bagRev: mp.localBagRev,
        timer: { ...mp.timer },
        remaining: mp.active ? mp.remainingSeconds() : null,
        totalSeconds: mp.active ? mp.totalSeconds() : null,
        bagOpen,
        localReady,
        pendingNpc: Boolean(pendingNpcRequest),
        pendingWish: Boolean(pendingWishRequest),
        difficulty: coopDifficulty,
        stagingMode: coopStagingMode,
        partnerScore: partnerStats.score,
        partnerCount: partnerStats.count,
        partnerAbandoned: mpPartnerAbandoned,
      };
    },
    get scoreboard() {
      return {
        open: scoreboardOpen,
        fromPause: scoreboardFromPause,
        selfScore: treasure?.score ?? 0,
        selfCount: treasure?.collected?.length ?? 0,
        partner: { ...partnerStats },
        abandoned: mpPartnerAbandoned,
        pauseHidden: dom.pause.hidden,
      };
    },
    openScoreboard: () => openScoreboard({ fromPause: !gameActive && Boolean(dom.pause) && !dom.pause.hidden }),
    closeScoreboard,
    exitToMainMenu,
    mpSend: (type, payload = {}) => mp.send(type, payload),
    mpComplete: () => reportRoundComplete(),
    mpCollapse: () => {
      if (!mp.active || !roundStarted || roundEnded) return;
      health = 0;
      updateHealthHud();
      treasure.score = 0;
      updateRoundHud();
      reportCollapse();
    },
    mpSpawns: () => ({
      slot0: getSlotSpawn(0),
      slot1: getSlotSpawn(1),
    }),
    endRound,
    restartRound,
    setRoundRemaining: (value) => {
      if (!roundStarted || roundEnded) return;
      roundRemaining = Math.max(0, Number(value) || 0);
      lastRoundSecond = -1;
      updateRoundHud();
    },
    setView: (view) => player.setView(view),
    setSunElevation: (elevationDeg, azimuthDeg) => {
      const el = THREE.MathUtils.degToRad(elevationDeg);
      const az = THREE.MathUtils.degToRad(azimuthDeg);
      sunDirection.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
      sky.sunDirection.copy(sunDirection);
      sky.material.uniforms.sunDirection.value.copy(sunDirection);
      updateSunlight();
    },
  };
  window.__DUSK_READY = true;
}

syncOrientationGate();

boot().catch((error) => {
  console.error(error);
  dom.loading.innerHTML = '<p>城市生成时遇到了一点风</p><small>请刷新页面重试</small>';
});

updateMuteUI();
updateVolumeUI();
