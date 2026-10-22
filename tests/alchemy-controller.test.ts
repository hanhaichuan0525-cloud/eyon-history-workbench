import assert from 'node:assert/strict';
import test from 'node:test';
import { AlchemyController } from '../src/alchemy/controller.ts';
import { buildAlchemyExtractionPrompt } from '../src/alchemy/prompts.ts';
import { buildRuinRunId, type RuinEntryTarget } from '../src/workflows/ruinEntry.ts';
import { MemoryAlchemyRepository, type AlchemyRepository } from '../src/alchemy/repository.ts';
import { alchemyPaidSignal, DEFAULT_ALCHEMY_PRICES, readAlchemySignals } from '../src/alchemy/payment.ts';
import { alchemyEventSignals, compileAlchemyEjs } from '../src/alchemy/eventDocument.ts';
import type { AlchemyArtifact, AlchemyCollection } from '../src/alchemy/contracts.ts';
import type { AlchemyEventDocument, AlchemyMonsterDocument } from '../src/alchemy/model.ts';
import type { RuntimeChatMessage, TavernRuntime } from '../src/runtime/contracts.ts';
import type { TavernDataBindings } from '../src/runtime/tavernHost.ts';
import type { HostAdapter, RuinRuntimeSnapshot } from '../src/adapters/host.ts';
import type { BiographyRepository } from '../src/storage/biographies.ts';
import { namespaceKey, recordKey, type WorkbenchNamespace } from '../src/core/namespace.ts';
import { fingerprintText } from '../src/runtime/transactionIdentity.ts';

const SOURCE = '玩家进城时被卫兵拦下，于是打算找一位担保人。';
const chains = [{ id: 'chain_a', title: '通行与担保', nodes: [
  { id: 'n1', quote: '进城时被卫兵拦下', relation: '通行受阻', certainty: 'fact' as const },
  { id: 'n2', quote: '打算找一位担保人', relation: '受阻后打算寻求担保，还未行动', certainty: 'intention' as const },
] }];
const event: AlchemyEventDocument = { kind: 'event', title: '被借走的名字', hook: '城里每个人都记得一个不在场的人', nodes: [
  { id: 'start', title: '查问', content: '守门人等待一位不在场的担保人', condition: '实际交谈并发现异常', requires: [], excludes: [], outcome: 'continue' },
  { id: 'turn', title: '转交', content: '找到一份可以转交的责任', condition: '实际找到责任承担者并作出回应', requires: ['start'], excludes: [], outcome: 'continue' },
  { id: 'end', title: '归还', content: '名字得以归还，仍待玩家落实最后一步', condition: '玩家实际完成归还', requires: ['turn'], excludes: [], outcome: 'completed' },
] };
const monster: AlchemyMonsterDocument = { kind: 'monster', title: '失声驮兽', hook: '商队正在追索无声的脚印', tier: 2, era: '复兴纪元', time: '复兴纪元200年春', location: '阿斯塔利亚大陆中部-旧王国-边境-旧商道哨所', historyFit: '本次炼金新生成的历史挑战，与旧商道环境相容', appearance: '空鞍四足兽', behavior: '跟随沉默的商队', abilities: [{ name: '借声', effect: '短暂吞下近处声响，需要换气', counterplay: '观察喉囊，趁换气行动' }], equipment: [], rewards: [{ name: '空鞍铃', quality: '优良', condition: '平息目标并取回铃铛', description: '能传递短促商队暗号' }], objective: '取回商队货物', victoryCondition: '平息目标并取回实际货物', defeatConsequence: '暂时放弃当前路线，可撤退重整' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function harness() {
  let ns: WorkbenchNamespace = { characterKey: 'card', chatId: 'chat-a' };
  const memory = new MemoryAlchemyRepository();
  let artifactSaves = 0;
  let failSave = -1;
  let listHook: (() => Promise<void>) | undefined;
  const repository: AlchemyRepository = {
    collections: namespace => memory.collections(namespace),
    artifacts: async namespace => { await listHook?.(); return memory.artifacts(namespace); },
    saveCollection: record => memory.saveCollection(record),
    saveArtifact: async (record, expectedEjs) => { artifactSaves++; if (artifactSaves === failSave) throw new Error('模拟本地保存失败'); await memory.saveArtifact(record, expectedEjs); },
    deleteArtifact: async key => { await memory.deleteArtifact(key); },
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
  let output: () => Promise<string> = async () => JSON.stringify(event);
  let ruin: RuinRuntimeSnapshot = { flowState: 'idle', runId: '', realityTime: '复兴纪元488年', realityLocation: '城门', ruinTime: '', ruinLocation: '' };
  const status: string[] = [];
  let enabled = true;
  let generating = false;
  const runtime = {
    getLastMessageId: last,
    getChatMessages: (range: number | string) => typeof range === 'number' ? messages.filter(m => m.message_id === range).map(m => structuredClone(m)) : structuredClone(messages),
    getMessageSwipeId: (id: number) => messages.find(m => m.message_id === id)?.swipe_id ?? null,
    isGenerating: () => generating,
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
    getPrices: () => DEFAULT_ALCHEMY_PRICES, savePrices: () => {},
    assertEnabled: () => { if (!enabled) throw new Error('已关闭炼金'); },
    context: async () => '经核对的历史参考', enter: async () => {}, changed: () => {}, status: (_phase, text) => { status.push(text); },
  };
  const controller = new AlchemyController(deps);
  const getVars = () => structuredClone(vars().get(last()) ?? {});
  const setSignals = (signals: string[]) => {
    const value = getVars(); (value.stat_data as any).事件.信号 = signals; vars().set(last(), value);
  };
  async function seed(): Promise<AlchemyCollection> {
    const value: AlchemyCollection = { id: 'source_01', key: recordKey(ns, 'alchemy-source', 'source_01'), namespace: structuredClone(ns), title: '材料', source: { kind: 'chat', messageId: 0, swipeId: 0, hash: fingerprintText(`0:${SOURCE}`) }, sourceText: SOURCE, chains: structuredClone(chains), createdAt: 1 };
    await memory.saveCollection(value); return value;
  }
  async function craft() {
    const source = await seed();
    return controller.craft({ collectionKey: source.key, chainIds: ['chain_a'], kind: 'event', expectedPrice: 300 });
  }
  return { controller, memory, deps, seed, craft, getVars, setSignals,
    setVariables: (value: Record<string, unknown>) => { vars().set(last(), structuredClone(value)); },
    rewind: (id: number) => { messages = messages.filter(message => message.message_id <= id); },
    namespace: () => structuredClone(ns), variableWrites: () => variableWrites, promptWrites,
    calls: () => generationCalls, cancelCalls: () => cancelCalls, status,
    setOutput: (fn: () => Promise<string>) => { output = fn; },
    failArtifactSave: (call: number) => { failSave = call; },
    setListHook: (fn: (() => Promise<void>) | undefined) => { listHook = fn; },
    changeSource: () => { messages[0]!.message += ' 来源已修改'; },
    switchChat: () => { ns = { ...ns, chatId: 'chat-b' }; },
    switchSwipe: () => { messages[0]!.swipe_id = (messages[0]!.swipe_id ?? 0) + 1; },
    setEnabled: (value: boolean) => { enabled = value; },
    setGenerating: (value: boolean) => { generating = value; },
    setRuin: (value: RuinRuntimeSnapshot) => { ruin = value; },
    setFloor: (id: number, value: Record<string, unknown>, message = '新增楼层', role: RuntimeChatMessage['role'] = 'assistant') => { messages.push({ message_id: id, role, message, swipe_id: 0 }); vars().set(id, structuredClone(value)); },
  };
}

test('editing changes the pending projection without FP, progress or model calls', async () => {
  const h = harness(); const artifact = await h.craft();
  await h.controller.activate(artifact.key);
  const before = h.getVars(), calls = h.calls(), writes = h.variableWrites();
  const result = await h.controller.updateEvent(artifact.key, artifact.ejs.replace('守门人等待一位不在场的担保人', '守门人交来一枚没有主人的铜扣'), artifact.ejs);
  assert.ok(result.ejs.includes('铜扣')); assert.ok(h.promptWrites.at(-1)?.includes('铜扣'));
  assert.deepEqual(h.getVars(), before); assert.equal(h.calls(), calls); assert.equal(h.variableWrites(), writes);
  assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'pending');
});
test('editing protects attained nodes but accepts future content', async () => {
  const h = harness(); const artifact = await h.craft(); const names = alchemyEventSignals(artifact.id);
  h.setSignals([alchemyPaidSignal(artifact), names.started, names.node('start')]);
  await assert.rejects(h.controller.updateEvent(artifact.key, artifact.ejs.replace('守门人等待一位不在场的担保人', '另一件事'), artifact.ejs), /已经发生/);
  const next = await h.controller.updateEvent(artifact.key, artifact.ejs.replace('找到一份可以转交的责任', '渡船上的欠债者愿意接下责任'), artifact.ejs);
  assert.ok(next.ejs.includes('欠债者')); assert.ok(h.promptWrites.at(-1)?.includes('欠债者'));
  assert.deepEqual((h.getVars().stat_data as any).事件.信号, [alchemyPaidSignal(artifact), names.started, names.node('start')]);
});
test('stale edits and storage failures never overwrite saved original or charge again', async () => {
  const h = harness(); const artifact = await h.craft();
  await assert.rejects(h.controller.updateEvent(artifact.key, artifact.ejs, 'stale'), /已有新修改/);
  h.failArtifactSave(2);
  await assert.rejects(h.controller.updateEvent(artifact.key, artifact.ejs.replace('被借走的名字', '另外的标题'), artifact.ejs), /模拟本地保存失败/);
  assert.equal((await h.memory.artifacts(h.namespace()))[0]!.ejs, artifact.ejs);
  assert.equal(h.calls(), 1); assert.equal(h.variableWrites(), 0);
});
test('editing stops during generation, after ending or after an async floor/chat switch', async () => {
  const h = harness(); const artifact = await h.craft(); const names = alchemyEventSignals(artifact.id);
  h.setGenerating(true);
  await assert.rejects(h.controller.updateEvent(artifact.key, artifact.ejs, artifact.ejs), /正文正在生成/);
  h.setGenerating(false); h.setSignals([alchemyPaidSignal(artifact), names.started, names.abandoned]);
  await assert.rejects(h.controller.updateEvent(artifact.key, artifact.ejs, artifact.ejs), /已结束/);
  for (const kind of ['floor', 'chat', 'swipe'] as const) {
    const branch = harness(); const item = await branch.craft();
    branch.setListHook(async () => { branch.setListHook(undefined); if (kind === 'floor') branch.setFloor(1, branch.getVars()); else if (kind === 'chat') branch.switchChat(); else branch.switchSwipe(); });
    await assert.rejects(branch.controller.updateEvent(item.key, item.ejs, item.ejs), /变化|取消/);
    assert.equal(branch.variableWrites(), 0); assert.equal(branch.calls(), 1);
  }
});

test('free quotes accept unknown or insufficient FP; activation alone reads and checks the locked quote', async () => {
  for (const balance of [null, 0, 299]) {
    const h = harness();
    h.setVariables({ stat_data: { 命运点数: balance, 事件: { 信号: [] } } });
    const item = await h.craft();
    assert.equal(item.price, 300);
    await assert.rejects(h.controller.activate(item.key), /尚未就绪|FP 不足/u);
    assert.equal(h.variableWrites(), 0); assert.equal(h.calls(), 1);
    assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'ready');
  }
});

