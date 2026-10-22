import type { WorkbenchNamespace } from '../core/namespace.ts';
import { recordKey as scopedRecordKey } from '../core/namespace.ts';
import { AlchemyMonsterDocumentSchema, type AlchemyMonsterDocument } from './model.ts';
import { RuinEntryTargetSchema, type RuinEntryTarget } from '../workflows/ruinEntry.ts';
import { buildMonsterVisitNodeId, monsterEntrySignals } from './monsterChallenge.ts';

/** 映射首楼场景与结构化裁定卷宗；支付与活动资格由调用方核验。 */
export function buildMonsterEntryTarget(input: {
  namespace: WorkbenchNamespace;
  artifactId: string;
  /** 本次访问的稳定 ID；重试可复用，下一次访问必须使用新 ID。 */
  requestId: string;
  recordKey?: string;
  monster: AlchemyMonsterDocument;
  causalOrigin?: string;
  signals?: readonly string[];
  settlement?: { price: number; paid: boolean };
}): RuinEntryTarget {
  const monster = AlchemyMonsterDocumentSchema.parse(input.monster);
  const artifactId = input.artifactId.trim();
  return RuinEntryTargetSchema.parse({
    namespace: input.namespace,
    recordKey: input.recordKey ?? scopedRecordKey(input.namespace, 'alchemy', artifactId),
    candidateId: artifactId,
    nodeId: buildMonsterVisitNodeId(artifactId, input.requestId),
    source: { kind: 'alchemy-monster', artifactId, requestId: input.requestId },
    era: monster.era,
    time: monster.time,
    location: monster.location,
    title: monster.title,
    scene: monster.hook,
    cause: input.causalOrigin?.trim() || '玩家确认将已炼成的怪物作为新增干预投入此处历史',
    mechanism: monster.behavior,
    participants: [monster.title],
    clues: [monster.hook, monster.appearance],
    objective: monster.objective,
    historyContext: monster.historyFit,
    challenge: monster,
    challengeSignals: monsterEntrySignals(artifactId, input.signals ?? []),
    ...(input.settlement ? { settlement: input.settlement } : {}),
  });
}
