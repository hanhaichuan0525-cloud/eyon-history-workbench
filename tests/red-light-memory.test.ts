import assert from 'node:assert/strict';
import test from 'node:test';
import type { BiographyRecord } from '../src/storage/biographies.ts';
import type { ButterflyRecord } from '../src/storage/butterflies.ts';
import type { GenealogyRecord } from '../src/storage/genealogies.ts';
import { MemoryRuinCharacterReferenceRepository } from '../src/storage/ruinReferences.ts';
import type { CanonBranch, InterventionDelta } from '../src/retrieval/contracts.ts';
import {
  buildCanonMemorySnapshot,
  createCanonMemoryTombstone,
} from '../src/runtime/canonMemoryChannel.ts';

const namespace = { characterKey: '测试卡', chatId: '聊天A' };

function branch(headRevision = 0): CanonBranch {
  return {
    schema: 'eyon.canon.branch.v1',
    branchId: 'branch:A',
    ...namespace,
    headRevision,
    revisions: [],
    actions: [],
    deltas: [],
    receipts: [],
    createdAt: 0,
    updatedAt: 0,
  };
}

function biography(name = '美墨珊奈'): BiographyRecord {
  return {
    key: `bio:${name}`,
    namespace,
    biographyId: `bio:${name}`,
    requestId: 'request',
    triggerMessageId: 10,
    assistantMessageId: 11,
    sourceHash: 'hash',
    status: 'committed',
    revision: 1,
    biography: {
      target: { name, aliases: ['珊奈'] },
      origin: { title: '起源', content: '她诞生于海港。' },
      stages: [
        {
          id: 'stage-1',
          title: '旧灯记',
          content: '珊奈八岁生日当晚，姐姐遇害。\n\n后来她把那盏台灯永久保存。',
          people: [name],
          factions: [],
          objects: ['台灯'],
          locations: ['雾晶港'],
        },
      ],
      status: { title: '现状', content: '她如今在学院生活。' },
    } as unknown as BiographyRecord['biography'],
    createdAt: 1,
    updatedAt: 1,
  };
}

function butterfly(id: string, updatedAt = 1): ButterflyRecord {
  return {
    key: `effect:${id}`,
    namespace,
    runId: id,
    requestId: 'request',
    request: {},
    result: {
      effect: {
        historicalEvolution: `演变原文${id}`,
        presentLanding: `落点原文${id}`,
        ruinActionRecord: `行动原文${id}`,
        perceptibleEvidence: [`证据一${id}`],
        historicalKeywords: [],
      },
    },
    sourceHash: 'hash',
    panel: `[标题|${id}]`,
    archiveEntry: `### ${id}`,
    assistantMessageId: 11,
    status: 'committed',
    revision: 1,
    canonRevision: 0,
    createdAt: updatedAt,
    updatedAt,
  } as unknown as ButterflyRecord;
}

function exhibit(id: string, title: string) {
  return {
    id,
    namespace,
    operationId: id,
    status: 'ready',
    control: { operationId: id, form: '物品', quality: 'rare', powerGrade: 'rare', price: 0, policyVersion: 'shixiang-free-v2' },
    document: {
      title,
      subtypes: ['密匣'],
      intro: `${title}的一句核心概述。`,
      history: `${title}曾在索伦蒂斯长期封存。`,
      annals: [],
      hook: { entryId: 'a1', title: '查验暗扣', clue: '暗扣缺损', action: '前往圣港', interest: '印章' },
      fusion: [],
      worldClaims: [],
      uncertainties: [],
      dossier: { material: '黑铜' },
    },
    quote: {},
    draw: {},
    cardsSnapshot: [],
    createdAt: 1,
  };
}

const redItem = (items: readonly { id: string; mode: string; reasons: readonly string[] }[]) =>
  items.find(item => item.mode === 'filtered' && item.reasons.includes('red:muted-by-user'));

test('传记设为红灯后不注入正文，监控项标为 filtered 且理由为 red:muted-by-user', () => {
  const record = biography();
  const snapshot = buildCanonMemorySnapshot({
    records: [],
    biographies: [record],
    mutedBiographyIds: [record.key],
    branch: branch(),
    matchText: '八岁生日的姐姐遇害 台灯',
    trigger: 'before-generation',
    now: 1,
  });

  assert.ok(!snapshot.injectedText.includes('台灯永久保存'));
  const item = redItem(snapshot.monitorItems ?? []);
  assert.ok(item, '红灯传记应生成 filtered 监控项');
  assert.match(String((item as { subtitle?: string }).subtitle ?? ''), /红灯禁用/u);
});

