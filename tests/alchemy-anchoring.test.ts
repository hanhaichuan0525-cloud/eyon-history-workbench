import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAlchemyDocument } from '../src/alchemy/model.ts';
import { assertMonsterAnchoring } from '../src/alchemy/anchoring.ts';

const MATERIAL = [
  '【炼金历史资料｜只读参考】',
  '当前聊天时地：{"era":"复兴纪元","location":"阿斯塔利亚大陆-中部-旧王国-雾晶港"}',
  '入选史料：[{"title":"[本体][势力]雾晶港","content":"雾晶港的旧盐仓滩在神明纪元之后改作回流渠。"}]',
].join('\n');

function monster(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kind: 'monster',
    title: '翻底的',
    hook: '井水先臭三天',
    tier: 3,
    era: '复兴纪元',
    time: '复兴纪元 488 年 · 冬',
    location: '阿斯塔利亚大陆-中部-雾晶港-旧盐仓滩',
    historyFit: '本次炼金新增的挑战，与旧盐仓滩的潮汛相容。',
    appearance: '一条两臂长的白鳝。',
    behavior: '只在退潮前两个时辰上滩。',
    abilities: [{ name: '翻底', effect: '把沉下去的东西翻上来', counterplay: '先自己认' }],
    equipment: [],
    rewards: [{ name: '潮簿残页', quality: '稀有', condition: '退潮后揭下', description: '一页会自己干的纸' }],
    objective: '找到它记的是哪些名字',
    victoryCondition: '让它承认账已理清',
    defeatConsequence: '被点名一次，当日不能靠近水面',
    ...overrides,
  };
}

const parse = (overrides: Record<string, unknown> = {}) => {
  const document = parseAlchemyDocument(monster(overrides));
  if (document.kind !== 'monster') throw new Error('unreachable');
  return document;
};

test('落点核对：纪元与地点逐字来自材料时通过，末层现场可以新造', () => {
  assert.doesNotThrow(() => assertMonsterAnchoring(parse(), MATERIAL));
  assert.doesNotThrow(() => assertMonsterAnchoring(parse({ location: '阿斯塔利亚大陆-中部-雾晶港-一条没名字的渠' }), MATERIAL));
});

test('落点核对：自造纪元、时间不以纪元开头、地点缺层或缺前缀都会被拒绝', () => {
  assert.throws(() => assertMonsterAnchoring(parse({ era: '霜落纪元', time: '霜落纪元 12 年' }), MATERIAL), /不在本次史料或历史偏好里/u);
  assert.throws(() => assertMonsterAnchoring(parse({ time: '488 年 · 冬' }), MATERIAL), /时间必须以纪元名开头/u);
  assert.throws(() => assertMonsterAnchoring(parse({ location: '雾晶港-旧盐仓滩' }), MATERIAL), /至少.*三层/u);
  assert.throws(() => assertMonsterAnchoring(parse({ location: '阿斯塔利亚大陆-不存在的港-滩-角' }), MATERIAL), /不在本次史料里/u);
});

test('落点核对：末段与中间现场可以新造（世界书只给到一级地名时）', () => {
  assert.doesNotThrow(() => assertMonsterAnchoring(parse({ location: '阿斯塔利亚大陆-中部-珍珠湾-沉船海湾' }), MATERIAL));
  assert.doesNotThrow(() => assertMonsterAnchoring(parse({ location: '阿斯塔利亚大陆-中部-雾晶港-旧渠-没名字的滩' }), MATERIAL));
});

test('落点核对：材料里没有任何纪元时只查格式，不假装核对过', () => {
  const thin = '【炼金历史资料｜只读参考】\n入选史料：unknown；没有适合本次因果链的已核实条目';
  assert.doesNotThrow(() => assertMonsterAnchoring(parse({ era: '自造纪元', time: '自造纪元 12 年' }), thin));
  assert.throws(() => assertMonsterAnchoring(parse({ era: '自造纪元', time: '12 年' }), thin), /时间必须以纪元名开头/u);
});

test('落点核对：玩家写的历史偏好也算材料', () => {
  const thin = '入选史料：unknown';
  assert.doesNotThrow(() => assertMonsterAnchoring(parse({ location: '雾晶港-旧城区-一处工坊' }), thin, '雾晶港旧城区，复兴纪元 488 年冬'));
});
