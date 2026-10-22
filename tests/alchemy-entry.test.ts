import assert from 'node:assert/strict';
import test from 'node:test';
import type { RuinRuntimeSnapshot } from '../src/adapters/host.ts';
import type { RuntimeChatMessage, TavernRuntime } from '../src/runtime/contracts.ts';
import { TavernRuinEntryShellAdapter } from '../src/runtime/tavernRuinEntryShell.ts';
import { MemoryRuinCandidateRepository } from '../src/storage/ruins.ts';
import {
  buildRuinRunId,
  buildRuinTargetEntryContract,
  RUIN_ENTRY_DEFAULT_PHRASE,
  RuinEntryWorkflow,
  type RuinEntryTarget,
} from '../src/workflows/ruinEntry.ts';
import { buildMonsterEntryTarget } from '../src/alchemy/monsterEntry.ts';
import type { AlchemyMonsterDocument } from '../src/alchemy/model.ts';
import { buildMonsterChallengePrompt } from '../src/alchemy/monsterChallenge.ts';

const namespace = { characterKey: '命定之诗', chatId: 'alchemy-entry' };
const targetDetails: Omit<RuinEntryTarget, 'challenge'> = {
  namespace,
  recordKey: 'alchemy-record-1',
  candidateId: 'monster-1',
  nodeId: 'alchemy-monster-1-visit-request-001',
  source: { kind: 'alchemy-monster', artifactId: 'monster-1', requestId: 'request-001' },
  era: '混乱纪元',
  time: '混乱纪元240年-5月-2日-星期一-18:30',
  location: '阿斯塔利亚大陆中部-旧王国-北城-城外-候门营地',
  title: '候门兽·晚钟',
  scene: '夜间封门的营地外传来提前响起的钟声',
  cause: '进城受阻与等候准入的因果被重新组合',
  mechanism: '怪物模仿开城钟声，将等候者引离营火',
  participants: ['候门兽·晚钟'],
  clues: ['钟声来自城墙相反的方向'],
  objective: '找到并解除营地外的捕猎威胁',
  historyContext: '城门夜间关闭，流民在城外等候天明',
  challengeSignals: ['eyon.alchemy.monster-1.started'],
};
const target: RuinEntryTarget = { ...targetDetails, challenge: {
  kind: 'monster', title: targetDetails.title, hook: targetDetails.scene, tier: 3,
  era: targetDetails.era, time: targetDetails.time, location: targetDetails.location,
  historyFit: targetDetails.historyContext, appearance: '钟楼形背壳下伸出六足', behavior: targetDetails.mechanism,
  abilities: [{ name: '诱钟', effect: '以钟声诱离人群', counterplay: '依光照辨认方向' }],
  equipment: ['旧铜钟'], rewards: [{ name: '空响囊', quality: '稀有', condition: '保全声囊后取得', description: '可作为诱声材料' }],
  objective: targetDetails.objective, victoryCondition: '解除对营地的威胁', defeatConsequence: '营地继续受到袭击',
} };

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

