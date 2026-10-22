import assert from 'node:assert/strict';
import test from 'node:test';
import { AlchemyPayment, alchemyPaidSignal, readAlchemyBalance, readAlchemySignals, validateAlchemyPrices } from '../src/alchemy/payment.ts';
import type { AlchemyArtifact } from '../src/alchemy/contracts.ts';
import type { WorkbenchNamespace } from '../src/core/namespace.ts';
import type { TavernRuntime, RuntimeChatMessage } from '../src/runtime/contracts.ts';
import type { TavernDataBindings } from '../src/runtime/tavernHost.ts';

function harness() {
  let namespace: WorkbenchNamespace = { characterKey: 'card', chatId: 'chat-a' };
  let variables: Record<string, unknown> = { stat_data: { 命运点数: 1000, 事件: { 信号: ['SEED_INIT'], 标题: '保留' }, 其他: { untouched: true } } };
  let message: RuntimeChatMessage = { message_id: 2, role: 'assistant', message: '原楼层', swipe_id: 0 };
  let generating: boolean | undefined = false;
  let writes = 0;
  let failAfterWrite = false;
  let beforeWrite: (() => void) | undefined;
  const runtime = {
    getLastMessageId: () => message.message_id,
    getChatMessages: () => [structuredClone(message)],
    isGenerating: () => generating,
  } as unknown as TavernRuntime;
  const bindings = {
    getCurrentVariables: () => structuredClone(variables),
    getMessageVariables: () => structuredClone(variables),
    replaceMessageVariables: async (_id: number, next: Record<string, unknown>) => {
      beforeWrite?.(); writes++; variables = structuredClone(next);
      if (failAfterWrite) { failAfterWrite = false; throw new Error('模拟响应中断'); }
    },
  } as unknown as TavernDataBindings;
  const payment = new AlchemyPayment(runtime, bindings, () => namespace);
  const artifact = { id: 'artifact_a', price: 300, namespace } as AlchemyArtifact;
  return { payment, artifact, bindings, runtime,
    vars: () => structuredClone(variables), writes: () => writes,
    setVars: (value: Record<string, unknown>) => { variables = structuredClone(value); },
    setNamespace: (value: WorkbenchNamespace) => { namespace = value; },
    setGenerating: (value: boolean | undefined) => { generating = value; },
    setMessage: (value: RuntimeChatMessage) => { message = value; },
    failAfterWrite: () => { failAfterWrite = true; }, beforeWrite: (fn: () => void) => { beforeWrite = fn; },
  };
}

test('direct payment is retired, including duplicate and concurrent calls', async () => {
  const h = harness(), before = h.vars();
  const results = await Promise.allSettled([h.payment.pay(h.artifact, 300), h.payment.pay(h.artifact, 300)]);
  assert.ok(results.every(r => r.status === 'rejected')); assert.deepEqual(h.vars(), before); assert.equal(h.writes(), 0);
});

test('existing payment receipts are read without a second debit or cached wallet', async () => {
  const h = harness(); const current = h.vars(); (current.stat_data as any).事件.信号.push(alchemyPaidSignal(h.artifact)); h.setVars(current);
  assert.equal(h.payment.isPaid(h.artifact), true);
  await assert.rejects(h.payment.pay(h.artifact, 300), /不再直接扣取/); assert.equal(h.payment.balance(), 1000); assert.equal(h.writes(), 0);
});

test('unready, malformed, insufficient and changing-price states cannot use the retired debit path', async () => {
  for (const value of [{}, { stat_data: { 命运点数: '1000' } }, { stat_data: { 命运点数: 1 } }]) {
    const h = harness(); h.setVars(value); await assert.rejects(h.payment.pay(h.artifact, 301), /不再直接扣取/); assert.deepEqual(h.vars(), value); assert.equal(h.writes(), 0);
  }
});

test('missing event signals initialize only on explicit action; read paths never mutate', async () => {
  const h = harness(); h.setVars({ stat_data: { 命运点数: 1000 } });
  assert.deepEqual(h.payment.signals(), []);
  assert.equal(h.writes(), 0);
  await h.payment.append(h.artifact.namespace, 'owned_start');
  await h.payment.append(h.artifact.namespace, 'owned_start');
  assert.equal(h.writes(), 1);
  assert.equal(readAlchemyBalance(h.vars()), 1000);
});

test('unknown host state permits read-only confirmation, busy host does not', () => {
  const h = harness(); h.setGenerating(undefined); h.payment.authorizeCurrentFloor()(); assert.equal(h.writes(), 0);
  h.setGenerating(true); assert.throws(() => h.payment.authorizeCurrentFloor(), /生成/);
  h.setGenerating(false); const authorize = h.payment.authorizeCurrentFloor(); h.setNamespace({ characterKey: 'card', chatId: 'chat-b' }); assert.throws(authorize, /变化/);
});

test('queued progress operation cancelled before execution never writes FP or signals', async () => {
  const h = harness(); const pending = h.payment.append(h.artifact.namespace, 'abandoned'); h.payment.invalidate();
  await assert.rejects(pending, /楼层/); assert.equal(h.writes(), 0); assert.equal(h.payment.balance(), 1000);
});

test('floor or swipe changing during a progress-only write is not auto-retried and never changes FP', async () => {
  for (const changed of [{ message_id: 3, role: 'assistant' as const, message: '新楼层', swipe_id: 0 }, { message_id: 2, role: 'assistant' as const, message: '另一页', swipe_id: 1 }]) {
    const h = harness(); h.beforeWrite(() => h.setMessage(changed)); await assert.rejects(h.payment.append(h.artifact.namespace, 'abandoned'), /写回期间楼层已变化/);
    assert.equal(h.writes(), 1); assert.equal(h.payment.balance(), 1000);
  }
});

test('body settlement and rollback are observed from the floor, never reconstructed in a local wallet', () => {
  const h = harness(), before = h.vars(), after = h.vars(); (after.stat_data as any).命运点数 = 700; (after.stat_data as any).事件.信号.push(alchemyPaidSignal(h.artifact));
  h.setVars(after); assert.equal(h.payment.isPaid(h.artifact), true); assert.equal(h.payment.balance(), 700);
  h.setVars(before); assert.equal(h.payment.isPaid(h.artifact), false); assert.equal(h.payment.balance(), 1000); assert.equal(h.writes(), 0);
});

test('price validation rejects non-integers, invalid array size and out-of-range amounts', () => {
  const valid = { event: 300, monster: [200, 500, 1200, 2500, 5000, 10000] as [number, number, number, number, number, number] };
  assert.deepEqual(validateAlchemyPrices(valid), valid);
  for (const event of [NaN, -1, 0, 2.5, 1_000_001]) assert.throws(() => validateAlchemyPrices({ ...valid, event }));
  assert.throws(() => validateAlchemyPrices({ ...valid, monster: [1] as any }));
});

test('read-only confirmation invalidates on floor, swipe and text changes', () => {
  for (const message of [{ message_id: 3, role: 'assistant' as const, message: '新楼层', swipe_id: 0 }, { message_id: 2, role: 'assistant' as const, message: '原楼层', swipe_id: 1 }, { message_id: 2, role: 'assistant' as const, message: '已修改', swipe_id: 0 }]) {
    const h = harness(); const authorize = h.payment.authorizeCurrentFloor(); h.setMessage(message); assert.throws(authorize, /楼层或分页/); assert.equal(h.writes(), 0);
  }
});
