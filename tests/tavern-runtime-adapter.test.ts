import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CustomApiRequestError,
  requestCustomChatCompletion,
  resolveHostGlobal,
  resolveTavernHelperFunction,
} from '../src/runtime/tavernRuntimeAdapter.ts';

test('宿主全局可从当前窗口的父/顶层上下文解析', () => {
  const parentMvu = { getMvuData: () => ({}) };
  const local = {
    parent: { Mvu: parentMvu },
    top: { Mvu: { getMvuData: () => ({ stale: true }) } },
  } as unknown as Record<string, unknown>;

  assert.equal(resolveHostGlobal(local, 'Mvu'), parentMvu);
});

test('酒馆助手调用优先绑定活动父窗口，避免读取脚本窗口的旧鉴权', async () => {
  const calls: string[] = [];
  const parentHelper = {
    marker: 'parent',
    async generateRaw(this: { marker: string }) {
      calls.push(this.marker);
      return 'parent-session';
    },
  };
  const localHelper = {
    marker: 'local',
    async generateRaw(this: { marker: string }) {
      calls.push(this.marker);
      return 'stale-session';
    },
  };
  const generateRaw = resolveTavernHelperFunction<() => Promise<string>>({
    TavernHelper: localHelper,
    parent: { TavernHelper: parentHelper },
  }, 'generateRaw');

  assert.ok(generateRaw);
  assert.equal(await generateRaw(), 'parent-session');
  assert.deepEqual(calls, ['parent']);
});

test('独立 API 经酒馆自定义后端发送并保留原始完成响应', async () => {
  let requestUrl = '';
  let requestInit: RequestInit | undefined;
  const payload = await requestCustomChatCompletion({
    SillyTavern: {
      getContext: () => ({
        getRequestHeaders: () => ({ 'X-CSRF-Token': 'csrf-token' }),
      }),
    },
    fetch: async (input: string | URL | Request, init?: RequestInit) => {
      requestUrl = String(input);
      requestInit = init;
      return new Response(JSON.stringify({
        choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
      }), { status: 200 });
    },
  }, {
    messages: [
      { role: 'system', content: 'system' },
      { role: 'user', content: 'prompt' },
    ],
    custom_api: {
      apiurl: 'https://api.deepseek.com/',
      key: 'deepseek-key',
      model: 'deepseek-chat',
      max_tokens: 2048,
      temperature: 0.6,
      response_format: { type: 'json_object' },
    },
  });

  assert.equal(requestUrl, '/api/backends/chat-completions/generate');
  assert.equal((requestInit?.headers as Record<string, string>)['X-CSRF-Token'], 'csrf-token');
  const body = JSON.parse(String(requestInit?.body)) as Record<string, unknown>;
  assert.equal(body.chat_completion_source, 'custom');
  assert.equal(body.reverse_proxy, 'https://api.deepseek.com');
  assert.equal(body.custom_url, 'https://api.deepseek.com');
  assert.equal(body.custom_include_headers, 'Authorization: Bearer deepseek-key');
  assert.deepEqual(body.response_format, { type: 'json_object' });
  // response_format 走顶层字段，不再重复注入 custom_include_body（避免同参数双写冲突）
  assert.equal('custom_include_body' in body, false);
  assert.equal('reasoning_effort' in body, false);
  assert.equal('enable_web_search' in body, false);
  assert.equal('request_images' in body, false);
  assert.deepEqual(payload, {
    choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
  });
});

test('DeepSeek 一键结构化：强制 json_object、thinking disabled、输出上限 8192', async () => {
  let requestInit: RequestInit | undefined;
  await requestCustomChatCompletion({
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async (_input: string | URL | Request, init?: RequestInit) => {
      requestInit = init;
      return new Response(JSON.stringify({
        choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
      }), { status: 200 });
    },
  }, {
    messages: [{ role: 'user', content: 'prompt' }],
    custom_api: {
      apiurl: 'https://api.deepseek.com',
      key: 'deepseek-key',
      model: 'deepseek-chat',
      max_tokens: 16384,
      temperature: 0.6,
    },
    deepseekStructured: true,
  });

  const body = JSON.parse(String(requestInit?.body)) as Record<string, unknown>;
  assert.deepEqual(body.response_format, { type: 'json_object' });
  assert.equal(body.custom_include_body, 'thinking:\n  type: disabled');
  // 官方 DeepSeek 输出硬上限 8192：更大 max_tokens 会被压回。
  assert.equal(body.max_tokens, 8192);
});

