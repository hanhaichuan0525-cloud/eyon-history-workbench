import type { AlchemyArtifactView, AlchemyPrices, AlchemySnapshot, AlchemySourceOption, AlchemyWorkbenchApi } from '../alchemy/contracts.ts';
import { WorkbenchUiClient } from './workbenchClient.ts';
import { preserveDomState, ViewRefreshGuard } from './viewRefresh.ts';
import { applyAppearance, courtModuleCss, type WorkbenchAppearance } from './appearance.ts';
import { COURT_FONT_OPTIONS, courtReadingSize } from './courtTypography.ts';
import { ALCHEMY_STATE_LABELS, ALCHEMY_TIER_LABELS, alchemyCraftBlocker, alchemyQuote, escapeAlchemyText as e, initialAlchemyDraft, reconcileAlchemyDraft, renderAlchemyDocument, renderAlchemyProvenance, renderAlchemyTree, toggleAlchemyChain, type AlchemyTab } from './alchemyView.ts';
import alchemyCss from './alchemyWorkbench.css?raw';

export interface AlchemyWorkbenchHandle {
  refresh(): Promise<void>;
  selectCollection(key: string): void;
  closeReader(): void;
  setTheme(theme: 'dark' | 'light'): void;
  setAppearance(appearance: WorkbenchAppearance): void;
  dispose(): void;
}
export interface AlchemyWorkbenchOptions {
  theme?: 'dark' | 'light';
  embedded?: boolean;
  onAppearanceChange?: (appearance: WorkbenchAppearance) => void;
  onEnterHistory?: () => void;
}

const TABS = [['materials', '材料'], ['craft', '炼成'], ['archive', '卷宗']] as const;

