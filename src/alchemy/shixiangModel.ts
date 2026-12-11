import { z } from 'zod';
import { ERA_SEQUENCE, parseWorldTime } from '../retrieval/temporal.ts';
import { normalizeLifeTier, SHIXIANG_FORMS, SHIXIANG_QUALITIES, SHIXIANG_QUALITY_LABELS, type ShixiangForm, type ShixiangQuality, type ShixiangDisplayQuality } from './shixiangRecipe.ts';

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional();
const shortList = z.array(text(48)).max(8).optional();

export const SHIXIANG_STAGE_LABELS = {
  birth: '出生', origin: '起源', development: '发展', 'turning-point': '转折',
  late: '后期', death: '死亡', end: '终结', 'last-record': '最后确证', legacy: '后世',
} as const;

export const ShixiangAnnalSchema = z.object({
  id: text(64),
  period: text(160),
  title: text(160),
  change: text(600),
  stage: z.enum(Object.keys(SHIXIANG_STAGE_LABELS) as (keyof typeof SHIXIANG_STAGE_LABELS)[]).optional(),
  era: optionalText(64),
  start: optionalText(64),
  end: optionalText(64),
  place: optionalText(180),
  tenureId: optionalText(48).catch(undefined),
  people: z.array(text(120)).max(12).optional(),
  evidenceRefs: z.array(text(320)).max(12).optional(),
});

export const ShixiangHookSchema = z.object({
  title: text(100),
  clue: text(300),
  action: text(200),
  verifySteps: z.array(text(160)).max(4).optional(),
  interest: text(200),
  targetLabel: optionalText(80),
  entryId: optionalText(48),
  place: optionalText(120),
  era: optionalText(40),
  start: optionalText(40),
  end: optionalText(40),
});

export const ShixiangFusionSchema = z.object({
  cardId: text(256),
  contribution: text(300),
  target: text(160),
});

export const ShixiangClaimSchema = z.object({
  claim: text(400),
  sourceIds: z.array(text(256)).max(8),
});

export const ShixiangExtraSectionSchema = z.object({
  title: text(60),
  content: text(1200),
});

export const SHIXIANG_PERSON_ATTRIBUTES = [
  ['strength', '力量'], ['dexterity', '敏捷'], ['constitution', '体质'], ['intelligence', '智力'], ['spirit', '精神'],
] as const;

export const SHIXIANG_TIER_CHARS = ['一', '二', '三', '四', '五', '六', '七'] as const;

/** 对齐世界书启用《核心数值表》（uid=873574）的一至七层基础资源乘数。 */
export const SHIXIANG_TIER_RESOURCE_MULTIPLIERS: ReadonlyArray<{ readonly hp: number; readonly mpSp: number }> = [
  { hp: 1, mpSp: 1 },
  { hp: 2, mpSp: 2.5 },
  { hp: 4, mpSp: 6 },
  { hp: 10, mpSp: 15 },
  { hp: 20, mpSp: 35 },
  { hp: 40, mpSp: 80 },
  { hp: 100, mpSp: 160 },
];

/** 对齐世界书启用《角色辅助指导》（uid=412040）的 NPC 层级单项属性上限（8..20）。 */
export function shixiangPersonTierStatCap(tier: number): number {
  const clamped = Math.min(7, Math.max(1, Math.round(tier)));
  return 6 + clamped * 2;
}

const attributePoints = z.object({
  base: z.number().int().min(0).max(6),
  allocated: z.number().int().min(0).max(24),
});
const personStats = z.object({
  attributes: z.object({
    strength: attributePoints, dexterity: attributePoints, constitution: attributePoints,
    intelligence: attributePoints, spirit: attributePoints,
  }),
  resourceMultipliers: z.object({ hp: z.number().positive(), mpSp: z.number().positive() }).optional(),
});

export type ShixiangPersonStats = z.infer<typeof personStats>;

export function shixiangPersonNumbers(stats: ShixiangPersonStats, level: number) {
  const tierBonus = Math.ceil(level / 4) - 1;
  const attributes = SHIXIANG_PERSON_ATTRIBUTES.map(([key, label]) => {
    const { base, allocated } = stats.attributes[key];
    const total = base + tierBonus + allocated;
    return { key, label, total, formula: `${base} + ${tierBonus} + ${allocated} = ${total}` };
  });
  const byKey = Object.fromEntries(attributes.map(({ key, total }) => [key, total])) as Record<typeof attributes[number]['key'], number>;
  const multipliers = stats.resourceMultipliers;
  const resources = multipliers ? {
    HP: byKey.constitution * 100 * multipliers.hp + attributes.reduce((sum, attribute) => sum + attribute.total, 0),
    MP: (byKey.intelligence + byKey.spirit) * 50 * multipliers.mpSp,
    SP: (byKey.strength + byKey.dexterity) * 50 * multipliers.mpSp,
  } : undefined;
  return { attributes, resources };
}

const personProfile = z.object({
  species: optionalText(48),
  gender: optionalText(32),
  ageAtAnchor: z.union([z.string().trim().max(80), z.number().int().nonnegative()]).nullish()
    .transform(value => value == null ? undefined : String(value)),
  lifeTier: optionalText(32),
  level: z.number().int().min(1).max(25).optional(),
  occupation: optionalText(80),
  stature: optionalText(64),
  appearance: optionalText(260),
  clothing: optionalText(220),
  likes: optionalText(120),
  manner: optionalText(180),
  stats: personStats.optional(),
});
export type ShixiangPersonProfile = z.infer<typeof personProfile>;
export const SHIXIANG_ASCENSION_LABELS = {
  element: '要素', authority: '权能', law: '法则', divinity: '神位', domain: '神国',
} as const;
const ascensionFields = {
  name: text(80),
  limit: text(320),
  entryId: text(48),
};
const personAscension = z.discriminatedUnion('kind', [
  z.object({ ...ascensionFields, kind: z.literal('element'), effect: text(480) }),
  z.object({ ...ascensionFields, kind: z.literal('authority'), effect: text(480) }),
  z.object({
    ...ascensionFields, kind: z.literal('law'),
    passiveName: text(80), passiveEffect: text(480), activeName: text(80), activeEffect: text(480),
    description: text(360),
  }),
  z.object({ ...ascensionFields, kind: z.literal('divinity'), effect: text(480) }),
  z.object({ ...ascensionFields, kind: z.literal('domain'), description: text(360) }),
]);
const personGearEntry = z.object({
  name: text(80),
  quality: z.enum([...SHIXIANG_QUALITIES, 'unique'] as const),
  kind: optionalText(48),
  cost: optionalText(100),
  tags: z.array(text(64)).max(10).optional(),
  effects: z.array(text(320)).max(6).optional(),
  effect: text(600),
  lore: optionalText(500),
  detail: optionalText(320),
});
export type ShixiangPersonAscension = z.infer<typeof personAscension>;
export function shixiangAscensionKinds(tier: number): readonly ShixiangPersonAscension['kind'][] {
  if (tier === 4) return ['element'];
  if (tier === 5) return ['authority'];
  if (tier === 6) return ['law'];
  if (tier === 7) return ['law', 'divinity', 'domain'];
  return [];
}
export type ShixiangPersonGearEntry = z.infer<typeof personGearEntry>;
const person = z.object({
  identity: text(480),
  encounter: text(720),
  anchorId: optionalText(64),
  disposition: optionalText(320),
  background: optionalText(600),
  profile: personProfile.optional(),
  characterInfo: optionalText(6000),
  relationships: z.array(text(360)).max(16).optional(),
  abilities: z.array(z.union([text(360), personGearEntry])).max(16).optional(),
  gear: z.array(z.union([text(360), personGearEntry])).max(16).optional(),
  ascension: z.array(personAscension).max(16).optional(),
  uniqueReason: optionalText(360),
  whereabouts: optionalText(800),
});
const itemSpecs = z.object({
  category: optionalText(80),
  statLine: optionalText(120),
  effectiveRange: optionalText(80),
  cost: optionalText(120),
  valuation: optionalText(160),
  certification: optionalText(160),
  material: optionalText(200),
  currentState: optionalText(160),
});
export type ShixiangItemSpecs = z.infer<typeof itemSpecs>;