test('独立 API 会清理重复 Bearer 前缀与完整补全路径', async () => {
  let requestInit: RequestInit | undefined;
  await requestCustomChatCompletion({
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async (_input: string | URL | Request, init?: RequestInit) => {
      requestInit = init;
      return new Response(JSON.stringify({
        choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
      }), { status: 200 });
    },
  }, {
    messages: [{ role: 'user', content: 'prompt' }],
    custom_api: {
      apiurl: 'https://api.deepseek.com/v1/chat/completions',
      key: 'Bearer Bearer deepseek-key',
      model: 'deepseek-chat',
      max_tokens: 1024,
      temperature: 0.5,
    },
  });

  const body = JSON.parse(String(requestInit?.body)) as Record<string, unknown>;
  assert.equal(body.custom_url, 'https://api.deepseek.com/v1');
  assert.equal(body.custom_include_headers, 'Authorization: Bearer deepseek-key');
});

test('独立 API 在空密钥时不发送请求', async () => {
  let called = false;
  await assert.rejects(() => requestCustomChatCompletion({
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async () => {
      called = true;
      return new Response('{}', { status: 200 });
    },
  }, {
    messages: [{ role: 'user', content: 'prompt' }],
    custom_api: {
      apiurl: 'https://api.deepseek.com',
      key: '',
      model: 'deepseek-chat',
      max_tokens: 1024,
      temperature: 0.5,
    },
  }), /密钥为空/u);
  assert.equal(called, false);
});

test('独立 API 将 Unauthorized 转换为可操作的鉴权提示', async () => {
  await assert.rejects(() => requestCustomChatCompletion({
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async () => new Response(JSON.stringify({
      error: { message: 'Unauthorized' },
    }), { status: 200 }),
  }, {
    messages: [{ role: 'user', content: 'prompt' }],
    custom_api: {
      apiurl: 'https://api.deepseek.com',
      key: 'deepseek-key',
      model: 'deepseek-chat',
      max_tokens: 1024,
      temperature: 0.5,
    },
  }), /重新填写并保存当前模块的密钥/u);
});

test('上游挂起时按超时中止并抛可重试的 transport 错误', async () => {
  const base = {
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async (_input: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        // 模拟中转站接受请求后永不返回：只有 abort 才会结束
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      }),
  };
  await assert.rejects(
    () => requestCustomChatCompletion(base, {
      messages: [{ role: 'user', content: 'prompt' }],
      custom_api: {
        apiurl: 'https://relay.example.com',
        key: 'relay-key',
        model: 'relay-chat',
        max_tokens: 1024,
        temperature: 0.5,
      },
      timeoutMs: 30,
    }),
    error => error instanceof CustomApiRequestError
      && error.kind === 'transport'
      && /timed out/u.test(error.message),
  );
});

test('中转站返回 <none> 占位错误时归为可重试的 transport 错误', async () => {
  await assert.rejects(
    () => requestCustomChatCompletion({
      SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
      fetch: async () => new Response(JSON.stringify({
        error: { message: '<none>' },
      }), { status: 200 }),
    }, {
      messages: [{ role: 'user', content: 'prompt' }],
      custom_api: {
        apiurl: 'https://relay.example.com',
        key: 'relay-key',
        model: 'relay-chat',
        max_tokens: 1024,
        temperature: 0.5,
      },
    }),
    error => error instanceof CustomApiRequestError
      && error.kind === 'transport'
      && /placeholder error/u.test(error.message),
  );
});

