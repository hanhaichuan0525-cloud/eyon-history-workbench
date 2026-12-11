import type { RuinPlace } from '../core/ruinGeography.ts';
import type { RuntimeWorldbookSource } from './contracts.ts';
import { normalizeRetrievalText as normalize } from './index.ts';
import { entityHeadingName, templateIndependentText } from './sourceOwnership.ts';
import { extractEraNames } from './temporal.ts';

export function usesEnvironmentLore(form: string | undefined): boolean {
  return form === '信仰' || form === '仪式' || form === '民俗' || form === '生物' || form === '地点';
}

const sky = /彗星|巨彗|天帷大彗|星环|星群|星座|天星|七曜|星辰|流星|观星|月相|明月|月亮|太阳|日月|日食|月食|极光|极昼|极夜|天体|星象/u;
const weather = /雷暴|雷电|闪电|电光|冬雷|(?:翠|青|碧|绿)雷|暴风雪|风暴|龙卷|台风|骤雨|降雨|暴雨|沙暴|沙尘暴|霜冻|雾潮|干旱|季风|云层|海潮|潮汐|天候|气候/u;
const climate = /春汛|融雪|雨季|旱季|冰期|长冬|换季|季候|冬至|夏至|春分|秋分|气象|天气|天象|天文/u;
const runtimeTitle = /前端.*(?:注入|同步)|天气同步|世界天象总览|气象运行|天象输出/u;

export function isEnvironmentEntry(title: string): boolean {
  return /[【\[](?:天气|天象|气象|气候|星象|天文)[】\]]/u.test(title)
    || (/[【\[]神秘学[】\]]/u.test(title) && sky.test(title))
    || (/[【\[]现象[】\]]/u.test(title) && (sky.test(title) || weather.test(title) || climate.test(title)));
}

// 交叉检查可观测特征和产生的结果。题材或单个泛词仅用于寻找候选。
const featurePatterns = [
  /彗星|巨彗|天帷大彗|彗首|彗尾/u,
  /星环|环带|环状星群|环形星带/u,
  /三色|三层.{0,5}长尾/u,
  /连闪|连续闪耀|接连跃动|连续发亮/u,
  /流星|坠星|落星/u,
  /月相|圆月|满月|新月|月轮|明月/u,
  /太阳|日轮|日出|日落/u,
  /日食|月食|遮(?:日|月)|双月交叠/u,
  /极光|夜空.{0,8}光带/u,
  /永夜|极夜|昼夜倒错|白昼.{0,6}黑夜/u,
  /雷暴|雷电|闪电|电光|翠电|翠雷/u,
  /绿(?:色|芒|光|电)|翠(?:色|雷|电|光)|碧(?:色|雷|光)/u,
  /白花|翠蕾白花/u,
  /(?:催开|催生|促生|苏生|绽放|开花)|(?:花|草木|植物).{0,12}必现/u,
  /霜冻|瞬霜|骤冻|结霜|冰霜/u,
  /风暴|台风|狂风|龙卷/u,
  /海潮|潮汐|海水.{0,8}回流|水位.{0,6}回落/u,
  /魔力涨潮|魔力落潮|魔力潮|源能潮|高浓度魔力/u,
  /细雨|骤雨|暴雨|降雨|雨季/u,
  /大雾|迷雾|浓雾|雾潮/u,
  /干旱|旱季|久无.{0,3}降雨/u,
  /冬至|夏至|春分|秋分|冬至日|夏至日/u,
];
const field = (body: string, keys: string) => new RegExp(
  `^\\s*(?:[-*]\\s*)?(?:${keys})\\s*[:：]\\s*([^\\r\\n]+)`, 'mu',
).exec(body)?.[1]?.trim() ?? '';
const splitScopes = (text: string) => text.split(/[、，,；;／/]/u).map(value => value.trim())
  .filter(value => value && !/^(?:无|暂无|未记载|不限|不详)$/u.test(value));