const item = z.object({
  identity: optionalText(420),
  encounter: optionalText(640),
  formFactor: text(480),
  use: text(480),
  specs: itemSpecs.optional(),
  tags: z.array(text(96)).max(16).optional(),
  effects: z.array(z.object({ name: text(120), trigger: text(300), effect: text(720), limit: optionalText(480) })).max(12).optional(),
  lore: optionalText(900),
  craft: optionalText(1200),
  versions: z.array(z.object({ name: text(120), detail: text(720) })).max(12).optional(),
  custodians: z.array(text(360)).max(16).optional(),
  distribution: optionalText(720),
  appraisal: optionalText(720),
  wearOrStorage: optionalText(720),
  taboo: optionalText(600),
  itemInfo: optionalText(4000),
  uniqueReason: optionalText(360),
});
export const SHIXIANG_CUSTOM_STATUSES = ['仍在实行', '停行', '已失传', '已结束', '待考'] as const;
const customGathering = z.object({
  attendance: z.union([text(72), z.number().int().positive().transform(String)]).optional().catch(undefined),
  location: text(160).optional().catch(undefined),
  duration: text(72).optional().catch(undefined),
});
const customBenefitFields = {
  name: text(80),
  recipients: text(180),
  trigger: text(200),
  effect: text(360),
  limit: text(200).optional().catch(undefined),
};
const customGroupBenefit = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('status'), ...customBenefitFields,
    duration: text(80),
    stacks: z.coerce.number().int().positive().optional().catch(undefined),
  }),
  z.object({ kind: z.literal('situational'), ...customBenefitFields }),
]);
export type ShixiangCustomDossier = z.infer<typeof custom>;

const custom = z.object({
  practice: text(800),
  participants: text(300),
  occasion: text(300),
  placeScope: text(300),
  circulationStatus: z.enum(SHIXIANG_CUSTOM_STATUSES).optional().catch(undefined),
  gathering: customGathering.optional().catch(undefined),
  groupBenefit: customGroupBenefit.optional().catch(undefined),
  impactScale: z.array(text(64)).max(6).optional(),
  groupShaping: z.array(text(64)).max(6).optional(),
  userOpportunities: z.array(text(80)).max(6).optional(),
  variants: z.array(text(300)).max(8).optional(),
  exceptions: z.array(text(300)).max(8).optional(),
  currentPractice: optionalText(500),
  uniqueReason: optionalText(240),
});
const ritualSpecs = z.object({
  tier: optionalText(80).catch(undefined),
  range: optionalText(100).catch(undefined),
  duration: optionalText(100).catch(undefined),
  complexity: optionalText(80).catch(undefined),
  coreAttr: optionalText(80).catch(undefined),
  resourceCost: optionalText(200).catch(undefined),
  baseDC: optionalText(160).catch(undefined),
  prepTime: optionalText(100).catch(undefined),
  reductions: z.array(text(120)).max(8).optional().catch(undefined),
});
export type ShixiangRitualSpecs = z.infer<typeof ritualSpecs>;

const ritualSupply = z.union([text(120), z.object({
  name: text(120),
  quantity: optionalText(64).catch(undefined),
  quality: z.preprocess(value => {
    if (typeof value !== 'string') return value;
    const label = value.trim().toLowerCase();
    return QUALITY_REVERSE_MAP.get(label) ?? label;
  }, z.enum([...SHIXIANG_QUALITIES, 'unique'] as const).optional().catch(undefined)),
  valuation: optionalText(100).catch(undefined),
})]);

const ritual = z.object({
  purpose: text(300),
  requirements: optionalText(400),
  specs: ritualSpecs.optional().catch(undefined),
  tools: z.array(ritualSupply).max(12).optional().default([]),
  consumed: z.array(ritualSupply).max(12).optional().default([]),
  steps: z.array(z.object({ title: text(80), actor: optionalText(80), action: text(480), condition: optionalText(320) })).min(1).max(12),
  result: text(400),
  failure: optionalText(400),
  interruption: optionalText(400),
  witnessRules: optionalText(400),
  uniqueReason: optionalText(240),
});
const faithObjectProfile = z.object({
  name: text(160),
  category: optionalText(80).catch(undefined),
  facts: z.array(z.object({ label: text(48), value: text(240) }).optional().catch(undefined))
    .transform(items => items.filter(item => item !== undefined).slice(0, 3)).optional().catch(undefined),
});
const faith = z.object({
  objectProfile: faithObjectProfile.optional().catch(undefined),
  objectOfFaith: optionalText(300),
  centralBelief: z.union([text(500), z.array(text(240)).min(1).max(6)]),
  congregation: z.object({
    audience: optionalText(150).catch(undefined),
    scale: optionalText(150).catch(undefined),
    distribution: optionalText(220).catch(undefined),
  }).optional().catch(undefined),
  holySite: z.object({
    location: text(240),
    significance: optionalText(240).catch(undefined),
  }).optional().catch(undefined),
  practice: optionalText(500),
  authority: optionalText(400),
  branches: z.array(text(300)).max(8).optional(),
  disputes: z.array(text(300)).max(8).optional(),
  dailyLife: optionalText(500),
  spread: optionalText(400),
  uniqueReason: optionalText(240),
});
export type ShixiangFaithDossier = z.infer<typeof faith>;
const organizationCount = z.union([z.number(), z.string().trim().regex(/^\d+$/u).transform(Number)])
  .pipe(z.number().int().nonnegative()).optional().catch(undefined);
