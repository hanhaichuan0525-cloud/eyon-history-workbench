import type { GenerationAdapter } from '../adapters/host.ts';
import { parseRecoverableJsonObject } from '../core/json.ts';
import { GENERATION_ERROR_CODES, toGenerationFailureEnvelope } from '../runtime/generationError.ts';
import type { WorkbenchNamespace } from '../core/namespace.ts';
import type { AlchemyRepository } from './repository.ts';
import { AlchemyCardSchema, type AlchemyCard } from './cards.ts';
import { buildArtifactCanonBindingsSafely, shixiangBindingUnits } from '../core/artifactCanonBinding.ts';
import { compareRedemptionTimes } from '../core/historicalRedemption.ts';
import { splitMvuLocation } from '../core/ruinLocation.ts';
import { extractRecordedAge } from '../retrieval/catalog.ts';
import { canonicalTaskSourceId } from '../retrieval/citations.ts';
import type { ArtifactCanonBinding, CanonBranch, CanonResolvedView, EvidenceBundle, EvidencePassage } from '../retrieval/contracts.ts';
import { assessStagePerson, eraIndex, parseWorldTime } from '../retrieval/temporal.ts';
import { normalizeCustomCadence } from './shixiangAxes.ts';
import {
  buildQuote, drawShixiang, drawShixiangChronology, drawShixiangCustom, drawShixiangFaith, drawShixiangNature, drawShixiangOrganization, normalizeLifeTier, SHIXIANG_MAX_HAND_DEFAULT,
  type ShixiangForm, type ShixiangPriceTier, type ShixiangDraw, type ShixiangQuote,
} from './shixiangRecipe.ts';
import { extractShixiangYearLabels, normalizeShixiangAnnalStart, parseShixiangDocument, shixiangAscensionKinds, shixiangPersonNumbers, shixiangPersonTierStatCap, SHIXIANG_PERSON_ATTRIBUTES, SHIXIANG_TIER_CHARS, SHIXIANG_TIER_RESOURCE_MULTIPLIERS, type ShixiangDocument, type ShixiangPersonAscension, type ShixiangPersonProfile } from './shixiangModel.ts';
import { PERSON_HISTORY_MAX, buildPersonHistoryRevision, buildShixiangPrompt, buildShixiangRepairPrompt, extractRequiredAnnalYears, type ShixiangPromptCard, type ShixiangRepairMaterial } from './shixiangPrompts.ts';
import { shixiangToolSchemaIdForForm, unwrapExtraEnvelope } from '../runtime/toolSchemas.ts';
import type { ShixiangExhibit, ShixiangOperationRecord, ShixiangRepository } from './shixiangRepository.ts';
import type { MaterialBlock } from '../runtime/inputEscape.ts';

export interface ShixiangWorldContext {
  text: string;
  protectedTerms?: readonly string[];
  /** 世界书侧材料块，供生成层在被内容策略拦截时按块转义。 */
  escapeBlocks?: readonly MaterialBlock[];
  canonResolvedView?: CanonResolvedView;
  passages?: EvidencePassage[];
  canonBranch?: CanonBranch;
  extraDependencies?: {
    factIds?: string[];
    operationRefs?: ArtifactCanonBinding['operationRefs'];
    sourceRefs?: string[];
  };
}

// 年表日期、规则数值、引用 ID 和可注入的标签按原结构交付。
const EXHIBIT_PROSE = [
  'intro', 'history', 'annals.*.change', 'hook.clue', 'hook.action', 'hook.interest', 'hook.verifySteps.*',
  'dossier.identity', 'dossier.encounter', 'dossier.disposition', 'dossier.background', 'dossier.whereabouts',
  'dossier.profile.appearance', 'dossier.profile.clothing', 'dossier.profile.likes', 'dossier.profile.manner',
  'dossier.formFactor', 'dossier.use', 'dossier.lore', 'dossier.craft', 'dossier.versions.*.detail',
  'dossier.gear.*.detail',
  'dossier.distribution', 'dossier.appraisal', 'dossier.wearOrStorage', 'dossier.taboo',
  'dossier.practice', 'dossier.participants', 'dossier.occasion', 'dossier.variants.*',
  'dossier.exceptions.*', 'dossier.currentPractice',
  'dossier.purpose', 'dossier.requirements', 'dossier.steps.*.action', 'dossier.witnessRules',
  'dossier.centralBelief', 'dossier.dailyLife', 'dossier.spread', 'dossier.disputes.*',
  'dossier.structure', 'dossier.admission', 'dossier.currentStatus',
  'dossier.recognition', 'dossier.behavior', 'dossier.appearance', 'dossier.lifecycle', 'dossier.signs.*',
  'dossier.geography', 'dossier.access', 'dossier.definingFeature', 'dossier.transport', 'dossier.previousUse',
  'dossier.remains.*', 'dossier.dangers.*', 'dossier.uniqueReason',
] as const;

const EXHIBIT_PROSE_NAMES: Partial<Record<ShixiangForm, readonly string[]>> = {
  人物: [
    'subtypes.*', 'dossier.abilities.*.name', 'dossier.gear.*.name',
    'dossier.ascension.*.name', 'dossier.ascension.*.passiveName', 'dossier.ascension.*.activeName',
  ],
  物品: ['title', 'subtypes.*', 'dossier.versions.*.name'],
  民俗: ['title'],
  仪式: ['title', 'subtypes.*', 'dossier.steps.*.title', 'dossier.steps.*.actor', 'dossier.tools.*.name', 'dossier.consumed.*.name'],
  信仰: ['title', 'subtypes.*', 'dossier.objectProfile.name', 'dossier.objectOfFaith', 'dossier.holySite.location', 'annals.*.people.*'],
  组织: ['title', 'subtypes.*', 'dossier.leadership.founder', 'dossier.leadership.currentLeader', 'dossier.leadership.lastLeader', 'annals.*.people.*'],
  生物: ['title', 'subtypes.*', 'dossier.taxonomy', 'annals.*.people.*'],
  地点: ['title', 'subtypes.*', 'dossier.landmarks.*.name', 'dossier.tenures.*.holder', 'annals.*.people.*'],
};

function exhibitProsePaths(form: ShixiangForm): readonly string[] {
  if (!EXHIBIT_PROSE_NAMES[form]) return EXHIBIT_PROSE;
  return [
    ...EXHIBIT_PROSE, 'annals.*.title', 'hook.title',
    ...(form === '人物' ? [
      'dossier.relationships.*', 'dossier.gear.*.lore', 'dossier.abilities.*.lore', 'dossier.abilities.*.detail',
      'dossier.ascension.*.description', 'dossier.characterInfo',
      'fusion.*.contribution', 'worldClaims.*.claim', 'uncertainties.*', 'extraSections.*.title', 'extraSections.*.content',
    ] : []),
    ...(form === '物品' ? [
      'dossier.specs.material', 'dossier.specs.currentState', 'dossier.specs.certification',
      'dossier.custodians.*', 'dossier.itemInfo',
      'fusion.*.contribution', 'worldClaims.*.claim', 'uncertainties.*', 'extraSections.*.title', 'extraSections.*.content',
    ] : []),
    ...(form === '民俗' ? ['dossier.impactScale.*', 'dossier.groupShaping.*', 'dossier.userOpportunities.*'] : []),
    ...(form === '仪式' ? [
      'dossier.tools.*', 'dossier.consumed.*',
      'dossier.tools.*.quantity', 'dossier.consumed.*.quantity', 'dossier.steps.*.condition',
      'dossier.result', 'dossier.failure', 'dossier.interruption',
      'dossier.specs.baseDC', 'dossier.specs.resourceCost', 'dossier.specs.range', 'dossier.specs.duration',
      'dossier.specs.prepTime', 'dossier.specs.reductions.*',
      'fusion.*.contribution', 'worldClaims.*.claim', 'uncertainties.*', 'extraSections.*.title', 'extraSections.*.content',
    ] : []),
    ...(form === '信仰' ? [
      'dossier.objectProfile.category', 'dossier.objectProfile.facts.*.label', 'dossier.objectProfile.facts.*.value',
      'dossier.centralBelief.*', 'dossier.congregation.audience', 'dossier.congregation.scale',
      'dossier.congregation.distribution', 'dossier.holySite.significance',
      'dossier.authority', 'dossier.branches.*', 'fusion.*.contribution', 'worldClaims.*.claim',
      'uncertainties.*', 'extraSections.*.title', 'extraSections.*.content',
    ] : []),
    ...(form === '组织' ? [
      'annals.*.period', 'hook.targetLabel',
      'dossier.scale', 'dossier.membership.composition', 'dossier.membership.foundingSize',
      'dossier.membership.latestSize', 'dossier.membership.peakSize', 'dossier.activityMode',
      'dossier.operatingArea', 'dossier.headquarters', 'dossier.affiliation', 'dossier.leadership.governance',
      'dossier.resources.*', 'dossier.codes.*', 'dossier.relations.*', 'dossier.factions.*',
      'fusion.*.contribution', 'worldClaims.*.claim', 'uncertainties.*', 'extraSections.*.title', 'extraSections.*.content',
    ] : []),
    ...(form === '生物' || form === '地点' ? [
      'annals.*.period', 'annals.*.place', 'hook.place', 'hook.targetLabel', 'dossier.status',
      'fusion.*.contribution', 'worldClaims.*.claim', 'uncertainties.*', 'extraSections.*.title', 'extraSections.*.content',
      ...(form === '生物' ? [
        'dossier.habitats.*', 'dossier.population', 'dossier.hazards.*', 'dossier.materialUses.*',
        'dossier.activity', 'dossier.ecology', 'dossier.survival', 'dossier.ageOrLifespan', 'dossier.lifeTier',
      ] : [
        'dossier.districts.*', 'dossier.trades.*', 'dossier.polity', 'dossier.territory', 'dossier.population',
        'dossier.finance', 'dossier.diplomacy', 'dossier.borders', 'dossier.entryConditions',
        'dossier.size', 'dossier.leadership', 'dossier.jurisdiction', 'dossier.landmarks.*.detail',
        'dossier.tenures.*.role', 'dossier.tenures.*.period', 'dossier.tenures.*.note',
      ]),
    ] : []),
  ];
}