function harness() {
  let activeNamespace = { ...namespace };
  let generating = false;
  let failSend = false;
  let beforeSend: (() => Promise<void>) | undefined;
  let beforeSnapshot: (() => Promise<void>) | undefined;
  const messages = new Map<number, RuntimeChatMessage>([
    [0, { message_id: 0, role: 'assistant', message: '玩家正在现实城中', swipe_id: 0 }],
  ]);
  const prompts = new Map<string, string>();
  const sent: string[] = [];
  const snapshot: RuinRuntimeSnapshot = {
    flowState: 'idle', runId: '', realityTime: '复兴纪元488年-3月-1日-星期二-10:00',
    realityLocation: '阿斯塔利亚大陆东部-帝国-艾瑟嘉德-墨羽书肆',
    ruinTime: '', ruinLocation: '',
  };
  const runtime: TavernRuntime = {
    getCurrentCharacterName: () => activeNamespace.characterKey,
    getCurrentChatId: () => activeNamespace.chatId,
    getLastMessageId: () => Math.max(...messages.keys()),
    getMessageSwipeId: id => messages.get(id)?.swipe_id ?? null,
    isGenerating: () => generating,
    getChatMessages: range => {
      if (typeof range === 'number') {
        const message = messages.get(range);
        return message ? [message] : [];
      }
      const [start, end] = range.split('-').map(Number);
      return [...messages.values()].filter(message => message.message_id >= start
        && message.message_id <= end);
    },
    async setChatMessages(updates) {
      for (const update of updates) {
        const message = messages.get(update.message_id);
        if (!message) throw new Error('missing message');
        Object.assign(message, update);
      }
    },
    setExtensionPrompt(key, value) { prompts.set(key, value); },
    async generate() { throw new Error('must not call generation directly'); },
    async generateRaw() { throw new Error('must not generate an alchemy artifact on entry'); },
  };
  const repository = new MemoryRuinCandidateRepository();
  repository.get = async () => { throw new Error('new entry must not require a fake ruin record'); };
  const workflow = new RuinEntryWorkflow({
    runtime,
    repository,
    shell: new TavernRuinEntryShellAdapter(runtime),
    host: {
      async getNamespace() { return { ...activeNamespace }; },
      async getRuinRuntimeSnapshot() { await beforeSnapshot?.(); return { ...snapshot }; },
      async getLatestUserText() { return ''; },
      async replaceAssistantSlot() {},
    },
    userTurns: {
      async sendUserTurn(text, options) {
        await beforeSend?.();
        const messageId = Math.max(...messages.keys()) + 1;
        await options?.beforeCreate?.(messageId);
        if (failSend) throw new Error('send failed');
        sent.push(text);
        messages.set(messageId, { message_id: messageId, role: 'user', message: text, swipe_id: 0 });
        await options?.afterCreate?.(messageId);
        return { messageId };
      },
    },
  });
  return {
    workflow, runtime, messages, prompts, sent, snapshot,
    changeChat: () => { activeNamespace = { ...namespace, chatId: 'other-chat' }; },
    setGenerating: (value: boolean) => { generating = value; },
    setFailSend: (value: boolean) => { failSend = value; },
    setBeforeSend: (callback: () => Promise<void>) => { beforeSend = callback; },
    setBeforeSnapshot: (callback: () => Promise<void>) => { beforeSnapshot = callback; },
  };
}

test('炼金目标使用当前现实锚点、固定轮次和共享变量协议，不要求伪造墟境记录', async () => {
  const h = harness();
  const submission = await h.workflow.enterTarget(target, '我先把火把点燃，再进入营地');
  assert.deepEqual(h.sent, ['我先把火把点燃，再进入营地']);
  assert.match(submission.contractText, /现实锚点地点：阿斯塔利亚大陆东部-帝国-艾瑟嘉德-墨羽书肆/u);
  assert.ok(submission.contractText.includes(`目标墟境时间：${target.time}`));
  assert.ok(submission.contractText.includes(`目标墟境地点：${target.location}`));
  assert.ok(submission.contractText.includes(`本轮轮次标识：${buildRuinRunId(target.source.requestId, target.nodeId)}`));
  assert.match(submission.contractText, /新增因果炼金干预/u);
  assert.match(submission.contractText, /不提前完成追猎、战斗、奖励或返程/u);
  assert.match(submission.contractText, /\/墟境系统\/运行状态\/本轮现实地点/u);
  assert.equal([...h.prompts.values()].filter(Boolean).length, 1);
  await h.workflow.cancelPending();
});

test('首次挑战入境只携带锁定报价，付费与入境变量同楼生效，旧付款不再次扣取', async () => {
  const h = harness();
  const result = await h.workflow.enterTarget({ ...target, settlement: { price: 1200, paid: false } });
  assert.match(result.contractText, /仅当本楼成功完成玩家从现实进入指定挑战时地/u);
  assert.match(result.contractText, /锁定报价：1200 FP/u);
  assert.match(result.contractText, /eyon\.alchemy-payment\.monster-1\.1200/u);
  assert.match(result.contractText, /实际FP不足或不可读，本楼保持现实状态/u);
  assert.match(result.contractText, /同一份 <UpdateVariable> JSONPatch/u);
  assert.equal(h.snapshot.flowState, 'idle');
  await h.workflow.cancelPending();
  const paid = buildRuinTargetEntryContract({ ...target, settlement: { price: 1200, paid: true } }, { time: '复兴纪元488年', location: '现实书肆' });
  assert.match(paid.contractText, /绝不再次扣费/u);
  assert.doesNotMatch(paid.contractText, /replace \/命运点数/u);
  const subsequent = buildRuinTargetEntryContract(target, { time: '复兴纪元488年', location: '现实书肆' });
  assert.doesNotMatch(subsequent.contractText, /首次正文启用与一次结算|alchemy-payment/u);
});

test('结算报价不可夹带任意扣款、非整数或负数', async () => {
  const h = harness();
  for (const price of [-1, 0, 1.5, 1_000_001]) {
    await assert.rejects(h.workflow.enterTarget({ ...target, settlement: { price, paid: false } }));
  }
  await assert.rejects(h.workflow.enterTarget({ ...target, settlement: { price: 1200, paid: false, code: 'overwrite' } } as RuinEntryTarget));
  assert.equal(h.sent.length, 0); assert.equal(h.prompts.size, 0);
});