const organizationSize = z.union([optionalText(100), z.number().int().nonnegative().transform(size => `${size} 人`)]).catch(undefined);

const organization = z.object({
  scale: text(120),
  purpose: text(360),
  structure: text(480),
  membership: z.object({
    composition: optionalText(180).catch(undefined),
    foundingSize: organizationSize,
    latestSize: organizationSize,
    peakSize: organizationSize,
  }).optional().catch(undefined),
  activityMode: optionalText(90).catch(undefined),
  operatingArea: optionalText(240).catch(undefined),
  affiliation: optionalText(180).catch(undefined),
  leadership: z.object({
    governance: optionalText(150).catch(undefined),
    founder: optionalText(150).catch(undefined),
    currentLeader: optionalText(150).catch(undefined),
    lastLeader: optionalText(150).catch(undefined),
    termCount: organizationCount,
    successionCount: organizationCount,
    generationCount: organizationCount,
  }).optional().catch(undefined),
  headquarters: optionalText(240),
  admission: optionalText(300),
  resources: z.array(text(240)).max(8).optional(),
  codes: z.array(text(200)).max(8).optional(),
  factions: z.array(text(300)).max(8).optional(),
  relations: z.array(text(240)).max(8).optional().catch(undefined),
  currentStatus: optionalText(360),
  uniqueReason: optionalText(240),
});
export type ShixiangOrganizationDossier = z.infer<typeof organization>;
const creature = z.object({
  template: z.enum(['population', 'flora', 'unusual', 'species', 'individual']).optional().catch(undefined),
  taxonomy: optionalText(120).catch(undefined),
  activity: optionalText(120).catch(undefined),
  ecology: optionalText(260).catch(undefined),
  survival: optionalText(260).catch(undefined),
  status: optionalText(120).catch(undefined),
  ageOrLifespan: optionalText(120).catch(undefined),
  recognition: text(400),
  habitats: z.array(text(120)).max(10).optional().default([]),
  behavior: optionalText(500),
  population: optionalText(300),
  appearance: optionalText(500),
  lifecycle: optionalText(500),
  signs: z.array(text(200)).max(8).optional(),
  hazards: z.array(text(200)).max(8).optional(),
  materialUses: z.array(text(200)).max(8).optional(),
  lifeTier: optionalText(80),
  uniqueReason: optionalText(240),
});
export type ShixiangCreatureDossier = z.infer<typeof creature>;

const placeTenure = z.object({
  id: text(48),
  holder: text(120),
  role: optionalText(100).catch(undefined),
  start: optionalText(64).catch(undefined),
  end: optionalText(64).catch(undefined),
  period: optionalText(160).catch(undefined),
  note: optionalText(160).catch(undefined),
});
export type ShixiangPlaceTenure = z.infer<typeof placeTenure>;

const place = z.object({
  template: z.enum(['venue', 'route', 'settlement', 'domain', 'landscape', 'ruin']).optional().catch(undefined),
  status: optionalText(120).catch(undefined),
  size: optionalText(160).catch(undefined),
  leadership: optionalText(180).catch(undefined),
  jurisdiction: optionalText(180).catch(undefined),
  landmarks: z.array(z.object({ name: text(90), detail: text(200) })).max(8).optional().catch(undefined),
  tenures: z.array(placeTenure).max(24).optional().catch(undefined),
  geography: text(500),
  access: optionalText(400),
  definingFeature: text(400),
  districts: z.array(text(200)).max(12).optional(),
  transport: optionalText(400),
  trades: z.array(text(200)).max(12).optional(),
  polity: optionalText(400),
  territory: optionalText(400),
  population: optionalText(200),
  finance: optionalText(300),
  diplomacy: optionalText(400),
  borders: optionalText(400),
  previousUse: optionalText(400),
  remains: z.array(text(200)).max(10).optional(),
  entryConditions: optionalText(300),
  dangers: z.array(text(200)).max(8).optional(),
  uniqueReason: optionalText(240),
});
export type ShixiangPlaceDossier = z.infer<typeof place>;

const dossierByForm: Record<ShixiangForm, z.ZodTypeAny> = {
  人物: person, 物品: item, 民俗: custom, 仪式: ritual, 信仰: faith, 组织: organization, 生物: creature, 地点: place,
};

const common = {
  title: text(140),
  subtypes: z.array(text(64)).min(1).max(12),
  intro: text(360),
  history: text(6000),
  annals: z.array(ShixiangAnnalSchema).max(12),
  hook: ShixiangHookSchema,
  fusion: z.array(ShixiangFusionSchema).min(1).max(32),
  worldClaims: z.array(ShixiangClaimSchema).max(24),
  // 可同时保存原稿的疑点和出处未核实的论断（每条论断至多 400 字，另附说明）。
  uncertainties: z.array(text(640)),
  extraSections: z.array(ShixiangExtraSectionSchema).max(8).optional(),
};

export type ShixiangDocument = Record<string, unknown> & {
  title: string; subtypes: string[]; intro: string; history: string;
  annals: z.infer<typeof ShixiangAnnalSchema>[]; hook: z.infer<typeof ShixiangHookSchema>;
  fusion: z.infer<typeof ShixiangFusionSchema>[]; worldClaims: z.infer<typeof ShixiangClaimSchema>[];
  uncertainties: string[]; dossier: Record<string, unknown>;
};

const STAGE_ALIASES: Record<string, keyof typeof SHIXIANG_STAGE_LABELS> = {
  birth: 'birth', 出生: 'birth', 诞生: 'birth', 降生: 'birth', 誕生: 'birth',
  origin: 'origin', 起源: 'origin', 初始: 'origin', 开端: 'origin', 发端: 'origin', 開端: 'origin', 発端: 'origin',
  development: 'development', 成长: 'development', 发展: 'development', 早期: 'development', 早年: 'development', 青年: 'development', 学艺: 'development', 壮年: 'development', 演变: 'development', 成長: 'development', 発展: 'development', 展開: 'development', 変遷: 'development',
  'turning-point': 'turning-point', turning_point: 'turning-point', 'turning point': 'turning-point', turningpoint: 'turning-point', 转折: 'turning-point', 关键转折: 'turning-point', 転機: 'turning-point', 転換点: 'turning-point',
  late: 'late', 后期: 'late', 晚年: 'late', 衰退: 'late', 晚景: 'late', 後期: 'late', 晩年: 'late',
  death: 'death', 死亡: 'death', 去世: 'death', 逝世: 'death', 陨落: 'death', 身故: 'death', 卒: 'death', 死去: 'death', 没: 'death', 隕落: 'death',
  end: 'end', 终结: 'end', 毁灭: 'end', 消亡: 'end', 失传: 'end', 停产: 'end', 废止: 'end', 終結: 'end', 終焉: 'end', 滅亡: 'end', 消滅: 'end', 失伝: 'end', 廃止: 'end',
  'last-record': 'last-record', last_record: 'last-record', 'last record': 'last-record', lastrecord: 'last-record',
  在世: 'last-record', 至今: 'last-record', 现世: 'last-record', 目前: 'last-record', 当代: 'last-record', 最新确证: 'last-record', 最后确证: 'last-record', 当前状态: 'last-record',
  存命: 'last-record', 現在: 'last-record', 現行: 'last-record', 最新確認: 'last-record', 最後確認: 'last-record', 現存: 'last-record',
  active: 'last-record', alive: 'last-record', living: 'last-record', present: 'last-record', current: 'last-record',
  legacy: 'legacy', 后世: 'legacy', 传承: 'legacy', 流传: 'legacy', 影响: 'legacy', 余波: 'legacy', 後世: 'legacy', 伝承: 'legacy', 流布: 'legacy', 影響: 'legacy',
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? { ...(value as Record<string, unknown>) } : null;
}

function cleanStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.map(item => {
    if (typeof item === 'string') return item.trim();
    const rec = asRecord(item);
    if (!rec) return '';
    for (const key of ['sourceId', 'id', 'name', 'title', 'label', 'text', 'value']) {
      if (typeof rec[key] === 'string' && rec[key].trim()) return rec[key].trim();
    }
    return '';
  }).filter(Boolean);
}

function normalizePlacePath(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const cleaned = value.normalize('NFKC').trim().replace(/\s*(?:[·•>＞/]+|-)\s*/gu, '-').replace(/^-+|-+$/gu, '');
  return cleaned || undefined;
}

function normalizeTimeWithEra(raw: unknown, era: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const trimmed = raw.normalize('NFKC').trim()
    .replace(/^(?:大约|约莫|约)\s*/u, '')
    .replace(/(纪元)\s+(?=\d)/u, '$1')
    .replace(/(\d)\s+(?=[年月日])/gu, '$1');
  if (!trimmed) return undefined;
  if (/纪元/u.test(trimmed)) return trimmed;
  if (typeof era === 'string' && era.trim()) {
    const cleanEra = era.normalize('NFKC').trim();
    const withEraWord = /纪元$/u.test(cleanEra) ? cleanEra : `${cleanEra}纪元`;
    const withYear = /^\d+$/u.test(trimmed) ? `${trimmed}年` : trimmed;
    return `${withEraWord}${withYear}`;
  }
  return trimmed;
}

const annalYear = new RegExp(`(${ERA_SEQUENCE.join('|')})\\s*(前)?\\s*(元|\\d{1,6})\\s*年`, 'gu');

export function extractShixiangYearLabels(value: string): string[] {
  return [...value.normalize('NFKC').matchAll(annalYear)].flatMap(([, era, before, year]) => {
    const number = year === '元' ? 1 : Number(year);
    return number > 0 ? [`${era}${before ?? ''}${number}年`] : [];
  });
}

export function normalizeShixiangAnnalStart(raw: unknown, era: unknown): string | undefined {
  const value = normalizeTimeWithEra(typeof raw === 'number' && Number.isSafeInteger(raw) && raw > 0 ? String(raw) : raw, era);
  if (typeof value !== 'string') return undefined;
  const candidate = value.replace(/^(.*?纪元)\s*元年/u, (_, name: string) => name + '1年')
    .replace(/^(.*?纪元)\s*(前)?\s*(\d+)\s*年/u, '$1$2$3年');
  const { era: foundEra, year } = parseWorldTime(candidate);
  if (!foundEra?.endsWith('纪元') || !year || !candidate.startsWith(foundEra)) return undefined;
  return candidate.match(/^(.*?纪元)(前)?(\d+)年(?:[\s-]*\d{1,2}月(?:[\s-]*\d{1,2}日(?:[\s-]*(?:星期[一二三四五六日天][\s-]+)?\d{1,2}:\d{1,2})?)?)?/u)?.[0];
}

const QUALITY_REVERSE_MAP = new Map<string, string>([
  ...(Object.entries(SHIXIANG_QUALITY_LABELS) as Array<[string, string]>).map(([k, v]) => [v, k] as [string, string]),
  ['常见', 'common'], ['普通级', 'common'], ['凡品', 'common'],
  ['优良级', 'fine'], ['精良', 'fine'], ['uncommon', 'fine'],
  ['稀有级', 'rare'],
  ['史诗级', 'epic'],
  ['传说级', 'legend'], ['传世', 'legend'], ['legendary', 'legend'],
  ['神话级', 'myth'], ['mythic', 'myth'],
  ['唯一级', 'unique'],
]);

function coerceGearTags(raw: unknown): string[] | undefined {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[,，、|｜/\n]+/u)
      : [];
  const cleaned = list
    .map(item => String(item ?? '').trim().replace(/^\[|\]$/gu, '').trim())
    .filter(Boolean);
  return cleaned.length ? cleaned.slice(0, 10) : undefined;
}

function coerceGearEffects(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) {
    if (typeof raw === 'string' && raw.trim()) {
      const split = raw.split(/\r?\n/u).map(s => s.trim()).filter(Boolean);
      return split.length ? split.slice(0, 6) : undefined;
    }
    return undefined;
  }
  const cleaned = raw.map(item => {
    if (typeof item === 'string') return item.trim();
    const obj = asRecord(item);
    if (!obj) return '';
    const title = typeof obj.name === 'string' ? obj.name.trim() : '';
    const body = typeof obj.effect === 'string' ? obj.effect.trim()
      : typeof obj.value === 'string' ? obj.value.trim()
      : typeof obj.content === 'string' ? obj.content.trim()
      : typeof obj.description === 'string' ? obj.description.trim()
      : '';
    if (title && body) return `${title}: ${body}`;
    return title || body;
  }).filter(Boolean);
  return cleaned.length ? cleaned.slice(0, 6) : undefined;
}

