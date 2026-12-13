import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanToolCallJsonString, normalizeGenerationResponse } from '../src/runtime/tavernGeneration.ts';

const doc = { schema: 'eyon.genealogy.v2', nodes: [{ id: 'n1', name: '洛文' }] };

test('document 参数是对象时直接取正文，不产生双层转义', () => {
  const raw = JSON.stringify({ reasoning: '自检通过', document: doc });
  assert.deepEqual(JSON.parse(cleanToolCallJsonString(raw)), doc);
});

test('document 与冗余说明并存时仍以 document 为准', () => {
  const raw = JSON.stringify({ document: doc, reasoning: '多写的一句', think: 'x' });
  assert.deepEqual(JSON.parse(cleanToolCallJsonString(raw)), doc);
});

test('仅 reasoning 且是软拒答时原样交出，供上层识别', () => {
  const raw = JSON.stringify({ reasoning: '抱歉，我无法满足这个请求。' });
  assert.match(cleanToolCallJsonString(raw), /无法满足/u);
});

test('兼容旧路径：json_payload 字符串仍被解开并去掉围栏', () => {
  const raw = JSON.stringify({ json_payload: '```json\n{"ok":true}\n```' });
  assert.deepEqual(JSON.parse(cleanToolCallJsonString(raw)), { ok: true });
});

test('document 被网关转成字符串时同样能还原', () => {
  const raw = JSON.stringify({ document: JSON.stringify(doc) });
  assert.deepEqual(JSON.parse(cleanToolCallJsonString(raw)), doc);
});

test('半截工具 JSON 不被强行补全，留给截断判定', () => {
  const partial = '{"document":{"schema":"eyon.genealogy.v2","nodes":[';
  assert.equal(cleanToolCallJsonString(partial), partial);
});

test('档案布局：资料进 tool 消息，规则与要求留在末条 user', async () => {
  const { buildArchiveMessages, buildArchivePayload, appendTaskToArchiveMessages, stripMaterialFromPrompt, shouldUseArchiveLayout, ARCHIVE_TOOL_NAME } = await import('../src/runtime/toolTransport.ts');
  const material = '石板长廊的尽头挂着一盏旧铜灯，灯油掺了海盐。'.repeat(6);
  const rules = '写作规则：只输出 JSON，字段名 history 不变；年表坐标必须写 xx纪元xxx年；不得超过字数上限；不得复述资料。'.repeat(3);
  const prompt = `${rules}\n入选史料：${material}\n任务：写一段沿革。`;
  const blocks = [{ id: 'evidence' as const, text: material, label: '入选史料', entries: 2 }];
  assert.equal(shouldUseArchiveLayout(prompt, blocks), true);

  const task = stripMaterialFromPrompt(prompt, blocks);
  assert.ok(!task.includes('旧铜灯'), '资料已从任务文本摘除');
  assert.match(task, /read_context_archive · evidence 节（入选史料）/u, '摘除原位应保留指向只读档案的路标');
  assert.match(task, /只输出 JSON/u);
  assert.match(task, /任务：写一段沿革/u);

  const archive = buildArchivePayload(blocks);
  assert.deepEqual(JSON.parse(archive).sections[0].id, 'evidence');
  assert.ok(archive.includes('旧铜灯'));

  const messages = appendTaskToArchiveMessages(
    buildArchiveMessages({ system: '系统规则', task: '', archive }),
    task,
  );
  assert.deepEqual(messages.map(message => message.role), ['system', 'user', 'assistant', 'tool', 'user']);
  assert.equal(messages[2]!.content, '', 'assistant tool_calls 消息 content 应为空字符串而非 null');
  const call = messages[2]!.tool_calls![0]!;
  assert.equal(call.function.name, ARCHIVE_TOOL_NAME);
  assert.equal(messages[3]!.tool_call_id, call.id, 'tool 结果必须与调用配对');
  assert.equal(messages[3]!.name, ARCHIVE_TOOL_NAME, 'tool 结果必须携带函数名以兼容 Gemini/中转');
  assert.equal(messages[3]!.content, archive);
  assert.match(messages[4]!.content ?? '', /任务：写一段沿革/u);
});

