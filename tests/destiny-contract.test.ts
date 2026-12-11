import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateRuinExtraction,
  estimateModifierFromFavor,
  parseLifeTier,
  readDestinyContractSnapshot,
  summarizeContractedTiers,
} from '../src/ui/destinyContract.ts';

test('生命层级解析覆盖阿拉伯数字、中文层级与非法值', () => {
  assert.equal(parseLifeTier(3), 3);
  assert.equal(parseLifeTier('第四层级'), 4);
  assert.equal(parseLifeTier('六层·半神'), 6);
  assert.equal(parseLifeTier('未知'), null);
  assert.equal(parseLifeTier(9), null);
});

test('只读解析 MVU 命运点数与关系列表并统计已缔约层级分布', () => {
  const snap = readDestinyContractSnapshot({
    命运点数: '3200',
    关系列表: {
      艾莉丝: { 生命层级: '第二层级', 命定契约: true, 好感度: 80, 在场: true },
      林恩: { 生命层级: '3层', 命定契约: true, 好感度: 45, 在场: false },
      路人甲: { 生命层级: '1层', 命定契约: false, 好感度: -20, 在场: true },
    },
  });
  assert.equal(snap.fp, 3200);
  assert.equal(snap.relations.length, 3);
  assert.deepEqual(summarizeContractedTiers(snap.relations), {
    count: 2,
    breakdown: '2层×1 · 3层×1',
  });
});

test('带出墟境试算：满好感(-50%)下 1-6 层净消耗为 0，且正确判定余额充足或不足', () => {
  for (const tier of [1, 2, 3, 4, 5, 6]) {
    const calc = calculateRuinExtraction({
      tier,
      modifierPercent: -50,
      currentFp: 100000,
    });
    assert.equal(calc.netCost, 0);
    assert.equal(calc.freeExtraction, true);
  }

  const short = calculateRuinExtraction({
    tier: 4,
    modifierPercent: 0,
    currentFp: 3000,
  });
  assert.equal(short.contractCost, 5000);
  assert.equal(short.redemptionFp, 2500);
  assert.equal(short.netCost, 2500);
  assert.equal(short.balanceStatus, 'short');
  assert.equal(short.shortfall, 2000);

  const tier7 = calculateRuinExtraction({
    tier: 7,
    modifierPercent: 0,
    currentFp: 500,
  });
  assert.equal(tier7.contractCost, null);
  assert.equal(tier7.redemptionFp, 100000);
  assert.equal(tier7.balanceStatus, 'special');
});

test('好感度映射情感修正落在规范区间内', () => {
  assert.equal(estimateModifierFromFavor(null).percent, 0);
  assert.equal(estimateModifierFromFavor(0).percent, 0);
  assert.equal(estimateModifierFromFavor(100).percent, -50);
  assert.equal(estimateModifierFromFavor(-100).percent, 100);
});
