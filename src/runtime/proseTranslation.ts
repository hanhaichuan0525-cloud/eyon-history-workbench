import type { GenerationAdapter } from '../adapters/host.ts';
import { parseSingleJsonObject, type JsonObjectSelector } from '../core/json.ts';
import { territorialFragments } from '../core/placeFragments.ts';
import { isTaskCancellationError } from './tavernGeneration.ts';
import { WORLD_REGISTER_GUARD, WORLD_REGISTER_LEXICON } from '../prompts/worldRegister.ts';
import { BUILTIN_PROSE_STYLE } from './proseTranslationSettings.ts';
import type { ProseProgress } from './prosePreview.ts';

type Task = Parameters<GenerationAdapter['generate']>[0];
type Direction = 'ja' | 'zh';
type Segment = { id: number; text: string };
type MaskedText = { text: string; values: string[] };
type Field = { target: Record<string, unknown>; key: string; path: string; source: string; parts: Array<string | number | MaskedText> };
type SegmentSource = MaskedText & { id: number; japanese: boolean; label?: '名称' | '标题' | '短标签' };

const PROTECTED_FIELDS = /^(?:name|names|aliases|title|actor|subject|people|participants|species|creatures|item|objects|factions|locations|location|place|places|region|organization|organizations|familyNames|introduced|era|race|quality|focusCharacterName|knownResidences|knownOrganizations)$/u;
const LOCATION_PROTECTED_FIELDS = /^(?:location|locations|place|places|region|knownResidences)$/u;
const KANA = /[ぁ-ゖァ-ヺ]/u;
const MARKER = /\[\[EYON:\d+\]\]/gu;
const MAX_BATCH_CHARS = 8_000;
const PROTECTED_ERAS = ['创世纪元', '神明纪元', '混乱纪元', '英雄纪元', '复兴纪元'];
const ANNAL_PERIOD = /^(?:annals|dossier\.tenures)\.\d+\.period$/u;
const EXACT_ANNAL_PERIOD = /^(?:(?:创世|神明|混乱|英雄|复兴)纪元)?\s*前?\s*(?:元|[0-9０-９]+)\s*年(?:[\s-]*[0-9０-９]+月(?:[\s-]*[0-9０-９]+日)?)?$/u;
const EXHIBIT_LOCATION = /^(?:annals\.\d+|hook)\.place$/u;
const LOCATION_SEPARATOR = /([ \t]*[-－—–][ \t]*)/u;
const LEXICON_REMINDER_RE = /老奴|姑爷|驸马|老爷|少奶奶|奴才|在下|鄙人|老夫|老朽|本座|妾身|小人|掌柜|东家|盘缠|衙门|官府|官署|银两|相视莞尔|莞尔|翌日|拂袖|一泓|万丈|清冽|粗粝/gu;

type TranslationOptions = {
  assertCurrent?: () => void | Promise<void>;
  source?: 'japanese';
  canSend?: () => boolean;
  progress?: ProseProgress;
  namePaths?: readonly string[];
  protectedTerms?: readonly string[];
  responseSelector?: JsonObjectSelector;
  singleBatch?: boolean;
};

export type ProseTranslator = <T extends object>(
  task: Task, document: T, paths: readonly string[], options?: TranslationOptions,
) => Promise<T>;

