import type {
  RuntimeChatMessage,
  RuntimeCustomApi,
  RuntimePrompt,
  TavernRuntime,
} from './contracts.ts';
import {
  customApiAuthenticationError,
  customAuthorizationHeader,
  isAuthenticationFailure,
  normalizeCustomApiBaseUrl,
  requireCustomApiBaseUrl,
  requireCustomApiKey,
} from './customApiCredentials.ts';
import { buildArchiveToolDefinition, type ToolTransportMessage } from './toolTransport.ts';
import {
  buildWorkbenchJsonTool,
  WORKBENCH_JSON_TOOL_NAME,
  type JsonSchemaObject,
} from './toolSchemas.ts';

interface TavernHostBindings {
  getCurrentCharacterName(): string | null;
  getCurrentChatId(): string;
  getLastMessageId(): number;
  isGenerating?(): boolean | undefined;
  getLiveMessageExtra?(messageId: number): Record<string, unknown> | undefined;
  getChatMessages(
    range: number | string,
    options?: { include_swipes?: boolean },
  ): Array<Record<string, unknown>>;
  setChatMessages(
    messages: Array<Record<string, unknown>>,
    options?: { refresh?: 'none' | 'affected' | 'all' },
  ): Promise<void>;
  setExtensionPrompt(
    key: string,
    value: string,
    position: number,
    depth: number,
    shouldScan: boolean,
    role: number,
    filter?: unknown,
  ): Promise<void> | void;
  injectOncePrompt(prompt: {
    id: string;
    content: string;
    depth: number;
    role: 'system' | 'assistant' | 'user';
    should_scan?: boolean;
  }): boolean;
  generate(config: Parameters<TavernRuntime['generate']>[0]): Promise<string>;
  generateRaw(config: Parameters<TavernRuntime['generateRaw']>[0]): Promise<string>;
  generateCustomRaw?: TavernRuntime['generateCustomRaw'];
}

export type CustomApiFailureKind =
  | 'transport'
  | 'provider_http'
  | 'empty_response'
  | 'content_blocked';

/**
 * 中转 API 请求超时兜底（毫秒）。设置项 customApiTimeoutMs 缺省时使用。
 * 0 = 不限制（与参考工作流助手一致：慢中转上游无限等待、慢而终成）。
 * 默认 600 秒：慢上游正常成功可达 5 分钟以上，120 秒会把「慢但会成功」
 * 的请求误判为超时；10 分钟仍无响应才视为真死。
 */
export const CUSTOM_API_TIMEOUT_MS = 600_000;

export class CustomApiRequestError extends Error {
  readonly kind: CustomApiFailureKind;
  readonly status: number | null;
  readonly retryAfterMs: number | null;

  constructor(
    kind: CustomApiFailureKind,
    message: string,
    options: {
      status?: number;
      retryAfterMs?: number | null;
      cause?: unknown;
    } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'CustomApiRequestError';
    this.kind = kind;
    this.status = options.status ?? null;
    this.retryAfterMs = options.retryAfterMs ?? null;
  }
}

export class TavernRuntimeAdapter implements TavernRuntime {
  private readonly host: TavernHostBindings;

  constructor(host: TavernHostBindings) {
    this.host = host;
  }

  getCurrentCharacterName(): string | null {
    return this.host.getCurrentCharacterName();
  }

  getCurrentChatId(): string {
    return this.host.getCurrentChatId();
  }

  getLastMessageId(): number {
    return this.host.getLastMessageId();
  }

  isGenerating(): boolean | undefined {
    return this.host.isGenerating?.();
  }

  getMessageSwipeId(messageId: number): number | null {
    const raw = this.host
      .getChatMessages(messageId, { include_swipes: true })
      .find(message => Number(message.message_id) === messageId);
    const value = raw?.swipe_id;
    return typeof value === 'number' && Number.isInteger(value) ? value : null;
  }

  getChatMessages(
    range: number | string,
    options?: { include_swipes?: boolean },
  ): RuntimeChatMessage[] {
    return this.host.getChatMessages(range, options).flatMap(raw => {
      const role = raw.role;
      const messageId = Number(raw.message_id);
      if (
        (role !== 'system' && role !== 'assistant' && role !== 'user')
        || !Number.isInteger(messageId)
      ) {
        return [];
      }
      const rawExtra = isRecord(raw.extra) ? raw.extra : undefined;
      const extra = options?.include_swipes === true
        ? rawExtra
        : mergeLiveMessageExtra(this.readLiveExtra(messageId), rawExtra);
      return [{
        message_id: messageId,
        role,
        message: typeof raw.message === 'string' ? raw.message : '',
        is_hidden: raw.is_hidden === true,
        data: isRecord(raw.data) ? raw.data : undefined,
        extra,
        swipe_id: typeof raw.swipe_id === 'number' ? raw.swipe_id : undefined,
        swipeInfo: Array.isArray(raw.swipe_info)
          ? raw.swipe_info.map(slot =>
            isRecord(slot) ? { extra: isRecord(slot.extra) ? slot.extra : undefined } : undefined)
          : undefined,
      }];
    });
  }

  async setChatMessages(
    messages: Array<{
      message_id: number;
      message?: string;
      data?: Record<string, unknown>;
      extra?: Record<string, unknown>;
      swipeInfo?: Array<Record<string, unknown> | undefined>;
    }>,
    options?: { refresh?: 'none' | 'affected' | 'all' },
  ): Promise<void> {
    const normalized = messages.map(update => {
      if (!isRecord(update.extra)) return update;
      const extra = preserveLiveReasoningExtra(
        this.readLiveExtra(update.message_id),
        update.extra,
      );
      return extra === update.extra ? update : { ...update, extra };
    });
    await this.host.setChatMessages(normalized, options);
  }

  private readLiveExtra(messageId: number): Record<string, unknown> | undefined {
    try {
      const extra = this.host.getLiveMessageExtra?.(messageId);
      return isRecord(extra) ? extra : undefined;
    } catch {
      return undefined;
    }
  }

  async setExtensionPrompt(
    key: string,
    value: string,
    position: number,
    depth: number,
    shouldScan: boolean,
    role: number,
    filter?: unknown,
  ): Promise<void> {
    await this.host.setExtensionPrompt(
      key,
      value,
      position,
      depth,
      shouldScan,
      role,
      filter,
    );
  }

  injectOncePrompts(prompt: {
    id: string;
    content: string;
    depth: number;
    role: 'system' | 'assistant' | 'user';
    should_scan?: boolean;
  }): boolean {
    return this.host.injectOncePrompt(prompt);
  }

  generate(config: Parameters<TavernRuntime['generate']>[0]): Promise<string> {
    return this.host.generate(config);
  }

  generateRaw(config: Parameters<TavernRuntime['generateRaw']>[0]): Promise<string> {
    return this.host.generateRaw(config);
  }

  generateCustomRaw(config: Parameters<NonNullable<TavernRuntime['generateCustomRaw']>>[0]): Promise<unknown> {
    if (!this.host.generateCustomRaw) {
      throw new Error('Direct custom API channel is unavailable');
    }
    return this.host.generateCustomRaw(config);
  }
}

/**
 * Resolve host-owned globals from the current window and the usual parent
 * realms. Extensions may be evaluated in a different realm from the main
 * SillyTavern document, so a local-only lookup can report a false absence.
 */
export function resolveHostGlobal<T = unknown>(
  globalObject: Record<string, unknown>,
  name: string,
): T | null {
  for (const candidate of hostGlobalCandidates(globalObject)) {
    try {
      const value = candidate[name];
      if (value !== undefined && value !== null) return value as T;
    } catch {
      // Cross-origin parent/top access is intentionally ignored.
    }
  }
  return null;
}