test('资料摘不干净或没有块时退回普通布局', async () => {
  const { shouldUseArchiveLayout } = await import('../src/runtime/toolTransport.ts');
  assert.equal(shouldUseArchiveLayout('短', []), false);
  const long = '材料'.repeat(120);
  // 块文本不在提示词里 → 没有可搬的资料，不应切档案布局。
  assert.equal(shouldUseArchiveLayout(`规则${'说明'.repeat(120)}`, [{ id: 'evidence' as const, text: long }]), false);
  // 块文本在、但摘掉后剩余太少 → 也不切。
  assert.equal(shouldUseArchiveLayout(long, [{ id: 'evidence' as const, text: long }]), false);
});

test('档案给每节写明用法，character 节点名必须据此写 profile', async () => {
  const { buildArchivePayload, buildArchiveMessages } = await import('../src/runtime/toolTransport.ts');
  const payload = JSON.parse(buildArchivePayload([
    { id: 'character' as const, text: '她习惯把话说一半，笑起来先抿嘴角。', label: '中心人物原文', entries: 1 },
    { id: 'evidence' as const, text: '北港的石阶在复兴纪元401年重修。', label: '入选史料', entries: 2 },
  ]));
  const character = payload.sections.find((section: { id: string }) => section.id === 'character');
  assert.match(character.usage, /profile\.personality/u);
  assert.match(character.usage, /不得留空/u);
  assert.match(payload.note, /usage/u);

  const messages = buildArchiveMessages({ system: 'sys', task: '', archive: '{}' });
  assert.match(messages[4]!.content ?? '', /character 节/u);
  assert.match(messages[4]!.content ?? '', /不得留空/u);
});

test('各模块工具参数 Schema 均不含 additionalProperties 且与各模块真实契约对齐', async () => {
  const {
    buildWorkbenchJsonTool,
    resolveWorkbenchDocumentSchema,
    shixiangToolSchemaIdForForm,
  } = await import('../src/runtime/toolSchemas.ts');
  const schemaIds = [
    'eyon.genealogy.v2',
    'eyon.ruin.outlines.v1',
    'eyon.ruin.expansion.v1',
    'eyon.ruin-task.v1',
    'eyon.biography.plan.v1',
    'eyon.biography.passage.batch.v1',
    'eyon.biography.passage.v1',
    'eyon.butterfly.v1',
    'eyon.shixiang.v1',
    'eyon.shixiang.person.v1',
    'eyon.shixiang.item.v1',
    'eyon.shixiang.custom.v1',
    'eyon.shixiang.ritual.v1',
    'eyon.shixiang.faith.v1',
    'eyon.shixiang.organization.v1',
    'eyon.shixiang.creature.v1',
    'eyon.shixiang.place.v1',
  ];
  for (const id of schemaIds) {
    const docSchema = resolveWorkbenchDocumentSchema(id);
    assert.ok(docSchema, `应注册模块 Schema: ${id}`);
    const tool = buildWorkbenchJsonTool(docSchema);
    const serialized = JSON.stringify(tool);
    assert.equal(serialized.includes('additionalProperties'), false, `${id} 不得含 additionalProperties`);
  }
  const genealogy = resolveWorkbenchDocumentSchema('eyon.genealogy.v2') as Record<string, any>;
  assert.deepEqual(genealogy.properties.nodes.items.properties.profile.required, ['personality', 'lifeExperience']);

  const ruinExpansion = resolveWorkbenchDocumentSchema('eyon.ruin.expansion.v1') as Record<string, any>;
  assert.ok(ruinExpansion.required.includes('candidate'));
  assert.ok(ruinExpansion.properties.candidate.required.includes('historyProse'));

  const bioPlan = resolveWorkbenchDocumentSchema('eyon.biography.plan.v1') as Record<string, any>;
  assert.ok(bioPlan.required.includes('originTitle'));
  assert.ok(bioPlan.required.includes('statusTitle'));
  assert.ok(bioPlan.required.includes('summary'));

  const bioPassage = resolveWorkbenchDocumentSchema('eyon.biography.passage.v1') as Record<string, any>;
  for (const key of ['kind', 'eventId', 'eventUsage', 'elementChecklist', 'people', 'sourceRefs']) {
    assert.ok(bioPassage.required.includes(key), `传记单块 Schema 必须要求 ${key}`);
  }

  const butterfly = resolveWorkbenchDocumentSchema('eyon.butterfly.v1') as Record<string, any>;
  for (const key of ['causalStages', 'sourceIds', 'inferences', 'warnings', 'qualityChecks']) {
    assert.ok(butterfly.required.includes(key), `蝴蝶效应 Schema 必须要求 ${key}`);
  }
  assert.ok(butterfly.properties.effect.required.includes('roll'));
  assert.ok(butterfly.properties.effect.required.includes('scope'));

  const shixiangForms: Array<[string, string, string[]]> = [
    ['人物', 'eyon.shixiang.person.v1', ['identity', 'encounter']],
    ['物品', 'eyon.shixiang.item.v1', ['formFactor', 'use']],
    ['民俗', 'eyon.shixiang.custom.v1', ['practice', 'participants', 'occasion', 'placeScope']],
    ['仪式', 'eyon.shixiang.ritual.v1', ['purpose', 'steps', 'result']],
    ['信仰', 'eyon.shixiang.faith.v1', ['centralBelief']],
    ['组织', 'eyon.shixiang.organization.v1', ['scale', 'purpose', 'structure']],
    ['生物', 'eyon.shixiang.creature.v1', ['recognition']],
    ['地点', 'eyon.shixiang.place.v1', ['geography', 'definingFeature']],
  ];
  for (const [form, expectedId, requiredDossierKeys] of shixiangForms) {
    assert.equal(shixiangToolSchemaIdForForm(form), expectedId);
    const schema = resolveWorkbenchDocumentSchema(expectedId) as Record<string, any>;
    assert.equal('schema' in schema.properties, false, `${expectedId} 不含 schema 字段`);
    assert.deepEqual(schema.properties.dossier.required, requiredDossierKeys, `${form} dossier 必填键必须对齐`);
  }
});

