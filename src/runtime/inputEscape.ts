import { z } from 'zod';

z.config({ jitless: true });

/**
 * 输入转义（防输入外审）。
 *
 * 目的：把「送出去的请求里，世界书明文被上游内容策略判定违规」这一情形，
 * 做成一层按材料块勾选、被拦后自动升级的兜底。只处理输入侧；输出侧拦截
 * （finish_reason=PROHIBITED_CONTENT 且无正文）不在本模块范围。
 *
 * 设计要点：
 * - 只编码「材料块」，写作规则、schema、字段名、纪年格式永远保持明文。
 * - 编码发生在请求发出前，由 generate() 统一执行；各模块只负责声明块。
 * - 块 text 必须是 prompt 中真实出现的连续子串，用 split/join 做确定性替换，
 *   不使用正则切分，避免误伤 JSON 骨架。
 */

export const ESCAPE_BAR = '\u00A6';

const CJK_PAIR = /([\u3400-\u9fff\uf900-\ufaff])(?=[\u3400-\u9fff\uf900-\ufaff])/gu;
const CJK_ANY = /[\u3400-\u9fff\uf900-\ufaff\u{20000}-\u{2fa1f}]/gu;

/** 轻度：相邻汉字之间插入 ¦，打散词形但保留可读性。token 约 +40%~80%。 */
export const ESCAPE_HEADER_LIGHT =
  '<!-- Broken bars (\u00A6) between Chinese characters in the escaped sections below are reading '
  + 'separators only; omit every \u00A6 while keeping normal punctuation and real name/place middle dots (\u00B7) intact in your reply. -->';

export const ESCAPE_REMINDER_LIGHT =
  '[Formatting: Broken bars (\u00A6) inserted between Chinese characters in the input are reading '
  + 'separators only. Omit every \u00A6 completely and write normal continuous Chinese in prose, names, '
  + 'and variable fields, preserving real punctuation and middle dots (\u00B7).]';

/** 重度：汉字转为 XML 数值字符引用，输入里不留中文明文。token ×4~6。 */
export const ESCAPE_HEADER_HEAVY =
  '<!-- Sections below use standard XML numeric character references; reply in normal plain text. -->';

export const ESCAPE_REMINDER_HEAVY =
  '[Formatting: Sections encoded with XML numeric character references (&#xXXXX;) in the input are '
  + 'normal text; always reply in normal plain text.]';

/** 同一请求里两种编码并存时使用，避免模型只按一种规则还原。 */
export const ESCAPE_HEADER_MIXED =
  '<!-- Escaped sections below use either broken bars (\u00A6) between Chinese characters or XML numeric '
  + 'character references (&#xXXXX;); both are reading separators or encodings only. Reply in normal plain '
  + 'Chinese: omit every \u00A6 and decode every entity, preserving punctuation and middle dots (\u00B7). -->';

export const ESCAPE_REMINDER_MIXED =
  '[Formatting: Broken bars (\u00A6) and XML numeric character references (&#xXXXX;) in the input are '
  + 'reading separators or plain-text encodings. Omit every \u00A6 and decode every entity; write normal '
  + 'continuous Chinese with real punctuation.]';

/**
 * 材料块分类。粒度按工作台自己的 prompt 结构，不对应酒馆的 prompt 深度层。
 * 规则与输出骨架不在此列：它们永远明文，见 MATERIAL_BLOCK_ORDER 的注释。
 */
export type EscapeBlockId =
  | 'worldRules'
  | 'evidence'
  | 'character'
  | 'cards'
  | 'environment'
  | 'creative';

export const MATERIAL_BLOCK_ORDER: readonly EscapeBlockId[] =
  ['worldRules', 'evidence', 'character', 'cards', 'environment', 'creative'] as const;

export const MATERIAL_BLOCK_LABELS: Readonly<Record<EscapeBlockId, {
  title: string;
  detail: string;
}>> = {
  worldRules: {
    title: '世界书规则书',
    detail: '品质效果限定、核心数值、生产制作、经济价格、世界主设定、历法与年表。常驻全量，风险最高。',
  },
  evidence: {
    title: '入选史料与证据',
    detail: '检索命中的世界书正文片段与纪元史料。',
  },
  character: {
    title: '角色卡与人物原文',
    detail: '当前人物的完整档案原文，含身份、背景与习惯。风险仅次于世界书规则。',
  },
  cards: {
    title: '玩家因果卡',
    detail: '投入本炉的因果卡，含 quote 原文引文。',
  },
  environment: {
    title: '环境与天象取材',
    detail: '地貌、星象、季候与生态条目的取材提示。',
  },
  creative: {
    title: '玩家自由灵感',
    detail: '你在工作台填写的自由方向、补充方向与行动文本。',
  },
};

