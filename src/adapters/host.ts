import type { WorkbenchNamespace } from '../core/namespace.ts';
import type { JsonObjectSelector } from '../core/json.ts';
import type { MaterialBlock } from '../runtime/inputEscape.ts';
import type { ProseTranslationModule } from '../runtime/proseTranslationSettings.ts';

export interface DestinyRelationSnapshot {
  name: string;
  tier: number | null;
  tierLabel: string;
  contracted: boolean;
  favor: number | null;
  present: boolean;
}

export interface DestinyContractSnapshot {
  /** 当前 MVU `stat_data.命运点数`；读不到或未初始化时为 null。 */
  fp: number | null;
  /** 当前 MVU `stat_data.关系列表` 中的角色只读摘要。 */
  relations: DestinyRelationSnapshot[];
}

export interface RuinRuntimeSnapshot {
  flowState: 'idle' | 'exploring' | 'anchored' | 'returning';
  runId: string;
  realityTime: string;
  realityLocation: string;
  ruinTime: string;
  ruinLocation: string;
  /** 当前 MVU `任务列表` 中的墟境任务；旧宿主适配器可暂不提供。 */
  ruinTasks?: RuinTaskSnapshot[];
  /** 当前 MVU 命运点数与关系列表只读摘要；旧宿主适配器可暂不提供。 */
  destiny?: DestinyContractSnapshot;
}

export interface RuinTaskSnapshot {
  name: string;
  mode: '个人' | '团队';
  status: string;
  attention: '高' | '中' | '低' | string;
  progress: string;
  detail: string;
  objective: string;
  reward: string;
  terminal: boolean;
}

export interface ButterflyFreezeSnapshot {
  flowState: 'exploring' | 'anchored' | 'returning';
  runId: string;
  reality: { time: string; location: string };
  ruinEntry: { time: string; location: string };
  ruinExit: { time: string; location: string };
}

export interface HostAdapter {
  getNamespace(): Promise<WorkbenchNamespace>;
  getRuinRuntimeSnapshot(): Promise<RuinRuntimeSnapshot>;
  getLatestUserText(): Promise<string>;
  replaceAssistantSlot(messageId: number, slot: string, content: string): Promise<void>;
}

export interface ButterflyHostAdapter extends HostAdapter {
  /** 只读当前分支各楼 MVU，恢复升级后缺少入场 extra 的轮次边界。 */
  getRuinRoundStartMessageId?(
    snapshot: ButterflyFreezeSnapshot,
    throughMessageId: number,
  ): number | undefined;
  getButterflyFreezeSnapshot(
    sourceMessageId?: number,
  ): Promise<ButterflyFreezeSnapshot>;
  assertButterflyTarget(request: {
    requestId: string;
    userMessageId: number;
    userSwipeId?: number | null;
    assistantMessageId: number;
    assistantSwipeId: number | null;
    rawCommand: string;
  }): Promise<void>;
  appendButterflyPanel(
    messageId: number,
    requestId: string,
    panel: string,
  ): Promise<void>;
}

export type GenerationPurpose = 'canon-reconcile' | 'ruin-task' | 'prose-translation';
export interface GenerationOptions {
  progressLabel?: string;
  purpose?: GenerationPurpose;
  /** 按本轮输出合同从多个完整对象中选定正式结果。 */
  responseSelector?: JsonObjectSelector;
  /** 可选工具参数 Schema 标识（适用于输出 JSON 本身不含 schema 字段的模块，如事相）。 */
  toolSchemaId?: string;
  /** 为 true 时按纯文本协议发送（关闭 ToolCall 与 response_format，且不做 JSON 形态截断判定）。 */
  plainText?: boolean;
  /** 明示可用日文起稿的字段。其余字段沿用原生成合同。 */
  prosePaths?: readonly string[];
  /** 新拟名称及引用与档案正文一起定稿，世界书专名使用原字。 */
  proseNamePaths?: readonly string[];
  proseProtectedTerms?: readonly string[];
  buildJapanesePrompt?: () => string;
  /** 共用同一个创作 API 时，按所属功能的翻译选项控制。 */
  proseModule?: ProseTranslationModule;
  /** 一次玩家操作中多个起稿请求可以共用这份临时预览。 */
  proseGroup?: string;
  /** 为 true 时跳过按字符数切批，单次请求完成本次日文稿回译（漏段仍保留单次补译）。 */
  proseSingleBatch?: boolean;
  /**
   * 可选译前门控（在日文起稿与拆壳归一化之后、回译之前调用）。
   * 返回 false 时跳过本次翻译并直接把归一化后的日文原稿交回调用方进入修复，避免白译废稿。
   */
  shouldTranslateDraft?: (normalizedDraft: string) => boolean;
  /**
   * 本请求的材料块声明（世界书正文、因果卡原文引文等）。
   * 仅在被上游内容策略拦截时用于输入转义；正常请求不受影响。
   * 每块的 text 必须是最终 prompt 里真实出现的连续子串。
   */
  escapeBlocks?: readonly MaterialBlock[];
}

export interface GenerationAdapter {
  generate(
    taskType: 'genealogy' | 'ruin' | 'biography' | 'butterfly' | 'alchemy',
    prompt: string,
    options?: GenerationOptions,
  ): Promise<string>;
}

/**
 * internal.87 · 蓝图 §6 步 B：世界书镜像已退役。
 *
 * 旧适配面（`mirrorButterflyRecord` / `activateNamespace` 的全局重挂）已删除：
 * 蝴蝶史料源改由 `runtime/butterflySources.ts` 从本地记录 + Canon 投影供给，
 * 正文可见性由 `runtime/canonMemoryChannel.ts` 的 `<CANON_MEMORY>` 承担。
 * 仅保留存量镜像世界书的**显式清理**（用户点按钮触发，不自动、不删用户数据）。
 */
export interface MirrorRetirementResult {
  /** 处理过的锚定世界书（`伊雍-蝴蝶效应锚定-*`）。 */
  worldbooks: string[];
  /** 删除的镜像条目数（只删脚本自建条目）。 */
  removedEntries: number;
  /** 清理后仍挂在全局的世界书（应不含锚定书）。 */
  globals: string[];
}

export interface ArchiveAdapter {
  retireLegacyMirrors(): Promise<MirrorRetirementResult>;
}

export interface UserTurnAdapter {
  sendUserTurn(
    text: string,
    options?: {
      signal?: AbortSignal;
      beforeCreate?(expectedMessageId: number): Promise<void>;
      afterCreate?(messageId: number): Promise<void>;
    },
  ): Promise<{
    messageId: number;
  }>;
}
