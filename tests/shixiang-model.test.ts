import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeShixiangModelOutput, parseShixiangDocument } from '../src/alchemy/shixiangModel.ts';
import { buildShixiangPrompt, buildShixiangRepairPrompt, type ShixiangPromptInput } from '../src/alchemy/shixiangPrompts.ts';

const itemDoc = {
  title: '封槽旧剑', subtypes: ['武器', '剑'], intro: '一柄为寒地行军改制的轻剑。',
  dossier: { formFactor: '单手轻剑', use: '接触冷源时维持贴刃冰焰', effects: [{ name: '贴刃冰焰', trigger: '冷源', effect: '沿封槽留在剑身' }] },
  history: '军方采购遇冷，货箱被劈开，寒气第一次进入本地试装。',
  annals: [{ id: 'a1', period: '英雄纪元', title: '严查货运', change: '外来货物接受查验' }],
  hook: { title: '没有封槽的同批剑', clue: '另有一把剑没有封槽', action: '对照旧库器架', interest: '找到判别标准', entryId: 'a1' },
  fusion: [{ cardId: 'c1', contribution: '采购转向试装', target: 'a1' }],
  worldClaims: [{ claim: '第一次位面入侵在英雄纪元', sourceIds: ['w1'] }], uncertainties: [],
};

test('八类文档按冻结 form 解析，钩子必须指到年表', () => {
  const parsed = parseShixiangDocument(itemDoc, '物品');
  assert.equal(parsed.title, '封槽旧剑');
  assert.throws(() => parseShixiangDocument({ ...itemDoc, hook: { ...itemDoc.hook, entryId: 'a9' } }, '物品'), /钩子必须引用/u);
  assert.throws(() => parseShixiangDocument({ ...itemDoc, annals: [...itemDoc.annals, { ...itemDoc.annals[0] }] }, '物品'), /年表节点 ID 重复/u);
  assert.throws(() => parseShixiangDocument(itemDoc, '人物'), /identity/u);
});

test('生物与地点档案可略去不适用的种群或入口栏目', () => {
  const animal = parseShixiangDocument({ ...itemDoc, dossier: {
    template: 'individual', recognition: '极夜里显出翼骨上的三圈月光', survival: '住在退潮后的位面罅隙',
  } }, '生物');
  assert.equal(animal.dossier.population, undefined);
  const place = parseShixiangDocument({ ...itemDoc, dossier: {
    template: 'ruin', geography: '苍白海底', definingFeature: '覆于海床下的古海门',
  } }, '地点');
  assert.equal(place.dossier.access, undefined);
});

test('生成提示只拼当前大类，控制字段与每张卡都进入输入', () => {
  const prompt = buildShixiangPrompt({
    form: '物品', quality: 'unique', powerGrade: 'legend', price: 900,
    cards: [{ cardId: 'c1', category: '物件', name: '旧币', tags: ['物件通名', '凭据'], effect: '一场未清的账' }],
    worldBrief: '英雄纪元，金谷城尚未定建城年代。',
  });
  assert.match(prompt.system, /物品:/u);
  assert.doesNotMatch(prompt.system, /组织:/u);
  assert.match(prompt.system, /"quality":"唯一"/u);
  assert.match(prompt.system, /"price":900/u);
  assert.match(prompt.user, /"cardId": "c1"/u);
  assert.match(prompt.user, /金谷城/u);
});

test('组织和民俗按本炉纪元取材，日文原稿和返修仍采用对应的时代条件', () => {
  const input: ShixiangPromptInput = {
    form: '组织', quality: 'common', powerGrade: 'common', price: 0,
    cards: [{ cardId: 'c1', category: '人物', name: '旅行者', tags: [] }],
    worldBrief: '事相纪元史料：[{ "sourceId":"wb:61", "content":"最早的精灵文明开始建立" }]\n无关补充',
    chronology: { mainEra: '神明纪元', eras: ['神明纪元'], source: 'draw' },
  };
  const early = buildShixiangPrompt(input, true).system;
  assert.match(early, /主纪元 神明纪元.*早期聚落、血缘或师徒/u);
  assert.doesNotMatch(early, /主纪元 复兴纪元|人类可量产的制式魔导产业/u);
  const late = buildShixiangPrompt({
    ...input, form: '民俗',
    chronology: { mainEra: '复兴纪元', eras: ['英雄纪元', '复兴纪元'], source: 'draw' },
  }).system;
  assert.match(late, /主纪元 复兴纪元.*行业发展、商路人口流动/u);
  assert.match(late, /相邻取材纪元 英雄纪元.*逃亡、互助、迎接归人/u);
  const repair = buildShixiangRepairPrompt(input, { error: '核对年代', draft: '{}', material: 'chronology' }, true);
  assert.match(repair, /主纪元 神明纪元.*早期聚落/u);
  assert.match(repair, /事相纪元史料：.*wb:61/u);
  assert.doesNotMatch(repair, /无关补充/u);
});

test('八类事相的初稿和返修使用对应品质，优先让阿斯塔利亚设定形成故事', () => {
  const examples = [
    ['人物', '第一层级 · 普通', '第六层级 · 神话'],
    ['物品', '材料和功用可以寻常', '拥有或能接通何种非凡力量'],
    ['民俗', '日常惯例的行为可以简单', '这项习俗本身承载的神话记忆'],
    ['仪式', 'I普通 · 施行后产生一项可察觉的轻微表层变化', '仪式成功后哪项世界规则在何种边界内实质改变'],
    ['信仰', '由一群人的日常经验形成', '鼎盛时有举足轻重的信众规模与传播范围'],
    ['组织', '成员聚在一起做成当地确有需要的一件事', '组织自身拥有大陆主要势力无法轻视的超凡实力'],
    ['生物', '一项容易观察的能力或习性', '生命自身具有神话量级的超凡能力'],
    ['地点', '有一个可亲见的生活或地理特征', '地点本身拥有神话量级的力量、奇观或遗产'],
  ] as const;
  for (const [form, ordinary, mythic] of examples) {
    const common = {
      form, quality: 'common', powerGrade: 'common', price: 0, cards: [],
      worldBrief: '事相纪元史料：测试史料。族群能力会改变此地的生活方式。',
    } satisfies ShixiangPromptInput;
    const unique = { ...common, quality: 'unique', powerGrade: 'myth' } satisfies ShixiangPromptInput;
    for (const japaneseDraft of [false, true]) {
      const plain = buildShixiangPrompt(common, japaneseDraft);
      const advanced = buildShixiangPrompt(unique, japaneseDraft);
      assert.ok(plain.system.includes(ordinary) && !plain.system.includes(mythic), form);
      assert.ok(advanced.system.includes(mythic) && !advanced.system.includes(ordinary), form);
      assert.equal(advanced.system.match(/沿革写作总纲/gu)?.length, 1, form);
      assert.match(advanced.system, /从阿斯塔利亚的世界条件出发/u, form);
      assert.match(advanced.system, /寻常行当、通用货物、贸易与办事流程只用于简短交代必要背景/u, form);
      const repair = buildShixiangRepairPrompt(unique, { error: '核对沿革', draft: '{}', material: 'chronology' }, japaneseDraft);
      assert.ok(repair.includes(mythic) && !repair.includes(ordinary), form);
      assert.match(repair, /保留原文中真正改变历史的阿斯塔利亚条件/u, form);
      assert.match(repair, /保留其不可复制的实际来历或条件/u, form);
      assert.doesNotMatch(plain.system, /高阶品质核对/u, form);
      for (const prompt of [advanced.system, repair]) {
        if (form === '人物' || form === '物品') {
          assert.doesNotMatch(prompt, /高阶品质核对/u, form);
        } else if (form === '民俗') {
          assert.match(prompt, /实行方式简练，群体增益按世界书已有规则判断/u);
        } else {
          assert.match(prompt, /事相自身实际能做什么，沿革写清它凭这种力量改变了什么/u, form);
        }
      }
      if (form === '仪式') assert.match(advanced.system, /非战斗基础需求 15000，基础 DC 40，数月至数年准备/u);
    }
  }
});

