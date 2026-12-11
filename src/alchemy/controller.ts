import { namespaceKey, recordKey, type WorkbenchNamespace } from '../core/namespace.ts';
import { stripTranslationDraftCommentsFromValue } from '../core/json.ts';
import type { HostAdapter, GenerationAdapter } from '../adapters/host.ts';
import type { TavernRuntime } from '../runtime/contracts.ts';
import type { TavernDataBindings } from '../runtime/tavernHost.ts';
import type { BiographyRepository, BiographyRecord } from '../storage/biographies.ts';
import { fingerprintText } from '../runtime/transactionIdentity.ts';
import { readCurrentPlayerName } from '../runtime/displayText.ts';
import type { AlchemyRepository } from './repository.ts';
import { ShixiangService } from './shixiangService.ts';
import { assessShixiangExhibitCanon, type ShixiangExhibit, type ShixiangRepository } from './shixiangRepository.ts';
import type { ShixiangForgeInput, ShixiangForgeResult, ShixiangQuoteResult } from './shixiangService.ts';
import {
  resolveExplicitLampMode,
  type MemoryLampMode,
  type RuinCharacterReferenceRepository,
  type RuinShixiangReference,
} from '../storage/ruinReferences.ts';
import type { AlchemySourceBinding } from './model.ts';
import { prepareAlchemyExtractionSource } from './extractionSource.ts';
import { buildAlchemyCardPrompt } from './cardPrompts.ts';
import { ALCHEMY_CARD_CATEGORIES, ALCHEMY_CARDS_PER_SOURCE, cardKey, normalizeCardName, type AlchemyCard } from './cards.ts';
import type { AlchemyCollection, AlchemyWorkbenchApi, AlchemySnapshot, AlchemySourceOption } from './contracts.ts';
import type { AlchemyContextEvidenceResult, AlchemyContextInput } from './context.ts';
import type { AlchemyProvenance } from './provenance.ts';
import type { CanonBranch } from '../retrieval/contracts.ts';
import { extractProtectedProperTerms } from '../prompts/proseDraft.ts';

const PROMPT_KEY = 'eyon-history-workbench:alchemy';
interface Dependencies {
  runtime: TavernRuntime;
  bindings: TavernDataBindings;
  host: HostAdapter;
  namespace(): WorkbenchNamespace;
  repository: AlchemyRepository;
  shixiangRepository?: ShixiangRepository;
  ruinReferences?: RuinCharacterReferenceRepository;
  biographies: BiographyRepository;
  generator: GenerationAdapter & { cancel?(task: 'alchemy'): void };
  assertEnabled(): void;
  context(chains: AlchemyCollection['chains'], preference: string, shixiangForm?: AlchemyContextInput['shixiangForm'], shixiangDraw?: AlchemyContextInput['shixiangDraw']): Promise<string>;
  contextEvidence?(chains: AlchemyCollection['chains'], preference: string, shixiangForm?: AlchemyContextInput['shixiangForm'], shixiangDraw?: AlchemyContextInput['shixiangDraw']): Promise<AlchemyContextEvidenceResult>;
  provenance?(collection: AlchemyCollection): Promise<AlchemyProvenance>;
  readCanonBranch?(namespace: WorkbenchNamespace): Promise<CanonBranch>;
  serializeReferences?<T>(namespace: WorkbenchNamespace, work: () => Promise<T>): Promise<T>;
  changed(): void;
  onWorldSettingsChanged?(): void;
  status(phase: 'running' | 'success' | 'error' | 'cancelled', detail: string): void;
}

function formatBiographyPayload(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const candidate = record.biography && typeof record.biography === 'object'
    ? record.biography as Record<string, unknown>
    : record;
  const parts: string[] = [];
  const addSection = (heading: unknown, body: unknown) => {
    if (typeof body !== 'string') return;
    const cleanBody = body.trim();
    if (!cleanBody) return;
    const cleanHeading = typeof heading === 'string' ? heading.trim() : '';
    parts.push(cleanHeading ? `${cleanHeading}\n${cleanBody}` : cleanBody);
  };
  const origin = candidate.origin;
  if (origin && typeof origin === 'object') {
    const item = origin as Record<string, unknown>;
    addSection(item.title, item.content);
  }
  if (Array.isArray(candidate.stages)) {
    for (const stage of candidate.stages) {
      if (!stage || typeof stage !== 'object') continue;
      const item = stage as Record<string, unknown>;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      const span = typeof item.span === 'string' ? item.span.trim() : '';
      addSection([title, span].filter(Boolean).join(' · '), item.content);
    }
  }
  const status = candidate.status;
  if (status && typeof status === 'object') {
    const item = status as Record<string, unknown>;
    addSection(item.title, item.content);
  }
  addSection('总结', candidate.summary);
  return parts.length ? parts.join('\n\n') : null;
}

function biographyText(record: BiographyRecord): string {
  return formatBiographyPayload(record.biography) ?? '';
}

/** 兼容旧版收藏里以 JSON 冻结的传记内容；非旧传记 JSON 时原样返回。 */
export function normalizeBiographyCollectionText(kind: AlchemySourceBinding['kind'], sourceText: string): string {
  if (kind !== 'biography') return sourceText;
  const trimmed = sourceText.trim();
  if (!trimmed.startsWith('{')) return sourceText;
  try {
    return formatBiographyPayload(JSON.parse(trimmed)) ?? sourceText;
  } catch {
    return sourceText;
  }
}
function parseJson(text: string): unknown {
  const clean = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return stripTranslationDraftCommentsFromValue(JSON.parse(clean));
}

