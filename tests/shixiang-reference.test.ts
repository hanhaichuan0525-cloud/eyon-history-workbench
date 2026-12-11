import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryRuinCharacterReferenceRepository, type RuinShixiangReference } from '../src/storage/ruinReferences.ts';
import type { WorkbenchNamespace } from '../src/core/namespace.ts';

const ns: WorkbenchNamespace = { characterKey: 'card', chatId: 'chat-a' };
const ref = (id: string): RuinShixiangReference => ({
  referenceId: `sx:${id}`, exhibitId: id, title: `藏品${id}`, form: '物品', subtypes: ['武器'],
  nodeId: 'a1', era: '英雄纪元', place: '金谷城', hook: '找一把没有封槽的剑',
});

test('事相参考与人物/传记分开存储，写入不互相清除', async () => {
  const repo = new MemoryRuinCharacterReferenceRepository();
  await repo.writeBiographies(ns, [{ referenceId: 'b1', recordKey: 'k1', biographyId: 'b1', title: '传记', span: '', summary: '' }]);
  await repo.writeShixiang(ns, [ref('e1')]);
  assert.equal((await repo.readBiographies(ns)).length, 1);
  assert.equal((await repo.readShixiang(ns))[0]?.title, '藏品e1');
  assert.equal((await repo.readShixiang(ns)).length, 1);
  await repo.writeBiographies(ns, []);
  assert.equal((await repo.readShixiang(ns)).length, 1);
});

test('事相参考按 exhibitId + nodeId 去重，缺失节点不写入，且完整保留事相概览与多阶段年表', async () => {
  const repo = new MemoryRuinCharacterReferenceRepository();
  const fullRef: RuinShixiangReference = {
    ...ref('e1'),
    intro: '一柄跨两纪元流转的寒地试作轻剑。',
    summary: '锻铁材质，曾在寒潮里异变出贴刃冷焰。',
    annals: [
      { id: 'a0', stage: 'origin', era: '英雄纪元', start: '英雄纪元120年', place: '金谷城', change: '异界商人运送初坯入城' },
      { id: 'a1', stage: 'end', era: '复兴纪元', start: '复兴纪元30年', place: '霜镜港', change: '原型随高阶守军遗失在北境冰裂' },
    ],
  };
  await repo.writeShixiang(ns, [fullRef, fullRef, { ...ref('e2'), nodeId: '' }]);
  const stored = await repo.readShixiang(ns);
  assert.equal(stored.length, 1);
  assert.equal(stored[0]?.referenceId, 'sx:e1');
  assert.equal(stored[0]?.intro, '一柄跨两纪元流转的寒地试作轻剑。');
  assert.equal(stored[0]?.annals?.length, 2);
  assert.equal(stored[0]?.annals?.[1]?.place, '霜镜港');
});