export function createGlobalTavernRuntime(
  globalObject: Record<string, unknown> = globalThis as Record<string, unknown>,
): TavernRuntimeAdapter {
  const sillyTavern = requireRecord(
    resolveHostGlobal(globalObject, 'SillyTavern'),
    'SillyTavern',
  );
  const generate = resolveTavernHelperFunction<TavernHostBindings['generate']>(
    globalObject,
    'generate',
  ) ?? requireFunction<TavernHostBindings['generate']>(
    globalObject.generate,
    'generate',
  );
  const generateRaw = resolveTavernHelperFunction<TavernHostBindings['generateRaw']>(
    globalObject,
    'generateRaw',
  ) ?? requireFunction<TavernHostBindings['generateRaw']>(
    globalObject.generateRaw,
    'generateRaw',
  );
  const injectPrompts = resolveTavernHelperFunction<
    (
      prompts: Array<{
        id: string;
        content: string;
        position: 'in_chat' | 'none';
        depth: number;
        role: 'system' | 'assistant' | 'user';
        should_scan?: boolean;
        filter?: () => boolean | Promise<boolean>;
      }>,
      options?: { once?: boolean },
    ) => { uninject?: () => void } | void
  >(globalObject, 'injectPrompts')
    ?? (typeof globalObject.injectPrompts === 'function'
      ? globalObject.injectPrompts as (
          prompts: Array<{
            id: string;
            content: string;
            position: 'in_chat' | 'none';
            depth: number;
            role: 'system' | 'assistant' | 'user';
            should_scan?: boolean;
            filter?: () => boolean | Promise<boolean>;
          }>,
          options?: { once?: boolean },
        ) => { uninject?: () => void } | void
      : null);
  const getCurrentCharacterName = resolveTavernHelperFunction<
    TavernHostBindings['getCurrentCharacterName']
  >(globalObject, 'getCurrentCharacterName')
    ?? requireFunction<TavernHostBindings['getCurrentCharacterName']>(
      globalObject.getCurrentCharacterName,
      'getCurrentCharacterName',
    );
  const getLastMessageId = resolveTavernHelperFunction<
    TavernHostBindings['getLastMessageId']
  >(globalObject, 'getLastMessageId')
    ?? requireFunction<TavernHostBindings['getLastMessageId']>(
      globalObject.getLastMessageId,
      'getLastMessageId',
    );
  const getChatMessages = resolveTavernHelperFunction<
    TavernHostBindings['getChatMessages']
  >(globalObject, 'getChatMessages')
    ?? requireFunction<TavernHostBindings['getChatMessages']>(
      globalObject.getChatMessages,
      'getChatMessages',
    );
  const setChatMessages = resolveTavernHelperFunction<
    TavernHostBindings['setChatMessages']
  >(globalObject, 'setChatMessages')
    ?? requireFunction<TavernHostBindings['setChatMessages']>(
      globalObject.setChatMessages,
      'setChatMessages',
    );
  return new TavernRuntimeAdapter({
    getCurrentCharacterName,
    getCurrentChatId: () => readCurrentChatId(sillyTavern),
    getLastMessageId,
    isGenerating: () => {
      // 酒馆 context 提供 getGenerating()（{is_sending, is_streaming}）时优先使用；
      // 退化为 is_sending 属性；都不提供时返回 undefined（不阻塞提交，维持旧行为）。
      try {
        const getContext = typeof sillyTavern.getContext === 'function'
          ? sillyTavern.getContext as () => {
            getGenerating?: () => { is_sending?: boolean; is_streaming?: boolean };
            is_sending?: boolean;
          }
          : null;
        const context = getContext?.();
        if (!context) return undefined;
        const generating = context.getGenerating?.();
        if (generating) {
          return generating.is_sending === true || generating.is_streaming === true;
        }
        return typeof context.is_sending === 'boolean' ? context.is_sending : undefined;
      } catch {
        return undefined;
      }
    },
    getLiveMessageExtra: messageId => readLiveMessageExtra(sillyTavern, messageId),
    getChatMessages,
    setChatMessages,
    setExtensionPrompt: requireFunction(
      sillyTavern.setExtensionPrompt,
      'SillyTavern.setExtensionPrompt',
    ),
    injectOncePrompt: prompt => {
      if (!injectPrompts) return false;
      try {
        injectPrompts([{
          id: prompt.id,
          content: prompt.content,
          position: 'in_chat',
          depth: prompt.depth,
          role: prompt.role,
          should_scan: prompt.should_scan ?? false,
        }], { once: true });
        return true;
      } catch {
        // 宿主注入通道异常时回退到 setExtensionPrompt 常驻注入。
        return false;
      }
    },
    generate,
    generateRaw,
    generateCustomRaw: config => requestCustomChatCompletion(globalObject, config),
  });
}

const WORKBENCH_TOOL_CHOICE = {
  type: 'function',
  function: { name: WORKBENCH_JSON_TOOL_NAME },
} as const;

type CachedToolFloor = 'archive-generic' | 'tools-generic' | 'no-archive' | 'plain';
const TOOL_MODE_FLOOR_BY_HOST = new WeakMap<object, Map<string, CachedToolFloor>>();

function getHostToolModeCache(globalObject: Record<string, unknown>): Map<string, CachedToolFloor> {
  let cache = TOOL_MODE_FLOOR_BY_HOST.get(globalObject);
  if (!cache) {
    cache = new Map<string, CachedToolFloor>();
    TOOL_MODE_FLOOR_BY_HOST.set(globalObject, cache);
  }
  return cache;
}

const WORKBENCH_TOOL_DISPATCH_NOTE = [
  '<tool_dispatch_protocol>',
  `若当前接口已挂载函数工具 \`${WORKBENCH_JSON_TOOL_NAME}\`，请直接调用该工具：把契约要求的完整 JSON 对象本身填入 \`document\` 参数（不要再包成字符串；简短自检可填 \`reasoning\`）；若网关拒绝对象参数，则把完整 JSON 文本填入 \`json_payload\`。不要在工具外输出解释、Markdown 或多余文本。若工具不可用，则直接输出单个纯 JSON 对象。`,
  '</tool_dispatch_protocol>',
].join('\n');

interface DispatchableMessage {
  role: string;
  content: string | null;
}

/** 工具投递说明挂在最后一条 user 上；普通布局与档案布局共用这一处。 */
function appendToolDispatchNote<T extends DispatchableMessage>(messages: T[]): T[] {
  if (!messages.length) return messages;
  const copy = messages.map(message => ({ ...message }));
  for (let i = copy.length - 1; i >= 0; i -= 1) {
    if (copy[i]?.role === 'user') {
      copy[i] = {
        ...copy[i]!,
        content: `${copy[i]!.content ?? ''}\n\n${WORKBENCH_TOOL_DISPATCH_NOTE}`,
      };
      return copy;
    }
  }
  return [...copy, { role: 'user', content: WORKBENCH_TOOL_DISPATCH_NOTE } as unknown as T];
}

