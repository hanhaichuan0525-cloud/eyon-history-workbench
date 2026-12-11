import assert from 'node:assert/strict';
import test from 'node:test';
import { assembleAlchemyContext, assembleAlchemyContextWithEvidence } from '../src/alchemy/context.ts';
import { deterministicShixiangRoll, expandShixiangStage, extractFormWorldbookRules } from '../src/alchemy/shixiangEnrichment.ts';
import { SHIXIANG_FORMS } from '../src/alchemy/shixiangRecipe.ts';
import { SHIXIANG_NATURE_AXES } from '../src/alchemy/shixiangNatureAxes.ts';
import { worldbookLogicalId } from '../src/retrieval/sourceSnapshot.ts';
import type { AlchemyCausalChain } from '../src/alchemy/model.ts';
import type { RuntimeWorldbookSource } from '../src/retrieval/contracts.ts';
import { RuntimeShadowRetrievalObserver, type RuntimeShadowCaptureInput } from '../src/retrieval/runtimeShadow.ts';
import { loadRuntimeWorldbookCorpus, type RuntimeContextSourceProvider } from '../src/runtime/contracts.ts';

const namespace = { characterKey: '命定之诗', chatId: 'alchemy-context' };

test('事相检索按抽中的纪元优先找舞台，卡片的原纪年不作为历史时段', async () => {
  const old = worldbook(570, '[地区]暮星谷', '英雄纪元的灯塔和谷地商路。', ['灯塔', '商路']);
  const modern = worldbook(571, '[地区]镜湾', '复兴纪元的灯塔和深港商路。', ['灯塔', '商路']);
  const observer = new RuntimeShadowRetrievalObserver(2);
  const captureArgs: RuntimeShadowCaptureInput[] = [];
  const random = Array.from({ length: 32 }, (_, i) => ({ form: i / 32, quality: 0.25 }))
    .find(seed => deterministicShixiangRoll(seed, '', 11) < 0.5)!;
  const result = await assembleAlchemyContextWithEvidence(provider([modern, old]), {
    namespace, chains: [], shixiangForm: '地点',
    historicalPreference: '复兴纪元488年，商人路过灯塔。',
    shixiangDraw: { random, chronology: { mainEra: '英雄纪元', eras: ['英雄纪元'], source: 'draw' } },
    retrieval: { capture: args => { captureArgs.push(args); return observer.capture(args); } },
  });
  assert.equal(captureArgs[0]?.contextQuery, '英雄纪元');
  assert.doesNotMatch(captureArgs[0]?.query ?? '', /复兴纪元488年/u);
  assert.deepEqual(captureArgs[0]?.forcedSourceLogicalIds, [old.worldbook.logicalId]);
  assert.match(result.text, /本炉额外提供「暮星谷」/u);
  assert.match(result.text, /事相时地核验：.*复兴纪元488年/u);
});

test('民俗专项召回关联节庆专条与地方正文中的明确做法', () => {
  const sources = [
    worldbook(192, '[势力]北境节庆总览', '北境各节庆常用时令记号', ['北境', '节日']),
    worldbook(195, '[势力][节庆]归港节', '归港节的做法随冰情而调整', ['归港节']),
    worldbook(220, '[势力]乌尔芬公国', '社会习俗：成人礼需要族人共同见证', ['乌尔芬']),
    worldbook(206, '[势力][节庆]无关节庆', '无关地区的祭期', ['远方']),
    worldbook(927507, '[DLC][更复杂与全面的战斗协议][品质效果限定]', '持续效果的限制与情境效果表'),
  ];
  const disabled = worldbook(50, '[本体][额外设定]品质效果限定', '旧版规则');
  disabled.worldbook.enabled = false;
  sources.push(disabled);
  const result = extractFormWorldbookRules(sources, '民俗', undefined, sources, '归港节与乌尔芬', new Set());
  assert.deepEqual(result.rules.map(source => source.sourceId), ['wb:195', 'wb:220', 'wb:927507']);

  const fullwidthRuleSources = [
    worldbook(927508, '【本体】【规则】品质效果限定', '中文方括号规则同样纳入'),
    worldbook(927509, '【本体】【规则】【状态规则】', '状态有触发条件、持续时间与叠加限制。'),
    worldbook(927510, '【本体】【规则】核心数值总表', '只能使用已有的五维属性检定。'),
  ];
  const fullwidthResult = extractFormWorldbookRules(fullwidthRuleSources, '民俗', undefined, [], '归港节', new Set());
  assert.deepEqual(fullwidthResult.rules.map(source => source.sourceId), ['wb:927508', 'wb:927509', 'wb:927510']);
});

test('事相世界书的纪元摘录选主世界书，只保留取材窗口内的完整纪元', async () => {
  const primary = worldbook(66, '[本体][世界设定]世界主设定', [
    '# 地域',
    '神明纪元: 地域条目中的其他参考',
    '# 阿斯塔利亚历史年表',
    '神明纪元 (早期): 第一处精灵定居',
    '  - 定居发生在神明离去之后',
    '混乱纪元: 出现成型宗教',
    '英雄纪元: 首次大规模入侵',
    '复兴纪元: 大型公会兴起',
    '---',
    '# 历法',
    '神明纪元: 年号附言',
  ].join('\n'));
  const global = worldbook(67, '[DLC][世界设定]世界主设定', primary.content.replace('第一处精灵定居', '扩展书的记载'));
  global.worldbook.bindingScopes = ['global'];
  const text = await assembleAlchemyContext(provider([global, primary]), {
    namespace, chains, shixiangForm: '组织',
    shixiangDraw: { chronology: { mainEra: '神明纪元', eras: ['神明纪元', '混乱纪元'], source: 'draw' } },
  });
  const prefix = '事相纪元史料：';
  const dedicated = text.split('\n').find(line => line.startsWith(prefix));
  assert.ok(dedicated);
  const [{ sourceId, content }] = JSON.parse(dedicated.slice(prefix.length));
  assert.equal(sourceId, primary.sourceId);
  assert.match(content, /定居发生在神明离去之后\n混乱纪元: 出现成型宗教/u);
  assert.doesNotMatch(content, /扩展书|其他参考|年号附言|英雄纪元|复兴纪元/u);
});

