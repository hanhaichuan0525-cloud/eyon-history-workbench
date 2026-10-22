import { z } from 'zod';

// Tavern Helper may disallow dynamic code generation; keep Zod's parser interpreted.
z.config({ jitless: true });

const id = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/, '使用稳定的小写节点 ID');
const unsafe = /<%|%>|\{\{|\}\}|<\/?\s*(?:script|event|UpdateVariable|JSONPatch)\b|SYSTEM_COMMAND_(?:START|END)/i;
const text = (max: number) => z.string().min(1).max(max)
  .refine(value => value.trim().length > 0, '内容不可为空白')
  .refine(value => !unsafe.test(value), '只接受叙事文字，不接受模板、宏或执行协议');

export const AlchemySourceBindingSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('chat'), messageId: z.number().int().nonnegative(), swipeId: z.number().int().nonnegative().nullable(), hash: z.string().min(1).max(256) }),
  z.strictObject({ kind: z.literal('biography'), key: z.string().min(1).max(256), hash: z.string().min(1).max(256) }),
]);
export type AlchemySourceBinding = z.infer<typeof AlchemySourceBindingSchema>;

export const AlchemyCausalNodeSchema = z.strictObject({
  id,
  // A quotation is immutable source data, not executable content or a new fact.
  quote: z.string().min(1).max(6000).refine(value => value.trim().length > 0, '引文不可为空白'),
  relation: text(1600),
  certainty: z.enum(['fact', 'intention', 'inference']),
});
export type AlchemyCausalNode = z.infer<typeof AlchemyCausalNodeSchema>;
export const AlchemyCausalChainSchema = z.strictObject({ id, title: text(100), nodes: z.array(AlchemyCausalNodeSchema).min(2).max(5) });
export type AlchemyCausalChain = z.infer<typeof AlchemyCausalChainSchema>;
export const AlchemyExtractionSchema = z.strictObject({ chains: z.array(AlchemyCausalChainSchema).min(1).max(5) })
  .superRefine((value, ctx) => {
    const chains = new Set<string>();
    value.chains.forEach((chain, ci) => {
      if (chains.has(chain.id)) ctx.addIssue({ code: 'custom', path: ['chains', ci, 'id'], message: '因果链 ID 重复' });
      chains.add(chain.id);
      const nodes = new Set<string>();
      chain.nodes.forEach((node, ni) => {
        if (nodes.has(node.id)) ctx.addIssue({ code: 'custom', path: ['chains', ci, 'nodes', ni, 'id'], message: '链内节点 ID 重复' });
        nodes.add(node.id);
      });
    });
  });
export type AlchemyExtraction = z.infer<typeof AlchemyExtractionSchema>;

export function parseAlchemyExtraction(value: unknown, sourceText: string): AlchemyExtraction {
  const result = AlchemyExtractionSchema.parse(value);
  if (sourceText.length > 250_000) throw new Error('原文超过单次提取上限，请选择较小的完整材料；没有截断原文');
  const issues: z.core.$ZodIssue[] = [];
  result.chains.forEach((chain, ci) => chain.nodes.forEach((node, ni) => {
    if (!sourceText.includes(node.quote)) issues.push({ code: 'custom', path: ['chains', ci, 'nodes', ni, 'quote'], message: '引文必须逐字出现在绑定原文中' });
  }));
  if (issues.length) throw new z.ZodError(issues);
  return result;
}

export const AlchemyEventNodeSchema = z.strictObject({
  id, title: text(100), content: text(6000), condition: text(1600),
  requires: z.array(id).max(5), excludes: z.array(id).max(5),
  outcome: z.enum(['continue', 'completed', 'failed']),
});
export type AlchemyEventNode = z.infer<typeof AlchemyEventNodeSchema>;
const EventShape = z.strictObject({ kind: z.literal('event'), title: text(100), hook: text(1600), nodes: z.array(AlchemyEventNodeSchema).min(3).max(6) });

/** All graph checks use finite state exploration (at most 64 node subsets). */
export const AlchemyEventDocumentSchema = EventShape.superRefine((document, ctx) => {
  const nodes = document.nodes;
  const byId = new Map(nodes.map((node, i) => [node.id, i]));
  let structurallyInvalid = false;
  const problem = (path: (string | number)[], message: string) => {
    structurallyInvalid = true;
    ctx.addIssue({ code: 'custom', path, message });
  };
  if (byId.size !== nodes.length) problem(['nodes'], '事件节点 ID 必须唯一');
  if (!nodes.some(node => node.outcome === 'completed')) problem(['nodes'], '至少需要一个可达的完成节点');
  nodes.forEach((node, i) => {
    for (const key of ['requires', 'excludes'] as const) {
      if (new Set(node[key]).size !== node[key].length) problem(['nodes', i, key], '节点引用不可重复');
      for (const reference of node[key]) {
        if (!byId.has(reference)) problem(['nodes', i, key], `未知节点：${reference}`);
        if (reference === node.id) problem(['nodes', i, key], '节点不可引用自己');
      }
    }
    if (node.requires.some(reference => node.excludes.includes(reference))) problem(['nodes', i], '同一节点不可同时要求和排除');
    if (node.outcome !== 'continue' && node.requires.length === 0) problem(['nodes', i, 'requires'], '终态必须有实际前置节点，不能激活即结算');
    if (node.requires.some(reference => nodes[byId.get(reference) ?? -1]?.outcome !== 'continue')) problem(['nodes', i, 'requires'], '终态之后不可再接后续节点');
  });
  if (structurallyInvalid) return;
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const cycle = (nodeId: string): boolean => {
    if (visiting.has(nodeId)) return true;
    if (visited.has(nodeId)) return false;
    visiting.add(nodeId);
    if (nodes[byId.get(nodeId)!]!.requires.some(cycle)) return true;
    visiting.delete(nodeId); visited.add(nodeId);
    return false;
  };
  if (nodes.some(node => cycle(node.id))) { problem(['nodes'], '前置信号存在循环'); return; }
  const states = new Set<number>([0]);
  const reached = new Set<string>();
  for (const state of states) {
    const contains = (nodeId: string) => Boolean(state & (1 << byId.get(nodeId)!));
    const available = nodes.filter(node => !contains(node.id) && node.requires.every(contains) && !node.excludes.some(contains));
    if (available.length === 0) problem(['nodes'], '存在无法继续也无法结束的信号路径');
    for (const node of available) {
      reached.add(node.id);
      if (node.outcome === 'continue') states.add(state | (1 << byId.get(node.id)!));
    }
  }
  nodes.forEach((node, i) => { if (!reached.has(node.id)) problem(['nodes', i], '节点不可达，检查互斥条件与前置关系'); });
});
export type AlchemyEventDocument = z.infer<typeof AlchemyEventDocumentSchema>;

