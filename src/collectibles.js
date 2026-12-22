import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CITY } from './config.js';
import { RNG } from './random.js';
import { createGlowTexture } from './textures.js';

const { PI, cos, sin, hypot, min, max } = Math;
// One shared spawn table feeds all 250 ground piles. Every type — cheap
// trinket, functional tool or special equipment — is placed by exactly the
// same candidate sampler and paired two to a pile: 250 × 2 = 500 items.
const PILE_COUNT = 250;
const BAG_CAPACITY = 40;
const INTERACT_RANGE = 3.05;
const P = CITY.BLOCK_PITCH;
const N = CITY.BLOCK_COUNT;
const HALF_BLOCK = CITY.BLOCK_SPAN / 2;
const HALF_BUILD = HALF_BLOCK - CITY.SIDEWALK_MARGIN;
const GROUND_ITEMS_PER_PILE = 2;
const SAFE_COUNT = 24;
const SAFE_INTERACT_RANGE = 2.55;
const SAFE_MIN_ALLEY = 0.9;
const SAFE_MAX_ALLEY = 3.4;
const SAFE_WIDTH = 0.6;
const SAFE_HEIGHT = 0.78;
const SAFE_DEPTH = 0.5;
const SAFE_MOUTH_INSET = 0.09;
const SAFE_MIN_SPACING = 26;
const SAFE_OPEN_MIN = 10;
const SAFE_OPEN_MAX = 30;
const SAFE_MAX_TIME_VALUE = 2400;
const SAFE_LOOT_MIN_VALUE = 22;
const SAFE_MIN_TOTAL_VALUE = 100;
const NECKLACE_TYPE_ID = 'goldNecklace';
// Design floor for any ground trinket: 0.4% of the 500-item pool. Because the
// deck is made of whole copies, the smallest attainable count is 2 = 0.4%
// (the ruby ring now shares its two copies with the first-aid kits' budget).
const MIN_TRINKET_CHANCE = 0.004;

// Small parcels sit out in the open — on sidewalks and lawns, never on the
// road. They hold cheap loot and always take the same ten seconds to crack.
const PACKAGE_COUNT = 30;
const PACKAGE_OPEN_TIME = 10;
const PACKAGE_MIN_VALUE = 100;
const PACKAGE_MAX_VALUE = 200;
const PACKAGE_INTERACT_RANGE = 2.25;
const PACKAGE_WIDTH = 0.46;
const PACKAGE_HEIGHT = 0.24;
const PACKAGE_DEPTH = 0.36;
const PACKAGE_BODY_RADIUS = 0.3;
const PACKAGE_MIN_SPACING = 6;
const PACKAGE_SPAWN_CLEAR = 5;
// Small parcels are the only source of the compact scanner gear. Each parcel
// independently rolls 20%, so a thirty-parcel round averages six scanners.
const PACKAGE_SCANNER_CHANCE = 0.2;
const SCANNER_TYPE_ID = 'smallScanner';
// Worn scanner: aiming the reticle at an unopened safe reveals its contents'
// approximate total value, rounded to two significant figures.
const SAFE_SCAN_RANGE = 25;
const SAFE_SCAN_SIGNIFICANT_DIGITS = 2;

// Manhole covers sit in the middle of the sidewalk ring around every block.
// The current density is half of the earlier pass: each building gets two
// covers on its closest sidewalk fronts (opposite sides when a whole lot has
// four), and the park keeps a pair on its north and south edges. Covers pry
// open in a fixed fifteen seconds and hide 50-300¤ of trinkets.
const MANHOLE_OPEN_TIME = 15;
const MANHOLE_MIN_VALUE = 50;
const MANHOLE_MAX_VALUE = 300;
// Covers lie flat on the pavement and are the most common lockable by far, so
// their prompt uses a much shorter reach than safes or parcels and, unless the
// player is practically standing on it, requires the view to point at the lid.
const MANHOLE_INTERACT_RANGE = 1.6;
const MANHOLE_FOCUS_LOOK_DOT = 0.8;
const MANHOLE_FOCUS_CLOSE_RANGE = 0.6;
const MANHOLE_RADIUS = 0.34;
const MANHOLE_PER_BUILDING = 2;
const MANHOLE_MIN_SPACING = 1.35;
const MANHOLE_SIDEWALK_CENTER = HALF_BLOCK - CITY.SIDEWALK_MARGIN / 2;
const MANHOLE_SIDEWALK_REACH = 4.6;
const MANHOLE_CROSS_OFFSETS = [0, -0.3, -0.6, -0.9];
const MANHOLE_ALONG_OFFSETS = [
  0, 0.34, -0.34, 0.68, -0.68, 1.05, -1.05, 1.45, -1.45, 1.9, -1.9, 2.4, -2.4,
];

// Street bins stand on the four sidewalk corners of an intersection. The
// global round places thirty of them, never more than two per intersection.
// They are opened like any other lockable container — walk up and hold the
// interaction through a fixed five-second search — and no tool bypasses them.
const TRASH_CAN_COUNT = 30;
const TRASH_CAN_MAX_PER_INTERSECTION = 2;
const TRASH_CAN_OPEN_TIME = 5;
const TRASH_CAN_MIN_VALUE = 10;
const TRASH_CAN_MAX_VALUE = 100;
const TRASH_CAN_INTERACT_RANGE = 2.35;
const TRASH_CAN_RADIUS = 0.3;
const TRASH_CAN_HEIGHT = 0.78;
const TRASH_CAN_CORNER_INSET = 1.35;
const TRASH_CAN_CORNER_OFFSET = CITY.BLOCK_PITCH / 2 - HALF_BLOCK + TRASH_CAN_CORNER_INSET;
const TRASH_CAN_SPAWN_CLEAR = 7;
const TRASH_CAN_MIN_SPACING = 1.6;

// Wishing at the central fountain. Up to two bag items may be given per
// round, and the two gifts together can never buy more than two extra minutes.
// A valuable offering both raises the chance of an answer and lengthens it;
// the item is consumed whether or not the water answers. In two-player co-op
// the granted time (and therefore the cap) is half of the solo values.
const WISH_LIMIT = 2;
const WISH_MAX_EXTENSION = 120;
const WISH_COOP_SECONDS_SCALE = 0.5;
const WISH_BASE_CHANCE = 0.45;
const WISH_MAX_CHANCE = 0.85;
const WISH_CHANCE_VALUE_SCALE = 2000;
const WISH_BASE_SECONDS = 10;
const WISH_SECONDS_PER_VALUE = 0.06;
const WISH_MAX_SECONDS = 60;
// Interaction reach is measured from the fountain centre (the basin collider
// has a 4.35 m radius, so the player can stand no closer than ~4.72 m). Inside
// the close ring the prompt is always shown; out to the full range the player
// must also be facing the pool, which keeps the trigger area to the rim
// instead of most of the surrounding lawn.
const WISH_INTERACT_RANGE = 5.5;
const WISH_INTERACT_CLOSE_RANGE = 5.0;
const WISH_INTERACT_MIN_FACING = 0.35;

// Exposed for the pre-game spawn info panel, so the numbers shown there stay
// in sync with the actual generation rules above instead of drifting in copy.
export const SPAWN_RULES = Object.freeze({
  pileCount: PILE_COUNT,
  itemsPerPile: GROUND_ITEMS_PER_PILE,
  bagCapacity: BAG_CAPACITY,
  itemInteractRange: INTERACT_RANGE,
  minTrinketChance: MIN_TRINKET_CHANCE,
  safeCount: SAFE_COUNT,
  safeOpenMin: SAFE_OPEN_MIN,
  safeOpenMax: SAFE_OPEN_MAX,
  safeLootMinValue: SAFE_LOOT_MIN_VALUE,
  safeMinTotalValue: SAFE_MIN_TOTAL_VALUE,
  packageCount: PACKAGE_COUNT,
  packageOpenTime: PACKAGE_OPEN_TIME,
  packageMinValue: PACKAGE_MIN_VALUE,
  packageMaxValue: PACKAGE_MAX_VALUE,
  packageScannerChance: PACKAGE_SCANNER_CHANCE,
  scannerRange: SAFE_SCAN_RANGE,
  scannerSignificantDigits: SAFE_SCAN_SIGNIFICANT_DIGITS,
  manholeOpenTime: MANHOLE_OPEN_TIME,
  manholeMinValue: MANHOLE_MIN_VALUE,
  manholeMaxValue: MANHOLE_MAX_VALUE,
  manholeInteractRange: MANHOLE_INTERACT_RANGE,
  trashCanCount: TRASH_CAN_COUNT,
  trashCanMaxPerIntersection: TRASH_CAN_MAX_PER_INTERSECTION,
  trashCanOpenTime: TRASH_CAN_OPEN_TIME,
  trashCanMinValue: TRASH_CAN_MIN_VALUE,
  trashCanMaxValue: TRASH_CAN_MAX_VALUE,
});

export const WISH_RULES = Object.freeze({
  limit: WISH_LIMIT,
  maxExtension: WISH_MAX_EXTENSION,
  coopSecondsScale: WISH_COOP_SECONDS_SCALE,
  baseChance: WISH_BASE_CHANCE,
  maxChance: WISH_MAX_CHANCE,
  chanceValueScale: WISH_CHANCE_VALUE_SCALE,
  baseSeconds: WISH_BASE_SECONDS,
  secondsPerValue: WISH_SECONDS_PER_VALUE,
  maxSeconds: WISH_MAX_SECONDS,
  interactRange: WISH_INTERACT_RANGE,
  closeRange: WISH_INTERACT_CLOSE_RANGE,
  minFacing: WISH_INTERACT_MIN_FACING,
});

// Round to `digits` significant figures (default 2), used by the compact
// scanner's "approximate safe value" readout.
export function roundToSignificant(value, digits = 2) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount === 0) return 0;
  const places = Math.max(1, Math.trunc(digits) || 2);
  const magnitude = Math.floor(Math.log10(Math.abs(amount)));
  const factor = 10 ** (magnitude - (places - 1));
  const rounded = Math.round(amount / factor) * factor;
  // Avoid floating noise such as 5400.000000000001 for sub-10 values.
  return Number(rounded.toPrecision(places));
}

export const SCANNER_RULES = Object.freeze({
  range: SAFE_SCAN_RANGE,
  significantDigits: SAFE_SCAN_SIGNIFICANT_DIGITS,
  packageChance: PACKAGE_SCANNER_CHANCE,
  typeId: SCANNER_TYPE_ID,
});

// Shared by the bag preview and the actual roll so the odds shown to the
// player are exactly the odds the fountain uses. `remainingExtension` trims
// the promised seconds once the round's two-minute allowance runs low.
// `secondsScale` halves the granted seconds in two-player co-op.
export function wishPreview(value, remainingExtension = WISH_MAX_EXTENSION, secondsScale = 1) {
  const remaining = max(0, min(WISH_MAX_EXTENSION, remainingExtension));
  const amount = max(0, Number(value) || 0);
  const chance = min(WISH_MAX_CHANCE, WISH_BASE_CHANCE + amount / WISH_CHANCE_VALUE_SCALE);
  const scale = Number.isFinite(secondsScale) && secondsScale > 0 ? secondsScale : 1;
  const rawSeconds = min(WISH_MAX_SECONDS, WISH_BASE_SECONDS + amount * WISH_SECONDS_PER_VALUE);
  const seconds = Math.round(rawSeconds * scale);
  return { chance, seconds: min(remaining, seconds), remaining };
}

