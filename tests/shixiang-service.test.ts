import assert from 'node:assert/strict';
import test from 'node:test';
import type { GenerationOptions } from '../src/adapters/host.ts';
import { ShixiangService } from '../src/alchemy/shixiangService.ts';
import { buildPersonHistoryRevision } from '../src/alchemy/shixiangPrompts.ts';
import { shixiangPersonNumbers, type ShixiangPersonProfile } from '../src/alchemy/shixiangModel.ts';
import { assessShixiangExhibitCanon, MemoryShixiangRepository } from '../src/alchemy/shixiangRepository.ts';
import type { AlchemyRepository } from '../src/alchemy/repository.ts';
import type { CanonBranch, CanonResolvedView } from '../src/retrieval/contracts.ts';
import type { AlchemyCard } from '../src/alchemy/cards.ts';
import type { WorkbenchNamespace } from '../src/core/namespace.ts';
import { buildFormDistribution, drawShixiangCustom, drawShixiangFaith, drawShixiangOrganization, type ShixiangForm } from '../src/alchemy/shixiangRecipe.ts';
import { SHIXIANG_CUSTOM_CADENCES, SHIXIANG_FAITH_OBJECT_AXES, SHIXIANG_FAITH_AUDIENCE_AXES } from '../src/alchemy/shixiangAxes.ts';
import { CustomApiRequestError } from '../src/runtime/tavernRuntimeAdapter.ts';
import type { TavernRuntime } from '../src/runtime/contracts.ts';
import { TavernGenerationAdapter } from '../src/runtime/tavernGeneration.ts';
import { createProseTranslator, translateJapaneseDraft } from '../src/runtime/proseTranslation.ts';

const ns: WorkbenchNamespace = { characterKey: 'card', chatId: 'chat-a' };
const verifiedContext = `事相时地核验：${JSON.stringify({
  time: '复兴纪元520年-03月-04日',
  places: ['阿斯塔利亚大陆-艾瑟嘉德-下桥街渡口'],
  people: [{ name: '诺拉', state: 'alive', narrative: '从现世年龄核得出生年', lifespan: { born: { era: '复兴纪元', year: 450 } } }],
})}`;
const cards: AlchemyCard[] = [
  { id: 'c1::旧币::物件', name: '旧币', canonical: '旧币', category: '物件', tags: ['物件通名', '凭据'], proper: false },
  { id: 'c2::守门人::人物', name: '守门人', canonical: '守门人', category: '人物', tags: ['人物专名', '担保人'], proper: true },
];
const annal = (id: string, stage: string, year: number, title: string, change: string) => ({
  id, stage, period: `复兴纪元${year}年`, era: '复兴纪元', start: `复兴纪元${year}年`, place: '阿斯塔利亚大陆-艾瑟嘉德-下桥街渡口', title, change,
});
const validDoc = {
  title: '封槽旧剑', subtypes: ['武器'], intro: '一柄被改制的轻剑。',
  dossier: { formFactor: '单手轻剑', use: '接触冷源时维持贴刃冰焰' },
  history: '这柄轻剑于复兴纪元401年由军方委任试铸，封存于北仓；直至复兴纪元403年货箱被意外劈开、寒气进入试装，铸匠才发现封槽可以引寒，直到复兴纪元438年守军解散才随旧批次一并停产。',
  annals: [
    annal('a0', 'origin', 401, '试铸', '铸匠为驻军试制第一批轻剑'),
    annal('a1', 'turning-point', 403, '破箱', '寒气进入试装，铸匠发现封槽可以引寒'),
    annal('a2', 'end', 438, '停产', '守军解散，最后一批旧剑被回炉'),
  ],
  hook: { title: '没有封槽的同批剑', clue: '另一把剑没有封槽', action: '对照旧库器架', interest: '找到判别标准', entryId: 'a1' },
  fusion: [{ cardId: 'c1::旧币::物件', contribution: '交易凭据', target: 'a1' }, { cardId: 'c2::守门人::人物', contribution: '担保人', target: 'a1' }],
  worldClaims: [], uncertainties: [],
};