test('first body with missing or partial settlement stops further fee injection and never makes up a debit', async () => {
  for (const partial of ['missing', 'receipt', 'started'] as const) {
    const h = harness(); const item = await h.craft();
    await h.controller.activate(item.key);
    const next = h.getVars(), names = alchemyEventSignals(item.id);
    (next.stat_data as any).事件.信号 = partial === 'receipt' ? [alchemyPaidSignal(item)] : partial === 'started' ? [names.started] : [];
    h.setFloor(1, next, '事件已开始，但本楼变量没有完整结算');
    await h.controller.refresh();
    assert.equal(h.promptWrites.at(-1), '');
    const view = (await h.controller.snapshot()).artifacts[0]!;
    assert.equal(view.state, 'pending'); assert.equal(view.settlement, 'unverified');
    await assert.rejects(h.controller.activate(item.key), /核对|没有付款记录/u);
    await h.controller.refresh('normal');
    assert.equal(h.promptWrites.at(-1), '');
    assert.equal((h.getVars().stat_data as any).命运点数, 10000);
    assert.equal(h.variableWrites(), 0);
  }
});

test('completed body MVU owns the balance and receipt; refresh and subsequent nodes never charge again', async () => {
  const h = harness(); const item = await h.craft();
  await h.controller.activate(item.key);
  const next = h.getVars(), names = alchemyEventSignals(item.id);
  (next.stat_data as any).命运点数 = 9700;
  (next.stat_data as any).事件.信号 = [alchemyPaidSignal(item), names.started];
  h.setFloor(1, next, '守门人把疑点递到旅人手中');
  await h.controller.refresh();
  assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'active');
  assert.doesNotMatch(h.promptWrites.at(-1)!, /首次正文启用与一次结算/u);
  h.setSignals([alchemyPaidSignal(item), names.started, names.node('start')]);
  await h.controller.refresh();
  assert.match(h.promptWrites.at(-1)!, /当前候选：转交/u);
  assert.equal((h.getVars().stat_data as any).命运点数, 9700);
  assert.equal(h.variableWrites(), 0);
});