export class AlchemyController implements AlchemyWorkbenchApi {
  private epoch = 0;
  private busy = false;
  private runningEpoch: number | null = null;
  private readonly deps: Dependencies;
  private shixiangServiceInstance?: ShixiangService;
  constructor(deps: Dependencies) { this.deps = deps; }
  /** 玩家名与系统核心名不得作为卡存在于书架；变量优先，缺变量才用核心名兜底。 */
  private excludedCardNames(): Set<string> {
    const vars = this.deps.bindings.getCurrentVariables() as Record<string, unknown>;
    const stat = (vars.stat_data ?? vars) as Record<string, any>;
    const player = (stat.主角 ?? {}) as Record<string, unknown>;
    const globals = globalThis as any;
    const chatVar = (key: string): unknown => typeof globals.getvar === 'function' ? globals.getvar(key) : undefined;
    const userNames = [player.姓名, player.名字, stat.姓名, readCurrentPlayerName(globals)]
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
    const core = [stat.系统核心名, stat.系统核心, stat.核心名, stat.命定核心, vars.系统核心名, vars.系统核心, chatVar('系统核心名'), chatVar('系统核心')]
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
    const fallback = ['小夜莺', '长颈鹿', '阿米娅', 'lily', '莉莉丝', 'UNN', '堂吉诃德', '高文·塞西尔', 'null', '先祖', '妲丽安', '奶龙', '梅林', '茶茶', '阿比盖尔', '读者', '艾莉亚', '奥托·阿波卡利斯', '类脑娘'];
    return new Set(['<user>', ...userNames, ...(core.length ? core : fallback)].map(name => normalizeCardName(name) || name));
  }
  private identity() {
    const epoch = this.epoch;
    const ns = this.deps.namespace();
    return { ns, assert: () => {
      this.deps.assertEnabled();
      if (epoch !== this.epoch || namespaceKey(ns) !== namespaceKey(this.deps.namespace())) throw new Error('炼金操作已因聊天、楼层变化或停止而取消');
    } };
  }
  private async exclusive<T>(label: string, work: (assert: () => void, namespace: WorkbenchNamespace) => Promise<T>): Promise<T> {
    if (this.busy) throw new Error('另一项炼金操作尚未结束，请稍候');
    const identity = this.identity(); identity.assert();
    const epoch = this.epoch;
    this.busy = true; this.runningEpoch = epoch;
    this.deps.status('running', label); this.deps.changed();
    try { const value = await work(identity.assert, identity.ns); identity.assert(); this.deps.status('success', '已完成'); return value; }
    catch (error) {
      let sameChat = false;
      try { sameChat = namespaceKey(identity.ns) === namespaceKey(this.deps.namespace()); } catch { /* The chat may have closed. */ }
      if (sameChat && epoch === this.epoch) this.deps.status('error', error instanceof Error ? error.message : String(error));
      throw error;
    }
    finally {
      this.busy = false;
      if (this.runningEpoch === epoch) this.runningEpoch = null;
      this.deps.changed();
    }
  }
  async listSources(kind: 'chat' | 'biography', offset = 0): Promise<AlchemySourceOption[]> {
    const identity = this.identity(); identity.assert();
    const skip = Math.max(0, Math.floor(offset));
    if (kind === 'biography') {
      const records = await this.deps.biographies.list(identity.ns); identity.assert();
      return records.filter(record => record.status === 'committed').slice(skip, skip + 30).map(record => ({ kind, id: record.key, title: record.biography.target.name, preview: record.biography.summary.slice(0, 140), hash: fingerprintText(`${record.revision}:${biographyText(record)}`) }));
    }
    const last = this.deps.runtime.getLastMessageId();
    if (last < 0) return [];
    return this.deps.runtime.getChatMessages(`0-${last}`, { include_swipes: false }).filter(message => message.role !== 'system' && !message.is_hidden && message.message.trim()).reverse().slice(skip, skip + 30)
      .map(message => ({ kind, id: String(message.message_id), title: `第 ${message.message_id} 楼 · ${message.role === 'user' ? '玩家' : '正文'}`, preview: message.message.slice(0, 140), hash: fingerprintText(`${message.swipe_id ?? this.deps.runtime.getMessageSwipeId(message.message_id)}:${message.message}`) }));
  }
  private async source(kind: 'chat' | 'biography', id: string): Promise<{ text: string; binding: AlchemySourceBinding; title: string } | null> {
    if (kind === 'chat') {
      if (!/^\d+$/.test(id)) return null;
      const message = this.deps.runtime.getChatMessages(Number(id), { include_swipes: false })[0];
      if (!message || message.message_id !== Number(id) || message.is_hidden || message.role === 'system') return null;
      const swipeId = message.swipe_id ?? this.deps.runtime.getMessageSwipeId(message.message_id);
      return { text: message.message, title: `第 ${id} 楼`, binding: { kind, messageId: Number(id), swipeId, hash: fingerprintText(`${swipeId}:${message.message}`) } };
    }
    const record = await this.deps.biographies.get(id);
    if (!record || namespaceKey(record.namespace) !== namespaceKey(this.deps.namespace()) || record.status !== 'committed') return null;
    const text = biographyText(record);
    return { text, title: record.biography.target.name, binding: { kind, key: id, hash: fingerprintText(`${record.revision}:${text}`) } };
  }
  async collect(input: { kind: 'chat' | 'biography'; id: string; hash: string }): Promise<AlchemyCollection> {
    return this.exclusive('收藏材料', async (assert, namespace) => {
      const source = await this.source(input.kind, input.id); assert();
      if (!source || source.binding.hash !== input.hash) throw new Error('来源已变化，请刷新楼层或传记后重新选择');
      if (source.text.length > 250000) throw new Error('材料过长，请选择较小的楼层；原文没有被截断');
      const existing = (await this.deps.repository.collections(namespace)).find(item =>
        (JSON.stringify(item.source) === JSON.stringify(source.binding) && item.sourceText === source.text)
        || (
          item.source.kind === 'biography'
          && source.binding.kind === 'biography'
          && item.source.key === source.binding.key
          && normalizeBiographyCollectionText('biography', item.sourceText) === source.text
        ),
      ); assert();
      if (existing) return existing;
      const id = crypto.randomUUID();
      const record: AlchemyCollection = { id, key: recordKey(namespace, 'alchemy-source', id), namespace, title: source.title, source: source.binding, sourceText: source.text, createdAt: Date.now() };
      await this.deps.repository.saveCollection(record); return record;
    });
  }
  private async collection(key: string, namespace: WorkbenchNamespace) {
    const record = (await this.deps.repository.collections(namespace)).find(item => item.key === key);
    if (!record) throw new Error('当前聊天找不到这份因果材料'); return record;
  }
  private async materialStatus(collection: AlchemyCollection) {
    const source = await this.source(collection.source.kind, collection.source.kind === 'chat' ? String(collection.source.messageId) : collection.source.key);
    const normalizedText = normalizeBiographyCollectionText(collection.source.kind, collection.sourceText);
    const isLegacyBiographyJson = collection.source.kind === 'biography' && normalizedText !== collection.sourceText;
    const sourceChanged = !source || (
      isLegacyBiographyJson
        ? source.text !== normalizedText
        : (source.binding.hash !== collection.source.hash || source.text !== collection.sourceText)
    );
    const provenance = await this.deps.provenance?.(collection);
    if (provenance && sourceChanged) {
      provenance.status = 'stale';
      provenance.warnings.push('当前原件与冻结收藏不同，仍保留原文作素材，不将其冒充当前楼层事实');
      provenance.refs = provenance.refs.map(ref => ({ ...ref, status: ref.status === 'current' ? 'stale' : ref.status }));
    }
    const resolvedSource = isLegacyBiographyJson && !sourceChanged && source ? source.binding : collection.source;
    return { ...collection, source: resolvedSource, sourceText: normalizedText, sourceChanged, provenance };
  }
  async splitCards(collectionKey: string): Promise<AlchemyCard[]> {
    return this.exclusive('拆解因果卡', async (assert, namespace) => {
      const collection = await this.collection(collectionKey, namespace); assert();
      const sourceText = normalizeBiographyCollectionText(collection.source.kind, collection.sourceText);
      const material = prepareAlchemyExtractionSource(sourceText);
      const eligibleSegments = material.segments.filter(segment => segment.kind !== 'context');
      if (!eligibleSegments.length) return [];
      const existing = await this.deps.repository.cards(namespace); assert();
      const legacyChainIds = new Set((collection.chains ?? []).map(chain => chain.id));
      const floorCards = existing.filter(card =>
        card.sourceKey === collection.key
        || (!card.sourceKey && Boolean(card.sourceChainId) && legacyChainIds.has(card.sourceChainId!)),
      );
      const activeCards = existing.filter(card => !floorCards.includes(card));
      const vars = this.deps.bindings.getCurrentVariables() as Record<string, unknown>;
      const stat = (vars.stat_data ?? vars) as Record<string, any>;
      const player = (stat.主角 ?? {}) as Record<string, unknown>;
      const globals = globalThis as any;
      const globalPlayer = readCurrentPlayerName(globals);
      const chatVar = (key: string): unknown => typeof globals.getvar === 'function' ? globals.getvar(key) : undefined;
      const userNames = [...new Set([player.姓名, player.名字, stat.姓名, globalPlayer]
        .filter((value): value is string => typeof value === 'string' && value.trim().length > 0))];
      const coreCandidates = [stat.系统核心名, stat.系统核心, stat.核心名, stat.命定核心, vars.系统核心名, vars.系统核心, chatVar('系统核心名'), chatVar('系统核心')]
        .filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
      const CORE_NAME_FALLBACK = ['小夜莺', '长颈鹿', '阿米娅', 'lily', '莉莉丝', 'UNN', '堂吉诃德', '高文·塞西尔', 'null', '先祖', '妲丽安', '奶龙', '梅林', '茶茶', '阿比盖尔', '读者', '艾莉亚', '奥托·阿波卡利斯', '类脑娘'];
      const coreNames = [...new Set((coreCandidates.length ? coreCandidates : CORE_NAME_FALLBACK).map(name => normalizeCardName(name) || name))];
      const blocked = new Set(['<user>', ...userNames.map(name => normalizeCardName(name) || name), ...coreNames]);
      const quotes = new Map(eligibleSegments.map(segment => [segment.id, segment.text]));
      const relationships = (stat.关系列表 ?? {}) as Record<string, { 命定契约?: boolean }>;
      const fatedNames = Object.entries(relationships).filter(([, value]) => value?.命定契约 === true).map(([name]) => name);
      const prompt = buildAlchemyCardPrompt({
        sourceText,
        material,
        sourceTitle: collection.title,
        ledger: activeCards.map(card => ({ canonical: card.canonical, category: card.category, tags: card.tags })),
        userNames,
        systemCoreName: coreCandidates[0] ?? '',
        fatedNames,
        maxCards: ALCHEMY_CARDS_PER_SOURCE,
      });
      const raw = await this.deps.generator.generate('alchemy', `${prompt.system}\n\n${prompt.user}`, {
        progressLabel: '拆解因果卡', proseModule: 'causal-cards',
        prosePaths: ['cards.*.effect', 'reused.*.effect', 'results.*.cards.*.effect', 'results.*.reused.*.effect'],
        proseProtectedTerms: extractProtectedProperTerms({
          sources: eligibleSegments.map(segment => ({ content: segment.text })),
          names: [
            ...userNames,
            ...fatedNames,
            ...coreCandidates,
            ...activeCards.filter(card => card.proper).map(card => card.canonical),
          ],
        }),
      }); assert();
      let parsed: any;
      try { parsed = parseJson(raw); }
      catch { throw new Error('模型未返回完整 JSON，原有因果卡均已保留，请重新拆解'); }
      const results: any[] = Array.isArray(parsed?.results)
        ? parsed.results
        : (Array.isArray(parsed?.cards) || Array.isArray(parsed?.reused))
          ? [parsed]
          : [];
      const byKey = new Map(activeCards.map(card => [cardKey(card), card]));
      const created: AlchemyCard[] = [];
      const updated: AlchemyCard[] = [];
      const updatedKeys = new Set<string>();
      for (const result of results) {
        const list: any[] = Array.isArray(result?.cards) ? result.cards : [];
        for (const rawCard of list) {
          const name = String(rawCard?.name ?? '').trim();
          if (!name) continue;
          const canonical = normalizeCardName(name) || name;
          if (blocked.has(canonical)) continue;
          const category = ALCHEMY_CARD_CATEGORIES.includes(rawCard?.category) ? rawCard.category : '物件';
          const tags = Array.isArray(rawCard?.tags) ? rawCard.tags.filter((tag: unknown): tag is string => typeof tag === 'string').slice(0, 3) : [];
          const rawEvidenceId = typeof rawCard?.evidenceId === 'string' ? rawCard.evidenceId.trim() : '';
          const quote = rawEvidenceId ? quotes.get(rawEvidenceId) : undefined;
          const card: AlchemyCard = {
            id: `${collection.id}::${canonical}::${category}`,
            name, canonical, category, tags,
            proper: rawCard?.proper === true,
            evidenceId: quote !== undefined ? rawEvidenceId : undefined,
            note: typeof rawCard?.note === 'string' ? rawCard.note : undefined,
            effect: typeof rawCard?.effect === 'string' ? rawCard.effect : undefined,
            quote,
            sourceKey: collection.key,
            createdAt: Date.now(),
          };
          const key = cardKey(card);
          const previous = byKey.get(key);
          if (previous) {
            const merged: AlchemyCard = {
              ...previous,
              effect: previous.effect?.trim() ? previous.effect : card.effect,
              note: previous.note?.trim() ? previous.note : card.note,
              tags: previous.tags.length ? previous.tags : card.tags,
              quote: previous.quote ?? card.quote,
            };
            if (JSON.stringify(merged) !== JSON.stringify(previous) && !updatedKeys.has(key)) { updated.push(merged); updatedKeys.add(key); }
            byKey.set(key, merged);
            continue;
          }
          if (created.length >= ALCHEMY_CARDS_PER_SOURCE) continue;
          byKey.set(key, card);
          created.push(card);
        }
        const reusedList: any[] = Array.isArray(result?.reused) ? result.reused : [];
        for (const item of reusedList) {
          const name = String(item?.name ?? '').trim();
          if (!name) continue;
          const canonical = normalizeCardName(name) || name;
          const category = ALCHEMY_CARD_CATEGORIES.includes(item?.category) ? item.category : '物件';
          const key = cardKey({ canonical, category } as AlchemyCard);
          const previous = byKey.get(key);
          if (!previous || previous.effect?.trim()) continue;
          const effect = typeof item?.effect === 'string' ? item.effect.trim() : '';
          if (!effect) continue;
          const merged: AlchemyCard = { ...previous, effect };
          byKey.set(key, merged);
          if (!updatedKeys.has(key)) { updated.push(merged); updatedKeys.add(key); }
        }
      }
      if (!created.length && !updated.length) return [];
      if (floorCards.length) {
        await this.deps.repository.deleteCards(namespace, floorCards.map(card => card.id));
        assert();
      }
      await this.deps.repository.saveCards(namespace, [...updated, ...created]);
      return created;
    });
  }
  async deleteCard(cardId: string): Promise<void> {
    return this.exclusive('删除因果卡', async (assert, namespace) => {
      const cards = await this.deps.repository.cards(namespace);
      assert();
      if (!cards.some(card => card.id === cardId)) return;
      await this.deps.repository.deleteCards(namespace, [cardId]);
      assert();
    });
  }
  private shixiang(): ShixiangService {
    if (!this.deps.shixiangRepository) throw new Error('事相仓库未接入');
    if (!this.shixiangServiceInstance) {
      const readStats = () => {
        const vars = this.deps.bindings.getCurrentVariables() as Record<string, unknown>;
        const stat = (vars.stat_data ?? vars) as Record<string, any>;
        const player = (stat.主角 ?? {}) as Record<string, unknown>;
        const balanceValue = stat.命运点数 ?? player.命运点数;
        const balance = typeof balanceValue === 'number' ? balanceValue : Number(String(balanceValue ?? '').replace(/[^\d.-]/gu, ''));
        return { tier: player.生命层级 ?? stat.生命层级, balance: Number.isFinite(balance) ? balance : null };
      };
      this.shixiangServiceInstance = new ShixiangService({
        namespace: () => this.deps.namespace(), generator: this.deps.generator, cards: this.deps.repository,
        repository: this.deps.shixiangRepository,
        readLifeTier: () => readStats().tier, readBalance: () => readStats().balance,
        readWorldTime: async () => (await this.deps.host.getRuinRuntimeSnapshot()).realityTime,
        readWorldBrief: (cards, form, draw, creativeDirection) => this.deps.context([], [
          creativeDirection?.trim() ?? '',
          ...cards.map(card => [card.name, card.effect, card.note, card.quote, ...(card.tags ?? [])].filter(Boolean).join(' ')),
        ].filter(Boolean).join('\n'), form, draw ? {
            characterTier: draw.characterTier,
            quality: draw.quality,
            faith: draw.faith,
            organization: draw.organization,
            nature: draw.nature,
            custom: draw.custom,
            chronology: draw.chronology,
            stageDirection: creativeDirection?.trim() ?? '',
            random: { form: draw.randomForm, quality: draw.randomQuality },
          } : undefined),
        readWorldContext: async (cards, form, draw, creativeDirection) => {
          const preference = [
            creativeDirection?.trim() ?? '',
            ...cards.map(card => [card.name, card.effect, card.note, card.quote, ...(card.tags ?? [])].filter(Boolean).join(' ')),
          ].filter(Boolean).join('\n');
          const drawInput = draw ? {
            characterTier: draw.characterTier,
            quality: draw.quality,
            faith: draw.faith,
            organization: draw.organization,
            nature: draw.nature,
            custom: draw.custom,
            chronology: draw.chronology,
            stageDirection: creativeDirection?.trim() ?? '',
            random: { form: draw.randomForm, quality: draw.randomQuality },
          } : undefined;
          const evidence = this.deps.contextEvidence
            ? await this.deps.contextEvidence([], preference, form, drawInput)
            : { text: await this.deps.context([], preference, form, drawInput), passages: [] };
          const extraDependencies = await this.collectShixiangCardDependencies(cards, evidence.canonBranch);
          return {
            ...evidence,
            ...(extraDependencies ? { extraDependencies } : {}),
          };
        },
      });
    }
    return this.shixiangServiceInstance;
  }
  private async collectShixiangCardDependencies(
    cards: readonly AlchemyCard[],
    branch?: CanonBranch,
  ) {
    if (!branch) return undefined;
    const ns = this.deps.namespace();
    const collections = await this.deps.repository.collections(ns);
    const sourceKeys = [...new Set(cards.map(card => card.sourceKey).filter((item): item is string => Boolean(item)))];
    const factIds = new Set<string>();
    const operationRefs: Array<{ deltaId: string; factKey: string }> = [];
    const sourceRefs = new Set<string>();
    for (const sourceKey of sourceKeys) {
      const collection = collections.find(item => item.key === sourceKey);
      if (!collection) continue;
      if (collection.source.kind === 'chat') {
        const msgId = collection.source.messageId;
        const msgRef = `chat:${msgId}`;
        sourceRefs.add(msgRef);
        const actionIds = new Set(
          branch.actions
            .filter(action => action.assistantMessageId === msgId || action.userMessageId === msgId)
            .map(action => action.actionId),
        );
        for (const delta of branch.deltas) {
          if (!delta.verified || delta.revision > branch.headRevision) continue;
          const rev = branch.revisions.find(item => item.deltaId === delta.deltaId);
          if (rev && rev.status !== 'active') continue;
          const matchedDelta = actionIds.has(delta.actionRef)
            || (delta.causalSupportUnits ?? []).some(unit => unit.sourceRefs.includes(msgRef));
          if (!matchedDelta) continue;
          for (const op of delta.operations) {
            factIds.add(op.current.factId);
            operationRefs.push({ deltaId: delta.deltaId, factKey: op.factKey });
          }
        }
      } else {
        const bio = await this.deps.biographies.get(collection.source.key);
        if (bio?.canonBindings?.length) {
          for (const binding of bio.canonBindings) {
            if (binding.branchId !== branch.branchId) continue;
            for (const fid of binding.factIds) factIds.add(fid);
            for (const opRef of binding.operationRefs) operationRefs.push(opRef);
            for (const sRef of binding.sourceRefs) sourceRefs.add(sRef);
          }
        }
      }
    }
    if (!factIds.size && !operationRefs.length && !sourceRefs.size) return undefined;
    return {
      factIds: [...factIds],
      operationRefs,
      sourceRefs: [...sourceRefs],
    };
  }
  async quoteShixiang(cardIds: string[]): Promise<ShixiangQuoteResult> { return this.shixiang().quote(cardIds); }
  async forgeShixiang(input: ShixiangForgeInput): Promise<ShixiangForgeResult> {
    return this.exclusive('炼成事相', async assert => this.shixiang().forge(input, assert));
  }
  async listShixiangExhibits() { return this.shixiang().exhibits(); }
  private withSerializedReferences<T>(
    namespace: WorkbenchNamespace,
    work: () => Promise<T>,
  ): Promise<T> {
    return this.deps.serializeReferences ? this.deps.serializeReferences(namespace, work) : work();
  }
  private async assertExhibitLampEditable(
    namespace: WorkbenchNamespace,
    exhibitId: string,
    assert: () => void,
  ): Promise<void> {
    const exhibits = await this.shixiang().exhibits();
    assert();
    const exhibit = exhibits.find(item => item.id === exhibitId && (item.status === 'paid' || item.status === 'ready'));
    if (!exhibit) {
      throw new Error('当前聊天找不到这份事相藏品');
    }
    if (this.deps.readCanonBranch) {
      const branch = await this.deps.readCanonBranch(namespace);
      assert();
      if (assessShixiangExhibitCanon(exhibit, branch) === 'stale') {
        throw new Error('该事相已不属于当前历史分支，无法切换灯色');
      }
    }
  }
  async deleteShixiangExhibit(exhibitId: string): Promise<void> {
    const { ns: namespace, assert } = this.identity();
    await this.shixiang().deleteExhibit(exhibitId, assert);
    const repo = this.deps.ruinReferences;
    if (repo) {
      // 删除已经落盘；即使此刻切换聊天，也在原存档完成对应参考与主世界设定的清理。
      const changed = await this.withSerializedReferences(namespace, async () => {
        const refs = await repo.readShixiang(namespace);
        if (refs.some(item => item.exhibitId === exhibitId)) {
          await repo.writeShixiang(namespace, refs.filter(item => item.exhibitId !== exhibitId));
        }
        const worldIds = await repo.readWorldSettingShixiangIds?.(namespace) ?? [];
        let updated = false;
        if (worldIds.includes(exhibitId)) {
          await repo.writeWorldSettingShixiangIds?.(namespace, worldIds.filter(id => id !== exhibitId));
          updated = true;
        }
        const mutedIds = await repo.readMutedShixiangIds?.(namespace) ?? [];
        if (mutedIds.includes(exhibitId)) {
          await repo.writeMutedShixiangIds?.(namespace, mutedIds.filter(id => id !== exhibitId));
          updated = true;
        }
        const lampKey = `shixiang:${exhibitId}`;
        const lampModes = await repo.readMemoryLampModes?.(namespace) ?? {};
        if (Object.hasOwn(lampModes, lampKey)) {
          const nextModes = { ...lampModes };
          delete nextModes[lampKey];
          await repo.writeMemoryLampModes?.(namespace, nextModes);
          updated = true;
        }
        const keywordOverrides = await repo.readMemoryKeywordOverrides?.(namespace) ?? {};
        if (Object.hasOwn(keywordOverrides, lampKey)) {
          const nextOverrides = { ...keywordOverrides };
          delete nextOverrides[lampKey];
          await repo.writeMemoryKeywordOverrides?.(namespace, nextOverrides);
          updated = true;
        }
        return updated;
      });
      if (changed) this.deps.onWorldSettingsChanged?.();
    }
  }
  async listWorldSettingShixiangIds(): Promise<string[]> {
    if (!this.deps.ruinReferences?.readWorldSettingShixiangIds) return [];
    return this.deps.ruinReferences.readWorldSettingShixiangIds(this.deps.namespace());
  }
  async toggleWorldSettingShixiang(exhibitId: string): Promise<string[]> {
    const repo = this.deps.ruinReferences;
    if (!repo?.readWorldSettingShixiangIds || !repo.writeWorldSettingShixiangIds) {
      throw new Error('当前环境未接入主世界设定储存');
    }
    const readWorldIds = repo.readWorldSettingShixiangIds.bind(repo);
    const writeWorldIds = repo.writeWorldSettingShixiangIds.bind(repo);
    const { ns: namespace, assert } = this.identity();
    await this.assertExhibitLampEditable(namespace, exhibitId, assert);
    const saved = await this.withSerializedReferences(namespace, async () => {
      assert();
      const [current, muted, lampModes] = await Promise.all([
        readWorldIds(namespace),
        repo.readMutedShixiangIds?.(namespace) ?? Promise.resolve([]),
        repo.readMemoryLampModes?.(namespace) ?? Promise.resolve({} as Record<string, MemoryLampMode>),
      ]);
      assert();
      const lampKey = `shixiang:${exhibitId}`;
      const explicit = resolveExplicitLampMode(lampModes, lampKey);
      const currentLamp: MemoryLampMode = explicit
        ?? (muted.includes(exhibitId) ? 'red' : current.includes(exhibitId) ? 'blue' : 'red');
      const adding = currentLamp === 'red';
      const next = adding
        ? (current.includes(exhibitId) ? current : [...current, exhibitId])
        : current.filter(id => id !== exhibitId);
      const written = await writeWorldIds(namespace, next);
      if (muted.includes(exhibitId) && repo.writeMutedShixiangIds) {
        await repo.writeMutedShixiangIds(namespace, muted.filter(id => id !== exhibitId));
      }
      if (repo.writeMemoryLampModes) {
        const nextModes: Record<string, MemoryLampMode> = { ...lampModes };
        if (adding) nextModes[lampKey] = 'green';
        else delete nextModes[lampKey];
        await repo.writeMemoryLampModes(namespace, nextModes);
      }
      return written;
    });
    this.deps.onWorldSettingsChanged?.();
    return saved;
  }
  async listMutedShixiangIds(): Promise<string[]> {
    if (!this.deps.ruinReferences?.readMutedShixiangIds) return [];
    return this.deps.ruinReferences.readMutedShixiangIds(this.deps.namespace());
  }
  async toggleMutedShixiang(exhibitId: string): Promise<string[]> {
    const repo = this.deps.ruinReferences;
    if (!repo?.readMutedShixiangIds || !repo.writeMutedShixiangIds) {
      throw new Error('当前环境未接入红灯禁令储存');
    }
    const readMutedIds = repo.readMutedShixiangIds.bind(repo);
    const writeMutedIds = repo.writeMutedShixiangIds.bind(repo);
    const { ns: namespace, assert } = this.identity();
    await this.assertExhibitLampEditable(namespace, exhibitId, assert);
    const saved = await this.withSerializedReferences(namespace, async () => {
      assert();
      const [current, worldIds, lampModes] = await Promise.all([
        readMutedIds(namespace),
        repo.readWorldSettingShixiangIds?.(namespace) ?? Promise.resolve([]),
        repo.readMemoryLampModes?.(namespace) ?? Promise.resolve({} as Record<string, MemoryLampMode>),
      ]);
      assert();
      const lampKey = `shixiang:${exhibitId}`;
      const explicit = resolveExplicitLampMode(lampModes, lampKey);
      const currentlyMuted = explicit !== null
        ? explicit === 'red'
        : (current.includes(exhibitId) || !worldIds.includes(exhibitId));
      const muting = !currentlyMuted;
      const next = muting
        ? (current.includes(exhibitId) ? current : [...current, exhibitId])
        : current.filter(id => id !== exhibitId);
      const written = await writeMutedIds(namespace, next);
      if (repo.writeWorldSettingShixiangIds) {
        if (muting && worldIds.includes(exhibitId)) {
          await repo.writeWorldSettingShixiangIds(namespace, worldIds.filter(id => id !== exhibitId));
        } else if (!muting && !worldIds.includes(exhibitId)) {
          await repo.writeWorldSettingShixiangIds(namespace, [...worldIds, exhibitId]);
        }
      }
      if (repo.writeMemoryLampModes) {
        await repo.writeMemoryLampModes(namespace, {
          ...lampModes,
          [lampKey]: muting ? 'red' : 'green',
        });
      }
      return written;
    });
    this.deps.onWorldSettingsChanged?.();
    return saved;
  }
  private shixiangReferenceForExhibit(
    exhibit: ShixiangExhibit,
    preferredNodeId?: string,
  ): RuinShixiangReference {
    const doc = exhibit.document;
    const selectedNodeId = preferredNodeId || doc.hook.entryId || doc.annals[0]?.id;
    const node = doc.annals.find(item => item.id === selectedNodeId) ?? doc.annals[0];
    if (!node) throw new Error('藏品缺少可定位的年表节点');
    const formatValue = (value: unknown, depth = 0): string => {
      if (value === null || value === undefined) return '';
      if (typeof value === 'string') return value.trim();
      if (typeof value === 'number' || typeof value === 'boolean') return String(value);
      if (Array.isArray(value)) return value.map(item => formatValue(item, depth + 1)).filter(Boolean).join('、');
      if (typeof value === 'object') {
        if (depth >= 2) return JSON.stringify(value);
        return Object.entries(value as Record<string, unknown>)
          .map(([k, v]) => {
            const text = formatValue(v, depth + 1);
            return text ? `${k}：${text}` : '';
          })
          .filter(Boolean)
          .join('；');
      }
      return '';
    };
    const dossierLines = Object.entries(doc.dossier ?? {})
      .map(([key, val]) => {
        const text = formatValue(val);
        return text ? `- ${key}：${text}` : '';
      })
      .filter(Boolean);
    const rawExtraSections = (doc as { extraSections?: unknown }).extraSections;
    const extraSections = Array.isArray(rawExtraSections)
      ? (rawExtraSections as Array<{ title?: string; content?: string }>)
        .filter(sec => sec && typeof sec.content === 'string' && sec.content.trim())
        .map(sec => `${sec.title?.trim() || '补充卷目'}：\n${sec.content!.trim()}`)
      : [];
    const worldClaims = Array.isArray(doc.worldClaims) && doc.worldClaims.length
      ? `世界观声明：\n${doc.worldClaims.map(claim => `- ${typeof claim === 'string' ? claim : JSON.stringify(claim)}`).join('\n')}`
      : '';
    const uncertainties = Array.isArray(doc.uncertainties) && doc.uncertainties.length
      ? `未解/待考：\n${doc.uncertainties.map(item => `- ${item}`).join('\n')}`
      : '';
    const summaryParts = [
      dossierLines.length ? `完整档案细目：\n${dossierLines.join('\n')}` : '',
      String(doc.history ?? '').trim() ? `完整记述：\n${String(doc.history).trim()}` : '',
      ...extraSections,
      worldClaims,
      uncertainties,
    ].filter(Boolean);
    const intro = String(doc.intro ?? '').trim();
    const summary = summaryParts.join('\n\n');
    return {
      referenceId: `${exhibit.id}:${node.id}`,
      exhibitId: exhibit.id,
      title: doc.title,
      form: exhibit.control.form,
      subtypes: doc.subtypes,
      nodeId: node.id,
      era: node.era ?? '',
      ...(node.start ? { start: node.start } : {}),
      place: node.place ?? '',
      change: node.change,
      action: doc.hook?.action ?? '',
      hook: doc.hook?.clue ?? '',
      ...(intro ? { intro } : {}),
      ...(summary ? { summary } : {}),
      annals: doc.annals.map(item => ({
        id: item.id,
        ...(item.stage ? { stage: item.stage } : {}),
        era: item.era ?? '',
        ...(item.start ? { start: item.start } : {}),
        ...(item.end ? { end: item.end } : {}),
        place: item.place ?? '',
        ...(item.title ? { title: item.title } : {}),
        change: item.change,
        ...(item.people?.length ? { people: item.people } : {}),
      })),
    };
  }
  async listShixiangReferences(): Promise<RuinShixiangReference[]> {
    if (!this.deps.ruinReferences) return [];
    const { ns: namespace, assert } = this.identity();
    const [refs, exhibits] = await Promise.all([this.deps.ruinReferences.readShixiang(namespace), this.shixiang().exhibits()]);
    assert();
    const valid = refs.filter(reference => {
      const exhibit = exhibits.find(item => item.id === reference.exhibitId && (item.status === 'paid' || item.status === 'ready'));
      return Boolean(exhibit && exhibit.document.annals.some(node => node.id === reference.nodeId));
    });
    const stored = valid.length !== refs.length
      ? await this.deps.ruinReferences.writeShixiang(namespace, valid)
      : valid;
    // 始终从馆藏原件实时水合完整全文与完整年表，保证墟境参考与馆藏同步且不截断。
    return stored.map(reference => {
      const exhibit = exhibits.find(item => item.id === reference.exhibitId);
      if (!exhibit) return reference;
      return this.shixiangReferenceForExhibit(exhibit, reference.nodeId);
    });
  }
  async selectShixiangReference(exhibitId: string, nodeId?: string): Promise<RuinShixiangReference[]> {
    const repo = this.deps.ruinReferences;
    if (!repo) throw new Error('墟境参考仓库未接入');
    const { ns: namespace, assert } = this.identity();
    const exhibits = await this.shixiang().exhibits();
    assert();
    const exhibit = exhibits.find(item => item.id === exhibitId && (item.status === 'paid' || item.status === 'ready'));
    if (!exhibit) throw new Error('只能选择已付款并入馆的藏品');
    const reference = this.shixiangReferenceForExhibit(exhibit, nodeId);
    return this.withSerializedReferences(namespace, async () => {
      assert();
      const existing = await repo.readShixiang(namespace);
      assert();
      const next = [...existing.filter(item => item.exhibitId !== exhibit.id), reference];
      return repo.writeShixiang(namespace, next);
    });
  }
  async removeShixiangReference(exhibitId: string): Promise<RuinShixiangReference[]> {
    const repo = this.deps.ruinReferences;
    if (!repo) return [];
    const { ns: namespace, assert } = this.identity();
    return this.withSerializedReferences(namespace, async () => {
      assert();
      const existing = await repo.readShixiang(namespace);
      assert();
      return repo.writeShixiang(namespace, existing.filter(item => item.exhibitId !== exhibitId));
    });
  }
  async deleteAllCards(): Promise<void> {
    return this.exclusive('清空因果卡', async (assert, namespace) => {
      const cards = await this.deps.repository.cards(namespace);
      assert();
      if (!cards.length) return;
      await this.deps.repository.deleteCards(namespace, cards.map(card => card.id));
      assert();
    });
  }
  async snapshot(): Promise<AlchemySnapshot> {
    const identity = this.identity(); identity.assert();
    const [collections, cards] = await Promise.all([
      this.deps.repository.collections(identity.ns),
      this.deps.repository.cards(identity.ns),
    ]); identity.assert();
    const materials = await Promise.all(collections.map(collection => this.materialStatus(collection))); identity.assert();
    const excluded = this.excludedCardNames();
    const visibleCards = cards.filter(card => !excluded.has(card.canonical));
    return { collections: materials, cards: visibleCards, busy: this.busy };
  }
  async clearLegacyPrompt(): Promise<void> {
    await this.deps.runtime.setExtensionPrompt(PROMPT_KEY, '', 1, 0, false, 0, null);
  }
  cancel(options?: { silent?: boolean }) {
    const wasRunning = this.busy && this.runningEpoch === this.epoch;
    this.epoch += 1;
    this.runningEpoch = null;
    this.deps.generator.cancel?.('alchemy');
    if (!options?.silent && wasRunning) this.deps.status('cancelled', '炼金操作已停止');
  }
  async contextChanged() { this.cancel(); await this.clearLegacyPrompt(); }
}




