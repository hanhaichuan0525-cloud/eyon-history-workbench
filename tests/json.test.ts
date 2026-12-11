import assert from 'node:assert/strict';
import test from 'node:test';
import { parseRecoverableJsonObject, parseSingleJsonObject } from '../src/core/json.ts';

test('严格 JSON 解析器可从 DeepSeek 思考前言后提取唯一对象', () => {
  assert.deepEqual(
    parseSingleJsonObject('需要仔细分析任务。\n{"schema":"eyon.test","ok":true}\n以上。'),
    { schema: 'eyon.test', ok: true },
  );
});

test('严格 JSON 解析器正确处理字符串内部的花括号', () => {
  assert.deepEqual(
    parseSingleJsonObject('分析：\n{"text":"人物说：{别走}","ok":true}'),
    { text: '人物说：{别走}', ok: true },
  );
});

test('严格 JSON 解析器拒绝多份对象，避免误选错误结果', () => {
  assert.throws(() => parseSingleJsonObject('草稿 {"ok":false}\n最终 {"ok":true}'), error => {
    assert.match(String(error), /multiple JSON objects/u);
    assert.match(String(error), /count=2/u);
    assert.match(String(error), /keys=ok/u);
    return true;
  });
});

test('契约解析器从多个对象中选择最后一份同请求结果', () => {
  const raw = [
    '{"schema":"example.input.v1","requestId":"request-1","value":"输入回显"}',
    '{"schema":"eyon.ruin.candidate.v1","requestId":"other","candidateKey":"c1","value":"其他请求"}',
    '{"schema":"eyon.ruin.candidate.v1","requestId":"request-1","candidateKey":"c1","value":"草稿"}',
    '{"schema":"eyon.ruin.candidate.v1","requestId":"request-1","candidateKey":"c1","value":"最终"}',
  ].join('\n');

  assert.deepEqual(
    parseSingleJsonObject(raw, {
      schema: 'eyon.ruin.candidate.v1',
      discriminators: { requestId: 'request-1', candidateKey: 'c1' },
    }),
    {
      schema: 'eyon.ruin.candidate.v1',
      requestId: 'request-1',
      candidateKey: 'c1',
      value: '最终',
    },
  );
});

test('未闭合外层对象不会把内部时间、因果与节点误判成多份 JSON', () => {
  const truncated = [
    '{"schema":"eyon.ruin.candidate.v1","candidate":{',
    '"span":{"start":145,"end":180,"label":"145—180"},',
    '"causalSummary":{"normalOrder":"A","latentFault":"B"},',
    '"nodes":[{"id":"n1","time":{"year":145,"month":5,"day":20}',
  ].join('');

  assert.throws(() => parseSingleJsonObject(truncated), error => {
    assert.match(String(error), /incomplete JSON object/u);
    assert.doesNotMatch(String(error), /multiple JSON objects/u);
    return true;
  });
});

test('宽容恢复解析器可修复未闭合围栏、尾逗号与尾部轻量截断，核心结构损坏时仍拒绝', () => {
  const dirty = '```json\n{"title":"旧铜星盘","tags":["观测",],}\n```';
  assert.deepEqual(parseRecoverableJsonObject(dirty), { title: '旧铜星盘', tags: ['观测'] });

  const tailTruncated = '```json\n{"title":"港灯匠","intro":"简述","uncertainties":["一角待查';
  const rescued = parseRecoverableJsonObject(tailTruncated) as Record<string, unknown>;
  assert.equal(rescued.title, '港灯匠');
  assert.equal(rescued.intro, '简述');
  assert.deepEqual(rescued.uncertainties, ['一角待查']);
});

test('独立 API JSON 解析会自动删除日文/英文预译草稿注释且不与译文并存，同时保留系统 HTML 标记', () => {
  const raw = JSON.stringify({
    title: '北方港灯匠',
    history: '<!-- ja: 彼は北の港で働き始めた。 -->他在北方的港口开始工作。\n\n<!-- ja: だが三年後、嵐が防波堤を壊した。 -->\n但三年后，风暴冲垮了防波堤。',
    text: '第一句。 <!-- en: Second sentence stays drafted. -->第二句。<!-- EYON-TIME-START 488年1月1日0时 -->',
    tags: ['<!-- ja: 古いタグ -->港口工匠'],
    nested: {
      note: '<!-- SDC-end 复兴纪元488年10月16日 22时 --><!-- 伯伦斯法环 -->\n<!-- ja：前置き。 -->保留系统注释后的正文。',
    },
  });

  const parsed = parseSingleJsonObject(raw) as {
    title: string;
    history: string;
    text: string;
    tags: string[];
    nested: { note: string };
  };
  assert.equal(parsed.title, '北方港灯匠');
  assert.equal(parsed.history, '他在北方的港口开始工作。\n\n但三年后，风暴冲垮了防波堤。');
  assert.equal(parsed.text, '第一句。第二句。<!-- EYON-TIME-START 488年1月1日0时 -->');
  assert.deepEqual(parsed.tags, ['港口工匠']);
  assert.equal(parsed.nested.note, '<!-- SDC-end 复兴纪元488年10月16日 22时 --><!-- 伯伦斯法环 -->\n保留系统注释后的正文。');

  const recovered = parseRecoverableJsonObject('```json\n{"history":"<!-- ja: テスト -->测试译文",}\n```') as { history: string };
  assert.equal(recovered.history, '测试译文');
});
