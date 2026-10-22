import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveAlchemyProvenance } from '../src/alchemy/provenance.ts';
import { fingerprintText } from '../src/runtime/transactionIdentity.ts';
import type { CanonBranch, CanonFact, InterventionDelta } from '../src/retrieval/contracts.ts';
import type { BiographyRecord } from '../src/storage/biographies.ts';

const namespace = { characterKey: '伊雍', chatId: 'test' };
const claim = '城门关闭迫使行商在城外扎营';
const sourceText = `当晚，${claim}。`;
const source = { kind: 'chat' as const, messageId: 8, swipeId: 0, hash: fingerprintText(`0:${sourceText}`) };
function branch(): CanonBranch {
  const fact = (id: string): CanonFact => ({ factId: id, subjectEntityId: 'entity:gate', predicate: id, object: claim,
    statement: claim, temporalScope: null, spatialScope: '北城', epistemicStatus: 'generated', confidence: 'medium',
    sourceRefs: ['chat:8'], sourceSnapshotIds: [], sourceSpans: [], revisionIntroduced: 1, revisionRetired: null });
  const delta: InterventionDelta = {
    schema: 'eyon.canon.intervention-delta.v1', deltaId: 'd1', branchId: 'b1', revision: 1, parentRevision: 0,
    actionRef: 'a1', effectiveFrom: { label: '混乱纪元240年' },
    operations: [{ op: 'assert', factKey: 'root', originalFactIds: [], current: fact('root') },
      { op: 'assert', factKey: 'result', originalFactIds: [], current: fact('result') }],
    causalBasis: [{ basis: 'direct', operationRef: { deltaId: 'd1', factKey: 'root' } },
      { basis: 'supported', operationRef: { deltaId: 'd1', factKey: 'result' }, supportIds: ['support:gate'] }],
    causalSupportUnits: [{ schema: 'eyon.canon.causal-support.v1', supportId: 'support:gate', branchId: 'b1',
      introducedRevision: 1, introducedByDeltaId: 'd1', inputRefs: [{ kind: 'operation', operationRef: { deltaId: 'd1', factKey: 'root' } }],
      outputRef: { kind: 'operation', operationRef: { deltaId: 'd1', factKey: 'result' } }, claimText: claim, sourceRefs: ['chat:8'] }],
    preconditionFactIds: [], dependsOnDeltaIds: [], cascadeScope: { entityIds: [], locations: [] }, preserves: [],
    supersedesDeltaIds: [], status: 'active', verified: true, createdAt: 1,
  };
  return { schema: 'eyon.canon.branch.v1', branchId: 'b1', ...namespace, headRevision: 1,
    revisions: [{ revision: 1, parentRevision: 0, actionId: 'a1', deltaId: 'd1', assistantMessageId: 8, status: 'active', receiptId: 'r1', createdAt: 1 }],
    actions: [{ schema: 'eyon.canon.intervention-action.v1', actionId: 'a1', branchId: 'b1', runId: 'run1', userMessageId: 7,
      assistantMessageId: 8, rawCommand: '遣返', actionRecord: claim, sourceRefs: ['chat:8'], occurredAt: { label: '混乱纪元240年' }, createdAt: 1 }],
    deltas: [delta], receipts: [], createdAt: 1, updatedAt: 1 };
}
function biography(): BiographyRecord {
  return {
    key: 'bio-key', namespace, biographyId: 'bio1', requestId: 'req1', triggerMessageId: 9, assistantMessageId: 10,
    sourceHash: 'fixture', status: 'committed', revision: 1,
    // 本测试只消费精确序列化的原件身份，不调用 biography schema 或生成器
    biography: { summary: claim } as BiographyRecord['biography'],
    canonBindings: [{ schema: 'eyon.canon.artifact-binding.v1', bindingId: 'binding1', branchId: 'b1',
      artifactType: 'biography', artifactId: 'bio1', unitType: 'stage', unitId: 'stage1',
      boundView: { viewId: 'view1', resolvedRevision: 1, queryScopeHash: 'scope1' }, entityIds: [], factIds: ['result'],
      operationRefs: [{ deltaId: 'd1', factKey: 'result' }], sourceRefs: ['chat:8'], createdAt: 1 }],
    continuityAnchors: [{ schema: 'eyon.continuity.anchor.v1', anchorId: 'anchor:camp', branchId: 'b1', canonRevision: 1,
      producer: { artifactType: 'biography', artifactId: 'bio1', unitId: 'stage1', bindingId: 'binding1' }, eventId: 'event:camp',
      claim, temporalScope: { label: '混乱纪元240年' }, participants: [], locations: [], sourceRefs: ['chat:8'], stance: 'asserted', createdAt: 1 }],
    createdAt: 1, updatedAt: 1,
  };
}

