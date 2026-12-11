const SINGLE_JSON_FENCE = /^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/iu;
const LINE_TRANSLATION_COMMENT = /(?:^|(?<=\n))[ \t]*<!--\s*(?:ja|en)\s*[:：][\s\S]*?-->[ \t]*\r?\n?/giu;
const INLINE_TRANSLATION_COMMENT = /(?:(?<=[\p{Script=Han}。！？，、；：“”‘’（）《》〈〉【】])[ \t]*)?<!--\s*(?:ja|en)\s*[:：][\s\S]*?-->[ \t]*/giu;

/**
 * 剥离模型同次输出的外语预译草稿注释（`<!-- ja: ... -->` / `<!-- en: ... -->`），
 * 确保只保留最终简体中文译文；保留 `<!-- EYON-TIME-START ... -->` 等系统标记。
 */
export function stripTranslationDraftComments(text: string): string {
  if (!text.includes('<!--')) return text;
  const cleaned = text
    .replace(LINE_TRANSLATION_COMMENT, '')
    .replace(INLINE_TRANSLATION_COMMENT, '');
  return cleaned === text ? text : cleaned.replace(/[ \t]+(?=\r?\n|$)/gu, '');
}

/** 递归清洗解析后 JSON 值中的所有字符串，防止外语草稿与译文并存入库。 */
export function stripTranslationDraftCommentsFromValue<T>(value: T): T {
  if (typeof value === 'string') return stripTranslationDraftComments(value) as T;
  if (Array.isArray(value)) return value.map(item => stripTranslationDraftCommentsFromValue(item)) as T;
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = stripTranslationDraftCommentsFromValue(item);
    }
    return out as T;
  }
  return value;
}

export interface JsonObjectSelector {
  schema: string;
  discriminators?: Record<string, string>;
}

/**
 * 宽容解析单个 JSON 对象：先走严格 parseSingleJsonObject；
 * 仅在尾部轻度截断/围栏未闭合/尾逗号等可修复情况时尝试闭合抢救。
 */
export function parseRecoverableJsonObject(
  raw: string,
  selector?: JsonObjectSelector,
): unknown {
  try {
    return parseSingleJsonObject(raw, selector);
  } catch (strictError) {
    const cleaned = stripLooseJsonFence(raw);
    const cleanedCandidate = removeTrailingCommasOutsideStrings(cleaned);
    if (cleanedCandidate !== cleaned) {
      try {
        return parseSingleJsonObject(cleanedCandidate, selector);
      } catch {
        // 继续尝试尾部未闭合对象抢救。
      }
    }
    const rescued = rescueTruncatedJsonObject(cleanedCandidate);
    if (rescued) {
      try {
        return parseSingleJsonObject(rescued, selector);
      } catch {
        // 抢救结果仍非法，抛回原始严格错误。
      }
    }
    throw strictError;
  }
}

function stripLooseJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const closed = SINGLE_JSON_FENCE.exec(trimmed);
  if (closed) return closed[1].trim();
  const openOnly = /^```(?:json)?[ \t]*\r?\n([\s\S]*)$/iu.exec(trimmed);
  if (openOnly) return openOnly[1].replace(/\r?\n```[ \t]*$/u, '').trim();
  return trimmed;
}

function removeTrailingCommasOutsideStrings(source: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i]!;
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < source.length && /\s/u.test(source[j]!)) j += 1;
      if (j < source.length && (source[j] === '}' || source[j] === ']')) continue;
    }
    out += ch;
  }
  return out;
}