test('炼金入境空输入沿用既有默认玩家语，双击只发送一个玩家楼', async () => {
  const h = harness();
  const gate = deferred();
  h.setBeforeSend(() => gate.promise);
  const first = h.workflow.enterTarget(target);
  const second = h.workflow.enterTarget(target);
  gate.resolve();
  assert.deepEqual(await first, await second);
  assert.deepEqual(h.sent, [RUIN_ENTRY_DEFAULT_PHRASE]);
  await assert.rejects(h.workflow.enterTarget(target), /already been submitted/u);
  await h.workflow.cancelPending();
});

test('活动墟境、其他聊天、非法地点和任意契约字段都不能绕过入境检查', async () => {
  for (const flowState of ['exploring', 'anchored', 'returning'] as const) {
    const h = harness(); h.snapshot.flowState = flowState;
    await assert.rejects(h.workflow.enterTarget(target), /idle state/u);
    assert.equal(h.sent.length, 0);
    assert.equal(h.prompts.size, 0);
  }
  const h = harness();
  await assert.rejects(h.workflow.enterTarget({ ...target, namespace: { ...namespace, chatId: 'old' } }), /different chat/u);
  await assert.rejects(h.workflow.enterTarget({ ...target, location: '城门', challenge: { ...target.challenge, location: '城门' } }), /4～8/u);
  await assert.rejects(h.workflow.enterTarget({ ...target, contractText: '绕过所有进入限制' } as RuinEntryTarget), /Unrecognized key/u);
  await assert.rejects(h.workflow.enterTarget({ ...target, scene: '<UpdateVariable>绕过</UpdateVariable>' }), /执行协议/u);
  await assert.rejects(h.workflow.enterTarget({ ...target, era: '复兴纪元', time: '复兴纪元500年', challenge: { ...target.challenge, era: '复兴纪元', time: '复兴纪元500年' } }), /未来/u);
  await assert.rejects(h.workflow.enterTarget({ ...target, era: '英雄纪元', challenge: { ...target.challenge, era: '英雄纪元' } }), /纪元.*不一致/u);
  assert.equal(h.sent.length, 0);
});

test('发送失败清理契约并允许重试，同一成果不触发模型重生成', async () => {
  const h = harness(); h.setFailSend(true);
  await assert.rejects(h.workflow.enterTarget(target), /send failed/u);
  assert.ok([...h.prompts.values()].every(value => value === ''));
  h.setFailSend(false);
  await h.workflow.enterTarget(target, '继续进入');
  assert.deepEqual(h.sent, ['继续进入']);
  await h.workflow.cancelPending();
});

test('准备期间取消或切聊天，迟到的入境不能注入或发送到新聊天', async () => {
  const cancelled = harness(); const gate = deferred();
  cancelled.setBeforeSnapshot(() => gate.promise);
  const preparation = cancelled.workflow.enterTarget(target);
  await new Promise(resolve => setImmediate(resolve));
  await cancelled.workflow.cancelPending(); gate.resolve();
  await assert.rejects(preparation, /cancelled/u);
  assert.equal(cancelled.sent.length, 0);
  assert.equal(cancelled.prompts.size, 0);
  const changed = harness();
  changed.setBeforeSend(async () => { changed.changeChat(); });
  await assert.rejects(changed.workflow.enterTarget(target), /Chat changed/u);
  assert.equal(changed.sent.length, 0);
  assert.equal(changed.prompts.size, 0);
});

test('目标在异步准备前冻结，外部修改不能改变已选择的历史地点', async () => {
  const h = harness(); const gate = deferred();
  h.setBeforeSnapshot(() => gate.promise);
  const mutable = structuredClone(target);
  const result = h.workflow.enterTarget(mutable);
  mutable.location = '阿斯塔利亚大陆-别国-另城-王宫';
  mutable.source.artifactId = 'changed';
  gate.resolve();
  const submission = await result;
  assert.ok(submission.contractText.includes(`目标墟境地点：${target.location}`));
  assert.match(submission.contractText, /炼金成果标识：monster-1/u);
  await h.workflow.cancelPending();
});

test('删除挂起玩家楼清除入境锁，同一目标可重新进入', async () => {
  const h = harness(); await h.workflow.enterTarget(target);
  h.messages.delete(1); h.workflow.onMessageDeleted(1);
  await new Promise(resolve => setImmediate(resolve));
  assert.ok([...h.prompts.values()].every(value => value === ''));
  await h.workflow.enterTarget(target, '这次点灯后出发');
  assert.equal(h.sent.length, 2);
  await h.workflow.cancelPending();
});