test('蝴蝶设为红灯后即使命中关键词也不注入，监控标 filtered', () => {
  const record = butterfly('八岁生日的姐姐遇害事件');
  const snapshot = buildCanonMemorySnapshot({
    records: [record],
    mutedButterflyRunIds: [record.runId],
    branch: branch(),
    matchText: '八岁生日的姐姐遇害事件',
    trigger: 'before-generation',
    now: 1,
  });

  assert.ok(!snapshot.injectedText.includes(record.result.effect.ruinActionRecord));
  assert.ok(!snapshot.injectedText.includes(record.result.effect.historicalEvolution));
  const item = redItem(snapshot.monitorItems);
  assert.ok(item, '红灯蝴蝶应生成 filtered 监控项');
});

test('事相设为红灯后不进入主世界设定注入，worldLore 计入 filtered', () => {
  const item = exhibit('sx-1', '黑铜渡票盒');
  const snapshot = buildCanonMemorySnapshot({
    records: [],
    shixiangExhibits: [item],
    worldSettingShixiangIds: ['sx-1'],
    mutedShixiangIds: ['sx-1'],
    branch: branch(),
    matchText: '黑铜渡票盒',
    trigger: 'before-generation',
    now: 1,
  } as never);

  assert.ok(!snapshot.injectedText.includes('黑铜渡票盒'));
  assert.ok((snapshot.worldLore?.filteredCount ?? 0) >= 1);
  const red = (snapshot.monitorItems ?? []).find(entry =>
    entry.mode === 'filtered' && entry.reasons.includes('red:muted-by-user'));
  assert.ok(red, '红灯事相应生成 filtered 监控项');
});

function activeBranchWithDelta(delta: InterventionDelta): CanonBranch {
  return {
    schema: 'eyon.canon.branch.v1',
    branchId: 'branch:A',
    ...namespace,
    headRevision: delta.revision,
    revisions: [{
      revision: delta.revision,
      parentRevision: 0,
      actionId: delta.actionRef,
      deltaId: delta.deltaId,
      assistantMessageId: 60,
      status: 'active',
      receiptId: `receipt:${delta.deltaId}`,
      createdAt: 1,
    }],
    actions: [{
      schema: 'eyon.canon.intervention-action.v1',
      actionId: delta.actionRef,
      branchId: 'branch:A',
      runId: delta.deltaId,
      userMessageId: 59,
      assistantMessageId: 60,
      rawCommand: '遣返',
      actionRecord: '行动记录',
      sourceRefs: ['chat:8'],
      occurredAt: { label: '复兴纪元321年' },
      createdAt: 1,
    }],
    deltas: [delta],
    receipts: [],
    createdAt: 0,
    updatedAt: 0,
  } as unknown as CanonBranch;
}