test('local reload, chat context reset and rollback cannot re-arm a saved request by themselves', async () => {
  const h = harness(); const item = await h.craft();
  await h.controller.activate(item.key);
  const restored = new AlchemyController(h.deps);
  await restored.refresh('normal');
  assert.equal(h.promptWrites.at(-1), '');
  assert.equal((await restored.snapshot()).artifacts[0]!.state, 'ready');
  await restored.activate(item.key);
  assert.match(h.promptWrites.at(-1)!, /首次正文启用与一次结算/u);
  const next = h.getVars(), names = alchemyEventSignals(item.id);
  (next.stat_data as any).命运点数 = 9700;
  (next.stat_data as any).事件.信号 = [alchemyPaidSignal(item), names.started];
  h.setFloor(1, next, '事件首次展开');
  await restored.refresh();
  h.rewind(0); await restored.contextChanged(); await restored.refresh('normal');
  assert.equal(h.promptWrites.at(-1), '');
  assert.equal((h.getVars().stat_data as any).命运点数, 10000);
  await restored.activate(item.key);
  assert.match(h.promptWrites.at(-1)!, /锁定报价：300 FP/u);
  assert.equal(h.variableWrites(), 0);
});

test('regenerating a paid first body uses preceding floor balance and does not reuse its debit or progress', async () => {
  const h = harness(); const item = await h.craft(); await h.controller.activate(item.key);
  const next = h.getVars(), names = alchemyEventSignals(item.id);
  (next.stat_data as any).命运点数 = 9700;
  (next.stat_data as any).事件.信号 = [alchemyPaidSignal(item), names.started, names.node('start')];
  h.setFloor(1, next, '首楼展开并走完第一关');
  const restored = new AlchemyController(h.deps);
  await restored.refresh('regenerate');
  assert.match(h.promptWrites.at(-1)!, /首次正文启用与一次结算/u);
  assert.match(h.promptWrites.at(-1)!, /本成果尚未确认付款/u);
  assert.match(h.promptWrites.at(-1)!, /当前候选：查问/u);
  assert.doesNotMatch(h.promptWrites.at(-1)!, /当前候选：转交/u);
  assert.equal(h.variableWrites(), 0);
});

test('genuine legacy payment authorizes activation with no funds, cached paidAt alone does not', async () => {
  const h = harness(); const item = await h.craft();
  await h.memory.saveArtifact({ ...item, paidAt: 1 });
  h.setVariables({ stat_data: { 命运点数: 0, 事件: { 信号: [] } } });
  await assert.rejects(h.controller.activate(item.key), /FP 不足/u);
  h.setSignals([alchemyPaidSignal(item)]);
  await h.controller.activate(item.key);
  assert.match(h.promptWrites.at(-1)!, /已有本成果的付款记录，绝不再次扣费/u);
  assert.doesNotMatch(h.promptWrites.at(-1)!, /replace \/命运点数/u);
  assert.equal(h.variableWrites(), 0);
});

test('cancelling an unfulfilled event request is local only and permits a later explicit activation', async () => {
  const h = harness(); const item = await h.craft(); await h.controller.activate(item.key);
  await h.controller.abandon(item.key);
  assert.equal(h.promptWrites.at(-1), '');
  assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'ready');
  await h.controller.activate(item.key);
  assert.match(h.promptWrites.at(-1)!, /首次正文启用/u);
  assert.equal(h.variableWrites(), 0); assert.equal(h.calls(), 1);
});

