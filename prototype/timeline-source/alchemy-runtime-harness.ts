import { AlchemyController } from '../../src/alchemy/controller.ts';
import { IndexedDbAlchemyRepository } from '../../src/alchemy/repository.ts';
import { IndexedDbBiographyRepository } from '../../src/storage/indexedDbBiographies.ts';
import { historyDatabase, requestResult, transactionComplete, BIOGRAPHY_STORE, ALCHEMY_STORE } from '../../src/storage/database.ts';
import { namespaceKey, type WorkbenchNamespace } from '../../src/core/namespace.ts';
import { alchemyEventSignals } from '../../src/alchemy/eventDocument.ts';
import { alchemyPaidSignal, DEFAULT_ALCHEMY_PRICES, readAlchemySignals } from '../../src/alchemy/payment.ts';
import type { TavernRuntime } from '../../src/runtime/contracts.ts';
import type { TavernDataBindings } from '../../src/runtime/tavernHost.ts';
import type { HostAdapter } from '../../src/adapters/host.ts';
import type { AlchemyEventDocument } from '../../src/alchemy/model.ts';
import type { AlchemyMonsterDocument } from '../../src/alchemy/model.ts';
import type { RuntimeChatMessage } from '../../src/runtime/contracts.ts';
import { TavernWorkbenchHost } from '../../src/runtime/tavernHost.ts';
import { TavernRuinEntryShellAdapter } from '../../src/runtime/tavernRuinEntryShell.ts';
import { RuinEntryWorkflow, type RuinEntryTarget } from '../../src/workflows/ruinEntry.ts';
import { MemoryRuinCandidateRepository } from '../../src/storage/ruins.ts';
import { installAlchemyFloorButtons } from '../../src/ui/alchemyFloorButtons.ts';
import { WORKBENCH_CONTEXT_EVENT, WORKBENCH_DATA_CHANGED_EVENT } from '../../src/runtime/facade.ts';
import { mountAlchemyWorkbench } from '../../src/ui/alchemyWorkbench.ts';
import { WorkbenchUiClient } from '../../src/ui/workbenchClient.ts';

// Test-only entry. Actual controller, parser, payment, projection and IDB repository;
// synthetic models, MVU snapshots and host calls. Never imported by production.
const DB_NAME = 'eyon-history-system';
const SESSION = 'eyon-alchemy-runtime-harness-v1';
const SOURCE = '旅人进城时被卫兵拦下，于是打算找一位担保人。';
const BASE_NS: WorkbenchNamespace = { characterKey: 'synthetic-runtime-card', chatId: 'synthetic-chat-a' };
const SENTINEL_KEY = 'v8-biography-sentinel';
const sentinel = {
  key: SENTINEL_KEY, namespace: BASE_NS, namespaceKey: namespaceKey(BASE_NS), biographyId: 'v8-old-biography',
  requestId: 'v8-old-request', triggerMessageId: 3, assistantMessageId: 4, status: 'committed', revision: 7,
  sourceHash: 'synthetic-source', createdAt: 123, updatedAt: 456,
  biography: { target: { name: '旧版城门传记' }, summary: '升级前保存的传记，文字与未知字段都必须保留', origin: { content: '旅人来到旧城门' }, stages: [{ id: 'old', content: '雨夜城门开了一次' }] },
  migrationSentinel: { nested: ['不要迁移改写', 17, null], exact: 'v8→v9 preserves this' },
};
const chain = { id: 'chain_a', title: '通行与担保', nodes: [
  { id: 'n1', quote: '进城时被卫兵拦下', relation: '通行受阻', certainty: 'fact' },
  { id: 'n2', quote: '打算找一位担保人', relation: '受阻之后打算寻求担保，尚未行动', certainty: 'intention' },
] };
const eventDocument: AlchemyEventDocument = { kind: 'event', title: '被借走的名字', hook: '城门等着一位从未抵达的担保人', nodes: [
  { id: 'start', title: '查问', content: '守门人指出失踪的签名', condition: '玩家实际交谈并发现异常', requires: [], excludes: [], outcome: 'continue' },
  { id: 'turn', title: '转交', content: '在旧税所找到责任承担者', condition: '玩家实际找到承担者并作出回应', requires: ['start'], excludes: [], outcome: 'continue' },
  { id: 'end', title: '归还', content: '把名字归还给等待的人', condition: '玩家实际完成归还', requires: ['turn'], excludes: [], outcome: 'completed' },
] };
type TestState = { namespace: WorkbenchNamespace; variables: Record<string, any>; generationCalls: number; variableWrites: number; artifactKey?: string; collectionKey?: string; artifactId?: string };
const emptyVars = () => ({ stat_data: { 命运点数: 10000, 事件: { 信号: [] as string[] } } });
let state: TestState = JSON.parse(localStorage.getItem(SESSION) || 'null') ?? { namespace: BASE_NS, variables: { [namespaceKey(BASE_NS)]: emptyVars() }, generationCalls: 0, variableWrites: 0 };
const save = () => localStorage.setItem(SESSION, JSON.stringify(state));
const vars = () => state.variables[namespaceKey(state.namespace)] ??= emptyVars();
let output = JSON.stringify(eventDocument);
let generationFailure = false;
const promptWrites: Array<{ key: string; text: string }> = [];
const statuses: string[] = [];
const repository = new IndexedDbAlchemyRepository();
const biographies = new IndexedDbBiographyRepository();
const runtime = {
  getCurrentChatId: () => state.namespace.chatId,
  getLastMessageId: () => 0,
  getMessageSwipeId: () => 0,
  getChatMessages: () => [{ message_id: 0, role: 'assistant', message: SOURCE, swipe_id: 0 }],
  isGenerating: () => false,
  setExtensionPrompt: async (key: string, text: string) => { promptWrites.push({ key, text }); },
} as unknown as TavernRuntime;
const bindings = {
  getCurrentVariables: () => structuredClone(vars()),
  getMessageVariables: () => structuredClone(vars()),
  replaceMessageVariables: async (_floor: number, value: Record<string, unknown>) => { state.variableWrites++; state.variables[namespaceKey(state.namespace)] = structuredClone(value); save(); },
} as unknown as TavernDataBindings;
const controller = new AlchemyController({
  runtime, bindings, repository, biographies, namespace: () => structuredClone(state.namespace),
  host: { getRuinRuntimeSnapshot: async () => ({ flowState: 'idle', runId: '', realityTime: '复兴纪元488年', realityLocation: '城门', ruinTime: '', ruinLocation: '' }) } as unknown as HostAdapter,
  generator: { generate: async () => { state.generationCalls++; save(); if (generationFailure) throw new Error('synthetic model unavailable'); return output; } },
  getPrices: () => DEFAULT_ALCHEMY_PRICES, savePrices: () => {}, assertEnabled: () => {},
  context: async () => '这是隔离测试中的虚构城门史料', enter: async () => { throw new Error('This event-only runtime test must not enter history'); },
  changed: () => {}, status: (phase, detail) => { statuses.push(`${phase}:${detail}`); },
});
const check = (checks: Array<{ label: string; passed: true }>, label: string, pass: unknown) => { if (!pass) throw new Error(label); checks.push({ label, passed: true }); };
const rawBio = async () => { const db = await historyDatabase(); const tx = db.transaction(BIOGRAPHY_STORE, 'readonly'); const done = transactionComplete(tx); const value = await requestResult(tx.objectStore(BIOGRAPHY_STORE).get(SENTINEL_KEY)); await done; return value; };
const setSignals = (signals: string[]) => { vars().stat_data.事件.信号 = signals; save(); };
const prompt = () => promptWrites.at(-1)?.text ?? '';
const balance = () => vars().stat_data.命运点数;