test('中转站返回空错误对象时归为可重试的 transport 错误', async () => {
  await assert.rejects(
    () => requestCustomChatCompletion({
      SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
      fetch: async () => new Response(JSON.stringify({
        error: {},
      }), { status: 200 }),
    }, {
      messages: [{ role: 'user', content: 'prompt' }],
      custom_api: {
        apiurl: 'https://relay.example.com',
        key: 'relay-key',
        model: 'relay-chat',
        max_tokens: 1024,
        temperature: 0.5,
      },
    }),
    error => error instanceof CustomApiRequestError
      && error.kind === 'transport'
      && /placeholder error/u.test(error.message),
  );
});

test('独立 API 默认启用 stream:true 并支持 SSE 流解析、流闭环报错与 stream:false 切换', async () => {
  const sentBodies: Array<Record<string, unknown>> = [];
  const sseBody = [
    ': keepalive ping',
    'data: {"choices":[{"delta":{"reasoning_content":"先分析..."}}]}',
    'data: {"choices":[{"delta":{"content":"{\\"ok\\":"}}]}',
    'data: {"choices":[{"delta":{"content":"true}"}}]}',
    'data: {"id":"tail","usage":{"total_tokens":42}}',
    'data: [DONE]',
  ].join('\n\n');

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(sseBody));
      controller.close();
    },
  });
  const payload = await requestCustomChatCompletion({
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async (_input: string | URL | Request, init?: RequestInit) => {
      sentBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    },
  }, {
    messages: [{ role: 'user', content: 'prompt' }],
    custom_api: {
      apiurl: 'https://relay.example.com',
      key: 'relay-key',
      model: 'gemini-4-hydrogen',
      max_tokens: 4096,
      temperature: 0.7,
    },
  });
  assert.equal(sentBodies[0]?.stream, true);
  assert.ok(Array.isArray(payload));
  assert.equal(payload.length, 4);

  await requestCustomChatCompletion({
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async (_input: string | URL | Request, init?: RequestInit) => {
      sentBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 });
    },
  }, {
    messages: [{ role: 'user', content: 'prompt' }],
    custom_api: { apiurl: 'https://relay.example.com', key: 'relay-key', model: 'm', max_tokens: 1024, temperature: 0.5 },
    stream: false,
  });
  assert.equal(sentBodies[1]?.stream, false);

  await assert.rejects(
    () => requestCustomChatCompletion({
      SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
      fetch: async () => new Response('data: {"choices":[{"delta":{}}]}\n\ndata: {"error":{"message":"<none>"}}\n\ndata: [DONE]\n', {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    }, {
      messages: [{ role: 'user', content: 'prompt' }],
      custom_api: { apiurl: 'https://relay.example.com', key: 'relay-key', model: 'm', max_tokens: 1024, temperature: 0.5 },
    }),
    error => error instanceof CustomApiRequestError && error.kind === 'transport' && /placeholder error/u.test(error.message),
  );

  await assert.rejects(
    () => requestCustomChatCompletion({
      SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
      fetch: async () => new Response(': ping\n\ndata: [DONE]\n', {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    }, {
      messages: [{ role: 'user', content: 'prompt' }],
      custom_api: { apiurl: 'https://relay.example.com', key: 'relay-key', model: 'm', max_tokens: 1024, temperature: 0.5 },
    }),
    error => error instanceof CustomApiRequestError && error.kind === 'empty_response',
  );
});

test('上游返回 blockReason 纯文本或安全拦截载荷时归类为 content_blocked 而不当 JSON 透传', async () => {
  await assert.rejects(
    () => requestCustomChatCompletion({
      SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
      fetch: async () => new Response('blockReason: PROHIBITED_CONTENT', { status: 200 }),
    }, {
      messages: [{ role: 'user', content: 'prompt' }],
      custom_api: { apiurl: 'https://relay.example.com', key: 'relay-key', model: 'gemini', max_tokens: 1024, temperature: 0.5 },
      stream: false,
    }),
    error => error instanceof CustomApiRequestError
      && error.kind === 'content_blocked'
      && /内容安全拦截/u.test(error.message)
      && /blockReason/u.test(error.message),
  );

  await assert.rejects(
    () => requestCustomChatCompletion({
      SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
      fetch: async () => new Response(JSON.stringify({
        promptFeedback: { blockReason: 'SAFETY' },
        candidates: [{ finishReason: 'SAFETY' }],
      }), { status: 200 }),
    }, {
      messages: [{ role: 'user', content: 'prompt' }],
      custom_api: { apiurl: 'https://relay.example.com', key: 'relay-key', model: 'gemini', max_tokens: 1024, temperature: 0.5 },
      stream: false,
    }),
    error => error instanceof CustomApiRequestError
      && error.kind === 'content_blocked'
      && /SAFETY/u.test(error.message),
  );
});

test('ToolCall 结构化开关注入工具参数、读取 tool_calls 并在 400/422 不兼容时自动降级回普通 JSON', async () => {
  const bodies: Array<Record<string, unknown>> = [];
  let attempt = 0;
  const fallbackPayload = await requestCustomChatCompletion({
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async (_input: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      attempt += 1;
      if (attempt === 1) {
        return new Response(JSON.stringify({ error: { message: 'tools not supported' } }), { status: 400 });
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
      }), { status: 200 });
    },
  }, {
    messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'usr' }],
    custom_api: { apiurl: 'https://relay.example.com', key: 'relay-key', model: 'm', response_format: { type: 'json_object' } },
    stream: false,
    toolCallStructured: true,
  });

  assert.equal(attempt, 2);
  assert.match(String(bodies[0]!.custom_include_body), /submit_workbench_json/u);
  assert.match(String(bodies[0]!.custom_include_body), /json_payload/u);
  assert.doesNotMatch(String(bodies[0]!.custom_include_body), /additionalProperties/u);
  assert.equal('response_format' in bodies[0]!, false);
  assert.equal('custom_include_body' in bodies[1]!, false);
  assert.deepEqual(bodies[1]!.response_format, { type: 'json_object' });
  assert.deepEqual(fallbackPayload, {
    choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
  });

  const toolPayload = await requestCustomChatCompletion({
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async () => new Response(JSON.stringify({
      choices: [{
        message: { content: null, tool_calls: [{ index: 0, function: { name: 'submit_workbench_json', arguments: '{"title":"星盘","_audit":"自检完成"}' } }] },
        finish_reason: 'tool_calls',
      }],
    }), { status: 200 }),
  }, {
    messages: [{ role: 'user', content: 'usr' }],
    custom_api: { apiurl: 'https://relay.example.com', key: 'relay-key', model: 'm' },
    stream: false,
    toolCallStructured: true,
  });
  assert.ok(toolPayload && typeof toolPayload === 'object');
});