test('事相默认红灯未纳入；显式绿灯按词触发、蓝灯常驻；旧档仅 worldSettingShixiangIds 兼容为蓝灯', () => {
  const item = exhibit('sx-default', '黑铜渡票盒');
  const defaultSnap = buildCanonMemorySnapshot({
    records: [],
    shixiangExhibits: [item],
    branch: branch(),
    matchText: '黑铜渡票盒',
    trigger: 'before-generation',
    now: 1,
  } as never);
  assert.ok(!defaultSnap.injectedText.includes('黑铜渡票盒'));
  const defaultEntry = defaultSnap.monitorItems.find(entry => entry.id === 'shixiang:sx-default');
  assert.equal(defaultEntry?.mode, 'filtered');
  assert.ok(defaultEntry?.reasons.includes('red:default-unincorporated'));
  assert.equal(defaultEntry?.lampState, 'red');
  assert.equal(defaultEntry?.lampEditable, true);

  const greenMiss = buildCanonMemorySnapshot({
    records: [],
    shixiangExhibits: [item],
    worldSettingShixiangIds: ['sx-default'],
    memoryLampModes: { 'shixiang:sx-default': 'green' },
    branch: branch(),
    matchText: '今天窗外下着细雨',
    trigger: 'before-generation',
    now: 2,
  } as never);
  assert.ok(!greenMiss.injectedText.includes('黑铜渡票盒'));
  assert.equal(greenMiss.monitorItems.find(entry => entry.id === 'shixiang:sx-default')?.mode, 'unmatched');
  assert.equal(greenMiss.monitorItems.find(entry => entry.id === 'shixiang:sx-default')?.lampState, 'green');

  const greenHit = buildCanonMemorySnapshot({
    records: [],
    shixiangExhibits: [item],
    worldSettingShixiangIds: ['sx-default'],
    memoryLampModes: { 'shixiang:sx-default': 'green' },
    branch: branch(),
    matchText: '黑铜渡票盒',
    trigger: 'before-generation',
    now: 3,
  } as never);
  assert.ok(greenHit.injectedText.includes('黑铜渡票盒'));
  assert.equal(greenHit.monitorItems.find(entry => entry.id === 'shixiang:sx-default')?.mode, 'green');

  const legacyBlue = buildCanonMemorySnapshot({
    records: [],
    shixiangExhibits: [item],
    worldSettingShixiangIds: ['sx-default'],
    branch: branch(),
    matchText: '今天窗外下着细雨',
    trigger: 'before-generation',
    now: 4,
  } as never);
  assert.ok(legacyBlue.injectedText.includes('黑铜渡票盒'));
  assert.equal(legacyBlue.monitorItems.find(entry => entry.id === 'shixiang:sx-default')?.mode, 'blue');
  assert.equal(legacyBlue.monitorItems.find(entry => entry.id === 'shixiang:sx-default')?.lampState, 'blue');
});