export async function requestCustomChatCompletion(
  globalObject: Record<string, unknown>,
  config: {
    messages: RuntimePrompt[];
    custom_api: RuntimeCustomApi;
    signal?: AbortSignal;
    timeoutMs?: number;
    stream?: boolean;
    /** DeepSeek 一键结构化：json_object + thinking disabled + 输出上限 8192 */
    deepseekStructured?: boolean;
    /** ToolCall 结构化输出：附带函数工具定义，400/422 不兼容时自动降级退回普通 JSON。 */
    toolCallStructured?: boolean;
    /** 按模块契约生成的输出工具 document 参数 Schema；网关拒绝深层 Schema 时自动降级到通用对象 Schema。 */
    toolDocumentSchema?: JsonSchemaObject;
    /**
     * 只读档案布局（上下文工具化）。给了就优先尝试：
     * archive（工具档案） → tools（带模块 Schema 工具） → tools-generic（通用工具） → plain（纯 JSON）。
     */
    archiveMessages?: ToolTransportMessage[];
    /** 内部/测试覆写：SSE 收到 finish_reason 后等待 [DONE] 或尾包 usage 的宽限毫秒数。 */
    sseFinishGraceMs?: number;
    /** 内部/测试覆写：非 plain 档位在未收到有效载荷前的静默降级阈值（毫秒，0 关闭）。 */
    toolStallTimeoutMs?: number;
    /** 内部/测试覆写：SSE 收到有效载荷后的完全静默断流阈值（毫秒，0 关闭）。 */
    streamIdleTimeoutMs?: number;
  },
): Promise<unknown> {
  const endpoint = requireCustomApiBaseUrl(config.custom_api.apiurl ?? '');

  const fetchFunction = requireFunction<typeof fetch>(
    globalObject.fetch ?? globalThis.fetch,
    'fetch',
  );
  const sillyTavern = requireRecord(
    resolveHostGlobal(globalObject, 'SillyTavern'),
    'SillyTavern',
  );
  const getContext = typeof sillyTavern.getContext === 'function'
    ? sillyTavern.getContext as () => { getRequestHeaders?: () => Record<string, string> }
    : null;
  const headers = getContext?.().getRequestHeaders?.() ?? {};
  const key = requireCustomApiKey(config.custom_api.key);
  let maxTokens = config.custom_api.max_tokens;
  let responseFormat = config.custom_api.response_format;
  const includeLines: string[] = [];
  if (config.deepseekStructured) {
    // DeepSeek 一键结构化：强制 json_object，禁用思考模式（reasoning_content
    // 会污染 json_object 解析），输出上限压到官方硬上限 8192（更大直接 400）。
    responseFormat = responseFormat ?? { type: 'json_object' };
    includeLines.push('thinking:\n  type: disabled');
    if (maxTokens === undefined || maxTokens > 8_192) maxTokens = 8_192;
  }
  const useStream = config.stream ?? true;
  type DispatchMode = 'archive' | 'archive-generic' | 'tools' | 'tools-generic' | 'plain';
  const buildRequestBody = (mode: DispatchMode): Record<string, unknown> => {
    const useTools = mode !== 'plain';
    const useArchive = (mode === 'archive' || mode === 'archive-generic') && Boolean(config.archiveMessages?.length);
    const sourceMessages: DispatchableMessage[] = useArchive
      ? config.archiveMessages!
      : config.messages;
    const outgoingMessages = useTools ? appendToolDispatchNote(sourceMessages) : sourceMessages;
    const body: Record<string, unknown> = {
      messages: outgoingMessages,
      model: config.custom_api.model ?? '',
      stream: useStream,
      chat_completion_source: 'custom',
      group_names: [],
      include_reasoning: false,
      // archive 布局包含 assistant(tool_calls) + role: 'tool'，关闭 strict 避免中转合并/改写工具消息。
      custom_prompt_post_processing: useArchive ? 'none' : 'strict',
      reverse_proxy: endpoint,
      proxy_password: key,
      custom_url: endpoint,
      custom_include_headers: customAuthorizationHeader(key),
      custom_exclude_body: '',
    };
    if (maxTokens !== undefined) {
      body.max_tokens = maxTokens;
    }
    if (config.custom_api.temperature !== undefined) {
      body.temperature = config.custom_api.temperature;
    }
    const bodyIncludeLines = [...includeLines];
    if (useTools) {
      // 经 custom_include_body 透传 OpenAI 标准 tools/tool_choice；
      // 首发开启工具调用时暂不叠加 response_format，避免部分网关因两者同时存在返回 400。
      const useGenericSchema = mode === 'archive-generic' || mode === 'tools-generic';
      const outputTool = buildWorkbenchJsonTool(
        useGenericSchema ? undefined : config.toolDocumentSchema,
      );
      const tools = useArchive
        ? [buildArchiveToolDefinition(), outputTool]
        : [outputTool];
      bodyIncludeLines.push(`tools: ${JSON.stringify(tools)}`);
      bodyIncludeLines.push(`tool_choice: ${JSON.stringify(WORKBENCH_TOOL_CHOICE)}`);
    } else if (responseFormat !== undefined) {
      // response_format 走顶层字段（ST 原生支持）。custom_include_body 只用于
      // 补充模型专用参数（如 thinking），不再重复注入 response_format，
      // 避免同一参数双写导致后端 merge 冲突。
      body.response_format = responseFormat;
    }
    if (bodyIncludeLines.length) {
      body.custom_include_body = bodyIncludeLines.join('\n');
    }
    return body;
  };

  // 挂起保护：中转 API 上游可能既不返回也不报错（连接僵死、上游排队、半开连接），
  // 没有超时会导致生成任务无限等待、并发池槽位被永久占用。
  // 超时后抛 transport 错误（附带无密钥诊断摘要，供手机端错误日志定位），由上层决定重试策略。
  // timeoutMs <= 0 表示不限制（对齐参考工作流助手的无限等待语义）。
  const timeoutMs = config.timeoutMs ?? CUSTOM_API_TIMEOUT_MS;
  const requestStartedAt = Date.now();
  const sseFinishGraceMs = config.sseFinishGraceMs ?? DEFAULT_SSE_FINISH_GRACE_MS;
  const streamIdleTimeoutMs = config.streamIdleTimeoutMs
    ?? (timeoutMs > 0 ? Math.min(DEFAULT_STREAM_IDLE_TIMEOUT_MS, Math.max(30_000, timeoutMs)) : 0);
  const visibilityTracker = trackPageHidden(globalObject);
  const timeoutController = new AbortController();
  let timedOut = false;
  const timeoutTimer = timeoutMs > 0
    ? setTimeout(() => {
      timedOut = true;
      timeoutController.abort(new Error(`Custom API request timed out after ${timeoutMs}ms`));
    }, timeoutMs)
    : null;
  const onExternalAbort = () => timeoutController.abort(config.signal?.reason);
  if (config.signal?.aborted) onExternalAbort();
  else config.signal?.addEventListener('abort', onExternalAbort, { once: true });

  const attemptTrace: string[] = [];
  const remainingTimeoutMs = () => (timeoutMs > 0 ? Math.max(0, timeoutMs - (Date.now() - requestStartedAt)) : 0);
  const resolveToolStallMs = (mode: DispatchMode, hasPlainFallback: boolean): number => {
    if (mode === 'plain' || !hasPlainFallback) return 0;
    if (config.toolStallTimeoutMs !== undefined) return Math.max(0, config.toolStallTimeoutMs);
    if (timeoutMs < 60_000) return 0;
    return Math.min(DEFAULT_TOOL_STALL_TIMEOUT_MS, Math.floor(timeoutMs * 0.45));
  };
  const createTransportError = (
    baseMessage: string,
    telemetry: AttemptTelemetry,
    options?: { status?: number; cause?: unknown },
  ) => new CustomApiRequestError(
    'transport',
    `${baseMessage} ${formatTransportDiagnostic(attemptTrace, telemetry, visibilityTracker.wasHidden())}`,
    options,
  );

  const executeAttempt = async (
    mode: DispatchMode,
    stallTimeoutMs: number,
  ): Promise<
    | { ok: true; response: Response; rawBody: string; telemetry: AttemptTelemetry }
    | { ok: false; stalled: true; telemetry: AttemptTelemetry }
  > => {
    const telemetry = createAttemptTelemetry(mode, useStream);
    const attemptController = new AbortController();
    let stalled = false;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    const clearStallTimer = () => {
      if (stallTimer !== null) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
    };
    const effectiveStallMs = stallTimeoutMs > 0 && timeoutMs > 0
      ? Math.min(stallTimeoutMs, Math.max(1, remainingTimeoutMs()))
      : stallTimeoutMs;
    if (effectiveStallMs > 0) {
      stallTimer = setTimeout(() => {
        if (telemetry.firstPayloadAt !== null || timedOut || config.signal?.aborted) return;
        stalled = true;
        telemetry.endedBy = 'tool_stall';
        attemptController.abort(new Error(`tool tier stalled after ${effectiveStallMs}ms`));
      }, effectiveStallMs);
    }
    const onParentAbort = () => attemptController.abort(timeoutController.signal.reason);
    if (timeoutController.signal.aborted) onParentAbort();
    else timeoutController.signal.addEventListener('abort', onParentAbort, { once: true });

    try {
      let res: Response;
      try {
        res = await raceWithAbort(
          fetchFunction('/api/backends/chat-completions/generate', {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify(buildRequestBody(mode)),
            signal: attemptController.signal,
          }),
          attemptController.signal,
        );
        telemetry.headersAt = Date.now();
        telemetry.status = res.status;
      } catch (cause) {
        if (config.signal?.aborted) throw cause;
        if (timedOut) throw createTransportError(`Custom API request timed out after ${timeoutMs}ms`, telemetry, { cause });
        if (stalled) return { ok: false, stalled: true, telemetry };
        throw createTransportError(`Custom API transport failed: ${errorMessage(cause)}`, telemetry, { cause });
      }

      let bodyText = '';
      try {
        bodyText = await readResponseText(res, {
          signal: attemptController.signal,
          telemetry,
          finishGraceMs: sseFinishGraceMs,
          idleTimeoutMs: streamIdleTimeoutMs,
          onFirstPayload: clearStallTimer,
        });
      } catch (cause) {
        if (config.signal?.aborted) throw cause;
        if (timedOut) {
          throw createTransportError(`Custom API request timed out after ${timeoutMs}ms`, telemetry, { status: res.status, cause });
        }
        if (stalled) return { ok: false, stalled: true, telemetry };
        if (telemetry.endedBy === 'idle_timeout') {
          throw createTransportError(
            `Custom API stream timed out after ${streamIdleTimeoutMs}ms without data`,
            telemetry,
            { status: res.status, cause },
          );
        }
        throw createTransportError(
          `Custom API response stream closed prematurely: ${errorMessage(cause)}`,
          telemetry,
          { status: res.status, cause },
        );
      }
      return { ok: true, response: res, rawBody: bodyText, telemetry };
    } finally {
      clearStallTimer();
      timeoutController.signal.removeEventListener('abort', onParentAbort);
    }
  };

  let response: Response;
  let rawBody = '';
  try {
    // 阶梯：工具档案（模块 Schema） → 工具档案（通用 Schema） → 仅工具（模块 Schema） → 仅工具（通用 Schema） → 纯 JSON。
    // 遇到 400/422 或 HTTP 200 空回/畸形工具调用时逐级下降并记住同会话档位；
    // 若非 plain 档位长时间零有效载荷挂起，则在本轮直接切到 plain，避免单个档位吃满全部超时。
    const hostCache = getHostToolModeCache(globalObject);
    const modelKey = `${endpoint}::${config.custom_api.model ?? ''}`;
    const archiveBlockedKey = `${modelKey}::no-archive`;
    const schemaKey = config.toolDocumentSchema
      ? `${modelKey}::${config.toolDocumentSchema.description ?? 'schema'}`
      : '';
    const plainOnly = hostCache.get(modelKey) === 'plain';
    const archiveBlocked = hostCache.get(archiveBlockedKey) === 'no-archive';
    const schemaFloor = schemaKey ? hostCache.get(schemaKey) : undefined;
    const genericOnlyForSchema = schemaFloor === 'archive-generic' || schemaFloor === 'tools-generic';

    const planned: DispatchMode[] = [];
    if (config.toolCallStructured === true && !plainOnly) {
      const canArchive = Boolean(config.archiveMessages?.length) && !archiveBlocked;
      if (canArchive) {
        if (!genericOnlyForSchema) planned.push('archive');
        if (config.toolDocumentSchema || genericOnlyForSchema) planned.push('archive-generic');
      }
      if (!genericOnlyForSchema) planned.push('tools');
      if (config.toolDocumentSchema || genericOnlyForSchema) planned.push('tools-generic');
    }
    planned.push('plain');
    const plainIndex = planned.indexOf('plain');
    let index = 0;
    const runWithStallFallback = async () => {
      const current = planned[index]!;
      const outcome = await executeAttempt(current, resolveToolStallMs(current, plainIndex > index));
      if (outcome.ok) return outcome;
      if (outcome.stalled && plainIndex > index) {
        const elapsedSec = formatSeconds(Date.now() - outcome.telemetry.startedAt);
        const stageNote = outcome.telemetry.status === null ? '无响应头' : `HTTP ${outcome.telemetry.status} 无有效首字`;
        attemptTrace.push(`${current}(卡顿 ${elapsedSec}, ${stageNote})`);
        console.warn(`[伊雍工作台] 当前接口在 ${current} 档位等待 ${elapsedSec} 仍${stageNote}，本轮已自动回退为标准 JSON`);
        index = plainIndex;
        const plainOutcome = await executeAttempt('plain', 0);
        if (plainOutcome.ok) return plainOutcome;
        throw createTransportError(`Custom API request timed out after ${timeoutMs}ms`, plainOutcome.telemetry);
      }
      throw createTransportError(`Custom API request timed out after ${timeoutMs}ms`, outcome.telemetry);
    };
    let attempt = await runWithStallFallback();
    while (index < planned.length - 1) {
      const httpRejected = !attempt.response.ok
        && (attempt.response.status === 400 || attempt.response.status === 422);
      const emptyToolResult = attempt.response.ok && planned[index] !== 'plain'
        ? inspectEmptyToolPayload(attempt.rawBody, attempt.response.headers?.get?.('content-type') ?? '')
        : null;
      if (!httpRejected && !emptyToolResult?.empty) break;
      const current = planned[index]!;
      const next = planned[index + 1]!;
      const label = current === 'archive'
        ? '工具档案布局'
        : current === 'archive-generic'
          ? '通用工具档案布局'
          : current === 'tools' && config.toolDocumentSchema
            ? '模块 ToolCall Schema'
            : 'ToolCall 参数';
      const nextLabel = next === 'plain'
        ? '标准 JSON'
        : next === 'archive-generic'
          ? '通用对象档案 ToolCall'
          : next === 'tools-generic'
            ? '通用对象 ToolCall'
            : '仅工具调用';
      const causeText = httpRejected
        ? `返回 HTTP ${attempt.response.status}，不支持${label}`
        : `在${label}下返回 HTTP ${attempt.response.status} 空响应（${emptyToolResult!.reason}）`;
      attemptTrace.push(`${current}(${httpRejected ? `HTTP ${attempt.response.status}` : emptyToolResult!.reason})`);
      console.warn(`[伊雍工作台] 当前接口${causeText}，已自动降级为 ${nextLabel}`);
      if ((current === 'archive' || current === 'archive-generic') && (next === 'tools' || next === 'tools-generic')) {
        hostCache.set(archiveBlockedKey, 'no-archive');
      }
      if (next === 'archive-generic' && schemaKey) {
        hostCache.set(schemaKey, 'archive-generic');
      } else if (next === 'tools-generic' && schemaKey) {
        hostCache.set(schemaKey, 'tools-generic');
      } else if (next === 'plain') {
        hostCache.set(modelKey, 'plain');
      }
      index += 1;
      attempt = await runWithStallFallback();
    }
    // 若 archive / archive-generic 因网关拒绝档案消息而失败，但降级到带模块 Schema 的 tools 成功，
    // 说明模块 Schema 本身可用，撤销临时写入的 archive-generic 标记，仅保留 no-archive 标记。
    if (planned[index] === 'tools' && schemaKey && hostCache.get(schemaKey) === 'archive-generic') {
      hostCache.delete(schemaKey);
    }
    response = attempt.response;
    rawBody = attempt.rawBody;
  } finally {
    if (timeoutTimer !== null) clearTimeout(timeoutTimer);
    config.signal?.removeEventListener('abort', onExternalAbort);
    visibilityTracker.dispose();
  }
  if (!response.ok) {
    throw new CustomApiRequestError(
      'provider_http',
      `Custom API request failed (HTTP ${response.status})${errorBodySuffix(rawBody)}`,
      {
        status: response.status,
        retryAfterMs: parseRetryAfterMs(response.headers.get('Retry-After')),
      },
    );
  }
  if (!rawBody.trim()) {
    throw new CustomApiRequestError(
      'empty_response',
      `API response is empty (HTTP ${response.status}, empty body)`,
      { status: response.status },
    );
  }

  const contentType = response.headers?.get?.('content-type') ?? '';
  const isSse = /text\/event-stream/iu.test(contentType) || /^\s*(?:data:|event:|:\s)/mu.test(rawBody);
  const payload = parseBackendResponse(rawBody);
  if (isSse && typeof payload === 'string') {
    throw new CustomApiRequestError(
      'empty_response',
      `API response is empty (HTTP ${response.status}, empty SSE stream)`,
      { status: response.status },
    );
  }
  const apiError = extractApiError(payload);
  if (apiError) {
    if (isAuthenticationFailure(apiError)) {
      throw customApiAuthenticationError(endpoint, config.custom_api.model ?? '');
    }
    // 中转占位错误（<none>/空消息/{}）：上游异常但无具体信息，
    // 视为瞬时故障走可重试路径，而不是直接判死任务。
    if (isRelayPlaceholderError(apiError)) {
      throw new CustomApiRequestError(
        'transport',
        `Custom API relay returned a placeholder error: ${apiError}`,
      );
    }
    throw new Error(`Custom API error: ${apiError}`);
  }
  const blockReason = extractContentBlockReason(payload);
  if (blockReason) {
    throw new CustomApiRequestError(
      'content_blocked',
      `模型触发内容安全拦截（${blockReason}）`,
      { status: response.status },
    );
  }
  return config.toolCallStructured === true
    ? normalizeToolCallFinishReasons(payload)
    : payload;
}