test('上下文档案阶梯：档案 → 仅工具 → 纯 JSON，逐级在 400 时降级', async () => {
  const bodies: Array<Record<string, unknown>> = [];
  const statuses = [400, 400, 200];
  const archiveMessages = [
    { role: 'system' as const, content: 'sys' },
    { role: 'user' as const, content: '读档案' },
    {
      role: 'assistant' as const,
      content: null,
      tool_calls: [{ id: 'eyon_archive_1', type: 'function' as const, function: { name: 'read_context_archive', arguments: '{}' } }],
    },
    { role: 'tool' as const, tool_call_id: 'eyon_archive_1', content: '{"schema":"eyon_context_archive_v1","sections":[]}' },
    { role: 'user' as const, content: '按规则输出' },
  ];
  const payload = await requestCustomChatCompletion({
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async (_url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body) as Record<string, unknown>);
      const status = statuses[bodies.length - 1] ?? 200;
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }] }), { status });
    },
  }, {
    messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'usr' }],
    archiveMessages,
    custom_api: { apiurl: 'https://relay.example.com', key: 'relay-key', model: 'm' },
    stream: false,
    toolCallStructured: true,
  });

  assert.equal(bodies.length, 3, '三次尝试：档案 → 仅工具 → 纯 JSON');
  const messagesOf = (index: number) => bodies[index]!.messages as Array<Record<string, unknown>>;

  // 第一次：档案布局带 tool 角色与两个工具定义。
  assert.ok(messagesOf(0).some(message => message.role === 'tool'));
  const archiveTools = String(bodies[0]!.custom_include_body ?? '');
  assert.match(archiveTools, /read_context_archive/u);
  assert.match(archiveTools, /submit_workbench_json/u);

  // 第二次：退回普通布局，没有 tool 角色，仍带输出工具。
  assert.ok(!messagesOf(1).some(message => message.role === 'tool'));
  const toolOnly = String(bodies[1]!.custom_include_body ?? '');
  assert.doesNotMatch(toolOnly, /read_context_archive/u);
  assert.match(toolOnly, /submit_workbench_json/u);

  // 第三次：纯 JSON，不再注入工具载荷。
  assert.equal('custom_include_body' in bodies[2]!, false);
  assert.ok(payload && typeof payload === 'object');
});