function harness(overrides: { raw?: string; worldBrief?: string } = {}) {
  const repo = new MemoryShixiangRepository();
  const calls: Array<GenerationOptions | undefined> = [];
  const generator = {
    generate: async (_task: unknown, _prompt: string, options?: GenerationOptions) => {
      calls.push(options);
      return overrides.raw ?? JSON.stringify(validDoc);
    },
  };
  const cardsRepo = { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository;
  const service = new ShixiangService({
    namespace: () => ns, generator: generator as never, cards: cardsRepo, repository: repo,
    readLifeTier: () => '第四层级', readBalance: () => 1000,
    readWorldBrief: async () => overrides.worldBrief ?? verifiedContext,
  });
  return { service, repo, calls };
}

test('报价读取真实卡与层级，重复/跨聊天卡被拒绝', async () => {
  const { service } = harness();
  const quote = await service.quote(cards.map(card => card.id));
  assert.equal(quote.quote.price, 0);
  assert.equal(quote.balance, null);
  assert.equal(quote.lifeTier, 4);
  assert.equal(quote.cards.length, 2);
  await assert.rejects(service.quote(['c1::旧币::物件', 'c1::旧币::物件']), /重复卡/u);
  await assert.rejects(service.quote(['nope']), /不存在或属于其他聊天/u);
});

test('生成成功冻结抽取与每卡 fusion，并保存可直接入馆展品', async () => {
  const { service, calls } = harness();
  const result = await service.forge({ operationId: 'op-1', cardIds: cards.map(card => card.id), random: { form: 0.5, quality: 0.1 } });
  assert.equal(result.operation.status, 'ready');
  assert.equal(result.exhibit.status, 'ready');
  assert.equal(result.exhibit.document.title, '封槽旧剑');
  assert.equal(result.exhibit.draw.form, result.exhibit.control.form);
  assert.deepEqual(calls[0]?.proseNamePaths, ['title', 'subtypes.*', 'dossier.versions.*.name']);
  for (const detail of ['material', 'currentState', 'certification']) {
    assert.ok(calls[0]?.prosePaths?.includes('dossier.specs.' + detail));
  }
  for (const path of [
    'dossier.custodians.*', 'dossier.itemInfo',
    'fusion.*.contribution', 'worldClaims.*.claim', 'uncertainties.*', 'extraSections.*.title', 'extraSections.*.content',
  ]) {
    assert.ok(calls[0]?.prosePaths?.includes(path), path);
  }
  assert.ok(calls[0]?.prosePaths?.includes('annals.*.title'));
  assert.ok(!calls[0]?.prosePaths?.includes('dossier.effects.*.effect'));
  assert.ok(!calls[0]?.proseNamePaths?.includes('dossier.effects.*.name'));
});

test('同一炉在检索失败后沿用最初的纪元，中文与日文生成共用该结果', async () => {
  const repo = new MemoryShixiangRepository();
  const eraDraws: unknown[] = [];
  let clockReads = 0;
  const service = new ShixiangService({
    namespace: () => ns, repository: repo,
    cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    readLifeTier: () => 4, readBalance: () => null,
    readWorldTime: async () => { clockReads++; return '复兴纪元520年'; },
    readWorldBrief: async () => verifiedContext,
    readWorldContext: async (_cards, _form, draw) => {
      eraDraws.push(draw?.chronology);
      if (eraDraws.length === 1) throw new Error('检索暂时失败');
      return { text: verifiedContext };
    },
    generator: { generate: async (_task, prompt, options) => {
      assert.match(prompt, /玩家选定的主纪元为混乱纪元/u);
      assert.match(options?.buildJapanesePrompt?.() ?? '', /玩家选定的主纪元为混乱纪元/u);
      return JSON.stringify(validDoc).replaceAll('复兴纪元', '混乱纪元');
    } },
  });
  const input = { operationId: 'era-retry', cardIds: cards.map(card => card.id), random: { form: 0.5, quality: 0.1 }, creativeDirection: '从混乱纪元的边地写起' };
  await assert.rejects(service.forge(input), /检索暂时失败/u);
  const retry = await service.forge({ ...input, random: { form: 0, quality: 0.9 } });
  assert.equal(clockReads, 1);
  assert.deepEqual(eraDraws[0], eraDraws[1]);
  assert.deepEqual(retry.exhibit.draw.chronology, { mainEra: '混乱纪元', eras: ['混乱纪元'], source: 'direction' });
  assert.ok(retry.exhibit.document.annals.every(node => node.era === '混乱纪元'));
});

test('组织双骰冻结并进入检索与日文提示，两行平稳沿革、规模和轮值交接可直接入馆', async () => {
  const form = formRollFor('组织');
  const random = Array.from({ length: 256 }, (_, i) => ({ form, quality: i / 256 }))
    .find(seed => drawShixiangOrganization(seed).function === '成人陪伴与性工作')!;
  const organization = drawShixiangOrganization(random);
  let generationCalls = 0;
  const service = new ShixiangService({
    namespace: () => ns, repository: new MemoryShixiangRepository(),
    cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    readLifeTier: () => 4, readBalance: () => null,
    readWorldBrief: async () => verifiedContext,
    readWorldContext: async (_cards, form, draw) => {
      assert.equal(form, '组织');
      assert.deepEqual(draw?.organization, organization);
      return { text: verifiedContext, protectedTerms: ['艾瑟嘉德'] };
    },
    generator: { generate: async (_task, prompt, options) => {
      generationCalls++;
      assert.match(prompt, /本炉组织双骰[\s\S]*成人陪伴与性工作[\s\S]*结成关系/u);
      assert.match(options?.buildJapanesePrompt?.() ?? '', /组织的可读字段用自然日文起稿/u);
      assert.ok(options?.proseNamePaths?.includes('title'));
      assert.ok(options?.prosePaths?.includes('annals.*.title'));
      assert.ok(options?.prosePaths?.includes('dossier.membership.foundingSize'));
      for (const path of ['dossier.factions.*', 'annals.*.period', 'hook.targetLabel']) {
        assert.ok(options?.prosePaths?.includes(path));
      }
      assert.ok(!options?.prosePaths?.includes('dossier.leadership.successionCount'));
      return JSON.stringify({
        ...validDoc, title: '北岸巡游者互助会', subtypes: ['从业者互助会'],
        dossier: { scale: '一支小型巡游团体', purpose: '为成人陪伴服务的同行提供途中接应', structure: '同行成员合议',
          membership: { foundingSize: 8, latestSize: '约十二人' }, activityMode: '巡游',
          leadership: { governance: '成员合议', successionCount: '0', generationCount: 1 },
        },
        history: '复兴纪元401年，第一次同行的成员在下桥街聚集，约定彼此照应。复兴纪元438年仍有船队愿意接纳这些往来者。',
        annals: [validDoc.annals[0], { ...validDoc.annals[2], stage: 'last-record' }],
        hook: { ...validDoc.hook, entryId: 'a0' },
      });
    } },
  });
  const input = { operationId: 'org-draw', cardIds: cards.map(card => card.id), random };
  const result = await service.forge(input);
  assert.deepEqual(result.exhibit.draw.organization, organization);
  assert.deepEqual(result.exhibit.document.dossier.membership, { foundingSize: '8 人', latestSize: '约十二人' });
  assert.equal(result.exhibit.document.annals.length, 2);
  assert.deepEqual((await service.forge({ ...input, random: { form: 0.1, quality: 0.1 } })).exhibit.draw.organization, organization);
  assert.equal(generationCalls, 1);
});

test('组织年表从时期栏和地点别名补齐，未详节点可以入馆，未来时间仍拒收', async () => {
  const draft = {
    ...validDoc,
    title: '山海引路人',
    dossier: { scale: '小型团体', purpose: '帮助幼年翼民穿过海崖风暴', structure: '三处鹰塔轮流引路' },
    history: '引路人在复兴纪元 ４０１ 年建起第一处鹰塔。海崖的风暴改变后，三座塔只在有幼年翼民回家时点灯。',
    annals: [
      { ...annal('a1', 'origin', 401, '第一次点灯', '幼年翼民从鹰塔认出了归途'), start: '', era: '', place: '', location: '艾瑟嘉德 · 下桥街渡口' },
      { id: 'a2', stage: 'last-record', period: '复兴纪元后期', title: '鹰塔仍点灯', change: '最后一份传闻仍提到夜航灯' },
    ],
    hook: { ...validDoc.hook, entryId: 'a1' },
  };
  const input = (id: string) => ({
    operationId: id, cardIds: cards.map(card => card.id), random: { form: formRollFor('组织'), quality: 0.2 },
  });
  const ready = harness({ raw: JSON.stringify(draft) });
  const result = await ready.service.forge(input('org-annal-normalize'));
  assert.equal(ready.calls.length, 1);
  assert.equal(result.repaired, false);
  const [origin, latest] = result.exhibit.document.annals;
  assert.equal(origin?.start, '复兴纪元401年');
  assert.equal(origin?.era, '复兴纪元');
  assert.equal(origin?.place, '阿斯塔利亚大陆-艾瑟嘉德-下桥街渡口');
  assert.equal(latest?.period, '复兴纪元后期');
  assert.equal(latest?.start, undefined);
  assert.equal(latest?.place, undefined);

  const placeholder = { ...draft, annals: [draft.annals[0], { ...draft.annals[1], period: '复兴纪元0年' }] };
  const uncertain = await harness({ raw: JSON.stringify(placeholder) }).service.forge(input('org-annal-unknown-year'));
  assert.equal(uncertain.exhibit.document.annals[1]?.period, '复兴纪元 · 年月待考');

  const future = { ...draft, annals: [draft.annals[0], { ...draft.annals[1], period: '复兴纪元521年' }] };
  await assert.rejects(harness({ raw: JSON.stringify(future) }).service.forge(input('org-annal-future')), /年表 a2 晚于当前现世时间/u);
});

test('领地的双骰、任期和年表同炉冻结，已知掌权者与间接记录的边界保留', async () => {
  const draft = {
    ...validDoc, title: '雪坡谷地',
    history: '复兴纪元401年，三座村庄开始共用能避寒的古塔。复兴纪元438年，几座塔的守望人把通行权交给共同议会。',
    dossier: {
      template: 'domain', geography: '横跨北面的两座山岭', access: '从谷底的拱门可进入',
      definingFeature: '暴雪在三座塔外停住', polity: '谷地村庄合议', size: '约十二平方公里', population: '约数百名村民',
      tenures: [
        { id: 'term-1', holder: '米拉·温斯', role: '村庄首领', start: '401年', end: '437年', period: '复兴纪元的旧塔时期' },
        { id: 'term-2', holder: '山谷议会', role: '共同执掌', start: '复兴纪元438年', note: '同意所有村民共用塔楼' },
      ],
      landmarks: [{ name: '望雪塔', detail: '两个村庄共用的观测哨所' }],
    },
    annals: [
      { ...validDoc.annals[0], tenureId: 'term-1' },
      { ...validDoc.annals[2], stage: 'last-record', tenureId: 'term-2' },
    ],
    hook: { ...validDoc.hook, entryId: 'a0' },
  };
  const { service, calls } = harness({ raw: JSON.stringify(draft) });
  const result = await service.forge({
    operationId: 'place-terms', cardIds: cards.map(card => card.id), random: { form: formRollFor('地点'), quality: 0.25 },
  });
  assert.equal(result.repaired, false);
  assert.ok(result.exhibit.draw.nature?.kind);
  assert.equal(result.exhibit.document.annals[1]?.tenureId, 'term-2');
  assert.match(JSON.stringify(result.exhibit.document.dossier.tenures), /复兴纪元401年.*复兴纪元437年/u);
  assert.ok(calls[0]?.prosePaths?.includes('dossier.tenures.*.period'));
  assert.ok(calls[0]?.proseNamePaths?.includes('dossier.tenures.*.holder'));
  const japanese = calls[0]?.buildJapanesePrompt?.() ?? '';
  assert.match(japanese, /本炉地点双骰/u);
  assert.match(japanese, /任期人名与身份/u);
});

test('生物与地点经独立翻译接口回译、校读并入馆，路径层级、日期和任期引用正确', async () => {
  const anchor = '阿斯塔利亚大陆-艾瑟嘉德-下桥街渡口';
  const originalLocation = anchor + '-宵灯の橋';
  const translatedLocation = anchor + '-暮灯桥';
  const glossary = [
    ['灯渡り魚', '渡灯鱼'], ['谷を見渡す宿', '望谷旅店'], ['群れ魚', '群游鱼类'], ['宿屋', '旅店'],
    ['渡し守', '守渡人'], ['宵灯の橋', '暮灯桥'], ['風待ちの時代', '等待风潮的年代'],
    ['橋が架かる', '桥落成'], ['銀のひれ', '泛银光的鱼鳍'], ['冬だけ現れる', '只在冬季出现'],
    ['を渡る', '可以从这里过河'], ['に群れが集まる。', '附近聚起鱼群。'], ['で暮らす', '是它们的栖息地'],
    ['を見張る', '看守这座桥'], ['に面する場所', '旁的旅店'],
  ] as const;
  for (const form of ['生物', '地点'] as const) {
    const forPlace = form === '地点';
    const draft = {
      ...validDoc,
      title: forPlace ? '谷を見渡す宿' : '灯渡り魚',
      subtypes: [forPlace ? '宿屋' : '群れ魚'],
      history: validDoc.history + '宵灯の橋に群れが集まる。',
      annals: validDoc.annals.map(node => ({
        ...node, place: originalLocation, title: '橋が架かる',
        ...(forPlace ? { tenureId: 'term-1', people: ['渡し守'] } : {}),
      })),
      hook: { ...validDoc.hook, place: originalLocation, targetLabel: '宵灯の橋' },
      dossier: forPlace ? {
        template: 'venue', geography: '宵灯の橋に面する場所', definingFeature: '宵灯の橋を渡る',
        landmarks: [{ name: '宵灯の橋', detail: '宵灯の橋を渡る' }],
        leadership: '渡し守',
        tenures: [{ id: 'term-1', holder: '渡し守', role: '宿屋', start: '复兴纪元401年', end: '复兴纪元438年', period: '風待ちの時代', note: '宵灯の橋を見張る' }],
      } : {
        template: 'population', taxonomy: '天光囊生体', habitats: ['宵灯の橋で暮らす'],
        recognition: '銀のひれ', lifeTier: '第六层级、冬だけ現れる',
      },
    };
    const phases: string[] = [];
    const adapter = new TavernGenerationAdapter({
      async generateRaw(request: { user_input: string; custom_api: { model: string } }) {
        const prompt = request.user_input;
        if (!prompt.includes('"target_language"')) {
          assert.equal(request.custom_api.model, 'alchemy');
          phases.push('draft');
          assert.match(prompt, /annals\.\*\.place、hook\.place/u);
          return JSON.stringify(draft);
        }
        assert.equal(request.custom_api.model, 'translation');
        const payload = JSON.parse(prompt.split('\n\n').at(-1)!);
        phases.push(payload.mode ?? payload.target_language);
        const segments = payload.segments as Array<{ id: number; text: string }>;
        assert.match(prompt, /<WORLD_REGISTER>[\s\S]*<LEXICON>/u);
        assert.equal(segments.filter(segment => segment.text === '宵灯の橋').length, 1);
        assert.ok(segments.every(segment => !segment.text.includes('下桥街渡口') && !segment.text.includes('天光囊生体')));
        return JSON.stringify({ translations: segments.map(({ id, text }) => ({
          id, text: glossary.reduce((value, [ja, zh]) => value.replaceAll(ja, zh), text),
        })) });
      },
    } as unknown as TavernRuntime, {
      async get(module) { return { apiurl: 'https://fixture.example.invalid', key: 'fixture', model: module, source: 'openai' }; },
      getRetryLimit: () => 0,
      getProseTranslationEnabled: () => true,
    }, () => 'fixture-id');
    const service = new ShixiangService({
      namespace: () => ns, generator: adapter, cards: { cards: async () => cards } as unknown as AlchemyRepository,
      repository: new MemoryShixiangRepository(), readLifeTier: () => 1, readBalance: () => null,
      readWorldBrief: async () => verifiedContext,
      readWorldContext: async () => ({ text: verifiedContext, protectedTerms: ['天光囊生体'] }),
    });
    const result = await service.forge({
      operationId: 'natural-translation-' + form, cardIds: cards.map(card => card.id), random: { form: formRollFor(form), quality: 0.1 },
    });
    assert.deepEqual(phases, ['draft', '简体中文']);
    assert.equal(result.repaired, false);
    const doc = result.exhibit.document;
    assert.equal(doc.title, forPlace ? '望谷旅店' : '渡灯鱼');
    assert.match(doc.history, /暮灯桥附近聚起鱼群/u);
    assert.ok(doc.annals.every(node => node.place === translatedLocation && node.title === '桥落成'));
    assert.equal(doc.hook.place, translatedLocation);
    assert.equal(doc.hook.targetLabel, '暮灯桥');
    if (forPlace) {
      assert.deepEqual(doc.dossier.landmarks, [{ name: '暮灯桥', detail: '暮灯桥可以从这里过河' }]);
      assert.equal(doc.dossier.leadership, '守渡人');
      assert.deepEqual(doc.annals[0]?.people, ['守渡人']);
      assert.equal(doc.annals[0]?.tenureId, 'term-1');
      assert.deepEqual(doc.dossier.tenures, [{
        id: 'term-1', holder: '守渡人', role: '旅店', start: '复兴纪元401年', end: '复兴纪元438年',
        period: '等待风潮的年代', note: '暮灯桥看守这座桥',
      }]);
    } else {
      assert.equal(doc.dossier.taxonomy, '天光囊生体');
      assert.equal(doc.dossier.recognition, '泛银光的鱼鳍');
      assert.deepEqual(doc.dossier.habitats, ['暮灯桥是它们的栖息地']);
      assert.equal(doc.dossier.lifeTier, '第六层级、只在冬季出现');
    }
  }
});

test('信仰冻结两轴，日文时覆盖新名与档案短格，并完整保存无圣地的藏品', async () => {
  const draft = {
    ...validDoc, title: '返り潮の信仰', subtypes: ['潮の信仰'],
    dossier: {
      objectProfile: { name: '潮の番人', category: '土地の精霊', facts: [{ label: '見守る場所', value: '霧の港' }] },
      centralBelief: ['迷う船を見捨てない', '帰る場所は分け合える'],
      congregation: { audience: '艾瑟嘉德の水夫', scale: 'ひとつの港', distribution: '旧い埠頭' },
    },
    annals: validDoc.annals.map((node, index) => ({ ...node, title: ['信仰の始まり', '漂流船の帰還', '最後の記録'][index] })),
  };
  const dictionary = new Map([
    ['返り潮の信仰', '归潮信仰'], ['潮の信仰', '潮汐信仰'], ['潮の番人', '守潮者'], ['土地の精霊', '地方守灵'],
    ['見守る場所', '守护之地'], ['霧の港', '雾港'], ['迷う船を見捨てない', '不抛弃迷航的船'],
    ['帰る場所は分け合える', '归处应当共享'], ['ひとつの港', '一座港口'], ['旧い埠頭', '旧渡口'],
    ['信仰の始まり', '信仰初起'], ['漂流船の帰還', '漂流船归来'], ['最後の記録', '最后记载'],
  ]);
  const repo = new MemoryShixiangRepository();
  const translator = createProseTranslator({
    enabled: () => true,
    generator: { generate: async (_task, prompt) => {
      const message = JSON.parse(prompt.slice(prompt.lastIndexOf('\n\n') + 2));
      assert.equal(message.mode, undefined);
      return JSON.stringify({ translations: message.segments.map(({ id, text }: { id: number; text: string }) => ({
        id, text: dictionary.get(text) ?? text.replace('の水夫', '的水手'),
      })) });
    } },
  });
  let receivedDraw: unknown;
  let generationCalls = 0;
  const service = new ShixiangService({
    namespace: () => ns, cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    repository: repo, readLifeTier: () => 1, readBalance: () => null,
    readWorldBrief: async () => verifiedContext,
    readWorldContext: async (_cards, _form, draw) => {
      receivedDraw = draw?.faith;
      return { text: verifiedContext, protectedTerms: ['艾瑟嘉德'] };
    },
    generator: { generate: async (_task: unknown, prompt: string, options: GenerationOptions) => {
      generationCalls++;
      assert.match(prompt, /本炉信仰双骰[\s\S]*信奉对象 · [\s\S]*信众主体 ·/u);
      assert.match(prompt, /centralBelief 写两至四条[\s\S]*在两项义务冲突时把哪一项放在前面/u);
      assert.doesNotMatch(prompt, /组织分化与遗留痕迹|地方守则的草根信脉/u);
      assert.match(options.buildJapanesePrompt?.() ?? '', /新拟信仰名[\s\S]*已有世界书专名逐字保留原字/u);
      assert.match(options.buildJapanesePrompt?.() ?? '', /信众如何解释世界归于其信念/u);
      return (await translateJapaneseDraft('alchemy', JSON.stringify(draft), [...(options.prosePaths ?? []), ...(options.proseNamePaths ?? [])], translator, {
        protectedTerms: options.proseProtectedTerms, namePaths: options.proseNamePaths,
      }))!;
    } },
  });
  const random = { form: formRollFor('信仰'), quality: 0.1 };
  const input = { operationId: 'faith-test', cardIds: cards.map(card => card.id), random };
  const result = await service.forge(input);
  const replay = await service.forge({ ...input, random: { form: 0, quality: 0.3 } });
  assert.equal(SHIXIANG_FAITH_OBJECT_AXES.length, 47);
  assert.equal(SHIXIANG_FAITH_AUDIENCE_AXES.length, 32);
  assert.deepEqual(result.exhibit.draw.faith, drawShixiangFaith(random));
  assert.deepEqual(receivedDraw, result.exhibit.draw.faith);
  assert.deepEqual(replay.exhibit.draw, result.exhibit.draw);
  assert.equal(generationCalls, 1);
  const doc = result.exhibit.document;
  assert.equal(doc.title, '归潮信仰');
  assert.equal(doc.annals[1]?.title, '漂流船归来');
  assert.deepEqual(doc.dossier.centralBelief, ['不抛弃迷航的船', '归处应当共享']);
  assert.deepEqual(doc.dossier.objectProfile, { name: '守潮者', category: '地方守灵', facts: [{ label: '守护之地', value: '雾港' }] });
  assert.deepEqual(doc.dossier.congregation, { audience: '艾瑟嘉德的水手', scale: '一座港口', distribution: '旧渡口' });
  assert.equal(doc.dossier.holySite, undefined);
});

test('仪式生成的翻译字段涵盖整套档案，保留专名、纪年、规则记号和关联 ID', async () => {
  const draft = {
    ...validDoc, title: '潮の導き', subtypes: ['封じの儀'],
    dossier: {
      purpose: '扉を閉ざす', requirements: '艾瑟嘉德にて C1 立会い DC 16、800 MP',
      tools: [{ name: '古い鍵', quality: '稀有', valuation: '120Z 帝冕币' }], consumed: ['砕いた塩', { name: '灰', quantity: 'ひとつまみ' }],
      specs: { tier: 'III 稀有', range: '小舟の範囲', baseDC: 'DC 16 で判定', resourceCost: '800 MP を分担' },
      steps: [{ title: '扉の封印', actor: '門の番人', action: '扉を閉じる', condition: '潮が引いてから' }],
      result: '封印が成立する', failure: '風が乱れる', interruption: '灯が消える', witnessRules: '二人が見届ける',
    },
    history: '復興の記録では复兴纪元401年に儀式が始まり、复兴纪元403年に門の番人へ受け継がれた。',
  };
  const replies = new Map([
    ['潮の導き', '潮引礼'], ['封じの儀', '封印仪式'], ['扉を閉ざす', '封住石门'], ['古い鍵', '旧钥匙'], ['砕いた塩', '碾碎的盐'], ['ひとつまみ', '一撮'],
    ['扉の封印', '锁住石门'], ['門の番人', '守门人'], ['扉を閉じる', '关上石门'], ['潮が引いてから', '等到退潮'],
    ['封印が成立する', '封印生效'], ['風が乱れる', '风向紊乱'], ['灯が消える', '灯火熄灭'], ['二人が見届ける', '由两人见证'], ['小舟の範囲', '一艘小舟'],
  ]);
  const translator = createProseTranslator({
    enabled: () => true,
    generator: { generate: async (_task, prompt) => {
      const input = JSON.parse(prompt.slice(prompt.lastIndexOf('\n\n') + 2));
      assert.equal(input.mode, undefined);
      return JSON.stringify({ translations: input.segments.map(({ id, text }: { id: number; text: string }) => ({
        id, text: replies.get(text) ?? text.replace('にて', '现场').replace('立会い', '见证检定').replace('で判定', '进行检定').replace('を分担', '可分摊')
          .replace('復興の記録では', '据记载').replace('に儀式が始まり、', '创立此仪式，').replace('に[[EYON:', '由[[EYON:').replace('へ受け継がれた。', '接续传承。'),
      })) });
    } },
  });
  let namePaths: readonly string[] = [];
  const service = new ShixiangService({
    namespace: () => ns,
    generator: { generate: async (_task: string, _prompt: string, options: GenerationOptions) => {
      namePaths = options.proseNamePaths ?? [];
      return (await translateJapaneseDraft('alchemy', JSON.stringify(draft), [...(options.prosePaths ?? []), ...namePaths], translator, {
        namePaths, protectedTerms: options.proseProtectedTerms,
      }))!;
    } } as never,
    cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    repository: new MemoryShixiangRepository(), readLifeTier: () => 1, readBalance: () => null,
    readWorldBrief: async () => verifiedContext,
    readWorldContext: async () => ({ text: verifiedContext, protectedTerms: ['艾瑟嘉德'] }),
  });
  const result = await service.forge({ operationId: 'ritual-translation', cardIds: cards.map(card => card.id), random: { form: formRollFor('仪式'), quality: 0.1 } });
  const doc = result.exhibit.document;
  assert.deepEqual(namePaths, ['title', 'subtypes.*', 'dossier.steps.*.title', 'dossier.steps.*.actor', 'dossier.tools.*.name', 'dossier.consumed.*.name']);
  assert.equal(doc.title, '潮引礼');
  assert.deepEqual(doc.subtypes, ['封印仪式']);
  assert.deepEqual(doc.dossier, {
    purpose: '封住石门', requirements: '艾瑟嘉德现场 C1 见证检定 DC 16、800 MP',
    tools: [{ name: '旧钥匙', quality: 'rare', valuation: '120Z 帝冕币' }], consumed: ['碾碎的盐', { name: '灰', quantity: '一撮' }],
    specs: { tier: 'III 稀有', range: '一艘小舟', baseDC: 'DC 16 进行检定', resourceCost: '800 MP 可分摊' },
    steps: [{ title: '锁住石门', actor: '守门人', action: '关上石门', condition: '等到退潮' }],
    result: '封印生效', failure: '风向紊乱', interruption: '灯火熄灭', witnessRules: '由两人见证',
  });
  assert.match(doc.history, /复兴纪元401年.*复兴纪元403年.*守门人/u);
  assert.equal(doc.hook.entryId, validDoc.hook.entryId);
  assert.deepEqual(doc.annals.map(node => [node.id, node.start, node.place]), validDoc.annals.map(node => [node.id, node.start, node.place]));
});

test('事相生成入库前自动剥离日文预译注释且在字数统计前生效，绝不并存', async () => {
  const jaDoc = {
    ...validDoc,
    intro: '<!-- ja: 改造された細身の剣。 -->一柄被改制的轻剑。',
    history: `<!-- ja: 復興紀元401年、軍の調達が始まった。 -->${validDoc.history}`,
    fusion: validDoc.fusion.map(item => ({ ...item, contribution: `<!-- ja: 取引の証。 -->${item.contribution}` })),
  };
  const { service } = harness({ raw: JSON.stringify(jaDoc) });
  const result = await service.forge({ operationId: 'op-ja-strip', cardIds: cards.map(card => card.id), random: { form: 0.5, quality: 0.1 } });
  assert.equal(result.exhibit.status, 'ready');
  assert.equal(result.exhibit.document.intro, '一柄被改制的轻剑。');
  assert.equal(result.exhibit.document.history, validDoc.history);
  assert.equal(result.exhibit.document.fusion[0]!.contribution, '交易凭据');
  assert.doesNotMatch(JSON.stringify(result.exhibit.document), /<!--\s*ja:/iu);
});

test('同一 operationId 免费生成后读回，不重抽', async () => {
  const { service } = harness();
  const first = await service.forge({ operationId: 'op-2', cardIds: cards.map(card => card.id), random: { form: 0.5, quality: 0.1 } });
  assert.equal(first.exhibit.status, 'ready');
  const again = await service.forge({ operationId: 'op-2', cardIds: cards.map(card => card.id), random: { form: 0.5, quality: 0.5 } });
  assert.equal(again.operation.status, 'ready');
  assert.deepEqual(again.operation.draw, first.operation.draw);
});

const formRollFor = (targetForm: ShixiangForm): number => {
  const dist = buildFormDistribution(cards);
  let cumulative = 0;
  for (const [form, weight] of Object.entries(dist) as Array<[ShixiangForm, number]>) {
    if (form === targetForm) return cumulative + weight / 2;
    cumulative += weight;
  }
  throw new Error(`missing form ${targetForm}`);
};

test('民俗双骰子抽出内容大类、作用对象与存续方式，角标固定为「民俗 · 大类 · 性质」，同年首末两条确证可入馆', async () => {
  const customFormRoll = formRollFor('民俗');
  const cadences = new Set<string>();
  const categories = new Set<string>();
  const targets = new Set<string>();
  for (let i = 0; i < 256; i++) {
    const picked = drawShixiangCustom({ form: customFormRoll, quality: i / 256 });
    cadences.add(picked.cadence);
    if (picked.category) categories.add(picked.category);
    if (picked.target) targets.add(picked.target);
  }
  assert.equal(cadences.size, SHIXIANG_CUSTOM_CADENCES.length);
  assert.ok(categories.size >= 25);
  assert.ok(targets.size >= 24);
  const draft = {
    ...validDoc, title: '留席礼', subtypes: ['民俗', '为晚到者留位'],
    history: '下桥街于复兴纪元401年起便流传这项旧例，直到同年末次交班的复兴纪元401年冬季仍未间断。',
    dossier: {
      practice: '末席留空，直至值守人交班。', participants: '渡口值守者', occasion: '交班前的共餐', placeScope: '下桥街渡口',
      circulationStatus: '仍在实行',
      gathering: { attendance: 12, location: '下桥街渡口', duration: '半个小时' },
      groupBenefit: { kind: 'status', name: '接班安神', recipients: '在场值守者', trigger: '完成交接', effect: '短时抵御鸣铃带来的惊扰', duration: '一刻钟', stacks: '1' },
    },
    annals: [annal('a0', 'origin', 401, '初见记载', '交接簿首次记录留席'),
      annal('a1', 'last-record', 401, '近况', '同年末次交班仍照旧留席')],
  };
  const { service, calls } = harness({ raw: JSON.stringify(draft) });
  const input = { operationId: 'custom-proof', cardIds: cards.map(card => card.id), random: { form: customFormRoll, quality: 0.1 } };
  const first = await service.forge(input);
  assert.deepEqual(calls[0]?.proseNamePaths, ['title']);
  for (const field of ['impactScale', 'groupShaping', 'userOpportunities']) {
    assert.ok(calls[0]?.prosePaths?.includes(`dossier.${field}.*`));
  }
  assert.ok(!calls[0]?.prosePaths?.includes('dossier.groupBenefit.effect'));
  assert.equal(first.exhibit.control.form, '民俗');
  assert.equal(first.repaired, false);
  const { cadence, category, target } = first.exhibit.draw.custom!;
  assert.ok(category && target);
  assert.deepEqual(first.exhibit.document.subtypes, [category, cadence]);
  assert.equal(first.exhibit.document.annals.length, 2);
  assert.equal(first.exhibit.document.dossier.circulationStatus, '仍在实行');
  assert.deepEqual(first.exhibit.document.dossier.gathering, { attendance: '12', location: '下桥街渡口', duration: '半个小时' });
  assert.deepEqual(first.exhibit.document.dossier.groupBenefit, { ...draft.dossier.groupBenefit, stacks: 1 });
  const again = await service.forge({ ...input, random: { form: 0.01, quality: 0.99 } });
  assert.deepEqual(again.exhibit.draw.custom, first.exhibit.draw.custom);
});

test('缺卡作用时只带同一份选牌与原稿返修，成功后免费入馆', async () => {
  const bad = { ...validDoc, fusion: [{ cardId: 'c1::旧币::物件', contribution: '交易凭据', target: 'a1' }] };
  const prompts: string[] = [];
  const otherCard: AlchemyCard = { id: 'not-in-hand', name: '备用灯座', canonical: '备用灯座', category: '物件', tags: [], proper: false };
  const repo = new MemoryShixiangRepository();
  const generator = { generate: async (_kind: string, prompt: string) => {
    prompts.push(prompt);
    return JSON.stringify(prompts.length === 1 ? bad : validDoc);
  } };
  const service = new ShixiangService({
    namespace: () => ns, generator: generator as never,
    cards: { cards: async () => structuredClone([...cards, otherCard]) } as unknown as AlchemyRepository,
    repository: repo, readLifeTier: () => 4, readBalance: () => 1000,
    readWorldBrief: async selected => {
      assert.deepEqual(selected.map(card => card.id), cards.map(card => card.id));
      return `${verifiedContext}\n寒地关隘，已有设定摘录。`;
    },
  });
  const result = await service.forge({ operationId: 'op-3', cardIds: cards.map(card => card.id), random: { form: 0.5, quality: 0.1 } });
  assert.equal(result.repaired, true);
  assert.equal(result.exhibit.status, 'ready');
  assert.equal(prompts.length, 2);
  const materialBlocks = prompts.map(prompt => prompt.match(/<玩家投入的因果卡>([\s\S]*?)<\/玩家投入的因果卡>/u)?.[1]);
  for (const [index, block] of materialBlocks.entries()) {
    assert.ok(block);
    assert.deepEqual(JSON.parse(block).map((card: { cardId: string }) => card.cardId), cards.map(card => card.id));
    assert.doesNotMatch(prompts[index]!, /not-in-hand|备用灯座/u);
  }
  assert.match(prompts[0]!, /<WORLD_REGISTER>[\s\S]*寒地关隘，已有设定摘录/u);
  assert.match(prompts[1]!, /校验错误:.*缺少: 守门人[\s\S]*原草稿:/u);
  assert.doesNotMatch(prompts[1]!, /<WORLD_REGISTER>|<STORYTELLING_STYLE>|<世界书核定摘录>|输出 JSON 形状/u);
  assert.ok(prompts[1]!.length < prompts[0]!.length);
});

test('同一炉失败重试沿用已冻结抽取，不重抽', async () => {
  const repo = new MemoryShixiangRepository();
  let calls = 0;
  const generator = { generate: async () => {
    calls++;
    if (calls === 1) throw new Error('network');
    return JSON.stringify(validDoc);
  } };
  const service = new ShixiangService({
    namespace: () => ns, generator: generator as never,
    cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    repository: repo, readLifeTier: () => 4, readBalance: () => 1000,
    readWorldBrief: async () => verifiedContext,
  });
  await assert.rejects(service.forge({ operationId: 'op-retry', cardIds: cards.map(card => card.id), random: { form: 0.5, quality: 0.1 } }));
  const first = (await repo.operations(ns))[0]!;
  const retried = await service.forge({ operationId: 'op-retry', cardIds: cards.map(card => card.id), random: { form: 0.1, quality: 0.9 } });
  assert.deepEqual(retried.operation.draw, first.draw);
  assert.equal(calls, 2);
});

const person = {
    title: '艾妲·维尔', subtypes: ['地方记录者'], intro: '她在涨水前改了渡船的赊账记法。',
    dossier: { identity: '下桥街渡运杂货店的店员', anchorId: 'a1', encounter: '在渡口报出货名，她会翻出收货人那一联。', disposition: '核对账目时只念货名，把人名留在折页里。', background: '她生在下桥街的渡工家庭，少年时在对岸药铺做学徒，学会核对来货、收据与押物。涨水毁掉收货棚后，她沿用药铺验货的办法改造渡船票据。退休时她把账盒交给侄女，晚年病逝于下桥街。', profile: {
      species: '人类', occupation: '店员', ageAtAnchor: '39岁', lifeTier: '第一层级', level: 3,
    } },
    history: '她于复兴纪元432年生于下桥街渡工之家，复兴纪元447年前往对岸药铺当学徒核对票据。直到复兴纪元471年涨水毁掉收货棚，她才改用折页收货票让交不出票款的人也能过河；晚年把账盒交给侄女并在复兴纪元499年病逝于家中。',
    annals: [
      annal('a0', 'birth', 432, '出生', '她出生在下桥街一个渡工家庭'),
      annal('a3', 'development', 447, '学徒', '在对岸药铺学会辨认货票'),
      annal('a1', 'turning-point', 471, '折页收货票', '她登记物资作押，让交不出票款的人搭上渡船'),
      annal('a4', 'death', 499, '去世', '她在下桥街病逝，侄女按她的记法续账'),
    ],
    hook: { title: '第一张折页收货票', clue: '船工可能还没决定收谁的票。', action: '到渡口问船工。', interest: '押物归谁。', entryId: 'a1' },
    fusion: [{ cardId: 'c1::旧币::物件', target: '票据外沿', contribution: '保留核对位置。' }, { cardId: 'c2::守门人::人物', target: '折页', contribution: '让担保人愿意接手。' }], worldClaims: [], uncertainties: [],
};

test('人物原档可以一生住在同一地，保留多个晚年节点与同一时点的五维资料', async () => {
  const stats = {
    attributes: {
      strength: { base: 3, allocated: 0 }, dexterity: { base: 2, allocated: 0 },
      constitution: { base: 4, allocated: 0 }, intelligence: { base: 5, allocated: 2 },
      spirit: { base: 3, allocated: 0 },
    },
    resourceMultipliers: { hp: 1, mpSp: 1 },
  };
  const raw = JSON.stringify({
    ...person,
    dossier: { ...person.dossier, profile: { ...person.dossier.profile, stats, stature: '158 厘米', manner: '核账时先念货名。' } },
    annals: [...person.annals.slice(0, 3),
      annal('a5', 'turning-point', 480, '停航', '渡口归公后，她与邻居转开供船工用的粮仓'),
      annal('a6', 'late', 490, '交账', '腿病后把粮仓名册交给侄女'), person.annals[3]],
    worldClaims: [{ claim: '第一层级资源乘数为一', sourceIds: ['wb:85'] }],
  });
  const worldBrief = `${verifiedContext}\n人物世界设定：${JSON.stringify([{ sourceId: 'wb:85' }])}`;
  const { service, calls } = harness({ raw, worldBrief });
  const result = await service.forge({ operationId: 'person-whole-life', cardIds: cards.map(card => card.id), random: { form: 0.001, quality: 0.1 } });
  assert.deepEqual(calls[0]?.proseNamePaths, [
    'subtypes.*', 'dossier.abilities.*.name', 'dossier.gear.*.name',
    'dossier.ascension.*.name', 'dossier.ascension.*.passiveName', 'dossier.ascension.*.activeName',
  ]);
  for (const path of [
    'dossier.relationships.*', 'dossier.gear.*.lore', 'dossier.abilities.*.lore', 'dossier.abilities.*.detail',
    'dossier.ascension.*.description', 'dossier.characterInfo',
    'fusion.*.contribution', 'worldClaims.*.claim', 'uncertainties.*', 'extraSections.*.title', 'extraSections.*.content',
  ]) {
    assert.ok(calls[0]?.prosePaths?.includes(path), path);
  }
  assert.ok(calls[0]?.prosePaths?.includes('annals.*.title'));
  assert.ok(!calls[0]?.prosePaths?.includes('dossier.abilities.*.effect'));
  assert.ok(!calls[0]?.prosePaths?.includes('dossier.gear.*.effect'));
  assert.deepEqual(result.exhibit.document.annals.map(row => row.stage), ['birth', 'development', 'turning-point', 'turning-point', 'late', 'death']);
  const profile = result.exhibit.document.dossier.profile as ShixiangPersonProfile;
  assert.equal(profile.stature, '158 厘米');
  assert.equal(profile.manner, '核账时先念货名。');
  const numbers = shixiangPersonNumbers(profile.stats!, profile.level!);
  assert.deepEqual(numbers.resources, { HP: 419, MP: 500, SP: 250 });
  assert.equal(numbers.attributes[3]?.formula, '5 + 0 + 2 = 7');

  const minorDrift = raw.replace('"allocated":2', '"allocated":1');
  const healed = await harness({ raw: minorDrift, worldBrief }).service.forge({ operationId: 'person-minor-points', cardIds: cards.map(card => card.id), random: { form: 0.001, quality: 0.1 } });
  assert.equal((healed.exhibit.document.dossier.profile as ShixiangPersonProfile).stats?.attributes.intelligence.allocated, 2);

  // 越界分配不再报错，而是按等级上限自动回收并重分配到「等级减 1」的合计。
  const invalid = raw.replace('"allocated":2', '"allocated":9');
  const reconciled = await harness({ raw: invalid, worldBrief }).service.forge({ operationId: 'person-invalid-points', cardIds: cards.map(card => card.id), random: { form: 0.001, quality: 0.1 } });
  const reconciledProfile = reconciled.exhibit.document.dossier.profile as ShixiangPersonProfile;
  const normalisedTotal = Object.values(reconciledProfile.stats!.attributes)
    .reduce((sum, entry) => sum + entry.allocated, 0);
  assert.equal(normalisedTotal, reconciledProfile.level! - 1);
  assert.ok(Object.values(reconciledProfile.stats!.attributes)
    .every(entry => entry.allocated >= 0 && entry.allocated <= 24));
});

test('唯一人物可炼成第七层并保留十二条年表，技能与装备各自定档', async () => {
  const rows = person.annals;
    const draft = {
    ...person,
    dossier: { ...person.dossier,
      uniqueReason: '只有她的神位能见证渡河而无归路之人的誓约。',
      profile: { ...person.dossier.profile, ageAtAnchor: '376岁', level: 25, lifeTier: '第七层级' },
      ascension: [
        { kind: 'law', name: '归路', passiveName: '辨岸', passiveEffect: '能看见归途曾经通往的水岸。', activeName: '再渡', activeEffect: '让受渡者看见此行失去的归路。', description: '她以渡河所失之路为凭，使两岸本来断绝的行路重新显现。', limit: '只作用于她亲自渡过的水面。', entryId: 'law' },
        { kind: 'divinity', name: '渡誓见证者', effect: '见证无归之人的渡河誓约。', limit: '受当事人自愿立誓约束。', entryId: 'a1' },
      ],
      abilities: [{ name: '风向辨认', quality: 'fine', effect: '从水面涌浪辨认局地风向。' }],
      gear: [{ name: '木灯', quality: 'common', effect: '供渡河人照明。' }],
    },
    history: '她于复兴纪元95年诞生于下桥街渡口，历经复兴纪元459年悟得归路法则并在复兴纪元499年留名地方公簿。',
    annals: [
      { ...rows[0], start: '复兴纪元95年' }, { ...rows[1], start: '复兴纪元125年' },
      annal('leave', 'turning-point', 186, '让渡', '辞去渡口职务后照料无家可归的旅客'),
      annal('first', 'turning-point', 281, '识潮', '暴潮中掌握第一个要素'),
      annal('second', 'turning-point', 345, '收留船工', '与流亡船工共事期间获得第二个要素'),
      annal('third', 'turning-point', 376, '海潮断航', '恢复航路期间获得第三个要素'),
      annal('authority', 'turning-point', 411, '渡河权能', '以此前三个要素融合出权能'),
      annal('law', 'turning-point', 459, '归路法则', '用权能融合源质而执掌归路'),
      { ...rows[2], title: '渡河登神', change: '于渡路主持异乡客的誓约并凝聚神位' },
      annal('farewell', 'late', 485, '辞船', '将几十年来照料的旅客送交同伴'),
      rows[3], annal('record', 'legacy', 510, '船灯入馆', '船灯与名字一起写入地方公簿'),
    ],
  };
  const request = { operationId: 'deity', cardIds: cards.map(card => card.id), random: { form: 0, quality: 0.9995 } };
  const result = await harness({ raw: JSON.stringify(draft) }).service.forge(request);
  assert.equal(result.exhibit.control.characterTier, 7);
  assert.equal(result.exhibit.control.quality, 'unique');
  assert.equal(result.exhibit.document.annals.length, 12);
  assert.deepEqual(result.exhibit.document.dossier.gear, draft.dossier.gear);
  const illicitElement = { ...person, dossier: { ...person.dossier, ascension: [
    { kind: 'element', name: '渡火', effect: '照见旧河床。', limit: '仅限熟悉的渡口。', entryId: 'a1' },
  ] } };
  await assert.rejects(harness({ raw: JSON.stringify(illicitElement) }).service.forge({ ...request, random: { form: 0, quality: 0 } }), /登神长阶能力不符合锁定层级/u);
  const invalid = { ...draft, dossier: { ...draft.dossier, ascension: draft.dossier.ascension.slice(0, 1) } };
  await assert.rejects(harness({ raw: JSON.stringify(invalid) }).service.forge(request), /登神长阶能力不符合锁定层级/u);
  await assert.rejects(harness({ raw: JSON.stringify(draft) }).service.forge({ ...request, random: { form: 0, quality: 0.85 } }), /锁定第 6 生命层级/u);
  const authorityDraft = { ...draft, dossier: { ...draft.dossier,
    profile: { ...draft.dossier.profile, level: 17, lifeTier: '第五层级' },
    ascension: [{ kind: 'authority', name: '渡河', effect: '短时令旧渡口水势转缓。', limit: '限于身边一段旧渡口。', entryId: 'authority' }],
  } };
  const authorityRequest = { ...request, random: { form: 0, quality: 0.7 } };
  assert.equal((await harness({ raw: JSON.stringify(authorityDraft) }).service.forge(authorityRequest)).exhibit.control.characterTier, 5);
  const prematureLaw = { ...authorityDraft, dossier: { ...authorityDraft.dossier, ascension: invalid.dossier.ascension } };
  await assert.rejects(harness({ raw: JSON.stringify(prematureLaw) }).service.forge(authorityRequest), /登神长阶能力不符合锁定层级/u);
});

test('人物史校验出生、成长、死亡和锚点年龄，修复后免费入馆', async () => {
  const invalid = [
    [{ ...person, annals: [person.annals[2]] }, /出生、成长、转折与死亡/u],
    [{ ...person, dossier: { ...person.dossier, profile: { ...person.dossier.profile, ageAtAnchor: '-5岁' } } }, /主节点实龄不能为负数/u],
  ] as const;
  for (const [bad, expectedError] of invalid) {
    const repo = new MemoryShixiangRepository();
    const prompts: string[] = [];
    const generator = { generate: async (_kind: string, prompt: string) => {
      prompts.push(prompt);
      return JSON.stringify(prompts.length === 1 ? bad : person);
    } };
    const service = new ShixiangService({
      namespace: () => ns, generator: generator as never,
      cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
      repository: repo, readLifeTier: () => 4, readBalance: () => 1000,
      readWorldBrief: async (_cards: AlchemyCard[], form: ShixiangForm, draw) => {
        assert.equal(form, '人物');
        assert.equal(draw?.characterTier, 1);
        assert.equal(draw?.quality, 'common');
        return `${verifiedContext}\n人物世界设定：测试世界书条目`;
      },
    });
    const result = await service.forge({ operationId: 'op-person', cardIds: cards.map(card => card.id), random: { form: 0.001, quality: 0.1 } });
    assert.equal(result.exhibit.control.form, '人物');
    assert.equal(result.exhibit.status, 'ready');
    assert.equal(result.exhibit.document.dossier.anchorId, 'a1');
    assert.equal(result.repaired, true);
    assert.match(prompts[1]!, expectedError);
    assert.match(prompts[0]!, /人物世界设定：测试世界书条目/u);
    assert.doesNotMatch(prompts[1]!, /人物世界设定：测试世界书条目|沿革写作总纲/u);
  }
});

test('生平略超建议篇幅仍可入馆，超过上限时只精简正文', async () => {
  const shortened = person.history + '她病逝后，侄女保留了原来的账簿。';
  const cases = [
    { length: 1450, shortened, accepted: false },
    { length: 1950, shortened, accepted: true },
    { length: 1950, shortened: '她一生留在渡口，病逝后侄女保留了账簿。', accepted: false },
  ];
  for (const { length, shortened, accepted } of cases) {
    const repo = new MemoryShixiangRepository();
    const history = person.history.padEnd(length, '字');
    const prompts: string[] = [];
    const callOptions: Array<GenerationOptions | undefined> = [];
    const generator = { generate: async (_kind: string, prompt: string, options?: GenerationOptions) => {
      prompts.push(prompt);
      callOptions.push(options);
      if (prompt.includes('将下列人物生平整理至')) {
        return JSON.stringify({ history: shortened, annals: [] });
      }
      return JSON.stringify({ ...person, history });
    } };
    const service = new ShixiangService({
      namespace: () => ns, generator: generator as never,
      cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
      repository: repo, readLifeTier: () => 4, readBalance: () => null,
      readWorldBrief: async () => verifiedContext,
    });
    const result = await service.forge({ operationId: 'person-length', cardIds: cards.map(card => card.id), random: { form: 0.001, quality: 0.1 } });
    assert.deepEqual(result.exhibit.document.annals, person.annals);
    assert.deepEqual(result.exhibit.document.dossier, person.dossier);
    assert.equal(result.exhibit.document.history, accepted ? shortened : history);
    assert.equal(result.repaired, accepted);
    assert.equal(prompts.length, length === 1450 ? 1 : 2);
    if (prompts[1]) assert.match(prompts[1], /将下列人物生平整理至 1900 字以内，能更短就更短[\s\S]*<STORYTELLING_STYLE>[\s\S]*"stage":"birth"[\s\S]*"stage":"death"/u);
    if (callOptions[1]) {
      assert.equal(callOptions[1].toolSchemaId, 'eyon.shixiang.history-revision.v1');
      assert.equal('prosePaths' in callOptions[1], false);
      assert.equal('buildJapanesePrompt' in callOptions[1], false);
    }
  }
});

test('主节点实龄接受常用写法，缺失时按生日与纪元精度换算', async () => {
  const cases = [
    { input: 39, expected: '39岁' },
    { input: '三十九周岁', expected: '39岁' },
    { input: '３９ 岁', expected: '39岁' },
    { input: '外表25岁，实龄39岁', expected: '39岁' },
    { input: '约39岁', expected: '38–39岁' },
    { input: '外表25岁', expected: '38–39岁' },
    { input: null, expected: '38–39岁' },
    { input: undefined, expected: '38–39岁' },
    { input: undefined, birth: '复兴纪元432年7月2日', anchor: '复兴纪元471年3月1日', expected: '38岁' },
    { input: '年龄待考', birth: '英雄纪元432年', expected: undefined },
  ];
  for (const { input, birth, anchor, expected } of cases) {
    const draft = {
      ...person,
      dossier: { ...person.dossier, profile: { ...person.dossier.profile, ageAtAnchor: input } },
      annals: person.annals.map(node => {
        if (node.stage === 'birth' && birth) return { ...node, start: birth, era: birth.slice(0, 4) };
        if (node.id === person.dossier.anchorId && anchor) return { ...node, start: anchor };
        return node;
      }),
    };
    const { service } = harness({ raw: JSON.stringify(draft) });
    const result = await service.forge({ operationId: 'person-age', cardIds: cards.map(card => card.id), random: { form: 0.001, quality: 0.1 } });
    assert.equal((result.exhibit.document.dossier.profile as { ageAtAnchor?: string }).ageAtAnchor, expected, String(input));
    assert.equal(result.repaired, false, String(input));
  }
});

test('物品只有中段轶事时拒绝入馆', async () => {
  const { service, repo } = harness({ raw: JSON.stringify({ ...validDoc, annals: [validDoc.annals[1]] }) });
  await assert.rejects(service.forge({ operationId: 'short', cardIds: cards.map(card => card.id), random: { form: 0.5, quality: 0.1 } }), /起源、演变和终结或最新确证/u);
  assert.equal((await repo.exhibits(ns)).length, 0);
});

test('现世变量、核验地理和已有人物出生年限制新档保存', async () => {
  const invalid = [
    [{ ...validDoc.annals[2], start: '复兴纪元521年' }, /晚于当前现世时间/u],
    [{ ...validDoc.annals[2], end: '复兴纪元520年4月1日' }, /结束时间.*晚于当前现世时间/u],
    [{ ...validDoc.annals[2], place: '阿斯塔利亚大陆-虚构大区-下桥街渡口' }, /缺少已检索的上级路径/u],
    [{ ...validDoc.annals[2], people: ['诺拉'] }, /超出已检索的出生/u],
  ] as const;
  for (const [terminal, reason] of invalid) {
    const { service, repo } = harness({ raw: JSON.stringify({ ...validDoc, annals: [...validDoc.annals.slice(0, 2), terminal] }) });
    await assert.rejects(service.forge({ operationId: 'invalid-anchor', cardIds: cards.map(card => card.id), random: { form: 0.5, quality: 0.1 } }), reason);
    assert.equal((await repo.exhibits(ns)).length, 0);
  }
  const { service } = harness({ worldBrief: '' });
  await assert.rejects(service.forge({ operationId: 'no-world-time', cardIds: cards.map(card => card.id), random: { form: 0.5, quality: 0.1 } }), /无法读取现世时间/u);
});

test('地点返修收到核验地理与原始证据，不重发创作提示', async () => {
  const prompts: string[] = [];
  const invalid = { ...validDoc, annals: [{ ...validDoc.annals[0], place: '阿斯塔利亚大陆-虚构大区-下桥街' }, ...validDoc.annals.slice(1)] };
  const service = new ShixiangService({
    namespace: () => ns,
    generator: { generate: async (_kind: string, prompt: string) => {
      prompts.push(prompt);
      return JSON.stringify(prompts.length === 1 ? invalid : validDoc);
    } } as never,
    cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    repository: new MemoryShixiangRepository(),
    readLifeTier: () => 1,
    readBalance: () => null,
    readWorldBrief: async () => [
      verifiedContext,
      '事相世界设定：[{"sourceId":"wb:12","content":"艾瑟嘉德的下桥街位于运河边。"}]',
      '证据定位：wb:12 指向下桥街原文',
      '仅供首稿构思的材料',
    ].join('\n'),
  });
  const result = await service.forge({ operationId: 'targeted-geo-repair', cardIds: cards.map(card => card.id), random: { form: 0.5, quality: 0.1 } });
  assert.equal(result.repaired, true);
  assert.equal(result.exhibit.document.annals[0]?.place, validDoc.annals[0]!.place);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1]!, /事相时地核验：[\s\S]*事相世界设定：[^\n]*下桥街位于运河边[\s\S]*wb:12 指向下桥街原文/u);
  assert.doesNotMatch(prompts[1]!, /<STORYTELLING_STYLE>|仅供首稿构思的材料/u);
});