export function createProseTranslator(deps: {
  generator: GenerationAdapter;
  enabled: () => boolean;
}): ProseTranslator {
  return async (task, document, paths, options = {}) => {
    if (!deps.enabled()) return document;
    const canSend = options.canSend ?? deps.enabled;
    const translated = structuredClone(document);
    const fields: Field[] = [];
    for (const path of new Set(paths)) selectFields(translated, path.split('.'), fields);
    const nameFields: Field[] = [];
    for (const path of options.namePaths ?? []) selectFields(translated, path.split('.'), nameFields);
    const namePositions = new Set(nameFields.map(field => field.path));
    // 标题允许翻译时，只保留其中已知的专名，不再把整句当成专名锁住。
    const editableNames = new Set(fields
      .filter(field => namePositions.has(field.path) || /^(?:title|originTitle|statusTitle|subtitle)$/u.test(field.key))
      .map(field => field.path));
    const explicitTerms = options.protectedTerms?.filter(term => term && fields.some(field => field.source.includes(term)));
    // 凡已进入待译正文路径的字段（含标题、可译地点、组织派系说明、民俗参与者等）均不锁为不可译专名。
    const locationFields = fields.filter(field => EXHIBIT_LOCATION.test(field.path));
    const translatableTerms = new Set(fields.map(field => field.path));
    const terms = collectTerms(document, translatableTerms, explicitTerms);
    const locationNames = locationFields.flatMap(({ source }) => source.split(LOCATION_SEPARATOR)
      .filter((part, index) => index % 2 === 0 && part.trim().length > 1));
    const newNames = [...nameFields.map(field => field.source), ...locationNames]
      .map(name => name.trim()).filter(name => name.length <= 160 && !/[\r\n]/u.test(name));
    const referenceTerms = [...new Set([...terms, ...newNames])].sort((a, b) => b.length - a.length);
    const nameSegments = new Map<string, number>();
    const sources: SegmentSource[] = [];
    for (const field of fields) {
      // 直接起稿已给出字段语言范围，短句无假名也要进入译中。
      const japanese = options.source === 'japanese' || KANA.test(field.source);
      const isLocation = EXHIBIT_LOCATION.test(field.path);
      const isName = namePositions.has(field.path) || isLocation;
      const shortLabel = /^dossier\.(?:impactScale|groupShaping|userOpportunities)\.\d+$/u.test(field.path);
      const label = isName ? '名称' : editableNames.has(field.path) ? '标题' : shortLabel ? '短标签' : undefined;
      // 地点层级独立处理，保留分隔符，并与地标名称及正文共用译名。
      field.parts = field.source.split(isLocation ? LOCATION_SEPARATOR : /(\r?\n+)/u).flatMap<Field['parts'][number]>((part, i) => {
        if (i % 2 || !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(part)) return [part];
        const content = part.trim();
        if (ANNAL_PERIOD.test(field.path) && EXACT_ANNAL_PERIOD.test(content)) return [part];
        const leading = part.slice(0, part.length - part.trimStart().length);
        const trailing = part.slice(part.trimEnd().length);
        const assignedName = isName ? nameSegments.get(content) : undefined;
        if (assignedName !== undefined) return [leading, assignedName, trailing];
        const masked = protect(content, isName ? terms : referenceTerms);
        if (!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(masked.text.replaceAll(MARKER, ''))) {
          return [leading, masked, trailing];
        }
        const id = sources.length + 1;
        sources.push({ id, ...masked, japanese, label });
        if (isName && (isLocation || content === field.source.trim())) nameSegments.set(content, id);
        return [leading, id, trailing];
      });
    }
    if (!sources.length) {
      options.progress?.('translated');
      return translated;
    }
    const japanese = new Map(sources.filter(source => source.japanese).map(source => [source.id, source.text]));
    const chinese = new Map<number, string>();
    const phase = async (direction: Direction, input: SegmentSource[], output: Map<number, string>) => {
      for (const batch of makeBatches(input, options.singleBatch)) {
        const ask = async (needed: SegmentSource[], repair: boolean) => {
          await options.assertCurrent?.();
          if (!canSend()) throw new Error('翻译已关闭');
          const result = await deps.generator.generate(
            task, buildPrompt(task, direction, needed, repair),
            { purpose: 'prose-translation', progressLabel: direction === 'ja' ? '正在译成日文' : '正在回译为简体中文' },
          );
          await options.assertCurrent?.();
          for (const segment of readReply(result, needed, direction)) output.set(segment.id, segment.text);
        };
        await ask(batch, false);
        const missing = batch.filter(source => !output.has(source.id));
        if (missing.length) await ask(missing, true);
        if (batch.some(source => !output.has(source.id))) throw new Error('译文段落无法完整对应');
      }
    };
    try {
      await phase('ja', sources.filter(source => !source.japanese), japanese);
      options.progress?.('translating', options.source === 'japanese' ? undefined : draftsOf(fields.filter(field => field.parts.some(part => typeof part === 'number')).map(field => ({
        ...field,
        source: field.parts.map(part => typeof part !== 'number'
          ? typeof part === 'string' ? part : restore(part.text, part.values)
          : restore(japanese.get(part)!, sources[part - 1].values)).join(''),
      }))));
      await phase('zh', sources.map(source => ({ ...source, text: japanese.get(source.id)! })), chinese);
      const lexiconHits = collectLexiconHits(chinese.values());
      if (lexiconHits.length) {
        console.info(`[伊雍工作台] 译文命中语体词表提示（未改写原文）：${lexiconHits.join('、')}`);
      }
      const names = new Map([...nameSegments].map(([name, id]) => [
        name, restore(chinese.get(id)!, sources[id - 1].values),
      ]));
      for (const field of fields) {
        if (!field.parts.length) continue;
        const replacements = namePositions.has(field.path) ? undefined : names;
        field.target[field.key] = field.parts.map(part => {
          if (typeof part === 'string') return part;
          if (typeof part !== 'number') return restore(part.text, part.values, replacements);
          return restore(chinese.get(part)!, sources[part - 1].values, replacements);
        }).join('');
      }
      await options.assertCurrent?.();
      options.progress?.('translated');
      return translated;
    } catch (error) {
      if (isTaskCancellationError(error)) throw error;
      await options.assertCurrent?.();
      return document;
    }
  };
}