export interface ShixiangServiceDeps {
  namespace(): WorkbenchNamespace;
  generator: GenerationAdapter;
  cards: AlchemyRepository;
  repository: ShixiangRepository;
  readLifeTier(): unknown;
  readBalance(): number | null;
  readWorldTime?(): Promise<string>;
  /** 兼容旧装配；免费模式不读取也不写钱包。 */
  wallet?: unknown;
  readWorldBrief(cards: AlchemyCard[], form: ShixiangForm, draw?: ShixiangDraw, creativeDirection?: string): Promise<string>;
  readWorldContext?(cards: AlchemyCard[], form: ShixiangForm, draw?: ShixiangDraw, creativeDirection?: string): Promise<ShixiangWorldContext>;
  now?(): number;
}

export interface ShixiangForgeInput {
  operationId: string;
  cardIds: string[];
  /** 兼容旧调用；免费模式忽略。 */
  priceTier?: ShixiangPriceTier;
  random: { form: number; quality: number };
  maxHand?: number;
  creativeDirection?: string;
}

export interface ShixiangQuoteResult {
  quote: ShixiangQuote;
  cards: AlchemyCard[];
  balance: number | null;
  lifeTier: number | null;
}

export interface ShixiangForgeResult {
  operation: ShixiangOperationRecord;
  exhibit: ShixiangExhibit;
  repaired: boolean;
}

function promptCard(card: AlchemyCard): ShixiangPromptCard {
  // 不传入原场景引文与来源锚点，避免模型机械照着原卡故事造“同款”
  return {
    cardId: card.id, category: card.category, name: card.name, tags: card.tags,
    effect: card.effect,
  };
}

function parseModelJson(raw: string, schemaId?: string): unknown {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/giu, '').trim();
  const parsed = parseRecoverableJsonObject(withoutThink);
  return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
    ? unwrapExtraEnvelope(parsed as Record<string, unknown>, schemaId)
    : parsed;
}

function charLength(value: unknown): number { return [...String(value ?? '')].length; }

function worldSourceWhitelist(worldBrief: string, label: string): string[] {
  const line = worldBrief.split('\n').find(entry => entry.startsWith(label));
  if (!line) return [];
  try {
    const list = JSON.parse(line.slice(label.length)) as Array<string | { sourceId?: unknown }>;
    return list
      .map(item => (typeof item === 'string' ? item : String(item?.sourceId ?? '')).trim())
      .filter(Boolean);
  } catch { return []; }
}

function buildSourceRefResolver(ids: Iterable<string>): (rawId: string) => string | undefined {
  const exact = new Map<string, string>();
  const aliases = new Map<string, string | null>();
  const versionKey = (book: string, uid: string) =>
    'worldbook:' + book.replace(/\s*[-_ ]?v\d+(?:\.\d+)*$/iu, '').trim() + ':' + uid;
  const register = (key: string, target: string) => {
    const prev = aliases.get(key);
    if (prev === undefined) aliases.set(key, target);
    else if (prev !== target) aliases.set(key, null);
  };
  for (const id of ids) {
    const trimmed = id.trim();
    if (!trimmed) continue;
    const canonical = canonicalTaskSourceId(trimmed);
    if (!exact.has(trimmed)) exact.set(trimmed, trimmed);
    if (!exact.has(canonical)) exact.set(canonical, trimmed);
    const book = /^worldbook:(.+):(-?\d+)$/u.exec(canonical);
    if (book) {
      const target = exact.get(canonical)!;
      register(versionKey(book[1]!, book[2]!), target);
      register(book[2]!, target);
    }
  }
  return (rawId: string) => {
    const trimmed = rawId.trim();
    if (!trimmed) return undefined;
    const canonical = canonicalTaskSourceId(trimmed);
    const direct = exact.get(trimmed) ?? exact.get(canonical);
    if (direct) return direct;
    const book = /^worldbook:(.+):(-?\d+)$/u.exec(canonical);
    if (book) return aliases.get(versionKey(book[1]!, book[2]!)) ?? undefined;
    const short = /^(?:worldbook:)?(-?\d+)$/u.exec(canonical);
    return short ? aliases.get(short[1]!) ?? undefined : undefined;
  };
}

function reconcileWorldClaimsAndRefs(doc: ShixiangDocument, worldBrief: string): void {
  const historyIds = worldSourceWhitelist(worldBrief, '入选史料：');
  const settingIds = [
    ...worldSourceWhitelist(worldBrief, '人物世界设定：'),
    ...worldSourceWhitelist(worldBrief, '事相世界设定：'),
    ...worldSourceWhitelist(worldBrief, '事相纪元史料：'),
    ...worldSourceWhitelist(worldBrief, '证据定位：'),
  ];
  const resolveAny = buildSourceRefResolver([...historyIds, ...settingIds]);
  const historical = new Set(historyIds.map(canonicalTaskSourceId));

  const existingUncertainties = new Set(doc.uncertainties.map(item => item.trim()));
  const nextClaims: ShixiangDocument['worldClaims'] = [];
  for (const claim of doc.worldClaims) {
    const resolvedIds = [...new Set(claim.sourceIds.map(resolveAny).filter((id): id is string => Boolean(id)))];
    if (resolvedIds.length > 0) {
      nextClaims.push({ ...claim, sourceIds: resolvedIds });
    } else {
      const note = `待核实（本轮未附对应原文出处）：${claim.claim}`;
      if (!existingUncertainties.has(note)) {
        existingUncertainties.add(note);
        doc.uncertainties.push(note);
      }
    }
  }
  doc.worldClaims = nextClaims;

  for (const node of doc.annals) {
    if (!node.evidenceRefs?.length) continue;
    const resolved = [...new Set(node.evidenceRefs.map(resolveAny).filter((id): id is string => !!id && historical.has(canonicalTaskSourceId(id))))];
    node.evidenceRefs = resolved;
  }
}

interface ShixiangAnchors {
  time: string;
  places: string[];
  people: NonNullable<EvidenceBundle['personTimeline']>;
}

function readAntiCollisionRegistry(brief: string): { names: string[]; seats: Array<{ scope: string; record: string }> } {
  const line = brief.split('\n').find(entry => entry.startsWith('既有名人与在任席位禁区'));
  if (!line) return { names: [], seats: [] };
  const colonIdx = line.indexOf('：');
  if (colonIdx < 0) return { names: [], seats: [] };
  try {
    const parsed = JSON.parse(line.slice(colonIdx + 1)) as { names?: unknown; seats?: unknown };
    const names = Array.isArray(parsed?.names)
      ? parsed.names.map(v => String(v ?? '').trim()).filter(Boolean)
      : [];
    const seats = Array.isArray(parsed?.seats)
      ? parsed.seats.flatMap(entry => {
          if (!entry || typeof entry !== 'object') return [];
          const rec = entry as { scope?: unknown; record?: unknown };
          const scope = String(rec.scope ?? '').trim();
          const record = String(rec.record ?? '').trim();
          return scope && record ? [{ scope, record }] : [];
        })
      : [];
    return { names, seats };
  } catch {
    return { names: [], seats: [] };
  }
}

