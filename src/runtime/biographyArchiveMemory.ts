import { assessArtifactCanonBinding } from '../core/artifactCanonAssessment.ts';
import { currentArtifactCanonAssessmentTarget } from '../core/artifactCanonConsumption.ts';
import { namespaceKey } from '../core/namespace.ts';
import { territorialFragments } from '../core/placeFragments.ts';
import type { CanonBranch } from '../retrieval/contracts.ts';
import type { BiographyRecord } from '../storage/biographies.ts';
import { resolveExplicitLampMode, type MemoryLampMode } from '../storage/ruinReferences.ts';
import {
  ArchiveMemoryIndex,
  cleanManualKeywords,
  cleanProperKeywords,
  normalizeMemoryText,
  type ArchiveMemoryUnit,
} from './archiveMemoryIndex.ts';

interface PassageUnit extends ArchiveMemoryUnit {
  record: BiographyRecord;
  unitId: string;
  time: string;
  pinnedBlue: boolean;
  muted: boolean;
}

export interface BiographyMemoryMonitorItem {
  id: string;
  biographyId: string;
  title: string;
  subtitle: string;
  mode: 'blue' | 'green' | 'unmatched' | 'filtered';
  keywords: string[];
  hits: string[];
  reasons: string[];
  previewLength: number;
  customKeywords?: boolean;
  pinnedBlue?: boolean;
}

function leafLocationKeywords(locations: readonly unknown[]): string[] {
  const out: string[] = [];
  for (const raw of locations) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const fragments = territorialFragments(raw);
    if (fragments.length > 0) {
      // Only take the most specific leaf segment(s), never top-level empire/continent prefixes.
      out.push(fragments[fragments.length - 1]!);
    } else {
      out.push(raw);
    }
  }
  return out;
}

export function isBiographyMuted(
  record: Pick<BiographyRecord, 'biographyId' | 'key'>,
  mutedSet: ReadonlySet<string>,
  memoryLampModes?: Readonly<Record<string, MemoryLampMode>>,
): boolean {
  const explicit = resolveExplicitLampMode(memoryLampModes, `biography:${record.biographyId}`)
    ?? resolveExplicitLampMode(memoryLampModes, `biography:${record.key}`);
  if (explicit !== null) return explicit === 'red';
  return mutedSet.has(record.biographyId) || mutedSet.has(record.key);
}

