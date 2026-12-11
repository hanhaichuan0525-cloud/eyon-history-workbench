/**
 * 传记生成的单一真源约束。
 *
 * 提示词、规则文件与校验器都必须从这里读取硬约束，禁止再手写魔法数字，
 * 以免出现「规则文件说 100 字、提示词说 300 字、校验器判 300 字」的三层漂移。
 */

export const BIOGRAPHY_CONTRACT = {
  // 单块正文长度（去空白后的**字符总数，含标点**）
  // 断代志凝练目标：330~450字/段；长度与文学自评不能互相冒充硬协议。
  minPassageChars: 300,          // 保留旧推荐值供兼容消费者使用，不是校验门
  softMinPassageChars: 260,      // 校验软下限（internal.79 v5：260~299 放行——字数下限是「防敷衍」
                                 // 的软质量代理，不是机器协议；79 v3 柔性方向使段落自然偏短，
                                 // 300 一刀切误杀擦边段落（真机 298 拒）；低于 260 仍拒并带扩写指引）
  targetPassageCharsMin: 330,    // 给模型的推荐下限（高于推荐下限，留安全余量）
  targetPassageCharsMax: 450,

  // 阶段数量（与骰表 table_1_stage_count 保持一致）
  minStages: 5,
  maxStages: 8,

  // 每次扩写请求承载的块数（按顺序分批）。
  // 10 块一批：origin + 5~8 阶段 + status（共 7~10 块）单次请求出完；偶发截断先对半拆成 2 批，仍失败再降级逐块。
  batchSize: 10,

  // 阶段节奏标签（骰表锁定，表示叙事节奏，与「变化轴 changeAxis」正交）
  stageTypes: ['stable', 'transition', 'turbulent'] as const,

  // 既有软自评字段（允许false）；不作为文学评分拒收门，保留协议键。
  passageElements: ['sceneGrounded', 'figureVivid', 'decisiveMoment'] as const,
} as const;