test('unpaid monster goes directly to the chosen historical target with a quote, not through reference or candidate generation', async () => {
  const h = harness(); const source = await h.seed(); h.setOutput(async () => JSON.stringify(monster));
  const item = await h.controller.craft({ collectionKey: source.key, chainIds: ['chain_a'], kind: 'monster', tier: 2, expectedPrice: 500 });
  const targets: RuinEntryTarget[] = []; h.deps.enter = async target => { targets.push(target); };
  assert.equal(targets.length, 0);
  await h.controller.enterHistory(item.key);
  assert.equal(targets.length, 1); assert.equal(h.calls(), 1);
  assert.deepEqual(targets[0]!.settlement, { price: 500, paid: false });
  assert.equal(targets[0]!.location, monster.location); assert.equal(targets[0]!.era, monster.era);
  assert.equal(h.variableWrites(), 0);
  await assert.rejects(h.controller.enterHistory(item.key), /勿重复启用/u);
  await assert.rejects(h.controller.abandon(item.key), /停止生成或回滚入境玩家楼/u);
  assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'pending');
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

test('invented extraction quotation is rejected without replacing the valid saved chain', async () => {
  const h = harness(); const source = await h.seed();
  const fake = structuredClone(chains); fake[0]!.nodes[0]!.quote = '根本未发生的战役';
  h.setOutput(async () => JSON.stringify({ chains: fake }));
  await assert.rejects(h.controller.extract(source.key), /逐字/);
  assert.deepEqual((await h.memory.collections(h.namespace()))[0]!.chains, chains);
  assert.equal(h.variableWrites(), 0);
});

test('partial extraction saves only complete verified chains and reports the rejected candidate without charging', async () => {
  const h = harness(); const source = await h.seed();
  const incomplete = { id: 'single', title: '只有邀请', nodes: [structuredClone(chains[0]!.nodes[0]!)] };
  h.setOutput(async () => JSON.stringify({ chains: [...chains, incomplete] }));
  const result = await h.controller.extract(source.key);
  assert.deepEqual(result.chains, chains);
  assert.equal(result.extraction?.updated, true);
  assert.match(result.extraction!.message, /第2条未采用.*不足两个节点/u);
  const stored = (await h.memory.collections(h.namespace()))[0]!;
  assert.deepEqual(stored.chains, chains); assert.equal(stored.sourceText, SOURCE);
  assert.ok(!('extraction' in stored));
  assert.equal(h.calls(), 1); assert.equal(h.variableWrites(), 0);
});

test('empty and legacy no-material results preserve old chains and return non-destructive UI feedback', async () => {
  for (const output of [{ chains: [] }, { error: '原文缺少可核对的因果链' }]) {
    const h = harness(); const source = await h.seed();
    h.setOutput(async () => JSON.stringify(output));
    const result = await h.controller.extract(source.key);
    assert.equal(result.extraction?.updated, false);
    assert.match(result.extraction!.message, /此前因果链与选择均保留/u);
    assert.deepEqual(result.chains, chains);
    assert.deepEqual((await h.memory.collections(h.namespace()))[0], source);
    assert.equal(h.calls(), 1); assert.equal(h.variableWrites(), 0);
  }
});

test('malformed JSON, all-invalid candidates and excess chains preserve the exact old record with no automatic retry', async () => {
  for (const output of ['{"chains":', JSON.stringify({ chains: [{ id: 'short', title: '孤立事实', nodes: [chains[0]!.nodes[0]] }] }), JSON.stringify({ chains: [...chains, ...chains, ...chains, ...chains] })]) {
    const h = harness(); const source = await h.seed(); h.setOutput(async () => output);
    await assert.rejects(h.controller.extract(source.key), /保留/u);
    assert.deepEqual((await h.memory.collections(h.namespace()))[0], source);
    assert.equal(h.calls(), 1); assert.equal(h.variableWrites(), 0);
    assert.ok(!h.status.at(-1)?.startsWith('[ {'));
  }
});

test('collection with unfamiliar inline tags extracts by references and keeps source markup and unknown stored fields', async () => {
  const h = harness();
  const text = '<new-scene>旅人赠予<new-title>拾叶小灵</new-title>这个名字。幼灵欢喜接受！</new-scene><UpdateVariable>隐藏更新</UpdateVariable>';
  h.setFloor(1, h.getVars(), text);
  const collection = await h.controller.collect((await h.controller.listSources('chat'))[0]!);
  await h.memory.saveCollection({ ...collection, customField: { keep: 'unknown data' } } as any);
  const segments = JSON.parse(buildAlchemyExtractionPrompt({ sourceText: text }).user).segments;
  const end = segments.find((s: any) => s.text === '这个名字。');
  const response = segments.find((s: any) => s.text === '幼灵欢喜接受！');
  h.setOutput(async () => JSON.stringify({ chains: [{ id: 'name', title: '得到回应的名字', nodes: [
    { id: 'gift', evidenceId: segments[0].id, endEvidenceId: end.id, relation: '赠予爱称', certainty: 'fact' },
    { id: 'accept', evidenceId: response.id, relation: '收到名字后欣喜接受', certainty: 'fact' },
  ] }] }));
  const result = await h.controller.extract(collection.key);
  assert.equal(result.chains.length, 1);
  assert.equal(result.chains[0]!.nodes[0]!.quote, '旅人赠予<new-title>拾叶小灵</new-title>这个名字。');
  const stored = (await h.memory.collections(h.namespace()))[0]!;
  assert.equal(stored.sourceText, text);
  assert.deepEqual((stored as any).customField, { keep: 'unknown data' });
  assert.equal(h.variableWrites(), 0); assert.equal(h.calls(), 1);
});

test('protocol-only material is kept without making a pointless extraction request', async () => {
  const h = harness();
  h.setFloor(1, h.getVars(), '<UpdateVariable><Analysis>仅更新说明</Analysis></UpdateVariable><summary>重复摘要</summary>');
  const collection = await h.controller.collect((await h.controller.listSources('chat'))[0]!);
  const result = await h.controller.extract(collection.key);
  assert.equal(result.extraction?.updated, false);
  assert.equal(h.calls(), 0); assert.equal(h.variableWrites(), 0);
  assert.equal((await h.memory.collections(h.namespace()))[0]!.sourceText, collection.sourceText);
});

const RICH = '她推开侧门，守卫伸手拦住。她报出旧名，守卫迟疑片刻便让路。侍女在廊下看着，把这件事记进手账。';
const richChain = (id: string, title: string, first: string, second: string, cause: string, effect: string) => ({
  id, title, nodes: [
    { id: 'n1', evidenceId: first, relation: cause, certainty: 'fact' },
    { id: 'n2', evidenceId: second, relation: effect, certainty: 'fact' },
  ],
});
async function richCollection(h: ReturnType<typeof harness>) {
  const ns = h.namespace();
  const key = recordKey(ns, 'alchemy-source', 'rich');
  await h.memory.saveCollection({
    id: 'rich', key, namespace: ns, title: '材料',
    source: { kind: 'chat', messageId: 0, swipeId: 0, hash: fingerprintText(`0:${RICH}`) },
    sourceText: RICH, chains: [], createdAt: 1,
  });
  return key;
}

test('不足三条时定向补提一次，合并后不覆盖首轮结果', async () => {
  const h = harness();
  const key = await richCollection(h);
  let call = 0;
  h.setOutput(async () => {
    call += 1;
    if (call === 1) return JSON.stringify({ chains: [richChain('chain_a', '拦与报', 's1', 's2', '想推门', '被守卫拦下')] });
    return JSON.stringify({ chains: [
      richChain('chain_b', '旧名放行', 's3', 's4', '报出旧名', '守卫让路'),
      richChain('chain_c', '旁观记录', 's5', 's6', '侍女旁观', '把事记进手账'),
    ] });
  });
  const result = await h.controller.extract(key);
  assert.equal(h.calls(), 2);
  assert.equal(result.chains.length, 3);
  assert.equal(result.chains[0]!.id, 'chain_a');
  assert.equal(result.chains[0]!.title, '拦与报');
  assert.match(String(result.extraction?.message), /补提/u);
});

test('首轮已满三条或材料太薄时不补提', async () => {
  const full = harness();
  const fullKey = await richCollection(full);
  full.setOutput(async () => JSON.stringify({ chains: [
    richChain('chain_a', '甲', 's1', 's2', '起因', '结果'),
    richChain('chain_b', '乙', 's3', 's4', '起因', '结果'),
    richChain('chain_c', '丙', 's5', 's6', '起因', '结果'),
  ] }));
  const filled = await full.controller.extract(fullKey);
  assert.equal(full.calls(), 1);
  assert.equal(filled.chains.length, 3);

  const thin = harness();
  const thinSource = await thin.seed();
  thin.setOutput(async () => JSON.stringify({ chains: [richChain('chain_a', '通行', 's1', 's2', '起因', '结果')] }));
  const one = await thin.controller.extract(thinSource.key);
  assert.equal(thin.calls(), 1);
  assert.equal(one.chains.length, 1);
});

test('stopping or switching chat during extraction cannot save a late valid response over either source', async () => {
  for (const change of ['cancel', 'switch'] as const) {
    const h = harness(); const source = await h.seed(); const result = deferred<string>();
    const started = deferred<void>(); h.setOutput(() => { started.resolve(); return result.promise; });
    const pending = h.controller.extract(source.key); await started.promise;
    if (change === 'cancel') h.controller.cancel(); else h.switchChat();
    result.resolve(JSON.stringify({ chains: [{ ...chains[0], id: 'replacement' }] }));
    await assert.rejects(pending, /取消/u);
    assert.deepEqual((await h.memory.collections(source.namespace))[0], source);
    assert.equal(h.variableWrites(), 0); assert.equal(h.calls(), 1);
  }
});

test('wrong result kind, wrong monster tier and malformed generation never debit FP', async () => {
  for (const output of [monster, { ...event, extra: 'unknown' }]) {
    const h = harness(); const source = await h.seed(); h.setOutput(async () => JSON.stringify(output));
    await assert.rejects(h.controller.craft({ collectionKey: source.key, chainIds: ['chain_a'], kind: 'event', expectedPrice: 300 }));
    assert.equal(h.variableWrites(), 0); assert.equal((await h.memory.artifacts(h.namespace())).length, 0);
  }
  const h = harness(); const source = await h.seed(); h.setOutput(async () => JSON.stringify(monster));
  await assert.rejects(h.controller.craft({ collectionKey: source.key, chainIds: ['chain_a'], kind: 'monster', tier: 3, expectedPrice: 1200 }), /层级/);
  assert.equal(h.variableWrites(), 0);
});

test('successful craft saves a quote without paying, retired pay and refresh never debit', async () => {
  const h = harness(); const artifact = await h.craft();
  assert.equal((h.getVars().stat_data as any).命运点数, 10000); assert.equal(h.variableWrites(), 0);
  await assert.rejects(h.controller.pay(artifact.key, 300), /不再直接扣取/);
  await h.controller.refresh(); await h.controller.refresh(); assert.equal(h.variableWrites(), 0);
  assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'ready'); assert.equal((await h.controller.snapshot()).artifacts[0]!.settlement, 'quoted'); assert.ok(artifact.ejs.includes('getMessageVar'));
});

