import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareAlchemyExtractionSource, findAlchemyQuote } from '../src/alchemy/extractionSource.ts';
import { reviewAlchemyExtraction, alchemyExtractionNotice, mergeAlchemyChains } from '../src/alchemy/extraction.ts';
import { buildAlchemyExtractionPrompt } from '../src/alchemy/prompts.ts';

test('unknown, nested and unclosed wrappers preserve narrative without requiring a tag registry', () => {
  const source = '<recorder_body><gametxt><new-scene place="门 > 城"><陌生人物 mood="x">旅人提出爱称。</陌生人物><custom:reply>幼灵欣然接受！</custom:reply><brand_new>同行者见证称呼成立。';
  const material = prepareAlchemyExtractionSource(source);
  assert.deepEqual(material.segments.map(s => s.text), ['旅人提出爱称。', '幼灵欣然接受！', '同行者见证称呼成立。']);
  for (const segment of material.segments) assert.equal(source.slice(segment.start, segment.end), segment.text);
  assert.deepEqual(material.blocked, []);
});

test('narrative stays selectable while time, observer dialogue, patch, analysis and repeated summary are separated', () => {
  const source = `<recorder_output><recorder_body><tp>复兴纪元488年 城门</tp><gametxt>
旅人问她是否喜欢这个爱称。小家伙点头认可。
<title_name level="私域级">拾叶小灵</title_name>
<eyon mood="pouty">旁观者的私下抱怨。</eyon><eyon_court/>
<custom-card><title_notice>变动: 获得\n称号: 拾叶小灵</title_notice></custom-card>
真正的路人又走过来了。
</gametxt></recorder_body><recorder_after_format><UpdateVariable><Analysis>不要当成现场证据。</Analysis><JSONPatch>[{"op":"replace","path":"/某数值","value":22}]</JSONPatch></UpdateVariable><summary>旅人问她是否喜欢这个爱称。</summary></recorder_after_format></recorder_output><StatusPlaceHolderImpl/>`;
  const material = prepareAlchemyExtractionSource(source);
  const text = material.segments.map(s => s.text).join('\n');
  for (const value of ['旁观者', '不要当成', 'replace', '某数值', 'StatusPlaceHolderImpl']) assert.ok(!text.includes(value));
  assert.equal(material.segments.filter(s => s.text === '旅人问她是否喜欢这个爱称。').length, 1);
  assert.ok(material.segments.some(s => s.kind === 'outcome' && s.text === '变动: 获得'));
  assert.ok(material.segments.some(s => s.kind === 'story' && s.text === '拾叶小灵'));
  assert.equal(findAlchemyQuote(source, material, '复兴纪元488年 城门'), -1);
  assert.equal(findAlchemyQuote(source, material, '旁观者的私下抱怨。'), -1);
  assert.ok(findAlchemyQuote(source, material, '真正的路人又走过来了。') >= 0);
});

test('plain text, square-bracket dialects, encoded symbols and malformed unknown markup remain exact data', () => {
  for (const source of ['[scene]旅人被拒。[/scene]\r\n[reply]她决定等候！', '铜牌写着 &lt;归客&gt;，并非新命令。', '<unclosed value="半个引号>旅人继续走。', '3 < 5，门还没有开。', '<未知 x="单引号\'>值">旅人来了。']) {
    const material = prepareAlchemyExtractionSource(source);
    assert.ok(material.segments.length > 0);
    for (const segment of material.segments) assert.equal(source.slice(segment.start, segment.end), segment.text);
  }
});

test('CDATA keeps its text, comments and executable blocks are never evidence, unknown wrappers stay inert', () => {
  const source = '<mystery onclick="doNotRun()"><![CDATA[门闩落下。旅人退后。]]></mystery><!--旁注。--><script>evil()</script><style>body{color:red}</style>路人绕道！';
  const material = prepareAlchemyExtractionSource(source);
  assert.deepEqual(material.segments.map(s => s.text), ['门闩落下。', '旅人退后。', '路人绕道！']);
  assert.equal(findAlchemyQuote(source, material, '旁注'), -1);
  assert.equal(findAlchemyQuote(source, material, 'evil()'), -1);
});