test('模块 ToolCall Schema 返回 HTTP 200 空响应时，先降级到通用对象 ToolCall 而非直接丢弃工具模式', async () => {
  const bodies: Array<Record<string, unknown>> = [];
  const payload = await requestCustomChatCompletion({
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async (_url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body) as Record<string, unknown>);
      if (bodies.length === 1) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: '' }, finish_reason: 'MALFORMED_FUNCTION_CALL' }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'call_1',
              type: 'function',
              function: { name: 'submit_workbench_json', arguments: '{"document":{"ok":true}}' },
            }],
          },
          finish_reason: 'tool_calls',
        }],
      }), { status: 200 });
    },
  }, {
    messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'usr' }],
    custom_api: { apiurl: 'https://relay.example.com', key: 'relay-key', model: 'm' },
    stream: false,
    toolCallStructured: true,
    toolDocumentSchema: {
      type: 'object',
      properties: { schema: { type: 'string' } },
      required: ['schema'],
    },
  });

  assert.equal(bodies.length, 2, '模块 Schema 空回后应自动降级到通用对象 ToolCall');
  assert.match(String(bodies[0]!.custom_include_body ?? ''), /"required":\["schema"\]/u);
  assert.doesNotMatch(String(bodies[1]!.custom_include_body ?? ''), /"required":\["schema"\]/u);
  assert.match(String(bodies[1]!.custom_include_body ?? ''), /submit_workbench_json/u);
  const choices = (payload as { choices: Array<{ finish_reason: string }> }).choices;
  assert.equal(choices[0]!.finish_reason, 'stop');
});

