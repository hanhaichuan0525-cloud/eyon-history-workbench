import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { alchemyCraftBlocker, alchemyQuote, ALCHEMY_STATE_LABELS, escapeAlchemyText, initialAlchemyDraft, reconcileAlchemyDraft, renderAlchemyDocument, renderAlchemyProvenance, renderAlchemyTree, toggleAlchemyChain } from '../src/ui/alchemyView.ts';
import type { AlchemyCollection, AlchemySnapshot } from '../src/alchemy/contracts.ts';
import type { AlchemyDocument } from '../src/alchemy/model.ts';

const namespace = { characterKey: 'test-card', chatId: 'test-chat' };
const collection: AlchemyCollection & { sourceChanged: boolean } = {
  key: 'collection-a', namespace, id: 'a', title: '城门与凭证', createdAt: 1, sourceChanged: false,
  source: { kind: 'chat', messageId: 8, swipeId: 0, hash: 'source-v1' }, sourceText: '旅人进城，被卫兵拦下，必须出示凭证',
  chains: ['a', 'b', 'c'].map(id => ({ id, title: id, nodes: [{ id: 'entry', quote: '旅人进城', relation: '抵达城门', certainty: 'fact' }, { id: 'gate', quote: '被卫兵拦下', relation: '必须出示凭证', certainty: 'fact' }] })),
};
const snapshot: AlchemySnapshot = { balance: 1000, prices: { event: 300, monster: [200, 500, 1200, 2500, 5000, 10000] }, collections: [collection], artifacts: [], busy: false, canEnterHistory: true, injectionStatus: 'clear' };
const draft = () => ({ ...initialAlchemyDraft(), collectionKey: collection.key, chainIds: ['a'] });

test('因果引用区分当前、旧史料、未绑定；不阻止未绑定材料，原文按文本显示', () => {
  assert.match(renderAlchemyProvenance(), /既有因果引用 0 条 · 未绑定/u);
  assert.match(renderAlchemyProvenance(), /仍可正常使用/u);
  const provenance = { schema: 'eyon.alchemy.provenance.v1' as const, status: 'stale' as const, warnings: ['<img src=x>'], refs: [{ kind: 'canon-support' as const, id: 'ref', branchId: 'branch', revision: 2, status: 'stale' as const, match: 'same-floor' as const, claim: '<script>story</script>', sourceRefs: ['chat:8'] }] };
  const html = renderAlchemyProvenance(provenance);
  assert.match(html, /既有因果引用 1 条 · 旧史料/u);
  assert.match(html, /&lt;script&gt;story/u);
  assert.doesNotMatch(html, /<script>|<img/u);
  assert.equal(alchemyCraftBlocker({ ...snapshot, collections: [{ ...collection, provenance }] }, draft()), '');
  assert.match(renderAlchemyProvenance({ ...provenance, status: 'current', refs: [{ ...provenance.refs[0]!, status: 'current' }] }), /既有因果引用 1 条 · 当前史料/u);
});

