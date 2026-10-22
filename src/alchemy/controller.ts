import { namespaceKey, recordKey, type WorkbenchNamespace } from '../core/namespace.ts';
import type { HostAdapter, GenerationAdapter } from '../adapters/host.ts';
import type { TavernRuntime } from '../runtime/contracts.ts';
import type { TavernDataBindings } from '../runtime/tavernHost.ts';
import type { BiographyRepository, BiographyRecord } from '../storage/biographies.ts';
import { fingerprintText } from '../runtime/transactionIdentity.ts';
import { buildRuinRunId, buildRuinTargetEntryContract, type RuinEntryTarget } from '../workflows/ruinEntry.ts';
import { buildMonsterEntryTarget } from './monsterEntry.ts';
import { buildMonsterChallengePrompt } from './monsterChallenge.ts';
import type { AlchemyRepository } from './repository.ts';
import { AlchemyPayment, alchemyPaidSignal, DEFAULT_ALCHEMY_PRICES, validateAlchemyPrices } from './payment.ts';
import { resolveAlchemyProjection } from './projection.ts';
import { alchemyStartState, captureAlchemyStart, buildAlchemySettlementPrompt, buildPendingAlchemyEvent } from './settlement.ts';
import { parseAlchemyDocument, type AlchemySourceBinding, type AlchemyTier, type AlchemyMonsterDocument } from './model.ts';
import { prepareAlchemyExtractionSource } from './extractionSource.ts';
import { reviewAlchemyExtraction, alchemyExtractionNotice, mergeAlchemyChains } from './extraction.ts';
import { assertMonsterAnchoring } from './anchoring.ts';
import { alchemyEventSignals, compileAlchemyEjs, inspectAlchemyEventState, projectAlchemyEvent, parseEditedAlchemyEjs } from './eventDocument.ts';
import { buildAlchemyExtractionPrompt, buildAlchemyTopUpPrompt, buildAlchemyEventPrompt, buildAlchemyMonsterPrompt } from './prompts.ts';
import type { AlchemyArtifact, AlchemyArtifactView, AlchemyCollection, AlchemyExtractionResult, AlchemyPrices, AlchemyCraftRequest, AlchemyWorkbenchApi, AlchemySnapshot, AlchemySourceOption } from './contracts.ts';
import type { AlchemyProvenance } from './provenance.ts';

const PROMPT_KEY = 'eyon-history-workbench:alchemy';
interface Dependencies {
  runtime: TavernRuntime;
  bindings: TavernDataBindings;
  host: HostAdapter;
  namespace(): WorkbenchNamespace;
  repository: AlchemyRepository;
  biographies: BiographyRepository;
  generator: GenerationAdapter & { cancel?(task: 'alchemy'): void };
  getPrices(): AlchemyPrices | undefined;
  savePrices(value: AlchemyPrices): void;
  assertEnabled(): void;
  context(chains: AlchemyCollection['chains'], kind: 'event' | 'monster', preference: string): Promise<string>;
  provenance?(collection: AlchemyCollection): Promise<AlchemyProvenance>;
  enter(target: RuinEntryTarget): Promise<void>;
  changed(): void;
  status(phase: 'running' | 'success' | 'error' | 'cancelled', detail: string): void;
}

function biographyText(record: BiographyRecord): string {
  // Preserve the entire authored document, not a flattened/truncated search snippet.
  return JSON.stringify(record.biography, null, 2);
}
function parseJson(text: string): unknown {
  const clean = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(clean);
}

