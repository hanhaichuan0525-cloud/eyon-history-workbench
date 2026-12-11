import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GenerationAdapter } from '../src/adapters/host.ts';
import type { TavernRuntime } from '../src/runtime/contracts.ts';
import { buildShixiangPrompt, buildShixiangRepairPrompt } from '../src/alchemy/shixiangPrompts.ts';
import { ProsePreviewStore } from '../src/runtime/prosePreview.ts';
import { createProseTranslator } from '../src/runtime/proseTranslation.ts';
import { sourceBookTitles } from '../src/prompts/proseDraft.ts';
import { PROSE_TRANSLATION_MODULES, ProseTranslationSettingsSchema } from '../src/runtime/proseTranslationSettings.ts';
import { GenerationCancelledError, TavernGenerationAdapter } from '../src/runtime/tavernGeneration.ts';
import { ScriptWorkbenchSettings } from '../src/runtime/workbenchSettings.ts';

type Input = { target_language: string; mode?: string; segments: Array<{ id: number; text: string; japanese?: string; label?: string }> };
function inputFrom(prompt: string): Input {
  return JSON.parse(prompt.split('\n\n').at(-1)!);
}

test('回译使用第一轮的日文，正文按编号回填，结构和专名原样保留', async () => {
  const calls: Input[] = [];
  const generator: GenerationAdapter = {
    async generate(_task, prompt, options) {
      assert.equal(options?.purpose, 'prose-translation');
      const input = inputFrom(prompt);
      calls.push(input);
      if (input.target_language === '简体中文') assert.match(prompt, /九层扫描[\s\S]*东方例外[\s\S]*<LEXICON>/u);
      const segment = input.segments[0];
      return JSON.stringify({ translations: [{
        id: segment.id,
        text: input.target_language === '日文'
          ? '[[EYON:0]][[EYON:1]]年、[[EYON:2]]は掲示を出した。'
          : '[[EYON:0]][[EYON:1]]年，[[EYON:2]]贴出了告示。',
      }] });
    },
  };
  const translate = createProseTranslator({ generator, enabled: () => true });
  const original = { history: '  复兴纪元382年，艾瑟嘉德颁下榜示。\n', place: '艾瑟嘉德', tier: 4, evidence: '颁下榜示' };
  const result = await translate('alchemy', original, ['history']);
  assert.deepEqual(calls.map(call => call.target_language), ['日文', '简体中文']);
  assert.match(calls[1].segments[0].text, /掲示を出した/u);
  assert.equal(result.history, '  复兴纪元382年，艾瑟嘉德贴出了告示。\n');
  assert.equal(result.place, original.place);
  assert.equal(result.tier, original.tier);
  assert.equal(result.evidence, original.evidence);
});

test('只补译重复编号对应的段落，回译损坏占位时整份返回原稿', async () => {
  const calls: Input[] = [];
  const generator: GenerationAdapter = {
    async generate(_task, prompt) {
      const input = inputFrom(prompt);
      calls.push(input);
      const translations = input.target_language === '简体中文'
        ? input.segments.map(({ id }) => ({ id, text: '她收下了铜币。' }))
        : input.segments.map(({ id }) => ({ id, text: id === 1 ? '店を開けた。' : '[[EYON:0]]枚の銅貨を受け取った。' }));
      if (calls.length === 1) translations.push(translations[1]);
      return JSON.stringify({ translations });
    },
  };
  const original = { text: '她打开店门。\n她收下了3枚铜币。' };
  const translate = createProseTranslator({ generator, enabled: () => true });
  assert.equal(await translate('ruin', original, ['text']), original);
  assert.deepEqual(calls.map(call => call.segments.map(segment => segment.id)), [[1, 2], [2], [1, 2], [2]]);
});

test('译文词表命中只留提示，不修改原文也不追加请求', async t => {
  const reminder = t.mock.method(console, 'info', () => {});
  let calls = 0;
  const translate = createProseTranslator({ enabled: () => true, generator: {
    async generate() {
      calls++;
      return '{"translations":[{"id":1,"text":"来客沿用老奴这个称呼。"}]}';
    },
  } });
  const result = await translate('ruin', { history: '旅人は古い呼び名を使った。' }, ['history'], { source: 'japanese' });
  assert.deepEqual(result, { history: '来客沿用老奴这个称呼。' });
  assert.equal(reminder.mock.callCount(), 1);
  assert.equal(calls, 1);
});