test('failed activation metadata save preserves the quote and never starts or charges', async () => {
  const h = harness(); const artifact = await h.craft(); h.failArtifactSave(2);
  await assert.rejects(h.controller.activate(artifact.key), /本地保存失败/);
  assert.equal((await h.memory.artifacts(h.namespace()))[0]!.startIntent, undefined);
  assert.equal(readAlchemySignals(h.getVars()).includes(alchemyPaidSignal(artifact)), false); assert.equal(h.variableWrites(), 0);
  assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'ready');
});

test('pre-payment local save failure never charges and never leaves a purchased phantom artifact', async () => {
  const h = harness(); h.failArtifactSave(1);
  await assert.rejects(h.craft(), /本地保存失败/);
  assert.equal(h.variableWrites(), 0); assert.equal((await h.memory.artifacts(h.namespace())).length, 0);
});

test('activation only stages a body settlement, repeated activation is rejected, completed body clears projection', async () => {
  const h = harness(); const artifact = await h.craft(); const names = alchemyEventSignals(artifact.id);
  await h.controller.activate(artifact.key); await assert.rejects(h.controller.activate(artifact.key), /重复启用/);
  assert.equal(h.variableWrites(), 0); assert.ok(h.promptWrites.at(-1)?.includes('首次正文启用与一次结算'));
  h.setSignals([alchemyPaidSignal(artifact), names.started, names.node('start'), names.node('turn'), names.node('end'), names.completed]);
  await h.controller.refresh(); assert.equal(h.promptWrites.at(-1), ''); assert.equal(h.variableWrites(), 0); assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'completed');
});

test('forged completion is invalid and is not presented as a successful ending', async () => {
  const h = harness(); const artifact = await h.craft(); const names = alchemyEventSignals(artifact.id);
  h.setSignals([alchemyPaidSignal(artifact), names.started, names.completed]);
  await h.controller.refresh();
  assert.equal(h.promptWrites.at(-1), '');
  assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'invalid');
});

test('invalid node order cannot be activated and the original signals remain untouched', async () => {
  const h = harness(); const artifact = await h.craft(); const names = alchemyEventSignals(artifact.id);
  h.setSignals([alchemyPaidSignal(artifact), names.started, names.node('turn')]);
  const before = h.getVars(); const writes = h.variableWrites();
  await assert.rejects(h.controller.activate(artifact.key), /不一致/);
  assert.deepEqual(h.getVars(), before); assert.equal(h.variableWrites(), writes);
});

test('first assistant floor without a preceding snapshot is not reused as regenerate input', async () => {
  const h = harness(); const artifact = await h.craft(); await h.controller.activate(artifact.key);
  assert.ok(h.promptWrites.at(-1)?.includes('<event>'));
  await h.controller.refresh('regenerate'); assert.equal(h.promptWrites.at(-1), '');
  await h.controller.refresh('swipe'); assert.equal(h.promptWrites.at(-1), '');
  assert.equal(h.variableWrites(), 0);
});

test('repeat abandonment does not write twice and abandoning an already completed event cannot corrupt it', async () => {
  const h = harness(); const artifact = await h.craft(); const names = alchemyEventSignals(artifact.id);
  await h.controller.activate(artifact.key); h.setSignals([alchemyPaidSignal(artifact), names.started]); await h.controller.abandon(artifact.key); await h.controller.abandon(artifact.key);
  assert.equal(h.variableWrites(), 1);
  assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'abandoned');
  h.setSignals([alchemyPaidSignal(artifact), names.started, names.node('start'), names.node('turn'), names.node('end'), names.completed]);
  const before = h.variableWrites();
  try { await h.controller.abandon(artifact.key); } catch { /* A user-facing rejection is also acceptable. */ }
  assert.equal(h.variableWrites(), before);
  assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'completed');
});

test('late generation after cancel never saves or pays for a result', async () => {
  const h = harness(); const source = await h.seed(); const late = deferred<string>(); h.setOutput(() => late.promise);
  const pending = h.controller.craft({ collectionKey: source.key, chainIds: ['chain_a'], kind: 'event', expectedPrice: 300 });
  while (h.calls() === 0) await new Promise(resolve => setImmediate(resolve));
  h.controller.cancel(); late.resolve(JSON.stringify(event));
  await assert.rejects(pending, /取消/);
  assert.equal((await h.memory.artifacts(h.namespace())).length, 0); assert.equal(h.variableWrites(), 0); assert.equal(h.cancelCalls(), 1);
});

