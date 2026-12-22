// Single source of truth for the three round difficulties. Imported by both the
// browser client and the co-op server so scoring stays in lockstep.
export const DIFFICULTY_ORDER = Object.freeze(['casual', 'normal', 'hard']);

export const DIFFICULTIES = Object.freeze({
  casual: Object.freeze({
    id: 'casual',
    name: '休闲',
    en: 'CASUAL',
    coefficient: 1,
    allSafesNeedKey: false,
    manholesNeedCrowbar: false,
    speedMultiplier: 1,
    maxHealthMultiplier: 1,
    firstAidHealMultiplier: 1,
    rulesText: '原版规则 · 保险箱可常规解锁 · 井盖可徒手撬开',
  }),
  normal: Object.freeze({
    id: 'normal',
    name: '正常',
    en: 'NORMAL',
    coefficient: 1.25,
    allSafesNeedKey: true,
    manholesNeedCrowbar: true,
    speedMultiplier: 1,
    maxHealthMultiplier: 1,
    firstAidHealMultiplier: 1,
    rulesText: '保险箱必须用保密钥匙 · 井盖必须用撬棍',
  }),
  hard: Object.freeze({
    id: 'hard',
    name: '困难',
    en: 'HARD',
    coefficient: 1.5,
    allSafesNeedKey: true,
    manholesNeedCrowbar: true,
    speedMultiplier: 0.8,
    maxHealthMultiplier: 0.5,
    firstAidHealMultiplier: 0.5,
    rulesText: '同正常规则 · 移速上限 80% · 生命上限 50% · 急救包回血减半',
  }),
});

export const DEFAULT_DIFFICULTY = 'casual';

export function normalizeDifficulty(value) {
  return Object.prototype.hasOwnProperty.call(DIFFICULTIES, value) ? value : DEFAULT_DIFFICULTY;
}

export function difficultyDef(value) {
  return DIFFICULTIES[normalizeDifficulty(value)];
}

export function formatCoefficient(value) {
  const rounded = Math.round((Number(value) || 1) * 100) / 100;
  return `×${Number.isInteger(rounded) ? rounded : rounded.toFixed(2).replace(/0$/, '')}`;
}
