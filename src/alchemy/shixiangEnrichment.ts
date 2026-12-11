import type { ContextSource } from '../core/context.ts';
import type { RuinPlace } from '../core/ruinGeography.ts';
import type { EvidenceBundle, RuntimeWorldbookSource } from '../retrieval/contracts.ts';
import { selectRelevantContextSources } from '../runtime/sourceSelection.ts';
import { deterministicShixiangRoll, type ShixiangChronology, type ShixiangForm } from './shixiangRecipe.ts';
import { extractEraNames } from '../retrieval/temporal.ts';
import { SHIXIANG_CUSTOM_THEME_AXES, SHIXIANG_ITEM_CATEGORY_AXES, SHIXIANG_PERSON_IDENTITY_AXES } from './shixiangAxes.ts';
import { SHIXIANG_NATURE_AXES, type ShixiangNatureForm, type ShixiangNatureSelection } from './shixiangNatureAxes.ts';

export { deterministicShixiangRoll } from './shixiangRecipe.ts';

/** 宽松因果卡折射透镜池（只给轻量叙事或制度切入视角，不强迫把卡塞成同一幕里的物理道具，也不预设固定反转套路）。 */
export const SHIXIANG_CARD_LENS_POOL: readonly string[] = [
  '只取它背后的共同默契，想清此地的族群、魔法条件或历史怎样让这种默契成立',
  '把原卡里的处境张力或立场分歧，化成事相诞生的社会土壤',
  '反过来想：如果当初这套办法失灵或被人弃用，生活会怎样流转',
  '把原本主动追逐的目标，改写成普通人不得不面对的环境条件',
  '让它退到背景里，只当作人们平时遵守的一条常识或前提',
  '着眼于某样东西或规矩停用后，当地人群如何另寻出路',
  '把原卡的信任或担保关系，挪到完全不同的行当或阶层之中',
  '只保留卡里某种长期累积的地域习惯，其余人物和物象全部重写',
  '保留人们想避开的那件事，想清阿斯塔利亚特有的环境会让他们发现怎样的新办法',
  '把原本庄严正统的用途，写成边缘群落或异族聚落里的另类用法',
  '把它从原本熟悉的环境抽离，放进截然不同的地理与族群舞台',
  '保留原卡中双方的信息差与各自盘算，重新设计整件事的载体',
  '顺着当事人各自保全面子、留出余地的分寸感展开往来',
  '写一个初衷良好的旧做法，如何随世代变化添上意料之外的新用途',
  '着眼于后代人在新环境里对旧做法的重新理解与改造',
  '保留谁能接触、谁被隔开的处境，另想有什么罕见的地方条件或超凡变化会把局面翻过来',
  '让它只落在 `dossier`、`userOpportunities` 或 `hook` 线索里，不必强挤进 `history`',
  '用完全不同的材料与审美趣味，重新表达原卡里的情绪或愿望',
  '把一次偶然的尝试或误会，写成后来持续流传的日常习惯',
  '只借原卡里的一丝人情分寸或生活反差，其余设定彻底推倒重来',
];

/** 按本炉随机种子与卡序确定性分配不重复的宽松折射透镜，既保重投新意又不破重试一致性。 */
export function pickShixiangCardLenses(
  cards: readonly { cardId: string }[],
  seedText: string,
  random?: { form: number; quality: number },
): string[] {
  const used = new Set<number>();
  return cards.map((card, index) => {
    const roll = deterministicShixiangRoll(random, `${seedText}|${card.cardId}`, 131 + index * 17);
    let idx = Math.floor(roll * SHIXIANG_CARD_LENS_POOL.length);
    for (let step = 0; step < SHIXIANG_CARD_LENS_POOL.length; step++) {
      const probe = (idx + step) % SHIXIANG_CARD_LENS_POOL.length;
      if (!used.has(probe)) {
        used.add(probe);
        return SHIXIANG_CARD_LENS_POOL[probe]!;
      }
    }
    return SHIXIANG_CARD_LENS_POOL[idx]!;
  });
}