function simpleNumber(text: string): number {
  if (/^\d+$/u.test(text)) return Number(text);
  const numeral = (value: string) => '一二三四五六七八九'.indexOf(value.replace('两', '二')) + 1;
  const parts = text.split('十');
  return parts.length === 1 ? numeral(parts[0]!) : (numeral(parts[0]!) || 1) * 10 + numeral(parts[1]!);
}

function monthsIn(text: string): number[] {
  const months = new Set<number>();
  const monthPattern = /(?<![\d一二三四五六七八九十])([1-9]\d?|十[一二]?|[一二三四五六七八九])(?:\s*月?\s*[-—–~～至到]\s*(?:次年\s*)?([1-9]\d?|十[一二]?|[一二三四五六七八九]))?\s*月/gu;
  for (const [, rawStart, rawEnd] of text.matchAll(monthPattern)) {
    const start = simpleNumber(rawStart!);
    const end = rawEnd ? simpleNumber(rawEnd) : start;
    if (start > 12 || end > 12) continue;
    const length = (end - start + 12) % 12 + 1;
    for (let offset = 0; offset < length; offset++) months.add((start - 1 + offset) % 12 + 1);
  }
  return [...months];
}

function cycle(text: string): number | undefined {
  const match = text.match(/(?:每(?:隔|过)?|周期(?:为|是|\s*[:：])?)\s*(\d{1,4}|[一二三四五六七八九十两]{1,3})\s*年/u);
  return match ? simpleNumber(match[1]!) : undefined;
}

interface LoreEntry {
  source: RuntimeWorldbookSource;
  name: string;
  aliases: string[];
  body: string;
  places: string[];
  months: number[];
  terrains: string[];
  skyRule: boolean;
}

function readLore(source: RuntimeWorldbookSource): LoreEntry | undefined {
  if (!source.worldbook.enabled || !isEnvironmentEntry(source.title) || runtimeTitle.test(source.title)) return undefined;
  const body = templateIndependentText(source.content).trim();
  if (!body) return undefined;
  const tags = [...source.title.matchAll(/[【\[]([^】\]]+)[】\]]/gu)].map(match => match[1]!.trim());
  const bare = source.title.replace(/[【\[][^】\]]+[】\]]/gu, '').trim();
  const name = entityHeadingName(bare || tags.at(-1) || '');
  if (!name || /^(?:天气|天象|气候|现象|神秘学)$/u.test(name)) return undefined;
  const aliases = [name, ...(source.keywords ?? [])].map(alias => alias.trim()).filter(alias =>
    alias.length >= 2 && !alias.startsWith('/') && !/世界脚本托管|天气同步|天象同步|^(?:天气|天象|气象|气候|季节)$/u.test(alias));
  const places = ['出现大区', '出现子区', '出现城市/区域', '出现城市或区域'].flatMap(key => splitScopes(field(body, key)));
  const months = monthsIn(field(body, '时令|出现月份'));
  return { source, name, aliases, body, places, months, terrains: splitScopes(field(body, '出现地貌|适用地貌')),
    skyRule: tags.includes('神秘学') };
}

export interface EnvironmentLoreMatch {
  sourceId: string;
  name: string;
  aliases: readonly string[];
  kind: 'named' | 'described' | 'theme';
}

