import { ERA_SEQUENCE, eraIndex, parseWorldTime } from '../retrieval/temporal.ts';
import type { AlchemyCard } from './cards.ts';
import { SHIXIANG_NATURE_AXES, type ShixiangNatureForm, type ShixiangNatureSelection } from './shixiangNatureAxes.ts';
import {
  extractCustomAxisLabel,
  SHIXIANG_CUSTOM_CADENCES,
  SHIXIANG_CUSTOM_CONTENT_AXES,
  SHIXIANG_CUSTOM_TARGET_AXES,
  SHIXIANG_FAITH_OBJECT_AXES,
  SHIXIANG_FAITH_AUDIENCE_AXES,
  SHIXIANG_ORGANIZATION_FUNCTION_AXES,
  SHIXIANG_ORGANIZATION_BOND_AXES,
  type ShixiangCustomSelection,
  type ShixiangFaithSelection,
  type ShixiangOrganizationSelection,
} from './shixiangAxes.ts';

/** 事相八类形态；顺序即展柜筛选顺序。 */
export const SHIXIANG_FORMS = ['人物', '物品', '民俗', '仪式', '信仰', '组织', '生物', '地点'] as const;
export type ShixiangForm = typeof SHIXIANG_FORMS[number];

export type ShixiangCardInput = Pick<AlchemyCard, 'category'> & Partial<Pick<AlchemyCard, 'tags' | 'name' | 'effect'>>;

export interface ShixiangFormResonance {
  id: string;
  label: string;
  forms: ShixiangForm[];
  detail: string;
}

/** 八类因果卡的多向亲和基线（每行之和为 1.0，打破死板的单卡单类绑定）。 */
export const SHIXIANG_CARD_AFFINITIES: Record<AlchemyCard['category'], Partial<Record<ShixiangForm, number>>> = {
  人物: { 人物: 0.56, 组织: 0.20, 信仰: 0.14, 民俗: 0.10 },
  生物: { 生物: 0.62, 物品: 0.14, 民俗: 0.12, 信仰: 0.12 },
  物件: { 物品: 0.54, 仪式: 0.18, 民俗: 0.16, 生物: 0.12 },
  地点: { 地点: 0.48, 生物: 0.22, 组织: 0.16, 民俗: 0.14 },
  行动: { 仪式: 0.40, 民俗: 0.28, 生物: 0.16, 组织: 0.16 },
  关系: { 组织: 0.36, 信仰: 0.30, 民俗: 0.20, 人物: 0.14 },
  言语: { 组织: 0.34, 信仰: 0.30, 民俗: 0.24, 仪式: 0.12 },
  骨架: { 民俗: 0.28, 组织: 0.24, 信仰: 0.20, 仪式: 0.16, 物品: 0.12 },
};

type CardSignalKey = 'bio' | 'org' | 'ritual' | 'faith' | 'custom' | 'item';

const CARD_SIGNAL_RULES: ReadonlyArray<{
  key: CardSignalKey;
  pattern: RegExp;
  weights: Partial<Record<ShixiangForm, number>>;
}> = [
  { key: 'bio', pattern: /生物专名|物种通名|凶兽|魔物|栖息|迁徙|驯养|共生|天敌|畸变|遗骸|标本|毛皮|鳞羽|毒素|巢穴|狩猎/u, weights: { 生物: 0.26, 地点: 0.05 } },
  { key: 'org', pattern: /权贵|佣兵|学者|担保人|盟约|主仆|竞争|据点|边境|集市|行会|协会|商会|学派|骑士团|议会|税目|帮派/u, weights: { 组织: 0.24, 人物: 0.06 } },
  { key: 'ritual', pattern: /祭器|禁物|消耗品|誓言|咒|献祭|仪式|占卜|祭坛/u, weights: { 仪式: 0.22, 信仰: 0.08 } },
  { key: 'faith', pattern: /神职|圣地|信仰|祈祷|供奉|教义|教廷/u, weights: { 信仰: 0.24 } },
  { key: 'custom', pattern: /遗物|日常|民俗|避讳|节庆|谣言|称呼|赠予反噬|误认错付/u, weights: { 民俗: 0.22 } },
  { key: 'item', pattern: /工具|凭据|信物|赃物|武器|锻造|器物|魔导/u, weights: { 物品: 0.20 } },
];

