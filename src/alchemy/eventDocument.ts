import { AlchemyEventDocumentSchema, type AlchemyEventDocument } from './model.ts';

export interface AlchemyEventSignals {
  prefix: string;
  started: string;
  completed: string;
  failed: string;
  abandoned: string;
  node(id: string): string;
}

export function alchemyEventSignals(artifactId: string): AlchemyEventSignals {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(artifactId)) throw new Error('炼金成果 ID 格式无效');
  const prefix = `eyon.alchemy.${artifactId}.`;
  return {
    prefix, started: `${prefix}started`, completed: `${prefix}completed`, failed: `${prefix}failed`, abandoned: `${prefix}abandoned`,
    node(nodeId: string) {
      if (!/^[a-z][a-z0-9_-]{0,47}$/.test(nodeId)) throw new Error('事件节点 ID 格式无效');
      return `${prefix}node.${nodeId}`;
    },
  };
}

export interface AlchemyEventState {
  status: 'inactive' | 'active' | 'completed' | 'failed' | 'abandoned' | 'invalid';
  /** Valid structural progression, not proof that the narrated action really happened. */
  valid: boolean;
  attainedNodeIds: string[];
  eligibleNodeIds: string[];
  diagnostic: string;
}

/** Reads append order; never initializes or modifies the host's variable array. */
export function inspectAlchemyEventState(document: AlchemyEventDocument, artifactId: string, signals: readonly string[]): AlchemyEventState {
  const doc = AlchemyEventDocumentSchema.parse(document);
  const names = alchemyEventSignals(artifactId);
  return inspect(doc, names, signals);
}

function inspect(doc: AlchemyEventDocument, names: AlchemyEventSignals, signals: readonly string[]): AlchemyEventState {
  const attained: string[] = [];
  const own = Array.isArray(signals) ? signals.filter(signal => typeof signal === 'string' && signal.startsWith(names.prefix)) : [];
  const invalid = (diagnostic: string): AlchemyEventState => ({ status: 'invalid', valid: false, attainedNodeIds: attained, eligibleNodeIds: [], diagnostic });
  if (!Array.isArray(signals)) return invalid('事件信号不是数组');
  if (own.length === 0) return { status: 'inactive', valid: true, attainedNodeIds: [], eligibleNodeIds: [], diagnostic: '' };
  if (own[0] !== names.started) return invalid('缺少玩家明确激活的开始信号');
  const seen = new Set<string>();
  let status: AlchemyEventState['status'] = 'active';
  let pending: 'completed' | 'failed' | undefined;
  for (const signal of own.slice(1)) {
    if (status !== 'active') return invalid('终态之后仍有本事件的新信号');
    if (pending) {
      if (signal !== names[pending]) return invalid('终态节点缺少配套结束信号或顺序不符');
      status = pending;
      pending = undefined;
      continue;
    }
    if (signal === names.abandoned) { status = 'abandoned'; continue; }
    const node = doc.nodes.find(candidate => names.node(candidate.id) === signal);
    if (!node || seen.has(node.id)) return invalid('存在未知、重复或越级终态信号');
    if (!node.requires.every(reference => seen.has(reference)) || node.excludes.some(reference => seen.has(reference))) return invalid('节点前置条件不符或互斥分支同时发生');
    seen.add(node.id); attained.push(node.id);
    if (node.outcome !== 'continue') pending = node.outcome;
  }
  if (pending) return invalid('终态节点尚未写入配套结束信号');
  const eligibleNodeIds = status === 'active' ? doc.nodes.filter(node => !seen.has(node.id) && node.requires.every(reference => seen.has(reference)) && !node.excludes.some(reference => seen.has(reference))).map(node => node.id) : [];
  if (status === 'active' && !eligibleNodeIds.length) return invalid('当前路径无可用节点');
  return { status, valid: true, attainedNodeIds: attained, eligibleNodeIds, diagnostic: '' };
}

