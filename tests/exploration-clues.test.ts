import assert from 'node:assert/strict';
import test from 'node:test';

import {
  biographyExplorationClues,
  classifyClueStepKind,
  genealogyExplorationClues,
  normalizeRawExplorationClues,
  ruinNodeExplorationClue,
  shixiangExplorationClue,
  splitClueSteps,
} from '../src/core/explorationClues.ts';
import { renderExplorationClueCard } from '../src/ui/explorationClueCard.ts';
import { parseShixiangDocument } from '../src/alchemy/shixiangModel.ts';
import type { ShixiangExhibit } from '../src/alchemy/shixiangRepository.ts';
import type { BiographyRecord } from '../src/storage/biographies.ts';
import type { GenealogyRecord } from '../src/storage/genealogies.ts';
import type { RuinNode } from '../src/schemas/ruin.ts';

const namespace = { characterKey: '伊雍', chatId: 'chat-clue-test' };

test('探索线索步骤分类、拆分与原始线索归一化稳定容错', () => {
  assert.equal(classifyClueStepKind('向老船工打听旧码头大火后的捞起木桶'), '访谈');
  assert.equal(classifyClueStepKind('比对市面重辣仿品与港务沉船打捞记录'), '核对');
  assert.equal(classifyClueStepKind('前往凛风渡下城区的浊流酒馆区旧址查看砖石缝隙'), '踏勘');
  assert.equal(classifyClueStepKind('测试火油渍的成分反应'), '查验');

  const split = splitClueSteps(undefined, '前往下城区旧址；向老船工打听木桶去向；比对港务沉船记录。');
  assert.equal(split.length, 3);
  assert.deepEqual(split.map(s => s.kind), ['踏勘', '访谈', '核对']);

  assert.equal(normalizeRawExplorationClues('invalid'), undefined);
  assert.equal(normalizeRawExplorationClues([{ title: '', gap: '缺口' }]), undefined);
  const clean = normalizeRawExplorationClues([
    {
      title: '黑曜窑印核查',
      era: '复兴纪元',
      timeLabel: '481年冬',
      place: '黑曜渡',
      targetLabel: '旧窑工头领',
      gap: '当年运出码头的最后一批封泥印章去向不明。',
      steps: ['前往黑曜渡旧窑遗址', '核对当年港务局的夜间出港清单'],
      stake: '可确认私枭与王庭匠作的真实联系。',
    },
  ]);
  assert.equal(clean?.length, 1);
  assert.equal(clean?.[0]?.steps?.length, 2);
});