const TOOL_FINISH_REASON_RE = /^(?:tool_calls|function_call|tool_use)$/iu;

/**
 * 伪装工具投递结束后，将上游返回的 tool_calls / function_call / tool_use 结束原因归一为 stop，
 * 避免上游或诊断层将其误判为“等待工具回填/异常中断”。不触碰 length、content_filter 等异常原因。
 */
export function normalizeToolCallFinishReasons<T>(payload: T, depth = 0): T {
  if (payload === null || typeof payload !== 'object' || depth > 5) return payload;
  if (Array.isArray(payload)) {
    let changed = false;
    const mapped = payload.map(item => {
      const next = normalizeToolCallFinishReasons(item, depth + 1);
      if (next !== item) changed = true;
      return next;
    });
    return (changed ? mapped : payload) as T;
  }
  const record = payload as Record<string, unknown>;
  let nextRecord: Record<string, unknown> | null = null;
  const setField = (key: string, value: unknown) => {
    if (!nextRecord) nextRecord = { ...record };
    nextRecord[key] = value;
  };
  for (const key of ['finish_reason', 'finishReason', 'stop_reason'] as const) {
    const val = record[key];
    if (typeof val === 'string' && TOOL_FINISH_REASON_RE.test(val.trim())) {
      setField(key, 'stop');
    }
  }
  for (const nestedKey of ['choices', 'candidates', 'delta'] as const) {
    if (record[nestedKey] !== undefined) {
      const normalized = normalizeToolCallFinishReasons(record[nestedKey], depth + 1);
      if (normalized !== record[nestedKey]) setField(nestedKey, normalized);
    }
  }
  return (nextRecord ?? payload) as T;
}

