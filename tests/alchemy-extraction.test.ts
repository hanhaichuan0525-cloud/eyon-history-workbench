import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareAlchemyExtractionSource, findAlchemyQuote } from '../src/alchemy/extractionSource.ts';
import { buildAlchemyCardPrompt } from '../src/alchemy/cardPrompts.ts';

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

test('the card split prompt exposes numbered inert material, not executable tags or repeated update bodies', () => {
  const text = '<fresh-scene>旅人收下{{普通花纹}}铜牌，于是绕过<door>小门</door>。</fresh-scene><UpdateVariable>不可采用的补丁</UpdateVariable>';
  const prompt = buildAlchemyCardPrompt({ sourceText: text, ledger: [], userNames: [] });
  const value = JSON.parse(prompt.user);
  assert.equal(value.sourceText, undefined);
  assert.equal(value.maxCards, 15);
  assert.ok(value.segments.some((s: { text: string }) => s.text.includes('{{普通花纹}}')));
  assert.ok(!prompt.user.includes('{{') && !prompt.user.includes('<fresh-scene>') && !prompt.user.includes('不可采用的补丁'));
  assert.match(prompt.system, /evidenceId/u);
  assert.match(prompt.system, /未知标签/u);
  assert.match(prompt.system, /不要为了交稿而推演原文没有的后果/u);
});

test('unknown speech and location attributes remain inert formatting context in card split prompts', () => {
  const text = '<scene where="城门"><speech name="旅人">请叫我<custom-name level="乳名">归客</custom-name>。我决定留下等候。</speech></scene>';
  const prompt = buildAlchemyCardPrompt({ sourceText: text, ledger: [], userNames: [] });
  const input = JSON.parse(prompt.user);
  assert.ok(input.formatting.some((item: { text: string }) => item.text.includes('name="旅人"')));
  assert.ok(input.formatting.some((item: { text: string }) => item.text.includes('where="城门"')));
  assert.ok(!prompt.user.includes('<speech'));
});
