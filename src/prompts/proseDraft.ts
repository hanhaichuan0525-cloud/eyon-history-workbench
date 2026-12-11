import { territorialFragments } from '../core/placeFragments.ts';
import { entityHeadingName, isEntityName } from '../retrieval/sourceOwnership.ts';

/** 附加给日文起稿请求的字段协议。调用方用同一份路径选择译文回填位置。 */
export function japaneseProseContract(paths: readonly string[]): string {
  return [
    '<EYON_DRAFT_LANGUAGE>',
    `以下实际存在的正文字段直接写成自然的日文西方奇幻文本：${paths.join('、')}（* 表示数组中的每一项，所列短标题与名称也按此协议）。`,
    '保持原有叙事要求与信息量。已有专名、正式称号、纪年与数值沿用世界书写法；其余结构字段或规划索引中已定名的中文专名（人名、地名、生物、组织、民俗、仪式、信仰、器物等），在日文正文里直接沿用相同中文写法，避免改写为片假名或另造译名。最终中文的篇幅和语体在翻译后核查，起稿按叙事完整性取舍。',
    '保留原输出结构。其余字段照原契约填写，包括标题、坐标、身份、数值、标签、机器可读的条件和引用。只交付规定的 JSON，正文不附并排译文或原稿注释。',
    '</EYON_DRAFT_LANGUAGE>',
  ].join('\n');
}

/** 从本轮史料正文固定已有书名，减少回译时的改名。 */
export function sourceBookTitles(sources: readonly { title?: string; content: string }[]): string[] {
  const names = sources.flatMap(({ title, content }) => {
    const matches = [title ?? '', content].flatMap(text => [...text.matchAll(/《([^《》\r\n]{1,80})》/gu)]);
    return matches.map(match => match[1]!.trim());
  });
  return [...new Set(names.filter(Boolean))];
}

export interface ProtectedTermSource {
  title?: string;
  content?: string;
}

export interface ExtractProtectedProperTermsOptions {
  sources?: readonly ProtectedTermSource[];
  names?: readonly (string | null | undefined)[];
  locations?: readonly (string | null | undefined)[];
  limit?: number;
}

const ENTITY_SOURCE_TAG = /[【\[](?:角色|人物|神明|地点|组织|势力|家族|生物|民俗|仪式|信仰|物品|事相)[】\]]/u;
const META_SOURCE_TITLE = /(?:[【\[](?:规则|系统|指南|指导|设定说明|经济|物价|数值|状态|模板|提示|指令|日志|历史记录|对话|摘要)[】\]])|(?:指导|指南|规则|物价|核心数值|经济系统|世界观总览|使用说明|系统说明|变量说明|命名规范|写作规范)/u;
const GENERIC_PROPER_STOPWORDS = new Set([
  '世界', '大陆', '王国', '帝国', '公国', '联邦', '联盟', '城市', '要塞', '圣地',
  '城镇', '村落', '乡村', '山脉', '森林', '河流', '海洋', '岛屿', '平原', '沙漠',
  '沼泽', '遗迹', '废墟', '学院', '教会', '神殿', '公会', '商会', '家族', '宗族',
  '组织', '势力', '阵营', '军团', '骑士团', '议会', '皇室', '王室', '贵族', '平民',
  '商人', '法师', '骑士', '牧师', '司祭', '冒险者', '勇者', '魔王', '神明', '神祇',
  '女神', '男神', '龙族', '精灵', '矮人', '兽人', '人类', '魔族', '亡灵', '历史',
  '事件', '人物', '角色', '地点', '物品', '装备', '技能', '魔法', '能力', '状态',
  '属性', '规则', '指南', '指导', '系统', '经济', '价格', '物价', '货币', '时间',
  '纪元', '年表', '传记', '谱系', '墟境', '事相', '蝴蝶', '因果', '回响', '记录',
  '档案', '资料', '概述', '简介', '背景', '关系', '起源', '现状', '阶段', '主角',
  '玩家', '未知', '不详', '无名', '当前', '附近', '一带', '全境', '地区', '区域',
  '位面', '本体', '分身', '化身', '前任', '现任',
]);

function isCleanProperTerm(raw: string): boolean {
  const term = raw.trim();
  if (term.length < 2 || term.length > 30) return false;
  if (!isEntityName(term)) return false;
  if (GENERIC_PROPER_STOPWORDS.has(term)) return false;
  if (/[，。；！？、：:;<>《》【】\[\]()（）"'“”‘’「」『』\r\n]/u.test(term)) return false;
  if (/^(?:第?[一二三四五六七八九十百千万\d]+[年纪月日岁层阶章回节段]|v?\d+(?:\.\d+)*|[A-Z]{1,4}\d*)$/iu.test(term)) return false;
  return true;
}

/**
 * 保守提取本轮回译需要固定的高置信度专名（书名、实体名/别名、细粒度地名）。
 * 仅作软提示传给 proseTranslation，不抛错、不引入额外校验，并刻意过滤泛称与长句，
 * 避免过度占位导致译文碎片化或触发标记缺失。
 */
export function extractProtectedProperTerms(options: ExtractProtectedProperTermsOptions): string[] {
  const terms = new Set<string>();
  const add = (value: string | null | undefined) => {
    if (!value) return;
    const cleaned = value.trim();
    if (isCleanProperTerm(cleaned)) terms.add(cleaned);
  };
  const addName = (value: string | null | undefined) => {
    if (!value) return;
    const stripped = value.replace(/[【\[][^】\]]+[】\]]/gu, '').trim();
    if (!stripped) return;
    add(entityHeadingName(stripped));
    const bare = stripped.replace(/[（(][^）)]*[）)]/gu, '').trim();
    add(bare);
  };
  const addLocation = (value: string | null | undefined) => {
    if (!value?.trim()) return;
    const stripped = value.replace(/[【\[][^】\]]+[】\]]/gu, '').trim();
    if (!/[-—/\\>→\s]/u.test(stripped) && stripped.length <= 24) add(stripped);
    for (const fragment of territorialFragments(stripped)) add(fragment);
  };

  for (const name of options.names ?? []) addName(name);
  for (const location of options.locations ?? []) addLocation(location);

  const sources = options.sources ?? [];
  for (const book of sourceBookTitles(sources.map(source => ({ title: source.title, content: source.content ?? '' })))) {
    if (book.length >= 2 && book.length <= 40) terms.add(book);
  }
  for (const source of sources) {
    const rawTitle = source.title?.trim();
    if (!rawTitle || META_SOURCE_TITLE.test(rawTitle)) continue;
    const tagged = ENTITY_SOURCE_TAG.test(rawTitle);
    const base = rawTitle
      .replace(/[【\[][^】\]]+[】\]]/gu, '')
      .replace(/[（(][^）)]*[）)]/gu, '')
      .trim();
    if (!base || /[-—/\\>→]/u.test(base)) continue;
    if (!tagged && base.length < 3) continue;
    add(entityHeadingName(base));
    add(base);
  }

  const limit = Math.max(1, options.limit ?? 80);
  return [...terms].sort((a, b) => b.length - a.length).slice(0, limit);
}