/** This page owns reversible input only. FP, activation and history entry belong to the facade. */
export function mountAlchemyWorkbench(container: HTMLElement, client = new WorkbenchUiClient(), options: AlchemyWorkbenchOptions = {}): AlchemyWorkbenchHandle {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  container.replaceChildren(host);
  let appearance: WorkbenchAppearance = { mode: options.theme ?? 'light', accent: 'jade', text: 'neutral', uiFont: 'mixed', proseFont: 'zhenkai', readingSize: 14, readingSizeVersion: 1 };
  applyAppearance(host, appearance);
  root.innerHTML = `<style>${courtModuleCss}\n${alchemyCss}</style><section class="workbench" ${options.embedded ? 'data-embedded' : ''}><header class="alchemy-header"><p>从一段经历，炼出下一段故事</p><div class="fp-balance"><span>可用 FP</span><strong data-balance>—</strong></div></header><div class="alchemy-tabs" role="tablist" aria-label="因果炼金步骤">${TABS.map(([id, label]) => `<button id="alchemy-tab-${id}" type="button" role="tab" data-tab="${id}" aria-controls="alchemy-panel">${label}</button>`).join('')}</div><div data-notices aria-live="polite"></div><div class="alchemy-main" id="alchemy-panel" role="tabpanel"></div></section><dialog class="alchemy-reader" aria-labelledby="alchemy-reader-title"></dialog>`;
  const main = root.querySelector<HTMLElement>('.alchemy-main')!;
  const reader = root.querySelector<HTMLDialogElement>('.alchemy-reader')!;
  const workbench = root.querySelector<HTMLElement>('.workbench')!;
  reader.dataset.theme = appearance.mode;
  workbench.dataset.theme = appearance.mode;
  workbench.classList.add('alchemy-intro');
  workbench.addEventListener('animationend', () => workbench.classList.remove('alchemy-intro'), { once: true });
  const reads = new ViewRefreshGuard(() => client.contextRevision());
  let snapshot: AlchemySnapshot | null = null;
  let draft = initialAlchemyDraft();
  let tab: AlchemyTab = 'materials';
  let sourceKind: 'chat' | 'biography' = 'chat';
  let sources: AlchemySourceOption[] = [];
  let selectedSource = '';
  let hasMoreSources = true;
  let sourceLoading = false;
  let sourceVersion = 0;
  let sourcesLoaded = false;
  let busy = false;
  let busyText = '';
  let error = '';
  let notice = '';
  let disposed = false;
  let operationVersion = 0;
  let selectedArtifact = '';
  let readerMarkup = '';
  let abandonConfirmation = false;
let deleteConfirmation = false;
  let eventTextOpen = false;
  const editorDrafts = new Map<string, { base: string; text: string }>();
  let resetEditorConfirmation = false;
  let sourceBrowserOpen = false;
  let materialAuditOpen = false;
  const chainDetailsOpen = new Set<string>();
  let opener: HTMLElement | null = null;
  let priceDraft: string[] | null = null;
  let pricesDirty = false;
  let composing = false;
  let pendingRender = false;

  function api(): AlchemyWorkbenchApi | undefined {
    return client.isReady() ? client.facade().alchemy : undefined;
  }
  function locked(): boolean { return busy || Boolean(snapshot?.busy); }
  function selectedCollection() { return snapshot?.collections.find(item => item.key === draft.collectionKey); }
  function artifact() { return snapshot?.artifacts.find(item => item.key === selectedArtifact); }

  async function refresh(): Promise<void> {
    if (disposed) return;
    const backend = api();
    if (!backend) { snapshot = null; render(); return; }
    const current = reads.begin();
    try {
      const next = await backend.snapshot();
      if (!current()) return;
      snapshot = next;
      draft = reconcileAlchemyDraft(draft, next.collections);
      if (!pricesDirty) priceDraft = [next.prices.event, ...next.prices.monster].map(String);
      render();
      if (!sourcesLoaded && tab === 'materials') void loadSources(false);
    } catch (cause) {
      if (current()) { error = errorText(cause); render(); }
    }
  }

  async function loadSources(more: boolean): Promise<void> {
    const backend = api();
    if (!backend || sourceLoading || disposed) return;
    const context = client.contextRevision();
    const version = ++sourceVersion;
    const kind = sourceKind;
    const current = () => !disposed && context === client.contextRevision() && version === sourceVersion;
    sourceLoading = true; render();
    try {
      const next = await backend.listSources(kind, more ? sources.length : 0);
      if (!current()) return;
      sources = more ? [...sources, ...next.filter(item => !sources.some(previous => previous.id === item.id))] : next;
      sourcesLoaded = true;
      hasMoreSources = next.length > 0;
      if (!sources.some(item => item.id === selectedSource)) selectedSource = '';
    } catch (cause) { if (current()) error = errorText(cause); }
    finally { if (current()) { sourceLoading = false; render(); } }
  }

  async function run(label: string, action: (backend: AlchemyWorkbenchApi, current: () => boolean) => Promise<void>): Promise<void> {
    const backend = api();
    if (!backend || locked()) return;
    const version = ++operationVersion;
    const context = client.contextRevision();
    const current = () => !disposed && context === client.contextRevision() && version === operationVersion;
    busy = true; busyText = label; error = ''; notice = ''; reads.invalidate(); render();
    try { await action(backend, current); }
    catch (cause) { if (current()) error = errorText(cause); }
    finally {
      if (current()) {
        busy = false; busyText = ''; reads.invalidate();
        await refresh();
        if (current()) render();
      }
    }
  }

  function render(): void {
    if (disposed) return;
    if (composing) { pendingRender = true; return; }
    const restore = preserveDomState(root);
    root.querySelector('[data-balance]')!.textContent = snapshot?.balance === null || !snapshot ? '未读取' : snapshot.balance.toLocaleString('zh-CN');
    root.querySelector<HTMLElement>('.alchemy-tabs')!.style.setProperty('--tab-index', String(TABS.findIndex(([id]) => id === tab)));
    root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(button => {
      const active = button.dataset.tab === tab;
      button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1;
    });
    main.setAttribute('aria-labelledby', `alchemy-tab-${tab}`);
    main.setAttribute('aria-busy', String(locked()));
    const notices = root.querySelector<HTMLElement>('[data-notices]')!;
    notices.innerHTML = `${error ? `<div class="notice error" role="alert">${e(error)}</div>` : ''}${notice ? `<div class="notice success">${e(notice)}</div>` : ''}${locked() ? `<div class="notice busy-line"><span>${e(busyText || '炼金操作正在进行，结果会保存在卷宗')}</span><button type="button" data-action="cancel">停止请求</button></div>` : ''}`;
    if (!api()) main.innerHTML = '<div class="empty"><strong>因果炼金尚未就绪</strong><p>当前脚本尚未提供炼金接口，请确认已加载支持因果炼金的版本后刷新</p></div>';
    else if (!snapshot) main.innerHTML = '<div class="empty">正在读取当前聊天的炼金材料与 FP 余额<button type="button" data-action="refresh">重新读取</button></div>';
    else main.innerHTML = tab === 'materials' ? renderMaterials() : tab === 'craft' ? renderCraft() : renderArchive();
    renderReader();
    restore();
  }

  function renderMaterials(): string {
    return `<div class="alchemy-grid material-overview"><aside class="material-shelf"><div class="section-heading"><h2>已收藏材料</h2><span class="quiet">${snapshot!.collections.length} 份</span></div><div class="material-list">${snapshot!.collections.map(item => `<button type="button" class="material-row" data-collection="${e(item.key)}" aria-pressed="${item.key === draft.collectionKey}"><span><strong>${e(item.title)}</strong><small>${item.source.kind === 'chat' ? '聊天楼层' : '传记'} · ${item.chains.length ? `${item.chains.length} 条因果链` : '尚未提取'}${item.sourceChanged ? ' · 原文已变化' : ''}</small></span></button>`).join('') || '<p class="quiet">收藏只留存原文，不调用模型，也不消耗 FP</p>'}</div>${selectedCollection() ? `<div class="action-row" style="margin-top:16px"><button type="button" data-action="to-craft">整理这份材料 →</button></div>` : ''}</aside><section><p class="help floor-collect-guide">在聊天楼层旁点击小蛇，即可收藏完整原文</p><details class="source-browser" ${sourceBrowserOpen ? 'open' : ''}><summary data-source-browser>从列表选择楼层或传记</summary><div class="section-heading"><h2>选择原文</h2></div><div class="source-tools"><select data-field="source-kind" aria-label="材料来源"><option value="chat" ${sourceKind === 'chat' ? 'selected' : ''}>聊天楼层</option><option value="biography" ${sourceKind === 'biography' ? 'selected' : ''}>传记书库</option></select><button type="button" data-action="reload-sources" ${sourceLoading ? 'disabled' : ''}>刷新列表</button></div><div class="source-list">${sources.map(source => `<label class="source-option"><input type="radio" name="alchemy-source" data-source-id="${e(source.id)}" ${selectedSource === source.id ? 'checked' : ''} ${locked() ? 'disabled' : ''}><span><strong>${e(source.title)}</strong><p class="source-preview">${e(source.preview)}</p><details><summary>展开预览</summary><p>${e(source.preview)}</p></details></span></label>`).join('') || `<div class="empty">${sourceLoading ? '正在读取材料' : '没有可收藏的材料，先完成一段对话或生成传记'}</div>`}</div><div class="action-row" style="margin-top:16px"><button type="button" class="primary" data-action="collect" ${!selectedSource || locked() || sourceLoading ? 'disabled' : ''}>收藏原文</button>${hasMoreSources && sources.length ? `<button type="button" data-action="more-sources" ${sourceLoading ? 'disabled' : ''}>${sourceLoading ? '正在读取…' : '加载更早的材料'}</button>` : ''}</div><p class="help">收藏的是此刻的完整原文；提取因果链需要另点一次按钮</p></details></section></div>`;
  }

  function renderCraft(): string {
    const collection = selectedCollection();
    if (!collection) return '<div class="empty"><p>先收藏一份楼层或传记，才能整理它的因果</p><button type="button" data-action="to-materials">去收藏材料</button></div>';
    const quote = alchemyQuote(snapshot!.prices, draft);
    const blocker = alchemyCraftBlocker(snapshot, draft);
    return `<div class="alchemy-grid craft-grid"><section><label class="field" style="margin-top:0"><span>本次材料</span><select class="wide-select" data-field="collection" ${locked() ? 'disabled' : ''}>${snapshot!.collections.map(item => `<option value="${e(item.key)}" ${item.key === collection.key ? 'selected' : ''}>${e(item.title)}</option>`).join('')}</select></label>${collection.sourceChanged ? '<p class="notice">来源已被修改；下面仍使用收藏时的原文，若要采用新内容，请重新收藏</p>' : ''}<details class="material-audit" ${materialAuditOpen ? 'open' : ''}><summary>查看材料与出处</summary><details><summary>核对收藏原文</summary><p class="alchemy-prose">${e(collection.sourceText)}</p></details>${renderAlchemyProvenance(collection.provenance)}</details><div class="section-heading" style="margin-top:20px"><h2>因果链</h2><span class="quiet">已选 ${draft.chainIds.length} / 3</span></div>${collection.chains.length ? renderAlchemyTree(collection, draft.chainIds, chainDetailsOpen, locked()) : '<div class="empty">还没有因果链，先从原文提取 1—3 条</div>'}<div class="action-row"><button type="button" data-action="extract" ${locked() ? 'disabled' : ''}>${collection.chains.length ? '重新提取因果链' : '提取因果链'}</button></div><p class="help">会调用一次独立模型请求，不消耗 FP；重新提取会替换本材料的因果链</p></section><section class="craft-settings"><h2 style="font-size:16px;margin-top:0">让它以什么形式回来</h2><div class="route-options"><button class="route-option" type="button" data-kind="event" aria-pressed="${draft.kind === 'event'}" ${locked() ? 'disabled' : ''}><strong>叙事症结</strong><small>炼成一段可推进、可结束的事件链</small></button><button class="route-option" type="button" data-kind="monster" aria-pressed="${draft.kind === 'monster'}" ${locked() ? 'disabled' : ''}><strong>历史怪物</strong><small>炼成历史现场中的挑战与战利品</small></button></div>${draft.kind === 'monster' ? `<label class="field"><span>生命层级</span><select data-field="tier" ${locked() ? 'disabled' : ''}>${ALCHEMY_TIER_LABELS.map((label, index) => `<option value="${index + 1}" ${draft.tier === index + 1 ? 'selected' : ''}>${label} · ${snapshot!.prices.monster[index]} FP</option>`).join('')}</select></label>` : ''}<label class="field"><span>${draft.kind === 'monster' ? '历史落点偏好' : '故事走向偏好'} <small class="quiet">可留空</small></span><textarea data-field="preference" maxlength="1600" placeholder="${draft.kind === 'monster' ? '写下想去的历史时地与落点，例如：雾晶港旧城区、复兴纪元 488 年冬' : '写下想探索的时代、地点或故事倾向，不必指定结果'}" ${locked() ? 'disabled' : ''}>${e(draft.historicalPreference)}</textarea>${draft.kind === 'monster' ? '<p class="help">落点写得越具体，卷宗越可能与当地既有生态发生关系；留空则由模型自行选择时地</p>' : ''}</label><div class="quote-line"><span>本次启用报价</span><strong>${quote === null ? '—' : quote} <small>FP</small></strong></div><button type="button" class="primary" data-action="craft" ${blocker || locked() ? 'disabled' : ''}>生成卷宗</button><p class="help">${e(blocker || '调用独立模型生成卷宗，不扣FP；启用事件或进入历史后，由首次生效正文按锁定报价结算')}</p><p class="quiet">工作台只读取实际FP；生成卷宗不代表已经启用或付款</p></section></div>${renderPrices()}`;
  }

  function renderPrices(): string {
    const values = priceDraft ?? [];
    return `<details class="price-settings"><summary>试行价格</summary><p class="help">只改变以后的新报价，不修改 FP 余额，也不改变已生成卷宗的价格</p><div class="price-fields">${['叙事症结', ...ALCHEMY_TIER_LABELS].map((label, index) => `<label>${label}<input type="number" min="1" max="1000000" step="1" data-price="${index}" value="${e(values[index] ?? '')}" ${locked() ? 'disabled' : ''}></label>`).join('')}</div><button type="button" data-action="save-prices" ${locked() ? 'disabled' : ''}>保存未来报价</button></details>`;
  }

  function renderArchive(): string {
    const artifacts = snapshot!.artifacts;
    const ongoing = artifacts.filter(item => item.state === 'active' || item.state === 'outside-history' || item.state === 'pending');
    const saved = artifacts.filter(item => !ongoing.includes(item));
    const rows = (items: AlchemyArtifactView[]) => `<div class="artifact-list">${items.map(item => `<button type="button" class="artifact-row" data-tier="${item.document.kind === 'monster' ? item.document.tier : ''}" data-artifact="${e(item.key)}"><span><strong>${e(item.document.title)}</strong><small>${item.document.kind === 'event' ? '叙事症结' : `历史怪物 · ${ALCHEMY_TIER_LABELS[item.document.tier - 1]}`} · ${item.price} FP</small></span><small class="state">${ALCHEMY_STATE_LABELS[item.state]}</small><span style="flex:0" aria-hidden="true">→</span></button>`).join('')}</div>`;
    return `${ongoing.length ? `<section class="artifact-section"><h2>正在牵动的因果</h2>${rows(ongoing)}</section>` : ''}<section class="artifact-section"><div class="section-heading"><h2>炼金卷宗</h2><span class="quiet">${artifacts.length} 份</span></div>${saved.length ? rows(saved) : !ongoing.length ? '<div class="empty"><p>尚无卷宗，完成炼成后会收录在这里</p><button type="button" data-action="to-craft">前往炼成</button></div>' : '<p class="quiet">暂无其他卷宗</p>'}</section><p class="help">正文接入：${{ clear: '当前没有炼金内容注入', active: '当前有炼金内容接入正文', unverified: '尚未核验，不能据此确认模型已收到' }[snapshot!.injectionStatus]}</p>${renderPrices()}`;
  }

  function renderEventEditor(item: AlchemyArtifactView): string {
    const editable = ['unpaid', 'ready', 'active'].includes(item.state);
    let value = editorDrafts.get(item.key);
    if (!value) { value = { base: item.ejs, text: item.ejs }; editorDrafts.set(item.key, value); }
    return `<section class="event-ejs"><label class="editor-label" for="alchemy-ejs-editor">事件链 EJS 全文 <span class="quiet" data-editor-state>${value.text !== value.base ? '有未保存的修改' : editable ? '可编辑' : '只读'}</span></label><p class="help" id="alchemy-editor-help">修改 const doc 中的标题、引子、场面与触发条件；节点连接、已发生关口和运行外壳受保护。未保存的输入暂留至离开此页面</p><textarea id="alchemy-ejs-editor" class="event-source" data-event-source aria-describedby="alchemy-editor-help" spellcheck="false" autocapitalize="off" autocomplete="off" ${!editable || locked() ? 'readonly' : ''}>${e(value.text)}</textarea><div class="action-row editor-actions"><button type="button" class="primary" data-action="save-event" ${!editable || locked() || value.text === value.base ? 'disabled' : ''}>保存事件文稿</button><button type="button" data-action="copy-event">复制全文</button>${editable ? `<button type="button" data-action="reset-event" ${locked() ? 'disabled' : ''}>重载已保存原稿</button>` : ''}</div>${resetEditorConfirmation ? '<div class="notice"><p>放弃当前输入，重新载入已保存的全文？</p><div class="action-row"><button type="button" data-action="confirm-reset-event">确认重载</button><button type="button" data-action="cancel-reset-event">保留输入</button></div></div>' : ''}<details class="event-readable"><summary>阅读故事预览</summary>${renderAlchemyDocument(item.document)}</details></section>`;
  }
  function renderReader(): void {
    reader.dataset.theme = appearance.mode;
    if (!selectedArtifact) return;
    const item = artifact();
    if (!item) { closeReader(); return; }
    reader.dataset.tier = item.document.kind === 'monster' ? String(item.document.tier) : '';
    const settlementBlocked = item.settlement !== 'confirmed' && (snapshot!.balance === null || snapshot!.balance < item.price);
    const editor = editorDrafts.get(item.key);
    const editorDirty = editor && editor.text !== editor.base;
    const canActivate = ['ready','unpaid'].includes(item.state);
    const canAbandon = (['active','outside-history'].includes(item.state) || (item.state === 'pending' && item.document.kind === 'event')) && item.settlement !== 'unverified';
    const historyAvailable = item.document.kind === 'monster' && ['ready', 'unpaid', 'outside-history'].includes(item.state);
    const markup = `<div class="reader-head"><div><span class="quiet">${item.document.kind === 'event' ? '叙事症结' : '历史怪物'} · ${ALCHEMY_STATE_LABELS[item.state]}</span><h2 id="alchemy-reader-title">${e(item.document.title)}</h2></div><button type="button" data-action="close-reader" aria-label="关闭炼金卷宗">×</button></div><div class="reader-tools"><label>正文字体<select data-reader-font>${COURT_FONT_OPTIONS.map(([value, name]) => `<option value="${value}" ${appearance.proseFont === value ? 'selected' : ''}>${name}</option>`).join('')}</select></label><label>字号<select data-reader-size>${[14, 16, 18, 20].map(size => `<option value="${size}" ${courtReadingSize(appearance) === size ? 'selected' : ''}>${size}</option>`).join('')}</select></label></div>${error ? `<div class="notice error" role="alert">${e(error)}</div>` : ''}${notice ? `<div class="notice success" role="status">${e(notice)}</div>` : ''}${item.document.kind === 'event' ? `<div class="event-text-control">${!eventTextOpen ? `<p class="alchemy-prose">${e(item.document.hook)}</p>` : ''}<button type="button" data-action="view-event-text" aria-expanded="${eventTextOpen}" aria-controls="alchemy-event-text">${eventTextOpen ? '收起事件链文本' : '查看事件链文本'} · ${item.document.nodes.length} 个关口</button></div><section id="alchemy-event-text" ${eventTextOpen ? '' : 'hidden'}>${eventTextOpen ? renderEventEditor(item) : ''}</section>` : renderAlchemyDocument(item.document)}${item.currentPrompt ? `<details class="injection-detail"><summary>${item.state === 'invalid' ? '查看异常诊断' : '本轮追加内容'}</summary><p class="alchemy-prose">${e(item.currentPrompt)}</p></details>` : ''}<p class="help" data-settlement>${item.settlement === 'confirmed' ? '已确认付款记录，不再重复收费' : item.settlement === 'unverified' ? '正文已出现但结算记录不完整，请核对原楼层；工作台不会补扣，也不会重复启动' : item.state === 'pending' ? (item.document.kind === 'monster' ? '等待入境首正文结算；如需中断，请用酒馆停止生成或回滚入境玩家楼' : '等待首次生效正文结算；失败或取消不扣费') : `首次实际启用需 ${item.price} FP，查看及编辑不收费`}</p><div class="reader-actions">${canActivate && item.document.kind === 'event' ? `<button type="button" class="primary" data-action="activate" ${locked() || editorDirty || settlementBlocked ? 'disabled' : ''}>启用事件链</button>` : ''}${historyAvailable ? `<button type="button" class="primary" data-action="enter-history" ${locked() || !snapshot!.canEnterHistory || settlementBlocked ? 'disabled' : ''}>进入这段历史</button><p class="help">${snapshot!.canEnterHistory ? '通过原有墟境流程进入挑战现场，不会自动视为胜利' : '当前不能开启新的历史行程，请先完成或遣返当前墟境'}</p>` : ''}${canAbandon ? `<button type="button" class="danger" data-action="ask-abandon" ${locked() ? 'disabled' : ''}>放弃本次进程</button>` : ''}<button type="button" class="danger" data-action="ask-delete" ${locked() ? 'disabled' : ''}>删除卷宗</button></div>${abandonConfirmation ? '<div class="confirm-abandon" role="alert"><p>确认放弃这条正在进行的因果？本次进程将停止，已结算FP不因这个按钮退回；尚未实际启用的请求取消不收费；卷宗会保留</p><div class="action-row"><button type="button" class="danger" data-action="confirm-abandon">确认放弃</button><button type="button" data-action="cancel-abandon">继续保留</button></div></div>' : ''}${deleteConfirmation ? '<div class="confirm-delete" role="alert"><p>确认删除这份卷宗？删除后不可恢复；已结算的 FP 不退回，已经写进正文的历史也不会被改写</p><div class="action-row"><button type="button" class="danger" data-action="confirm-delete">确认删除</button><button type="button" data-action="cancel-delete">保留卷宗</button></div></div>' : ''}`;
    if (markup !== readerMarkup) { reader.innerHTML = markup; readerMarkup = markup; }
  }

  function openReader(key: string, trigger?: HTMLElement): void {
    if (!snapshot?.artifacts.some(item => item.key === key)) return;
    selectedArtifact = key; opener = trigger ?? root.activeElement as HTMLElement | null; abandonConfirmation = false; deleteConfirmation = false; eventTextOpen = false; resetEditorConfirmation = false;
    renderReader();
    if (!reader.open) {
      if (typeof reader.showModal === 'function') reader.showModal();
      else { reader.setAttribute('open', ''); reader.setAttribute('aria-modal', 'true'); }
    }
    reader.querySelector<HTMLButtonElement>('[data-action="close-reader"]')?.focus();
  }
  function closeReader(): void {
    const closingKey = selectedArtifact;
    selectedArtifact = ''; abandonConfirmation = false; deleteConfirmation = false; deleteConfirmation = false; eventTextOpen = false; resetEditorConfirmation = false; readerMarkup = '';
    if (reader.open && typeof reader.close === 'function') reader.close();
    else reader.removeAttribute('open');
    const currentRow = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-artifact]')).find(button => button.dataset.artifact === closingKey);
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    else (currentRow ?? root.querySelector<HTMLButtonElement>(`[data-tab="${tab}"]`))?.focus({ preventScroll: true });
    opener = null;
  }
  reader.addEventListener('cancel', event => { event.preventDefault(); closeReader(); });
  reader.addEventListener('close', () => { if (selectedArtifact && !reader.open) closeReader(); });
  reader.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closeReader(); }
    if (event.key !== 'Tab') return;
    const controls = Array.from(reader.querySelectorAll<HTMLElement>('button:not(:disabled),select:not(:disabled),input:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]')).filter(item => item.getClientRects().length > 0);
    const first = controls[0], last = controls.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && (root.activeElement === first || !reader.contains(root.activeElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && root.activeElement === last) { event.preventDefault(); first.focus(); }
  });

  function selectTab(next: AlchemyTab): void {
    if (tab !== next) notice = '';
    tab = next; render();
    if (tab === 'materials' && !sourcesLoaded) void loadSources(false);
  }
  root.addEventListener('compositionstart', () => { composing = true; });
  root.addEventListener('toggle', event => {
    const detail = event.target as HTMLDetailsElement;
    if (detail.tagName !== 'DETAILS') return;
    if (detail.classList.contains('source-browser')) sourceBrowserOpen = detail.open;
    if (detail.classList.contains('material-audit')) materialAuditOpen = detail.open;
    if (detail.dataset.chainDetail) {
      if (detail.open) chainDetailsOpen.add(detail.dataset.chainDetail);
      else chainDetailsOpen.delete(detail.dataset.chainDetail);
    }
  }, true);
  root.addEventListener('compositionend', () => { composing = false; if (pendingRender) { pendingRender = false; render(); } });
  root.addEventListener('input', event => {
    const target = event.target as HTMLInputElement;
    if (target.hasAttribute('data-event-source')) {
      const value = editorDrafts.get(selectedArtifact);
      if (value) {
        value.text = target.value;
        const dirty = value.text !== value.base;
        reader.querySelector('[data-editor-state]')!.textContent = dirty ? '有未保存的修改' : '可编辑';
        const save = reader.querySelector<HTMLButtonElement>('[data-action="save-event"]');
        if (save) save.disabled = locked() || !dirty || !['unpaid', 'ready', 'active'].includes(artifact()?.state ?? '');
        const activate = reader.querySelector<HTMLButtonElement>('[data-action="activate"]');
        if (activate) activate.disabled = locked() || dirty;
      }
    }
    if (target.dataset.field === 'preference') draft.historicalPreference = target.value;
    if (target.dataset.price !== undefined) {
      priceDraft ??= [];
      priceDraft[Number(target.dataset.price)] = target.value; pricesDirty = true;
    }
  });
  root.addEventListener('change', event => {
    const target = event.target as HTMLInputElement;
    if (target.dataset.sourceId !== undefined) { selectedSource = target.dataset.sourceId; render(); }
    if (target.dataset.chain) { draft.chainIds = toggleAlchemyChain(draft.chainIds, target.dataset.chain, target.checked); render(); }
    if (target.dataset.field === 'source-kind') {
      sourceVersion++; sourceLoading = false; sourceKind = target.value === 'biography' ? 'biography' : 'chat'; sources = []; selectedSource = ''; sourcesLoaded = false; render(); void loadSources(false);
    }
    if (target.dataset.field === 'collection') { draft.collectionKey = target.value; draft.chainIds = []; render(); }
    if (target.dataset.field === 'tier') { draft.tier = Number(target.value); render(); }
    if (target.hasAttribute('data-reader-font') || target.hasAttribute('data-reader-size')) {
      const next = { ...appearance, proseFont: root.querySelector<HTMLSelectElement>('[data-reader-font]')!.value as WorkbenchAppearance['proseFont'], readingSize: Number(root.querySelector<HTMLSelectElement>('[data-reader-size]')!.value) as 14 | 16 | 18 | 20, readingSizeVersion: 1 as const };
      void run('正在保存阅读设置', async (_backend, current) => {
        await client.updateSettings({ appearance: next });
        if (!current()) return;
        appearance = client.facade().getSettings().appearance; applyAppearance(host, appearance); options.onAppearanceChange?.(appearance);
      });
    }
  });
  root.querySelector('.alchemy-tabs')!.addEventListener('keydown', event => {
    const keyboard = event as KeyboardEvent;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(keyboard.key)) return;
    keyboard.preventDefault();
    const index = TABS.findIndex(([id]) => id === tab);
    const next = keyboard.key === 'Home' ? 0 : keyboard.key === 'End' ? 2 : (index + (keyboard.key === 'ArrowRight' ? 1 : 2)) % 3;
    selectTab(TABS[next]![0]); root.querySelector<HTMLButtonElement>(`[data-tab="${tab}"]`)?.focus();
  });
  root.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button || button.disabled) return;
    if (button.dataset.tab) { selectTab(button.dataset.tab as AlchemyTab); return; }
    if (button.dataset.collection) { draft.collectionKey = button.dataset.collection; draft.chainIds = []; render(); return; }
    if (button.dataset.kind) { draft.kind = button.dataset.kind as 'event' | 'monster'; render(); return; }
    if (button.dataset.artifact) { openReader(button.dataset.artifact, button); return; }
    const action = button.dataset.action;
    if (action === 'refresh') { void refresh(); return; }
    if (action === 'close-reader') { closeReader(); return; }
    if (action === 'view-event-text') { eventTextOpen = !eventTextOpen; render(); reader.querySelector<HTMLButtonElement>('[data-action="view-event-text"]')?.focus(); return; }
    if (action === 'cancel') { api()?.cancel(); notice = '已请求停止，正在核对是否已有结果保存'; render(); return; }
    if (action === 'to-craft') { selectTab('craft'); return; }
    if (action === 'to-materials') { selectTab('materials'); return; }
    if (action === 'reload-sources' || action === 'more-sources') { void loadSources(action === 'more-sources'); return; }
    if (action === 'ask-delete') { deleteConfirmation = true; render(); return; }
    if (action === 'cancel-delete') { deleteConfirmation = false; render(); return; }
    if (action === 'ask-abandon') { abandonConfirmation = true; render(); reader.querySelector<HTMLElement>('.confirm-abandon')?.scrollIntoView({ block: 'nearest' }); reader.querySelector<HTMLButtonElement>('[data-action="cancel-abandon"]')?.focus(); return; }
    if (action === 'cancel-abandon') { abandonConfirmation = false; render(); reader.querySelector<HTMLButtonElement>('[data-action="ask-abandon"]')?.focus(); return; }
    if (action === 'copy-event') {
      const value = editorDrafts.get(selectedArtifact);
      if (value) void run('正在复制事件全文', async (_backend, current) => {
        if (!navigator.clipboard?.writeText) throw new Error('当前浏览器不支持直接复制，请在输入框中全选复制');
        await navigator.clipboard.writeText(value.text);
        if (current()) notice = '已复制完整事件链 EJS';
      });
      return;
    }
    if (locked()) return;
    if (action === 'reset-event') { resetEditorConfirmation = true; render(); return; }
    if (action === 'cancel-reset-event') { resetEditorConfirmation = false; render(); return; }
    if (action === 'confirm-reset-event') {
      const item = artifact();
      if (item) editorDrafts.set(item.key, { base: item.ejs, text: item.ejs });
      resetEditorConfirmation = false; render(); return;
    }
    if (action === 'save-event') {
      const item = artifact(), value = editorDrafts.get(selectedArtifact);
      if (!item || !value || value.text === value.base) return;
      const text = value.text, base = value.base;
      void run('正在保存事件文稿', async (backend, current) => {
        const saved = await backend.updateEvent(item.key, text, base);
        if (!current()) return;
        editorDrafts.set(item.key, { base: saved.ejs, text: saved.ejs });
        resetEditorConfirmation = false; notice = '事件文稿已保存，进度与 FP 未改动';
      });
      return;
    }
    if (action === 'collect') {
      const source = sources.find(item => item.id === selectedSource);
      if (!source) return;
      void run('正在收藏原文', async (backend, current) => {
        const collection = await backend.collect({ kind: source.kind, id: source.id, hash: source.hash });
        if (!current()) return;
        draft.collectionKey = collection.key; draft.chainIds = []; tab = 'craft'; notice = '已收藏完整原文；尚未调用提取模型';
      });
    } else if (action === 'extract') {
      const key = draft.collectionKey;
      void run('正在请求模型提取因果链', async (backend, current) => {
        const collection = await backend.extract(key);
        if (!current()) return;
        draft.collectionKey = collection.key;
        if (collection.extraction?.updated !== false) draft.chainIds = [];
        notice = collection.extraction?.message ?? `已提取 ${collection.chains.length} 条因果链，请核对依据并选择`;
      });
    } else if (action === 'craft') {
      if (alchemyCraftBlocker(snapshot, draft)) return;
      const request = { collectionKey: draft.collectionKey, chainIds: [...draft.chainIds], kind: draft.kind, ...(draft.kind === 'monster' ? { tier: draft.tier } : {}), historicalPreference: draft.historicalPreference.trim(), expectedPrice: alchemyQuote(snapshot!.prices, draft)! };
      void run(`正在炼成 · 本次报价 ${request.expectedPrice} FP`, async (backend, current) => {
        const result = await backend.craft(request);
        if (!current()) return;
        tab = 'archive'; notice = '卷宗已生成，尚未扣取FP；启用或入史后由首次生效正文结算';
        await refresh(); if (current()) openReader(result.key);
      });
    } else if (action === 'save-prices') {
      const values = priceDraft?.map(Number);
      if (!values || values.length !== 7 || priceDraft!.some(value => !value.trim()) || values.some(value => !Number.isSafeInteger(value) || value < 1 || value > 1_000_000)) { error = '请填写 7 个 1—1000000 之间的整数报价'; render(); return; }
      const prices: AlchemyPrices = { event: values[0]!, monster: values.slice(1) as AlchemyPrices['monster'] };
      void run('正在保存未来报价', async (backend, current) => {
        const saved = await backend.updatePrices(prices);
        if (!current()) return;
        priceDraft = [saved.event, ...saved.monster].map(String); pricesDirty = false; notice = '未来报价已保存，已有卷宗与 FP 余额未改动';
      });
    } else if (['activate', 'enter-history', 'confirm-abandon', 'confirm-delete'].includes(action ?? '')) {
      const item = artifact(); if (!item) return;
      void run(({ activate: '正在启用事件链', 'enter-history': '正在进入历史现场', 'confirm-abandon': '正在放弃当前进程', 'confirm-delete': '正在删除卷宗' } as Record<string, string>)[action!]!, async (backend, current) => {
        if (action === 'activate') await backend.activate(item.key);
        if (action === 'enter-history') await backend.enterHistory(item.key);
        if (action === 'confirm-abandon') await backend.abandon(item.key);
        if (action === 'confirm-delete') await backend.removeArtifact(item.key);
        if (!current()) return;
        abandonConfirmation = false;
        if (action === 'confirm-delete') { deleteConfirmation = false; closeReader(); notice = '卷宗已删除；已写进正文的历史与已结算的 FP 不受影响'; return; }
        notice = ({ activate: '已请求启用，等待首次生效正文结算', 'enter-history': '已提交入境，请核对首个正文与实际FP', 'confirm-abandon': '本次进程已放弃，卷宗仍保留' } as Record<string, string>)[action!]!;
        if (action === 'enter-history') { closeReader(); options.onEnterHistory?.(); }
      });
    }
  });

  const offReady = client.onReady(() => void refresh());
  const offData = client.onDataChanged(detail => { if (detail.views.includes('alchemy') || detail.views.includes('timeline')) void refresh(); });
  const offContext = client.onContextChanged(() => {
    reads.invalidate(); operationVersion++; sourceVersion++; closeReader();
    snapshot = null; draft = initialAlchemyDraft(); sources = []; sourceKind = 'chat'; selectedSource = ''; sourcesLoaded = false; sourceLoading = false; hasMoreSources = true;
    tab = 'materials'; busy = false; busyText = ''; error = ''; notice = ''; priceDraft = null; pricesDirty = false; composing = false; pendingRender = false;
    sourceBrowserOpen = false; materialAuditOpen = false; editorDrafts.clear(); chainDetailsOpen.clear();
    render(); void refresh();
  });
  render(); void refresh();
  return {
    refresh,
    selectCollection(key) { draft.collectionKey = key; draft.chainIds = []; tab = 'craft'; void refresh(); },
    closeReader,
    setTheme(mode) { appearance = { ...appearance, mode }; applyAppearance(host, appearance); workbench.dataset.theme = mode; reader.dataset.theme = mode; },
    setAppearance(next) { appearance = next; applyAppearance(host, next); workbench.dataset.theme = next.mode; if (selectedArtifact) render(); },
    dispose() { disposed = true; operationVersion++; sourceVersion++; reads.dispose(); closeReader(); offReady(); offData(); offContext(); host.remove(); },
  };
}

function errorText(cause: unknown): string { return cause instanceof Error ? cause.message : String(cause); }