function readAnchors(brief: string): ShixiangAnchors {
  const line = brief.split('\n').find(entry => entry.startsWith('事相时地核验：'));
  const anchors = line ? JSON.parse(line.slice('事相时地核验：'.length)) as ShixiangAnchors : null;
  if (!anchors || parseWorldTime(anchors.time).year === null) throw new Error('无法读取现世时间，无法核对事相年表');
  if (!anchors.places.length) throw new Error('本炉未检索到可核验的地点路径，无法为事相确定历史地点');
  return anchors;
}

function birthMonthDay(date: string): number | undefined {
  const parts = date.normalize('NFKC').match(/年[\s-]*(\d{1,2})\s*月[\s-]*(\d{1,2})\s*日/u);
  if (!parts) return undefined;
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? month * 100 + day : undefined;
}

function normalizePersonAge(value: string | undefined, birthDate: string, anchorDate: string): string | undefined {
  const label = (value ?? '').normalize('NFKC').replace(/周岁/gu, '岁').trim();
  // 出生年和主节点的年份决定可成立的年龄，年龄字段只用于补足生日精度。
  const rangeMatch = label.match(/^(\d+)–(\d+)岁$/u);
  const age = rangeMatch ? undefined
    : /^(?:(?:实际(?:年龄)?|实龄)\s*[:：]?\s*)?[-−]\s*\d/u.test(label)
      ? -1 : extractRecordedAge(label);
  const birth = parseWorldTime(birthDate);
  const anchor = parseWorldTime(anchorDate);
  if (age !== undefined && age < 0) throw new Error('人物档案不合格: 主节点实龄不能为负数');
  if (birth.era !== anchor.era || birth.year === null || anchor.year === null) {
    return rangeMatch ? label : age === undefined ? undefined : `${age}岁`;
  }
  const years = anchor.year - birth.year;
  const birthday = birthMonthDay(birthDate);
  const eventDay = birthMonthDay(anchorDate);
  const exact = birthday === undefined || eventDay === undefined
    ? undefined : years - Number(eventDay < birthday);
  const minimum = Math.max(0, exact ?? years - 1);
  const maximum = exact ?? years;
  if (rangeMatch) {
    const low = Number(rangeMatch[1]);
    const high = Number(rangeMatch[2]);
    if (low === minimum && high === maximum) return label;
  }
  if (age !== undefined && (age < minimum || age > maximum)) {
    const expected = minimum === maximum ? `${maximum}岁` : `${minimum}–${maximum}岁`;
    console.warn(`[Eyon History Workbench] reconciled shixiang person ageAtAnchor from ${age}岁 to ${expected} (${birthDate} -> ${anchorDate})`);
    return expected;
  }
  if (age !== undefined) return `${age}岁`;
  return minimum === maximum ? `${maximum}岁` : `${minimum}–${maximum}岁`;
}

class ShixiangRepairError extends Error {
  readonly material: ShixiangRepairMaterial;

  constructor(message: string, material: ShixiangRepairMaterial) {
    super(message);
    this.material = material;
  }
}

function formatValidationError(cause: unknown): string {
  if (cause && typeof cause === 'object' && 'issues' in cause && Array.isArray((cause as { issues: unknown[] }).issues)) {
    const issues = (cause as { issues: Array<{ path?: Array<string | number>; message?: string }> }).issues.slice(0, 6);
    return `结构校验错误: ${issues.map(issue => `${issue.path?.length ? `${issue.path.join('.')} ` : ''}${issue.message ?? '格式不合'}`).join('；')}`;
  }
  return cause instanceof Error ? cause.message : String(cause);
}

function reconcileFusionCards(doc: ShixiangDocument, cards: AlchemyCard[]): void {
  const byId = new Set(cards.map(card => card.id));
  const normalizeKey = (value: string) => value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, '');
  const aliasTarget = new Map<string, string | null>();
  const registerAlias = (rawAlias: string | undefined, cardId: string) => {
    const key = normalizeKey(rawAlias ?? '');
    if (!key) return;
    const prev = aliasTarget.get(key);
    if (prev === undefined) aliasTarget.set(key, cardId);
    else if (prev !== cardId) aliasTarget.set(key, null);
  };
  for (const card of cards) {
    registerAlias(card.name, card.id);
    registerAlias(card.canonical, card.id);
  }
  const merged = new Map<string, { cardId: string; target: string; contribution: string }>();
  for (const item of doc.fusion) {
    const resolvedId = byId.has(item.cardId)
      ? item.cardId
      : (aliasTarget.get(normalizeKey(item.cardId)) ?? item.cardId);
    const existing = merged.get(resolvedId);
    if (!existing) {
      merged.set(resolvedId, { cardId: resolvedId, target: item.target, contribution: item.contribution });
    } else {
      const targets = new Set([existing.target, item.target].filter(Boolean));
      const parts = new Set([existing.contribution, item.contribution].filter(Boolean));
      existing.target = [...targets].join(' / ') || existing.target;
      existing.contribution = [...parts].join('；') || existing.contribution;
    }
  }
  doc.fusion = [...merged.values()];
}

function normalizeGeoToken(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase('zh-CN').replace(/\s+/gu, '');
}

function buildWorldMaterialCorpus(fullWorldBrief: string): string {
  if (!fullWorldBrief) return '';
  const snippets: string[] = [];
  for (const line of fullWorldBrief.split('\n')) {
    const trimmed = line.trim();
    const jsonHeader = trimmed.match(/^(?:入选史料|人物世界设定|事相世界设定)：(.*)$/u);
    if (jsonHeader) {
      try {
        const list = JSON.parse(jsonHeader[1]!) as Array<{ title?: unknown; content?: unknown }>;
        if (Array.isArray(list)) {
          for (const item of list) {
            if (item?.title) {
              const title = String(item.title);
              snippets.push(title);
              if (/[【\[](?:地理|地点|地区|势力|冒险区域)[】\]]/u.test(title)) {
                snippets.push('地点:' + title.replace(/[【\[][^】\]]+[】\]]/gu, '').trim());
              }
            }
            if (item?.content) snippets.push(String(item.content));
          }
        }
      } catch { /* unknown 等回执没有可用的地理证据 */ }
    }
  }
  return normalizeGeoToken(snippets.join('\n'));
}

function resolveAnnalPlace(rawPlace: string, paths: string[][], worldMaterialNorm: string): string | undefined {
  const cleaned = rawPlace.normalize('NFKC').trim().replace(/\s*(?:[·•>＞/]+|-)\s*/gu, '-').replace(/^-+|-+$/gu, '');
  const parts = splitMvuLocation(cleaned);
  if (!parts.length || parts.length > 8) return undefined;
  if (paths.some(path => path[0] === parts[0] && (parts.length === 1 || path.length === 1))) return parts.join('-');

  if (parts.length >= 2 && paths.some(path => path.length >= 2 && path[0] === parts[0] && path[1] === parts[1])) {
    return parts.join('-');
  }

  let bestPath: { prefix: string[]; overlap: number } | undefined;
  for (const path of paths) {
    for (let idx = 1; idx < path.length; idx++) {
      if (path[idx] !== parts[0]) continue;
      let overlap = 1;
      while (idx + overlap < path.length && overlap < parts.length && path[idx + overlap] === parts[overlap]) {
        overlap++;
      }
      if (!bestPath || overlap > bestPath.overlap) {
        bestPath = { prefix: path.slice(0, idx), overlap };
      }
    }
  }
  if (bestPath) {
    const combined = [...bestPath.prefix, ...parts].slice(0, 8);
    if (combined.length >= 2) return combined.join('-');
  }

  if (worldMaterialNorm) {
    const roots = new Set(paths.map(path => path[0]).filter((item): item is string => Boolean(item)));
    const targetSegment = roots.has(parts[0]!) ? parts[1] : parts[0];
    const targetNorm = targetSegment ? normalizeGeoToken(targetSegment) : '';
    // 自创街巷可以挂在受证实的上级；普通词出现在写作灵感或规则里不构成地名依据。
    const namedLocation = /(?:国|省|郡|邦|城|镇|村|街|区|港|湾|岛|海|洲|原|谷|林|山|岭|湖|河|堡|宫|院|寺|塔|都|境|群岛|大陆)$/u.test(targetNorm)
      || ['位于', '坐落', '地处', '境内', '境外', '当地'].some(marker => worldMaterialNorm.includes(targetNorm + marker))
      || ['位置:', '位置：', '地点:', '地点：', '地理位置:', '位于', '坐落于'].some(marker => worldMaterialNorm.includes(marker + targetNorm));
    if (targetNorm.length >= 2 && namedLocation && worldMaterialNorm.includes(targetNorm)) {
      if (!roots.has(parts[0]!) && roots.size === 1) {
        const combined = [[...roots][0]!, ...parts].slice(0, 8);
        if (combined.length >= 2) return combined.join('-');
      }
      if (parts.length >= 2) return parts.join('-');
    }
  }

  return undefined;
}