test('炼金入境保持流式与swipe锁，提交后仅一份面板并清空首楼注入', async () => {
  const h = harness(); await h.workflow.enterTarget(target);
  h.messages.set(2, { message_id: 2, role: 'assistant', message: '营火在风里摇晃', swipe_id: 0 });
  h.messages.get(1)!.swipe_id = 1;
  assert.equal(await h.workflow.commitRendered(2), null);
  h.messages.get(1)!.swipe_id = 0;
  h.setGenerating(true);
  assert.equal(await h.workflow.commitRendered(2), null);
  assert.equal(h.messages.get(2)!.extra, undefined);
  h.setGenerating(false);
  assert.ok(await h.workflow.commitRendered(2));
  assert.equal((h.messages.get(2)!.message.match(/\[RuinTrace\]/gu) ?? []).length, 1);
  assert.equal(await h.workflow.commitRendered(2), null);
  assert.ok([...h.prompts.values()].every(value => value === ''));
  const metadata = h.messages.get(2)!.extra?.eyonHistoryRuinEntryRequest as Record<string, unknown>;
  const history = metadata.ruinHistory as Record<string, unknown>;
  assert.equal(history.nodeLocation, target.location);
  assert.equal(history.title, target.title);
});

test('怪物适配器分开首楼现场与完整裁定卷宗，首次入境也知道能力、奖励及同楼完成协议', async () => {
  const monster: AlchemyMonsterDocument = {
    kind: 'monster', title: target.title, hook: target.scene, tier: 3,
    era: target.era, time: target.time, location: target.location,
    historyFit: target.historyContext, appearance: '钟楼形背壳下伸出六足', behavior: target.mechanism,
    abilities: [{ name: '诱钟', effect: '以钟声诱离人群', counterplay: '依光照辨认方向' }],
    equipment: ['旧铜钟'], rewards: [{ name: '空响囊', quality: '稀有', condition: '保全声囊后取得', description: '可作为诱声材料' }],
    objective: target.objective, victoryCondition: '解除对营地的威胁', defeatConsequence: '营地继续受到袭击',
  };
  const adapted = buildMonsterEntryTarget({ namespace, artifactId: 'monster-2', requestId: 'paid-order-2', monster,
    causalOrigin: target.cause });
  assert.equal(adapted.source.artifactId, 'monster-2');
  assert.equal(adapted.source.requestId, 'paid-order-2');
  assert.equal(adapted.cause, target.cause);
  assert.equal(adapted.historyContext, monster.historyFit);
  const built = buildRuinTargetEntryContract(adapted, { time: '复兴纪元488年', location: '现实书肆' });
  assert.equal(built.runId, buildRuinRunId('paid-order-2', 'alchemy-monster-2-visit-paid-order-2'));
  assert.doesNotMatch(built.traceText, /空响囊|保全声囊后取得|依光照辨认方向/u);
  assert.match(built.contractText, /空响囊|保全声囊后取得|依光照辨认方向/u);
  assert.match(built.contractText, /eyon\.alchemy\.monster-2\.encountered/u);
  assert.match(built.contractText, /eyon\.alchemy\.monster-2\.completed/u);
  assert.match(built.contractText, /encountered 在前、终态在后/u);
  assert.match(built.contractText, /不直接向玩家列出未观察到的/u);
  const h = harness();
  await h.workflow.enterTarget(adapted, '我进入后循声找到怪物，用火把截住它');
  assert.equal(h.snapshot.flowState, 'idle');
  assert.ok([...h.prompts.values()].some(prompt => prompt.includes('eyon.alchemy.monster-2.encountered') && prompt.includes('空响囊')));
  await h.workflow.cancelPending();
});

test('首楼和后续共用挑战编译器，只携带已达挑战信号，不泄漏扣款回执或重复登记遭遇', () => {
  const signals = ['eyon.alchemy-payment.monster-1.1200', 'eyon.alchemy.monster-1.started', 'eyon.alchemy.monster-1.encountered'];
  const prompt = buildMonsterChallengePrompt(target.challenge, 'monster-1', signals);
  assert.match(prompt, /本挑战已达信号/u);
  assert.match(prompt, /已遭遇，胜负尚未确定/u);
  assert.doesNotMatch(prompt, /alchemy-payment|仅当玩家实际找到并遭遇目标时先追加/u);
  assert.equal(buildMonsterChallengePrompt(target.challenge, 'monster-1', [...signals, 'eyon.alchemy.monster-1.completed']), '');
  assert.throws(() => buildMonsterChallengePrompt({ ...target.challenge, behavior: '<% 读取宿主变量 %>' }, 'monster-1', []), /模板/u);
  assert.throws(() => buildRuinTargetEntryContract({ ...target, challenge: { ...target.challenge, location: '其他地点' } }, { time: '复兴纪元488年', location: '现实书肆' }), /入境目标必须一致/u);
});