function cardSignals(card: ShixiangCardInput): Set<CardSignalKey> {
  const haystack = [...(card.tags ?? []), card.name ?? '', card.effect ?? ''].join(' ').normalize('NFKC');
  const signals = new Set<CardSignalKey>();
  if (!haystack.trim()) return signals;
  for (const rule of CARD_SIGNAL_RULES) {
    if (rule.pattern.test(haystack)) signals.add(rule.key);
  }
  return signals;
}

function normalizeFormVector(raw: Partial<Record<ShixiangForm, number>>): Record<ShixiangForm, number> {
  const vector = {} as Record<ShixiangForm, number>;
  let sum = 0;
  for (const form of SHIXIANG_FORMS) {
    const val = Math.max(0, raw[form] ?? 0);
    vector[form] = val;
    sum += val;
  }
  if (sum <= 0) {
    const even = 1 / SHIXIANG_FORMS.length;
    for (const form of SHIXIANG_FORMS) vector[form] = even;
    return vector;
  }
  for (const form of SHIXIANG_FORMS) vector[form] = vector[form]! / sum;
  return vector;
}

/** 展示品质。唯一与六档混在同一张可见表里，不提供第二次抽取。 */
export const SHIXIANG_QUALITIES = ['common', 'fine', 'rare', 'epic', 'legend', 'myth'] as const;
export type ShixiangQuality = typeof SHIXIANG_QUALITIES[number];
export type ShixiangDisplayQuality = ShixiangQuality | 'unique';
export const SHIXIANG_QUALITY_LABELS: Record<ShixiangDisplayQuality, string> = {
  common: '普通', fine: '优良', rare: '稀有', epic: '史诗', legend: '传说', myth: '神话', unique: '唯一',
};

export const SHIXIANG_PRICE_TIERS = { low: 100, mid: 300, high: 900 } as const;
export type ShixiangPriceTier = keyof typeof SHIXIANG_PRICE_TIERS;

export const SHIXIANG_RECIPE_VERSION = 'shixiang-recipe-v2';
export const SHIXIANG_UNIQUE_RATE = 0.02;
export const SHIXIANG_DEITY_RATE = 0.05;
export const SHIXIANG_MAX_HAND_DEFAULT = 8;
export const SHIXIANG_MIN_HAND = 2;

/** 第一至第七层的基准品质；第七层不新增常规档。 */
const TIER_BASE: Record<number, ShixiangQuality> = {
  1: 'common', 2: 'fine', 3: 'rare', 4: 'epic', 5: 'legend', 6: 'myth', 7: 'myth',
};

/** [基准−2, 基准−1, 基准, 基准＋1, 基准＋2] */
const PRICE_OFFSETS: Record<ShixiangPriceTier, readonly number[]> = {
  low: [0.40, 0.40, 0.18, 0.02, 0],
  mid: [0.10, 0.35, 0.45, 0.10, 0],
  high: [0, 0.10, 0.55, 0.30, 0.05],
};

export interface ShixiangQuote {
  recipeVersion: string;
  priceTier: ShixiangPriceTier;
  price: number;
  lifeTier: number | null;
  formDistribution: Record<ShixiangForm, number>;
  resonances?: ShixiangFormResonance[];
  qualityDistribution: Record<ShixiangDisplayQuality, number>;
  uniqueRate: number;
}

export interface ShixiangDraw {
  form: ShixiangForm;
  quality: ShixiangDisplayQuality;
  /** 唯一命中时按命中区间位置映射出的普通六档强度；普通结果与 quality 相同。 */
  powerGrade: ShixiangQuality;
  characterTier?: number;
  custom?: ShixiangCustomSelection;
  faith?: ShixiangFaithSelection;
  organization?: ShixiangOrganizationSelection;
  nature?: ShixiangNatureSelection;
  chronology?: ShixiangChronology;
  randomForm: number;
  randomQuality: number;
}

