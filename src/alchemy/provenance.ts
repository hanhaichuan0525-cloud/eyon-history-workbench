import { assessArtifactCanonBinding } from '../core/artifactCanonAssessment.ts';
import { currentArtifactCanonAssessmentTarget } from '../core/artifactCanonConsumption.ts';
import { operationRebaseState, projectCanonCausalRebase } from '../core/causalRebase.ts';
import { namespaceKey, type WorkbenchNamespace } from '../core/namespace.ts';
import type { CanonBranch, CanonCausalRef } from '../retrieval/contracts.ts';
import { fingerprintText } from '../runtime/transactionIdentity.ts';
import type { BiographyRecord } from '../storage/biographies.ts';
import type { AlchemySourceBinding } from './model.ts';

export type AlchemyProvenanceStatus = 'current' | 'stale' | 'unbound';
export interface AlchemyProvenanceRef {
  kind: 'canon-support' | 'continuity-anchor';
  id: string;
  branchId: string;
  revision: number;
  status: AlchemyProvenanceStatus;
  match: 'source-ref' | 'same-floor' | 'exact-claim' | 'biography-identity';
  claim: string;
  sourceRefs: string[];
}
export interface AlchemyProvenance {
  schema: 'eyon.alchemy.provenance.v1';
  status: AlchemyProvenanceStatus;
  refs: AlchemyProvenanceRef[];
  warnings: string[];
}

