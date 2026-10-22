'use strict';
// 独立视觉原型。所有数据仅存于当前网页内存，无酒馆 / MVU / 模型连接。
const state = { view: 'ruin', expanded: true, inside: false, candidate: 0, chapter: 0, busy: false, drafts: {}, completed: 3, node: 0, archive: 0, geoMode: 'select', geoPlace: 'aethergard', settingsTab: 'appearance', taskPhase: 'empty', bookOpen: true, familySelected: '林恩', familyCleared: false, zoom: 1 };
// 外观设置独立于内容草稿；只保留在当前标签页，重置草稿不改变字体。
const typography = { workbenchFont: 'zhenkai', proseFont: 'zhenkai', readingSize: '标准' };
const fonts = {
  zhenkai: { label: '霞鹜臻楷（内置）', stack: "CourtKai,'KaiTi','STKaiti',serif" },
  sans: { label: '系统黑体', stack: "'Microsoft YaHei','PingFang SC',sans-serif" },
  song: { label: '系统宋体', stack: "'Songti SC','SimSun',serif" },
  kai: { label: '系统楷体', stack: "'KaiTi','STKaiti',serif" },
  fang: { label: '系统仿宋', stack: "'FangSong','STFangsong',serif" }
};
function fontSelect(id, selected, allowDefault = false) {
  return `<select id="${id}" aria-describedby="font-help">${allowDefault ? `<option value="default"${selected === 'default' ? ' selected' : ''}>默认混排</option>` : ''}${Object.entries(fonts).map(([key,font])=>`<option value="${key}"${selected === key ? ' selected' : ''}>${font.label}</option>`).join('')}</select>`;
}
function applyTypography() {
  const root = document.documentElement;
  const ui = fonts[typography.workbenchFont];
  for (const token of ['--sans','--serif']) {
    if (ui) root.style.setProperty(token, ui.stack);
    else root.style.removeProperty(token);
  }
  root.style.setProperty('--prose-font', fonts[typography.proseFont].stack);
  root.style.setProperty('--reading-size', typography.readingSize === '较大' ? '20px' : '18px');
}
const pages = { history: ['历史长河', 'HISTORICAL CURRENT', 'history'], family: ['宗族谱系', 'GENEALOGY ARCHIVE', 'family'], ruin: ['墟境生成', 'HISTORICAL PORTAL', 'ruin'], task: ['墟境任务', 'COMMISSION', 'task'], butterfly: ['蝴蝶效应', 'CAUSAL ECHO', 'butterfly'], biography: ['传记书库', 'SERPENT BIOGRAPHY', 'book'], settings: ['工作台设置', 'PREFERENCES', 'settings'] };
const content = document.querySelector('#content');
const navigation = document.querySelector('#navigation');
const dialog = document.querySelector('#court-dialog');
let toastTimer, generationTimer, dialogAction, dialogOpener;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const value = (key, fallback) => state.drafts[key] ?? fallback;
const input = (key, fallback, placeholder = '') => `<input data-draft="${key}" value="${esc(value(key, fallback))}" placeholder="${esc(placeholder)}">`;
const select = (key, choices, fallback) => `<select data-draft="${key}">${choices.map(c => `<option${value(key, fallback ?? choices[0]) === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>`;
const field = (label, control, note = '') => {
  if(control.includes('class="choice-set"'))return `<fieldset class="field choice-field"><legend class="field-label">${label}</legend>${control}</fieldset>`;
  const named=control.replace(/<(input|select|textarea)\b/,`<$1 aria-label="${esc(label)}"`);
  return `<label class="field"><span class="field-label">${label}</span>${named}${note ? `<span class="field-note">${note}</span>` : ''}</label>`;
};
const button = (label, action, primary = false) => `<button class="button${primary ? ' primary' : ''}" data-action="${action}">${label}</button>`;
const heading = view => `<div class="page-heading"><span class="medallion">${icon(pages[view][2])}</span><div><span class="eyebrow">${pages[view][1]}</span><h2>${pages[view][0]}</h2></div><div class="heading-actions"><span class="tag">演示资料</span></div></div>`;
const candidates = [
  { title:'钟楼下的最后一盏灯', period:'过渡期', date:'复兴纪元 462 年 10 月 14 日 — 10 月 15 日', text:[
    '城中最后一座旧钟楼即将在黎明拆除。晚钟敲过九下，守钟人仍抱着那只缺口的茶杯坐在台阶上，望着广场对面刚刚点亮的电灯。他说自己不怕失去这份差事，只是担心住在西街的盲眼姑娘再也听不见回家的钟声。',
    '一位途经的年轻制琴师在灯下停步。她没有劝慰老人，而是从工具包里取出一枚银色簧片，伏在拆下的钟锤旁试了几个音。广场渐渐安静下来，簧片发出的细响却穿过水渠，抵达了西街半开的窗。',
    '负责拆除的工头已经举起了手，听见声音，又慢慢放下。有人提议留下钟楼，有人担心新路无法修通；制琴师则指向河对岸那座尚未挂牌的车站。天色未亮，三个人围着一张空白地图，开始争论一口钟究竟应当去往哪里。',
    '此刻，老人尚未交出塔门钥匙。广场东侧的马车正在等候，西街的窗户还开着；从任何一边走近，都可能改变这场将要结束的谈话。'
  ]},
  { title:'白蛇与未署名的来信', period:'稳定期', date:'复兴纪元 463 年 3 月 8 日 — 3 月 9 日', text:[
    '春雨落在王庭长廊的黑石上。一名誊写员发现，小窗外每天都会出现一条安静的白蛇，它把无字的信纸留在窗台，又沿着藤蔓消失。信纸始终洁白，唯独折角压着一片不同的花瓣。',
    '第三天，誊写员没有关窗。她放下羽毛笔，照着花瓣上的细纹画出一条通往花园的路。负责值夜的侍从走到门边，突然认出纸上那口废弃的井：许多年前，他曾把一枚母亲留下的银戒掉在那里。',
    '两人还在争论是否应当惊动园丁，白蛇已经卷起信纸。它没有逃走，只抬起头望着廊下刚亮起的灯，仿佛在等待第三位访客。'
  ]},
  { title:'雨中的无名旌旗', period:'动荡期', date:'英雄纪元 231 年 6 月 2 日 — 6 月 3 日', text:[
    '城门关闭之前，雨中的队伍停住了。一个年轻士兵举着没有纹章的旗，身后跟着来自不同村落的人。他们没有共同的领主，也还没决定要往哪一边走。',
    '医师抹掉旗面上那行仓促写下的口号，把一条浸湿的围巾缝了上去。谁也不明白她的用意，直到城楼上亮起一盏小灯：那是失散的孩子认出母亲围巾之后，发出的第一道回应。',
    '守城官的命令仍压在案上，雨势却越来越大。士兵看着那盏灯，悄悄松开腰间的剑扣。城门会不会打开，取决于接下来谁先开口。'
  ]},
  { title:'小镇的无声戏台', period:'稳定期', date:'复兴纪元 464 年 4 月 9 日 — 4 月 10 日', text:[
    '集市收摊以后，木匠在小戏台上试装一扇门。门框太窄，抱着道具箱的演员怎么也过不去；坐在台下的孩子们反而笑了起来。她索性放下箱子，用手势演起一场没有声音的争吵。',
    '卖蜂蜜的老人没有听清台词，却第一个拍起手。木匠停下刨刀，发觉那扇装错的门恰好像自己家的厨房。几位摊主陆续搬来矮凳，谁也没有提起原定的开场时间。',
    '戏班班主赶到时，演员仍站在门框里，等着另一个人接住她伸出的手。错装的舞台尚未拆除，这一场排练也还没有名字。'
  ]},
  { title:'渡口没有姓名的旅人', period:'动荡期', date:'混乱纪元 318 年 9 月 16 日 — 9 月 17 日', text:[
    '边境的渡船只剩最后一趟。船主把灯放在桥桩上，不肯接下任何一方的旗帜。两名互不相识的旅人站在雨里，一人抱着粮袋，另一人紧紧护着一只空鸟笼。',
    '搜查队的火把从坡上照下来，粮袋的缝线却先断了。洒出的谷粒引来一群湿透的小鸟。抱鸟笼的人蹲下，帮陌生人拾起粮食，也让出了原先站着的位置。',
    '船主将踏板放下来。谁先上船，谁留下等下一次水退，仍没有决定；坡上的脚步已经近了。'
  ]}
];

const ruinStyles = {
  telling: ['随内容自动','事情始末','现场展开','贴近内心','逐步揭示','多方讲述','回忆讲述','传闻拼合'],
  pace: ['随内容自动','舒缓描写','循序推进','紧凑展开','起伏鲜明','先缓后紧'],
  mood: ['随内容自动','轻松有趣','温暖亲近','甜蜜暧昧','紧张不安','冷静克制','悲伤惋惜','热烈昂扬','复杂交织']
};
const styleHints = {
  '随内容自动':'随事件与人物处境，选择适合的笔触。',
  '事情始末':'讲清起因、发展与余波。','现场展开':'以动作和对话展开现场。',
  '贴近内心':'跟随感受、误解与选择。','逐步揭示':'新线索改变对先前细节的理解。',
  '多方讲述':'相关视角拼出一件事的全貌。','回忆讲述':'以回望的语气留下余味。',
  '传闻拼合':'见闻与痕迹逐渐补全事情。','舒缓描写':'细看少数重要瞬间。',
  '循序推进':'来由与回应一步步相连。','紧凑展开':'行动与发现紧密相接。',
  '起伏鲜明':'期待、落差与转机更鲜明。','先缓后紧':'熟悉处境后逐渐加快。',
  '轻松有趣':'从误会与小小错位中写出趣味。','温暖亲近':'用具体照顾与回应传递温度。',
  '甜蜜暧昧':'在适合的成年关系中写未说破的心意。','紧张不安':'在等待与未知中积累压力。',
  '冷静克制':'准确动作与留白承载感受。','悲伤惋惜':'珍惜与错过留下余韵。',
  '热烈昂扬':'投入与协作写出向前的力量。','复杂交织':'所得与所失在同一选择中牵动。'
};
const geoPlaces = [
  {id:'continent',name:'阿斯塔利亚大陆',parent:''},
  {id:'empire',name:'奥古斯提姆帝国',parent:'continent'},
  {id:'province',name:'艾瑟尼亚省',parent:'empire'},
  {id:'aethergard',name:'艾瑟嘉德',parent:'province'},
  {id:'harbour',name:'雾晶港',parent:'empire'},
  {id:'forest',name:'亚尔夫海姆',parent:'continent'},
  {id:'valley',name:'幽谷深林',parent:'forest'},
  {id:'west',name:'西部荒原',parent:'continent'}
];
function geoChain(id) {
  const chain = [];
  let place = geoPlaces.find(p=>p.id===id);
  while(place && chain.length < geoPlaces.length) {
    chain.unshift(place); place = geoPlaces.find(p=>p.id===place.parent);
  }
  return chain;
}
function geoPath(id) { return geoChain(id).map(p=>p.name).join(' › '); }
function geoResults() {
  const terms = String(value('customLocation','')).trim().toLowerCase().split(/\s+/).filter(Boolean);
  if(!terms.length)return '<p class="field-note">输入城市、地区或地标，也可组合上级名称。</p>';
  const matches = geoPlaces.filter(p=>terms.every(t=>geoPath(p.id).toLowerCase().includes(t)));
  return matches.length ? matches.map(p=>`<button class="geo-result" data-place="${p.id}"><strong>${p.name}</strong><small>${geoPath(p.id)}</small></button>`).join('')
    : '<p class="field-note">未找到地点，可以使用“自定义”。</p>';
}
function geographyPicker() {
  const chain=geoChain(state.geoPlace),children=geoPlaces.filter(p=>p.parent===state.geoPlace);
  return `<div class="segmented" role="group" aria-label="地点输入方式">
    ${[['select','逐级选择'],['search','搜索地名'],['custom','自定义']].map(([id,label])=>`<button data-geo-mode="${id}" aria-pressed="${state.geoMode===id}">${label}</button>`).join('')}
    </div><div class="geo-path" aria-label="已选地点">
    <button data-place="">全部地点</button>${chain.map(p=>`<span aria-hidden="true">›</span><button data-place="${p.id}">${p.name}</button>`).join('')}</div>
    ${state.geoMode==='select' ? children.length ? field('继续选择地点',`<select data-geo-level><option value="">可停在当前层级</option>${children.map(p=>`<option value="${p.id}">${p.name}</option>`).join('')}</select>`) : '<p class="field-note">已到最细层级，可自定义具体建筑。</p>' : ''}
    ${state.geoMode!=='select' ? field('检索 / 自定义地点',input('customLocation','','输入中文地名')) : ''}
    ${state.geoMode==='search' ? `<div id="geo-results" class="geo-results" aria-live="polite">${geoResults()}</div>` : ''}
    ${state.geoMode==='custom' ? '<p class="field-note">使用已知地名，或前文出现的小地点。</p>' : ''}`;
}
const clockNodes = [
  {label:'缘起',title:'晚钟之后',time:'21:00',summary:'广场尚未安静，守钟人仍握着塔门钥匙。'},
  {label:'经过',title:'窗前的簧片',time:'21:20',summary:'制琴师试响簧片，西街的窗户还没有关闭。'},
  {label:'高潮',title:'拆除队停步',time:'21:45',summary:'工头放下了举起的手，三个人开始争论钟的去处。'},
  {label:'结果',title:'黎明的未定之事',time:'05:30',summary:'搬运马车已经抵达，最后的决定仍等着有人开口。'}
];
const sceneNodes = [clockNodes,
  [['缘起','窗台的花瓣','18:00','誊写员刚发现信纸，白蛇仍停在藤蔓上。'],['经过','画出花园','18:20','侍从认出了旧井，关于信纸的解释仍不一致。'],['高潮','是否惊动园丁','18:40','两个人正在争论，尚未决定向谁求助。'],['结果','第三位访客','19:00','白蛇卷起信纸，等待廊下有人走近。']],
  [['缘起','雨中的队伍','16:00','无名的旗帜刚举起，队伍尚未决定去向。'],['经过','缝上围巾','16:15','医师放下针线，城门仍然紧闭。'],['高潮','城楼的小灯','16:30','孩子认出了围巾，士兵松开了剑扣。'],['结果','谁先开口','16:40','守城官尚未作答，雨中的人都在等待。']],
  [['缘起','窄门装错','17:00','木匠正试装门框，演员抱着道具箱。'],['经过','无声争吵','17:20','演员以手势接住意外，孩子们笑了起来。'],['高潮','摊主搬来矮凳','17:40','老人第一个鼓掌，台下逐渐坐满了人。'],['结果','伸出的手','18:00','排练尚未定名，台上的演员等人回应。']],
  [['缘起','最后一趟渡船','20:00','船主拒收旗帜，两位旅人尚未交谈。'],['经过','粮袋裂开','20:15','谷粒洒落，搜查队的火把正在靠近。'],['高潮','让出位置','20:20','抱鸟笼的人帮忙拾粮，让出了身前的踏板。'],['结果','水退之前','20:30','船主放下踏板，谁登船仍未决定。']]
];
function currentNodes() {
  return state.candidate===0 ? clockNodes : sceneNodes[state.candidate].map(([label,title,time,summary])=>({label,title,time,summary}));
}
const waveOptions = {
  scope:['顺其自然','个人','双人','小队','聚落','城市','省份级地区','国家','跨国','大陆'],
  intensity:['顺其自然','细节变化','局部改变','深刻改变','时代回响'],
  aftertaste:['随故事变化','温暖明亮','轻松诙谐','辛酸幽默','悲喜交织','庄重震撼','克制深思'],
  domain:['顺其自然','个人命运','家人与后代','风俗日常','知识技术','信仰文化','政治战争','生态地域','多个方面']
};
const waveDefaults = {scope:'顺其自然',focus:'',intensity:'顺其自然',absurdity:35,aftertaste:'随故事变化',domain:'顺其自然'};
const wavePresets = [
  ['顺其自然',{}],['人物成长',{domain:'个人命运',absurdity:20,aftertaste:'悲喜交织'}],
  ['意外与幽默',{absurdity:75,aftertaste:'轻松诙谐'}],
  ['跨国回响',{scope:'跨国',intensity:'时代回响',absurdity:50}]
];
function oddLabel(n) { return n<20?'朴素':n<40?'微妙':n<60?'离奇':n<80?'奇诞':'极诞'; }
const archives = [
  {title:'无名旌旗',time:'今日 21:40',scope:'城市',action:'在城门前，把医师留下的围巾交给了举旗的士兵。',
   evidence:'城门前的孩子挥着同样颜色的围巾，守卫没有拔剑，而是侧身让出一条路。',
   history:'士兵用围巾辨认失散的家人，最先找到的是一名敌城医师的孩子。战后，这些互相寻找的人组织起河岸渡船。两座曾经交战的城市第一次共用一处码头，旗帜不再标记领主，而用来告诉远行的人：这里有人在等。'},
  {title:'迟到的钟声',time:'昨日 23:06',scope:'聚落',action:'让制琴师带走了旧钟的簧片，没有替她决定去向。',
   evidence:'河对岸的新车站还未挂牌，孩子们已经学会循着钟声找到渡船。',
   history:'制琴师把簧片装在渡船上。浓雾中，一艘商船循声靠岸，船上的旅人留下来修整旧码头。十几年后，往来的人们在河湾定居，一座原本没有名字的聚落，因每天迟到半刻的钟声得名。'}
];
function archiveReader(item) {
  return `<article class="archive-reading"><span class="eyebrow">CAUSAL ARCHIVE</span><h3>蝴蝶效应日志：${esc(item.title)}</h3><span class="tag">波及范围 ${esc(item.scope)}</span>
    <dl class="archive-facts"><div><dt>墟境行动记录</dt><dd>${esc(item.action)}</dd></div><div><dt>现世落点</dt><dd>艾瑟嘉德河岸，晚班渡船的码头。</dd></div><div><dt>可感知证据</dt><dd>${esc(item.evidence)}</dd></div></dl>
    <h4>历史演变</h4><div class="prose"><p>${esc(item.history)}</p></div></article>`;
}
function helpText(key, fallback) { return styleHints[value(key,fallback)] || styleHints['随内容自动']; }

function navButton(id, label, glyph, sub = false) {
  const locked = ['task','butterfly'].includes(id) && !state.inside;
  return `<button class="nav-button${state.view === id ? ' active' : ''}" data-view="${id}" ${state.view === id ? 'aria-current="page"' : ''} ${locked ? 'disabled' : ''}>${icon(glyph)}<span>${label}</span>${locked ? '<span class="nav-lock">锁定</span>' : ''}</button>`;
}
function renderNavigation() {
  navigation.innerHTML = navButton('history','历史长河','history') + navButton('family','宗族谱系','family') + `<button class="nav-button${['ruin','task','butterfly'].includes(state.view) ? ' active' : ''}" data-action="ruin-menu" aria-expanded="${state.expanded}">${icon('ruin')}<span>墟境探索</span><span class="nav-caret">${state.expanded ? '⌄' : '›'}</span></button>` + (state.expanded ? `<div class="nav-sub">${navButton('ruin','墟境生成','ruin',true)}${navButton('task','墟境任务','task',true)}${navButton('butterfly','蝴蝶效应','butterfly',true)}</div>` : '') + navButton('biography','传记书库','book') + navButton('settings','工作台设置','settings');
  document.querySelector('#scene-label').textContent = state.inside ? '墟境 · 演示' : '现世 · 演示';
  document.querySelector('#scene-toggle').setAttribute('aria-pressed', String(state.inside));
}
function historyPage() {
  const item=archives[state.archive] || archives[0];
  return `${state.lastDeparture!==undefined?`<details class="departure-receipt"><summary>本次演示遣返已完成 · 查看保留的最后行动</summary><p>${esc(state.lastDeparture||'输入框为空，按已确认方案演示遣返。')}</p><small>没有生成新档案，也没有发送酒馆消息。</small></details>`:''}<div class="time-overview">
    <section class="panel time-plane"><span class="eyebrow">REALITY ANCHOR</span><h3>现实锚点</h3><strong>复兴纪元 488 年 10 月 12 日　19:40</strong><p>艾瑟嘉德 · 河岸码头</p><span class="tag">${state.inside?'本轮已锁定':'随现世更新'}</span></section>
    <section class="panel time-plane"><span class="eyebrow">HISTORICAL RUIN</span><h3>墟境时空</h3><strong>${state.inside?candidates[state.candidate].date.split(' — ')[0]+'　'+currentNodes()[state.node].time:'尚未进入'}</strong><p>${state.inside?esc(candidates[state.candidate].title):'从候选史稿选择一个历史节点'}</p>${button(state.inside?'继续探索':'前往墟境生成',state.inside?'open-task':'open-ruin')}</section>
  </div><section class="panel runtime-panel"><div class="panel-head"><h3>运行状态</h3>${icon('history')}</div><div class="runtime-grid">
    <div><small>流程状态</small><strong>${state.inside?'正在探索':'现世待命'}</strong></div><div><small>墟境轮次</small><strong>${state.inside?'本轮演示':'未开始'}</strong></div><div><small>现实锚点</small><strong>${state.inside?'已锁定':'随时地更新'}</strong></div><div><small>蝴蝶效应档案</small><strong>${archives.length} 份示例</strong></div>
  </div></section><section class="panel archive-shell"><div class="panel-head"><div><span class="eyebrow">THE RIVER REMEMBERS</span><h3>蝴蝶效应档案</h3></div><span class="tag">静态样稿</span></div><div class="archive-layout">
    <nav class="archive-index" aria-label="蝴蝶效应档案">${archives.map((a,i)=>`<button data-archive="${i}" aria-pressed="${i===state.archive}"><span>${a.time}</span><strong>${esc(a.title)}</strong><small>${esc(a.scope)}级观察</small></button>`).join('')}</nav>
    <div>${archiveReader(item)}</div>
  </div></section>`;
}
function ruinPage() {
  if(state.inside)return `<section class="panel lock-panel">${icon('ruin')}<h3>您已置身墟境</h3><p>本轮探索结束前，暂不能重建新的史稿。</p>${button('前往墟境任务','open-task',true)} ${button('打开蝴蝶效应','open-butterfly')}</section>`;
  const nodes=currentNodes(), c=candidates[state.candidate], n=nodes[state.node], count=Number(value('count',3));
  const ready=!state.busy || state.candidate<state.completed;
  return `<div class="ruin-layout"><section class="panel ruin-config" aria-label="编排历史">
    <div class="panel-head"><div><span class="eyebrow">COMPOSE</span><h3>编排历史</h3></div>${icon('ruin')}</div><fieldset class="composer-fields" ${state.busy?'disabled':''}>
    <div class="form-section"><div class="section-marker"><span class="number">01</span><h3>历史舞台</h3>${icon('map')}</div>
      ${field('所属纪元',select('era',['创世纪元','神明纪元','混乱纪元','英雄纪元','复兴纪元','自定义纪元'],'复兴纪元'))}
      ${value('era','复兴纪元')==='自定义纪元'?field('纪年名称',input('customEra','','输入纪年名称')):''}
      <span class="field-label">地点范围</span>${geographyPicker()}
      <div class="date-heading"><span>时间范围</span><small>选填</small></div>
      <div class="date-grid">${[['start','起始'],['end','结束']].map(([key,label])=>`<div><strong>${label}</strong><div class="date-parts">${[['','年'],['Month','月'],['Day','日']].map(([part,suffix])=>field(label+suffix,input(key+part,'',suffix))).join('')}</div></div>`).join('')}</div>
    </div>
    <div class="form-section"><div class="section-marker"><span class="number">02</span><h3>探索对象</h3>${icon('book')}</div>
      ${field('参考方向',`<textarea data-draft="direction">${esc(value('direction','一座将要被拆除的钟楼，与不愿让钟声消失的人们。'))}</textarea>`)}
      ${field('重点参考人物',input('actor','','输入人物或称谓（选填）'))}
      <label class="check-list reference-toggle"><input type="checkbox" data-draft="autoFamily" ${value('autoFamily',false)?'checked':''}>自动关联宗族人物</label>
      <div class="reference-caption"><span>重点参考传记</span><small>选填</small></div>
      ${value('bioReference',false)?'<div class="reference-token">守钟人与制琴师<button data-action="remove-bio" aria-label="移除重点参考传记">×</button></div>':'<p class="field-note">从传记书库加入。</p>'}
    </div>
    <div class="form-section"><div class="section-marker"><span class="number">03</span><h3>讲述气质</h3><button class="text-button" data-action="random-style">⚄ 换一组</button></div>
      <div class="period-config">${Array.from({length:count},(_,i)=>field('候选 '+(i+1),select('period'+i,['稳定期','过渡期','动荡期'],candidates[i].period))).join('')}</div>
      ${field('讲述方式',select('telling',ruinStyles.telling,'逐步揭示'))}
      ${field('叙事节奏',select('pace',ruinStyles.pace,'舒缓描写'))}
      ${field('情绪色彩',select('mood',ruinStyles.mood,'悲伤惋惜'))}
      <p class="field-note" id="ruin-style-hint">${esc(helpText('telling','逐步揭示'))} ${esc(helpText('pace','舒缓描写'))}</p>
      ${field('候选数量',select('count',['3','4','5'],'3'))}
      <div class="button-row"><button class="button primary wide" data-action="generate">${icon('ruin')} ${state.busy?'正在演示生成…':'演示生成 '+count+' 篇史稿'}</button></div>
      ${button('重置设定','reset-ruin')}
    </div></fieldset></section>
    <div class="ruin-reading"><section class="panel reader" aria-label="历史正文">
      <div class="reader-top"><div><span class="eyebrow">READ</span><strong>阅览史稿</strong><span class="subtle">候选 ${state.candidate+1} / ${count}</span></div><button class="button" data-action="refresh-view" aria-label="刷新史稿">↻</button></div>
      <div class="candidate-index" aria-label="候选史稿">${candidates.slice(0,count).map((item,i)=>`<button data-candidate="${i}" aria-label="候选史稿 ${i+1}" aria-pressed="${i===state.candidate}"><span>0${i+1}</span><div><strong>${item.title}</strong><small>${value('period'+i,item.period)}　${state.busy?(i<state.completed?'就绪':i===state.completed?'正在展开':'等待'):'示例就绪'}</small></div></button>`).join('')}</div>
      <div id="generation-progress" class="progress-box" role="status" aria-live="polite" ${state.busy?'':'hidden'}><p id="progress-caption">准备展开史稿</p><div class="progress-track"><span id="progress-fill"></span></div><button class="text-button" data-action="stop-generation">停止演示</button></div>
      ${ready?`<article class="manuscript"><div class="chapter-kicker">A MOMENT BEFORE THE TURN</div><h3>${c.title}</h3><div class="date-line">${c.date} / ${value('period'+state.candidate,c.period)}</div><div class="ornament">✧</div><div class="prose">${c.text.map(p=>`<p>${p}</p>`).join('')}</div></article>`:'<div class="pending-sheet" role="status">这一篇正在展开，已完成的史稿可继续阅览。</div>'}
      <div class="reader-bottom"><span class="subtle">静态示例，用于体验阅读与操作</span><span class="tag">全文阅览</span></div>
    </section><section class="panel node-panel"><div class="panel-head"><h3>因果节点</h3><span class="tag">四阶段</span></div>
      <div class="node-options">${nodes.map((item,i)=>`<button data-node="${i}" aria-pressed="${i===state.node}"><small>0${i+1}　${item.label}</small><strong>${item.title}</strong><span>${item.time}</span></button>`).join('')}</div>
      <div class="node-detail"><div><strong>${n.title}</strong><p>${n.summary}</p></div><button class="button primary" data-action="enter" ${ready&&!state.busy?'':'disabled'}>从此处进入 ${icon('arrow')}</button></div>
    </section></div></div>`;
}
function familyPage() {
  const creation=value('familyTemplate','自动识别身份')==='构装体／机器人／创造物';
  const actor=value('familyActor','林恩 · 演示角色').split(' · ')[0];
  const people=creation?[
    ['设计源流','索伦工坊','创造机构'],['核心原型','白曜核心','原型构装'],
    ['创造者','艾琳','机巧师'],['原型同源','艾琳零号','第一代构装'],
    ['当前个体','艾琳一号','本体'],['同批个体','艾琳二号','同源构装'],
    ['迭代后继','艾琳三号','技术传承']
  ]:[
    ['祖父','奥尔','钟楼守望者'],['祖母','艾琳','制琴匠'],
    ['父亲','马修','钟楼守望者'],['母亲','莉亚','花园管理员'],
    ['叔父','里斯','河岸渡船人'],['本人',actor,actor==='米娅'?'旅行医师':'制琴师'],['姐姐',actor==='米娅'?'林恩':'米娅',actor==='米娅'?'制琴师':'旅行医师']
  ];
  const rows=creation?[people.slice(0,2),people.slice(2,4),people.slice(4)]:[people.slice(0,2),people.slice(2,5),people.slice(5)];
  const selected=people.find(p=>p[1]===state.familySelected)||people[creation?4:5];
  return `<div class="family-layout"><section class="panel"><div class="panel-head"><h3>谱系中心</h3>${icon('family')}</div><div class="panel-body">
    ${field('选择 MVU 已有角色',select('familyActor',['林恩 · 演示角色','米娅 · 演示角色','艾琳一号 · 演示构装'],'林恩 · 演示角色'))}
    ${field('身份与谱系方式',select('familyTemplate',['自动识别身份','本世界原生','同世界时间穿越','异界穿越','灵魂夺舍','转生','收养谱系','构装体／机器人／创造物'],'自动识别身份'))}
    ${field('身份补充',`<textarea data-draft="identity" placeholder="可补充身份与来源，不确定处保留待考">${esc(value('identity','钟楼守望者家族'))}</textarea>`)}
    <div class="split-fields">${field(creation?'源流代数':'祖辈追溯',select('ancestors',['1 代','2 代','3 代','4 代','5 代','6 代','7 代','8 代'],'2 代'))}${field(creation?'传承代数':'后代追溯',select('descendants',['0 代','1 代','2 代','3 代','4 代','5 代','6 代'],'0 代'))}</div>
    ${field('每代最多人物',select('members',['1 人','2 人','3 人','4 人','5 人','6 人','7 人'],'7 人'))}
    ${button(state.familyCleared?'构建宗族谱系':'重新构建谱系','family-build',true)}
    <div class="button-row"><button class="button danger wide" data-action="family-clear" ${state.familyCleared?'disabled':''}>清空当前人物谱系</button></div>
    <div id="person-detail" class="person-detail" aria-live="polite">${state.familyCleared?'<p>尚无谱系记录</p>':`<span class="eyebrow">SELECTED PERSON</span><h3>${esc(selected[1])}</h3><dl class="compact-facts"><div><dt>关系</dt><dd>${selected[0]}</dd></div><div><dt>身份</dt><dd>${selected[2]}</dd></div><div><dt>资料</dt><dd>静态样稿，不对应真实 MVU。</dd></div></dl><button class="button" data-action="family-reference">${value('actor','')===selected[1]?'已加入':'加入'}墟境重点参考</button>`}</div>
  </div></section><section class="panel"><div class="panel-head family-toolbar"><div><span class="eyebrow">LINEAGE</span><h3>${creation?'创造与传承':'家庭与亲缘'}</h3></div><div class="button-row"><button class="icon-button" data-zoom="-0.1" aria-label="缩小谱系">−</button><button class="icon-button" data-action="family-center" aria-label="居中谱系">◎</button><button class="icon-button" data-zoom="0.1" aria-label="放大谱系">＋</button></div></div>
    ${state.familyCleared?'<div class="lock-panel"><h3>尚无谱系</h3><p>选择人物后，构建一份新的谱系。</p></div>':`<p class="canvas-hint">点击人物查看详情，缩放与滚动查看脉络。</p><div class="family-canvas"><div class="family-tree" style="zoom:${state.zoom}">${rows.map(row=>`<div class="family-row">${row.map(p=>person(...p,p[1]===selected[1])).join('')}</div>`).join('')}</div></div>`}
  </section></div>`;
}
function person(relation,name,note,selected=false) {
  return `<button class="family-person${selected?' selected':''}" data-person="${esc(name)}" aria-pressed="${selected}"><small>${relation}</small><strong>${esc(name)}</strong><span>${note}</span></button>`;
}
function taskPage() {
  const sealed=state.taskPhase==='staged',review=state.taskPhase!=='empty';
  return `<div class="helper-strip">本轮墟境：${esc(candidates[state.candidate].title)}　｜　任务草案尚未写入真实正文</div>
  <div class="commission-layout"><section class="panel"><div class="panel-head"><div><span class="eyebrow">COMPOSE A COMMISSION</span><h3>把此刻想做的事告诉伊雍</h3></div>${icon('task')}</div><div class="panel-body">
    ${field('你想做什么',`<textarea data-draft="taskDirection" placeholder="可以是玩闹、调查，也可以是一个认真目标。">${esc(value('taskDirection','让旧钟在河对岸再响一次。'))}</textarea>`)}
    ${taskChoices('演绎权限','taskInterpretation',[['原意锁定','不替你补目的'],['情境补全','补足现场的阻碍'],['自由演绎','允许已有线索带来波折']],'情境补全')}
    ${taskChoices('任务规模','taskScale',[['即时互动','当场一两步完成'],['短程目标','当前或相邻场景'],['阶段任务','跨场景逐步推进']],'短程目标')}
    <div class="button-row">${button(review?'重新拟定草案':'拟定任务草案','task-create',true)}</div>
    <p class="field-note">此处展示静态草案与确认流程，不调用模型。</p>
  </div></section><section class="panel commission-sheet"><div class="panel-head"><div><span class="eyebrow">REVIEW & SEAL</span><h3>${sealed?'等待亲自发送':review?'核准任务草案':'任务草案'}</h3></div><span class="tag">${sealed?'已暂存':review?'待核准':'待拟定'}</span></div><div class="panel-body">
    ${review?`<fieldset class="review-fields" ${sealed?'disabled':''}>
      ${field('任务名称',input('taskTitle','让旧钟再响一次'))}
      ${field('委托人','<input value="伊雍" disabled>')}
      ${field('任务详情',`<textarea data-draft="taskDetail">${esc(value('taskDetail',String(value('taskDirection','观察钟楼现场，与愿意接手的人讨论下一步。'))))}</textarea>`)}
      ${field('任务目标',`<textarea data-draft="taskObjective">${esc(value('taskObjective','确认旧钟可以安置的位置，把决定交还给现场的人。'))}</textarea>`)}
    </fieldset><div class="commission-reward"><small>奖励 · 演示</small><p>获得一次新的交谈机会。</p></div>
    ${sealed?'<p class="field-note">确认语句已暂存于网页演示输入框；没有发送消息，也没有创建真实任务。</p>':button('写入演示输入框，待我发送','task-stage',true)}
    ${sealed?field('演示输入框',`<textarea readonly>${esc('我接受任务：'+value('taskTitle','让旧钟再响一次')+'。')}</textarea>`):''}`:'<div class="empty-panel">先拟定一项任务，再编辑名称、详情与目标。</div>'}
  </div></section></div><div class="return-bar"><p>任务是介入现场的方向，不替玩家完成行动。</p>${button('前往蝴蝶效应控制台','open-butterfly',true)}</div>`;
}
function taskChoices(label,key,choices,fallback) {
  return `<fieldset class="choice-field task-choice"><legend class="field-label">${label}</legend><div>${choices.map(([name,note])=>`<button data-choice-key="${key}" data-choice-value="${name}" aria-pressed="${value(key,fallback)===name}"><strong>${name}</strong><small>${note}</small></button>`).join('')}</div></fieldset>`;
}
function butterflyPage() {
  const confirmed=value('confirmed',false);
  return `<section class="butterfly-intro"><div><span class="eyebrow">THE SHAPE OF A RIPPLE</span><h3>让历史继续，不替历史写结局</h3><p>调整观察尺度与故事倾向，意外仍交给历史。</p></div><span id="plan-status" class="tag lit">${confirmed?'本轮方案已确认':'本轮方案待确认'}</span></section>
    <div class="preset-row" role="group" aria-label="默认参考方案">${wavePresets.map(([name],i)=>`<button class="button" data-preset="${i}">${name}</button>`).join('')}${button('⚄ 随机一组','random-wave')}</div>
    <div class="wave-grid"><section class="panel wave-panel"><div class="panel-head">${icon('map')}<div><span class="eyebrow">01 / OBSERVE</span><h3>观察哪里</h3></div></div><div class="panel-body">
      ${field('波及范围',select('scope',waveOptions.scope,waveDefaults.scope),'主要观察尺度，不是实际影响的天花板。')}
      ${field('关注对象',input('focus','','人物、事件、地方或问题；可留空'),'想靠近什么，不指定结局。')}
    </div></section><section class="panel wave-panel"><div class="panel-head">${icon('history')}<div><span class="eyebrow">02 / DIVERGE</span><h3>怎样走岔</h3></div></div><div class="panel-body">
      ${field('改写深度',select('intensity',waveOptions.intensity,waveDefaults.intensity),'细节变化、关键转折，也可以是短促的时代事件。')}
      ${field('离奇程度',`<input type="range" min="0" max="100" step="1" data-draft="absurdity" value="${esc(value('absurdity',35))}" aria-valuetext="${oddLabel(Number(value('absurdity',35)))}"><div class="range-labels"><span>朴素</span><output id="absurdity-value">${value('absurdity',35)}　${oddLabel(Number(value('absurdity',35)))}</output><span>极诞</span></div>`)}
    </div></section><section class="panel wave-panel"><div class="panel-head">${icon('butterfly')}<div><span class="eyebrow">03 / EXPERIENCE</span><h3>读来如何</h3></div></div><div class="panel-body">
      ${field('读起来什么感觉',select('aftertaste',waveOptions.aftertaste,waveDefaults.aftertaste))}
      ${field('侧重领域',select('domain',waveOptions.domain,waveDefaults.domain),'可以选顺其自然，让内容随实际拐点展开。')}
    </div></section></div>
    <section class="preview-callout"><h3>这组可能写出…</h3><p id="wave-preview" role="status" aria-live="polite"></p></section>
    <section class="panel departure-sheet"><div class="panel-head"><div><span class="eyebrow">BEFORE DEPARTURE</span><h3>遣返前的行动</h3></div><span class="tag">正文输入框示意</span></div><div class="panel-body">
      ${field('正文输入框（演示）',`<textarea data-draft="lastAction" placeholder="可以补充最后的行动；留空也能演示遣返。">${esc(value('lastAction','我把写着新钟站位置的纸条交给制琴师，让她自行决定。'))}</textarea>`)}
      <p class="field-note">正式工作台读取酒馆输入框；此处仅演示这段文字随遣返保留。</p>
    </div></section>
    <div class="return-bar"><div><p>确认方案后才能遣返，修改选项后需重新确认。</p><span class="field-note">只切换网页演示状态，不向酒馆发送。</span></div><div class="button-row"><button id="confirm-plan" class="button" data-action="confirm-plan">${confirmed?'方案已确认':'确认本轮方案'}</button><button id="return-button" class="button primary" data-action="return" ${confirmed?'':'disabled'}>${icon('serpent')} 遣返现世</button></div></div>`;
}
const chapters=[
  {title:'起源：钟声尚未落下',date:'复兴纪元 462 年',text:[
    '林恩第一次走进钟楼时，楼梯上还没有扶手。她跟在父亲身后，抱着一只装满木屑的小盒，听见钟声从头顶掠过。那时她以为城里的每个人都能听见同样的声音。',
    '许多年后，工头把拆除告示贴在门上。父亲把钥匙放进她的掌心，没有嘱咐她保住钟楼，只说：“你做琴，应该比我知道，一种声音能去什么地方。”',
    '她把旧钟的裂纹画在工具包背面，拎着簧片去了西街。那扇窗一直开着，窗里的人没问她是谁，而是先问：今天怎么还没有响钟？'
  ]},
  {title:'迁徙：河对岸的第一声',date:'复兴纪元 463 年',text:[
    '新车站落成的那天，林恩迟到了。渡船被雾留在河心，她站在船头，突然听见熟悉的低音从另一边传来。旧钟已经挂上了站台，缺口朝着西街。',
    '第一班列车还没到，许多人却先来听钟。他们从声音里辨认时间，也辨认失去多年的家。她这才发现，父亲守了半生的并不是那座塔。'
  ]},
  {title:'现状：迟到的旅人',date:'复兴纪元 488 年',text:[
    '夜里的渡船比从前慢了些。站台上，一个陌生旅人望着那口旧钟，忽然露出了一种无法解释的笑。他伸手摸了摸衣袋，像是想起自己曾经留下的一张纸。',
    '林恩没有问。她把长椅上的工具包挪开，让出一个位置。钟声停下之后，远处还有人沿着河岸走来。'
  ]}
];
function biographyPage() {
  const c=chapters[state.chapter], query=String(value('bookSearch',''));
  const match='守钟人与制琴师'.includes(query.trim());
  return `<div class="biography-layout"><aside class="panel"><div class="biography-cover">${icon('book')}<div><span class="eyebrow">ARCHIVE SHELF / 01</span><h3>藏书目录</h3></div></div><div class="panel-body">
    ${field('检索传记',input('bookSearch','','输入标题'))}<div id="book-results">${match?'<button class="book-tab" data-action="book-select" aria-pressed="true"><strong>守钟人与制琴师</strong><small>人物与钟声的迁徙 · 3 章</small></button>':'<p class="field-note">没有匹配的传记。</p>'}</div>
    <div class="button-row">${button(value('bioReference',false)?'移出墟境参考':'加入墟境参考','toggle-bio')}</div>
  </div><nav class="chapter-list" aria-label="传记章节">${chapters.map((ch,i)=>`<button data-chapter="${i}" class="${i===state.chapter?'active':''}" ${i===state.chapter?'aria-current="page"':''}><small>CHAPTER 0${i+1}</small>${ch.title.split('：')[0]}<span class="field-note">${ch.date}</span></button>`).join('')}</nav><div class="panel-body">${button('查看传记摘要','biography-summary')}</div></aside>
    ${state.bookOpen?`<article class="panel reader"><div class="reader-top"><span class="eyebrow">THE BIOGRAPHICAL ARCHIVE</span><button class="button" data-action="book-close">返回封面</button></div><div class="manuscript"><div class="chapter-kicker">${c.date}</div><h3>${c.title}</h3><div class="ornament">✧</div><div class="prose">${c.text.map(p=>`<p>${p}</p>`).join('')}</div></div><div class="reader-bottom"><span class="subtle">0${state.chapter+1} / 03　全文阅览</span><button class="button" data-action="next-chapter">下一章 ${icon('arrow')}</button></div></article>`
    :`<section class="panel book-cover"><span class="eyebrow">ROOT TRACE / SERPENT BIOGRAPHY</span>${icon('book')}<h3>守钟人与制琴师</h3><p>从一座旧钟楼，到河对岸的第一声。</p><span class="tag">演示典籍 · 3 章</span><div class="button-row">${button('展开王庭典籍','book-open',true)}</div></section>`}
  </div>`;
}
function settingsPage() {
  const tabs=[['appearance','外观皮肤','moon'],['api','API调用','settings'],['retrieval','资料检索','book'],['data','数据管理','history']];
  const frames={
    appearance:()=>`<div class="settings-layout"><section class="panel"><div class="panel-head"><h3>外观与阅读</h3>${icon('moon')}</div><div class="panel-body">
      <p class="settings-note">夜晚为紫黑王庭，白天为银灰与淡紫日光。</p>
      <div class="setting-row"><label for="appearance">页面配色</label><select id="appearance"><option value="night" ${document.documentElement.dataset.theme==='night'?'selected':''}>紫黑王庭</option><option value="moon" ${document.documentElement.dataset.theme==='moon'?'selected':''}>白昼王庭</option></select></div>
      <div class="setting-row"><label for="animation">减少动态效果</label><input id="animation" type="checkbox" checked disabled></div><p class="field-note">标题艺术字与英文品牌保留原设计。</p>
    </div></section><section class="panel"><div class="panel-head"><h3>字体与排字</h3>${icon('book')}</div><div class="panel-body">
      <div class="setting-row"><label for="workbench-font">工作台字体</label>${fontSelect('workbench-font',typography.workbenchFont,true)}</div>
      <div class="setting-row"><label for="prose-font">正文字体</label>${fontSelect('prose-font',typography.proseFont)}</div>
      <div class="setting-row"><label for="reading-size">正文字号</label><select id="reading-size">${['标准','较大'].map(size=>`<option${typography.readingSize===size?' selected':''}>${size}</option>`).join('')}</select></div>
      <p class="field-note" id="font-help">两者默认霞鹜臻楷。即时生效；系统字体随设备而异。</p>
      <div class="font-preview" aria-label="字体预览"><span class="font-preview-label">工作台</span><div class="font-ui-preview">历史长河　宗族谱系　墟境探索</div><span class="font-preview-label">正文</span><p class="font-prose-preview">晚钟落下，白蛇沿银灰石阶游过。伊雍翻开书页，等待下一段历史。</p></div>
    </div></section></div>`,
    api:()=>`<div class="settings-layout"><section class="panel"><div class="panel-head"><h3>生成模块 API</h3>${icon('settings')}</div><div class="panel-body">
      ${field('使用模块',select('apiModule',['宗族谱系','墟境生成','寻根溯源','蝴蝶效应结算'],'蝴蝶效应结算'))}
      ${field('连接方式',select('apiSource',['沿用酒馆连接','自定义 API'],'自定义 API'))}
      ${field('接口地址（只读示意）','<input value="https://api.example.invalid/v1" readonly>')}
      ${field('API 密钥（不接收凭据）','<input value="原型不读取、不保存密钥" disabled>')}
      ${field('已选择模型（示意）','<input value="未连接模型" readonly>')}
      <div class="button-row">${button('演示保存当前模块','save',true)}${button('演示应用到全部模块','save')}</div>
    </div></section><aside class="eyon-note">${icon('serpent')}<h3>连接边界</h3><blockquote>正式工作台可配置四项生成能力。这间网页王庭只展示布局，所有操作不联网、不调用模型。</blockquote><span class="tag">无真实 API 配置</span></aside></div>`,
    retrieval:()=>`<section class="panel"><div class="panel-head"><div><span class="eyebrow">SOURCE BOUNDARIES</span><h3>世界书资料清单</h3></div>${icon('book')}</div><div class="panel-body">
      <p class="settings-note">展示角色卡与全局资料的选择层级，不改变真实世界书或正文注入。</p>
      <label class="check-list"><input type="checkbox" data-draft="mergeAliases" ${value('mergeAliases',true)?'checked':''}>合并人物别名</label>
      <details class="source-group" open><summary>角色卡世界书 <span>3 条示例</span></summary>
        ${[['people','人物与家族','人物身份、别名与经历'],['places','地区与地理','纪元、城市与活动地点'],['events','历史事件','相关时期与事件原文']].map(([key,name,note])=>`<label class="source-row"><input type="checkbox" data-draft="source:${key}" ${value('source:'+key,true)?'checked':''}><span><strong>${name}</strong><small>${note}</small></span></label>`).join('')}
      </details><details class="source-group" open><summary>全局世界书 <span>未接入</span></summary><p class="field-note">原型不读取任何全局资料。</p></details>
    </div></section>`,
    data:()=>`<div class="settings-layout"><section class="panel"><div class="panel-head"><h3>数据管理</h3>${icon('history')}</div><div class="panel-body">
      <dl class="compact-facts"><div><dt>资料范围</dt><dd>当前网页内存</dd></div><div><dt>运行状态</dt><dd>${state.inside?'探索中 · 演示':'现世待命 · 演示'}</dd></div><div><dt>真实存档</dt><dd>未连接</dd></div></dl>
      <div class="button-row">${button('检查演示资料','inspect-data')}${button('重置演示草稿','reset')}</div>
      <p class="field-note">刷新恢复示例。重置内容草稿不改变本次排字与主题。</p>
    </div></section><section class="panel"><div class="panel-head"><h3>生成与召回诊断</h3><span class="tag">只读样式</span></div><div class="panel-body">
      <details class="source-group" open><summary>模型请求状态</summary><p class="field-note">零请求。本原型只读取本地样稿与素材。</p></details>
      <details class="source-group" open><summary>聊天与资料隔离</summary><p class="field-note">未连接聊天、MVU、世界书或工作台数据库。</p></details>
      <details class="source-group"><summary>记忆召回状态</summary><p class="field-note">正式工作台在此展示实际注入与召回信息；本页没有注入行为。</p></details>
    </div></section></div>`
  };
  return `<nav class="settings-tabs" aria-label="设置分类">${tabs.map(([id,label,glyph])=>`<button data-settings-tab="${id}" aria-pressed="${state.settingsTab===id}">${icon(glyph)}${label}</button>`).join('')}</nav>${frames[state.settingsTab]()}`;
}
function updateWavePreview() {
  const target=document.querySelector('#wave-preview');
  if(target) {
    const scope=value('scope',waveDefaults.scope),focus=String(value('focus','')).trim();
    target.textContent=(scope==='顺其自然'?'随真实拐点选择观察尺度。':'主要观察'+scope+'，不是限制历史只能改变这么多。')+
      (focus?'靠近“'+focus+'”的处境与历史位置。':'')+
      '偏向'+value('intensity',waveDefaults.intensity)+'与'+oddLabel(Number(value('absurdity',35)))+'，读感'+value('aftertaste',waveDefaults.aftertaste)+'；'+
      (value('domain',waveDefaults.domain)==='顺其自然'?'领域随历史生长。':'重点靠近'+value('domain',waveDefaults.domain)+'。')+
      '变化可以离开最初事件，由新的选择接力；结局不预定。';
  }
  const hint=document.querySelector('#ruin-style-hint');
  if(hint)hint.textContent=[helpText('telling','逐步揭示'),helpText('pace','舒缓描写'),helpText('mood','悲伤惋惜')].join(' ');
}
function invalidatePlan() {
  state.drafts.confirmed=false;
  const status=document.querySelector('#plan-status'),button=document.querySelector('#return-button'),confirmButton=document.querySelector('#confirm-plan');
  if(status)status.textContent='本轮方案待确认';
  if(button)button.disabled=true;
  if(confirmButton)confirmButton.textContent='确认本轮方案';
}
function renderPage(){
  renderNavigation();
  const renderers={history:historyPage,family:familyPage,ruin:ruinPage,task:taskPage,butterfly:butterflyPage,biography:biographyPage,settings:settingsPage};
  content.innerHTML=heading(state.view)+renderers[state.view]();
  content.dataset.view=state.view;
  updateWavePreview();
  if(state.busy) updateProgress();
}
function navigate(view){if(!pages[view])return;if(['task','butterfly'].includes(view)&&!state.inside){toast('进入墟境后才会解锁这个页面。');return;}state.view=view;if(['ruin','task','butterfly'].includes(view))state.expanded=true;renderPage();}
function toast(copy){const t=document.querySelector('#toast');t.textContent=copy;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true;},4000);}
function confirm(title,copy,action){
  document.querySelector('#dialog-title').textContent=title;
  document.querySelector('#dialog-copy').textContent=copy;
  dialogAction=action;dialogOpener=document.activeElement;
  dialog.returnValue='';dialog.showModal();
}
dialog.addEventListener('close',()=>{
  if(dialog.returnValue==='confirm')dialogAction?.();
  dialogAction=undefined;if(dialogOpener?.isConnected)dialogOpener.focus();
});
function updateProgress(){
  const count=Number(value('count',3)),p=document.querySelector('#progress-caption'),fill=document.querySelector('#progress-fill');
  if(p)p.textContent='演示展开史稿：已完成 '+state.completed+' / '+count+(state.completed<count?'，下一篇正在展开…':'');
  if(fill)fill.style.width=state.completed/count*100+'%';
}
function stopGeneration(){
  clearInterval(generationTimer);generationTimer=undefined;
  state.busy=false;state.completed=Number(value('count',3));
}
function generate(){
  if(state.busy||state.inside)return;
  const count=Number(value('count',3));
  state.busy=true;state.completed=0;state.candidate=0;state.node=0;renderPage();
  generationTimer=setInterval(()=>{
    state.completed++;state.candidate=state.completed-1;state.node=0;
    if(state.completed>=count)stopGeneration();
    if(state.view==='ruin')renderPage();
    if(!state.busy)toast('演示完成：'+count+' 篇静态史稿已逐篇自动刷新。设定不调用模型。');
  },1000);
}
function theme(next){
  document.documentElement.dataset.theme=next;
  const toggle=document.querySelector('#theme-toggle');
  toggle.setAttribute('aria-label',next==='night'?'切换为白天模式':'切换为夜晚模式');
  toggle.innerHTML=icon(next==='night'?'sun':'moon');
  const appearance=document.querySelector('#appearance');if(appearance)appearance.value=next;
}
function enterScene(){
  stopGeneration();state.inside=true;state.drafts.confirmed=false;state.taskPhase='empty';
  for(const key of ['taskTitle','taskDetail','taskObjective'])delete state.drafts[key];
}
function updateDraft(el){
  if(!el.dataset.draft)return;
  const key=el.dataset.draft;
  state.drafts[key]=el.type==='checkbox'?el.checked:el.value;
  if(key==='absurdity'){
    const n=Number(el.value),label=oddLabel(n);
    document.querySelector('#absurdity-value').textContent=n+'　'+label;
    el.setAttribute('aria-valuetext',label);
  }
  if(['scope','focus','intensity','absurdity','aftertaste','domain','lastAction'].includes(key))invalidatePlan();
  if(key==='customLocation'){
    const results=document.querySelector('#geo-results');if(results)results.innerHTML=geoResults();
  }
  if(key==='bookSearch'){
    const results=document.querySelector('#book-results');
    if(results)results.innerHTML='守钟人与制琴师'.includes(String(el.value).trim())
      ?'<button class="book-tab" data-action="book-select" aria-pressed="true"><strong>守钟人与制琴师</strong><small>人物与钟声的迁徙 · 3 章</small></button>'
      :'<p class="field-note">没有匹配的传记。</p>';
  }
  updateWavePreview();
}
function focusAfterRender(selector){
  renderPage();document.querySelector(selector)?.focus({preventScroll:true});
}
document.querySelector('#theme-toggle').addEventListener('click',()=>theme(document.documentElement.dataset.theme==='night'?'moon':'night'));
document.querySelector('#scene-toggle').addEventListener('click',()=>{
  if(state.inside){state.inside=false;if(['task','butterfly'].includes(state.view))state.view='ruin';}
  else enterScene();
  renderPage();toast(state.inside?'演示：已进入墟境，任务与蝴蝶效应解锁。':'演示：已回到现世。');
});
document.addEventListener('input',event=>updateDraft(event.target));
document.addEventListener('change',event=>{
  const el=event.target;
  // 文本在 input 阶段保存；失焦时不重建搜索结果，避免吞掉正在点击的条目。
  if(el.tagName==='SELECT'||el.type==='checkbox')updateDraft(el);
  if(el.id==='appearance')theme(el.value);
  if(el.id==='workbench-font'&&(el.value==='default'||Object.hasOwn(fonts,el.value))){typography.workbenchFont=el.value;applyTypography();}
  if(el.id==='prose-font'&&Object.hasOwn(fonts,el.value)){typography.proseFont=el.value;applyTypography();}
  if(el.id==='reading-size'&&['标准','较大'].includes(el.value)){typography.readingSize=el.value;applyTypography();}
  if(el.hasAttribute('data-geo-level')&&el.value){state.geoPlace=el.value;focusAfterRender('[data-geo-mode="select"]');}
  if(el.dataset.draft==='count'){state.candidate=Math.min(state.candidate,Number(el.value)-1);focusAfterRender('[data-draft="count"]');}
  if(el.dataset.draft==='era')focusAfterRender('[data-draft="era"]');
  if(el.dataset.draft==='familyTemplate'){
    state.familySelected=el.value==='构装体／机器人／创造物'?'艾琳一号':'林恩';
    focusAfterRender('[data-draft="familyTemplate"]');
  }
  if(el.dataset.draft==='familyActor'){
    state.familySelected=el.value.split(' · ')[0];state.familyCleared=false;
    if(el.value.includes('构装'))state.drafts.familyTemplate='构装体／机器人／创造物';
    else if(value('familyTemplate','')==='构装体／机器人／创造物')state.drafts.familyTemplate='自动识别身份';
    focusAfterRender('[data-draft="familyActor"]');
  }
});
document.addEventListener('click',event=>{
  const el=event.target.closest('button');if(!el||el.disabled)return;
  if(el.dataset.view){navigate(el.dataset.view);return;}
  if(el.dataset.candidate!==undefined){state.candidate=Number(el.dataset.candidate);state.node=0;focusAfterRender('[data-candidate="'+state.candidate+'"]');return;}
  if(el.dataset.node!==undefined){state.node=Number(el.dataset.node);focusAfterRender('[data-node="'+state.node+'"]');return;}
  if(el.dataset.chapter!==undefined){state.chapter=Number(el.dataset.chapter);state.bookOpen=true;focusAfterRender('[data-chapter="'+state.chapter+'"]');return;}
  if(el.dataset.archive!==undefined){state.archive=Number(el.dataset.archive);focusAfterRender('[data-archive="'+state.archive+'"]');return;}
  if(el.dataset.person){state.familySelected=el.dataset.person;focusAfterRender('[data-person="'+state.familySelected+'"]');return;}
  if(el.dataset.settingsTab){state.settingsTab=el.dataset.settingsTab;focusAfterRender('[data-settings-tab="'+state.settingsTab+'"]');return;}
  if(el.dataset.geoMode){state.geoMode=el.dataset.geoMode;focusAfterRender('[data-geo-mode="'+state.geoMode+'"]');return;}
  if(el.dataset.place!==undefined){state.geoPlace=el.dataset.place;state.geoMode='select';focusAfterRender('[data-geo-mode="select"]');return;}
  if(el.dataset.choiceKey){
    state.drafts[el.dataset.choiceKey]=el.dataset.choiceValue;
    focusAfterRender('[data-choice-key="'+el.dataset.choiceKey+'"][data-choice-value="'+el.dataset.choiceValue+'"]');return;
  }
  if(el.dataset.zoom){state.zoom=Math.max(.6,Math.min(1.4,Math.round((state.zoom+Number(el.dataset.zoom))*10)/10));focusAfterRender('[data-zoom="'+el.dataset.zoom+'"]');return;}
  if(el.dataset.preset!==undefined){
    Object.assign(state.drafts,waveDefaults,wavePresets[Number(el.dataset.preset)][1]);state.drafts.confirmed=false;
    focusAfterRender('[data-preset="'+el.dataset.preset+'"]');return;
  }
  switch(el.dataset.action){
    case 'ruin-menu':state.expanded=!state.expanded;renderNavigation();document.querySelector('[data-action="ruin-menu"]').focus({preventScroll:true});break;
    case 'open-ruin':navigate('ruin');break;
    case 'generate':generate();break;
    case 'random-style':
      for(const [key,choices] of Object.entries(ruinStyles))state.drafts[key]=choices[Math.floor(Math.random()*choices.length)];
      for(let i=0;i<Number(value('count',3));i++)state.drafts['period'+i]=['稳定期','过渡期','动荡期'][Math.floor(Math.random()*3)];
      focusAfterRender('[data-action="random-style"]');break;
    case 'stop-generation':stopGeneration();renderPage();toast('已停止演示，静态样稿仍可阅览。');break;
    case 'refresh-view':renderPage();toast('已刷新当前网页视图。');break;
    case 'reset-ruin':confirm('重置墟境设定','恢复网页的历史设定示例，不改变实际存档。',()=>{
      const keys=['era','customEra','customLocation','direction','actor','autoFamily','bioReference','telling','pace','mood','count','start','startMonth','startDay','end','endMonth','endDay'];
      for(const key of keys)delete state.drafts[key];
      for(let i=0;i<5;i++)delete state.drafts['period'+i];
      state.geoMode='select';state.geoPlace='aethergard';state.candidate=0;state.node=0;renderPage();
    });break;
    case 'enter':{
      const node=currentNodes()[state.node],title=candidates[state.candidate].title;
      confirm('从此处进入墟境',title+'：'+node.title+'（'+node.time+'）。确认后只切换演示状态，解锁任务与蝴蝶效应。',()=>{
        enterScene();navigate('task');toast('已从“'+node.title+'”进入演示墟境。');
      });break;
    }
    case 'open-task':navigate('task');break;
    case 'open-butterfly':navigate('butterfly');break;
    case 'task-create':state.taskPhase='review';state.drafts.taskTitle='一次新的现场委托';state.drafts.taskDetail=String(value('taskDirection','观察现场，与愿意接手的人交谈。'));state.drafts.taskObjective='选择自己的行动，再听听现场人物如何回应。';renderPage();toast('已展开演示草案，可继续编辑。');break;
    case 'task-stage':state.taskPhase='staged';renderPage();toast('已暂存于演示输入框，未发送任何消息。');break;
    case 'confirm-plan':state.drafts.confirmed=true;renderPage();toast('本轮方案已确认，修改后需要再次确认。');break;
    case 'random-wave':
      for(const [key,choices] of Object.entries(waveOptions))state.drafts[key]=choices[Math.floor(Math.random()*choices.length)];
      state.drafts.absurdity=Math.floor(Math.random()*101);state.drafts.confirmed=false;
      focusAfterRender('[data-action="random-wave"]');break;
    case 'return':if(!value('confirmed',false)||!state.inside)return;
      confirm('演示遣返','本轮方案与最后行动将保留。'+String(value('lastAction','')).trim()+' 确认后回到网页现世，不生成正文或历史演变。',()=>{
        state.lastDeparture=String(value('lastAction','')).trim();state.inside=false;state.drafts.confirmed=false;navigate('history');toast('演示遣返完成：现实锚点保持原时地。');
      });break;
    case 'family-build':state.familyCleared=false;renderPage();toast('已恢复静态谱系示例，配置不调用模型。');break;
    case 'family-clear':confirm('清空当前人物谱系？','清空网页中的示例视图，可重新构建恢复。不会删除任何真实资料。',()=>{state.familyCleared=true;renderPage();toast('演示谱系已清空，可重新构建。');});break;
    case 'family-center':state.zoom=1;renderPage();break;
    case 'family-reference':state.drafts.actor=state.familySelected;renderPage();toast('已加入本网页的墟境重点参考。');break;
    case 'remove-bio':state.drafts.bioReference=false;renderPage();break;
    case 'toggle-bio':state.drafts.bioReference=!value('bioReference',false);renderPage();break;
    case 'book-close':case 'book-select':state.bookOpen=false;renderPage();break;
    case 'book-open':state.bookOpen=true;renderPage();break;
    case 'biography-summary':confirm('传记摘要','这份演示传记从旧钟楼的拆除展开，经过渡船与车站的迁移，写到一段钟声如何留在人们的生活中。',()=>{});break;
    case 'next-chapter':state.chapter=(state.chapter+1)%chapters.length;renderPage();break;
    case 'inspect-data':confirm('演示资料检查','所有输入仅在当前网页内存中。真实 API、聊天、MVU 和世界书均未连接。',()=>{});break;
    case 'save':toast('已演示保存反馈。没有读取或保存任何 API 凭据。');break;
    case 'reset':confirm('重置演示草稿','清除网页临时输入并恢复示例。排字与主题保留，不涉及真实存档。',()=>{
      stopGeneration();state.drafts={};state.inside=false;state.candidate=0;state.node=0;state.archive=0;state.chapter=0;state.bookOpen=true;
      state.taskPhase='empty';state.familyCleared=false;state.familySelected='林恩';state.zoom=1;state.geoPlace='aethergard';state.geoMode='select';state.lastDeparture=undefined;renderPage();toast('演示草稿已重置。');
    });break;
  }
});
window.addEventListener('pagehide',()=>{clearInterval(generationTimer);clearTimeout(toastTimer);});
applyTypography();
renderPage();
