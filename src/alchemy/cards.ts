import { z } from 'zod';

/** 因果卡的八类，顺序与界面书架一致。 */
export const ALCHEMY_CARD_CATEGORIES = ['人物', '生物', '言语', '行动', '物件', '关系', '地点', '骨架'] as const;
export const AlchemyCardCategorySchema = z.enum(ALCHEMY_CARD_CATEGORIES);

/** 卡名归一化：去空白、标点、指示词、量词；不转拼音。 */
export function normalizeCardName(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[\s\u3000]+/gu, '')
    .replace(/[，。！？、；：“”‘’（）《》〈〉【】·—…,.!?;:'"()\[\]{}]/gu, '')
    .replace(/^(这|那|一|一条|一张|一个|某个|这位|那位)/u, '')
    .replace(/(一条|一张|一个|位|只|把|枚|件|份|支|柄)$/u, '')
    .trim();
}

export const AlchemyCardSchema = z.strictObject({
  id: z.string().min(1).max(256),
  name: z.string().min(1).max(160),
  canonical: z.string().min(1).max(160),
  category: AlchemyCardCategorySchema,
  tags: z.array(z.string().min(1).max(80)).max(3).default([]),
  proper: z.boolean().default(false),
  evidenceId: z.string().min(1).max(80).optional(),
  note: z.string().max(600).optional(),
  effect: z.string().max(400).optional(),
  quote: z.string().max(6000).optional(),
  sourceChainId: z.string().min(1).max(256).optional(),
  sourceKey: z.string().min(1).max(2048).optional(),
  createdAt: z.number().int().nonnegative().optional(),
});
export type AlchemyCard = z.infer<typeof AlchemyCardSchema>;

/** 宽松批输出：缺字段的卡不丢，能补的补，补不了的进 warnings。 */
export const AlchemyCardResultSchema = z.object({
  chainId: z.string().min(1).max(160).optional(),
  status: z.enum(['ok', 'empty']).default('ok'),
  systemRef: z.array(z.string()).default([]),
  cards: z.array(z.unknown()).default([]),
  reused: z.array(z.object({ name: z.string(), reason: z.string().optional() })).default([]),
  overflow: z.array(z.object({ name: z.string(), category: z.string().optional(), reason: z.string().optional() })).default([]),
  warnings: z.array(z.string()).default([]),
});
export type AlchemyCardResult = z.infer<typeof AlchemyCardResultSchema>;

export const AlchemyCardBatchSchema = z.object({
  results: z.array(AlchemyCardResultSchema).default([]),
});
export type AlchemyCardBatch = z.infer<typeof AlchemyCardBatchSchema>;

/** 单份材料（楼层或传记）卡容量：展示上限 15，超出进 overflow，不删。 */
export const ALCHEMY_CARDS_PER_SOURCE = 15;

export function cardKey(card: Pick<AlchemyCard, 'canonical' | 'category'>): string {
  return `${card.category}::${card.canonical}`;
}