/** 仅剥离世界书运行态 EJS 脚本与注释容器，完整保留条目正文，杜绝任何按章节删改或按字数截断。 */
export function stripWorldbookEjs(raw: string): string {
  return raw
    .replace(/<%#[\s\S]*?poem-workshop-meta[\s\S]*?%>/gu, '')
    .replace(/<%[\s\S]*?%>/gu, '')
    .replace(/<!--\s*(?=[\s\S]*?装备距离与范围标签规则)([\s\S]*?)-->/gu, (_m, inner: string) => {
      const cleaned = inner.trim();
      return /^#/u.test(cleaned) ? cleaned : `## ${cleaned}`;
    })
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
}

const NATURAL_FIELD_KEYS = {
  生物: /^(?:生物分类|物种分类|生物类别|种群分类|分类|本质|栖息地貌|栖息地|生境|出现大区|出现子区|出现城市\/区域|分布|生态频率|生活习惯|生活习性|习性|行为模式|作息偏好|能量来源|能量|核心定义|生命机制|存在形式|寿命|外貌特征)$/u,
  地点: /^(?:地点类型|空间类型|类型|所属区域|所属势力|地点|位置|地理|规模|地貌|地形|内部结构|主要分区|行政管辖|特征|现状|别名)$/u,
};
const NATURAL_TITLE_PREFIX = {
  生物: /^(?:种族|魔物|魔兽|生物|物种|生态|怪物生态|植物|动物)\s*[-–—:：]\s*/u,
  地点: /^(?:地点|地理|地块|地区|城市|城镇|领地|冒险区域)\s*[-–—:：]\s*/u,
};

/** 用条目自己的字段识别新 DLC 分类，骰面只是检索相关度线索。 */
export function readNaturalWorldbookEntry(form: ShixiangNatureForm, source: RuntimeWorldbookSource) {
  const title = source.title.normalize('NFKC').replace(/【/gu, '[').replace(/】/gu, ']');
  if (/\[(?:角色|人物|技能|装备|物品|器物|事件|天气|天象)(?:\]|-)/u.test(title)) return;
  const literal = stripWorldbookEjs(source.content);
  const fields = [...literal.matchAll(/^[ \t]*(?:[-*][ \t]+)?([^\r\n:：]{2,20})[:：][ \t]*([^\r\n]+)/gmu)]
    .map(match => [match[1]!.trim(), match[2]!.trim()] as const);
  const detail = fields.filter(([key]) => NATURAL_FIELD_KEYS[form].test(key));
  const plainTitle = title.replace(/^(?:\s*\[[^\]]+\])+\s*/u, '').split(/[（(]/u)[0]!.trim();
  const subjectTitle = plainTitle.replace(NATURAL_TITLE_PREFIX[form], '').trim();
  const tagged = form === '生物' ? /\[(?:种族|魔物|魔兽|生物|物种|生态|植物|动物)(?:\]|-)/u.test(title)
    : /\[(?:地点|地理|地块|地区|城市|城镇|领地|冒险区域|势力)\]/u.test(title);
  const hasBody = form === '生物'
    ? detail.some(([key]) => /生物分类|物种分类|生物类别|种群分类/u.test(key)) ||
      (detail.some(([key]) => /栖息|生境|出现|分布/u.test(key)) && detail.some(([key]) => /习惯|习性|行为模式|生态频率|作息|本质|分类|生命机制/u.test(key)))
    : detail.some(([key]) => /地点类型|空间类型/u.test(key)) ||
      (detail.some(([key]) => /位置|地理|所属区域/u.test(key)) && detail.some(([key]) => /地形|地貌|规模|内部结构|分区|行政管辖|现状/u.test(key)));
  if (!tagged && plainTitle === subjectTitle && !hasBody) return;
  const headings = literal.match(/^\s*([\p{L}\p{N}·・-]{2,30})[:：][ \t]*$/mu)?.[1] ?? '';
  const tailTag = [...title.matchAll(/\[([^\]]+)\]/gu)].at(-1)?.[1] ?? '';
  const name = subjectTitle || (headings && !/概览|生物分类|核心定义|基本信息/u.test(headings) ? headings : tailTag);
  const aliases = fields.filter(([key]) => /^(?:别名|别称|又称|旧称|常用名)$/u.test(key)).flatMap(([, value]) => value.split(/[|｜、，,]/u));
  const properNames = [name, ...aliases].map(value => value.trim()).filter(Boolean);
  const classifications = form === '生物'
    ? detail.filter(([key, value]) => /分类|类别/u.test(key) && value.length <= 120).map(([, value]) => value) : [];
  return { name, properNames, classifications, keywords: source.keywords ?? [], details: detail.map(([, value]) => value) };
}