async function seedVersion8() {
  if ((await indexedDB.databases()).some(db => db.name === DB_NAME)) throw new Error('Expected a fresh isolated browser context; refusing to delete an existing database');
  const req = indexedDB.open(DB_NAME, 8);
  req.onupgradeneeded = () => {
    const db = req.result;
    for (const name of ['biographies', 'ruinCandidates', 'genealogies', 'butterflyRecords', 'pendingSettlements', 'ruinCharacterReferences', 'canonBranches', 'canonMemoryTombstones']) {
      const store = db.createObjectStore(name, { keyPath: name === 'canonBranches' ? 'branchId' : 'key' });
      store.createIndex('namespace', 'namespaceKey', { unique: ['ruinCharacterReferences', 'canonBranches'].includes(name) });
      if (['biographies', 'ruinCandidates', 'genealogies'].includes(name)) store.createIndex('requestId', 'requestId', { unique: true });
      if (['butterflyRecords', 'pendingSettlements'].includes(name)) { store.createIndex('runId', 'runId'); store.createIndex('requestId', 'request.requestId', { unique: true }); }
      if (name === 'canonMemoryTombstones') store.createIndex('runId', 'runId');
    }
  };
  const db = await requestResult(req);
  const stores = Array.from(db.objectStoreNames);
  const tx = db.transaction(BIOGRAPHY_STORE, 'readwrite'); const done = transactionComplete(tx);
  tx.objectStore(BIOGRAPHY_STORE).add(structuredClone(sentinel)); await done;
  const version = db.version; db.close(); return { version, stores };
}

async function initial() {
  const checks: Array<{ label: string; passed: true }> = [];
  const old = await seedVersion8();
  check(checks, '隔离浏览器内新建真实v8数据库与旧传记哨兵', old.version === 8 && old.stores.length === 8);
  const db = await historyDatabase();
  check(checks, '由正式historyDatabase升级到v9并新增炼金store', db.version === 9 && db.objectStoreNames.contains(ALCHEMY_STORE));
  check(checks, '原有八个store与索引保留', old.stores.every(name => db.objectStoreNames.contains(name)) && db.transaction(BIOGRAPHY_STORE).objectStore(BIOGRAPHY_STORE).indexNames.contains('requestId'));
  check(checks, '旧传记整条记录及未知字段逐字保留', JSON.stringify(await rawBio()) === JSON.stringify(sentinel));
  const oldBio = await biographies.get(SENTINEL_KEY);
  check(checks, '真实传记repository能读取升级前记录', oldBio?.revision === 7 && oldBio.biography.target.name === '旧版城门传记');
  const source = (await controller.listSources('chat'))[0]!;
  const collection = await controller.collect(source);
  check(checks, '真实collect持久化完整原文且不请求模型不扣FP', collection.sourceText === SOURCE && (await repository.collections(BASE_NS)).length === 1 && state.generationCalls === 0 && state.variableWrites === 0);
  output = JSON.stringify({ chains: [chain] });
  const extracted = await controller.extract(collection.key);
  check(checks, '真实extract解析逐字证据并写入IndexedDB', extracted.chains[0]?.nodes[1]?.certainty === 'intention' && (await repository.collections(BASE_NS))[0]?.chains[0]?.id === 'chain_a' && balance() === 10000);
  const biographySource = (await controller.listSources('biography'))[0]!;
  const bioCollection = await controller.collect(biographySource);
  check(checks, '升级前传记也能收藏，保存完整JSON而非短预览', bioCollection.sourceText === JSON.stringify(sentinel.biography, null, 2));
  output = JSON.stringify(eventDocument);
  const artifact = await controller.craft({ collectionKey: collection.key, chainIds: ['chain_a'], kind: 'event', expectedPrice: 300 });
  state.artifactKey = artifact.key; state.artifactId = artifact.id; state.collectionKey = collection.key; save();
  const paid = (await repository.artifacts(BASE_NS))[0]!;
  check(checks, '真实craft只入库报价，不扣FP也不伪造付款记录', balance() === 10000 && state.variableWrites === 0 && !paid.paidAt && !readAlchemySignals(vars()).includes(alchemyPaidSignal(paid)));
  check(checks, '卷宗存有冻结选中链与真实编译事件模板', paid.selectedChains?.[0]?.id === 'chain_a' && paid.ejs.includes('getMessageVar') && paid.document.title === eventDocument.title);
  let retired = false; try { await controller.pay(artifact.key, 300); } catch { retired = true; }
  check(checks, '旧pay入口已退役，不扣款不重新生成', retired && state.variableWrites === 0 && state.generationCalls === 2 && balance() === 10000);
  check(checks, '炼成尚未启用时不注入事件', (await controller.snapshot()).artifacts[0]?.state === 'ready' && prompt() === '');
  await controller.activate(artifact.key);
  const names = alchemyEventSignals(artifact.id), receipt = alchemyPaidSignal(artifact);
  check(checks, '真实activate仅准备首正文结算与首关，不写FP或开始信号', state.variableWrites === 0 && balance() === 10000 && !readAlchemySignals(vars()).includes(names.started) && promptWrites.at(-1)?.key === 'eyon-history-workbench:alchemy' && prompt().includes('首次正文启用与一次结算') && prompt().includes('当前候选：查问') && !prompt().includes('当前候选：转交'));
  // Synthetic ordinary-body MVU settlement, not a workbench variable write.
  vars().stat_data.命运点数 -= artifact.price; save();
  setSignals([receipt, names.started, names.node('start')]); await controller.refresh();
  check(checks, '第一个合法进度信号让实际投影推进到第二关', prompt().includes('当前候选：转交') && !prompt().includes('当前候选：归还'));
  setSignals([receipt, names.started, names.node('start'), names.node('turn')]); await controller.refresh();
  check(checks, '第二个合法进度信号才出现最后关口', prompt().includes('当前候选：归还'));
  setSignals([receipt, names.started, names.node('start'), names.node('turn'), names.node('end'), names.completed]); await controller.refresh();
  check(checks, '按合法顺序完成后撤空真实注入文本且不额外写变量或发奖', prompt() === '' && (await controller.snapshot()).injectionStatus === 'clear' && (await controller.snapshot()).artifacts[0]?.state === 'completed' && state.variableWrites === 0 && balance() === 9700);
  check(checks, '炼金流程没有改写旧传记', JSON.stringify(await rawBio()) === JSON.stringify(sentinel));
  return { checks, databaseVersion: db.version, stores: Array.from(db.objectStoreNames), artifactKey: artifact.key, syntheticBalance: balance(), promptWrites: promptWrites.map(item => ({ key: item.key, chars: item.text.length })), webLocksAvailable: !!navigator.locks };
}