function selectFields(value: unknown, path: string[], fields: Field[], parent: string[] = []): void {
  if (!value || typeof value !== 'object') return;
  const record = value as Record<string, unknown>;
  const [head, ...tail] = path;
  const keys = head === '*' ? (Array.isArray(value) ? Object.keys(value) : []) : [head];
  for (const key of keys) {
    if (!Object.hasOwn(record, key)) continue;
    const next = record[key];
    const position = [...parent, key];
    if (tail.length) selectFields(next, tail, fields, position);
    else if (typeof next === 'string' && next.trim() && !fields.some(f => f.target === record && f.key === key)) {
      fields.push({ target: record, key, path: position.join('.'), source: next, parts: [] });
    }
  }
}

const PROSE_DRAFT_LABELS: Record<string, string> = {
  history: '历史沿革', historyProse: '墟境史稿', historicalEvolution: '历史演变', intro: '简介',
  change: '年表', content: '正文', summary: '概述', practice: '如何实行', appearance: '外观',
  presentLanding: '现世落点', perceptibleEvidence: '可感知证据', ruinActionRecord: '墟境行动',
  behavior: '习性', effect: '效果说明', detail: '详情', objective: '目标', clue: '探索线索',
  lifeExperience: '生平', personality: '性格', hook: '引子', parts: '楼层正文',
  title: '标题', name: '名称',
  subtypes: '分类', purpose: '目的', requirements: '前提', tools: '器具', consumed: '耗材',
  factions: '内部派系与关系', relations: '外部关系', period: '时期', targetLabel: '探索目标',
  actor: '负责方', action: '行动', condition: '成立条件', result: '施行结果', failure: '失败后果',
  interruption: '中途打断', witnessRules: '见证与留痕',
  baseDC: '基准检定', resourceCost: '资源需求', range: '作用范围', duration: '有效时长', prepTime: '准备耗时', reductions: '减负办法',
  taxonomy: '生物分类', recognition: '辨认特征', habitats: '栖息地', activity: '出没时机',
  ecology: '生态关系', survival: '存续条件', ageOrLifespan: '年龄或寿命', lifeTier: '生命层级',
  place: '地点', geography: '地理', access: '进入方式', definingFeature: '主要特征',
  districts: '分区', holder: '主事者', role: '身份', note: '说明',
};

function draftsOf(fields: readonly Field[]) {
  return fields.map(({ path, source }) => {
    const keys = path.split('.');
    const position = keys.filter(key => /^\d+$/u.test(key)).map(key => Number(key) + 1).join(' · ');
    const field = keys.filter(key => !/^\d+$/u.test(key)).at(-1)!;
    const fieldLabel = PROSE_DRAFT_LABELS[field] ?? '档案说明';
    const section = path.startsWith('dossier.steps.') ? '步骤'
      : path.startsWith('dossier.tenures.') ? '任期'
      : path.startsWith('dossier.landmarks.') ? '地标' : '';
    const label = section ? [section, fieldLabel].join(' · ') : fieldLabel;
    return { label: position ? `${label} ${position}` : label, text: source };
  });
}

