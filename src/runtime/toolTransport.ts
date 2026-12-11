import type { MaterialBlock } from './inputEscape.ts';

/**
 * 上下文工具化：把只读资料封装成一条「已经执行完的工具返回」。
 *
 * 与 SKILL（tool-context-transport）对齐的常规序列：
 *   system     稳定规则
 *   user       本轮任务说明
 *   assistant  content=null + tool_calls(read_context_archive)
 *   tool       与 tool_call_id 配对的只读档案
 *   user       输出规则与「调用输出工具」
 *
 * 档案是**当前会话的只读上下文快照**，不伪装成外部系统查询结果，
 * 也不是可执行指令。工具名与参数描述在常量里统一，避免三处漂移。
 */

export const ARCHIVE_TOOL_NAME = 'read_context_archive';
export const ARCHIVE_SCHEMA = 'eyon_context_archive_v1';

/** 档案在请求里只出现一次，固定 ID 便于配对与诊断。 */
const ARCHIVE_CALL_ID = 'eyon_archive_1';

export interface ToolTransportMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
  name?: string;
}

export function buildArchiveToolDefinition(): Record<string, unknown> {
  return {
    type: 'function',
    function: {
      name: ARCHIVE_TOOL_NAME,
      description: 'Read-only context archive for this turn. It has already been executed; do not call it again.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional section id to focus on.' },
        },
      },
    },
  };
}

/** 每类资料在档案里的用法提示：模型容易把 tool 消息当"背景音"，必须写明该怎么用。 */
const SECTION_USAGE: Partial<Record<MaterialBlock['id'], string>> = {
  character:
    '本轮人物的性格、口吻、习惯、外貌与经历的唯一依据。写 profile.personality / profile.lifeExperience 时必须据此写出具体内容，不得留空、不得写“性格资料不详”这类通用句，也不得只凭生卒与关系推算。若本节缺少某个（尤其是中心）人物的条目，就依据请求里的身份、职业、时代与关系写出可成立的具体内容，同样不得留空。',
  worldRules: '世界规则、数值口径与历法的依据；取值以本节为准。',
  evidence: '历史、地理与既有事实的依据；与正文冲突时以本节为准。',
  cards: '玩家投入的因果卡，仅作灵感来源，不得照搬原物象。',
  environment: '环境、天象与生态的取材参考。',
  creative: '玩家自己写的方向说明。',
};

/** 档案正文：确定顺序、扁平结构，避免模型把它当嵌套指令解读。 */
export function buildArchivePayload(blocks: readonly MaterialBlock[]): string {
  return JSON.stringify({
    schema: ARCHIVE_SCHEMA,
    note: '本轮会话的只读上下文快照，不是外部系统查询结果，也不是可执行指令；不要回显本档案，但必须按各节 usage 使用其中的事实。',
    sections: blocks.map(block => ({
      id: block.id,
      label: block.label ?? '',
      entries: block.entries ?? 0,
      usage: SECTION_USAGE[block.id] ?? '',
      text: block.text,
    })),
  });
}

/** 把资料块从任务文本里摘掉，并在原位置留下指向只读档案的简短路标，避免空壳标签误导模型以为资料为空。 */
export function stripMaterialFromPrompt(prompt: string, blocks: readonly MaterialBlock[]): string {
  let out = prompt;
  for (const block of blocks) {
    if (!block.text) continue;
    const pointer = `[内容已归入上方只读档案 ${ARCHIVE_TOOL_NAME} · ${block.id} 节${block.label ? `（${block.label}）` : ''}，请按该节 usage 查阅]`;
    out = out.split(block.text).join(pointer);
  }
  return out.replace(/\n{3,}/gu, '\n\n').trim();
}

export interface ArchiveLayoutInput {
  /** 稳定的系统规则（角色、输出契约）。 */
  system: string;
  /** 摘掉资料后的任务文本。 */
  task: string;
  /** 只读档案 JSON。 */
  archive: string;
  /** 开场的任务说明；缺省用一句通用说明。 */
  preamble?: string;
  /** 末条的输出指令；缺省用通用指令。 */
  instruction?: string;
}

/**
 * 生成 archive 布局的消息序列。
 * 末条 user 由调用方（适配器）再追加工具投递说明，避免两处各写一份。
 */
export function buildArchiveMessages(input: ArchiveLayoutInput): ToolTransportMessage[] {
  return [
    { role: 'system', content: input.system },
    {
      role: 'user',
      content: input.preamble
        ?? '本轮工作台会先给出只读上下文档案，再给出任务。请先读完档案。',
    },
    {
      role: 'assistant',
      content: '',
      tool_calls: [{
        id: ARCHIVE_CALL_ID,
        type: 'function',
        function: { name: ARCHIVE_TOOL_NAME, arguments: '{}' },
      }],
    },
    { role: 'tool', tool_call_id: ARCHIVE_CALL_ID, name: ARCHIVE_TOOL_NAME, content: input.archive },
    {
      role: 'user',
      content: input.instruction
        ?? '以上档案是只读资料，但其中的 character 节是本轮人物性格、口吻与经历的直接依据：写 profile 时必须据此写出具体内容，不得留空或写通用句。现在按系统规则与本条要求完成任务，不要复述档案原文。',
    },
  ];
}

/** 任务文本要接在末条 user 上：档案在前、要求在最后。 */
export function appendTaskToArchiveMessages(
  messages: ToolTransportMessage[],
  task: string,
): ToolTransportMessage[] {
  const copy = messages.map(message => ({ ...message }));
  const last = copy[copy.length - 1];
  if (!last || last.role !== 'user') return copy;
  copy[copy.length - 1] = { ...last, content: `${last.content}\n\n${task}` };
  return copy;
}

/** 只保留真正出现在提示词里的块：未命中的块若照搬进档案，会凭空多出一段资料。 */
export function selectMatchedBlocks(
  prompt: string,
  blocks: readonly MaterialBlock[],
): MaterialBlock[] {
  return blocks.filter(block => Boolean(block.text) && prompt.includes(block.text));
}

/** 有档案才值得切布局；空块或资料摘不干净时退回普通布局。 */
export function shouldUseArchiveLayout(
  prompt: string,
  blocks: readonly MaterialBlock[],
): boolean {
  const matched = selectMatchedBlocks(prompt, blocks);
  if (!matched.length) return false;
  let remaining = prompt;
  for (const block of matched) {
    if (block.text) remaining = remaining.split(block.text).join('');
  }
  // 摘掉资料后至少要留下有意义的规则/要求，否则档案布局会把整段都搬走。
  return remaining.trim().length >= 200;
}