/** 只挑候选题名。最终原文、引文和正史资格由正常的主动检索链给出。 */
export function selectEnvironmentLore(input: {
  sources: readonly RuntimeWorldbookSource[];
  direction: string;
  stageDirection: string;
  faithObject?: string;
  customCategory?: string;
  paths: readonly RuinPlace[];
  sample: number;
}): { matches: EnvironmentLoreMatch[]; unavailableNames: string[] } {
  const { sources, paths } = input;
  const direction = input.direction.normalize('NFKC');
  const stage = input.stageDirection.normalize('NFKC');
  const topicSky = /^(?:日月天体|星座天象)$/u.test(input.faithObject ?? '') || input.customCategory === '天象与征兆';
  const topicClimate = input.faithObject === '季候与灾变';
  const wantsSky = sky.test(direction) || topicSky;
  const wantsWeather = weather.test(direction) || climate.test(direction) || topicClimate;
  const terms = featurePatterns.filter(pattern => pattern.test(direction));
  const requestedCycle = cycle(direction);
  const requestedEras = extractEraNames(stage);
  const months = monthsIn(stage);
  const normalizedStage = normalize(stage);
  const geography = paths.filter(place => place.parent && place.name.length >= 2 && normalizedStage.includes(normalize(place.name)));
  const local = geography.filter(place => !geography.some(other => other.path.startsWith(`${place.path}-`)));
  const terrain = ['深海', '雪原', '草原', '森林', '沙漠', '高山', '山地', '海岸'].find(value => stage.includes(value));
  const normalized = normalize(direction);
  const entries = sources.flatMap(source => {
    const entry = readLore(source);
    return entry ? [entry] : [];
  }).sort((left, right) => left.source.sourceId.localeCompare(right.source.sourceId));
  const namedEntries = entries.filter(entry => entry.aliases.some(alias => normalized.includes(normalize(alias))));
  if (!namedEntries.length && !wantsSky && !wantsWeather) return { matches: [], unavailableNames: [] };
  const offset = Math.floor(input.sample * entries.length);
  const ordered = namedEntries.length ? namedEntries : [...entries.slice(offset), ...entries.slice(0, offset)];
  const explicitRegions = local.length ? [] : [...new Set(entries.flatMap(entry => entry.places))]
    .filter(region => region.length >= 2 && !/^(?:各地|全大陆)$/u.test(region) && normalizedStage.includes(normalize(region)));
  const candidates = ordered.flatMap(entry => {
    const named = entry.aliases.some(alias => normalized.includes(normalize(alias)));
    const titleSky = entry.skyRule || /天象层级\s*[:：]\s*星穹/u.test(entry.body) || sky.test(entry.name);
    const haystack = `${entry.name}\n${entry.body}`;
    const overlap = terms.filter(pattern => pattern.test(haystack)).length;
    const period = cycle(entry.body);
    const sameCycle = requestedCycle !== undefined && requestedCycle === period;
    if (!named && requestedCycle && period && !sameCycle) return [];
    const described = overlap >= 2 || (overlap >= 1 && sameCycle);
    const themed = (topicSky && titleSky) || (topicClimate && !titleSky)
      || (entry.skyRule && wantsSky);
    if (!named && !described && !themed) return [];
    if (months.length && entry.months.length && !months.some(month => entry.months.includes(month))) return [];
    const everywhere = entry.places.some(place => /^(?:全大陆|各地)$/u.test(place));
    const hasLocalFit = explicitRegions.some(region => entry.places.includes(region))
      || local.some(place => entry.places.some(region =>
      place.path.split('-').includes(region) || paths.some(candidate =>
        candidate.name === region && candidate.path.startsWith(`${place.path}-`))));
    if ((local.length || explicitRegions.length) && entry.places.length && !everywhere && !hasLocalFit) return [];
    if (terrain && entry.terrains.length && !entry.terrains.some(value => terrain.includes(value) || value.includes(terrain))) return [];
    const recordedEras = extractEraNames(entry.body);
    if (requestedEras.length && recordedEras.length && !requestedEras.some(era => recordedEras.includes(era))) return [];
    const kind = named ? 'named' : described ? 'described' : 'theme';
    const score = (named ? 100 : described ? 30 : 10) + overlap * 7 + Number(sameCycle) * 24
      + Number(hasLocalFit) * 10 + Number(entry.skyRule && topicSky) * 7
      + Number(!recordedEras.length && kind === 'theme') * 4;
    return [{ sourceId: entry.source.sourceId, name: entry.name, aliases: entry.aliases, kind, score } as const];
  }).sort((left, right) => right.score - left.score);
  const byName = new Map<string, EnvironmentLoreMatch>();
  for (const { sourceId, name, aliases, kind } of candidates) {
    if (!byName.has(name)) byName.set(name, { sourceId, name, aliases, kind });
    if (!namedEntries.length && byName.size === 5) break;
  }
  return {
    matches: [...byName.values()],
    unavailableNames: [...new Set(namedEntries.map(entry => entry.name).filter(name => !byName.has(name)))],
  };
}