test('日文原稿在进入翻译前自动拆壳并回填扁平化的谱系 profile 字段', async () => {
  const { preNormalizeDraftForTranslation } = await import('../src/runtime/toolSchemas.ts');
  const wrapped = JSON.stringify({
    result: {
      schema: 'eyon.genealogy.v2',
      nodes: [
        {
          id: 'p1',
          name: 'ハーヴェイ',
          personality: '無口だが義理堅い。',
          lifeExperience: '北港の造船所で育った。',
        },
      ],
    },
  });
  const normalized = JSON.parse(preNormalizeDraftForTranslation(wrapped, 'eyon.genealogy.v2'));
  assert.equal(normalized.schema, 'eyon.genealogy.v2');
  assert.deepEqual(normalized.nodes[0].profile, {
    personality: '無口だが義理堅い。',
    lifeExperience: '北港の造船所で育った。',
  });
});

test('cleanToolCallJsonString 兼容 result/output 业务外壳、忽略空 document 并合并半壳兄弟字段', async () => {
  const { cleanToolCallJsonString } = await import('../src/runtime/tavernGeneration.ts');
  assert.deepEqual(
    JSON.parse(cleanToolCallJsonString(JSON.stringify({ result: { schema: 'eyon.genealogy.v2', nodes: [] } }))),
    { schema: 'eyon.genealogy.v2', nodes: [] },
  );
  assert.deepEqual(
    JSON.parse(cleanToolCallJsonString(JSON.stringify({ document: {}, schema: 'eyon.genealogy.v2', nodes: [] }))),
    { document: {}, schema: 'eyon.genealogy.v2', nodes: [] },
  );
  // 半壳：document 含部分字段、业务字段散落在兄弟层 → 合并保留而非丢弃。
  assert.deepEqual(
    JSON.parse(cleanToolCallJsonString(JSON.stringify({
      document: { schema: 'eyon.genealogy.v2', focusName: '哈维' },
      nodes: [{ id: 'p1', name: '哈维' }],
      status: 'ok',
    }))),
    {
      schema: 'eyon.genealogy.v2',
      focusName: '哈维',
      nodes: [{ id: 'p1', name: '哈维' }],
    },
  );
});

test('normalizeToolCallFinishReasons 将 tool_calls / tool_use 归一为 stop 且保留 length/content_filter', async () => {
  const { normalizeToolCallFinishReasons } = await import('../src/runtime/tavernRuntimeAdapter.ts');
  const openai = normalizeToolCallFinishReasons({
    choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [] } }],
  });
  assert.equal(openai.choices[0]!.finish_reason, 'stop');

  const streamed = normalizeToolCallFinishReasons([
    { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
    { type: 'message_delta', delta: { stop_reason: 'tool_use' } },
  ]);
  assert.equal((streamed[0] as { choices: Array<{ finish_reason: string }> }).choices[0]!.finish_reason, 'stop');
  assert.equal((streamed[1] as { delta: { stop_reason: string } }).delta.stop_reason, 'stop');

  const truncated = normalizeToolCallFinishReasons({
    choices: [{ finish_reason: 'length' }],
  });
  assert.equal(truncated.choices[0]!.finish_reason, 'length');
});