test('chat switch rejects late generation and clears old prompt without touching the new wallet', async () => {
  const h = harness(); const source = await h.seed(); const old = h.namespace(); const late = deferred<string>(); h.setOutput(() => late.promise);
  const pending = h.controller.craft({ collectionKey: source.key, chainIds: ['chain_a'], kind: 'event', expectedPrice: 300 });
  while (h.calls() === 0) await new Promise(resolve => setImmediate(resolve));
  h.switchChat(); await h.controller.contextChanged(); late.resolve(JSON.stringify(event));
  await assert.rejects(pending, /取消/);
  assert.equal((await h.memory.artifacts(old)).length, 0); assert.equal((await h.memory.artifacts(h.namespace())).length, 0);
  assert.equal(h.promptWrites.at(-1), ''); assert.equal(h.variableWrites(), 0); assert.equal((h.getVars().stat_data as any).命运点数, 10_000);
});

test('an older asynchronous refresh cannot restore a stale prompt after contextChanged', async () => {
  const h = harness(); const artifact = await h.craft(); await h.controller.activate(artifact.key);
  const held = deferred<void>(); h.setListHook(() => held.promise);
  const oldRefresh = h.controller.refresh();
  h.switchChat(); await h.controller.contextChanged(); h.setListHook(undefined); held.resolve(); await oldRefresh;
  assert.equal(h.promptWrites.at(-1), '');
});

test('disabled capability clears projection and read-only refresh never normalizes missing host data', async () => {
  const h = harness(); const artifact = await h.craft(); await h.controller.activate(artifact.key);
  const before = h.variableWrites(); h.setEnabled(false); await h.controller.refresh();
  assert.equal(h.promptWrites.at(-1), ''); assert.equal(h.variableWrites(), before);
});

test('regenerating or swiping a completed assistant floor projects the preceding floor state', async () => {
  const h = harness(); const artifact = await h.craft(); const names = alchemyEventSignals(artifact.id);
  await h.controller.activate(artifact.key);
  h.setSignals([alchemyPaidSignal(artifact), names.started, names.node('start'), names.node('turn')]);
  const previous = h.getVars();
  h.setFloor(1, previous, '我将名字归还', 'user');
  const completed = structuredClone(previous);
  (completed.stat_data as any).事件.信号.push(names.node('end'), names.completed);
  h.setFloor(2, completed, '归还已经完成');
  await h.controller.refresh(); assert.equal(h.promptWrites.at(-1), '');
  for (const type of ['regenerate', 'swipe']) {
    await h.controller.refresh(type);
    assert.ok(h.promptWrites.at(-1)?.includes('当前候选：归还'));
    assert.ok(!h.promptWrites.at(-1)?.includes('当前候选：查问'));
  }
  assert.equal(h.variableWrites(), 0);
});

test('background refresh cannot supersede an awaited regenerate projection with completed current-floor state', async () => {
  const h = harness(); const artifact = await h.craft(); const names = alchemyEventSignals(artifact.id);
  await h.controller.activate(artifact.key);
  h.setSignals([alchemyPaidSignal(artifact), names.started, names.node('start'), names.node('turn')]);
  const previous = h.getVars(); h.setFloor(1, previous, '归还名字', 'user');
  const completed = structuredClone(previous);
  (completed.stat_data as any).事件.信号.push(names.node('end'), names.completed);
  h.setFloor(2, completed, '已经归还');
  const held = deferred<void>(); let first = true;
  h.setListHook(() => { if (first) { first = false; return held.promise; } return Promise.resolve(); });
  const preparing = h.controller.refresh('regenerate');
  await Promise.resolve();
  const background = h.controller.refresh();
  held.resolve(); await Promise.all([preparing, background]);
  assert.ok(h.promptWrites.at(-1)?.includes('当前候选：归还'));
});

test('monster projection validates encounter before either ending and never declares conflicting endings valid', async () => {
  const h = harness();
  const artifact: AlchemyArtifact = { id: 'monster_01', key: recordKey(h.namespace(), 'alchemy-artifact', 'monster_01'), namespace: h.namespace(), requestId: 'monster_01', collectionKey: 'material', chainIds: ['chain_a'], document: monster, ejs: '', price: 500, pricingRevision: 'test', createdAt: 1, runId: 'run_01' };
  await h.memory.saveArtifact(artifact);
  h.setRuin({ flowState: 'exploring', runId: 'run_01', realityTime: '现实', realityLocation: '城门', ruinTime: monster.time, ruinLocation: monster.location });
  const names = alchemyEventSignals(artifact.id);
  for (const own of [
    [names.started, names.completed], [names.started, names.failed],
    [names.started, `${names.prefix}encountered`, names.completed, names.failed],
    [names.started, `${names.prefix}encountered`, `${names.prefix}encountered`],
  ]) {
    h.setSignals([alchemyPaidSignal(artifact), ...own]);
    assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'invalid');
    await h.controller.refresh(); assert.equal(h.promptWrites.at(-1), '');
  }
  for (const terminal of [names.completed, names.failed]) {
    h.setSignals([alchemyPaidSignal(artifact), names.started, `${names.prefix}encountered`, terminal]);
    assert.equal((await h.controller.snapshot()).artifacts[0]!.state, terminal === names.completed ? 'completed' : 'failed');
    await h.controller.refresh(); assert.equal(h.promptWrites.at(-1), '');
  }
  assert.equal(h.variableWrites(), 0);
});

test('monster first encounter prompt supports a real same-floor victory without forcing a second fight', async () => {
  const h = harness();
  const artifact: AlchemyArtifact = { id: 'monster_02', key: recordKey(h.namespace(), 'alchemy-artifact', 'monster_02'), namespace: h.namespace(), requestId: 'monster_02', collectionKey: 'material', chainIds: ['chain_a'], document: monster, ejs: '', price: 500, pricingRevision: 'test', createdAt: 1, runId: 'run_02' };
  await h.memory.saveArtifact(artifact);
  h.setRuin({ flowState: 'exploring', runId: 'run_02', realityTime: '现实', realityLocation: '城门', ruinTime: monster.time, ruinLocation: monster.location });
  const names = alchemyEventSignals(artifact.id);
  h.setSignals([alchemyPaidSignal(artifact), names.started]);
  await h.controller.refresh();
  const prompt = h.promptWrites.at(-1)!;
  assert.ok(prompt.includes(`${names.prefix}encountered`));
  assert.ok(prompt.includes(names.completed), '首次遭遇提示也须允许当轮实际获胜后追加完成');
  assert.ok(prompt.includes('实际'));
  h.setSignals([alchemyPaidSignal(artifact), names.started, `${names.prefix}encountered`, names.completed]);
  await h.controller.refresh(); assert.equal(h.promptWrites.at(-1), '');
});