export function resolveTavernHelperFunction<T extends (...args: never[]) => unknown>(
  globalObject: Record<string, unknown>,
  name: string,
): T | null {
  for (const candidate of tavernHelperCandidates(globalObject)) {
    const value = candidate[name];
    if (typeof value === 'function') {
      return value.bind(candidate) as T;
    }
  }
  return null;
}

function tavernHelperCandidates(
  globalObject: Record<string, unknown>,
): Record<string, unknown>[] {
  const candidates: Record<string, unknown>[] = [];
  const append = (value: unknown): void => {
    if (isRecord(value) && !candidates.includes(value)) candidates.push(value);
  };

  try {
    const parent = globalObject.parent as Record<string, unknown> | undefined;
    append(parent?.TavernHelper);
  } catch {
    // Cross-origin parents are intentionally ignored.
  }
  try {
    const top = globalObject.top as Record<string, unknown> | undefined;
    append(top?.TavernHelper);
  } catch {
    // Cross-origin top windows are intentionally ignored.
  }
  append(globalObject.TavernHelper);
  return candidates;
}

function hostGlobalCandidates(
  globalObject: Record<string, unknown>,
): Record<string, unknown>[] {
  const candidates: Record<string, unknown>[] = [];
  const append = (value: unknown): void => {
    if (isRecord(value) && !candidates.includes(value)) candidates.push(value);
  };

  append(globalObject);
  try {
    append(globalObject.parent);
  } catch {
    // Cross-origin parents are intentionally ignored.
  }
  try {
    append(globalObject.top);
  } catch {
    // Cross-origin top windows are intentionally ignored.
  }
  return candidates;
}

function isPreservedHostExtraKey(key: string): boolean {
  return key === 'reasoning' || key.startsWith('reasoning_') || key === 'display_text';
}

function isMissingPreservedValue(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

function readLiveMessageExtra(
  sillyTavern: Record<string, unknown>,
  messageId: number,
): Record<string, unknown> | undefined {
  if (!Number.isInteger(messageId) || messageId < 0) return undefined;
  if (typeof sillyTavern.getContext !== 'function') return undefined;
  try {
    const context = (sillyTavern.getContext as () => unknown).call(sillyTavern);
    if (!isRecord(context) || !Array.isArray(context.chat)) return undefined;
    const entry = context.chat[messageId];
    if (!isRecord(entry) || !isRecord(entry.extra)) return undefined;
    return entry.extra;
  } catch {
    return undefined;
  }
}

/**
 * 部分预设脚本仅将解析后的原生推理字段写入顶层 `chat[id].extra`，未同步到
 * `swipe_info[swipe_id].extra`。读取当前消息页时以顶层 `extra` 为基底合并，
 * 并在推理/display_text 键上优先采用顶层非空值，避免后续展开回写清空思维链。
 */
function mergeLiveMessageExtra(
  liveExtra: Record<string, unknown> | undefined,
  rawExtra: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!liveExtra) return rawExtra;
  const merged: Record<string, unknown> = { ...liveExtra, ...(rawExtra ?? {}) };
  for (const [key, value] of Object.entries(liveExtra)) {
    if (isPreservedHostExtraKey(key) && !isMissingPreservedValue(value)) {
      merged[key] = value;
    }
  }
  return merged;
}

/**
 * 写回 `extra` 时的竞态兜底：仅补回缺失的宿主推理与 `display_text` 字段，
 * 不做全量顶层合并，以免复活调用方主动解构删除的工作台键（如 `eyonButterflyRequest`）。
 */