test('在世人物支持 last-record 收尾与中文阶段名，首轮一次通过；顺序先转折后成长也允许', async () => {
  const livingPerson = {
    ...person,
    history: '她于复兴纪元450年生于下桥街渡工之家，复兴纪元464年汛期保下账册后，于复兴纪元469年正式接掌渡运杂货票据，直至复兴纪元512年仍在渡口清点船货。',
    annals: [
      { id: 'a0', stage: '出生', period: '复兴纪元450年', start: '复兴纪元450年', place: '阿斯塔利亚大陆-艾瑟嘉德-下桥街渡口', title: '出生', change: '她出生在下桥街渡工之家', people: [''] },
      { id: 'a1', stage: 'turning_point', period: '复兴纪元464年', start: '复兴纪元464年', place: '阿斯塔利亚大陆-艾瑟嘉德-下桥街渡口', title: '涨水保账', change: '少年时在洪水中护下货棚账册' },
      { id: 'a3', stage: '成长', period: '复兴纪元469年', start: '复兴纪元469年', place: '阿斯塔利亚大陆-艾瑟嘉德-下桥街渡口', title: '接掌柜台', change: '正式出师接掌下桥街渡运杂货票' },
      { id: 'a4', stage: '在世', period: '复兴纪元512年', start: '复兴纪元512年', place: '阿斯塔利亚大陆-艾瑟嘉德-下桥街渡口', title: '仍在渡口', change: '至今每天清点折页票据与往来船货' },
    ],
    dossier: {
      ...person.dossier,
      profile: { ...person.dossier.profile, ageAtAnchor: '14岁', lifeTier: '第一层级', level: '3' },
    },
  };
  const { service } = harness({ raw: JSON.stringify(livingPerson) });
  const result = await service.forge({ operationId: 'living-person', cardIds: cards.map(card => card.id), random: { form: 0.001, quality: 0.1 } });
  assert.equal(result.repaired, false);
  assert.equal(result.exhibit.document.annals.at(-1)?.stage, 'last-record');
  const revision = buildPersonHistoryRevision(result.exhibit.document.history, result.exhibit.document.annals);
  assert.match(revision, /仍在世.*last-record/u);
  assert.doesNotMatch(revision, /传主已故|保留年表中核定的死亡节点/u);

  const invalidLegacyAfterLiving = {
    ...livingPerson,
    annals: [...livingPerson.annals, annal('a5', 'legacy', 515, '后世传闻', '仍在世时不应挂死后后世节点')],
  };
  await assert.rejects(harness({ raw: JSON.stringify(invalidLegacyAfterLiving) }).service.forge({ operationId: 'bad-living', cardIds: cards.map(card => card.id), random: { form: 0.001, quality: 0.1 } }), /last-record 结束全表/u);
});