test('completion notified while streaming clears after idle, without another model call or variable write', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness(); const artifact = await h.craft(); const names = alchemyEventSignals(artifact.id);
  await h.controller.activate(artifact.key);
  const writes = h.variableWrites(), calls = h.calls(), prompts = h.promptWrites.length;
  h.setGenerating(true);
  h.setSignals([alchemyPaidSignal(artifact), names.started, names.node('start'), names.node('turn'), names.node('end'), names.completed]);
  await h.controller.refresh(); await h.controller.refresh();
  assert.equal(h.promptWrites.length, prompts);
  t.mock.timers.tick(500); await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.promptWrites.length, prompts, 'busy host is never reprojected in the background');
  h.setGenerating(false);
  t.mock.timers.tick(500); await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.promptWrites.at(-1), '');
  assert.equal((await h.controller.snapshot()).injectionStatus, 'clear');
  assert.equal(h.variableWrites(), writes); assert.equal(h.calls(), calls);
  assert.equal(h.promptWrites.length, prompts + 1, 'repeated notifications share one deferred refresh');
});

test('monster landing preflight rejects an unusable contract or explicit future before saving or charging', async () => {
  for (const document of [
    { ...monster, time: '复兴纪元900年' },
    { ...monster, era: '复兴纪元', time: '英雄纪元200年' },
    { ...monster, location: '城门\n额外说明' },
  ]) {
    const h = harness(); const source = await h.seed(); h.setOutput(async () => JSON.stringify(document));
    await assert.rejects(h.controller.craft({ collectionKey: source.key, chainIds: ['chain_a'], kind: 'monster', tier: 2, expectedPrice: 500 }));
    assert.equal(h.variableWrites(), 0); assert.equal((h.getVars().stat_data as any).命运点数, 10_000);
    assert.equal((await h.memory.artifacts(h.namespace())).length, 0);
  }
});

test('paid monster hands one stable artifact to independent history visits, keeps progress and never charges entry again', async () => {
  const h = harness(); const source = await h.seed(); h.setOutput(async () => JSON.stringify(monster));
  const artifact = await h.controller.craft({ collectionKey: source.key, chainIds: ['chain_a'], kind: 'monster', tier: 2, expectedPrice: 500 });
  const visits: RuinEntryTarget[] = [];
  h.deps.enter = async target => {
    visits.push(structuredClone(target));
    h.setRuin({ flowState: 'exploring', runId: buildRuinRunId(target.source.requestId, target.nodeId), realityTime: '复兴纪元488年', realityLocation: '现实城门', ruinTime: target.time, ruinLocation: target.location });
  };
  const names = alchemyEventSignals(artifact.id), calls = h.calls(); h.setSignals([alchemyPaidSignal(artifact)]);
  assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'ready');
  await h.controller.enterHistory(artifact.key);
  assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'pending');
  assert.equal(visits[0]!.source.artifactId, artifact.id);
  assert.ok(visits[0]!.cause.includes(source.chains[0]!.title));
  assert.equal(h.promptWrites.at(-1)?.includes(monster.victoryCondition), true);
  h.setSignals([alchemyPaidSignal(artifact), names.started, `${names.prefix}encountered`]);
  await assert.rejects(h.controller.enterHistory(artifact.key), /不能叠加入境/);
  h.setRuin({ flowState: 'idle', runId: '', realityTime: '复兴纪元488年', realityLocation: '现实城门', ruinTime: '', ruinLocation: '' });
  await h.controller.refresh();
  assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'outside-history');
  assert.equal(h.promptWrites.at(-1), '', 'leaving challenge history stops its next-turn projection');
  await h.controller.enterHistory(artifact.key);
  assert.equal(visits.length, 2);
  assert.notEqual(visits[0]!.nodeId, visits[1]!.nodeId);
  const visitIds = (await h.memory.artifacts(h.namespace()))[0]!.visitRunIds;
  assert.deepEqual(visitIds, visits.map(visit => buildRuinRunId(visit.source.requestId, visit.nodeId)));
  assert.deepEqual(visits[1]!.challengeSignals, [names.started, `${names.prefix}encountered`]);
  assert.equal((h.getVars().stat_data as any).命运点数, 10000);
  assert.equal(h.variableWrites(), 0, 'legacy receipt and new visits never debit or write started from the workbench');
  assert.equal(h.calls(), calls, 'entry does not secretly call the alchemy model');
  // A local artifact outlives all chat floors. Its latest visit must not erase
  // an older legitimate branch when the player rolls back to the first visit.
  h.setSignals([alchemyPaidSignal(artifact), names.started]);
  h.setRuin({ flowState: 'exploring', runId: buildRuinRunId(visits[0]!.source.requestId, visits[0]!.nodeId), realityTime: '复兴纪元488年', realityLocation: '现实城门', ruinTime: monster.time, ruinLocation: monster.location });
  await h.controller.refresh();
  assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'active');
  assert.ok(h.promptWrites.at(-1)?.includes('追索目标，尚未遭遇'));
  assert.ok(!h.promptWrites.at(-1)?.includes('当前阶段：已遭遇'));
});

test('visit rechecks reality before writing started; unreadable or now-future landing does not arm a phantom challenge', async () => {
  const h = harness(); const source = await h.seed(); h.setOutput(async () => JSON.stringify(monster));
  const artifact = await h.controller.craft({ collectionKey: source.key, chainIds: ['chain_a'], kind: 'monster', tier: 2, expectedPrice: 500 });
  h.setRuin({ flowState: 'idle', runId: '', realityTime: '复兴纪元100年', realityLocation: '现实城门', ruinTime: '', ruinLocation: '' });
  const before = h.getVars(); let entered = false; h.deps.enter = async () => { entered = true; };
  await assert.rejects(h.controller.enterHistory(artifact.key), /未来/);
  assert.deepEqual(h.getVars(), before); assert.equal(entered, false);
  assert.equal((await h.memory.artifacts(h.namespace()))[0]!.runId, undefined);
});