async function afterReload() {
  const checks: Array<{ label: string; passed: true }> = [];
  check(checks, '整页重载后重新构造正式controller，内存注入记录为空', promptWrites.length === 0 && !!state.artifactKey);
  const db = await historyDatabase();
  const snapshot = await controller.snapshot();
  check(checks, '真实IndexedDB恢复两份材料，结算状态仍从楼层信号读出', snapshot.collections.length === 2 && snapshot.artifacts.length === 1 && snapshot.artifacts[0]?.key === state.artifactKey && snapshot.artifacts[0]?.settlement === 'confirmed' && snapshot.artifacts[0]?.state === 'completed');
  check(checks, '重新打开v9后旧传记仍完整', db.version === 9 && JSON.stringify(await rawBio()) === JSON.stringify(sentinel));
  const writes = state.variableWrites, calls = state.generationCalls;
  try { await controller.pay(state.artifactKey!, 300); } catch {} await controller.refresh();
  check(checks, '重载后付款收据仍幂等，结束事件不再接入正文', balance() === 9700 && state.variableWrites === writes && state.generationCalls === calls && prompt() === '');
  state.namespace = { ...BASE_NS, chatId: 'synthetic-chat-b' }; save(); await controller.contextChanged();
  const other = await controller.snapshot();
  check(checks, '更换namespace后材料卷宗隔离并撤除旧注入', other.collections.length === 0 && other.artifacts.length === 0 && other.balance === 10000 && prompt() === '');
  let denied = false; try { await controller.activate(state.artifactKey!); } catch (error) { denied = String(error).includes('当前聊天找不到'); }
  check(checks, '新聊天不能操作旧卷宗，不触碰新钱包', denied && balance() === 10000 && state.variableWrites === writes);
  state.namespace = structuredClone(BASE_NS); save(); await controller.contextChanged();
  const artifactCount = (await repository.artifacts(BASE_NS)).length;
  for (const mode of ['malformed', 'request-failed']) {
    generationFailure = mode === 'request-failed'; output = '{bad-json';
    let rejected = false;
    try { await controller.craft({ collectionKey: state.collectionKey!, chainIds: ['chain_a'], kind: 'event', expectedPrice: 300 }); } catch { rejected = true; }
    check(checks, `${mode}生成失败没有扣FP也没有虚构卷宗`, rejected && balance() === 9700 && state.variableWrites === writes && (await repository.artifacts(BASE_NS)).length === artifactCount);
  }
  check(checks, '测试结束数据库旧资料与已付卷宗均保留', JSON.stringify(await rawBio()) === JSON.stringify(sentinel) && (await repository.collections(BASE_NS)).length === 2 && (await repository.artifacts(BASE_NS)).length === 1);
  return { checks, databaseVersion: db.version, syntheticBalance: balance(), syntheticGenerationCalls: state.generationCalls, variableWrites: state.variableWrites, promptWrites: promptWrites.map(item => ({ key: item.key, chars: item.text.length })) };
}

