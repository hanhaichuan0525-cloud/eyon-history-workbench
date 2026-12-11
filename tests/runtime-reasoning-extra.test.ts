import assert from 'node:assert/strict';
import test from 'node:test';
import { createGlobalTavernRuntime } from '../src/runtime/tavernRuntimeAdapter.ts';

interface FakeChatEntry {
  message_id: number;
  role: 'assistant' | 'user';
  mes: string;
  extra: Record<string, unknown>;
  swipe_id: number;
  swipe_info: Array<{ extra: Record<string, unknown> }>;
}

function createHostHarness(entry: FakeChatEntry) {
  const chat: FakeChatEntry[] = [entry];
  const writes: Array<Record<string, unknown>> = [];
  const runtime = createGlobalTavernRuntime({
    SillyTavern: {
      getCurrentChatId: () => 'chat-reasoning',
      getContext: () => ({ chat }),
      setExtensionPrompt() {},
    },
    getCurrentCharacterName: () => '命定之诗与黄昏之歌v4.3',
    getLastMessageId: () => chat.length - 1,
    getChatMessages(range: number | string, options?: { include_swipes?: boolean }) {
      const targetId = typeof range === 'number' ? range : Number(range);
      const item = chat[targetId];
      if (!item) return [];
      if (options?.include_swipes === true) {
        return [structuredClone({
          message_id: item.message_id,
          role: item.role,
          swipe_id: item.swipe_id,
          swipes: [item.mes],
          swipes_info: item.swipe_info,
        })];
      }
      return [structuredClone({
        message_id: item.message_id,
        role: item.role,
        message: item.mes,
        extra: item.swipe_info[item.swipe_id]?.extra,
      })];
    },
    async setChatMessages(updates: Array<Record<string, unknown>>) {
      for (const update of updates) {
        writes.push(structuredClone(update));
        if (!Object.hasOwn(update, 'message') && !Object.hasOwn(update, 'data')) continue;
        const item = chat[Number(update.message_id)];
        if (!item) continue;
        if (typeof update.message === 'string') item.mes = update.message;
        if (Object.hasOwn(update, 'extra') && update.extra && typeof update.extra === 'object') {
          const cloned = structuredClone(update.extra as Record<string, unknown>);
          item.extra = structuredClone(cloned);
          item.swipe_info[item.swipe_id].extra = cloned;
        }
      }
    },
    async generate() { return ''; },
    async generateRaw() { return ''; },
  });
  return { chat, runtime, writes };
}

test('顶层 chat[id].extra 含原生推理而 swipe_info 缺失时，读取与回写双端保留推理字段', async () => {
  const { chat, runtime } = createHostHarness({
    message_id: 0,
    role: 'assistant',
    mes: '<recorder_output>\n\n<recorder_body><tp>t</tp></recorder_body>',
    extra: {
      reasoning: 'Recorder Identity: 虚海记录者与裁决者',
      reasoning_type: 'parsed',
      reasoning_state: 'done',
      reasoning_duration: 0,
      reasoning_header_title: '命定之诗',
      reasoning_envelope_prefix: '<recorder_output>\n',
      display_text: 'rendered',
      foreignTopKey: 'keep-me',
    },
    swipe_id: 0,
    swipe_info: [{
      extra: {
        reasoning: '',
        reasoning_state: 'streaming',
        foreignSwipeKey: 'swipe-wins',
      },
    }],
  });

  const [assistant] = runtime.getChatMessages(0, { include_swipes: false });
  assert.equal(assistant.extra?.reasoning, 'Recorder Identity: 虚海记录者与裁决者');
  assert.equal(assistant.extra?.reasoning_type, 'parsed');
  assert.equal(assistant.extra?.reasoning_state, 'done');
  assert.equal(assistant.extra?.reasoning_duration, 0);
  assert.equal(assistant.extra?.reasoning_header_title, '命定之诗');
  assert.equal(assistant.extra?.reasoning_envelope_prefix, '<recorder_output>\n');
  assert.equal(assistant.extra?.display_text, 'rendered');
  assert.equal(assistant.extra?.foreignTopKey, 'keep-me');
  assert.equal(assistant.extra?.foreignSwipeKey, 'swipe-wins');

  const [swiped] = runtime.getChatMessages(0, { include_swipes: true });
  assert.equal(swiped.extra, undefined);

  await runtime.setChatMessages([{
    message_id: 0,
    message: assistant.message,
    extra: {
      ...(assistant.extra ?? {}),
      eyonHistoryRuinEntryRequest: { requestId: 'req-1' },
    },
  }], { refresh: 'none' });

  for (const target of [chat[0].extra, chat[0].swipe_info[0].extra]) {
    assert.equal(target.reasoning, 'Recorder Identity: 虚海记录者与裁决者');
    assert.equal(target.reasoning_type, 'parsed');
    assert.equal(target.reasoning_state, 'done');
    assert.equal(target.reasoning_duration, 0);
    assert.equal(target.reasoning_header_title, '命定之诗');
    assert.equal(target.reasoning_envelope_prefix, '<recorder_output>\n');
    assert.equal(target.display_text, 'rendered');
    assert.deepEqual(target.eyonHistoryRuinEntryRequest, { requestId: 'req-1' });
  }
});

test('setChatMessages 竞态回填宿主推理字段，但不复活已删除的工作台键且保留未传 extra 的透传', async () => {
  const { chat, runtime, writes } = createHostHarness({
    message_id: 0,
    role: 'assistant',
    mes: '正文',
    extra: {
      reasoning: '完整思维链',
      reasoning_type: 'parsed',
      reasoning_state: 'done',
      reasoning_duration: 1200,
      reasoning_header_title: '命定之诗',
      display_text: '展示正文',
      eyonButterflyRequest: { requestId: 'should-stay-deleted' },
    },
    swipe_id: 0,
    swipe_info: [{
      extra: {
        eyonButterflyRequest: { requestId: 'should-stay-deleted' },
      },
    }],
  });

  const payload = {
    message_id: 0,
    message: '更新后正文',
    extra: { reasoning: '', reasoning_header_title: null } as Record<string, unknown>,
  };
  await runtime.setChatMessages([payload], { refresh: 'affected' });

  assert.equal(payload.extra.reasoning, '');
  assert.equal(chat[0].extra.reasoning, '完整思维链');
  assert.equal(chat[0].extra.reasoning_type, 'parsed');
  assert.equal(chat[0].extra.reasoning_state, 'done');
  assert.equal(chat[0].extra.reasoning_duration, 1200);
  assert.equal(chat[0].extra.reasoning_header_title, '命定之诗');
  assert.equal(chat[0].extra.display_text, '展示正文');
  assert.equal(Object.hasOwn(chat[0].extra, 'eyonButterflyRequest'), false);
  assert.equal(Object.hasOwn(chat[0].swipe_info[0].extra, 'eyonButterflyRequest'), false);

  await runtime.setChatMessages([{ message_id: 0, message: '仅改正文' }], { refresh: 'none' });
  assert.deepEqual(writes.at(-1), { message_id: 0, message: '仅改正文' });
});
