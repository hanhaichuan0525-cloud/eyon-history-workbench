import type { GenerationAdapter } from '../adapters/host.ts';
import type { GenealogyContextAssembler } from '../core/context.ts';
import type { WorkbenchCommand } from '../core/commands.ts';
import type { WorkbenchNamespace } from '../core/namespace.ts';
import { namespaceKey } from '../core/namespace.ts';
import {
  buildGenealogyApiPrompt,
  buildGenealogyProfileTopUpPrompt,
  buildGenealogyRepairPrompt,
  type GenealogyRuleSet,
} from '../prompts/genealogy.ts';
import { parseRecoverableJsonObject } from '../core/json.ts';
import { extractProtectedProperTerms } from '../prompts/proseDraft.ts';
import {
  GenealogyGenerationInputSchema,
  type GenealogyGenerationInput,
} from '../schemas/genealogy.ts';
import {
  genealogyRecordKey,
  type GenealogyRecord,
  type GenealogyRepository,
} from '../storage/genealogies.ts';
import {
  GenealogyValidationError,
  isGenealogyDraftTranslatable,
  parseAndValidateGenealogy,
} from '../validators/genealogy.ts';
import {
  buildArtifactCanonBindingsSafely,
  genealogyBindingUnits,
} from '../core/artifactCanonBinding.ts';
import { buildGenealogyEvidenceRoster, captureGenealogyLocalEvidence } from '../core/genealogyEvidence.ts';
import type { CanonRepository } from '../storage/canon.ts';

export interface GenealogyRequestIdentity {
  namespace: WorkbenchNamespace;
  triggerMessageId: number;
  triggerTextHash: string;
  triggerSwipeId: number | null;
  lifecycleEpoch: number;
}

const GENEALOGY_PROSE_PATHS = [
  'nodes.*.summary', 'nodes.*.profile.personality', 'nodes.*.profile.lifeExperience', 'referenceSummary.brief',
  'nodes.*.identities.*', 'nodes.*.professions.*', 'nodes.*.relationToFocus', 'edges.*.label',
] as const;

export interface GenealogyWorkflowDependencies {
  contextAssembler: GenealogyContextAssembler;
  generator: GenerationAdapter;
  repository: GenealogyRepository;
  rules: GenealogyRuleSet;
  createRequestId(): string;
  now(): number;
  assertCurrent(identity: GenealogyRequestIdentity): Promise<void>;
  canonRepository?: CanonRepository;
}

export class GenealogyWorkflow {
  private readonly dependencies: GenealogyWorkflowDependencies;

  constructor(dependencies: GenealogyWorkflowDependencies) {
    this.dependencies = dependencies;
  }