test('stored visit identities survive a new controller but never supply old progress or authorize unrelated history', async () => {
  const h = harness();
  const artifact: AlchemyArtifact = { id: 'branch_monster', key: recordKey(h.namespace(), 'alchemy-artifact', 'branch_monster'), namespace: h.namespace(), requestId: 'branch_monster', collectionKey: 'material', chainIds: [], document: monster, ejs: '', price: 500, pricingRevision: 'test', createdAt: 1, runId: 'second-run', visitRunIds: ['first-run', 'second-run'] };
  await h.memory.saveArtifact(artifact);
  const restored = new AlchemyController(h.deps), names = alchemyEventSignals(artifact.id);
  const receipt = alchemyPaidSignal(artifact);
  for (const [runId, active] of [['first-run', true], ['second-run', true], ['different-artifact-run', false], ['', false]] as const) {
    h.setRuin({ flowState: 'exploring', runId, realityTime: '复兴纪元488年', realityLocation: '现实城门', ruinTime: monster.time, ruinLocation: monster.location });
    h.setSignals([receipt, names.started]); await restored.refresh();
    assert.equal((await restored.snapshot()).artifacts[0]!.state, active ? 'active' : 'outside-history');
    assert.equal(h.promptWrites.at(-1)?.includes('追索目标，尚未遭遇'), active);
  }
  h.setRuin({ flowState: 'exploring', runId: 'first-run', realityTime: '复兴纪元488年', realityLocation: '现实城门', ruinTime: monster.time, ruinLocation: monster.location });
  h.setSignals([receipt, names.started, `${names.prefix}encountered`, names.completed]); await restored.refresh();
  assert.equal(h.promptWrites.at(-1), '');
  h.setRuin({ flowState: 'exploring', runId: 'second-run', realityTime: '复兴纪元488年', realityLocation: '现实城门', ruinTime: monster.time, ruinLocation: monster.location });
  h.setSignals([receipt, names.started]); await restored.refresh();
  assert.equal((await restored.snapshot()).artifacts[0]!.state, 'active');
  assert.ok(h.promptWrites.at(-1)?.includes('追索目标，尚未遭遇'), 'completion from the first branch is never inherited from local storage');
  assert.equal(h.variableWrites(), 0);
});

test('malformed visit history is not overwritten when entering again', async () => {
  const h = harness(); const source = await h.seed(); h.setOutput(async () => JSON.stringify(monster));
  const artifact = await h.controller.craft({ collectionKey: source.key, chainIds: ['chain_a'], kind: 'monster', tier: 2, expectedPrice: 500 });
  const corrupted = { ...artifact, visitRunIds: 'not-an-array' } as unknown as AlchemyArtifact;
  await h.memory.saveArtifact(corrupted);
  const before = h.getVars(); let entered = false; h.deps.enter = async () => { entered = true; };
  await assert.rejects(h.controller.enterHistory(artifact.key), /访问记录格式异常/);
  assert.deepEqual(h.getVars(), before); assert.equal(entered, false);
  assert.deepEqual((await h.memory.artifacts(h.namespace()))[0], corrupted);
});

test('floor or swipe changed during free document generation saves only an unactivated quote', async () => {
  for (const changed of ['floor', 'swipe']) {
    const h = harness(); const source = await h.seed(), late = deferred<string>(); h.setOutput(() => late.promise);
    const pending = h.controller.craft({ collectionKey: source.key, chainIds: ['chain_a'], kind: 'event', expectedPrice: 300 });
    while (h.calls() === 0) await new Promise(resolve => setImmediate(resolve));
    if (changed === 'floor') h.setFloor(1, h.getVars()); else h.switchSwipe();
    late.resolve(JSON.stringify(event)); const artifact = await pending;
    assert.equal(artifact.startIntent, undefined); assert.equal(artifact.paidAt, undefined); assert.equal(h.variableWrites(), 0);
    assert.equal((await h.controller.snapshot()).artifacts[0]!.state, 'ready'); assert.equal((h.getVars().stat_data as any).命运点数, 10000);
  }
});

test('document generation does not need idle payment capability; activation blocks a known busy host only', async () => {
  for (const generating of [true, undefined]) {
    const h = harness(); h.deps.runtime.isGenerating = () => generating; const artifact = await h.craft();
    assert.equal(h.calls(), 1); assert.equal(h.variableWrites(), 0);
    if (generating) await assert.rejects(h.controller.activate(artifact.key), /生成/);
    else { await h.controller.activate(artifact.key); assert.equal((await h.controller.snapshot()).artifacts[0]!.settlement, 'pending'); }
    assert.equal(h.variableWrites(), 0);
  }
});

test('a deferred completion refresh is cancelled before regenerate prepares its earlier-floor projection', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness(); const artifact = await h.craft(); const names = alchemyEventSignals(artifact.id);
  await h.controller.activate(artifact.key);
  h.setSignals([alchemyPaidSignal(artifact), names.started, names.node('start'), names.node('turn')]);
  const previous = h.getVars(); h.setFloor(1, previous, '归还名字', 'user');
  const completed = structuredClone(previous); (completed.stat_data as any).事件.信号.push(names.node('end'), names.completed);
  h.setFloor(2, completed, '已经归还');
  h.setGenerating(true); await h.controller.refresh();
  await h.controller.refresh('regenerate');
  const prompts = h.promptWrites.length;
  h.setGenerating(false); t.mock.timers.tick(1000); await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.promptWrites.length, prompts);
  assert.ok(h.promptWrites.at(-1)?.includes('当前候选：归还'));
});

test('chat switch and cancellation discard deferred background work', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const switchChat of [false, true]) {
    const h = harness(); const artifact = await h.craft(); await h.controller.activate(artifact.key);
    h.setGenerating(true); await h.controller.refresh();
    if (switchChat) { h.switchChat(); await h.controller.contextChanged(); }
    else h.controller.cancel();
    const prompts = h.promptWrites.length;
    h.setGenerating(false); t.mock.timers.tick(1000); await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.promptWrites.length, prompts);
    if (switchChat) assert.equal(h.promptWrites.at(-1), '');
  }
});

test('idle fallback is bounded and a later host-end refresh can recover after the bound', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness(); const artifact = await h.craft(); await h.controller.activate(artifact.key);
  h.setGenerating(true); await h.controller.refresh();
  const prompts = h.promptWrites.length;
  for (let i = 0; i < 120; i++) t.mock.timers.tick(500);
  assert.equal((await h.controller.snapshot()).injectionStatus, 'unverified');
  h.setGenerating(false); t.mock.timers.tick(10_000); await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.promptWrites.length, prompts, 'no indefinite background poll remains');
  await h.controller.refresh();
  assert.equal((await h.controller.snapshot()).injectionStatus, 'active');
});


test('删除卷宗：从本地仓库移除，快照里不再出现', async () => {
  const h = harness();
  const artifact = await h.craft();
  assert.equal((await h.controller.snapshot()).artifacts.length, 1);
  await h.controller.removeArtifact(artifact.key);
  assert.equal((await h.controller.snapshot()).artifacts.length, 0);
  assert.equal((await h.memory.artifacts(h.namespace())).length, 0);
});