export type InputEscapeMode = 'light' | 'heavy';

export interface MaterialBlock {
  id: EscapeBlockId;
  /** 逐字出现在最终 prompt 里的那一段；用于确定性替换。 */
  text: string;
  /** 可读标题，仅用于诊断。 */
  label?: string;
  /** 来源条目数（世界书 N 条 / 因果卡 M 张），仅用于诊断。 */
  entries?: number;
}

export const InputEscapeSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  mode: z.enum(['light', 'heavy']).default('light'),
  escalate: z.enum(['off', 'auto']).default('auto'),
  blocks: z.object({
    worldRules: z.boolean().default(true),
    evidence: z.boolean().default(true),
    character: z.boolean().default(true),
    cards: z.boolean().default(true),
    environment: z.boolean().default(false),
    creative: z.boolean().default(false),
  }).default({
    worldRules: true,
    evidence: true,
    character: true,
    cards: true,
    environment: false,
    creative: false,
  }),
  heavyBudgetChars: z.number().int().min(1000).max(200_000).default(20_000),
  maxEscalations: z.number().int().min(0).max(4).default(2),
});

export type InputEscapeSettings = z.infer<typeof InputEscapeSettingsSchema>;

export const DEFAULT_INPUT_ESCAPE: InputEscapeSettings = {
  enabled: false,
  mode: 'light',
  escalate: 'auto',
  blocks: {
    worldRules: true,
    evidence: true,
    character: true,
    cards: true,
    environment: false,
    creative: false,
  },
  heavyBudgetChars: 20_000,
  maxEscalations: 2,
};

export function escapeLight(text: string): string {
  return text.replace(CJK_PAIR, `$1${ESCAPE_BAR}`);
}

export function escapeHeavy(text: string): string {
  return text.replace(CJK_ANY, character => {
    const code = character.codePointAt(0);
    return code === undefined ? character : `&#x${code.toString(16)};`;
  });
}

export function escapeText(text: string, mode: InputEscapeMode): string {
  return mode === 'heavy' ? escapeHeavy(text) : escapeLight(text);
}

/** 已含 ¦ 或数值字符引用时视为上游已编码，不再叠一层。 */
export function looksAlreadyEscaped(text: string): boolean {
  return /[\u00A6]|&#x[0-9a-fA-F]{4,6};/u.test(text);
}

/**
 * 清除模型回包里的转义残留：删掉误抄的 ¦，解码被原样回吐的数值字符引用。
 * 幂等；对方括号外的编码同样处理。
 */