test('谱系单节点默认红灯且未开启整树不计入 filteredCount；纳入整树后节点默认绿灯且可单独红灯禁用', () => {
  const genDelta: InterventionDelta = {
    schema: 'eyon.canon.intervention-delta.v1',
    deltaId: 'd-gen',
    branchId: 'branch:A',
    revision: 1,
    parentRevision: 0,
    actionRef: 'action:d-gen',
    effectiveFrom: { label: '复兴纪元321年' },
    operations: [{
      op: 'assert',
      factKey: 'entity:barclay|historical_change|复兴纪元321年',
      originalFactIds: [],
      current: {
        factId: 'fact:d-gen:0',
        subjectEntityId: 'entity:barclay',
        predicate: 'historical_change',
        object: '在任',
        statement: '巴克莱任圣港引水长。',
        temporalScope: '复兴纪元321年',
        spatialScope: null,
        epistemicStatus: 'generated',
        confidence: 'medium',
        sourceRefs: ['chat:8'],
        sourceSnapshotIds: [],
        sourceSpans: [],
        revisionIntroduced: 1,
        revisionRetired: null,
      },
    }],
    preconditionFactIds: [],
    dependsOnDeltaIds: [],
    cascadeScope: { entityIds: ['entity:barclay'], locations: ['圣港'], subjectNames: ['巴克莱'] },
    preserves: [],
    supersedesDeltaIds: [],
    status: 'active',
    verified: true,
    createdAt: 1,
  };
  const testBranch = activeBranchWithDelta(genDelta);
  const genealogyRecord: GenealogyRecord = {
    key: 'gen:rec:1',
    namespace,
    requestId: 'gen-req-1',
    triggerMessageId: 1,
    triggerTextHash: 'h',
    triggerSwipeId: null,
    sourceHash: 's',
    input: {} as GenealogyRecord['input'],
    canonBindings: [{
      schema: 'eyon.canon.artifact-binding.v1',
      bindingId: 'b-gen-live',
      branchId: 'branch:A',
      artifactType: 'genealogy',
      artifactId: 'gen:rec:1',
      unitType: 'node',
      unitId: 'n-live',
      boundView: { viewId: 'v1', resolvedRevision: 1, queryScopeHash: 'q1' },
      entityIds: ['entity:barclay'],
      factIds: ['fact:d-gen:0'],
      operationRefs: [{ deltaId: 'd-gen', factKey: 'entity:barclay|historical_change|复兴纪元321年' }],
      sourceRefs: ['chat:8'],
      createdAt: 1,
    }],
    result: {
      focusCharacterId: 'mvu:focus:维奥莱塔',
      focusCharacterName: '维奥莱塔',
      referenceSummary: { knownResidences: ['圣港'] },
      depth: { ancestors: 2, descendants: 1, maxPerGeneration: 4 },
      nodes: [{
        id: 'n-live', name: '巴克莱', relationToFocus: '外祖父', isFocus: false, provenance: 'evidence',
        birth: { status: 'known', era: '复兴纪元', year: 400, label: '复兴纪元400年' },
        death: { status: 'deceased', era: '复兴纪元', year: 468, label: '复兴纪元468年' },
        identities: ['老港务长'], professions: ['航海士'],
        profile: { personality: '沉稳', lifeExperience: '曾任圣港引水长。' },
        sourceRefs: [], aliases: [],
      }],
      edges: [],
    } as unknown as GenealogyRecord['result'],
    createdAt: 1,
  };

  const defaultSnap = buildCanonMemorySnapshot({
    records: [],
    genealogies: [genealogyRecord],
    branch: testBranch,
    matchText: '巴克莱',
    trigger: 'before-generation',
    now: 1,
  });
  assert.ok(!defaultSnap.injectedText.includes('巴克莱'));
  assert.equal(defaultSnap.worldLore?.filteredCount, 1);
  const treeOff = defaultSnap.monitorItems.find(entry => entry.id === 'genealogy-tree:gen:rec:1');
  assert.equal(treeOff?.mode, 'filtered');
  assert.ok(treeOff?.reasons.includes('red:tree-overview-off'));
  assert.equal(treeOff?.lampEditable, true);
  const nodeOff = defaultSnap.monitorItems.find(entry => entry.id === 'genealogy:gen:rec:1::n-live');
  assert.equal(nodeOff?.mode, 'filtered');
  assert.ok(nodeOff?.reasons.includes('red:default-unincorporated'));

  const pinnedTreeAllMuted = buildCanonMemorySnapshot({
    records: [],
    genealogies: [genealogyRecord],
    worldSettingGenealogyTrees: [{ referenceId: 'tree:gen:rec:1', recordKey: 'gen:rec:1', focusName: '维奥莱塔' }],
    memoryLampModes: { 'genealogy:gen:rec:1::n-live': 'red' },
    branch: testBranch,
    matchText: '巴克莱',
    trigger: 'before-generation',
    now: 2,
  });
  assert.ok(!pinnedTreeAllMuted.injectedText.includes('谱系全员总览「维奥莱塔宗族」'));
  assert.ok(!pinnedTreeAllMuted.injectedText.includes('巴克莱'));
  assert.ok(!pinnedTreeAllMuted.injectedText.includes('曾任圣港引水长'));
  const treeAllMuted = pinnedTreeAllMuted.monitorItems.find(entry => entry.id === 'genealogy-tree:gen:rec:1');
  assert.equal(treeAllMuted?.mode, 'filtered');
  assert.ok(treeAllMuted?.reasons.includes('red:all-members-muted'));
  const mutedNode = pinnedTreeAllMuted.monitorItems.find(entry => entry.id === 'genealogy:gen:rec:1::n-live');
  assert.equal(mutedNode?.mode, 'filtered');
  assert.ok(mutedNode?.reasons.includes('red:muted-by-user'));

  const twoNodeGenealogy: GenealogyRecord = {
    ...genealogyRecord,
    canonBindings: [
      ...(genealogyRecord.canonBindings ?? []),
      {
        ...genealogyRecord.canonBindings![0],
        bindingId: 'b-gen-keep',
        unitId: 'n-keep',
      },
    ],
    result: {
      ...genealogyRecord.result,
      nodes: [
        ...genealogyRecord.result.nodes,
        {
          ...genealogyRecord.result.nodes[0],
          id: 'n-keep',
          name: '海伦娜',
          relationToFocus: '外祖母',
        },
      ],
    },
  };
  const pinnedTreePartialMuted = buildCanonMemorySnapshot({
    records: [],
    genealogies: [twoNodeGenealogy],
    worldSettingGenealogyTrees: [{ referenceId: 'tree:gen:rec:1', recordKey: 'gen:rec:1', focusName: '维奥莱塔' }],
    memoryLampModes: { 'genealogy:gen:rec:1::n-live': 'red' },
    branch: testBranch,
    matchText: '巴克莱',
    trigger: 'before-generation',
    now: 3,
  });
  assert.ok(pinnedTreePartialMuted.injectedText.includes('谱系全员总览「维奥莱塔宗族」（共1人）：海伦娜'));
  assert.ok(!pinnedTreePartialMuted.injectedText.includes('巴克莱'));
  const partialTree = pinnedTreePartialMuted.monitorItems.find(entry => entry.id === 'genealogy-tree:gen:rec:1');
  assert.equal(partialTree?.mode, 'blue');
  assert.ok(partialTree?.subtitle?.includes('展示 1 / 2 人（已排除 1 位红灯成员）'));

  const legacyBlueIdle = buildCanonMemorySnapshot({
    records: [],
    genealogies: [genealogyRecord],
    memoryLampModes: { 'genealogy:gen:rec:1::n-live': 'blue' },
    branch: testBranch,
    matchText: '今天窗外下着细雨',
    trigger: 'before-generation',
    now: 4,
  });
  assert.ok(!legacyBlueIdle.injectedText.includes('巴克莱'));
  const downgradedIdle = legacyBlueIdle.monitorItems.find(entry => entry.id === 'genealogy:gen:rec:1::n-live');
  assert.equal(downgradedIdle?.mode, 'unmatched');
  assert.equal(downgradedIdle?.lampState, 'green');

  const legacyBlueHit = buildCanonMemorySnapshot({
    records: [],
    genealogies: [genealogyRecord],
    memoryLampModes: { 'genealogy:gen:rec:1::n-live': 'blue' },
    branch: testBranch,
    matchText: '巴克莱',
    trigger: 'before-generation',
    now: 5,
  });
  assert.ok(legacyBlueHit.injectedText.includes('巴克莱'));
  const downgradedHit = legacyBlueHit.monitorItems.find(entry => entry.id === 'genealogy:gen:rec:1::n-live');
  assert.equal(downgradedHit?.mode, 'green');
  assert.equal(downgradedHit?.lampState, 'green');
});

