import { isWorkbenchGuidanceError } from '../core/workbenchGuidance.ts';
import { isTaskCancellationError } from './tavernGeneration.ts';
import { resolveHostGlobal } from './tavernRuntimeAdapter.ts';

export interface WorkbenchGenerationLifecycle {
  beforeGeneration(type?: string): Promise<boolean>;
  onUserMessageSent?(messageId: number): Promise<boolean>;
  onAssistantRendered(messageId: number): Promise<void>;
  onGenerationFinished?(stopped: boolean): Promise<void>;
  onChatChanged(): Promise<void>;
}

export interface TavernEventBridge {
  on(event: string, listener: (...args: unknown[]) => unknown): void;
  first?(event: string, listener: (...args: unknown[]) => unknown): void;
  off?(event: string, listener: (...args: unknown[]) => unknown): void;
}

export interface BiographyLifecycleEvents {
  generationAfterCommands: string;
  characterMessageRendered: string;
  chatChanged: string;
  /** 旧宿主缺失时仍保留 generationAfterCommands 兜底。 */
  messageSent?: string;
  generationEnded?: string;
  generationStopped?: string;
}

export interface LifecycleRegistration {
  dispose(): void;
}

export function registerBiographyLifecycle(
  lifecycle: WorkbenchGenerationLifecycle,
  events: TavernEventBridge,
  eventNames: BiographyLifecycleEvents,
  globalObject: Record<string, unknown> = globalThis as Record<string, unknown>,
): LifecycleRegistration {
  const previous = globalObject.eyon_history_generateInterceptor;
  let preparationSequence = 0;
  const prepare = async (type?: string): Promise<void> => {
    await lifecycle.beforeGeneration(type);
  };
  const failClosed = async (
    error: unknown,
    sequence: number,
    abort?: (immediately: boolean) => void,
  ): Promise<void> => {
    // 旧钩子晚失败不能停止新的生成或清空新准备。取消不是整台工作台故障。
    if (sequence !== preparationSequence || isTaskCancellationError(error)) {
      abort?.(true);
      if (sequence === preparationSequence) stopHostGeneration(globalObject);
      throw error;
    }
    // β1.1：引导类问题（玩家话说得不全／该去工作台做）不再停生成。
    // 真机病历：聊天里只输入「墟境探索」→ 工作台草稿为空 → getInput 抛错 →
    // 这里 stopGeneration() 把整楼掐掉，玩家只看到自己那条消息。
    // 现在这类问题放行正文，由角色卡把玩家引到工作台；只有真故障才 fail-closed。
    if (isWorkbenchGuidanceError(error)) {
      console.warn(
        '[Eyon History Workbench] guidance required; generation continues',
        error,
      );
      return;
    }
    abort?.(true);
    stopHostGeneration(globalObject);
    await lifecycle.onChatChanged();
    console.error(
      '[Eyon History Workbench] pre-generation preparation failed; generation stopped',
      error,
    );
    throw error;
  };
  const interceptor = async (
    _chat: unknown,
    _contextSize: number,
    abort: (immediately: boolean) => void,
    type?: string,
  ): Promise<void> => {
    const sequence = ++preparationSequence;
    try {
      await prepare(type);
    } catch (error) {
      await failClosed(error, sequence, abort);
    }
  };
  globalObject.eyon_history_generateInterceptor = interceptor;

  const onBeforeGeneration = async (...args: unknown[]): Promise<void> => {
    const type = typeof args[0] === 'string' ? args[0] : undefined;
    const dryRun = args[2] === true;
    if (dryRun) return;
    const sequence = ++preparationSequence;
    try {
      await prepare(type);
    } catch (error) {
      await failClosed(error, sequence);
    }
  };

  const onRendered = (...args: unknown[]) => {
    const messageId = Number(args[0]);
    if (!Number.isInteger(messageId) || messageId < 0) return;
    void lifecycle.onAssistantRendered(messageId).catch(error => {
      console.error(
        '[Eyon History Workbench] biography commit rejected',
        error,
      );
    });
  };
  const onMessageSent = (...args: unknown[]) => {
    const messageId = Number(args[0]);
    if (!Number.isInteger(messageId) || messageId < 0) return;
    void lifecycle.onUserMessageSent?.(messageId).catch(error => {
      // 不在 MESSAGE_SENT 回调里直接停止宿主；generationAfterCommands 会等待
      // 同一份拒绝 Promise，并走既有 fail-closed 通道。
      console.error(
        '[Eyon History Workbench] return preparation after message sent failed',
        error,
      );
    });
  };
  const onGenerationEnded = () => {
    void lifecycle.onGenerationFinished?.(false).catch(error => {
      console.error(
        '[Eyon History Workbench] post-generation settle failed',
        error,
      );
    });
  };
  const onGenerationStopped = () => {
    void lifecycle.onGenerationFinished?.(true).catch(error => {
      console.error(
        '[Eyon History Workbench] post-generation stop cleanup failed',
        error,
      );
    });
  };
  const onChatChanged = () => {
    preparationSequence += 1;
    void lifecycle.onChatChanged().catch(error => {
      console.error(
        '[Eyon History Workbench] failed to clear pending biography request',
        error,
      );
    });
  };
  if (events.first) {
    events.first(eventNames.generationAfterCommands, onBeforeGeneration);
  } else {
    events.on(eventNames.generationAfterCommands, onBeforeGeneration);
  }
  events.on(eventNames.characterMessageRendered, onRendered);
  events.on(eventNames.chatChanged, onChatChanged);
  if (eventNames.messageSent && lifecycle.onUserMessageSent) {
    events.on(eventNames.messageSent, onMessageSent);
  }
  if (eventNames.generationEnded && lifecycle.onGenerationFinished) {
    events.on(eventNames.generationEnded, onGenerationEnded);
  }
  if (eventNames.generationStopped && lifecycle.onGenerationFinished) {
    events.on(eventNames.generationStopped, onGenerationStopped);
  }

  return {
    dispose() {
      preparationSequence += 1;
      events.off?.(eventNames.generationAfterCommands, onBeforeGeneration);
      events.off?.(eventNames.characterMessageRendered, onRendered);
      events.off?.(eventNames.chatChanged, onChatChanged);
      if (eventNames.messageSent && lifecycle.onUserMessageSent) {
        events.off?.(eventNames.messageSent, onMessageSent);
      }
      if (eventNames.generationEnded && lifecycle.onGenerationFinished) {
        events.off?.(eventNames.generationEnded, onGenerationEnded);
      }
      if (eventNames.generationStopped && lifecycle.onGenerationFinished) {
        events.off?.(eventNames.generationStopped, onGenerationStopped);
      }
      void lifecycle.onChatChanged();
      if (previous === undefined) {
        delete globalObject.eyon_history_generateInterceptor;
      } else {
        globalObject.eyon_history_generateInterceptor = previous;
      }
    },
  };
}

export const registerWorkbenchLifecycle = registerBiographyLifecycle;

function stopHostGeneration(globalObject: Record<string, unknown>): void {
  const sillyTavern = asRecord(resolveHostGlobal(globalObject, 'SillyTavern'));
  const getContext = typeof sillyTavern?.getContext === 'function'
    ? sillyTavern.getContext as () => unknown
    : null;
  const context = asRecord(getContext?.());
  if (typeof context?.stopGeneration === 'function') {
    (context.stopGeneration as () => boolean)();
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}