test('修复环支持报错带当前阶段指引并允许两轮有界自愈', async () => {
  const repo = new MemoryShixiangRepository();
  const calls: string[] = [];
  const draft1MissingTerminal = { ...person, annals: person.annals.slice(0, 3) };
  const draft2ShortBg = { ...person, dossier: { ...person.dossier, background: '太短的背景。' } };
  const generator = {
    generate: async (_kind: string, prompt: string) => {
      calls.push(prompt);
      if (calls.length === 1) return JSON.stringify(draft1MissingTerminal);
      if (calls.length === 2) return JSON.stringify(draft2ShortBg);
      return JSON.stringify(person);
    },
  };
  const service = new ShixiangService({
    namespace: () => ns, generator: generator as never,
    cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    repository: repo, readLifeTier: () => 1, readBalance: () => null,
    readWorldBrief: async () => verifiedContext,
  });
  const result = await service.forge({ operationId: 'two-repairs', cardIds: cards.map(card => card.id), random: { form: 0.001, quality: 0.1 } });
  assert.equal(result.repaired, true);
  assert.equal(calls.length, 3);
  assert.match(calls[1]!, /当前各行 stage: \[a0:birth, a3:development, a1:turning-point\]/u);
  assert.match(calls[1]!, /事相时地核验：/u);
  assert.match(calls[2]!, /background 至少 24 字/u);
  assert.doesNotMatch(calls[2]!, /80–150 字|事相时地核验：/u);
});