test('信仰召回与双骰主题相合的世界书规则，收集已命名神祇用于回译保护', async () => {
  const entries = [
    worldbook(216, '[本体][种族]愿灵', '信仰愿灵与特定愿力相连'),
    worldbook(217, '[本体][信仰][神明]艾洛缇', '艾洛缇为沿海水手所信奉'),
    worldbook(218, '[本体][世界设定]世界主设定', '混乱纪元已有早期宗教'),
  ];
  const result = await assembleAlchemyContextWithEvidence(provider(entries), {
    namespace, chains, shixiangForm: '信仰',
    shixiangDraw: { faith: { object: '信仰愿灵', audience: '航海与渔业者' } },
  });
  assert.match(result.text, /信仰愿灵与特定愿力相连/u);
  assert.ok(result.protectedTerms?.includes('艾洛缇'));
  assert.doesNotMatch(result.text, /地方守则的草根信脉|日常起居中的微小遗痕/u);
});

test('仪式生成召回启用的仪式规格与检定依据，排除停用规则', async () => {
  const retired = worldbook(209, '[DLC][仪式概念说明与数值约定](旧版)', '停用的需求表');
  retired.worldbook.enabled = false;
  const entries = [
    retired,
    worldbook(210, '[DLC][仪式与项目][仪式概念说明与数值约定](aoo)', '非战斗基础需求对照表'),
    worldbook(211, '【DLC】【仪式协议】(aoo)', '核心属性加修正与骰值。<% print("面板脚本") %>'),
    worldbook(212, '[本体][额外设定]生产制作协议', '基础难度随档位变化'),
    worldbook(213, '[DLC][战斗仪式协议](aoo)', '专门的战斗推进规则'),
    worldbook(214, '[本体][额外设定]经济价格指南', '当地货币与物价依据'),
    worldbook(215, '[本体][额外设定]技能装备道具生成规则', '专用器具的品质依据'),
  ];
  const brief = await assembleAlchemyContext(provider(entries), { namespace, chains, shixiangForm: '仪式' });
  const ruleLine = brief.split('\n').find(line => line.startsWith('事相世界设定：')) ?? '';
  assert.match(ruleLine, /非战斗基础需求对照表/u);
  assert.match(ruleLine, /核心属性加修正与骰值/u);
  assert.match(ruleLine, /基础难度随档位变化/u);
  assert.match(ruleLine, /当地货币与物价依据/u);
  assert.match(ruleLine, /专用器具的品质依据/u);
  assert.doesNotMatch(ruleLine, /停用的需求表|面板脚本|专门的战斗推进规则/u);

  const battle = extractFormWorldbookRules(entries, '仪式', undefined, entries, '战斗中的封印', new Set());
  assert.ok(battle.rules.some(rule => rule.sourceId === 'wb:213'));
});