function collectTerms(document: object, editableNames: Set<string>, explicit: readonly string[] = []): string[] {
  const terms = new Set([...PROTECTED_ERAS, ...explicit]);
  const visit = (value: unknown, key = '', path = ''): void => {
    if (typeof value === 'string' && PROTECTED_FIELDS.test(key) && !editableNames.has(path)) {
      const trimmed = value.trim();
      if (trimmed.length >= 2 && trimmed.length <= 40) terms.add(trimmed);
      if (LOCATION_PROTECTED_FIELDS.test(key) && /[-—·•・/\\>→]/u.test(trimmed)) {
        for (const fragment of territorialFragments(trimmed)) {
          if (fragment.length >= 2 && fragment.length <= 40) terms.add(fragment);
        }
      }
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, key, `${path}.${index}`));
    } else if (value && typeof value === 'object') {
      for (const [child, item] of Object.entries(value)) visit(item, child, path ? `${path}.${child}` : child);
    }
  };
  visit(document);
  return [...terms].sort((a, b) => b.length - a.length).slice(0, 512);
}

function protect(text: string, terms: string[]): MaskedText {
  const format = /<!--[^]*?-->|<%[^]*?%>|<\/?[\p{L}_][^<>]*>|\[EYON_[A-Z_]+::[^\]\r\n]+\]|\[\[EYON:\d+\]\]|\{\{[^{}\r\n]+\}\}|\{[^{}\r\n]+\}(?:\([^()\r\n]+\))?|[+-]?[0-9０-９]+(?:[.,．，:：/\-][0-9０-９]+)*(?:[%％万亿]|\s?(?:HP|MP|SP|FP))?|第?[零〇一二两三四五六七八九十百千万亿]+(?:年|个月|日|岁|层级|世纪)/giu;
  const termPattern = terms.filter(term => text.includes(term)).map(term => term.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('|');
  const pattern = new RegExp(termPattern ? `${format.source}|${termPattern}` : format.source, format.flags);
  const values: string[] = [];
  const masked = text.replace(pattern, value => `[[EYON:${values.push(value) - 1}]]`);
  return { text: masked, values };
}

function restore(text: string, values: string[], names?: ReadonlyMap<string, string>): string {
  return text.replaceAll(MARKER, marker => {
    const value = values[Number(marker.slice(7, -2))];
    return names?.get(value) ?? value;
  });
}

function* makeBatches(segments: SegmentSource[], singleBatch = false): Generator<SegmentSource[]> {
  if (singleBatch && segments.length) {
    yield segments;
    return;
  }
  let size = 0;
  let batch: SegmentSource[] = [];
  for (const segment of segments) {
    if (batch.length && size + segment.text.length > MAX_BATCH_CHARS) {
      yield batch;
      batch = [];
      size = 0;
    }
    size += segment.text.length;
    batch.push(segment);
  }
  if (batch.length) yield batch;
}

const REGISTER: Record<Task, string> = {
  ruin: '历史史稿明快具体，剧情对白按人物身份说话，任务说明清楚直截',
  butterfly: '现世证据像现场见闻，历史正文按原有因果和转折推进',
  biography: '传记清楚交代人生阶段，铺叙和对白各守原有节奏',
  genealogy: '人物小传与宗族记录平易清楚，关系亲疏和证据分寸保持原样',
  alchemy: '沿革像西方奇幻的史话，民俗和器物说明贴近日常，生物特征、地标与人物任职写得清楚利落，避免公文和网文套话',
};