test('长角色名/聊天ID导致因果卡 sourceKey 超过 256 字符时，失败后原地重试不报 Zod too_big', async () => {
  const longSourceKey = `${'命定之诗与黄昏之歌-超长角色名'.repeat(15)}::${'chat-long-id-'.repeat(15)}::alchemy-source::bio:1`;
  assert.ok(longSourceKey.length > 256);
  const longCards = cards.map(card => ({ ...card, sourceKey: longSourceKey }));
  const repo = new MemoryShixiangRepository();
  let calls = 0;
  const generator = {
    generate: async () => {
      calls++;
      if (calls === 1) throw new Error('Custom API relay returned a placeholder error: <none>');
      return JSON.stringify(validDoc);
    },
  };
  const service = new ShixiangService({
    namespace: () => ns, generator: generator as never,
    cards: { cards: async () => structuredClone(longCards) } as unknown as AlchemyRepository,
    repository: repo, readLifeTier: () => 4, readBalance: () => 1000,
    readWorldBrief: async () => verifiedContext,
  });
  await assert.rejects(service.forge({ operationId: 'op-long-key', cardIds: longCards.map(card => card.id), random: { form: 0.5, quality: 0.1 } }));
  const retried = await service.forge({ operationId: 'op-long-key', cardIds: longCards.map(card => card.id), random: { form: 0.5, quality: 0.1 } });
  assert.equal(retried.exhibit.status, 'ready');
});