function hasGiantStatureHint(profile: ShixiangPersonProfile): boolean {
  const text = `${profile.stature ?? ''} ${profile.species ?? ''}`.normalize('NFKC');
  if (!text.trim()) return false;
  if (/巨龙|古龙|真龙|巨兽|泰坦|比蒙|利维坦|海怪|巨人|巨像|山岳|庞然|ドラゴン|巨獣/u.test(text)) return true;
  const meters = text.match(/(\d+(?:\.\d+)?)\s*(?:米|公尺|m(?![a-z]))/iu);
  return Boolean(meters && Number(meters[1]) >= 10);
}

function hasValidAnnalStages(doc: ShixiangDocument, form: ShixiangForm): boolean {
  const person = form === '人物';
  const optionalTurningPoint = form === '民俗' || form === '组织' || form === '生物' || form === '地点';
  const stages = doc.annals.map(node => node.stage);
  const origin = person ? 'birth' : 'origin';
  const isTerminal = (stage: string | undefined) => person
    ? stage === 'death' || stage === 'last-record'
    : stage === 'end' || stage === 'last-record';
  const terminal = stages.findIndex(isTerminal);
  const earliestTerminal = optionalTurningPoint ? 1 : 2;
  if (stages[0] !== origin || terminal < earliestTerminal) return false;
  const terminalStage = stages[terminal]!;
  const middle = stages.slice(1, terminal);
  const trailing = stages.slice(terminal + 1);
  if (middle.some(stage => stage !== 'development' && stage !== 'turning-point' && stage !== 'late')) return false;
  if (person && !middle.includes('development')) return false;
  if (!optionalTurningPoint && !middle.includes('turning-point')) return false;
  if (terminalStage === 'last-record') return trailing.length === 0;
  return trailing.every(stage => stage === 'legacy');
}

function isAscensionCompatibleWithTier(ascension: readonly ShixiangPersonAscension[], tier: number): boolean {
  const kinds = shixiangAscensionKinds(tier);
  if (ascension.some(entry => !kinds.includes(entry.kind))) return false;
  const byKind = (kind: ShixiangPersonAscension['kind']) => ascension.filter(entry => entry.kind === kind).length;
  return tier < 4 ? !ascension.length
    : tier === 4 ? ascension.length >= 1 && ascension.length <= 3
    : tier < 7 ? ascension.length === 1
    : byKind('law') >= 1 && byKind('divinity') === 1 && byKind('domain') <= 1
      && (!byKind('domain') || byKind('law') >= 2)
      && (byKind('law') <= 2 || byKind('domain') === 1);
}

function reconcileHookAndPersonAnchors(
  doc: ShixiangDocument,
  form: ShixiangForm,
  characterTier?: number,
  quiet = false,
): void {
  const hookNode = doc.annals.find(node => node.id === doc.hook.entryId);
  if (hookNode) {
    if (!hookNode.place && doc.hook.place) hookNode.place = doc.hook.place;
    if (doc.hook.era && doc.hook.era !== hookNode.era) doc.hook.era = hookNode.era;
    if (doc.hook.start && doc.hook.start !== hookNode.start) doc.hook.start = hookNode.start;
    if (doc.hook.end && doc.hook.end !== hookNode.end) {
      if (hookNode.end) doc.hook.end = hookNode.end;
      else delete doc.hook.end;
    }
    if (doc.hook.place && doc.hook.place !== hookNode.place) doc.hook.place = hookNode.place;
  }
  if (form !== '人物') return;

  const { dossier } = doc;
  const rawAnchorId = String(dossier.anchorId ?? '').trim();
  const anchor = rawAnchorId ? doc.annals.find(node => node.id === rawAnchorId) : undefined;
  const terminal = [...doc.annals].reverse().find(node => node.stage === 'death' || node.stage === 'last-record')
    ?? [...doc.annals].reverse().find(node => node.stage !== 'legacy');
  if (!rawAnchorId) {
    if (terminal) dossier.anchorId = terminal.id;
  } else if (!anchor || anchor.stage === 'legacy') {
    const fallback = (hookNode && hookNode.stage !== 'legacy' ? hookNode : undefined) ?? terminal;
    if (fallback) dossier.anchorId = fallback.id;
  }

  if (Array.isArray(dossier.ascension)) {
    for (const entry of dossier.ascension as Array<{ name?: unknown }>) {
      if (typeof entry?.name === 'string') entry.name = entry.name.replace(/[༺༻]/gu, '').trim();
    }
  }

  const profile = (dossier.profile ?? {}) as ShixiangPersonProfile;
  const ascension = (Array.isArray(dossier.ascension) ? dossier.ascension : []) as ShixiangPersonAscension[];
  if (typeof profile.level === 'number' && Number.isFinite(profile.level)) {
    let clampedLevel = Math.min(25, Math.max(1, Math.round(profile.level)));
    if (characterTier && characterTier >= 1 && characterTier <= 7) {
      const minLv = (characterTier - 1) * 4 + 1;
      const maxLv = Math.min(25, characterTier * 4);
      if ((clampedLevel < minLv || clampedLevel > maxLv) && isAscensionCompatibleWithTier(ascension, characterTier)) {
        const bounded = Math.min(maxLv, Math.max(minLv, clampedLevel));
        // 一至三层无登神长阶字段可作辅助锚点，仅静默吸收 2 级以内边界偏差；四层及以上登神结构已吻合时放宽至 4 级。
        const maxDelta = characterTier < 4 ? 2 : 4;
        if (Math.abs(clampedLevel - bounded) <= maxDelta) {
          if (!quiet) {
            console.warn(`[Eyon History Workbench] reconciled shixiang person level from ${clampedLevel} to ${bounded} (locked tier ${characterTier})`);
          }
          clampedLevel = bounded;
        }
      }
    }
    profile.level = clampedLevel;
    const tierNum = Math.ceil(clampedLevel / 4);
    const expectedTier = SHIXIANG_TIER_CHARS[tierNum - 1];
    if (expectedTier && profile.lifeTier !== `第${expectedTier}层级`) {
      if (!quiet && profile.lifeTier) {
        console.warn(`[Eyon History Workbench] reconciled shixiang person lifeTier from 「${profile.lifeTier}」 to 「第${expectedTier}层级」 (Lv.${clampedLevel})`);
      }
      profile.lifeTier = `第${expectedTier}层级`;
    }
  }
  const stats = profile.stats;
  if (stats) {
    const entries = SHIXIANG_PERSON_ATTRIBUTES.map(([key]) => stats.attributes[key]);
    for (const entry of entries) {
      entry.base = Math.min(6, Math.max(0, Math.round(entry.base)));
    }
    const initialBaseSum = entries.reduce((sum, value) => sum + value.base, 0);
    let baseSum = initialBaseSum;
    while (baseSum > 25) {
      const candidate = [...entries].sort((a, b) => b.base - a.base)[0];
      if (!candidate || candidate.base <= 0) break;
      candidate.base -= 1;
      baseSum -= 1;
    }
    if (!quiet && initialBaseSum > 25) {
      console.warn(`[Eyon History Workbench] reconciled shixiang person base stats sum from ${initialBaseSum} to ${baseSum}`);
    }
    if (typeof profile.level === 'number' && Number.isFinite(profile.level)) {
      const tierNum = Math.ceil(profile.level / 4);
      const tierBonus = tierNum - 1;
      const statCap = shixiangPersonTierStatCap(tierNum);
      const maxAllocated = (entry: { base: number }) => Math.min(24, Math.max(0, statCap - entry.base - tierBonus));
      const beforeSum = entries.reduce((acc, value) => acc + value.allocated, 0);
      let clampedOverflow = 0;
      for (const entry of entries) {
        const next = Math.min(maxAllocated(entry), Math.max(0, Math.round(entry.allocated)));
        if (next !== entry.allocated) {
          clampedOverflow += Math.abs(entry.allocated - next);
          entry.allocated = next;
        }
      }
      const target = Math.max(0, Math.round(profile.level) - 1);
      let remaining = target - entries.reduce((acc, value) => acc + value.allocated, 0);
      while (remaining !== 0) {
        const step = remaining > 0 ? 1 : -1;
        const sorted = [...entries].sort((a, b) => (b.allocated - a.allocated) || (b.base - a.base));
        const candidate = step > 0
          ? sorted.find(value => value.allocated < maxAllocated(value))
          : sorted.find(value => value.allocated > 0);
        if (!candidate) break;
        candidate.allocated += step;
        remaining -= step;
      }
      if (!quiet && (clampedOverflow > 0 || beforeSum !== target)) {
        console.warn(`[Eyon History Workbench] reconciled shixiang person allocated stats for Lv.${profile.level} (tier ${tierNum}, cap ${statCap}, sum ${beforeSum} -> ${target - remaining})`);
      }
      const baseMult = SHIXIANG_TIER_RESOURCE_MULTIPLIERS[tierNum - 1];
      if (baseMult) {
        if (!stats.resourceMultipliers) {
          if (!quiet) {
            console.warn(`[Eyon History Workbench] backfilled shixiang person resourceMultipliers to ${baseMult.hp}/${baseMult.mpSp} (tier ${tierNum})`);
          }
          stats.resourceMultipliers = { hp: baseMult.hp, mpSp: baseMult.mpSp };
        } else {
          const { hp, mpSp } = stats.resourceMultipliers;
          const hpRatio = hp / baseMult.hp;
          const mpRatio = mpSp / baseMult.mpSp;
          const distinctBase = Math.abs(baseMult.hp - baseMult.mpSp) > 1e-6;
          const isValidGiantMultiplier = hpRatio >= 2
            && hpRatio <= 16
            && Number.isInteger(hpRatio)
            && Math.abs(hpRatio - mpRatio) < 1e-6
            && (distinctBase || hasGiantStatureHint(profile));
          if ((Math.abs(hp - baseMult.hp) > 1e-6 || Math.abs(mpSp - baseMult.mpSp) > 1e-6) && !isValidGiantMultiplier) {
            if (!quiet) {
              console.warn(`[Eyon History Workbench] reconciled shixiang person resourceMultipliers from ${hp}/${mpSp} to ${baseMult.hp}/${baseMult.mpSp} (tier ${tierNum})`);
            }
            stats.resourceMultipliers = { hp: baseMult.hp, mpSp: baseMult.mpSp };
          }
        }
      }
    }
  }
}