test('蝴蝶默认仅最近 1 条常驻全文；手动降绿不递补次新；手动钉蓝可常驻旧条', () => {
  const records = [butterfly('b1', 1), butterfly('b2', 2), butterfly('b3', 3)];
  const base = buildCanonMemorySnapshot({
    records,
    branch: branch(),
    matchText: '无关话题',
    trigger: 'manual',
    now: 10,
  });
  const baseById = new Map(base.entries.map(entry => [entry.runId, entry]));
  assert.equal(baseById.get('b3')?.status, 'resident');
  assert.equal(baseById.get('b2')?.status, 'unmatched');
  assert.equal(baseById.get('b1')?.status, 'unmatched');

  const demoted = buildCanonMemorySnapshot({
    records,
    memoryLampModes: { 'butterfly:b3': 'green' },
    branch: branch(),
    matchText: '无关话题',
    trigger: 'manual',
    now: 11,
  });
  const demotedById = new Map(demoted.entries.map(entry => [entry.runId, entry]));
  assert.equal(demotedById.get('b3')?.status, 'unmatched');
  assert.equal(demotedById.get('b2')?.status, 'unmatched', '最新条手动降绿后不递补次新条为蓝灯');

  const pinnedOld = buildCanonMemorySnapshot({
    records,
    memoryLampModes: { 'butterfly:b1': 'blue' },
    branch: branch(),
    matchText: '无关话题',
    trigger: 'manual',
    now: 12,
  });
  const pinnedById = new Map(pinnedOld.entries.map(entry => [entry.runId, entry]));
  assert.equal(pinnedById.get('b1')?.status, 'resident');
  assert.ok(pinnedById.get('b1')?.reasons.includes('blue:world-setting-pinned'));
  assert.equal(pinnedById.get('b3')?.status, 'resident');
  assert.equal(pinnedById.get('b2')?.status, 'unmatched');
});

