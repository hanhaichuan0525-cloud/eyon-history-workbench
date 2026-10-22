import type { RuinRuntimeSnapshot } from '../adapters/host.ts';
import type { TavernRuntime } from '../runtime/contracts.ts';
import type { TavernDataBindings } from '../runtime/tavernHost.ts';
import { readAlchemySignals } from './payment.ts';

type ProjectionRuntime = Pick<TavernRuntime, 'getLastMessageId' | 'getChatMessages'>
  & Partial<Pick<TavernRuntime, 'getMessageSwipeId' | 'getCurrentChatId'>>;
type ProjectionBindings = Pick<TavernDataBindings, 'getCurrentVariables' | 'getMessageVariables'>;
export interface AlchemyProjection { signals: string[]; runId: string; inHistory: boolean }

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

/** Missing on a freshly-created player floor is distinct from an authoritative empty list. */
function hasSignals(variables: Record<string, unknown>): boolean {
  if (variables.stat_data === undefined) return false;
  const stat = record(variables.stat_data);
  if (!stat) throw new Error('当前楼层的 stat_data 损坏，未读取旧信号');
  if (stat.事件 === undefined) return false;
  const event = record(stat.事件);
  if (!event) throw new Error('当前楼层的事件容器损坏，未读取旧信号');
  if (event.信号 === undefined) return false;
  if (!Array.isArray(event.信号) || event.信号.some(value => typeof value !== 'string')) {
    throw new Error('当前楼层的事件信号损坏，未读取旧信号');
  }
  return true;
}

/** Read one coherent branch snapshot; never copy MVU data or change the player's wallet. */
export function resolveAlchemyProjection(
  runtime: ProjectionRuntime,
  bindings: ProjectionBindings,
  ruinRuntime: Pick<RuinRuntimeSnapshot, 'runId' | 'flowState'>,
  generationType?: string,
): AlchemyProjection {
  const latest = runtime.getLastMessageId();
  const chat = runtime.getCurrentChatId?.();
  const visible = runtime.getChatMessages(`0-${latest}`, { include_swipes: false })
    .filter(message => !message.is_hidden && message.role !== 'system');
  let index = visible.length - 1;
  const reroll = generationType === 'regenerate' || generationType === 'swipe';
  if (reroll && visible[index]?.role === 'assistant') index -= 1;
  const read = (at: number) => {
    const message = visible[at];
    if (!message) throw new Error('没有可核对的前置楼层');
    const swipe = runtime.getMessageSwipeId?.(message.message_id);
    const variables = bindings.getMessageVariables
      ? bindings.getMessageVariables(message.message_id)
      : message.message_id === latest ? bindings.getCurrentVariables() : undefined;
    if (!record(variables)) throw new Error('无法读取所选楼层的 MVU 变量');
    if (runtime.getMessageSwipeId?.(message.message_id) !== swipe) throw new Error('读取时分页已变化');
    return { message, swipe, variables: variables! };
  };
  let selected = read(index);
  if (!hasSignals(selected.variables) && selected.message.role === 'user') selected = read(--index);
  if (!hasSignals(selected.variables)) throw new Error('所选楼层尚无完整事件信号');
  const signals = readAlchemySignals(selected.variables);
  const stat = record(selected.variables.stat_data)!;
  const root = stat.墟境系统 === undefined ? null : record(stat.墟境系统);
  if (stat.墟境系统 !== undefined && !root) throw new Error('所选楼层的墟境状态损坏');
  const state = root?.运行状态 === undefined ? null : record(root.运行状态);
  if (root?.运行状态 !== undefined && !state) throw new Error('所选楼层的墟境运行状态损坏');
  const allowCurrentRuntime = !reroll && selected.message.message_id === latest;
  const runId = state?.墟境轮次 === undefined
    ? allowCurrentRuntime ? ruinRuntime.runId : ''
    : state.墟境轮次;
  const flow = state?.墟境流程状态 === undefined
    ? allowCurrentRuntime ? ruinRuntime.flowState : 'idle'
    : state.墟境流程状态;
  if (typeof runId !== 'string' || typeof flow !== 'string'
    || !['idle', 'exploring', 'anchored', 'returning'].includes(flow)) throw new Error('所选楼层的墟境运行状态不完整');
  if (latest !== runtime.getLastMessageId() || chat !== runtime.getCurrentChatId?.()
    || selected.swipe !== runtime.getMessageSwipeId?.(selected.message.message_id)) throw new Error('读取时聊天、楼层或分页已变化');
  return { signals, runId, inHistory: flow !== 'idle' };
}