async function historyBridge() {
  const checks: Array<{ label: string; passed: true }> = [];
  const namespace = { ...BASE_NS, chatId: 'synthetic-history-bridge' };
  const reality = { time: '复兴纪元488年-3月-1日-星期二-10:00', location: '阿斯塔利亚大陆中东部-帝国-艾瑟嘉德-墨羽书肆' };
  const messages: RuntimeChatMessage[] = [{ message_id: 0, role: 'assistant', message: SOURCE, swipe_id: 0 }];
  const floors = new Map<number, Record<string, any>>([[0, { stat_data: { ...emptyVars().stat_data, 世界: { 时间: reality.time, 地点: reality.location }, 墟境系统: { 运行状态: { 墟境流程状态: 'idle' } } } }]]);
  const latest = () => messages.at(-1)!.message_id;
  const current = () => floors.get(latest())!;
  const prompts = new Map<string, string>();
  const activePrompt = () => prompts.get('eyon-history-workbench:alchemy') ?? '';
  let generating = false, calls = 0, writes = 0, forbiddenWorldbookWrites = 0;
  let response = JSON.stringify({ chains: [chain] });
  const visits: RuinEntryTarget[] = [];
  const model: AlchemyMonsterDocument = { kind: 'monster', title: '空名驮兽', hook: '夜间候门营地外，铃响总比脚步先到', tier: 3,
    era: '混乱纪元', time: '混乱纪元240年-5月-2日-星期一-18:30', location: '阿斯塔利亚大陆中部-旧王国-北城-城外-候门营地',
    historyFit: '这是本次炼金新增的挑战，夜间封门与候门营地提供生态条件，不冒充原有正史', appearance: '背上长着成对空鞍的四足生命', behavior: '把无人承担的担保关系当成可以驮走的负重',
    abilities: [{ name: '借声', effect: '吞下三步以内的声音，须张口换气', counterplay: '观察颈部张合，在换气时取回铃铛' }], equipment: ['空鞍旧铃'],
    rewards: [{ name: '归名铃', quality: '稀有', condition: '平息威胁后保全铃铛并实际取下', description: '能短暂传出携带者记住的一声招呼，有冷却与距离限制' }],
    objective: '找回营地被夺走的铃铛', victoryCondition: '解除营地威胁并使铃铛回到等待者手中', defeatConsequence: '营地移到城墙另一侧，仍可撤退' };
  const bridgeRuntime: TavernRuntime = {
    getCurrentCharacterName: () => namespace.characterKey, getCurrentChatId: () => namespace.chatId,
    getLastMessageId: latest, getMessageSwipeId: id => messages.find(message => message.message_id === id)?.swipe_id ?? null,
    getChatMessages: range => structuredClone(typeof range === 'number' ? messages.filter(message => message.message_id === range) : messages),
    isGenerating: () => generating,
    setExtensionPrompt: async (key, text) => { prompts.set(key, text); },
    setChatMessages: async updates => { for (const update of updates) { const message = messages.find(item => item.message_id === update.message_id); if (!message) throw new Error('test floor missing'); Object.assign(message, structuredClone(update)); } },
    generate: async () => { throw new Error('No real host generation in isolated bridge test'); },
    generateRaw: async () => { throw new Error('No real model API in isolated bridge test'); },
  };
  const bridgeBindings = {
    getCurrentVariables: () => structuredClone(current()), getMessageVariables: (id: number) => structuredClone(floors.get(id) ?? {}),
    replaceMessageVariables: async (id: number, value: Record<string, unknown>) => { writes++; floors.set(id, structuredClone(value)); },
    deleteWorldbookEntries: async () => { forbiddenWorldbookWrites++; throw new Error('Worldbook writes forbidden'); },
  } as unknown as TavernDataBindings;
  const bridgeHost = new TavernWorkbenchHost(bridgeRuntime, bridgeBindings);
  const pushFloor = (role: RuntimeChatMessage['role'], message: string, value = structuredClone(current())) => {
    const id = latest() + 1; messages.push({ message_id: id, role, message, swipe_id: 0 }); floors.set(id, value); return id;
  };
  const entry = new RuinEntryWorkflow({ runtime: bridgeRuntime, host: bridgeHost, repository: new MemoryRuinCandidateRepository(), shell: new TavernRuinEntryShellAdapter(bridgeRuntime),
    userTurns: { sendUserTurn: async (text, options) => {
      const id = latest() + 1; await options?.beforeCreate?.(id); pushFloor('user', text); await options?.afterCreate?.(id); return { messageId: id };
    } },
  });
  const engine = new AlchemyController({ runtime: bridgeRuntime, bindings: bridgeBindings, host: bridgeHost, namespace: () => namespace, repository, biographies,
    generator: { generate: async () => { calls++; return response; } }, getPrices: () => DEFAULT_ALCHEMY_PRICES, savePrices: () => {}, assertEnabled: () => {},
    context: async () => '测试专用的历史场地参考', enter: async target => { visits.push(structuredClone(target)); await entry.enterTarget(target, '我沿着铃声寻找营地外的目标'); },
    changed: () => {}, status: () => {},
  });
  const collected = await engine.collect((await engine.listSources('chat'))[0]!); await engine.extract(collected.key);
  response = JSON.stringify(model);
  const artifact = await engine.craft({ collectionKey: collected.key, chainIds: ['chain_a'], kind: 'monster', tier: 3, expectedPrice: 1200 });
  const names = alchemyEventSignals(artifact.id);
  check(checks, '历史怪物通过真实入口预校验后只存报价，尚不扣1200FP', current().stat_data.命运点数 === 10000 && writes === 0 && calls === 2 && (await repository.artifacts(namespace)).length === 1);
  check(checks, '购买不等于入史、遇敌或自动发奖', latest() === 0 && (await engine.snapshot()).artifacts[0]?.state === 'ready' && !readAlchemySignals(current()).includes(names.started));
  await engine.enterHistory(artifact.key);
  const first = visits[0]!;
  const saved = (await repository.artifacts(namespace))[0]!;
  const firstContract = [...prompts.values()].find(text => text.includes('【历史工作台·单楼进入契约】')) ?? '';
  check(checks, '真实炼金控制器调用原有入境流程创建唯一玩家楼', latest() === 1 && messages[1]?.role === 'user' && visits.length === 1);
  check(checks, '首楼契约带真实现实锚点和完整历史挑战资料', firstContract.includes(reality.time) && firstContract.includes(reality.location) && firstContract.includes(model.location) && firstContract.includes(model.abilities[0]!.counterplay) && firstContract.includes(model.rewards[0]!.condition));
  check(checks, '入境保留选中的因果关系出处，不追认材料为历史事实', firstContract.includes(chain.title) && firstContract.includes('不把原材料人物和事件自动改成'));
  check(checks, '提交入史仍不扣款、不调用炼金模型，首楼契约才含结算条件', writes === 0 && calls === 2 && current().stat_data.命运点数 === 10000 && !readAlchemySignals(current()).includes(names.started) && firstContract.includes('首次正文启用与一次结算') && first.settlement?.price === 1200);
  const settleEntry = async (target: RuinEntryTarget, runId: string) => {
    // Simulates only the AI/MVU update; actual floor guard, prompt cleanup,
    // RuinTrace insertion and metadata commit below are production code.
    const variables = structuredClone(current());
    if (!readAlchemySignals(variables).includes(alchemyPaidSignal(artifact))) {
      variables.stat_data.命运点数 -= artifact.price;
      variables.stat_data.事件.信号.push(alchemyPaidSignal(artifact), names.started);
    }
    variables.stat_data.世界 = { 时间: target.time, 地点: target.location };
    variables.stat_data.墟境系统.运行状态 = { 墟境流程状态: 'exploring', 墟境轮次: runId, 本轮现实时间: reality.time, 本轮现实地点: reality.location,
      本轮墟境进入时间: target.time, 本轮墟境进入地点: target.location, 墟境当前时间: target.time, 墟境当前地点: target.location };
    const id = pushFloor('assistant', '营火仍在城墙外摇晃，远处一串铃声忽然停住', variables);
    const committed = await entry.commitRendered(id); await engine.refresh(); return { id, committed };
  };
  const committed = await settleEntry(first, saved.runId!);
  check(checks, '真实入境提交写入RuinTrace并清除一次性契约', !!committed.committed && messages[committed.id]!.message.includes('[RuinTrace]') && [...prompts].filter(([key]) => key.startsWith('eyon-history-ruin-entry-')).every(([, text]) => text === ''));
  check(checks, '实际host适配器读到匹配的活动轮次并接入挑战', (await bridgeHost.getRuinRuntimeSnapshot()).runId === saved.runId && (await engine.snapshot()).artifacts[0]?.state === 'active' && activePrompt().includes(model.victoryCondition));
  const frozen = await bridgeHost.getButterflyFreezeSnapshot(committed.id);
  check(checks, '原有遣返冻结可读取炼金入境的完整现实/进入/离开时地', frozen.runId === saved.runId && frozen.reality.time === reality.time && frozen.ruinEntry.location === model.location && frozen.ruinExit.location === model.location);
  const firstBeforeEncounter = structuredClone(current());
  current().stat_data.事件.信号.push(`${names.prefix}encountered`); await engine.refresh();
  check(checks, '实际遭遇后按原事件信号推进，未结束时不会宣告胜利', activePrompt().includes('已遭遇，胜负尚未确定') && (await engine.snapshot()).artifacts[0]?.state === 'active');
  let refused = false; try { await engine.enterHistory(artifact.key); } catch { refused = true; }
  check(checks, '已有墟境时拒绝叠加入境且不重扣FP', refused && visits.length === 1 && current().stat_data.命运点数 === 8800);
  pushFloor('user', '遣返现世');
  const returned = structuredClone(current()); returned.stat_data.世界 = { 时间: reality.time, 地点: reality.location }; returned.stat_data.墟境系统.运行状态.墟境流程状态 = 'idle';
  pushFloor('assistant', '书肆回廊重新出现在眼前', returned); await engine.refresh();
  check(checks, '模拟遣返变量落定后原host回到现实，挑战暂停而非完成', (await bridgeHost.getRuinRuntimeSnapshot()).realityLocation === reality.location && (await engine.snapshot()).artifacts[0]?.state === 'outside-history' && activePrompt() === '');
  await engine.enterHistory(artifact.key);
  const second = visits[1]!, secondSaved = (await repository.artifacts(namespace))[0]!;
  check(checks, '重返是同一成果的新访问轮次，不重复激活或收费', second.source.artifactId === first.source.artifactId && second.nodeId !== first.nodeId && secondSaved.runId !== saved.runId && writes === 0 && calls === 2 && !second.settlement);
  check(checks, '重返契约仅携带本怪物已达进度，不复制其他事件或付款凭据', second.challengeSignals.join('|') === [names.started, `${names.prefix}encountered`].join('|'));
  await settleEntry(second, secondSaved.runId!);
  const beforeVictory = structuredClone(current());
  generating = true; current().stat_data.事件.信号.push(names.completed); await engine.refresh();
  check(checks, '宿主仍在生成时不在后台覆盖本轮已准备的挑战提示', activePrompt() !== '');
  generating = false; await new Promise(resolve => setTimeout(resolve, 650));
  check(checks, '生成空闲后自动撤掉结束挑战的追加提示，不必等下一次发送', activePrompt() === '' && (await engine.snapshot()).injectionStatus === 'clear');
  check(checks, '挑战完成不自动扣增FP或创建额外奖励账户', current().stat_data.命运点数 === 8800 && writes === 0 && (await engine.snapshot()).artifacts[0]?.state === 'completed');
  refused = false; try { await engine.enterHistory(artifact.key); } catch { refused = true; }
  check(checks, '已完成挑战不能通过重返按钮重置或重复领奖', refused && visits.length === 2);
  floors.set(latest(), beforeVictory); messages.at(-1)!.swipe_id = 1; await engine.refresh();
  check(checks, '回滚到获胜前的分页只按当前MVU恢复追踪，不重扣款', (await engine.snapshot()).artifacts[0]?.state === 'active' && activePrompt().includes('已遭遇，胜负尚未确定') && current().stat_data.命运点数 === 8800 && writes === 0);
  floors.set(latest(), firstBeforeEncounter); messages.at(-1)!.swipe_id = 2; await engine.refresh();
  check(checks, '第二次访问后回滚到第一次访问仍能恢复对应挑战，不误判为场外', (await engine.snapshot()).artifacts[0]?.state === 'active' && activePrompt().includes('追索目标，尚未遭遇') && (await bridgeHost.getRuinRuntimeSnapshot()).runId === saved.runId);
  const visitsFromDisk = (await new IndexedDbAlchemyRepository().artifacts(namespace))[0]!.visitRunIds;
  check(checks, '多次访问索引由真实IndexedDB读回，进度与付款仍只认当前楼层', visitsFromDisk?.join('|') === [saved.runId, secondSaved.runId].join('|') && !readAlchemySignals(current()).includes(`${names.prefix}encountered`) && !readAlchemySignals(current()).includes(names.completed) && writes === 0 && current().stat_data.命运点数 === 8800);
  await engine.contextChanged(); await entry.cancelPending();
  check(checks, '清理后所有本次追加提示为空，整个过程没有世界书写入', [...prompts.values()].every(text => text === '') && forbiddenWorldbookWrites === 0);
  check(checks, '桥接不会污染原事件测试聊天的材料与已完结卷宗', (await repository.artifacts(BASE_NS)).length === 1 && (await repository.collections(BASE_NS)).length === 2);
  return { checks, visits: visits.length, syntheticGenerationCalls: calls, variableWrites: writes, syntheticBalance: current().stat_data.命运点数, forbiddenWorldbookWrites,
    boundary: 'Real controller, IndexedDB, host adapter, entry workflow, floor guard, prompt/trace metadata and return-freeze reader; synthetic AI/MVU updates, send backend and return result; NOT real SillyTavern or butterfly model' };
}