test('同一怪物连续访问使用完整visit身份，轮次不碰撞；重返保留遭遇进度且不重发信号', async () => {
  const input = { namespace, artifactId: 'monster-1', monster: target.challenge };
  const first = buildMonsterEntryTarget({ ...input, requestId: 'visit000-first' });
  const second = buildMonsterEntryTarget({ ...input, requestId: 'visit000-second', signals: [
    'eyon.alchemy-payment.monster-1.1200', 'unrelated-signal',
    'eyon.alchemy.monster-1.started', 'eyon.alchemy.monster-1.encountered',
  ] });
  assert.equal(first.source.artifactId, second.source.artifactId);
  assert.equal(first.recordKey, second.recordKey);
  assert.equal(first.candidateId, second.candidateId);
  assert.notEqual(first.nodeId, second.nodeId);
  assert.notEqual(buildRuinRunId(first.source.requestId, first.nodeId), buildRuinRunId(second.source.requestId, second.nodeId));
  assert.deepEqual(second.challengeSignals, ['eyon.alchemy.monster-1.started', 'eyon.alchemy.monster-1.encountered']);
  const h = harness();
  await h.workflow.enterTarget(first);
  h.messages.set(2, { message_id: 2, role: 'assistant', message: '抵达营地，前方传来兽鸣', swipe_id: 0 });
  assert.ok(await h.workflow.commitRendered(2));
  h.snapshot.flowState = 'exploring';
  await assert.rejects(h.workflow.enterTarget(second), /idle state/u);
  h.snapshot.flowState = 'idle';
  const returned = await h.workflow.enterTarget(second, '我回到先前留下踪迹的营地');
  assert.equal(returned.messageId, 3);
  assert.match(returned.contractText, /已遭遇，胜负尚未确定/u);
  assert.doesNotMatch(returned.contractText, /alchemy-payment|unrelated-signal|仅当玩家实际找到并遭遇目标时先追加/u);
  assert.equal(h.sent.length, 2);
  await assert.rejects(h.workflow.enterTarget(second), /already been submitted/u);
  await h.workflow.cancelPending();
});

test('同次访问发送失败可沿原target重试，不改变成果和轮次，也不调用生成器', async () => {
  const visit = buildMonsterEntryTarget({ namespace, artifactId: 'monster-1', requestId: 'retry-visit', monster: target.challenge });
  const before = structuredClone(visit);
  const h = harness(); h.setFailSend(true);
  await assert.rejects(h.workflow.enterTarget(visit), /send failed/u);
  h.setFailSend(false);
  const retried = await h.workflow.enterTarget(visit);
  assert.deepEqual(visit, before);
  assert.equal(retried.nodeId, 'alchemy-monster-1-visit-retry-visit');
  assert.match(retried.contractText, /本轮轮次标识：Ruin-alchemy-monster-1-visit-retry-visit-/u);
  assert.deepEqual(h.sent, [RUIN_ENTRY_DEFAULT_PHRASE]);
  await h.workflow.cancelPending();
});

test('重返拒绝已结束、倒序、重复或未知进度；直接target也不能夹带任意信号', async () => {
  const input = { namespace, artifactId: 'monster-1', requestId: 'new-visit', monster: target.challenge };
  for (const tail of ['completed', 'failed', 'abandoned', 'started', 'unknown']) {
    assert.throws(() => buildMonsterEntryTarget({ ...input, signals: ['eyon.alchemy.monster-1.started', `eyon.alchemy.monster-1.${tail}`] }), /已经结束或进度信号异常/u);
  }
  assert.throws(() => buildMonsterEntryTarget({ ...input, signals: ['eyon.alchemy.monster-1.encountered'] }), /进度信号异常/u);
  assert.throws(() => buildMonsterEntryTarget({ ...input, requestId: '../invalid' }), /访问标识格式/u);
  const h = harness();
  for (const challengeSignals of [[], ['foreign'], ['eyon.alchemy.monster-1.started', 'eyon.alchemy.monster-2.encountered']]) {
    await assert.rejects(h.workflow.enterTarget({ ...target, challengeSignals }));
  }
  await assert.rejects(h.workflow.enterTarget({ ...target, nodeId: 'reused-old-node' }), /访问标识/u);
  assert.equal(h.sent.length, 0);
});
