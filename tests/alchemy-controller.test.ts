import assert from 'node:assert/strict';
import test from 'node:test';
import { AlchemyController } from '../src/alchemy/controller.ts';
import { MemoryShixiangRepository, type ShixiangExhibit } from '../src/alchemy/shixiangRepository.ts';
import { MemoryRuinCharacterReferenceRepository, type RuinShixiangReference } from '../src/storage/ruinReferences.ts';
import { ALCHEMY_CARDS_PER_SOURCE } from '../src/alchemy/cards.ts';
import { prepareAlchemyExtractionSource } from '../src/alchemy/extractionSource.ts';
import { MemoryAlchemyRepository, type AlchemyRepository } from '../src/alchemy/repository.ts';
import type { AlchemyCard } from '../src/alchemy/cards.ts';
import type { AlchemyCollection } from '../src/alchemy/contracts.ts';
import type { RuntimeChatMessage, TavernRuntime } from '../src/runtime/contracts.ts';
import type { TavernDataBindings } from '../src/runtime/tavernHost.ts';
import type { HostAdapter, RuinRuntimeSnapshot } from '../src/adapters/host.ts';
import type { BiographyRepository } from '../src/storage/biographies.ts';
import { namespaceKey, recordKey, type WorkbenchNamespace } from '../src/core/namespace.ts';
import { fingerprintText } from '../src/runtime/transactionIdentity.ts';