export class AlchemyController implements AlchemyWorkbenchApi {
  private readonly payment: AlchemyPayment;
  private epoch = 0;
  private promptEpoch = 0;
  private preparingGeneration = 0;
  private generationEpoch = 0;
  private idleRefreshTimer: ReturnType<typeof setTimeout> | undefined;
  private busy = false;
  // Local authority to project a not-yet-written start. Reload/rollback/chat
  // switches require a fresh confirmation; saved intent is not an auto-charge.
  private armedStarts = new Set<string>();
  private injectionStatus: AlchemySnapshot['injectionStatus'] = 'unverified';
  private writes = Promise.resolve();
  private readonly deps: Dependencies;
  constructor(deps: Dependencies) { this.deps = deps; this.payment = new AlchemyPayment(deps.runtime, deps.bindings, deps.namespace); }
  private prices() { return validateAlchemyPrices(this.deps.getPrices() ?? DEFAULT_ALCHEMY_PRICES); }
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
    const identity = this.identity(); identity.assert(); this.busy = true;
    this.deps.status('running', label); this.deps.changed();
    try { const value = await work(identity.assert, identity.ns); identity.assert(); this.deps.status('success', '已完成'); return value; }
    catch (error) {
      let sameChat = false;
      try { sameChat = namespaceKey(identity.ns) === namespaceKey(this.deps.namespace()); } catch { /* The chat may have closed. */ }
      if (sameChat) this.deps.status('error', error instanceof Error ? error.message : String(error));
      throw error;
    }
    finally { this.busy = false; this.deps.changed(); }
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
      const existing = (await this.deps.repository.collections(namespace)).find(item => JSON.stringify(item.source) === JSON.stringify(source.binding) && item.sourceText === source.text); assert();
      if (existing) return existing;
      const id = crypto.randomUUID();
      const record: AlchemyCollection = { id, key: recordKey(namespace, 'alchemy-source', id), namespace, title: source.title, source: source.binding, sourceText: source.text, chains: [], createdAt: Date.now() };
      await this.deps.repository.saveCollection(record); return record;
    });
  }
  private async collection(key: string, namespace: WorkbenchNamespace) {
    const record = (await this.deps.repository.collections(namespace)).find(item => item.key === key);
    if (!record) throw new Error('当前聊天找不到这份因果材料'); return record;
  }
  private async artifact(key: string, namespace: WorkbenchNamespace) {
    const record = (await this.deps.repository.artifacts(namespace)).find(item => item.key === key);
    if (!record) throw new Error('当前聊天找不到这份炼金卷宗'); return record;
  }
  private async materialStatus(collection: AlchemyCollection) {
    const source = await this.source(collection.source.kind, collection.source.kind === 'chat' ? String(collection.source.messageId) : collection.source.key);
    const sourceChanged = !source || source.binding.hash !== collection.source.hash || source.text !== collection.sourceText;
    const provenance = await this.deps.provenance?.(collection);
    if (provenance && sourceChanged) {
      provenance.status = 'stale';
      provenance.warnings.push('当前原件与冻结收藏不同，仍保留原文作素材，不将其冒充当前楼层事实');
      provenance.refs = provenance.refs.map(ref => ({ ...ref, status: ref.status === 'current' ? 'stale' : ref.status }));
    }
    return { ...collection, sourceChanged, provenance };
  }
  async extract(key: string): Promise<AlchemyExtractionResult> {
    return this.exclusive('提取因果链', async (assert, namespace) => {
      const collection = await this.collection(key, namespace); assert();
      const material = prepareAlchemyExtractionSource(collection.sourceText);
      let value: unknown = { chains: [] };
      if (material.segments.some(segment => segment.kind !== 'context')) {
        const prompt = buildAlchemyExtractionPrompt({ sourceText: collection.sourceText });
        const result = await this.deps.generator.generate('alchemy', `${prompt.system}\n\n${prompt.user}`, { progressLabel: '提取因果链' }); assert();
        try { value = parseJson(result); }
        catch { throw new Error('模型未返回完整JSON，未替换任何材料；收藏原文与此前因果链均保留，请重新提取'); }
      }
      const review = reviewAlchemyExtraction(value, collection.sourceText, material);
      // 首轮不足三条且材料足够时，补提一次；失败或取消都不影响首轮结果
      let chains = review.chains;
      let toppedUp = false;
      const eligible = material.segments.filter(segment => segment.kind !== 'context').length;
      if (chains.length > 0 && chains.length < 3 && eligible >= 6) {
        let raw: string | undefined;
        try {
          const prompt = buildAlchemyTopUpPrompt({ sourceText: collection.sourceText, covered: chains });
          raw = await this.deps.generator.generate('alchemy', `${prompt.system}\n\n${prompt.user}`, { progressLabel: '补提因果链' });
        } catch { raw = undefined; }
        assert();
        if (raw !== undefined) {
          try {
            const extra = reviewAlchemyExtraction(parseJson(raw), collection.sourceText, material);
            const merged = mergeAlchemyChains(chains, extra.chains);
            toppedUp = merged.length > chains.length;
            chains = merged;
          } catch { /* 补提结果不合格时保留首轮结果 */ }
        }
      }
      const finalReview = { ...review, chains };
      const message = alchemyExtractionNotice(finalReview, { toppedUp });
      if (!finalReview.chains.length) {
        if (finalReview.rejected.length) throw new Error(message);
        return { ...collection, extraction: { updated: false, message } };
      }
      const next = { ...collection, chains: finalReview.chains };
      await this.deps.repository.saveCollection(next);
      return { ...next, extraction: { updated: true, message } };
    });
  }
  async craft(request: AlchemyCraftRequest): Promise<AlchemyArtifact> {
    return this.exclusive('因果炼成', async (assert, namespace) => {
      const prices = this.prices();
      if (!['event', 'monster'].includes(request.kind)) throw new Error('未知炼金方向');
      if (request.kind === 'monster' && (!Number.isInteger(request.tier) || request.tier! < 1 || request.tier! > 6)) throw new Error('怪物层级必须为第一至第六层级');
      const price = request.kind === 'event' ? prices.event : prices.monster[request.tier! - 1]!;
      if (request.expectedPrice !== price) throw new Error('价格已变化，请重新确认');
      const collection = await this.collection(request.collectionKey, namespace); assert();
      const ids = [...new Set(request.chainIds)];
      const chains = collection.chains.filter(chain => ids.includes(chain.id));
      if (!ids.length || ids.length > 3 || chains.length !== ids.length) throw new Error('请选择这份材料中 1 至 3 条有效因果链');
      const preference = request.historicalPreference?.trim() ?? '';
      if (preference.length > 2000 || /<%|%>|\{\{/u.test(preference)) throw new Error('历史偏好只接受不超过 2000 字的自然语言');
      const material = await this.materialStatus(collection); assert();
      const context = await this.deps.context(chains, request.kind, preference); assert();
      // Do not use unselected claims from the same floor to expand the creative brief.
      const worldContext = `${context}\n素材出处核验：${JSON.stringify({ sourceChanged: material.sourceChanged, status: material.provenance?.status ?? 'unbound', linkedUnits: material.provenance?.refs.length ?? 0, warnings: material.provenance?.warnings ?? [] })}\n收藏只为炼金提供关系，不自动写成现行史实；仅采用玩家本次选中的链`;
      const prompt = request.kind === 'event' ? buildAlchemyEventPrompt({ chains, worldContext, storyPreference: preference }) : buildAlchemyMonsterPrompt({ chains, tier: request.tier as AlchemyTier, worldContext, historicalPreference: preference });
      const result = await this.deps.generator.generate('alchemy', `${prompt.system}\n\n${prompt.user}`, { progressLabel: request.kind === 'event' ? '编织叙事症结' : '凝成历史怪物' }); assert();
      const document = parseAlchemyDocument(parseJson(result));
      if (document.kind !== request.kind || (document.kind === 'monster' && document.tier !== request.tier)) throw new Error('产物方向或层级与选择不符，未扣款');
      const id = crypto.randomUUID();
      if (document.kind === 'monster') {
        // 落点必须是核对结果而不是创作自由：纪元与地点逐字取自本次材料。
        assertMonsterAnchoring(document, worldContext, preference);
        const target = buildMonsterEntryTarget({ namespace, artifactId: id, requestId: id, monster: document });
        const reality = await this.deps.host.getRuinRuntimeSnapshot(); assert();
        // Reuse the actual entry contract before saving/charging, rather than
        // selling a structurally valid monster whose landing cannot be entered.
        buildRuinTargetEntryContract(target, { time: reality.realityTime, location: reality.realityLocation });
      }
      const artifact: AlchemyArtifact = { id, key: recordKey(namespace, 'alchemy-artifact', id), namespace, requestId: id, collectionKey: collection.key, chainIds: ids, selectedChains: structuredClone(chains), provenance: material.provenance, document, ejs: document.kind === 'event' ? compileAlchemyEjs(document, id) : '', price, pricingRevision: JSON.stringify(prices), createdAt: Date.now() };
      // A generated document is a quote only. No floor variable or FP write.
      await this.deps.repository.saveArtifact(artifact); assert();
      return artifact;
    });
  }
  async removeArtifact(key: string): Promise<void> {
    return this.exclusive('删除卷宗', async (assert, namespace) => {
      const artifact = await this.artifact(key, namespace); assert();
      this.armedStarts.delete(artifact.key);
      await this.deps.repository.deleteArtifact(artifact.key); assert();
      await this.refresh();
    });
  }
  async pay(_key: string, _expectedPrice: number): Promise<void> {
    throw new Error('工作台不再直接扣取FP，请启用卷宗或进入历史，由首次生效正文结算');
  }
  private async requireReady(key: string, namespace: WorkbenchNamespace) {
    const artifact = await this.artifact(key, namespace);
    const signals = this.payment.signals(); const names = alchemyEventSignals(artifact.id);
    const paid = this.payment.isPaid(artifact);
    if (!paid && signals.some(signal => signal.startsWith(names.prefix))) throw new Error('正文已出现进度但没有付款记录，请先核对原楼层；工作台不会补扣');
    const start = alchemyStartState(artifact, this.deps.runtime);
    if (!signals.includes(names.started) && (start === 'unverified' || (start === 'pending' && this.armedStarts.has(artifact.key)))) throw new Error('卷宗已请求启用，正在等待或核对首次正文结算，请勿重复启用');
    if (!Number.isSafeInteger(artifact.price) || artifact.price < 1 || artifact.price > 1_000_000) throw new Error('卷宗报价无效，未启用');
    if (!paid) {
      const balance = this.payment.balance();
      if (balance === null || balance < artifact.price) throw new Error(balance === null ? '命运点数尚未就绪，未启用卷宗' : `FP 不足：需要 ${artifact.price}，当前 ${balance}`);
    }
    const invalid = artifact.document.kind === 'event'
      ? !inspectAlchemyEventState(artifact.document, artifact.id, signals).valid
      : inspectMonsterState(artifact.id, signals) === 'invalid';
    if (invalid) throw new Error('这份卷宗的事件信号前后不一致，请核对当前楼层；没有修改原信号');
    if ([names.completed, names.failed, names.abandoned].some(value => signals.includes(value))) throw new Error('这份卷宗已结束，不可重复启用或领取奖励');
    const active = (await this.deps.repository.artifacts(namespace)).find(other => other.id !== artifact.id && (signals.includes(alchemyEventSignals(other.id).started) || alchemyStartState(other, this.deps.runtime) === 'unverified' || (alchemyStartState(other, this.deps.runtime) === 'pending' && this.armedStarts.has(other.key))) && ![alchemyEventSignals(other.id).completed, alchemyEventSignals(other.id).failed, alchemyEventSignals(other.id).abandoned].some(value => signals.includes(value)));
    if (active) throw new Error(`请先完成或收束「${active.document.title}」，首版同时追踪一份炼金卷宗`);
    return artifact;
  }
  async activate(key: string) {
    return this.exclusive('启用叙事症结', async (assert, namespace) => {
      const authorize = this.payment.authorizeCurrentFloor();
      const artifact = await this.requireReady(key, namespace); assert();
      if (artifact.document.kind !== 'event') throw new Error('历史怪物请使用入史按钮');
      authorize(); artifact.startIntent = captureAlchemyStart(this.deps.runtime);
      await this.deps.repository.saveArtifact(artifact); assert(); this.armedStarts.add(artifact.key); await this.refresh();
    });
  }
  async abandon(key: string) {
    return this.exclusive('收束追踪', async (assert, namespace) => {
      const artifact = await this.artifact(key, namespace); assert(); const names = alchemyEventSignals(artifact.id);
      if ([names.completed, names.failed, names.abandoned].some(value => this.payment.signals().includes(value))) return;
      if (!this.payment.signals().includes(names.started)) {
        const state = alchemyStartState(artifact, this.deps.runtime);
        if (state === 'unverified') throw new Error('已有正文但结算未确认，请先核对原楼层；未补扣或重新启用');
        if (state === 'none') throw new Error('卷宗尚未启用，无需结束');
        if (artifact.document.kind === 'monster') throw new Error('入境请求已提交，请用酒馆停止生成或回滚入境玩家楼；不能只清除本地卷宗而保留首楼入境指令');
        delete artifact.startIntent; await this.deps.repository.saveArtifact(artifact); assert(); this.armedStarts.delete(artifact.key); await this.refresh(); return;
      }
      await this.payment.append(namespace, names.abandoned); assert(); await this.refresh();
    });
  }
  async enterHistory(key: string) {
    return this.exclusive('进入历史挑战', async (assert, namespace) => {
      const authorize = this.payment.authorizeCurrentFloor();
      const artifact = await this.requireReady(key, namespace); assert();
      if (artifact.document.kind !== 'monster') throw new Error('只有历史怪物使用此入口');
      const runtime = await this.deps.host.getRuinRuntimeSnapshot(); assert();
      if (runtime.flowState !== 'idle') throw new Error('请先完成当前墟境并遣返，不能叠加入境');
      const started = this.payment.signals().includes(alchemyEventSignals(artifact.id).started);
      const target = buildMonsterEntryTarget({ namespace, artifactId: artifact.id, requestId: crypto.randomUUID(), recordKey: artifact.key, monster: artifact.document, signals: this.payment.signals(),
        ...(!started ? { settlement: { price: artifact.price, paid: this.payment.isPaid(artifact) } } : {}),
        causalOrigin: artifact.selectedChains?.length
          ? `本次炼金取用「${artifact.selectedChains.map(chain => chain.title).join('」「')}」的关系作为新挑战的创作来源，不把原材料人物和事件自动改成这处历史的既成事实`
          : undefined });
      // Validate again at the actual visit boundary: the player's reality time
      // may have changed since purchase. Failure must not append started.
      buildRuinTargetEntryContract(target, { time: runtime.realityTime, location: runtime.realityLocation });
      if (artifact.visitRunIds !== undefined && (!Array.isArray(artifact.visitRunIds)
        || artifact.visitRunIds.some(id => typeof id !== 'string' || !id.trim()))) {
        throw new Error('卷宗的历史访问记录格式异常，未覆盖原记录或进入历史');
      }
      const nextRunId = buildRuinRunId(target.source.requestId, target.nodeId);
      artifact.visitRunIds = [...new Set([...(artifact.visitRunIds ?? []), ...(artifact.runId ? [artifact.runId] : []), nextRunId])];
      artifact.runId = nextRunId;
      authorize();
      if (!started) artifact.startIntent = captureAlchemyStart(this.deps.runtime);
      await this.deps.repository.saveArtifact(artifact); assert();
      authorize();
      if (!started) this.armedStarts.add(artifact.key);
      await this.deps.enter(target); assert(); await this.refresh();
    });
  }
  async updatePrices(prices: AlchemyPrices) { this.deps.assertEnabled(); const parsed = validateAlchemyPrices(prices); this.deps.savePrices(parsed); this.deps.changed(); return parsed; }
  async updateEvent(key: string, source: string, expectedSource: string): Promise<AlchemyArtifact> {
    return this.exclusive('保存事件文稿', async (assert, namespace) => {
      const floor = this.deps.runtime.getLastMessageId();
      const swipe = this.deps.runtime.getMessageSwipeId(floor);
      const current = () => {
        assert();
        if (floor !== this.deps.runtime.getLastMessageId() || swipe !== this.deps.runtime.getMessageSwipeId(floor)) throw new Error('楼层或回复分支已变化，未保存旧编辑');
        if (this.deps.runtime.isGenerating?.()) throw new Error('正文正在生成，请结束后再保存事件文稿');
      };
      current();
      const artifact = await this.artifact(key, namespace); current();
      if (artifact.document.kind !== 'event') throw new Error('只有事件链可以编辑 EJS 文稿');
      if (artifact.ejs !== expectedSource) throw new Error('卷宗已有新修改，请先核对最新原稿；当前输入仍保留');
      const document = parseEditedAlchemyEjs(source, artifact.document, artifact.id);
      const state = inspectAlchemyEventState(artifact.document, artifact.id, this.payment.signals());
      if (!state.valid || !['inactive', 'active'].includes(state.status)) throw new Error('已结束或进度异常的事件只供查阅，不再改写');
      if (state.attainedNodeIds.some(id => JSON.stringify(document.nodes.find(node => node.id === id)) !== JSON.stringify(artifact.document.kind === 'event' && artifact.document.nodes.find(node => node.id === id)))) throw new Error('已经发生的关口不能改写，请只编辑尚未发生的内容');
      const next = { ...artifact, document, ejs: compileAlchemyEjs(document, artifact.id) };
      current(); await this.deps.repository.saveArtifact(next, expectedSource); assert();
      // Never debit FP or change progress when editing a local document.
      await this.refresh();
      return next;
    });
  }
  private view(artifact: AlchemyArtifact, signals: string[], runId: string, inHistory: boolean, generationType?: string): AlchemyArtifactView {
    const names = alchemyEventSignals(artifact.id);
    const paid = signals.includes(alchemyPaidSignal(artifact));
    let state: AlchemyArtifactView['state'] = 'ready';
    let currentPrompt = '';
    if (!paid && signals.some(signal => signal.startsWith(names.prefix))) return { ...artifact, state: 'pending', settlement: 'unverified', currentPrompt: '' };
    if (!signals.includes(names.started)) {
      const start = alchemyStartState(artifact, this.deps.runtime, generationType);
      if (start !== 'none') {
        const authorized = this.armedStarts.has(artifact.key) || (['regenerate','swipe'].includes(generationType ?? '') && this.payment.isPaid(artifact));
        if (start === 'pending' && !authorized) return { ...artifact, state: 'ready', settlement: paid ? 'confirmed' : 'quoted', currentPrompt: '' };
        const knownVisit = runId && (artifact.runId === runId || artifact.visitRunIds?.includes(runId));
        if (start === 'pending' && artifact.document.kind === 'event') currentPrompt = buildPendingAlchemyEvent(artifact, paid);
        else if (start === 'pending' && knownVisit && inHistory && artifact.document.kind === 'monster') currentPrompt = buildAlchemySettlementPrompt(artifact.id, artifact.price, paid, 'monster') + '\n' + buildMonsterChallengePrompt(artifact.document, artifact.id, [names.started]);
        return { ...artifact, state: 'pending', settlement: start === 'pending' ? 'pending' : 'unverified', currentPrompt };
      }
    }
    if (paid && artifact.document.kind === 'event') {
      const event = inspectAlchemyEventState(artifact.document, artifact.id, signals);
      if (!event.valid) return { ...artifact, state: 'invalid', currentPrompt: event.diagnostic };
      if (event.status !== 'inactive') state = event.status;
      currentPrompt = projectAlchemyEvent(artifact.document, artifact.id, signals);
    } else if (paid) {
      const monsterState = inspectMonsterState(artifact.id, signals);
      if (monsterState !== 'inactive') state = monsterState;
      if (state === 'active') {
        const knownVisit = runId && (artifact.runId === runId || (Array.isArray(artifact.visitRunIds) && artifact.visitRunIds.includes(runId)));
        if (!knownVisit || !inHistory) state = 'outside-history';
        else currentPrompt = buildMonsterChallengePrompt(artifact.document as AlchemyMonsterDocument, artifact.id, signals);
      }
    }
    return { ...artifact, state, settlement: paid ? 'confirmed' : 'quoted', currentPrompt };
  }
  async snapshot(): Promise<AlchemySnapshot> {
    const identity = this.identity(); identity.assert();
    const [collections, artifacts, runtime] = await Promise.all([this.deps.repository.collections(identity.ns), this.deps.repository.artifacts(identity.ns), this.deps.host.getRuinRuntimeSnapshot()]); identity.assert();
    const signals = this.payment.signals();
    const materials = await Promise.all(collections.map(collection => this.materialStatus(collection))); identity.assert();
    return { balance: this.payment.balance(), prices: this.prices(), collections: materials, artifacts: artifacts.map(a => this.view(a, signals, runtime.runId, runtime.flowState !== 'idle')), busy: this.busy, canEnterHistory: runtime.flowState === 'idle', injectionStatus: this.injectionStatus };
  }
  async refresh(generationType?: string): Promise<void> {
    const generation = generationType !== undefined;
    // A background MVU/read refresh must not overwrite the awaited generation
    // projection (especially regenerate/swipe, which reads the preceding floor).
    if (!generation && this.preparingGeneration > 0) return;
    if (!generation && this.deps.runtime.isGenerating?.() === true) {
      this.deferIdleRefresh();
      return;
    }
    this.clearIdleRefresh();
    if (generation) { this.generationEpoch += 1; this.preparingGeneration += 1; }
    try { await this.refreshProjection(generationType); }
    finally { if (generation) this.preparingGeneration -= 1; }
  }
  private clearIdleRefresh() {
    if (this.idleRefreshTimer !== undefined) clearTimeout(this.idleRefreshTimer);
    this.idleRefreshTimer = undefined;
  }
  private deferIdleRefresh(attempt = 0) {
    if (this.idleRefreshTimer !== undefined) return;
    const epoch = this.epoch, generation = this.generationEpoch;
    let namespace: string;
    try { namespace = namespaceKey(this.deps.namespace()); } catch { return; }
    // Render/MVU/end notifications can arrive before the host releases its
    // generating flag. Bounded idle checks perform no model or variable writes.
    this.idleRefreshTimer = setTimeout(() => {
      this.idleRefreshTimer = undefined;
      if (epoch !== this.epoch || generation !== this.generationEpoch || this.preparingGeneration > 0) return;
      try { if (namespace !== namespaceKey(this.deps.namespace())) return; } catch { return; }
      if (this.deps.runtime.isGenerating?.() === true) {
        if (attempt < 119) this.deferIdleRefresh(attempt + 1);
        else { this.injectionStatus = 'unverified'; this.deps.changed(); }
        return;
      }
      void this.refresh().then(() => this.deps.changed()).catch(() => {
        // writePrompt already records the failed write; do not expose chat data.
        this.deps.changed();
      });
    }, 500);
  }
  private async refreshProjection(generationType?: string): Promise<void> {
    const ticket = ++this.promptEpoch;
    let text = '';
    let readFailed = false;
    try {
      const identity = this.identity();
      identity.assert();
      const [artifacts, runtime] = await Promise.all([this.deps.repository.artifacts(identity.ns), this.deps.host.getRuinRuntimeSnapshot()]);
      identity.assert();
      if (artifacts.length) {
        const { signals, runId, inHistory } = resolveAlchemyProjection(this.deps.runtime, this.deps.bindings, runtime, generationType);
        text = artifacts.map(a => this.view(a, signals, runId, inHistory, generationType)).filter(a => ['active','pending'].includes(a.state) && a.currentPrompt).map(a => a.currentPrompt).join('\n\n');
      }
    } catch { text = ''; readFailed = true; }
    if (ticket !== this.promptEpoch) return;
    await this.writePrompt(text, ticket);
    if (readFailed && ticket === this.promptEpoch) this.injectionStatus = 'unverified';
  }
  private async writePrompt(text: string, ticket: number) {
    const writing = this.writes.catch(() => undefined).then(async () => {
      if (ticket !== this.promptEpoch) return;
      await this.deps.runtime.setExtensionPrompt(PROMPT_KEY, text, 1, 0, false, 0, null);
      if (ticket === this.promptEpoch) this.injectionStatus = text ? 'active' : 'clear';
    });
    this.writes = writing;
    try { await writing; } catch (error) { this.injectionStatus = 'unverified'; throw error; }
  }
  cancel() { this.epoch += 1; this.armedStarts.clear(); this.clearIdleRefresh(); this.payment.invalidate(); this.deps.generator.cancel?.('alchemy'); this.deps.status('cancelled', '炼金操作已停止，已保存的卷宗保留'); }
  async contextChanged() { this.cancel(); await this.writePrompt('', ++this.promptEpoch); }
}

function inspectMonsterState(id: string, signals: string[]): 'inactive' | 'active' | 'completed' | 'failed' | 'abandoned' | 'invalid' {
  const names = alchemyEventSignals(id);
  const own = signals.filter(signal => signal.startsWith(names.prefix));
  if (!own.length) return 'inactive';
  if (own[0] !== names.started) return 'invalid';
  let encountered = false;
  let state: ReturnType<typeof inspectMonsterState> = 'active';
  for (const signal of own.slice(1)) {
    if (state !== 'active') return 'invalid';
    if (signal === `${names.prefix}encountered` && !encountered) encountered = true;
    else if (signal === names.abandoned) state = 'abandoned';
    else if (signal === names.completed && encountered) state = 'completed';
    else if (signal === names.failed && encountered) state = 'failed';
    else return 'invalid';
  }
  return state;
}