async function floorButtons() {
  const checks: Array<{ label: string; passed: true }> = [];
  let namespace = { ...BASE_NS, chatId: 'synthetic-floor-buttons' };
  const source = SOURCE + '\n<img src=x onerror="doNotRun()">\n' + '冻结原文'.repeat(200);
  const floors: RuntimeChatMessage[] = [{ message_id: 0, role: 'assistant', message: source, swipe_id: 0 },
    { message_id: 1, role: 'user', message: '我留在城门旁等候', swipe_id: 0 },
    { message_id: 2, role: 'system', message: '不能收藏系统指令', swipe_id: 0 }];
  const variables = emptyVars(), events = new EventTarget(), notices: string[] = [];
  let calls = 0, fail = false, release: (() => void) | undefined;
  let held: Promise<void> | undefined;
  const floorRuntime = { ...runtime, getChatMessages: (id: number | string) => structuredClone(typeof id === 'number' ? floors.filter(item => item.message_id === id) : floors),
    getMessageSwipeId: (id: number) => floors.find(item => item.message_id === id)?.swipe_id ?? null } as TavernRuntime;
  const engine = new AlchemyController({ runtime: floorRuntime,
    bindings: { getCurrentVariables: () => structuredClone(variables) } as TavernDataBindings,
    host: { getRuinRuntimeSnapshot: async () => ({ flowState: 'idle', runId: '', realityTime: '复兴纪元488年', realityLocation: '书肆', ruinTime: '', ruinLocation: '' }) } as HostAdapter,
    namespace: () => namespace, repository, biographies, generator: { generate: async () => { throw new Error('Collection must not call any model'); } },
    getPrices: () => DEFAULT_ALCHEMY_PRICES, savePrices() {}, assertEnabled() {}, context: async () => '', enter: async () => {}, changed() {}, status() {},
  });
  const fixture = document.createElement('section'); fixture.id = 'chat';
  fixture.innerHTML = '<article class="mes" mesid="0" is_user="false"><header class="mes_buttons"><button type="button" data-existing>原按钮</button></header><div class="mes_text"><div class="mes" mesid="0"><span class="mes_buttons"></span></div></div></article><article class="mes" mesid="1" is_user="true"><span class="name_text">玩家</span><div class="mes_text">我留在城门旁</div></article><article class="mes" mesid="2"><span class="name_text">系统</span></article>';
  document.body.append(fixture);
  let unrelatedHeaderClicks = 0;
  fixture.addEventListener('click', () => { unrelatedHeaderClicks++; });
  const options = { document, events, runtime: floorRuntime, namespace: () => namespace,
    collections: (ns: WorkbenchNamespace) => repository.collections(ns),
    collect: async (input: { kind: 'chat'; id: string; hash: string }) => { calls++; if (fail) throw new Error('测试收藏失败'); const item = await engine.collect(input); await held; return item; },
    notice: (text: string) => { notices.push(text); },
  };
  let handle = installAlchemyFloorButtons(options); await handle.refresh();
  const button = (id: number) => fixture.querySelector<HTMLButtonElement>(`.mes[mesid="${id}"] > .mes_buttons button[data-eyon-alchemy-collect],.mes[mesid="${id}"] > .name_text button[data-eyon-alchemy-collect]`)!;
  const until = async (predicate: () => boolean | Promise<boolean>) => { for (let i = 0; i < 100; i++) { if (await predicate()) return; await new Promise(resolve => setTimeout(resolve, 20)); } throw new Error('Floor button test timed out'); };
  check(checks, '蛇形按钮仅挂载原生玩家/正文楼，不挂系统楼或正文内伪楼层', fixture.querySelectorAll('button[data-eyon-alchemy-collect]').length === 2 && button(0).querySelector('svg') && !fixture.querySelector('.mes_text button[data-eyon-alchemy-collect]'));
  check(checks, '已有酒馆按钮与楼层正文保持不变', fixture.querySelector('[data-existing]')?.textContent === '原按钮' && floors[0]!.message === source);
  button(0).click(); button(0).click(); await until(() => button(0).getAttribute('aria-pressed') === 'true');
  const first = (await repository.collections(namespace))[0]!;
  check(checks, '连点一次收藏完整权威原文，不存HTML快照、不执行原文', calls === 1 && first.sourceText === source && first.source.kind === 'chat' && first.source.swipeId === 0 && !document.querySelector('img[src=x]'));
  check(checks, '收藏不写FP、不调用模型，并有明确成功状态', variables.stat_data.命运点数 === 10000 && notices.at(-1)?.includes('未消耗 FP') && button(0).getAttribute('aria-busy') === 'false');
  check(checks, '点击小蛇不会触发原楼层工具栏或消息容器的点击操作', unrelatedHeaderClicks === 0);
  button(0).click(); await Promise.resolve();
  check(checks, '已收藏版本再次点击不删除、不重复收藏', calls === 1 && (await repository.collections(namespace)).length === 1 && notices.at(-1)?.includes('已经收藏'));
  for (let i = 0; i < 3; i++) await handle.refresh();
  check(checks, '反复刷新不重复按钮或样式', fixture.querySelectorAll('button[data-eyon-alchemy-collect]').length === 2 && document.querySelectorAll('#eyon-alchemy-floor-button-style').length === 1);
  floors[0]!.swipe_id = 1; await handle.refresh();
  check(checks, '切分页不把上一版收藏冒充当前版', button(0).getAttribute('aria-pressed') === 'false');
  button(0).click(); await until(() => button(0).getAttribute('aria-pressed') === 'true');
  check(checks, '新分页单独冻结，旧分页原文和绑定保留', (await repository.collections(namespace)).length === 2 && (await repository.collections(namespace)).filter(item => item.source.kind === 'chat').map(item => item.source.kind === 'chat' ? item.source.swipeId : -1).sort().join(',') === '0,1');
  fail = true; button(1).click(); await until(() => notices.at(-1) === '测试收藏失败');
  check(checks, '收藏失败不显示已收藏，允许重新操作', button(1).getAttribute('aria-pressed') === 'false' && !button(1).disabled);
  fail = false; button(1).click(); await until(() => button(1).getAttribute('aria-pressed') === 'true');
  check(checks, '玩家楼同样可通过姓名旁小蛇收藏', (await repository.collections(namespace)).some(item => item.source.kind === 'chat' && item.source.messageId === 1));
  button(0).remove();
  await until(() => !!button(0));
  check(checks, '头部被重渲染后由DOM观察补齐图标并恢复已收藏状态', button(0).getAttribute('aria-pressed') === 'true');
  floors[0]!.message += ' 本楼已经编辑'; await handle.refresh();
  check(checks, '编辑原文后收藏状态按新指纹重核，不覆盖旧原文', button(0).getAttribute('aria-pressed') === 'false' && first.sourceText === source);
  held = new Promise(resolve => { release = resolve; }); button(0).click();
  await until(async () => (await repository.collections(namespace)).length === 4);
  const noticeCount = notices.length;
  namespace = { ...namespace, chatId: 'synthetic-floor-buttons-other' };
  events.dispatchEvent(new Event(WORKBENCH_CONTEXT_EVENT)); await handle.refresh(); release?.(); held = undefined;
  await new Promise(resolve => setTimeout(resolve, 20));
  check(checks, '换聊天立即清除旧已藏状态，旧异步结果不提示新聊天成功', button(0).getAttribute('aria-pressed') === 'false' && notices.length === noticeCount && (await repository.collections(namespace)).length === 0);
  const previous = handle; handle = installAlchemyFloorButtons(options); await handle.refresh(); previous.dispose();
  check(checks, '重复安装只保留一个实例，旧实例dispose不误删新图标', fixture.querySelectorAll('button[data-eyon-alchemy-collect]').length === 2 && document.querySelectorAll('#eyon-alchemy-floor-button-style').length === 1);
  const bounds = button(0).getBoundingClientRect();
  check(checks, '图标有按钮标签和正常点击尺寸，不遮挡正文', bounds.width >= 28 && bounds.height >= 28 && !!button(0).getAttribute('aria-label'));
  handle.dispose(); fixture.remove(); await engine.contextChanged();
  check(checks, '卸载清理按钮样式监听，不改原聊天源数据和FP', !document.querySelector('button[data-eyon-alchemy-collect]') && !document.querySelector('#eyon-alchemy-floor-button-style') && variables.stat_data.命运点数 === 10000 && floors[0]!.message.endsWith('本楼已经编辑'));
  return { checks, collectionCalls: calls, actualModelCalls: 0, userDataTouched: false, boundary: 'Actual floor-button binder + controller + IndexedDB; synthetic native-message DOM/runtime only, not real SillyTavern selectors acceptance' };
}