// Encode narrative fields even after schema validation, so they cannot create EJS,
// macros, HTML tags, or event protocol delimiters when a host preprocesses again.
function encode(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
}

const RULES = [
  '本事件只呈现当前关口的可用候选；结合本轮真实行动判断条件，本轮最多落实其中一个节点',
  '候选不是已发生事实，不强迫玩家选择，不代写玩家决定、胜利或领取奖励；未满足条件时保留正常剧情，不写事件信号',
  '只在所选节点的内容已在正文中实际发生后，执行该节点列出的后处理；不能一次跳完后续节点',
  '信号只追加、不删除、不覆盖、不重复，不自行构造其他本事件信号；终态不自动发奖或结算 FP',
].join('\n');

function render(doc: AlchemyEventDocument, names: AlchemyEventSignals, state: AlchemyEventState): string {
  if (!state.valid || state.status !== 'active') return '';
  const attained = [names.started, ...state.attainedNodeIds.map(id => names.node(id))];
  const candidates = doc.nodes.filter(node => state.eligibleNodeIds.includes(node.id)).map(node => {
    const updates = [{ op: 'insert', path: '/事件/信号/-', value: names.node(node.id) }];
    if (node.outcome !== 'continue') updates.push({ op: 'insert', path: '/事件/信号/-', value: names[node.outcome] });
    return [
      `当前候选：${encode(node.title)}`,
      `触发条件：${encode(node.condition)}`,
      `待发生内容：${encode(node.content)}`,
      '<!-- SYSTEM_COMMAND_START -->',
      '后处理：仅当本候选在本轮确实完成，在现有 <UpdateVariable> 的 JSON Patch 中按顺序追加以下操作；合并到本轮更新，不另建第二份变量协议',
      JSON.stringify(updates),
      '<!-- SYSTEM_COMMAND_END -->',
    ].join('\n');
  });
  return ['<event>', `因果炼金：${encode(doc.title)}`, `引子：${encode(doc.hook)}`, `本事件已达信号：${JSON.stringify(attained)}`, RULES, ...candidates, '</event>'].join('\n');
}

export function projectAlchemyEvent(document: AlchemyEventDocument, artifactId: string, signals: readonly string[]): string {
  const doc = AlchemyEventDocumentSchema.parse(document);
  const names = alchemyEventSignals(artifactId);
  return render(doc, names, inspect(doc, names, signals));
}

/**
 * Trusted, read-only EJS export. Production uses projectAlchemyEvent, never eval.
 * The literal interpreter below is intentionally plain JS for EJS portability;
 * parity tests exhaust bounded signal permutations, including forged/partial endings.
 */
const EJS_RUNTIME = `
const names = {
  prefix: prefix, started: prefix + 'started', completed: prefix + 'completed',
  failed: prefix + 'failed', abandoned: prefix + 'abandoned',
  node: function(id) { return prefix + 'node.' + id; }
};
const raw = getMessageVar('stat_data.事件.信号', { defaults: [] });
const own = Array.isArray(raw) ? raw.filter(s => typeof s === 'string' && s.startsWith(prefix)) : [];
const seen = new Set();
const attained = [];
let valid = Array.isArray(raw);
let status = own.length === 0 ? 'inactive' : 'active';
let pending = '';
if (own.length && own[0] !== names.started) valid = false;
for (const signal of own.slice(1)) {
  if (!valid) break;
  if (status !== 'active') { valid = false; break; }
  if (pending) {
    if (signal !== names[pending]) { valid = false; break; }
    status = pending; pending = ''; continue;
  }
  if (signal === names.abandoned) { status = 'abandoned'; continue; }
  const node = doc.nodes.find(n => names.node(n.id) === signal);
  if (!node || seen.has(node.id) || !node.requires.every(id => seen.has(id)) || node.excludes.some(id => seen.has(id))) { valid = false; break; }
  seen.add(node.id); attained.push(node.id);
  if (node.outcome !== 'continue') pending = node.outcome;
}
if (pending) valid = false;
const eligible = doc.nodes.filter(n => !seen.has(n.id) && n.requires.every(id => seen.has(id)) && !n.excludes.some(id => seen.has(id)));
if (status === 'active' && !eligible.length) valid = false;
const encode = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\\{/g, '&#123;').replace(/\\}/g, '&#125;');
let rendered = '';
if (valid && status === 'active') {
  const candidates = eligible.map(node => {
    const updates = [{ op: 'insert', path: '/事件/信号/-', value: names.node(node.id) }];
    if (node.outcome !== 'continue') updates.push({ op: 'insert', path: '/事件/信号/-', value: names[node.outcome] });
    return [
      '当前候选：' + encode(node.title),
      '触发条件：' + encode(node.condition),
      '待发生内容：' + encode(node.content),
      '<!-- SYSTEM_COMMAND_START -->',
      '后处理：仅当本候选在本轮确实完成，在现有 <UpdateVariable> 的 JSON Patch 中按顺序追加以下操作；合并到本轮更新，不另建第二份变量协议',
      JSON.stringify(updates),
      '<!-- SYSTEM_COMMAND_END -->'
    ].join('\\n');
  });
  rendered = ['<event>', '因果炼金：' + encode(doc.title), '引子：' + encode(doc.hook), '本事件已达信号：' + JSON.stringify([names.started, ...attained.map(id => names.node(id))]), rules, ...candidates, '</event>'].join('\\n');
}
`;