test('四模块探索线索适配器（事相、传记、谱系、墟境）均可产出结构化线索与直达种子', () => {
  const shixiangExhibit = {
    id: 'sx-clue-1',
    namespace,
    operationId: 'op-1',
    status: 'ready',
    control: { operationId: 'op-1', form: '物品', quality: 'rare', powerGrade: 'rare', price: 0, policyVersion: 'shixiang-free-v2' },
    document: {
      title: '浊流沉酿桶',
      subtypes: ['器具'],
      intro: '浸过辣卤的古木桶。',
      history: '大火灾后顺流失踪。',
      annals: [{ id: 'a2', era: '复兴纪元', start: '复兴纪元312年', place: '凛风渡下城区', title: '地窖大火', change: '真桶落水。' }],
      hook: {
        entryId: 'a2',
        era: '复兴纪元',
        start: '312年',
        place: '凛风渡下城区',
        title: '浊流酒馆旧窖查勘',
        clue: '卷宗只记了起火与灼伤，未写明真桶漂向。',
        action: '前往浊流酒馆区旧址，向老船工打听焦木桶',
        verifySteps: ['前往浊流酒馆区旧址查看地窖砖石缝隙', '向老船工打听焦木桶去向', '比对港务沉船打捞记录'],
        targetLabel: '沉酿真桶去向',
        interest: '可核实前公会遗物究竟漂入雾凇海岸还是落入暗渠。',
      },
      fusion: [],
      worldClaims: [],
      uncertainties: [],
      dossier: {},
    },
    quote: {} as ShixiangExhibit['quote'],
    draw: {} as ShixiangExhibit['draw'],
    cardsSnapshot: [],
    createdAt: 1,
  } as unknown as ShixiangExhibit;

  const sxClue = shixiangExplorationClue(shixiangExhibit);
  assert.equal(sxClue.sourceModule, 'shixiang');
  assert.equal(sxClue.entryId, 'a2');
  assert.equal(sxClue.steps.length, 3);
  assert.equal(sxClue.steps[0]?.kind, '踏勘');
  assert.equal(sxClue.steps[1]?.kind, '访谈');
  assert.equal(sxClue.steps[2]?.kind, '核对');

  const cardHtml = renderExplorationClueCard(sxClue, {
    referenced: false,
    referenceAttr: { name: 'data-shixiang-reference', value: shixiangExhibit.id },
    jumpAnnalId: sxClue.entryId,
    seed: { era: sxClue.era, location: sxClue.place, direction: sxClue.direction, sourceModule: 'shixiang' },
    showEnterRuinButton: true,
  });
  assert.match(cardHtml, /class="eyon-clue-card"/u);
  assert.match(cardHtml, /data-person-annal="a2"/u);
  assert.match(cardHtml, /data-shixiang-reference="sx-clue-1"/u);
  assert.match(cardHtml, /data-enter-clue-ruin=/u);
  assert.match(cardHtml, /带此线索前往墟境/u);

  const legacyBio = {
    key: 'bio-1',
    namespace,
    biographyId: 'bio-1',
    requestId: 'req-1',
    triggerMessageId: 1,
    assistantMessageId: 2,
    sourceHash: 'h',
    status: 'committed',
    revision: 1,
    biography: {
      target: { type: 'person', name: '索菲娅', aliases: [], sourceRefs: [] },
      span: { mode: 'era-date', start: { era: '复兴纪元', year: 450, month: null, day: null, hour: null, age: null }, end: { era: '复兴纪元', year: 490, month: null, day: null, hour: null, age: null }, label: '复兴纪元450–490年' },
      stages: [{ id: 's1', title: '灰帆港密约', type: 'turbulent', span: '472年秋', locations: ['灰帆港'], people: ['老舵手'], content: '...', diceMaterial: '' }],
      indexes: { people: [], factions: [], objects: [], locations: ['灰帆港'], themes: [], potentialRuinLinks: ['灰帆港密约'] },
    },
  } as unknown as BiographyRecord;
  const bioClues = biographyExplorationClues(legacyBio);
  assert.equal(bioClues.length, 1);
  assert.equal(bioClues[0]?.place, '灰帆港');
  assert.match(bioClues[0]?.direction ?? '', /索菲娅/u);

  const genealogyRecord = {
    key: 'gen-1',
    requestId: 'gen-req-1',
    namespace,
    result: {
      focusCharacterName: '莉雅',
      referenceSummary: { knownResidences: ['白桦镇'] },
      nodes: [
        { id: 'focus', name: '莉雅', relationToFocus: '本人', isFocus: true, provenance: 'evidence', birth: { status: 'known', era: '复兴纪元', year: 500, label: '复兴纪元500年' }, death: { status: 'unknown', era: '', year: null, label: '在世' }, identities: [], professions: [], profile: { personality: '', lifeExperience: '' }, sourceRefs: [], aliases: [] },
        { id: 'uncle', name: '卡尔', relationToFocus: '叔父', isFocus: false, provenance: 'inferred', birth: { status: 'unknown', era: '', year: null, label: '待考' }, death: { status: 'unknown', era: '', year: null, label: '未明' }, identities: [], professions: [], profile: { personality: '', lifeExperience: '' }, sourceRefs: [], aliases: [] },
      ],
      edges: [],
    },
  } as unknown as GenealogyRecord;
  const genClues = genealogyExplorationClues(genealogyRecord, 'uncle');
  assert.equal(genClues.length, 1);
  assert.match(genClues[0]?.title ?? '', /卡尔/u);
  assert.equal(genClues[0]?.place, '白桦镇');

  const ruinNode: RuinNode = {
    id: 'n1',
    kind: 'anomaly',
    time: { year: 480, month: 4, day: null, hour: null, minute: null, label: '复兴纪元480年4月' },
    location: '霜钟广场',
    title: '钟楼停摆夜',
    summary: '铜钟无风自鸣。',
    cause: '共鸣失衡',
    causalMechanism: '地下残响引动铜钟',
    participants: ['守夜人'],
    interests: [],
    materialConditions: ['古铜钟'],
    opposition: '巡逻骑士封锁广场南门。',
    intervention: '趁换防潜入钟室拓印铭文',
    possibleBranches: [{ condition: '带走断匙', consequence: '触发次日地窖线' }],
    visibleTrace: '铜锤表面结了一层淡蓝盐霜。',
    enterable: true,
    inference: false,
    sourceRefs: [],
  };
  const rClue = ruinNodeExplorationClue(ruinNode, '复兴纪元', '复兴纪元480年4月');
  assert.equal(rClue.gap, '铜锤表面结了一层淡蓝盐霜。');
  assert.equal(rClue.steps.length, 2);
  assert.match(rClue.stake ?? '', /巡逻骑士封锁广场南门/u);
});

test('探索线索卡片对恶意 HTML 与 ShixiangHookSchema.verifySteps 保持安全过滤', () => {
  const doc = parseShixiangDocument({
    title: '测试器物',
    subtypes: ['遗物'],
    intro: '一件残器，在旧库房积灰多时，但边缘仍留有刻痕与火漆残迹。',
    history: '起源于北境作坊，随后经由商队转入港市仓房保存至今，途中虽有损毁但核心构件仍完整保留，可供后人追溯其打造者与用途。'.padEnd(180, '。'),
    annals: [
      { id: 'a1', stage: 'origin', era: '复兴纪元', start: '复兴纪元400年', place: '索伦蒂斯-圣港', title: '铸成', change: '匠人锻造完成。' },
      { id: 'a2', stage: 'end', era: '复兴纪元', start: '复兴纪元430年', place: '索伦蒂斯-圣港', title: '封存', change: '入库封存不再流传。' },
    ],
    hook: {
      title: '库房<script>alert(1)</script>',
      clue: '封泥印纹与市面不符',
      action: '前往圣港旧库房核查登记簿',
      verifySteps: ['前往圣港旧库房查看木架刻痕', '核对港务库房当年封存台账'],
      interest: '确认真实买主身份',
      entryId: 'a2',
    },
    fusion: [{ cardId: 'c1', contribution: '卡1塑造材质与来历', target: '物件形制' }],
    worldClaims: [],
    uncertainties: [],
    dossier: {
      formFactor: '青铜密匣',
      material: '青铜与黑漆木',
      craft: '旧式锻打与封蜡固定',
      use: '用于开启暗格或作行会信物凭证',
      identity: '港市旧行会的加密信物',
      state: '保存尚完好',
      origin: '索伦蒂斯圣港',
      ownership: '圣港港务档案库',
    },
  }, '物品');
  assert.equal(doc.hook.verifySteps?.length, 2);

  const html = renderExplorationClueCard({
    id: 'x',
    sourceModule: 'biography',
    title: doc.hook.title,
    gap: '<img src=x onerror=alert(1)>',
    steps: [{ kind: '踏勘', text: '前往<b>圣港</b>' }],
  });
  assert.doesNotMatch(html, /<script>|<img/u);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/u);
});