function preserveLiveReasoningExtra(
  liveExtra: Record<string, unknown> | undefined,
  updateExtra: Record<string, unknown>,
): Record<string, unknown> {
  if (!liveExtra) return updateExtra;
  let patched: Record<string, unknown> | null = null;
  for (const [key, value] of Object.entries(liveExtra)) {
    if (!isPreservedHostExtraKey(key) || isMissingPreservedValue(value)) continue;
    if (!isMissingPreservedValue(updateExtra[key])) continue;
    if (!patched) patched = { ...updateExtra };
    patched[key] = value;
  }
  return patched ?? updateExtra;
}

function readCurrentChatId(sillyTavern: Record<string, unknown>): string {
  if (typeof sillyTavern.getCurrentChatId === 'function') {
    return String((sillyTavern.getCurrentChatId as () => unknown)() ?? '');
  }
  if (typeof sillyTavern.getContext === 'function') {
    const context = (sillyTavern.getContext as () => unknown)();
    if (isRecord(context)) {
      const chatId = context.chatId ?? context.chat_id;
      if (typeof chatId === 'string' || typeof chatId === 'number') {
        return String(chatId);
      }
    }
  }
  throw new Error('SillyTavern.getCurrentChatId is unavailable');
}

function requireRecord(value: unknown, name: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(`${name} is unavailable`);
  }
  return value;
}

