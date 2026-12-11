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
  z.strictObject({ kind: z.literal('biography'), key: z.string().min(1).max(2048), hash: z.string().min(1).max(256) }),
]);
export type AlchemySourceBinding = z.infer<typeof AlchemySourceBindingSchema>;

export const AlchemyCausalNodeSchema = z.strictObject({
  id,
  // A quotation is immutable source data, not executable content or a new fact.
  label: z.string().min(1).max(12).optional(),
  parentId: id.optional(),
  quote: z.string().min(1).max(6000).refine(value => value.trim().length > 0, '引文不可为空白'),
  relation: text(1600),
  certainty: z.enum(['fact', 'intention', 'inference']),
});
export type AlchemyCausalNode = z.infer<typeof AlchemyCausalNodeSchema>;
export const AlchemyCausalChainSchema = z.strictObject({ id, title: text(100), nodes: z.array(AlchemyCausalNodeSchema).min(2).max(5) });
export type AlchemyCausalChain = z.infer<typeof AlchemyCausalChainSchema>;