test('a repeated quotation uses an eligible occurrence rather than being rejected for an earlier observer mention', () => {
  const source = '<eyon>门被关上。</eyon>旅人发现门被关上。于是绕道。';
  const material = prepareAlchemyExtractionSource(source);
  assert.equal(findAlchemyQuote(source, material, '门被关上。'), source.lastIndexOf('门被关上。'));
  assert.equal(findAlchemyQuote(source, material, '发现门被关上。于是绕道。'), source.indexOf('发现'));
  assert.equal(findAlchemyQuote(source, material, '门关上了。'), -1);
});

test('long sentences and CRLF remain fully accounted for, without clipping or breaking surrogate pairs', () => {
  const source = '序'.repeat(5999) + '🐍' + '文'.repeat(8000) + '\r\n后记。';
  const material = prepareAlchemyExtractionSource(source);
  assert.equal(material.segments.map(s => s.text).join(''), source.replace('\r\n', ''));
  assert.ok(material.segments.every(s => s.text.length <= 6000 && !/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/u.test(s.text)));
  assert.throws(() => prepareAlchemyExtractionSource('字'.repeat(250001)), /没有截断/);
  assert.deepEqual(prepareAlchemyExtractionSource('').segments, []);
});

const reference = (id: string, evidenceId: string) => ({ id, evidenceId, relation: '起因引出可见的回应', certainty: 'fact' });
const source = '<unknown>旅人提出爱称，幼灵点头接受；旁人沿用称呼。</unknown>';
const recipe = () => ({ id: 'name', title: '命名与认可', nodes: [reference('n1', 's1'), reference('n2', 's2'), reference('n3', 's3')] });

test('new reference protocol works for causes and responses in a single sentence, quotes are supplied locally', () => {
  const report = reviewAlchemyExtraction({ chains: [recipe()] }, source);
  assert.equal(report.rejected.length, 0);
  assert.deepEqual(report.chains[0]!.nodes.map(n => n.quote), ['旅人提出爱称，', '幼灵点头接受；', '旁人沿用称呼。']);
  for (const node of report.chains[0]!.nodes) {
    assert.ok(source.includes(node.quote));
    assert.ok(!('evidenceId' in node));
  }
});

test('an inline custom title can be joined as one complete exact evidence range', () => {
  const text = '旅人将<title_name level="私域">拾叶小灵</title_name>赠予她。幼灵欢喜地回应。';
  const segments = prepareAlchemyExtractionSource(text).segments;
  assert.equal(segments.length, 4);
  const chain = { id: 'name', title: '爱称', nodes: [{ ...reference('a', 's1'), endEvidenceId: 's3' }, reference('b', 's4')] };
  const report = reviewAlchemyExtraction({ chains: [chain] }, text);
  assert.equal(report.rejected.length, 0);
  assert.equal(report.chains[0]!.nodes[0]!.quote, '旅人将<title_name level="私域">拾叶小灵</title_name>赠予她。');
});

test('one single-node candidate does not discard a valid chain and is explained without filling a node', () => {
  const single = { id: 'quest', title: '只见邀请', nodes: [reference('q1', 's3')] };
  const report = reviewAlchemyExtraction({ chains: [recipe(), single] }, source);
  assert.equal(report.chains.length, 1);
  assert.equal(report.rejected[0]!.index, 1);
  assert.match(alchemyExtractionNotice(report), /已提取1条.*第2条未采用.*不足两个节点/u);
  assert.ok(!alchemyExtractionNotice(report).includes('quote'));
  assert.equal(single.nodes.length, 1);
});