  async generate(
    command: WorkbenchCommand,
    rawInput: GenealogyGenerationInput,
    identity: GenealogyRequestIdentity,
  ): Promise<GenealogyRecord> {
    if (command.type !== 'genealogy.generate') {
      throw new Error('Genealogy workflow received a different command type');
    }
    const input = GenealogyGenerationInputSchema.parse(rawInput);
    const requestId = this.dependencies.createRequestId();
    const context = await this.dependencies.contextAssembler.assemble({
      requestId,
      namespace: identity.namespace,
      triggerMessageId: identity.triggerMessageId,
      directive: command.raw || `宗族谱系 ${input.focusCharacter.name}`,
    });
    if (
      namespaceKey(context.scope) !== namespaceKey(identity.namespace)
      || context.scope.triggerMessageId !== identity.triggerMessageId
    ) {
      throw new Error('Genealogy context belongs to a different chat request');
    }
    // 检索摘录是模型证据，不是MVU完整名册；已有族谱占用预算不能剥夺当前人物准入。
    // 旧装配器兼容摘录；生产装配器总是提供完整名册（包括空名单）。
    const focusSource = (context.currentMvuCharacters ?? context.characterContext).find(source =>
      source.sourceId === `mvu-character:${input.focusCharacter.mvuId}`
      || normalize(source.title) === normalize(input.focusCharacter.name)
    );
    if (!focusSource) {
      throw new Error('只有当前聊天MVU关系列表中的人物可以建立族谱');
    }

    const promptInput = {
      requestId,
      directive: command.raw || `宗族谱系 ${input.focusCharacter.name}`,
      generationInput: input,
      context,
      rules: this.dependencies.rules,
    };
    const prompt = buildGenealogyApiPrompt(promptInput);
    const prose = {
      prosePaths: GENEALOGY_PROSE_PATHS, proseGroup: requestId,
      proseProtectedTerms: extractProtectedProperTerms({
        sources: context.sourceIndex ?? [],
        names: [input.focusCharacter.name, ...(input.focusCharacter.aliases ?? [])],
      }),
      responseSelector: { schema: 'eyon.genealogy.v2', discriminators: { requestId } },
      shouldTranslateDraft: (draftRaw: string) => isGenealogyDraftTranslatable(draftRaw, { requestId, input }),
    };
    await this.dependencies.assertCurrent(identity);
    const rawResult = await this.dependencies.generator.generate('genealogy', prompt, {
      ...prose, progressLabel: '正在构建人物与家庭关系',
      buildJapanesePrompt: () => buildGenealogyApiPrompt(promptInput, true),
    });
    await this.dependencies.assertCurrent(identity);
    const validationWarnings: string[] = [];
    const onWarning = (warning: string) => { if (validationWarnings.length < 64) validationWarnings.push(warning); };
    let result;
    try {
      result = parseAndValidateGenealogy(rawResult, {
        onWarning,
        requestId,
        input,
        context,
        directive: command.raw || `宗族谱系 ${input.focusCharacter.name}`,
      });
    } catch (error) {
      if (!isRepairableGenealogyError(error)) throw error;
      // 只缺个别人物的 profile 时，先走局部补写：不重掷整棵树，请求体也小得多。
      const topped = await this.tryProfileTopUp(rawResult, identity, {
        requestId,
        input,
        context,
        directive: command.raw || `宗族谱系 ${input.focusCharacter.name}`,
        onWarning,
      });
      if (topped) {
        result = topped;
      } else {
        const repairInput = {
          validationError: summarizeValidationError(error),
          requestId,
          directive: command.raw || `宗族谱系 ${input.focusCharacter.name}`,
          generationInput: input,
          context,
          rules: this.dependencies.rules,
        };
        const repairPrompt = buildGenealogyRepairPrompt(repairInput);
        await this.dependencies.assertCurrent(identity);
        const repairedResult = await this.dependencies.generator.generate(
          'genealogy',
          repairPrompt,
          {
            ...prose, progressLabel: '正在修订人物与关系位置',
            buildJapanesePrompt: () => buildGenealogyRepairPrompt(repairInput, true),
          },
        );
        result = parseAndValidateGenealogy(repairedResult, {
          onWarning,
          requestId,
          input,
          context,
          directive: command.raw || `宗族谱系 ${input.focusCharacter.name}`,
        });
      }
    }

    await this.dependencies.assertCurrent(identity);
    const createdAt = this.dependencies.now();
    const canonBindings = buildArtifactCanonBindingsSafely({
      artifactType: 'genealogy',
      artifactId: requestId,
      view: context.evidenceBundle.canonResolvedView,
      branch: await loadCanonBranchSafely(
        this.dependencies.canonRepository,
        identity.namespace,
      ),
      units: genealogyBindingUnits(
        result,
        buildGenealogyEvidenceRoster(input, context),
      ),
      createdAt,
    });
    const record: GenealogyRecord = {
      key: genealogyRecordKey(identity.namespace, requestId),
      namespace: identity.namespace,
      requestId,
      triggerMessageId: identity.triggerMessageId,
      triggerTextHash: identity.triggerTextHash,
      triggerSwipeId: identity.triggerSwipeId,
      sourceHash: context.sourceHash,
      input,
      result,
      localEvidence: captureGenealogyLocalEvidence(result, context),
      ...(validationWarnings.length ? { validationWarnings } : {}),
      ...(canonBindings.length > 0 ? { canonBindings } : {}),
      createdAt,
    };
    await this.dependencies.repository.save(record);
    return record;
  }