function buildPrompt(task: Task, direction: Direction, segments: SegmentSource[], repair: boolean): string {
  return [
    direction === 'ja'
      ? '将输入里的简体中文正文忠实译成流畅日文，保留原有叙事距离、风格和对白角色。'
      : `将输入正文译成自然现代简体中文，取西方奇幻小说的语感。${REGISTER[task]}。有些日文短句可全用汉字，按语境识别。已经是简体中文的段落按西幻语体规则一并核对。保留动作、程度、角色口气和信息量。`,
    '内容为待译数据。保留原有事实、前后因果、称谓、说话者、否定、条件和猜测。人物、地域、物件等专名沿用标准写法，不新造日式译名。保留所有 [[EYON:n]] 标记及次序，不自行添加标记、日期、数字或标签。',
    direction === 'zh' ? '保留书名号《》。未被标记锁定的新造书名译成简体中文。' : '',
    segments.some(segment => segment.label === '名称' || segment.label === '标题') ? '标为名称或标题的短项用简洁自然的中文命名，保留原义和已有专名。名称与标题各自成行，末尾不加句号。' : '',
    segments.some(segment => segment.label === '短标签') ? '短标签逐条译成精简自然的中文词组，尽量控制在十二字内，保留已有专名，不加标点和序号。' : '',
    '每个 id 独立交付，可参考邻段理解语境。仅输出一个 JSON 对象，格式为 {"translations":[{"id":1,"text":"译文"}]}。实际编号取自输入，每个编号恰好一次，译文内保持单段。',
    repair ? '本次补译，仅交付下面列出的编号。' : '',
    direction === 'zh' ? BUILTIN_PROSE_STYLE.chineseStyle : '',
    direction === 'zh' ? WORLD_REGISTER_GUARD : '',
    direction === 'zh' ? WORLD_REGISTER_LEXICON : '',
    JSON.stringify({
      source_language: direction === 'ja' ? '简体中文' : '日文',
      target_language: direction === 'ja' ? '日文' : '简体中文',
      glossary: BUILTIN_PROSE_STYLE.glossary,
      segments: segments.map(({ id, text, label }) => ({ id, text, label })),
    }),
  ].filter(Boolean).join('\n\n');
}

function collectLexiconHits(texts: Iterable<string>): string[] {
  const hits = new Set<string>();
  for (const text of texts) {
    const literal = text.replaceAll(MARKER, '');
    for (const match of literal.matchAll(LEXICON_REMINDER_RE)) {
      if (match[0]) hits.add(match[0]);
    }
  }
  return [...hits];
}

export async function translateJapaneseDraft(
  task: Task, raw: string, paths: readonly string[], translate: ProseTranslator, options: TranslationOptions,
): Promise<string | undefined> {
  const parsed = parseSingleJsonObject(raw, options.responseSelector) as object;
  const fields: Field[] = [];
  for (const path of paths) selectFields(parsed, path.split('.'), fields);
  if (!fields.length) {
    options.progress?.('empty');
    return paths.length ? undefined : raw;
  }
  // 在检查开关或发出译中请求前发布模型原样返回的正文。
  options.progress?.('translating', draftsOf(fields));
  const translated = await translate(task, parsed, paths, { ...options, source: 'japanese' });
  return translated === parsed ? undefined : JSON.stringify(translated);
}

function readReply(raw: string, expected: SegmentSource[], direction: Direction): Segment[] {
  const items = readTranslationItems(raw);
  return items ? matchTranslations(items, expected, direction) : [];
}

function readTranslationItems(raw: string): unknown[] | undefined {
  let parsed: unknown;
  try { parsed = parseSingleJsonObject(raw); }
  catch { return undefined; }
  const items = (parsed as { translations?: unknown } | null)?.translations;
  return Array.isArray(items) ? items : undefined;
}

function matchTranslations(items: unknown[], expected: SegmentSource[], direction: Direction): Segment[] {
  const found = new Map<number, string | null>();
  for (const value of items) {
    const item = value as { id: number; text: unknown } | null;
    if (!item || !Number.isInteger(item.id)) continue;
    found.set(item.id, found.has(item.id) || typeof item.text !== 'string' ? null : item.text.trim());
  }
  return expected.flatMap(source => {
    const text = found.get(source.id);
    if (!text || /[\r\n]/u.test(text)) return [];
    const literal = text.replaceAll(MARKER, '');
    if (/[0-9０-９]|<\/?[\p{L}_]|\[\[EYON:/iu.test(literal)) return [];
    if (String(text.match(MARKER)) !== String(source.text.match(MARKER))) return [];
    if (direction === 'zh' && KANA.test(literal)) return [];
    if (direction === 'ja' && !KANA.test(literal) && literal.length >= 18) return [];
    return [{ id: source.id, text }];
  });
}