type ShixiangEra = typeof ERA_SEQUENCE[number];

export interface ShixiangChronology {
  mainEra: ShixiangEra;
  eras: readonly ShixiangEra[];
  source: 'draw' | 'direction';
}

const LIFE_TIER_ALIAS_PATTERNS: ReadonlyArray<readonly [RegExp, number]> = [
  [/神祇|神明|神格/u, 7],
  [/神话|神話/u, 6],
  [/传说|伝説/u, 5],
  [/史诗|史詩/u, 4],
  [/精英|稀有/u, 3],
  [/中坚|中堅|优良|優良/u, 2],
  [/普通|凡人/u, 1],
];

export function normalizeLifeTier(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 1 && value <= 7 ? value : null;
  const text = String(value ?? '').normalize('NFKC').replace(/\s+/gu, '');
  if (!text) return null;
  const withoutFormer = text.replace(/[（(][^）()]*(?:原|曾|旧|舊|降)[^）()]*[）)]/gu, '') || text;
  const ordinal = withoutFormer.match(/(?:第|(?<![\d十]))([一二三四五六七1-7])(?:层级|階層|层|層|阶|階)/u)?.[1];
  if (ordinal) {
    return /^[1-7]$/u.test(ordinal) ? Number(ordinal) : '一二三四五六七'.indexOf(ordinal) + 1;
  }
  const bare = withoutFormer.match(/^([一二三四五六七1-7])$/u)?.[1];
  if (bare) {
    return /^[1-7]$/u.test(bare) ? Number(bare) : '一二三四五六七'.indexOf(bare) + 1;
  }
  const tierToken = withoutFormer.match(/(?:^|[^a-z\d])(?:tier|t)([1-7])(?!\d)/iu)?.[1];
  if (tierToken) return Number(tierToken);
  const lvMatch = withoutFormer.match(/(?:lv\.?|level)(\d+(?:\.\d+)?)|(?<!\d)(\d+(?:\.\d+)?)(?:级|級|等级|等級|レベル)/iu);
  if (lvMatch) {
    const lv = Number(lvMatch[1] ?? lvMatch[2]);
    if (Number.isFinite(lv) && lv >= 1 && lv <= 25) return Math.ceil(Math.round(lv) / 4);
  }
  for (const [pattern, tier] of LIFE_TIER_ALIAS_PATTERNS) {
    if (pattern.test(withoutFormer)) return tier;
  }
  return null;
}

interface SynergyRule extends ShixiangFormResonance {
  boost: Partial<Record<ShixiangForm, number>>;
  matches: (ctx: {
    has: (category: AlchemyCard['category']) => boolean;
    count: (category: AlchemyCard['category']) => number;
    signalCount: (key: CardSignalKey) => number;
  }) => boolean;
}

const SHIXIANG_SYNERGY_RULES: readonly SynergyRule[] = [
  {
    id: 'wild-ecology',
    label: '荒野生态共鸣',
    forms: ['生物', '地点'],
    detail: '生物与地貌或行动相合，更易凝出物种、魔物与栖息脉络',
    boost: { 生物: 0.28, 地点: 0.08 },
    matches: ({ has, count, signalCount }) =>
      count('生物') >= 2
      || (has('生物') && (has('地点') || has('行动') || has('物件')))
      || (has('地点') && signalCount('bio') >= 1),
  },
  {
    id: 'collective-pact',
    label: '结社盟约共鸣',
    forms: ['组织', '信仰'],
    detail: '人物、关系与言约互证，推动集体、行会或教派成形',
    boost: { 组织: 0.28, 信仰: 0.08 },
    matches: ({ has, signalCount }) =>
      (has('人物') && has('关系'))
      || (has('关系') && has('言语'))
      || (has('人物') && has('言语'))
      || signalCount('org') >= 2,
  },
  {
    id: 'sacred-ritual',
    label: '仪轨圣物共鸣',
    forms: ['仪式', '信仰'],
    detail: '做法、器物与言语交叠，强化成套仪程与信奉秩序',
    boost: { 仪式: 0.22, 信仰: 0.12 },
    matches: ({ has, signalCount }) =>
      (has('行动') && has('物件'))
      || (has('行动') && has('言语'))
      || (signalCount('ritual') >= 2),
  },
  {
    id: 'folk-custom',
    label: '风土流变共鸣',
    forms: ['民俗', '组织'],
    detail: '场域与因果骨架咬合，易长出持久流传的生活习惯',
    boost: { 民俗: 0.24, 组织: 0.08 },
    matches: ({ has }) =>
      (has('地点') && has('骨架'))
      || (has('行动') && has('骨架'))
      || (has('地点') && has('行动') && !has('生物')),
  },
  {
    id: 'craft-relic',
    label: '器物传世共鸣',
    forms: ['物品', '人物'],
    detail: '人物因果与实体物件同炉，偏向留下具体造物与旧痕',
    boost: { 物品: 0.22, 人物: 0.08 },
    matches: ({ has }) => (has('物件') && has('人物')) || (has('物件') && has('骨架')),
  },
  {
    id: 'fate-chronicle',
    label: '人世众相共鸣',
    forms: ['人物', '地点'],
    detail: '行动者、场域与羁绊汇合，聚焦个体经历与地方纠葛',
    boost: { 人物: 0.20, 地点: 0.12 },
    matches: ({ has }) => has('人物') && has('地点') && (has('关系') || has('骨架')),
  },
];

