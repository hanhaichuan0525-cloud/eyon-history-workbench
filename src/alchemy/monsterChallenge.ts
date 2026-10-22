import { alchemyEventSignals } from './eventDocument.ts';
import { AlchemyMonsterDocumentSchema, type AlchemyMonsterDocument } from './model.ts';

const encode = (text: string) => text.replace(/[&<>{}]/gu, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '{': '&#123;', '}': '&#125;' }[char]!));

/** 完整访问标识进入 nodeId，不仅依赖普通 runId 工具保留的前八位。 */
export function buildMonsterVisitNodeId(artifactId: string, visitId: string): string {
  alchemyEventSignals(artifactId);
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u.test(visitId)) throw new Error('历史访问标识格式无效');
  return `alchemy-${artifactId}-visit-${visitId}`;
}

/** 只取该成果的活动进度；终态或异常顺序不能因重返历史而被洗成未开始。 */
export function monsterEntrySignals(artifactId: string, signals: readonly string[]): string[] {
  const names = alchemyEventSignals(artifactId);
  const encountered = `${names.prefix}encountered`;
  const own = signals.filter(signal => signal.startsWith(names.prefix));
  if (own.length === 0) return [names.started];
  if (own[0] !== names.started || own.length > 2 || (own.length === 2 && own[1] !== encountered)) {
    throw new Error('怪物挑战已经结束或进度信号异常，不能重新进入');
  }
  return [...own];
}

/** 首次入境和后续追踪共用的可信编译器；信号来自脚本，不接受模型返回的脚本。 */
export function buildMonsterChallengePrompt(monster: AlchemyMonsterDocument, id: string, signals: readonly string[]): string {
  const document = AlchemyMonsterDocumentSchema.parse(monster);
  const names = alchemyEventSignals(id);
  const encountered = `${names.prefix}encountered`;
  if ([names.completed, names.failed, names.abandoned].some(signal => signals.includes(signal))) return '';
  const seen = signals.includes(encountered);
  const outcome = `仅当玩家实际完成「${encode(document.victoryCondition)}」时追加 ${JSON.stringify({ op: 'insert', path: '/事件/信号/-', value: names.completed })}；确实失败且本挑战结束时才追加 ${JSON.stringify({ op: 'insert', path: '/事件/信号/-', value: names.failed })}，两种终态不能同时出现`;
  const instruction = seen ? outcome
    : `仅当玩家实际找到并遭遇目标时先追加 ${JSON.stringify({ op: 'insert', path: '/事件/信号/-', value: encountered })}；未遭遇不得凭卷宗判胜或发奖。若同一轮实际遭遇且结束挑战，按 encountered 在前、终态在后的顺序追加：${outcome}；不强制再打一场，未结束则仅记录遭遇`;
  return ['<event>', '因果炼金历史挑战：当前卷宗是待发生条件，不是既成史实；保留玩家行动权，按当前历史和实际行动发展',
    encode(JSON.stringify(document)),
    `本挑战已达信号：${JSON.stringify([names.started, ...(seen ? [encountered] : [])])}；已达信号不得再次追加`,
    `当前阶段：${seen ? '已遭遇，胜负尚未确定' : '追索目标，尚未遭遇'}`,
    '完整能力和奖励资料供裁定使用，不直接向玩家列出未观察到的技能、弱点或战利品；首次入境先呈现场景，玩家本轮确实遭遇并完成挑战时也按同一规则处理，不因这是首楼而忽略真实结果',
    '生命层级遵循原卡第一至第六层；反制必须可观察、可行动，不凭名称或稀有度跳层。奖励只能按实际胜负及每项取得条件，由本卡既有战斗/物品规则处理；没有额外炼金FP奖池，不保证回本，不重复发奖',
    '<!-- SYSTEM_COMMAND_START -->', `后处理与本轮其他变量合并到同一 <UpdateVariable> JSON Patch，信号只追加一次：${instruction}`, '<!-- SYSTEM_COMMAND_END -->', '</event>'].join('\n');
}