function requireFunction<T extends (...args: never[]) => unknown>(
  value: unknown,
  name: string,
): T {
  if (typeof value !== 'function') {
    throw new Error(`${name} is unavailable`);
  }
  return value as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const SSE_DONE_LINE_RE = /(?:^|\r?\n)\s*data:\s*\[DONE\]\s*(?:\r?\n|$)/u;
const DEFAULT_SSE_FINISH_GRACE_MS = 3_000;
const DEFAULT_TOOL_STALL_TIMEOUT_MS = 150_000;
const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 120_000;

interface AttemptTelemetry {
  mode: string;
  stream: boolean;
  startedAt: number;
  headersAt: number | null;
  firstPayloadAt: number | null;
  lastChunkAt: number | null;
  status: number | null;
  isSse: boolean;
  chunks: number;
  bytes: number;
  sawDone: boolean;
  finishReasons: string[];
  endedBy: 'pending' | 'eof' | 'done' | 'finish_reason_idle' | 'idle_timeout' | 'tool_stall';
}

function createAttemptTelemetry(mode: string, stream: boolean): AttemptTelemetry {
  return {
    mode,
    stream,
    startedAt: Date.now(),
    headersAt: null,
    firstPayloadAt: null,
    lastChunkAt: null,
    status: null,
    isSse: false,
    chunks: 0,
    bytes: 0,
    sawDone: false,
    finishReasons: [],
    endedBy: 'pending',
  };
}

function formatSeconds(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

function formatBytes(bytes: number): string {
  return bytes >= 1024 ? `${(bytes / 1024).toFixed(1)}KB` : `${bytes}B`;
}

function formatTransportDiagnostic(
  attemptTrace: readonly string[],
  current: AttemptTelemetry,
  wasHidden: boolean,
): string {
  const now = Date.now();
  const chain = [...attemptTrace, current.mode].join('→');
  const statusText = current.status === null ? '无响应头' : `HTTP ${current.status}`;
  const ttfbText = current.headersAt === null ? '未收到响应头' : `响应头 ${formatSeconds(current.headersAt - current.startedAt)}`;
  const payloadText = current.firstPayloadAt === null
    ? '有效首字 未收到'
    : `有效首字 ${formatSeconds(current.firstPayloadAt - current.startedAt)}`;
  const chunkText = current.chunks > 0 && current.lastChunkAt !== null
    ? `分片 ${current.chunks}/${formatBytes(current.bytes)}，末包距今 ${formatSeconds(now - current.lastChunkAt)}`
    : '分片 0';
  const finishText = current.finishReasons.length ? current.finishReasons.join('|') : '无';
  const parts = [
    `mode=${chain}`,
    `stream=${current.stream ? 'on' : 'off'}`,
    statusText,
    ttfbText,
    payloadText,
    chunkText,
    `finish=${finishText}`,
    `[DONE]=${current.sawDone ? '是' : '否'}`,
    `曾切后台=${wasHidden ? '是' : '否'}`,
  ];
  return `[诊断 ${parts.join(' | ')}]`;
}

function trackPageHidden(globalObject: Record<string, unknown>): {
  wasHidden: () => boolean;
  dispose: () => void;
} {
  const rawDoc = globalObject.document;
  if (!isRecord(rawDoc)) return { wasHidden: () => false, dispose: () => undefined };
  let hidden = rawDoc.visibilityState === 'hidden';
  const add = typeof rawDoc.addEventListener === 'function'
    ? rawDoc.addEventListener as (type: string, listener: () => void) => void
    : null;
  const remove = typeof rawDoc.removeEventListener === 'function'
    ? rawDoc.removeEventListener as (type: string, listener: () => void) => void
    : null;
  const onVisibilityChange = () => {
    if (rawDoc.visibilityState === 'hidden') hidden = true;
  };
  try {
    add?.call(rawDoc, 'visibilitychange', onVisibilityChange);
  } catch {
    // 非标准宿主 document 不支持监听时静默退回初始状态。
  }
  return {
    wasHidden: () => hidden || rawDoc.visibilityState === 'hidden',
    dispose: () => {
      try {
        remove?.call(rawDoc, 'visibilitychange', onVisibilityChange);
      } catch {
        // 清理失败不影响主流程。
      }
    },
  };
}

async function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    void promise.catch(() => undefined);
    throw signal.reason ?? new Error('request aborted');
  }
  let onAbort: (() => void) | null = null;
  try {
    return await new Promise<T>((resolve, reject) => {
      onAbort = () => {
        void promise.catch(() => undefined);
        reject(signal.reason ?? new Error('request aborted'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      promise.then(resolve, reject);
    });
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}

async function cancelReaderBounded(reader: { cancel(reason?: unknown): Promise<unknown> }): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      reader.cancel().catch(() => undefined),
      new Promise<void>(resolve => {
        timer = setTimeout(resolve, 50);
      }),
    ]);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

function payloadHasActiveOutput(value: unknown, depth = 0): boolean {
  if (value === null || value === undefined || depth > 6) return false;
  if (payloadHasTextOrToolArgs(value, depth)) return true;
  if (Array.isArray(value)) return value.some(item => payloadHasActiveOutput(item, depth + 1));
  if (typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  for (const key of ['reasoning', 'reasoning_content', 'thinking'] as const) {
    const val = record[key];
    if (typeof val === 'string' && val.trim().length > 0) return true;
  }
  for (const nestedKey of ['choices', 'message', 'delta', 'candidates', 'content', 'parts'] as const) {
    if (record[nestedKey] !== undefined && typeof record[nestedKey] === 'object'
      && payloadHasActiveOutput(record[nestedKey], depth + 1)) {
      return true;
    }
  }
  return false;
}

interface ReadResponseOptions {
  signal: AbortSignal;
  telemetry: AttemptTelemetry;
  finishGraceMs: number;
  idleTimeoutMs: number;
  onFirstPayload: () => void;
}

async function readResponseText(response: Response, options: ReadResponseOptions): Promise<string> {
  const { signal, telemetry, finishGraceMs, idleTimeoutMs, onFirstPayload } = options;
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await raceWithAbort(response.text(), signal);
    if (text) {
      const now = Date.now();
      telemetry.chunks = 1;
      telemetry.bytes = text.length;
      telemetry.lastChunkAt = now;
      if (telemetry.firstPayloadAt === null) {
        telemetry.firstPayloadAt = now;
        onFirstPayload();
      }
    }
    telemetry.endedBy = 'eof';
    return text;
  }
  const contentType = response.headers?.get?.('content-type') ?? '';
  let isSse = /text\/event-stream/iu.test(contentType);
  telemetry.isSse = isSse;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  let tail = '';
  let lineBuffer = '';
  let finishGraceTimer: ReturnType<typeof setTimeout> | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let interrupt: ((outcome: { kind: 'finish_grace' } | { kind: 'error'; error: unknown }) => void) | null = null;

  const clearFinishGrace = () => {
    if (finishGraceTimer !== null) {
      clearTimeout(finishGraceTimer);
      finishGraceTimer = null;
    }
  };
  const clearIdleTimer = () => {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };
  const armFinishGrace = () => {
    if (finishGraceMs <= 0) return;
    clearFinishGrace();
    finishGraceTimer = setTimeout(() => {
      telemetry.endedBy = 'finish_reason_idle';
      interrupt?.({ kind: 'finish_grace' });
    }, finishGraceMs);
  };
  const armIdleTimer = () => {
    if (!isSse || idleTimeoutMs <= 0 || telemetry.firstPayloadAt === null || telemetry.finishReasons.length > 0) {
      clearIdleTimer();
      return;
    }
    clearIdleTimer();
    idleTimer = setTimeout(() => {
      telemetry.endedBy = 'idle_timeout';
      interrupt?.({ kind: 'error', error: new Error(`SSE stream idle for ${idleTimeoutMs}ms`) });
    }, idleTimeoutMs);
  };
  const inspectSseLine = (rawLine: string): boolean => {
    const trimmed = rawLine.trim();
    if (!trimmed.startsWith('data:')) return false;
    const payloadText = trimmed.slice(5).trim();
    if (!payloadText) return false;
    if (payloadText === '[DONE]') {
      telemetry.sawDone = true;
      return false;
    }
    try {
      const parsed = JSON.parse(payloadText) as unknown;
      const reasons = collectPayloadFinishReasons(parsed);
      for (const reason of reasons) {
        if (!telemetry.finishReasons.includes(reason)) telemetry.finishReasons.push(reason);
      }
      if (telemetry.firstPayloadAt === null && payloadHasActiveOutput(parsed)) {
        telemetry.firstPayloadAt = Date.now();
        onFirstPayload();
      }
      return true;
    } catch {
      return false;
    }
  };

  try {
    for (;;) {
      const step = await new Promise<
        | { kind: 'chunk'; value: Uint8Array<ArrayBufferLike> | undefined; done: boolean }
        | { kind: 'finish_grace' }
        | { kind: 'error'; error: unknown }
      >(resolve => {
        if (signal.aborted) {
          resolve({ kind: 'error', error: signal.reason ?? new Error('request aborted') });
          return;
        }
        if (telemetry.endedBy === 'finish_reason_idle') {
          resolve({ kind: 'finish_grace' });
          return;
        }
        if (telemetry.endedBy === 'idle_timeout') {
          resolve({ kind: 'error', error: new Error(`SSE stream idle for ${idleTimeoutMs}ms`) });
          return;
        }
        let settled = false;
        const finish = (result:
          | { kind: 'chunk'; value: Uint8Array<ArrayBufferLike> | undefined; done: boolean }
          | { kind: 'finish_grace' }
          | { kind: 'error'; error: unknown }) => {
          if (settled) return;
          settled = true;
          interrupt = null;
          signal.removeEventListener('abort', onAbort);
          resolve(result);
        };
        const onAbort = () => finish({ kind: 'error', error: signal.reason ?? new Error('request aborted') });
        interrupt = finish;
        signal.addEventListener('abort', onAbort, { once: true });
        reader.read().then(
          ({ value, done }) => finish({ kind: 'chunk', value, done }),
          error => finish({ kind: 'error', error }),
        );
      });
      if (step.kind === 'finish_grace') {
        await cancelReaderBounded(reader);
        break;
      }
      if (step.kind === 'error') {
        await cancelReaderBounded(reader);
        throw step.error;
      }
      if (step.done) {
        telemetry.endedBy = 'eof';
        break;
      }
      if (step.value) {
        const now = Date.now();
        telemetry.chunks += 1;
        telemetry.bytes += step.value.byteLength;
        telemetry.lastChunkAt = now;
        const text = decoder.decode(step.value, { stream: true });
        chunks.push(text);
        if (!isSse && chunks.length <= 3 && /^\s*(?:data:|event:|:\s)/mu.test(text)) {
          isSse = true;
          telemetry.isSse = true;
        }
        if (isSse) {
          const probe = `${tail}${text}`;
          if (SSE_DONE_LINE_RE.test(probe)) {
            telemetry.sawDone = true;
            telemetry.endedBy = 'done';
            await cancelReaderBounded(reader);
            break;
          }
          tail = probe.slice(-64);
          const combined = `${lineBuffer}${text}`;
          const lines = combined.split(/\r?\n/u);
          lineBuffer = lines.pop() ?? '';
          let sawJsonData = false;
          for (const line of lines) {
            if (inspectSseLine(line)) sawJsonData = true;
          }
          // 收到结束标记后仅留短暂宽限承接紧随其后的 usage 尾包；保活注释（: ping）不重置宽限。
          if (telemetry.finishReasons.length > 0 && (finishGraceTimer === null || sawJsonData)) {
            armFinishGrace();
          }
          armIdleTimer();
        } else if (step.value.byteLength > 0 && telemetry.firstPayloadAt === null) {
          telemetry.firstPayloadAt = now;
          onFirstPayload();
        }
      }
    }
    const flushed = decoder.decode();
    chunks.push(flushed);
    if (isSse && `${lineBuffer}${flushed}`.trim()) {
      inspectSseLine(`${lineBuffer}${flushed}`);
    }
    return chunks.join('');
  } finally {
    clearFinishGrace();
    clearIdleTimer();
    interrupt = null;
  }
}

const TOOL_ONLY_AUDIT_KEYS = new Set(['audit', '_audit', 'reasoning', 'think', 'notes']);
const TOOL_ONLY_WRAPPER_KEYS = new Set(['document', 'json_payload', 'payload_json', 'payload', 'data', 'result', 'output', 'response']);

function hasMeaningfulToolArgs(args: unknown, depth = 0): boolean {
  if (depth > 4) return false;
  let obj: Record<string, unknown> | null = null;
  if (typeof args === 'string') {
    const trimmed = args.trim();
    if (!trimmed) return false;
    const stripped = trimmed.replace(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/iu, '$1').trim();
    if (!stripped) return false;
    try {
      const parsed = JSON.parse(stripped) as unknown;
      if (isRecord(parsed)) obj = parsed;
      else return stripped.length > 0;
    } catch {
      // 半截 JSON 交给上层或 finish_reason 判断；此处只认非空非孤括号。
      return stripped !== '{' && stripped !== '{}';
    }
  } else if (Array.isArray(args)) {
    return args.length > 0;
  } else if (isRecord(args)) {
    obj = args;
  } else {
    return false;
  }
  const businessKeys = Object.keys(obj).filter(key => !TOOL_ONLY_AUDIT_KEYS.has(key.toLowerCase()));
  if (!businessKeys.length) return false;
  if (businessKeys.every(key => TOOL_ONLY_WRAPPER_KEYS.has(key.toLowerCase()))) {
    return businessKeys.some(key => hasMeaningfulToolArgs(obj![key], depth + 1));
  }
  return true;
}

export function inspectEmptyToolPayload(
  rawBody: string,
  contentType: string,
): { empty: boolean; reason: string } {
  if (!rawBody.trim()) return { empty: true, reason: 'empty body' };
  const isSse = /text\/event-stream/iu.test(contentType) || /^\s*(?:data:|event:|:\s)/mu.test(rawBody);
  const parsed = parseBackendResponse(rawBody);
  if (isSse && typeof parsed === 'string') {
    return { empty: true, reason: 'empty SSE stream' };
  }
  if (extractApiError(parsed) || extractContentBlockReason(parsed)) {
    return { empty: false, reason: '' };
  }
  const reasons = collectPayloadFinishReasons(parsed);
  if (reasons.some(reason => /^malformed_function_call$/iu.test(reason))) {
    return { empty: true, reason: `finish_reason=${reasons.join('|')}` };
  }
  if (payloadHasTextOrToolArgs(parsed)) {
    return { empty: false, reason: '' };
  }
  return {
    empty: true,
    reason: reasons.length ? `finish_reason=${reasons.join('|')}` : 'no content or tool_calls',
  };
}

function payloadHasTextOrToolArgs(value: unknown, depth = 0): boolean {
  if (value === null || value === undefined || depth > 6) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.some(item => payloadHasTextOrToolArgs(item, depth + 1));
  if (typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  for (const key of ['content', 'text', 'partial_json'] as const) {
    const val = record[key];
    if (typeof val === 'string' && val.trim().length > 0) return true;
  }
  if (Array.isArray(record.tool_calls)) {
    for (const call of record.tool_calls) {
      if (!isRecord(call) || !isRecord(call.function)) continue;
      if (hasMeaningfulToolArgs(call.function.arguments)) return true;
    }
  }
  if (isRecord(record.function_call) && hasMeaningfulToolArgs(record.function_call.arguments)) {
    return true;
  }
  if (record.type === 'tool_use' && hasMeaningfulToolArgs(record.input)) {
    return true;
  }
  if (isRecord(record.functionCall) && hasMeaningfulToolArgs(record.functionCall.args)) {
    return true;
  }
  for (const nestedKey of ['choices', 'message', 'delta', 'candidates', 'parts'] as const) {
    if (record[nestedKey] !== undefined && payloadHasTextOrToolArgs(record[nestedKey], depth + 1)) {
      return true;
    }
  }
  return false;
}

function collectPayloadFinishReasons(value: unknown, depth = 0): string[] {
  if (value === null || typeof value !== 'object' || depth > 4) return [];
  if (Array.isArray(value)) {
    return [...new Set(value.flatMap(item => collectPayloadFinishReasons(item, depth + 1)))];
  }
  const record = value as Record<string, unknown>;
  const own: string[] = [];
  for (const key of ['finish_reason', 'finishReason', 'stop_reason'] as const) {
    const val = record[key];
    if (typeof val === 'string' && val.trim()) own.push(val.trim());
  }
  return [
    ...new Set([
      ...own,
      ...collectPayloadFinishReasons(record.choices, depth + 1),
      ...collectPayloadFinishReasons(record.candidates, depth + 1),
      ...collectPayloadFinishReasons(record.delta, depth + 1),
    ]),
  ];
}

function parseBackendResponse(rawBody: string): unknown {
  try {
    return JSON.parse(rawBody) as unknown;
  } catch {
    const events = rawBody
      .split(/\r?\n/u)
      .map(line => line.trim())
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).trim())
      .filter(line => line && line !== '[DONE]')
      .flatMap(line => {
        try {
          return [JSON.parse(line) as unknown];
        } catch {
          return [];
        }
      });
    return events.length ? events : rawBody;
  }
}

function extractApiError(payload: unknown): string {
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const nested = extractApiError(item);
      if (nested) return nested;
    }
    return '';
  }
  if (!isRecord(payload) || payload.error === undefined) return '';
  if (typeof payload.error === 'string') return payload.error.slice(0, 800);
  if (isRecord(payload.error)) {
    const message = payload.error.message;
    if (typeof message === 'string') return message.slice(0, 800);
  }
  return JSON.stringify(payload.error).slice(0, 800);
}