/** 兼容保留导出名：完整保留种族/生态原文，仅剥离 EJS 脚本，不做截断。 */
export function summarizeRaceOrEcologyContent(raw: string): string {
  return stripWorldbookEjs(raw);
}

/** 兼容保留导出名：完整保留世界书规则条目正文，仅剥离 EJS 与指定注释容器，不做删节与截断。 */
export function trimPersonRuleContent(_entryTitle: string, raw: string, _characterTier?: number): string {
  return stripWorldbookEjs(raw);
}

const NON_PERSON_RULE_PATTERNS: Record<Exclude<ShixiangForm, '人物'>, RegExp> = {
  物品: /技能装备道具|品质效果限定|核心数值|状态规则|战斗生产规则|生产制作协议|经济价格|世界主设定|世界规则|角色命名|写作协议|称号系统规则|品质|生产|锻造|附魔|炼金|烹饪|裁缝|迷宫经济|货币|物价|材料|器物|魔导|技能书|金狮商会|锻造协会|炼金公会|历法|纪元|世界历史|历史年表|大事记|编年/u,
  民俗: /民俗|习俗|节日|节庆|礼俗|成人礼|婚礼|婚姻|葬礼|品质效果限定|状态规则|任务与委托规则|经济价格|货币|物价|世界主设定|世界规则|角色命名|写作协议|写作经验补充|称号系统|文艺界生态|书号出版|行会|组织|产业|商会|历法|历纪|纪元|世界历史|历史年表|大事记|编年|社会阶级/u,
  仪式: /仪式|仪轨|禁忌|献祭|契约|神术|魔法|法则|登神|宗教|历法|纪元|世界历史|历史年表|大事记|编年|天象|气象|天气|气候|星象|月相|潮汐/u,
  信仰: /信仰|教廷|教会|神明|神位|众神|教义|教派|宗教|神术|愿灵|祖灵|登神长阶|历法|纪元|世界历史|历史年表|大事记|编年|社会阶级|世界主设定|世界规则/u,
  组织: /组织|势力|行会|协会|商会|学院|骑士团|结社|帮派|议会|制度|经济价格|社会阶级|历法|纪元|世界历史|历史年表|大事记|编年/u,
  生物: /种族|生物|魔物|生态|生命层级|栖息|材料采集|历法|纪元|世界历史|历史年表|大事记|编年/u,
  地点: /地理|政体|王国|帝国|城邦|行省|航道|商路|历法|纪元|世界历史|历史年表|大事记|编年|组织|产业/u,
};

export interface FormWorldbookRules {
  fields: string[];
  rules: Array<{ sourceId: string; title: string; content: string }>;
  sectionLabel: '人物世界设定' | '事相世界设定';
}