function literal(value: unknown, pretty = false): string {
  return JSON.stringify(value, null, pretty ? 2 : undefined).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export function compileAlchemyEjs(document: AlchemyEventDocument, artifactId: string): string {
  const doc = AlchemyEventDocumentSchema.parse(document);
  const { prefix } = alchemyEventSignals(artifactId);
  return `<% {\nconst doc = ${literal(doc, true)};\nconst prefix = ${literal(prefix)};\nconst rules = ${literal(RULES)};\n${EJS_RUNTIME}%><%- rendered %><% } %>`;
}

const EDIT_HEADER = '<% {\nconst doc = ';
function editableParts(source: string): { json: string; tail: string } {
  if (typeof source !== 'string' || source.length > 100_000) throw new Error('事件链文本超过安全上限，未保存也未截断');
  if (!source.startsWith(EDIT_HEADER) || source[EDIT_HEADER.length] !== '{') throw new Error('请保留 EJS 外壳，只修改 const doc 中的故事字段');
  let depth = 0, quoted = false, escaped = false;
  for (let i = EDIT_HEADER.length; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return { json: source.slice(EDIT_HEADER.length, i + 1), tail: source.slice(i + 1) };
  }
  throw new Error('const doc 的 JSON 不完整，请检查引号与括号；原稿未改动');
}

/** Parse JSON only. User-edited EJS is never compiled or evaluated as JS. */
export function parseEditedAlchemyEjs(source: string, original: AlchemyEventDocument, artifactId: string): AlchemyEventDocument {
  const parts = editableParts(source);
  if (parts.tail !== editableParts(compileAlchemyEjs(original, artifactId)).tail) throw new Error('运行外壳与进度信号不可改动，请恢复原稿后只编辑 const doc 的故事字段');
  let value: unknown;
  try { value = JSON.parse(parts.json); }
  catch { throw new Error('故事字段不是完整 JSON，请检查双引号、逗号和换行转义；原稿未改动'); }
  const parsed = AlchemyEventDocumentSchema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`事件链未保存：${issue?.path.join('.') || '故事结构'} — ${issue?.message || '格式无效'}`);
  }
  const graph = (doc: AlchemyEventDocument) => doc.nodes.map(({ id, requires, excludes, outcome }) => ({ id, requires, excludes, outcome }));
  if (JSON.stringify(graph(parsed.data)) !== JSON.stringify(graph(original))) throw new Error('节点数量、顺序、ID、前置、互斥与终态不可修改，以免损坏现有进度；可以修改标题、引子、内容和触发条件');
  return parsed.data;
}