test('新草稿不继承旧聊天选择，也不擅自选中链路', () => {
  const first = initialAlchemyDraft(); first.chainIds.push('a');
  assert.deepEqual(initialAlchemyDraft().chainIds, []);
  assert.equal(initialAlchemyDraft().historicalPreference, '');
});
test('只能选择最多三条且不重复，取消选择不影响别的链', () => {
  assert.deepEqual(toggleAlchemyChain(['a', 'b', 'c'], 'd', true), ['a', 'b', 'c']);
  assert.deepEqual(toggleAlchemyChain(['a'], 'a', true), ['a']);
  assert.deepEqual(toggleAlchemyChain(['a', 'b'], 'a', false), ['b']);
});
test('刷新保留路线、历史偏好和有效选择，移除已消失链', () => {
  const input = { ...draft(), kind: 'monster' as const, tier: 4, historicalPreference: '英雄纪元的破败港口', chainIds: ['a', 'gone', 'a', 'b'] };
  assert.deepEqual(reconcileAlchemyDraft(input, [collection]), { ...input, chainIds: ['a', 'b'] });
});
test('材料删除或切换后清空链选择，不把旧链带入新材料', () => {
  const result = reconcileAlchemyDraft(draft(), [{ ...collection, key: 'replacement' }]);
  assert.equal(result.collectionKey, 'replacement'); assert.deepEqual(result.chainIds, []);
  assert.deepEqual(reconcileAlchemyDraft(draft(), []).chainIds, []);
});
test('报价严格对应路线和六层级，不把未知报价当免费', () => {
  assert.equal(alchemyQuote(snapshot.prices, draft()), 300);
  for (let tier = 1; tier <= 6; tier++) assert.equal(alchemyQuote(snapshot.prices, { kind: 'monster', tier }), snapshot.prices.monster[tier - 1]);
  assert.equal(alchemyQuote(undefined, draft()), null);
  assert.equal(alchemyQuote(snapshot.prices, { kind: 'monster', tier: 0 }), null);
  assert.equal(alchemyQuote({ ...snapshot.prices, event: 0 }, draft()), null);
});
test('余额不足不阻止免费生成卷宗，忙碌与缺材料仍阻止', () => {
  assert.match(alchemyCraftBlocker(null, draft()), /尚未就绪/u);
  assert.equal(alchemyCraftBlocker({ ...snapshot, balance: null }, draft()), '');
  assert.equal(alchemyCraftBlocker({ ...snapshot, balance: 200 }, draft()), '');
  assert.match(alchemyCraftBlocker({ ...snapshot, busy: true }, draft()), /上一项操作/u);
  assert.equal(alchemyCraftBlocker(snapshot, draft()), '');
});
test('没有材料、没有提取、没选链、失效链不能发出生成请求', () => {
  assert.match(alchemyCraftBlocker({ ...snapshot, collections: [] }, draft()), /先收藏/u);
  assert.match(alchemyCraftBlocker({ ...snapshot, collections: [{ ...collection, chains: [] }] }, draft()), /先提取/u);
  assert.match(alchemyCraftBlocker(snapshot, { ...draft(), chainIds: [] }), /选择 1—3/u);
  assert.match(alchemyCraftBlocker(snapshot, { ...draft(), chainIds: ['gone'] }), /重新选择/u);
});
test('原文已变化的收藏仍使用冻结材料，界面不擅自宣布失效', () => {
  assert.equal(alchemyCraftBlocker({ ...snapshot, collections: [{ ...collection, sourceChanged: true }] }, draft()), '');
});
test('outside-history和异常状态不伪装成已完成', () => {
  assert.equal(ALCHEMY_STATE_LABELS['outside-history'], '未在挑战历史中');
  assert.equal(ALCHEMY_STATE_LABELS.invalid, '进程信号异常');
});
test('叙事卷宗按原文安全展示，不执行HTML/EJS或删减正文', () => {
  const payload = '<img src=x onerror="alert(1)"><% run() %>\n' + '完整因果'.repeat(1000);
  const document: AlchemyDocument = { kind: 'event', title: payload, hook: payload, nodes: [{ id: 'gate', title: payload, content: payload, condition: payload, requires: ['entry'], excludes: [], outcome: 'completed' }] };
  const html = renderAlchemyDocument(document);
  assert.doesNotMatch(html, /<img|<%/u);
  assert.ok(html.includes(escapeAlchemyText(payload)));
  assert.ok(html.includes('完整因果'.repeat(1000)));
});
test('历史怪物展现目标、反制、时地、条件奖励而不添加领取按钮', () => {
  const document: AlchemyDocument = { kind: 'monster', title: '门税之影', hook: '一座城门', tier: 2, era: '英雄纪元', time: '雨季', location: '旧城门', historyFit: '废弃税所', appearance: '层叠的凭证', behavior: '索求来历', abilities: [{ name: '拒绝通行', effect: '道路封闭', counterplay: '指出凭证矛盾' }], equipment: ['生锈门钥'], rewards: [{ name: '通行铜牌', quality: '优良', condition: '解开关口', description: '有故事的铜牌' }], objective: '进入废城', victoryCondition: '解除封锁', defeatConsequence: '退回门外' };
  const html = renderAlchemyDocument(document);
  for (const expected of ['第二层级', '旧城门', '指出凭证矛盾', '解除封锁', '获得条件：解开关口']) assert.ok(html.includes(expected));
  assert.doesNotMatch(html, /领取奖励|自动获胜/u);
  assert.match(html, /英雄纪元 · 雨季/u);
  const exact = renderAlchemyDocument({ ...document, time: '英雄纪元214年-6月-12日-星期四-19:30' });
  assert.match(exact, /英雄纪元214年-6月-12日-星期四-19:30/u);
  assert.doesNotMatch(exact, /英雄纪元 · 英雄纪元/u);
});

