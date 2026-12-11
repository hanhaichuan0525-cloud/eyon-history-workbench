import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_INPUT_ESCAPE,
  ESCAPE_BAR,
  applyEscape,
  escapeHeavy,
  escapeLight,
  looksAlreadyEscaped,
  planEscape,
  stripEscapeArtifacts,
  type InputEscapeSettings,
  type MaterialBlock,
} from '../src/runtime/inputEscape.ts';
import { WorkbenchSettingsSchema } from '../src/runtime/workbenchSettings.ts';
import type { TavernRuntime } from '../src/runtime/contracts.ts';
import { TavernGenerationAdapter } from '../src/runtime/tavernGeneration.ts';
import { collectTaggedEscapeBlocks } from '../src/runtime/escapeTargets.ts';

const settings = (patch: Partial<InputEscapeSettings> = {}): InputEscapeSettings => ({
  ...DEFAULT_INPUT_ESCAPE,
  ...patch,
  blocks: { ...DEFAULT_INPUT_ESCAPE.blocks, ...(patch.blocks ?? {}) },
});

test('轻度转义只在相邻汉字之间插入 ¦，标点、数字、英文与间隔号不变', () => {
  const encoded = escapeLight('复兴纪元401年 阿斯塔利亚·北港');
  assert.equal(encoded, `复${ESCAPE_BAR}兴${ESCAPE_BAR}纪${ESCAPE_BAR}元401年 阿${ESCAPE_BAR}斯${ESCAPE_BAR}塔${ESCAPE_BAR}利${ESCAPE_BAR}亚·北${ESCAPE_BAR}港`);
  assert.equal(stripEscapeArtifacts(encoded), '复兴纪元401年 阿斯塔利亚·北港');
});

test('重度转义把每个汉字换成数值字符引用，并可按原值还原', () => {
  const encoded = escapeHeavy('复兴纪元401年');
  assert.equal(encoded, '&#x590d;&#x5174;&#x7eaa;&#x5143;401&#x5e74;');
  assert.equal(stripEscapeArtifacts(encoded), '复兴纪元401年');
});

test('回包清洗幂等，非法码点保持原样', () => {
  assert.equal(stripEscapeArtifacts(stripEscapeArtifacts(`阿${ESCAPE_BAR}斯`)), '阿斯');
  assert.equal(stripEscapeArtifacts('&#x110000;'), '&#x110000;');
  assert.equal(stripEscapeArtifacts('普通正文'), '普通正文');
});

test('已编码的提示词不会被再次编码', () => {
  assert.ok(looksAlreadyEscaped(`阿${ESCAPE_BAR}斯`));
  assert.ok(looksAlreadyEscaped('&#x4e00;'));
  assert.ok(!looksAlreadyEscaped('复兴纪元401年'));
});

test('总开关关闭时首次不编码，但仍可被升级到轻度与重度', () => {
  const blocks: MaterialBlock[] = [
    { id: 'worldRules', text: '规则书正文' },
    { id: 'evidence', text: '史料正文' },
    { id: 'cards', text: '因果卡正文' },
  ];
  const prompt = '规则书正文\n史料正文\n因果卡正文';
  assert.equal(planEscape(settings({ enabled: false }), 0, blocks, prompt).mode, null);
  assert.equal(planEscape(settings({ enabled: false }), 1, blocks, prompt).mode, 'light');
  const heavy = planEscape(settings({ enabled: false }), 2, blocks, prompt);
  assert.equal(heavy.mode, 'heavy');
  assert.deepEqual(heavy.blockIds, ['worldRules', 'evidence']);
});