/** 只读挂接现有最小因果单位，不用语义相似度认亲，也不把收藏变成新的正史事实。 */
export function resolveAlchemyProvenance(input: {
  source: AlchemySourceBinding;
  sourceText: string;
  branch?: CanonBranch | null;
  biography?: BiographyRecord;
  namespace?: WorkbenchNamespace;
}): AlchemyProvenance {
  const refs: AlchemyProvenanceRef[] = [];
  const warnings: string[] = [];
  const finish = (): AlchemyProvenance => ({
    schema: 'eyon.alchemy.provenance.v1',
    // 任一旧支撑已撤回，不把整份旧收藏冒称当前正史；其余局部状态仍完整返回
    status: refs.some(ref => ref.status === 'stale') ? 'stale'
      : refs.length > 0 && refs.every(ref => ref.status === 'current') ? 'current' : 'unbound',
    refs, warnings,
  });
  const { source, sourceText, branch } = input;
  if (!branch) { warnings.push('没有当前历史分支；收藏仅为创作原料，不证明现行史实'); return finish(); }
  const namespace = input.namespace ?? input.biography?.namespace;
  if (!namespace || namespaceKey(namespace) !== namespaceKey(branch)) {
    warnings.push('无法证明收藏与当前分支属于同一聊天，未绑定任何因果单位'); return finish();
  }
  const sourceIds = source.kind === 'chat' ? [`chat:${source.messageId}`]
    : [source.key, `biography:${source.key}`, ...(input.biography ? [`biography:${input.biography.biographyId}`] : [])];
  if (source.kind === 'chat') {
    if (fingerprintText(`${source.swipeId}:${sourceText}`) !== source.hash) {
      warnings.push('收藏楼层原文与冻结指纹不一致，未绑定因果单位'); return finish();
    }
  } else {
    const biography = input.biography;
    if (!biography || biography.key !== source.key || biography.status !== 'committed'
      || namespaceKey(biography.namespace) !== namespaceKey(namespace)
      || JSON.stringify(biography.biography, null, 2) !== sourceText
      || fingerprintText(`${biography.revision}:${sourceText}`) !== source.hash) {
      warnings.push('传记已改变、尚未提交或无法核实原件，未把旧收藏绑定到新正文'); return finish();
    }
  }
  const projection = projectCanonCausalRebase(branch);
  const outputStatus = (reference: CanonCausalRef): AlchemyProvenanceStatus => {
    if (reference.kind === 'operation') {
      const owner = branch.deltas.find(delta => delta.deltaId === reference.operationRef.deltaId);
      if (!owner?.verified) return 'unbound';
      const state = operationRebaseState(projection, reference.operationRef);
      return state === 'active' ? 'current' : !state || state === 'uncertain' ? 'unbound' : 'stale';
    }
    if (reference.kind === 'action') {
      const revision = branch.revisions.find(item => item.actionId === reference.actionId);
      return !revision ? 'unbound' : revision.status === 'active' && revision.revision <= branch.headRevision ? 'current' : 'stale';
    }
    const owner = branch.deltas.find(delta => delta.operations.some(operation => operation.current.factId === reference.factId));
    const operation = owner?.operations.find(item => item.current.factId === reference.factId);
    return owner && operation ? outputStatus({ kind: 'operation', operationRef: { deltaId: owner.deltaId, factKey: operation.factKey } }) : 'unbound';
  };
  for (const delta of branch.deltas) {
    for (const support of delta.causalSupportUnits ?? []) {
      if (support.branchId !== branch.branchId) continue;
      const action = branch.actions.find(item => item.actionId === delta.actionRef);
      const exactSource = support.sourceRefs.some(reference => sourceIds.includes(reference));
      const sameFloor = source.kind === 'chat' && action?.branchId === branch.branchId
        && (action.assistantMessageId === source.messageId || action.userMessageId === source.messageId);
      // 原句共证仅用于已有同源单位，不能把另一楼恰好重复的短句误绑到当前收藏
      const exactClaim = sourceText.includes(support.claimText) && support.claimText.trim().length >= 8;
      if (!exactSource && !sameFloor) continue;
      const revision = branch.revisions.find(item => item.deltaId === support.introducedByDeltaId);
      const state = projection.supportStates.find(item => item.supportId === support.supportId)?.state;
      const duplicated = branch.deltas.flatMap(item => item.causalSupportUnits ?? [])
        .filter(item => item.supportId === support.supportId).length !== 1;
      const status: AlchemyProvenanceStatus = !revision || duplicated ? 'unbound'
        : revision.status !== 'active' || support.introducedRevision > branch.headRevision ? 'stale'
        : !delta.verified || projection.status === 'bounded-overflow' || state === 'uncertain' || !state ? 'unbound'
        : state === 'broken' ? 'stale' : outputStatus(support.outputRef);
      refs.push({ kind: 'canon-support', id: support.supportId, branchId: support.branchId,
        revision: support.introducedRevision, status, match: exactSource ? 'source-ref' : exactClaim ? 'exact-claim' : 'same-floor',
        claim: support.claimText, sourceRefs: [...support.sourceRefs] });
    }
  }
  if (source.kind === 'biography' && input.biography) {
    const biography = input.biography;
    const bindings = biography.canonBindings ?? [];
    const view = currentArtifactCanonAssessmentTarget({ bindings, branch });
    for (const anchor of biography.continuityAnchors ?? []) {
      if (anchor.producer.artifactId !== biography.biographyId || anchor.branchId !== branch.branchId) continue;
      const binding = bindings.find(item => item.bindingId === anchor.producer.bindingId
        && item.unitId === anchor.producer.unitId && item.artifactId === biography.biographyId);
      let status: AlchemyProvenanceStatus = 'unbound';
      if (binding) {
        try {
          const assessment = assessArtifactCanonBinding({ binding, branch, view });
          status = assessment.status === 'current' ? 'current'
            : ['stale', 'partially-stale', 'orphaned'].includes(assessment.status ?? '') ? 'stale' : 'unbound';
        } catch {
          warnings.push(`传记锚 ${anchor.anchorId} 的旧绑定无法校验，保持 unbound，不改写原记录`);
        }
      }
      refs.push({ kind: 'continuity-anchor', id: anchor.anchorId, branchId: anchor.branchId,
        revision: anchor.canonRevision, status, match: 'biography-identity', claim: anchor.claim, sourceRefs: [...anchor.sourceRefs] });
    }
  }
  if (!refs.length) warnings.push('原件没有可精确绑定的既有因果单位；不补造引用，不影响作为创作原料使用');
  if (refs.some(ref => ref.status === 'stale')) warnings.push('部分关联历史已回滚、被替换或失去支撑，旧收藏不是当前史实，只可作明确的炼金素材');
  if (refs.some(ref => ref.status === 'unbound')) warnings.push('部分单位当前有效性未能确定；unbound 不等于错误或失效');
  return finish();
}