test('valid candidates survive a neighboring hallucinated legacy quote without fuzzily correcting it', () => {
  const wrong = { id: 'fake', title: '不实引文', nodes: [{ id: 'f1', quote: '旅人任命幼灵为皇帝', relation: '无此事实', certainty: 'fact' }, reference('f2', 's3')] };
  const report = reviewAlchemyExtraction({ chains: [wrong, recipe()] }, source);
  assert.deepEqual(report.chains.map(chain => chain.id), ['name']);
  assert.match(report.rejected[0]!.reasons.join('；'), /逐字/);
});

test('missing IDs, context-only references, invented fields, reordered and overlapping evidence reject the entire candidate', () => {
  const text = '<tp>复兴纪元488年</tp>旅人被拦，于是等待。守卫放行。';
  const cases = [
    [reference('n1', 's999'), reference('n2', 's3')],
    [reference('n1', 's1'), reference('n2', 's3')],
    [{ ...reference('n1', 's2'), quote: '另外改写' }, reference('n2', 's3')],
    [reference('n1', 's3'), reference('n2', 's2')],
    [reference('n1', 's2'), reference('n2', 's2')],
    [{ ...reference('n1', 's2'), endEvidenceId: 's3' }, reference('n2', 's3')],
  ];
  for (const nodes of cases) {
    const report = reviewAlchemyExtraction({ chains: [{ id: 'bad', title: '候选', nodes }] }, text);
    assert.equal(report.chains.length, 0);
    assert.equal(report.rejected.length, 1);
  }
});

test('joined references cannot tunnel through excluded observer text, analysis or a time block', () => {
  for (const tag of ['eyon', 'Analysis', 'tp']) {
    const text = `旅人被拦。<${tag}>此段不是正文节点。</${tag}>旅人等待。守卫放行。`;
    const material = prepareAlchemyExtractionSource(text);
    const last = material.segments.find(s => s.text === '旅人等待。')!;
    const nodes = [{ ...reference('n1', 's1'), endEvidenceId: last.id }, reference('n2', material.segments.at(-1)!.id)];
    const report = reviewAlchemyExtraction({ chains: [{ id: 'cross', title: '跨区', nodes }] }, text);
    assert.equal(report.chains.length, 0);
    assert.match(report.rejected[0]!.reasons.join(''), /非正文区/);
  }
});

test('five chains are accepted, six are rejected as a whole, too many nodes stay per-chain, neither is clipped', () => {
  const distinct = (i: number) => ({ ...recipe(), id: `c${i}`, title: `链${i}` });
  const five = reviewAlchemyExtraction({ chains: [0, 1, 2, 3, 4].map(distinct) }, source);
  assert.equal(five.chains.length, 5);
  assert.throws(() => reviewAlchemyExtraction({ chains: [0, 1, 2, 3, 4, 5].map(distinct) }, source), /超过五条候选链/);
  const tooMany = { id: 'long', title: '过长', nodes: Array.from({ length: 6 }, (_, i) => reference(`n${i}`, 's1')) };
  const report = reviewAlchemyExtraction({ chains: [recipe(), tooMany] }, source);
  assert.equal(report.chains.length, 1);
  assert.match(report.rejected[0]!.reasons.join(''), /超过五个节点/);
  assert.equal(tooMany.nodes.length, 6);
});

test('empty and legacy error responses are normal empty results; malformed outer structures are clear failures', () => {
  for (const value of [{ chains: [] }, { error: '原文缺少可核对的因果链' }]) {
    const report = reviewAlchemyExtraction(value, source);
    assert.equal(report.chains.length, 0);
    assert.equal(report.rejected.length, 0);
    assert.match(alchemyExtractionNotice(report), /此前因果链与选择均保留/u);
  }
  for (const value of [null, [], {}, { chains: 'bad' }, { chains: [], command: 'no' }]) assert.throws(() => reviewAlchemyExtraction(value, source), /结构不完整/);
});

