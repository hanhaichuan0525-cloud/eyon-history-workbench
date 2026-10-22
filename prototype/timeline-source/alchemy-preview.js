/* Synthetic adapter only: never imported by src/, never reads or writes Tavern. */
(() => {
  if (!['127.0.0.1', 'localhost'].includes(location.hostname) || !window.EyonSourcePreview) return;
  const facade = window.EyonHistoryWorkbench;
  const copy = value => structuredClone(value);
  const namespace = { characterKey: 'alchemy-preview', chatId: 'source-preview' };
  const initial = () => ({ balance: 12500, prices: { event: 300, monster: [200, 500, 1200, 2500, 5000, 10000] }, collections: [], artifacts: [], busy: false, canEnterHistory: true, injectionStatus: 'clear' });
  const showcase = new URLSearchParams(location.search).get('showcase') === 'hunt';
  const storageKey = () => `eyon-source-preview:alchemy-body-settlement-v1:${showcase ? 'hunting-showcase:' : ''}${facade.contextRevision}`;
  const read = () => { try { return JSON.parse(localStorage.getItem(storageKey())) || initial(); } catch { return initial(); } };
  let data = read();
  const failures = new Set(), calls = [], gates = new Map();
  const sourceText = '暮色将近，旅人来到渡鸦城门。卫兵拦下旅人，要求出示入城凭证。旅人发现凭证竟由城外早已废弃的税所签发，只得转身寻找那个从未见过的签名者。';
  const sources = [
    { kind: 'chat', id: '23', title: '第 23 楼 · 正文', preview: sourceText, hash: 'chat-23-v1' },
    { kind: 'chat', id: '21', title: '第 21 楼 · 玩家', preview: '我让送信的孩子先走，自己留在封锁的桥上。', hash: 'chat-21-v1' },
    { kind: 'biography', id: 'preview-bio:gate', title: '渡鸦城门：无人签发的凭证', preview: '税所早已废弃，所有新凭证却仍然盖着它的印记；追索签名的人消失在同一场冬雨中。', hash: 'bio-gate-v1' },
  ];
  const chains = () => [
    { id: 'gate', title: '入城受阻 → 追索凭证', nodes: [{ id: 'arrival', quote: '旅人来到渡鸦城门', relation: '想进城的旅人必须经过这一道门', certainty: 'fact' }, { id: 'proof', quote: '要求出示入城凭证', relation: '通行被转移成寻找凭证的任务', certainty: 'fact' }, { id: 'signature', quote: '从未见过的签名者', relation: '一个没有见过的人掌握着通路', certainty: 'inference' }] },
    { id: 'office', title: '税所消失 → 印章继续流通', nodes: [{ id: 'ruin', quote: '早已废弃的税所', relation: '签发机关在现实中已经消失', certainty: 'fact' }, { id: 'authority', quote: '凭证竟由城外早已废弃的税所签发', relation: '人们仍认同一份失去来处的权威', certainty: 'inference' }] },
  ];
  function eventDocument() {
    return { kind: 'event', title: '雨中的第四枚印章', hook: '渡鸦城门每到暮色都会多收一份凭证，而你的名字提前出现在了明晚的册页上', nodes: [
      { id: 'trail', title: '不属于今天的签名', content: '值夜人递来一张尚未晾干的通行凭证，背面是明日的日期。纸张没有诅咒，留下墨迹的人却在三十年前失踪。', condition: '玩家主动核查凭证来历', requires: [], excludes: [], outcome: 'continue' },
      { id: 'office', title: '废税所里的灯', content: '追索并不通向官员，而是一间还在替流亡者签发姓名的屋子。关门意味着没有姓名的人再也无法入城，继续开门却会招来一直等在城墙上的收税人。', condition: '玩家抵达废税所并发现签名用途', requires: ['trail'], excludes: [], outcome: 'continue' },
      { id: 'ending', title: '让门认得陌生人', content: '玩家可以选择谈判、揭露或另寻通行方式，只有实际处理追索者与无名者的困境，才结束这条事件链', condition: '矛盾得到实际处理，玩家离开现场', requires: ['office'], excludes: [], outcome: 'completed' },
    ] };
  }
  function monsterDocument(tier) {
    return { kind: 'monster', title: '无名关吏 · 缴门者', hook: '废弃税所里的名字凝成了一名从不放行的关吏，它替城门守住的并非城市，而是每一名被拒绝者未能抵达的生活', tier, era: '英雄纪元', time: '英雄纪元214年-6月-12日-星期四-19:30', location: '阿斯塔利亚大陆中部-旧王国-渡鸦城-城外旧税所-石桥下', historyFit: '这是炼金新增的挑战，借关隘废弃后的短暂封锁期作为落点条件，不声称原有史料记载了这只怪物', appearance: '身躯由层叠的湿纸与黑铁门栓构成，面孔是一枚没有名字的凹印；衣摆拖过地面，留下许多人的脚印', behavior: '它向每个来客索取不能属于来客的凭证，却从不阻拦没有目的地的人', abilities: [{ name: '退件之门', effect: '拖动铁门封住近处桥洞，把来客赶向桥外；门栓拖行时转身迟缓', counterplay: '利用转身间隙绕到侧面，或拨开脱落的门栓' }, { name: '借名征收', effect: '认出被叫响的名字就追赶对应的名牌，最多记住一个目标，不能剥夺记忆', counterplay: '利用替代名牌把它引离被扣押者，再切断追赶路线' }], equipment: ['一把与旧税所侧门相配的缺齿铁钥'], rewards: [{ name: '迟到者的铜牌', quality: ['普通', '优良', '稀有', '史诗', '传说', '神话'][tier - 1], condition: '击败或解除关吏的职责，并归还被扣押者的姓名', description: '铜牌刻有等待者的旧住址，是追索那些失踪名字的线索，不赋予跨层级能力' }], objective: '穿过旧税所，解开这道关隘的拒绝循环', victoryCondition: '实际打破关吏的封锁并救回被扣押者', defeatConsequence: '被赶回桥外，保留已查明的线索，不自动视为完成' };
  }
  const changed = () => window.dispatchEvent(new CustomEvent('eyon-history-workbench:data-changed', { detail: { views: ['alchemy'], reason: 'preview-alchemy' } }));
  const save = () => { localStorage.setItem(storageKey(), JSON.stringify(data)); changed(); };
  if (showcase && !data.collections.length && window.AlchemyPreviewTools) {
    data.collections.push({ key: 'showcase-source', id: 'showcase-source', namespace, title: '第23楼 · 城门与凭证', source: { kind: 'chat', messageId: 23, swipeId: 0, hash: 'chat-23-v1' }, sourceText, chains: chains(), createdAt: 1, sourceChanged: false });
    for (const [id, document] of [['showcase-event', eventDocument()], ['showcase-monster', monsterDocument(4)]]) {
      if (document.kind === 'monster') document.profile = { species: '魔物-役使残灵', identity: '旧税所职责的继承者', temperament: '执拗守门，却会让迷路者通过；听到返乡的歌便停步', background: '废税所封门那晚，无人收回最后一名关吏的钥匙。他等来的不是交班人，而是一城被拒绝者留下的名字', signs: '桥下没有脚印，桥面却响起向城外走去的脚步；铁钥在无人触碰时依次转向', weakness: '它一次只能核对一枚名牌，查验时必须松开挡路的铁门；桥侧旧水道因此暂时可通行' };
      data.artifacts.push({ id, key: id, namespace, requestId: id, collectionKey: 'showcase-source', chainIds: ['gate'], document, ejs: document.kind === 'event' ? window.AlchemyPreviewTools.compileAlchemyEjs(document, id) : '', price: document.kind === 'event' ? 300 : 2500, pricingRevision: 'showcase', createdAt: 1, state: 'ready', currentPrompt: '' });
    }
  }
  async function before(method) { const revision = facade.contextRevision; calls.push(method); if (gates.has(method)) await gates.get(method).promise; if (revision !== facade.contextRevision) throw new Error('预览模拟：来源聊天已切换'); if (failures.has(method)) throw new Error(`预览模拟：${method} 操作失败`); }
  const find = key => { const item = data.artifacts.find(item => item.key === key); if (!item) throw new Error('卷宗不存在'); return item; };
  const stage = item => {
    if (item.state !== 'ready') throw new Error('卷宗尚不能启用');
    if (data.balance === null || data.balance < item.price) throw new Error('FP 余额不足');
    item.state = 'pending'; item.settlement = 'pending'; item.currentPrompt = '预览模拟：等待首次生效正文结算，本页面不发送正文、不修改真实FP';
    data.injectionStatus = 'active';
  };
  facade.alchemy = {
    async snapshot() { await before('snapshot'); return copy(data); },
    async listSources(kind, offset = 0) { await before('listSources'); return copy(sources.filter(item => item.kind === kind).slice(offset, offset + 30)); },
    async collect(source) {
      await before('collect');
      const item = sources.find(item => item.kind === source.kind && item.id === source.id && item.hash === source.hash);
      if (!item) throw new Error('材料已变化，请刷新来源');
      const exists = data.collections.find(row => row.source.hash === source.hash);
      if (exists) return copy(exists);
      const id = `c-${data.collections.length + 1}`;
      const collection = { key: id, id, namespace, title: item.title, source: item.kind === 'chat' ? { kind: 'chat', messageId: Number(item.id), swipeId: 0, hash: item.hash } : { kind: 'biography', key: item.id, hash: item.hash }, sourceText: item.preview, chains: [], createdAt: Date.now(), sourceChanged: false };
      data.collections.unshift(collection); save(); return copy(collection);
    },
    async extract(key) { await before('extract'); const item = data.collections.find(row => row.key === key); if (!item) throw new Error('材料不存在'); item.chains = chains(); save(); return copy(item); },
    async craft(request) {
      await before('craft');
      const price = request.kind === 'event' ? data.prices.event : data.prices.monster[request.tier - 1];
      if (price !== request.expectedPrice) throw new Error('报价已变化，请刷新后确认');
      const id = `a-${data.artifacts.length + 1}`;
      const item = { id, key: id, namespace, requestId: id, collectionKey: request.collectionKey, chainIds: copy(request.chainIds), document: request.kind === 'event' ? eventDocument() : monsterDocument(request.tier), ejs: '', price, pricingRevision: JSON.stringify(data.prices), createdAt: Date.now(), state: 'ready', settlement: 'quoted', currentPrompt: '' };
      if (item.document.kind === 'event') item.ejs = window.AlchemyPreviewTools.compileAlchemyEjs(item.document, id);
      else item.document.profile = { species: '魔物-役使残灵', identity: '旧税所职责的继承者', temperament: '执拗守门，却会让迷路者通过；听到返乡的歌便停步', background: '废税所封门那晚，无人收回最后一名关吏的钥匙。他等来的不是交班人，而是一城被拒绝者留下的名字', signs: '桥下没有脚印，桥面却响起向城外走去的脚步；铁钥在无人触碰时依次转向', weakness: '它一次只能核对一枚名牌，查验时必须松开挡路的铁门；桥侧旧水道因此暂时可通行' };
      data.artifacts.unshift(item); save();
      return copy(item);
    },
    async pay() { throw new Error('工作台不再直接扣取FP，请启用卷宗或进入历史，由首次生效正文结算'); },
    async updateEvent(key, source, expected) {
      await before('updateEvent'); const item = find(key);
      if (item.ejs !== expected) throw new Error('卷宗已有新修改，未覆盖；当前输入仍保留');
      if (item.document.kind !== 'event' || !['unpaid', 'ready', 'active'].includes(item.state)) throw new Error('这份卷宗只供查阅');
      const document = window.AlchemyPreviewTools.parseEditedAlchemyEjs(source, item.document, item.id);
      item.document = document; item.ejs = window.AlchemyPreviewTools.compileAlchemyEjs(document, item.id);
      save(); return copy(item);
    },
    async activate(key) { await before('activate'); stage(find(key)); save(); },
    async abandon(key) { await before('abandon'); const item = find(key); item.state = item.settlement === 'pending' ? 'ready' : 'abandoned'; item.settlement = item.settlement === 'pending' ? 'quoted' : item.settlement; item.currentPrompt = ''; data.injectionStatus = 'clear'; save(); },
    async enterHistory(key) { await before('enterHistory'); if (!data.canEnterHistory) throw new Error('请先遣返当前墟境'); stage(find(key)); save(); },
    async updatePrices(prices) { await before('updatePrices'); data.prices = copy(prices); save(); return copy(prices); },
    cancel() { calls.push('cancel'); },
  };
  const passage = (title, content) => ({ title, content, sourceRefs: [], inference: false });
  const date = { year: 214, month: null, day: null, age: null, era: '英雄纪元' };
  const biography = { schema: 'eyon.biography.v1', requestId: 'preview-bio', playerDirective: { raw: '追溯渡鸦城门', interpretedTarget: '渡鸦城门', hardTimeScope: '', primaryDirection: '通行制度与城门变迁', secondaryInterests: [], reconciliation: '' }, target: { type: 'object', name: '渡鸦城门', aliases: [], sourceRefs: [] }, presentation: { title: sources[2].title }, span: { mode: 'calendar', start: date, end: date, label: '英雄纪元214年' }, origin: passage('第一扇门', sourceText), stages: ['门外的队伍', '签名者消失', '废弃的税所', '冬雨里的值守', '下一位旅人'].map((title, i) => ({ id: `stage-${i}`, type: 'transition', title, span: '英雄纪元214年', diceMaterial: '', content: sources[2].preview, introduced: [], people: [], factions: [], objects: [], locations: [], sourceRefs: [], biographyUsage: [], inference: false })), status: passage('门仍然开着', sources[2].preview), summary: sources[2].preview, indexes: { people: [], factions: [], objects: [], locations: ['渡鸦城'], themes: [], potentialRuinLinks: [] }, rootTrace: sourceText, qualityChecks: { playerDirectionFulfilled: true, hardTimeScopeRespected: true, worldbookConsistent: true, diceIntegratedWithoutHijacking: true, existingBiographiesUsedResponsibly: true, rootTraceMatchesStructuredData: true } };
  facade.listBiographies = async () => [{ key: sources[2].id, namespace, biographyId: 'preview-bio', requestId: 'preview-bio', triggerMessageId: 18, assistantMessageId: 19, sourceHash: 'record-hash-not-source-hash', status: 'committed', revision: 1, biography: copy(biography), createdAt: 1, updatedAt: 1 }];
  facade.listRuinBiographyReferences = async () => [];
  facade.getRuinTaskReview = async () => null;
  facade.getRuinGeography = async () => [];
  window.addEventListener('eyon-history-workbench:context-changed', () => { data = read(); changed(); });
  window.EyonAlchemyPreview = {
    source: 'synthetic-only-no-host-writes', inspect: () => copy({ data, calls }),
    reset() { data = initial(); localStorage.removeItem(storageKey()); failures.clear(); calls.length = 0; changed(); },
    apply(patch) { Object.assign(data, copy(patch)); save(); },
    fail(method, enabled = true) { enabled ? failures.add(method) : failures.delete(method); },
    pause(method) { let release; const promise = new Promise(resolve => { release = resolve; }); gates.set(method, { promise, release }); },
    release(method) { gates.get(method)?.release(); gates.delete(method); },
  };
  if (new URLSearchParams(location.search).get('view') === 'alchemy') document.querySelector('[data-eyon-workbench-shell]').dataset.initialView = 'alchemy';
})();