/** 新生成必须写完整沿革，历史馆藏仍按原始记录读取。 */
function validateShixiangHistory(doc: ShixiangDocument, draw: ShixiangDraw, anchors: ShixiangAnchors, fullWorldBrief = ''): void {
  const { form, characterTier } = draw;
  const person = form === '人物';
  const optionalTurningPoint = form === '民俗' || form === '组织' || form === '生物' || form === '地点';
  const fail = (message: string, material?: ShixiangRepairMaterial): never => {
    const detail = `${form}档案不合格: ${message}`;
    throw material ? new ShixiangRepairError(detail, material) : new Error(detail);
  };
  const stages = doc.annals.map(node => node.stage);
  const annalStageSummary = doc.annals.map(node => `${node.id}:${node.stage ?? '缺省'}`).join(', ');
  const origin = person ? 'birth' : 'origin';
  const isTerminal = (stage: string | undefined) => person
    ? stage === 'death' || stage === 'last-record'
    : stage === 'end' || stage === 'last-record';
  const terminal = stages.findIndex(isTerminal);
  const earliestTerminal = optionalTurningPoint ? 1 : 2;
  if (stages[0] !== origin || terminal < earliestTerminal) {
    const missing: string[] = [];
    if (stages[0] !== origin) missing.push(`第1行(${doc.annals[0]?.id ?? 'a1'})的 stage 须为 ${origin}`);
    if (terminal < 0) missing.push(person ? '须有一行终点 stage（已故填 death，仍在世填 last-record）' : '须有一行终点 stage（end 或 last-record）');
    else if (terminal < earliestTerminal) missing.push(optionalTurningPoint
      ? '须分别记录起源或最早确证与终止或最后确证'
      : person ? '起点与终点之间须有成长(development)与转折(turning-point)'
        : '起点与终点之间须有转折(turning-point)');
    const requirement = person ? '年表须有出生、成长、转折与死亡或最新确证'
      : optionalTurningPoint ? '年表须有最早与最后两条记录' : '年表须有起源、演变和终结或最新确证';
    fail(`${requirement}（当前各行 stage: [${annalStageSummary}]；修正: ${missing.join('；')}）`, 'chronology');
  }
  const terminalStage = stages[terminal]!;
  const middle = stages.slice(1, terminal);
  const trailing = stages.slice(terminal + 1);
  const badMiddle = middle.findIndex(stage => stage !== 'development' && stage !== 'turning-point' && stage !== 'late');
  const missingCore: string[] = [];
  if (person && !middle.includes('development')) missingCore.push('至少一条 development（成长/早年）');
  if (!optionalTurningPoint && !middle.includes('turning-point')) missingCore.push('至少一条 turning-point（关键转折）');
  if (badMiddle >= 0) missingCore.push(`第${badMiddle + 2}行(${doc.annals[badMiddle + 1]?.id ?? ''})的 stage「${middle[badMiddle] ?? '缺省'}」只能是 development / turning-point / late`);
  if (terminalStage === 'last-record' && trailing.length > 0) {
    missingCore.push('在世/现存事相以 last-record 结束全表，其后不要再放节点（已故才接 death 与 legacy）');
  } else if (trailing.some(stage => stage !== 'legacy')) {
    missingCore.push('终结(death/end)之后的所有节点 stage 只能是 legacy');
  }
  if (missingCore.length) {
    fail(`年表缺少必要人生或演变阶段，结局之后只写后世影响（当前 [${annalStageSummary}]；请修正: ${missingCore.join('；')}）`, 'chronology');
  }
  if (!doc.hook.entryId) fail('探索线索须指向一个年表节点');
  const cap = parseWorldTime(anchors.time);
  const normalizeName = (name: string) => name.normalize('NFKC').replace(/\s+/gu, '');
  const registry = readAntiCollisionRegistry(fullWorldBrief);
  const referencePeople = new Map(anchors.people.map(record => [normalizeName(record.name), record]));
  const knownPersonNames = new Set([
    ...referencePeople.keys(),
    ...registry.names.map(normalizeName),
  ]);
  const titleBase = normalizeName(doc.title.split(/[·（(]/u)[0] ?? doc.title);
  if (person && (knownPersonNames.has(normalizeName(doc.title)) || (titleBase.length >= 2 && knownPersonNames.has(titleBase)))) {
    fail('已有角色须沿用原生卒记录，请以原创人物为档案主体', 'world');
  }
  if (person && registry.seats.length) {
    const claimText = `${doc.title}\n${String(doc.dossier.identity ?? '')}`.normalize('NFKC');
    const sovereignMatch = claimText.match(/([^\s，。；（）()]{2,12}?(?:帝国|王国|公国|教廷|教会|议会|学院|公会|骑士团))[^\r\n。；]{0,12}(皇帝|女皇|国王|女王|君主|统治者|教皇|教宗)/u);
    if (sovereignMatch && !/前朝|旧朝|古|灭亡|废止|旁支|外邦|异国/u.test(claimText)) {
      const polity = sovereignMatch[1]!;
      const role = sovereignMatch[2]!;
      const occupied = registry.seats.find(seat =>
        (seat.scope.includes(polity) || seat.record.includes(polity))
        && (seat.record.includes(role) || /统治者|君主/u.test(seat.record)));
      if (occupied && !normalizeName(occupied.record).includes(titleBase)) {
        fail(`世界书已确定「${occupied.scope}」的在任席位（${occupied.record}），不得凭空另编同代在任者，请改为前朝、外邦或未占用席位`, 'world');
      }
    }
  }
  const paths = anchors.places.map(place => splitMvuLocation(place));
  const worldMaterialNorm = buildWorldMaterialCorpus(fullWorldBrief);
  const requirePast = (label: string, date: string, parsed: ReturnType<typeof parseWorldTime>) => {
    if (parsed.era !== cap.era && (eraIndex(parsed.era) === null || eraIndex(cap.era) === null)) fail(`${label} 的纪元无法与当前现世时间比较`, 'chronology');
    if ((compareRedemptionTimes(date, anchors.time) ?? 0) > 0) fail(`${label} 晚于当前现世时间「${anchors.time}」`, 'chronology');
  };
  let previousStart: string | undefined;
  const capEraIndex = eraIndex(cap.era);
  const soleEra = draw.chronology?.eras.length === 1 ? draw.chronology.mainEra : undefined;

  for (const node of doc.annals) {
    if (!node.start && !node.era && soleEra) {
      node.era = soleEra;
      node.start = normalizeShixiangAnnalStart(node.period, soleEra);
      if (!node.start && !node.period.includes(soleEra)) node.period = `${soleEra} · ${node.period}`;
    }
    const time = node.start ? parseWorldTime(node.start) : { era: node.era ?? null, year: null };
    if (node.start) {
      requirePast(`年表 ${node.id}`, node.start, time);
      if (previousStart && (compareRedemptionTimes(node.start, previousStart) ?? 0) < 0) {
        fail(`年表 ${node.id} 早于上一条已知纪年`, 'chronology');
      }
      previousStart = node.start;
    } else if (person) {
      fail(`年表 ${node.id} 缺少可核验的年份，请从已有年表或人物生平补全`, 'chronology');
    } else {
      const index = eraIndex(time.era);
      if (index !== null && capEraIndex !== null && index > capEraIndex) fail(`年表 ${node.id} 晚于当前现世时间「${anchors.time}」`, 'chronology');
      for (const year of extractShixiangYearLabels(node.period)) requirePast(`年表 ${node.id}`, year, parseWorldTime(year));
    }
    if (node.place && !/^(?:地点)?(?:待考|未详|不详|未知)$/u.test(node.place)) {
      const resolvedPlace = resolveAnnalPlace(node.place, paths, worldMaterialNorm);
      if (!resolvedPlace) {
        fail(`年表 ${node.id} 的地点「${node.place}」缺少已检索的上级路径，照可核验地点填写前两层`, 'world');
      }
      node.place = resolvedPlace;
    } else if (person) {
      fail(`年表 ${node.id} 缺少可核验的地点路径`, 'world');
    } else {
      delete node.place;
    }
    if (doc.hook.entryId === node.id && doc.hook.place) doc.hook.place = node.place;
    let end = time;
    if (node.end) {
      const endDate = normalizeShixiangAnnalStart(node.end, time.era);
      if (endDate) {
        node.end = endDate;
        end = parseWorldTime(endDate);
        if ((compareRedemptionTimes(endDate, node.start ?? null) ?? 0) < 0) fail(`年表 ${node.id} 的结束时间早于起点`, 'chronology');
        requirePast(`年表 ${node.id} 的结束时间`, endDate, end);
      } else if (person) fail(`年表 ${node.id} 的结束时间无效`, 'chronology');
      else {
        if (!node.period.includes(node.end)) node.period = `${node.period} 至 ${node.end}`;
        delete node.end;
      }
    }
    for (const name of node.people ?? []) {
      const reference = referencePeople.get(normalizeName(name));
      if (!reference) continue;
      const assessment = assessStagePerson(reference, { start: time, end }, time.era);
      if (assessment.state === 'before-birth' || assessment.state === 'after-death') fail(`年表 ${node.id} 的「${name}」超出已检索的出生、抵达或死亡范围`, 'chronology');
    }
    if (charLength(node.change) > 160) fail(`年表 ${node.id}.change 超过 160 字，请简写该节点的实质变化`);
  }
  if (form === '地点' && Array.isArray(doc.dossier.tenures)) {
    for (const { holder, start, end } of doc.dossier.tenures) {
      if (start) requirePast(`${holder}的任期起点`, start, parseWorldTime(start));
      if (end) requirePast(`${holder}的任期终点`, end, parseWorldTime(end));
      if (start && end && (compareRedemptionTimes(end, start) ?? 0) < 0) {
        fail(`${holder}的任期终点早于起点`, 'chronology');
      }
    }
  }
  if (form === '民俗') {
    const { dossier } = doc;
    for (const [key, label, maxLen] of [
      ['impactScale', '影响范围', 14],
      ['groupShaping', '群体变化', 15],
      ['userOpportunities', '可探索', 18],
    ] as const) {
      const list = dossier[key];
      if (!Array.isArray(list) || !list.length) continue;
      if (list.length > 4) fail(`${label} 标签最多 4 个，请按实际内容保留最有用的短语`);
      for (const chip of list) {
        if (typeof chip !== 'string') continue;
        if (charLength(chip) > maxLen || /[，。；：！？、()（）]/u.test(chip)) {
          fail(`${label} 标签「${chip}」过长或含标点（须为无标点、无前缀的精炼短词条，每条 ≤ ${maxLen} 字）`);
        }
      }
    }
  }
  if (!person) return;
  const { dossier } = doc;
  if (charLength(doc.intro) > 160) fail('intro 最多 160 字，请简写人物的主要看点');
  if (charLength(dossier.identity) > 180) fail('dossier.identity 最多 180 字，请简写人物身份');
  if (charLength(dossier.encounter) > 320) fail('dossier.encounter 最多 320 字，请简写初见印象');
  if (charLength(dossier.background) < 24) fail('dossier.background 至少 24 字，请交代人物的生平底色和本领来由');
  const anchor = doc.annals.find(node => node.id === dossier.anchorId)
    ?? [...doc.annals].reverse().find(node => node.stage === 'death' || node.stage === 'last-record')
    ?? [...doc.annals].reverse().find(node => node.stage !== 'legacy');
  if (!anchor || anchor.stage === 'legacy') fail('人物档案须有可定格的在世/死亡年表节点');
  const profile = (dossier.profile ?? {}) as ShixiangPersonProfile;
  if (!profile.species || !profile.occupation || !profile.level) fail('人物须有世界书种族、职业和等级', 'shape');
  const tier = SHIXIANG_TIER_CHARS[Math.ceil(profile.level! / 4) - 1];
  if (profile.lifeTier !== `第${tier}层级`) fail(`profile.lifeTier 与等级区间不符：Lv.${profile.level} 对应「第${tier}层级」`);
  if (characterTier) {
    if (Math.ceil(profile.level! / 4) !== characterTier) {
      fail(`本炉锁定第 ${characterTier} 生命层级（Lv.${(characterTier - 1) * 4 + 1}–${Math.min(characterTier * 4, 25)}），请填写对应的 profile.level 和 profile.lifeTier`);
    }
    if (draw.quality === 'unique' && !String(dossier.uniqueReason ?? '').trim()) fail('唯一人物须写明何以不可替代');
    for (const key of ['abilities', 'gear']) {
      if ((dossier[key] as unknown[] | undefined)?.some(entry => typeof entry === 'string')) {
        fail(`${key} 须逐项填写名称、品质与效果`, 'shape');
      }
    }
    const ascension = (dossier.ascension ?? []) as ShixiangPersonAscension[];
    if (!isAscensionCompatibleWithTier(ascension, characterTier)) {
      fail('登神长阶能力不符合锁定层级，请按世界书填写主节点实际持有的能力', 'shape');
    }
    if (new Set(ascension.map(entry => entry.name.normalize('NFKC'))).size !== ascension.length) {
      fail('登神长阶的每项能力须有不同名称');
    }
    const anchorIndex = doc.annals.indexOf(anchor!);
    for (const entry of ascension) {
      if (/[༺༻]/u.test(entry.name)) fail('登神长阶的能力名称须用普通名称，༺༻只用于法则源质');
      const index = doc.annals.findIndex(node => node.id === entry.entryId);
      if (index < 0 || index > anchorIndex) fail(`「${entry.name}」须关联主节点或更早的取得事件`);
    }
  }
  const age = normalizePersonAge(profile.ageAtAnchor, doc.annals[0]!.start!, anchor!.start!);
  if (age === undefined) delete profile.ageAtAnchor;
  else profile.ageAtAnchor = age;
  const stats = profile.stats;
  if (stats) {
    const points = SHIXIANG_PERSON_ATTRIBUTES.map(([key]) => stats.attributes[key]);
    if (points.reduce((sum, value) => sum + value.base, 0) > 25) fail('五维基础点数合计不能超过 25');
    const allocatedSum = points.reduce((sum, value) => sum + value.allocated, 0);
    if (allocatedSum !== profile.level! - 1) fail(`五维分配点数合计须等于等级减 1（当前合计 ${allocatedSum}，Lv.${profile.level} 应为 ${profile.level! - 1}）`);
    const { resources } = shixiangPersonNumbers(stats, profile.level!);
    if (resources && Object.values(resources).some(value => !Number.isFinite(value))) fail('主节点资源上限必须是有限数值');
  }
}

function validateHistoryChronologyAnchors(doc: ShixiangDocument, form?: ShixiangForm): void {
  const requiredYears = extractRequiredAnnalYears(doc.annals);
  if (!requiredYears.length) return;
  const embedded = new Set(extractShixiangYearLabels(doc.history));
  const matchedCount = requiredYears.filter(year => embedded.has(year)).length;
  const minRequired = form === '民俗' ? 1 : Math.min(2, requiredYears.length);
  if (matchedCount < minRequired) {
    const missing = requiredYears.filter(year => !embedded.has(year)).slice(0, 3);
    throw new Error(
      `叙事正文 history 缺少与年表对应的阿拉伯数字纪年（须在句中自然流畅嵌入至少 ${minRequired} 个如 ${missing.join('、')}，格式严格为 xx纪元xxx年，不可每段开头机械报年）`,
    );
  }
}

/**
 * 事相工作流：报价冻结 -> 保存操作与手牌快照 -> 构想并直出流畅中文与年份嵌入校验 -> 归档入馆。
 * 同 operationId 的已生成操作直接读回，不重抽；模型失败不扣费，重试沿用同一 draw。
 */
export class ShixiangService {
  private readonly deps: ShixiangServiceDeps;
  constructor(deps: ShixiangServiceDeps) { this.deps = deps; }
  private now() { return this.deps.now?.() ?? Date.now(); }

  async quote(cardIds: string[], priceTierOrMax: ShixiangPriceTier | number = 'mid', maxHand = SHIXIANG_MAX_HAND_DEFAULT): Promise<ShixiangQuoteResult> {
    const maxHandValue = typeof priceTierOrMax === 'number' ? priceTierOrMax : maxHand;
    const namespace = this.deps.namespace();
    const all = await this.deps.cards.cards(namespace);
    const byId = new Map(all.map(card => [card.id, card]));
    const unique = [...new Set(cardIds)];
    if (unique.length !== cardIds.length) throw new Error('手牌中存在重复卡 ID');
    const cards = unique.map(id => {
      const card = byId.get(id);
      if (!card) throw new Error(`因果卡不存在或属于其他聊天: ${id}`);
      return card;
    });
    const lifeTier = normalizeLifeTier(this.deps.readLifeTier());
    const quote = buildQuote({ cards, lifeTier, priceTier: 'mid', freeQuality: true, maxHand: maxHandValue });
    return { quote: { ...quote, price: 0 }, cards, balance: null, lifeTier };
  }

  async forge(input: ShixiangForgeInput, assertCurrent = () => {}): Promise<ShixiangForgeResult> {
    const namespace = this.deps.namespace();
    const existing = (await this.deps.repository.operations(namespace)).find(item => item.id === input.operationId);
    if (existing && (existing.status === 'paid' || existing.status === 'ready')) {
      const exhibit = (await this.deps.repository.exhibits(namespace)).find(item => item.operationId === input.operationId);
      if (exhibit) return { operation: existing, exhibit, repaired: false };
      throw new Error('付款回执已存在但展品缺失，请按回执恢复归档');
    }
    const quoted = existing
      ? { quote: existing.quote, cards: existing.cardsSnapshot.map(card => AlchemyCardSchema.parse(card)) }
      : await this.quote(input.cardIds, input.maxHand);
    assertCurrent();
    const previousDraw = existing?.draw ?? drawShixiang(quoted.quote, input.random);
    const creativeDirection = input.creativeDirection?.trim();
    const chronology = previousDraw.chronology ?? (this.deps.readWorldTime
      ? drawShixiangChronology(
        { form: previousDraw.randomForm, quality: previousDraw.randomQuality },
        await this.deps.readWorldTime(),
        creativeDirection,
      )
      : undefined);
    assertCurrent();
    const fallbackCustom = previousDraw.form === '民俗'
      ? drawShixiangCustom({ form: previousDraw.randomForm, quality: previousDraw.randomQuality })
      : undefined;
    const formDraw: ShixiangDraw = previousDraw.form === '民俗'
      ? {
          ...previousDraw,
          custom: {
            ...fallbackCustom,
            ...previousDraw.custom,
            cadence: previousDraw.custom?.cadence ?? fallbackCustom!.cadence,
          },
        }
      : previousDraw.form === '信仰' && !previousDraw.faith
        ? { ...previousDraw, faith: drawShixiangFaith({ form: previousDraw.randomForm, quality: previousDraw.randomQuality }) }
        : previousDraw;
    const organization = formDraw.organization ?? (formDraw.form === '组织'
      ? drawShixiangOrganization({ form: formDraw.randomForm, quality: formDraw.randomQuality })
      : undefined);
    const nature = formDraw.nature ?? (formDraw.form === '生物' || formDraw.form === '地点'
      ? drawShixiangNature(formDraw.form, { form: formDraw.randomForm, quality: formDraw.randomQuality })
      : undefined);
    const draw = {
      ...formDraw,
      ...(chronology ? { chronology } : {}),
      ...(organization ? { organization } : {}),
      ...(nature ? { nature } : {}),
    };
    const baseOperation: ShixiangOperationRecord = {
      id: input.operationId, namespace, status: 'generated', quote: quoted.quote, draw,
      cardsSnapshot: quoted.cards, createdAt: existing?.createdAt ?? this.now(),
    };
    await this.deps.repository.saveOperation(baseOperation);

    const expectedCards = new Set(quoted.cards.map(card => card.id));
    const validateFusion = (doc: ShixiangDocument) => {
      const fused = new Set(doc.fusion.map(item => item.cardId));
      for (const card of quoted.cards) {
        if (!fused.has(card.id)) throw new ShixiangRepairError(`每张投入卡必须参与塑形，缺少: ${card.name}`, 'cards');
      }
      for (const cardId of fused) if (!expectedCards.has(cardId)) throw new ShixiangRepairError(`fusion 引用了未投入的卡: ${cardId}`, 'cards');
    };
    let document: ShixiangDocument;
    let worldContext: ShixiangWorldContext = { text: '' };
    let repaired = false;
    try {
      worldContext = this.deps.readWorldContext
        ? await this.deps.readWorldContext(quoted.cards, draw.form, draw, creativeDirection)
        : { text: await this.deps.readWorldBrief(quoted.cards, draw.form, draw, creativeDirection) };
      const fullWorldBrief = worldContext.text;
      assertCurrent();
      const anchors = readAnchors(fullWorldBrief);
      const evidenceLine = fullWorldBrief.split('\n').find(entry => entry.startsWith('证据定位：'));
      const evidenceBrief = evidenceLine ? evidenceLine.slice('证据定位：'.length).trim() : undefined;
      const worldBrief = evidenceLine
        ? fullWorldBrief.split('\n').filter(entry => entry !== evidenceLine).join('\n').replace(/\n{3,}/gu, '\n\n')
        : fullWorldBrief;
      const promptInput: Parameters<typeof buildShixiangPrompt>[0] = {
        form: draw.form, quality: draw.quality, powerGrade: draw.powerGrade, characterTier: draw.characterTier, price: quoted.quote.price,
        custom: draw.custom,
        faith: draw.faith,
        organization: draw.organization,
        nature: draw.nature,
        chronology: draw.chronology,
        cards: quoted.cards.map(promptCard), worldBrief, evidenceBrief,
        ...(worldContext.escapeBlocks?.length ? { worldEscapeBlocks: worldContext.escapeBlocks } : {}),
        ...(creativeDirection ? { creativeDirection } : {}),
        random: { form: draw.randomForm, quality: draw.randomQuality },
      };
      const prompt = buildShixiangPrompt(promptInput);
      const verifiedPlaceTerms = draw.form === '生物' || draw.form === '地点'
        ? anchors.places.flatMap(place => [place, ...splitMvuLocation(place)])
        : [];
      const prose = {
        prosePaths: exhibitProsePaths(draw.form),
        proseNamePaths: EXHIBIT_PROSE_NAMES[draw.form],
        proseProtectedTerms: draw.form === '仪式'
          ? [...(worldContext.protectedTerms ?? []), 'C0', 'C1', 'C2', 'C3', 'DC', 'd20', 'HP', 'MP', 'SP']
          : verifiedPlaceTerms.length ? [...(worldContext.protectedTerms ?? []), ...verifiedPlaceTerms] : worldContext.protectedTerms,
        proseGroup: crypto.randomUUID(),
        toolSchemaId: shixiangToolSchemaIdForForm(draw.form),
      };
      const buildJapanesePrompt = () => buildShixiangPrompt(promptInput, true);
      const validate = (raw: string) => {
        let result: ShixiangDocument;
        try {
          result = parseShixiangDocument(parseModelJson(raw, prose.toolSchemaId), draw.form);
        } catch (cause) {
          throw new ShixiangRepairError(formatValidationError(cause), 'shape');
        }
        if (draw.custom) {
          const cadence = normalizeCustomCadence(draw.custom.cadence) ?? draw.custom.cadence;
          const category = draw.custom.category?.trim();
          result.subtypes = category
            ? [category, cadence]
            : [cadence];
        }
        reconcileFusionCards(result, quoted.cards);
        validateFusion(result);
        reconcileWorldClaimsAndRefs(result, fullWorldBrief);
        reconcileHookAndPersonAnchors(result, draw.form, draw.characterTier);
        validateShixiangHistory(result, draw, anchors, fullWorldBrief);
        validateHistoryChronologyAnchors(result, draw.form);
        return result;
      };
      let skippedTranslationOnLastCall = false;
      /** 译前仅核验与语言无关的硬结构与锁定层级，避免废稿白译，也不误伤日文汉字或长度。 */
      const shouldTranslateDraft = (draftRaw: string): boolean => {
        try {
          const parsed = parseShixiangDocument(parseModelJson(draftRaw, prose.toolSchemaId), draw.form);
          reconcileFusionCards(parsed, quoted.cards);
          validateFusion(parsed);
          if (!hasValidAnnalStages(parsed, draw.form)) {
            skippedTranslationOnLastCall = true;
            return false;
          }
          reconcileHookAndPersonAnchors(parsed, draw.form, draw.characterTier, true);
          if (draw.form === '人物') {
            const profile = (parsed.dossier.profile ?? {}) as ShixiangPersonProfile;
            if (!profile.species || !profile.occupation || !profile.level) {
              skippedTranslationOnLastCall = true;
              return false;
            }
            if (draw.characterTier) {
              const ascension = (parsed.dossier.ascension ?? []) as ShixiangPersonAscension[];
              if (Math.ceil(profile.level / 4) !== draw.characterTier || !isAscensionCompatibleWithTier(ascension, draw.characterTier)) {
                skippedTranslationOnLastCall = true;
                return false;
              }
            }
          }
          skippedTranslationOnLastCall = false;
          return true;
        } catch {
          skippedTranslationOnLastCall = true;
          return false;
        }
      };
      let raw: string;
      try {
        skippedTranslationOnLastCall = false;
        raw = await this.deps.generator.generate('alchemy', `${prompt.system}\n\n${prompt.user}`, {
          ...prose, progressLabel: '生成事相',
          escapeBlocks: prompt.escapeBlocks,
          shouldTranslateDraft,
          buildJapanesePrompt: () => {
            const draft = buildJapanesePrompt();
            return `${draft.system}\n\n${draft.user}`;
          },
        });
      } catch (firstGenError) {
        if (toGenerationFailureEnvelope(firstGenError).code !== GENERATION_ERROR_CODES.CONTENT_BLOCKED) {
          throw firstGenError;
        }
        // 内容审核误拦兜底：事相只需抽取抽象气质，剥离原始敏感引文并以冷静史志旁观笔法重跑一次。
        repaired = true;
        const safeInput: Parameters<typeof buildShixiangPrompt>[0] = {
          form: draw.form, quality: draw.quality, powerGrade: draw.powerGrade, characterTier: draw.characterTier, price: quoted.quote.price,
          custom: draw.custom,
          faith: draw.faith,
          organization: draw.organization,
          nature: draw.nature,
          chronology: draw.chronology,
          cards: quoted.cards.map(promptCard),
          worldBrief,
          evidenceBrief,
          ...(worldContext.escapeBlocks?.length ? { worldEscapeBlocks: worldContext.escapeBlocks } : {}),
          ...(creativeDirection ? { creativeDirection } : {}),
          random: { form: draw.randomForm, quality: draw.randomQuality },
        };
        const safePrompt = buildShixiangPrompt(safeInput);
        const gentleHint = '【史志降敏保底】请严格采用冷静、克制的博物志与史料编年旁观笔法，略去直观血腥或刺激场面细节，以侧写和世事因果替代，完成规定 JSON 输出。';
        skippedTranslationOnLastCall = false;
        raw = await this.deps.generator.generate('alchemy', `${safePrompt.system}\n\n${gentleHint}\n\n${safePrompt.user}`, {
          ...prose, progressLabel: '克制笔法重试事相',
          escapeBlocks: safePrompt.escapeBlocks,
          shouldTranslateDraft,
          buildJapanesePrompt: () => {
            const draft = buildShixiangPrompt(safeInput, true);
            return `${draft.system}\n\n${gentleHint}\n\n${draft.user}`;
          },
        });
      }
      assertCurrent();
      let currentRaw = raw;
      let lastError: unknown;
      let validDoc: ShixiangDocument | undefined;
      try {
        validDoc = validate(currentRaw);
      } catch (firstError) {
        lastError = firstError;
        repaired = true;
        for (let attempt = 0; attempt < 2 && !validDoc; attempt++) {
          const repairInput = {
            error: formatValidationError(lastError),
            draft: currentRaw,
            material: lastError instanceof ShixiangRepairError ? lastError.material : undefined,
          };
          // 原稿若已在中文阶段，则对齐传记/墟境修复约定直接修中文 JSON，不再重走日文起稿与二次翻译；
          // 若上轮因译前硬结构拦截而跳过翻译（草稿仍为日文），才继续沿用日文修复并在过门后翻译一次。
          const repairInJapanese = skippedTranslationOnLastCall;
          skippedTranslationOnLastCall = false;
          const baseRepairPrompt = buildShixiangRepairPrompt(promptInput, repairInput);
          const chineseRepairPrompt = repairInJapanese
            ? `${baseRepairPrompt}\n\n注：若上方待修草稿仍为日文，请在修复同时将全部正文与名称字段译为自然流畅的中文，切勿保留未译日文。`
            : baseRepairPrompt;
          const repair = await this.deps.generator.generate('alchemy', chineseRepairPrompt, repairInJapanese
            ? {
                ...prose, progressLabel: attempt === 0 ? '修复事相' : '复核修复事相',
                shouldTranslateDraft,
                buildJapanesePrompt: () => buildShixiangRepairPrompt(promptInput, repairInput, true),
              }
            : {
                toolSchemaId: prose.toolSchemaId,
                progressLabel: attempt === 0 ? '修复事相' : '复核修复事相',
              });
          assertCurrent();
          currentRaw = repair;
          try {
            validDoc = validate(currentRaw);
          } catch (nextError) {
            lastError = nextError;
          }
        }
      }
      if (!validDoc) throw lastError;
      document = validDoc;
      if (draw.form === '人物' && charLength(document.history) > PERSON_HISTORY_MAX) {
        const revision = await this.deps.generator.generate('alchemy', buildPersonHistoryRevision(document.history, document.annals), {
          progressLabel: '精简人物生平',
          toolSchemaId: 'eyon.shixiang.history-revision.v1',
        });
        assertCurrent();
        const value = parseModelJson(revision, 'eyon.shixiang.history-revision.v1') as { history?: unknown } | null;
        const history = typeof value?.history === 'string' ? value.history.trim() : '';
        if (!history || charLength(history) > PERSON_HISTORY_MAX) {
          throw new Error(`人物生平精简后仍未达到篇幅要求（最多 ${PERSON_HISTORY_MAX} 字），请重试炼成`);
        }
        const revised = { ...document, history };
        try {
          validateHistoryChronologyAnchors(revised, draw.form);
          document = revised;
          repaired = true;
        } catch {
          // 原稿已核对，精简遗漏正文纪年时保留原稿。
        }
      }
    } catch (cause) {
      await this.deps.repository.saveOperation({ ...baseOperation, status: 'pending', createdAt: baseOperation.createdAt });
      throw cause;
    }

    const createdAt = this.now();
    const canonBindings = worldContext.canonResolvedView
      ? buildArtifactCanonBindingsSafely({
          artifactType: 'shixiang',
          artifactId: input.operationId,
          view: worldContext.canonResolvedView,
          branch: worldContext.canonBranch,
          units: shixiangBindingUnits(
            document,
            worldContext.passages ?? [],
            worldContext.extraDependencies,
          ),
          createdAt,
        })
      : [];

    const exhibit: ShixiangExhibit = {
      id: input.operationId, namespace, operationId: input.operationId, status: 'ready',
      control: {
        operationId: input.operationId, form: draw.form, quality: draw.quality, powerGrade: draw.powerGrade,
        ...(draw.characterTier ? { characterTier: draw.characterTier } : {}), price: 0,
        policyVersion: quoted.quote.recipeVersion === 'shixiang-recipe-v1' ? 'shixiang-free-v1' : 'shixiang-free-v2',
      },
      document, quote: quoted.quote, draw, cardsSnapshot: quoted.cards,
      ...(canonBindings.length ? { canonBindings } : {}),
      createdAt,
    };
    await this.deps.repository.saveExhibit(exhibit);
    const operation: ShixiangOperationRecord = { ...baseOperation, status: 'ready', exhibitId: exhibit.id };
    await this.deps.repository.saveOperation(operation);
    return { operation, exhibit, repaired };
  }

  async exhibits(): Promise<ShixiangExhibit[]> {
    return this.deps.repository.exhibits(this.deps.namespace());
  }

  async deleteExhibit(id: string, assertCurrent = () => {}): Promise<void> {
    const namespace = this.deps.namespace();
    const exhibit = (await this.deps.repository.exhibits(namespace)).find(item => item.id === id);
    assertCurrent();
    if (!exhibit || !['ready', 'paid'].includes(exhibit.status)) throw new Error('只能删除已入馆藏品');
    await this.deps.repository.deleteExhibit(namespace, id);
  }
}
