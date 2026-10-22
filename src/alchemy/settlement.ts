import type { AlchemyArtifact } from './contracts.ts';
import type { TavernRuntime } from '../runtime/contracts.ts';
import { fingerprintText } from '../runtime/transactionIdentity.ts';
import { alchemyEventSignals, projectAlchemyEvent } from './eventDocument.ts';
import { alchemyPaidSignal } from './payment.ts';

export type AlchemyStartState = 'none' | 'pending' | 'unverified';
export function captureAlchemyStart(runtime: TavernRuntime): NonNullable<AlchemyArtifact['startIntent']> {
  const messageId = runtime.getLastMessageId();
  const floor = runtime.getChatMessages(messageId, { include_swipes: false })[0];
  if (!floor || floor.is_hidden || floor.role === 'system') throw new Error('没有可绑定启用请求的当前楼层');
  return { messageId, swipeId: floor.swipe_id ?? runtime.getMessageSwipeId(messageId), textHash: fingerprintText(floor.message) };
}
/** A local confirmation is valid only on its original visible branch. It never
 * proves payment. Once a following正文 exists without a receipt, stop projecting
 * a charge rather than silently charging a later reply. */
export function alchemyStartState(artifact: AlchemyArtifact, runtime: TavernRuntime, generationType?: string): AlchemyStartState {
  const intent = artifact.startIntent;
  if (!intent) return 'none';
  const latest = runtime.getLastMessageId();
  const messages = runtime.getChatMessages(`0-${latest}`, { include_swipes: false }).filter(m => !m.is_hidden && m.role !== 'system');
  const anchor = messages.find(m => m.message_id === intent.messageId);
  if (!anchor || fingerprintText(anchor.message) !== intent.textHash || (anchor.swipe_id ?? runtime.getMessageSwipeId(anchor.message_id)) !== intent.swipeId) return 'none';
  const reroll = ['regenerate','swipe'].includes(generationType ?? '');
  const last = messages.at(-1);
  return messages.some(m => m.message_id > intent.messageId && m.role === 'assistant' && m.message.trim()
    && !(reroll && m.message_id === last?.message_id)) ? 'unverified' : 'pending';
}

/** Trusted protocol, not model-provided executable code. No balance write here. */
export function buildAlchemySettlementPrompt(id: string, price: number, paid: boolean, kind: 'event' | 'monster'): string {
  const names = alchemyEventSignals(id);
  if (!Number.isSafeInteger(price) || price < 1 || price > 1_000_000) throw new Error('卷宗报价无效');
  const receipt = alchemyPaidSignal({ id, price });
  const start = { op: 'insert', path: '/事件/信号/-', value: names.started };
  const payment = { op: 'insert', path: '/事件/信号/-', value: receipt };
  return ['<event>', '【因果炼金·首次正文启用与一次结算】',
    `成果标识：${id}；锁定报价：${price} FP；付款记录：${receipt}`,
    kind === 'monster' ? '仅当本楼成功完成玩家从现实进入指定挑战时地，才在本楼结算；只看卷宗、生成失败、取消、未成功进入均不扣费' : '仅当本事件的引子或首关在本楼正文实际展开时，才在本楼结算；只有预告、资料提及、未发生或生成取消均不扣费',
    paid ? '当前分支已有本成果的付款记录，绝不再次扣费；仅在缺少开始信号且本楼实际启用时补记开始' : `本成果尚未确认付款；以本轮实际MVU余额为准，余额不可读或不足${price}时不得启动、授予利益、写付款/开始信号或产生负数余额`,
    '下方场景与开始状态均为本楼成功启用后的条件投影，不是已经发生的事实；保留玩家行动权，不能为结算而强行发生事件',
    '<!-- SYSTEM_COMMAND_START -->',
    paid ? `若本楼实际启用且缺少开始信号，在本楼唯一 <UpdateVariable> JSONPatch 中追加 ${JSON.stringify(start)}` : `本楼实际启用且未持有付款记录时，把本费用作为-${price} FP并入本轮全部合法FP变动，使用既有replace /命运点数写入计算后的最终非负整数余额（不是报价，不是字符串，不覆盖其他合法变动）；在同一份 <UpdateVariable> JSONPatch 中按顺序追加 ${JSON.stringify(payment)} 和 ${JSON.stringify(start)}，已经存在的信号不得重复追加`,
    '首次付款与开始必须同轮同时成立，旧付款记录不重新结算；节点、遭遇和胜败信号在开始之后按真实行动追加。已付款不再扣、失败不扣、奖励不抵扣本次费用；本楼不另建第二份变量更新，不要求工作台后台补扣',
    '<!-- SYSTEM_COMMAND_END -->', '</event>'].join('\n');
}
export function buildPendingAlchemyEvent(artifact: AlchemyArtifact, paid: boolean): string {
  if (artifact.document.kind !== 'event') return '';
  return buildAlchemySettlementPrompt(artifact.id, artifact.price, paid, 'event') + '\n'
    + projectAlchemyEvent(artifact.document, artifact.id, [alchemyEventSignals(artifact.id).started])
      .replace('本事件已达信号：', '仅在本楼成功启用后才成立的起始信号：');
}
