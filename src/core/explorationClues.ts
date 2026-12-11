import type { ShixiangExhibit } from '../alchemy/shixiangRepository.ts';
import type { RuinNode } from '../schemas/ruin.ts';
import type { BiographyRecord } from '../storage/biographies.ts';
import type { GenealogyRecord } from '../storage/genealogies.ts';

export type ExplorationClueStepKind = '访谈' | '核对' | '踏勘' | '查验';

export interface ExplorationClueStep {
  kind: ExplorationClueStepKind;
  text: string;
}

export interface ExplorationClue {
  id: string;
  sourceModule: 'shixiang' | 'biography' | 'genealogy' | 'ruin';
  title: string;
  era?: string;
  timeLabel?: string;
  place?: string;
  targetLabel?: string;
  entryId?: string;
  gap: string;
  steps: ExplorationClueStep[];
  stake?: string;
  direction?: string;
}

export interface RawExplorationClue {
  title: string;
  era?: string;
  timeLabel?: string;
  place?: string;
  targetLabel?: string;
  gap: string;
  steps?: string[];
  stake?: string;
}

export interface RuinExplorationSeed {
  era?: string;
  location?: string;
  direction?: string;
  sourceModule?: ExplorationClue['sourceModule'];
}

export function classifyClueStepKind(text: string): ExplorationClueStepKind {
  const value = text.trim();
  if (/打听|寻访|询问|拜访|套话|求证于|向.{1,12}(?:问|打听|探问)|老.+人|知情/u.test(value)) return '访谈';
  if (/比对|核对|查阅|档案|卷宗|名册|记录|账簿|台账|文书|契约/u.test(value)) return '核对';
  if (/前往|旧址|现场|踏勘|走一趟|下到|潜入|查看.{0,8}(?:遗迹|废墟|地窖|缝隙|砖石|残留)|残迹/u.test(value)) return '踏勘';
  return '查验';
}

export function splitClueSteps(rawSteps: readonly string[] | undefined, fallbackText?: string): ExplorationClueStep[] {
  const explicit = (rawSteps ?? []).map(item => item.trim()).filter(Boolean);
  if (explicit.length > 0) {
    return explicit.slice(0, 4).map(text => ({ kind: classifyClueStepKind(text), text }));
  }
  const source = (fallbackText ?? '').trim();
  if (!source) return [];
  const primary = source.split(/[；;\n]+/u).map(part => part.trim().replace(/[。.]$/u, '')).filter(Boolean);
  const segments = primary.length >= 2
    ? primary
    : source.split(/[，,]\s*(?=(?:并|再|然后|同时|以及)?(?:前往|向|比对|查验|查阅|寻找|核对|打听|翻查|检验))/u)
        .map(part => part.trim().replace(/[。.]$/u, ''))
        .filter(Boolean);
  const chosen = segments.length >= 2 && segments.every(part => [...part].length >= 5)
    ? segments.slice(0, 4)
    : [source];
  return chosen.map(text => ({ kind: classifyClueStepKind(text), text }));
}

export function normalizeRawExplorationClues(raw: unknown, maxItems = 3): RawExplorationClue[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const normalized: RawExplorationClue[] = [];
  for (const item of raw.slice(0, maxItems)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const title = String(record.title ?? '').trim();
    const gap = String(record.gap ?? record.clue ?? '').trim();
    if (!title || !gap) continue;
    const rawSteps = Array.isArray(record.steps)
      ? record.steps.map(step => String(step ?? '').trim()).filter(Boolean).slice(0, 4)
      : typeof record.action === 'string' && record.action.trim()
        ? [record.action.trim()]
        : undefined;
    const era = String(record.era ?? '').trim();
    const timeLabel = String(record.timeLabel ?? record.time ?? '').trim();
    const place = String(record.place ?? '').trim();
    const targetLabel = String(record.targetLabel ?? record.target ?? '').trim();
    const stake = String(record.stake ?? record.interest ?? '').trim();
    normalized.push({
      title: title.slice(0, 100),
      ...(era ? { era: era.slice(0, 40) } : {}),
      ...(timeLabel ? { timeLabel: timeLabel.slice(0, 64) } : {}),
      ...(place ? { place: place.slice(0, 120) } : {}),
      ...(targetLabel ? { targetLabel: targetLabel.slice(0, 80) } : {}),
      gap: gap.slice(0, 320),
      ...(rawSteps?.length ? { steps: rawSteps.map(step => step.slice(0, 160)) } : {}),
      ...(stake ? { stake: stake.slice(0, 220) } : {}),
    });
  }
  return normalized.length ? normalized : undefined;
}

