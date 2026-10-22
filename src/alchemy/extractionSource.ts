/** A disposable reading view, never a replacement for the frozen original. */
export interface AlchemyEvidence {
  id: string;
  kind: 'story' | 'outcome' | 'context';
  text: string;
  start: number;
  end: number;
}
export interface AlchemyExtractionSource {
  segments: AlchemyEvidence[];
  formatting: Array<{ after: string | null; text: string }>;
  blocked: Array<{ start: number; end: number }>;
  omittedTags: string[];
}
type Mode = AlchemyEvidence['kind'] | 'excluded';
const modes = new Map<string, Mode>([
  ...['eyon', 'updatevariable', 'jsonpatch', 'analysis', 'summary', 'recorder_after_format', 'script', 'style', 'think', 'thinking'].map(name => [name, 'excluded'] as const),
  ['tp', 'context'], ['title_notice', 'outcome'],
]);
const boundaries = new Set(['recorder_output', 'recorder_body', 'gametxt']);
// A text tokenizer, NOT an HTML renderer. Quoted '>' attributes, custom tag names,
// comments and CDATA are handled without DOM parsing or executing source content.
const tags = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?\]\]>|<\/?([\p{L}_][\p{L}\p{N}_:.-]*)(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/gu;

export function prepareAlchemyExtractionSource(sourceText: string): AlchemyExtractionSource {
  if (sourceText.length > 250_000) throw new Error('原文超过单次提取上限；没有截断原文，请选择较小的完整材料');
  const result: AlchemyExtractionSource = { segments: [], formatting: [], blocked: [], omittedTags: [] };
  const omitted = new Set<string>();
  const stack: Array<{ name: string; mode: Mode }> = [];
  const mode = () => stack.at(-1)?.mode ?? 'story';
  const block = (start: number, end: number) => {
    if (end <= start) return;
    const previous = result.blocked.at(-1);
    if (previous && previous.end === start) previous.end = end;
    else result.blocked.push({ start, end });
  };
  const append = (start: number, end: number) => {
    const kind = mode();
    if (kind === 'excluded' || kind === 'context') block(start, end);
    if (kind === 'excluded') return;
    // Clause-sized handles allow separate causes and responses in one sentence.
    // Long unpunctuated passages are partitioned, not clipped or rewritten.
    for (const match of sourceText.slice(start, end).matchAll(/[^\r\n。！？!?，,；;]+[。！？!?，,；;]*[”’」』）》】]*|[。！？!?，,；;]+[”’」』）》】]*/gu)) {
      const leading = match[0].length - match[0].trimStart().length;
      let from = start + match.index! + leading;
      const until = start + match.index! + match[0].trimEnd().length;
      while (from < until) {
        let to = Math.min(from + 6000, until);
        if (to < until && /[\uD800-\uDBFF]/u.test(sourceText[to - 1]!)) to--;
        result.segments.push({ id: `s${result.segments.length + 1}`, kind, text: sourceText.slice(from, to), start: from, end: to });
        from = to;
      }
    }
  };
  let cursor = 0;
  for (const match of sourceText.matchAll(tags)) {
    const start = match.index!, end = start + match[0].length;
    append(cursor, start);
    const name = match[1]?.toLowerCase();
    if (match[0].startsWith('<![CDATA[')) {
      append(start + 9, end - 3);
    } else if (!name) {
      block(start, end); // Comments are not observed narrative.
    } else {
      const own = modes.get(name);
      // Preserve speaker/location/name attributes as inert context, not as new
      // fact handles. Unknown inline tags must not make a continuous quote fail.
      if (!own && !boundaries.has(name) && mode() !== 'excluded') result.formatting.push({ after: result.segments.at(-1)?.id ?? null, text: match[0] });
      if (mode() === 'excluded' || mode() === 'context' || own === 'excluded' || own === 'context') block(start, end);
      if (own === 'excluded') omitted.add(name);
      if (match[0].startsWith('</')) {
        let index = stack.length - 1;
        while (index >= 0 && stack[index]!.name !== name) index--;
        if (index >= 0) stack.length = index;
      } else if ((own || boundaries.has(name)) && !/\/\s*>$/u.test(match[0])) {
        // Unknown wrappers are transparent, including unclosed ones. They cannot
        // hide a later passage or force the caller to recognize another dialect.
        const inherited = mode();
        stack.push({ name, mode: inherited === 'excluded' ? inherited : own ?? inherited });
      }
    }
    cursor = end;
  }
  append(cursor, sourceText.length);
  result.omittedTags = [...omitted];
  return result;
}

/** Legacy quote responses remain supported, but not quotations of analysis or
 * updates. Find ALL occurrences so a repeated phrase in a later story still works. */
export function findAlchemyQuote(sourceText: string, material: AlchemyExtractionSource, quote: string): number {
  if (!quote.trim()) return -1;
  let position = sourceText.indexOf(quote);
  while (position >= 0) {
    const end = position + quote.length;
    if (!material.blocked.some(range => range.start < end && range.end > position)
      && material.segments.some(segment => segment.kind !== 'context' && segment.start < end && segment.end > position)) return position;
    position = sourceText.indexOf(quote, position + 1);
  }
  return -1;
}