test('收藏楼层精确挂接现有支撑单位，分支与原文保持只读', () => {
  const history = branch(); const before = JSON.stringify(history);
  const result = resolveAlchemyProvenance({ source, sourceText, branch: history, namespace });
  assert.equal(result.status, 'current');
  assert.equal(result.refs[0]?.id, 'support:gate');
  assert.equal(result.refs[0]?.match, 'source-ref');
  assert.equal(JSON.stringify(history), before);
});
test('回滚后同一稳定支撑标旧；未验证支撑不假报现行', () => {
  const history = branch(); history.revisions[0]!.status = 'reverted'; history.headRevision = 0;
  const result = resolveAlchemyProvenance({ source, sourceText, branch: history, namespace });
  assert.equal(result.status, 'stale');
  assert.match(result.warnings.join(' '), /旧收藏不是当前史实/u);
  const unverified = branch(); unverified.deltas[0]!.verified = false;
  assert.equal(resolveAlchemyProvenance({ source, sourceText, branch: unverified, namespace }).status, 'unbound');
});
test('同名同地同句不跨楼认亲，缺少聊天身份或指纹错均不绑定', () => {
  const otherSource = { ...source, messageId: 20 };
  assert.equal(resolveAlchemyProvenance({ source: otherSource, sourceText, branch: branch(), namespace }).refs.length, 0);
  assert.equal(resolveAlchemyProvenance({ source, sourceText, branch: branch() }).refs.length, 0);
  assert.equal(resolveAlchemyProvenance({ source, sourceText, branch: branch(), namespace: { ...namespace, chatId: 'other' } }).refs.length, 0);
  assert.equal(resolveAlchemyProvenance({ source, sourceText: `${sourceText}篡改`, branch: branch(), namespace }).refs.length, 0);
});
test('同 action 楼可找到明确归属的支撑，旧记录没有支撑单元不会自动拆造', () => {
  const history = branch(); history.deltas[0]!.causalSupportUnits![0]!.sourceRefs = [];
  const result = resolveAlchemyProvenance({ source, sourceText, branch: history, namespace });
  assert.equal(result.refs[0]?.match, 'exact-claim');
  delete history.deltas[0]!.causalSupportUnits;
  const legacy = resolveAlchemyProvenance({ source, sourceText, branch: history, namespace });
  assert.equal(legacy.status, 'unbound'); assert.equal(legacy.refs.length, 0);
});
test('已提交传记挂接原有连续性锚并随支撑回滚失效，不借用其他传记或新修订正文', () => {
  const record = biography(); const text = JSON.stringify(record.biography, null, 2);
  const binding = { kind: 'biography' as const, key: record.key, hash: fingerprintText(`${record.revision}:${text}`) };
  const history = branch();
  const result = resolveAlchemyProvenance({ source: binding, sourceText: text, branch: history, biography: record, namespace });
  assert.equal(result.status, 'current'); assert.equal(result.refs[0]?.id, 'anchor:camp');
  history.revisions[0]!.status = 'reverted'; history.headRevision = 0;
  assert.equal(resolveAlchemyProvenance({ source: binding, sourceText: text, branch: history, biography: record, namespace }).status, 'stale');
  record.revision += 1;
  assert.equal(resolveAlchemyProvenance({ source: binding, sourceText: text, branch: history, biography: record, namespace }).refs.length, 0);
});