/** 三层调合分布：类别多向亲和 + 标签/语义修正 + 多卡组合共鸣；保留 16% 八类开放池，顺序无关。 */
export function analyzeFormSynthesis(cards: ReadonlyArray<ShixiangCardInput>): {
  distribution: Record<ShixiangForm, number>;
  resonances: ShixiangFormResonance[];
} {
  if (!cards.length) throw new Error('至少投入两张因果卡');
  const accum = Object.fromEntries(SHIXIANG_FORMS.map(form => [form, 0])) as Record<ShixiangForm, number>;
  const categoryCounts = new Map<AlchemyCard['category'], number>();
  const signalCounts = new Map<CardSignalKey, number>();

  for (const card of cards) {
    categoryCounts.set(card.category, (categoryCounts.get(card.category) ?? 0) + 1);
    const raw: Partial<Record<ShixiangForm, number>> = { ...SHIXIANG_CARD_AFFINITIES[card.category] };
    const signals = cardSignals(card);
    for (const signal of signals) {
      signalCounts.set(signal, (signalCounts.get(signal) ?? 0) + 1);
      const rule = CARD_SIGNAL_RULES.find(entry => entry.key === signal);
      if (!rule) continue;
      for (const [form, weight] of Object.entries(rule.weights) as Array<[ShixiangForm, number]>) {
        raw[form] = (raw[form] ?? 0) + weight;
      }
    }
    const perCard = normalizeFormVector(raw);
    for (const form of SHIXIANG_FORMS) {
      accum[form] += perCard[form] / cards.length;
    }
  }

  const has = (category: AlchemyCard['category']) => (categoryCounts.get(category) ?? 0) > 0;
  const count = (category: AlchemyCard['category']) => categoryCounts.get(category) ?? 0;
  const signalCount = (key: CardSignalKey) => signalCounts.get(key) ?? 0;
  const resonances: ShixiangFormResonance[] = [];
  for (const rule of SHIXIANG_SYNERGY_RULES) {
    if (!rule.matches({ has, count, signalCount })) continue;
    resonances.push({ id: rule.id, label: rule.label, forms: [...rule.forms], detail: rule.detail });
    for (const [form, boost] of Object.entries(rule.boost) as Array<[ShixiangForm, number]>) {
      accum[form] += boost;
    }
  }

  const combined = normalizeFormVector(accum);
  const distribution = {} as Record<ShixiangForm, number>;
  for (const form of SHIXIANG_FORMS) {
    distribution[form] = 0.84 * combined[form] + 0.16 / SHIXIANG_FORMS.length;
  }
  return { distribution, resonances };
}

export function buildFormDistribution(cards: ReadonlyArray<ShixiangCardInput>): Record<ShixiangForm, number> {
  return analyzeFormSynthesis(cards).distribution;
}