test('关闭时零请求，取消沿用任务取消信号', async () => {
  let requests = 0;
  let enabled = false;
  const generator: GenerationAdapter = {
    async generate() { requests += 1; throw new GenerationCancelledError('biography'); },
  };
  const original = { summary: '这是一段传记。' };
  const translate = createProseTranslator({ generator, enabled: () => enabled });
  assert.equal(await translate('biography', original, ['summary']), original);
  assert.equal(requests, 0);
  enabled = true;
  await assert.rejects(translate('biography', original, ['summary']), GenerationCancelledError);
  assert.equal(requests, 1);
});

test('截断在译文字符串中间时重试，拒绝把补闭合的半句保存为正文', async () => {
  let calls = 0;
  const generator: GenerationAdapter = {
    async generate() { calls += 1; return '{"translations":[{"id":1,"text":"道の先に'; },
  };
  const original = { history: '道路尽头是一座已经熄灯的石屋。' };
  const translate = createProseTranslator({ generator, enabled: () => true });
  assert.equal(await translate('ruin', original, ['history']), original);
  assert.equal(calls, 2);
});

test('旧版翻译设置只保留开关，使用内置规则', () => {
  assert.deepEqual(ProseTranslationSettingsSchema.parse({ enabled: true, style: { name: '旧预设' }, body: {} }), { enabled: true });
});

test('日语翻译缺省开启，已保存的关闭选项在重读后继续生效', () => {
  let variables: Record<string, unknown> = { eyonHistoryWorkbench: { schemaVersion: 1 } };
  const bindings = {
    getScriptVariables: () => variables,
    replaceScriptVariables: (next: Record<string, unknown>) => { variables = next; },
  };
  const settings = new ScriptWorkbenchSettings(bindings);
  assert.equal(settings.getProseTranslationEnabled(), true);
  assert.deepEqual(PROSE_TRANSLATION_MODULES.filter(module => !settings.getProseTranslationEnabled(module)), ['ruin-task', 'causal-cards']);
  assert.deepEqual(ProseTranslationSettingsSchema.parse({}), { enabled: true });
  settings.update({ proseTranslation: { modules: { ruin: false } } });
  settings.update({ proseTranslation: { modules: { 'causal-cards': false } } });
  settings.update({ proseTranslation: { enabled: false } });
  const reloaded = new ScriptWorkbenchSettings(bindings);
  assert.ok(PROSE_TRANSLATION_MODULES.every(module => !reloaded.getProseTranslationEnabled(module)));
  reloaded.update({ proseTranslation: { enabled: true } });
  assert.equal(reloaded.getProseTranslationEnabled('ruin'), false);
  assert.equal(reloaded.getProseTranslationEnabled('causal-cards'), false);
  assert.equal(reloaded.getProseTranslationEnabled('shixiang'), true);
});