test('引文兼容同书版本、编码与唯一短号；跨书同号、歧义与缺失出处转待核实且无需重写', async () => {
  const worldBrief = [
    verifiedContext,
    `入选史料：${JSON.stringify(['worldbook:命定史料汇编v2:88', 'worldbook:港史:33', 'worldbook:山史:33'].map(sourceId => ({ sourceId })))}`,
    `事相世界设定：${JSON.stringify([{ sourceId: 'worldbook:命定之诗与黄昏之歌v4.3.4:122' }])}`,
  ].join('\n');
  const messyDraft = {
    ...validDoc,
    annals: [
      { ...validDoc.annals[0]!, evidenceRefs: ['worldbook:命定史料汇编v1:88', 'worldbook:88', 'worldbook:' + encodeURIComponent('命定史料汇编v2') + ':88', 'worldbook:未收录条目:999'] },
      validDoc.annals[1]!,
      validDoc.annals[2]!,
    ],
    hook: { ...validDoc.hook, place: '阿斯塔利亚大陆-错误旧地点', start: '复兴纪元499年' },
    fusion: [
      { cardId: '旧币', contribution: '仅用卡名写法的旧币凭据', target: 'a1' },
      { cardId: '守门人', contribution: '仅用卡名写法的担保人记录', target: 'a1' },
    ],
    worldClaims: [
      { claim: '艾瑟嘉德驻军早期实行冷锻封槽制', sourceIds: ['worldbook:命定之诗与黄昏之歌v4.3:122'] },
      { claim: '某条本轮未附原文的边缘传闻', sourceIds: ['worldbook:不存在的书籍:404'] },
      { claim: '另一书中同编号的记述', sourceIds: ['worldbook:命定史料v1:88'] },
      { claim: '两个条目共用的编号', sourceIds: ['33'] },
      { claim: '尚未找回的口述来源', sourceIds: [] },
    ],
    uncertainties: [],
  };
  const wrapped = `<think>先核对一下史料与卡名映射。</think>\n下面输出整理后的事相档案：\n\`\`\`json\n${JSON.stringify(messyDraft)}\n\`\`\`\n以上为全部内容。`;
  const { service } = harness({ raw: wrapped, worldBrief });
  const result = await service.forge({ operationId: 'self-heal-item', cardIds: cards.map(card => card.id), random: { form: 0.5, quality: 0.1 } });
  assert.equal(result.repaired, false);
  assert.equal(result.exhibit.status, 'ready');
  assert.deepEqual(result.exhibit.document.fusion.map(item => item.cardId), ['c1::旧币::物件', 'c2::守门人::人物']);
  assert.deepEqual(result.exhibit.document.worldClaims, [
    { claim: '艾瑟嘉德驻军早期实行冷锻封槽制', sourceIds: ['worldbook:命定之诗与黄昏之歌v4.3.4:122'] },
  ]);
  assert.deepEqual(result.exhibit.document.annals[0]?.evidenceRefs, ['worldbook:命定史料汇编v2:88']);
  assert.deepEqual(result.exhibit.document.uncertainties, messyDraft.worldClaims.slice(1).map(item => '待核实（本轮未附对应原文出处）：' + item.claim));
  assert.equal(result.exhibit.document.hook.place, validDoc.annals[1]!.place);
  assert.equal(result.exhibit.document.hook.start, validDoc.annals[1]!.start);
});

test('自愈兜底：人物遗落anchorId回退、五维±1自愈与软篇幅边界一次跑通', async () => {
  const stats = {
    attributes: {
      strength: { base: 3, allocated: 0 }, dexterity: { base: 2, allocated: 0 },
      constitution: { base: 4, allocated: 0 }, intelligence: { base: 5, allocated: 1 },
      spirit: { base: 3, allocated: 0 },
    },
    resourceMultipliers: { hp: 1, mpSp: 1 },
  };
  const softPerson = {
    ...person,
    intro: '她把下桥街每次进出货物的木牌与收据都收进那只防潮铜盒，几十年从未漏账，连北岸新来的船主也要先请她点头。',
    annals: person.annals.map((row, idx) => (idx === 1
      ? { ...row, change: '她在对岸药铺当学徒时学会核对干货重量、药材封蜡与担保人签押，从此成了渡口上下都公认最挑剔也最稳妥的掌柜。' }
      : row)),
    dossier: {
      ...person.dossier,
      anchorId: 'legacy-or-missing',
      identity: '下桥街渡运杂货店与干仓名册的老掌柜，兼顾两岸行商担保、押物留痕与汛前验票。',
      encounter: '阴雨清晨在渡口石阶旁都能见到她拎着包铜木盒蹲在货堆边，按先货名、再封蜡、最后核对担保人押物的固定顺序一笔一笔慢慢验完整船单据。',
      background: '她生于下桥街渡工之家，少年在对岸药铺学艺核货，涨水冲毁老收货棚后她改制双联折页票据并沿用十年，退位前将完整账盒交由侄女接手照看。',
      profile: { ...person.dossier.profile, stats },
    },
  };
  const { service } = harness({ raw: JSON.stringify(softPerson), worldBrief: verifiedContext });
  const result = await service.forge({ operationId: 'self-heal-person', cardIds: cards.map(card => card.id), random: { form: 0.001, quality: 0.1 } });
  assert.equal(result.repaired, false);
  assert.equal(result.exhibit.status, 'ready');
  assert.equal(result.exhibit.document.dossier.anchorId, person.hook.entryId);
  assert.equal((result.exhibit.document.dossier.profile as ShixiangPersonProfile).stats?.attributes.intelligence.allocated, 2);

  // 未显式填 anchorId 时，自动以死亡/最后确证节点定格并按享年或现龄换算年龄
  const withoutAnchor = structuredClone(softPerson);
  delete (withoutAnchor.dossier as { anchorId?: unknown }).anchorId;
  withoutAnchor.dossier.profile.ageAtAnchor = '67岁';
  const autoRepo = new MemoryShixiangRepository();
  const autoRes = await new ShixiangService({
    namespace: () => ns,
    generator: { generate: async () => JSON.stringify(withoutAnchor) } as never,
    cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    repository: autoRepo, readLifeTier: () => 4, readBalance: () => null,
    readWorldBrief: async () => verifiedContext,
  }).forge({ operationId: 'auto-terminal-anchor', cardIds: cards.map(card => card.id), random: { form: 0.001, quality: 0.1 } });
  assert.equal(autoRes.exhibit.document.dossier.anchorId, 'a4');
  assert.equal((autoRes.exhibit.document.dossier.profile as ShixiangPersonProfile).ageAtAnchor, '67岁');
});