/** 按大类抽取世界书基础规则与背景土壤；非人物分支严格隔离 `[角色]` 样式以免泄露未选中人物设定。 */
export function extractFormWorldbookRules(
  sources: RuntimeWorldbookSource[],
  form: ShixiangForm,
  characterTier: number | undefined,
  candidates: RuntimeWorldbookSource[],
  query: string,
  selected: ReadonlySet<string>,
): FormWorldbookRules {
  const titleOf = (source: RuntimeWorldbookSource) => source.title.replace(/[【\[][^】\]]+[】\]]/gu, '').trim();
  const available = sources.filter(source => source.worldbook.enabled);
  const direction = query.normalize('NFKC').toLowerCase();
  const relevance = (source: RuntimeWorldbookSource) => {
    const labels = [titleOf(source).split(/[（(]/u)[0]!, ...(source.keywords ?? [])];
    const mentioned = labels.some(label => label.trim().length >= 2 && direction.includes(label.trim().normalize('NFKC').toLowerCase()));
    return Number(mentioned) * 4 + Number(selected.has(source.sourceId) || selected.has(source.worldbook.logicalId)) * 2;
  };

  if (form !== '人物') {
    const pattern = NON_PERSON_RULE_PATTERNS[form];
    const isEraOrCalendar = (title: string) =>
      /(?:历法|纪元)(?:概览|指南)?|世界历史|历史年表|大事记|编年/u.test(title);
    const isCoreWorldRule = (title: string) =>
      /经济价格指南|世界主设定|世界规则|角色命名指导/u.test(title);
    const isItemRuleBook = (title: string) =>
      /技能装备道具生成规则|品质效果限定|核心数值|状态规则|战斗生产规则|生产制作协议|经济价格指南|世界主设定|世界规则|角色命名指导|写作协议|称号系统规则|锻造与装备|炼金|魔导|烹饪|裁缝|迷宫经济|材料采集与贸易|技能书和技能课程|金狮商会|锻造协会|炼金公会/u.test(title);
    const ranked = candidates.flatMap(source => {
      if (!source.worldbook.enabled) return [];
      const relevant = relevance(source);
      const customDetail = form === '民俗' && (
        /民俗|习俗|礼俗|节庆|节日/u.test(source.title)
        || (relevant > 0 && /[【\[](?:势力|地理|地区|地点|城镇|种族|组织|产业)[】\]]/u.test(source.title)
          && /(?:社会习俗|传统习俗|核心习俗|人文|文化与庆典)\s*[:：]|成人礼|婚礼|葬礼/u.test(source.content))
      );
      if (!customDetail && !pattern.test(source.title) && !(source.keywords ?? []).some(key => pattern.test(key))) return [];
      return [{
        source,
        eraEntry: isEraOrCalendar(source.title),
        coreEntry: isCoreWorldRule(source.title),
        score: relevant
          + Number(/[【\[](?:世界设定|基础规则|额外设定|产业|组织)[】\]]|品质效果限定|经济价格指南|世界主设定|世界规则|角色命名指导|种族概览|地理参考|历法概览/u.test(source.title))
          + (form === '物品' && isItemRuleBook(source.title) ? 3 : 0)
          + (form === '民俗' && isCoreWorldRule(source.title) ? 2 : 0)
          + (customDetail && relevant > 0 ? 3 : 0),
      }];
    })
      .filter(item => item.score > 0 || item.eraEntry || item.coreEntry)
      .sort((a, b) => b.score - a.score);
    const limit = form === '物品' ? 10 : form === '民俗' ? 8 : 5;
    const picked = ranked.slice(0, limit).map(item => item.source);
    // 确保历法、世界主设定与经济价格规则不被其他条挤出视野。
    const eraSources = ranked.filter(item => item.eraEntry && !picked.includes(item.source)).slice(0, 2).map(item => item.source);
    const coreSources = (form === '物品' || form === '民俗')
      ? ranked.filter(item => item.coreEntry && !picked.includes(item.source)).slice(0, 4).map(item => item.source)
      : [];
    const customMechanics = form === '民俗' ? [
      /(?:^|[\[\]])\s*品质效果限定(?:规则)?(?:\s*[·•（(].*)?\s*\]?$/u,
      /(?:^|[\[\]])\s*状态规则(?:\s*[·•（(].*)?\s*\]?$/u,
      /(?:^|[\[\]])\s*核心数值(?:总)?表(?:\s*[·•（(].*)?\s*\]?$/u,
    ].flatMap(pattern => {
      const preferred = available
        .filter(source => pattern.test(source.title.replace(/【/gu, '[').replace(/】/gu, ']').trim()))
        .map(source => ({ source, score: Number(source.worldbook.bindingScopes.includes('character-primary')) * 4
          + Number(/战斗协议/u.test(source.title)) * 2 + relevance(source) }))
        .sort((a, b) => b.score - a.score)[0]?.source;
      return preferred ? [preferred] : [];
    }) : [];
    const ritualMechanics = form === '仪式' ? [
      '仪式概念说明与数值约定', '仪式协议', '生产制作协议', '品质效果限定',
      '技能装备道具生成规则', '经济价格指南',
      ...(/战斗|战场|阵前|战阵/u.test(direction) ? ['战斗仪式协议'] : []),
    ].flatMap(name => {
      const preferred = candidates.filter(source => {
        if (!source.worldbook.enabled) return false;
        const title = source.title.normalize('NFKC').replace(/\s*\([^()]*\)\s*$/u, '').trim();
        const tailTag = title.match(/[【\[]([^】\]]+)[】\]]$/u)?.[1];
        const bareTitle = titleOf({ ...source, title });
        return [tailTag, bareTitle].some(label => label === name || label === `${name}规则`);
      }).sort((a, b) => relevance(b) - relevance(a))[0];
      return preferred ? [preferred] : [];
    }) : [];
    const matched = [...new Set([...picked, ...eraSources, ...coreSources, ...customMechanics, ...ritualMechanics])]
      .map(source => ({
        sourceId: source.sourceId,
        title: source.title,
        content: stripWorldbookEjs(source.content),
      }))
      .filter(item => item.content.replace(/<\/?[\w:-]+(?:\s[^>]*)?\/?>/gu, '').trim().length > 0);
    return { fields: [], rules: matched, sectionLabel: '事相世界设定' };
  }

  const isCharacter = (source: RuntimeWorldbookSource) => /[【\[](?:人物|角色)[】\]]/u.test(source.title);
  const primary = available.find(source => source.worldbook.bindingScopes.includes('character-primary')
    && (isCharacter(source) || /^生命层级与社会(?:阶级|构成)$/u.test(titleOf(source))));
  const worldbook = primary ?? available.find(source => /^生命层级与社会(?:阶级|构成)$/u.test(titleOf(source)))
    ?? available.find(isCharacter) ?? available.find(source => source.worldbook.bindingScopes.includes('character-primary'));
  const inBook = (source: RuntimeWorldbookSource) => source.worldbook.worldbookName === worldbook?.worldbook.worldbookName;
  const book = candidates.filter(inBook);
  const ruleName = /^(?:角色命名指导|生命层级与社会(?:阶级|构成)|历法概览|世界历史(?:年表)?|历史年表|大事记|种族概览|种族血脉|种族繁衍|登神长阶|角色辅助指导|核心数值(?:总)?表|技能装备道具生成规则|品质效果限定(?:规则)?|状态规则|战斗生产规则|生产制作协议|任务与委托规则|经济价格指南|世界主设定|世界规则|锻造与装备|魔导|技能书和技能课程|写作协议|写作经验补充规则|文字创作类任务规则|称号系统规则|文艺界生态|书号出版规则)$/u;
  const rules = book.filter(source => {
    const cleanTitle = titleOf(source);
    const bareTitle = cleanTitle.replace(/[（(][^）)]*[）)]\s*$/u, '').trim();
    const tailTag = source.title.trim().match(/\[([^\[\]]+)\]$/u)?.[1] ?? '';
    if (characterTier && characterTier < 4 && (bareTitle === '登神长阶' || tailTag === '登神长阶')) return false;
    return ruleName.test(cleanTitle) || ruleName.test(bareTitle) || ruleName.test(tailTag);
  });
  const speciesPool = book.filter(source => /[【\[]种族(?:-[^】\]]+)?[】\]]/u.test(source.title)
    && !/^(?:种族|智慧生物)$|➡️/u.test(titleOf(source))
    && !rules.includes(source));
  const species = speciesPool.map(source => ({ source, score: relevance(source) }))
    .filter(item => item.score > 0 || speciesPool.length === 1)
    .sort((a, b) => b.score - a.score).slice(0, 3).map(({ source }) => ({
    sourceId: source.sourceId,
    title: source.title,
    content: stripWorldbookEjs(source.content),
  })).filter(item => item.content.length > 0);
  const dossierFields = available.filter(source => inBook(source) && isCharacter(source)).flatMap(source =>
    [...stripWorldbookEjs(source.content).matchAll(/^\s*(身份|职业|种族|年龄|生命层级|外貌|身高|服饰|穿着|喜欢|性格|背景|背景口述|习惯|关系|技能|装备)[:：]/gmu)]
      .map(match => match[1]!));
  return {
    fields: [...new Set(dossierFields)],
    rules: [
      ...rules.map(source => ({
        sourceId: source.sourceId,
        title: source.title,
        content: stripWorldbookEjs(source.content),
      })),
      ...species,
    ],
    sectionLabel: '人物世界设定',
  };
}