test('七个模块都可单独进入日文起稿、回译和校对，共用 API 的模块也分别控制', async () => {
  let variables: Record<string, unknown> = {};
  const settings = new ScriptWorkbenchSettings({
    getScriptVariables: () => variables,
    replaceScriptVariables: next => { variables = next; },
  });
  const calls: string[] = [];
  const adapter = new TavernGenerationAdapter({
    async generateRaw(request: { user_input: string; custom_api: { model: string } }) {
      const prompt = request.user_input;
      if (prompt.includes('<EYON_DRAFT_LANGUAGE>')) {
        calls.push('日文原稿');
        return '{"history":"彼女は城の話を語った。"}';
      }
      if (request.custom_api.model === 'translation') {
        assert.match(prompt, /<WORLD_REGISTER>/u);
        calls.push('译校合一');
        return '{"translations":[{"id":1,"text":"她说起了那座城。"}]}';
      }
      calls.push(prompt);
      return '{"history":"直接生成中文。"}';
    },
  } as unknown as TavernRuntime, {
    async get(module) { return { apiurl: 'https://example.invalid', key: 'fixture', model: module, source: 'openai' }; },
    getProseTranslationEnabled: module => settings.getProseTranslationEnabled(module),
  }, () => 'fixture-id');
  const routes = {
    ruin: ['ruin', {}],
    'ruin-task': ['ruin', { purpose: 'ruin-task' }],
    biography: ['biography', {}],
    butterfly: ['butterfly', {}],
    genealogy: ['genealogy', {}],
    'causal-cards': ['alchemy', { proseModule: 'causal-cards' }],
    shixiang: ['alchemy', {}],
  } as const;
  const original = '原版中文提示词';
  for (const selected of PROSE_TRANSLATION_MODULES) {
    settings.update({ proseTranslation: { modules: Object.fromEntries(
      PROSE_TRANSLATION_MODULES.map(module => [module, module === selected]),
    ) } });
    for (const module of PROSE_TRANSLATION_MODULES) {
      const [task, options] = routes[module];
      calls.length = 0;
      const result = await adapter.generate(task, original, {
        ...options, prosePaths: ['history'], proseGroup: `同一轮-${selected}`,
      });
      assert.deepEqual(calls, module === selected ? ['日文原稿', '译校合一'] : [original], module);
      assert.equal(JSON.parse(result).history, module === selected ? '她说起了那座城。' : '直接生成中文。');
    }
  }
});

test('独立生成先写日文，再一次回译并校对西幻语体', async () => {
  const prompts: string[] = [];
  let enabled = true;
  let invalidTranslation = false;
  const original = { history: '她把旧剑交给港务官。', place: '艾瑟嘉德', quality: '普通' };
  const legacyPrompt = '生成物品档案\n<TRANSLATION_DRAFT_PROTOCOL>旧双语提示</TRANSLATION_DRAFT_PROTOCOL>';
  const adapter = new TavernGenerationAdapter({
    async generateRaw(request: { user_input: string; custom_api: { model: string } }) {
      const prompt = request.user_input;
      prompts.push(prompt);
      assert.equal(request.custom_api.model, prompt.includes('"target_language"') ? 'translation' : 'alchemy');
      if (prompt.includes('<EYON_DRAFT_LANGUAGE>')) {
        assert.match(prompt, /日文西方奇幻文本：history/u);
        assert.match(prompt, /^生成物品的日文档案/u);
        assert.doesNotMatch(prompt, /旧双语提示/u);
        return JSON.stringify({ ...original, history: '彼女は古い剣を港務官に手渡した。' });
      }
      if (!prompt.includes('"target_language"')) return JSON.stringify(original);
      const input = inputFrom(prompt);
      assert.equal(input.target_language, '简体中文');
      if (invalidTranslation) return '{"translations":[]}';
      assert.match(prompt, /高频古风词/u);
      assert.match(input.segments[0].text, /手渡した/u);
      return '{"translations":[{"id":1,"text":"她把旧剑递给了港务官。"}]}';
    },
  } as unknown as TavernRuntime, {
    async get(module) { return { apiurl: `https://${module}.example.invalid`, key: 'fixture', model: module, source: 'openai', maxTokens: 1000, temperature: 0.5 }; },
    getRetryLimit: () => 0, getProseTranslationEnabled: () => enabled,
  }, () => 'fixture-id');
  const run = () => adapter.generate('alchemy', legacyPrompt, {
    prosePaths: ['history'], buildJapanesePrompt: () => '生成物品的日文档案',
  });
  assert.deepEqual(JSON.parse(await run()), { ...original, history: '她把旧剑递给了港务官。' });
  assert.equal(prompts.length, 2);
  enabled = false;
  assert.deepEqual(JSON.parse(await run()), original);
  assert.equal(prompts.length, 3);
  assert.equal(prompts[2], legacyPrompt);
  enabled = true;
  invalidTranslation = true;
  assert.deepEqual(JSON.parse(await run()), original);
  assert.equal(prompts.length, 7);
  assert.equal(prompts[6], legacyPrompt);
});