test('八类生成提示各自只装配当前分支与对应档案字段', () => {
  const forms = ['人物', '物品', '民俗', '仪式', '信仰', '组织', '生物', '地点'] as const;
  for (const form of forms) {
    const prompt = buildShixiangPrompt({
      form, quality: 'common', powerGrade: 'common', price: 100,
      cards: [{ cardId: 'c1', category: '物件', name: '旧币', tags: ['物件通名', '凭据'] }], worldBrief: '',
    });
    for (const branch of forms) {
      const label = branch === '人物' || branch === '民俗' || branch === '仪式' || branch === '信仰' || branch === '组织' ? branch + '事相' : branch;
      const heading = new RegExp(`\\n${label}:`, 'u');
      if (branch === form) assert.match(prompt.system, heading);
      else assert.doesNotMatch(prompt.system, heading, `${form} 不应装配 ${branch}`);
    }
    assert.match(prompt.system, /"dossier":\{/u);
    assert.match(prompt.user, /"cardId": "c1"/u);
  }
});

test('dossier 形状提示使用真实类型，不是全部字符串占位', () => {
  const base: Omit<Parameters<typeof buildShixiangPrompt>[0], 'form'> = { quality: 'common', powerGrade: 'common', price: 100, cards: [{ cardId: 'c1', category: '物件', name: '旧币', tags: [] }], worldBrief: '' };
  const item = buildShixiangPrompt({ ...base, form: '物品' });
  assert.match(item.system, /"effects":\[\{"name":""/u);
  const ritual = buildShixiangPrompt({ ...base, form: '仪式' });
  assert.match(ritual.system, /"steps":\[\{"title":""/u);
  const creature = buildShixiangPrompt({ ...base, form: '生物' });
  assert.match(creature.system, /"habitats":\[""\]/u);
  const person = buildShixiangPrompt({ ...base, form: '人物' });
  assert.match(person.system, /"relationships":\[""\]/u);
});

test('人物新档字段可解析：anchorId、性格、短资料与年表时地', () => {
  const person = {
    title: '艾妲·维尔', subtypes: ['地方记录者'], intro: '她在涨水前改了渡船的赊账记法，让一时交不出船钱的人也能渡河。',
    dossier: { identity: '下桥街渡运杂货店的店员', anchorId: 'a2', encounter: '在渡口报出货名，她会从被雨浸软的纸里翻出收货人那一联。', disposition: '担心欠债的邻居被当众议论。核对账目时，她习惯只念货名，把人名留在折页里。', profile: { species: '人类', ageAtAnchor: '三十一岁', lifeTier: '第四层级' }, relationships: ['对岸药铺的学徒最先接受这张票。'], whereabouts: '471年涨水前可在渡口找到本人。' },
    history: '复兴纪元470年的洪水冲垮了下桥街的收货棚。她搬着账盒到渡口收账，后来用折页收货票让交不出票款的人也能渡船。',
    annals: [{ id: 'a1', period: '复兴纪元470年', era: '复兴纪元', start: '复兴纪元470年', place: '阿斯塔利亚大陆 · 奥古斯提姆帝国 · 艾瑟嘉德 · 下桥街', title: '涨水后收账', change: '洪水毁了收货棚，艾妲改在渡口替店里收账。' }, { id: 'a2', period: '复兴纪元471年', era: '复兴纪元', start: '复兴纪元471年', place: '艾瑟嘉德 · 下桥街渡口', title: '折页收货票', change: '她登记物资作押，让交不出票款的人搭上渡船。' }],
    hook: { title: '第一张折页收货票', clue: '先验押物的船工可能还没决定收谁的票。', action: '到渡口问船工能否见证折页票第一次交割。', interest: '同一件押物在两岸归谁。', entryId: 'a2' },
    fusion: [{ cardId: 'c1', target: '收货票外沿', contribution: '保留核对位置。' }], worldClaims: [], uncertainties: [],
  };
  const parsed = parseShixiangDocument(person, '人物');
  assert.equal(parsed.dossier.anchorId, 'a2');
  assert.equal((parsed.dossier.profile as Record<string, unknown>).species, '人类');
  assert.equal((parsed.dossier.disposition as string).length > 0, true);
});

test('人物提示词按层级和唯一品质动态装配：低层不带登神与stats模板，唯一第一层要求极度特殊', () => {
  const baseCards = [{ cardId: 'c1', category: '物件', name: '旧币', tags: ['凭据'] }];
  const tier1Unique = buildShixiangPrompt({
    form: '人物', quality: 'unique', powerGrade: 'common', characterTier: 1, price: 0,
    cards: baseCards, worldBrief: '测试摘录',
  });
  assert.doesNotMatch(tier1Unique.system, /"price":0/u);
  assert.doesNotMatch(tier1Unique.system, /"stats":\{"attributes"/u);
  assert.doesNotMatch(tier1Unique.system, /登神阶序/u);
  assert.match(tier1Unique.system, /唯一品质（unique）专项约束/u);
  assert.match(tier1Unique.system, /即便为第一层级的普通人/u);
  assert.match(tier1Unique.system, /禁止生硬照搬因果卡名称/u);
  assert.match(tier1Unique.system, /玩家并未拥有、装备或收编它/u);

  const tier7 = buildShixiangPrompt({
    form: '人物', quality: 'unique', powerGrade: 'myth', characterTier: 7, price: 0,
    cards: baseCards, worldBrief: '测试摘录',
  });
  assert.match(tier7.system, /第七层级 · Lv\.25/u);
  assert.match(tier7.system, /新晋神明/u);
  assert.doesNotMatch(tier7.system, /"kind":"domain"/u);
  assert.match(tier7.system, /可以先领悟第二道法则，神国仍未开辟/u);
});

test('人物四至六层各自装配登神规则与对应等级示例', () => {
  const stages = [
    { tier: 4, grade: 'epic', level: 13, rule: /一至三个 element[\s\S]*要素被动生效，无主动消耗/u, later: /各 25%|各 50%/u },
    { tier: 5, grade: 'legend', level: 17, rule: /各 25%/u, later: /各 50%/u },
    { tier: 6, grade: 'myth', level: 21, rule: /各 50%[^\n]*每场战斗限用一次/u, later: /确已开辟才填一个 domain/u },
  ] as const;
  for (const { tier, grade, level, rule, later } of stages) {
    const { system } = buildShixiangPrompt({
      form: '人物', quality: grade, powerGrade: grade, characterTier: tier, price: 0, cards: [], worldBrief: '',
    });
    assert.match(system, rule);
    assert.doesNotMatch(system, later);
    assert.match(system, new RegExp(`"level":${level},`, 'u'));
  }
});

test('归一化兜底中英阶段别名、空数组占位与字符串等级，非人物唯一也带专项约束', () => {
  const messyPerson = {
    title: '林恩', subtypes: '行会木匠、水闸修补', intro: '他把每块坏闸板的年份刻在门框内侧。',
    dossier: {
      identity: '北城水闸的常驻木匠', encounter: '在雨季闸门旁总能看到他带着角尺巡检。',
      anchorId: 'a2',
      profile: { species: '人类', occupation: '木匠', level: '2', lifeTier: '第 一 层 级', appearance: '', clothing: null },
      relationships: [''],
      uniqueReason: '',
    },
    history: '他从早年随父修船起步，经历河道改建后独守闸房至今。',
    annals: [
      { id: 'a0', stage: '出生', period: '450年', start: '复兴纪元450年', place: '阿斯塔利亚大陆-北城', title: '出生', change: '生于北城河工之家', people: [''] },
      { id: 'a1', stage: '成长', period: '466年', start: '复兴纪元466年', place: '阿斯塔利亚大陆-北城', title: '学艺', change: '跟随行会老师傅学习榫卯防水' },
      { id: 'a2', stage: 'turning_point', period: '479年', start: '复兴纪元479年', place: '阿斯塔利亚大陆-北城', title: '独修北闸', change: '大汛期冒雨抢修北闸免于决堤' },
      { id: 'a3', stage: '在世', period: '490年', start: '复兴纪元490年', place: '阿斯塔利亚大陆-北城', title: '近况', change: '仍在闸房值守并带两名学徒' },
    ],
    hook: { title: '失踪的旧闸尺', clue: '门框上少了一段四七九年的刻度。', action: '去北闸棚屋看门框', interest: '当年替工者是谁', entryId: 'a2', place: '' },
    fusion: [{ cardId: 'c1', contribution: '旧木尺成为修闸线索', target: 'a2' }],
    worldClaims: [], uncertainties: [''], extraSections: null,
  };
  const parsed = parseShixiangDocument(messyPerson, '人物');
  assert.deepEqual(parsed.subtypes, ['行会木匠', '水闸修补']);
  assert.deepEqual(parsed.annals.map(n => n.stage), ['birth', 'development', 'turning-point', 'last-record']);
  assert.equal(parsed.annals[0]?.era, '复兴纪元');
  assert.equal((parsed.dossier.profile as { level: number; lifeTier: string }).level, 2);
  assert.equal((parsed.dossier.profile as { level: number; lifeTier: string }).lifeTier, '第一层级');

  const uniquePlace = buildShixiangPrompt({
    form: '地点', quality: 'unique', powerGrade: 'rare', price: 0,
    cards: [{ cardId: 'c1', category: '地点', name: '北闸', tags: ['河工'] }], worldBrief: '北城水系',
  });
  assert.match(uniquePlace.system, /唯一品质（unique）专项约束/u);
  assert.match(uniquePlace.system, /"uniqueReason":""/u);
  assert.match(uniquePlace.system, /玩家来到这里才可能见到、进入或查清的事/u);
});

test('非严格模型兼容：剥离多余键、对象化字符串数组、纪元补全、地名分隔符与技能装备字符串转换', () => {
  const relaxed = {
    title: '闸房记',
    extraNote: '模型额外附带的说明字段',
    subtypes: [{ name: '民俗' }, { title: '河工行会' }],
    intro: '水闸木牌上刻着历代修工的名字。',
    dossier: {
      practice: '每年汛前在北闸门框刻上一道水尺线。',
      participants: '北城河工行会工匠',
      occasion: '每年立夏首轮汛期前',
      placeScope: '阿斯塔利亚大陆-北城-北闸',
      currentPractice: '至今北闸值守仍沿用这套刻度。',
      extraDossierField: 123,
    },
    history: '从北闸建闸起，河工们便在汛前刻尺记水。',
    annals: [
      { id: 'a0', stage: 'origin', period: '复兴纪元450年', era: '复兴纪元', start: '450年', place: '阿斯塔利亚大陆 · 北城 > 北闸', title: '立规', change: '初立汛前刻尺之俗', people: [{ name: '林恩' }], comment: '附加说明' },
      { id: 'a1', stage: 'development', period: '复兴纪元466年', era: '复兴纪元', start: '466年', place: '阿斯塔利亚大陆 • 北城 ＞ 北闸', title: '扩修', change: '河工行会统一尺度' },
      { id: 'a2', stage: 'turning-point', period: '复兴纪元479年', era: '复兴纪元', start: '479年', place: '阿斯塔利亚大陆/北城/北闸', title: '定例', change: '大汛守闸后列为正式条规' },
      { id: 'a3', stage: 'last-record', period: '复兴纪元490年', era: '复兴纪元', start: '490年', place: '阿斯塔利亚大陆-北城-北闸', title: '近况', change: '北闸值守仍在门框添刻水线' },
    ],
    hook: { title: '门框新痕', clue: '最下面多出一道未署名的浅痕。', action: '去闸房查看', interest: '是谁新刻的尺线', entryId: 'a2', extraHook: true },
    fusion: [
      { cardId: 'c1', contribution: '旧闸尺提供刻度由来', target: 'annals', extraFusion: 1 },
      { cardId: 'c1', contribution: '门框刻痕印证守闸传统', target: 'hook' },
    ],
    worldClaims: [{ claim: '北城每逢夏季易发汛潮', sourceIds: [{ sourceId: 'worldbook:北城志:12' }], confidence: 'high' }],
    uncertainties: [{ text: '首任刻尺人姓氏未明' }],
    extraSections: [{ title: '附录', content: '闸工口诀一段。', order: 1 }],
  };
  const parsed = parseShixiangDocument(relaxed, '民俗');
  assert.deepEqual(parsed.subtypes, ['民俗', '河工行会']);
  assert.equal('extraNote' in parsed, false);
  assert.equal(parsed.annals[0]?.start, '复兴纪元450年');
  assert.equal(parsed.annals[0]?.place, '阿斯塔利亚大陆-北城-北闸');
  assert.equal(parsed.annals[1]?.place, '阿斯塔利亚大陆-北城-北闸');
  assert.equal(parsed.annals[2]?.place, '阿斯塔利亚大陆-北城-北闸');
  assert.deepEqual(parsed.annals[0]?.people, ['林恩']);
  assert.equal(parsed.fusion.length, 1);
  assert.match(parsed.fusion[0]?.contribution ?? '', /旧闸尺提供刻度由来/u);
  assert.match(parsed.fusion[0]?.contribution ?? '', /门框刻痕印证守闸传统/u);
  assert.deepEqual(parsed.worldClaims[0]?.sourceIds, ['worldbook:北城志:12']);
  assert.deepEqual(parsed.uncertainties, ['首任刻尺人姓氏未明']);
  const compact = parseShixiangDocument({ ...relaxed, dossier: {
    ...relaxed.dossier, circulationStatus: '不明', gathering: null,
    groupBenefit: { kind: 'status', name: '不完整的效果' },
  } }, '民俗');
  assert.equal(compact.dossier.circulationStatus, undefined);
  assert.equal(compact.dossier.gathering, undefined);
  assert.equal(compact.dossier.groupBenefit, undefined);

  const customAliasesAndPlaceholders = parseShixiangDocument({ ...relaxed, dossier: {
    ...relaxed.dossier,
    circulationStatus: '仍在流传',
    gathering: { attendance: '无', location: '不适用', duration: '暂无' },
    groupBenefit: { kind: 'situational', name: '无', recipients: '不适用', trigger: '无', effect: '没有' },
  } }, '民俗');
  assert.equal(customAliasesAndPlaceholders.dossier.circulationStatus, '仍在实行');
  assert.equal(customAliasesAndPlaceholders.dossier.gathering, undefined);
  assert.equal(customAliasesAndPlaceholders.dossier.groupBenefit, undefined);

  const personWithStringGear = {
    title: '林恩', subtypes: ['木匠'], intro: '他守在北闸旁修补每一块松动的闸板。',
    dossier: {
      identity: '北城水闸的常驻木匠', anchorId: 'a2',
      encounter: '雨夜拎着角尺与油灯巡看北闸水线。',
      profile: {
        species: '人类', occupation: '木匠', level: '3', lifeTier: '第一层级',
        stats: {
          attributes: {
            strength: { base: '4', allocated: '1' },
            dexterity: { base: '3', allocated: '1' },
            constitution: { base: '4', allocated: '0' },
            intelligence: { base: '4', allocated: '0' },
            spirit: { base: '3', allocated: '0' },
          },
          resourceMultipliers: { hp: '1', mpSp: '1' },
        },
      },
      abilities: ['听水辨压：能从闸板声分辨上游来水是否夹泥沙'],
      gear: ['黄铜折尺'],
    },
    history: '他从早年学艺起便常驻北闸修板测水。',
    annals: [
      { id: 'a0', stage: 'birth', period: '复兴纪元450年', era: '复兴纪元', start: '450年', place: '阿斯塔利亚大陆-北城', title: '出生', change: '生于北城河工之家' },
      { id: 'a1', stage: 'development', period: '复兴纪元466年', era: '复兴纪元', start: '466年', place: '阿斯塔利亚大陆-北城', title: '学艺', change: '随老师傅习得水闸榫卯' },
      { id: 'a2', stage: 'turning-point', period: '复兴纪元479年', era: '复兴纪元', start: '479年', place: '阿斯塔利亚大陆-北城', title: '守闸', change: '大汛夜独撑北闸免于决口' },
      { id: 'a3', stage: 'last-record', period: '复兴纪元490年', era: '复兴纪元', start: '490年', place: '阿斯塔利亚大陆-北城', title: '近况', change: '仍在北闸值守修板' },
    ],
    hook: { title: '北闸旧尺', clue: '铜尺折角刻着旧年水位。', action: '到北闸询问林恩', interest: '当年上游溃堤真相', entryId: 'a2' },
    fusion: [{ cardId: 'c1', contribution: '旧木尺成为修闸线索', target: 'a2' }],
    worldClaims: [], uncertainties: [],
  };
  const parsedPerson = parseShixiangDocument(personWithStringGear, '人物');
  assert.deepEqual(parsedPerson.dossier.abilities, [{ name: '听水辨压', quality: 'common', effect: '能从闸板声分辨上游来水是否夹泥沙' }]);
  assert.deepEqual(parsedPerson.dossier.gear, [{ name: '黄铜折尺', quality: 'common', effect: '黄铜折尺' }]);
  assert.equal((parsedPerson.dossier.profile as { stats: { attributes: { strength: { base: number; allocated: number } } } }).stats.attributes.strength.base, 4);
  assert.equal((parsedPerson.dossier.profile as { stats: { attributes: { strength: { base: number; allocated: number } } } }).stats.attributes.strength.allocated, 1);

  const ritualNoTools = {
    title: '闸前口誓', subtypes: '行会誓约、水工礼俗、地方见证、防洪盟约、季节规矩、口头仪轨',
    intro: '水工每次大汛前在北闸石阶上念的口头誓词。',
    dossier: {
      purpose: '让新入行的闸工当众领受汛期守闸职责',
      requirements: '须有两年以上值守经验的老闸工见证',
      tools: null,
      steps: [{ title: '立誓', actor: null, action: '面向闸口水位线念完三句誓词', condition: null }],
      result: '获得北闸夜班钥匙的交接资格',
    },
    history: '自北城修闸以来便只凭口誓不另摆祭器。',
    annals: [
      { id: 'a0', stage: 'origin', era: '复兴', start: '约复兴纪元450年', place: '阿斯塔利亚大陆-北城', title: '定誓', change: '河工口头立誓成例' },
      { id: 'a1', stage: 'turning-point', era: '复兴纪元', start: '复兴纪元 468 年', place: '阿斯塔利亚大陆-北城', title: '省器', change: '删去摆设酒器仅留口誓' },
      { id: 'a2', stage: 'last-record', era: '复兴纪元', start: '复兴纪元490年', end: '至今', place: '阿斯塔利亚大陆-北城', title: '沿用', change: '至今仍行此简化口誓' },
    ],
    hook: { title: '失传誓词第三句', clue: '老闸工只教前两句。', action: '去闸房听夜班交接', interest: '第三句为何被略去', entryId: 'a1' },
    fusion: [{ cardId: 'c1', contribution: '闸尺象征', target: 'a0' }],
    worldClaims: [], uncertainties: [],
  };
  const parsedRitual = parseShixiangDocument(ritualNoTools, '仪式');
  assert.deepEqual(parsedRitual.dossier.tools, []);
  assert.deepEqual(parsedRitual.dossier.consumed, []);
  assert.equal(parsedRitual.annals[0]?.era, '复兴纪元');
  assert.equal(parsedRitual.annals[0]?.start, '复兴纪元450年');
  assert.equal(parsedRitual.annals[0]?.period, '复兴纪元450年');
  assert.equal(parsedRitual.annals[1]?.start, '复兴纪元468年');
  assert.equal(parsedRitual.annals[2]?.end, undefined);

  const aliasPerson = {
    ...personWithStringGear,
    dossier: {
      ...personWithStringGear.dossier,
      profile: { species: '人类', occupation: '木匠', level: 5, lifeTier: '2阶' },
      abilities: [{ name: '测水', quality: '常见', description: '观水流定闸板厚薄' }],
      gear: [{ name: '铁尺', summary: '刻有旧水位的尺子' }],
    },
  };
  const parsedAliasPerson = parseShixiangDocument(aliasPerson, '人物');
  assert.equal((parsedAliasPerson.dossier.profile as { lifeTier: string }).lifeTier, '第二层级');
  assert.deepEqual(parsedAliasPerson.dossier.abilities, [{ name: '测水', quality: 'common', effect: '观水流定闸板厚薄' }]);
  assert.deepEqual(parsedAliasPerson.dossier.gear, [{ name: '铁尺', quality: 'common', effect: '刻有旧水位的尺子' }]);

  const structuredPerson = {
    ...personWithStringGear,
    dossier: {
      ...personWithStringGear.dossier,
      abilities: [{
        name: '盲目辨香',
        quality: '优良',
        type: '被动',
        consume: '无',
        tags: ['[被动]', '生活'],
        effects: [{ name: '手抄辨味', effect: '靠嗅觉与指腹分辨常见纸浆掺假比例（非战斗）' }],
        description: '师父当年罚站晒纸房逼出的笨功夫，左眼畏光后反倒更灵了。',
        detail: '抄纸行当老练手艺',
      }],
      gear: [{
        name: '海盐苔藓墨盒',
        quality: 'common',
        kind: '工具',
        cost: '墨水消耗',
        tags: '日常, 防潮',
        effects: ['防雾封墨: 涂抹封口后在海风湿季七日不结块'],
        lore: '锡盒边缘磨出三道凹痕，盖内压着半片干枯石蕊。',
      }],
    },
  };
  const parsedStructured = parseShixiangDocument(structuredPerson, '人物');
  assert.deepEqual(parsedStructured.dossier.abilities, [{
    name: '盲目辨香',
    quality: 'fine',
    kind: '被动',
    cost: '无',
    tags: ['被动', '生活'],
    effects: ['手抄辨味: 靠嗅觉与指腹分辨常见纸浆掺假比例（非战斗）'],
    effect: '手抄辨味: 靠嗅觉与指腹分辨常见纸浆掺假比例（非战斗）',
    lore: '师父当年罚站晒纸房逼出的笨功夫，左眼畏光后反倒更灵了。',
    detail: '抄纸行当老练手艺',
  }]);
  assert.deepEqual(parsedStructured.dossier.gear, [{
    name: '海盐苔藓墨盒',
    quality: 'common',
    kind: '工具',
    cost: '墨水消耗',
    tags: ['日常', '防潮'],
    effects: ['防雾封墨: 涂抹封口后在海风湿季七日不结块'],
    effect: '防雾封墨: 涂抹封口后在海风湿季七日不结块',
    lore: '锡盒边缘磨出三道凹痕，盖内压着半片干枯石蕊。',
  }]);
});

test('物品提示词覆盖非活万物边界与多事件因果咬合，新扩展档案支持宽松归一化与向下兼容', () => {
  const prompt = buildShixiangPrompt({
    form: '物品', quality: 'legend', powerGrade: 'legend', price: 0,
    cards: [{ cardId: 'c1', category: '物件', name: '裂口铜铃', tags: ['旧物'] }],
    worldBrief: '阿斯塔利亚大陆-白曜城',
  });
  assert.equal(prompt.system.match(/\n物品:/gu)?.length, 1);
  assert.match(prompt.system, /物品包含人工造物、魔导器、自然残留及其他非活的实物/u);
  assert.match(prompt.system, /先决定它曾让谁见到、保存或接触到什么/u);
  assert.match(prompt.system, /器物可以缓慢流传或几经易手/u);
  assert.match(prompt.system, /versions、appraisal 与铭文栏省略/u);
  assert.match(prompt.system, /交稿前核对正文纪年、年表与探索线索/u);
  assert.match(prompt.system, /change 每行建议约 48 字以内[^\n]+最多 160 字/u);
  assert.match(prompt.system, /《经济价格指南》对应势力的实体货币/u);
  assert.match(prompt.system, /<STORYTELLING_STYLE>/u);
  assert.doesNotMatch(prompt.system, /"versions":|"appraisal":|"custodians":|"inscription":/u);
  assert.doesNotMatch(prompt.system, /手摇风琴|停尸房铜钩|封蜡盐饼|单手剑/u);
  assert.match(prompt.system, /史诗\/传说\/神话至多 3 条/u);
  assert.match(prompt.system, /7200–25000 MP\/SP/u);
  assert.match(prompt.system, /"specs":\{"category":""/u);
  assert.match(prompt.system, /"lore":""/u);

  const richItem = {
    title: '潮声八音盒',
    subtypes: ['乐器', '魔导发条'],
    intro: '一只在湿季才会走音的黄铜发条盒，先后经手过船医、税吏与旧书商。',
    dossier: {
      identity: '藏着双层音梳与暗槽的船用报潮八音盒。',
      encounter: '盒盖铜绿间嵌着一道盐霜细线，拨动发条时先响三声极轻的咔哒。',
      specs: {
        category: '魔导乐器',
        statLine: '非战斗器物',
        cost: '每七日上弦一次',
        valuation: '420Z 珍珠币',
        certification: '无徽记 · 灰市流通',
        material: '黄铜、黑檀木、两枚残损风晶音片',
        currentState: '尚存 · 第七音齿崩缺',
      },
      tags: '乐器, 报潮, [防潮]',
      inscription: '潮退不记归帆，唯留铜齿数寒。',
      effects: ['湿潮报时: 空气含盐湿度升高时自动改奏低三度短音'],
      lore: '底板内侧用针尖刻着三道不同笔迹的港口缩写，最末一笔被红蜡盖去半截。',
      craft: '原由索伦蒂斯修船匠拼接报时音梳，风晶碎片系后期私嵌。',
      versions: ['早期手摇铜盒: 仅用纯铜簧片，无报潮反应'],
      custodians: ['修船匠塔尔：造出原盒作女儿嫁妆', '税吏布伦：抵债扣下并私刻暗槽'],
      distribution: '常在港口典当铺与旧货摊私下转手。',
      appraisal: '真品第七音齿留有冷焊锡点，后世仿品音梳齐整却无盐蚀斑。',
      wearOrStorage: '现封在油纸盒内，置放潮湿甲板半月仍能走动。',
      taboo: '连续逆转上弦会震碎内侧残损风晶。',
    },
    history: '最初只是嫁妆铜盒，后来因抵债进入税棚，又在海上风波里充当密信匣，最后流落书肆柜底。',
    annals: [
      { id: 'a0', stage: '起源', era: '复兴纪元', start: '310年', place: '阿斯塔利亚大陆-东陆-索伦蒂斯王国-圣港', title: '嫁妆初制', change: '修船匠以旧铜料拼出八音盒' },
      { id: 'a1', stage: '转折', era: '复兴纪元', start: '342年', place: '阿斯塔利亚大陆-东陆-索伦蒂斯王国-圣港', title: '抵债改槽', change: '税吏收缴后在底板凿出暗槽藏单据' },
      { id: 'a2', stage: '至今', era: '复兴纪元', start: '488年', place: '阿斯塔利亚大陆-东陆-索伦蒂斯王国-圣港', title: '旧书铺存', change: '音齿缺一，如今收在圣港旧书摊木柜里' },
    ],
    hook: { title: '第七音齿的锡点', clue: '谁在四世纪中叶重新焊过这枚音齿。', action: '去圣港旧船坞查修械底册。', interest: '暗槽里原本压着哪张货单。', entryId: 'a1' },
    fusion: [{ cardId: 'c1', contribution: '铜齿缺损引发音调错位', target: 'a1' }],
    worldClaims: [],
    uncertainties: [],
  };
  const parsed = parseShixiangDocument(richItem, '物品');
  assert.equal(parsed.dossier.inscription, undefined);
  assert.equal(parsed.dossier.formFactor, '魔导乐器');
  assert.equal(parsed.dossier.use, '藏着双层音梳与暗槽的船用报潮八音盒。');
  assert.deepEqual(parsed.dossier.tags, ['乐器', '报潮', '防潮']);
  assert.deepEqual(parsed.dossier.effects, [{ name: '湿潮报时', trigger: '使用或触发时', effect: '空气含盐湿度升高时自动改奏低三度短音' }]);
  assert.deepEqual(parsed.dossier.versions, [{ name: '早期手摇铜盒', detail: '仅用纯铜簧片，无报潮反应' }]);
  assert.equal((parsed.dossier.custodians as string[]).length, 2);
});

test('器物品质指引保留第六档强度，构思不复用水文图的现成情节', () => {
  for (const powerGrade of ['common', 'myth'] as const) {
    const { system } = buildShixiangPrompt({
      form: '物品', quality: 'unique', powerGrade, price: 0, cards: [], worldBrief: '',
    });
    assert.doesNotMatch(system, /神话水文图|泉水并把图收入宝库/u);
    assert.match(system, /唯一品质说明特殊性，实际强度由 powerGrade 决定/u);
    if (powerGrade === 'myth') assert.match(system, /第六强度档，先定一项让这份强度成立的实际能力/u);
  }
});

test('六类档案保留各自的百科 Skill，生物与地点也接入同一个沿革总纲', () => {
  const skillForms = ['人物', '物品', '民俗', '仪式', '信仰', '组织'] as const;
  for (const form of skillForms) {
    const prompt = buildShixiangPrompt({
      form, quality: 'rare', powerGrade: 'rare', price: 0,
      cards: [{ cardId: 'c1', category: '物件', name: '旧铜扣', tags: ['旧物'] }],
      worldBrief: '测试摘录',
    });
    assert.match(prompt.system, new RegExp(`# 伊雍事相百科编写 Skill · ${form}`, 'u'), form);
    assert.match(prompt.system, /禁止原地重演聊天剧情/u, form);
    assert.match(prompt.system, /无主纪元时依玩家方向、核定史实和藏品自身情况选择时代/u, form);
    assert.match(prompt.system, /沿革写作总纲/u, form);
    assert.doesNotMatch(prompt.system, /通用叙事风格与演化底座/u, form);
    assert.equal(prompt.system.match(/<STORYTELLING_STYLE>/gu)?.length, 1, form);
    assert.match(prompt.system, /《经济价格指南》对应势力的实体货币/u, form);
    assert.match(prompt.system, /书吏、文吏.*→书记员/u, form);
    assert.match(prompt.system, /<STORYTELLING_STYLE>/u, form);
  }
  const legacyForms = ['生物', '地点'] as const;
  for (const form of legacyForms) {
    const prompt = buildShixiangPrompt({
      form, quality: 'rare', powerGrade: 'rare', price: 0,
      cards: [{ cardId: 'c1', category: '物件', name: '旧铜扣', tags: ['旧物'] }],
      worldBrief: '测试摘录',
    });
    assert.match(prompt.system, /通用事相协议（生物、地点复用）/u, form);
    assert.match(prompt.system, /<STORYTELLING_STYLE>/u, form);
    assert.match(prompt.system, /沿革写作总纲/u, form);
    assert.doesNotMatch(prompt.system, /题眼参考|短句节奏与质感拆开|600–950 字/u, form);
    assert.match(prompt.system, /书吏、文吏.*→书记员/u, form);
  }
  const itemPrompt = buildShixiangPrompt({
    form: '物品', quality: 'common', powerGrade: 'common', price: 0,
    cards: [{ cardId: 'c1', category: '物件', name: '扫帚', tags: ['日常'] }], worldBrief: '',
  });
  assert.doesNotMatch(itemPrompt.system, /650–1,050 字|题眼参考/u);
  assert.match(itemPrompt.system, /其余用身份代称/u);
  assert.match(itemPrompt.system, /直接省略此项且不要写“无”/u);
  const personPrompt = buildShixiangPrompt({
    form: '人物', quality: 'rare', powerGrade: 'rare', price: 0, characterTier: 1,
    cards: [{ cardId: 'c1', category: '人物', name: '锁匠', tags: ['手艺'] }], worldBrief: '',
  });
  assert.doesNotMatch(personPrompt.system, /900–1,400 字|题眼参考/u);
  assert.match(personPrompt.system, /允许一生平安普通/u);
  assert.match(personPrompt.system, /history 覆盖出生、成长、此后怎样生活与终点/u);
  assert.match(personPrompt.system, /主观能动性/u);
  assert.doesNotMatch(personPrompt.system, /"anchorId"/u);
  assert.match(personPrompt.system, /已故写享年/u);
});

test('仪式专项把世界互动与规则规格分开，只给本炉档位和当前可解析的字段', () => {
  const { system } = buildShixiangPrompt({
    form: '仪式', quality: 'unique', powerGrade: 'rare', price: 0, cards: [], worldBrief: '',
  });
  assert.match(system, /先定这道仪式让当地人得以做成什么/u);
  assert.match(system, /手势、摆位、尺寸、配比、工序和检定算式默认略去/u);
  assert.match(system, /III稀有[^\n]*基础需求 800，基础 DC 16/u);
  assert.match(system, /history 约 250–450 字，确有重要历史才展开更长/u);
  assert.doesNotMatch(system, /VI神话 ·|600–950 字|形成前提、代价逻辑与流传变化/u);
  assert.match(system, /uniqueReason 一句话说明/u);
  assert.match(system, /正文自然嵌入至少两个对应的 xx纪元xxx年/u);
  assert.match(system, /"dossier":\{"purpose":"","requirements":"","specs":\{"tier":"","baseDC":"","resourceCost":"","range":"","duration":"","complexity":"","coreAttr":"","prepTime":"","reductions":\[\]\},"tools":/u);
  assert.doesNotMatch(system, /"(?:preparation|outcome)":/u);
  const existing = { purpose: '引来一阵可用的风', steps: [{ title: '启礼', action: '借风唤醒封印' }], result: '旧塔能够重新鸣响' };
  const old = parseShixiangDocument({ ...itemDoc, dossier: { ...existing, requirements: '须在旧塔施行' } }, '仪式');
  assert.equal(old.dossier.requirements, '须在旧塔施行');
  assert.equal(old.dossier.specs, undefined);
  const fresh = parseShixiangDocument({ ...itemDoc, dossier: { ...existing, specs: { tier: 'III 稀有', range: '小型 ×2', resourceCost: '1600 MP', complexity: [] } } }, '仪式');
  assert.deepEqual(fresh.dossier.specs, { tier: 'III 稀有', range: '小型 ×2', resourceCost: '1600 MP', complexity: undefined });
});

test('民俗双骰子按内容大类、作用对象与存续方式装配，标签白话对齐且唯一仍可按期重现', () => {
  const cadences = ['一次性', '周期性', '持续性'] as const;
  for (const cadence of cadences) {
    const prompt = buildShixiangPrompt({
      form: '民俗', quality: 'unique', powerGrade: 'rare', price: 0,
      custom: { cadence, category: '法术与魔导', target: '山区与地底群体' },
      cards: [], worldBrief: '测试资料',
    });
    const branchHeadings = Array.from(prompt.system.matchAll(/^  (一次性|周期性|持续性):$/gmu), match => match[1]);
    assert.deepEqual(branchHeadings, [cadence]);
    assert.match(prompt.system, /简单习惯说清做什么就够，节日选写有特点的部分庆典/u);
    assert.match(prompt.system, /来由简单时一句话说清/u);
    assert.doesNotMatch(prompt.system, /220–420 字|450–750 字|前后流程|固定 3 个/u);
    assert.match(prompt.system, /采用当地人能说出口的称呼与物名，遵守既有专名/u);
    assert.doesNotMatch(prompt.system, /题眼参考 · 啤酒节|题眼参考 · 闪鳞坠饰/u);
    assert.match(prompt.system, /小范围、朴素且按期重现的民俗也可以是唯一/u);
    assert.match(prompt.system, /先读本轮世界书核定摘录中的《品质效果限定》《状态规则》《核心数值总表》/u);
    assert.match(prompt.system, /世界书规定的检定名、正负修正值和适用条件/u);
    assert.match(prompt.system, /"circulationStatus":/u);
    assert.match(prompt.system, /"impactScale":\[\],"groupShaping":\[\],"userOpportunities":\[\]/u);
    assert.match(prompt.system, /交稿前核对正文纪年、年表与探索线索/u);
    assert.match(prompt.system, /"subtypes":\["法术与魔导","(?:一次性|周期性|持续性)"\]/u);
    assert.match(prompt.user, /第一框 · 民俗内容大类：法术与魔导/u);
    assert.match(prompt.user, /第二框 · 民俗作用对象\/种群：山区与地底群体/u);
    assert.doesNotMatch(prompt.system, /"dossier":\{[^}]*"(?:gathering|groupBenefit)":/u);
    assert.doesNotMatch(prompt.system, /参考小类/u);
    assert.doesNotMatch(prompt.user, /参考小类/u);
    assert.doesNotMatch(prompt.system, /350–560 字|无法量产或重现|至少一个 turning-point/u);
  }
  const normalizedCustom = normalizeShixiangModelOutput({
    subtypes: ['持续性'],
    uncertainties: [],
    fusion: [{ cardId: 'c1', contribution: '转化', target: 'a1' }],
    worldClaims: [],
    dossier: {
      practice: '日暮束鬃祈福',
      participants: '牧区氏族家庭',
      occasion: '每日黄昏入帐前',
      placeScope: '恒风草原南麓',
      impactScale: '1. 恒风草原南麓五氏族、远行游子行囊、暂无、远行游子行囊、【外延】草原商路、第四项、第五项',
      groupShaping: ['习惯：日暮顺鬃清点，', '同族暗认接头', '避谈旧阵营忌讳'],
      userOpportunities: ['转运鬃毛赚兽盟币', '换取风隙谷暗道情报', '承接夜巡护牧委托'],
    },
  }, '民俗') as { dossier: Record<string, unknown> };
  assert.deepEqual(normalizedCustom.dossier.impactScale, ['恒风草原南麓五氏族', '远行游子行囊', '草原商路', '第四项']);
  assert.deepEqual(normalizedCustom.dossier.groupShaping, ['日暮顺鬃清点', '同族暗认接头', '避谈旧阵营忌讳']);
  assert.deepEqual(normalizedCustom.dossier.userOpportunities, ['转运鬃毛赚兽盟币', '换取风隙谷暗道情报', '承接夜巡护牧委托']);
});

test('人物物品民俗按单档注入价值与稀缺标尺且兼容旧版民俗标签', () => {
  const personTier1 = buildShixiangPrompt({
    form: '人物', quality: 'common', powerGrade: 'common', characterTier: 1, price: 0,
    cards: [], worldBrief: '测试资料',
  });
  assert.match(personTier1.system, /本炉生命层级与稀缺标尺（不限出身与故事方向）/u);
  assert.match(personTier1.system, /第一层级 ·/u);
  assert.doesNotMatch(personTier1.system, /第六层级 ·|第七层级 ·/u);

  const personTier6 = buildShixiangPrompt({
    form: '人物', quality: 'unique', powerGrade: 'myth', characterTier: 6, price: 0,
    cards: [], worldBrief: '测试资料',
  });
  assert.match(personTier6.system, /本炉生命层级与稀缺标尺（不限出身与故事方向）/u);
  assert.match(personTier6.system, /第六层级 · 神话/u);
  assert.match(personTier6.system, /不用“举世无双、震古烁今”等空洞形容词吹嘘/u);
  assert.doesNotMatch(personTier6.system, /第一层级 ·|第三层级 ·/u);

  const itemCommon = buildShixiangPrompt({
    form: '物品', quality: 'common', powerGrade: 'common', price: 0,
    cards: [], worldBrief: '测试资料',
  });
  assert.match(itemCommon.system, /本炉品质价值与稀缺标尺（人造、野生、偶然遗落皆可，不限出处）/u);
  assert.match(itemCommon.system, /普通/u);
  assert.doesNotMatch(itemCommon.system, /本炉品质价值与稀缺标尺[^\n]*\n[^\n]*神话/u);

  const itemMyth = buildShixiangPrompt({
    form: '物品', quality: 'unique', powerGrade: 'myth', price: 0,
    cards: [], worldBrief: '测试资料',
  });
  assert.match(itemMyth.system, /本炉品质价值与稀缺标尺（人造、野生、偶然遗落皆可，不限出处）/u);
  assert.match(itemMyth.system, /神话/u);
  assert.match(itemMyth.system, /不用“举世无双、震古烁今”等空洞形容词吹嘘/u);

  const legacyCustom = buildShixiangPrompt({
    form: '民俗', quality: 'unique', powerGrade: 'myth', price: 0,
    custom: { cadence: '周期性民俗' },
    cards: [], worldBrief: '测试资料',
  });
  const headings = Array.from(legacyCustom.system.matchAll(/^  (一次性|周期性|持续性):$/gmu), match => match[1]);
  assert.deepEqual(headings, ['周期性']);
  assert.match(legacyCustom.system, /本炉品质价值与稀缺标尺（不限题材方向）/u);
  assert.match(legacyCustom.system, /不用“举世无双、震古烁今”等空洞形容词吹嘘/u);
  assert.match(legacyCustom.system, /一次性、周期性、持续性都可出现高阶习俗，实行方式可以简单/u);
  assert.doesNotMatch(legacyCustom.system, /孤绝级活态民俗/u);
  assert.match(legacyCustom.system, /"cadence":"周期性"/u);
  assert.match(legacyCustom.system, /\["周期性"\]/u);
  assert.doesNotMatch(legacyCustom.system, /周期性民俗/u);
  assert.doesNotMatch(legacyCustom.user, /周期性民俗/u);
});

test('单轮直出流畅现代中文并统一注入叙事规范，自由模式下因果卡脱壳并随随机数切换宽松透镜', async () => {
  const { SHIXIANG_CARD_LENS_POOL } = await import('../src/alchemy/shixiangEnrichment.ts');
  assert.equal(SHIXIANG_CARD_LENS_POOL.length, 20);

  const cards = [
    { cardId: 'c1', category: '物件', name: '旧橡木桶', tags: ['物件通名', '凭据'], effect: '用来偷渡货物' },
    { cardId: 'c2', category: '行动', name: '扣押账簿', tags: ['动作', '阻拦'], effect: '让人不敢赖账' },
  ];
  const a1 = buildShixiangPrompt({
    form: '物品', quality: 'rare', powerGrade: 'rare', price: 0,
    cards, worldBrief: '测试资料', random: { form: 0.12, quality: 0.34 },
  });
  const a2 = buildShixiangPrompt({
    form: '物品', quality: 'rare', powerGrade: 'rare', price: 0,
    cards, worldBrief: '测试资料', random: { form: 0.12, quality: 0.34 },
  });
  const b = buildShixiangPrompt({
    form: '物品', quality: 'rare', powerGrade: 'rare', price: 0,
    cards, worldBrief: '测试资料', random: { form: 0.67, quality: 0.89 },
  });

  const { extractRequiredAnnalYears } = await import('../src/alchemy/shixiangPrompts.ts');
  assert.match(a1.system, /沿革写作总纲/u);
  assert.match(a1.system, /至少两个不同的完整纪年，格式沿用 xx纪元xxx年/u);
  assert.match(a1.system, /<WORLD_REGISTER>/u);
  assert.match(a1.system, /<STORYTELLING_STYLE>/u);
  assert.doesNotMatch(a1.system, /<!-- ja:|TRANSLATION_DRAFT_PROTOCOL|SHIXIANG_INDEPENDENT_TRANSLATION|日本西洋奇幻小说日文/u);
  assert.deepEqual(extractRequiredAnnalYears([
    { id: 'a1', stage: 'origin', era: '复兴纪元', start: '复兴纪元401年', period: '', place: '阿斯塔利亚', title: '初制', change: '初制', people: [] },
    { id: 'a2', stage: 'turning-point', era: '复兴纪元', start: '复兴纪元403年', period: '', place: '阿斯塔利亚', title: '改槽', change: '改槽', people: [] },
  ]), ['复兴纪元401年', '复兴纪元403年']);

  const parseUserCards = (user: string) => JSON.parse(user.match(/<玩家投入的因果卡>([\s\S]*?)<\/玩家投入的因果卡>/u)![1]!) as Array<Record<string, unknown>>;
  const cardsA1 = parseUserCards(a1.user);
  const cardsA2 = parseUserCards(a2.user);
  const cardsB = parseUserCards(b.user);
  assert.deepEqual(cardsA1, cardsA2);
  assert.equal(cardsA1[0]!.sourceKey, undefined);
  assert.equal(cardsA1[0]!.quote, undefined);
  assert.ok(typeof cardsA1[0]!.lens === 'string' && SHIXIANG_CARD_LENS_POOL.includes(cardsA1[0]!.lens));
  assert.ok(typeof cardsA1[1]!.lens === 'string' && cardsA1[1]!.lens !== cardsA1[0]!.lens);
  assert.notEqual(cardsB[0]!.lens, cardsA1[0]!.lens);
});

test('组织事相支持多层级集体档案解析，生物已纳入因果卡八类提取提示', async () => {
  const { ALCHEMY_CARD_CATEGORIES, ALCHEMY_CARDS_PER_SOURCE } = await import('../src/alchemy/cards.ts');
  const { buildAlchemyCardPrompt } = await import('../src/alchemy/cardPrompts.ts');
  assert.deepEqual([...ALCHEMY_CARD_CATEGORIES], ['人物', '生物', '言语', '行动', '物件', '关系', '地点', '骨架']);
  assert.equal(ALCHEMY_CARDS_PER_SOURCE, 15);
  const cardPrompt = buildAlchemyCardPrompt({ sourceText: '', ledger: [], userNames: [] });
  assert.match(cardPrompt.system, /\[八类\]/u);
  assert.match(cardPrompt.system, /生物：生物专名 \/ 物种通名/u);
  assert.match(cardPrompt.system, /尽量覆盖八类[\s\S]*绝不硬凑/u);
  assert.match(cardPrompt.system, /优先让前 15 张（即前 maxCards 张）覆盖材料中已出现的不同类别/u);

  const orgPrompt = buildShixiangPrompt({
    form: '组织', quality: 'rare', powerGrade: 'rare', price: 0,
    cards: [
      { cardId: 'c1', category: '人物', name: '码头计件员', tags: ['职业', '见证者'] },
      { cardId: 'c2', category: '关系', name: '轮班契约', tags: ['关系类型', '盟约'] },
    ],
    worldBrief: '',
  });
  assert.match(orgPrompt.system, /组织可小至短暂同行的几人/u);
  assert.match(orgPrompt.system, /"scale":""/u);

  const orgDoc = parseShixiangDocument({
    title: '夜泊轮班互助会',
    subtypes: ['基层工班', '海运互助'],
    intro: '十六名夜班泊船工与计量员为分摊伤病停工风险搭成的互助小社。',
    dossier: {
      scale: '十六人的码头基层互助小队',
      purpose: '凑出稳妥的替班池与公费药箱，防止受伤停工当天断粮。',
      structure: '按夜班码头片区轮值管账，重大赔付由全体到场举手定夺。',
      headquarters: '北港三号旱坞的废旧工具房',
      admission: '连做三个满月夜班且由两名老工班担保后入账',
      resources: ['公费伤药匣与两艘旧划艇'],
      codes: ['木筹背面烙一道波浪纹作为替班凭证'],
      factions: ['年轻水手主张扩大吸纳涉水工，老计件员担心摊薄积蓄'],
      currentStatus: '仍在北港三号旱坞按夜班收缴铜币并受理临时替班委托',
    },
    history: '复兴纪元418年一场冷雾塌方压伤了三名泊船工后，剩下的工友干脆在工具房立了一只共摊箱。起初只是每周分摊药草与热汤，后来为了核对谁有权请替班，慢慢定下背刻波浪纹木筹和老工担保的规矩，直到近几年才把外港的涉水修补工也纳入外围名册。',
    annals: [
      { id: 'a1', stage: 'origin', era: '复兴纪元', start: '复兴纪元418年', period: '复兴纪元418年', place: '阿斯塔利亚大陆 · 北港三号旱坞', title: '共摊箱立社', change: '塌方事故后泊船工自发拼钱设箱互助。' },
      { id: 'a2', stage: 'turning-point', era: '复兴纪元', start: '复兴纪元431年', period: '复兴纪元431年', place: '阿斯塔利亚大陆 · 北港三号旱坞', title: '木筹立规', change: '为堵住冒领停工补助的漏洞改用烙纹木筹。' },
      { id: 'a3', stage: 'last-record', era: '复兴纪元', start: '复兴纪元469年', period: '复兴纪元469年', place: '阿斯塔利亚大陆 · 北港三号旱坞', title: '纳外围工班', change: '在账本末页新开涉水修补工外围名册。' },
    ],
    hook: { title: '多出的一枚旧波浪筹', clue: '工具房木箱底多出一枚没写名字的波浪筹', action: '去北港旱坞查问近期谁顶替过失踪会员的夜班', interest: '顺藤摸出少算的那笔赔偿金流向', entryId: 'a3' },
    fusion: [
      { cardId: 'c1', target: '轮值管账成员', contribution: '将个人工种拆转为轮值核账制度' },
      { cardId: 'c2', target: '互助章程', contribution: '将双方契约落成成员共摊规则' },
    ],
    worldClaims: [],
    uncertainties: [],
  }, '组织');
  assert.equal(orgDoc.dossier.scale, '十六人的码头基层互助小队');
  assert.deepEqual(orgDoc.dossier.codes, ['木筹背面烙一道波浪纹作为替班凭证']);
});

test('人物层级/等级/大写品质/残缺五维归一化，以及六层提示词占位倍率与灵感转义块对齐', () => {
  const cases: Array<[string | number, string, number, string]> = [
    ['Lv.22', '神话级（22级）', 22, '第六层级'],
    ['24级', '24等级/第六层级(神话)', 24, '第六层级'],
    ['22レベル', '第六階層', 22, '第六层级'],
    [6, '第二层级下位', 6, '第二层级'],
    [15, '第四层级(原第六层级)', 15, '第四层级'],
    [25, '第七层级（LV25）', 25, '第七层级'],
    [3, '普通平民', 3, '第一层级'],
  ];
  for (const [rawLevel, rawTier, expectedLevel, expectedTier] of cases) {
    const parsed = parseShixiangDocument({
      ...itemDoc,
      dossier: {
        identity: '港口守灯人',
        encounter: '提着防风灯巡看防波堤。',
        profile: { species: '人类', occupation: '守灯人', level: rawLevel, lifeTier: rawTier },
        abilities: [{ name: '观潮', quality: 'LEGENDARY', effect: '预判潮位。' }],
        gear: [{ name: '旧铜灯', quality: 'MYTHIC', effect: '逆风不熄。' }],
      },
    }, '人物');
    const profile = parsed.dossier.profile as { level: number; lifeTier: string };
    assert.equal(profile.level, expectedLevel);
    assert.equal(profile.lifeTier, expectedTier);
    assert.equal((parsed.dossier.abilities as Array<{ quality: string }>)[0]?.quality, 'legend');
    assert.equal((parsed.dossier.gear as Array<{ quality: string }>)[0]?.quality, 'myth');
  }

  // 残缺的可选 stats 静默丢弃，不阻断整篇人物解析
  const droppedStats = parseShixiangDocument({
    ...itemDoc,
    dossier: {
      identity: '港口守灯人',
      encounter: '提着防风灯巡看防波堤。',
      profile: { species: '人类', occupation: '守灯人', level: 4, lifeTier: '第一层级', stats: { attributes: { strength: { base: 'bad' } } } },
    },
  }, '人物');
  assert.equal((droppedStats.dossier.profile as { stats?: unknown }).stats, undefined);

  // 纯数字层级归一、多位数层/阶不截尾误判、日文汉字 stage 映射
  const numericTier = parseShixiangDocument({
    ...itemDoc,
    dossier: { identity: '守灯人', encounter: '提灯巡堤。', profile: { species: '人类', occupation: '守灯人', lifeTier: 6 } },
  }, '人物');
  assert.equal((numericTier.dossier.profile as { lifeTier: string }).lifeTier, '第六层级');
  const multiDigitTier = parseShixiangDocument({
    ...itemDoc,
    dossier: { identity: '守灯人', encounter: '提灯巡堤。', profile: { species: '人类', occupation: '守灯人', lifeTier: '第12层' } },
  }, '人物');
  assert.equal((multiDigitTier.dossier.profile as { lifeTier: string }).lifeTier, '第12层');
  const jpStageDoc = parseShixiangDocument({
    ...itemDoc,
    annals: [
      { ...itemDoc.annals[0]!, stage: '誕生' },
      { ...itemDoc.annals[0]!, id: 'a2', stage: '成長' },
      { ...itemDoc.annals[0]!, id: 'a3', stage: '転機' },
      { ...itemDoc.annals[0]!, id: 'a4', stage: '終結' },
    ],
  }, '物品');
  // 物品的起始阶段按物品语义归一为 origin（人物才是 birth）。
  assert.deepEqual(jpStageDoc.annals.map(row => row.stage), ['origin', 'development', 'turning-point', 'end']);

  const tier6Prompt = buildShixiangPrompt({
    form: '人物',
    quality: 'myth',
    powerGrade: 'myth',
    characterTier: 6,
    price: 0,
    cards: [{ cardId: 'c1', category: '物件', name: '旧灯', tags: ['雾海'] }],
    worldBrief: '世界书摘录',
    creativeDirection: '雾',
  });
  assert.match(tier6Prompt.system, /"lifeTier":"第六层级"/u);
  assert.match(tier6Prompt.system, /"resourceMultipliers":\{"hp":40,"mpSp":80\}/u);
  const creativeBlock = tier6Prompt.escapeBlocks.find(block => block.id === 'creative');
  assert.equal(creativeBlock?.text, '<玩家自选自由灵感方向>\n雾\n</玩家自选自由灵感方向>');
  assert.ok(tier6Prompt.user.includes(creativeBlock!.text));
});