test('SSE 收到 data: [DONE] 后主动收口不死等连接关闭，且空参数/纯 reasoning 降级结果在同一宿主会话内复用', async () => {
  const encoder = new TextEncoder();
  let streamCancelled = false;
  const openEndedSse = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"{\\"ok\\":true}"}}]}\n\ndata: [DONE]\n\n'));
      // 故意不调用 controller.close()，模拟中转不断开 keep-alive 连接。
    },
    cancel() {
      streamCancelled = true;
    },
  });
  const ssePayload = await requestCustomChatCompletion({
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async () => new Response(openEndedSse, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    }),
  }, {
    messages: [{ role: 'user', content: 'translate' }],
    custom_api: { apiurl: 'https://relay.example.com', key: 'relay-key', model: 'm' },
    stream: true,
    timeoutMs: 2_000,
  });
  assert.equal(streamCancelled, true, '收到 data: [DONE] 后应主动取消底层流');
  assert.ok(Array.isArray(ssePayload) && ssePayload.length === 1);

  const bodies: Array<Record<string, unknown>> = [];
  const sharedHost = {
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async (_url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body) as Record<string, unknown>);
      if (bodies.length === 1) {
        return new Response(JSON.stringify({
          choices: [{
            message: {
              content: null,
              tool_calls: [{ id: 'c1', type: 'function', function: { name: 'submit_workbench_json', arguments: '{"reasoning":"自检"}' } }],
            },
            finish_reason: 'tool_calls',
          }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        choices: [{
          message: {
            content: null,
            tool_calls: [{ id: 'c2', type: 'function', function: { name: 'submit_workbench_json', arguments: '{"document":{"ok":true}}' } }],
          },
          finish_reason: 'tool_calls',
        }],
      }), { status: 200 });
    },
  };
  const schema = {
    type: 'object' as const,
    description: 'Complete eyon.genealogy.v2 JSON object.',
    properties: { schema: { type: 'string' as const } },
    required: ['schema'],
  };
  await requestCustomChatCompletion(sharedHost, {
    messages: [{ role: 'user', content: 'first' }],
    custom_api: { apiurl: 'https://relay.example.com', key: 'relay-key', model: 'm' },
    stream: false,
    toolCallStructured: true,
    toolDocumentSchema: schema,
  });
  assert.equal(bodies.length, 2, '首次仅返回 reasoning 空壳时应降级到通用对象 ToolCall');

  await requestCustomChatCompletion(sharedHost, {
    messages: [{ role: 'user', content: 'second' }],
    custom_api: { apiurl: 'https://relay.example.com', key: 'relay-key', model: 'm' },
    stream: false,
    toolCallStructured: true,
    toolDocumentSchema: schema,
  });
  assert.equal(bodies.length, 3, '同会话第二次请求应直接命中缓存的通用对象 ToolCall，不再空回一次');
  assert.doesNotMatch(String(bodies[2]!.custom_include_body ?? ''), /"required":\["schema"\]/u);
});