test('只替换 prompt 里真实出现的块，规则骨架保持明文', () => {
  const prompt = [
    '写作规则：只输出 JSON，字段名 history 与纪年 xx纪元401年 不变',
    '入选史料：真实世界书正文',
  ].join('\n');
  const blocks: MaterialBlock[] = [
    { id: 'evidence', text: '真实世界书正文' },
    { id: 'worldRules', text: '不存在的规则文本' },
  ];
  const plan = planEscape(settings({ enabled: true }), 0, blocks, prompt);
  const applied = applyEscape(prompt, blocks, plan);
  assert.ok(applied.applied);
  assert.match(applied.text, /写作规则：只输出 JSON/u);
  assert.match(applied.text, /xx纪元401年/u);
  assert.match(applied.text, /真¦实¦世¦界¦书¦正¦文/u);
  assert.equal(applied.blockIds.join(','), 'evidence');
  assert.match(applied.text, /Broken bars/u);
});

test('重度档对超过预算的块退回轻度，避免请求被撑爆', () => {
  const longText = '规'.repeat(5000);
  const blocks: MaterialBlock[] = [{ id: 'worldRules', text: longText }];
  const prompt = longText;
  const plan = planEscape(settings({ enabled: true, mode: 'heavy', heavyBudgetChars: 1000 }), 0, blocks, prompt);
  const applied = applyEscape(prompt, blocks, plan, { heavyBudgetChars: 1000 });
  assert.equal(applied.blocks[0]?.mode, 'light');
  assert.ok(!applied.text.includes('&#x'));
});

test('清空所有材料块后不产生编码计划', () => {
  const blocks: MaterialBlock[] = [{ id: 'evidence', text: '正文' }];
  const plan = planEscape(settings({ enabled: true, blocks: { worldRules: false, evidence: false, character: false, cards: false, environment: false, creative: false } }), 0, blocks, '正文');
  assert.equal(plan.mode, null);
  assert.equal(plan.skipped, 'no-blocks');
});

test('设置 schema：缺省关闭，旧备份缺少该字段时仍可解析', () => {
  const legacy = WorkbenchSettingsSchema.parse({});
  assert.equal(legacy.inputEscape, undefined);
  const parsed = WorkbenchSettingsSchema.parse({
    inputEscape: { enabled: true, mode: 'heavy', blocks: { cards: false } },
  });
  assert.equal(parsed.inputEscape?.enabled, true);
  assert.equal(parsed.inputEscape?.mode, 'heavy');
  assert.equal(parsed.inputEscape?.blocks.cards, false);
  // 未填写的块沿用默认值：原文引文默认开启。
  assert.equal(parsed.inputEscape?.blocks.worldRules, true);
  assert.equal(parsed.inputEscape?.blocks.evidence, true);
  assert.equal(parsed.inputEscape?.heavyBudgetChars, 20_000);
});