/** 把越界概率并到普通或神话，再按唯一率混入同一张表。 */
export function buildQualityDistribution(lifeTier: number, priceTier: ShixiangPriceTier): Record<ShixiangDisplayQuality, number> {
  const base = TIER_BASE[lifeTier];
  if (!base) throw new Error('生命层级必须为第一至第七层');
  const baseIndex = SHIXIANG_QUALITIES.indexOf(base);
  const normal: Record<ShixiangQuality, number> = { common: 0, fine: 0, rare: 0, epic: 0, legend: 0, myth: 0 };
  PRICE_OFFSETS[priceTier].forEach((weight, index) => {
    if (weight <= 0) return;
    const target = Math.max(0, Math.min(SHIXIANG_QUALITIES.length - 1, baseIndex + index - 2));
    normal[SHIXIANG_QUALITIES[target]!] += weight;
  });
  const uniqueRate = priceTier === 'high' && (lifeTier === 6 || lifeTier === 7) ? (lifeTier === 7 ? 0.01 : 0.005) : 0;
  const distribution = { ...normal, unique: uniqueRate } as Record<ShixiangDisplayQuality, number>;
  if (uniqueRate > 0) {
    for (const quality of SHIXIANG_QUALITIES) distribution[quality] = normal[quality] * (1 - uniqueRate);
    distribution.unique = uniqueRate;
  }
  const total = SHIXIANG_QUALITIES.reduce((sum, quality) => sum + distribution[quality], 0) + distribution.unique;
  if (Math.abs(total - 1) > 1e-9) throw new Error(`品质分布合计异常: ${total}`);
  return distribution;
}

export function buildFreeQualityDistribution(lifeTier: number | null): Record<ShixiangDisplayQuality, number> {
  const tilt = ((lifeTier ?? 4) - 4) / 3;
  const base = (1 - SHIXIANG_UNIQUE_RATE) / SHIXIANG_QUALITIES.length;
  const lowTierWeights = [0.18, 0.18, 0.17, 0.16, 0.15, 0.14];
  const entries = SHIXIANG_QUALITIES.map((grade, index) => {
    const edgeWeight = lowTierWeights[tilt > 0 ? lowTierWeights.length - 1 - index : index]!;
    return [grade, base + Math.abs(tilt) * (edgeWeight - base)];
  });
  return Object.fromEntries([...entries, ['unique', SHIXIANG_UNIQUE_RATE]]) as Record<ShixiangDisplayQuality, number>;
}

export function buildQuote(input: {
  cards: ReadonlyArray<ShixiangCardInput>;
  lifeTier: number | null;
  priceTier: ShixiangPriceTier;
  freeQuality?: boolean;
  minHand?: number;
  maxHand?: number;
}): ShixiangQuote {
  const min = input.minHand ?? SHIXIANG_MIN_HAND;
  const max = input.maxHand ?? SHIXIANG_MAX_HAND_DEFAULT;
  if (input.cards.length < min) throw new Error(`至少投入 ${min} 张因果卡`);
  if (input.cards.length > max) throw new Error(`最多投入 ${max} 张因果卡，请先移出多余卡`);
  const lifeTier = normalizeLifeTier(input.lifeTier);
  if (!lifeTier && !input.freeQuality) throw new Error('无法读取玩家生命层级，停在报价阶段');
  const qualityDistribution = input.freeQuality ? buildFreeQualityDistribution(lifeTier) : buildQualityDistribution(lifeTier!, input.priceTier);
  const { distribution: formDistribution, resonances } = analyzeFormSynthesis(input.cards);
  return {
    recipeVersion: input.freeQuality ? SHIXIANG_RECIPE_VERSION : 'shixiang-recipe-v1',
    priceTier: input.priceTier,
    price: input.freeQuality ? 0 : SHIXIANG_PRICE_TIERS[input.priceTier],
    lifeTier,
    formDistribution,
    ...(resonances.length ? { resonances } : {}),
    qualityDistribution,
    uniqueRate: qualityDistribution.unique,
  };
}