function rescueTruncatedJsonObject(source: string): string | null {
  const firstBrace = source.indexOf('{');
  if (firstBrace < 0) return null;
  let candidate = source.slice(firstBrace).trimEnd();
  if (!candidate) return null;

  const analyze = (text: string) => {
    const stack: string[] = [];
    let inString = false;
    let escaped = false;
    let lastDelimiterOutsideString = -1;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i]!;
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{' || ch === '[') {
        stack.push(ch);
        lastDelimiterOutsideString = i;
      } else if (ch === '}' || ch === ']') {
        if (stack.length) stack.pop();
        lastDelimiterOutsideString = i;
      } else if (ch === ',') {
        lastDelimiterOutsideString = i;
      }
    }
    return { stack, inString, escaped, lastDelimiterOutsideString };
  };

  let state = analyze(candidate);
  if (!state.stack.length && !state.inString) return null;

  if (state.inString) {
    if (state.escaped) candidate = candidate.slice(0, -1);
    candidate += '"';
    state = analyze(candidate);
  }

  // 若末尾停在 "key": 或孤立字符串键值处，回退丢弃半截未完成属性，再补齐栈闭合符。
  const trimmedTail = candidate.trimEnd();
  if (/[:,]\s*$/u.test(trimmedTail) || /,\s*"[^"\\]*(?:\\.[^"\\]*)*"\s*$/u.test(trimmedTail)) {
    if (state.lastDelimiterOutsideString >= 0) {
      candidate = candidate.slice(0, state.lastDelimiterOutsideString + 1);
    }
  }

  candidate = removeTrailingCommasOutsideStrings(candidate).replace(/,\s*$/u, '');
  state = analyze(candidate);
  if (!state.stack.length) return candidate;

  const closing = [...state.stack]
    .reverse()
    .map(open => (open === '{' ? '}' : ']'))
    .join('');
  const closed = removeTrailingCommasOutsideStrings(`${candidate}${closing}`);
  try {
    const parsed = JSON.parse(closed) as unknown;
    return parsed !== null && !Array.isArray(parsed) && typeof parsed === 'object' ? closed : null;
  } catch {
    return null;
  }
}

export function parseSingleJsonObject(
  raw: string,
  selector?: JsonObjectSelector,
): unknown {
  const normalized = raw.trim();
  if (!normalized) {
    throw new Error('API response is empty');
  }

  const fenced = SINGLE_JSON_FENCE.exec(normalized);
  const source = fenced ? fenced[1].trim() : normalized;
  const parsed = parseWholeOrEmbeddedObject(source, selector);

  if (parsed === null || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new Error('API response must be one JSON object');
  }

  return stripTranslationDraftCommentsFromValue(parsed);
}

function parseWholeOrEmbeddedObject(
  source: string,
  selector?: JsonObjectSelector,
): unknown {
  try {
    return JSON.parse(source) as unknown;
  } catch (wholeError) {
    const scan = scanTopLevelJsonObjects(source);
    const parsedObjects = scan.objects.flatMap(candidate => {
      try {
        const parsed: unknown = JSON.parse(candidate);
        return parsed !== null && !Array.isArray(parsed) && typeof parsed === 'object'
          ? [parsed]
          : [];
      } catch {
        return [];
      }
    });

    if (scan.hasUnclosedObject) {
      throw new Error('API response contains an incomplete JSON object (outer object was not closed)');
    }
    if (parsedObjects.length === 1) return parsedObjects[0];
    if (parsedObjects.length > 1) {
      const matching = selector
        ? parsedObjects.filter(value => matchesSelector(value, selector))
        : [];
      if (matching.length) {
        // Models sometimes emit a draft/example before the corrected final object.
        // Contract identity makes choosing the last matching object deterministic.
        return matching[matching.length - 1];
      }
      throw new Error(
        `API response contains multiple JSON objects (${describeObjectIdentities(parsedObjects)})`,
      );
    }
    throw wholeError;
  }
}

function describeObjectIdentities(values: unknown[]): string {
  const identities = values.slice(0, 6).map((value, index) => {
    const record = value as Record<string, unknown>;
    const fields = ['schema', 'requestId', 'candidateKey']
      .flatMap(key => typeof record[key] === 'string' && record[key]
        ? [`${key}=${truncateIdentity(String(record[key]))}`]
        : []);
    const keys = Object.keys(record).slice(0, 5).join('|');
    return `#${index + 1}{${fields.length ? fields.join(',') : `keys=${keys || 'none'}`}}`;
  });
  const suffix = values.length > identities.length ? `,+${values.length - identities.length}` : '';
  return `count=${values.length}; ${identities.join(' ')}${suffix}`;
}

function truncateIdentity(value: string): string {
  return value.length > 48 ? `${value.slice(0, 45)}...` : value;
}

function matchesSelector(value: unknown, selector: JsonObjectSelector): boolean {
  if (value === null || Array.isArray(value) || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  if (record.schema !== selector.schema) return false;
  return Object.entries(selector.discriminators ?? {}).every(
    ([key, expected]) => record[key] === expected,
  );
}

function scanTopLevelJsonObjects(source: string): {
  objects: string[];
  hasUnclosedObject: boolean;
} {
  const results: string[] = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (depth === 0) {
      if (character === '{') {
        start = index;
        depth = 1;
      }
      continue;
    }
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }
    if (character === '"') {
      inString = true;
    } else if (character === '{') {
      depth += 1;
    } else if (character === '}') {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        results.push(source.slice(start, index + 1));
        start = -1;
      }
    }
  }
  return {
    objects: results,
    hasUnclosedObject: depth > 0,
  };
}