test('生物、地点各有两张 36 类骰表，新 DLC 类别可按专名、别名、分类和生境查到', async () => {
  for (const { kind, history } of Object.values(SHIXIANG_NATURE_AXES)) {
    for (const axis of [kind, history]) {
      assert.equal(axis.length, 36);
      assert.equal(new Set(axis.map(([label]) => label)).size, 36);
      for (const [label, examples] of axis) {
        assert.ok(examples.split('、').length >= 3);
        assert.doesNotMatch(label + examples, /客栈|洞府|掌柜|镖局|衙门|阿斯塔利亚|苍白海|翠雷|\{\{/u);
      }
    }
  }
  const species = worldbook(725, '[DLC][浮膜侧录]帆纹浮囊', [
    '帆纹浮囊:', '别名: 扣雾鱼', '物种分类: 天光囊生体', '栖息地貌: 逆风礁林',
    '习性: 在离地涌潮上成群活动，尾鳍把源能送给邻居',
  ].join('\n'), []);
  const hidden = worldbook(726, '[DLC][浮膜侧录]停用假档', '物种分类: 天光囊生体\n栖息地貌: 逆风礁林\n习性: 停用内容', ['扣雾鱼']);
  hidden.worldbook.enabled = false;
  const location = worldbook(727, '[DLC][航线外记]逆风礁林', '空间类型: 附空礁丛\n地貌: 横风中漂浮的珊瑚\n位置: 阿斯塔利亚大陆-北城', []);
  const unusual = worldbook(728, '【DLC】【浮膜侧录】怪物生态-拾雾灵（署名）', [
    '# 拾雾灵', '别称: 晚潮灯', '核心定义: 只有放晴前才会在塔外游动的活光',
    '存在形式: 随北岸魔力潮消长',
  ].join('\n'), []);
  for (const historicalPreference of ['帆纹浮囊', '扣雾鱼', '天光囊生体', '逆风礁林']) {
    const result = await assembleAlchemyContextWithEvidence(provider([species, hidden, location]), {
      chains: [], namespace, shixiangForm: '生物', historicalPreference,
      shixiangDraw: { nature: { kind: '鱼类', history: '借魔力存续' }, random: { form: 0.7, quality: 0.3 } },
    });
    assert.match(result.text, /本炉额外提供「帆纹浮囊」/u);
    assert.match(result.text, /入选史料：[^\n]*天光囊生体/u);
    assert.ok(result.protectedTerms?.includes('天光囊生体'));
    assert.doesNotMatch(result.text, /停用内容/u);
  }
  const place = await assembleAlchemyContext(provider([species, location]), {
    chains: [], namespace, shixiangForm: '地点', historicalPreference: '逆风礁林',
    shixiangDraw: { nature: { kind: '自然奇观', history: '间歇出现' } },
  });
  assert.match(place, /本炉额外提供「逆风礁林」/u);
  const byAlias = await assembleAlchemyContextWithEvidence(provider([species, unusual, location]), {
    chains: [], namespace, shixiangForm: '生物', historicalPreference: '晚潮灯',
    shixiangDraw: { nature: { kind: '愿念生灵', history: '随天象显现' } },
  });
  assert.match(byAlias.text, /本炉额外提供「拾雾灵」/u);
  assert.ok(byAlias.protectedTerms?.includes('晚潮灯'));
});

test('民俗、仪式、信仰共用天气设定召回和专名保护，按选题与时地取用', async () => {
  const lightning = worldbook(601, '[DLC][天气][翠雷]', [
    '翠电闪过之后，草原的翠蕾白花一夜绽放。',
    '出现大区: 无',
    '出现子区: 风语大草原',
    '出现地貌: 草原',
    '时令: -3月、-4月、-5月',
    '影响: 植物:翠蕾白花[必现]',
  ].join('\n'), ['世界脚本托管中']);
  const comet = worldbook(602, '[DLC][天气][天帷大彗]', [
    '三色巨彗每过八年回归，复兴纪元488年曾有确切记录。',
    '天象层级: 星穹',
    '出现大区: 全大陆',
  ].join('\n'), ['世界脚本托管中']);
  const sky = worldbook(603, '[DLC][神秘学][七曜星辰与群星司职总则]', '太阳、三轮明月与群星有各自的神秘学司职。');
  const bridge = worldbook(604, '[DLC][天气][前端天象同步注入]', '<%= getLocalVar("astaria_weather_inject").text %>');
  const ordinary = worldbook(605, '[节庆]黑布纪念礼', '内陆家系会保留祖先的黑布与遗信。');
  for (const source of [lightning, comet, sky, bridge]) source.worldbook.bindingScopes = ['global'];
  const sources = provider([lightning, comet, sky, bridge, ordinary]);
  const base = { namespace, chains: [] };
  const ritual = await assembleAlchemyContextWithEvidence(sources, {
    ...base, shixiangForm: '仪式', historicalPreference: '风语大草原三月等到能催开白花的绿色闪电，才能施行',
  });
  assert.match(ritual.text, /翠蕾白花一夜绽放/u);
  assert.match(ritual.text, /翠雷（特征对应）/u);
  assert.ok(ritual.protectedTerms?.includes('翠雷'));
  assert.doesNotMatch(ritual.text, /astaria_weather_inject/u);

  const custom = await assembleAlchemyContextWithEvidence(sources, {
    ...base, shixiangForm: '民俗', historicalPreference: '三色巨彗每隔八年重回夜空',
    shixiangDraw: { custom: { category: '岁时与节庆', target: '人类定居群落', cadence: '周期性' } },
  });
  assert.match(custom.text, /天帷大彗（特征对应）/u);
  assert.ok(custom.protectedTerms?.includes('天帷大彗'));

  const customWithoutKeyword = await assembleAlchemyContextWithEvidence(sources, {
    ...base, shixiangForm: '民俗',
    shixiangDraw: { custom: { category: '天象与征兆', target: '人类定居群落', cadence: '周期性' } },
  });
  assert.match(customWithoutKeyword.text, /七曜星辰与群星司职总则/u);
  const faith = await assembleAlchemyContextWithEvidence(sources, {
    ...base, shixiangForm: '信仰',
    shixiangDraw: { faith: { object: '星座天象', audience: '跨族混居群体' } },
  });
  assert.match(faith.text, /七曜星辰与群星司职总则（题材参考）/u);

  const unrelated = await assembleAlchemyContextWithEvidence(sources, {
    ...base, shixiangForm: '民俗', historicalPreference: '黑布纪念礼',
    shixiangDraw: { custom: { category: '家庭与亲族', target: '家庭与亲属', cadence: '周期性' } },
  });
  assert.doesNotMatch(unrelated.text, /环境取材|翠雷|天帷大彗|天象同步/u);
  const winter = await assembleAlchemyContextWithEvidence(sources, {
    ...base, shixiangForm: '仪式', historicalPreference: '十二月',
    shixiangDraw: { stageDirection: '风语大草原十二月用翠雷' },
    chains: [{ id: 'sky', title: '翠雷', nodes: [] }],
  });
  assert.match(winter.text, /环境取材待核：翠雷/u);
  assert.doesNotMatch(winter.text, /翠蕾白花一夜绽放|天帷大彗/u);
  const outside = await assembleAlchemyContextWithEvidence(sources, {
    ...base, shixiangForm: '仪式', historicalPreference: '在镜湾城四月借翠雷',
    geography: { places: [{ id: 'continent', name: '阿斯塔利亚大陆' }, { id: 'harbor', name: '镜湾城', parent: 'continent' }] },
  });
  assert.match(outside.text, /环境取材待核：翠雷/u);
  assert.doesNotMatch(outside.text, /翠蕾白花一夜绽放/u);
  const earlier = await assembleAlchemyContextWithEvidence(sources, {
    ...base, shixiangForm: '信仰', historicalPreference: '英雄纪元的天帷大彗',
    shixiangDraw: { faith: { object: '星座天象', audience: '跨族混居群体' } },
  });
  assert.match(earlier.text, /环境取材待核：天帷大彗/u);
  assert.doesNotMatch(earlier.text, /复兴纪元488年曾有确切记录|环境取材：/u);
});

const chains: AlchemyCausalChain[] = [{ id: 'gate', title: '北城门前的等候', nodes: [
  { id: 'blocked', quote: '我在北城被卫兵拦下', relation: '缺少凭证而不能进城', certainty: 'fact' },
  { id: 'wait', quote: '商旅们只得留在北城外等到天明', relation: '封门使营地挤满等候者', certainty: 'fact' },
] }];
function worldbook(uid: number, title: string, content: string, keywords = [title]): RuntimeWorldbookSource {
  return { sourceId: `wb:${uid}`, title, content, keywords, strategyType: 'selective', worldbook: {
    schema: 'eyon.retrieval.worldbook-metadata.v1', logicalId: `wb:${uid}`, worldbookName: '测试世界', uid,
    bindingScopes: ['character-primary'], enabled: true,
    strategy: { type: 'selective', primaryKeys: keywords, secondary: { logic: 'and_any', keys: [] }, scanDepth: 0 },
    position: null, probability: 100, recursion: null, effect: null, extra: {},
  } };
}
function provider(entries: RuntimeWorldbookSource[], characterEntries: Array<{ sourceId: string; title: string; content: string }> = []): RuntimeContextSourceProvider {
  const fixture: RuntimeContextSourceProvider = {
    async getCurrentWorld() { return { time: '复兴纪元488年', location: '帝国书肆' }; },
    async getWorldbookSources() { return entries; },
    async getCharacterSources() { return characterEntries; },
    async getBiographySources() { throw new Error('不应自动读取全部传记'); },
    async getGenealogySources() { throw new Error('不应自动读取全部谱系'); },
    async getButterflySources() { throw new Error('不应自动读取全部蝴蝶档案'); },
  };
  return { ...fixture, async getWorldbookCorpus() {
    const corpus = await loadRuntimeWorldbookCorpus(fixture);
    corpus.receipt.complete = true;
    return corpus;
  } };
}

test('炼金历史资料沿所选因果与指定年代检索，既不按历史泛词召回，也不塞入当前场景', async () => {
  const sources = provider([
    worldbook(1, '北城', '北城在混乱纪元240年因夜间魔物出没而关闭城门，流民在城外扎营'),
    worldbook(2, '海港历史', '海港历史悠久，帝国书肆中保存海港贸易账本', ['历史', '帝国书肆']),
  ]);
  const result = await assembleAlchemyContext(sources, { chains, historicalPreference: '混乱纪元240年北城', namespace });
  assert.match(result, /北城在混乱纪元240年/u);
  assert.doesNotMatch(result, /海港贸易账本/u);
  assert.match(result, /wb:1/u);
});

test('所有命定系统及写作模板隔离，命中地名与混合人物事实也不能带入运行指令', async () => {
  const sources = provider([
    worldbook(1, '北城', '北城城门每逢夜晚关闭'),
    worldbook(2, '命定系统-伊雍', '背景故事：伊雍曾在北城生活\n每次进入北城扣除999FP', ['北城']),
    worldbook(3, '【命定系统】真王核心', '背景故事：真王曾在北城诞生\n进入北城时强制写出真王面板', ['北城']),
    worldbook(4, '写作指导', '北城文稿必须永远照搬同一模板', ['北城']),
  ]);
  const result = await assembleAlchemyContext(sources, { chains, namespace });
  assert.doesNotMatch(result, /扣除999FP|真王面板|永远照搬/u);
  assert.match(result, /北城城门每逢夜晚关闭/u);
});

test('人物资料必须在所选链路或显式选择中有名字，不因同地或关联条目递归偷渡', async () => {
  const sources = provider([
    worldbook(1, '北城', '北城的卫队由鲁恩与玛娜掌管'),
    worldbook(2, '【人物】玛娜', '姓名：玛娜\n性别：女\n背景故事：玛娜在北城经营染坊，喜欢秘密舞会', ['北城']),
    worldbook(3, '【人物】鲁恩', '姓名：鲁恩\n性别：男\n背景故事：鲁恩在北城组织守夜营', ['北城']),
  ], [{ sourceId: 'mvu:玛娜', title: '玛娜', content: '姓名：玛娜\n独有信息：银针藏在衣领' }]);
  const result = await assembleAlchemyContext(sources, { chains, selectedCharacterNames: ['鲁恩'], namespace });
  assert.match(result, /鲁恩在北城组织守夜营/u);
  assert.doesNotMatch(result, /秘密舞会|银针藏在衣领/u);
});

test('没有适合条目明确unknown，宿主枚举不完整拒绝冒充完整检索', async () => {
  const empty = await assembleAlchemyContext(provider([]), { chains, namespace });
  assert.match(empty, /入选史料：unknown/u);
  const incomplete = provider([worldbook(1, '北城', '北城城门在夜间关闭')]);
  delete incomplete.getWorldbookCorpus;
  await assert.rejects(assembleAlchemyContext(incomplete, { chains, namespace }), /incomplete/u);
});

test('人物史以绑定世界书的人物原档与设定为参考，不依赖角色生成器', async () => {
  const sources = provider([
    worldbook(52, '[本体][额外设定]角色命名指导', '<角色命名指导>人类底层只有名'),
    worldbook(62, '[本体][世界设定]生命层级与社会阶级', '第一层级_普通 (Lv.1-4)'),
    worldbook(119, '[本体][种族]人鱼', '人鱼:\n  寿命: 150–300年'),
    worldbook(85, '[WS][扩展][核心数值表]', '基础HP乘数: 一:1'),
    worldbook(86, '[WS][角色][未选人物]未选人物', '<% 模板调用 %>\n身份: 礁湾守灯人\n外貌:\n  身高: 167cm\n背景口述: 海鸥认得他旧船的铃铛'),
    worldbook(1, '北城', '北城城门在夜间关闭'),
  ]);
  const input = { chains, namespace, shixiangReality: { time: '复兴纪元490年', location: '阿斯塔利亚大陆-北城-城门' } };
  const character = await assembleAlchemyContext(sources, { ...input, shixiangForm: '人物' });
  assert.match(character, /世界书人物原档常见栏目.*身份.*外貌.*身高.*背景口述/u);
  assert.match(character, /角色命名指导.*第一层级_普通.*150–300年/u);
  assert.match(character, /人物世界设定：.*基础HP乘数/u);
  assert.match(character, /事相时地核验：\{"time":"复兴纪元490年","places":\[[^\n]*阿斯塔利亚大陆-北城/u);
  assert.doesNotMatch(character, /模板调用|礁湾守灯人|海鸥认得/u);
  const item = await assembleAlchemyContext(sources, { ...input, shixiangForm: '物品' });
  assert.doesNotMatch(item, /人物原档常见栏目|人物世界设定/u);
  assert.match(await assembleAlchemyContext(provider([]), { ...input, shixiangForm: '人物' }), /事相时地核验/u);
});

test('事相使用当前 MVU 实龄与当前记录年，保留绑定地理并隔离未选中的人物', async () => {
  const sources = provider([worldbook(1, '北城', '北城城门在夜间关闭')], [
    { sourceId: 'mvu-character:诺拉', title: '诺拉', content: JSON.stringify({ name: '诺拉', 实龄: '29岁' }) },
    { sourceId: 'mvu-character:玛娜', title: '玛娜', content: JSON.stringify({ name: '玛娜', 年龄: '42岁' }) },
  ]);
  const result = await assembleAlchemyContext(sources, {
    chains, namespace, shixiangForm: '物品', selectedCharacterNames: ['诺拉'],
    shixiangReality: { time: '复兴纪元488年', location: '阿斯塔利亚大陆-北城-城门' }, ensureBaselineTime: () => '复兴纪元482年',
    geography: { places: [{ id: 'root', name: '大陆' }, { id: 'north', name: '北城', parent: 'root' }] },
  });
  const line = result.split('\n').find(text => text.startsWith('事相时地核验：'))!;
  const anchors = JSON.parse(line.slice('事相时地核验：'.length));
  assert.ok(anchors.places.includes('阿斯塔利亚大陆-北城'));
  assert.deepEqual(anchors.people.map((person: { name: string }) => person.name), ['诺拉']);
  assert.deepEqual(anchors.people[0].lifespan.born, { era: '复兴纪元', year: 459 });
});

test('人物上下文按缩进提取翼民等异族设定、按层级裁剪登神规则、并开放主干政体与远方种族', async () => {
  const wingfolkContent = `翼民:
  外貌特征:
    概述: 背后生有功能性的羽翼，耳后有一对头翅
  年龄与寿命:
    平均寿命: 约150-200年
  生活习惯与社会结构:
    栖息地: 绝大多数生活在神迹群山之巅的梵尼亚圣都
  文化与传统:
    称号: 翼民中身居高位的，名号是"天使"
  圣纹力量体系:
    定义: 翼民独有的体内神圣回路`;
  const skillProtocol = `# 技能生成格式
  技能名称
## 技能标签
  单体 / 生活 / 近距离
## 通用伤害类型
  物理 / 魔法
## 战阵技能生成规范
  战阵需求: 至少12名成员
<!-- 装备距离与范围标签规则 -->
  贴身 / 范围·小
<!-- 结束 -->
# 碎片化叙事描述规则
  必须包含具体物象`;
  const coreNumbers = `# 基础数值与阶位对应
  第一层级: 普通/优良
# 距离层次映射表
  贴身: 1米以内`;
  const qualityRules = `# 品质效果限定
  普通: 1条效果
# 附加效果表
  流血: 持续损耗`;
  const sources = provider([
    worldbook(62, '[本体][世界设定]生命层级与社会阶级', '第一层级_普通 (Lv.1-4)'),
    worldbook(63, '[本体][世界设定]登神长阶', '要素与权能与神国'),
    worldbook(96, '[本体][种族][智慧生物]翼民', wingfolkContent, ['翼民', '梵尼亚']),
    worldbook(303, '[本体][势力][翼民圣国梵尼亚]神迹群山地理概览', '路径：阿斯塔利亚大陆-翼民圣国梵尼亚-神迹群山', ['翼民', '梵尼亚']),
    worldbook(115, '[WS][DLC][扩展][技能装备道具生成规则]', skillProtocol),
    worldbook(116, '[WS][DLC][核心数值总表]', coreNumbers),
    worldbook(117, '[WS][DLC][品质效果限定规则]', qualityRules),
    worldbook(499, '[本体][产业]魔导', '正统法术由学院与贵族垄断'),
    worldbook(1, '北城', '北城城门在夜间关闭'),
  ]);
  const baseInput = {
    chains, namespace, shixiangForm: '人物' as const,
    shixiangReality: { time: '复兴纪元490年', location: '阿斯塔利亚大陆-北城-城门' },
    geography: {
      places: [
        { id: 'root', name: '大陆' },
        { id: 'north', name: '北城', parent: 'root' },
        { id: 'wing', name: '翼民圣国梵尼亚', parent: 'root' },
      ],
    },
  };
  const tier1 = await assembleAlchemyContext(sources, {
    ...baseInput, shixiangDraw: { characterTier: 1, quality: 'unique', random: { form: 0.01, quality: 0.01 } },
  });
  assert.match(tier1, /平均寿命.*150-200年/u);
  assert.match(tier1, /圣纹力量体系/u);
  assert.doesNotMatch(tier1, /要素与权能与神国/u);
  assert.match(tier1, /技能标签/u);
  assert.match(tier1, /通用伤害类型/u);
  assert.match(tier1, /装备距离与范围标签规则/u);
  assert.match(tier1, /距离层次映射表/u);
  assert.match(tier1, /附加效果表/u);
  assert.match(tier1, /正统法术由学院与贵族垄断/u);
  assert.match(tier1, /碎片化叙事描述规则/u);
  assert.match(tier1, /阿斯塔利亚大陆-翼民圣国梵尼亚/u);
  assert.match(tier1, /本炉单轴遴选【人物身份大类】/u);
  assert.doesNotMatch(tier1, /生活节律灵感/u);

  const tier5 = await assembleAlchemyContext(sources, {
    ...baseInput, shixiangDraw: { characterTier: 5, quality: 'legend', random: { form: 0.01, quality: 0.01 } },
  });
  assert.match(tier5, /登神长阶/u);
});

test('八类事相共用开放舞台、世界书规则土壤与共享 retrievalShadow 观测链', async () => {
  const { RuntimeShadowRetrievalObserver } = await import('../src/retrieval/runtimeShadow.ts');
  const observer = new RuntimeShadowRetrievalObserver(10);
  const sources = provider([
    worldbook(62, '[本体][世界设定]品质效果限定规则', '品质越高，代价与限制越具体'),
    worldbook(86, '[WS][角色][未选人物]未选人物', '身份: 礁湾守灯人\n背景口述: 秘密'),
    worldbook(303, '[本体][势力][雾晶港]雾晶港航道与行会概览', '路径：阿斯塔利亚大陆-雾晶港-旧码头', ['雾晶港', '航道']),
    worldbook(1, '北城', '北城城门在夜间关闭'),
  ]);
  const itemContext = await assembleAlchemyContext(sources, {
    chains, namespace, shixiangForm: '物品', retrieval: observer,
    shixiangReality: { time: '复兴纪元490年', location: '阿斯塔利亚大陆-北城-城门' },
    geography: { places: [{ id: 'root', name: '大陆' }, { id: 'north', name: '北城', parent: 'root' }, { id: 'fog', name: '雾晶港', parent: 'root' }] },
    shixiangDraw: { quality: 'rare', random: { form: 0.1, quality: 0.2 } },
  });
  assert.match(itemContext, /事相世界设定：.*品质效果限定规则/u);
  assert.doesNotMatch(itemContext, /礁湾守灯人|人物原档常见栏目|人物世界设定/u);
  assert.match(itemContext, /阿斯塔利亚大陆-雾晶港/u);
  assert.match(itemContext, /本炉单轴遴选【物品种类大类】/u);
  assert.doesNotMatch(itemContext, /演化节律灵感/u);
  assert.match(itemContext, /证据定位：/u);
  assert.equal(observer.list().length, 1);
});

test('八类地点牌识别实地，目录、日期、流程与无关人物不会成为地点或专属资料', async () => {
  const sources = provider([
    worldbook(1, '[地区]北城地理概览', '关系-情绪-行动\n复兴纪元488年-03月-04日\n位置：海西-月港\n北城的渡船每天停靠月港', ['北城']),
    worldbook(2, '北城备忘', 'FP-02至FP-15的估算范围\n反应-处置-归档', ['北城']),
    worldbook(3, '【人物】玛娜', '姓名：玛娜\n身份：港务官\n背景故事：北城的隐秘染坊由她继承', ['北城', '帝国', '生物', '品质']),
    worldbook(4, '[种族]➡️种族开始', '目录占位符', ['北城', '生物']),
  ]);
  for (const form of SHIXIANG_FORMS) {
    const brief = await assembleAlchemyContext(sources, { namespace, chains, shixiangForm: form,
      shixiangReality: { time: '复兴纪元488年', location: '阿斯塔利亚大陆-北城-城门' } });
    const anchors = JSON.parse(brief.split('\n').find(line => line.startsWith('事相时地核验：'))!.slice('事相时地核验：'.length));
    assert.ok(anchors.places.includes('海西-月港'), form);
    assert.ok(anchors.places.includes('阿斯塔利亚大陆-北城-城门'), form);
    assert.doesNotMatch(anchors.places.join('\n'), /情绪|行动|归档|FP-|纪元488年/u, form);
    assert.doesNotMatch(brief, /目录占位符|隐秘染坊由她继承/u, form);
  }
});

test('缺少插件地图时，已召回的具名地点或现世短地名仍可作为年表上级', async () => {
  const inputs = { namespace, chains, shixiangForm: '物品' as const };
  for (const current of ['未知', '北城']) {
    const result = await assembleAlchemyContext(provider([worldbook(2, '[地点]北城', '北城的行会在港口递交货单')]),
      { ...inputs, shixiangReality: { time: '复兴纪元488年', location: current } });
    const line = result.split('\n').find(row => row.startsWith('事相时地核验：'))!;
    assert.deepEqual(JSON.parse(line.slice('事相时地核验：'.length)).places, ['北城']);
  }
});

test('专属补充资料优先直接点名和本炉召回，空模板不占名额', () => {
  const species = Array.from({ length: 12 }, (_, i) => worldbook(i, '[种族]旅族' + i, '  寿命: 百余年'));
  const law = worldbook(20, '[世界设定]生命层级与社会阶级', '第一层级_普通');
  const candidates = [law, ...species];
  const get = (ids: string[]) => extractFormWorldbookRules(candidates, '人物', 1, candidates, '旅族9', new Set(ids)).rules;
  assert.deepEqual(get([]).map(row => row.title), [law.title, species[9]!.title]);
  const picked = get(species.map(row => row.sourceId)).filter(row => row.title.includes('[种族]'));
  assert.equal(picked.length, 3);
  assert.equal(picked[0]?.title, species[9]!.title);

  const geo = worldbook(40, '[额外设定]长途移动与地理参考', '<runtime_geo>\n<% lookup() %>\n</runtime_geo>');
  const tide = worldbook(41, '[地区]月港地理', '双月大潮会淹没外港的桩桥', ['月港']);
  const harbour = extractFormWorldbookRules([geo, tide], '地点', undefined, [geo, tide], '月港', new Set()).rules;
  assert.deepEqual(harbour.map(row => row.title), [tide.title]);
});

test('同炉舞台稳定，开放条件不会锁死候选，关联史料使用检索引擎认可的中文书名编号', () => {
  const species = Array.from({ length: 20 }, (_, i) => worldbook(i + 1, '[种族]旅族' + i, '定居于月港', ['月港']));
  const related = worldbook(31, '【势力】月港', '月港港务官管理沿岸客船', ['月港']);
  const constant = worldbook(32, '沙漠', '沙丘覆盖遗迹', ['沙漠']);
  constant.strategyType = 'constant';
  const eligible = [...species, related, constant];
  for (const entry of eligible) {
    entry.sourceId = 'worldbook:测试世界:' + entry.worldbook.uid;
    entry.worldbook.logicalId = worldbookLogicalId('测试世界', entry.worldbook.uid);
  }
  const reached = new Set<number>();
  let sample: { form: number; quality: number } | undefined;
  for (let i = 0; i < 4096; i++) {
    const random = { form: i / 4096, quality: 0.25 };
    if (deterministicShixiangRoll(random, '', 11) >= 0.5) continue;
    reached.add(Math.floor(deterministicShixiangRoll(random, '', 23) * species.length));
    sample ??= random;
  }
  assert.equal(reached.size, species.length);
  const input = { form: '人物' as const, eligible: [species[0]!, constant, related], seedInput: '冻结的炉次', random: sample, paths: [] };
  const result = expandShixiangStage(input);
  assert.deepEqual(result.forcedIds, [species[0]!.worldbook.logicalId, related.worldbook.logicalId]);
  assert.deepEqual(expandShixiangStage(input), result);
});

test('物品上下文只剥离 EJS 脚本，完整保留世界书规则原文与后半段表格不做任何裁剪', async () => {
  const longRule = `<%# poem-workshop-meta {"ignored":true} %>
# 技能生成格式
  技能名称
  消耗: [攻击: XXX MP]
${'长规则填充段'.repeat(260)}
# 装备生成格式
  装备名称
  品质: 普通/优良/稀有/史诗/传说/神话/唯一
## 徽记标签
  有徽记为认证物品，无徽记灰色流通可能被查扣
# 道具生成格式
  道具名称
# 碎片化叙事描述规则
  必须包含一句对技能/装备/道具本身属性的描述；至少包含一个具体物象`;
  const qualityTail = `${'前言填充'.repeat(300)}\n# 固定修正表\n命中加值 +10\n# 生产加成表\n锻造 DC -4`;
  const priceRule = '货币体系: 单位: Z — 输出格式: "${数值}Z ${当地货币名}"';
  const sources = provider([
    worldbook(48, '[本体][额外设定]技能装备道具生成规则', longRule),
    worldbook(49, '[本体][世界设定]品质效果限定', qualityTail),
    worldbook(54, '[本体][额外设定]经济价格指南', priceRule),
    worldbook(55, '[本体][世界设定]历法概览', '纪元顺序: 创世纪元 -> 神明纪元 -> 混乱纪元 -> 英雄纪元 -> 复兴纪元'),
    worldbook(498, '[本体][产业]锻造与装备', '锻造师协会为认证工匠作品烙印徽记'),
    worldbook(499, '[本体][产业]炼金', '炼金药剂分类'),
    worldbook(500, '[本体][产业]魔导', '魔导制式规程'),
    worldbook(501, '[本体][产业]烹饪', '行旅干粮制法'),
    worldbook(502, '[本体][产业]裁缝', '耐寒织物规范'),
    worldbook(503, '[本体][产业]材料采集与贸易', '矿石骨角标准'),
    worldbook(504, '[本体][组织]锻造协会', '协会徽记认证'),
    worldbook(1, '北城', '北城城门在夜间关闭'),
  ]);
  const itemBrief = await assembleAlchemyContext(sources, {
    chains, namespace, shixiangForm: '物品',
    shixiangReality: { time: '复兴纪元490年', location: '阿斯塔利亚大陆-北城-城门' },
  });
  assert.doesNotMatch(itemBrief, /poem-workshop-meta/u);
  assert.match(itemBrief, /技能生成格式/u);
  assert.match(itemBrief, /装备生成格式/u);
  assert.match(itemBrief, /徽记标签/u);
  assert.match(itemBrief, /碎片化叙事描述规则/u);
  assert.match(itemBrief, /固定修正表/u);
  assert.match(itemBrief, /生产加成表/u);
  assert.match(itemBrief, /经济价格指南/u);
  assert.match(itemBrief, /创世纪元 -> 神明纪元 -> 混乱纪元 -> 英雄纪元 -> 复兴纪元/u);

  const worldSources = [
    worldbook(60, '[本体][世界设定]世界主设定', '超凡源头: 源能，禁用血气与斗气'),
    worldbook(61, '[本体][世界设定]世界规则', '虚海客观现实原则'),
    worldbook(54, '[本体][额外设定]经济价格指南', priceRule),
    worldbook(49, '[本体][世界设定]品质效果限定', qualityTail),
    worldbook(55, '[本体][世界设定]历法概览', '纪元顺序: 创世纪元 -> 神明纪元 -> 混乱纪元 -> 英雄纪元 -> 复兴纪元'),
  ];
  const customRules = extractFormWorldbookRules(worldSources, '民俗', undefined, worldSources, '集市交易', new Set()).rules;
  assert.ok(customRules.some(r => r.title.includes('经济价格指南')), '民俗应召回经济价格指南');
  assert.ok(customRules.some(r => r.title.includes('世界主设定')), '民俗应召回世界主设定');
  assert.ok(customRules.some(r => r.title.includes('世界规则')), '民俗应召回世界规则');
  const personRules = extractFormWorldbookRules(worldSources, '人物', 1, worldSources, '行商', new Set()).rules;
  assert.ok(personRules.some(r => r.title.includes('经济价格指南')), '人物应召回经济价格指南');
  assert.ok(personRules.some(r => r.title.includes('世界主设定')), '人物应召回世界主设定');
});

test('未点名当前聊天城市时，远方开放政体排在当前城市之前，物品也可借用种族与生态工艺土壤', async () => {
  const offSceneChains: AlchemyCausalChain[] = [{ id: 'dust', title: '扫帚与旧铜扣', nodes: [
    { id: 'n1', quote: '走廊积水里躺着一枚异纹铜扣', relation: '清扫时拾到旧物件', certainty: 'fact' },
  ] }];
  const sources = provider([
    worldbook(301, '[地区]白曜城', '路径：阿斯塔利亚大陆-白曜城', ['白曜城']),
    worldbook(302, '[地区]索伦蒂斯圣港', '路径：阿斯塔利亚大陆-索伦蒂斯圣港', ['圣港']),
    worldbook(110, '[种族]矮人', '矮人:\n  文化与传统: 精于精密发条与耐压铸件', ['矮人']),
  ]);
  const geo = {
    places: [
      { id: 'root', name: '大陆' },
      { id: 'north', name: '北城', parent: 'root' },
      { id: 'white', name: '白曜城', parent: 'root' },
      { id: 'port', name: '索伦蒂斯圣港', parent: 'root' },
    ],
  };
  const brief = await assembleAlchemyContext(sources, {
    chains: offSceneChains, namespace, shixiangForm: '人物',
    shixiangReality: { time: '复兴纪元490年', location: '阿斯塔利亚大陆-北城-城门' },
    geography: geo,
    shixiangDraw: { characterTier: 1, quality: 'common', random: { form: 0.1, quality: 0.1 } },
  });
  assert.match(brief, /禁止当作默认出生地、首造地或发生地/u);
  const anchors = JSON.parse(brief.split('\n').find(line => line.startsWith('事相时地核验：'))!.slice('事相时地核验：'.length));
  const northIdx = anchors.places.indexOf('阿斯塔利亚大陆-北城');
  const firstOpenIdx = anchors.places.findIndex((p: string) => p !== '阿斯塔利亚大陆-北城');
  assert.ok(firstOpenIdx >= 0 && firstOpenIdx < northIdx, `开放政体应排在当前城市之前: ${JSON.stringify(anchors.places)}`);

  const stage = expandShixiangStage({
    form: '物品',
    eligible: [worldbook(110, '[种族]矮人', '精于发条铸件', ['矮人'])],
    seedInput: 'item-race-soil',
    random: { form: 0.01, quality: 0.1 },
    paths: [],
  });
  assert.equal(stage.chosenSeedTitle, '矮人');
  assert.match(stage.inspirationLine, /非活体工艺、遗骸材料或流传典故/u);
  assert.match(stage.inspirationLine, /单轴遴选【物品种类大类】.*仅供参考，代表方向不代表确定内容/u);
});

test('人物与物品单轴池与民俗双骰子池完备且不含专名，世界书既有名人与在任席位禁区隔离私密正文', async () => {
  const {
    SHIXIANG_ITEM_CATEGORY_AXES,
    SHIXIANG_PERSON_IDENTITY_AXES,
    SHIXIANG_CUSTOM_CADENCES,
    SHIXIANG_CUSTOM_CONTENT_AXES,
    SHIXIANG_CUSTOM_TARGET_AXES,
  } = await import('../src/alchemy/shixiangAxes.ts');
  assert.equal(SHIXIANG_PERSON_IDENTITY_AXES.length, 47);
  assert.equal(SHIXIANG_ITEM_CATEGORY_AXES.length, 47);
  assert.equal(SHIXIANG_CUSTOM_CONTENT_AXES.length, 33);
  assert.equal(SHIXIANG_CUSTOM_TARGET_AXES.length, 32);
  assert.deepEqual(SHIXIANG_CUSTOM_CADENCES, ['一次性', '周期性', '持续性']);
  for (const row of [...SHIXIANG_PERSON_IDENTITY_AXES, ...SHIXIANG_ITEM_CATEGORY_AXES, ...SHIXIANG_CUSTOM_CONTENT_AXES, ...SHIXIANG_CUSTOM_TARGET_AXES]) {
    assert.match(row, /仅供参考，代表方向不代表确定内容/u);
    assert.doesNotMatch(row, /德鲁伊|鲁特琴|塔罗|紫杉|阿斯塔利亚|艾瑟嘉德/u);
  }
  assert.ok(SHIXIANG_ITEM_CATEGORY_AXES.some(row => row.includes('法杖与权杖')));
  assert.ok(SHIXIANG_ITEM_CATEGORY_AXES.some(row => row.includes('火器与爆破物')));
  assert.ok(SHIXIANG_ITEM_CATEGORY_AXES.some(row => row.startsWith('条约凭证与边界标志（') && row.includes('投降文书')));
  assert.ok(SHIXIANG_ITEM_CATEGORY_AXES.some(row => row.startsWith('亲密用品与情趣器具（')));
  assert.ok(SHIXIANG_PERSON_IDENTITY_AXES.some(row => row.includes('战俘、契约苦役与流放者')));
  assert.ok(SHIXIANG_PERSON_IDENTITY_AXES.some(row => row.startsWith('性工作与陪伴服务（') && row.includes('舞女') && row.includes('妓女')));
  assert.ok(SHIXIANG_CUSTOM_CONTENT_AXES.some(row => row.startsWith('亲密与情欲（')));
  assert.ok(SHIXIANG_CUSTOM_TARGET_AXES.some(row => row.startsWith('夜间娱乐与亲密服务从业者（')));
  assert.ok(SHIXIANG_CUSTOM_TARGET_AXES.some(row => row.startsWith('山区与地底群体（')));
  assert.doesNotMatch([...SHIXIANG_CUSTOM_CONTENT_AXES, ...SHIXIANG_CUSTOM_TARGET_AXES].join('\n'), /休沐|加冠|合谱|厌胜|择吉|鳞鳍族|花魁|钱庄/u);

  const writingDlc = worldbook(525197, '[WS][DLC][扩展][写作&出版扩展]写作协议(夜见哉川)', '文思属性 = floor((智力×2+精神)/3)');
  const writingPersonRules = extractFormWorldbookRules([writingDlc], '人物', 2, [writingDlc], '作家', new Set()).rules;
  assert.ok(writingPersonRules.some(rule => rule.title.includes('写作协议')));

  const sources = provider([
    worldbook(401, '[势力]奥瑞亚帝国', '统治者：奥瑞莉亚女皇\n奥瑞亚帝国位于东陆沿海，首府白曜城。', ['奥瑞亚帝国']),
    worldbook(402, '[人物]奥瑞莉亚', '姓名：奥瑞莉亚\n秘密习惯：夜里偷偷喂流浪猫', ['奥瑞莉亚']),
  ]);
  const brief = await assembleAlchemyContext(sources, {
    chains: [{ id: 'c', title: '海潮盐', nodes: [{ id: 'n1', quote: '码头的海风带咸味', relation: '盐货涨价', certainty: 'fact' }] }],
    namespace,
    shixiangForm: '人物',
    shixiangReality: { time: '复兴纪元490年', location: '阿斯塔利亚大陆-白曜城' },
    geography: { places: [{ id: 'r', name: '大陆' }, { id: 'w', name: '白曜城', parent: 'r' }] },
  });
  assert.match(brief, /既有名人与在任席位禁区/u);
  assert.match(brief, /奥瑞莉亚/u);
  assert.doesNotMatch(brief, /夜里偷偷喂流浪猫/u);
});
