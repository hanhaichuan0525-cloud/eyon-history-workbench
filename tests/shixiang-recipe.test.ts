import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SHIXIANG_FORMS, SHIXIANG_QUALITIES, analyzeFormSynthesis, buildFormDistribution, buildFreeQualityDistribution,
  buildQualityDistribution, buildQuote, drawShixiang, drawShixiangChronology, drawWeighted, mapUniquePowerGrade, normalizeLifeTier,
  type ShixiangCardInput,
} from '../src/alchemy/shixiangRecipe.ts';
import type { AlchemyCard } from '../src/alchemy/cards.ts';
import { ERA_SEQUENCE } from '../src/retrieval/temporal.ts';

const card = (
  category: AlchemyCard['category'],
  extra: Partial<Pick<AlchemyCard, 'tags' | 'name' | 'effect'>> = {},
): ShixiangCardInput => ({ category, ...extra });
const close = (actual: number, expected: number, label: string) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} != ${expected}`);

test('事相纪元骰覆盖五个纪元和三种跨度，在较早现世截止且尊重玩家指定时段', () => {
  const mainEras = new Set<string>();
  const widths = new Set<number>();
  for (let i = 0; i < 256; i++) {
    const random = { form: i / 256, quality: 0.25 };
    const draw = drawShixiangChronology(random, '复兴纪元488年')!;
    mainEras.add(draw.mainEra);
    widths.add(draw.eras.length);
    assert.ok(draw.eras.includes(draw.mainEra));
    assert.deepEqual(draw.eras, ERA_SEQUENCE.slice(ERA_SEQUENCE.indexOf(draw.eras[0]!), ERA_SEQUENCE.indexOf(draw.eras.at(-1)!) + 1));
    assert.deepEqual(drawShixiangChronology(random, '复兴纪元488年'), draw);
    const early = drawShixiangChronology(random, '神明纪元120年')!;
    assert.ok(early.eras.every(era => ERA_SEQUENCE.indexOf(era) <= 1));
  }
  assert.deepEqual([...mainEras].sort(), [...ERA_SEQUENCE].sort());
  assert.deepEqual([...widths].sort(), [1, 2, 3]);
  const random = { form: 0.5, quality: 0.25 };
  assert.deepEqual(drawShixiangChronology(random, '复兴纪元488年', '从神明纪元写到英雄纪元'), {
    mainEra: '神明纪元', eras: ['神明纪元', '混乱纪元', '英雄纪元'], source: 'direction',
  });
  assert.equal(drawShixiangChronology(random, '神明纪元120年', '写英雄纪元的某地'), undefined);
  assert.equal(drawShixiangChronology(random, '年代不详'), undefined);
});

test('八类因果卡多向亲和与 16% 八类开放池：无单卡绑定，每项至少保留 2%', () => {
  const distribution = buildFormDistribution([
    card('物件'), card('物件'), card('行动'), card('行动'), card('地点'), card('骨架'),
  ]);
  for (const form of SHIXIANG_FORMS) {
    assert.ok(distribution[form] >= 0.02 - 1e-9, `${form} should retain >= 2% floor`);
  }
  assert.ok(distribution.物品 > distribution.组织);
  assert.ok(distribution.生物 > 0.02);
  close(SHIXIANG_FORMS.reduce((sum, form) => sum + distribution[form], 0), 1, '合计');
});

test('生物卡与标签共鸣协同：生物不再卡死底池，不同标签改变倾斜且顺序无关', () => {
  const bioCombo = analyzeFormSynthesis([
    card('生物', { tags: ['物种通名', '栖息'], name: '寒沼蛰獭' }),
    card('地点', { tags: ['地点通名', '荒野'], name: '咸水芦荡' }),
  ]);
  assert.ok(bioCombo.resonances.some(item => item.id === 'wild-ecology'));
  assert.ok(bioCombo.distribution.生物 > 0.35, `expected bio > 0.35, got ${bioCombo.distribution.生物}`);

  const reversed = analyzeFormSynthesis([
    card('地点', { tags: ['地点通名', '荒野'], name: '咸水芦荡' }),
    card('生物', { tags: ['物种通名', '栖息'], name: '寒沼蛰獭' }),
  ]);
  for (const form of SHIXIANG_FORMS) close(bioCombo.distribution[form], reversed.distribution[form], `顺序无关 ${form}`);

  const ritualProp = buildFormDistribution([card('物件', { tags: ['物件通名', '祭器'] }), card('行动', { tags: ['动作', '誓言'] })]);
  const craftProp = buildFormDistribution([card('物件', { tags: ['物件通名', '工具'] }), card('物件', { tags: ['物件通名', '凭据'] })]);
  assert.ok(ritualProp.仪式 > craftProp.仪式);
  assert.ok(craftProp.物品 > ritualProp.物品);

  const orgCombo = analyzeFormSynthesis([
    card('人物', { tags: ['人物专名', '担保人'] }),
    card('关系', { tags: ['关系类型', '盟约'] }),
    card('言语', { tags: ['言语类型', '契约'] }),
  ]);
  assert.ok(orgCombo.resonances.some(item => item.id === 'collective-pact'));
  assert.ok(orgCombo.distribution.组织 > orgCombo.distribution.物品);
});

test('品质偏移：第四层高档为稀有 10、史诗 55、传说 30、神话 5', () => {
  const distribution = buildQualityDistribution(4, 'high');
  close(distribution.rare, 0.10, '稀有');
  close(distribution.epic, 0.55, '史诗');
  close(distribution.legend, 0.30, '传说');
  close(distribution.myth, 0.05, '神话');
  assert.equal(distribution.unique, 0);
});

test('唯一混入同一张表：第六层高档 9.95/89.55/0.50', () => {
  const distribution = buildQualityDistribution(6, 'high');
  close(distribution.legend, 0.0995, '传说');
  close(distribution.myth, 0.8955, '神话');
  close(distribution.unique, 0.005, '唯一');
  const total = SHIXIANG_QUALITIES.reduce((sum, quality) => sum + distribution[quality], 0) + distribution.unique;
  close(total, 1, '合计');
});

test('第七层高档唯一 1%，合计仍为 100%', () => {
  const distribution = buildQualityDistribution(7, 'high');
  close(distribution.unique, 0.01, '唯一');
  const total = SHIXIANG_QUALITIES.reduce((sum, quality) => sum + distribution[quality], 0) + distribution.unique;
  close(total, 1, '合计');
});

test('第一层高档并到普通：普通 65、优良 30、稀有 5', () => {
  const distribution = buildQualityDistribution(1, 'high');
  close(distribution.common, 0.65, '普通');
  close(distribution.fine, 0.30, '优良');
  close(distribution.rare, 0.05, '稀有');
});

test('抽签边界与唯一功率映射', () => {
  assert.equal(drawWeighted({ a: 0.5, b: 0.5 }, 0), 'a');
  assert.equal(drawWeighted({ a: 0.5, b: 0.5 }, 0.499999), 'a');
  assert.equal(drawWeighted({ a: 0.5, b: 0.5 }, 0.5), 'b');
  assert.equal(drawWeighted({ a: 0.5, b: 0.5 }, 0.999999), 'b');
  const normal = { common: 0, fine: 0, rare: 0, epic: 0, legend: 0.1, myth: 0.9 };
  assert.equal(mapUniquePowerGrade(normal, 0.05), 'legend');
  assert.equal(mapUniquePowerGrade(normal, 0.5), 'myth');
  const quote = buildQuote({ cards: [card('物件'), card('物件')], lifeTier: 6, priceTier: 'high' });
  const draw = drawShixiang(quote, { form: 0, quality: 0.999 });
  assert.equal(draw.quality, 'unique');
  assert.ok(SHIXIANG_QUALITIES.includes(draw.powerGrade));
});

test('手牌上下限、层级与随机数校验', () => {
  assert.equal(normalizeLifeTier('第四层级'), 4);
  assert.equal(normalizeLifeTier('神话级(22级)'), 6);
  assert.equal(normalizeLifeTier('Lv.22 第6层'), 6);
  assert.equal(normalizeLifeTier('T4'), 4);
  assert.equal(normalizeLifeTier('第12层'), null);
  assert.equal(normalizeLifeTier('第十二层'), null);
  assert.equal(normalizeLifeTier('14阶'), null);
  assert.equal(normalizeLifeTier('9'), null);
  assert.throws(() => buildQuote({ cards: [card('物件')], lifeTier: 4, priceTier: 'low' }), /至少投入 2 张/u);
  assert.throws(() => buildQuote({ cards: Array.from({ length: 9 }, () => card('物件')), lifeTier: 4, priceTier: 'low' }), /最多投入 8 张/u);
  assert.throws(() => buildQuote({ cards: [card('物件'), card('行动')], lifeTier: 9, priceTier: 'low' }), /生命层级/u);
  assert.throws(() => drawWeighted({ a: 1 }, 1), /随机数/u);
});

test('免费品质表七档始终开放，玩家层级只轻微偏移', () => {
  const neutral = buildFreeQualityDistribution(null);
  assert.deepEqual(neutral, buildFreeQualityDistribution(4));
  close(neutral.myth, 0.98 / 6, '中间层均分');
  close(buildFreeQualityDistribution(1).common, 0.18, '第一层普通');
  close(buildFreeQualityDistribution(1).myth, 0.14, '第一层神话');
  close(buildFreeQualityDistribution(7).myth, 0.18, '第七层神话');
  for (const tier of [1, 2, 3, 4, 5, 6, 7, null]) {
    const distribution = buildFreeQualityDistribution(tier);
    close(distribution.unique, 0.02, '唯一');
    close(Object.values(distribution).reduce((sum, weight) => sum + weight, 0), 1, '合计');
    assert.ok(Object.values(distribution).every(weight => weight > 0));
  }
  const quote = buildQuote({ cards: [card('人物'), card('人物')], lifeTier: null, priceTier: 'mid', freeQuality: true });
  assert.equal(quote.lifeTier, null);
  assert.equal(quote.price, 0);
  for (const [roll, tier] of [[0, 1], [0.82, 6], [0.98, 1], [0.9989, 6], [0.999, 7], [0.9999, 7]]) {
    const draw = drawShixiang(quote, { form: 0, quality: roll! });
    assert.equal(draw.characterTier, tier, String(roll));
    if (tier === 7) assert.equal(draw.quality, 'unique');
  }
  assert.equal(drawShixiang(quote, { form: 0.83, quality: 0.9999 }).characterTier, undefined);
});