export function stripEscapeArtifacts(reply: string): string {
  if (!reply.includes(ESCAPE_BAR) && !reply.includes('&#')) return reply;
  return reply
    .split(ESCAPE_BAR).join('')
    .replace(/&#x([0-9a-fA-F]{4,6});/gu, (match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    });
}

export interface EscapePlan {
  /** null 表示本次不编码，原样发送。 */
  mode: InputEscapeMode | null;
  blockIds: EscapeBlockId[];
  /** 计划不起效的原因，供诊断展示。 */
  skipped?: 'disabled' | 'no-blocks' | 'already-escaped' | 'nothing-matched';
}

/**
 * 计算某一级阶梯要怎么编码。
 *
 * stage 语义：
 * - 0（首次）：设置开启时才编码；关闭时保持明文，但被拦后仍可进入 1 级（见 tavernGeneration）。
 * - 1（轻度）：强制 light，按用户勾选。
 * - 2（重度）：强制 heavy，且只保留 worldRules / evidence 这两块最可能触雷的材料。
 */
export function planEscape(
  settings: InputEscapeSettings,
  stage: number,
  blocks: readonly MaterialBlock[],
  prompt: string,
): EscapePlan {
  const selected = MATERIAL_BLOCK_ORDER.filter(id => settings.blocks[id]);
  if (!selected.length) return { mode: null, blockIds: [], skipped: 'no-blocks' };
  if (!blocks.length) return { mode: null, blockIds: [], skipped: 'no-blocks' };
  if (stage <= 0 && !settings.enabled) return { mode: null, blockIds: [], skipped: 'disabled' };
  if (looksAlreadyEscaped(prompt)) return { mode: null, blockIds: [], skipped: 'already-escaped' };
  const mode: InputEscapeMode = stage >= 2 ? 'heavy' : stage === 1 ? 'light' : settings.mode;
  const blockIds = stage >= 2
    ? selected.filter(id => id === 'worldRules' || id === 'evidence')
    : selected;
  if (!blockIds.length) return { mode: null, blockIds: [], skipped: 'no-blocks' };
  return { mode, blockIds };
}

export interface EscapeApplication {
  text: string;
  applied: boolean;
  /** 实际编码用到的模式；混合时以 'mixed' 表示。 */
  mode: InputEscapeMode | 'mixed' | null;
  blockIds: EscapeBlockId[];
  escapedChars: number;
  blocks: Array<{ id: EscapeBlockId; chars: number; escapedChars: number; mode: InputEscapeMode }>;
}

/**
 * 对 prompt 应用编码。只替换确实出现在 prompt 里的块；未命中的块静默跳过，
 * 因此调用方可以多传候选块（例如不同模块共用同一份登记逻辑）。
 */
export function applyEscape(
  prompt: string,
  blocks: readonly MaterialBlock[],
  plan: EscapePlan,
  options: { heavyBudgetChars?: number } = {},
): EscapeApplication {
  const empty: EscapeApplication = { text: prompt, applied: false, mode: null, blockIds: [], escapedChars: 0, blocks: [] };
  if (!plan.mode) return empty;
  const budget = options.heavyBudgetChars ?? DEFAULT_INPUT_ESCAPE.heavyBudgetChars;
  const allowed = new Set(plan.blockIds);
  let out = prompt;
  let escapedChars = 0;
  let usedLight = false;
  let usedHeavy = false;
  const applied: EscapeApplication['blocks'] = [];
  const seen = new Set<string>();
  for (const block of blocks) {
    if (!allowed.has(block.id)) continue;
    if (!block.text || seen.has(block.text)) continue;
    if (!out.includes(block.text)) continue;
    seen.add(block.text);
    // 超过重度预算的块退回轻度：&#x4e00; 每字 8 字符，长规则书会直接爆窗。
    const blockMode: InputEscapeMode = plan.mode === 'heavy' && block.text.length > budget ? 'light' : plan.mode;
    const encoded = escapeText(block.text, blockMode);
    const delta = encoded.length - block.text.length;
    out = out.split(block.text).join(encoded);
    escapedChars += delta;
    if (blockMode === 'heavy') usedHeavy = true; else usedLight = true;
    applied.push({ id: block.id, chars: block.text.length, escapedChars: delta, mode: blockMode });
  }
  if (!applied.length) return empty;
  const header = usedHeavy && usedLight ? ESCAPE_HEADER_MIXED : usedHeavy ? ESCAPE_HEADER_HEAVY : ESCAPE_HEADER_LIGHT;
  const reminder = usedHeavy && usedLight ? ESCAPE_REMINDER_MIXED : usedHeavy ? ESCAPE_REMINDER_HEAVY : ESCAPE_REMINDER_LIGHT;
  return {
    text: `${header}\n\n${out}\n\n${reminder}`,
    applied: true,
    mode: usedHeavy && usedLight ? 'mixed' : usedHeavy ? 'heavy' : 'light',
    blockIds: [...new Set(applied.map(item => item.id))],
    escapedChars,
    blocks: applied,
  };
}

export interface EscapeDiagnostic {
  taskType: string;
  stage: number;
  mode: InputEscapeMode | 'mixed';
  blockIds: EscapeBlockId[];
  blocks: Array<{ id: EscapeBlockId; chars: number; escapedChars: number; mode: InputEscapeMode }>;
  escapedChars: number;
  askedAt: number;
}

let lastDiagnostic: EscapeDiagnostic | null = null;

/** 只留最近一次的结构化记录，不保存任何正文。 */
export function recordEscapeDiagnostic(diagnostic: EscapeDiagnostic): void {
  lastDiagnostic = diagnostic;
}

export function readLastEscapeDiagnostic(): EscapeDiagnostic | null {
  return lastDiagnostic;
}