test('top-up merge only appends distinct chains, renumbers ids and respects the cap', () => {
  const node = (quote: string, relation: string) => ({ id: 'n', quote, relation, certainty: 'fact' as const });
  const a = { id: 'chain_a', title: '甲链', nodes: [node('甲一', '起因'), node('甲二', '结果')] };
  const duplicate = { ...a, id: 'chain_x' };
  const b = { id: 'chain_b', title: '乙链', nodes: [node('乙一', '起因'), node('乙二', '结果')] };
  const merged = mergeAlchemyChains([a], [duplicate, b]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0]!.id, 'chain_a');
  assert.equal(merged[0]!.title, '甲链');
  assert.notEqual(merged[1]!.id, 'chain_a');
  assert.deepEqual(merged[1]!.nodes.map(item => item.id), ['n1', 'n2']);
  assert.equal(mergeAlchemyChains([a, b], [b]).length, 2);
  const filled = [a, b, { ...b, id: 'chain_c', nodes: [node('丙一', '起因'), node('丙二', '结果')] },
    { ...b, id: 'chain_d', nodes: [node('丁一', '起因'), node('丁二', '结果')] },
    { ...b, id: 'chain_e', nodes: [node('戊一', '起因'), node('戊二', '结果')] }];
  assert.equal(mergeAlchemyChains(filled, [{ ...b, id: 'chain_f', nodes: [node('己一', '起因'), node('己二', '结果')] }]).length, 5);
});

test('duplicate chain or node identities and injected relations remain invalid', () => {
  assert.equal(reviewAlchemyExtraction({ chains: [recipe(), recipe()] }, source).rejected.length, 2);
  for (const change of [
    (c: ReturnType<typeof recipe>) => { c.nodes[1]!.id = c.nodes[0]!.id; },
    (c: ReturnType<typeof recipe>) => { c.nodes[1]!.relation = '<%= run() %>'; },
  ]) {
    const chain = recipe(); change(chain);
    assert.equal(reviewAlchemyExtraction({ chains: [chain] }, source).chains.length, 0);
  }
});

test('the prompt exposes numbered inert material, not executable tags or repeated update bodies', () => {
  const text = '<fresh-scene>旅人收下{{普通花纹}}铜牌，于是绕过<door>小门</door>。</fresh-scene><UpdateVariable>不可采用的补丁</UpdateVariable>';
  const prompt = buildAlchemyExtractionPrompt({ sourceText: text });
  const value = JSON.parse(prompt.user);
  assert.equal(value.sourceText, undefined);
  assert.ok(value.segments.some((s: { text: string }) => s.text.includes('{{普通花纹}}')));
  assert.ok(!prompt.user.includes('{{') && !prompt.user.includes('<fresh-scene>') && !prompt.user.includes('不可采用的补丁'));
  assert.match(prompt.system, /evidenceId/u);
  assert.match(prompt.system, /未知标签/u);
  assert.match(prompt.system, /不要为了交稿而推演原文没有的后果/u);
});

test('unknown speech and location attributes remain inert context without becoming fact nodes or blocking joined evidence', () => {
  const text = '<scene where="城门"><speech name="旅人">请叫我<custom-name level="乳名">归客</custom-name>。我决定留下等候。</speech></scene>';
  const prompt = buildAlchemyExtractionPrompt({ sourceText: text });
  const input = JSON.parse(prompt.user);
  assert.ok(input.formatting.some((item: { text: string }) => item.text.includes('name="旅人"')));
  assert.ok(input.formatting.some((item: { text: string }) => item.text.includes('where="城门"')));
  assert.ok(!prompt.user.includes('<speech'));
  const nodes = [{ ...reference('a', 's1'), endEvidenceId: 's3' }, reference('b', 's4')];
  const report = reviewAlchemyExtraction({ chains: [{ id: 'speech', title: '自称与决定', nodes }] }, text);
  assert.equal(report.rejected.length, 0);
  assert.equal(report.chains[0]!.nodes[0]!.quote, '请叫我<custom-name level="乳名">归客</custom-name>。');
});
