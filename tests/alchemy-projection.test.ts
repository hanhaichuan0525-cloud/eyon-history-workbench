import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveAlchemyProjection } from '../src/alchemy/projection.ts';
import type { RuntimeChatMessage } from '../src/runtime/contracts.ts';

const fallback = { runId: 'current-runtime', flowState: 'exploring' as const };
function state(signals: string[], runId = 'floor-run', flow = 'anchored') {
  return { stat_data: { 事件: { 信号: signals }, 墟境系统: { 运行状态: { 墟境轮次: runId, 墟境流程状态: flow } } } };
}
function fixture(floors: Array<{ role: RuntimeChatMessage['role']; data: Record<string, unknown>; hidden?: boolean }>) {
  let chat = 'chat-a'; let swipe = 0; let readHook: (() => void) | undefined;
  const messages = floors.map((floor, id) => ({ message_id: id, role: floor.role, message: '测试', is_hidden: floor.hidden }));
  const reads: number[] = [];
  const runtime = {
    getLastMessageId: () => messages.at(-1)?.message_id ?? -1,
    getCurrentChatId: () => chat,
    getMessageSwipeId: () => swipe,
    getChatMessages: () => messages,
  };
  const bindings = {
    getCurrentVariables: () => { throw new Error('明确楼号可用时不读 -1'); },
    getMessageVariables: (id: number) => { reads.push(id); readHook?.(); return structuredClone(floors[id]!.data); },
  };
  return { runtime, bindings, reads, messages,
    resolve: (type?: string) => resolveAlchemyProjection(runtime, bindings, fallback, type),
    onRead: (hook: () => void) => { readHook = hook; },
    switchChat: () => { chat = 'chat-b'; }, switchSwipe: () => { swipe++; },
  };
}

test('normal projection reads signals and ruin identity from the same current floor', () => {
  const h = fixture([{ role: 'assistant', data: state(['active']) }]);
  assert.deepEqual(h.resolve('normal'), { signals: ['active'], runId: 'floor-run', inHistory: true });
  assert.deepEqual(h.reads, [0]);
});

test('new player floor missing MVU uses precisely the preceding visible floor without mutation', () => {
  for (const empty of [{}, { stat_data: {} }, { stat_data: { 事件: {} } }, { stat_data: { 墟境系统: { 运行状态: {} } } }]) {
    const h = fixture([{ role: 'assistant', data: state(['started'], 'old-run') }, { role: 'system', data: state(['wrong']) }, { role: 'assistant', hidden: true, data: state(['hidden']) }, { role: 'user', data: empty }]);
    const before = structuredClone(empty);
    assert.deepEqual(h.resolve('normal'), { signals: ['started'], runId: 'old-run', inHistory: true });
    assert.deepEqual(h.reads, [3, 0]); assert.deepEqual(empty, before);
  }
});

test('an authoritative empty signal list never revives the previous active event', () => {
  const h = fixture([{ role: 'assistant', data: state(['started']) }, { role: 'user', data: state([], '', 'idle') }]);
  assert.deepEqual(h.resolve('normal'), { signals: [], runId: '', inHistory: false });
  assert.deepEqual(h.reads, [1]);
});

test('regenerate and swipe exclude the completed assistant floor and can bridge a missing player snapshot', () => {
  for (const type of ['regenerate', 'swipe']) {
    const h = fixture([{ role: 'assistant', data: state(['started'], 'prior-run') }, { role: 'user', data: {} }, { role: 'assistant', data: state(['started', 'completed'], 'new-run', 'idle') }]);
    assert.deepEqual(h.resolve(type), { signals: ['started'], runId: 'prior-run', inHistory: true });
    assert.deepEqual(h.reads, [1, 0]);
  }
});

test('regenerate keeps a valid empty previous player list and never falls back to current ruin state', () => {
  const h = fixture([{ role: 'assistant', data: state(['old']) }, { role: 'user', data: { stat_data: { 事件: { 信号: [] } } } }, { role: 'assistant', data: state(['completed']) }]);
  assert.deepEqual(h.resolve('regenerate'), { signals: [], runId: '', inHistory: false });
  assert.deepEqual(h.reads, [1]);
});

test('normal current valid signals may use runtime state only when floor state is absent', () => {
  const h = fixture([{ role: 'assistant', data: { stat_data: { 事件: { 信号: ['a'] } } } }]);
  assert.deepEqual(h.resolve(), { signals: ['a'], runId: 'current-runtime', inHistory: true });
  const prior = fixture([{ role: 'assistant', data: { stat_data: { 事件: { 信号: ['a'] } } } }, { role: 'user', data: {} }]);
  assert.deepEqual(prior.resolve(), { signals: ['a'], runId: '', inHistory: false });
});

test('missing first player floor, first assistant reroll, and missing assistant MVU fail closed', () => {
  assert.throws(() => fixture([{ role: 'user', data: {} }]).resolve(), /前置楼层/);
  assert.throws(() => fixture([{ role: 'assistant', data: state(['a']) }]).resolve('regenerate'), /前置楼层/);
  assert.throws(() => fixture([{ role: 'assistant', data: {} }]).resolve(), /完整事件信号/);
});

test('fallback is bounded to one visible floor, not an unbounded scan for old active signals', () => {
  const h = fixture([{ role: 'assistant', data: state(['old']) }, { role: 'user', data: {} }, { role: 'user', data: {} }]);
  assert.throws(() => h.resolve(), /完整事件信号/); assert.deepEqual(h.reads, [2, 1]);
});

test('corrupt present containers fail rather than falling back to old signals', () => {
  for (const invalid of [{ stat_data: null }, { stat_data: { 事件: null } }, { stat_data: { 事件: { 信号: 'bad' } } }, { stat_data: { 事件: { 信号: [1] } } }]) {
    const h = fixture([{ role: 'assistant', data: state(['old']) }, { role: 'user', data: invalid }]);
    assert.throws(() => h.resolve(), /损坏/); assert.deepEqual(h.reads, [1]);
  }
});

test('present corrupt ruin state fails instead of borrowing current runtime', () => {
  const data = state(['a']);
  (data.stat_data.墟境系统.运行状态 as any).墟境轮次 = 4;
  assert.throws(() => fixture([{ role: 'assistant', data }]).resolve(), /运行状态/);
});

test('synchronous chat or swipe changes invalidate the read', () => {
  for (const kind of ['chat', 'swipe']) {
    const h = fixture([{ role: 'assistant', data: state(['a']) }]);
    h.onRead(kind === 'chat' ? h.switchChat : h.switchSwipe);
    assert.throws(() => h.resolve(), /变化/);
  }
});