test('档案布局遇空回时优先降级为 archive-generic 并缓存，网关拒绝档案时记住 no-archive', async () => {
  const archiveMessages = [
    { role: 'system' as const, content: 'sys' },
    { role: 'user' as const, content: 'read archive' },
    {
      role: 'assistant' as const,
      content: '',
      tool_calls: [{ id: 'eyon_archive_1', type: 'function' as const, function: { name: 'read_context_archive', arguments: '{}' } }],
    },
    { role: 'tool' as const, tool_call_id: 'eyon_archive_1', name: 'read_context_archive', content: '{"sections":[]}' },
    { role: 'user' as const, content: 'task' },
  ];
  const schema = {
    type: 'object' as const,
    description: 'Complete eyon.genealogy.v2 JSON object.',
    properties: { schema: { type: 'string' as const } },
    required: ['schema'],
  };

  // 场景 1：archive（带模块 Schema）空回 → 降级到 archive-generic（保留档案布局）→ 同会话第二次直达 archive-generic。
  const bodiesA: Array<Record<string, unknown>> = [];
  const hostA = {
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async (_url: string, init: { body: string }) => {
      bodiesA.push(JSON.parse(init.body) as Record<string, unknown>);
      if (bodiesA.length === 1) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: null, tool_calls: [] }, finish_reason: 'stop' }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        choices: [{
          message: {
            content: null,
            tool_calls: [{ id: 'c2', type: 'function', function: { name: 'submit_workbench_json', arguments: '{"document":{"ok":true}}' } }],
          },
          finish_reason: 'tool_calls',
        }],
      }), { status: 200 });
    },
  };
  await requestCustomChatCompletion(hostA, {
    messages: [{ role: 'user', content: 'fallback' }],
    archiveMessages,
    custom_api: { apiurl: 'https://relay.example.com', key: 'k', model: 'gemini-pro' },
    stream: false,
    toolCallStructured: true,
    toolDocumentSchema: schema,
  });
  assert.equal(bodiesA.length, 2, 'archive 空回后应降级到 archive-generic');
  assert.equal(bodiesA[1]!.custom_prompt_post_processing, 'none', 'archive-generic 仍保持档案布局');
  assert.match(String(bodiesA[1]!.custom_include_body ?? ''), /read_context_archive/u);
  assert.doesNotMatch(String(bodiesA[1]!.custom_include_body ?? ''), /"required":\["schema"\]/u);

  await requestCustomChatCompletion(hostA, {
    messages: [{ role: 'user', content: 'fallback' }],
    archiveMessages,
    custom_api: { apiurl: 'https://relay.example.com', key: 'k', model: 'gemini-pro' },
    stream: false,
    toolCallStructured: true,
    toolDocumentSchema: schema,
  });
  assert.equal(bodiesA.length, 3, '同会话第二次请求应直接命中缓存的 archive-generic');
  assert.equal(bodiesA[2]!.custom_prompt_post_processing, 'none');

  // 场景 2：网关返回 400 拒绝 archive 与 archive-generic，但接受带模块 Schema 的 tools → 记住 no-archive 且不误降级模块 Schema。
  const bodiesB: Array<Record<string, unknown>> = [];
  const hostB = {
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async (_url: string, init: { body: string }) => {
      const parsed = JSON.parse(init.body) as Record<string, unknown>;
      bodiesB.push(parsed);
      if (parsed.custom_prompt_post_processing === 'none') {
        return new Response('archive unsupported', { status: 400 });
      }
      return new Response(JSON.stringify({
        choices: [{
          message: {
            content: null,
            tool_calls: [{ id: 'c3', type: 'function', function: { name: 'submit_workbench_json', arguments: '{"document":{"ok":true}}' } }],
          },
          finish_reason: 'tool_calls',
        }],
      }), { status: 200 });
    },
  };
  await requestCustomChatCompletion(hostB, {
    messages: [{ role: 'user', content: 'fallback' }],
    archiveMessages,
    custom_api: { apiurl: 'https://relay.example.com', key: 'k', model: 'strict-gw' },
    stream: false,
    toolCallStructured: true,
    toolDocumentSchema: schema,
  });
  assert.equal(bodiesB.length, 3, '应依次尝试 archive、archive-generic 后降级到 tools');
  assert.equal(bodiesB[2]!.custom_prompt_post_processing, 'strict');
  assert.match(String(bodiesB[2]!.custom_include_body ?? ''), /"required":\["schema"\]/u);

  await requestCustomChatCompletion(hostB, {
    messages: [{ role: 'user', content: 'fallback' }],
    archiveMessages,
    custom_api: { apiurl: 'https://relay.example.com', key: 'k', model: 'strict-gw' },
    stream: false,
    toolCallStructured: true,
    toolDocumentSchema: schema,
  });
  assert.equal(bodiesB.length, 4, '第二次请求应直接跳过 archive，命中带模块 Schema 的 tools');
  assert.equal(bodiesB[3]!.custom_prompt_post_processing, 'strict');
  assert.match(String(bodiesB[3]!.custom_include_body ?? ''), /"required":\["schema"\]/u);
});

test('SSE 收到 finish_reason 后缺少 data: [DONE] 时在宽限后主动收口，并保留尾包 usage 且不被保活注释拖死', async () => {
  const encoder = new TextEncoder();
  let streamCancelled = false;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  const openEndedNoDone = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"{\\"ok\\":true}"},"finish_reason":"stop"}]}\n\n'));
      setTimeout(() => {
        try {
          controller.enqueue(encoder.encode('data: {"usage":{"total_tokens":77}}\n\n'));
        } catch { /* stream already cancelled */ }
      }, 15);
      pingTimer = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(': keep-alive\n\n'));
        } catch {
          if (pingTimer) clearInterval(pingTimer);
        }
      }, 15);
    },
    cancel() {
      streamCancelled = true;
      if (pingTimer) clearInterval(pingTimer);
    },
  });
  const payload = await requestCustomChatCompletion({
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async () => new Response(openEndedNoDone, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    }),
  }, {
    messages: [{ role: 'user', content: 'genealogy' }],
    custom_api: { apiurl: 'https://relay.example.com', key: 'secret-key', model: 'vertex-m' },
    stream: true,
    timeoutMs: 2_000,
    sseFinishGraceMs: 50,
  });
  assert.equal(streamCancelled, true, '宽限到期后应主动取消底层连接');
  assert.ok(Array.isArray(payload) && payload.length === 2, '应保留宽限内到达的 usage 尾包');
});