  /**
   * 局部补写：只缺个别人物 profile 时，发一条很短的小请求补齐并重新校验。
   * 整树大面积缺失、或补写后仍不过，都返回 null 交给原有的整体修复。
   */
  private async tryProfileTopUp(
    rawResult: string,
    identity: GenealogyRequestIdentity,
    args: {
      requestId: string;
      input: GenealogyGenerationInput;
      context: Parameters<typeof parseAndValidateGenealogy>[1]['context'];
      directive: string;
      onWarning(warning: string): void;
    },
  ): Promise<ReturnType<typeof parseAndValidateGenealogy> | null> {
    const missing = listMissingProfiles(rawResult);
    if (!missing || !missing.entries.length) return null;
    // 过半缺失说明模型整体没写 profile，整树修复更可靠。
    if (missing.entries.length * 2 >= missing.total) return null;
    try {
      await this.dependencies.assertCurrent(identity);
      const reply = await this.dependencies.generator.generate(
        'genealogy',
        buildGenealogyProfileTopUpPrompt({
          requestId: args.requestId,
          people: missing.entries.map(entry => ({
            name: entry.name,
            isFocus: entry.isFocus,
            ...(entry.generation !== undefined ? { generation: entry.generation } : {}),
            ...(entry.identities?.length ? { identities: entry.identities } : {}),
            ...(entry.professions?.length ? { professions: entry.professions } : {}),
            ...(entry.relationToFocus ? { relationToFocus: entry.relationToFocus } : {}),
            ...(entry.summary ? { summary: entry.summary } : {}),
          })),
        }),
        {
          progressLabel: '正在补写人物侧写',
          toolSchemaId: 'eyon.genealogy.profile-topup.v1',
        },
      );
      await this.dependencies.assertCurrent(identity);
      const merged = mergeProfileTopUp(rawResult, reply);
      if (!merged) return null;
      return parseAndValidateGenealogy(merged, {
        onWarning: args.onWarning,
        requestId: args.requestId,
        input: args.input,
        context: args.context,
        directive: args.directive,
      });
    } catch (error) {
      if (isCancellationLike(error)) throw error;
      return null;
    }
  }
}

function isCancellationLike(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /cancelled|chat changed|已停止/ui.test(message);
}

async function loadCanonBranchSafely(
  repository: CanonRepository | undefined,
  namespace: WorkbenchNamespace,
) {
  if (!repository) return undefined;
  try {
    return await repository.getBranch(namespace);
  } catch {
    return undefined;
  }
}

function isRepairableGenealogyError(
  error: unknown,
): error is GenealogyValidationError {
  if (!(error instanceof GenealogyValidationError)) return false;
  return [
    'JSON_PARSE_FAILED',
    'SCHEMA_INVALID',
    'CONTEXT_ECHO',
    'REQUEST_MISMATCH',
    'FOCUS_MISMATCH',
    'DEPTH_MISMATCH',
    'PROFILE_REQUIRED',
    'CHRONOLOGY_INVALID',
  ].includes(error.code);
}

function normalize(value: string): string {
  return value.normalize('NFKC').replace(/\s+/gu, '').trim();
}

function summarizeValidationError(error: GenealogyValidationError): string {
  if (error.code === 'CONTEXT_ECHO') return `${error.code}: ${error.message}`;
  if (['PROFILE_REQUIRED', 'CHRONOLOGY_INVALID'].includes(error.code)) {
    return `${error.code}: ${error.message}`;
  }
  if (error.code === 'SCHEMA_INVALID') {
    const compact = error.message.replace(/\s+/gu, ' ').trim();
    return compact
      ? `${error.code}: ${compact.slice(0, 800)}`
      : `${error.code}: 上一次结果不符合 eyon.genealogy.v2 的固定结构`;
  }
  return `${error.code}: 上一次结果不符合 eyon.genealogy.v2 的固定结构`;
}

/** 与 validators/ensureRawProfiles 相同的字段接受范围：嵌套 profile 或扁平同义字段。 */
const PROFILE_PERSONALITY_KEYS = ['personality', 'character', 'traits', '性格'] as const;
const PROFILE_EXPERIENCE_KEYS = ['lifeExperience', 'life_experience', 'experience', 'biography', 'bio', '经历', '生平'] as const;

function profileText(record: Record<string, unknown>, key: string): string {
  return typeof record[key] === 'string' ? (record[key] as string).trim() : '';
}

function hasAnyProfileText(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return keys.some(key => profileText(record, key).length > 0);
}

export interface MissingProfileEntry {
  index: number;
  name: string;
  isFocus: boolean;
  generation?: number;
  identities?: string[];
  professions?: string[];
  relationToFocus?: string;
  summary?: string;
}

