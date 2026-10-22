import assert from 'node:assert/strict';
import test from 'node:test';
import { assembleAlchemyContext } from '../src/alchemy/context.ts';
import type { AlchemyCausalChain } from '../src/alchemy/model.ts';
import type { RuntimeWorldbookSource } from '../src/retrieval/contracts.ts';
import { loadRuntimeWorldbookCorpus, type RuntimeContextSourceProvider } from '../src/runtime/contracts.ts';

const namespace = { characterKey: '命定之诗', chatId: 'alchemy-context' };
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
  const result = await assembleAlchemyContext(sources, { chains, kind: 'monster', historicalPreference: '混乱纪元240年北城', namespace });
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
  const result = await assembleAlchemyContext(sources, { chains, kind: 'monster', namespace });
  assert.doesNotMatch(result, /扣除999FP|真王面板|永远照搬/u);
  assert.match(result, /北城城门每逢夜晚关闭/u);
});

test('人物资料必须在所选链路或显式选择中有名字，不因同地或关联条目递归偷渡', async () => {
  const sources = provider([
    worldbook(1, '北城', '北城的卫队由鲁恩与玛娜掌管'),
    worldbook(2, '【人物】玛娜', '姓名：玛娜\n性别：女\n背景故事：玛娜在北城经营染坊，喜欢秘密舞会', ['北城']),
    worldbook(3, '【人物】鲁恩', '姓名：鲁恩\n性别：男\n背景故事：鲁恩在北城组织守夜营', ['北城']),
  ], [{ sourceId: 'mvu:玛娜', title: '玛娜', content: '姓名：玛娜\n独有信息：银针藏在衣领' }]);
  const result = await assembleAlchemyContext(sources, { chains, kind: 'event', selectedCharacterNames: ['鲁恩'], namespace });
  assert.match(result, /鲁恩在北城组织守夜营/u);
  assert.doesNotMatch(result, /秘密舞会|银针藏在衣领/u);
});

test('生命层级与奖励品质规则仅在怪物路线受控单列，保留全文不偷换输出结构', async () => {
  const lengthy = '第三生命层级以精锐魔物为基准\n' + '边界细则完整保留'.repeat(2400) + '\n完整末尾：不得自动发奖';
  const sources = provider([
    worldbook(1, '北城', '北城有古老的封门习俗'),
    worldbook(2, '生命层级', lengthy),
    worldbook(3, '装备品质规则', '装备品质分级对应一至六层，奖励需要实际取得'),
  ]);
  const monster = await assembleAlchemyContext(sources, { chains, kind: 'monster', namespace });
  assert.ok(monster.includes(JSON.stringify(lengthy)));
  assert.match(monster, /奖励需要实际取得/u);
  const event = await assembleAlchemyContext(sources, { chains, kind: 'event', namespace });
  assert.doesNotMatch(event, /完整末尾：不得自动发奖|奖励需要实际取得/u);
});

test('没有适合条目明确unknown，宿主枚举不完整拒绝冒充完整检索', async () => {
  const empty = await assembleAlchemyContext(provider([]), { chains, kind: 'monster', namespace });
  assert.match(empty, /入选史料：unknown/u);
  const incomplete = provider([worldbook(1, '北城', '北城城门在夜间关闭')]);
  delete incomplete.getWorldbookCorpus;
  await assert.rejects(assembleAlchemyContext(incomplete, { chains, kind: 'monster', namespace }), /incomplete/u);
});