test('事相 Schema 具备独立描述、规范品质枚举并支持带辅助兄弟键的译前拆壳', async () => {
  const {
    resolveWorkbenchDocumentSchema,
    preNormalizeDraftForTranslation,
  } = await import('../src/runtime/toolSchemas.ts');
  const shixiangIds = [
    'eyon.shixiang.v1',
    'eyon.shixiang.history-revision.v1',
    'eyon.shixiang.person.v1',
    'eyon.shixiang.item.v1',
    'eyon.shixiang.custom.v1',
    'eyon.shixiang.ritual.v1',
    'eyon.shixiang.faith.v1',
    'eyon.shixiang.organization.v1',
    'eyon.shixiang.creature.v1',
    'eyon.shixiang.place.v1',
  ];
  const descriptions = new Set<string>();
  for (const id of shixiangIds) {
    const schema = resolveWorkbenchDocumentSchema(id) as Record<string, any>;
    assert.ok(schema, `应存在 ${id}`);
    assert.equal(JSON.stringify(schema).includes('additionalProperties'), false);
    assert.equal(typeof schema.description, 'string');
    descriptions.add(schema.description);
  }
  assert.equal(descriptions.size, shixiangIds.length, '各事相 Schema 描述须唯一以避免共享降级缓存');

  const personSchema = resolveWorkbenchDocumentSchema('eyon.shixiang.person.v1') as Record<string, any>;
  assert.deepEqual(
    personSchema.properties.dossier.properties.gear.items.properties.quality.enum,
    ['common', 'fine', 'rare', 'epic', 'legend', 'myth', 'unique'],
  );

  const wrappedWithReasoning = JSON.stringify({
    reasoning: '先核对年代与层级',
    document: { title: '旧灯守夜人', annals: [], dossier: { identity: '守灯人' } },
  });
  const unwrapped = JSON.parse(preNormalizeDraftForTranslation(wrappedWithReasoning, 'eyon.shixiang.person.v1'));
  assert.equal(unwrapped.title, '旧灯守夜人');
  assert.equal('reasoning' in unwrapped, false);

  const nestedWrapped = JSON.stringify({
    explanation: '双层包装',
    result: { document: { title: '雾港铜钟', annals: [], dossier: { identity: '旧钟' } } },
  });
  const nestedUnwrapped = JSON.parse(preNormalizeDraftForTranslation(nestedWrapped, 'eyon.shixiang.item.v1'));
  assert.equal(nestedUnwrapped.title, '雾港铜钟');

  const revisionWrapped = JSON.stringify({
    thought: '精简说明',
    result: { history: '她在雾港守灯四十年。' },
  });
  const revisionUnwrapped = JSON.parse(preNormalizeDraftForTranslation(revisionWrapped, 'eyon.shixiang.history-revision.v1'));
  assert.deepEqual(revisionUnwrapped, { history: '她在雾港守灯四十年。' });
});

test('cleanToolCallJsonString 处理空 document 配 json_payload、重复/空兄弟包装键、双层外壳与纯空壳', () => {
  const eraDoc = { era: '神明纪元', reason: '据初生史料', sourceRefs: ['ERA1'] };
  assert.deepEqual(
    JSON.parse(cleanToolCallJsonString(JSON.stringify({ document: {}, json_payload: JSON.stringify(eraDoc) }))),
    eraDoc,
  );
  assert.deepEqual(
    JSON.parse(cleanToolCallJsonString(JSON.stringify({
      document: '',
      json_payload: `\`\`\`json\n${JSON.stringify(eraDoc)}\n\`\`\``,
    }))),
    eraDoc,
  );
  assert.deepEqual(
    JSON.parse(cleanToolCallJsonString(JSON.stringify({ document: eraDoc, json_payload: '' }))),
    eraDoc,
  );
  assert.deepEqual(
    JSON.parse(cleanToolCallJsonString(JSON.stringify({ document: eraDoc, json_payload: JSON.stringify(eraDoc) }))),
    eraDoc,
  );
  assert.deepEqual(
    JSON.parse(cleanToolCallJsonString(JSON.stringify({ document: { document: eraDoc } }))),
    eraDoc,
  );
  assert.equal(cleanToolCallJsonString(JSON.stringify({ document: {} })), '');
  assert.equal(cleanToolCallJsonString(JSON.stringify({ document: null })), '');
  assert.equal(cleanToolCallJsonString(JSON.stringify({ document: {}, json_payload: '' })), '');
  assert.match(
    cleanToolCallJsonString(JSON.stringify({ reasoning: '抱歉，我无法满足这个请求。', document: {} })),
    /无法满足/u,
  );
});