const BLOCK_FINISH_REASONS = /^(?:SAFETY|PROHIBITED_CONTENT|BLOCKLIST|RECITATION|SPII|IMAGE_SAFETY)$/iu;

function extractContentBlockReason(payload: unknown): string {
  if (typeof payload === 'string') {
    const compact = payload.replace(/\s+/gu, ' ').trim();
    return /^blockReason(?:\s*[:=：]|\b)/iu.test(compact) ? compact.slice(0, 300) : '';
  }
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const nested = extractContentBlockReason(item);
      if (nested) return nested;
    }
    return '';
  }
  if (!isRecord(payload)) return '';
  if (typeof payload.blockReason === 'string' && payload.blockReason.trim()) {
    return `blockReason=${payload.blockReason.trim().slice(0, 160)}`;
  }
  if (isRecord(payload.promptFeedback) && typeof payload.promptFeedback.blockReason === 'string' && payload.promptFeedback.blockReason.trim()) {
    const detail = typeof payload.promptFeedback.blockReasonMessage === 'string' && payload.promptFeedback.blockReasonMessage.trim()
      ? `: ${payload.promptFeedback.blockReasonMessage.trim().slice(0, 160)}`
      : '';
    return `blockReason=${payload.promptFeedback.blockReason.trim()}${detail}`;
  }
  if (Array.isArray(payload.candidates)) {
    for (const candidate of payload.candidates) {
      if (!isRecord(candidate)) continue;
      const reason = typeof candidate.finishReason === 'string' ? candidate.finishReason.trim() : '';
      if (reason && BLOCK_FINISH_REASONS.test(reason)) {
        return `finishReason=${reason}`;
      }
    }
  }
  if (Array.isArray(payload.choices)) {
    for (const choice of payload.choices) {
      if (!isRecord(choice)) continue;
      const reason = typeof choice.finish_reason === 'string' ? choice.finish_reason.trim() : '';
      if (/^content_filter$/iu.test(reason) && !choiceHasText(choice)) {
        return `finish_reason=${reason}`;
      }
    }
  }
  return '';
}

function choiceHasText(choice: Record<string, unknown>): boolean {
  if (typeof choice.text === 'string' && choice.text.trim()) return true;
  if (isRecord(choice.message)) {
    if (typeof choice.message.content === 'string' && choice.message.content.trim()) return true;
    if (Array.isArray(choice.message.tool_calls) && choice.message.tool_calls.some(call =>
      isRecord(call) && isRecord(call.function) && typeof call.function.arguments === 'string' && call.function.arguments.trim())) {
      return true;
    }
    if (isRecord(choice.message.function_call)
      && typeof choice.message.function_call.arguments === 'string'
      && choice.message.function_call.arguments.trim()) {
      return true;
    }
  }
  if (isRecord(choice.delta)) {
    if (typeof choice.delta.content === 'string' && choice.delta.content.trim()) return true;
    if (Array.isArray(choice.delta.tool_calls) && choice.delta.tool_calls.some(call =>
      isRecord(call) && isRecord(call.function) && typeof call.function.arguments === 'string' && call.function.arguments.length > 0)) {
      return true;
    }
  }
  return false;
}

/**
 * 中转站占位错误：上游异常但无具体信息（<none>/空消息/{} 等）。
 * 这些不是参数或鉴权错误，属于瞬时故障，应走可重试路径而非直接判死任务。
 */
function isRelayPlaceholderError(message: string): boolean {
  const normalized = message
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .toLocaleLowerCase();
  return normalized === ''
    || normalized === '<none>'
    || normalized === 'none'
    || normalized === '{}'
    || normalized === 'null';
}

function errorBodySuffix(rawBody: string): string {
  const compact = rawBody.replace(/\s+/gu, ' ').trim().slice(0, 800);
  return compact ? `: ${compact}` : '';
}

function parseRetryAfterMs(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(Math.round(seconds * 1_000), 4_000);
  }
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  return Math.min(Math.max(0, timestamp - Date.now()), 4_000);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
