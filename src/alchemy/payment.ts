import { namespaceKey, type WorkbenchNamespace } from '../core/namespace.ts';
import type { RuntimeChatMessage, TavernRuntime } from '../runtime/contracts.ts';
import type { TavernDataBindings } from '../runtime/tavernHost.ts';
import type { AlchemyArtifact, AlchemyPrices } from './contracts.ts';

export const DEFAULT_ALCHEMY_PRICES: AlchemyPrices = { event: 300, monster: [200, 500, 1200, 2500, 5000, 10000] };
export function validateAlchemyPrices(value: AlchemyPrices): AlchemyPrices {
  if (!value || !Array.isArray(value.monster) || value.monster.length !== 6
    || [value.event, ...value.monster].some(n => !Number.isSafeInteger(n) || n < 1 || n > 1_000_000)) throw new Error('价格必须为 1 至 1000000 的整数，怪物需要六个层级价格');
  return structuredClone(value);
}
function object(value: unknown): Record<string, unknown> | null { return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null; }
export function alchemyStat(variables: Record<string, unknown>) { return object(variables.stat_data); }
export function readAlchemyBalance(variables: Record<string, unknown>): number | null {
  const balance = alchemyStat(variables)?.命运点数;
  return typeof balance === 'number' && Number.isSafeInteger(balance) && balance >= 0 ? balance : null;
}
export function readAlchemySignals(variables: Record<string, unknown>): string[] {
  const stat = alchemyStat(variables);
  if (!stat) throw new Error('当前楼层缺少 MVU stat_data');
  if (stat.事件 === undefined) return [];
  const event = object(stat.事件);
  if (!event) throw new Error('事件变量格式不正确，未重置原数据');
  if (event.信号 === undefined) return [];
  if (!Array.isArray(event.信号) || event.信号.some(v => typeof v !== 'string')) throw new Error('事件信号必须是字符串列表，未覆盖原数据');
  return [...event.信号] as string[];
}
export function alchemyPaidSignal(artifact: Pick<AlchemyArtifact, 'id' | 'price'>) { return `eyon.alchemy-payment.${artifact.id}.${artifact.price}`; }
function messageIdentity(runtime: TavernRuntime, message: RuntimeChatMessage): string {
  return JSON.stringify([message.message_id, message.swipe_id ?? runtime.getMessageSwipeId?.(message.message_id), message.role, message.is_hidden ?? false, message.message]);
}

/** FP is read-only here. Only ordinary正文/MVU may settle a quote.
 * append remains for an explicit progress-only abandonment, never a debit. */
export class AlchemyPayment {
  private queue = Promise.resolve();
  private revision = 0;
  private readonly runtime: TavernRuntime;
  private readonly bindings: TavernDataBindings;
  private readonly namespace: () => WorkbenchNamespace;
  constructor(runtime: TavernRuntime, bindings: TavernDataBindings, namespace: () => WorkbenchNamespace) {
    this.runtime = runtime; this.bindings = bindings; this.namespace = namespace;
  }
  invalidate() { this.revision += 1; }
  balance() { return readAlchemyBalance(this.bindings.getCurrentVariables()); }
  signals(messageId?: number) { return readAlchemySignals(messageId === undefined ? this.bindings.getCurrentVariables() : this.bindings.getMessageVariables?.(messageId) ?? {}); }
  isPaid(artifact: AlchemyArtifact) { return this.signals().includes(alchemyPaidSignal(artifact)); }
  /** Bind the player's confirmation before an asynchronous model/storage/lock
   * wait. A later floor is not permission to charge that different branch. */
  authorizeCurrentFloor(): () => void {
    if (this.runtime.isGenerating?.() === true) throw new Error('请等待正文生成结束后再启用卷宗');
    const key = namespaceKey(this.namespace()), revision = this.revision;
    const floor = this.runtime.getLastMessageId();
    const message = this.runtime.getChatMessages(floor, { include_swipes: false })[0];
    if (!message || message.message_id !== floor || message.is_hidden || message.role === 'system') throw new Error('没有可确认启用的当前聊天楼层');
    const identity = messageIdentity(this.runtime, message);
    return () => {
      const current = this.runtime.getChatMessages(floor, { include_swipes: false })[0];
      if (revision !== this.revision || namespaceKey(this.namespace()) !== key || this.runtime.getLastMessageId() !== floor
        || !current || messageIdentity(this.runtime, current) !== identity) {
        throw new Error('确认时的楼层或分页已变化，未启用卷宗，也未扣款；请核对当前分支');
      }
    };
  }
  async pay(_artifact: AlchemyArtifact, _expectedPrice: number, _authorize?: () => void): Promise<number> {
    throw new Error('工作台不再直接扣取FP，请启用卷宗或进入历史，由首次生效正文结算');
  }
  async append(namespace: WorkbenchNamespace, signal: string): Promise<number> { return this.mutate(namespace, signal); }
  private async mutate(namespace: WorkbenchNamespace, signal: string): Promise<number> {
    const revision = this.revision;
    const key = namespaceKey(namespace);
    const assertCurrent = () => {
      if (revision !== this.revision || namespaceKey(this.namespace()) !== key) throw new Error('聊天或楼层已变化，本次操作未继续');
      if (this.runtime.isGenerating?.() !== false) throw new Error('请等待正文生成结束；宿主无法确认空闲时不写入结束信号');
    };
    const execute = async () => {
      assertCurrent();
      if (!this.bindings.getMessageVariables || !this.bindings.replaceMessageVariables) throw new Error('当前宿主不支持楼层变量写回');
      const floor = this.runtime.getLastMessageId();
      const message = this.runtime.getChatMessages(floor, { include_swipes: false })[0];
      if (!message || message.role === 'system') throw new Error('没有可用于炼金的当前聊天楼层');
      const identity = messageIdentity(this.runtime, message);
      const current = this.bindings.getMessageVariables(floor);
      const signals = readAlchemySignals(current);
      if (signals.includes(signal)) return floor;
      const next = structuredClone(current);
      const stat = alchemyStat(next)!;
      const event = object(stat.事件) ?? {};
      stat.事件 = event;
      event.信号 = [...signals, signal];
      assertCurrent();
      const fresh = this.runtime.getChatMessages(floor, { include_swipes: false })[0];
      if (this.runtime.getLastMessageId() !== floor || !fresh || messageIdentity(this.runtime, fresh) !== identity
        || JSON.stringify(this.bindings.getMessageVariables(floor)) !== JSON.stringify(current)) throw new Error('楼层或变量已更新，请重新确认本次操作');
      await this.bindings.replaceMessageVariables(floor, next);
      assertCurrent();
      const after = this.runtime.getChatMessages(floor, { include_swipes: false })[0];
      if (this.runtime.getLastMessageId() !== floor || !after || messageIdentity(this.runtime, after) !== identity) throw new Error('写回期间楼层已变化，请保留卷宗并核对原楼层，未自动重试扣款');
      const verified = this.bindings.getMessageVariables(floor);
      if (!readAlchemySignals(verified).includes(signal)) throw new Error('结束信号尚未确认，请保留卷宗并核对');
      return floor;
    };
    const run = async (): Promise<number> => {
      const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
      return locks ? await locks.request(`eyon-alchemy:${key}`, execute) : await execute();
    };
    const result = this.queue.catch(() => undefined).then(run);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }
}