test('红灯蝴蝶的墓碑残片与历史赎出声明均不再漏出注入', () => {
  const redemptionDelta: InterventionDelta = {
    schema: 'eyon.canon.intervention-delta.v1',
    deltaId: 'd-red',
    branchId: 'branch:A',
    revision: 1,
    parentRevision: 0,
    actionRef: 'action:d-red',
    effectiveFrom: { label: '神明纪元1年' },
    operations: [{
      op: 'assert',
      factKey: 'entity:futaba|historical_redemption|神明纪元1年',
      originalFactIds: [],
      current: {
        factId: 'fact:d-red:0',
        subjectEntityId: 'entity:futaba',
        predicate: 'historical_redemption',
        object: '抵达现世',
        statement: '二叶保持半岁形态离开原历史并抵达现世。',
        temporalScope: '神明纪元1年',
        spatialScope: null,
        epistemicStatus: 'generated',
        confidence: 'high',
        sourceRefs: ['chat:8'],
        sourceSnapshotIds: [],
        sourceSpans: [],
        revisionIntroduced: 1,
        revisionRetired: null,
      },
    }],
    preconditionFactIds: [],
    dependsOnDeltaIds: [],
    cascadeScope: { entityIds: ['entity:futaba'], locations: [], subjectNames: ['二叶'] },
    preserves: [],
    supersedesDeltaIds: [],
    status: 'active',
    verified: true,
    createdAt: 1,
  };
  const testBranch = activeBranchWithDelta(redemptionDelta);
  const rec = butterfly('r-red', 5);
  rec.deltaRef = 'd-red';
  rec.actionRef = 'action:d-red';
  rec.canonRevision = 1;

  const mutedRecordSnap = buildCanonMemorySnapshot({
    records: [rec],
    memoryLampModes: { 'butterfly:r-red': 'red' },
    branch: testBranch,
    matchText: '二叶',
    trigger: 'before-generation',
    now: 20,
  });
  assert.ok(!mutedRecordSnap.injectedText.includes('二叶保持半岁'));
  assert.ok(!mutedRecordSnap.injectedText.includes('<HISTORICAL_REDEMPTION_CURRENT>'));

  const tombstone = createCanonMemoryTombstone({ record: rec, branch: testBranch, now: 21 });
  assert.ok(tombstone);
  const mutedTombstoneSnap = buildCanonMemorySnapshot({
    records: [],
    tombstones: [tombstone!],
    mutedButterflyRunIds: ['r-red'],
    branch: testBranch,
    matchText: '二叶',
    trigger: 'before-generation',
    now: 22,
  });
  assert.equal(mutedTombstoneSnap.tombstoneCount, 0);
  assert.ok(!mutedTombstoneSnap.injectedText.includes('二叶保持半岁'));
  const tombItem = mutedTombstoneSnap.monitorItems.find(entry => entry.id === 'butterfly:r-red');
  assert.equal(tombItem?.mode, 'filtered');
  assert.ok(tombItem?.reasons.includes('red:muted-by-user'));
  assert.ok(tombItem?.reasons.includes('archive-deleted:muted'));
  assert.equal(tombItem?.lampState, 'red');
  assert.equal(tombItem?.lampEditable, true);
});

test('红灯传记的连续性锚点不注入 <BIOGRAPHY_CONTINUITY_MEMORY>', () => {
  const bioWithAnchor: BiographyRecord = {
    key: 'bio:anchor-test',
    namespace,
    biographyId: 'bio:anchor-test',
    requestId: 'req:anchor',
    triggerMessageId: 10,
    assistantMessageId: 11,
    sourceHash: 'hash',
    status: 'committed',
    revision: 1,
    biography: {
      target: { name: '弥拉', aliases: [] },
      origin: { title: '起源', content: '' },
      stages: [],
      status: { title: '现状', content: '' },
    } as unknown as BiographyRecord['biography'],
    canonBindings: [{
      schema: 'eyon.canon.artifact-binding.v1',
      bindingId: 'binding:anchor',
      branchId: 'branch:A',
      artifactType: 'biography',
      artifactId: 'bio:anchor-test',
      unitType: 'stage',
      unitId: 'stage-handover',
      boundView: { viewId: 'view:anchor', resolvedRevision: 0, queryScopeHash: 'scope' },
      entityIds: [],
      factIds: [],
      operationRefs: [],
      sourceRefs: ['source:anchor'],
      createdAt: 1,
    }],
    continuityAnchors: [{
      schema: 'eyon.continuity.anchor.v1',
      anchorId: 'continuity-anchor:1',
      branchId: 'branch:A',
      canonRevision: 0,
      producer: { artifactType: 'biography', artifactId: 'bio:anchor-test', unitId: 'stage-handover', bindingId: 'binding:anchor' },
      eventId: 'event:暮潮移交',
      claimSource: 'final-prose',
      claim: '复兴纪元484年秋，洛安在第七泊位将《暮潮手札》交给弥拉。',
      temporalScope: { label: '复兴纪元484年秋' },
      participants: [{ name: '洛安' }, { name: '弥拉' }],
      locations: [{ name: '第七泊位' }],
      objects: [{ name: '《暮潮手札》' }],
      sourceRefs: ['source:anchor'],
      stance: 'asserted',
      createdAt: 1,
    }],
    continuityRelations: [],
    createdAt: 1,
    updatedAt: 1,
  };

  const unmuted = buildCanonMemorySnapshot({
    records: [],
    biographies: [bioWithAnchor],
    branch: branch(),
    matchText: '弥拉在第七泊位提起《暮潮手札》和洛安。',
    trigger: 'before-generation',
    now: 30,
  });
  assert.ok(unmuted.continuity.anchorCount >= 1);
  assert.ok(unmuted.injectedText.includes('暮潮手札'));

  const mutedByLamp = buildCanonMemorySnapshot({
    records: [],
    biographies: [bioWithAnchor],
    memoryLampModes: { 'biography:bio:anchor-test': 'red' },
    branch: branch(),
    matchText: '弥拉在第七泊位提起《暮潮手札》和洛安。',
    trigger: 'before-generation',
    now: 31,
  });
  assert.equal(mutedByLamp.continuity.anchorCount, 0);
  assert.ok(!mutedByLamp.injectedText.includes('暮潮手札'));
});