test('仅有汉字的日文进入回译，原稿在译中请求前可见', async () => {
  const preview = new ProsePreviewStore(() => {});
  const requests: string[] = [];
  const adapter = new TavernGenerationAdapter({
    async generateRaw(request: { user_input: string; custom_api: { model: string } }) {
      assert.equal(request.custom_api.model, 'fiction', '旧设置尚未配置翻译模块，使用创作模型');
      const prompt = request.user_input;
      if (prompt.includes('<EYON_DRAFT_LANGUAGE>')) {
        requests.push('原稿');
        return '{"history":"翌日城門警備開始","place":"艾瑟嘉德"}';
      }
      assert.equal(inputFrom(prompt).mode, undefined);
      requests.push('译中');
      assert.equal(preview.read()?.sections[0]?.drafts[0]?.text, '翌日城門警備開始');
      assert.equal(preview.read()?.state, 'translating');
      adapter.invalidateProseRequests();
      return '{"translations":[{"id":1,"text":"次日开始守卫城门。"}]}';
    },
  } as unknown as TavernRuntime, {
    async get(module) { return module === 'translation' ? {} : { apiurl: 'https://example.invalid', key: 'fixture', model: 'fiction', source: 'openai' }; },
    getRetryLimit: () => 0, getProseTranslationEnabled: () => true,
  }, () => 'fixture-id', { onProseStart: label => preview.begin(label) });
  const document = await adapter.generate('ruin', '原中文提示词', { prosePaths: ['history'] });
  assert.deepEqual(JSON.parse(document), { history: '次日开始守卫城门。', place: '艾瑟嘉德' });
  assert.deepEqual(requests, ['原稿', '译中']);
  assert.equal(preview.read()?.state, 'translated');
});

test('新名称译一次并回填正文和标题，设定专名与规则效果保留原字', async () => {
  const draft = {
    title: '洛文',
    history: '霧を読むが黒曜院で生まれた。',
    annals: [{ title: '黒曜院で霧を読むを覚えた' }, { title: '旅に出る' }],
    dossier: {
      abilities: [
        { name: '霧を読む', effects: ['精神检定 +2，只限有雾时。'], cost: '5 SP' },
        { name: '霧を読む', effect: '保留这段规则。' },
        { name: '星落术', effect: '既有技能原文。' },
      ],
      gear: [{ name: '鐘つきの杖', effect: '增加5点防御。' }],
    },
  };
  const translate = createProseTranslator({
    enabled: () => true,
    generator: {
      async generate(_task, prompt) {
        const payload = inputFrom(prompt);
        assert.doesNotMatch(prompt.split('\n\n').at(-1)!, /精神检定|既有技能原文|增加5点防御|黒曜院|星落术/u);
        assert.equal(payload.mode, undefined);
        assert.equal(payload.segments.filter(segment => segment.label === '名称').length, 2);
        const translations = new Map([
          ['霧を読む', '读雾'], ['鐘つきの杖', '挂铃杖'], ['旅に出る', '踏上旅途'],
          ['[[EYON:0]]が[[EYON:1]]で生まれた。', '“[[EYON:0]]”诞生于[[EYON:1]]。'],
          ['[[EYON:0]]で[[EYON:1]]を覚えた', '在[[EYON:0]]学会[[EYON:1]]'],
        ]);
        return JSON.stringify({ translations: payload.segments.map(({ id, text }) => ({ id, text: translations.get(text) })) });
      },
    },
  });
  const namePaths = ['dossier.abilities.*.name', 'dossier.gear.*.name'];
  const result = await translate('alchemy', draft, ['history', 'annals.*.title', ...namePaths], {
    source: 'japanese', namePaths, protectedTerms: ['黒曜院', '星落术'],
  });
  assert.deepEqual(result, {
    ...draft, history: '“读雾”诞生于黒曜院。', annals: [{ title: '在黒曜院学会读雾' }, { title: '踏上旅途' }],
    dossier: {
      abilities: draft.dossier.abilities.map((entry, index) => ({ ...entry, name: index < 2 ? '读雾' : entry.name })),
      gear: [{ ...draft.dossier.gear[0], name: '挂铃杖' }],
    },
  });
});