const SOURCE = '玩家进城时被卫兵拦下，于是打算找一位担保人。';
const sampleCardOutput = (evidenceId = 's1') => JSON.stringify({
  status: 'ok',
  cards: [
    { name: '卫兵', category: '人物', tags: ['职业', '见证者'], evidenceId, proper: false, effect: '城门前伸出的长戟记住了这次受阻。' },
  ],
  reused: [],
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function harness() {
  let ns: WorkbenchNamespace = { characterKey: 'card', chatId: 'chat-a' };
  const memory = new MemoryAlchemyRepository();
  const repository: AlchemyRepository = {
    collections: namespace => memory.collections(namespace),
    cards: namespace => memory.cards(namespace),
    saveCards: (namespace, cards) => memory.saveCards(namespace, cards),
    deleteCards: (namespace, ids) => memory.deleteCards(namespace, ids),
    clear: namespace => memory.clear(namespace),
    saveCollection: record => memory.saveCollection(record),
  };
  let messages: RuntimeChatMessage[] = [{ message_id: 0, role: 'assistant', message: SOURCE, swipe_id: 0 }];
  const data = new Map<string, Map<number, Record<string, unknown>>>();
  const vars = () => {
    let chat = data.get(namespaceKey(ns));
    if (!chat) { chat = new Map([[0, { stat_data: { 命运点数: 10_000, 事件: { 信号: [] } } }]]); data.set(namespaceKey(ns), chat); }
    return chat;
  };
  const last = () => messages.at(-1)?.message_id ?? -1;
  const promptWrites: string[] = [];
  let variableWrites = 0;
  let generationCalls = 0;
  let cancelCalls = 0;
  let output: () => Promise<string> = async () => sampleCardOutput();
  let ruin: RuinRuntimeSnapshot = { flowState: 'idle', runId: '', realityTime: '复兴纪元488年', realityLocation: '城门', ruinTime: '', ruinLocation: '' };
  const status: string[] = [];
  const runtime = {
    getLastMessageId: last,
    getChatMessages: (range: number | string) => typeof range === 'number' ? messages.filter(m => m.message_id === range).map(m => structuredClone(m)) : structuredClone(messages),
    getMessageSwipeId: (id: number) => messages.find(m => m.message_id === id)?.swipe_id ?? null,
    isGenerating: () => false,
    setExtensionPrompt: async (_key: string, text: string) => { promptWrites.push(text); },
  } as unknown as TavernRuntime;
  const bindings = {
    getCurrentVariables: () => structuredClone(vars().get(last()) ?? {}),
    getMessageVariables: (id: number) => structuredClone(vars().get(id) ?? {}),
    replaceMessageVariables: async (id: number, value: Record<string, unknown>) => { variableWrites++; vars().set(id, structuredClone(value)); },
  } as unknown as TavernDataBindings;
  const deps: ConstructorParameters<typeof AlchemyController>[0] = {
    runtime, bindings, repository, namespace: () => ns,
    host: { getRuinRuntimeSnapshot: async () => structuredClone(ruin) } as unknown as HostAdapter,
    biographies: { get: async () => undefined, list: async () => [] } as unknown as BiographyRepository,
    generator: { generate: async () => { generationCalls++; return output(); }, cancel: () => { cancelCalls++; } },
    assertEnabled: () => {},
    context: async () => '经核对的历史参考', changed: () => {}, status: (_phase, text) => { status.push(text); },
  };
  const controller = new AlchemyController(deps);
  const getVars = () => structuredClone(vars().get(last()) ?? {});
  async function seed(overrides: Partial<AlchemyCollection> = {}): Promise<AlchemyCollection> {
    const value: AlchemyCollection = { id: 'source_01', key: recordKey(ns, 'alchemy-source', 'source_01'), namespace: structuredClone(ns), title: '材料', source: { kind: 'chat', messageId: 0, swipeId: 0, hash: fingerprintText(`0:${SOURCE}`) }, sourceText: SOURCE, createdAt: 1, ...overrides };
    await memory.saveCollection(value); return value;
  }
  return { controller, memory, deps, seed, getVars,
    namespace: () => structuredClone(ns), variableWrites: () => variableWrites, promptWrites,
    calls: () => generationCalls, cancelCalls: () => cancelCalls, status,
    setOutput: (fn: () => Promise<string>) => { output = fn; },
    changeSource: () => { messages[0]!.message += ' 来源已修改'; },
    switchChat: () => { ns = { ...ns, chatId: 'chat-b' }; },
    setFloor: (id: number, value: Record<string, unknown>, message = '新增楼层', role: RuntimeChatMessage['role'] = 'assistant') => { messages.push({ message_id: id, role, message, swipe_id: 0 }); vars().set(id, structuredClone(value)); },
  };
}

test('在异步读写之间切聊天，选择、移出、排除失效参考及删除藏品都保留正确的存档归属', async () => {
  for (const op of ['select', 'remove', 'list', 'delete-before', 'delete-after'] as const) {
    const h = harness();
    const exhibits = new MemoryShixiangRepository();
    const refs = new MemoryRuinCharacterReferenceRepository();
    const controller = new AlchemyController({ ...h.deps, shixiangRepository: exhibits, ruinReferences: refs });
    const a = h.namespace(), b = { ...a, chatId: 'chat-b' };
    const ref: RuinShixiangReference = { exhibitId: 'same', referenceId: 'same:n1', title: '旧渡口', form: '地点', subtypes: ['港口'], nodeId: 'n1', era: '复兴纪元', place: '北城', hook: '寻访旧渡口' };
    for (const ns of [a, b]) {
      await refs.writeShixiang(ns, [{ ...ref, title: ns.chatId }]);
      await exhibits.saveExhibit({ id: 'same', namespace: ns, status: 'ready', control: { form: '地点' },
        document: { title: ref.title, subtypes: ref.subtypes, annals: [{ id: 'n1', change: '渡口开放' }], hook: { entryId: 'n1' } },
      } as ShixiangExhibit);
    }
    const read = refs.readShixiang.bind(refs);
    if (op === 'delete-before') {
      const list = exhibits.exhibits.bind(exhibits);
      exhibits.exhibits = async ns => { const result = await list(ns); h.switchChat(); return result; };
    } else {
      refs.readShixiang = async ns => { const result = await read(ns); h.switchChat(); return result; };
    }
    if (op === 'delete-after') await controller.deleteShixiangExhibit('same');
    else {
      const action = op === 'select' ? controller.selectShixiangReference('same')
        : op === 'remove' ? controller.removeShixiangReference('same')
        : op === 'list' ? controller.listShixiangReferences() : controller.deleteShixiangExhibit('same');
      await assert.rejects(action, /聊天.*取消/u, op);
    }
    assert.deepEqual((await read(a)).map(item => item.title), op === 'delete-after' ? [] : ['chat-a'], op);
    assert.deepEqual((await read(b)).map(item => item.title), ['chat-b'], op);
    assert.equal((await exhibits.exhibits(a)).length, op === 'delete-after' ? 0 : 1, op);
    assert.equal((await exhibits.exhibits(b)).length, 1, op);
  }
  // 选中事相参考时注入事相整体（intro/summary/完整annals），旧单节点存档也能被 list 自动补全
  const h = harness();
  const exhibits = new MemoryShixiangRepository();
  const refs = new MemoryRuinCharacterReferenceRepository();
  const controller = new AlchemyController({ ...h.deps, shixiangRepository: exhibits, ruinReferences: refs });
  await exhibits.saveExhibit({
    id: 'ex-whole', namespace: h.namespace(), status: 'ready', control: { form: '物品' },
    document: {
      title: '霜铸长剑', subtypes: ['武器', '剑'],
      intro: '一柄在英雄纪元寒冬受冷气异变的试作武器。',
      dossier: { identity: '冰焰试作原型剑', specs: { material: '锻钢与寒铁', category: '单手剑' }, lore: '剑脊嵌有一道暗蓝冻裂纹。' },
      history: '最初仅是一箱普通火系武器，经历寒夜劈砍异变后分化出量产改型。',
      annals: [
        { id: 'n0', stage: 'origin', era: '英雄纪元', start: '英雄纪元12年', place: '金谷城', change: '商人运货入城遇阻' },
        { id: 'n1', stage: 'turning-point', era: '英雄纪元', start: '英雄纪元13年', place: '金谷城', change: '吸纳寒气化为冰焰' },
        { id: 'n2', stage: 'end', era: '复兴纪元', start: '复兴纪元20年', place: '北方防线', change: '原型剑随防线失守下落不明' },
      ],
      hook: { entryId: 'n1', clue: '量产二型改的来源', action: '查金谷城军械档案' },
    },
  } as unknown as ShixiangExhibit);
  const selected = await controller.selectShixiangReference('ex-whole');
  assert.equal(selected[0]?.intro, '一柄在英雄纪元寒冬受冷气异变的试作武器。');
  assert.match(selected[0]?.summary ?? '', /冰焰试作原型剑[\s\S]*锻钢与寒铁[\s\S]*量产改型/u);
  assert.equal(selected[0]?.annals?.length, 3);
  await refs.writeShixiang(h.namespace(), [{ exhibitId: 'ex-whole', referenceId: 'ex-whole:n1', title: '霜铸长剑', form: '物品', subtypes: ['武器'], nodeId: 'n1', era: '英雄纪元', place: '金谷城', hook: '旧钩子' }]);
  const hydrated = await controller.listShixiangReferences();
  assert.equal(hydrated[0]?.annals?.length, 3);
  assert.equal(hydrated[0]?.intro, '一柄在英雄纪元寒冬受冷气异变的试作武器。');
});

test('contextChanged 和 clearLegacyPrompt 会清空旧版炼金提示词残留', async () => {
  const h = harness();
  await h.controller.clearLegacyPrompt();
  assert.equal(h.promptWrites.at(-1), '');
  h.switchChat();
  await h.controller.contextChanged();
  assert.equal(h.promptWrites.at(-1), '');
});

test('changed source hash blocks stale collection and marks existing immutable materials changed', async () => {
  const h = harness(); const source = (await h.controller.listSources('chat'))[0]!;
  const saved = await h.controller.collect(source);
  h.changeSource();
  await assert.rejects(h.controller.collect(source), /来源已变化/);
  const snapshot = await h.controller.snapshot();
  assert.equal(snapshot.collections[0]!.sourceChanged, true);
  assert.equal(snapshot.collections[0]!.sourceText, saved.sourceText);
  assert.equal(h.variableWrites(), 0);
});

test('splitCards 按非 context 片段本地回填 quote，忽略无效与 context 的 evidenceId，并保留原件与未知字段', async () => {
  const h = harness();
  const text = '<tp>复兴纪元488年</tp>旅人进城时被卫兵拦下，于是打算找一位担保人。<UpdateVariable>隐藏更新</UpdateVariable>';
  h.setFloor(1, h.getVars(), text);
  const collection = await h.controller.collect((await h.controller.listSources('chat'))[0]!);
  await h.memory.saveCollection({ ...collection, customField: { keep: 'unknown data' } } as any);
  const material = prepareAlchemyExtractionSource(text);
  const contextSeg = material.segments.find(segment => segment.kind === 'context')!;
  const storySeg = material.segments.find(segment => segment.kind === 'story')!;
  h.setOutput(async () => JSON.stringify({
    status: 'ok',
    cards: [
      { name: '卫兵', category: '人物', tags: ['职业', '见证者'], evidenceId: storySeg.id, effect: '拦在门前的眼神记下了来客。' },
      { name: '纪年注记', category: '骨架', tags: ['因果形状', '阻拦绕行'], evidenceId: contextSeg.id, effect: '时间标记不应回填为引文。' },
      { name: '担保人', category: '人物', tags: ['职业', '担保人'], evidenceId: 's999', effect: '尚未现身的托付对象。' },
    ],
    reused: [],
  }));
  const created = await h.controller.splitCards(collection.key);
  assert.equal(created.length, 3);
  assert.equal(created[0]!.evidenceId, storySeg.id);
  assert.equal(created[0]!.quote, storySeg.text);
  assert.equal(created[1]!.evidenceId, undefined);
  assert.equal(created[1]!.quote, undefined);
  assert.equal(created[2]!.evidenceId, undefined);
  assert.equal(created[2]!.quote, undefined);
  const stored = (await h.memory.collections(h.namespace()))[0]!;
  assert.equal(stored.sourceText, text);
  assert.deepEqual((stored as any).customField, { keep: 'unknown data' });
  assert.equal(h.calls(), 1);
  assert.equal(h.variableWrites(), 0);
});

test('splitCards 单份材料上限为 15 张，超出部分不会落库', async () => {
  assert.equal(ALCHEMY_CARDS_PER_SOURCE, 15);
  const h = harness();
  const source = await h.seed();
  const storySeg = prepareAlchemyExtractionSource(source.sourceText).segments.find(segment => segment.kind !== 'context')!;
  h.setOutput(async () => JSON.stringify({
    status: 'ok',
    cards: Array.from({ length: 18 }, (_, index) => ({
      name: `试件${index + 1}`,
      category: '物件',
      tags: ['物件通名', '信物'],
      evidenceId: storySeg.id,
      effect: `第 ${index + 1} 件被留在门边的随身物件。`,
    })),
    reused: [],
  }));
  const created = await h.controller.splitCards(source.key);
  assert.equal(created.length, 15);
  assert.equal((await h.memory.cards(h.namespace())).length, 15);
  assert.equal(h.calls(), 1);
  assert.equal(h.variableWrites(), 0);
});

test('splitCards 遇到残缺 JSON 或空返回时保留原有因果卡且不自动重试', async () => {
  const existingCard = (sourceKey: string): AlchemyCard => ({
    id: 'old-card', name: '旧凭据', canonical: '旧凭据', category: '物件',
    tags: ['物件通名', '凭据'], proper: false, sourceKey, createdAt: 1,
  });

  const broken = harness();
  const brokenSource = await broken.seed();
  await broken.memory.saveCards(broken.namespace(), [existingCard(brokenSource.key)]);
  broken.setOutput(async () => '{"cards":');
  await assert.rejects(broken.controller.splitCards(brokenSource.key), /原有因果卡均已保留/u);
  assert.deepEqual((await broken.memory.cards(broken.namespace())).map(card => card.id), ['old-card']);
  assert.equal(broken.calls(), 1);
  assert.equal(broken.variableWrites(), 0);

  const empty = harness();
  const emptySource = await empty.seed();
  await empty.memory.saveCards(empty.namespace(), [existingCard(emptySource.key)]);
  empty.setOutput(async () => JSON.stringify({ status: 'empty', cards: [], reused: [] }));
  assert.deepEqual(await empty.controller.splitCards(emptySource.key), []);
  assert.deepEqual((await empty.memory.cards(empty.namespace())).map(card => card.id), ['old-card']);
  assert.equal(empty.calls(), 1);
  assert.equal(empty.variableWrites(), 0);
});

test('splitCards 重拆会替换同 sourceKey 与旧档 sourceChainId 关联卡片，保留其他材料卡片', async () => {
  const h = harness();
  const legacyChains = [{ id: 'legacy_chain', title: '旧链', nodes: [{ id: 'n1', quote: '卫兵', relation: '拦下', certainty: 'fact' as const }] }];
  const source = await h.seed({ chains: legacyChains });
  await h.memory.saveCards(h.namespace(), [
    { id: 'current-floor', name: '旧卡一', canonical: '旧卡一', category: '物件', tags: ['物件通名', '凭据'], proper: false, sourceKey: source.key, createdAt: 1 },
    { id: 'legacy-chain-card', name: '旧卡二', canonical: '旧卡二', category: '地点', tags: ['地点通名', '门槛'], proper: false, sourceChainId: 'legacy_chain', createdAt: 1 },
    { id: 'other-floor', name: '他处信物', canonical: '他处信物', category: '物件', tags: ['物件通名', '信物'], proper: false, sourceKey: 'other-source', createdAt: 1 },
  ]);
  const storySeg = prepareAlchemyExtractionSource(source.sourceText).segments.find(segment => segment.kind !== 'context')!;
  h.setOutput(async () => sampleCardOutput(storySeg.id));
  const created = await h.controller.splitCards(source.key);
  assert.equal(created.length, 1);
  const storedNames = (await h.memory.cards(h.namespace())).map(card => card.name).sort();
  assert.deepEqual(storedNames, ['他处信物', '卫兵']);
});

test('protocol-only material is kept without making a pointless split request', async () => {
  const h = harness();
  h.setFloor(1, h.getVars(), '<UpdateVariable><Analysis>仅更新说明</Analysis></UpdateVariable><summary>重复摘要</summary>');
  const collection = await h.controller.collect((await h.controller.listSources('chat'))[0]!);
  const result = await h.controller.splitCards(collection.key);
  assert.deepEqual(result, []);
  assert.equal(h.calls(), 0);
  assert.equal(h.variableWrites(), 0);
  assert.equal((await h.memory.collections(h.namespace()))[0]!.sourceText, collection.sourceText);
});

test('stopping or switching chat during splitCards cannot save a late valid response', async () => {
  for (const change of ['cancel', 'switch'] as const) {
    const h = harness(); const source = await h.seed(); const result = deferred<string>();
    const started = deferred<void>(); h.setOutput(() => { started.resolve(); return result.promise; });
    const pending = h.controller.splitCards(source.key); await started.promise;
    if (change === 'cancel') h.controller.cancel(); else h.switchChat();
    result.resolve(sampleCardOutput());
    await assert.rejects(pending, /取消/u);
    assert.deepEqual(await h.memory.cards(source.namespace), []);
    assert.equal(h.variableWrites(), 0); assert.equal(h.calls(), 1);
  }
});

test('空闲取消或回滚不广播状态；运行中重复取消仅通知一次且不补发 error', async () => {
  const idle = harness();
  const idleEvents: string[] = [];
  const idleController = new AlchemyController({ ...idle.deps, status: (phase, text) => { idleEvents.push(`${phase}:${text}`); } });
  idleController.cancel();
  await idleController.contextChanged();
  assert.deepEqual(idleEvents, []);
  assert.equal(idle.cancelCalls(), 2);
  assert.equal(idle.promptWrites.at(-1), '');

  const active = harness();
  const activeEvents: string[] = [];
  const activeController = new AlchemyController({ ...active.deps, status: (phase, text) => { activeEvents.push(`${phase}:${text}`); } });
  const source = await active.seed();
  const result = deferred<string>();
  const started = deferred<void>();
  active.setOutput(() => { started.resolve(); return result.promise; });
  const pending = activeController.splitCards(source.key);
  await started.promise;
  await Promise.all([activeController.contextChanged(), activeController.contextChanged()]);
  result.resolve(sampleCardOutput());
  await assert.rejects(pending, /取消/u);
  assert.deepEqual(activeEvents, ['running:拆解因果卡', 'cancelled:炼金操作已停止']);

  const silentEvents: string[] = [];
  const silentController = new AlchemyController({ ...active.deps, status: (phase, text) => { silentEvents.push(`${phase}:${text}`); } });
  const silentResult = deferred<string>();
  const silentStarted = deferred<void>();
  active.setOutput(() => { silentStarted.resolve(); return silentResult.promise; });
  const silentPending = silentController.splitCards(source.key);
  await silentStarted.promise;
  silentController.cancel({ silent: true });
  silentResult.resolve(sampleCardOutput());
  await assert.rejects(silentPending, /取消/u);
  assert.deepEqual(silentEvents, ['running:拆解因果卡']);
});

test('旧版 JSON 冻结传记在列表预览、变动判定、去重收藏与拆卡输入中都会还原为分段正文', async () => {
  const h = harness();
  const ns = h.namespace();
  const bio = {
    schema: 'eyon.biography.v1',
    requestId: 'bacb6d8c-09fc-4191-a718-000000000001',
    target: { name: '杰罗姆' },
    origin: { title: '北境来客', content: '他生于灰雾不散的矿镇。' },
    stages: [{ title: '南下', span: '复兴纪元480年', content: '随商队押运旧铜牌入城。' }],
    status: { title: '现况', content: '仍在港口酒馆打听故人下落。' },
    summary: '带着旧铜牌南下寻人的矿镇旅人。',
  };
  let liveBio = structuredClone(bio);
  const bioKey = recordKey(ns, 'biography', 'jerome');
  const legacyKey = recordKey(ns, 'alchemy-source', 'legacy-bio');
  const prompts: string[] = [];
  const makeRecord = () => ({
    key: bioKey,
    namespace: ns,
    status: 'committed',
    revision: 2,
    biography: structuredClone(liveBio),
  });
  const controller = new AlchemyController({
    ...h.deps,
    biographies: {
      get: async (key: string) => (key === bioKey ? makeRecord() : null),
      list: async () => [makeRecord()],
    } as unknown as BiographyRepository,
    generator: {
      generate: async (_task, prompt) => {
        prompts.push(prompt);
        return sampleCardOutput('s1');
      },
      cancel: () => {},
    },
  });
  await h.memory.saveCollection({
    id: 'legacy-bio',
    key: legacyKey,
    namespace: ns,
    title: '杰罗姆',
    source: { kind: 'biography', key: bioKey, hash: 'legacy-json-hash' },
    sourceText: JSON.stringify(bio, null, 2),
    createdAt: 1,
  });

  const snap = await controller.snapshot();
  assert.equal(snap.collections[0]!.sourceChanged, false);
  assert.match(snap.collections[0]!.sourceText, /北境来客\n他生于灰雾不散的矿镇。/u);
  assert.doesNotMatch(snap.collections[0]!.sourceText, /eyon\.biography\.v1|requestId/u);

  const liveSource = (await controller.listSources('biography'))[0]!;
  assert.equal(snap.collections[0]!.source.hash, liveSource.hash);
  const deduped = await controller.collect(liveSource);
  assert.equal(deduped.key, legacyKey);

  await controller.splitCards(legacyKey);
  assert.match(prompts[0]!, /随商队押运旧铜牌入城。/u);
  assert.doesNotMatch(prompts[0]!, /eyon\.biography\.v1|requestId/u);

  liveBio = { ...structuredClone(bio), summary: '已离开港口前往北方。' };
  const staleSnap = await controller.snapshot();
  assert.equal(staleSnap.collections[0]!.sourceChanged, true);
  assert.match(staleSnap.collections[0]!.sourceText, /带着旧铜牌南下寻人的矿镇旅人。/u);
  assert.doesNotMatch(staleSnap.collections[0]!.sourceText, /eyon\.biography\.v1/u);
});

