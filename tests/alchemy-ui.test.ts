import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { classifyVersionRole, parsePersonRelationshipRow, placeAnnalTenure, renderCreatureArchiveHtml, renderCustomBenefitHtml, renderCustomDimensionsHtml, renderCustomLegacyNotes, renderCustomSnapshotHtml, renderFaithOverviewHtml, renderFaithLegacyNotes, renderFaithSnapshotHtml, renderItemDetailsHtml, renderLedgerFacts, renderNaturalSnapshotHtml, renderOrganizationModulesHtml, renderPersonDetailsHtml, renderPersonGenderPill, renderPersonRadarSvg, renderPlaceArchiveHtml, renderPlaceTenuresHtml, renderRitualModulesHtml, renderRitualSnapshotHtml, splitAppraisalComparison } from '../src/ui/shixiangDetails.ts';
import type { ShixiangExhibit } from '../src/alchemy/shixiangRepository.ts';

const namespace = { characterKey: '测试卡', chatId: '聊天A' };

test('地点档案按尺度排栏目，任期归组保留不确定节点，生物档突出自身特征', () => {
  const namespace = { characterKey: '测试卡', chatId: '聊天A' };
const terms = [
    { id: 'first', holder: '安珀·维尔', role: '旅店老板', start: '英雄纪元405年', end: '复兴纪元3年' },
    { id: 'second', holder: '菲恩·阿斯特', role: '接手人', start: '复兴纪元4年', period: '其后记录稀少' },
  ];
  const node = { id: 'a1', start: '复兴纪元2年', period: '复兴纪元2年', title: '重开店门', change: '旧旅店重新接待远客' };
  assert.equal(placeAnnalTenure(terms, node)?.holder, terms[0]!.holder);
  assert.equal(placeAnnalTenure(terms, { ...node, tenureId: 'second' })?.holder, terms[0]!.holder);
  assert.equal(placeAnnalTenure(terms, { ...node, start: undefined, period: '战争之后' }), undefined);
  const venue = { control: { form: '地点' }, document: { intro: '海崖上的星光旧店', dossier: { template: 'venue', geography: '海崖', access: '沿崖路可入', entryConditions: '须携灯入内', definingFeature: '夜里的星光从地板浮起', remains: ['刻有星图的旧门柱'], tenures: terms } } } as unknown as ShixiangExhibit;
  const venueHtml = renderPlaceArchiveHtml(venue);
  assert.match(venueHtml, /到访资料.*星光/u);
  assert.match(venueHtml, /sx-archive-spotlight[\s\S]*最值得一见[\s\S]*sx-archive-access[\s\S]*data-tone="condition"[\s\S]*sx-archive-relics[\s\S]*01/u);
  assert.match(renderNaturalSnapshotHtml(venue), /地点概览[\s\S]*海崖上的星光旧店/u);
  assert.match(renderFaithSnapshotHtml({ document: { intro: '潮汐旧信概述' } } as unknown as ShixiangExhibit), /信仰概览[\s\S]*潮汐旧信概述/u);
  assert.match(renderPlaceTenuresHtml(venue), /历任经营者[\s\S]*安珀·维尔[\s\S]*英雄纪元405年 至 复兴纪元3年[\s\S]*菲恩·阿斯特/u);
  const domain = { document: { dossier: { ...venue.document.dossier, template: 'domain', population: '数千人，以翼民为主', territory: '两道山脊之间', landmarks: [{ name: '观星塔', detail: '不同族群共用的空港' }] } } } as unknown as ShixiangExhibit;
  assert.match(renderPlaceArchiveHtml(domain), /疆域与治权[\s\S]*人口与构成[\s\S]*分区与地标[\s\S]*观星塔/u);
  assert.match(renderPlaceTenuresHtml(domain), /历任主事者/u);
  const being = { control: { form: '生物' }, document: { intro: '雨季沿山脉远行的巨影', dossier: { template: 'individual', recognition: '脚印落地便成浅湖', activity: '雨季会沿山脉远行', behavior: '其路径形成了两座山湖', lifeTier: '第六层级', hazards: ['暴雨时近身易失温'] } } } as unknown as ShixiangExhibit;
  const beingHtml = renderCreatureArchiveHtml(being);
  assert.match(beingHtml, /辨认与出没[\s\S]*行踪与存续[\s\S]*行迹与能力[\s\S]*第六层级/u);
  assert.match(beingHtml, /sx-archive-spotlight[\s\S]*辨认特征[\s\S]*sx-archive-vital is-key[\s\S]*第六层级[\s\S]*sx-tier-scale[\s\S]*sx-archive-clues[\s\S]*is-risk/u);
  assert.match(renderNaturalSnapshotHtml(being), /生物概览[\s\S]*雨季沿山脉远行的巨影/u);
  const orgHtml = renderOrganizationModulesHtml({
    document: {
      dossier: {
        resources: ['灰角牧兽', '皮角迁徙图'],
        codes: ['一律敞开牧棚。', '不可让外族啃食未净化草料。'],
        factions: ['驱牧派：推动自由配种及贸易。', '守根派：退守水源林隐秘管护。'],
        relations: ['草原诸部族：因洁净牧草而备受敬重并获庇护。', '林畔精灵：接收报告但始终保持戒备。'],
        admission: '献出洁净谷种并在水源前起誓。',
      },
    },
  } as unknown as ShixiangExhibit);
  assert.match(orgHtml, /sx-org-inventory[\s\S]*01[\s\S]*sx-org-codes[\s\S]*data-rule="mandate"[\s\S]*data-rule="forbid"/u);
  assert.match(orgHtml, /sx-org-factions-split[\s\S]*驱牧派[\s\S]*sx-org-faction-axis[\s\S]*守根派/u);
  assert.match(orgHtml, /sx-org-rel-glyph[\s\S]*data-tone="ally"[\s\S]*交好[\s\S]*data-tone="wary"[\s\S]*戒备[\s\S]*sx-org-admission/u);
  const radarSvg = renderPersonRadarSvg([
    { label: '力量', total: 8 }, { label: '敏捷', total: 6 }, { label: '体质', total: 7 }, { label: '智力', total: 10 }, { label: '精神', total: 9 },
  ]);
  assert.match(radarSvg, /sx-person-radar[\s\S]*sx-radar-shape[\s\S]*力[\s\S]*精/u);
  assert.match(renderPersonGenderPill('女'), /sx-gender-pill" data-gender="female"[\s\S]*女/u);
  assert.match(renderPersonGenderPill('男'), /sx-gender-pill" data-gender="male"[\s\S]*男/u);
  assert.match(renderPersonGenderPill('无性'), /sx-gender-pill" data-gender="other"[\s\S]*无性/u);
});

test('仪式档案分模块，步骤的环与箭头按有效顺序连接，旧档可读且文案安全转义', () => {
  const item = {
    document: {
      intro: '潮汐仪式概述',
      dossier: {
        purpose: '引回已坍塌的海底回廊', requirements: '<前提>', tools: ['旧水晶'], consumed: ['盐'],
        steps: [
          { title: '听潮', actor: '领潮人', action: '对准潮声', condition: '退潮时' },
          { title: '', action: ' ' },
          { title: '引路', action: '<img src=x>', condition: '' },
          '最后一位守门人封门',
        ],
        result: '沉没的石阶露出水面', failure: '引来的潮水变浑', witnessRules: '需有岸上见证人',
      },
    },
  } as unknown as ShixiangExhibit;
  assert.match(renderRitualSnapshotHtml(item), /仪式概述[\s\S]*引回已坍塌的海底回廊/u);
  const markup = renderRitualModulesHtml(item);
  assert.match(markup, /施行准备[\s\S]*&lt;前提&gt;[\s\S]*施行步骤[\s\S]*结果与风险/u);
  assert.deepEqual([...markup.matchAll(/class="sx-ritual-ring">(\d+)/gu)].map(match => match[1]), ['01', '02', '03']);
  assert.equal(markup.match(/class="sx-ritual-arrow"/gu)?.length, 2);
  assert.match(markup, /成立条件<\/strong>退潮时/u);
  assert.match(markup, /&lt;img src=x&gt;[\s\S]*最后一位守门人封门/u);
  assert.doesNotMatch(markup, /<img|中途打断/u);
  assert.equal(renderRitualModulesHtml({ document: { dossier: { steps: [''] } } } as unknown as ShixiangExhibit), '');
});

test('仪式准备分别展示规格、前提和物资，并能整理旧档明确标出的规格', () => {
  const item = { document: { dossier: {
    requirements: '须在迎风处施行。规格为 I 普通级、范围个体（×1）、持续短期（×2，约二十分钟）、C0 简单结构；核心属性为精神，非战斗基础需求 100 乘以倍率计为 200 MP，基础检定 DC 6（精神加适用修正与 d20 对比 DC），准备约需五分钟。潮声可信时任选同伴。',
    tools: ['随身皮囊'], consumed: ['粗盐'],
  } } } as unknown as ShixiangExhibit;
  const legacy = renderRitualModulesHtml(item);
  assert.match(legacy, /效果档位[\s\S]*I 普通级[\s\S]*基准检定<\/dt><dd><strong>DC 6<\/strong><\/dd>/u);
  assert.doesNotMatch(legacy, /精神加适用修正/u);
  assert.match(legacy, /资源需求[\s\S]*<strong>200 MP<\/strong>[\s\S]*作用范围<\/dt><dd>个体（×1）[\s\S]*有效时长<\/dt><dd>短期（×2，约二十分钟）/u);
  assert.match(legacy, /施行前提[\s\S]*须在迎风处施行。\n潮声可信时任选同伴[\s\S]*专用器具[\s\S]*消耗材料/u);
  assert.doesNotMatch(legacy, /规格为/u);
  item.document.dossier.specs = { resourceCost: '300 MP', reductions: ['由随行者分摊'] };
  item.document.dossier.tools = ['随身皮囊', { name: '<潮音棱镜>', quality: 'rare', valuation: '120Z 帝冕币' }];
  item.document.dossier.consumed = [{ name: '粗盐', quantity: '一撮' }];
  const current = renderRitualModulesHtml(item);
  assert.match(current, /sx-ritual-inventory[\s\S]*随身皮囊[\s\S]*<li data-quality="rare">[\s\S]*&lt;潮音棱镜&gt;[\s\S]*稀有[\s\S]*估价 120Z 帝冕币/u);
  assert.match(current, /消耗材料[\s\S]*粗盐<\/span><span class="sx-ritual-supply-quantity">一撮<\/span>/u);
  assert.match(current, /<strong>300 MP<\/strong>[\s\S]*可用减负[\s\S]*由随行者分摊/u);
  assert.doesNotMatch(current, /200 MP/u);
});

test('信仰档案将核心教义与对象资料并列，省略空圣地并保留旧档材料', () => {
  const item = { document: { dossier: {
    objectProfile: { name: '<潮灵>', category: '守灵', facts: [{ label: '显现', value: '随潮汐显现' }] },
    centralBelief: ['先救迷航者', '归岸者可分享灯火'],
    congregation: { audience: '水手', scale: '一座港口' },
  } } } as unknown as ShixiangExhibit;
  const newHtml = renderFaithOverviewHtml(item);
  assert.match(newHtml, /核心教义[\s\S]*先救迷航者[\s\S]*信奉对象[\s\S]*&lt;潮灵&gt;[\s\S]*显现[\s\S]*一座港口/u);
  assert.doesNotMatch(newHtml, /<潮灵>|圣地位置|圣地意义|<dd><\/dd>/u);
  assert.equal(renderFaithLegacyNotes(item), '');
  item.document.dossier = { objectOfFaith: '旧灯守灵', centralBelief: '归航应共享灯火', practice: '合唱', branches: ['船团异传'] };
  assert.match(renderFaithOverviewHtml(item), /归航应共享灯火[\s\S]*旧灯守灵[\s\S]*合唱/u);
  assert.match(renderFaithLegacyNotes(item), /旧档补记[\s\S]*船团异传/u);
});

const source = (file: string) => readFile(new URL(`../src/ui/${file}`, import.meta.url), 'utf8');
test('聊天切换、异步旧结果、输入法与读卷关闭都设有防护', async () => {
  const ui = await source('alchemyWorkbench.ts');
  assert.match(ui, /context === client\.contextRevision\(\) && version === operationVersion/u);
  assert.match(ui, /operationVersion\+\+; sourceVersion\+\+;/u);
  assert.match(ui, /closeShixiang\(false\)/u);
  assert.match(ui, /selectedCollectionKey = ''/u);
  assert.match(ui, /preserveDomState\(root\)/u);
  assert.match(ui, /compositionstart/u);
  assert.match(ui, /exhibitReader\.addEventListener\('cancel'/u);
});
test('窄屏六栏短标签、两步步骤卡、无新增贴图且减少动效可直接到位', async () => {
  const [shell, shellCss, css] = await Promise.all([source('workbenchShell.ts'), source('workbenchShell.css'), source('alchemyV2.css')]);
  assert.match(shell, /nav-short-label.*view\.shortLabel/u);
  assert.match(shellCss, /repeat\(6, minmax\(0, 1fr\)\)/u);
  assert.match(css, /repeat\(2, minmax\(0, 1fr\)\)/u);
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
test('传记封面与正文仅通过展开或关闭按钮翻面，避免划选复制误触', async () => {
  const [ui, css] = await Promise.all([source('biographyWorkbench.ts'), source('biographyWorkbench.css')]);
  assert.match(ui, /data-open-book/u);
  assert.match(ui, /data-close-book/u);
  assert.doesNotMatch(ui, /return-hint|点击空白处返回封面|点击书页空白处返回封面/u);
  assert.doesNotMatch(ui, /cover\?\.addEventListener/u);
  assert.doesNotMatch(ui, /\.codex-spread'\)\?\.addEventListener/u);
  assert.doesNotMatch(css, /\.return-hint/u);
});
test('API设置包含炼金，旧配置缺项使用空白凭据', async () => {
  const ui = await source('settingsWorkbench.ts');
  assert.match(ui, /id: 'alchemy', label: '因果炼金'/u);
  assert.match(ui, /current\.generation\[item\.id\] \?\? EMPTY_CUSTOM/u);
});
test('因果炼金与事相博物馆对齐墟境布局按钮、品质图标配色、浅色档案卡且保留原美术资产', async () => {
  const [workbenchUi, detailsUi, css] = await Promise.all([source('alchemyWorkbench.ts'), source('shixiangDetails.ts'), source('alchemyV2.css')]);
  const ui = `${workbenchUi}\n${detailsUi}`;
  assert.match(workbenchUi, /'table', '归一之台', '选材拆卡 · 投炉成相', 'STEP Ⅰ · 熔铸成相'[\s\S]*'museum', '事相博物馆', '阅读 · 作为墟境参考', 'STEP Ⅱ · 展柜参阅'/u);
  assert.match(workbenchUi, /TAB_NUMERALS = \['01', '02'\]/u);
  assert.match(workbenchUi, /data-collection-kind="chat"/u);
  assert.match(workbenchUi, /data-collection-kind="biography"/u);
  assert.match(workbenchUi, /ax-material-list/u);
  assert.match(ui, /generator-layout platform-v2/u);
  assert.match(ui, /generation-view-tabs/u);
  assert.match(ui, /primary-button/u);
  assert.match(ui, /quiet-button/u);
  assert.match(ui, /danger-button/u);
  assert.match(ui, /cauldronArt/u);
  assert.doesNotMatch(workbenchUi, /renderAlchemyTree|因果之树|shadowTree/u);
  assert.match(ui, /alchemy-card-showcase/u);
  assert.match(ui, /sx-exhibit-ref/u);
  for (const form of ['人物', '物品', '民俗', '仪式', '信仰', '组织', '生物', '地点']) {
    assert.match(ui, new RegExp(`${form}:`, 'u'));
  }
  assert.match(ui, /生物: `<path/u);
  assert.match(ui, /ax-forge-resonances/u);
  assert.match(css, /\[data-category="生物"\]/u);
  assert.match(css, /\.ax-resonance-pill/u);
  for (const hex of ['#A0AEC0', '#68D391', '#63B3ED', '#B794F4', '#F6AD55', '#FC8181', '#DBD5E6', '#9B825F']) {
    assert.ok(css.includes(hex), `missing quality color ${hex}`);
  }
  assert.match(css, /\.sx-exhibit-glyph\s*\{[^}]*color:\s*var\(--sx-grade-icon\)/su);
  assert.match(css, /\.sx-reader-dialog\[data-theme="light"\]/u);
  assert.match(css, /@container alchemy-stage \(max-width: 760px\)/u);
  assert.match(css, /min-height:\s*44px/u);
  assert.match(css, /\.ax-material-tabs/u);
  assert.match(css, /\.ax-material-list/u);
  assert.match(css, /\.ax-material-row\[aria-pressed="true"\]/u);
  assert.match(css, /var\(--archive-surface/u);
  assert.match(css, /var\(--font-reading/u);
  assert.match(css, /var\(--font-prose/u);
  assert.match(css, /\[data-category="关系"\]/u);
  assert.doesNotMatch(css, /\.shadow-tree|\.shadow-fruit/u);
  assert.match(ui, /alchemy-tab-kicker/u);
  assert.match(ui, /sx-person-snapshot--header/u);
  assert.doesNotMatch(ui, /class="sx-person-sidebar/u);
  assert.match(ui, /personEntriesCharacterInfo\('技能', dossier\.abilities\)/u);
  assert.match(ui, /personEntriesCharacterInfo\('装备', dossier\.gear\)/u);
  assert.match(ui, /sx-entry-kind/u);
  assert.match(ui, /sx-entry-cost/u);
  assert.match(ui, /sx-entry-tags/u);
  assert.match(ui, /sx-entry-effects/u);
  assert.match(ui, /sx-entry-lore/u);
  assert.match(ui, /消耗:\s*\$/u);
  assert.match(ui, /标签:\s*\[/u);
  assert.match(ui, /描述:\s*\|/u);
  assert.match(css, /\.sx-person-relations/u);
  assert.match(css, /\.sx-entry-tags/u);
  assert.match(css, /\.sx-entry-lore/u);
  assert.match(css, /--sx-card-bg/u);
  assert.match(ui, /renderItemSnapshotStrip/u);
  assert.match(ui, /renderItemArchive/u);
  assert.match(ui, /renderItemDetails/u);
  assert.match(ui, /器物铭牌/u);
  assert.match(ui, /器物效用与鉴藏/u);
  assert.match(ui, /造物工艺与现状/u);
  assert.match(ui, /旧档流变与鉴伪/u);
  assert.doesNotMatch(ui, /经手流转脉络/u);
  assert.match(ui, /器物细节/u);
  assert.match(ui, /世界书器物摘录/u);
  assert.doesNotMatch(css, /\.sx-item-inscription/u);
  assert.match(css, /\.sx-item-versions/u);
  assert.match(ui, /renderLedgerFacts/u);
  assert.match(ui, /人物档案/u);
  assert.match(ui, /享年/u);
  assert.match(ui, /现龄/u);
  assert.doesNotMatch(ui, /主节点资料|<span>主节点<\/span>/u);
  assert.match(ui, /<span>历时<\/span>/u);
  assert.match(css, /\.sx-snapshot-head/u);
  assert.match(css, /\.sx-person-facts > div\.is-wide/u);
  assert.match(css, /\.sx-encounter-callout/u);
  assert.match(css, /\.sx-taboo-callout/u);
  assert.match(css, /\.sx-appraisal-compare/u);
  assert.match(css, /\.sx-relation-card/u);
  assert.match(css, /\.sx-likes-cloud/u);
});

test('民俗性质卡用首末实行算跨度，聚集与增益按需显示，旧档补记仍可读', async () => {
  const old = {
    control: { quality: 'rare' },
    document: { intro: '交班的人<留席>', subtypes: ['民俗'], annals: [], dossier: { occasion: '交班共餐', participants: '值守者', placeScope: '旧渡口' } },
  } as unknown as ShixiangExhibit;
  const preview = renderCustomSnapshotHtml(old);
  assert.match(preview, /sx-person-snapshot--header sx-custom-snapshot/u);
  assert.match(preview, /实行人群.*值守者.*流传范围.*旧渡口.*实行时机.*交班共餐/u);
  assert.match(preview, /流传状态<\/dt><dd>待考/u);
  assert.match(preview, /&lt;留席&gt;/u);
  assert.doesNotMatch(preview, /聚集活动/u);
  assert.equal(renderCustomBenefitHtml(old), '');
  assert.equal(renderCustomLegacyNotes(old), '');
  old.document.dossier.variants = ['值守者将末席留至轮班'];
  assert.match(renderCustomLegacyNotes(old), /不同做法.*值守者将末席留至轮班/u);
  assert.doesNotMatch(renderCustomLegacyNotes(old), /破例条件/u);
  const exhibit = structuredClone(old);
  exhibit.document.subtypes = ['周期性民俗'];
  exhibit.document.annals = [
    { id: 'a1', stage: 'origin', start: '复兴纪元30年', period: '复兴纪元30年', title: '开始', change: '开始' },
    { id: 'a2', stage: 'end', start: '复兴纪元68年', period: '复兴纪元68年', title: '停行', change: '停行' },
    { id: 'a3', stage: 'legacy', start: '复兴纪元88年', period: '复兴纪元88年', title: '追述', change: '追述' },
  ];
  Object.assign(exhibit.document.dossier, {
    circulationStatus: '停行', gathering: { attendance: '12–20 人', location: '北坡渡口', duration: '半个小时' },
    groupBenefit: { kind: 'status', name: '平心', recipients: '在场轮班者', trigger: '共同就座', effect: '<规则效果>', duration: '一刻钟', stacks: 1 },
  });
  assert.match(renderCustomSnapshotHtml(exhibit), /存续方式<\/dt><dd>周期性<\/dd>/u);
  assert.match(renderCustomSnapshotHtml(exhibit), /历史跨度<\/dt><dd>复兴纪元30年 至 复兴纪元68年 · 约 38 年/u);
  assert.match(renderCustomSnapshotHtml(exhibit), /聚集人数.*12–20 人.*聚集地点.*北坡渡口.*单次时长.*半个小时/u);
  assert.match(renderCustomBenefitHtml(exhibit), /&lt;规则效果&gt;/u);
  assert.match(renderCustomBenefitHtml(exhibit), /受益对象.*在场轮班者.*持续时间.*一刻钟.*层数.*1/u);
  exhibit.document.dossier.groupBenefit = { kind: 'situational', name: '雾中并行', recipients: '分户同行者', trigger: '沿旧路并行', effect: '在雾中仍能借同伴的灯辨认路缘', limit: '限步行' };
  assert.match(renderCustomBenefitHtml(exhibit), /情境效果/u);
  assert.doesNotMatch(renderCustomBenefitHtml(exhibit), /持续时间|层数/u);
  Object.assign(exhibit.document.dossier, {
    impactScale: ['苍白海沿冰五港', '苍白海沿冰五港', '极夜船务水手', '沿岸货线调度', '跨区引水行会', '多余第5项'],
    groupShaping: ['海险风险共担'],
    userOpportunities: ['抢标赢得诺斯盾赏金', '接触港口航运高层'],
  });
  const dimHtml = renderCustomDimensionsHtml(exhibit);
  assert.match(dimHtml, /影响与契机/u);
  assert.match(dimHtml, /data-dim="impact"[\s\S]*苍白海沿冰五港/u);
  assert.match(dimHtml, /data-dim="shaping"[\s\S]*海险风险共担/u);
  assert.match(dimHtml, /data-dim="opportunity"[\s\S]*抢标赢得诺斯盾赏金/u);
  assert.doesNotMatch(dimHtml, /多余第5项/u);
  assert.equal(dimHtml.match(/苍白海沿冰五港/gu)?.length, 1);
  const alchemyCss = await source('alchemyV2.css');
  assert.doesNotMatch(dimHtml, /sx-tag-pill/u);
  assert.match(dimHtml, /抢标赢得诺斯盾赏金 · 接触港口航运高层/u);
  assert.match(alchemyCss, /\.sx-custom-dim-row\[data-dim="opportunity"\] dt/u);
  const workbench = await source('alchemyWorkbench.ts');
  assert.match(workbench, /tabindex="-1" data-annal-id=/u);
  assert.match(workbench, /\['身高', profile\.stature\]/u);
  assert.doesNotMatch(workbench, /'民俗细节'|\['身量',/u);
  const { shixiangClassification } = await import('../src/ui/shixiangDetails.ts');
  assert.equal(shixiangClassification({
    control: { form: '民俗' },
    draw: { custom: { category: '法术与魔导', cadence: '周期性', target: '山岩与地底族' } },
    document: { subtypes: ['法术与魔导', '周期性'] },
  } as unknown as ShixiangExhibit, 2), '民俗 · 法术与魔导 · 周期性');
  assert.equal(shixiangClassification({ ...exhibit, control: { ...exhibit.control, form: '民俗' } }), '民俗 · 周期性');

  const genealogySource = await source('genealogyWorkbench.ts');
  const genealogyCss = await source('genealogyWorkbench.css');
  assert.match(genealogySource, /class="kin-node-head"[\s\S]*class="kin-node-marks"/u);
  assert.match(genealogyCss, /\.kin-node-marks[\s\S]*justify-content:\s*flex-end/u);
  assert.doesNotMatch(genealogyCss, /\.world-setting-mark\s*\{[^}]*left:/u);
});

test('器物与人物细节渲染支持初见引导、参数标签、禁忌高亮、鉴伪双栏对比与关系卡片', () => {
  const itemExhibit = {
    id: 'sx-item-1',
    namespace,
    createdAt: 1,
    updatedAt: 1,
    status: 'ready',
    control: { form: '物品', quality: 'unique', powerGrade: 'rare', price: 0 },
    document: {
      title: '测风罗盘<script>',
      subtypes: ['器具', '航海罗盘'],
      intro: '旧港留下的一枚黄铜罗盘。',
      history: '它一直在老灯塔值守室里运行。',
      annals: [{ id: 'a1', stage: 'origin', era: '复兴纪元', start: '复兴纪元290年', place: '阿斯塔利亚大陆-白曜城', title: '试制', change: '初制成形', people: [] }],
      hook: { title: '失准刻度', clue: '指针总偏三度', action: '去旧坞校对', interest: '当年磁矿所在', entryId: 'a1' },
      fusion: [],
      worldClaims: [],
      uncertainties: [],
      extraSections: [],
      dossier: {
        identity: '港口测风用的老式黄铜罗盘',
        encounter: '黄铜表壳磨得发亮，靠近时能闻到松脂与海水混杂的气息。',
        specs: {
          category: '航海仪具 · 测风罗盘',
          material: '冷铸黄铜、风晶碎屑，直径 9 厘米',
          currentState: '尚存 · 第七刻度缺口',
          certification: '已登记 · [徽记: 锻造师协会]',
          valuation: '12000Z 珍珠币',
          cost: '动作: 12 MP',
        },
        craft: '白曜城修械师用旧船铜铆合表壳。底盖内侧刻有三道细斜线作为校对暗记。',
        wearOrStorage: '指针略偏，现用浸蜡帆布裹存在灯塔二楼。',
        taboo: '严禁靠近高热魔导炉，否则晶屑受热裂解。',
        distribution: '仅在老水手与港口旧货摊间暗中传看',
        appraisal: '真品底盖内侧留有冷焊锡点，在潮气中会泛出浅绿锈迹；仿品表壳光泽刺眼且缺乏底层斜线。',
        versions: [
          { name: '原件 · 白曜城试制品', detail: '唯一嵌有风晶碎屑的初版。' },
          { name: '行会改型 · 商船量产版', detail: '去除了内壁夹层，改用常规钢针。' },
          { name: '市井仿品', detail: '只模仿了表壳雕花，不能辨风。' },
          { name: '失踪传闻版本（存疑）', detail: '传闻北境也曾出现一枚相似旧盘。' },
        ],
      },
    },
  } as unknown as ShixiangExhibit;

  const itemHtml = renderItemDetailsHtml(itemExhibit);
  assert.match(itemHtml, /sx-encounter-callout/u);
  assert.match(itemHtml, /现场初见/u);
  assert.match(itemHtml, /材质与尺度/u);
  assert.match(itemHtml, /保存与磨损/u);
  assert.match(itemHtml, /sx-item-fact--seal/u);
  assert.match(itemHtml, /sx-craft-mark/u);
  assert.match(itemHtml, /sx-taboo-callout/u);
  assert.match(itemHtml, /sx-appraisal-compare/u);
  assert.match(itemHtml, /真品特征/u);
  assert.match(itemHtml, /仿品破绽/u);
  assert.doesNotMatch(itemHtml, /sx-detail-pills|品类形制|参考估值|使用消耗|尚存 · 第七刻度缺口/u);
  assert.match(renderLedgerFacts([{ label: '参考估值', value: '12000Z 珍珠币' }]), /12,000Z 珍珠币/u);
  assert.match(itemHtml, /sx-version-badge" data-role="original"/u);
  assert.match(itemHtml, /sx-version-badge" data-role="variant"/u);
  assert.match(itemHtml, /sx-version-badge" data-role="fake"/u);
  assert.match(itemHtml, /sx-version-badge" data-role="uncertain"/u);

  const cleanNewItem = structuredClone(itemExhibit);
  delete (cleanNewItem.document.dossier as Record<string, unknown>).appraisal;
  delete (cleanNewItem.document.dossier as Record<string, unknown>).versions;
  const cleanItemHtml = renderItemDetailsHtml(cleanNewItem);
  assert.doesNotMatch(cleanItemHtml, /流变谱系与鉴伪|旧档流变与鉴伪/u);
  assert.match(cleanItemHtml, /认证凭证/u);
  assert.match(cleanItemHtml, /流通去向/u);

  const personExhibit = {
    id: 'sx-person-1',
    namespace,
    createdAt: 1,
    updatedAt: 1,
    status: 'ready',
    control: { form: '人物', quality: 'rare', powerGrade: 'rare', price: 0, characterTier: 1 },
    document: {
      title: '哈根',
      subtypes: ['矮人', '锁匠'],
      intro: '修了一辈子老机械锁的矮人。',
      history: '他半生都在风切半岛补锁。',
      annals: [
        { id: 'a1', stage: 'birth', era: '复兴纪元', start: '复兴纪元102年', place: '阿斯塔利亚大陆-诺斯加德联盟', title: '出生', change: '生于北境', people: [] },
        { id: 'a2', stage: 'death', era: '复兴纪元', start: '复兴纪元379年', place: '阿斯塔利亚大陆-诺斯加德联盟', title: '故去', change: '随船沉海', people: [] },
      ],
      hook: { title: '旧匣', clue: '尚留工具匣', action: '去港市查看', interest: '旧锁记号', entryId: 'a2' },
      fusion: [],
      worldClaims: [],
      uncertainties: [],
      extraSections: [],
      dossier: {
        identity: '矮人老锁匠',
        encounter: '总蹲在炉火旁眯着眼锉锁芯，指缝里洗不掉黑油。',
        whereabouts: '沉海于霜镜港外海<img src=x>',
        disposition: '嘴上最烦外行催工，真见着穷邻居门锁坏了又悄悄免了工钱。',
        profile: {
          species: '矮人',
          stature: '身高 134 厘米',
          manner: '说话直来直去，拿锤柄敲桌面时表示真生气了。',
          likes: '旧铜发条、麦芽黑啤、松木炭味、安静地磨锉刀',
          appearance: '左眉骨留着烫疤，胡须编成两股铜环辫。',
          clothing: '穿厚牛皮围裙与带油渍的毛呢短褂。',
        },
        relationships: [
          '塔尔（师父）：手把手教他认各种簧片暗槽。',
          '商会管事 — 对头：长期压低手工铜锁工价，互相拆台。',
          '一条不带分隔符的纯文本旧关系说明',
        ],
      },
    },
  } as unknown as ShixiangExhibit;

  const personHtml = renderPersonDetailsHtml(personExhibit, '阿斯塔利亚大陆-诺斯加德联盟');
  assert.match(personHtml, /初见印象/u);
  assert.match(personHtml, /sx-whereabouts-bar/u);
  assert.match(personHtml, /&lt;img src=x&gt;/u);
  assert.doesNotMatch(personHtml, /<img src=x>/u);
  assert.doesNotMatch(personHtml, /已故|在世|种族|身量/u);
  assert.doesNotMatch(renderPersonDetailsHtml(personExhibit, '沉海于霜镜港外海<img src=x>'), /行踪近况/u);
  assert.match(personHtml, /sx-person-grid-2/u);
  assert.match(personHtml, /sx-likes-cloud/u);
  assert.match(personHtml, /<span class="sx-tag-pill">旧铜发条<\/span>/u);
  assert.match(personHtml, /sx-relation-card" data-tone="ally"/u);
  assert.match(personHtml, /sx-relation-card" data-tone="rival"/u);
  assert.match(personHtml, /一条不带分隔符的纯文本旧关系说明/u);

  assert.equal(classifyVersionRole('白曜城仿制礼剑').role, 'fake');
  assert.deepEqual(splitAppraisalComparison('真品冷光细腻；仿品轻飘').genuine, ['真品冷光细腻']);
  assert.deepEqual(parsePersonRelationshipRow('卡尔（亲兄）：旧城守门人').tone, 'kin');
});

test('事相博物馆、谱系精简交互与传记回归右键菜单结构完整', async () => {
  const alchemySrc = await readFile(new URL('../src/ui/alchemyWorkbench.ts', import.meta.url), 'utf8');
  assert.match(alchemySrc, /renderExplorationClueCard/u);
  assert.match(alchemySrc, /class="sx-context-menu"[^>]+data-quality=[\s\S]*class="sx-context-menu-heading"[\s\S]*class="sx-context-menu-actions"[\s\S]*class="sx-context-menu-danger"/u);
  assert.match(alchemySrc, /data-museum-menu-reference/u);
  assert.match(alchemySrc, /data-museum-menu-world-setting/u);
  assert.match(alchemySrc, /data-museum-menu-delete/u);
  const menuCss = await source('alchemyV2.css');
  assert.match(menuCss, /\.sx-context-menu-heading \{[^}]+color: color-mix\(in srgb, var\(--sx-grade-icon\)/u);
  assert.match(menuCss, /\.sx-context-menu-danger button \{[^}]+color: var\(--editor-red\)/u);
  assert.match(alchemySrc, /data-shixiang-world-setting/u);
  assert.doesNotMatch(alchemySrc, /data-shixiang-freeform/u);
  assert.doesNotMatch(alchemySrc, /data-field="shixiang-creative"/u);

  const genealogySrc = await readFile(new URL('../src/ui/genealogyWorkbench.ts', import.meta.url), 'utf8');
  assert.match(genealogySrc, /data-toggle-ruin-reference/u);
  assert.match(genealogySrc, /data-toggle-world-setting/u);
  assert.match(genealogySrc, /data-toggle-tree-world/u);
  assert.match(genealogySrc, /world-setting-mark/u);
  assert.doesNotMatch(genealogySrc, /data-toggle-tree-ruin/u);
  assert.doesNotMatch(genealogySrc, /genealogyExplorationClues/u);

  const biographySrc = await readFile(new URL('../src/ui/biographyWorkbench.ts', import.meta.url), 'utf8');
  assert.match(biographySrc, /data-toggle-ruin-reference/u);
  assert.doesNotMatch(biographySrc, /biographyExplorationClues/u);
  assert.doesNotMatch(biographySrc, /data-toggle-bio-ruin-ref/u);

  const ruinSrc = await readFile(new URL('../src/ui/ruinWorkbench.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(ruinSrc, /renderExplorationClueCard|ruinNodeExplorationClue/u);

  const { shixiangClassification } = await import('../src/ui/shixiangDetails.ts');
  assert.equal(shixiangClassification({
    control: { form: '民俗', quality: 'rare' },
    document: { subtypes: ['持续性'] },
  } as never, 2), '民俗 · 持续性');
  assert.equal(shixiangClassification({
    control: { form: '民俗', quality: 'unique' },
    draw: { custom: { cadence: '周期性民俗' } },
    document: { subtypes: ['民俗'] },
  } as never, 2), '民俗 · 周期性');

  const settingsSrc = await readFile(new URL('../src/ui/settingsWorkbench.ts', import.meta.url), 'utf8');
  assert.match(settingsSrc, /id="api-tool-call"/u);
});