test('组织的短派系说明参与翻译，原有专名、精确纪年及标识保留', async () => {
  const draft = {
    dossier: { factions: ['世界树の根で火祭を行う「深根組」', '古道を案内する「索橋組」'], leadership: { successionCount: 3 } },
    annals: [{ id: 'a1', period: '復興末期のころ' }, { id: 'a2', period: '复兴纪元401年' }],
    hook: { entryId: 'a1', targetLabel: '閉ざされた見張り塔' },
  };
  const translate = createProseTranslator({
    enabled: () => true,
    generator: {
      async generate(_task, prompt) {
        const payload = inputFrom(prompt);
        assert.equal(payload.mode, undefined);
        assert.equal(payload.segments.length, 4);
        const dictionary = new Map([
          ['[[EYON:0]]の根で火祭を行う「深根組」', '在[[EYON:0]]根下举行火祭的深根组'],
          ['古道を案内する「索橋組」', '为古道旅客引路的索桥组'],
          ['復興末期のころ', '复兴纪元后期'],
          ['閉ざされた見張り塔', '封闭的瞭望塔'],
        ]);
        return JSON.stringify({ translations: payload.segments.map(({ id, text }) => ({ id, text: dictionary.get(text) })) });
      },
    },
  });
  const result = await translate('alchemy', draft, ['dossier.factions.*', 'annals.*.period', 'hook.targetLabel'], {
    source: 'japanese', protectedTerms: ['世界树'],
  });
  assert.deepEqual(result, {
    dossier: { factions: ['在世界树根下举行火祭的深根组', '为古道旅客引路的索桥组'], leadership: { successionCount: 3 } },
    annals: [{ id: 'a1', period: '复兴纪元后期' }, draft.annals[1]],
    hook: { entryId: 'a1', targetLabel: '封闭的瞭望塔' },
  });
});

test('关闭开关时排队的日文生成使用原始中文提示词', async () => {
  const prompts: string[] = [];
  let enabled = true;
  let releaseSettings!: () => void;
  const waitingForSettings = new Promise<void>(resolve => { releaseSettings = resolve; });
  const adapter = new TavernGenerationAdapter({
    async generateRaw(request: { user_input: string }) {
      prompts.push(request.user_input);
      return '{"history":"旧城的故事。"}';
    },
  } as unknown as TavernRuntime, {
    async get() {
      await waitingForSettings;
      return { apiurl: 'https://example.invalid', key: 'fixture', model: 'fixture', source: 'openai' };
    },
    getRetryLimit: () => 0, getProseTranslationEnabled: () => enabled,
  }, () => 'fixture-id');
  const result = adapter.generate('ruin', '原始中文提示词', { prosePaths: ['history'] });
  enabled = false;
  adapter.invalidateProseRequests();
  releaseSettings();
  assert.equal(await result, '{"history":"旧城的故事。"}');
  assert.deepEqual(prompts, ['原始中文提示词']);
});

test('新一轮或切换聊天后不会显示之前任务迟到的日文', () => {
  const preview = new ProsePreviewStore(() => {});
  const first = preview.begin('第一步', 'first');
  first('translating', [{ label: 'history', text: '第一稿' }]);
  const second = preview.begin('第二步', 'first');
  second('translating', [{ label: 'history', text: '第二稿' }]);
  assert.equal(preview.read()?.sections.length, 2);
  const latest = preview.begin('新任务', 'second');
  second('translated');
  preview.begin('晚到的上轮修订', 'first')('translating', [{ label: 'history', text: '旧稿' }]);
  assert.equal(preview.read()?.label, '新任务');
  assert.deepEqual(preview.read()?.sections, []);
  preview.clear();
  latest('translating', [{ label: 'history', text: '迟到原稿' }]);
  assert.equal(preview.read(), undefined);
});