/** 将事相的探索钩子整理为结构化线索，关联年表时空坐标与查证步骤。 */
export function shixiangExplorationClue(item: ShixiangExhibit): ExplorationClue {
  const hook = item.document.hook;
  const node = hook.entryId ? item.document.annals.find(row => row.id === hook.entryId) : undefined;
  const era = (hook.era || node?.era || '').trim() || undefined;
  const start = (hook.start || node?.start || node?.period || '').trim();
  const end = (hook.end || node?.end || '').trim();
  const timeLabel = [start && era && !start.startsWith(era) ? `${era} ${start}` : start || era, end]
    .filter(Boolean)
    .join(' 至 ') || undefined;
  const place = (hook.place || node?.place || '').trim() || undefined;
  const verifySteps = Array.isArray((hook as { verifySteps?: unknown }).verifySteps)
    ? ((hook as { verifySteps?: string[] }).verifySteps ?? [])
    : undefined;
  const targetLabel = String((hook as { targetLabel?: unknown }).targetLabel ?? '').trim()
    || node?.title
    || item.document.title;
  return {
    id: `shixiang:${item.id}:${hook.entryId || 'hook'}`,
    sourceModule: 'shixiang',
    title: hook.title,
    ...(era ? { era } : {}),
    ...(timeLabel ? { timeLabel } : {}),
    ...(place ? { place } : {}),
    ...(targetLabel ? { targetLabel } : {}),
    ...(node ? { entryId: node.id } : {}),
    gap: hook.clue,
    steps: splitClueSteps(verifySteps, hook.action),
    ...(hook.interest ? { stake: hook.interest } : {}),
    direction: `围绕「${item.document.title}」的线索「${hook.title}」查证：${hook.action}`,
  };
}

/** 从传记提取探索线索；旧传记缺少 explorationClues 时自动基于 potentialRuinLinks 与阶段索引回退。 */
export function biographyExplorationClues(record: BiographyRecord): ExplorationClue[] {
  const bio = record.biography;
  const explicit = (bio as { explorationClues?: RawExplorationClue[] }).explorationClues;
  if (Array.isArray(explicit) && explicit.length > 0) {
    return explicit.slice(0, 3).map((clue, index) => ({
      id: `biography:${record.biographyId}:clue:${index}`,
      sourceModule: 'biography',
      title: clue.title,
      era: clue.era || bio.span.start.era || undefined,
      timeLabel: clue.timeLabel || bio.span.label || undefined,
      place: clue.place || bio.indexes.locations[0] || undefined,
      targetLabel: clue.targetLabel || bio.target.name,
      gap: clue.gap,
      steps: splitClueSteps(clue.steps),
      ...(clue.stake ? { stake: clue.stake } : {}),
      direction: `核查传记《${bio.target.name}》线索「${clue.title}」：${clue.gap}`,
    }));
  }

  const links = bio.indexes.potentialRuinLinks ?? [];
  const derived: ExplorationClue[] = links.slice(0, 2).map((link, index) => {
    const matchedStage = bio.stages.find(stage =>
      link.includes(stage.title)
      || stage.locations.some(loc => link.includes(loc))
      || stage.people.some(person => link.includes(person)))
      ?? bio.stages[index]
      ?? bio.stages[0];
    const era = bio.span.start.era || bio.span.end.era || undefined;
    const place = matchedStage?.locations[0] || bio.indexes.locations[0] || undefined;
    const timeLabel = matchedStage?.span || bio.span.label || undefined;
    const participants = matchedStage?.people.slice(0, 2).join('、');
    return {
      id: `biography:${record.biographyId}:legacy:${index}`,
      sourceModule: 'biography',
      title: link,
      ...(era ? { era } : {}),
      ...(timeLabel ? { timeLabel } : {}),
      ...(place ? { place } : {}),
      targetLabel: matchedStage?.title || bio.target.name,
      gap: `传记《${bio.target.name}》在「${matchedStage?.title ?? '这段历程'}」围绕「${link}」仍有亲历细节与当事隐情未及展开。`,
      steps: splitClueSteps(undefined, [
        place ? `前往${place}寻访当年的在场者或留存旧址` : '回溯该阶段涉及的关键场所与留存实物',
        participants ? `核对与${participants}相关的同时代记录或传闻` : '核对同时代档案与口述记录中的出入',
      ].join('；')),
      stake: `可补全「${bio.target.name}」在${timeLabel ? ` ${timeLabel} ` : ''}这段经历的直接证物与因果缺环。`,
      direction: `围绕传记《${bio.target.name}》的「${link}」进入当时现场核实始末。`,
    };
  });

  if (derived.length > 0) return derived;
  const fallbackStage = bio.stages.find(stage => stage.type === 'turbulent') ?? bio.stages[0];
  if (!fallbackStage) return [];
  return [{
    id: `biography:${record.biographyId}:fallback`,
    sourceModule: 'biography',
    title: `${bio.target.name} · ${fallbackStage.title}`,
    ...(bio.span.start.era ? { era: bio.span.start.era } : {}),
    ...(fallbackStage.span ? { timeLabel: fallbackStage.span } : {}),
    ...(fallbackStage.locations[0] ? { place: fallbackStage.locations[0] } : {}),
    targetLabel: bio.target.name,
    gap: `卷中「${fallbackStage.title}」一段保留了史料边界与推演空白，适合进入现场核对当时真实动因。`,
    steps: splitClueSteps(undefined, '比对卷内同阶段在场人物口述与地方旧档；实地察看当年事件发生的真实地点'),
    stake: `可印证《${bio.target.name}》此段转折背后的当事人立场与遗留影响。`,
    direction: `查访传记《${bio.target.name}》中「${fallbackStage.title}」对应的历史现场。`,
  }];
}