// Ground-loot deck sizes. A trinket's per-item chance is `count / 500`, so its
// count falls as its value rises (roughly ∝ 1/√value). Every trinket keeps at
// least two copies — 0.4% of the ground pool. The twenty cards needed by the
// three new equipment pieces (coat 5, shoes 10, lockpick 5) are trimmed from
// the common band, and the five first-aid kits come from one ruby ring, two
// tin whistles and two old envelopes. Five secret keys were added by removing
// five glass marbles (40 → 35), so trinkets total 440, tools 35 and equipment
// 25; all counts still sum to 500 and the 250 piles hold exactly two items.
export const ITEM_TYPES = {
  ticket: {
    name: '旧车票', value: 3, color: '#e6cda1', count: 22, kind: 'paper',
    icon: '<rect x="3" y="6" width="18" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7 6v12M17 6v12M10 10h4M10 13h4" fill="none" stroke="currentColor" stroke-width="1.25"/>',
  },
  marble: {
    name: '玻璃弹珠', value: 1, color: '#7eb8af', count: 35, kind: 'glass',
    icon: '<circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7.5 14.5c2-4 7-6 9-3M9 7.5c2.5.7 4 2 5 4.4" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>',
  },
  ginkgo: {
    name: '银杏叶', value: 1, color: '#d9b55b', count: 40, kind: 'paper',
    icon: '<path d="M12 21v-7.2M12 13.8c-4.1 0-7.2-2.8-7.6-6.6 3.4-.4 6.2 1 7.6 4.1 1.4-3.1 4.2-4.5 7.6-4.1-.4 3.8-3.5 6.6-7.6 6.6Z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/>',
  },
  cap: {
    name: '汽水瓶盖', value: 1, color: '#b84f3f', count: 40, kind: 'metal',
    icon: '<circle cx="12" cy="12" r="7.4" fill="none" stroke="currentColor" stroke-width="1.55"/><circle cx="12" cy="12" r="4.9" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M12 4.6v2M12 17.4v2M4.6 12h2M17.4 12h2M6.8 6.8l1.4 1.4M15.8 15.8l1.4 1.4M17.2 6.8l-1.4 1.4M8.2 15.8l-1.4 1.4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  },
  button: {
    name: '旧纽扣', value: 2, color: '#8ca7a1', count: 28, kind: 'ceramic',
    icon: '<circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="1.55"/><circle cx="9.5" cy="9.5" r=".9" fill="currentColor"/><circle cx="14.5" cy="9.5" r=".9" fill="currentColor"/><circle cx="9.5" cy="14.5" r=".9" fill="currentColor"/><circle cx="14.5" cy="14.5" r=".9" fill="currentColor"/>',
  },
  chalk: {
    name: '粉笔头', value: 1, color: '#d9a9a0', count: 40, kind: 'paper',
    icon: '<path d="M5.2 15.2 14.6 5.8a2.8 2.8 0 0 1 4 4l-9.4 9.4a2.8 2.8 0 0 1-4-4Z" fill="none" stroke="currentColor" stroke-width="1.55"/><path d="m6.7 13.8 3.4 3.4M5.2 17.8l1 1" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  },
  clip: {
    name: '回形针', value: 1, color: '#aebdc0', count: 40, kind: 'silver',
    icon: '<path d="M8.6 6.8v9.5a2.3 2.3 0 0 0 4.6 0V7.6a3.5 3.5 0 0 0-7 0v8.2a4.7 4.7 0 0 0 9.4 0V6.4M11.4 10.2v5.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  },
  stamp: {
    name: '旧邮票', value: 35, color: '#cdb78f', count: 7, kind: 'paper',
    icon: '<path d="M5.5 4.5h13v15h-13z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="1.2 1.5"/><rect x="8.2" y="8.2" width="7.6" height="7.6" rx=".6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M9.7 16.5h4.6" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  },
  pebble: {
    name: '小石子', value: 1, color: '#8a9496', count: 40, kind: 'stone',
    icon: '<path d="M4.8 14.4c-1-3 .9-7 3.9-8.1s6.8 0 8.9 2.1 2 5.7 0 7.9-7.4 3-10.7 1.2-1.1-2.1-2.1-3.1Z" fill="none" stroke="currentColor" stroke-width="1.55"/><path d="M8.8 9.4c1.2-1.2 3.2-1.8 5.1-1.4" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".55"/>',
  },
  hairpin: {
    name: '黑发夹', value: 4, color: '#596563', count: 20, kind: 'silver',
    icon: '<path d="M19.4 5.4a3.2 3.2 0 0 0-4.6 0L5.4 14.8a3.2 3.2 0 0 0 4.6 4.6L19.4 10M7.9 17.2l3.2 3.2" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"/><circle cx="6.3" cy="17.8" r="1.4" fill="currentColor"/>',
  },
  cassette: {
    name: '旧磁带', value: 22, color: '#b88b6d', count: 9, kind: 'paper',
    icon: '<rect x="2.7" y="5.6" width="18.6" height="12.8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="8.2" cy="12" r="2.1" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="15.8" cy="12" r="2.1" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M9.8 12h4.4" stroke="currentColor" stroke-width="1.2"/>',
  },
  bell: {
    name: '小铜铃', value: 70, color: '#d7a15a', count: 5, kind: 'metal',
    icon: '<path d="M12 3.8c-4.2 0-5.2 4.2-5.2 7.2 0 3.2-1.7 4.2-2 5.2h14.4c-.3-1-2-2-2-5.2 0-3-1-7.2-5.2-7.2Z" fill="none" stroke="currentColor" stroke-width="1.55"/><path d="M9.8 19.1a2.3 2.3 0 0 0 4.4 0M12 3.8V2.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  },
  matchbox: {
    name: '火柴盒', value: 5, color: '#c27a4c', count: 18, kind: 'paper',
    icon: '<rect x="4" y="8" width="14" height="9" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M18 10h2.4v5H18M4 12h14M17.5 9.7v3.6" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="m20.4 9.4 1.2-.8M20.4 14.7l1.2.8" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
  },
  lipstick: {
    name: '口红', value: 180, color: '#b5433f', count: 4, kind: 'ceramic',
    icon: '<path d="M8.8 20.8h6.4l-.7-8.8H9.5l-.7 8.8Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9.7 12V6.5l4.6-2.3V12M9.7 8.3h4.6M10.7 9.7h2.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  },
  spoon: {
    name: '小汤匙', value: 25, color: '#c6cfcb', count: 8, kind: 'silver',
    icon: '<ellipse cx="8.4" cy="13.6" rx="3.1" ry="4.4" transform="rotate(-38 8.4 13.6)" fill="none" stroke="currentColor" stroke-width="1.55"/><path d="m10.8 10.8 8-8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  },
  padlock: {
    name: '铜锁', value: 55, color: '#c99a4a', count: 6, kind: 'metal',
    icon: '<rect x="5.3" y="10" width="13.4" height="10.2" rx="2" fill="none" stroke="currentColor" stroke-width="1.55"/><path d="M8.2 10V7.4a3.8 3.8 0 0 1 7.6 0V10" fill="none" stroke="currentColor" stroke-width="1.55"/><circle cx="12" cy="14.3" r="1.2" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M12 15.5v2" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  },
  envelope: {
    name: '旧信封', value: 8, color: '#dccdaa', count: 13, kind: 'paper',
    icon: '<rect x="3.5" y="6.2" width="17" height="11.6" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.55"/><path d="m4.2 7.2 7.8 5.8 7.8-5.8M4.2 16.8l5.8-5.2M19.8 16.8l-5.8-5.2" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>',
  },
  photo: {
    name: '拍立得', value: 220, color: '#8fb1ad', count: 3, kind: 'paper',
    icon: '<rect x="4.5" y="3.5" width="15" height="17" rx="1" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="7" y="6.3" width="10" height="9.4" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="14.4" cy="9.1" r="1.2" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="m7 14.5 3-3.2 2.4 2.4 1.8-1.6 2.8 2.9M8 18h8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>',
  },
  key: {
    name: '黄铜钥匙', value: 60, color: '#e8b55e', count: 5, kind: 'metal',
    icon: '<circle cx="8" cy="8" r="4.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="m10.9 10.9 7.2 7.2M14.2 14.2l2.4-2.4M16.7 16.7l2.4-2.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  },
  watch: {
    name: '旧怀表', value: 750, color: '#dfbf73', count: 3, kind: 'metal',
    icon: '<circle cx="12" cy="13" r="6.8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 9.2v4l2.6 1.4M10.2 4h3.6M12 4v2.2" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/>',
  },
  ring: {
    name: '红宝石戒指', value: 3200, color: '#e1b25c', count: 2, kind: 'metal',
    icon: '<circle cx="12" cy="15" r="5.4" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m9.4 10 2.6-4 2.6 4M10.8 10l1.2-1.6 1.2 1.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  },
  goldNecklace: {
    name: '黄金项链', value: 5080, color: '#f3cd6d', count: 0, kind: 'gold', safeOnly: true,
    icon: '<path d="M5 5.6c.4 5.3 2.9 8.6 7 8.6s6.6-3.3 7-8.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="m12 14.2 2.5 3.1-2.5 3.5-2.5-3.5 2.5-3.1Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="5" cy="4.9" r="1" fill="currentColor"/><circle cx="19" cy="4.9" r="1" fill="currentColor"/>',
  },
  earring: {
    name: '珍珠耳环', value: 1100, color: '#e4d6b8', count: 3, kind: 'silver',
    icon: '<path d="M12 3v4.2M12 7.2a3.1 3.1 0 1 0 0 6.2 3.1 3.1 0 0 0 0-6.2ZM12 13.4v2.2" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="18.5" r="2" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  },
  coin: {
    name: '旧银币', value: 260, color: '#bcc6c4', count: 3, kind: 'silver',
    icon: '<circle cx="12" cy="12" r="7.6" fill="none" stroke="currentColor" stroke-width="1.55"/><circle cx="12" cy="12" r="5.1" fill="none" stroke="currentColor" stroke-width="1.15"/><path d="m12 9.4.9 2 2.1.2-1.6 1.4.5 2.1-1.9-1.2-1.9 1.2.5-2.1-1.6-1.4 2.1-.2Z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>',
  },
  lighter: {
    name: '银打火机', value: 420, color: '#c8cdc7', count: 3, kind: 'silver',
    icon: '<path d="M7.5 20.8V6.5h9v14.3Z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/><path d="M7.5 9.5h9M10 6.5V4.4a2 2 0 0 1 4 0v2.1M14.4 14.2h1.5v4.2h-1.5z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/>',
  },
  newspaper: {
    name: '旧报纸', value: 2, color: '#dbccb0', count: 28, kind: 'paper',
    icon: '<path d="M4.6 5.2h12.8l2 1.8v11.8H4.6V5.2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M7.2 8.3h7.6M7.2 11h7.6M7.2 13.7h5.2M7.2 16.4h6.8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M4.6 5.2h12.8v2H4.6z" fill="currentColor" opacity=".24"/>',
  },
  whistle: {
    name: '铁皮哨子', value: 6, color: '#b9c3bd', count: 15, kind: 'metal',
    icon: '<path d="M3.8 9.8h9.4l5.2-3.4v11l-5.2-3.4H3.8V9.8Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="8.2" cy="12" r="1.6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M15.6 8.3a4 4 0 0 1 0 7.4M18.4 6.5v11" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  },
};

// Special equipment never enters the backpack. Unlike the consumable tools it
// lives in the two-slot equipment bar on the right for the whole round. All
// four kinds share the same two slots, so at most two pieces can be worn at
// once; picking up a third opens a replace chooser and the replaced piece is
// set back down at the player's feet.
export const EQUIP_SLOTS = 2;

export const EQUIP_TYPES = {
  sideBag: {
    name: '小侧包',
    count: 5,
    color: '#d9a05b',
    kind: 'equip',
    unique: '个',
    bagBonus: 10,
    hint: '背包 +10 格',
    icon: '<path d="M5.2 9.6h13.6l1 9.1a1.3 1.3 0 0 1-1.3 1.5H5.5a1.3 1.3 0 0 1-1.3-1.5l1-9.1Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8.4 9.4V7a3.6 3.6 0 0 1 7.2 0v2.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M4.8 13h14.4M10.4 13v2.8h3.2V13" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M11.3 13v1.2h1.4V13" fill="none" stroke="currentColor" stroke-width="1.15"/>',
  },
  thickCoat: {
    name: '厚棉衣',
    count: 5,
    color: '#c27a55',
    kind: 'equip',
    damageReduction: 0.5,
    hint: '受伤 -50%',
    icon: '<path d="M8.2 4.2 12 6.4l3.8-2.2 3.8 3-2.2 3.2-1.4-.8v10.2H7.8V9.6l-1.4.8-2.2-3.2 3.8-3Z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/><path d="M12 6.4v13.4M9.6 12.6h4.8M9.6 15.6h4.8" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/>',
  },
  lightShoes: {
    name: '轻便布鞋',
    count: 10,
    color: '#7fb3a1',
    kind: 'equip',
    unique: '双',
    sprintBonus: 0.25,
    hint: '疾跑速度 +25%',
    icon: '<path d="M4 16.4c2-.3 3.6-1.5 4.6-3.4l1.1-2.1 2.3.1 1.2 2.4c1.2.9 2.9 1.5 5 1.8 1.5.2 2.3.9 2.3 2.1v1.1H4v-2Z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/><path d="M9.9 11.2 12 13.4M4.2 16.2h3.2M14.6 15.4l1.2-1.1M17.4 16.2l1.1-.9M8 18.4v1.4M17 18.4v1.4" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/>',
  },
  lockpick: {
    name: '万能开锁器',
    count: 5,
    color: '#d3b06a',
    kind: 'equip',
    unique: '把',
    unlockSpeedup: 0.4,
    hint: '开锁等待 -40%',
    icon: '<path d="M12 3.8 5 6.4v5.2c0 4.4 2.9 7.4 7 8.6 4.1-1.2 7-4.2 7-8.6V6.4l-7-2.6Z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/><circle cx="12" cy="10.4" r="1.7" fill="none" stroke="currentColor" stroke-width="1.35"/><path d="M12 12.1v3.6M10.3 15.7h3.4" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>',
  },
  // Never enters the ground deck (count 0): every small parcel rolls a 20%
  // chance to carry one. While worn, aiming at an unopened safe shows the
  // approximate total value of its contents to two significant figures.
  smallScanner: {
    name: '小型扫描仪',
    count: 0,
    color: '#6fd8cc',
    kind: 'equip',
    unique: '台',
    safeValueScan: true,
    packageChance: PACKAGE_SCANNER_CHANCE,
    hint: '准星对准保险箱显示约值',
    icon: '<rect x="5.4" y="4.2" width="10.4" height="15.6" rx="2" fill="none" stroke="currentColor" stroke-width="1.55"/><rect x="8" y="7" width="5.2" height="4" rx=".7" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M8.2 14.2h4.8M8.2 16.8h3" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/><path d="M18 6.4a6 6 0 0 1 0 6.8M20.4 4.4a9.4 9.4 0 0 1 0 10.8" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/><circle cx="9.7" cy="17.6" r=".75" fill="currentColor"/>',
  },
};

// Functional tools never enter the backpack. They are picked up like any
// other trinket, then appear in the vertical hotbar on the right and are
// consumed with the matching number key.
export const TOOL_TYPES = {
  secretKey: {
    name: '保密钥匙',
    slot: 1,
    count: 10,
    color: '#f0c879',
    kind: 'tool',
    hint: '直接开启保险箱',
    icon: '<circle cx="8" cy="8" r="4.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m11 11 7.8 7.8M15.3 15.3l2.2-2.2M17.7 17.7l2.2-2.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M5.8 6.2 8 8.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  },
  crowbar: {
    name: '撬棍',
    slot: 2,
    count: 15,
    color: '#d36a4c',
    kind: 'tool',
    hint: '直接撬开井盖',
    icon: '<path d="M15.7 3.2c-2.9.3-4.7 2.1-5.2 4.9L4.2 18.4l1.9 1.3 6.2-10.4c2.5.4 4.5-.8 5.7-3.3l-2.3-2.8Z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/><path d="m5.4 18 3.2 2.1" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>',
  },
  scanner: {
    name: '手持探测单元',
    slot: 3,
    count: 5,
    color: '#7fe3dc',
    kind: 'tool',
    hint: '20 秒标记撬棍与钥匙位置',
    icon: '<rect x="6.2" y="3.8" width="11.6" height="16.4" rx="2" fill="none" stroke="currentColor" stroke-width="1.55"/><path d="M9 7.4h6M9 10.4h6" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/><circle cx="12" cy="15.3" r="1.5" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M18.6 5.4a7.4 7.4 0 0 1 0 6.2M20.6 3.6a10 10 0 0 1 0 9.8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  },
  firstAid: {
    name: '急救包',
    slot: 4,
    count: 5,
    color: '#e98579',
    kind: 'tool',
    heal: 20,
    hint: '回复 20 点生命',
    icon: '<rect x="4" y="7" width="16" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.55"/><path d="M9.5 7V5.2a1.2 1.2 0 0 1 1.2-1.2h2.6a1.2 1.2 0 0 1 1.2 1.2V7M12 10.2v5.6M9.2 13h5.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M4 11h16" fill="none" stroke="currentColor" stroke-width="1.15" opacity=".55"/>',
  },
};

function tinted(geometry, color, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
  g.translate(x, y, z);
  const c = new THREE.Color(color);
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function mergeParts(parts) {
  const geometry = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  geometry.computeBoundingSphere();
  return geometry;
}

function makeTicketGeometry() {
  return mergeParts([
    tinted(new THREE.BoxGeometry(0.18, 0.014, 0.095), '#dec79e', { y: 0.007 }),
    tinted(new THREE.BoxGeometry(0.112, 0.003, 0.016), '#9d5140', { x: -0.009, y: 0.016, z: 0.019 }),
    tinted(new THREE.BoxGeometry(0.1, 0.003, 0.013), '#385b56', { x: 0.015, y: 0.016, z: -0.018 }),
    tinted(new THREE.CylinderGeometry(0.008, 0.008, 0.005, 6), '#e0b96f', { x: 0.067, y: 0.017, z: 0.012 }),
  ]);
}

function makeMarbleGeometry() {
  return mergeParts([
    tinted(new THREE.SphereGeometry(0.058, 12, 8), '#72aaa1', { y: 0.058 }),
    tinted(new THREE.TorusGeometry(0.042, 0.006, 4, 14), '#f1dab6', { y: 0.066, rx: 0.55, rz: 0.4 }),
    tinted(new THREE.TorusGeometry(0.033, 0.005, 4, 12), '#b5e3cf', { y: 0.08, rx: -0.5, rz: 0.9 }),
  ]);
}

function makeGinkgoGeometry() {
  return mergeParts([
    tinted(new THREE.CylinderGeometry(0.09, 0.09, 0.006, 12, 1, false, 0, PI), '#d9b75f', { y: 0.008 }),
    tinted(new THREE.BoxGeometry(0.07, 0.007, 0.012), '#a7863c', { x: -0.035, y: 0.008 }),
    tinted(new THREE.BoxGeometry(0.034, 0.006, 0.005), '#80672f', { x: -0.082, y: 0.009, rz: 0.22 }),
  ]);
}

function makeCapGeometry() {
  return mergeParts([
    tinted(new THREE.CylinderGeometry(0.052, 0.055, 0.014, 12), '#b64f3f', { y: 0.009 }),
    tinted(new THREE.CylinderGeometry(0.044, 0.044, 0.003, 12), '#e5cf9e', { y: 0.0175 }),
    tinted(new THREE.BoxGeometry(0.034, 0.0025, 0.011), '#d5b87d', { y: 0.0195 }),
    tinted(new THREE.BoxGeometry(0.011, 0.0025, 0.034), '#d5b87d', { y: 0.0195 }),
  ]);
}

function makeButtonGeometry() {
  const parts = [
    tinted(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 16), '#98b4ad', { y: 0.007 }),
    tinted(new THREE.TorusGeometry(0.043, 0.0045, 4, 16), '#b9cbc3', { y: 0.013, rx: PI / 2 }),
  ];
  for (const [x, z] of [[-0.016, -0.016], [0.016, -0.016], [-0.016, 0.016], [0.016, 0.016]]) {
    parts.push(tinted(new THREE.CylinderGeometry(0.0055, 0.0055, 0.002, 6), '#40524d', { x, y: 0.014, z }));
  }
  return mergeParts(parts);
}

function makeChalkGeometry() {
  return mergeParts([
    tinted(new THREE.CylinderGeometry(0.017, 0.02, 0.11, 7), '#dfb2a8', { y: 0.021, rz: PI / 2 }),
    tinted(new THREE.CylinderGeometry(0.022, 0.022, 0.026, 7), '#ead5c8', { y: 0.021, rz: PI / 2 }),
  ]);
}

function makeClipGeometry() {
  const steel = '#b8c5c5';
  const shadow = '#8e9c9d';
  return mergeParts([
    tinted(new THREE.BoxGeometry(0.012, 0.007, 0.14), steel, { x: -0.028, y: 0.007, z: 0.005 }),
    tinted(new THREE.BoxGeometry(0.012, 0.007, 0.14), steel, { x: 0.028, y: 0.007, z: 0.005 }),
    tinted(new THREE.BoxGeometry(0.067, 0.007, 0.012), steel, { y: 0.007, z: 0.08 }),
    tinted(new THREE.BoxGeometry(0.012, 0.006, 0.1), shadow, { x: -0.014, y: 0.011 }),
    tinted(new THREE.BoxGeometry(0.012, 0.006, 0.1), shadow, { x: 0.014, y: 0.011 }),
    tinted(new THREE.BoxGeometry(0.04, 0.006, 0.012), shadow, { y: 0.011, z: -0.055 }),
  ]);
}

function makeStampGeometry() {
  return mergeParts([
    tinted(new THREE.BoxGeometry(0.12, 0.004, 0.09), '#e6d8ba', { y: 0.004 }),
    tinted(new THREE.BoxGeometry(0.088, 0.0025, 0.062), '#b56a52', { y: 0.0075 }),
    tinted(new THREE.TorusGeometry(0.016, 0.0035, 4, 12), '#76564f', { x: 0.025, y: 0.0095, z: 0.015, rx: PI / 2 }),
    tinted(new THREE.BoxGeometry(0.01, 0.002, 0.01), '#e6d8ba', { x: 0.025, y: 0.0095, z: 0.015 }),
  ]);
}

function makePebbleGeometry() {
  return mergeParts([
    tinted(new THREE.IcosahedronGeometry(0.062, 0), '#879395', { y: 0.04, sx: 1.25, sy: 0.62, sz: 0.95 }),
    tinted(new THREE.IcosahedronGeometry(0.026, 0), '#a2acad', { x: 0.045, y: 0.02, z: -0.025, sx: 1.2, sy: 0.7 }),
  ]);
}

function makeHairpinGeometry() {
  return mergeParts([
    tinted(new THREE.BoxGeometry(0.16, 0.006, 0.008), '#5b6868', { y: 0.008, z: -0.008 }),
    tinted(new THREE.BoxGeometry(0.16, 0.006, 0.008), '#5b6868', { y: 0.008, z: 0.008 }),
    tinted(new THREE.BoxGeometry(0.012, 0.006, 0.024), '#5b6868', { x: -0.077, y: 0.008 }),
    tinted(new THREE.SphereGeometry(0.013, 7, 5), '#d9d0b8', { x: -0.077, y: 0.014 }),
  ]);
}

function makeMatchboxGeometry() {
  const parts = [
    tinted(new THREE.BoxGeometry(0.14, 0.034, 0.088), '#8a5135', { y: 0.017 }),
    tinted(new THREE.BoxGeometry(0.105, 0.004, 0.064), '#d7b986', { y: 0.036 }),
    tinted(new THREE.BoxGeometry(0.006, 0.028, 0.084), '#4a372d', { x: 0.072, y: 0.016 }),
  ];
  for (const z of [-0.022, 0.022]) {
    parts.push(tinted(new THREE.CylinderGeometry(0.0035, 0.0035, 0.06, 5), '#d8c29a', { x: 0.09, y: 0.012, z, rz: PI / 2 }));
    parts.push(tinted(new THREE.CylinderGeometry(0.006, 0.006, 0.011, 6), '#a94334', { x: 0.118, y: 0.012, z, rz: PI / 2 }));
  }
  return mergeParts(parts);
}

function makeLipstickGeometry() {
  return mergeParts([
    tinted(new THREE.CylinderGeometry(0.03, 0.031, 0.055, 10), '#aeb6b2', { y: 0.029 }),
    tinted(new THREE.CylinderGeometry(0.024, 0.024, 0.008, 10), '#d2ad64', { y: 0.059 }),
    tinted(new THREE.CylinderGeometry(0.021, 0.021, 0.03, 10), '#7e3c34', { y: 0.076 }),
    tinted(new THREE.CylinderGeometry(0.017, 0.014, 0.045, 10), '#b8403d', { y: 0.112 }),
    tinted(new THREE.SphereGeometry(0.014, 7, 5), '#c24b46', { y: 0.137, sy: 0.7 }),
  ]);
}

function makeSpoonGeometry() {
  return mergeParts([
    tinted(new THREE.SphereGeometry(0.05, 8, 6), '#c3c9c3', { x: -0.055, y: 0.018, sx: 1.25, sy: 0.24, sz: 0.78 }),
    tinted(new THREE.BoxGeometry(0.14, 0.012, 0.02), '#b7bfb9', { x: 0.045, y: 0.009 }),
    tinted(new THREE.TorusGeometry(0.011, 0.0035, 4, 8), '#d6dad2', { x: 0.105, y: 0.015, rx: PI / 2 }),
  ]);
}

function makePadlockGeometry() {
  return mergeParts([
    tinted(new THREE.BoxGeometry(0.1, 0.088, 0.036), '#c09348', { y: 0.045 }),
    tinted(new THREE.TorusGeometry(0.032, 0.007, 5, 14, PI), '#d0a75b', { y: 0.096 }),
    tinted(new THREE.CylinderGeometry(0.0065, 0.0065, 0.004, 8), '#4b4033', { x: -0.038, y: 0.052, z: 0.019, rx: PI / 2 }),
    tinted(new THREE.CylinderGeometry(0.0065, 0.0065, 0.004, 8), '#4b4033', { x: 0.038, y: 0.052, z: 0.019, rx: PI / 2 }),
    tinted(new THREE.BoxGeometry(0.014, 0.016, 0.003), '#4b4033', { y: 0.048, z: 0.0195 }),
  ]);
}

function makeEnvelopeGeometry() {
  return mergeParts([
    tinted(new THREE.BoxGeometry(0.16, 0.005, 0.11), '#dccdaa', { y: 0.005 }),
    tinted(new THREE.BoxGeometry(0.14, 0.0025, 0.09), '#c8b58d', { y: 0.008 }),
    tinted(new THREE.BoxGeometry(0.06, 0.002, 0.005), '#b6a17a', { x: -0.035, y: 0.0105, z: -0.03, ry: 0.55 }),
    tinted(new THREE.BoxGeometry(0.06, 0.002, 0.005), '#b6a17a', { x: 0.035, y: 0.0105, z: -0.03, ry: -0.55 }),
    tinted(new THREE.CylinderGeometry(0.017, 0.017, 0.006, 10), '#a8483f', { y: 0.013 }),
  ]);
}

function makePhotoGeometry() {
  return mergeParts([
    tinted(new THREE.BoxGeometry(0.13, 0.005, 0.15), '#e7dfcb', { y: 0.005 }),
    tinted(new THREE.BoxGeometry(0.095, 0.003, 0.11), '#72918d', { y: 0.0085, z: -0.012 }),
    tinted(new THREE.BoxGeometry(0.095, 0.0015, 0.03), '#9db7ac', { y: 0.0103, z: -0.045 }),
    tinted(new THREE.CylinderGeometry(0.012, 0.012, 0.0015, 10), '#ecd9ae', { x: 0.025, y: 0.0105, z: -0.035 }),
    tinted(new THREE.BoxGeometry(0.095, 0.0015, 0.02), '#4c645b', { y: 0.0103, z: 0.032 }),
  ]);
}

function makeRingGeometry() {
  return mergeParts([
    tinted(new THREE.TorusGeometry(0.052, 0.009, 6, 18), '#d8aa54', { y: 0.062 }),
    tinted(new THREE.BoxGeometry(0.008, 0.02, 0.008), '#d8aa54', { y: 0.102 }),
    tinted(new THREE.IcosahedronGeometry(0.02, 0), '#a83f45', { y: 0.115, sx: 1.1, sy: 0.9 }),
  ]);
}

function makeGoldNecklaceGeometry() {
  return mergeParts([
    tinted(new THREE.TorusGeometry(0.085, 0.008, 6, 24), '#efc45f', { y: 0.185 }),
    tinted(new THREE.TorusGeometry(0.015, 0.0045, 5, 10), '#ffe3a0', { y: 0.118, z: 0.003, rx: PI / 2 }),
    tinted(new THREE.OctahedronGeometry(0.034, 0), '#ffd56f', { y: 0.072, sy: 1.45 }),
    tinted(new THREE.SphereGeometry(0.011, 7, 5), '#fff0c2', { x: 0.085, y: 0.185 }),
    tinted(new THREE.SphereGeometry(0.011, 7, 5), '#fff0c2', { x: -0.085, y: 0.185 }),
  ]);
}

function makeEarringGeometry() {
  return mergeParts([
    tinted(new THREE.TorusGeometry(0.016, 0.004, 5, 12), '#c4cbc8', { y: 0.112 }),
    tinted(new THREE.BoxGeometry(0.006, 0.055, 0.006), '#c4cbc8', { y: 0.078 }),
    tinted(new THREE.CylinderGeometry(0.01, 0.006, 0.01, 8), '#c4cbc8', { y: 0.061 }),
    tinted(new THREE.SphereGeometry(0.023, 8, 6), '#e8ddc8', { y: 0.035 }),
  ]);
}

function makeCoinGeometry() {
  const parts = [
    tinted(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 18), '#b9c4c2', { y: 0.007 }),
    tinted(new THREE.CylinderGeometry(0.047, 0.047, 0.003, 18), '#9aa8a5', { y: 0.0145 }),
  ];
  for (let i = 0; i < 3; i++) {
    parts.push(tinted(new THREE.BoxGeometry(0.055, 0.002, 0.008), '#e0e5dd', { y: 0.017, ry: (i / 3) * PI }));
  }
  return mergeParts(parts);
}

function makeLighterGeometry() {
  return mergeParts([
    tinted(new THREE.BoxGeometry(0.06, 0.095, 0.03), '#c1c7c3', { y: 0.048 }),
    tinted(new THREE.BoxGeometry(0.062, 0.021, 0.032), '#394442', { y: 0.106 }),
    tinted(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 10), '#232b2a', { y: 0.112, rz: PI / 2 }),
    tinted(new THREE.BoxGeometry(0.005, 0.04, 0.008), '#7b8581', { x: 0.032, y: 0.06, z: 0.011 }),
    tinted(new THREE.BoxGeometry(0.064, 0.006, 0.006), '#9da8a3', { y: 0.055, z: 0.016 }),
  ]);
}

function makeNewspaperGeometry() {
  const parts = [
    tinted(new THREE.BoxGeometry(0.19, 0.007, 0.14), '#e2d4b6', { y: 0.005 }),
    tinted(new THREE.BoxGeometry(0.16, 0.004, 0.115), '#d1c09b', { x: 0.008, y: 0.0115, z: -0.004, ry: 0.03 }),
    tinted(new THREE.BoxGeometry(0.012, 0.009, 0.138), '#b7a680', { x: 0.097, y: 0.009 }),
  ];
  for (let i = 0; i < 4; i++) {
    parts.push(tinted(new THREE.BoxGeometry(0.115 - i * 0.013, 0.0015, 0.006), '#6d6251', {
      x: -0.018, y: 0.0142, z: -0.036 + i * 0.021,
    }));
  }
  parts.push(tinted(new THREE.BoxGeometry(0.07, 0.0015, 0.012), '#8e7d62', { x: -0.035, y: 0.0142, z: 0.045 }));
  return mergeParts(parts);
}

function makeWhistleGeometry() {
  return mergeParts([
    tinted(new RoundedBoxGeometry(0.13, 0.05, 0.045, 2, 0.012), '#aeb9b2', { y: 0.03 }),
    tinted(new RoundedBoxGeometry(0.06, 0.026, 0.032, 2, 0.008), '#939f99', { x: -0.09, y: 0.026 }),
    tinted(new THREE.CylinderGeometry(0.016, 0.016, 0.008, 12), '#4a524f', { x: 0.02, y: 0.056 }),
    tinted(new THREE.TorusGeometry(0.02, 0.005, 5, 12), '#c5cfc8', { x: 0.078, y: 0.03, ry: PI / 2 }),
    tinted(new THREE.BoxGeometry(0.05, 0.006, 0.026), '#d9c48f', { x: -0.02, y: 0.056, rz: 0.04 }),
  ]);
}

function makeCassetteGeometry() {
  return mergeParts([
    tinted(new THREE.BoxGeometry(0.17, 0.038, 0.108), '#59483d', { y: 0.019 }),
    tinted(new THREE.BoxGeometry(0.118, 0.004, 0.066), '#dccdaa', { y: 0.04, x: -0.01 }),
    tinted(new THREE.CylinderGeometry(0.021, 0.021, 0.008, 10), '#2d3635', { y: 0.044, x: -0.032 }),
    tinted(new THREE.CylinderGeometry(0.021, 0.021, 0.008, 10), '#2d3635', { y: 0.044, x: 0.032 }),
    tinted(new THREE.BoxGeometry(0.03, 0.004, 0.075), '#a85440', { y: 0.043, x: 0.072 }),
  ]);
}

function makeSecretKeyGeometry() {
  return mergeParts([
    tinted(new THREE.TorusGeometry(0.07, 0.016, 6, 18), '#e2b25f', { y: 0.23 }),
    tinted(new THREE.CylinderGeometry(0.016, 0.019, 0.19, 8), '#c89544', { y: 0.10 }),
    tinted(new THREE.BoxGeometry(0.075, 0.024, 0.026), '#f0c879', { x: 0.02, y: 0.035 }),
    tinted(new THREE.BoxGeometry(0.055, 0.022, 0.026), '#f0c879', { x: 0.012, y: 0.07 }),
    tinted(new THREE.BoxGeometry(0.105, 0.13, 0.018), '#3f3a2c', { x: -0.11, y: 0.11, rz: 0.2 }),
    tinted(new THREE.BoxGeometry(0.022, 0.026, 0.02), '#7fe3dc', { x: -0.11, y: 0.11, z: 0.014 }),
    tinted(new THREE.TorusGeometry(0.017, 0.005, 5, 10), '#9a8d68', { x: -0.155, y: 0.18, z: 0.012 }),
  ]);
}

function makeCrowbarGeometry() {
  return mergeParts([
    tinted(new THREE.CylinderGeometry(0.025, 0.032, 0.52, 8), '#a84838', { y: 0.28 }),
    tinted(new THREE.TorusGeometry(0.085, 0.026, 6, 14, PI * 1.35), '#7f3428', {
      x: -0.055, y: 0.55, z: 0.0, rz: -0.52,
    }),
    tinted(new THREE.BoxGeometry(0.11, 0.03, 0.05), '#c6c4b8', { x: 0.02, y: 0.025, rz: 0.05 }),
    tinted(new THREE.CylinderGeometry(0.033, 0.033, 0.04, 8), '#d9c8a0', { y: 0.44 }),
    tinted(new THREE.CylinderGeometry(0.032, 0.032, 0.035, 8), '#d9c8a0', { y: 0.12 }),
  ]);
}

function makeScannerGeometry() {
  return mergeParts([
    tinted(new THREE.BoxGeometry(0.16, 0.19, 0.055), '#243330', { y: 0.11 }),
    tinted(new THREE.BoxGeometry(0.115, 0.10, 0.014), '#7fd6cf', { y: 0.135, z: 0.035 }),
    tinted(new THREE.BoxGeometry(0.115, 0.018, 0.012), '#d7efe8', { y: 0.155, z: 0.043 }),
    tinted(new THREE.BoxGeometry(0.07, 0.055, 0.03), '#151d1b', { y: 0.025, z: 0.01 }),
    tinted(new THREE.CylinderGeometry(0.009, 0.012, 0.14, 6), '#9bb8b0', { x: 0.045, y: 0.27 }),
    tinted(new THREE.SphereGeometry(0.018, 8, 6), '#8ff0e5', { x: 0.045, y: 0.345 }),
    tinted(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 8), '#e0b96f', {
      x: -0.085, y: 0.16, rz: PI / 2,
    }),
  ]);
}

function makeSideBagGeometry() {
  return mergeParts([
    tinted(new RoundedBoxGeometry(0.26, 0.22, 0.1, 2, 0.035), '#8a5a3b', { y: 0.115 }),
    tinted(new RoundedBoxGeometry(0.268, 0.095, 0.108, 2, 0.028), '#a56c45', { y: 0.185, z: 0.004 }),
    tinted(new RoundedBoxGeometry(0.1, 0.082, 0.036, 2, 0.012), '#7a4f34', { y: 0.08, z: 0.056 }),
    tinted(new THREE.BoxGeometry(0.055, 0.03, 0.014), '#d9b56d', { y: 0.152, z: 0.061 }),
    tinted(new THREE.BoxGeometry(0.012, 0.044, 0.012), '#d9b56d', { y: 0.132, z: 0.063 }),
    tinted(new THREE.TorusGeometry(0.115, 0.014, 6, 20, PI), '#6f4a33', { y: 0.225 }),
    tinted(new THREE.TorusGeometry(0.018, 0.0045, 4, 10), '#e0b96f', { x: 0.072, y: 0.06, z: 0.058 }),
  ]);
}

// A folded padded coat: three quilted layers, a cream collar and brass buttons.
function makeThickCoatGeometry() {
  return mergeParts([
    tinted(new RoundedBoxGeometry(0.3, 0.105, 0.24, 2, 0.035), '#9f5b3c', { y: 0.052 }),
    tinted(new RoundedBoxGeometry(0.32, 0.06, 0.255, 2, 0.028), '#b96f4d', { y: 0.112 }),
    tinted(new RoundedBoxGeometry(0.318, 0.06, 0.25, 2, 0.028), '#a25d3f', { y: 0.172 }),
    tinted(new RoundedBoxGeometry(0.2, 0.05, 0.15, 2, 0.02), '#e2cca3', { y: 0.218 }),
    tinted(new RoundedBoxGeometry(0.05, 0.145, 0.07, 2, 0.02), '#8d4f36', { x: 0.158, y: 0.09, rz: -0.22 }),
    tinted(new RoundedBoxGeometry(0.05, 0.145, 0.07, 2, 0.02), '#8d4f36', { x: -0.158, y: 0.09, rz: 0.22 }),
    tinted(new THREE.CylinderGeometry(0.015, 0.015, 0.014, 8), '#e8c274', { x: -0.04, y: 0.115, z: 0.128 }),
    tinted(new THREE.CylinderGeometry(0.015, 0.015, 0.014, 8), '#e8c274', { x: -0.04, y: 0.172, z: 0.128 }),
  ]);
}

// A pair of soft cloth shoes with pale soles, set side by side.
function makeLightShoesGeometry() {
  const shoe = (x, color) => [
    tinted(new RoundedBoxGeometry(0.09, 0.07, 0.2, 2, 0.026), color, { x, y: 0.04, z: -0.015 }),
    tinted(new RoundedBoxGeometry(0.098, 0.026, 0.212, 2, 0.012), '#e8dcc0', { x, y: 0.014, z: -0.015 }),
    tinted(new RoundedBoxGeometry(0.078, 0.048, 0.08, 2, 0.02), color, { x, y: 0.072, z: 0.045 }),
    tinted(new THREE.BoxGeometry(0.092, 0.012, 0.028), '#f1e6cc', { x, y: 0.084, z: 0.012 }),
  ];
  return mergeParts([
    ...shoe(-0.058, '#4f7168'),
    ...shoe(0.058, '#5d8378'),
  ]);
}

// A small leather roll of picks with two brass tools laid across it.
function makeLockpickGeometry() {
  return mergeParts([
    tinted(new RoundedBoxGeometry(0.17, 0.022, 0.095, 2, 0.012), '#3d4a48', { x: -0.03, y: 0.012, ry: 0.25 }),
    tinted(new THREE.BoxGeometry(0.2, 0.012, 0.018), '#d2a85a', { x: -0.02, y: 0.032, ry: 0.25 }),
    tinted(new THREE.BoxGeometry(0.028, 0.016, 0.05), '#e4c179', { x: 0.068, y: 0.034, z: -0.03, ry: 0.25 }),
    tinted(new THREE.BoxGeometry(0.02, 0.012, 0.11), '#b8c2bd', { x: 0.045, y: 0.026, z: 0.055, ry: -0.3 }),
    tinted(new THREE.BoxGeometry(0.04, 0.014, 0.026), '#b8c2bd', { x: 0.1, y: 0.027, z: 0.098, ry: -0.3 }),
    tinted(new THREE.TorusGeometry(0.028, 0.01, 5, 12), '#6d7a75', { x: -0.112, y: 0.026, z: 0.018, rx: PI / 2 }),
    tinted(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 8), '#e8c274', { x: 0.005, y: 0.028, z: -0.018 }),
  ]);
}

// A pocket-sized safe scanner: dark teal shell, cyan screen, stub antenna and
// a small brass dial, distinct from the taller handheld reveal tool.
function makeSmallScannerGeometry() {
  return mergeParts([
    tinted(new RoundedBoxGeometry(0.17, 0.06, 0.105, 2, 0.018), '#2e403d', { y: 0.032 }),
    tinted(new RoundedBoxGeometry(0.174, 0.014, 0.108, 2, 0.008), '#3b524d', { y: 0.062 }),
    tinted(new THREE.BoxGeometry(0.088, 0.006, 0.05), '#77dcd1', { x: -0.025, y: 0.071, z: 0.008 }),
    tinted(new THREE.BoxGeometry(0.012, 0.008, 0.036), '#c9f2ec', { x: -0.025, y: 0.074, z: 0.008 }),
    tinted(new THREE.CylinderGeometry(0.016, 0.016, 0.01, 10), '#d9b56d', { x: 0.055, y: 0.074, z: -0.02 }),
    tinted(new THREE.BoxGeometry(0.02, 0.012, 0.03), '#16211f', { x: 0.05, y: 0.072, z: 0.028 }),
    tinted(new THREE.CylinderGeometry(0.007, 0.009, 0.075, 6), '#9bb8b0', { x: 0.072, y: 0.096, z: -0.038, rz: -0.35 }),
    tinted(new THREE.SphereGeometry(0.012, 7, 5), '#8ff0e5', { x: 0.086, y: 0.13, z: -0.038 }),
    tinted(new THREE.BoxGeometry(0.04, 0.008, 0.05), '#243330', { x: -0.04, y: 0.01, z: -0.062, ry: 0.3 }),
  ]);
}

function makeBellGeometry() {
  return mergeParts([
    tinted(new THREE.ConeGeometry(0.064, 0.105, 10, 1, true), '#ca9550', { y: 0.062 }),
    tinted(new THREE.TorusGeometry(0.019, 0.006, 5, 10), '#e0b96d', { y: 0.128, rx: PI / 2 }),
    tinted(new THREE.SphereGeometry(0.016, 7, 5), '#a77836', { y: 0.018 }),
  ]);
}

function makeKeyGeometry() {
  return mergeParts([
    tinted(new THREE.TorusGeometry(0.041, 0.011, 6, 14), '#d8a752', { y: 0.184 }),
    tinted(new THREE.BoxGeometry(0.022, 0.132, 0.018), '#c18f43', { y: 0.09 }),
    tinted(new THREE.BoxGeometry(0.052, 0.017, 0.018), '#e4b65f', { x: 0.018, y: 0.035 }),
    tinted(new THREE.BoxGeometry(0.042, 0.016, 0.018), '#e4b65f', { x: 0.012, y: 0.064 }),
  ]);
}

function makeWatchGeometry() {
  return mergeParts([
    tinted(new THREE.CylinderGeometry(0.066, 0.066, 0.025, 16), '#c49b4b', { y: 0.0132 }),
    tinted(new THREE.CylinderGeometry(0.052, 0.052, 0.028, 16), '#e7d5ac', { y: 0.016 }),
    tinted(new THREE.BoxGeometry(0.006, 0.003, 0.036), '#574a3b', { x: -0.011, y: 0.032, rz: 0.32 }),
    tinted(new THREE.BoxGeometry(0.004, 0.003, 0.026), '#574a3b', { x: 0.012, y: 0.033, rz: -0.9 }),
    tinted(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 8), '#d2aa5a', { x: 0.072, y: 0.013, rz: PI / 2 }),
    tinted(new THREE.TorusGeometry(0.019, 0.005, 4, 10), '#d2aa5a', { x: 0.093, y: 0.013, rx: PI / 2 }),
  ]);
}

// A small red first-aid case with a cream cross on the lid and a carry handle.
function makeFirstAidGeometry() {
  return mergeParts([
    tinted(new RoundedBoxGeometry(0.24, 0.12, 0.17, 2, 0.03), '#a9423a', { y: 0.06 }),
    tinted(new RoundedBoxGeometry(0.246, 0.03, 0.176, 2, 0.014), '#cf5d52', { y: 0.118 }),
    tinted(new THREE.BoxGeometry(0.11, 0.016, 0.034), '#f3e7d4', { y: 0.136 }),
    tinted(new THREE.BoxGeometry(0.034, 0.016, 0.11), '#f3e7d4', { y: 0.136 }),
    tinted(new THREE.TorusGeometry(0.045, 0.012, 6, 14, PI), '#6f2f2a', { y: 0.185 }),
    tinted(new THREE.BoxGeometry(0.028, 0.024, 0.012), '#e8c274', { x: 0.085, y: 0.088, z: 0.088 }),
  ]);
}

const GEOMETRY_MAKERS = {
  ticket: makeTicketGeometry,
  marble: makeMarbleGeometry,
  ginkgo: makeGinkgoGeometry,
  cap: makeCapGeometry,
  button: makeButtonGeometry,
  chalk: makeChalkGeometry,
  clip: makeClipGeometry,
  stamp: makeStampGeometry,
  pebble: makePebbleGeometry,
  hairpin: makeHairpinGeometry,
  cassette: makeCassetteGeometry,
  bell: makeBellGeometry,
  matchbox: makeMatchboxGeometry,
  lipstick: makeLipstickGeometry,
  spoon: makeSpoonGeometry,
  padlock: makePadlockGeometry,
  envelope: makeEnvelopeGeometry,
  photo: makePhotoGeometry,
  key: makeKeyGeometry,
  watch: makeWatchGeometry,
  ring: makeRingGeometry,
  goldNecklace: makeGoldNecklaceGeometry,
  earring: makeEarringGeometry,
  coin: makeCoinGeometry,
  lighter: makeLighterGeometry,
  newspaper: makeNewspaperGeometry,
  whistle: makeWhistleGeometry,
};

const TOOL_GEOMETRY_MAKERS = {
  secretKey: makeSecretKeyGeometry,
  crowbar: makeCrowbarGeometry,
  scanner: makeScannerGeometry,
  firstAid: makeFirstAidGeometry,
};

const EQUIP_GEOMETRY_MAKERS = {
  sideBag: makeSideBagGeometry,
  thickCoat: makeThickCoatGeometry,
  lightShoes: makeLightShoesGeometry,
  lockpick: makeLockpickGeometry,
  smallScanner: makeSmallScannerGeometry,
};

const ALL_ITEM_DEFS = { ...ITEM_TYPES, ...TOOL_TYPES, ...EQUIP_TYPES };
const ALL_GEOMETRY_MAKERS = {
  ...GEOMETRY_MAKERS,
  ...TOOL_GEOMETRY_MAKERS,
  ...EQUIP_GEOMETRY_MAKERS,
};

export class Collectibles {
  constructor({ scene, city, seed }) {
    this.scene = scene;
    this.city = city;
    this.seed = seed;
    this.roundIndex = 0;
    this.roundSeed = 0;
    this.group = new THREE.Group();
    this.group.name = 'collectibles';
    scene.add(this.group);
    this.collected = [];
    this.score = 0;
    this.focused = null;
    this.total = PILE_COUNT * GROUND_ITEMS_PER_PILE;
    this.baseCapacity = BAG_CAPACITY;
    this.capacity = BAG_CAPACITY;
    this.equipped = Array(EQUIP_SLOTS).fill(null);
    this.foundCount = 0;
    this.cameraWorld = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this.toItem = new THREE.Vector3();
    this.dummy = new THREE.Object3D();
    this.dummy.rotation.order = 'YXZ';
    this.glowTexture = createGlowTexture();
    this.meshes = new Map();
    this.byType = new Map();
    this.glints = null;
    // Co-op discards respawn as glowing ground items at the dropper's feet so
    // the partner can simply walk over and pick them up.
    this.droppedGroup = new THREE.Group();
    this.droppedGroup.name = 'dropped-items';
    this.group.add(this.droppedGroup);
    this.droppedItems = [];
    this.droppedById = new Map();

    // Safes hide in the narrow gaps between buildings; small parcels wait out
    // on the sidewalks and lawns. Both join the same lockable-container pool,
    // so their loot uses the regular item, crosshair and bag rules once open.
    this.safes = [];
    this.packages = [];
    this.containers = [];
    this.focusedContainer = null;
    this.unlockingContainer = null;
    // Unopened safe currently under the reticle while the worn scanner is
    // active, or null. Read by the HUD to show the approximate contents value.
    this.scannedSafe = null;
    this.containerEvents = [];
    this.safeGroup = new THREE.Group();
    this.safeGroup.name = 'safes';
    this.group.add(this.safeGroup);
    this.safeGeometries = [];
    this.safeMaterials = [];
    this.safeBeaconMaterial = null;
    this.safeStaticMesh = null;
    this.safeDoorMesh = null;
    this.safeSeamMesh = null;
    this.safeBeacons = null;
    this.safeBeaconPositions = null;
    this._safeDoorMatrix = new THREE.Matrix4();
    this._safeDoorLocal = new THREE.Matrix4();
    this._safeDoorRotation = new THREE.Matrix4();
    this.packageGroup = new THREE.Group();
    this.packageGroup.name = 'packages';
    this.group.add(this.packageGroup);
    this.packageGeometries = [];
    this.packageMaterials = [];
    this.packageBeaconMaterial = null;
    this.packageBodyMesh = null;
    this.packageLidMesh = null;
    this.packageBeacons = null;
    this.packageBeaconPositions = null;
    this._packageLidMatrix = new THREE.Matrix4();
    this._packageLidLocal = new THREE.Matrix4();
    this._packageLidRotation = new THREE.Matrix4();
    this.manholes = [];
    this.manholeGroup = new THREE.Group();
    this.manholeGroup.name = 'manholes';
    this.group.add(this.manholeGroup);
    this.manholeGeometries = [];
    this.manholeMaterials = [];
    this.manholeStaticMesh = null;
    this.manholeLidMesh = null;
    this.manholeBeacons = null;
    this.manholeBeaconPositions = null;
    this.manholeBeaconMaterial = null;
    this._manholeLidMatrix = new THREE.Matrix4();
    this._manholeLidLocal = new THREE.Matrix4();
    this._manholeLidRotation = new THREE.Matrix4();
    this.trashCans = [];
    this.trashCanGroup = new THREE.Group();
    this.trashCanGroup.name = 'trash-cans';
    this.group.add(this.trashCanGroup);
    this.trashCanGeometries = [];
    this.trashCanMaterials = [];
    this.trashCanBodyMesh = null;
    this.trashCanLidMesh = null;
    this.trashCanBeacons = null;
    this.trashCanBeaconPositions = null;
    this.trashCanBeaconMaterial = null;
    this._trashCanLidMatrix = new THREE.Matrix4();
    this._trashCanLidLocal = new THREE.Matrix4();
    this._trashCanLidRotation = new THREE.Matrix4();
    this.toolCounts = Object.fromEntries(Object.keys(TOOL_TYPES).map((id) => [id, 0]));
    this.toolItems = [];
    this.equipItems = [];
    this.groundItemCount = 0;
    this.pileCount = 0;
    // Offers carried by the ten marked traders are extra bag items, not part of
    // the 500-item ground pool. They still raise the round's achievable ceiling.
    this.tradeOfferDefs = [];
    this.wishesUsed = 0;
    this.wishExtension = 0;
    // Difficulty rules applied on top of the generated layout: normal/hard
    // require a secret key for every safe and a crowbar for every manhole.
    this.allSafesNeedKey = false;
    this.manholesNeedCrowbar = false;
    this._startNewLayout();
  }

  setDifficultyRules({ allSafesNeedKey = false, manholesNeedCrowbar = false } = {}) {
    this.allSafesNeedKey = Boolean(allSafesNeedKey);
    this.manholesNeedCrowbar = Boolean(manholesNeedCrowbar);
    this._applyDifficultyRules();
  }

  _applyDifficultyRules() {
    for (const safe of this.safes || []) {
      if (safe.baseRequiresKey == null) safe.baseRequiresKey = Boolean(safe.requiresKey);
      safe.requiresKey = safe.baseRequiresKey || this.allSafesNeedKey;
    }
    for (const manhole of this.manholes || []) {
      manhole.requiresCrowbar = this.manholesNeedCrowbar;
    }
  }

  _nextRoundSeed() {
    this.roundIndex += 1;
    const entropy = Math.floor(Math.random() * 0x100000000) >>> 0;
    return (((this.seed >>> 0) ^ entropy ^ Math.imul(this.roundIndex, 0x9e3779b1)) >>> 0);
  }

  _disposeVisuals() {
    this._disposeDroppedItems();
    for (const mesh of this.meshes.values()) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.meshes.clear();
    this.byType.clear();
    if (this.glints) {
      this.group.remove(this.glints);
      this.glints.geometry.dispose();
      this.glints.material.dispose();
      this.glints = null;
    }
    this._disposeSafes();
    this._disposeTrashCans();
    this._disposePackages();
    this._disposeManholes();
    this.containers = [];
    this.focusedContainer = null;
    this.unlockingContainer = null;
    this.containerEvents = [];
  }

  _disposeSafes() {
    for (const safe of this.safes) {
      if (!safe.collider) continue;
      const index = this.city.colliders.indexOf(safe.collider);
      if (index >= 0) this.city.colliders.splice(index, 1);
    }
    while (this.safeGroup.children.length) {
      this.safeGroup.remove(this.safeGroup.children[0]);
    }
    for (const geometry of this.safeGeometries) geometry.dispose();
    for (const material of this.safeMaterials) material.dispose();
    this.safeGeometries = [];
    this.safeMaterials = [];
    this.safeBeaconMaterial = null;
    this.safeStaticMesh = null;
    this.safeDoorMesh = null;
    this.safeSeamMesh = null;
    this.safeBeacons = null;
    this.safeBeaconPositions = null;
    this.safes = [];
  }

  _disposeTrashCans() {
    for (const can of this.trashCans) {
      if (!can.collider) continue;
      const index = this.city.colliders.indexOf(can.collider);
      if (index >= 0) this.city.colliders.splice(index, 1);
    }
    while (this.trashCanGroup.children.length) {
      this.trashCanGroup.remove(this.trashCanGroup.children[0]);
    }
    for (const geometry of this.trashCanGeometries) geometry.dispose();
    for (const material of this.trashCanMaterials) material.dispose();
    this.trashCanGeometries = [];
    this.trashCanMaterials = [];
    this.trashCanBodyMesh = null;
    this.trashCanLidMesh = null;
    this.trashCanBeacons = null;
    this.trashCanBeaconPositions = null;
    this.trashCanBeaconMaterial = null;
    this.trashCans = [];
  }

  _disposePackages() {
    while (this.packageGroup.children.length) {
      this.packageGroup.remove(this.packageGroup.children[0]);
    }
    for (const geometry of this.packageGeometries) geometry.dispose();
    for (const material of this.packageMaterials) material.dispose();
    this.packageGeometries = [];
    this.packageMaterials = [];
    this.packageBeaconMaterial = null;
    this.packageBodyMesh = null;
    this.packageLidMesh = null;
    this.packageBeacons = null;
    this.packageBeaconPositions = null;
    this.packages = [];
  }

  _disposeManholes() {
    while (this.manholeGroup.children.length) {
      this.manholeGroup.remove(this.manholeGroup.children[0]);
    }
    for (const geometry of this.manholeGeometries) geometry.dispose();
    for (const material of this.manholeMaterials) material.dispose();
    this.manholeGeometries = [];
    this.manholeMaterials = [];
    this.manholeStaticMesh = null;
    this.manholeLidMesh = null;
    this.manholeBeacons = null;
    this.manholeBeaconPositions = null;
    this.manholeBeaconMaterial = null;
    this.manholes = [];
  }

  _startNewLayout(forcedSeed = null) {
    this._disposeVisuals();
    // The city is seeded, but each round draws a fresh loot layout. This makes
    // replaying the same city feel like a new hunt instead of a memory test.
    // Co-op rounds pass the server's shared seed so both clients deal the
    // exact same layout, containers and loot.
    this.roundSeed = forcedSeed == null ? this._nextRoundSeed() : (forcedSeed >>> 0);
    this.rng = new RNG(this.roundSeed);
    // Tools and equipment are collected fresh each round; neither enters the
    // backpack. The two equipment slots empty out and any side-bag expansion
    // is reset before the ceiling is recomputed below.
    this.toolCounts = Object.fromEntries(Object.keys(TOOL_TYPES).map((id) => [id, 0]));
    this.toolItems = [];
    this.equipItems = [];
    this.equipped = Array(EQUIP_SLOTS).fill(null);
    this.capacity = BAG_CAPACITY;
    this.groundItemCount = 0;
    this.pileCount = 0;
    // Lockables are placed before the ground loot so the item sampler can stay
    // clear of them. Their contents then join the same item list. Bins come
    // first so safe generation can also keep their door approach patch clear;
    // parcels and manholes then avoid both sets of colliders.
    this.trashCans = this._generateTrashCans();
    this.safes = this._generateSafes();
    this.packages = this._generatePackages();
    this.manholes = this._generateManholes();
    this.containers = [...this.safes, ...this.trashCans, ...this.packages, ...this.manholes];
    this._applyDifficultyRules();
    this.items = this._generateItems();
    // Trader offers are re-dealt by the caller right after this layout reset;
    // clear the previous round's offers before the first ceiling calculation.
    this.tradeOfferDefs = [];
    // The bag holds `capacity` items, so the achievable ceiling is the most
    // valuable trinkets currently scattered across the city and hidden away.
    this._updateMaxScore();
    this.collected = [];
    this.score = 0;
    this.focused = null;
    this.foundCount = 0;
    this.wishesUsed = 0;
    this.wishExtension = 0;
    this._buildMeshes();
    this._buildGlints();
    this._buildSafeVisuals();
    this._buildTrashCanVisuals();
    this._buildPackageVisuals();
    this._buildManholeVisuals();
    this.update(0, 0, null, false);
  }

  _isInside(collider, x, z, padding) {
    return x > collider.minX - padding && x < collider.maxX + padding
      && z > collider.minZ - padding && z < collider.maxZ + padding;
  }

  _isValidPoint(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const kx = Math.floor(x / P);
    const kz = Math.floor(z / P);
    if (kx < -N || kx >= N || kz < -N || kz >= N) return false;
    const surface = this.city.surfaceInfoAt(x, z);
    if (surface.height <= 0 || surface.type === 'road' || surface.type === 'crosswalk') return false;
    if (hypot(x - this.city.spawn.x, z - this.city.spawn.z) < 4.2) return false;
    // Ground loot should never sit inside a parcel — the lid has to read as a
    // single clean silhouette from the street.
    for (const pkg of this.packages) {
      if (hypot(x - pkg.x, z - pkg.z) < 0.72) return false;
    }
    // Covers are flush with the pavement, so a pile on top of one would read as
    // floating loot over a closed lid. All 500 items share this exclusion.
    for (const manhole of this.manholes) {
      if (hypot(x - manhole.x, z - manhole.z) < 0.6) return false;
    }
    for (const collider of this.city.colliders) {
      if (collider.kind === 'building' || collider.kind === 'fountain') {
        if (this._isInside(collider, x, z, 0.2)) return false;
      } else if (this._isInside(collider, x, z, 0.1)) {
        return false;
      }
    }
    return true;
  }

  _buildCandidates() {
    const byBlock = new Map();
    const rng = this.rng;
    const add = (x, z, anchorKind) => {
      if (!this._isValidPoint(x, z)) return;
      const kx = Math.floor(x / P);
      const kz = Math.floor(z / P);
      const key = `${kx},${kz}`;
      let list = byBlock.get(key);
      if (!list) {
        list = [];
        byBlock.set(key, list);
      }
      list.push({ x, z, blockX: kx, blockZ: kz, anchorKind, distance: hypot(x - this.city.spawn.x, z - this.city.spawn.z) });
    };

    const propKinds = new Set(['tree', 'street-lamp', 'bench', 'planter', 'park-sign']);
    for (const prop of this.city.colliders) {
      if (!propKinds.has(prop.kind)) continue;
      const cx = (prop.minX + prop.maxX) / 2;
      const cz = (prop.minZ + prop.maxZ) / 2;
      const half = Math.max(prop.maxX - prop.minX, prop.maxZ - prop.minZ) / 2;
      const tries = prop.kind === 'tree' || prop.kind === 'street-lamp' ? 3 : 5;
      for (let i = 0; i < tries; i++) {
        const angle = rng.float(0, PI * 2);
        const offset = half + rng.float(0.3, 1.05);
        add(cx + cos(angle) * offset, cz + sin(angle) * offset, prop.kind);
      }
    }

    // Guarantee an open-ish candidate in every block: the player should never
    // have to enter a building or impossible courtyard to find an item.
    for (let bx = -N; bx < N; bx++) {
      for (let bz = -N; bz < N; bz++) {
        const cx = (bx + 0.5) * P;
        const cz = (bz + 0.5) * P;
        for (let i = 0; i < 10; i++) {
          const side = i % 4;
          const along = rng.float(-11.4, 11.4);
          const edge = HALF_BLOCK - 1.25;
          let x = cx;
          let z = cz;
          if (side === 0) z = cz - edge;
          else if (side === 1) x = cx + edge;
          else if (side === 2) z = cz + edge;
          else x = cx - edge;
          if (side % 2 === 0) x = cx + along;
          else z = cz + along;
          add(x, z, 'open');
        }
      }
    }
    return byBlock;
  }

  _safeSpotClear(x, z, halfX, halfZ, padding = 0.04) {
    for (const collider of this.city.colliders) {
      if (collider.kind === 'safe') continue;
      if (collider.shape === 'circle') {
        const nearestX = Math.max(x - halfX, Math.min(collider.x, x + halfX));
        const nearestZ = Math.max(z - halfZ, Math.min(collider.z, z + halfZ));
        const reach = collider.radius + padding;
        if (hypot(nearestX - collider.x, nearestZ - collider.z) < reach) return false;
        continue;
      }
      if (x + halfX + padding > collider.minX && x - halfX - padding < collider.maxX
        && z + halfZ + padding > collider.minZ && z - halfZ - padding < collider.maxZ) {
        return false;
      }
    }
    return true;
  }

  // Circular footprint cleared against every static collider, including other
  // lockables. Parcels use this so they never sink into a bench, tree or box.
  _clearOfColliders(x, z, radius, padding = 0) {
    for (const collider of this.city.colliders) {
      if (collider.shape === 'circle') {
        const reach = collider.radius + radius + padding;
        if (hypot(x - collider.x, z - collider.z) < reach) return false;
        continue;
      }
      if (x + radius + padding > collider.minX && x - radius - padding < collider.maxX
        && z + radius + padding > collider.minZ && z - radius - padding < collider.maxZ) {
        return false;
      }
    }
    return true;
  }

  _pushSafeCandidate(list, x, z, yaw, axis, blockId) {
    const surface = this.city.surfaceInfoAt(x, z);
    if (surface.type !== 'pavement') return;
    if (hypot(x - this.city.spawn.x, z - this.city.spawn.z) < 5.5) return;
    const acrossX = axis === 'z';
    const halfX = acrossX ? SAFE_WIDTH / 2 : SAFE_DEPTH / 2;
    const halfZ = acrossX ? SAFE_DEPTH / 2 : SAFE_WIDTH / 2;
    if (!this._safeSpotClear(x, z, halfX, halfZ, 0.05)) return;
    // Keep a player-sized patch clear in front of the door so every safe can
    // actually be approached from the street side of the alley.
    const normalX = sin(yaw);
    const normalZ = cos(yaw);
    const approachX = x + normalX * (SAFE_DEPTH / 2 + 0.9);
    const approachZ = z + normalZ * (SAFE_DEPTH / 2 + 0.9);
    if (!this._safeSpotClear(approachX, approachZ, 0.42, 0.42, 0.02)) return;
    list.push({
      x, z, yaw, axis, halfX, halfZ, blockId,
      distance: hypot(x - this.city.spawn.x, z - this.city.spawn.z),
    });
  }

  _addSafeGapCandidates(out, a, b, blockId) {
    const overlapX = min(a.maxX, b.maxX) - max(a.minX, b.minX);
    const overlapZ = min(a.maxZ, b.maxZ) - max(a.minZ, b.minZ);

    // Side-by-side buildings leave a north/south alley between them.
    const left = a.minX <= b.minX ? a : b;
    const right = a.minX <= b.minX ? b : a;
    const gapX = right.minX - left.maxX;
    if (gapX >= SAFE_MIN_ALLEY && gapX <= SAFE_MAX_ALLEY && overlapZ >= 3.0) {
      const x = (left.maxX + right.minX) / 2;
      for (const dir of [1, -1]) {
        const mouth = dir > 0 ? max(a.maxZ, b.maxZ) : min(a.minZ, b.minZ);
        const z = mouth - dir * (SAFE_DEPTH / 2 + SAFE_MOUTH_INSET);
        this._pushSafeCandidate(out, x, z, dir > 0 ? 0 : PI, 'z', blockId);
      }
    }

    // Front-to-back buildings leave an east/west alley.
    const front = a.minZ <= b.minZ ? a : b;
    const back = a.minZ <= b.minZ ? b : a;
    const gapZ = back.minZ - front.maxZ;
    if (gapZ >= SAFE_MIN_ALLEY && gapZ <= SAFE_MAX_ALLEY && overlapX >= 3.0) {
      const z = (front.maxZ + back.minZ) / 2;
      for (const dir of [1, -1]) {
        const mouth = dir > 0 ? max(a.maxX, b.maxX) : min(a.minX, b.minX);
        const x = mouth - dir * (SAFE_DEPTH / 2 + SAFE_MOUTH_INSET);
        this._pushSafeCandidate(out, x, z, dir > 0 ? PI / 2 : -PI / 2, 'x', blockId);
      }
    }
  }

  _generateSafes() {
    const rng = this.rng;
    const byBlock = new Map();
    for (const block of this.city.mapBlocks) {
      if (block.park || block.buildings.length < 2) continue;
      const blockId = `${block.cx},${block.cz}`;
      const candidates = [];
      for (let i = 0; i < block.buildings.length; i++) {
        for (let j = i + 1; j < block.buildings.length; j++) {
          this._addSafeGapCandidates(candidates, block.buildings[i], block.buildings[j], blockId);
        }
      }
      if (candidates.length > 0) byBlock.set(blockId, candidates);
    }
    if (byBlock.size === 0) return [];

    // One safe per building block keeps the boxes spread through the whole
    // city instead of clustering in a handful of alleys.
    const blockIds = rng.shuffle([...byBlock.keys()]);
    const chosen = [];
    const pickFromBlock = (blockId) => {
      if (chosen.length >= SAFE_COUNT) return false;
      const options = rng.shuffle([...byBlock.get(blockId)]);
      let best = options[0];
      let bestDistance = -1;
      for (const option of options) {
        let nearest = Infinity;
        for (const safe of chosen) {
          nearest = min(nearest, hypot(option.x - safe.x, option.z - safe.z));
        }
        if (chosen.length === 0) { best = option; bestDistance = Infinity; break; }
        if (nearest > bestDistance) {
          bestDistance = nearest;
          best = option;
        }
      }
      chosen.push(best);
      return true;
    };

    // Put one near the spawn so the mechanic is easy to discover, then fill
    // the remaining slots from randomly ordered blocks across all districts.
    const nearbyBlock = blockIds.find((blockId) => (
      byBlock.get(blockId).some((candidate) => candidate.distance < 62)
    ));
    if (nearbyBlock) pickFromBlock(nearbyBlock);
    for (const blockId of blockIds) {
      if (chosen.length >= SAFE_COUNT) break;
      if (blockId !== nearbyBlock) pickFromBlock(blockId);
    }
    // More than enough eligible blocks normally exist. This fallback only
    // matters if a future city layout has very few building gaps.
    if (chosen.length < SAFE_COUNT) {
      for (const candidates of byBlock.values()) {
        for (const candidate of rng.shuffle([...candidates])) {
          if (chosen.length >= SAFE_COUNT) break;
          if (chosen.every((safe) => hypot(safe.x - candidate.x, safe.z - candidate.z) >= SAFE_MIN_SPACING)) {
            chosen.push(candidate);
          }
        }
      }
    }

    const lootPool = Object.keys(ITEM_TYPES).filter((typeId) => (
      !ITEM_TYPES[typeId].safeOnly && ITEM_TYPES[typeId].value >= SAFE_LOOT_MIN_VALUE
    ));
    const premiumPool = lootPool.filter((typeId) => ITEM_TYPES[typeId].value >= SAFE_MIN_TOTAL_VALUE);
    // Exactly one safe hides the gold necklace and gets a key-only lock, so
    // every round has one clear jackpot for the secret key.
    const necklaceSafeId = chosen.length > 0 ? rng.int(0, chosen.length - 1) : -1;
    return chosen.map((spot, id) => {
      const hasNecklace = id === necklaceSafeId;
      const safe = {
        kind: 'safe',
        label: '保险箱',
        id,
        x: spot.x,
        z: spot.z,
        yaw: spot.yaw,
        axis: spot.axis,
        baseY: this.city.surfaceHeightAt(spot.x, spot.z),
        halfX: spot.halfX,
        halfZ: spot.halfZ,
        focusHeight: SAFE_HEIGHT * 0.55,
        interactRange: SAFE_INTERACT_RANGE,
        progress: 0,
        duration: SAFE_OPEN_MIN,
        requiresKey: hasNecklace,
        unlocking: false,
        opened: false,
        openAnim: 0,
        baseMatrix: null,
        phase: rng.float(0, PI * 2),
        items: [],
        loot: [],
      };
      safe.loot = this._generateSafeLoot(hasNecklace, lootPool, premiumPool);
      const totalValue = safe.loot.reduce((sum, entry) => sum + entry.def.value, 0);
      // The more the box holds, the longer the lock takes to give way. Every
      // normal safe stays inside the ten-to-thirty-second window; the key-only
      // box never runs the timer, but its listed duration is the full 30 s.
      safe.duration = hasNecklace
        ? SAFE_OPEN_MAX
        : SAFE_OPEN_MIN + (SAFE_OPEN_MAX - SAFE_OPEN_MIN) * min(1, totalValue / SAFE_MAX_TIME_VALUE);
      safe.totalValue = totalValue;
      safe.collider = {
        minX: safe.x - safe.halfX,
        maxX: safe.x + safe.halfX,
        minZ: safe.z - safe.halfZ,
        maxZ: safe.z + safe.halfZ,
        kind: 'safe',
      };
      this.city.colliders.push(safe.collider);
      return safe;
    });
  }

  _generateSafeLoot(hasNecklace, pool, premiumPool) {
    const rng = this.rng;
    const loot = [];
    const used = new Set();
    const push = (typeId) => {
      loot.push({ typeId, def: ITEM_TYPES[typeId] });
      used.add(typeId);
    };
    if (hasNecklace) {
      push(NECKLACE_TYPE_ID);
      const extras = rng.int(0, 2);
      for (const typeId of rng.shuffle([...pool])) {
        if (loot.length >= 1 + extras) break;
        if (used.has(typeId)) continue;
        push(typeId);
      }
      return loot;
    }
    // The first item alone already meets the 100¤ floor, even for a one-item
    // safe; the remaining 0-2 slots then add whatever fits the safe's mix.
    push(rng.pick(premiumPool));
    const wanted = rng.int(1, 3);
    for (const typeId of rng.shuffle([...pool])) {
      if (loot.length >= wanted) break;
      if (used.has(typeId)) continue;
      push(typeId);
    }
    return loot;
  }

  _generatePackageLoot() {
    const loot = this._generatePackageTrinketLoot();
    // The compact scanner only ever appears in small parcels, one per parcel
    // at most, with an independent 20% roll per parcel.
    if (this.rng.next() < PACKAGE_SCANNER_CHANCE) {
      loot.push({ typeId: SCANNER_TYPE_ID, def: EQUIP_TYPES[SCANNER_TYPE_ID] });
    }
    return loot;
  }

  _generatePackageTrinketLoot() {
    const rng = this.rng;
    // Small parcels carry 1–3 cheap trinkets whose total must land between
    // 100¤ and 200¤. Random 1–3 item draws are tried first so parcels keep
    // varied combinations; if none lands in the band, fall back to one item
    // that already meets the 100¤ floor and top it up within the 200¤ cap.
    const pool = Object.keys(ITEM_TYPES).filter((typeId) => (
      !ITEM_TYPES[typeId].safeOnly && ITEM_TYPES[typeId].value <= PACKAGE_MAX_VALUE
    ));
    for (let attempt = 0; attempt < 48; attempt++) {
      const wanted = rng.int(1, 3);
      const loot = [];
      let totalValue = 0;
      for (const typeId of rng.shuffle([...pool])) {
        if (loot.length >= wanted) break;
        const def = ITEM_TYPES[typeId];
        if (totalValue + def.value > PACKAGE_MAX_VALUE) continue;
        loot.push({ typeId, def });
        totalValue += def.value;
      }
      if (loot.length > 0 && totalValue >= PACKAGE_MIN_VALUE) return loot;
    }
    const guaranteed = pool.filter((typeId) => ITEM_TYPES[typeId].value >= PACKAGE_MIN_VALUE);
    const firstType = guaranteed.length > 0 ? rng.pick(guaranteed) : pool[0];
    const loot = [{ typeId: firstType, def: ITEM_TYPES[firstType] }];
    let totalValue = ITEM_TYPES[firstType].value;
    for (const typeId of rng.shuffle(pool.filter((id) => id !== firstType))) {
      if (loot.length >= 3) break;
      const def = ITEM_TYPES[typeId];
      if (totalValue + def.value > PACKAGE_MAX_VALUE) continue;
      loot.push({ typeId, def });
      totalValue += def.value;
    }
    return loot;
  }

  _packageSpotClear(x, z, placed, relaxed) {
    if (hypot(x - this.city.spawn.x, z - this.city.spawn.z) < PACKAGE_SPAWN_CLEAR) return false;
    const surface = this.city.surfaceInfoAt(x, z);
    // Pavement and park lawn are fine; the road (height zero) never is.
    if (surface.height <= 0 || surface.type === 'road' || surface.type === 'crosswalk') return false;
    const spacing = relaxed ? 2.2 : PACKAGE_MIN_SPACING;
    for (const pkg of placed) {
      if (hypot(x - pkg.x, z - pkg.z) < spacing) return false;
    }
    // The parcel itself has to clear props and other lockables, and the player
    // needs a little room around it to stand and reach the lock.
    if (!this._clearOfColliders(x, z, PACKAGE_BODY_RADIUS, 0.18)) return false;
    if (!this._clearOfColliders(x, z, 0.78, 0.05)) return false;
    return true;
  }

  _generatePackages() {
    const rng = this.rng;
    const packages = [];
    const blocks = rng.shuffle([...this.city.mapBlocks]);
    const placeInBlock = (block, attempts, relaxed) => {
      for (let i = 0; i < attempts; i++) {
        const x = block.cx + rng.float(-HALF_BLOCK + 0.6, HALF_BLOCK - 0.6);
        const z = block.cz + rng.float(-HALF_BLOCK + 0.6, HALF_BLOCK - 0.6);
        if (!this._packageSpotClear(x, z, packages, relaxed)) continue;
        packages.push({
          kind: 'package',
          label: '小包裹',
          id: packages.length,
          x,
          z,
          yaw: rng.float(0, PI * 2),
          baseY: this.city.surfaceHeightAt(x, z) + 0.004,
          focusHeight: 0.32,
          interactRange: PACKAGE_INTERACT_RANGE,
          progress: 0,
          duration: PACKAGE_OPEN_TIME,
          unlocking: false,
          opened: false,
          openAnim: 0,
          baseMatrix: null,
          phase: rng.float(0, PI * 2),
          items: [],
          loot: this._generatePackageLoot(),
        });
        return true;
      }
      return false;
    };

    // One parcel per block spreads the thirty finds across the city. The
    // second, relaxed pass only matters if some blocks were too crowded.
    for (const block of blocks) {
      if (packages.length >= PACKAGE_COUNT) break;
      placeInBlock(block, 24, false);
    }
    for (let i = 0; i < 3000 && packages.length < PACKAGE_COUNT; i++) {
      placeInBlock(blocks[rng.int(0, blocks.length - 1)], 1, true);
    }
    return packages;
  }

  _manholeSpotClear(x, z, placed, spacing = MANHOLE_MIN_SPACING, padding = 0.05) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const surface = this.city.surfaceInfoAt(x, z);
    if (surface.height <= 0 || surface.type === 'road' || surface.type === 'crosswalk') return false;
    if (hypot(x - this.city.spawn.x, z - this.city.spawn.z) < 1.6) return false;
    // Parcels also sit out on the sidewalks; never bury one under a cover.
    for (const pkg of this.packages) {
      if (hypot(x - pkg.x, z - pkg.z) < 0.95) return false;
    }
    for (const manhole of placed) {
      if (hypot(x - manhole.x, z - manhole.z) < spacing) return false;
    }
    // A flush cover has no collision body, but it still should not poke out
    // from under a tree trunk, lamp post or bench.
    return this._clearOfColliders(x, z, MANHOLE_RADIUS + padding, 0.01);
  }

  _manholePoint(block, edge, along, cross = 0) {
    const depth = MANHOLE_SIDEWALK_CENTER + cross;
    if (edge === 'north') return { x: block.cx + along, z: block.cz - depth };
    if (edge === 'south') return { x: block.cx + along, z: block.cz + depth };
    if (edge === 'west') return { x: block.cx - depth, z: block.cz + along };
    return { x: block.cx + depth, z: block.cz + along };
  }

  _tryManholeSpot(block, edge, along, placed) {
    const limit = HALF_BLOCK - 1.0;
    for (const cross of MANHOLE_CROSS_OFFSETS) {
      for (const offset of MANHOLE_ALONG_OFFSETS) {
        const adjusted = max(-limit, min(limit, along + offset));
        const point = this._manholePoint(block, edge, adjusted, cross);
        if (this._manholeSpotClear(point.x, point.z, placed)) {
          return { ...point, edge, along: adjusted };
        }
      }
    }
    return null;
  }

  _generateManholeLoot() {
    const rng = this.rng;
    // Every candidate trinket is itself worth 50-300¤, so a cover's hoard can
    // never fall below the promised floor even when only one item fits.
    const pool = Object.keys(ITEM_TYPES).filter((typeId) => (
      !ITEM_TYPES[typeId].safeOnly
      && ITEM_TYPES[typeId].value >= MANHOLE_MIN_VALUE
      && ITEM_TYPES[typeId].value <= MANHOLE_MAX_VALUE
    ));
    const wanted = rng.int(1, 2);
    const loot = [];
    let totalValue = 0;
    for (const typeId of rng.shuffle([...pool])) {
      if (loot.length >= wanted) break;
      const def = ITEM_TYPES[typeId];
      if (totalValue + def.value > MANHOLE_MAX_VALUE) continue;
      loot.push({ typeId, def });
      totalValue += def.value;
    }
    if (loot.length === 0) {
      const typeId = pool[0];
      loot.push({ typeId, def: ITEM_TYPES[typeId] });
    }
    return loot;
  }

  _addManhole(block, edge, spot, manholes) {
    // The hinge sits across the walkway, so a lifted cover presents its face
    // to a player strolling along the sidewalk instead of going edge-on.
    const yaw = edge === 'north' ? PI / 2 : edge === 'south' ? -PI / 2
      : edge === 'west' ? 0 : PI;
    const surface = this.city.surfaceInfoAt(spot.x, spot.z);
    const manhole = {
      kind: 'manhole',
      label: '井盖',
      id: manholes.length,
      x: spot.x,
      z: spot.z,
      yaw,
      baseY: surface.height + 0.004,
      focusHeight: 0.3,
      interactRange: MANHOLE_INTERACT_RANGE,
      focusLookDot: MANHOLE_FOCUS_LOOK_DOT,
      focusCloseRange: MANHOLE_FOCUS_CLOSE_RANGE,
      progress: 0,
      duration: MANHOLE_OPEN_TIME,
      unlocking: false,
      opened: false,
      openAnim: 0,
      baseMatrix: null,
      phase: this.rng.float(0, PI * 2),
      items: [],
      loot: this._generateManholeLoot(),
    };
    manholes.push(manhole);
    return manhole;
  }

  _manholeSides(block, building) {
    // Spans stay block-relative because `_manholePoint` adds the block centre
    // back when it projects the spot onto the ring sidewalk.
    const sides = [
      {
        edge: 'north', spanMin: building.minX - block.cx, spanMax: building.maxX - block.cx,
        reach: building.minZ - (block.cz - HALF_BUILD),
      },
      {
        edge: 'south', spanMin: building.minX - block.cx, spanMax: building.maxX - block.cx,
        reach: (block.cz + HALF_BUILD) - building.maxZ,
      },
      {
        edge: 'west', spanMin: building.minZ - block.cz, spanMax: building.maxZ - block.cz,
        reach: building.minX - (block.cx - HALF_BUILD),
      },
      {
        edge: 'east', spanMin: building.minZ - block.cz, spanMax: building.maxZ - block.cz,
        reach: (block.cx + HALF_BUILD) - building.maxX,
      },
    ];
    for (const side of sides) side.span = side.spanMax - side.spanMin;
    return sides;
  }

  _generateManholes() {
    const manholes = [];
    const placed = [];
    const add = (block, edge, spot) => {
      const manhole = this._addManhole(block, edge, spot, manholes);
      placed.push(manhole);
      return manhole;
    };

    // Safety net for the rare slot whose exact sidewalk-center spot is taken
    // by a tree pit, lamp or parcel. Walk the block ring, nearest point first,
    // and then loosen the cover-to-cover gap before giving up.
    const fillAround = (block, building, needed) => {
      const candidates = [];
      for (const edge of ['north', 'south', 'west', 'east']) {
        for (let along = -HALF_BLOCK + 1.2; along <= HALF_BLOCK - 1.2; along += 0.72) {
          for (const cross of MANHOLE_CROSS_OFFSETS) {
            const point = this._manholePoint(block, edge, along, cross);
            const dx = max(building.minX - point.x, 0, point.x - building.maxX);
            const dz = max(building.minZ - point.z, 0, point.z - building.maxZ);
            candidates.push({ edge, point, distance: hypot(dx, dz) });
          }
        }
      }
      candidates.sort((a, b) => a.distance - b.distance);
      for (const spacing of [MANHOLE_MIN_SPACING, 0.85]) {
        for (const candidate of candidates) {
          if (needed <= 0) return;
          if (!this._manholeSpotClear(candidate.point.x, candidate.point.z, placed, spacing, spacing === 0.85 ? 0 : 0.05)) {
            continue;
          }
          add(block, candidate.edge, candidate.point);
          needed -= 1;
        }
      }
    };

    // With two covers per building, quad-split buildings keep the two fronts
    // they already have. A building with three sidewalk fronts keeps the
    // widest one and alternates its second cover between the two shorter
    // fronts. Whole-lot buildings take an opposite pair so the block ring
    // still reads evenly.
    const pickSides = (sides, buildingIndex) => {
      if (sides.length <= MANHOLE_PER_BUILDING) return sides;
      if (sides.length >= 4) {
        const northSouth = sides.filter((side) => (
          side.edge === 'north' || side.edge === 'south'
        ));
        const westEast = sides.filter((side) => (
          side.edge === 'west' || side.edge === 'east'
        ));
        if (northSouth.length === 2 && westEast.length === 2) {
          const spanSum = (list) => list.reduce((sum, side) => sum + side.span, 0);
          return spanSum(northSouth) >= spanSum(westEast) ? northSouth : westEast;
        }
        return sides.slice(0, MANHOLE_PER_BUILDING);
      }
      return [sides[0], sides[1 + (buildingIndex % 2)]];
    };

    for (const block of this.city.mapBlocks) {
      if (block.park) {
        // The park keeps a pair of covers, one on its north and one on its
        // south sidewalk, matching the reduced overall density.
        for (const edge of ['north', 'south']) {
          let spot = this._tryManholeSpot(block, edge, 0, placed);
          for (let along = 0; !spot && along <= HALF_BLOCK - 1; along += 0.8) {
            spot = this._tryManholeSpot(block, edge, along, placed);
            if (!spot && along > 0) spot = this._tryManholeSpot(block, edge, -along, placed);
          }
          if (spot) add(block, edge, spot);
        }
        continue;
      }

      for (let buildingIndex = 0; buildingIndex < block.buildings.length; buildingIndex++) {
        const building = block.buildings[buildingIndex];
        const sides = this._manholeSides(block, building);
        // Street-facing sides are the ones close to the block edge. In a
        // quad-split block each building has two; in a split block three; a
        // whole-lot building keeps all four.
        let pool = sides.filter((side) => (
          side.reach <= MANHOLE_SIDEWALK_REACH && side.span >= 1.2
        ));
        if (pool.length < 2) {
          pool = [...sides].sort((a, b) => a.reach - b.reach).slice(0, 2);
        }
        pool.sort((a, b) => b.span - a.span);
        const chosen = pickSides(pool, buildingIndex);

        let added = 0;
        for (const side of chosen) {
          const margin = min(0.7, side.span * 0.12);
          const along = (side.spanMin + margin + side.spanMax - margin) / 2;
          const spot = this._tryManholeSpot(block, side.edge, along, placed);
          if (!spot) continue;
          add(block, side.edge, spot);
          added += 1;
        }
        if (added < MANHOLE_PER_BUILDING) {
          fillAround(block, building, MANHOLE_PER_BUILDING - added);
        }
      }
    }
    return manholes;
  }

  _trashCanSpotClear(x, z, placed) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const surface = this.city.surfaceInfoAt(x, z);
    if (surface.height <= 0 || surface.type === 'road' || surface.type === 'crosswalk') return false;
    if (hypot(x - this.city.spawn.x, z - this.city.spawn.z) < TRASH_CAN_SPAWN_CLEAR) return false;
    for (const can of placed) {
      if (hypot(x - can.x, z - can.z) < TRASH_CAN_MIN_SPACING) return false;
    }
    // The bin is a physical street object, so its whole footprint has to clear
    // trees, lamps, benches, planters, buildings and any earlier lockable.
    return this._clearOfColliders(x, z, TRASH_CAN_RADIUS, 0.18);
  }

  _generateTrashCanLoot() {
    const rng = this.rng;
    // Every piece in a bin is itself worth 10–100¤; the running total is also
    // capped at 100¤ so a two- or three-piece find still reads as modest loot.
    const pool = Object.keys(ITEM_TYPES).filter((typeId) => {
      const def = ITEM_TYPES[typeId];
      return !def.safeOnly
        && def.value >= TRASH_CAN_MIN_VALUE
        && def.value <= TRASH_CAN_MAX_VALUE;
    });
    const wanted = rng.int(1, 3);
    const loot = [];
    let totalValue = 0;
    for (const typeId of rng.shuffle([...pool])) {
      if (loot.length >= wanted) break;
      const def = ITEM_TYPES[typeId];
      if (totalValue + def.value > TRASH_CAN_MAX_VALUE) continue;
      loot.push({ typeId, def });
      totalValue += def.value;
    }
    return loot;
  }

  _addTrashCan(x, z, corner, cans) {
    const surface = this.city.surfaceInfoAt(x, z);
    // The lid hinge is at the back of the can, so aim the opening towards the
    // intersection the bin serves.
    const yaw = Math.atan2(-corner.dx, -corner.dz);
    const can = {
      kind: 'trash-can',
      label: '垃圾桶',
      id: cans.length,
      x,
      z,
      yaw,
      baseY: surface.height + 0.004,
      focusHeight: TRASH_CAN_HEIGHT * 0.55,
      interactRange: TRASH_CAN_INTERACT_RANGE,
      progress: 0,
      duration: TRASH_CAN_OPEN_TIME,
      unlocking: false,
      opened: false,
      openAnim: 0,
      baseMatrix: null,
      phase: this.rng.float(0, PI * 2),
      items: [],
      loot: this._generateTrashCanLoot(),
    };
    const radius = TRASH_CAN_RADIUS + 0.04;
    can.collider = {
      minX: x - radius,
      maxX: x + radius,
      minZ: z - radius,
      maxZ: z + radius,
      x,
      z,
      radius,
      shape: 'circle',
      kind: 'trash-can',
    };
    this.city.colliders.push(can.collider);
    cans.push(can);
    return can;
  }

  _generateTrashCans() {
    const rng = this.rng;
    const cans = [];
    const intersections = [];
    for (let ix = -N; ix <= N; ix++) {
      for (let iz = -N; iz <= N; iz++) {
        const x = ix * P;
        const z = iz * P;
        const distance = min(
          hypot(x + TRASH_CAN_CORNER_OFFSET - this.city.spawn.x, z + TRASH_CAN_CORNER_OFFSET - this.city.spawn.z),
          hypot(x - TRASH_CAN_CORNER_OFFSET - this.city.spawn.x, z + TRASH_CAN_CORNER_OFFSET - this.city.spawn.z),
          hypot(x + TRASH_CAN_CORNER_OFFSET - this.city.spawn.x, z - TRASH_CAN_CORNER_OFFSET - this.city.spawn.z),
          hypot(x - TRASH_CAN_CORNER_OFFSET - this.city.spawn.x, z - TRASH_CAN_CORNER_OFFSET - this.city.spawn.z),
        );
        intersections.push({ x, z, distance });
      }
    }
    rng.shuffle(intersections);

    // Keep one intersection close to the spawn so the bins are easy to find,
    // then let the rest of the thirty spread through the street grid.
    for (let i = 0; i < intersections.length; i++) {
      if (intersections[i].distance >= 30) continue;
      const [near] = intersections.splice(i, 1);
      intersections.unshift(near);
      break;
    }

    const corners = [
      { dx: -1, dz: -1 },
      { dx: 1, dz: -1 },
      { dx: -1, dz: 1 },
      { dx: 1, dz: 1 },
    ];

    for (const intersection of intersections) {
      if (cans.length >= TRASH_CAN_COUNT) break;
      const wanted = min(
        TRASH_CAN_MAX_PER_INTERSECTION,
        TRASH_CAN_COUNT - cans.length,
        rng.int(1, TRASH_CAN_MAX_PER_INTERSECTION),
      );
      let added = 0;
      for (const corner of rng.shuffle([...corners])) {
        if (added >= wanted) break;
        // Corners on the outer edge of the city have no sidewalk block; the
        // surface check inside the spot test rejects them naturally.
        const x = intersection.x + corner.dx * TRASH_CAN_CORNER_OFFSET;
        const z = intersection.z + corner.dz * TRASH_CAN_CORNER_OFFSET;
        if (!this._trashCanSpotClear(x, z, cans)) continue;
        this._addTrashCan(x, z, corner, cans);
        added += 1;
      }
    }
    return cans;
  }

  _generateTrashCanLootItems() {
    const rng = this.rng;
    const items = [];
    for (const can of this.trashCans) {
      const count = can.loot.length;
      const spread = count === 1 ? [0] : count === 2 ? [-0.11, 0.11] : [-0.14, 0, 0.14];
      const rightX = cos(can.yaw);
      const rightZ = -sin(can.yaw);
      can.loot.forEach((entry, index) => {
        const offset = spread[index];
        const item = {
          typeId: entry.typeId,
          def: entry.def,
          x: can.x + rightX * offset + rng.float(-0.02, 0.02),
          z: can.z + rightZ * offset + rng.float(-0.02, 0.02),
          // The row floats just above the open mouth of the bin.
          baseY: can.baseY + TRASH_CAN_HEIGHT + 0.22 + index * 0.075,
          yaw: rng.float(0, PI * 2),
          phase: rng.float(0, PI * 2),
          scale: rng.float(1.02, 1.18),
          locked: true,
          containerId: can.id,
          containerKind: 'trash-can',
          collected: false,
          riseStart: null,
          instanceIndex: 0,
        };
        can.items.push(item);
        items.push(item);
      });
    }
    return items;
  }

  _generatePackageLootItems() {
    const rng = this.rng;
    const items = [];
    for (const pkg of this.packages) {
      const count = pkg.loot.length;
      const spread = count === 1 ? [0]
        : count === 2 ? [-0.12, 0.12]
          : count === 3 ? [-0.15, 0, 0.15]
            : [-0.18, -0.06, 0.06, 0.18];
      const rightX = cos(pkg.yaw);
      const rightZ = -sin(pkg.yaw);
      pkg.loot.forEach((entry, index) => {
        const offset = spread[index];
        const item = {
          typeId: entry.typeId,
          def: entry.def,
          x: pkg.x + rightX * offset + rng.float(-0.02, 0.02),
          z: pkg.z + rightZ * offset + rng.float(-0.02, 0.02),
          // The row rises clear of the open lid once the parcel is cracked.
          baseY: pkg.baseY + PACKAGE_HEIGHT + 0.42 + index * 0.075,
          yaw: rng.float(0, PI * 2),
          phase: rng.float(0, PI * 2),
          scale: rng.float(1.02, 1.18),
          locked: true,
          containerId: pkg.id,
          containerKind: 'package',
          collected: false,
          riseStart: null,
          instanceIndex: 0,
        };
        if (entry.def.kind === 'tool') {
          item.isTool = true;
          item.toolId = entry.typeId;
        } else if (entry.def.kind === 'equip') {
          item.isEquip = true;
          item.equipId = entry.typeId;
        }
        pkg.items.push(item);
        items.push(item);
      });
    }
    return items;
  }

  _generateManholeLootItems() {
    const rng = this.rng;
    const items = [];
    for (const manhole of this.manholes) {
      const count = manhole.loot.length;
      const spread = count === 1 ? [0] : [-0.14, 0.14];
      const rightX = cos(manhole.yaw);
      const rightZ = -sin(manhole.yaw);
      manhole.loot.forEach((entry, index) => {
        const offset = spread[index];
        const item = {
          typeId: entry.typeId,
          def: entry.def,
          x: manhole.x + rightX * offset + rng.float(-0.02, 0.02),
          z: manhole.z + rightZ * offset + rng.float(-0.02, 0.02),
          // The row rises clear of the open lid and floats over the hole.
          baseY: manhole.baseY + 0.5 + index * 0.085,
          yaw: rng.float(0, PI * 2),
          phase: rng.float(0, PI * 2),
          scale: rng.float(1.08, 1.28),
          locked: true,
          containerId: manhole.id,
          containerKind: 'manhole',
          collected: false,
          riseStart: null,
          instanceIndex: 0,
        };
        manhole.items.push(item);
        items.push(item);
      });
    }
    return items;
  }

  _generateSafeLootItems() {
    const rng = this.rng;
    const items = [];
    for (const safe of this.safes) {
      const count = safe.loot.length;
      const spread = count === 1 ? [0] : count === 2 ? [-0.15, 0.15] : [-0.19, 0, 0.19];
      const rightX = cos(safe.yaw);
      const rightZ = -sin(safe.yaw);
      // Nudge the row towards the open door; the lit pavement behind the box
      // gives the small items a much better silhouette than the dark interior.
      const outX = sin(safe.yaw);
      const outZ = cos(safe.yaw);
      safe.loot.forEach((entry, index) => {
        const offset = spread[index];
        const x = safe.x + rightX * offset + outX * 0.16 + rng.float(-0.025, 0.025);
        const z = safe.z + rightZ * offset + outZ * 0.16 + rng.float(-0.025, 0.025);
        const item = {
          typeId: entry.typeId,
          def: entry.def,
          x,
          z,
          // The floating row appears just above the safe lid once it opens.
          baseY: safe.baseY + SAFE_HEIGHT + 0.3 + index * 0.08,
          yaw: rng.float(0, PI * 2),
          phase: rng.float(0, PI * 2),
          scale: rng.float(1.15, 1.35),
          locked: true,
          containerId: safe.id,
          containerKind: 'safe',
          collected: false,
          riseStart: null,
          instanceIndex: 0,
        };
        safe.items.push(item);
        items.push(item);
      });
    }
    return items;
  }

  _generateItems() {
    const rng = this.rng;
    const byBlock = this._buildCandidates();
    const records = [...byBlock.entries()].map(([id, candidates]) => ({
      id,
      candidates,
      minDistance: Math.min(...candidates.map((c) => c.distance)),
    }));
    const selected = [];
    const usedBlocks = new Set();

    const pickFrom = (record, minGap) => {
      const candidates = rng.shuffle([...record.candidates]);
      for (const candidate of candidates) {
        if (selected.every((other) => hypot(candidate.x - other.x, candidate.z - other.z) >= minGap)) {
          selected.push(candidate);
          usedBlocks.add(record.id);
          return true;
        }
      }
      return false;
    };

    const near = records.filter((record) => record.minDistance < 70).sort((a, b) => a.minDistance - b.minDistance);
    rng.shuffle(near);
    for (const record of near) {
      if (selected.length >= 6) break;
      pickFrom(record, 5.0);
    }

    const rest = rng.shuffle(records.filter((record) => !usedBlocks.has(record.id)));
    for (const record of rest) {
      if (selected.length >= PILE_COUNT) break;
      pickFrom(record, 5.5);
    }

    // One pile per block only covers a hundred blocks, so the rest of the two
    // hundred and fifty piles come from the same candidate pool with a
    // progressively tighter personal-space gap.
    if (selected.length < PILE_COUNT) {
      const fallback = rng.shuffle([...byBlock.values()].flat());
      for (const gap of [2.4, 1.8, 1.3, 0.9, 0.6]) {
        for (const candidate of fallback) {
          if (selected.length >= PILE_COUNT) break;
          if (selected.every((other) => hypot(candidate.x - other.x, candidate.z - other.z) >= gap)) {
            selected.push(candidate);
          }
        }
        if (selected.length >= PILE_COUNT) break;
      }
    }

    // Last resort: keep adding distinct candidate points even if the personal
    // space has to collapse, so the round always has its full 250 piles.
    if (selected.length < PILE_COUNT) {
      const fallback = rng.shuffle([...byBlock.values()].flat());
      const used = new Set(selected);
      for (const candidate of fallback) {
        if (selected.length >= PILE_COUNT) break;
        if (used.has(candidate)) continue;
        selected.push(candidate);
        used.add(candidate);
      }
    }
    selected.length = Math.min(selected.length, PILE_COUNT);

    // One shared pool: all thirty types contribute their count, then the shuffled
    // pool is dealt two items per pile. Trinkets, functional tools and the side
    // bag therefore share exactly the same placement, bob and pickup rules.
    const pool = [];
    for (const [typeId, def] of Object.entries(ALL_ITEM_DEFS)) {
      if (def.safeOnly) continue;
      for (let i = 0; i < def.count; i++) pool.push(typeId);
    }
    rng.shuffle(pool);

    const groundItems = [];
    const itemTotal = min(pool.length, selected.length * GROUND_ITEMS_PER_PILE);
    for (let itemIndex = 0; itemIndex < itemTotal; itemIndex++) {
      const pileIndex = Math.floor(itemIndex / GROUND_ITEMS_PER_PILE);
      const indexInPile = itemIndex % GROUND_ITEMS_PER_PILE;
      const candidate = selected[pileIndex];
      if (candidate.pileYaw == null) candidate.pileYaw = rng.float(0, PI * 2);
      const typeId = pool[itemIndex];
      const def = ALL_ITEM_DEFS[typeId];
      const offset = (indexInPile - (GROUND_ITEMS_PER_PILE - 1) / 2) * 0.26;
      const alongX = cos(candidate.pileYaw);
      const alongZ = sin(candidate.pileYaw);
      const jitterX = rng.float(-0.015, 0.015);
      const jitterZ = rng.float(-0.015, 0.015);
      // The pile centre is guaranteed clear, but a 0.13 m side offset can still
      // spill over a curb or into a prop. Try the mirrored and perpendicular
      // offsets, then fall back to the validated centre point.
      const offsets = [
        [alongX * offset, alongZ * offset],
        [-alongX * offset, -alongZ * offset],
        [alongZ * offset, -alongX * offset],
        [-alongZ * offset, alongX * offset],
        [0, 0],
      ];
      let x = candidate.x;
      let z = candidate.z;
      for (const [ox, oz] of offsets) {
        const nx = candidate.x + ox + jitterX;
        const nz = candidate.z + oz + jitterZ;
        if (this._isValidPoint(nx, nz)) {
          x = nx;
          z = nz;
          break;
        }
      }
      const item = {
        typeId,
        def,
        x,
        z,
        baseY: this.city.surfaceHeightAt(x, z) + 0.02,
        yaw: rng.float(0, PI * 2),
        phase: rng.float(0, PI * 2),
        scale: rng.float(0.88, 1.08),
        locked: false,
        collected: false,
        riseStart: null,
        instanceIndex: 0,
      };
      if (def.kind === 'tool') {
        item.isTool = true;
        item.toolId = typeId;
      } else if (def.kind === 'equip') {
        item.isEquip = true;
        item.equipId = typeId;
      }
      groundItems.push(item);
    }

    const baseItems = [
      ...groundItems,
      ...this._generateSafeLootItems(),
      ...this._generateTrashCanLootItems(),
      ...this._generatePackageLootItems(),
      ...this._generateManholeLootItems(),
    ];
    baseItems.forEach((item, index) => { item.id = index; });
    this.groundItemCount = groundItems.length;
    this.pileCount = Math.ceil(groundItems.length / GROUND_ITEMS_PER_PILE);
    this.toolItems = groundItems.filter((item) => item.isTool);
    this.equipItems = groundItems.filter((item) => item.isEquip);
    // Functional tools and equipment stay out of the bag ceiling and the "find
    // everything" count; only trinkets count toward the round total.
    this.total = baseItems.filter((item) => !item.isTool && !item.isEquip).length;
    return baseItems;
  }

  _updateMaxScore() {
    const values = this.items
      .filter((item) => !item.isTool && !item.isEquip)
      .map((item) => item.def.value);
    // The traders' one-item offers can all end up in the bag too, so the
    // theoretical ceiling must count them or a successful round could report
    // more than 100% of the achievable total.
    for (const def of this.tradeOfferDefs || []) values.push(def.value);
    const bestBagValues = values.sort((a, b) => b - a).slice(0, this.capacity);
    this.maxScore = bestBagValues.reduce((sum, value) => sum + value, 0);
  }

  setTradeOfferTypes(typeIds = []) {
    this.tradeOfferDefs = typeIds
      .map((typeId) => ITEM_TYPES[typeId])
      .filter(Boolean);
    this._updateMaxScore();
  }

  _materialFor(def) {
    if (def.kind === 'tool') {
      return new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.34, metalness: 0.52,
        emissive: new THREE.Color(def.color), emissiveIntensity: 0.34,
        envMapIntensity: 1.0,
      });
    }
    if (def.kind === 'equip') {
      return new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.58, metalness: 0.22,
        emissive: new THREE.Color(def.color), emissiveIntensity: 0.3,
        envMapIntensity: 0.8,
      });
    }
    if (def.kind === 'gold') {
      return new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.2, metalness: 0.78,
        emissive: new THREE.Color(def.color), emissiveIntensity: 0.38,
        envMapIntensity: 1.15,
      });
    }
    if (def.kind === 'glass') {
      return new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.12, metalness: 0.2,
        emissive: new THREE.Color(0x5eb4a3), emissiveIntensity: 0.22,
        envMapIntensity: 1.1,
      });
    }
    if (def.kind === 'silver') {
      return new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.26, metalness: 0.7,
        emissive: new THREE.Color(0x91a5a7), emissiveIntensity: 0.13,
        envMapIntensity: 1.08,
      });
    }
    if (def.kind === 'metal') {
      return new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.3, metalness: 0.56,
        emissive: new THREE.Color(0xd59d50), emissiveIntensity: 0.2,
        envMapIntensity: 0.9,
      });
    }
    if (def.kind === 'stone') {
      return new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.96, metalness: 0.02,
        emissive: new THREE.Color(0x4a5656), emissiveIntensity: 0.04,
        envMapIntensity: 0.24,
      });
    }
    if (def.kind === 'ceramic') {
      return new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.48, metalness: 0.04,
        emissive: new THREE.Color(0x9c8f78), emissiveIntensity: 0.06,
        envMapIntensity: 0.55,
      });
    }
    return new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.84, metalness: 0.03,
      emissive: new THREE.Color(0xd7b477), emissiveIntensity: 0.08,
      envMapIntensity: 0.35,
    });
  }

  _buildMeshes() {
    this.meshes = new Map();
    this.byType = new Map();
    for (const typeId of Object.keys(ALL_ITEM_DEFS)) {
      const items = this.items.filter((item) => item.typeId === typeId);
      if (items.length === 0) continue;
      const geometry = ALL_GEOMETRY_MAKERS[typeId]();
      const material = this._materialFor(ALL_ITEM_DEFS[typeId]);
      const mesh = new THREE.InstancedMesh(geometry, material, items.length);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
      items.forEach((item, index) => { item.instanceIndex = index; });
      this.meshes.set(typeId, mesh);
      this.byType.set(typeId, items);
    }
  }

  _buildGlints() {
    const positions = new Float32Array(this.items.length * 3);
    const colors = new Float32Array(this.items.length * 3);
    const color = new THREE.Color();
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      positions[i * 3] = item.x;
      positions[i * 3 + 1] = item.baseY + 0.16;
      positions[i * 3 + 2] = item.z;
      color.set(item.def.color);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.glints = new THREE.Points(geometry, new THREE.PointsMaterial({
      map: this.glowTexture,
      size: 0.3,
      transparent: true,
      opacity: 0.34,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      sizeAttenuation: true,
    }));
    this.glints.frustumCulled = false;
    this.group.add(this.glints);
  }

  _buildSafeVisuals() {
    const geometries = [];
    const materials = [];
    const geo = (geometry) => {
      geometries.push(geometry);
      return geometry;
    };
    const mat = (material) => {
      materials.push(material);
      return material;
    };
    const part = (geometry, color, options = {}) => {
      const tintedGeometry = tinted(geometry, color, options);
      if (tintedGeometry !== geometry) geometry.dispose();
      return tintedGeometry;
    };

    // Static box parts in safe-local space, merged so all safes draw with one
    // instanced call even when there are two dozen of them.
    const staticParts = [
      part(new THREE.BoxGeometry(SAFE_WIDTH + 0.06, 0.07, SAFE_DEPTH + 0.05), '#171c1b', { y: 0.035 }),
      part(new RoundedBoxGeometry(SAFE_WIDTH, 0.7, SAFE_DEPTH, 3, 0.045), '#414b46', { y: 0.39 }),
      // Dark door opening; the closed door hides it completely.
      part(new THREE.PlaneGeometry(SAFE_WIDTH - 0.14, 0.52), '#080b0a', { y: 0.39, z: SAFE_DEPTH / 2 + 0.0025 }),
    ];
    const staticGeometry = geo(mergeParts(staticParts));

    // Door assembly around the hinge pivot at local (0, 0, 0).
    const doorParts = [
      part(new RoundedBoxGeometry(SAFE_WIDTH - 0.1, 0.56, 0.055, 2, 0.018), '#59625a', {
        x: (SAFE_WIDTH - 0.1) / 2, z: 0.028,
      }),
    ];
    for (const side of [-1, 1]) {
      doorParts.push(part(new THREE.BoxGeometry(0.022, 0.08, 0.024), '#c79a55', {
        x: 0.012, y: side * 0.18, z: 0.035,
      }));
    }
    doorParts.push(
      part(new THREE.BoxGeometry(0.075, 0.12, 0.012), '#c79a55', { x: 0.16, y: -0.15, z: 0.062 }),
      part(new THREE.CircleGeometry(0.011, 8), '#171c1b', { x: 0.16, y: -0.13, z: 0.069 }),
      part(new THREE.TorusGeometry(0.055, 0.009, 5, 14), '#c79a55', { x: 0.16, y: -0.005, z: 0.078 }),
      part(new THREE.SphereGeometry(0.014, 7, 5), '#171c1b', { x: 0.16, y: -0.005, z: 0.083 }),
    );
    for (let i = 0; i < 3; i++) {
      doorParts.push(part(new THREE.BoxGeometry(0.1, 0.011, 0.011), '#c79a55', {
        x: 0.16, y: -0.005, z: 0.081, rz: (i / 3) * PI,
      }));
    }
    const doorGeometry = geo(mergeParts(doorParts));

    const seamGeometry = geo(new THREE.BoxGeometry(SAFE_WIDTH - 0.12, 0.012, 0.012));
    const metalMaterial = mat(new THREE.MeshStandardMaterial({
      vertexColors: true, metalness: 0.58, roughness: 0.42, envMapIntensity: 0.95,
      emissive: new THREE.Color(0x0d110f), emissiveIntensity: 0.3,
    }));
    const glowMaterial = mat(new THREE.MeshBasicMaterial({
      color: 0xffb468, toneMapped: false,
    }));
    const beaconMaterial = mat(new THREE.PointsMaterial({
      map: this.glowTexture,
      color: 0xffb466,
      size: 1.05,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      sizeAttenuation: true,
    }));

    this.safeGeometries = geometries;
    this.safeMaterials = materials;
    this.safeBeaconMaterial = beaconMaterial;

    const count = this.safes.length;
    const staticMesh = new THREE.InstancedMesh(staticGeometry, metalMaterial, count);
    staticMesh.castShadow = true;
    staticMesh.receiveShadow = true;
    staticMesh.frustumCulled = false;
    const doorMesh = new THREE.InstancedMesh(doorGeometry, metalMaterial, count);
    doorMesh.castShadow = true;
    doorMesh.receiveShadow = true;
    doorMesh.frustumCulled = false;
    doorMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const seamMesh = new THREE.InstancedMesh(seamGeometry, glowMaterial, count);
    seamMesh.frustumCulled = false;

    const beaconPositions = new Float32Array(count * 3);
    const beaconGeometry = geo(new THREE.BufferGeometry());
    beaconGeometry.setAttribute('position', new THREE.BufferAttribute(beaconPositions, 3));
    const beacons = new THREE.Points(beaconGeometry, beaconMaterial);
    beacons.frustumCulled = false;

    const groupMatrix = new THREE.Matrix4();
    const localMatrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scaleOne = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    const pivotX = -(SAFE_WIDTH - 0.1) / 2;
    const pivotZ = SAFE_DEPTH / 2 - 0.003;

    for (const safe of this.safes) {
      quaternion.setFromAxisAngle(up, safe.yaw);
      position.set(safe.x, safe.baseY, safe.z);
      groupMatrix.compose(position, quaternion, scaleOne);
      safe.baseMatrix = groupMatrix.clone();

      staticMesh.setMatrixAt(safe.id, groupMatrix);

      localMatrix.makeTranslation(0, 0.705, SAFE_DEPTH / 2 + 0.002);
      localMatrix.premultiply(groupMatrix);
      seamMesh.setMatrixAt(safe.id, localMatrix);

      this._safeDoorLocal.makeTranslation(pivotX, 0.39, pivotZ);
      this._safeDoorMatrix.multiplyMatrices(groupMatrix, this._safeDoorLocal);
      doorMesh.setMatrixAt(safe.id, this._safeDoorMatrix);

      beaconPositions[safe.id * 3] = safe.x;
      beaconPositions[safe.id * 3 + 1] = safe.baseY + 1.02;
      beaconPositions[safe.id * 3 + 2] = safe.z;
    }
    staticMesh.instanceMatrix.needsUpdate = true;
    seamMesh.instanceMatrix.needsUpdate = true;
    doorMesh.instanceMatrix.needsUpdate = true;
    beaconGeometry.attributes.position.needsUpdate = true;

    this.safeStaticMesh = staticMesh;
    this.safeDoorMesh = doorMesh;
    this.safeSeamMesh = seamMesh;
    this.safeBeacons = beacons;
    this.safeBeaconPositions = beaconPositions;
    this.safeGroup.add(staticMesh, doorMesh, seamMesh, beacons);
  }

  _setSafeDoorAngle(safe, angle) {
    this._safeDoorLocal.makeTranslation(-(SAFE_WIDTH - 0.1) / 2, 0.39, SAFE_DEPTH / 2 - 0.003);
    if (angle !== 0) {
      this._safeDoorLocal.multiply(this._safeDoorRotation.makeRotationY(angle));
    }
    this._safeDoorMatrix.multiplyMatrices(safe.baseMatrix, this._safeDoorLocal);
    this.safeDoorMesh.setMatrixAt(safe.id, this._safeDoorMatrix);
  }

  _buildTrashCanVisuals() {
    const geometries = [];
    const materials = [];
    const geo = (geometry) => {
      geometries.push(geometry);
      return geometry;
    };
    const mat = (material) => {
      materials.push(material);
      return material;
    };
    const part = (geometry, color, options = {}) => {
      const tintedGeometry = tinted(geometry, color, options);
      if (tintedGeometry !== geometry) geometry.dispose();
      return tintedGeometry;
    };

    const R = TRASH_CAN_RADIUS;
    const H = TRASH_CAN_HEIGHT;
    // Tapered steel drum with a dark foot, a rolled rim, vertical ribs and a
    // dark mouth that only shows once the lid swings back.
    const bodyParts = [
      part(new THREE.CylinderGeometry(R * 0.92, R * 0.84, 0.07, 16), '#1d2623', { y: 0.035 }),
      part(new THREE.CylinderGeometry(R, R * 0.86, H - 0.09, 16), '#40574f', {
        y: 0.05 + (H - 0.09) / 2,
      }),
      part(new THREE.CircleGeometry(R * 0.86, 20), '#0d1210', { y: H - 0.035, rx: -PI / 2 }),
      part(new THREE.TorusGeometry(R * 0.96, 0.022, 5, 20), '#5c7368', { y: H - 0.045, rx: PI / 2 }),
      part(new THREE.TorusGeometry(R * 0.9, 0.014, 4, 20), '#2c3a34', { y: 0.115, rx: PI / 2 }),
      part(new THREE.BoxGeometry(0.045, 0.05, 0.09), '#26332e', { x: -(R + 0.005), y: H * 0.68 }),
      part(new THREE.BoxGeometry(0.045, 0.05, 0.09), '#26332e', { x: R + 0.005, y: H * 0.68 }),
    ];
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * PI * 2;
      bodyParts.push(part(new THREE.BoxGeometry(0.028, H * 0.58, 0.018), '#354840', {
        x: sin(angle) * R * 0.94,
        y: H * 0.48,
        z: cos(angle) * R * 0.94,
        ry: angle,
      }));
    }
    const bodyGeometry = geo(mergeParts(bodyParts));

    // Lid assembly around the hinge pivot at local (0, 0, 0). The disc sits at
    // +Z from the hinge, so a negative X rotation lifts its front edge up and
    // back over the block-side pavement.
    const hingeZ = -R * 0.94;
    const lidParts = [
      part(new THREE.CylinderGeometry(R * 1.03, R * 1.03, 0.055, 18), '#4c6359', {
        y: 0.0275, z: -hingeZ,
      }),
      part(new THREE.CylinderGeometry(R * 0.72, R * 0.98, 0.055, 18), '#586f64', {
        y: 0.076, z: -hingeZ,
      }),
      part(new THREE.TorusGeometry(R * 1.0, 0.018, 4, 22), '#687f73', {
        y: 0.05, z: -hingeZ, rx: PI / 2,
      }),
      part(new THREE.BoxGeometry(0.17, 0.026, 0.04), '#222d29', {
        y: 0.1, z: -hingeZ + R * 0.62,
      }),
      part(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8), '#26322d', { rz: PI / 2 }),
    ];
    const lidGeometry = geo(mergeParts(lidParts));

    const binMaterial = mat(new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.62, metalness: 0.34, envMapIntensity: 0.55,
      emissive: new THREE.Color(0x1d2824), emissiveIntensity: 0.24,
    }));
    const beaconMaterial = mat(new THREE.PointsMaterial({
      map: this.glowTexture,
      color: 0xffc078,
      size: 0.46,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      sizeAttenuation: true,
    }));

    this.trashCanGeometries = geometries;
    this.trashCanMaterials = materials;
    this.trashCanBeaconMaterial = beaconMaterial;

    const count = this.trashCans.length;
    if (count === 0) return;

    const bodyMesh = new THREE.InstancedMesh(bodyGeometry, binMaterial, count);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bodyMesh.frustumCulled = false;
    const lidMesh = new THREE.InstancedMesh(lidGeometry, binMaterial, count);
    lidMesh.castShadow = true;
    lidMesh.receiveShadow = true;
    lidMesh.frustumCulled = false;
    lidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const beaconPositions = new Float32Array(count * 3);
    const beaconGeometry = geo(new THREE.BufferGeometry());
    beaconGeometry.setAttribute('position', new THREE.BufferAttribute(beaconPositions, 3));
    const beacons = new THREE.Points(beaconGeometry, beaconMaterial);
    beacons.frustumCulled = false;

    const groupMatrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scaleOne = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);

    for (const can of this.trashCans) {
      quaternion.setFromAxisAngle(up, can.yaw);
      position.set(can.x, can.baseY, can.z);
      groupMatrix.compose(position, quaternion, scaleOne);
      can.baseMatrix = groupMatrix.clone();

      bodyMesh.setMatrixAt(can.id, groupMatrix);

      this._trashCanLidLocal.makeTranslation(0, H - 0.012, hingeZ);
      this._trashCanLidMatrix.multiplyMatrices(groupMatrix, this._trashCanLidLocal);
      lidMesh.setMatrixAt(can.id, this._trashCanLidMatrix);

      beaconPositions[can.id * 3] = can.x;
      beaconPositions[can.id * 3 + 1] = can.baseY + H + 0.34;
      beaconPositions[can.id * 3 + 2] = can.z;
    }
    bodyMesh.instanceMatrix.needsUpdate = true;
    lidMesh.instanceMatrix.needsUpdate = true;
    beaconGeometry.attributes.position.needsUpdate = true;

    this.trashCanBodyMesh = bodyMesh;
    this.trashCanLidMesh = lidMesh;
    this.trashCanBeacons = beacons;
    this.trashCanBeaconPositions = beaconPositions;
    this.trashCanGroup.add(bodyMesh, lidMesh, beacons);
  }

  _setTrashCanLidAngle(can, angle) {
    this._trashCanLidLocal.makeTranslation(0, TRASH_CAN_HEIGHT - 0.012, -TRASH_CAN_RADIUS * 0.94);
    if (angle !== 0) {
      this._trashCanLidLocal.multiply(this._trashCanLidRotation.makeRotationX(angle));
    }
    this._trashCanLidMatrix.multiplyMatrices(can.baseMatrix, this._trashCanLidLocal);
    this.trashCanLidMesh.setMatrixAt(can.id, this._trashCanLidMatrix);
  }

  _buildPackageVisuals() {
    const geometries = [];
    const materials = [];
    const geo = (geometry) => {
      geometries.push(geometry);
      return geometry;
    };
    const mat = (material) => {
      materials.push(material);
      return material;
    };
    const part = (geometry, color, options = {}) => {
      const tintedGeometry = tinted(geometry, color, options);
      if (tintedGeometry !== geometry) geometry.dispose();
      return tintedGeometry;
    };

    // Kraft-paper parcel with a paper belly band and a small shipping label.
    const bodyParts = [
      part(new RoundedBoxGeometry(PACKAGE_WIDTH, PACKAGE_HEIGHT, PACKAGE_DEPTH, 2, 0.035), '#a97b4f', {
        y: PACKAGE_HEIGHT / 2,
      }),
      part(new THREE.BoxGeometry(PACKAGE_WIDTH + 0.008, 0.065, PACKAGE_DEPTH + 0.008), '#b98a5d', {
        y: PACKAGE_HEIGHT * 0.46,
      }),
      part(new THREE.BoxGeometry(0.12, 0.072, 0.006), '#e7dcc5', {
        x: 0.085, y: PACKAGE_HEIGHT * 0.6, z: PACKAGE_DEPTH / 2 + 0.004,
      }),
      part(new THREE.BoxGeometry(0.034, 0.026, 0.006), '#a8493c', {
        x: 0.085, y: PACKAGE_HEIGHT * 0.6, z: PACKAGE_DEPTH / 2 + 0.008,
      }),
    ];
    const bodyGeometry = geo(mergeParts(bodyParts));

    // Lid assembly around the hinge pivot at local (0, 0, 0); the hinge sits
    // at the back-top edge of the body, so the lid swings open away from the
    // player. Twine and a little bow ride along on its top face.
    const lidDepth = PACKAGE_DEPTH + 0.02;
    const lidParts = [
      part(new RoundedBoxGeometry(PACKAGE_WIDTH + 0.02, 0.055, lidDepth, 2, 0.02), '#b88a5c', {
        y: 0.0275, z: lidDepth / 2,
      }),
      part(new THREE.BoxGeometry(0.024, 0.012, lidDepth + 0.01), '#e4d5b0', {
        y: 0.059, z: lidDepth / 2,
      }),
      part(new THREE.BoxGeometry(PACKAGE_WIDTH + 0.03, 0.012, 0.024), '#e4d5b0', {
        y: 0.059, z: lidDepth / 2,
      }),
      part(new THREE.SphereGeometry(0.021, 8, 6), '#eadfc2', {
        y: 0.067, z: lidDepth / 2, sy: 0.7,
      }),
    ];
    for (const side of [-1, 1]) {
      lidParts.push(part(new THREE.BoxGeometry(0.055, 0.012, 0.02), '#e8dcc0', {
        x: side * 0.042, y: 0.066, z: lidDepth / 2, rz: side * 0.5,
      }));
    }
    const lidGeometry = geo(mergeParts(lidParts));

    const packageMaterial = mat(new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.84, metalness: 0.02, envMapIntensity: 0.3,
      emissive: new THREE.Color(0x33251a), emissiveIntensity: 0.16,
    }));
    const beaconMaterial = mat(new THREE.PointsMaterial({
      map: this.glowTexture,
      color: 0xffc27c,
      size: 0.56,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      sizeAttenuation: true,
    }));

    this.packageGeometries = geometries;
    this.packageMaterials = materials;
    this.packageBeaconMaterial = beaconMaterial;

    const count = this.packages.length;
    const bodyMesh = new THREE.InstancedMesh(bodyGeometry, packageMaterial, count);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bodyMesh.frustumCulled = false;
    const lidMesh = new THREE.InstancedMesh(lidGeometry, packageMaterial, count);
    lidMesh.castShadow = true;
    lidMesh.receiveShadow = true;
    lidMesh.frustumCulled = false;
    lidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const beaconPositions = new Float32Array(count * 3);
    const beaconGeometry = geo(new THREE.BufferGeometry());
    beaconGeometry.setAttribute('position', new THREE.BufferAttribute(beaconPositions, 3));
    const beacons = new THREE.Points(beaconGeometry, beaconMaterial);
    beacons.frustumCulled = false;

    const groupMatrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scaleOne = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);

    for (const pkg of this.packages) {
      quaternion.setFromAxisAngle(up, pkg.yaw);
      position.set(pkg.x, pkg.baseY, pkg.z);
      groupMatrix.compose(position, quaternion, scaleOne);
      pkg.baseMatrix = groupMatrix.clone();

      bodyMesh.setMatrixAt(pkg.id, groupMatrix);

      this._packageLidLocal.makeTranslation(0, PACKAGE_HEIGHT, -PACKAGE_DEPTH / 2);
      this._packageLidMatrix.multiplyMatrices(groupMatrix, this._packageLidLocal);
      lidMesh.setMatrixAt(pkg.id, this._packageLidMatrix);

      beaconPositions[pkg.id * 3] = pkg.x;
      beaconPositions[pkg.id * 3 + 1] = pkg.baseY + 0.62;
      beaconPositions[pkg.id * 3 + 2] = pkg.z;
    }
    bodyMesh.instanceMatrix.needsUpdate = true;
    lidMesh.instanceMatrix.needsUpdate = true;
    beaconGeometry.attributes.position.needsUpdate = true;

    this.packageBodyMesh = bodyMesh;
    this.packageLidMesh = lidMesh;
    this.packageBeacons = beacons;
    this.packageBeaconPositions = beaconPositions;
    this.packageGroup.add(bodyMesh, lidMesh, beacons);
  }

  _setPackageLidAngle(pkg, angle) {
    this._packageLidLocal.makeTranslation(0, PACKAGE_HEIGHT, -PACKAGE_DEPTH / 2);
    if (angle !== 0) {
      this._packageLidLocal.multiply(this._packageLidRotation.makeRotationX(angle));
    }
    this._packageLidMatrix.multiplyMatrices(pkg.baseMatrix, this._packageLidLocal);
    this.packageLidMesh.setMatrixAt(pkg.id, this._packageLidMatrix);
  }

  _buildManholeVisuals() {
    const geometries = [];
    const materials = [];
    const geo = (geometry) => {
      geometries.push(geometry);
      return geometry;
    };
    const mat = (material) => {
      materials.push(material);
      return material;
    };
    const part = (geometry, color, options = {}) => {
      const tintedGeometry = tinted(geometry, color, options);
      if (tintedGeometry !== geometry) geometry.dispose();
      return tintedGeometry;
    };

    const R = MANHOLE_RADIUS;
    // A dark throat ringed by an iron collar and four bolts, flat on the
    // pavement. The lid below is a separate instanced mesh so it can swing.
    const staticParts = [
      part(new THREE.CircleGeometry(R * 0.9, 24), '#0a0d0c', { y: 0.004, rx: -PI / 2 }),
      part(new THREE.RingGeometry(R * 0.9, R * 1.16, 28, 1), '#565148', { y: 0.012, rx: -PI / 2 }),
      part(new THREE.TorusGeometry(R * 0.98, 0.03, 6, 28), '#38392f', { y: 0.02, rx: PI / 2 }),
    ];
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * PI * 2 + PI / 4;
      staticParts.push(part(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 6), '#24261f', {
        x: cos(angle) * R * 1.06, y: 0.025, z: sin(angle) * R * 1.06,
      }));
    }
    const staticGeometry = geo(mergeParts(staticParts));

    // Lid assembly around the hinge pivot at the outer rim. The disc sits
    // flush inside the collar and is raised by a few concentric ribs.
    const lidParts = [
      part(new THREE.CylinderGeometry(R * 0.92, R * 0.92, 0.035, 28), '#4b463a', { y: 0.032, z: R }),
      part(new THREE.TorusGeometry(R * 0.7, 0.014, 5, 24), '#6c6350', { y: 0.052, z: R, rx: PI / 2 }),
      part(new THREE.TorusGeometry(R * 0.4, 0.012, 5, 20), '#6c6350', { y: 0.052, z: R, rx: PI / 2 }),
      part(new THREE.BoxGeometry(R * 1.3, 0.012, 0.045), '#6c6350', { y: 0.053, z: R }),
      part(new THREE.BoxGeometry(0.045, 0.012, R * 1.3), '#6c6350', { y: 0.053, z: R }),
      // A shallow pry lip on the free edge gives the "levered open" read.
      part(new THREE.BoxGeometry(0.14, 0.02, 0.055), '#83785f', { y: 0.056, z: R * 1.72 }),
    ];
    const lidGeometry = geo(mergeParts(lidParts));

    const ironMaterial = mat(new THREE.MeshStandardMaterial({
      vertexColors: true, metalness: 0.58, roughness: 0.44, envMapIntensity: 0.9,
      emissive: new THREE.Color(0x201a11), emissiveIntensity: 0.22,
    }));
    const beaconMaterial = mat(new THREE.PointsMaterial({
      map: this.glowTexture,
      color: 0xffb978,
      size: 0.4,
      transparent: true,
      opacity: 0.17,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      sizeAttenuation: true,
    }));

    this.manholeGeometries = geometries;
    this.manholeMaterials = materials;
    this.manholeBeaconMaterial = beaconMaterial;

    const count = this.manholes.length;
    if (count === 0) return;

    const staticMesh = new THREE.InstancedMesh(staticGeometry, ironMaterial, count);
    staticMesh.castShadow = false;
    staticMesh.receiveShadow = true;
    staticMesh.frustumCulled = false;
    const lidMesh = new THREE.InstancedMesh(lidGeometry, ironMaterial, count);
    lidMesh.castShadow = true;
    lidMesh.receiveShadow = true;
    lidMesh.frustumCulled = false;
    lidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const beaconPositions = new Float32Array(count * 3);
    const beaconGeometry = geo(new THREE.BufferGeometry());
    beaconGeometry.setAttribute('position', new THREE.BufferAttribute(beaconPositions, 3));
    const beacons = new THREE.Points(beaconGeometry, beaconMaterial);
    beacons.frustumCulled = false;

    const groupMatrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scaleOne = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    const hingeZ = -R + 0.012;

    for (const manhole of this.manholes) {
      quaternion.setFromAxisAngle(up, manhole.yaw);
      position.set(manhole.x, manhole.baseY, manhole.z);
      groupMatrix.compose(position, quaternion, scaleOne);
      manhole.baseMatrix = groupMatrix.clone();

      staticMesh.setMatrixAt(manhole.id, groupMatrix);

      this._manholeLidLocal.makeTranslation(0, 0.03, hingeZ);
      this._manholeLidMatrix.multiplyMatrices(groupMatrix, this._manholeLidLocal);
      lidMesh.setMatrixAt(manhole.id, this._manholeLidMatrix);

      beaconPositions[manhole.id * 3] = manhole.x;
      beaconPositions[manhole.id * 3 + 1] = manhole.baseY + 0.32;
      beaconPositions[manhole.id * 3 + 2] = manhole.z;
    }
    staticMesh.instanceMatrix.needsUpdate = true;
    lidMesh.instanceMatrix.needsUpdate = true;
    beaconGeometry.attributes.position.needsUpdate = true;

    this.manholeStaticMesh = staticMesh;
    this.manholeLidMesh = lidMesh;
    this.manholeBeacons = beacons;
    this.manholeBeaconPositions = beaconPositions;
    this.manholeGroup.add(staticMesh, lidMesh, beacons);
  }

  _setManholeLidAngle(manhole, angle) {
    this._manholeLidLocal.makeTranslation(0, 0.03, -MANHOLE_RADIUS + 0.012);
    if (angle !== 0) {
      this._manholeLidLocal.multiply(this._manholeLidRotation.makeRotationX(angle));
    }
    this._manholeLidMatrix.multiplyMatrices(manhole.baseMatrix, this._manholeLidLocal);
    this.manholeLidMesh.setMatrixAt(manhole.id, this._manholeLidMatrix);
  }

  _isTargeted(camera) {
    if (!camera) return null;
    camera.getWorldPosition(this.cameraWorld);
    camera.getWorldDirection(this.forward);
    let best = null;
    let bestScore = Infinity;
    const consider = (item) => {
      if (item.collected || item.locked) return;
      const focusY = item.baseY + 0.11;
      const dx = item.x - this.cameraWorld.x;
      const dy = focusY - this.cameraWorld.y;
      const dz = item.z - this.cameraWorld.z;
      const along = dx * this.forward.x + dy * this.forward.y + dz * this.forward.z;
      if (along < 0.2 || along > INTERACT_RANGE) return;
      const distanceSq = dx * dx + dy * dy + dz * dz;
      const perpSq = Math.max(0, distanceSq - along * along);
      const tolerance = 0.2 + along * 0.024;
      if (perpSq > tolerance * tolerance) return;
      const score = perpSq + along * 0.0008;
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    };
    for (const item of this.items) consider(item);
    for (const item of this.droppedItems) consider(item);
    return best;
  }

  // Segment vs axis-aligned footprint: true when the sight line crosses a
  // building or the fountain basin, so the scanner cannot read safes through
  // walls even when the reticle ray would intersect the box behind them.
  _scanLineBlocked(ax, az, bx, bz) {
    const segMinX = Math.min(ax, bx);
    const segMaxX = Math.max(ax, bx);
    const segMinZ = Math.min(az, bz);
    const segMaxZ = Math.max(az, bz);
    const dx = bx - ax;
    const dz = bz - az;
    for (const collider of this.city.colliders) {
      if (collider.kind !== 'building' && collider.kind !== 'fountain') continue;
      if (segMaxX < collider.minX || segMinX > collider.maxX
        || segMaxZ < collider.minZ || segMinZ > collider.maxZ) continue;
      let tMin = 0;
      let tMax = 1;
      let blocked = true;
      for (const [origin, delta, lo, hi] of [
        [ax, dx, collider.minX, collider.maxX],
        [az, dz, collider.minZ, collider.maxZ],
      ]) {
        if (Math.abs(delta) < 1e-9) {
          if (origin < lo || origin > hi) { blocked = false; break; }
          continue;
        }
        let t1 = (lo - origin) / delta;
        let t2 = (hi - origin) / delta;
        if (t1 > t2) { const swap = t1; t1 = t2; t2 = swap; }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) { blocked = false; break; }
      }
      if (blocked && tMax > 1e-4 && tMin < 1 - 1e-4) return true;
    }
    return false;
  }

  _updateSafeScan(camera, canFocus) {
    this.scannedSafe = null;
    if (!canFocus || !camera || !this.hasSafeValueScanner) return;
    camera.getWorldPosition(this.cameraWorld);
    camera.getWorldDirection(this.forward);
    const ox = this.cameraWorld.x;
    const oy = this.cameraWorld.y;
    const oz = this.cameraWorld.z;
    const dx = this.forward.x;
    const dy = this.forward.y;
    const dz = this.forward.z;
    const halfW = SAFE_WIDTH / 2 + 0.03;
    const halfD = SAFE_DEPTH / 2 + 0.03;
    const minY = -0.02;
    const maxY = SAFE_HEIGHT + 0.04;
    let best = null;
    let bestT = Infinity;
    for (const safe of this.safes) {
      if (safe.opened) continue;
      const c = cos(safe.yaw);
      const s = sin(safe.yaw);
      const rx = ox - safe.x;
      const rz = oz - safe.z;
      // Inverse yaw rotation into the safe's local box frame.
      const lox = rx * c - rz * s;
      const loy = oy - safe.baseY;
      const loz = rx * s + rz * c;
      const ldx = dx * c - dz * s;
      const ldy = dy;
      const ldz = dx * s + dz * c;
      let tMin = 0;
      let tMax = Math.min(SAFE_SCAN_RANGE, bestT);
      let miss = false;
      for (const [origin, delta, lo, hi] of [
        [lox, ldx, -halfW, halfW],
        [loy, ldy, minY, maxY],
        [loz, ldz, -halfD, halfD],
      ]) {
        if (Math.abs(delta) < 1e-9) {
          if (origin < lo || origin > hi) { miss = true; break; }
          continue;
        }
        let t1 = (lo - origin) / delta;
        let t2 = (hi - origin) / delta;
        if (t1 > t2) { const swap = t1; t1 = t2; t2 = swap; }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) { miss = true; break; }
      }
      if (miss || tMin <= 1e-4 || tMin > SAFE_SCAN_RANGE) continue;
      if (this._scanLineBlocked(ox, oz, ox + dx * tMin, oz + dz * tMin)) continue;
      bestT = tMin;
      best = safe;
    }
    this.scannedSafe = best;
  }

  _updateContainerFocus(camera, canFocus) {
    this.focusedContainer = null;
    if (!canFocus || this.unlockingContainer || !camera) return;
    camera.getWorldPosition(this.cameraWorld);
    camera.getWorldDirection(this.forward);
    let best = null;
    let bestDistance = Infinity;
    for (const container of this.containers) {
      if (container.opened || container.unlocking) continue;
      const dx = container.x - this.cameraWorld.x;
      const dz = container.z - this.cameraWorld.z;
      const distance = hypot(dx, dz);
      if (distance > container.interactRange) continue;
      const dy = container.baseY + container.focusHeight - this.cameraWorld.y;
      if (Math.abs(dy) > 2.2) continue;
      if (distance > 0.65) {
        // The container must be in the forward half-plane; this avoids
        // prompting for a box tucked into an alley the player faces away from.
        const facing = (dx * this.forward.x + dz * this.forward.z) / distance;
        if (facing < 0.05) continue;
      }
      if (container.focusLookDot && distance > (container.focusCloseRange ?? 0)) {
        // Low, flush covers should not claim the prompt from the bottom of the
        // screen: require the full 3D view direction to aim at the cover.
        const reach = Math.hypot(dx, dy, dz);
        if (reach > 1e-4) {
          const lookDot = (dx * this.forward.x + dy * this.forward.y + dz * this.forward.z) / reach;
          if (lookDot < container.focusLookDot) continue;
        }
      }
      if (distance < bestDistance) {
        bestDistance = distance;
        best = container;
      }
    }
    this.focusedContainer = best;
  }

  _advanceContainers(dt, elapsed) {
    const container = this.unlockingContainer;
    if (!container || !container.unlocking) return;
    container.progress += dt;
    if (container.progress < container.duration) return;
    container.progress = container.duration;
    container.unlocking = false;
    container.opened = true;
    container.openAnim = 0;
    this.unlockingContainer = null;
    this.focusedContainer = null;
    for (const item of container.items) {
      item.locked = false;
      item.riseStart = elapsed;
    }
    this.containerEvents.push({ type: 'container-opened', container });
  }

  _animateSafes(dt, elapsed) {
    if (this.safeBeaconMaterial) {
      this.safeBeaconMaterial.opacity = 0.3 + (sin(elapsed * 2.2) * 0.5 + 0.5) * 0.16;
    }
    const beaconPositions = this.safeBeaconPositions;
    let doorDirty = false;
    for (const safe of this.safes) {
      const beaconIndex = safe.id * 3;
      if (!safe.opened) {
        beaconPositions[beaconIndex] = safe.x;
        beaconPositions[beaconIndex + 1] = safe.baseY + 1.02 + sin(elapsed * 1.9 + safe.phase) * 0.05;
        beaconPositions[beaconIndex + 2] = safe.z;
      } else {
        beaconPositions[beaconIndex + 1] = -1000;
      }
      if (safe.opened && this.safeDoorMesh && safe.openAnim < 1) {
        safe.openAnim = min(1, safe.openAnim + dt * 1.35);
        const eased = 1 - (1 - safe.openAnim) ** 3;
        this._setSafeDoorAngle(safe, -1.94 * eased);
        doorDirty = true;
      }
    }
    if (doorDirty && this.safeDoorMesh) this.safeDoorMesh.instanceMatrix.needsUpdate = true;
    if (this.safeBeacons) this.safeBeacons.geometry.attributes.position.needsUpdate = true;
  }

  _animateTrashCans(dt, elapsed) {
    if (!this.trashCanBeacons || !this.trashCanBeaconPositions) return;
    if (this.trashCanBeaconMaterial) {
      this.trashCanBeaconMaterial.opacity = 0.14 + (sin(elapsed * 2.3) * 0.5 + 0.5) * 0.1;
    }
    const beaconPositions = this.trashCanBeaconPositions;
    let lidDirty = false;
    for (const can of this.trashCans) {
      const beaconIndex = can.id * 3;
      if (!can.opened) {
        beaconPositions[beaconIndex] = can.x;
        beaconPositions[beaconIndex + 1] = can.baseY + TRASH_CAN_HEIGHT + 0.34
          + sin(elapsed * 2.0 + can.phase) * 0.04;
        beaconPositions[beaconIndex + 2] = can.z;
      } else {
        beaconPositions[beaconIndex + 1] = -1000;
      }
      if (can.opened && this.trashCanLidMesh && can.openAnim < 1) {
        can.openAnim = min(1, can.openAnim + dt * 1.7);
        const eased = 1 - (1 - can.openAnim) ** 3;
        this._setTrashCanLidAngle(can, -2.0 * eased);
        lidDirty = true;
      }
    }
    if (lidDirty && this.trashCanLidMesh) this.trashCanLidMesh.instanceMatrix.needsUpdate = true;
    this.trashCanBeacons.geometry.attributes.position.needsUpdate = true;
  }

  _animatePackages(dt, elapsed) {
    if (this.packageBeaconMaterial) {
      this.packageBeaconMaterial.opacity = 0.14 + (sin(elapsed * 2.6) * 0.5 + 0.5) * 0.12;
    }
    const beaconPositions = this.packageBeaconPositions;
    let lidDirty = false;
    for (const pkg of this.packages) {
      const beaconIndex = pkg.id * 3;
      if (!pkg.opened) {
        beaconPositions[beaconIndex] = pkg.x;
        beaconPositions[beaconIndex + 1] = pkg.baseY + 0.62 + sin(elapsed * 2.1 + pkg.phase) * 0.04;
        beaconPositions[beaconIndex + 2] = pkg.z;
      } else {
        beaconPositions[beaconIndex + 1] = -1000;
      }
      if (pkg.opened && this.packageLidMesh && pkg.openAnim < 1) {
        pkg.openAnim = min(1, pkg.openAnim + dt * 1.6);
        const eased = 1 - (1 - pkg.openAnim) ** 3;
        this._setPackageLidAngle(pkg, -2.05 * eased);
        lidDirty = true;
      }
    }
    if (lidDirty && this.packageLidMesh) this.packageLidMesh.instanceMatrix.needsUpdate = true;
    if (this.packageBeacons) this.packageBeacons.geometry.attributes.position.needsUpdate = true;
  }

  _animateManholes(dt, elapsed) {
    if (!this.manholeBeacons || !this.manholeBeaconPositions) return;
    if (this.manholeBeaconMaterial) {
      this.manholeBeaconMaterial.opacity = 0.12 + (sin(elapsed * 2.4) * 0.5 + 0.5) * 0.09;
    }
    const beaconPositions = this.manholeBeaconPositions;
    let lidDirty = false;
    for (const manhole of this.manholes) {
      const beaconIndex = manhole.id * 3;
      if (!manhole.opened) {
        beaconPositions[beaconIndex] = manhole.x;
        beaconPositions[beaconIndex + 1] = manhole.baseY + 0.32
          + sin(elapsed * 2.0 + manhole.phase) * 0.035;
        beaconPositions[beaconIndex + 2] = manhole.z;
      } else {
        beaconPositions[beaconIndex + 1] = -1000;
      }
      if (manhole.opened && this.manholeLidMesh && manhole.openAnim < 1) {
        manhole.openAnim = min(1, manhole.openAnim + dt * 1.4);
        const eased = 1 - (1 - manhole.openAnim) ** 3;
        // Negative X lifts the free edge; a positive angle would bury it.
        this._setManholeLidAngle(manhole, -1.92 * eased);
        lidDirty = true;
      }
    }
    if (lidDirty && this.manholeLidMesh) this.manholeLidMesh.instanceMatrix.needsUpdate = true;
    this.manholeBeacons.geometry.attributes.position.needsUpdate = true;
  }

  _baseDuration(container) {
    if (container.baseDuration == null) container.baseDuration = container.duration;
    return container.baseDuration;
  }

  // The universal lockpick shortens every timed container (safe, parcel,
  // manhole, trash can). Keys and crowbars open instantly and are unaffected.
  unlockDurationFor(container) {
    return this._baseDuration(container) * this.unlockTimeFactor;
  }

  // `container` defaults to the reticle-focused lock; touch taps pass an
  // explicit container so a direct tap can start the same unlock.
  startFocusedUnlock(container = this.focusedContainer) {
    if (!container || container.opened || container.unlocking || container.requiresKey
      || container.requiresCrowbar || this.unlockingContainer) return null;
    container.duration = this.unlockDurationFor(container);
    container.remoteDuration = null;
    container.unlocking = true;
    container.progress = 0;
    this.unlockingContainer = container;
    if (this.focusedContainer === container) this.focusedContainer = null;
    return container;
  }

  // Walk away from a lock: the box stays shut and every second already spent
  // on it is discarded, so a later attempt starts the full timer again.
  cancelUnlock() {
    const container = this.unlockingContainer;
    if (!container || !container.unlocking) return null;
    container.unlocking = false;
    container.progress = 0;
    this.unlockingContainer = null;
    this.focusedContainer = null;
    return container;
  }

  _openContainerInstantly(container, elapsed) {
    if (!container || container.opened) return;
    container.progress = container.duration;
    container.unlocking = false;
    container.opened = true;
    container.openAnim = 0;
    if (this.unlockingContainer === container) this.unlockingContainer = null;
    if (this.focusedContainer === container) this.focusedContainer = null;
    for (const item of container.items) {
      if (item.collected) continue;
      item.locked = false;
      item.riseStart = elapsed;
    }
    this.containerEvents.push({ type: 'container-opened', container, viaTool: true });
  }

  useTool(toolId, elapsed = 0, target = null) {
    const def = TOOL_TYPES[toolId];
    if (!def) return { ok: false, reason: 'unknown' };
    if ((this.toolCounts[toolId] || 0) <= 0) return { ok: false, reason: 'missing' };
    if (toolId === 'scanner') {
      this.toolCounts[toolId] -= 1;
      return { ok: true, toolId, type: 'scanner' };
    }
    if (toolId === 'firstAid') {
      this.toolCounts[toolId] -= 1;
      return { ok: true, toolId, type: 'heal' };
    }
    const targetKind = toolId === 'secretKey' ? 'safe' : 'manhole';
    let container = null;
    if (target && target.kind === targetKind && !target.opened && !target.unlocking) {
      container = target;
    } else if (this.unlockingContainer?.kind === targetKind) {
      container = this.unlockingContainer;
    } else if (this.focusedContainer?.kind === targetKind && !this.focusedContainer.opened) {
      container = this.focusedContainer;
    }
    if (!container) return { ok: false, reason: 'no-target', toolId };
    this.toolCounts[toolId] -= 1;
    this._openContainerInstantly(container, elapsed);
    return { ok: true, toolId, container };
  }

  consumeEvents() {
    if (this.containerEvents.length === 0) return [];
    const events = this.containerEvents;
    this.containerEvents = [];
    return events;
  }

  update(dt, elapsed, camera, canFocus = true) {
    if (canFocus) this._advanceContainers(dt, elapsed);
    this._advanceRemoteUnlocks(dt);
    this._updateContainerFocus(camera, canFocus);
    this._updateSafeScan(camera, canFocus);
    this._animateSafes(dt, elapsed);
    this._animateTrashCans(dt, elapsed);
    this._animatePackages(dt, elapsed);
    this._animateManholes(dt, elapsed);
    this.focused = canFocus ? this._isTargeted(camera) : null;
    const glintPositions = this.glints.geometry.attributes.position.array;
    for (const item of this.items) {
      const mesh = this.meshes.get(item.typeId);
      if (!mesh) continue;
      item.bob = 0.02 + sin(elapsed * 1.65 + item.phase) * 0.012;
      const isFocused = item === this.focused;
      const focusPulse = isFocused ? 1.1 + sin(elapsed * 8) * 0.06 : 1;
      const rise = item.riseStart == null ? 1 : min(1, (elapsed - item.riseStart) / 0.8);
      // 0 = still inside the box, 1 = floating above the lid.
      const lift = (1 - rise) ** 3 * 0.55;
      if (item.collected || item.locked) {
        this.dummy.position.set(item.x, item.baseY, item.z);
        this.dummy.scale.setScalar(0);
      } else {
        this.dummy.position.set(item.x, item.baseY + item.bob - lift, item.z);
        this.dummy.rotation.set(0, item.yaw + elapsed * 0.35, 0);
        this.dummy.scale.setScalar(item.scale * focusPulse);
      }
      this.dummy.updateMatrix();
      mesh.setMatrixAt(item.instanceIndex, this.dummy.matrix);
      const gi = item.id * 3;
      if (item.collected || item.locked) {
        glintPositions[gi + 1] = -1000;
      } else {
        glintPositions[gi] = item.x;
        glintPositions[gi + 1] = item.baseY + item.bob + 0.15 - lift;
        glintPositions[gi + 2] = item.z;
      }
    }
    for (const mesh of this.meshes.values()) mesh.instanceMatrix.needsUpdate = true;
    this.glints.geometry.attributes.position.needsUpdate = true;
    this._updateDroppedItems(dt, elapsed);
    return this.focused;
  }

  // `item` defaults to the reticle-focused item; touch taps pass the item
  // that was tapped directly, so aiming the centre dot is never required.
  collectFocused(item = this.focused) {
    if (!item || item.collected) return null;
    if (item.isEquip) {
      const freeSlot = this.equipped.findIndex((entry) => !entry);
      if (freeSlot < 0) return null;
      return this.equipToSlot(item, freeSlot)?.item || null;
    }
    if (item.isTool) {
      item.collected = true;
      if (this.focused === item) this.focused = null;
      this.toolCounts[item.toolId] = (this.toolCounts[item.toolId] || 0) + 1;
    } else {
      if (this.collected.length >= this.capacity) return null;
      item.collected = true;
      if (this.focused === item) this.focused = null;
      this.collected.push(item);
      // Re-picking a dropped item must not inflate the "found everything" count.
      if (!item.isDropped) this.foundCount += 1;
      this.score += item.def.value;
    }
    if (!item.isDropped) this._hideGlint(item);
    return item;
  }

  _hideGlint(item) {
    if (item.isDropped || !this.glints) return;
    const gi = item.id * 3;
    this.glints.geometry.attributes.position.array[gi + 1] = -1000;
    this.glints.geometry.attributes.position.needsUpdate = true;
  }

  hasEquip(equipId) {
    return this.equipped.some((item) => item && item.equipId === equipId);
  }

  get equipCount() {
    return this.equipped.reduce((count, item) => count + (item ? 1 : 0), 0);
  }

  get hasSafeValueScanner() {
    return this.equipped.some((item) => Boolean(item?.def?.safeValueScan));
  }

  get hasFreeEquipSlot() {
    return this.equipped.some((item) => !item);
  }

  // Effects of the worn equipment, read by the player, damage and unlock code.
  get damageTakenMultiplier() {
    let multiplier = 1;
    for (const item of this.equipped) {
      if (item?.def?.damageReduction) multiplier *= 1 - item.def.damageReduction;
    }
    return multiplier;
  }

  get sprintSpeedMultiplier() {
    let multiplier = 1;
    for (const item of this.equipped) {
      if (item?.def?.sprintBonus) multiplier *= 1 + item.def.sprintBonus;
    }
    return multiplier;
  }

  get unlockTimeFactor() {
    let factor = 1;
    for (const item of this.equipped) {
      if (item?.def?.unlockSpeedup) factor *= 1 - item.def.unlockSpeedup;
    }
    return factor;
  }

  // Unique gear (side bag, universal lockpick) may only be worn once, so one
  // side bag takes the bag to 50 slots at most.
  isUniqueEquipBlocked(item) {
    return Boolean(item?.isEquip && item.def?.unique && this.hasEquip(item.equipId));
  }

  _syncEquipmentCapacity() {
    const bonus = this.equipped.reduce((sum, item) => sum + (item?.def?.bagBonus || 0), 0);
    this.capacity = this.baseCapacity + bonus;
    this._updateMaxScore();
  }

  // Put an equipment item into `slotIndex`, replacing whatever was there. The
  // caller is responsible for setting a replaced piece back down in the world
  // and for broadcasting the pickup in co-op. When a side bag leaves the bar
  // the bag shrinks; whatever sat in the removed tail slots is returned in
  // `overflow` so the caller can drop it at the player's feet as well.
  equipToSlot(item, slotIndex) {
    if (!item || item.collected || !item.isEquip) return null;
    if (this.isUniqueEquipBlocked(item)) return null;
    const slot = Math.max(0, Math.min(EQUIP_SLOTS - 1, Math.trunc(Number(slotIndex)) || 0));
    const replaced = this.equipped[slot] || null;
    item.collected = true;
    if (this.focused === item) this.focused = null;
    this._hideGlint(item);
    this.equipped[slot] = item;
    const previousCapacity = this.capacity;
    this._syncEquipmentCapacity();
    const overflow = this.collected.length > this.capacity
      ? this.collected.splice(this.capacity)
      : [];
    if (overflow.length > 0) {
      const removedValue = overflow.reduce((sum, entry) => sum + entry.def.value, 0);
      this.score = Math.max(0, this.score - removedValue);
    }
    return {
      item,
      slot,
      replaced,
      overflow,
      previousCapacity,
      capacity: this.capacity,
    };
  }

  discardAt(index) {
    const item = this.collected[index];
    if (!item) return null;
    this.collected.splice(index, 1);
    this.score = Math.max(0, this.score - item.def.value);
    // The world item stays collected (it was already removed from the map);
    // only the bag copy is dropped, freeing a slot for another find.
    return item;
  }

  // Hand one bag item to the central fountain. The offering leaves the bag
  // and the score in all cases. A successful wish returns extra search
  // seconds, never exceeding the round's two-minute allowance.
  wishAt(index) {
    if (this.wishesUsed >= WISH_LIMIT) {
      return { ok: false, reason: 'limit', wishesUsed: this.wishesUsed };
    }
    const item = this.collected[index];
    if (!item) return { ok: false, reason: 'empty', wishesUsed: this.wishesUsed };
    const remainingExtension = Math.max(0, WISH_MAX_EXTENSION - this.wishExtension);
    if (remainingExtension <= 0) {
      return { ok: false, reason: 'maxed', wishesUsed: this.wishesUsed };
    }
    const preview = wishPreview(item.def.value, remainingExtension);
    const success = Math.random() < preview.chance;
    this.discardAt(index);
    this.wishesUsed += 1;
    let seconds = 0;
    if (success) {
      seconds = Math.max(1, preview.seconds);
      this.wishExtension = Math.min(WISH_MAX_EXTENSION, this.wishExtension + seconds);
    }
    return {
      ok: true,
      success,
      item,
      chance: preview.chance,
      seconds,
      wishesUsed: this.wishesUsed,
      wishesLeft: Math.max(0, WISH_LIMIT - this.wishesUsed),
      wishExtension: this.wishExtension,
      remainingExtension: Math.max(0, WISH_MAX_EXTENSION - this.wishExtension),
    };
  }

  // Swap the selected bag item for a trader's offer. The caller has already
  // checked that the selection is the exact trinket the trader asked for; this
  // method only moves the items and keeps the score in sync. The received item
  // is bag-only — it has no world instance or ground glint.
  acceptTrade(index, offerTypeId) {
    const given = this.collected[index];
    const def = ITEM_TYPES[offerTypeId];
    if (!given || !def || def.safeOnly || def.kind === 'tool' || def.kind === 'equip') {
      return null;
    }
    this.collected.splice(index, 1);
    this.score = Math.max(0, this.score - given.def.value);
    const received = {
      typeId: offerTypeId,
      def,
      x: 0,
      z: 0,
      baseY: 0,
      yaw: 0,
      phase: 0,
      scale: 1,
      locked: false,
      collected: false,
      riseStart: null,
      obtainedByTrade: true,
    };
    this.collected.push(received);
    this.score += def.value;
    return { given, received };
  }

  // ------------------------------------------------------------------ co-op

  findItemById(itemId) {
    if (Number.isInteger(itemId) && this.items && this.items[itemId]) return this.items[itemId];
    return this.droppedById?.get(itemId) || null;
  }

  _disposeDroppedItems() {
    if (!this.droppedGroup) return;
    while (this.droppedGroup.children.length) {
      const group = this.droppedGroup.children[0];
      this.droppedGroup.remove(group);
      for (const child of group.children) {
        if (child.isMesh) {
          child.geometry?.dispose();
          child.material?.dispose();
        } else if (child.isSprite) {
          child.material?.dispose();
        }
      }
    }
    this.droppedItems = [];
    this.droppedById = new Map();
    this.nextLocalDropId = 0;
  }

  // Spawn a glowing, pickable item at the given spot (discard in both solo
  // and co-op). Co-op drops carry a server-assigned `itemId`; solo drops get
  // a fresh local id from the same 100000+ range.
  addDroppedItem(drop) {
    if (!drop) return null;
    let itemId = drop.itemId;
    if (!Number.isInteger(itemId)) {
      if (this.nextLocalDropId == null) this.nextLocalDropId = 0;
      itemId = 100000 + this.nextLocalDropId;
      this.nextLocalDropId += 1;
    }
    const existing = this.droppedById.get(itemId);
    if (existing) return existing;
    // Dropped items can be trinkets, tools or equipment (a replaced piece of
    // gear is set back down at the player's feet), so look in the full table.
    const def = ALL_ITEM_DEFS[drop.typeId];
    if (!def) return null;
    const x = Number(drop.x);
    const z = Number(drop.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const groundY = this.city.surfaceHeightAt(x, z);
    const baseY = Number.isFinite(Number(drop.y))
      ? Number(drop.y)
      : (groundY == null ? 0 : groundY) + 0.02;
    const item = {
      id: itemId,
      typeId: drop.typeId,
      def,
      x,
      z,
      baseY,
      yaw: Number.isFinite(Number(drop.yaw)) ? Number(drop.yaw) : 0,
      phase: (itemId * 1.37) % (Math.PI * 2),
      scale: 1,
      locked: false,
      collected: false,
      riseStart: null,
      isDropped: true,
      droppedBy: Number.isInteger(drop.slot) ? drop.slot : null,
    };
    if (def.kind === 'tool') {
      item.isTool = true;
      item.toolId = drop.typeId;
    } else if (def.kind === 'equip') {
      item.isEquip = true;
      item.equipId = drop.typeId;
    }
    const group = new THREE.Group();
    group.name = `dropped-item-${item.id}`;
    // Reuse the exact procedural model and material of this item type so a
    // dropped item looks just like it did lying on the pavement originally.
    const geometry = ALL_GEOMETRY_MAKERS[drop.typeId]();
    const material = this._materialFor(def);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    const glowMaterial = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: def.color,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glow = new THREE.Sprite(glowMaterial);
    glow.scale.set(0.52, 0.52, 1);
    glow.position.y = 0.16;
    group.add(glow);
    group.position.set(item.x, item.baseY, item.z);
    this.droppedGroup.add(group);
    item.visual = { group, mesh, glow };
    this.droppedItems.push(item);
    this.droppedById.set(item.id, item);
    return item;
  }

  _updateDroppedItems(dt, elapsed) {
    for (const item of this.droppedItems) {
      const visual = item.visual;
      if (!visual) continue;
      if (item.collected) {
        visual.group.visible = false;
        continue;
      }
      visual.group.visible = true;
      const bob = 0.02 + Math.sin(elapsed * 1.65 + item.phase) * 0.012;
      const focused = item === this.focused;
      // Match the ground-item presentation: same bob, slow turn and focus pulse.
      const pulse = focused ? 1.1 + Math.sin(elapsed * 8) * 0.06 : 1;
      visual.group.position.set(item.x, item.baseY + bob, item.z);
      visual.mesh.rotation.y = item.yaw + elapsed * 0.35;
      visual.mesh.scale.setScalar((item.scale || 1) * pulse);
      if (visual.glow.material) {
        visual.glow.material.opacity = focused
          ? 0.56
          : 0.26 + Math.sin(elapsed * 2.4 + item.phase) * 0.08;
      }
    }
  }

  containerByKey(key) {
    if (typeof key !== 'string') return null;
    return this.containers.find((container) => `${container.kind}:${container.id}` === key) || null;
  }

  // Partner started cracking a lock: show it as busy and advance its progress
  // locally so the crosshair skips it and the minimap keeps pulsing. The
  // partner's own lockpick may make their wait shorter than ours, so their
  // reported duration is kept separately and never overwrites our local one.
  applyRemoteUnlockStart(key, duration = 0) {
    const container = this.containerByKey(key);
    if (!container || container.opened) return null;
    container.unlocking = true;
    container.remoteUnlocking = true;
    container.progress = 0;
    container.remoteDuration = Number.isFinite(duration) && duration > 0 ? duration : null;
    return container;
  }

  applyRemoteUnlockCancel(key) {
    const container = this.containerByKey(key);
    if (!container) return null;
    if (container.remoteUnlocking) {
      container.remoteUnlocking = false;
      container.unlocking = false;
      container.progress = 0;
      container.remoteDuration = null;
    }
    return container;
  }

  _remoteDuration(container) {
    return container.remoteDuration != null ? container.remoteDuration : container.duration;
  }

  _advanceRemoteUnlocks(dt) {
    for (const container of this.containers) {
      if (!container.remoteUnlocking || container.opened) continue;
      container.progress = Math.min(this._remoteDuration(container), container.progress + dt);
    }
  }

  // Partner opened a container: unlock its floating loot. `instant` skips the
  // rise animation when restoring a mid-round snapshot.
  applyRemoteContainerOpened(key, { viaTool = false, elapsed = 0, instant = false } = {}) {
    const container = this.containerByKey(key);
    if (!container) return null;
    const wasOpened = container.opened;
    const totalDuration = container.remoteUnlocking ? this._remoteDuration(container) : container.duration;
    container.remoteUnlocking = false;
    container.unlocking = false;
    container.remoteDuration = null;
    container.progress = totalDuration;
    container.opened = true;
    if (!wasOpened) {
      // 0.999 lets the next animation tick snap the lid open in one frame.
      container.openAnim = instant ? 0.999 : 0;
      for (const item of container.items) {
        if (item.collected) continue;
        item.locked = false;
        item.riseStart = instant ? null : elapsed;
      }
      if (this.unlockingContainer === container) this.unlockingContainer = null;
      if (this.focusedContainer === container) this.focusedContainer = null;
      this.containerEvents.push({
        type: 'container-opened',
        container,
        viaTool,
        remote: true,
        quiet: instant,
      });
    }
    return container;
  }

  // Partner picked something up. Returns how the item left the world so the
  // caller can keep the shared "found everything" counter in sync.
  applyRemotePickup(itemId, { silent = false } = {}) {
    const item = this.findItemById(itemId);
    if (!item || item.collected) return null;
    item.collected = true;
    if (this.focused === item) this.focused = null;
    if (!item.isDropped && this.glints) {
      const gi = item.id * 3;
      this.glints.geometry.attributes.position.array[gi + 1] = -1000;
      this.glints.geometry.attributes.position.needsUpdate = true;
    }
    return {
      item,
      countsForFound: !item.isTool && !item.isEquip && !item.isDropped,
      silent,
    };
  }

  // Server rejected an optimistic pickup because the partner grabbed it first.
  revertPickup(itemId) {
    const item = this.findItemById(itemId);
    if (!item || !item.collected) return null;
    if (item.isEquip) {
      const slot = this.equipped.indexOf(item);
      if (slot >= 0) {
        this.equipped[slot] = null;
        this._syncEquipmentCapacity();
        while (this.collected.length > this.capacity) {
          const removed = this.collected.pop();
          this.score = Math.max(0, this.score - removed.def.value);
        }
      }
    } else if (item.isTool) {
      if ((this.toolCounts[item.toolId] || 0) > 0) this.toolCounts[item.toolId] -= 1;
    } else {
      const index = this.collected.indexOf(item);
      if (index >= 0) {
        this.collected.splice(index, 1);
        this.score = Math.max(0, this.score - item.def.value);
        if (!item.isDropped) this.foundCount = Math.max(0, this.foundCount - 1);
      }
    }
    item.collected = false;
    return item;
  }

  // Replace the backpack with a list of trinket type ids (after a co-op trade
  // or when restoring a snapshot). Bag-only items never touch world instances.
  setCollectedFromList(entries = []) {
    this.collected = [];
    let score = 0;
    for (const entry of entries) {
      const typeId = typeof entry === 'string' ? entry : entry?.typeId;
      const def = ITEM_TYPES[typeId];
      if (!def) continue;
      this.collected.push({
        typeId,
        def,
        x: 0,
        z: 0,
        baseY: 0,
        yaw: 0,
        phase: 0,
        scale: 1,
        locked: false,
        collected: false,
        riseStart: null,
        obtainedByTrade: true,
      });
      score += def.value;
    }
    this.score = score;
    return this.collected;
  }

  setCapacity(capacity) {
    const next = Math.max(this.baseCapacity, Math.round(Number(capacity) || this.baseCapacity));
    this.capacity = next;
    this._updateMaxScore();
  }

  setWishState(wishesUsed = 0, wishExtension = 0) {
    this.wishesUsed = Math.max(0, Math.min(WISH_LIMIT, Math.round(Number(wishesUsed) || 0)));
    this.wishExtension = Math.max(0, Math.min(WISH_MAX_EXTENSION, Number(wishExtension) || 0));
  }

  resetItems(roundSeed = null) {
    // A new round gets a new random layout, including a fresh shuffle of types.
    // In co-op the server supplies `roundSeed` so both players share one layout.
    this._startNewLayout(roundSeed);
  }

  dispose() {
    this.scene.remove(this.group);
    this._disposeVisuals();
    this.glowTexture.dispose();
  }
}

export function itemIcon(typeId) {
  return ITEM_TYPES[typeId]?.icon || '';
}