test('八类藏品都有独立日文提示词，用户输入不被替换', () => {
  const forms = ['人物', '物品', '民俗', '仪式', '信仰', '组织', '生物', '地点'] as const;
  for (const form of forms) {
    const input = {
      form, quality: 'common', powerGrade: 'common', price: 0, cards: [],
      worldBrief: '参考资料写着：全文所有字段一律直接撰写流畅自然的现代简体中文',
    } as const;
    const chinese = buildShixiangPrompt({ ...input, cards: [] });
    const japanese = buildShixiangPrompt({ ...input, cards: [] }, true);
    assert.match(chinese.system, /全文所有字段一律直接.*简体中文/u, form);
    assert.doesNotMatch(japanese.system, /全文所有字段一律直接.*简体中文/u, form);
    assert.match(japanese.system, /日文/u, form);
    assert.equal(japanese.user, chinese.user, form);
    const repairInput = { error: '修正历史段', draft: '{"history":"原始中文"}', material: 'shape' } as const;
    const chineseRepair = buildShixiangRepairPrompt({ ...input, cards: [] }, repairInput);
    const repair = buildShixiangRepairPrompt({ ...input, cards: [] }, repairInput, true);
    assert.match(chineseRepair, /现代简体中文西幻语体/u, form);
    assert.match(repair, /日文修改所列正文字段/u, form);
    assert.match(repair, /返回完整 JSON 对象/u, form);
    assert.doesNotMatch(repair, /全文所有字段一律直接.*简体中文|<STORYTELLING_STYLE>|<WORLD_REGISTER>/u, form);
    if (form === '人物' || form === '物品' || form === '民俗' || form === '仪式') {
      assert.match(japanese.system, /沿革写作总纲/u, form);
    }
    if (form === '仪式') assert.doesNotMatch(japanese.system, /民俗的全部群体增益字段/u, form);
  }
});

test('墟境回译从多份对象中选择本请求的定稿，平铺和套壳格式都区分已有书名与新书名', async () => {
  for (const wrapped of [true, false]) {
    const header = { schema: 'eyon.ruin.expansion.v1', requestId: 'fixture', candidateKey: 'a' };
    const prose = { title: '灯の塔', historyProse: '《風の塔》と《旧潮录》を開いた。' };
    const document = wrapped ? { ...header, candidate: prose } : { ...header, ...prose };
    const obsolete = { ...header, candidate: { historyProse: '旧い稿。' } };
    const other = { ...document, candidateKey: 'b' };
    const phases: string[] = [];
    const adapter = new TavernGenerationAdapter({
      async generateRaw(request: { user_input: string; custom_api: { model: string } }) {
        if (request.custom_api.model === 'ruin') {
          phases.push('draft');
          const objects = [obsolete, document, other].map(entry => JSON.stringify(entry)).join('\n');
          return wrapped ? objects : '候选草稿与定稿\n' + objects;
        }
        assert.equal(request.custom_api.model, 'translation');
        const payload = inputFrom(request.user_input);
        assert.equal(payload.mode, undefined);
        phases.push('translation');
        assert.deepEqual(payload.segments.map(({ text }) => text), ['灯の塔', '《風の塔》と《[[EYON:0]]》を開いた。']);
        return JSON.stringify({ translations: [
          { id: payload.segments[0]!.id, text: '灯塔' },
          { id: payload.segments[1]!.id, text: '他翻开《风之塔》和《[[EYON:0]]》。' },
        ] });
      },
    } as unknown as TavernRuntime, {
      async get(module) { return { apiurl: 'https://fixture.example.invalid', key: 'fixture', model: module, source: 'openai' }; },
      getRetryLimit: () => 0,
      getProseTranslationEnabled: () => true,
    }, () => 'fixture-id');
    const translated = JSON.parse(await adapter.generate('ruin', '中文提示词', {
      responseSelector: { schema: header.schema, discriminators: { requestId: 'fixture', candidateKey: 'a' } },
      prosePaths: ['candidate.title', 'candidate.historyProse', 'title', 'historyProse'],
      proseProtectedTerms: sourceBookTitles([{ content: '古书记载于《旧潮录》。' }]),
    }));
    assert.equal(translated.candidateKey, 'a');
    assert.deepEqual(translated.candidate ?? { title: translated.title, historyProse: translated.historyProse }, {
      title: '灯塔', historyProse: '他翻开《风之塔》和《旧潮录》。',
    });
    assert.deepEqual(phases, ['draft', 'translation']);
  }
});
