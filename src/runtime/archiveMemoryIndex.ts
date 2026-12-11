/** Disposable proper-name keyword index for green-light memory triggers. */
export interface ArchiveMemoryUnit {
  key: string;
  title: string;
  content: string;
  keywords: string[];
  /** Optional raw display keywords kept verbatim for monitoring UI. */
  displayKeywords?: string[];
  /** When false, skip auto-extracting 《...》 from content. Default true. */
  extractQuotedTitles?: boolean;
  /** When true, use keywords verbatim (trimmed & deduped) and skip stopwords/length/quoted-title filters. */
  manualKeywords?: boolean;
}

export const MEMORY_GENERIC_STOPWORDS = new Set([
  '历史', '传记', '人物', '世界', '事件', '故事', '档案', '记录', '资料', '正文',
  '起源', '现状', '过去', '现在', '未来', '当时', '后来', '已经', '没有', '可以',
  '一个', '这个', '那个', '他们', '她们', '自己', '什么', '怎么', '为什么',
  '关于', '相关', '回忆', '告诉', '看看', '探讨', '发生', '继续', '主人',
  '帝国', '王国', '城市', '大陆', '国家', '地区', '聚落', '家族', '组织', '制度',
  '军队', '宗教', '仪式', '战争', '时代', '纪元', '时期', '年代', '文明', '人类',
  '种族', '神明', '传说', '史稿', '日志', '文献', '真相', '正史', '世界线', '因果',
  '父亲', '母亲', '爸爸', '妈妈', '双亲', '父母', '哥哥', '弟弟', '姐姐', '妹妹',
  '兄长', '长兄', '长姐', '祖父', '祖母', '外祖父', '外祖母', '祖辈', '祖先', '先祖',
  '表兄', '表妹', '堂兄', '堂妹', '叔父', '姑母', '配偶', '丈夫', '妻子', '后代', '族长',
  '骑士', '铁匠', '管事', '祭司', '学者', '商人', '守卫', '士兵', '侍女', '仆从',
  '工匠', '医师', '法师', '乐师', '贵族', '领主', '城主', '院长', '导师', '学徒',
  '器物', '兵刃', '武器', '矿产', '矿石', '长剑', '古书', '手稿', '典籍', '卷轴',
  '遗迹', '遗址', '民俗', '节庆', '信仰', '建筑', '生灵', '自然', '地理',
  '死亡', '契约', '命运', '灾祸', '灾难', '影响', '变化', '历史演变',
]);

const PROPER_NOISE = /[，。；：、！？…「」『』“”‘’（）()《》〈〉[\]【】]/u;
const PROPER_CONNECTIVE = /(?:及其|以及|并且|或者)/u;
const MAX_PROPER_LENGTH = 20;

export function normalizeMemoryText(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase('zh-CN').replace(/\s+/gu, '');
}

export function isUsableProperKeyword(value: string): boolean {
  const word = normalizeMemoryText(value);
  if (word.length < 2 || word.length > MAX_PROPER_LENGTH) return false;
  if (/^\d+$/u.test(word)) return false;
  if (PROPER_NOISE.test(word) || PROPER_CONNECTIVE.test(word)) return false;
  if (MEMORY_GENERIC_STOPWORDS.has(word)) return false;
  return true;
}

export function cleanProperKeywords(values: readonly (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.normalize('NFKC').replace(/\s+/gu, '').trim();
    const norm = normalizeMemoryText(trimmed);
    if (!isUsableProperKeyword(trimmed) || seen.has(norm)) continue;
    seen.add(norm);
    out.push(trimmed);
  }
  return out;
}

export function cleanManualKeywords(values: readonly (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    const norm = normalizeMemoryText(trimmed);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(trimmed);
  }
  return out;
}

export class ArchiveMemoryIndex {
  private scope = '';
  private query = { raw: '', normalized: '' };
  private readonly units = new Map<string, {
    source: ArchiveMemoryUnit;
    keywordStamp: string;
    strong: Array<{ raw: string; norm: string }>;
  }>();

  reset(scope = ''): void {
    this.scope = scope;
    this.units.clear();
  }

  sync(scope: string, sources: ArchiveMemoryUnit[]): void {
    if (scope !== this.scope) this.reset(scope);
    const live = new Set(sources.map(source => source.key));
    for (const key of this.units.keys()) if (!live.has(key)) this.units.delete(key);
    for (const source of sources) {
      const rawList = source.manualKeywords
        ? cleanManualKeywords(source.keywords)
        : cleanProperKeywords([
          ...source.keywords,
          ...(source.extractQuotedTitles === false
            ? []
            : [...source.content.matchAll(/《([^《》\n]+)》/gu)].map(match => match[1]!)),
        ]);
      const keywordStamp = JSON.stringify({ manual: Boolean(source.manualKeywords), rawList });
      const cached = this.units.get(source.key);
      if (cached?.source.content === source.content && cached.keywordStamp === keywordStamp) continue;
      this.units.set(source.key, {
        source,
        keywordStamp,
        strong: rawList.map(raw => ({ raw, norm: normalizeMemoryText(raw) })),
      });
    }
  }

  keywordsOf(key: string): string[] {
    return this.units.get(key)?.strong.map(item => item.raw) ?? [];
  }

  score(key: string, query: string, focus = ''): { score: number; hits: string[] } {
    const unit = this.units.get(key);
    if (!unit) return { score: 0, hits: [] };
    if (query !== this.query.raw) {
      this.query = { raw: query, normalized: normalizeMemoryText(query) };
    }
    const text = this.query.normalized;
    const current = normalizeMemoryText(focus);
    const matched = unit.strong.filter(item => text.includes(item.norm));
    if (matched.length === 0) return { score: 0, hits: [] };
    const hits = matched.map(item => item.raw);
    const focusHits = matched.filter(item => current.includes(item.norm)).length;
    return {
      score: matched.length * 4 + focusHits * 8,
      hits,
    };
  }
}