test('被内容策略拒收时按 明文 → 轻度 → 重度 升级重发，重度只编码规则与史料', async () => {
  const worldRules = '世界书规则书正文';
  const evidence = '入选史料正文';
  const cards = '因果卡原文引文';
  const basePrompt = `写作规则：只输出 JSON\n${worldRules}\n${evidence}\n${cards}`;
  const prompts: string[] = [];
  let blocked = 2;
  const runtime = {
    async generateRaw(request: { user_input: string }) {
      prompts.push(request.user_input);
      if (blocked > 0) {
        blocked -= 1;
        throw new Error('模型触发内容安全拦截（blockReason=PROHIBITED_CONTENT）');
      }
      return '{"title":"阿¦斯&#x7279;拉"}';
    },
  } as unknown as TavernRuntime;
  const adapter = new TavernGenerationAdapter(runtime, {
    async get() {
      return { apiurl: 'https://escape.example.invalid', key: 'fixture', model: 'fixture', source: 'openai', maxTokens: 1000, temperature: 0.5 };
    },
    getRetryLimit: () => 2,
    getProseTranslationEnabled: () => false,
    // 总开关关闭，但允许被拦后自动升级。
    getInputEscapeSettings: () => DEFAULT_INPUT_ESCAPE,
  }, () => 'fixture-id');
  const result = await adapter.generate('alchemy', basePrompt, {
    escapeBlocks: [
      { id: 'worldRules', text: worldRules },
      { id: 'evidence', text: evidence },
      { id: 'cards', text: cards },
    ],
  });
  // 回包里的转义残留被清掉。
  assert.deepEqual(JSON.parse(result), { title: '阿斯特拉' });
  assert.equal(prompts.length, 3);
  assert.doesNotMatch(prompts[0]!, /[\u00A6]/u, '首次保持明文');
  assert.ok(prompts[0]!.includes(cards));
  assert.match(prompts[1]!, /世¦界¦书¦规¦则¦书¦正¦文/u, '二级为轻度');
  assert.match(prompts[2]!, /&#x4e16;&#x754c;&#x4e66;/u, '三级为重度');
  // 重度档只编码规则与史料：因果卡引文保持明文，写作规则也保持明文。
  assert.ok(prompts[2]!.includes(cards));
  assert.match(prompts[2]!, /写作规则：只输出 JSON/u);
});

test('自动升级关闭时被拦即报错，不做转义重发', async () => {
  const prompts: string[] = [];
  const runtime = {
    async generateRaw(request: { user_input: string }) {
      prompts.push(request.user_input);
      throw new Error('blockReason=PROHIBITED_CONTENT');
    },
  } as unknown as TavernRuntime;
  const adapter = new TavernGenerationAdapter(runtime, {
    async get() {
      return { apiurl: 'https://escape.example.invalid', key: 'fixture', model: 'fixture', source: 'openai', maxTokens: 1000, temperature: 0.5 };
    },
    getRetryLimit: () => 2,
    getProseTranslationEnabled: () => false,
    getInputEscapeSettings: () => ({ ...DEFAULT_INPUT_ESCAPE, escalate: 'off' }),
  }, () => 'fixture-id');
  await assert.rejects(adapter.generate('alchemy', '正文', {
    escapeBlocks: [{ id: 'evidence', text: '正文' }],
  }));
  assert.equal(prompts.length, 1);
  assert.doesNotMatch(prompts[0]!, /[\u00A6]/u);
});


test('四个模块按只读数据标签收集材料块，写作规则不入块', () => {
  const body = '石板长廊的尽头挂着一盏旧铜灯，灯油掺了海盐。'.repeat(4);
  const genealogyPrompt = [
    '<GENEALOGY_TASK>只输出 JSON</GENEALOGY_TASK>',
    '<REFERENCE_DATA_READ_ONLY>',
    `{"playerDirective":"查查这个家族","sources":[{"content":"${body}"}]}`,
    '</REFERENCE_DATA_READ_ONLY>',
    '<GENEALOGY_CHARACTER_SOURCES_READ_ONLY>',
    body,
    '</GENEALOGY_CHARACTER_SOURCES_READ_ONLY>',
  ].join('\n');
  const genealogy = collectTaggedEscapeBlocks('genealogy', genealogyPrompt);
  assert.deepEqual(genealogy.map(block => block.id), ['evidence', 'character']);
  assert.ok(genealogy.every(block => !block.text.includes('只输出 JSON')));

  const ruinPrompt = [
    '<EVIDENCE_LEDGER_READ_ONLY>',
    `${body}其一`,
    '</EVIDENCE_LEDGER_READ_ONLY>',
    '<CHARACTER_CARDS_FULL>',
    `${body}其二`,
    '</CHARACTER_CARDS_FULL>',
    '<PLAYER_TASK_SPINE_READ_ONLY>',
    `${body}其三`,
    '</PLAYER_TASK_SPINE_READ_ONLY>',
  ].join('\n');
  const ruin = collectTaggedEscapeBlocks('ruin', ruinPrompt);
  assert.deepEqual(ruin.map(block => block.id), ['evidence', 'character', 'creative']);

  const biographyPrompt = [
    '<shared_context>',
    `${body}甲`,
    '</shared_context>',
    '<request_data>',
    `${body}乙`,
    '</request_data>',
    '<TASK_ANCHOR_ATTACHMENT>',
    `${body}丙`,
    '</TASK_ANCHOR_ATTACHMENT>',
  ].join('\n');
  assert.deepEqual(
    collectTaggedEscapeBlocks('biography', biographyPrompt).map(block => block.id),
    ['evidence', 'worldRules', 'character'],
  );

  const butterflyPrompt = [
    '<shared_context>',
    `${body}丁`,
    '</shared_context>',
    '<EYON_BUTTERFLY_REQUEST_JSON>',
    `${body}戊`,
    '</EYON_BUTTERFLY_REQUEST_JSON>',
  ].join('\n');
  assert.deepEqual(
    collectTaggedEscapeBlocks('butterfly', butterflyPrompt).map(block => block.id),
    ['evidence', 'worldRules'],
  );

  // 事相自己传块；未登记的模块不做自动收集。
  assert.deepEqual(collectTaggedEscapeBlocks('alchemy', genealogyPrompt), []);
});

test('谱系请求自动收集材料块并按阶梯升级', async () => {
  const body = '谱系史料正文石板长廊的尽头挂着一盏旧铜灯。'.repeat(8);
  const prompt = [
    '<GENEALOGY_TASK>只输出 JSON</GENEALOGY_TASK>',
    '<REFERENCE_DATA_READ_ONLY>',
    body,
    '</REFERENCE_DATA_READ_ONLY>',
  ].join('\n');
  const prompts: string[] = [];
  let blocked = 1;
  const runtime = {
    async generateRaw(request: { user_input: string }) {
      prompts.push(request.user_input);
      if (blocked > 0) {
        blocked -= 1;
        throw new Error('blockReason=PROHIBITED_CONTENT');
      }
      return '{"ok":true}';
    },
  } as unknown as TavernRuntime;
  const adapter = new TavernGenerationAdapter(runtime, {
    async get() {
      return { apiurl: 'https://escape.example.invalid', key: 'fixture', model: 'fixture', source: 'openai', maxTokens: 1000, temperature: 0.5 };
    },
    getRetryLimit: () => 2,
    getProseTranslationEnabled: () => false,
    getInputEscapeSettings: () => DEFAULT_INPUT_ESCAPE,
  }, () => 'fixture-id');
  await adapter.generate('genealogy', prompt);
  assert.equal(prompts.length, 2);
  assert.doesNotMatch(prompts[0]!, /[\u00A6]/u);
  assert.match(prompts[1]!, /谱¦系¦史¦料/u, '自动收集的块被轻度编码');
});

test('转义用尽时报错带出尝试记录，未登记模块则说明未参与', async () => {
  const body = '谱系史料正文石板长廊的尽头挂着一盏旧铜灯。'.repeat(8);
  const runtime = {
    async generateRaw() {
      throw new Error('模型触发内容安全拦截（blockReason=PROHIBITED_CONTENT）');
    },
  } as unknown as TavernRuntime;
  const blockedAdapter = new TavernGenerationAdapter(runtime, {
    async get() {
      return { apiurl: 'https://escape.example.invalid', key: 'fixture', model: 'fixture', source: 'openai', maxTokens: 1000, temperature: 0.5 };
    },
    getRetryLimit: () => 2,
    getProseTranslationEnabled: () => false,
    getInputEscapeSettings: () => DEFAULT_INPUT_ESCAPE,
  }, () => 'fixture-id');
  await assert.rejects(
    blockedAdapter.generate('genealogy', `<REFERENCE_DATA_READ_ONLY>\n${body}\n</REFERENCE_DATA_READ_ONLY>`),
    (error: Error) => {
      assert.match(error.message, /\[输入转义\]/u);
      assert.match(error.message, /已尝试输入转义 2 次/u);
      return true;
    },
  );

  const bareAdapter = new TavernGenerationAdapter(runtime, {
    async get() {
      return { apiurl: 'https://escape.example.invalid', key: 'fixture', model: 'fixture', source: 'openai', maxTokens: 1000, temperature: 0.5 };
    },
    getRetryLimit: () => 0,
    getProseTranslationEnabled: () => false,
    getInputEscapeSettings: () => DEFAULT_INPUT_ESCAPE,
  }, () => 'fixture-id');
  await assert.rejects(
    bareAdapter.generate('alchemy', '普通提示词'),
    (error: Error) => {
      assert.match(error.message, /没有可转义的材料块/u);
      return true;
    },
  );
});