async function combinedUi() {
  const namespace = { ...BASE_NS, chatId: 'synthetic-combined-ui' };
  if ((await repository.collections(namespace)).length || (await repository.artifacts(namespace)).length) throw new Error('Combined UI test requires its own fresh browser context');
  const variables = emptyVars(), events = new EventTarget();
  const referencedChain = { ...chain, nodes: [
    { id: 'n1', evidenceId: 's1', relation: '通行被阻', certainty: 'fact' },
    { id: 'n2', evidenceId: 's2', relation: '受阻后打算寻求担保，还未实际行动', certainty: 'intention' },
  ] };
  let response = JSON.stringify({ chains: [referencedChain] }), modelCalls = 0, writes = 0;
  const prompts: string[] = [], notices: string[] = [];
  const changed = () => events.dispatchEvent(new CustomEvent(WORKBENCH_DATA_CHANGED_EVENT, { detail: { views: ['alchemy'], reason: 'alchemy-changed' } }));
  const messages: RuntimeChatMessage[] = [{ message_id: 0, role: 'assistant', message: SOURCE, swipe_id: 0 }];
  const testRuntime = { ...runtime,
    getLastMessageId: () => messages.at(-1)!.message_id,
    getChatMessages: (range: number | string) => structuredClone(typeof range === 'number' ? messages.filter(m => m.message_id === range) : messages),
    isGenerating: () => undefined, // Reproduce an unavailable idle capability without payment writes.
    setExtensionPrompt: async (_key: string, text: string) => { prompts.push(text); },
  } as unknown as TavernRuntime;
  const engine = new AlchemyController({ runtime: testRuntime,
    bindings: { getCurrentVariables: () => structuredClone(variables), getMessageVariables: () => structuredClone(variables),
      replaceMessageVariables: async (_floor: number, next: Record<string, any>) => { writes++; Object.assign(variables, structuredClone(next)); },
    } as TavernDataBindings,
    host: { getRuinRuntimeSnapshot: async () => ({ flowState: 'idle', runId: '', realityTime: '复兴纪元488年', realityLocation: '城门', ruinTime: '', ruinLocation: '' }) } as HostAdapter,
    namespace: () => namespace, repository, biographies,
    generator: { generate: async () => { modelCalls++; return response; } },
    getPrices: () => DEFAULT_ALCHEMY_PRICES, savePrices() {}, assertEnabled() {},
    context: async () => '隔离的城门合成史料', enter: async () => { throw new Error('Event UI scenario must not enter history'); },
    changed, status: (_phase, text) => { notices.push(text); },
  });
  // The client remains the maintained client. Unused non-alchemy facade methods
  // fail explicitly; they must not masquerade as working host integrations.
  const facade: Record<string, unknown> = {
    version: '0.14.41-local-combined-test', contextRevision: 0, alchemy: engine,
    getSettings: () => ({ workbenchEnabled: true, appearance: { mode: 'light', accent: 'jade', text: 'neutral', uiFont: 'mixed', proseFont: 'sans', readingSize: 14, readingSizeVersion: 1 } }),
  };
  for (const method of ['getRuinRuntimeSnapshot', 'setGenerationSettings', 'listGenealogyCharacters', 'listCharacterWorldbookEntries', 'setCharacterWorldbookEntryEnabled', 'setCharacterWorldbookEntriesEnabled', 'generateRuin', 'generateGenealogy', 'removeRuinCharacterReference', 'fetchCustomApiModels', 'deleteButterfly', 'inspectCurrentData', 'exportCurrentData', 'clearGenerationCache', 'clearErrorLog', 'enterRuin', 'getRuinTaskReview', 'generateRuinTaskDraft', 'updateRuinTaskDraft', 'confirmRuinTaskDraft', 'returnRuin']) {
    facade[method] = () => { throw new Error(`Not connected in isolated alchemy UI test: ${method}`); };
  }
  const client = new WorkbenchUiClient({ EyonHistoryWorkbench: facade }, events);
  if (!client.isReady()) throw new Error('Maintained UI client rejected the test facade');
  const chat = document.createElement('section'); chat.id = 'chat';
  chat.innerHTML = '<article class="mes" mesid="0"><header class="mes_buttons"><span>隔离测试 · 第0楼</span></header><p>旅人进城时被卫兵拦下，于是打算找一位担保人</p></article>';
  const container = document.createElement('main'); container.id = 'combined-alchemy-ui';
  document.body.append(chat, container);
  let panel = mountAlchemyWorkbench(container, client);
  const buttons = installAlchemyFloorButtons({ document, events, runtime: testRuntime, namespace: () => namespace,
    collections: ns => repository.collections(ns), collect: source => engine.collect(source),
    notice: text => { notices.push(text); },
  });
  await buttons.refresh(); await panel.refresh();
  return {
    inspect: async () => ({ snapshot: await engine.snapshot(), modelCalls, variableWrites: writes, prompt: prompts.at(-1) ?? '', notices: [...notices],
      storedCollections: await repository.collections(namespace), storedArtifacts: await repository.artifacts(namespace) }),
    craftResponse: () => { response = JSON.stringify(eventDocument); },
    extractionResponse: (kind: 'empty' | 'bad-quote' | 'partial') => {
      response = JSON.stringify(kind === 'empty' ? { chains: [] }
        : kind === 'bad-quote' ? { chains: [{ ...chain, nodes: chain.nodes.map((node, i) => i === 0 ? { ...node, quote: '原文没有的行动' } : node) }] }
          : { chains: [referencedChain, { id: 'single', title: '不完整候选', nodes: [referencedChain.nodes[0]] }] });
    },
    advance: async (count: number) => {
      const artifact = (await repository.artifacts(namespace))[0]; if (!artifact) throw new Error('No generated event');
      const names = alchemyEventSignals(artifact.id);
      variables.stat_data.事件.信号 = [alchemyPaidSignal(artifact), names.started, ...eventDocument.nodes.slice(0, count).map(node => names.node(node.id)), ...(count === eventDocument.nodes.length ? [names.completed] : [])];
      await engine.refresh(); changed();
    },
    bodySettlement: async (mode: 'success' | 'missing') => {
      // Test-only ordinary-body/MVU substitute; never called by production UI.
      // Reusing the same floor permits an explicit manual correction fixture.
      const item = (await repository.artifacts(namespace))[0]; if (!item) throw new Error('No generated event');
      if (messages.length === 1) messages.push({ message_id: 1, role: 'assistant', message: '守门人把异常签名递到旅人手中', swipe_id: 0 });
      if (mode === 'success' && !variables.stat_data.事件.信号.includes(alchemyPaidSignal(item))) {
        variables.stat_data.命运点数 -= item.price;
        variables.stat_data.事件.信号.push(alchemyPaidSignal(item), alchemyEventSignals(item.id).started);
      }
      await engine.refresh(); changed();
    },
    remount: async () => { panel.dispose(); panel = mountAlchemyWorkbench(container, client); await panel.refresh(); },
    refreshUi: () => panel.refresh(),
    dispose: async () => { panel.dispose(); buttons.dispose(); chat.remove(); container.remove(); await engine.contextChanged(); },
    boundary: 'Maintained floor binder → UI/client → real controller/payment/parser/projection → real IndexedDB. Synthetic message DOM, model output, MVU and non-alchemy facade only; not real SillyTavern.',
  };
}

(window as any).AlchemyRuntimeHarness = { initial, afterReload, historyBridge, floorButtons, combinedUi, boundary: 'Real controller + IndexedDB repository + parser + payment + projection; synthetic model/host/MVU only; no real API calls or user data' };