/** Original origin/stage/status passages; summaries and anchors are never substituted for prose. */
export function buildBiographyArchiveMemory(input: {
  records: readonly BiographyRecord[];
  branch: CanonBranch;
  query: string;
  focus?: string;
  index?: ArchiveMemoryIndex;
  worldSettingBiographyIds?: readonly string[];
  mutedBiographyIds?: readonly string[];
  memoryKeywordOverrides?: Readonly<Record<string, string[]>>;
  memoryLampModes?: Readonly<Record<string, MemoryLampMode>>;
}): {
  text: string;
  passageCount: number;
  blueCount: number;
  greenCount: number;
  omittedCount: number;
  warnings: string[];
  monitorItems: BiographyMemoryMonitorItem[];
} {
  const records = input.records.filter(record => record.status === 'committed'
    && record.namespace.characterKey === input.branch.characterKey
    && record.namespace.chatId === input.branch.chatId);
  const pinnedSet = new Set(input.worldSettingBiographyIds ?? []);
  const mutedSet = new Set(input.mutedBiographyIds ?? []);
  const protagonistNorm = normalizeMemoryText(input.branch.characterKey);

  const units: PassageUnit[] = records.flatMap(record => {
    const bio = record.biography;
    const targetName = bio.target?.name ?? '';
    const targetNorm = normalizeMemoryText(targetName);
    const isProtagonist = Boolean(targetNorm && protagonistNorm && (
      targetNorm === protagonistNorm
      || protagonistNorm.includes(targetNorm)
      || targetNorm.includes(protagonistNorm)
    ));
    const explicitLamp = resolveExplicitLampMode(input.memoryLampModes, `biography:${record.biographyId}`)
      ?? resolveExplicitLampMode(input.memoryLampModes, `biography:${record.key}`);
    const muted = explicitLamp !== null
      ? explicitLamp === 'red'
      : (mutedSet.has(record.biographyId) || mutedSet.has(record.key));
    const pinnedBlue = explicitLamp !== null
      ? explicitLamp === 'blue'
      : (!muted && (pinnedSet.has(record.biographyId) || pinnedSet.has(record.key)));
    return [
      { ...bio.origin, id: 'origin' },
      ...(bio.stages ?? []),
      { ...bio.status, id: 'status' },
    ].filter(passage => typeof passage.content === 'string' && passage.content.trim())
      .map(passage => {
        const people = ('people' in passage && Array.isArray(passage.people) ? passage.people : [])
          .filter((name): name is string => typeof name === 'string')
          .filter(name => {
            const norm = normalizeMemoryText(name);
            return norm !== targetNorm && norm !== protagonistNorm;
          });
        const factions = 'factions' in passage && Array.isArray(passage.factions)
          ? passage.factions.filter((word): word is string => typeof word === 'string')
          : [];
        const objects = 'objects' in passage && Array.isArray(passage.objects)
          ? passage.objects.filter((word): word is string => typeof word === 'string')
          : [];
        const locations = 'locations' in passage && Array.isArray(passage.locations)
          ? leafLocationKeywords(passage.locations)
          : [];
        // Protagonist's own name appears nearly every turn; only use non-protagonist target names as chapter triggers.
        const targetKeys = isProtagonist
          ? []
          : [targetName, ...(bio.target?.aliases ?? [])];
        const key = JSON.stringify([record.biographyId, passage.id]);
        const hasOverride = Boolean(
          input.memoryKeywordOverrides && Object.hasOwn(input.memoryKeywordOverrides, key),
        );
        const keywords = hasOverride
          ? cleanManualKeywords(input.memoryKeywordOverrides![key]!)
          : cleanProperKeywords([
            passage.title,
            ...targetKeys,
            ...objects,
            ...factions,
            ...locations,
            ...people,
          ]);
        return {
          key,
          record,
          unitId: passage.id,
          title: passage.title,
          content: passage.content,
          time: 'span' in passage ? passage.span : bio.span?.label ?? '',
          pinnedBlue,
          muted,
          keywords,
          ...(hasOverride ? { manualKeywords: true, extractQuotedTitles: false } : {}),
        };
      });
  });

  const index = input.index ?? new ArchiveMemoryIndex();
  index.sync(JSON.stringify([input.branch.characterKey, input.branch.chatId, input.branch.branchId]), units);
  const warnings: string[] = [];
  const bindings = records.flatMap(record => record.canonBindings ?? []);
  const target = currentArtifactCanonAssessmentTarget({ bindings, branch: input.branch });
  const eligible = new Map<string, string | null>();
  const filterReasonByKey = new Map<string, string>();
  const assess = (unit: PassageUnit): string | null => {
    if (eligible.has(unit.key)) return eligible.get(unit.key)!;
    if (unit.muted) {
      eligible.set(unit.key, null);
      filterReasonByKey.set(unit.key, 'red:muted-by-user');
      return null;
    }
    const ownBindings = unit.record.canonBindings ?? [];
    const binding = ownBindings.find(item => item.unitId === unit.unitId);
    const unitAnchors = (unit.record.continuityAnchors ?? []).filter(item => item.producer.unitId === unit.unitId);
    let label = '已提交传记原文；未经当前历史依赖核定，不作为现行事实裁决';
    try {
      if ((ownBindings.length > 0 && !ownBindings.some(item => item.branchId === input.branch.branchId))
        || unitAnchors.some(item => item.branchId !== input.branch.branchId
          || item.canonRevision > input.branch.headRevision)
        || (binding && (binding.branchId !== input.branch.branchId
          || binding.boundView.resolvedRevision > input.branch.headRevision))) {
        eligible.set(unit.key, null);
        filterReasonByKey.set(unit.key, 'canon:outside-current-branch');
        return null;
      }
      if (binding) {
        const assessment = assessArtifactCanonBinding({ binding, view: target, branch: input.branch });
        if (['stale', 'partially-stale', 'orphaned'].includes(assessment.status ?? '')) {
          warnings.push(`传记「${unit.record.biography.target.name}」章节「${unit.title}」历史依赖已失效，原文未投递。`);
          eligible.set(unit.key, null);
          filterReasonByKey.set(unit.key, `canon:${assessment.status}`);
          return null;
        }
        if (assessment.status === 'current') label = '已提交传记原文；现有依赖仍有效，属于低权历史记载';
      }
    } catch {
      warnings.push(`传记「${unit.title}」依赖无法核定，仅作为旧记载，不作当前事实。`);
    }
    eligible.set(unit.key, label);
    return label;
  };

  const scoreByKey = new Map<string, { score: number; hits: string[] }>();
  for (const unit of units) {
    scoreByKey.set(unit.key, index.score(unit.key, input.query, input.focus));
  }
  const ranked = units
    .map(unit => ({ unit, ...(scoreByKey.get(unit.key) ?? { score: 0, hits: [] }) }))
    .filter(item => item.unit.pinnedBlue || item.score > 0)
    .sort((a, b) => Number(b.unit.pinnedBlue) - Number(a.unit.pinnedBlue)
      || b.score - a.score
      || b.unit.record.updatedAt - a.unit.record.updatedAt
      || a.unit.key.localeCompare(b.unit.key));

  const byKey = new Map(units.map(unit => [unit.key, unit]));
  const anchorKeys = new Map(records.flatMap(record => (record.continuityAnchors ?? [])
    .filter(anchor => anchor.schema === 'eyon.continuity.anchor.v1'
      && anchor.producer?.artifactId === record.biographyId
      && anchor.branchId === input.branch.branchId && anchor.canonRevision <= input.branch.headRevision)
    .map(anchor => [anchor.anchorId, JSON.stringify([record.biographyId, anchor.producer.unitId])] as const)));
  // Keep known conflict/parallel sides together even after an unrelated Canon revision advances.
  const namespace = namespaceKey(input.branch);
  const relations = records.flatMap(record => (record.continuityRelations ?? [])
    .filter(relation => relation?.schema === 'eyon.continuity.relation.v1'
      && relation.producerArtifactId === record.biographyId && relation.namespace === namespace
      && (relation.kind === 'sourceConflict' || relation.kind === 'parallelView')
      && relation.branchId === input.branch.branchId && Number.isInteger(relation.canonRevision)
      && relation.canonRevision <= input.branch.headRevision
      && Array.isArray(relation.memberAnchorIds) && relation.memberAnchorIds.length === 2
      && relation.memberAnchorIds.every(id => typeof id === 'string' && id.length > 0)));
  const relationKeys = (ids: readonly string[]) => ids.map(id =>
    anchorKeys.get(id) ?? `missing-anchor:${JSON.stringify(id)}`);

  const selected: PassageUnit[] = [];
  const selectedKeys = new Set<string>();
  const selectedModeByKey = new Map<string, 'blue' | 'green'>();
  const conflictBlockedKeys = new Set<string>();
  for (const candidate of ranked) {
    if (selectedKeys.has(candidate.unit.key) || !assess(candidate.unit)) continue;
    const groupKeys = new Set([candidate.unit.key]);
    // Transitive closure prevents the same known three-way conflict from leaking one side.
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const relation of relations) {
        const keys = relationKeys(relation.memberAnchorIds);
        if (!keys.some(key => groupKeys.has(key))) continue;
        for (const key of keys) if (!groupKeys.has(key)) { groupKeys.add(key); expanded = true; }
      }
    }
    const group = [...groupKeys].map(key => byKey.get(key));
    if (group.some(unit => !unit || !assess(unit))) {
      warnings.push('相关传记的并存／冲突记载无法完整投递，本组暂不作为正文记忆。');
      conflictBlockedKeys.add(candidate.unit.key);
      continue;
    }
    const additional = (group as PassageUnit[]).filter(unit => !selectedKeys.has(unit.key));
    const groupMode: 'blue' | 'green' = candidate.unit.pinnedBlue ? 'blue' : 'green';
    for (const unit of additional) {
      selected.push(unit);
      selectedKeys.add(unit.key);
      selectedModeByKey.set(unit.key, unit.pinnedBlue ? 'blue' : groupMode);
    }
  }

  const labels = new Map(selected.map((unit, i) => [unit.key, `传记原文${i + 1}`]));
  const relationLines = relations.flatMap(relation => {
    const names = relation.memberAnchorIds.map(id => labels.get(anchorKeys.get(id) ?? ''));
    return names.length === 2 && names.every(Boolean)
      ? [`${relation.kind === 'sourceConflict' ? '来源冲突' : '并存视角'}：${names.join('与')}是同一事件的不同记载，未裁定，不得静默选边。`]
      : [];
  });

  const monitorItems: BiographyMemoryMonitorItem[] = units.map(unit => {
    const statusLabel = assess(unit);
    const match = scoreByKey.get(unit.key) ?? { score: 0, hits: [] };
    const keywords = index.keywordsOf(unit.key);
    const custom = unit.manualKeywords ? { customKeywords: true } : {};
    if (!statusLabel) {
      const reason = filterReasonByKey.get(unit.key) ?? 'canon:filtered';
      return {
        id: unit.key,
        biographyId: unit.record.biographyId,
        title: `${unit.record.biography.target.name} · ${unit.title}`,
        subtitle: reason === 'red:muted-by-user'
          ? `${unit.time || '传记章节'} · 红灯禁用`
          : (unit.time || '传记章节'),
        mode: 'filtered',
        keywords,
        hits: [],
        reasons: [reason],
        previewLength: unit.content.length,
        pinnedBlue: unit.pinnedBlue,
        ...custom,
      };
    }
    const chosenMode = selectedModeByKey.get(unit.key);
    if (chosenMode === 'blue') {
      return {
        id: unit.key,
        biographyId: unit.record.biographyId,
        title: `${unit.record.biography.target.name} · ${unit.title}`,
        subtitle: unit.time || '传记章节',
        mode: 'blue',
        keywords,
        hits: match.hits,
        reasons: [unit.pinnedBlue ? 'blue:world-setting-pinned' : 'blue:conflict-closure-pair'],
        previewLength: unit.content.length,
        pinnedBlue: unit.pinnedBlue,
        ...custom,
      };
    }
    if (chosenMode === 'green') {
      return {
        id: unit.key,
        biographyId: unit.record.biographyId,
        title: `${unit.record.biography.target.name} · ${unit.title}`,
        subtitle: unit.time || '传记章节',
        mode: 'green',
        keywords,
        hits: match.hits,
        reasons: match.hits.length > 0 ? ['green:keyword-hit'] : ['green:conflict-closure-pair'],
        previewLength: unit.content.length,
        pinnedBlue: unit.pinnedBlue,
        ...custom,
      };
    }
    return {
      id: unit.key,
      biographyId: unit.record.biographyId,
      title: `${unit.record.biography.target.name} · ${unit.title}`,
      subtitle: unit.time || '传记章节',
      mode: conflictBlockedKeys.has(unit.key) ? 'filtered' : 'unmatched',
      keywords,
      hits: match.hits,
      reasons: [conflictBlockedKeys.has(unit.key) ? 'conflict-group-incomplete' : 'unmatched:no-keyword-hit'],
      previewLength: unit.content.length,
      pinnedBlue: unit.pinnedBlue,
      ...custom,
    };
  });

  const blueCount = selected.filter(unit => selectedModeByKey.get(unit.key) === 'blue').length;
  const greenCount = selected.length - blueCount;

  return {
    text: [...selected.map(unit => [
      `[${labels.get(unit.key)}${selectedModeByKey.get(unit.key) === 'blue' ? '｜蓝灯常驻' : '｜绿灯触发'}] ${unit.record.biography.target.name} — ${unit.title}`,
      unit.time ? `记载时段：${unit.time}` : '',
      assess(unit), unit.content,
    ].filter(Boolean).join('\n')), ...new Set(relationLines)].join('\n\n'),
    passageCount: selected.length,
    blueCount,
    greenCount,
    omittedCount: ranked.filter(item => !selectedKeys.has(item.unit.key)).length,
    warnings: [...new Set(warnings)],
    monitorItems,
  };
}
