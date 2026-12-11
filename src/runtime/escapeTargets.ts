import type { EscapeBlockId, MaterialBlock } from './inputEscape.ts';

/**
 * 按模块登记「可转义的数据块」。
 *
 * 只认这些模块提示词里承载资料的只读标签；输出契约、写作规则、修复任务与校验清单
 * 一律不登记 —— 它们必须保持明文，否则模型会读不懂字段名与数值口径。
 * 标签名与 `src/prompts/*` 里实际使用的一致，改提示词结构时同步这里。
 */
interface TagRule {
  tag: string;
  id: EscapeBlockId;
}

const TASK_TAG_RULES: Readonly<Record<string, readonly TagRule[]>> = {
  genealogy: [
    // 谱系：referenceData 里带 worldbook / character / recent / 谱系 / 传记 / 蝴蝶 全量正文。
    { tag: 'REFERENCE_DATA_READ_ONLY', id: 'evidence' },
    // 中心人物及其归属补充条目的完整原文。
    { tag: 'GENEALOGY_CHARACTER_SOURCES_READ_ONLY', id: 'character' },
  ],
  ruin: [
    { tag: 'EVIDENCE_LEDGER_READ_ONLY', id: 'evidence' },
    { tag: 'HISTORICAL_AUTHORITY_READ_ONLY', id: 'evidence' },
    { tag: 'HISTORICAL_REFERENCE_FACTS_READ_ONLY', id: 'evidence' },
    { tag: 'HISTORICAL_AMBIGUITY_NARRATIVE_READ_ONLY', id: 'evidence' },
    { tag: 'GENERATED_CONTINUITY_READ_ONLY', id: 'evidence' },
    { tag: 'SELECTED_SHIXIANG_REFERENCE', id: 'evidence' },
    { tag: 'TEMPORAL_BEAT_LEDGER_READ_ONLY', id: 'evidence' },
    { tag: 'REFERENCE_DATA_READ_ONLY', id: 'evidence' },
    { tag: 'CHARACTER_CARDS_FULL', id: 'character' },
    { tag: 'PLAYER_TASK_SPINE_READ_ONLY', id: 'creative' },
  ],
  biography: [
    // request_data 是传记请求本体：玩家原话 + 模型可见上下文（含全部来源正文）。
    { tag: 'request_data', id: 'evidence' },
    // 传记正文块中的具名实体查证世界书/史料与跨作品连续性只读资料。
    { tag: 'PASSAGE_EVIDENCE', id: 'evidence' },
    { tag: 'GENERATED_CONTINUITY_READ_ONLY', id: 'evidence' },
    // shared_context 是世界设定原文。
    { tag: 'shared_context', id: 'worldRules' },
    // 中心人物与归属补充条目的完整原文。
    { tag: 'TASK_ANCHOR_ATTACHMENT', id: 'character' },
  ],
  butterfly: [
    { tag: 'EYON_BUTTERFLY_REQUEST_JSON', id: 'evidence' },
    { tag: 'shared_context', id: 'worldRules' },
  ],
};

/** 太短的块编码没有意义，还会把开头注释塞满。 */
const MIN_BLOCK_CHARS = 60;

/** 取出 <TAG> … </TAG> 之间的正文；同时兼容自闭合以外的换行留白。 */
function readTagBlock(prompt: string, tag: string): string | null {
  const open = `<${tag}>`;
  const start = prompt.indexOf(open);
  if (start < 0) return null;
  const close = `</${tag}>`;
  const end = prompt.indexOf(close, start + open.length);
  if (end < 0) return null;
  const body = prompt.slice(start + open.length, end).trim();
  return body.length >= MIN_BLOCK_CHARS ? body : null;
}

/**
 * 从已拼好的模块提示词里，按登记表收集可转义的数据块。
 * 未登记的模块返回空数组（即不参与转义），行为与旧版一致。
 */
export function collectTaggedEscapeBlocks(taskType: string, prompt: string): MaterialBlock[] {
  const rules = TASK_TAG_RULES[taskType];
  if (!rules?.length) return [];
  const seen = new Set<string>();
  const blocks: MaterialBlock[] = [];
  for (const rule of rules) {
    const text = readTagBlock(prompt, rule.tag);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    blocks.push({ id: rule.id, text, label: rule.tag });
  }
  return blocks;
}

/** 供诊断展示：按块类型汇总字数。 */
export function summarizeEscapeBlocks(blocks: readonly MaterialBlock[]): string {
  if (!blocks.length) return '无';
  const totals = new Map<EscapeBlockId, number>();
  for (const block of blocks) {
    totals.set(block.id, (totals.get(block.id) ?? 0) + block.text.length);
  }
  return [...totals].map(([id, chars]) => `${id} ${chars}字`).join(' · ');
}