function normalizeGearOrAbilityItem(entry: unknown): unknown {
  if (typeof entry === 'string') {
    const trimmed = entry.trim();
    if (!trimmed) return entry;
    const match = trimmed.match(/^(.+?)(?:[（(]\s*(普通|常见|优良|精良|稀有|史诗|传说|神话|唯一)\s*[）)])?\s*[:：]\s*(.+)$/u);
    if (match) {
      return {
        name: match[1]!.trim(),
        quality: QUALITY_REVERSE_MAP.get(match[2] ?? '') ?? 'common',
        effect: match[3]!.trim(),
      };
    }
    const bareMatch = trimmed.match(/^(.+?)[（(]\s*(普通|常见|优良|精良|稀有|史诗|传说|神话|唯一)\s*[）)]$/u);
    if (bareMatch) {
      return {
        name: bareMatch[1]!.trim(),
        quality: QUALITY_REVERSE_MAP.get(bareMatch[2] ?? '') ?? 'common',
        effect: trimmed,
      };
    }
    return { name: trimmed.slice(0, 60), quality: 'common', effect: trimmed };
  }
  const rec = asRecord(entry);
  if (!rec) return entry;
  dropEmptyOptionals(rec, ['kind', 'cost', 'lore', 'detail', 'limit']);
  if (rec.kind === undefined && typeof rec.type === 'string' && rec.type.trim()) {
    rec.kind = rec.type.trim();
  }
  delete rec.type;
  if (rec.cost === undefined && rec.consume !== undefined && String(rec.consume).trim()) {
    rec.cost = String(rec.consume).trim();
  }
  delete rec.consume;
  const coercedTags = coerceGearTags(rec.tags);
  if (coercedTags) rec.tags = coercedTags;
  else delete rec.tags;
  const coercedEffects = coerceGearEffects(rec.effects);
  if (coercedEffects) rec.effects = coercedEffects;
  else delete rec.effects;
  if (typeof rec.effect === 'string' && !rec.effect.trim()) delete rec.effect;
  if (rec.effect === undefined && coercedEffects) {
    rec.effect = coercedEffects.join('\n').slice(0, 600);
  }
  if (rec.lore === undefined && typeof rec.narrative === 'string' && rec.narrative.trim()) {
    rec.lore = rec.narrative.trim();
  }
  delete rec.narrative;
  if (rec.effect === undefined) {
    for (const alias of ['description', 'desc', 'summary']) {
      if (typeof rec[alias] === 'string' && rec[alias].trim()) {
        rec.effect = rec[alias].trim();
        break;
      }
    }
  } else if (rec.lore === undefined && typeof rec.description === 'string' && rec.description.trim()) {
    rec.lore = rec.description.trim();
  }
  if (typeof rec.quality === 'string') {
    const trimmed = rec.quality.trim();
    const q = trimmed.toLowerCase();
    rec.quality = QUALITY_REVERSE_MAP.get(trimmed) ?? QUALITY_REVERSE_MAP.get(q) ?? q;
  } else if (rec.quality === undefined && typeof rec.name === 'string') {
    rec.quality = 'common';
  }
  return rec;
}

function normalizeLifeTierValue(raw: unknown, level: unknown): unknown {
  const derived = typeof level === 'number' && Number.isFinite(level) && level >= 1 && level <= 25
    ? `第${SHIXIANG_TIER_CHARS[Math.ceil(level / 4) - 1]}层级`
    : undefined;
  if (typeof raw === 'number' || typeof raw === 'string') {
    const tier = normalizeLifeTier(raw);
    if (tier !== null) return `第${SHIXIANG_TIER_CHARS[tier - 1]}层级`;
    if (typeof raw === 'string') {
      const compact = raw.normalize('NFKC').replace(/\s+/gu, '');
      if (compact) return derived ?? compact;
    }
  }
  if ((raw === undefined || typeof raw === 'number' || (typeof raw === 'string' && !raw.trim())) && derived) {
    return derived;
  }
  return raw;
}

function parseShixiangLevel(raw: unknown): unknown {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1) {
    return Math.min(25, Math.round(raw));
  }
  if (typeof raw === 'string') {
    const compact = raw.normalize('NFKC').trim();
    const match = compact.match(/^(?:lv\.?|level|第)?\s*(\d+(?:\.\d+)?)\s*(?:级|級|等级|等級|レベル)?$/iu);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed >= 1) return Math.min(25, Math.round(parsed));
    }
  }
  return raw;
}

function parseCoercedInt(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.round(raw);
  if (typeof raw === 'string') {
    const trimmed = raw.normalize('NFKC').trim();
    if (/^[+-]?\d+(?:\.\d+)?$/u.test(trimmed)) return Math.round(Number(trimmed));
  }
  return undefined;
}

function parsePositiveNumber(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.normalize('NFKC').trim();
    if (/^\d+(?:\.\d+)?$/u.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return undefined;
}

function dropEmptyOptionals(record: Record<string, unknown>, keys: readonly string[]): void {
  for (const key of keys) {
    const val = record[key];
    if (val === null || val === undefined || (typeof val === 'string' && !val.trim())) {
      delete record[key];
    }
  }
}

const CUSTOM_PLACEHOLDER_RE = /^(?:无|暂无|无消耗|无聚集|没有|不适用|不涉及|视情况而定|待定|none|n\/a|-+|—+)$/iu;

const CUSTOM_STATUS_ALIASES = new Map<string, (typeof SHIXIANG_CUSTOM_STATUSES)[number]>([
  ['仍在实行', '仍在实行'], ['仍在流传', '仍在实行'], ['还在实行', '仍在实行'], ['继续实行', '仍在实行'], ['沿用至今', '仍在实行'], ['仍在沿用', '仍在实行'], ['现行', '仍在实行'], ['仍在沿袭', '仍在实行'],
  ['停行', '停行'], ['已停止', '停行'], ['停止实行', '停行'], ['停办', '停行'], ['已废止', '停行'], ['废止', '停行'], ['废除', '停行'], ['暂停', '停行'],
  ['已失传', '已失传'], ['失传', '已失传'], ['已断绝', '已失传'], ['断绝', '已失传'], ['散佚', '已失传'],
  ['已结束', '已结束'], ['结束', '已结束'], ['已完结', '已结束'], ['终止', '已结束'], ['已终止', '已结束'],
  ['待考', '待考'], ['未知', '待考'], ['存疑', '待考'], ['不确定', '待考'],
]);

function normalizeCustomDossier(dossier: Record<string, unknown>): void {
  if (typeof dossier.circulationStatus === 'string') {
    const key = dossier.circulationStatus.normalize('NFKC').trim();
    const mapped = CUSTOM_STATUS_ALIASES.get(key);
    if (mapped) dossier.circulationStatus = mapped;
  }
  const gathering = asRecord(dossier.gathering);
  if (gathering) {
    for (const key of ['attendance', 'location', 'duration'] as const) {
      const value = gathering[key];
      if (value === null || value === undefined) {
        delete gathering[key];
        continue;
      }
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed || CUSTOM_PLACEHOLDER_RE.test(trimmed)) delete gathering[key];
        else gathering[key] = trimmed;
      }
    }
    if (Object.keys(gathering).length) dossier.gathering = gathering;
    else delete dossier.gathering;
  } else if (dossier.gathering === null) {
    delete dossier.gathering;
  }
  const benefit = asRecord(dossier.groupBenefit);
  if (benefit) {
    const name = typeof benefit.name === 'string' ? benefit.name.trim() : '';
    const effect = typeof benefit.effect === 'string' ? benefit.effect.trim() : '';
    const recipients = typeof benefit.recipients === 'string' ? benefit.recipients.trim() : '';
    if (!name || !effect || !recipients
      || CUSTOM_PLACEHOLDER_RE.test(name) || CUSTOM_PLACEHOLDER_RE.test(effect) || CUSTOM_PLACEHOLDER_RE.test(recipients)) {
      delete dossier.groupBenefit;
    } else {
      if (typeof benefit.limit === 'string' && (!benefit.limit.trim() || CUSTOM_PLACEHOLDER_RE.test(benefit.limit.trim()))) {
        delete benefit.limit;
      }
      dossier.groupBenefit = benefit;
    }
  } else if (dossier.groupBenefit === null) {
    delete dossier.groupBenefit;
  }
  const cleanCustomPill = (item: unknown): string => {
    if (typeof item !== 'string') return '';
    return item
      .trim()
      .replace(/^(?:\d+[.、)）]|[①②③④⑤⑥]|[-•·]+|【[^】]{1,12}】|\[[^\]]{1,12}\]|(?:影响范围|群体塑造|旅者契机|地域|范围|人群|外延|习惯|默契|避忌|生计|入口|契机)\s*[:：])\s*/gu, '')
      .replace(/[。；;，,、!！?？:：]+$/gu, '')
      .trim();
  };
  for (const field of ['impactScale', 'groupShaping', 'userOpportunities'] as const) {
    const raw = dossier[field];
    if (raw === null || raw === undefined) {
      delete dossier[field];
      continue;
    }
    const entries = typeof raw === 'string'
      ? raw.split(/[、,，;；/|]+/u)
      : Array.isArray(raw) ? raw : [];
    const seen = new Set<string>();
    const cleaned: string[] = [];
    for (const item of entries) {
      const value = cleanCustomPill(item);
      if (!value || CUSTOM_PLACEHOLDER_RE.test(value) || seen.has(value)) continue;
      seen.add(value);
      cleaned.push(value);
      if (cleaned.length >= 4) break;
    }
    if (cleaned.length) dossier[field] = cleaned;
    else delete dossier[field];
  }
}