/**
 * 读取粗糙草稿里缺 profile 的人物。
 * 返回 null 表示草稿本身不可解析，交给整体修复；返回空 entries 表示不缺。
 */
export function listMissingProfiles(raw: string): { total: number; entries: MissingProfileEntry[] } | null {
  let parsed: unknown;
  try {
    parsed = parseRecoverableJsonObject(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const nodes = (parsed as Record<string, unknown>).nodes;
  if (!Array.isArray(nodes) || !nodes.length) return null;
  const entries: MissingProfileEntry[] = [];
  nodes.forEach((node, index) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      entries.push({ index, name: '', isFocus: false });
      return;
    }
    const record = node as Record<string, unknown>;
    const profile = record.profile && typeof record.profile === 'object' && !Array.isArray(record.profile)
      ? record.profile as Record<string, unknown>
      : null;
    const hasPersonality = Boolean(profile && profileText(profile, 'personality'))
      || hasAnyProfileText(record, PROFILE_PERSONALITY_KEYS);
    const hasExperience = Boolean(
      profile && (profileText(profile, 'lifeExperience') || profileText(profile, 'life_experience')
        || profileText(profile, 'experience') || profileText(profile, 'biography') || profileText(profile, 'bio')),
    ) || hasAnyProfileText(record, PROFILE_EXPERIENCE_KEYS);
    if (hasPersonality && hasExperience) return;
    entries.push({
      index,
      name: profileText(record, 'name'),
      isFocus: record.isFocus === true,
      ...(typeof record.generation === 'number' ? { generation: record.generation } : {}),
      ...(Array.isArray(record.identities) ? { identities: record.identities.filter((value): value is string => typeof value === 'string') } : {}),
      ...(Array.isArray(record.professions) ? { professions: record.professions.filter((value): value is string => typeof value === 'string') } : {}),
      ...(profileText(record, 'relationToFocus') ? { relationToFocus: profileText(record, 'relationToFocus') } : {}),
      ...(profileText(record, 'summary') ? { summary: profileText(record, 'summary') } : {}),
    });
  });
  return { total: nodes.length, entries };
}

/** 把补写结果合并回草稿；按名字优先、序号兜底匹配。返回新的 JSON 文本，失败时为 null。 */
export function mergeProfileTopUp(raw: string, reply: string): string | null {
  let draft: unknown;
  let patch: unknown;
  try {
    draft = parseRecoverableJsonObject(raw);
    patch = parseRecoverableJsonObject(reply);
  } catch {
    return null;
  }
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) return null;
  const nodes = (draft as Record<string, unknown>).nodes;
  if (!Array.isArray(nodes)) return null;
  const profiles = patch && typeof patch === 'object' && !Array.isArray(patch)
    ? (patch as Record<string, unknown>).profiles
    : null;
  if (!Array.isArray(profiles) || !profiles.length) return null;

  const normalize = (value: string) => value.normalize('NFKC').replace(/\s+/gu, '').toLocaleLowerCase('zh-CN');
  const byName = new Map<string, { personality: string; lifeExperience: string }>();
  const positional: Array<{ personality: string; lifeExperience: string }> = [];
  for (const item of profiles) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const personality = profileText(record, 'personality');
    const lifeExperience = profileText(record, 'lifeExperience') || profileText(record, 'life_experience');
    if (!personality || !lifeExperience) continue;
    const name = profileText(record, 'name');
    if (name) byName.set(normalize(name), { personality, lifeExperience });
    positional.push({ personality, lifeExperience });
  }
  if (!byName.size && !positional.length) return null;

  const missing = listMissingProfiles(raw)?.entries ?? [];
  const missingIndexes = new Set(missing.map(entry => entry.index));
  let applied = 0;
  nodes.forEach((node, index) => {
    if (!missingIndexes.has(index)) return;
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;
    const record = node as Record<string, unknown>;
    const name = profileText(record, 'name');
    const next = (name ? byName.get(normalize(name)) : undefined) ?? positional[applied];
    if (!next) return;
    applied += 1;
    const existing = record.profile && typeof record.profile === 'object' && !Array.isArray(record.profile)
      ? record.profile as Record<string, unknown>
      : {};
    record.profile = {
      ...existing,
      personality: next.personality,
      lifeExperience: next.lifeExperience,
    };
  });
  return applied ? JSON.stringify(draft) : null;
}