test('地点自愈与年表阶段时间跨度重叠兼容：王国子路径补全、世界书地名兜底、相邻跨度不死卡、登神括号剥除', async () => {
  const geoBrief = [
    `事相时地核验：${JSON.stringify({
      time: '复兴纪元520年-03月-04日',
      places: ['阿斯塔利亚大陆-东陆-索伦蒂斯王国-圣港', '阿斯塔利亚大陆-艾瑟嘉德-下桥街渡口'],
      people: [],
    })}`,
    `事相世界设定：${JSON.stringify([{ sourceId: 'worldbook:大陆地理:12', title: '[势力] 寒礁公国', content: '寒礁公国位于西南海岸，以黑岩城为首府。' }])}`,
  ].join('\n');

  const draft = {
    ...person,
    annals: [
      { ...person.annals[0]!, place: '阿斯塔利亚大陆-艾瑟嘉德-下桥街渡口' },
      { ...person.annals[1]!, start: '复兴纪元460年', end: '复兴纪元472年', place: '索伦蒂斯王国-银帆城' },
      { ...person.annals[2]!, start: '复兴纪元468年', place: '寒礁公国-黑岩城' },
      person.annals[3]!,
    ],
    dossier: {
      ...person.dossier,
      anchorId: 'a2',
      profile: { species: '人类', occupation: '船员', level: 13, lifeTier: '第四层级' },
      ascension: [{ kind: 'element', name: '༺潮声辨向༻', effect: '风浪中分辨航道回声。', limit: '仅限水面或岸边。', entryId: 'a1' }],
    },
  };
  const { service } = harness({ raw: JSON.stringify(draft), worldBrief: geoBrief });
  const result = await service.forge({ operationId: 'place-and-span-heal', cardIds: cards.map(card => card.id), random: { form: 0.001, quality: 0.55 } });
  assert.equal(result.repaired, false);
  assert.equal(result.exhibit.status, 'ready');
  assert.equal(result.exhibit.document.annals[1]?.place, '阿斯塔利亚大陆-东陆-索伦蒂斯王国-银帆城');
  assert.equal(result.exhibit.document.annals[2]?.place, '阿斯塔利亚大陆-寒礁公国-黑岩城');
  assert.equal((result.exhibit.document.dossier.ascension as Array<{ name: string }>)[0]?.name, '潮声辨向');
});

test('事相接入 Canon 绑定与有效性判定：回滚后判定为 stale，旧藏品保持 unbound', async () => {
  const branch: CanonBranch = {
    schema: 'eyon.canon.branch.v1',
    branchId: 'canon:eyon:chat-1',
    characterKey: ns.characterKey,
    chatId: ns.chatId,
    headRevision: 1,
    revisions: [{
      revision: 1, parentRevision: 0, deltaId: 'delta-1', actionId: 'act-1',
      assistantMessageId: 5, receiptId: 'receipt-1', status: 'active', createdAt: 1,
    }],
    actions: [{
      schema: 'eyon.canon.intervention-action.v1',
      actionId: 'act-1', branchId: 'canon:eyon:chat-1',
      runId: 'run-1', userMessageId: 4, assistantMessageId: 5,
      rawCommand: '', actionRecord: '港务封仓变更', sourceRefs: ['chat:5'],
      occurredAt: { label: '复兴纪元480年' },
      createdAt: 1,
    }],
    deltas: [{
      schema: 'eyon.canon.intervention-delta.v1',
      deltaId: 'delta-1', branchId: 'canon:eyon:chat-1', revision: 1, parentRevision: 0, actionRef: 'act-1',
      effectiveFrom: { label: '复兴纪元480年' },
      cascadeScope: { entityIds: ['entity:box'], locations: ['下桥街'], subjectNames: [] },
      preserves: [], supersedesDeltaIds: [], dependsOnDeltaIds: [],
      status: 'active', verified: true, preconditionFactIds: [], createdAt: 1,
      operations: [{
        op: 'assert', factKey: 'fact-harbor-box', originalFactIds: [],
        current: {
          factId: 'fact-harbor-1', subjectEntityId: 'entity:box',
          predicate: 'archivedAt', object: '下桥街', statement: '黄铜票据盒藏于下桥街渡口。',
          temporalScope: '复兴纪元480年', spatialScope: '下桥街',
          epistemicStatus: 'generated', confidence: 'medium',
          sourceRefs: ['chat:5'], sourceSnapshotIds: [], sourceSpans: [],
          revisionIntroduced: 1, revisionRetired: null,
        },
      }],
    }],
    receipts: [],
    createdAt: 1,
    updatedAt: 1,
  };
  const resolvedView: CanonResolvedView = {
    schema: 'eyon.canon.resolved-view.v1',
    viewId: 'view-1', branchId: branch.branchId, requestedRevision: 1, resolvedRevision: 1,
    queryScopeHash: 'hash-1', activeFacts: [branch.deltas[0]!.operations[0]!.current],
    inactiveFacts: [], uncertainItems: [], eventRelations: [],
    personViews: [], passageViews: [],
    resolutionReceipt: {
      schema: 'eyon.canon.resolve-receipt.v1',
      branchId: branch.branchId, requestedRevision: 1, resolvedRevision: 1,
      queryScopeHash: 'hash-1', appliedDeltaIds: ['delta-1'],
      skippedDeltaIds: [], supersededDeltaIds: [], uncertainItems: [],
    },
  };

  const repo = new MemoryShixiangRepository();
  const service = new ShixiangService({
    namespace: () => ns,
    generator: { generate: async () => JSON.stringify(validDoc) } as never,
    cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    repository: repo, readLifeTier: () => 4, readBalance: () => null,
    readWorldBrief: async () => verifiedContext,
    readWorldContext: async () => ({
      text: verifiedContext,
      canonResolvedView: resolvedView,
      canonBranch: branch,
      extraDependencies: {
        factIds: ['fact-harbor-1'],
        operationRefs: [{ deltaId: 'delta-1', factKey: 'fact-harbor-box' }],
        sourceRefs: ['chat:5'],
      },
    }),
  });

  const forged = await service.forge({
    operationId: 'canon-bound-sx',
    cardIds: cards.map(card => card.id),
    random: { form: 0.5, quality: 0.1 },
  });
  assert.ok((forged.exhibit.canonBindings?.length ?? 0) > 0);
  assert.equal(forged.exhibit.canonBindings?.[0]?.artifactType, 'shixiang');
  assert.equal(assessShixiangExhibitCanon(forged.exhibit, branch), 'current');

  // 模拟楼层删楼回滚：delta-1 转为 reverted，branch.headRevision 降为 0
  const revertedBranch: CanonBranch = {
    ...branch,
    headRevision: 0,
    revisions: [{ ...branch.revisions[0]!, status: 'reverted' }],
    deltas: [{ ...branch.deltas[0]!, status: 'reverted' }],
  };
  assert.equal(assessShixiangExhibitCanon(forged.exhibit, revertedBranch), 'stale');

  // 无 canonBindings 的旧事相藏品保持 unbound 兼容
  const legacy = { ...forged.exhibit };
  delete legacy.canonBindings;
  assert.equal(assessShixiangExhibitCanon(legacy, branch), 'unbound');
});

test('事相炼成固定启用自由跨界放开模式并支持自选灵感方向：始终屏蔽原场景引文锚点并注入跨域反照搬规则', async () => {
  const capturedPrompts: string[] = [];
  const freeCards = [
    { ...cards[0]!, name: '浊流木桶', quote: 'ONLY_BUCKET_QUOTE_SCENE_12345' },
    { ...cards[1]!, name: '旧票据', quote: 'ONLY_TICKET_QUOTE_SCENE_67890' },
  ];
  const freeRepo = new MemoryShixiangRepository();
  const freeService = new ShixiangService({
    namespace: () => ns,
    generator: {
      generate: async (_kind: string, prompt: string) => {
        capturedPrompts.push(prompt);
        return JSON.stringify(validDoc);
      },
    } as never,
    cards: { cards: async () => freeCards } as unknown as AlchemyRepository,
    repository: freeRepo,
    readLifeTier: () => 4,
    readBalance: () => null,
    readWorldBrief: async (_cards, _form, _draw, direction) => {
      assert.equal(direction, '古早天文仪与边境观测员');
      return `${verifiedContext}\n本炉跨域载体方向启发：星象仪`;
    },
  });

  await freeService.forge({
    operationId: 'freeform-creative',
    cardIds: freeCards.map(c => c.id),
    random: { form: 0.5, quality: 0.1 },
    creativeDirection: '古早天文仪与边境观测员',
  });
  assert.match(capturedPrompts[0]!, /跨界放开创作模式/u);
  assert.match(capturedPrompts[0]!, /严格杜绝“投A得A”/u);
  assert.match(capturedPrompts[0]!, /古早天文仪与边境观测员/u);
  assert.doesNotMatch(capturedPrompts[0]!, /ONLY_BUCKET_QUOTE_SCENE_12345/);
});

test('防撞车拦截世界书既有名人与已定在任帝王，并支持 content_blocked 去引文降敏重跑', async () => {
  const antiCollisionBrief = [
    verifiedContext,
    `既有名人与在任席位禁区：${JSON.stringify({
      names: ['奥瑞莉亚'],
      seats: [{ scope: '奥瑞亚帝国', record: '统治者：奥瑞莉亚女皇' }],
    })}`,
  ].join('\n');

  const reusedPerson = { ...person, title: '奥瑞莉亚·圣环' };
  await assert.rejects(
    harness({ raw: JSON.stringify(reusedPerson), worldBrief: antiCollisionBrief }).service.forge({
      operationId: 'anti-collision-name', cardIds: cards.map(c => c.id), random: { form: 0.001, quality: 0.1 },
    }),
    /已有角色须沿用原生卒记录/u,
  );

  const forgedMonarch = {
    ...person,
    title: '卡琳娜',
    dossier: { ...person.dossier, identity: '奥瑞亚帝国当代女皇，在白曜城颁布新税令。' },
  };
  await assert.rejects(
    harness({ raw: JSON.stringify(forgedMonarch), worldBrief: antiCollisionBrief }).service.forge({
      operationId: 'anti-collision-seat', cardIds: cards.map(c => c.id), random: { form: 0.001, quality: 0.1 },
    }),
    /世界书已确定「奥瑞亚帝国」的在任席位/u,
  );

  const prompts: string[] = [];
  const repo = new MemoryShixiangRepository();
  const safeService = new ShixiangService({
    namespace: () => ns,
    generator: {
      generate: async (_kind: string, prompt: string) => {
        prompts.push(prompt);
        if (prompts.length === 1) {
          throw new CustomApiRequestError('content_blocked', '模型触发内容安全拦截（SAFETY）');
        }
        return JSON.stringify(person);
      },
    } as never,
    cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    repository: repo,
    readLifeTier: () => 4,
    readBalance: () => null,
    readWorldBrief: async () => antiCollisionBrief,
  });
  const recovered = await safeService.forge({
    operationId: 'blocked-soft-fallback',
    cardIds: cards.map(c => c.id),
    random: { form: 0.001, quality: 0.1 },
  });
  assert.equal(recovered.repaired, true);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1]!, /史志降敏保底/u);
});

test('单轮直出流畅现代中文，统一注入语体与叙事规范且缺少年表纪年时自动拦截修复', async () => {
  const missingYearDoc = {
    ...validDoc,
    history: '早年军方曾委托试铸这批轻剑，后来木箱破损后才发觉封槽引寒，直到守军解散才一并停产。',
  };
  const calls: string[] = [];
  const repo = new MemoryShixiangRepository();
  const service = new ShixiangService({
    namespace: () => ns,
    generator: {
      generate: async (_kind: string, prompt: string) => {
        calls.push(prompt);
        if (calls.length === 1) {
          return JSON.stringify(missingYearDoc);
        }
        return JSON.stringify(validDoc);
      },
    } as never,
    cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    repository: repo,
    readLifeTier: () => 4,
    readBalance: () => null,
    readWorldBrief: async () => verifiedContext,
  });

  const forged = await service.forge({
    operationId: 'direct-cn-year-repair',
    cardIds: cards.map(c => c.id),
    random: { form: 0.5, quality: 0.1 },
  });
  assert.equal(forged.repaired, true);
  assert.equal(calls.length, 2);
  assert.match(calls[0]!, /<WORLD_REGISTER>/u);
  assert.match(calls[0]!, /<STORYTELLING_STYLE>/u);
  assert.doesNotMatch(calls[0]!, /<!-- ja:|TRANSLATION_DRAFT_PROTOCOL|SHIXIANG_INDEPENDENT_TRANSLATION|日本西洋奇幻小说日文/u);
  assert.match(calls[1]!, /叙事正文 history 缺少与年表对应的阿拉伯数字纪年/u);
  assert.match(calls[1]!, /保留[^。]*正文中与年表一致的纪年/u);
  assert.doesNotMatch(calls[1]!, /<STORYTELLING_STYLE>|<世界书核定摘录>/u);
  assert.match(forged.exhibit.document.history, /复兴纪元401年/u);
  assert.match(forged.exhibit.document.history, /复兴纪元403年/u);
  assert.match(forged.exhibit.document.history, /复兴纪元438年/u);
});