function normalizeStageValue(raw: unknown, form: ShixiangForm, index: number): unknown {
  if (typeof raw !== 'string') return raw;
  const key = raw.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ');
  if (!key) return undefined;
  const mapped = STAGE_ALIASES[key];
  if (!mapped) return raw.trim();
  if (form === '人物') {
    if (mapped === 'origin' && index === 0) return 'birth';
    if (mapped === 'end') return 'death';
  } else if (mapped === 'birth' && index === 0) {
    return 'origin';
  }
  return mapped;
}

/** 对模型吐出的常见词形变体、地点分隔、年代前缀与空白占位作无损归一化，不改写或杜撰史实。 */
export function normalizeShixiangModelOutput(value: unknown, form: ShixiangForm): unknown {
  const root = asRecord(value);
  if (!root) return value;

  if (typeof root.subtypes === 'string') {
    root.subtypes = root.subtypes.split(/[、,，/·|]/u).map(part => part.trim()).filter(Boolean).slice(0, 8);
  } else if (Array.isArray(root.subtypes)) {
    root.subtypes = (cleanStringArray(root.subtypes) ?? []).slice(0, 8);
  }

  root.uncertainties = cleanStringArray(root.uncertainties) ?? [];
  if (Array.isArray(root.fusion)) {
    const merged = new Map<string, Record<string, unknown>>();
    const passthrough: unknown[] = [];
    for (const item of root.fusion) {
      const rec = asRecord(item);
      if (!rec || typeof rec.cardId !== 'string' || !rec.cardId.trim()) { passthrough.push(item); continue; }
      const id = rec.cardId.trim();
      const prev = merged.get(id);
      if (prev) {
        const contrib = typeof rec.contribution === 'string' ? rec.contribution.trim() : '';
        if (contrib && !String(prev.contribution ?? '').includes(contrib)) {
          prev.contribution = [prev.contribution, contrib].filter(Boolean).join('；').slice(0, 300);
        }
      } else {
        merged.set(id, { ...rec, cardId: id });
      }
    }
    root.fusion = [...merged.values(), ...passthrough];
  }
  if (Array.isArray(root.worldClaims)) {
    root.worldClaims = root.worldClaims.flatMap(entry => {
      const rec = asRecord(entry);
      if (!rec || typeof rec.claim !== 'string' || !rec.claim.trim()) return [];
      const sourceIds = cleanStringArray(rec.sourceIds) ?? [];
      return [{ ...rec, claim: rec.claim.trim(), sourceIds }];
    });
  }
  if (root.extraSections === null) delete root.extraSections;
  else if (Array.isArray(root.extraSections)) {
    const filtered = root.extraSections.filter(entry => {
      const rec = asRecord(entry);
      return Boolean(rec && typeof rec.title === 'string' && rec.title.trim() && typeof rec.content === 'string' && rec.content.trim());
    }).slice(0, 8);
    if (!filtered.length) delete root.extraSections;
    else root.extraSections = filtered;
  }

  const hook = asRecord(root.hook);
  if (hook) {
    dropEmptyOptionals(hook, ['entryId', 'place', 'era', 'start', 'end', 'targetLabel']);
    if (hook.place !== undefined) hook.place = normalizePlacePath(hook.place);
    if (hook.start !== undefined) hook.start = normalizeTimeWithEra(hook.start, hook.era);
    if (hook.end !== undefined) hook.end = normalizeTimeWithEra(hook.end, hook.era);
    if (hook.verifySteps !== undefined) {
      const steps = cleanStringArray(hook.verifySteps)?.slice(0, 4);
      if (steps?.length) hook.verifySteps = steps;
      else delete hook.verifySteps;
    }
    dropEmptyOptionals(hook, ['place', 'start', 'end', 'targetLabel']);
    root.hook = hook;
  }

  if (Array.isArray(root.annals)) {
    const normalizedAnnals = root.annals.map((entry, index) => {
      const node = asRecord(entry);
      if (!node) return entry;
      dropEmptyOptionals(node, ['era', 'start', 'end', 'place', 'period']);
      node.place ??= typeof node.location === 'string' ? node.location : undefined;
      if (node.place !== undefined) node.place = normalizePlacePath(node.place);
      const rawDate = node.start ?? node.year ?? node.date ?? (typeof node.time === 'string' ? node.time : undefined);
      const period = typeof node.period === 'string' ? node.period : typeof rawDate === 'string' ? rawDate : '';
      const declaredEra = typeof node.era === 'string' ? node.era.normalize('NFKC').trim() : '';
      const periodEra = ERA_SEQUENCE.find(era => period.normalize('NFKC').includes(era));
      const era = ERA_SEQUENCE.find(value => value === declaredEra || value === `${declaredEra}纪元`) ?? (declaredEra || periodEra);
      const start = normalizeShixiangAnnalStart(rawDate, era)
        ?? normalizeShixiangAnnalStart(node.period, era);
      if (start) node.start = start;
      else delete node.start;
      node.era = parseWorldTime(start).era ?? era;
      if (!start && /^(?:[^\d\s]+纪元\s*)?0+\s*年?$/u.test(period.normalize('NFKC').trim())) {
        node.period = era ? `${era} · 年月待考` : '年月待考';
      }
      if (!node.end && start) {
        const periodEnd = period.match(/年\s*(?:至|–|—|~)\s*(.+)$/u)?.[1];
        node.end = normalizeShixiangAnnalStart(periodEnd, node.era);
      }
      if (typeof node.end === 'string') {
        if (/^(?:至今|现世|目前|现在|未终结|持续至今|仍在持续)$/u.test(node.end.normalize('NFKC').trim())) {
          delete node.end;
        } else {
          node.end = normalizeTimeWithEra(node.end, node.era);
        }
      }
      if (!node.period) {
        const composed = [node.start, node.end].filter(val => typeof val === 'string' && val.trim()).join('–');
        if (composed) node.period = composed;
        else node.period = period || node.era || '年月待考';
      }
      dropEmptyOptionals(node, ['era', 'start', 'end', 'place']);
      if (node.people !== undefined) {
        const cleaned = cleanStringArray(node.people);
        if (cleaned) node.people = cleaned;
        else delete node.people;
      }
      if (node.evidenceRefs !== undefined) {
        const cleaned = cleanStringArray(node.evidenceRefs);
        if (cleaned) node.evidenceRefs = cleaned;
        else delete node.evidenceRefs;
      }
      const normalizedStage = normalizeStageValue(node.stage, form, index);
      if (normalizedStage === undefined) delete node.stage;
      else node.stage = normalizedStage;
      return node;
    });
    if (normalizedAnnals.length >= 3 || ((form === '组织' || form === '生物' || form === '地点') && normalizedAnnals.length >= 2)) {
      const first = asRecord(normalizedAnnals[0]);
      if (first && !first.stage) first.stage = form === '人物' ? 'birth' : 'origin';
      const terminalIndex = normalizedAnnals.findIndex(item => {
        const rec = asRecord(item);
        return rec?.stage === 'death' || rec?.stage === 'end' || rec?.stage === 'last-record';
      });
      if (terminalIndex >= 2) {
        for (let i = 1; i < terminalIndex; i++) {
          const rec = asRecord(normalizedAnnals[i]);
          if (rec && !rec.stage) {
            rec.stage = form === '组织' || form === '生物' || form === '地点' || (form === '人物' && i === 1) ? 'development' : 'turning-point';
          }
        }
      }
    }
    root.annals = normalizedAnnals.slice(0, 12);
  }

  const dossier = asRecord(root.dossier);
  if (dossier) {
    if (form === '地点' && Array.isArray(dossier.tenures)) {
      const seen = new Set<string>();
      dossier.tenures = dossier.tenures.flatMap((entry, index) => {
        const term = asRecord(entry);
        const holder = typeof term?.holder === 'string' ? term.holder.trim() : '';
        if (!term || !holder) return [];
        const id = typeof term.id === 'string' && term.id.trim() ? term.id.trim() : `term-${index + 1}`;
        if (seen.has(id)) return [];
        seen.add(id);
        const era = term.era ?? (typeof term.period === 'string' ? ERA_SEQUENCE.find(era => String(term.period).includes(era)) : undefined);
        const start = normalizeShixiangAnnalStart(term.start, era);
        const end = normalizeShixiangAnnalStart(term.end, parseWorldTime(start).era ?? era);
        const period = [term.period, start ? undefined : term.start, end ? undefined : term.end]
          .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()));
        return [{ ...term, id, holder, start, end, period: [...new Set(period)].join(' · ').slice(0, 160) || undefined }];
      }).slice(0, 24);
    }
    const optionalArrays = [
      'relationships', 'custodians', 'variants', 'exceptions', 'branches', 'disputes',
      'resources', 'codes', 'factions', 'relations', 'signs', 'hazards', 'materialUses',
      'districts', 'trades', 'remains', 'dangers', 'habitats',
    ];
    for (const key of optionalArrays) {
      if (dossier[key] === null) delete dossier[key];
      else if (Array.isArray(dossier[key])) {
        const cleaned = cleanStringArray(dossier[key]) ?? [];
        if (key === 'habitats') dossier[key] = cleaned;
        else if (!cleaned.length) delete dossier[key];
        else dossier[key] = cleaned;
      }
    }
    if (form === '仪式') {
      for (const key of ['tools', 'consumed']) {
        const supplies = dossier[key];
        if (supplies === null) delete dossier[key];
        if (!Array.isArray(supplies)) continue;
        dossier[key] = supplies.flatMap(entry => {
          const name = cleanStringArray([entry])?.[0];
          if (!name) return [];
          return [typeof entry === 'string' ? name : { ...entry, name }];
        });
      }
    }
    dropEmptyOptionals(dossier, [
      'anchorId', 'identity', 'encounter', 'disposition', 'background', 'characterInfo', 'uniqueReason', 'whereabouts',
      'lore', 'craft', 'distribution', 'appraisal', 'wearOrStorage', 'taboo', 'itemInfo',
      'currentPractice', 'failure', 'interruption',
      'witnessRules', 'authority', 'dailyLife', 'spread', 'headquarters', 'admission', 'currentStatus', 'appearance', 'lifecycle', 'lifeTier',
      'transport', 'polity', 'territory', 'population', 'finance', 'diplomacy', 'borders',
      'previousUse', 'entryConditions',
    ]);
    if (form === '民俗') {
      normalizeCustomDossier(dossier);
    }
    if (form === '物品') {
      const itemTags = coerceGearTags(dossier.tags);
      if (itemTags) dossier.tags = itemTags;
      else delete dossier.tags;
      const specs = asRecord(dossier.specs);
      if (specs) {
        dropEmptyOptionals(specs, ['category', 'statLine', 'effectiveRange', 'cost', 'valuation', 'certification', 'material', 'currentState']);
        if (Object.keys(specs).length) dossier.specs = specs;
        else delete dossier.specs;
      } else if (dossier.specs === null) {
        delete dossier.specs;
      }
      if (typeof dossier.formFactor !== 'string' || !dossier.formFactor.trim()) {
        const cat = specs && typeof specs.category === 'string' ? specs.category.trim() : '';
        if (cat) dossier.formFactor = cat;
      }
      if (typeof dossier.use !== 'string' || !dossier.use.trim()) {
        const idText = typeof dossier.identity === 'string' ? dossier.identity.trim() : '';
        if (idText) dossier.use = idText;
      }
      if (Array.isArray(dossier.effects)) {
        dossier.effects = dossier.effects.map(entry => {
          if (typeof entry === 'string') {
            const trimmed = entry.trim();
            const match = trimmed.match(/^([^:：]{1,60})\s*[:：]\s*(.+)$/u);
            return match
              ? { name: match[1]!.trim(), trigger: '使用或触发时', effect: match[2]!.trim() }
              : { name: '器物特性', trigger: '使用或触发时', effect: trimmed };
          }
          const rec = asRecord(entry);
          if (!rec) return entry;
          if (typeof rec.trigger !== 'string' || !rec.trigger.trim()) rec.trigger = '使用或触发时';
          if (typeof rec.name !== 'string' || !rec.name.trim()) rec.name = '器物特性';
          if (typeof rec.effect !== 'string' || !rec.effect.trim()) {
            const desc = typeof rec.description === 'string' ? rec.description.trim()
              : typeof rec.summary === 'string' ? rec.summary.trim() : '';
            if (desc) rec.effect = desc;
          }
          dropEmptyOptionals(rec, ['limit']);
          return rec;
        });
      }
      if (Array.isArray(dossier.versions)) {
        dossier.versions = dossier.versions.map(entry => {
          if (typeof entry === 'string') {
            const trimmed = entry.trim();
            const match = trimmed.match(/^([^:：]{1,60})\s*[:：]\s*(.+)$/u);
            return match ? { name: match[1]!.trim(), detail: match[2]!.trim() } : { name: trimmed.slice(0, 40), detail: trimmed };
          }
          return entry;
        });
      }
    }
    for (const objArr of ['abilities', 'gear']) {
      if (dossier[objArr] === null) delete dossier[objArr];
      else if (Array.isArray(dossier[objArr]) && dossier[objArr].length === 0) delete dossier[objArr];
      else if (Array.isArray(dossier[objArr])) {
        dossier[objArr] = (dossier[objArr] as unknown[]).map(entry =>
          form === '人物' ? normalizeGearOrAbilityItem(entry) : entry);
      }
    }
    for (const objArr of ['ascension', 'effects', 'versions', 'steps']) {
      if (dossier[objArr] === null) delete dossier[objArr];
      else if (Array.isArray(dossier[objArr]) && dossier[objArr].length === 0) delete dossier[objArr];
      else if (Array.isArray(dossier[objArr])) {
        dossier[objArr] = dossier[objArr].map(entry => {
          const rec = asRecord(entry);
          if (!rec) return entry;
          dropEmptyOptionals(rec, ['detail', 'limit', 'actor', 'condition']);
          return rec;
        });
      }
    }
    if (form === '人物') {
      const profile = asRecord(dossier.profile);
      if (profile) {
        if (profile.gender == null && typeof profile.sex === 'string' && profile.sex.trim()) {
          profile.gender = profile.sex.trim();
        }
        if (profile.level !== undefined) {
          profile.level = parseShixiangLevel(profile.level);
        }
        dropEmptyOptionals(profile, [
          'species', 'gender', 'lifeTier', 'occupation', 'stature', 'appearance', 'clothing', 'likes', 'manner', 'stats',
        ]);
        const normalizedTier = normalizeLifeTierValue(profile.lifeTier, profile.level);
        if (normalizedTier !== undefined) profile.lifeTier = normalizedTier;
        const stats = asRecord(profile.stats);
        if (stats) {
          const attrs = asRecord(stats.attributes);
          let statsValid = Boolean(attrs);
          if (attrs) {
            for (const [k] of SHIXIANG_PERSON_ATTRIBUTES) {
              const point = asRecord(attrs[k]);
              const base = point ? parseCoercedInt(point.base) : undefined;
              const allocated = !point
                ? undefined
                : (point.allocated === undefined || point.allocated === null || point.allocated === '')
                  ? 0
                  : parseCoercedInt(point.allocated);
              if (base === undefined || allocated === undefined) {
                statsValid = false;
                break;
              }
              attrs[k] = {
                base: Math.min(6, Math.max(0, base)),
                allocated: Math.min(24, Math.max(0, allocated)),
              };
            }
          }
          if (!statsValid || !attrs) {
            delete profile.stats;
          } else {
            stats.attributes = attrs;
            const mults = asRecord(stats.resourceMultipliers);
            const hp = mults ? parsePositiveNumber(mults.hp) : undefined;
            const mpSp = mults ? parsePositiveNumber(mults.mpSp) : undefined;
            if (hp !== undefined && mpSp !== undefined) {
              stats.resourceMultipliers = { hp, mpSp };
            } else {
              delete stats.resourceMultipliers;
            }
            profile.stats = stats;
          }
        } else if (profile.stats !== undefined) {
          delete profile.stats;
        }
        dropEmptyOptionals(profile, [
          'species', 'gender', 'lifeTier', 'occupation', 'stature', 'appearance', 'clothing', 'likes', 'manner', 'stats',
        ]);
        dossier.profile = profile;
      }
    }
    root.dossier = dossier;
  }
  return root;
}

