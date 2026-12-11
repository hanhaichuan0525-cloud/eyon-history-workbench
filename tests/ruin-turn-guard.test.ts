import assert from 'node:assert/strict';
import test from 'node:test';

import type { HostAdapter } from '../src/adapters/host.ts';
import type { RuntimeChatMessage, TavernRuntime } from '../src/runtime/contracts.ts';
import { normalizeRuinVariables } from '../src/runtime/ruinTimeKernel.ts';
import { TavernRuinTurnGuard } from '../src/runtime/ruinTurnGuard.ts';

test('活动墟境普通轮次注入防误返边界，渲染后可清除', async () => {
  const prompts: Array<{ key: string; value: string }> = [];
  const runtime = {
    setExtensionPrompt: async (key: string, value: string) => {
      prompts.push({ key, value });
    },
  } as unknown as TavernRuntime;
  const host = {
    getRuinRuntimeSnapshot: async () => ({
      flowState: 'exploring' as const,
      runId: 'run-1',
      realityTime: '现实',
      realityLocation: '现实地点',
      ruinTime: '历史',
      ruinLocation: '历史地点',
    }),
  } as HostAdapter;
  const guard = new TavernRuinTurnGuard(runtime, host);

  await guard.prepareOrdinaryTurn();
  assert.match(prompts[0].value, /任务完成.*不等于玩家授权遣返/u);
  assert.match(prompts[0].value, /正文里的.*仅表达意愿/u);
  assert.match(prompts[0].value, /即使此前确认过方案.*必须.*点击/u);
  assert.match(prompts[0].value, /蝴蝶效应.*确认本轮参考方案.*遣返现世/u);
  assert.match(prompts[0].value, /不得把流程状态改为 idle/u);
  await guard.clear();
  assert.equal(prompts.at(-1)?.value, '');
});

test('现实 idle 轮次不注入墟境防误返提示', async () => {
  const prompts: Array<{ key: string; value: string }> = [];
  const runtime = {
    setExtensionPrompt: async (key: string, value: string) => {
      prompts.push({ key, value });
    },
  } as unknown as TavernRuntime;
  const host = {
    getRuinRuntimeSnapshot: async () => ({
      flowState: 'idle' as const,
      runId: '',
      realityTime: '现实',
      realityLocation: '现实地点',
      ruinTime: '',
      ruinLocation: '',
    }),
  } as HostAdapter;

  await new TavernRuinTurnGuard(runtime, host).prepareOrdinaryTurn();
  assert.equal(prompts.length, 0);
});

test('自然追平并回现实后的紧邻下一楼注入一次性伊雍说明，重抽复用且下下楼停止注入', async () => {
  const prior: Record<string, any> = {
    stat_data: {
      世界: { 时间: '复兴纪元488年-04月-12日-14:20', 地点: '地下教堂' },
      任务列表: {
        '[墟境任务·个人]追回账册': { 状态: '进行中', 进展: '已入内殿' },
      },
      墟境系统: {
        运行状态: {
          墟境流程状态: 'exploring',
          墟境任务规则锁定: 1,
          墟境待遣返: 0,
          墟境待蝴蝶效应结算: 0,
          墟境轮次: 'RUN-488',
          墟境进入前时间: '复兴纪元488年-04月-12日-14:56',
          墟境进入前地点: '源泉温床',
          本轮现实时间: '复兴纪元488年-04月-12日-14:56',
          本轮现实地点: '源泉温床',
          墟境当前时间: '复兴纪元488年-04月-12日-14:20',
          墟境当前地点: '地下教堂',
          本轮墟境进入时间: '复兴纪元488年-04月-12日-14:00',
          本轮墟境进入地点: '地下教堂',
          本轮墟境离开时间: '复兴纪元488年-04月-12日-14:20',
          本轮墟境离开地点: '地下教堂',
        },
      },
    },
  };
  const merged = structuredClone(prior);
  merged.stat_data.墟境系统.运行状态.墟境当前时间 = '复兴纪元488年-04月-12日-14:56';
  merged.stat_data.世界.时间 = '复兴纪元488年-04月-12日-14:56';
  assert.equal(normalizeRuinVariables(merged, prior, '钟声响起。', false), true);

  const messages: RuntimeChatMessage[] = [
    { message_id: 0, role: 'assistant', message: '仍在墟境', swipe_id: 0 },
    { message_id: 1, role: 'user', message: '继续等待', swipe_id: 0 },
    { message_id: 2, role: 'assistant', message: '钟声响起。', swipe_id: 0 },
    { message_id: 3, role: 'user', message: '现在怎么回事？', swipe_id: 0 },
  ];
  const vars: Record<number, Record<string, unknown>> = {
    0: prior,
    2: merged,
  };
  const prompts: Array<{ key: string; value: string }> = [];
  const runtime = {
    getLastMessageId: () => messages.at(-1)!.message_id,
    getChatMessages: (range: number | string) => {
      if (typeof range === 'number') return messages.filter(item => item.message_id === range);
      const end = Number(range.split('-')[1]);
      return messages.filter(item => item.message_id <= end);
    },
    setExtensionPrompt: async (key: string, value: string) => {
      prompts.push({ key, value });
    },
  } as unknown as TavernRuntime;
  const host = {
    getRuinRuntimeSnapshot: async () => ({
      flowState: 'idle' as const,
      runId: '',
      realityTime: '复兴纪元488年-04月-12日-14:56',
      realityLocation: '地下教堂',
      ruinTime: '',
      ruinLocation: '',
    }),
  } as HostAdapter;
  const guard = new TavernRuinTurnGuard(runtime, host, {
    getMessageVariables: id => vars[id] ?? {},
  });

  await guard.prepareOrdinaryTurn(3);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0].value, /格式优先级/u);
  assert.match(prompts[0].value, /自然追平/u);
  assert.match(prompts[0].value, /伊雍/u);
  assert.match(prompts[0].value, /\[墟境任务·个人\]追回账册/u);
  assert.match(prompts[0].value, /不触发蝴蝶效应结算/u);
  await guard.clear();
  assert.equal(prompts.at(-1)?.value, '');

  // 重抽第 4 楼（仍对应触发玩家楼 3）会再次注入过渡说明。
  messages.push({ message_id: 4, role: 'assistant', message: '旧版本说明', swipe_id: 0 });
  vars[4] = structuredClone(merged);
  await guard.prepareOrdinaryTurn(3);
  assert.match(prompts.at(-1)?.value ?? '', /自然并回现实/u);
  await guard.clear();

  // 进入下一轮（触发玩家楼 5）不再注入。
  messages.push({ message_id: 5, role: 'user', message: '继续赶路', swipe_id: 0 });
  const beforeCount = prompts.length;
  await guard.prepareOrdinaryTurn(5);
  assert.equal(prompts.length, beforeCount);
});