test('民俗标签出现标点句段或过长时触发拦截修复，按有序精炼词条入馆', async () => {
  const messyCustom = {
    ...validDoc,
    title: '留席礼',
    subtypes: ['持续性'],
    history: '下桥街于复兴纪元401年起流传此俗，直到复兴纪元418年仍见沿用。',
    annals: [
      annal('a0', 'origin', 401, '起例', '立下交班留席之规'),
      annal('a1', 'last-record', 418, '沿用', '港务夜班仍照例留席'),
    ],
    dossier: {
      practice: '夜班交接前末席留空半刻钟。',
      participants: '渡口夜班水手',
      occasion: '每日子夜换班前',
      placeScope: '下桥街渡口码头',
      circulationStatus: '仍在实行',
      impactScale: ['下桥街渡口东岸，以及夜间所有停泊船只的码头区域', '夜班水手行当', '渡口后勤补给'],
      groupShaping: ['交班末席留空', '以旧铃代催促', '不问前班去向'],
      userOpportunities: ['帮夜班水手代办登记赚诺斯盾', '凭夜巡凭证接触领航行会', '查清旧渡口失踪案线索'],
    },
  };
  const cleanCustom = {
    ...messyCustom,
    dossier: {
      ...messyCustom.dossier,
      impactScale: ['下桥街渡口东岸', '夜班水手与引水人', '港务调度与商栈'],
    },
  };
  const prompts: string[] = [];
  const service = new ShixiangService({
    namespace: () => ns,
    generator: {
      generate: async (_kind: string, prompt: string) => {
        prompts.push(prompt);
        return JSON.stringify(prompts.length === 1 ? messyCustom : cleanCustom);
      },
    } as never,
    cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    repository: new MemoryShixiangRepository(),
    readLifeTier: () => 4,
    readBalance: () => null,
    readWorldBrief: async () => verifiedContext,
  });

  const forged = await service.forge({
    operationId: 'custom-tag-guard',
    cardIds: cards.map(c => c.id),
    random: { form: formRollFor('民俗'), quality: 0.1 },
  });
  assert.equal(forged.repaired, true);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1]!, /影响范围 标签.*过长或含标点/u);
  assert.deepEqual(forged.exhibit.document.dossier.impactScale, ['下桥街渡口东岸', '夜班水手与引水人', '港务调度与商栈']);
});

test('人物衍生数值静默自愈与修复语言分流：复合层级/跨偏差五维溢出重配/乘数回填/巨兽倍率保留/译后修复直出中文', async () => {
  const lawEntry = {
    kind: 'law',
    name: '归路',
    passiveName: '辨岸',
    passiveEffect: '能看见归途曾经通往的水岸。',
    activeName: '再渡',
    activeEffect: '让受渡者看见此行失去的归路。',
    description: '她以渡河所失之路为凭，使两岸断绝的行路显现。',
    limit: '只作用于她亲自渡过的水面。',
    entryId: 'a1',
  };
  const tier6Draft = {
    ...person,
    dossier: {
      ...person.dossier,
      profile: {
        ...person.dossier.profile,
        level: 'Lv.22',
        lifeTier: '神话级（22级）',
        stats: {
          attributes: {
            strength: { base: 6, allocated: 10 },
            dexterity: { base: 5, allocated: 8 },
            constitution: { base: 5, allocated: 6 },
            intelligence: { base: 4, allocated: 2 },
            spirit: { base: 5, allocated: 0 },
          },
          resourceMultipliers: { hp: 1, mpSp: 1 },
        },
      },
      ascension: [lawEntry],
    },
  };
  const tier6Req = { operationId: 'tier6-reconcile', cardIds: cards.map(c => c.id), random: { form: 0, quality: 0.85 } };
  const healed = await harness({ raw: JSON.stringify(tier6Draft), worldBrief: verifiedContext }).service.forge(tier6Req);
  assert.equal(healed.repaired, false);
  const healedProfile = healed.exhibit.document.dossier.profile as ShixiangPersonProfile;
  assert.equal(healedProfile.level, 22);
  assert.equal(healedProfile.lifeTier, '第六层级');
  const attrs = Object.values(healedProfile.stats!.attributes);
  assert.equal(attrs.reduce((sum, item) => sum + item.allocated, 0), 21);
  assert.ok(attrs.every(item => item.base + 5 + item.allocated <= 18));
  assert.deepEqual(healedProfile.stats!.resourceMultipliers, { hp: 40, mpSp: 80 });

  // 巨兽同倍整数乘数（MC=2）原样保留；ascension 已符合六层时边界等级 20 自动夹逼到 21
  const giantBoundary = structuredClone(tier6Draft);
  giantBoundary.dossier.profile.level = 20 as unknown as string;
  giantBoundary.dossier.profile.lifeTier = '第六階層';
  giantBoundary.dossier.profile.stats.resourceMultipliers = { hp: 80, mpSp: 160 };
  const giantRes = await harness({ raw: JSON.stringify(giantBoundary), worldBrief: verifiedContext }).service.forge({
    ...tier6Req,
    operationId: 'tier6-giant-boundary',
  });
  const giantProfile = giantRes.exhibit.document.dossier.profile as ShixiangPersonProfile;
  assert.equal(giantProfile.level, 21);
  assert.equal(giantProfile.lifeTier, '第六层级');
  assert.deepEqual(giantProfile.stats!.resourceMultipliers, { hp: 80, mpSp: 160 });

  // 非法/缺失乘数按层级补回；一层非巨兽等倍乘数重置为 1/1，带体长暗示的巨兽保留；跨层过大不静默夹逼；实龄偏差自动纠偏；直出双层壳可解包
  const baseTier1Attrs = {
    strength: { base: 3, allocated: 0 }, dexterity: { base: 2, allocated: 0 },
    constitution: { base: 4, allocated: 0 }, intelligence: { base: 5, allocated: 2 },
    spirit: { base: 3, allocated: 0 },
  };
  const tier1Req = { cardIds: cards.map(c => c.id), random: { form: 0, quality: 0.1 } };
  const tier1ZeroMult = { ...person, dossier: { ...person.dossier, profile: { ...person.dossier.profile, ageAtAnchor: '26岁', stats: { attributes: baseTier1Attrs, resourceMultipliers: { hp: 0, mpSp: 0 } } } } };
  const tier1ZeroRes = await harness({ raw: JSON.stringify(tier1ZeroMult), worldBrief: verifiedContext }).service.forge({ ...tier1Req, operationId: 'tier1-zero-mult' });
  const tier1ZeroProfile = tier1ZeroRes.exhibit.document.dossier.profile as ShixiangPersonProfile;
  assert.equal(tier1ZeroRes.repaired, false);
  assert.equal(tier1ZeroProfile.ageAtAnchor, '38–39岁');
  assert.deepEqual(tier1ZeroProfile.stats!.resourceMultipliers, { hp: 1, mpSp: 1 });

  const tier1FakeGiant = { ...person, dossier: { ...person.dossier, profile: { ...person.dossier.profile, stats: { attributes: baseTier1Attrs, resourceMultipliers: { hp: 10, mpSp: 10 } } } } };
  const tier1FakeRes = await harness({ raw: JSON.stringify(tier1FakeGiant), worldBrief: verifiedContext }).service.forge({ ...tier1Req, operationId: 'tier1-fake-giant' });
  assert.deepEqual((tier1FakeRes.exhibit.document.dossier.profile as ShixiangPersonProfile).stats!.resourceMultipliers, { hp: 1, mpSp: 1 });

  const tier1RealGiant = { ...person, dossier: { ...person.dossier, profile: { ...person.dossier.profile, stature: '体长12米', stats: { attributes: baseTier1Attrs, resourceMultipliers: { hp: 2, mpSp: 2 } } } } };
  const tier1RealRes = await harness({ raw: JSON.stringify(tier1RealGiant), worldBrief: verifiedContext }).service.forge({ ...tier1Req, operationId: 'tier1-real-giant' });
  assert.deepEqual((tier1RealRes.exhibit.document.dossier.profile as ShixiangPersonProfile).stats!.resourceMultipliers, { hp: 2, mpSp: 2 });

  const tier1TooHigh = { ...person, dossier: { ...person.dossier, profile: { ...person.dossier.profile, level: 10, lifeTier: '第三层级' } } };
  await assert.rejects(
    harness({ raw: JSON.stringify(tier1TooHigh), worldBrief: verifiedContext }).service.forge({ ...tier1Req, operationId: 'tier1-too-high' }),
    /锁定第 1 生命层级/u,
  );

  const wrappedDirect = JSON.stringify({ explanation: '核验完毕', result: { document: person } });
  const wrappedRes = await harness({ raw: wrappedDirect, worldBrief: verifiedContext }).service.forge({ ...tier1Req, operationId: 'tier1-wrapped-direct' });
  assert.equal(wrappedRes.exhibit.document.title, '艾妲·维尔');

  // 已翻译中文草稿触发纪年嵌入校验修复时，不再附带 prosePaths / buildJapanesePrompt
  const seenOptions: Array<Record<string, unknown>> = [];
  const missingYear = { ...person, history: '她生于下桥街渡工之家，少年前往对岸药铺当学徒核对票据。后来涨水毁掉收货棚，她改用折页收货票让交不出票款的人也能过河；晚年把账盒交给侄女并在家中病逝。' };
  const cnRepairService = new ShixiangService({
    namespace: () => ns,
    generator: {
      generate: async (_kind: string, _prompt: string, options: Record<string, unknown> = {}) => {
        seenOptions.push(options);
        const raw = JSON.stringify(seenOptions.length === 1 ? missingYear : person);
        (options.shouldTranslateDraft as ((draft: string) => boolean) | undefined)?.(raw);
        return raw;
      },
    } as never,
    cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    repository: new MemoryShixiangRepository(),
    readLifeTier: () => 4,
    readBalance: () => null,
    readWorldBrief: async () => verifiedContext,
  });
  const cnRepaired = await cnRepairService.forge({ operationId: 'cn-repair-no-jp', cardIds: cards.map(c => c.id), random: { form: 0, quality: 0.1 } });
  assert.equal(cnRepaired.repaired, true);
  assert.equal(seenOptions.length, 2);
  assert.equal('prosePaths' in seenOptions[1]!, false);
  assert.equal('buildJapanesePrompt' in seenOptions[1]!, false);

  // 译前门控拦截缺少必备 stage 的未翻译日文草稿时，修复轮保留 prosePaths / buildJapanesePrompt，且兜底中文提示含译回约束
  const jpSeenOptions: Array<Record<string, unknown>> = [];
  const jpPrompts: string[] = [];
  const brokenStageDraft = { ...person, annals: [person.annals[2]!] };
  const jpRepairService = new ShixiangService({
    namespace: () => ns,
    generator: {
      generate: async (_kind: string, prompt: string, options: Record<string, unknown> = {}) => {
        jpSeenOptions.push(options);
        jpPrompts.push(prompt);
        const raw = JSON.stringify(jpSeenOptions.length === 1 ? brokenStageDraft : person);
        const allow = (options.shouldTranslateDraft as ((draft: string) => boolean) | undefined)?.(raw);
        assert.equal(allow, jpSeenOptions.length === 2);
        return raw;
      },
    } as never,
    cards: { cards: async () => structuredClone(cards) } as unknown as AlchemyRepository,
    repository: new MemoryShixiangRepository(),
    readLifeTier: () => 4,
    readBalance: () => null,
    readWorldBrief: async () => verifiedContext,
  });
  const jpRepaired = await jpRepairService.forge({ operationId: 'jp-repair-kept', cardIds: cards.map(c => c.id), random: { form: 0, quality: 0.1 } });
  assert.equal(jpRepaired.repaired, true);
  assert.equal(typeof jpSeenOptions[1]!.buildJapanesePrompt, 'function');
  assert.ok(Array.isArray(jpSeenOptions[1]!.prosePaths));
  assert.match(jpPrompts[1]!, /切勿保留未译日文/u);
});
