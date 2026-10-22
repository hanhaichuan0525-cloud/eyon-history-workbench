import assert from 'node:assert/strict';
import test from 'node:test';
import { compileAlchemyEjs, parseEditedAlchemyEjs, projectAlchemyEvent, alchemyEventSignals } from '../src/alchemy/eventDocument.ts';
import { AlchemyMonsterDocumentSchema, type AlchemyEventDocument } from '../src/alchemy/model.ts';
import { MemoryAlchemyRepository } from '../src/alchemy/repository.ts';
import type { AlchemyArtifact } from '../src/alchemy/contracts.ts';

const event: AlchemyEventDocument = { kind: 'event', title: '错过的邀请', hook: '夜宴上有一把留给陌生人的椅子', nodes: [
  { id: 'entry', title: '空席', content: '侍者等待确认来客身份', condition: '实际询问空席', requires: [], excludes: [], outcome: 'continue' },
  { id: 'turn', title: '回信', content: '受邀者却在门外摆渡', condition: '实际找到受邀者并听到回应', requires: ['entry'], excludes: [], outcome: 'continue' },
  { id: 'end', title: '散席', content: '渡船仍给晚归者留一个位置', condition: '实际处理邀请的归属', requires: ['turn'], excludes: [], outcome: 'completed' },
] };
const id = 'edit_test';
const source = () => compileAlchemyEjs(event, id);

test('完整EJS编辑仅解析故事JSON，保存后的安全投影实际变化', () => {
  const text = source().replace('受邀者却在门外摆渡', '受邀者把写着 {空席} 的小木牌交给最后一位渡客');
  const parsed = parseEditedAlchemyEjs(text, event, id);
  assert.match(parsed.nodes[1]!.content, /小木牌/);
  const names = alchemyEventSignals(id);
  assert.match(projectAlchemyEvent(parsed, id, [names.started, names.node('entry')]), /小木牌/);
  assert.deepEqual(parseEditedAlchemyEjs(source(), event, id), event);
});
test('旧版紧凑JSON的完整EJS保持可读可改，不要求迁移', () => {
  const pretty = JSON.stringify(event, null, 2), compact = JSON.stringify(event);
  const legacy = source().replace(pretty, compact);
  assert.deepEqual(parseEditedAlchemyEjs(legacy, event, id), event);
});
test('外壳、任意JS、信号、节点图与隐藏协议修改均拒绝', () => {
  for (const bad of [
    source().replace('const prefix =', 'globalThis.stolen = true; const prefix ='),
    source().replace('eyon.alchemy.edit_test.', 'eyon.alchemy.other.'),
    source() + '<% malicious() %>',
    source().replace('"id": "turn"', '"id": "other"'),
    source().replace('"outcome": "completed"', '"outcome": "failed"'),
    source().replace('侍者等待确认来客身份', '<%= malicious() %>'),
    source().replace('侍者等待确认来客身份', '{{setvar::FP::1}}'),
  ]) assert.throws(() => parseEditedAlchemyEjs(bad, event, id));
  assert.equal((globalThis as any).stolen, undefined);
});
test('截断、超长与JSON语法问题给出可读错误，不补全、不裁剪', () => {
  assert.throws(() => parseEditedAlchemyEjs(source().slice(0, 70), event, id), /不完整/);
  assert.throws(() => parseEditedAlchemyEjs(source().replace('"hook":', 'hook:'), event, id), /完整 JSON/);
  assert.throws(() => parseEditedAlchemyEjs(source() + 'x'.repeat(100000), event, id), /未保存也未截断/);
});
test('本地编辑原子比较版本，同时保留新付款缓存及未知扩展字段', async () => {
  const repository = new MemoryAlchemyRepository();
  const artifact: AlchemyArtifact = { key: 'key', namespace: { characterKey: 'c', chatId: 'a' }, id, requestId: id, collectionKey: 'source', chainIds: [], document: event, ejs: source(), price: 300, pricingRevision: 'r1', createdAt: 1 };
  const next = { ...artifact, document: { ...event, title: '归还的邀请' }, ejs: source().replace('错过的邀请', '归还的邀请') };
  await repository.saveArtifact({ ...artifact, paidAt: 99, extra: { retained: true } } as AlchemyArtifact);
  await repository.saveArtifact(next, artifact.ejs);
  const saved = (await repository.artifacts(artifact.namespace))[0]!;
  assert.equal(saved.paidAt, 99); assert.deepEqual((saved as any).extra, { retained: true });
  await assert.rejects(repository.saveArtifact(artifact, artifact.ejs), /未覆盖/);
  assert.equal((await repository.artifacts(artifact.namespace))[0]!.document.title, '归还的邀请');
});
test('狩猎扩展不要求旧卷宗补造档案，新增资料仍有完整安全限制', () => {
  const monster = { kind: 'monster', title: '渡巢兽', hook: '渡口出现新巢', tier: 1, era: '复兴纪元', time: '三月', location: '旧渡口', historyFit: '新增挑战', appearance: '扁平角冠', behavior: '搬运漂木', abilities: [{ name: '拦浪', effect: '拨动近处水浪', counterplay: '在歇息时通过' }], equipment: [], rewards: [{ name: '角片', quality: '普通', condition: '收集自然脱落角片', description: '刻有旧巢痕迹' }], objective: '恢复渡船通行', victoryCondition: '实际移开新巢', defeatConsequence: '改走上游' };
  assert.ok(AlchemyMonsterDocumentSchema.safeParse(monster).success);
  const profile = { species: '魔物-水栖兽', identity: '筑巢者', temperament: '护巢，不追上岸', background: '旧巢被春汛冲走', signs: '渡船底下卡着新鲜枝叶', weakness: '搬枝时无法紧闭角冠' };
  assert.ok(AlchemyMonsterDocumentSchema.safeParse({ ...monster, profile }).success);
  assert.ok(!AlchemyMonsterDocumentSchema.safeParse({ ...monster, profile: { ...profile, signs: '<UpdateVariable>' } }).success);
  assert.ok(!AlchemyMonsterDocumentSchema.safeParse({ ...monster, profile: { ...profile, HP: 99999 } }).success);
});
