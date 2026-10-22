import { z } from 'zod';
import { AlchemyCausalNodeSchema, parseAlchemyExtraction, type AlchemyCausalChain } from './model.ts';
import { findAlchemyQuote, prepareAlchemyExtractionSource, type AlchemyExtractionSource } from './extractionSource.ts';

export interface AlchemyExtractionReview {
  chains: AlchemyCausalChain[];
  rejected: Array<{ index: number; reasons: string[] }>;
  emptyReason?: string;
}
const envelope = z.strictObject({ chains: z.array(z.unknown()).max(5) });
const emptyResponse = z.strictObject({ error: z.string().trim().min(1).max(1000) });
const evidenceId = z.string().regex(/^s[1-9]\d*$/u);
const referencedNode = AlchemyCausalNodeSchema.omit({ quote: true }).extend({ evidenceId, endEvidenceId: evidenceId.optional() });
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

function issueText(issue: z.core.$ZodIssue): string {
  const at = issue.path.indexOf('nodes');
  const node = at >= 0 ? issue.path[at + 1] : undefined;
  const location = typeof node === 'number' ? `第${node + 1}个节点` : '因果链';
  if (issue.code === 'too_small' && issue.path.at(-1) === 'nodes') return '不足两个节点，未补造缺失环节';
  if (issue.code === 'too_big' && issue.path.at(-1) === 'nodes') return '超过五个节点，未截断原链';
  if (issue.code === 'custom') return `${location}：${issue.message}`;
  if (issue.code === 'unrecognized_keys') return `${location}包含不支持的额外字段`;
  const names: Record<string, string> = { id: '标识', title: '标题', quote: '原文依据', relation: '因果说明', certainty: '事实类型', nodes: '节点列表' };
  return `${location}的${names[String(issue.path.at(-1))] ?? '字段'}格式不符合要求`;
}

/** Resolve source handles locally; model-created text never becomes a quotation. */
function bindChain(candidate: unknown, sourceText: string, material: AlchemyExtractionSource): unknown {
  if (!object(candidate) || !Array.isArray(candidate.nodes) || candidate.nodes.length < 2 || candidate.nodes.length > 5) return candidate;
  const byId = new Map(material.segments.map(segment => [segment.id, segment]));
  let previous = -1;
  return { ...candidate, nodes: candidate.nodes.map((node, index) => {
    let position = -1;
    let end = -1;
    let bound = node;
    if (object(node) && 'evidenceId' in node) {
      const parsed = referencedNode.safeParse(node);
      if (!parsed.success) throw new Error(`第${index + 1}个节点的引用格式不符，请仅选择片段编号，不另写quote或额外字段`);
      const segment = byId.get(parsed.data.evidenceId);
      const last = byId.get(parsed.data.endEvidenceId ?? parsed.data.evidenceId);
      if (!segment || !last || segment.kind === 'context' || last.kind === 'context') throw new Error(`第${index + 1}个节点引用了不存在或仅作时地参考的片段`);
      if (last.start < segment.start || material.blocked.some(range => range.start < last.end && range.end > segment.start)) throw new Error(`第${index + 1}个节点的片段范围倒置或跨入了非正文区，未拼接或删去中间原文`);
      const { evidenceId: _evidenceId, endEvidenceId: _endEvidenceId, ...fields } = parsed.data;
      position = segment.start;
      end = last.end;
      bound = { ...fields, quote: sourceText.slice(position, end) };
    } else if (object(node) && typeof node.quote === 'string') {
      position = findAlchemyQuote(sourceText, material, node.quote);
      if (position < 0) throw new Error(`第${index + 1}个节点的引文未逐字出现在可用正文中，或仅来自旁白、分析、变量更新`);
      end = position + node.quote.length;
    }
    if (position >= 0) {
      if (position < previous) throw new Error(`第${index + 1}个节点的证据重复、重叠或顺序倒置，不能把同一事实充作多个因果环节`);
      previous = end;
    }
    return bound;
  }) };
}

/** Validation is chain-local. Never trim arrays, fill nodes, loosen evidence,
 * or overwrite an old recipe just because one new candidate is malformed. */
export function reviewAlchemyExtraction(value: unknown, sourceText: string, material = prepareAlchemyExtractionSource(sourceText)): AlchemyExtractionReview {
  const legacyEmpty = emptyResponse.safeParse(value);
  if (legacyEmpty.success) return { chains: [], rejected: [], emptyReason: '模型未找到足够的可核对因果关系' };
  const parsed = envelope.safeParse(value);
  if (!parsed.success) throw new Error('提取结果结构不完整或超过五条候选链；没有裁剪结果，原文与此前因果链均保留，请重新提取');
  const candidates = parsed.data.chains;
  const report: AlchemyExtractionReview = { chains: [], rejected: [] };
  candidates.forEach((candidate, index) => {
    try {
      if (object(candidate) && Array.isArray(candidate.nodes)) {
        if (candidate.nodes.length < 2) throw new Error('不足两个节点，未补造缺失环节');
        if (candidate.nodes.length > 5) throw new Error('超过五个节点，未截断原链');
      }
      if (object(candidate) && candidates.some((other, oi) => oi !== index && object(other) && typeof candidate.id === 'string' && candidate.id === other.id)) throw new Error('因果链ID重复，无法确定该采用哪一条');
      const { chains } = parseAlchemyExtraction({ chains: [bindChain(candidate, sourceText, material)] }, sourceText);
      report.chains.push(chains[0]!);
    } catch (error) {
      const reasons = error instanceof z.ZodError ? error.issues.map(issueText) : [error instanceof Error ? error.message : '无法核对因果链'];
      report.rejected.push({ index, reasons });
    }
  });
  if (!candidates.length) report.emptyReason = '本次未找到至少两个节点、能逐字核对的因果链';
  return report;
}

export function alchemyExtractionNotice(review: AlchemyExtractionReview, options: { toppedUp?: boolean } = {}): string {
  const rejected = review.rejected.map(item => `第${item.index + 1}条未采用：${item.reasons.join('；')}`).join('；');
  if (!review.chains.length) return `${review.emptyReason ?? '本次候选链均未通过核对'}${rejected ? `；${rejected}` : ''}；收藏原文、此前因果链与选择均保留，可重新提取`;
  return `已提取${review.chains.length}条可用因果链${options.toppedUp ? '（首轮不足，已定向补提）' : ''}${rejected ? `；${rejected}` : ''}；请核对依据后选择`;
}

const chainSignature = (chain: AlchemyCausalChain): string => chain.nodes.map(node => node.quote).join('\u0000');

/** 补提结果与首轮合并：按证据序列去重、重编号避免键冲突，总数不超过上限。
 * 只做加法，任何一条已有链都不会被补提结果覆盖或删除。 */
export function mergeAlchemyChains(existing: AlchemyCausalChain[], incoming: AlchemyCausalChain[], cap = 5): AlchemyCausalChain[] {
  const merged = [...existing];
  const seen = new Set(merged.map(chainSignature));
  const used = new Set(merged.map(chain => chain.id));
  for (const chain of incoming) {
    if (merged.length >= cap) break;
    const key = chainSignature(chain);
    if (seen.has(key)) continue;
    seen.add(key);
    let n = merged.length + 1;
    while (used.has(`chain_t${n}`)) n += 1;
    const id = `chain_t${n}`;
    used.add(id);
    merged.push({ ...chain, id, nodes: chain.nodes.map((node, index) => ({ ...node, id: `n${index + 1}` })) });
  }
  return merged;
}