test('MemoryRuinCharacterReferenceRepository 读写 memoryLampModes 并过滤非法键与灯色', async () => {
  const repo = new MemoryRuinCharacterReferenceRepository();
  const saved = await repo.writeMemoryLampModes(namespace, {
    'shixiang:sx-1': 'green',
    'butterfly:r-1': 'blue',
    'biography:b-1': 'red',
    ...JSON.parse('{"__proto__":"blue","constructor":"green","bad:mode":"yellow","": "red"}'),
  });
  assert.deepEqual(saved, {
    'shixiang:sx-1': 'green',
    'butterfly:r-1': 'blue',
    'biography:b-1': 'red',
  });
  assert.deepEqual(await repo.readMemoryLampModes(namespace), saved);
});

test('原为红灯禁用的事相与蝴蝶失效后保留失效状态与不可切灯标记', () => {
  const staleShixiang = {
    ...exhibit('sx-stale', '残破星盘'),
    canonBindings: [{
      schema: 'eyon.canon.artifact-binding.v1',
      bindingId: 'b-sx-stale',
      branchId: 'branch:OTHER',
      artifactType: 'shixiang',
      artifactId: 'sx-stale',
      unitType: 'exhibit',
      unitId: 'sx-stale',
      boundView: { viewId: 'v0', resolvedRevision: 0, queryScopeHash: 'q0' },
      entityIds: [],
      factIds: [],
      operationRefs: [],
      sourceRefs: [],
      createdAt: 1,
    }],
  };
  const staleButterfly = { ...butterfly('b-stale', 1), canonRevision: 5 } as ButterflyRecord;
  const snap = buildCanonMemorySnapshot({
    records: [staleButterfly],
    shixiangExhibits: [staleShixiang],
    memoryLampModes: {
      'shixiang:sx-stale': 'red',
      'butterfly:b-stale': 'red',
    },
    branch: branch(0),
    matchText: '残破星盘 b-stale',
    trigger: 'before-generation',
    now: 40,
  } as never);

  const sxItem = snap.monitorItems.find(entry => entry.id === 'shixiang:sx-stale');
  assert.equal(sxItem?.mode, 'filtered');
  assert.equal(sxItem?.lampEditable, false);
  assert.equal(sxItem?.lampState, undefined);
  assert.ok(sxItem?.reasons.includes('canon:stale'));
  assert.ok(sxItem?.reasons.includes('red:muted-by-user'));
  assert.ok(sxItem?.subtitle?.includes('已失效（原为红灯禁用）'));

  const bfItem = snap.monitorItems.find(entry => entry.id === 'butterfly:b-stale');
  assert.equal(bfItem?.mode, 'filtered');
  assert.equal(bfItem?.lampEditable, false);
  assert.equal(bfItem?.lampState, undefined);
  assert.ok(bfItem?.reasons.includes('record:not-committed-or-outside-current-branch'));
  assert.ok(bfItem?.reasons.includes('red:muted-by-user'));
  assert.equal(bfItem?.subtitle, '已失效（原为红灯禁用）');
});