/** 按程序冻结的 form 选择唯一 dossier schema；模型不能改 form。 */
export function parseShixiangDocument(value: unknown, form: ShixiangForm): ShixiangDocument {
  const dossier = dossierByForm[form];
  if (!dossier) throw new Error(`未知事相大类: ${form}`);
  const schema = z.object({
    ...common,
    annals: form === '人物' ? z.array(ShixiangAnnalSchema).max(12) : common.annals,
    dossier,
  }).superRefine((doc, ctx) => {
    const ids = new Set<string>();
    doc.annals.forEach((node, index) => {
      if (ids.has(node.id)) ctx.addIssue({ code: 'custom', path: ['annals', index, 'id'], message: '年表节点 ID 重复' });
      ids.add(node.id);
    });
    if (doc.hook.entryId && !doc.annals.some(node => node.id === doc.hook.entryId)) {
      ctx.addIssue({ code: 'custom', path: ['hook', 'entryId'], message: '钩子必须引用已存在的年表节点' });
    }
    const fusionIds = new Set<string>();
    doc.fusion.forEach((item, index) => {
      if (fusionIds.has(item.cardId)) ctx.addIssue({ code: 'custom', path: ['fusion', index, 'cardId'], message: '同一张卡只能出现一次 fusion' });
      fusionIds.add(item.cardId);
    });
  });
  return schema.parse(normalizeShixiangModelOutput(value, form)) as ShixiangDocument;
}

export const ShixiangControlSchema = z.strictObject({
  operationId: text(160),
  form: z.enum(SHIXIANG_FORMS),
  quality: z.enum([...SHIXIANG_QUALITIES, 'unique'] as const),
  powerGrade: z.enum(SHIXIANG_QUALITIES),
  characterTier: z.number().int().min(1).max(7).optional(),
  price: z.number().int().nonnegative(),
  policyVersion: text(80),
});
export type ShixiangControl = z.infer<typeof ShixiangControlSchema>;
export type { ShixiangQuality, ShixiangDisplayQuality };
