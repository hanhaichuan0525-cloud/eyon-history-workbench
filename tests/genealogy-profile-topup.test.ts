import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGenealogyProfileTopUpPrompt } from '../src/prompts/genealogy.ts';
import { listMissingProfiles, mergeProfileTopUp } from '../src/workflows/genealogy.ts';

const tree = {
  schema: 'eyon.genealogy.v2',
  nodes: [
    {
      id: 'n-focus', name: '娥娥', isFocus: true, generation: 0,
      identities: ['织工'], professions: ['缝补'], summary: '在港口替人补帆。',
      profile: { personality: '', lifeExperience: '' },
    },
    {
      id: 'n-2', name: '米娜', isFocus: false, generation: -1,
      profile: { personality: '话少，手稳。', lifeExperience: '一直在船上做杂活。' },
    },
    {
      id: 'n-3', name: '诺亚', isFocus: false, generation: 1,
      personality: '爱吹牛但守信。', lifeExperience: '跟着叔叔跑过三条商路。',
    },
  ],
  edges: [],
};

test('只列出真正缺 profile 的人物，扁平同义字段算已填', () => {
  const missing = listMissingProfiles(JSON.stringify(tree));
  assert.ok(missing);
  assert.equal(missing!.total, 3);
  assert.deepEqual(missing!.entries.map(entry => entry.name), ['娥娥']);
  assert.equal(missing!.entries[0]!.isFocus, true);
  assert.match(missing!.entries[0]!.summary ?? '', /补帆/u);
});

test('补写结果按名字回填，其它人物原样保留', () => {
  const reply = JSON.stringify({
    profiles: [{ name: '娥娥', personality: '嘴上不饶人，见难处先伸手。', lifeExperience: '早年随母亲在渔市支摊，后来独自撑起补帆棚。' }],
  });
  const merged = mergeProfileTopUp(JSON.stringify(tree), reply);
  assert.ok(merged);
  const parsed = JSON.parse(merged!);
  const focus = parsed.nodes.find((node: { name: string }) => node.name === '娥娥');
  assert.equal(focus.profile.personality, '嘴上不饶人，见难处先伸手。');
  assert.match(focus.profile.lifeExperience, /补帆棚/u);
  assert.equal(parsed.nodes[1].profile.personality, '话少，手稳。');
  assert.equal(parsed.nodes[2].profile, undefined);
  assert.equal(parsed.nodes[2].personality, '爱吹牛但守信。');
});

test('名字对不上时按顺序兜底，仍缺一项的条目被忽略', () => {
  const reply = JSON.stringify({
    profiles: [
      { name: '不认识的人', personality: '临时写的性格。', lifeExperience: '临时写的经历。' },
      { name: '娥娥', personality: '只有性格。', lifeExperience: '' },
    ],
  });
  const merged = mergeProfileTopUp(JSON.stringify(tree), reply);
  assert.ok(merged);
  const focus = JSON.parse(merged!).nodes[0];
  assert.equal(focus.profile.personality, '临时写的性格。');
  assert.equal(focus.profile.lifeExperience, '临时写的经历。');
});

test('草稿不可解析或回包没有可用条目时不合并', () => {
  assert.equal(mergeProfileTopUp('not json', '{"profiles":[]}'), null);
  assert.equal(mergeProfileTopUp(JSON.stringify(tree), '{"profiles":[]}'), null);
  assert.equal(mergeProfileTopUp(JSON.stringify(tree), '{"profiles":[{"name":"娥娥"}]}'), null);
});

test('补写提示点名 isFocus、禁止占位、只要求 profiles 字段', () => {
  const prompt = buildGenealogyProfileTopUpPrompt({
    requestId: 'req-1',
    people: [{ name: '娥娥', isFocus: true, professions: ['缝补'], summary: '在港口替人补帆。' }],
  });
  assert.match(prompt, /requestId: req-1/u);
  assert.match(prompt, /"isFocus": true/u);
  assert.match(prompt, /不得省略/u);
  assert.match(prompt, /"profiles"/u);
  assert.match(prompt, /不详/u);
  assert.doesNotMatch(prompt, /REFERENCE_DATA_READ_ONLY/u, '补写请求不带世界书正文');
});