const source = (file: string) => readFile(new URL(`../src/ui/${file}`, import.meta.url), 'utf8');
test('因果树沿用可键盘操作的复选框，链路完整且标签内容转义', () => {
  const html = renderAlchemyTree({ ...collection, chains: collection.chains.map(c => ({ ...c, title: '<script>标题</script>' })) }, ['a'], new Set(['collection-a:a']), false);
  assert.match(html, /class="shadow-tree causal-tree"/u); assert.match(html, /data-selected="true"/u);
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 3);
  assert.equal((html.match(/class="chain-link"/g) ?? []).length, 6);
  assert.ok(html.includes('&lt;script&gt;标题&lt;/script&gt;')); assert.ok(!html.includes('<script>'));
  assert.match(html, /data-chain-detail="collection-a:a" open/u);
});
test('事件编辑有保存API、完整textarea与失败保留草稿，而非执行任意代码', async () => {
  const ui = await source('alchemyWorkbench.ts');
  for (const term of ['data-event-source', 'backend.updateEvent(', 'editorDrafts.get(selectedArtifact)', '有未保存的修改', 'editorDrafts.clear()']) assert.ok(ui.includes(term), term);
  assert.doesNotMatch(ui, /new Function|\beval\(/u);
  assert.match(ui, /data-action="confirm-reset-event"/u);
});
test('收藏、提取、生成与入史保持独立入口，直接付款按钮退役', async () => {
  const ui = await source('alchemyWorkbench.ts');
  for (const method of ['collect', 'extract', 'craft', 'activate', 'enterHistory', 'abandon']) assert.ok(ui.includes(`backend.${method}(`));
  assert.match(ui, /expectedPrice: alchemyQuote/u);
  assert.doesNotMatch(ui, /backend\.pay\(/u); assert.match(ui, /首次生效正文/u);
  assert.match(ui, /data-action="confirm-abandon"/u);
  assert.match(ui, /不修改 FP 余额/u);
});

test('空提取保留链选择，部分成功显示逐链反馈，不持久化UI通知', async () => {
  const ui = await source('alchemyWorkbench.ts');
  assert.match(ui, /if \(collection\.extraction\?\.updated !== false\) draft\.chainIds = \[\]/u);
  assert.match(ui, /notice = collection\.extraction\?\.message \?\?/u);
  assert.match(ui, /e\(notice\)/u);
});
test('聊天切换、异步旧结果、输入法与读卷焦点都设有防护', async () => {
  const ui = await source('alchemyWorkbench.ts');
  assert.match(ui, /context === client\.contextRevision\(\) && version === operationVersion/u);
  assert.match(ui, /operationVersion\+\+; sourceVersion\+\+; closeReader\(\)/u);
  assert.match(ui, /draft = initialAlchemyDraft\(\)/u);
  assert.match(ui, /preserveDomState\(root\)/u);
  assert.match(ui, /compositionstart/u);
  assert.match(ui, /reader\.addEventListener\('cancel'/u);
  assert.match(ui, /event\.shiftKey/u);
  assert.match(ui, /opener\?\.isConnected/u);
});
test('窄屏六栏短标签、无新增贴图且减少动效可直接到位', async () => {
  const [shell, shellCss, css] = await Promise.all([source('workbenchShell.ts'), source('workbenchShell.css'), source('alchemyWorkbench.css')]);
  assert.match(shell, /nav-short-label.*view\.shortLabel/u);
  assert.match(shellCss, /repeat\(6, minmax\(0, 1fr\)\)/u);
  assert.match(css, /@media\(max-width:700px\)\{[^\n]*\.alchemy-grid\{grid-template-columns:1fr/u);
  assert.match(css, /prefers-reduced-motion:reduce/u);
  assert.doesNotMatch(css, /url\(/u);
  assert.match(css, /font-size:var\(--reading-size,14px\)/u);
});
test('传记可见收藏使用来源接口的hash，未用传记记录hash冒充', async () => {
  const ui = await source('biographyWorkbench.ts');
  assert.match(ui, /data-collect-biography-causality/u);
  assert.match(ui, /listSources\('biography', offset\)/u);
  assert.match(ui, /hash: source\.hash/u);
  assert.match(ui, /if \(!current\(\)\) return;/u);
});
test('API设置包含炼金，旧配置缺项使用空白凭据', async () => {
  const ui = await source('settingsWorkbench.ts');
  assert.match(ui, /id: 'alchemy', label: '因果炼金'/u);
  assert.match(ui, /current\.generation\[item\.id\] \?\? EMPTY_CUSTOM/u);
});