test('非 plain 工具档位零有效载荷挂起时本轮直降 plain，且不永久锁死会话缓存', async () => {
  const archiveMessages = [
    { role: 'system' as const, content: 'sys' },
    { role: 'user' as const, content: 'read archive' },
    {
      role: 'assistant' as const,
      content: '',
      tool_calls: [{ id: 'eyon_archive_1', type: 'function' as const, function: { name: 'read_context_archive', arguments: '{}' } }],
    },
    { role: 'tool' as const, tool_call_id: 'eyon_archive_1', name: 'read_context_archive', content: '{"sections":[]}' },
    { role: 'user' as const, content: 'task' },
  ];
  const sent: Array<Record<string, unknown>> = [];
  const host = {
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async (_url: string, init: { body: string; signal?: AbortSignal }) => {
      const parsed = JSON.parse(init.body) as Record<string, unknown>;
      sent.push(parsed);
      if (sent.length === 1) {
        return await new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
        });
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
      }), { status: 200 });
    },
  };
  await requestCustomChatCompletion(host, {
    messages: [{ role: 'user', content: 'task' }],
    archiveMessages,
    custom_api: { apiurl: 'https://relay.example.com', key: 'secret-key', model: 'vertex-stall' },
    stream: true,
    toolCallStructured: true,
    timeoutMs: 2_000,
    toolStallTimeoutMs: 40,
  });
  assert.equal(sent.length, 2, 'archive 挂起后应直接回退到 plain，而非逐级重试全部工具档位');
  assert.equal('custom_include_body' in sent[1]!, false);

  await requestCustomChatCompletion(host, {
    messages: [{ role: 'user', content: 'task2' }],
    archiveMessages,
    custom_api: { apiurl: 'https://relay.example.com', key: 'secret-key', model: 'vertex-stall' },
    stream: true,
    toolCallStructured: true,
    timeoutMs: 2_000,
    toolStallTimeoutMs: 40,
  });
  assert.equal(sent.length, 3);
  assert.equal(sent[2]!.custom_prompt_post_processing, 'none', '单次卡顿不应永久把同会话模型锁死为 plain');
});

test('超时与流中断流错误附带无密钥诊断摘要并记录切后台状态', async () => {
  const encoder = new TextEncoder();
  const listeners: Array<() => void> = [];
  const fakeDoc = {
    visibilityState: 'visible',
    addEventListener: (type: string, fn: () => void) => {
      if (type === 'visibilitychange') listeners.push(fn);
    },
    removeEventListener: (type: string, fn: () => void) => {
      const idx = listeners.indexOf(fn);
      if (idx >= 0) listeners.splice(idx, 1);
    },
  };
  const stalledAfterChunk = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"{\\"partial\\":"}}]}\n\n'));
      fakeDoc.visibilityState = 'hidden';
      for (const fn of [...listeners]) fn();
    },
  });
  const error = await requestCustomChatCompletion({
    document: fakeDoc,
    SillyTavern: { getContext: () => ({ getRequestHeaders: () => ({}) }) },
    fetch: async () => new Response(stalledAfterChunk, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    }),
  }, {
    messages: [{ role: 'user', content: 'task' }],
    custom_api: { apiurl: 'https://secret-relay.example.com', key: 'sk-super-secret', model: 'vertex-idle' },
    stream: true,
    timeoutMs: 2_000,
    streamIdleTimeoutMs: 40,
  }).catch(reason => reason);

  assert.ok(error instanceof CustomApiRequestError);
  assert.equal(error.kind, 'transport');
  assert.match(error.message, /timed out/u);
  assert.match(error.message, /\[诊断 mode=plain \| stream=on \| HTTP 200 \|/u);
  assert.match(error.message, /分片 1\//u);
  assert.match(error.message, /finish=无 \| \[DONE\]=否 \| 曾切后台=是\]/u);
  assert.doesNotMatch(error.message, /sk-super-secret|secret-relay\.example\.com/u);
  assert.equal(listeners.length, 0, '结束后应移除 visibilitychange 监听');
});