/** 用完整精度抽签；最后一项兜底浮点边界。random01 必须落在 [0,1)。 */
export function drawWeighted<T extends string>(distribution: Record<T, number>, random01: number): T {
  if (!Number.isFinite(random01) || random01 < 0 || random01 >= 1) throw new Error('随机数必须位于 [0,1)');
  let cumulative = 0;
  const entries = Object.entries(distribution) as Array<[T, number]>;
  for (const [key, weight] of entries) {
    cumulative += weight;
    if (random01 < cumulative - 1e-12) return key;
  }
  return entries[entries.length - 1]![0];
}

/** 唯一命中后，把唯一区间内的相对位置映射回普通六档分布，得到内部 powerGrade。 */
export function mapUniquePowerGrade(normal: Record<ShixiangQuality, number>, relative01: number): ShixiangQuality {
  const total = SHIXIANG_QUALITIES.reduce((sum, quality) => sum + normal[quality], 0);
  if (total <= 0) return 'common';
  let cumulative = 0;
  const normalized = Math.max(0, Math.min(0.999999999, relative01)) * total;
  for (const quality of SHIXIANG_QUALITIES) {
    cumulative += normal[quality];
    if (normalized < cumulative - 1e-12) return quality;
  }
  return 'myth';
}

export function deterministicShixiangRoll(input: { form: number; quality: number } | undefined, seedText: string, salt: number): number {
  // 同一炉重试沿用冻结的抽签，各用途用各自的盐值进行混合。
  const seed = input ? [input.form, input.quality].join('|') : seedText;
  let hash = 2166136261;
  for (const ch of seed) hash = Math.imul(hash ^ ch.codePointAt(0)!, 16777619);
  hash ^= salt;
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return ((hash ^ (hash >>> 16)) >>> 0) / 0x100000000;
}

export function drawShixiangChronology(
  random: { form: number; quality: number },
  currentWorldTime: string,
  creativeDirection?: string,
): ShixiangChronology | undefined {
  const present = eraIndex(parseWorldTime(currentWorldTime).era);
  if (present === null) return undefined;

  const eraPattern = new RegExp(`(?<!新)(?:${ERA_SEQUENCE.join('|')})`, 'gu');
  const explicit = [...(creativeDirection ?? '').normalize('NFKC').matchAll(eraPattern)]
    .map(match => eraIndex(match[0])!);
  if (explicit.length) {
    // 保留玩家原文和时地校验，出现未来纪元时不悄悄替玩家另选一个时代。
    if (explicit.some(index => index > present)) return undefined;
    return {
      mainEra: ERA_SEQUENCE[explicit[0]!]!,
      eras: ERA_SEQUENCE.slice(Math.min(...explicit), Math.max(...explicit) + 1),
      source: 'direction',
    };
  }

  const main = Math.floor(deterministicShixiangRoll(random, '', 397) * (present + 1));
  const spanRoll = deterministicShixiangRoll(random, '', 443);
  const width = Math.min(present + 1, spanRoll < 0.6 ? 1 : spanRoll < 0.9 ? 2 : 3);
  const earliest = Math.max(0, main - width + 1);
  const latest = Math.min(main, present - width + 1);
  const start = earliest + Math.floor(deterministicShixiangRoll(random, '', 487) * (latest - earliest + 1));
  return { mainEra: ERA_SEQUENCE[main]!, eras: ERA_SEQUENCE.slice(start, start + width), source: 'draw' };
}

export function drawShixiangCustom(random: { form: number; quality: number }): ShixiangCustomSelection {
  const cadenceRoll = deterministicShixiangRoll(random, '', 83);
  const contentRoll = deterministicShixiangRoll(random, '', 149);
  const targetRoll = deterministicShixiangRoll(random, '', 211);
  const contentAxis = SHIXIANG_CUSTOM_CONTENT_AXES[Math.floor(contentRoll * SHIXIANG_CUSTOM_CONTENT_AXES.length)]!;
  const targetAxis = SHIXIANG_CUSTOM_TARGET_AXES[Math.floor(targetRoll * SHIXIANG_CUSTOM_TARGET_AXES.length)]!;
  return {
    cadence: SHIXIANG_CUSTOM_CADENCES[Math.floor(cadenceRoll * SHIXIANG_CUSTOM_CADENCES.length)]!,
    category: extractCustomAxisLabel(contentAxis),
    target: extractCustomAxisLabel(targetAxis),
  };
}

