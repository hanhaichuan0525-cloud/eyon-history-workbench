/** 层级文案的唯一来源：界面各处与卷宗渲染共用，避免两处数组漂移。 */
export const ALCHEMY_TIER_LABELS = ['第一层级', '第二层级', '第三层级', '第四层级', '第五层级', '第六层级'] as const;

/** 与生命层级对应的近似分量词，只用于界面排序感，不写入模型协议。 */
export const ALCHEMY_TIER_RANKS = ['普通', '中坚', '精英', '史诗', '传说', '神话'] as const;

/** 罗马数字封印，纯装饰。 */
export const ALCHEMY_TIER_SEALS = ['I', 'II', 'III', 'IV', 'V', 'VI'] as const;

export function alchemyTierLabel(tier: number): string {
  return ALCHEMY_TIER_LABELS[tier - 1] ?? `第${tier}层级`;
}

export function alchemyTierRank(tier: number): string {
  return ALCHEMY_TIER_RANKS[tier - 1] ?? '';
}

export function alchemyTierSeal(tier: number): string {
  return ALCHEMY_TIER_SEALS[tier - 1] ?? String(tier);
}
