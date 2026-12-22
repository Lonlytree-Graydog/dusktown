export const CITY = Object.freeze({
  BLOCK_PITCH: 44,
  ROAD_WIDTH: 13,
  BLOCK_SPAN: 31,
  SIDEWALK_HEIGHT: 0.18,
  SKY_CROSSWALK_HEIGHT: 0.04,
  SIDEWALK_MARGIN: 3.2,
  BLOCK_COUNT: 5, // 5 blocks on each side of the central avenues
  WORLD_BOUND: 220,
  DOWNTOWN: { x: 0, z: -110 },
  EYE_HEIGHT: 1.68,
  SPAWN: { x: -8.15, z: 36.5, yaw: 0.12, pitch: 0.075 },
});

export const PALETTE = Object.freeze({
  fog: 0xe4c5a6,
  skyTop: 0x6f94b4,
  skyHorizon: 0xf0cda8,
  sun: 0xffd2a0,
  asphalt: 0x34383a,
  concrete: 0xb9b0a1,
  sidewalk: 0xc9c1b2,
  lawn: 0x596b3e,
  parkPath: 0xcdc1ad,
  metal: 0x2f3736,
  amber: 0xffbd73,
});

// Indexed by the eleven north/south and east/west road lines.
export const STREET_NAMES_NS = [
  '西堤路', '旧仓街', '榆荫路', '长乐街', '青石街', '中央大道',
  '花市街', '望潮路', '安平街', '梧桐路', '东堤路',
];

export const STREET_NAMES_EW = [
  '北环路', '云杉街', '微风路', '望舒街', '清和路', '晚风大道',
  '槐花街', '南巷', '晴川路', '灯塔路', '海盐路',
];

export const SHOP_LABELS = [
  { title: '槐树咖啡', sub: 'HUAI COFFEE', bg: '#21453f', fg: '#f3e7cf', accent: '#e9a66b' },
  { title: '晚风书店', sub: 'DUSK BOOKS', bg: '#873f32', fg: '#faead7', accent: '#f4cf9b' },
  { title: '云吞面家', sub: 'WONTON HOUSE', bg: '#e5c98f', fg: '#28362f', accent: '#a34832' },
  { title: '一束花店', sub: 'FLORIST', bg: '#385a50', fg: '#f5e7d2', accent: '#f0b7a3' },
  { title: '旧时光唱片', sub: 'RECORDS', bg: '#243947', fg: '#f1dfc0', accent: '#df8b58' },
  { title: '岛上杂货', sub: 'GROCERY', bg: '#d9b96e', fg: '#293a32', accent: '#6d8461' },
  { title: '槐树公园', sub: 'HUAI PARK · 欢迎散步', bg: '#344d39', fg: '#f2e8d2', accent: '#d7b779' },
  { title: '小城面包', sub: 'BAKERY', bg: '#703d31', fg: '#f8e4c5', accent: '#edbd78' },
];