/** 从谱系生成或派生探索线索；若传入选中节点 ID，优先返回该节点相关的线索。 */
export function genealogyExplorationClues(record: GenealogyRecord, selectedNodeId?: string): ExplorationClue[] {
  const result = record.result as typeof record.result & { explorationClues?: RawExplorationClue[] };
  const explicit = result.explorationClues;
  const viewNodes = record.localView?.nodes ?? result.nodes;
  const selectedNode = selectedNodeId ? viewNodes.find(node => node.id === selectedNodeId) : undefined;
  const focusNode = viewNodes.find(node => node.isFocus);
  const eraFromNodes = viewNodes.map(node => node.birth.era || node.death.era).find(Boolean) || undefined;
  const placeHint = result.referenceSummary.knownResidences[0] || undefined;

  if (Array.isArray(explicit) && explicit.length > 0) {
    const mapped = explicit.map((clue, index) => ({
      id: `genealogy:${record.requestId}:clue:${index}`,
      sourceModule: 'genealogy' as const,
      title: clue.title,
      era: clue.era || eraFromNodes,
      timeLabel: clue.timeLabel || undefined,
      place: clue.place || placeHint,
      targetLabel: clue.targetLabel || result.focusCharacterName,
      gap: clue.gap,
      steps: splitClueSteps(clue.steps),
      ...(clue.stake ? { stake: clue.stake } : {}),
      direction: `围绕「${result.focusCharacterName}」宗脉线索「${clue.title}」核查：${clue.gap}`,
    }));
    if (!selectedNode) return mapped.slice(0, 2);
    return [...mapped].sort((a, b) => {
      const aMatch = Number(a.targetLabel === selectedNode.name || a.title.includes(selectedNode.name) || a.gap.includes(selectedNode.name));
      const bMatch = Number(b.targetLabel === selectedNode.name || b.title.includes(selectedNode.name) || b.gap.includes(selectedNode.name));
      return bMatch - aMatch;
    }).slice(0, 2);
  }

  const candidateNodes = [
    ...(selectedNode ? [selectedNode] : []),
    ...viewNodes.filter(node =>
      node.id !== selectedNode?.id
      && (node.birth.status === 'unknown' || node.death.status === 'unknown' || Boolean(node.identity?.note) || node.provenance === 'inferred')),
    ...(focusNode ? [focusNode] : []),
  ];
  const uniqueNodes = candidateNodes.filter((node, index, all) => all.findIndex(item => item.id === node.id) === index);
  const target = uniqueNodes[0];
  if (!target) return [];

  const missingParts = [
    target.birth.status === 'unknown' ? '出生年代待考' : '',
    target.death.status === 'unknown' ? '结局去向未明' : '',
    target.identity?.note ? target.identity.note : '',
  ].filter(Boolean);
  const targetEra = target.birth.era || target.death.era || eraFromNodes;
  return [{
    id: `genealogy:${record.requestId}:node:${target.id}`,
    sourceModule: 'genealogy',
    title: `${target.name} · 宗脉疑点核查`,
    ...(targetEra ? { era: targetEra } : {}),
    ...(target.birth.label && target.birth.status === 'known' ? { timeLabel: target.birth.label } : {}),
    ...(placeHint ? { place: placeHint } : {}),
    targetLabel: `${target.name}（${target.relationToFocus}）`,
    gap: missingParts.length
      ? `${target.name}在宗族档案中尚留有「${missingParts.join('、')}」的缺环，目前仅能依旁证确认其与${result.focusCharacterName}的关系。`
      : `围绕${target.name}（${target.relationToFocus}）的早年履历与家族往来仍只有概略记载，可追溯当年真实变故。`,
    steps: splitClueSteps(undefined, [
      placeHint ? `前往${placeHint}查访该支系的旧宅名录或族产记录` : '核查家族旧产名录、婚书或地方户籍档',
      `向知情长辈或同代故人打听${target.name}的真实去向与关联人物`,
    ].join('；')),
    stake: `可厘清${result.focusCharacterName}这一支系在家族断代或身份转换中的真实脉络。`,
    direction: `核查${result.focusCharacterName}宗脉中「${target.name}」的身世、去向与家族关联。`,
  }];
}

/** 构造适用于墟境节点检查器的结构化线索对象。 */
export function ruinNodeExplorationClue(node: RuinNode, era: string, timeLabel: string): ExplorationClue {
  const actions: string[] = [];
  if (node.intervention.trim()) actions.push(`切入：${node.intervention.trim()}`);
  for (const branch of node.possibleBranches.slice(0, 2)) {
    actions.push(`若${branch.condition} → ${branch.consequence}`);
  }
  return {
    id: `ruin:${node.id}`,
    sourceModule: 'ruin',
    title: node.title,
    era,
    timeLabel,
    place: node.location,
    gap: node.visibleTrace,
    steps: actions.map(text => ({ kind: classifyClueStepKind(text), text })),
    ...(node.opposition.trim() ? { stake: `阻力与忌惮：${node.opposition.trim()}` } : {}),
  };
}