export const AlchemyTierSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]);
export type AlchemyTier = z.infer<typeof AlchemyTierSchema>;
export const ALCHEMY_REWARD_QUALITIES = ['普通', '优良', '稀有', '史诗', '传说', '神话'] as const;
/** 战利品分三类：器物、可从世界兑现的权利、以及别人欠下的人情。后两类不另造数值。 */
export const ALCHEMY_REWARD_CATEGORIES = ['物', '权', '债'] as const;
/** 能力来源：天赋（生来如此）、传承（从前任/族群继承）、技艺（后天练成）。 */
export const ALCHEMY_ABILITY_KINDS = ['天赋', '传承', '技艺'] as const;
/** 阵营只用九宫格，不接受自造阵营名。 */
export const ALCHEMY_FACTIONS = ['守序善良', '守序中立', '守序邪恶', '中立善良', '绝对中立', '中立邪恶', '混乱善良', '混乱中立', '混乱邪恶'] as const;

/**
 * 历史债与抉择是「让怪物变成一件事」而非「让怪物变大」的可选字段。
 *
 * 三条刻意的宽松约定（改这里前先读）：
 * 1. 全部 optional：0.14.44 之前的卷宗没有这些字段，必须照常加载与展示；
 * 2. 内层用非严格 object：模型多写一个键不该让整份卷宗作废；
 * 3. 只设上限不设下限：抉择可以一条、可以没有，绝不因为「不够数」拒收内容。
 *    质量由提示词自检和同次内部复核负责，不由 schema 卡死。
 */
export const AlchemyMonsterClosureSchema = z.object({
  question: text(600).optional(),
  options: z.array(z.object({
    name: text(100), choice: text(1200), cost: text(1200), outcome: text(1800),
  })).max(3),
}).optional();

export const AlchemyMonsterDocumentSchema = z.strictObject({
  kind: z.literal('monster'), title: text(100), hook: text(1600), tier: AlchemyTierSchema,
  // 档案 v2：封页传闻 + 阵营 + 余波；全部可选，旧卷宗照常加载。
  dossierVersion: z.literal(2).optional(),
  /** 封页那句传闻：当地人怎么讲，允许说错，不是真相。 */
  omen: text(800).optional(),
  faction: z.enum(ALCHEMY_FACTIONS).optional(),
  era: text(160), time: text(160), location: text(500), historyFit: text(2400),
  appearance: text(3000), behavior: text(3000),
  // Earlier local-test artifacts remain readable without an invented profile.
  profile: z.strictObject({
    species: text(160), identity: text(240), temperament: text(600),
    background: text(1800), signs: text(1000), weakness: text(1200),
  }).optional(),
  /** 它欠世界什么：未兑现的誓约、未归位的器物、未被承认的人。 */
  debt: text(2400).optional(),
  /** 玩家必须做的选择，不是打赢就有奖。 */
  closure: AlchemyMonsterClosureSchema,
  abilities: z.array(z.strictObject({ name: text(100), kind: z.enum(ALCHEMY_ABILITY_KINDS).optional(), effect: text(1600), counterplay: text(1600) })).min(1).max(6),
  equipment: z.array(text(1000)).max(6),
  rewards: z.array(z.strictObject({ name: text(100), category: z.enum(ALCHEMY_REWARD_CATEGORIES).optional(), quality: z.enum(ALCHEMY_REWARD_QUALITIES), condition: text(1200), description: text(1800) })).min(1).max(5),
  /** 它被处理之后世界怎么变，一句。 */
  aftermath: text(600).optional(),
  objective: text(1600), victoryCondition: text(1600), defeatConsequence: text(1600),
}).superRefine((document, ctx) => {
  document.rewards.forEach((reward, i) => {
    if (ALCHEMY_REWARD_QUALITIES.indexOf(reward.quality) + 1 > document.tier) ctx.addIssue({ code: 'custom', path: ['rewards', i, 'quality'], message: '奖励品质不能超过目标生命层级' });
  });
});
export type AlchemyMonsterDocument = z.infer<typeof AlchemyMonsterDocumentSchema>;
export const AlchemyDocumentSchema = z.discriminatedUnion('kind', [AlchemyEventDocumentSchema, AlchemyMonsterDocumentSchema]);
export type AlchemyDocument = z.infer<typeof AlchemyDocumentSchema>;
export function parseAlchemyDocument(value: unknown): AlchemyDocument { return AlchemyDocumentSchema.parse(value); }