export function drawShixiangFaith(random: { form: number; quality: number }): ShixiangFaithSelection {
  const objectRoll = deterministicShixiangRoll(random, '', 277);
  const audienceRoll = deterministicShixiangRoll(random, '', 347);
  return {
    object: extractCustomAxisLabel(SHIXIANG_FAITH_OBJECT_AXES[Math.floor(objectRoll * SHIXIANG_FAITH_OBJECT_AXES.length)]!),
    audience: extractCustomAxisLabel(SHIXIANG_FAITH_AUDIENCE_AXES[Math.floor(audienceRoll * SHIXIANG_FAITH_AUDIENCE_AXES.length)]!),
  };
}

export function drawShixiangOrganization(random: { form: number; quality: number }): ShixiangOrganizationSelection {
  const functionRoll = deterministicShixiangRoll(random, '', 557);
  const bondRoll = deterministicShixiangRoll(random, '', 613);
  return {
    function: extractCustomAxisLabel(SHIXIANG_ORGANIZATION_FUNCTION_AXES[Math.floor(functionRoll * SHIXIANG_ORGANIZATION_FUNCTION_AXES.length)]!),
    bond: extractCustomAxisLabel(SHIXIANG_ORGANIZATION_BOND_AXES[Math.floor(bondRoll * SHIXIANG_ORGANIZATION_BOND_AXES.length)]!),
  };
}

export function drawShixiangNature(form: ShixiangNatureForm, random: { form: number; quality: number }): ShixiangNatureSelection {
  const { kind, history } = SHIXIANG_NATURE_AXES[form];
  return {
    kind: kind[Math.floor(deterministicShixiangRoll(random, '', form === '生物' ? 659 : 773) * kind.length)]![0],
    history: history[Math.floor(deterministicShixiangRoll(random, '', form === '生物' ? 719 : 829) * history.length)]![0],
  };
}

export function drawShixiang(quote: ShixiangQuote, random: { form: number; quality: number }): ShixiangDraw {
  const form = drawWeighted(quote.formDistribution, random.form);
  const quality = drawWeighted(quote.qualityDistribution, random.quality);
  const draw = {
    form, quality, randomForm: random.form, randomQuality: random.quality,
    ...(form === '民俗' ? { custom: drawShixiangCustom(random) } : {}),
    ...(form === '信仰' ? { faith: drawShixiangFaith(random) } : {}),
    ...(form === '组织' ? { organization: drawShixiangOrganization(random) } : {}),
    ...(form === '生物' || form === '地点' ? { nature: drawShixiangNature(form, random) } : {}),
  };
  if (quality !== 'unique') {
    const characterTier = SHIXIANG_QUALITIES.indexOf(quality) + 1;
    return { ...draw, powerGrade: quality, ...(quote.recipeVersion === SHIXIANG_RECIPE_VERSION && form === '人物' ? { characterTier } : {}) };
  }
  const relative = (random.quality - (1 - quote.uniqueRate)) / quote.uniqueRate;
  if (quote.recipeVersion === SHIXIANG_RECIPE_VERSION) {
    const standardPortion = form === '人物' ? 1 - SHIXIANG_DEITY_RATE : 1;
    if (form === '人物' && relative >= standardPortion - 1e-12) {
      return { ...draw, powerGrade: 'myth', characterTier: 7 };
    }
    const index = Math.min(5, Math.max(0, Math.floor(relative * 6 / standardPortion)));
    return { ...draw, powerGrade: SHIXIANG_QUALITIES[index]!, ...(form === '人物' ? { characterTier: index + 1 } : {}) };
  }
  const normal = {} as Record<ShixiangQuality, number>;
  for (const item of SHIXIANG_QUALITIES) normal[item] = quote.qualityDistribution[item] / (1 - quote.uniqueRate);
  return { ...draw, powerGrade: mapUniquePowerGrade(normal, relative) };
}