export const CREATIVE_ANGLE_POOLS: Record<ShixiangForm, readonly string[]> = {
  人物: SHIXIANG_PERSON_IDENTITY_AXES,
  物品: SHIXIANG_ITEM_CATEGORY_AXES,
  民俗: SHIXIANG_CUSTOM_THEME_AXES,
  仪式: [
    '借气候、天象或魔力环境生效的仪式',
    '依靠特定材料、器具或施法媒介的仪式',
    '依靠特定场所、族群天赋或契约的仪式',
  ],
  信仰: [],
  组织: [],
  生物: [
    '依赖特殊环境的物种，可以是植物、动物或魔物',
    '与其他生物或智慧族群长期共处的物种',
  ],
  地点: [
    '随时代改变用途的地点，可以是建筑、聚落或领地',
    '因地理、魔力或独特生态形成的地点，现状由沿革决定',
  ],
};

export interface ShixiangStageExpansion {
  forcedIds: string[];
  chosenSeedTitle?: string;
  creativeAngle?: string;
  inspirationLine: string;
  openPolities: RuinPlace[];
}

/** 从已过隔离门的世界书中抽样远方舞台，召回关联条目并提供本炉的创作方向。 */
export function expandShixiangStage(input: {
  form: ShixiangForm;
  eligible: RuntimeWorldbookSource[];
  seedInput: string;
  random?: { form: number; quality: number };
  chronology?: ShixiangChronology;
  nature?: ShixiangNatureSelection;
  query?: string;
  paths: RuinPlace[];
}): ShixiangStageExpansion {
  const { form, eligible, seedInput, random, paths, chronology } = input;
  const taggedTitle = (source: RuntimeWorldbookSource) => source.title.replace(/【/gu, '[').replace(/】/gu, ']');
  const titleOf = (source: RuntimeWorldbookSource) => taggedTitle(source).replace(/^(?:\s*\[[^\]]+\])+\s*/u, '').trim();
  const primaryPoolMatcher: Record<ShixiangForm, RegExp> = {
    人物: /\[种族(?:-[^\]]+)?\]/u,
    生物: /\[种族(?:-[^\]]+)?\]|\[魔物\]|\[生态\]/u,
    仪式: /\[宗教\]|\[神明\]|\[信仰\]|\[势力\]|\[种族(?:-[^\]]+)?\]|\[冒险区域\]/u,
    信仰: /\[宗教\]|\[神明\]|\[信仰\]|\[势力\]|\[种族(?:-[^\]]+)?\]|\[地区\]/u,
    物品: /\[势力\]|\[冒险区域\]|\[地区\]|\[产业\]|\[组织\]|\[种族(?:-[^\]]+)?\]|\[魔物\]|\[生态\]/u,
    民俗: /\[势力\]|\[冒险区域\]|\[地区\]|\[种族(?:-[^\]]+)?\]|\[组织\]|\[产业\]|\[宗教\]/u,
    组织: /\[势力\]|\[组织\]|\[产业\]|\[地区\]|\[冒险区域\]|\[宗教\]|\[种族(?:-[^\]]+)?\]/u,
    地点: /\[势力\]|\[冒险区域\]|\[地区\]|\[组织\]|\[宗教\]/u,
  };
  const naturalForm = form === '生物' || form === '地点' ? form : undefined;
  const naturalEntries = new Map(naturalForm ? eligible.flatMap(source => {
    const entry = readNaturalWorldbookEntry(naturalForm, source);
    return entry ? [[source, entry] as const] : [];
  }) : []);
  const primaryPool = eligible.filter(source => (primaryPoolMatcher[form].test(taggedTitle(source)) || naturalEntries.has(source))
    && !/^(?:种族|智慧生物)$|➡️/u.test(titleOf(source))
    && !(form === '人物' && /魔物|构装体|不定形生物/u.test(titleOf(source))));
  const eraBySource = new Map(chronology ? eligible.map(source => [
    source,
    extractEraNames(`${source.title}\n${stripWorldbookEjs(source.content)}`),
  ] as const) : []);
  const inEra = (source: RuntimeWorldbookSource, eras: readonly string[]) =>
    eraBySource.get(source)?.some(era => eras.includes(era)) ?? false;
  const compatible = (source: RuntimeWorldbookSource) =>
    !chronology || !eraBySource.get(source)?.length || inEra(source, chronology.eras);
  const mainEraPool = chronology ? primaryPool.filter(source => inEra(source, [chronology.mainEra])) : [];
  const stagePool = mainEraPool.length ? mainEraPool : primaryPool.filter(compatible);
  const seedRoll = deterministicShixiangRoll(random, seedInput, 11);
  const stageThreshold = form === '物品' ? 0.9 : 0.85;
  const direction = input.query?.normalize('NFKC').toLowerCase() ?? '';
  const nature = input.nature;
  const axes = naturalForm ? SHIXIANG_NATURE_AXES[naturalForm] : undefined;
  const clues = nature && axes ? [
    nature.kind, nature.history,
    ...(axes.kind.find(([label]) => label === nature.kind)?.[1].split('、') ?? []),
    ...(axes.history.find(([label]) => label === nature.history)?.[1].split('、') ?? []),
  ] : [];
  const mentionedPlaces = naturalForm ? paths.map(place => place.name.normalize('NFKC').toLowerCase())
    .filter(name => name.length >= 2 && direction.includes(name)) : [];
  const targeted = primaryPool.filter(compatible).flatMap(source => {
    const entry = naturalEntries.get(source);
    if (!entry || (!nature && !direction)) return [];
    const includes = (value: string) => value.trim().length >= 2 && direction.includes(value.trim().normalize('NFKC').toLowerCase());
    const mentioned = entry.properNames.some(includes);
    const keyed = entry.keywords.some(includes);
    const description = entry.details.join('\n').normalize('NFKC').toLowerCase();
    const matches = clues.filter(clue => clue.length >= 2 && description.includes(clue)).length;
    const setting = mentionedPlaces.some(place => description.includes(place)) || entry.details
      .flatMap(detail => detail.split(/[、，,|｜；;]/u)).some(detail => detail.trim().length >= 3 && direction.includes(detail.trim().normalize('NFKC').toLowerCase()));
    const score = Number(mentioned) * 12 + Number(keyed) * 5 + Number(setting) * 4 + Math.min(matches, 3);
    return score ? [{ source, score }] : [];
  }).sort((a, b) => b.score - a.score);
  const chosen = targeted[0]?.source ?? (stagePool.length > 0 && seedRoll < stageThreshold
    ? stagePool[Math.floor(deterministicShixiangRoll(random, seedInput, 23) * stagePool.length)]
    : undefined);
  const regionPool = eligible.filter(source => compatible(source) && /\[势力\]|\[地区\]|\[冒险区域\]/u.test(taggedTitle(source)));
  const expansionQuery = [
    chosen ? naturalEntries.get(chosen)?.name || titleOf(chosen) : '',
    ...(chosen?.keywords ?? []),
    chosen ? stripWorldbookEjs(chosen.content) : '',
  ].filter(Boolean).join('\n');
  // 关联检索与引擎强制召回共用 logicalId。中文书名在展示 ID 与检索 ID 中的编码不同。
  const eligibleContext: ContextSource[] = eligible.filter(source => source !== chosen && compatible(source))
    // 常驻条目仍由主检索处理。争取额外舞台名额时，每条资料都按与本次舞台的关联排序。
    .map(source => ({ ...source, sourceId: source.worldbook.logicalId, sourceType: 'worldbook' as const, strategyType: 'selective', authority: 80 }));
  const related = expansionQuery
    ? selectRelevantContextSources(eligibleContext, expansionQuery, { limit: 3, fallbackCount: 0, minScore: 30 })
    : [];
  const fallbackRegion = !related.length && regionPool.length > 0 && deterministicShixiangRoll(random, seedInput, 37) < 0.65
    ? regionPool[Math.floor(deterministicShixiangRoll(random, seedInput, 41) * regionPool.length)]
    : undefined;
  const forcedIds = [...new Set([
    ...(chosen ? [chosen.worldbook.logicalId] : []),
    ...related.map(item => item.sourceId),
    ...(fallbackRegion ? [fallbackRegion.worldbook.logicalId] : []),
  ])].slice(0, 4);
  const anglePool = nature ? [] : CREATIVE_ANGLE_POOLS[form];
  const creativeAngle = anglePool.length
    ? anglePool[Math.floor(deterministicShixiangRoll(random, seedInput, 79) * anglePool.length)]
    : undefined;
  const chosenSeedTitle = chosen ? naturalEntries.get(chosen)?.name || titleOf(chosen) : undefined;
  const itemSoilNote = form === '物品' && chosen && /\[种族|\[魔物|\[生态/u.test(taggedTitle(chosen))
    ? '（供取材其非活体工艺、遗骸材料或流传典故，禁止把活体生灵写成本品）'
    : '';
  const extraHint = chosenSeedTitle ? `本炉额外提供「${chosenSeedTitle}」${itemSoilNote}设定供自由选用` : '';
  const angleNote = !creativeAngle ? '' : (form === '人物' || form === '物品')
    ? `本炉单轴遴选【${form === '人物' ? '人物身份大类' : '物品种类大类'}】（仅锁定核心大类方向，括号内小类仅供参考，不代表确定内容；请结合因果卡气质与世界书纪元/地理自由构思具体载体，严禁与世界书既有名人或既有在任席位重名顶替）：${creativeAngle}`
    : form === '民俗'
      ? ''
       : `本炉创作方向（用于发散，具体取材以因果卡与世界书为准）：${creativeAngle}`;
  const inspirationLine = [extraHint, angleNote].filter(Boolean).join('\n');
  const seededCorpus = [chosen, ...related].filter((item): item is RuntimeWorldbookSource => Boolean(item))
    .map(item => `${item.title}\n${item.content}`).join('\n');
  const seededPlaces = paths.filter(place => {
    const depth = place.path.split('-').length;
    return Boolean(place.parent && depth >= 2 && depth <= 3 && seededCorpus.includes(place.name));
  });
  const basePolities = paths.filter(place => {
    const depth = place.path.split('-').length;
    return Boolean(place.parent && (depth === 2 || depth === 3));
  });
  const offset = Math.floor(deterministicShixiangRoll(random, seedInput, 67) * basePolities.length);
  const openPolities = [...new Map([...seededPlaces, ...basePolities.slice(offset), ...basePolities.slice(0, offset)]
    .map(place => [place.path, place])).values()].slice(0, 24);
  return { forcedIds, chosenSeedTitle, creativeAngle, inspirationLine, openPolities };
}

/** 将检索引擎算好的证据资格、事件句柄与人物时序凝练成短锚摘要，供炼成提示词直接利用。 */
export function formatShixiangEvidenceBrief(bundle: EvidenceBundle): string {
  const lines: string[] = [];
  const timeline = bundle.personTimeline ?? [];
  if (timeline.length) {
    lines.push(`已核人物时间窗: ${timeline.slice(0, 8).map(item => `${item.name}(${item.state}: ${item.narrative})`).join('；')}`);
  }
  const titlesBySource = new Map(bundle.sourceSnapshots.map(snapshot => [snapshot.logicalId, snapshot.title]));
  const passages = bundle.qualifiedEvidence?.passages ?? [];
  if (passages.length) {
    lines.push(`可用证据段落(${passages.length}条): ${passages.slice(0, 6).map(p => `${p.sourceId}「${titlesBySource.get(p.sourceId) ?? p.passageId}」[${p.zone}:${p.allowedUses.join('/')}]`).join('；')}`);
  }
  const events = bundle.citationRegistry?.events ?? [];
  if (events.length) {
    lines.push(`事件锚点: ${events.slice(0, 4).map(ev => `${ev.handle}:${ev.label}`).join('；')}`);
  }
  return lines.join('\n');
}