test('inspectEmptyToolPayload 识别多包装键空壳与嵌套纯旁注工具参数，不误判非空 json_payload', async () => {
  const { inspectEmptyToolPayload } = await import('../src/runtime/tavernRuntimeAdapter.ts');
  const wrapToolArgs = (args: unknown) => JSON.stringify({
    choices: [{
      finish_reason: 'tool_calls',
      message: {
        tool_calls: [{
          function: {
            name: 'submit_workbench_json',
            arguments: JSON.stringify(args),
          },
        }],
      },
    }],
  });
  assert.equal(inspectEmptyToolPayload(wrapToolArgs({ document: {}, json_payload: '' }), 'application/json').empty, true);
  assert.equal(inspectEmptyToolPayload(wrapToolArgs({ document: {}, json_payload: '{}' }), 'application/json').empty, true);
  assert.equal(inspectEmptyToolPayload(wrapToolArgs({ document: { reasoning: '仅旁注' } }), 'application/json').empty, true);
  assert.equal(inspectEmptyToolPayload(wrapToolArgs({ document: { document: {} } }), 'application/json').empty, true);
  assert.equal(
    inspectEmptyToolPayload(
      wrapToolArgs({ document: {}, json_payload: JSON.stringify({ era: '神明纪元', reason: '据载', sourceRefs: ['ERA1'] }) }),
      'application/json',
    ).empty,
    false,
  );
});

test('normalizeGenerationResponse 兼容深层 Gemini functionCall 帧、对象增量参数、空首槽回退、Claude 多工具分桶与 plainText', () => {
  const geminiFrames = [
    {
      candidates: [
        {
          content: {
            parts: [
              {
                functionCall: {
                  name: 'submit_workbench_json',
                  args: { document: { verdict: 'PASS' } },
                },
              },
            ],
          },
        },
      ],
    },
  ];
  assert.deepEqual(JSON.parse(normalizeGenerationResponse(geminiFrames)), { verdict: 'PASS' });

  const openAiMultiSlot = [
    {
      choices: [{
        delta: {
          tool_calls: [
            { index: 0, function: { name: 'submit_workbench_json', arguments: '{"document":{}}' } },
            { index: 1, function: { name: 'submit_workbench_json', arguments: {} } },
            { index: 1, function: { arguments: { document: { verdict: 'BLOCK' } } } },
          ],
        },
      }],
    },
  ];
  assert.deepEqual(JSON.parse(normalizeGenerationResponse(openAiMultiSlot)), { verdict: 'BLOCK' });

  const openAiLegacyFnObject = [
    {
      choices: [{
        delta: {
          function_call: {
            name: 'submit_workbench_json',
            arguments: { document: { profiles: [{ name: '洛文', personality: '沉静', lifeExperience: '守灯十年' }] } },
          },
        },
      }],
    },
  ];
  assert.equal(JSON.parse(normalizeGenerationResponse(openAiLegacyFnObject)).profiles[0].name, '洛文');

  const claudeMultiBlocks = [
    { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', name: 'read_workbench_archive', input: {} } },
    { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"section":"a"}' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', name: 'submit_workbench_json', input: {} } },
    { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"document":{}}' } },
    { type: 'content_block_stop', index: 1 },
    { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', name: 'submit_workbench_json', input: {} } },
    { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{"document":{"verdict":' } },
    { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '"PASS"}}' } },
    { type: 'content_block_stop', index: 2 },
  ];
  assert.deepEqual(JSON.parse(normalizeGenerationResponse(claudeMultiBlocks)), { verdict: 'PASS' });

  assert.equal(
    normalizeGenerationResponse('[1] 事件A早于事件B，未见冲突。', undefined, true),
    '[1] 事件A早于事件B，未见冲突。',
  );
});
