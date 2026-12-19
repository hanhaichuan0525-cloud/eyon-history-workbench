import { createCrucible } from './eclipse/crucible.ts';
import { courtSheets } from './eclipse/sheets.ts';
import { attachMoreActions } from './eclipse/interactions.ts';
import { exhibitArt, styleMuseumReader } from './eclipse/readers.ts';
import { ic } from './eclipse/ornaments.ts';
import { cardImprint, imprintStyles } from './eclipse/cardImprints.ts';
import { recolor } from './eclipse/art.ts';
import type { AlchemySnapshot, AlchemySourceOption, AlchemyWorkbenchApi } from '../alchemy/contracts.ts';
import { ALCHEMY_CARD_CATEGORIES, ALCHEMY_CARDS_PER_SOURCE } from '../alchemy/cards.ts';
import { prepareAlchemyExtractionSource } from '../alchemy/extractionSource.ts';
import type { ShixiangExhibit } from '../alchemy/shixiangRepository.ts';
import { parseWorldTime } from '../retrieval/temporal.ts';
import { shixiangAscensionKinds, shixiangPersonNumbers, SHIXIANG_ASCENSION_LABELS, SHIXIANG_STAGE_LABELS, type ShixiangItemSpecs, type ShixiangPersonAscension, type ShixiangPersonGearEntry, type ShixiangPersonProfile, type ShixiangPlaceDossier } from '../alchemy/shixiangModel.ts';
import { resolveExplicitLampMode, type MemoryLampMode, type RuinShixiangReference } from '../storage/ruinReferences.ts';
import { SHIXIANG_FORMS, SHIXIANG_MAX_HAND_DEFAULT, SHIXIANG_QUALITY_LABELS, type ShixiangDisplayQuality, type ShixiangForm } from '../alchemy/shixiangRecipe.ts';
import type { ShixiangQuoteResult } from '../alchemy/shixiangService.ts';
import { WorkbenchUiClient } from './workbenchClient.ts';
import { preserveDomState, ViewRefreshGuard } from './viewRefresh.ts';
import { applyAppearance, courtModuleCss, type WorkbenchAppearance } from './appearance.ts';
import { COURT_FONT_OPTIONS, courtReadingSize } from './courtTypography.ts';
import { escapeAlchemyText as e } from './alchemyEscape.ts';
import { shixiangExplorationClue, type RuinExplorationSeed } from '../core/explorationClues.ts';
import { renderExplorationClueCard } from './explorationClueCard.ts';
import { dossierText, placeAnnalTenure, renderCreatureArchiveHtml, renderCustomBenefitHtml, renderCustomDimensionsHtml, renderCustomLegacyNotes, renderCustomSnapshotHtml, renderFaithOverviewHtml, renderFaithLegacyNotes, renderFaithSnapshotHtml, renderItemDetailsHtml, renderLedgerFacts, renderNaturalSnapshotHtml, renderOrganizationModulesHtml, renderOrganizationSnapshotHtml, renderPersonDetailsHtml, renderPersonGenderPill, renderPersonRadarSvg, renderPlaceArchiveHtml, renderPlaceTenuresHtml, renderRitualModulesHtml, renderRitualSnapshotHtml, shixiangClassification, type LedgerFactItem } from './shixiangDetails.ts';
import alchemyV2Css from './alchemyV2.css?raw';
import cauldronArt from './assets/court/eclipse/obsidian.webp';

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
  onExploreInRuin?: (seed: RuinExplorationSeed) => void;
}

const TABS = [
  ['table', '归一之台', '选材拆卡 · 投炉成相', 'STEP Ⅰ · 熔铸成相'],
  ['museum', '事相博物馆', '阅读 · 作为墟境参考', 'STEP Ⅱ · 展柜参阅'],
] as const;
const TAB_NUMERALS = ['01', '02'] as const;

/** This page owns reversible input only. FP, activation and history entry belong to the facade. */
export function mountAlchemyWorkbench(container: HTMLElement, client = new WorkbenchUiClient(), options: AlchemyWorkbenchOptions = {}): AlchemyWorkbenchHandle {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  container.replaceChildren(host);
  let appearance: WorkbenchAppearance = { mode: options.theme ?? 'light', accent: 'jade', text: 'neutral', uiFont: 'mixed', proseFont: 'zhenkai', readingSize: 14, readingSizeVersion: 1 };
  applyAppearance(host, appearance);
  root.innerHTML = `<style>${courtModuleCss}\n${alchemyV2Css}${imprintStyles}${options.embedded ? courtSheets(root, 'alchemy') : ''}</style><section class="workbench ruin-app" ${options.embedded ? 'data-embedded' : ''}><header class="alchemy-header ruin-page-head"><div class="ruin-page-copy"><p class="ruin-eyebrow">CAUSAL ALCHEMY · 事相工坊</p><h1>因果炼金</h1><p>从一段经历，炼出下一段故事</p><span class="alchemy-status-chip">事相炼成免费 · 不扣 FP</span></div><div class="alchemy-tabs" role="tablist" aria-label="因果炼金步骤">${TABS.map(([id, label, subtitle, kicker], index) => `<button id="alchemy-tab-${id}" type="button" role="tab" data-tab="${id}" aria-controls="alchemy-panel"><span class="alchemy-tab-num">${TAB_NUMERALS[index]}</span><span class="alchemy-tab-text"><span class="alchemy-tab-kicker">${kicker}</span><strong>${label}</strong><small>${subtitle}</small></span></button>`).join('')}</div></header><div data-notices aria-live="polite"></div><div class="alchemy-main" id="alchemy-panel" role="tabpanel"></div></section><dialog class="alchemy-card-reader" aria-label="因果卡详情"></dialog>`;
  if (options.embedded) root.querySelectorAll('.alchemy-tabs [data-tab] strong').forEach(label => {
    label.insertAdjacentHTML('afterbegin', ic(label.closest('[data-tab=table]') ? 'alchemy' : 'museum'));
  });
  const exhibitReader = document.createElement('dialog');
  exhibitReader.className = 'sx-reader-dialog';
  exhibitReader.setAttribute('aria-labelledby', 'sx-reader-title');
  root.append(exhibitReader);
  const main = root.querySelector<HTMLElement>('.alchemy-main')!;
  const workbench = root.querySelector<HTMLElement>('.workbench')!;
  exhibitReader.dataset.theme = appearance.mode;
  workbench.dataset.theme = appearance.mode;
  workbench.classList.add('alchemy-intro');
  workbench.addEventListener('animationend', () => workbench.classList.remove('alchemy-intro'), { once: true });
  const reads = new ViewRefreshGuard(() => client.contextRevision());
  let snapshot: AlchemySnapshot | null = null;
  let selectedCollectionKey = '';
  let pendingCollectionKey = '';
  let collectionKind: 'chat' | 'biography' = 'chat';
  let collectionKindTouched = false;
  type ScreenTab = 'table' | 'museum';
  let tab: ScreenTab = 'table';
  let tablePane: 'crucible' | 'shelf' = 'crucible';
  let cardCategory = '全部';
  let cardSort: 'category' | 'source' = 'category';
  let shixiangExhibits: ShixiangExhibit[] = [];
  let shixiangQuotePreview: ShixiangQuoteResult | null = null;
  let shixiangOperationId = '';
  let shixiangQuoteError = '';
  let shixiangQuoteVersion = 0;
  let shixiangOpenId = '';
  let exhibitMarkup = '';
  type ReaderPanel = 'archive' | 'annals' | 'details';
  let shixiangPanel: ReaderPanel = 'archive';
  let museumForm: '全部' | ShixiangForm = '全部';
  let shixiangReferences: RuinShixiangReference[] = [];
  let worldSettingShixiangIds: string[] = [];
  let mutedShixiangIds: string[] = [];
  let memoryLampModes: Record<string, MemoryLampMode> = {};
  const shixiangLamp = (exhibitId: string): MemoryLampMode => {
    const explicit = resolveExplicitLampMode(memoryLampModes, `shixiang:${exhibitId}`);
    if (explicit) return explicit;
    if (mutedShixiangIds.includes(exhibitId)) return 'red';
    if (worldSettingShixiangIds.includes(exhibitId)) return 'blue';
    return 'red';
  };
  const shixiangRedLabel = (exhibitId: string): string => (
    resolveExplicitLampMode(memoryLampModes, `shixiang:${exhibitId}`) === 'red'
    || mutedShixiangIds.includes(exhibitId)
  ) ? '红灯禁用' : '默认红灯（未纳入）';
  let museumContextMenu: { exhibitId: string; x: number; y: number } | null = null;
  let cardDrawerOpen = false;
  let handCardIds: string[] = [];
  const crucible = options.embedded ? createCrucible(main, cauldronArt, SHIXIANG_MAX_HAND_DEFAULT) : null;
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
  let sourceBrowserOpen = false;
  let materialPickerOpen = false;
  let opener: HTMLElement | null = null;
  let composing = false;
  let pendingRender = false;

  function api(): AlchemyWorkbenchApi | undefined {
    return client.isReady() ? client.facade().alchemy : undefined;
  }
  function locked(): boolean { return busy || Boolean(snapshot?.busy); }
  function collectionsByKind(kind: 'chat' | 'biography') {
    const list = (snapshot?.collections ?? []).filter(item => item.source.kind === kind);
    return kind === 'chat'
      ? [...list].sort((left, right) => {
        const leftId = left.source.kind === 'chat' ? left.source.messageId : -1;
        const rightId = right.source.kind === 'chat' ? right.source.messageId : -1;
        return rightId - leftId || right.createdAt - left.createdAt;
      })
      : [...list].sort((left, right) => right.createdAt - left.createdAt || left.title.localeCompare(right.title, 'zh'));
  }
  function collectionLabel(item: AlchemySnapshot['collections'][number]): string {
    const title = item.title.trim();
    return item.source.kind === 'biography' ? `《${title.replace(/^《|》$/gu, '')}》` : title;
  }
  function collectionPreview(sourceText: string): string {
    try {
      const text = prepareAlchemyExtractionSource(sourceText).segments
        .filter(segment => segment.kind !== 'context')
        .reduce((acc, segment) => {
          const part = segment.text.trim();
          if (!part) return acc;
          if (!acc) return part;
          return /[，。！？；：、…》）」』,.!?;:(\[{（【《「『“‘]$/u.test(acc) ? `${acc}${part}` : `${acc} ${part}`;
        }, '')
        .replace(/\s+/gu, ' ')
        .trim();
      return text.length > 68 ? `${text.slice(0, 68)}…` : (text || '暂无可拆解的正文片段');
    } catch {
      const fallback = sourceText.replace(/\s+/gu, ' ').trim();
      return fallback.length > 68 ? `${fallback.slice(0, 68)}…` : fallback;
    }
  }
  function collectionCardCount(item: AlchemySnapshot['collections'][number]): number {
    const cards = snapshot?.cards ?? [];
    const legacyChainIds = new Set((item.chains ?? []).map(chain => chain.id));
    return cards.filter(card =>
      card.sourceKey === item.key
      || (!card.sourceKey && Boolean(card.sourceChainId) && legacyChainIds.has(card.sourceChainId!)),
    ).length;
  }
  function syncSourceKind(kind: 'chat' | 'biography', autoLoad: boolean): void {
    if (sourceKind === kind) {
      if (autoLoad && !sourcesLoaded) void loadSources(false);
      return;
    }
    sourceVersion++;
    sourceLoading = false;
    sourceKind = kind;
    sources = [];
    selectedSource = '';
    sourcesLoaded = false;
    hasMoreSources = true;
    if (autoLoad) void loadSources(false);
  }
  function reconcileSelection(collections: AlchemySnapshot['collections']): void {
    if (pendingCollectionKey) {
      const target = collections.find(item => item.key === pendingCollectionKey);
      pendingCollectionKey = '';
      if (target) {
        collectionKind = target.source.kind;
        collectionKindTouched = true;
        selectedCollectionKey = target.key;
        syncSourceKind(target.source.kind, false);
        return;
      }
    }
    if (!collectionKindTouched) {
      const hasChat = collections.some(item => item.source.kind === 'chat');
      const hasBio = collections.some(item => item.source.kind === 'biography');
      if (!hasChat && hasBio) {
        collectionKind = 'biography';
        syncSourceKind('biography', false);
      }
    }
    const bucket = collectionsByKind(collectionKind);
    if (!bucket.some(item => item.key === selectedCollectionKey)) {
      selectedCollectionKey = bucket[0]?.key ?? '';
    }
  }
  function selectedCollection() {
    return collectionsByKind(collectionKind).find(item => item.key === selectedCollectionKey);
  }

  async function refresh(): Promise<void> {
    if (disposed) return;
    const backend = api();
    if (!backend) { snapshot = null; render(); return; }
    const current = reads.begin();
    try {
      const next = await backend.snapshot();
      if (!current()) return;
      snapshot = next;
      const kept = handCardIds.filter(id => next.cards.some(card => card.id === id));
      if (kept.length !== handCardIds.length) {
        handCardIds = kept;
        shixiangOperationId = '';
        shixiangQuoteVersion++;
        shixiangQuotePreview = null;
        shixiangQuoteError = '';
      }
      void Promise.all([
        backend.listShixiangExhibits(),
        backend.listShixiangReferences(),
        backend.listWorldSettingShixiangIds?.() ?? Promise.resolve([]),
        backend.listMutedShixiangIds?.() ?? Promise.resolve([]),
        client.listMemoryLampModes(),
      ]).then(([items, refs, worldIds, mutedIds, lampModes]) => {
        if (current()) {
          shixiangExhibits = items;
          shixiangReferences = refs;
          worldSettingShixiangIds = worldIds;
          mutedShixiangIds = mutedIds;
          memoryLampModes = lampModes;
          render();
        }
      }).catch(() => {});
      reconcileSelection(next.collections);
      render();
      if (tab === 'table' && handCardIds.length >= 2) void refreshShixiangQuote();
      if (tab === 'table' && !sourcesLoaded) void loadSources(false);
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
    root.querySelector<HTMLElement>('.alchemy-tabs')!.style.setProperty('--tab-index', String(TABS.findIndex(([id]) => id === tab)));
    root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(button => {
      const active = button.dataset.tab === tab;
      button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1;
    });
    main.setAttribute('aria-labelledby', `alchemy-tab-${tab}`);
    main.setAttribute('aria-busy', String(locked()));
    const notices = root.querySelector<HTMLElement>('[data-notices]')!;
    notices.innerHTML = `${error ? `<div class="notice error" role="alert">${e(error)}</div>` : ''}${notice ? `<div class="notice success">${e(notice)}</div>` : ''}${locked() ? `<div class="notice busy-line"><span>${e(busyText || '炼金操作正在进行，结果会保存在卷宗')}</span><button type="button" class="quiet-button" data-action="cancel">停止请求</button></div>` : ''}`;
    if (!api()) main.innerHTML = '<div class="empty"><strong>因果炼金尚未就绪</strong><p>当前脚本尚未提供炼金接口，请确认已加载支持因果炼金的版本后刷新</p></div>';
    else if (!snapshot) main.innerHTML = '<div class="empty"><p>正在读取当前聊天的炼金材料与历史状态</p><button type="button" class="primary-button" data-action="refresh">重新读取</button></div>';
    else if (tab === 'museum') main.innerHTML = renderMuseum();
    else main.innerHTML = renderTable();
    if (options.embedded && tab === 'museum') attachMoreActions(main, '.sx-exhibit');
    updateExhibitReader();
    crucible?.update(handCardIds.length);
    restore();
    wireCardDrag();
  }
  function renderSourceBrowser(): string {
    const isChat = collectionKind === 'chat';
    const existingHashes = new Set((snapshot?.collections ?? []).filter(item => item.source.kind === collectionKind).map(item => item.source.hash));
    return `<details class="source-browser" ${sourceBrowserOpen ? 'open' : ''}><summary>收藏新的${isChat ? '聊天楼层' : '传记'}</summary><div class="source-tools"><span class="quiet">${isChat ? '当前浏览：聊天楼层' : '当前浏览：传记书库'}</span><button type="button" class="quiet-button" data-action="reload-sources" ${sourceLoading ? 'disabled' : ''}>刷新列表</button></div><div class="source-list">${sources.map(source => {
      const saved = existingHashes.has(source.hash);
      return `<label class="source-option"><input type="radio" name="alchemy-source" data-source-id="${e(source.id)}" ${selectedSource === source.id ? 'checked' : ''} ${locked() ? 'disabled' : ''}><span><span class="ax-source-option-head"><strong>${e(source.title)}</strong>${saved ? '<span class="ax-material-badge is-done">已收藏</span>' : ''}</span><p class="source-preview">${e(source.preview)}</p></span></label>`;
    }).join('') || `<p class="quiet">${sourceLoading ? '正在读取材料…' : (isChat ? '暂无可收藏的聊天楼层，可先进行对话或点击楼层旁的小蛇图标' : '暂无已归档的传记，请先在传记书库生成传记')}</p>`}</div><div class="action-row" style="margin-top:10px"><button type="button" class="primary-button" data-action="collect" ${!selectedSource || locked() || sourceLoading ? 'disabled' : ''}>收藏原文</button>${hasMoreSources && sources.length ? `<button type="button" class="quiet-button" data-action="more-sources" ${sourceLoading ? 'disabled' : ''}>${sourceLoading ? '正在读取…' : '加载更早的材料'}</button>` : ''}</div></details>`;
  }
  function renderMaterialPicker(): string {
    const chatList = collectionsByKind('chat');
    const bioList = collectionsByKind('biography');
    const totalCount = chatList.length + bioList.length;
    const activeList = collectionKind === 'chat' ? chatList : bioList;
    const collection = selectedCollection();
    const currentCount = collection ? collectionCardCount(collection) : 0;
    const summaryText = collection
      ? `${collectionLabel(collection)} · ${currentCount ? `已拆 ${currentCount} 卡` : '待拆卡'}`
      : (totalCount ? '点击展开选择材料' : '暂无已收藏材料');
    const rows = activeList.map(item => {
      const selected = item.key === selectedCollectionKey;
      const count = collectionCardCount(item);
      return `<button type="button" class="ax-material-row" data-collection="${e(item.key)}" aria-pressed="${selected}" ${locked() ? 'disabled' : ''}>
        <span class="ax-material-row-head"><strong>${e(collectionLabel(item))}</strong><span class="ax-material-badge${count ? ' is-done' : ''}">${count ? `已拆 ${count} 卡` : '待拆卡'}</span></span>
        <small class="ax-material-preview">${e(collectionPreview(item.sourceText))}</small>
        ${item.sourceChanged ? '<span class="ax-material-stale">原件已变动 · 沿用收藏原文</span>' : ''}
      </button>`;
    }).join('');
    return `<div class="parameter-heading">MATERIAL · 选材拆卡</div>
    <div class="rail-body ax-material-rail${materialPickerOpen ? ' is-open' : ''}">
      <div class="composer-card ax-material-card${materialPickerOpen ? ' is-open' : ''}" data-material-panel>
        <button type="button" class="ax-material-toggle" data-material-toggle aria-expanded="${materialPickerOpen}" aria-controls="ax-material-body">
          <span class="ax-material-toggle-top">
            <span class="ax-material-title"><span class="heading-index">01</span><h2>选择拆卡材料</h2></span>
            <span class="ax-material-toggle-chip"><span data-material-toggle-label>${materialPickerOpen ? '收起' : '展开'}</span><svg class="ax-material-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          </span>
          <span class="ax-material-toggle-sub">
            <span class="ax-material-current">${e(summaryText)}</span>
            <span class="ax-material-totals">楼层 ${chatList.length} · 传记 ${bioList.length}</span>
          </span>
        </button>
        <div class="ax-material-collapse" id="ax-material-body" aria-hidden="${!materialPickerOpen}">
          <div class="ax-material-body">
            <div class="ax-material-body-content">
              <div class="geo-modes ax-material-tabs" role="group" aria-label="拆卡材料分类">
                <button type="button" data-collection-kind="chat" aria-pressed="${collectionKind === 'chat'}">聊天楼层<span class="ax-tab-count">${chatList.length}</span></button>
                <button type="button" data-collection-kind="biography" aria-pressed="${collectionKind === 'biography'}">传记<span class="ax-tab-count">${bioList.length}</span></button>
              </div>
              <div class="ax-material-list" data-material-list data-kind="${collectionKind}">${rows || `<p class="quiet ax-material-empty">${collectionKind === 'chat' ? '尚未收藏聊天楼层，可点楼层旁的小蛇图标，或在下方列表添加。' : '尚未收藏传记，可在传记书库收藏，或在下方列表选取。'}</p>`}</div>
              <div class="ax-side-actions">
                <button type="button" class="primary primary-button generate-button ax-split-button${currentCount ? '' : ' is-solid'}" data-action="split-cards" ${!collection || locked() ? 'disabled' : ''}>${currentCount ? '重新拆解因果卡' : '拆解因果卡'}</button>
                <p class="help ax-split-meta">${collection ? `${e(collectionLabel(collection))} · 上限 ${ALCHEMY_CARDS_PER_SOURCE} 张${currentCount ? ' · 重拆将替换原卡' : ''}` : `选择一项${collectionKind === 'chat' ? '楼层' : '传记'}即可拆卡（上限 ${ALCHEMY_CARDS_PER_SOURCE} 张）`}</p>
              </div>
              ${renderSourceBrowser()}
            </div>
          </div>
        </div>
      </div>
    </div>`;
  }
  function renderHand(): string {
    const hand = handCardIds.map(id => snapshot?.cards.find(item => item.id === id)).filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (!hand.length) return '<span class="quiet">在因果卡库点「投入」，或拖入卡牌</span>';
    return hand.map(item => `<div class="hand-card"><button type="button" class="hand-thumb" data-card-open="${e(item.id)}" data-category="${e(item.category)}" aria-label="查看${e(item.name)}">${cardImprint('hand')}<span class="hand-tag">${e(item.category)}</span><strong>${e(item.name)}</strong></button><button type="button" class="hand-remove" data-hand-remove="${e(item.id)}" aria-label="移出${e(item.name)}">移出</button></div>`).join('');
  }
  async function refreshShixiangQuote(): Promise<void> {
    const backend = api();
    const ids = [...handCardIds];
    const version = ++shixiangQuoteVersion;
    if (!backend || ids.length < 2) { shixiangQuotePreview = null; shixiangQuoteError = ''; render(); return; }
    try {
      const quote = await backend.quoteShixiang(ids);
      if (disposed || version !== shixiangQuoteVersion) return;
      shixiangQuotePreview = quote; shixiangQuoteError = '';
    } catch (cause) {
      if (disposed || version !== shixiangQuoteVersion) return;
      shixiangQuotePreview = null; shixiangQuoteError = errorText(cause);
    }
    render();
  }
  function renderForgePanel(): string {
    const quote = shixiangQuotePreview;
    const formRows = quote ? Object.entries(quote.quote.formDistribution).sort((left, right) => right[1] - left[1]) : [];
    const qualityRows = quote ? (Object.entries(quote.quote.qualityDistribution) as Array<[string, number]>).filter(([, weight]) => weight > 0) : [];
    const resonances = quote?.quote.resonances ?? [];
    return `<div class="composer-card ax-forge-panel">
      <div class="generation-card-heading"><h2><span class="heading-index">03</span>本炉事相与报价</h2><span class="composer-count">免费 · ${handCardIds.length} / 8</span></div>
      ${quote ? `<div class="ax-forge-summary">
        <span class="ax-forge-tier-note">${quote.lifeTier ? `第 ${quote.lifeTier} 层 · 品质轻微倾向` : '品质采用均分倾向'}</span>
        ${resonances.length ? `<div class="ax-forge-resonances">${resonances.map(item => `<span class="ax-resonance-pill" title="${e(item.detail)}"><b>${e(item.label)}</b>${item.forms.map(form => e(form)).join(' / ')}</span>`).join('')}</div>` : ''}
        <ul class="ax-forge-bars" role="list" aria-label="事相形态概率">${formRows.map(([form, weight]) => {
          const percent = weight * 100;
          return `<li class="ax-prob-row"><span>${e(form)}</span><span class="ax-prob-track" aria-hidden="true"><span class="ax-prob-fill" style="width:${percent}%"></span></span><span class="ax-prob-pct">${percent.toFixed(1)}%</span></li>`;
        }).join('')}</ul>
        <details class="ax-forge-details"><summary>查看品质概率</summary>
          <div class="ax-forge-all">${qualityRows.map(([quality, weight]) => `<span class="ax-forge-pill" data-quality="${e(quality)}">${e(SHIXIANG_QUALITY_LABELS[quality as keyof typeof SHIXIANG_QUALITY_LABELS] ?? quality)} ${(weight * 100).toFixed(2)}%</span>`).join('')}</div>
        </details>
      </div>` : shixiangQuoteError ? `<p class="ax-forge-error">${e(shixiangQuoteError)}</p>` : '<p class="help">投入至少两张卡后显示形态与品质概率。</p>'}
      <button type="button" class="primary primary-button generate-button" data-action="forge-shixiang" ${handCardIds.length < 2 || busy || !quote ? 'disabled' : ''}>炼成事相（免费）</button>
      <p class="help">形态、品质与证据在生成前冻结；本功能不扣 FP，不写钱包。</p>
    </div>`;
  }
  function renderTable(): string {
    return `<div class="generation-view-tabs" role="group" aria-label="视图切换"><button type="button" data-table-pane="crucible" aria-pressed="${tablePane === 'crucible'}">拆卡与炉台（${handCardIds.length}）</button><button type="button" data-table-pane="shelf" aria-pressed="${tablePane === 'shelf'}">因果卡库（${snapshot?.cards.length ?? 0}）</button></div>
    <section class="generator-layout platform-v2" data-pane="${tablePane}">
      <div class="section form-section crucible-side">
        ${renderMaterialPicker()}
        <div class="parameter-heading">CRUCIBLE · 归一坩埚</div>
        <div class="rail-body">
          <div class="composer-card">
            <div class="generation-card-heading"><h2><span class="heading-index">02</span>投入因果卡</h2><span class="composer-count">手牌 ${handCardIds.length} / 8</span></div>
            <div class="crucible-stage" data-hand-drop>${crucible ? '<div data-vessel-slot></div>' : '<img class="cauldron-art" src="' + cauldronArt + '" alt="影蛇神的归一坩埚">'}<div class="card-hand" data-card-hand data-hand-zone>${renderHand()}</div></div>
          </div>
          ${renderForgePanel()}
        </div>
      </div>
      <aside class="shelf-side timeline-panel">${renderCardShelf()}</aside>
    </section>`;
  }
  function syncHand(): void {
    const zone = root.querySelector<HTMLElement>('[data-hand-zone]');
    if (zone) zone.innerHTML = renderHand();
    crucible?.update(handCardIds.length);
    shixiangOperationId = '';
    void refreshShixiangQuote();
    root.querySelectorAll<HTMLButtonElement>('[data-hand-add]').forEach(button => {
      const inHand = handCardIds.includes(button.dataset.handAdd ?? '');
      button.textContent = inHand ? '移出' : '投入';
      button.disabled = !inHand && handCardIds.length >= SHIXIANG_MAX_HAND_DEFAULT;
      button.title = button.disabled ? '本炉最多 8 张，请先移出' : '';
      button.setAttribute('aria-pressed', String(inHand));
    });
  }
  function personAnchor(item: ShixiangExhibit) {
    const dossier = item.document.dossier;
    const anchorId = String(dossier.anchorId ?? '').trim();
    return (anchorId ? item.document.annals.find(node => node.id === anchorId) : undefined)
      ?? [...item.document.annals].reverse().find(node => node.stage === 'death' || node.stage === 'last-record')
      ?? item.document.annals[item.document.annals.length - 1];
  }
  function personTerminalNode(item: ShixiangExhibit) {
    return [...item.document.annals].reverse().find(node => node.stage === 'death' || node.stage === 'last-record')
      ?? personAnchor(item);
  }
  function personLifespan(item: ShixiangExhibit): string {
    const birth = item.document.annals.find(node => node.stage === 'birth');
    const death = item.document.annals.find(node => node.stage === 'death');
    const last = [...item.document.annals].reverse().find(node => node.stage === 'last-record');
    if (birth && death) {
      const start = annalTime(birth);
      const end = annalTime(death);
      return `${start} 至 ${birth.era && birth.era === death.era && end.startsWith(birth.era) ? end.slice(birth.era.length).trim() : end}`;
    }
    if (birth && last) {
      const start = annalTime(birth);
      const latest = annalTime(last);
      return `${start} 至今（在世 · 最近确证 ${latest}）`;
    }
    return '';
  }
  function personSettlement(item: ShixiangExhibit): { label: string; value: string } {
    const node = personTerminalNode(item);
    const label = node?.stage === 'death' ? '终焉' : node?.stage === 'last-record' ? '现踪' : '足迹';
    const place = node?.place || item.document.hook.place || '';
    const time = node ? annalTime(node) : '';
    const value = node?.stage === 'death' || node?.stage === 'last-record'
      ? (place || time || '行踪待考')
      : ([time, place].filter(Boolean).join(' · ') || '时地待补');
    return { label, value };
  }
  function annalTime(node: ShixiangExhibit['document']['annals'][number]): string {
    const start = node.start && node.era && !node.start.startsWith(node.era) ? `${node.era} ${node.start}` : node.start;
    return [start || node.period || node.era, node.end].filter(Boolean).join(' 至 ') || '年月待考';
  }
  const SHIXIANG_FORM_GLYPHS: Record<ShixiangForm, string> = {
    人物: `<path class="sx-glyph-wash" d="M33 87c2-11 9-17 23-21v-8c-6-1-10-5-10-11V39c0-10 8-18 18-18 9 0 16 6 17 14l5 12-7 2v7l-10 3v7c11 4 18 10 20 21Z"/>
      <path d="M48 41c11 0 19-5 22-12M55 66l8 8 6-8M43 92h34"/><path class="sx-glyph-etch" d="M31 77c-9-6-13-16-13-27m8 14-7 2m12 5-7 5m65 1c8-6 12-16 12-27m-8 14 7 2m-12 5 7 5"/>`,
    物品: `<path class="sx-glyph-wash" d="M24 53h72v33a5 5 0 0 1-5 5H29a5 5 0 0 1-5-5Z"/>
      <path d="M23 53V43c0-10 8-18 18-18h38c10 0 18 8 18 18v10M60 46l9 7-9 11-9-11ZM37 56v32m46-32v32"/><path class="sx-glyph-etch" d="M29 43h62M30 78h60M51 70h18"/>`,
    民俗: `<path d="M22 31c25 18 51 18 76 0M22 70c23 14 50 15 76 0"/>
      <path class="sx-glyph-wash" d="M34 38l20 6-14 13ZM54 44h17L61 61Zm17 0 20-6-7 19ZM30 74l16 5-11 13Zm24 8h14l-7 14Zm24-1 16-6-5 17Z"/>
      <path class="sx-glyph-etch" d="M19 49v12m-6-6h12m76 0v12m-6-6h12"/>`,
    仪式: `<circle class="sx-glyph-wash" cx="60" cy="60" r="27"/><ellipse cx="60" cy="60" rx="38" ry="15" transform="rotate(-35 60 60)"/>
      <path d="M60 36c4 13 9 19 21 24-12 5-17 11-21 24-4-13-9-19-21-24 12-5 17-11 21-24Z"/><circle cx="60" cy="60" r="5"/>
      <path class="sx-glyph-etch" d="M60 20v10m0 60v10M20 60h10m60 0h10m-8-32-7 7M35 85l-7 7"/>`,
    信仰: `<path class="sx-glyph-wash" d="M26 54c12-3 25 0 34 7 9-7 22-10 34-7v31c-12-2-23 0-34 7-11-7-22-9-34-7Z"/>
      <path d="M60 61v31M37 47V37c0-8 10-17 23-23 13 6 23 15 23 23v10M60 26l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"/><path class="sx-glyph-etch" d="M34 64c6-1 11 1 17 4m-17 4c6-1 11 1 17 4m35-12c-6-1-11 1-17 4m17 4c-6-1-11 1-17 4"/>`,
    组织: `<path d="M37 28v63m23-72v78m23-69v63M28 91h64m-43 6h22"/>
      <path class="sx-glyph-wash" d="M25 32h12l-5 27-7-5Zm19-9h32v39L60 72 44 62Zm39 9h12v22l-7 5Z"/><path d="M60 33l8 9-8 9-8-9Z"/>
      <path class="sx-glyph-etch" d="M49 57h22M51 29h18"/>`,
    生物: `<path class="sx-glyph-wash" d="M60 55C48 34 29 29 19 33c-2 25 9 34 23 35-8 6-9 15-5 21 12 0 20-6 23-19 3 13 11 19 23 19 4-6 3-15-5-21 14-1 25-10 23-35-10-4-29 1-41 22Z"/>
      <path d="M60 52v28m0-29c-2-10-7-14-12-17m12 17c2-10 7-14 12-17"/><path class="sx-glyph-etch" d="M28 43c12 4 19 10 26 19m-24-8 12 4m50-15c-12 4-19 10-26 19m24-8-12 4M45 80l9-10m21 10-9-10"/>`,
    地点: `<path class="sx-glyph-wash" d="M23 88V53h14v-8l23-21 23 21v8h14v35H75V70c0-8-6-15-15-19-9 4-15 11-15 19v18Z"/>
      <path d="M20 89h26m28 0h26M51 100l9-14 9 14M31 61v13m58-13v13"/><path class="sx-glyph-etch" d="M17 45l10-10 8 7m51 0 8-7 9 10M60 34v8m-4-4h8M27 81h11m44 0h11"/>`,
  };
  const ITEM_SUBTYPE_GLYPHS: ReadonlyArray<readonly [RegExp, string]> = [
    [/地[图圖]|海[图圖]|星[图圖]|航[图圖]|[图圖]纸|制[图圖]|测绘/u, `<path class="sx-glyph-wash" d="m23 37 24-9 26 10 24-9v55l-24 9-26-10-24 9Z"/>
      <path d="M47 28v55m26-45v55m-43-36 9-8 11 19 10-7 10 12 11-15"/><path class="sx-glyph-etch" d="M84 43v9m-4-5h8m-55 27h4m4 0h4m6 3h4"/>`],
    [/提灯|油灯|烛台|灯具|灯盏|矿灯|引火/u, `<path d="M49 36v-6a11 11 0 0 1 22 0v6m-29 0h36l8 12H34Zm-7 48h50l4 8H31Z"/>
      <path class="sx-glyph-wash" d="M40 48h40l-4 36H44Z"/><path d="M60 57c11 10 10 18 0 18-9 0-10-8 0-18Z"/><path class="sx-glyph-etch" d="M25 54h7m-10 13h9m58-13h7m-7 13h9"/>`],
    [/剑|刀|刃|矛|枪|戟|斧|匕首|武器|兵刃/u, `<path class="sx-glyph-wash" d="m51 57 31-34 15-2-3 15-32 33Z"/><path d="m37 49 34 34m-18-17L32 87m5 6-12-12m35-19 27-30"/>
      <path class="sx-glyph-etch" d="m23 56 5-5m-5-10 9-9m54 51 6-6m-6 17 13-13"/>`],
    [/弩|弓/u, `<path class="sx-glyph-wash" d="M35 22c41 3 60 22 63 63l-10-11c-5-31-16-42-42-43Z"/>
      <path d="m35 22-9 72 72-9M41 76l33-33m-12 0h12v12"/><path class="sx-glyph-etch" d="m48 80-8 2 2-8m24-37 8 5"/>`],
    [/甲|盾|铠|盔|护具|防具/u, `<path class="sx-glyph-wash" d="M60 22c9 7 20 10 33 11v24c0 18-11 31-33 43-22-12-33-25-33-43V33c13-1 24-4 33-11Z"/>
      <path d="M60 38v41m-13-20h26"/><path class="sx-glyph-etch" d="M35 41c9-1 17-4 25-9 8 5 16 8 25 9v16c0 14-9 25-25 34-16-9-25-20-25-34Z"/>`],
    [/药|药剂|毒|膏|酒|茶|汤|瓶|炼金|消耗/u, `<path d="M46 25h28v9H46Zm5 9v17L32 80a8 8 0 0 0 7 12h42a8 8 0 0 0 7-12L69 51V34"/>
      <path class="sx-glyph-wash" d="M38 72c14-11 23 6 44-1l6 9a8 8 0 0 1-7 12H39a8 8 0 0 1-7-12Z"/>
      <g class="sx-glyph-etch"><circle cx="58" cy="79" r="3"/><circle cx="70" cy="66" r="3"/><path d="M34 53v12m-6-6h12m45-22v10m-5-5h10"/></g>`],
    [/书|典|籍|卷|契|约|信|账|簿|纸|手稿|文书|配方/u, `<path class="sx-glyph-wash" d="M30 32h52a7 7 0 0 1 7 7v48H39a9 9 0 0 1-9-9Z"/>
      <path d="M31 79c0-5 4-9 9-9h49m0 17v6H39a9 9 0 0 1-9-9m25-14v19l7-4 7 4V70M48 46h25M48 54h19"/><path class="sx-glyph-etch" d="M39 35v32m35 13h9"/>`],
    [/琴|笛|鼓|箫|瑟|号角|乐器/u, `<path class="sx-glyph-wash" d="M32 78c1-17 8-30 19-38l30-17c13-5 15 9 7 13C71 44 65 63 64 78Z"/>
      <path d="M29 78h42l-7 12H36ZM49 45v33m9-38v38m10-44v22m9-26v15"/><path class="sx-glyph-etch" d="M23 58c1-6 5-11 9-15m44 29 9-11m-5 18 12-6"/>`],
    [/魔导|星盘|天文|钟表|罗盘|法杖|法器|机关|仪器|载具/u, `<circle class="sx-glyph-wash" cx="60" cy="60" r="32"/><ellipse cx="60" cy="60" rx="40" ry="16" transform="rotate(-43 60 60)"/>
      <path d="m60 43 10 17-10 17-10-17Zm0-27v12m0 64v12"/><path class="sx-glyph-etch" d="M37 40a29 29 0 0 1 43-4m3 44a29 29 0 0 1-43 4"/>`],
    [/币|印|徽|牌|钥|锁|戒|链|饰/u, `<path d="M51 34c0-14 18-14 18 0"/>
      <path class="sx-glyph-wash" d="m60 34 23 17-6 26-17 15-17-15-6-26Z"/><path d="m60 44 12 11-3 18-9 8-9-8-3-18Z"/><path class="sx-glyph-etch" d="M22 58h11m-5-6v12m59 2h11m-5-6v12"/>`],
  ];
  function shixiangExhibitGlyph(item: ShixiangExhibit, extraClass = ''): string {
    const { form } = item.control;
    let inner = SHIXIANG_FORM_GLYPHS[form] ?? '<path class="sx-glyph-wash" d="M60 28 88 60 60 92 32 60Z"/>';
    if (form === '物品') {
      const specs = item.document.dossier.specs as ShixiangItemSpecs | undefined;
      const hint = [item.document.dossier.formFactor, specs?.category, ...item.document.subtypes]
        .filter((value): value is string => typeof value === 'string' && value.trim() !== '');
      const subtype = hint.map(text => ITEM_SUBTYPE_GLYPHS.find(([pattern]) => pattern.test(text))).find(Boolean);
      inner = subtype?.[1] ?? inner;
    }
    return `<svg class="sx-exhibit-glyph${extraClass ? ` ${extraClass}` : ''}" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
        <path class="sx-glyph-frame" d="M15 39a50 50 0 0 1 90 0m0 42a50 50 0 0 1-90 0M10 56v8m100-8v8"/>
        ${inner}
      </g></svg>`;
  }
  function normalizeDisplayQuality(raw: unknown): ShixiangDisplayQuality | '' {
    const token = String(raw ?? '').trim().toLowerCase();
    if (token === 'uncommon') return 'fine';
    if (token === 'legendary') return 'legend';
    if (token === 'mythic') return 'myth';
    return token && token in SHIXIANG_QUALITY_LABELS ? token as ShixiangDisplayQuality : '';
  }
  function formatPersonEffectLine(line: string): string {
    const match = line.match(/^([^:：]{1,28})\s*[:：]\s*(.+)$/u);
    if (!match) return e(line);
    return `<b>${e(match[1]!.trim())}</b>：${e(match[2]!.trim())}`;
  }
  function renderPersonEntries(label: string, entries: unknown, kind: 'ability' | 'gear' = 'ability'): string {
    if (!Array.isArray(entries) || !entries.length) return '';
    const cards = (entries as Array<string | ShixiangPersonGearEntry>).map(entry => {
      if (typeof entry === 'string') {
        const ql = entry.match(/(?:品质\s*[:：]\s*|[（(]\s*)(普通|优良|稀有|史诗|传说|神话|唯一)(?=\s*[｜|，,）)])/u)?.[1];
        const quality = Object.entries(SHIXIANG_QUALITY_LABELS).find(([, text]) => text === ql)?.[0] ?? 'common';
        return `<li class="sx-person-entry sx-person-entry--${kind}" data-quality="${e(quality)}"><p>${e(entry)}</p></li>`;
      }
      const qKey = normalizeDisplayQuality(entry.quality) || 'common';
      const quality = SHIXIANG_QUALITY_LABELS[qKey];
      const badges = [
        quality ? `<small class="sx-entry-quality">${e(quality)}</small>` : '',
        entry.kind ? `<small class="sx-entry-kind">${e(entry.kind)}</small>` : '',
        entry.cost ? `<small class="sx-entry-cost">消耗 ${e(entry.cost)}</small>` : '',
      ].filter(Boolean).join('');
      const tagsHtml = Array.isArray(entry.tags) && entry.tags.length
        ? `<div class="sx-entry-tags">${entry.tags.map(tag => `<span>${e(tag)}</span>`).join('')}</div>`
        : '';
      const effectLines = Array.isArray(entry.effects) && entry.effects.length
        ? entry.effects
        : entry.effect.split(/\r?\n/u).map(s => s.trim()).filter(Boolean);
      const effectsHtml = effectLines.length > 1 || (Array.isArray(entry.effects) && entry.effects.length)
        ? `<ul class="sx-entry-effects">${effectLines.map(line => `<li>${formatPersonEffectLine(line)}</li>`).join('')}</ul>`
        : `<p class="sx-entry-effect">${formatPersonEffectLine(entry.effect)}</p>`;
      const loreHtml = entry.lore ? `<p class="sx-entry-lore">${e(entry.lore)}</p>` : '';
      return `<li class="sx-person-entry sx-person-entry--${kind}" data-quality="${e(qKey)}"><h3><span>${e(entry.name)}</span>${badges}</h3>${tagsHtml}${entry.detail ? `<p class="sx-person-entry-detail">${e(entry.detail)}</p>` : ''}${effectsHtml}${loreHtml}</li>`;
    }).join('');
    return `<section class="sx-person-module"><h2>${label}</h2><ul class="sx-person-entries">${cards}</ul></section>`;
  }
  function renderPersonDetails(item: ShixiangExhibit): string {
    return renderPersonDetailsHtml(item, personSettlement(item).value);
  }
  function personEntriesCharacterInfo(sectionLabel: string, entries: unknown): string[] {
    if (!Array.isArray(entries) || !entries.length) return [];
    const lines = [`${sectionLabel}:`];
    for (const entry of entries as Array<string | ShixiangPersonGearEntry>) {
      if (typeof entry === 'string') {
        lines.push(`  - 名称: ${JSON.stringify(entry)}`);
        continue;
      }
      const qKey = normalizeDisplayQuality(entry.quality) || 'common';
      lines.push(`  ${JSON.stringify(entry.name)}:`, `    品质: ${JSON.stringify(SHIXIANG_QUALITY_LABELS[qKey])}`);
      const kindText = entry.kind || entry.detail;
      if (kindText) lines.push(`    类型: ${JSON.stringify(kindText)}`);
      if (entry.cost) lines.push(`    消耗: ${JSON.stringify(entry.cost)}`);
      if (Array.isArray(entry.tags) && entry.tags.length) {
        lines.push(`    标签: [${entry.tags.map(tag => JSON.stringify(tag)).join(', ')}]`);
      }
      const effectLines = Array.isArray(entry.effects) && entry.effects.length
        ? entry.effects
        : entry.effect.split(/\r?\n/u).filter(Boolean);
      lines.push('    效果: |', ...effectLines.map(line => `      ${line}`));
      const loreText = [entry.lore, entry.kind && entry.detail ? entry.detail : ''].filter(Boolean).join('\n');
      if (loreText) {
        lines.push('    描述: |', ...loreText.split(/\r?\n/u).map(line => `      ${line}`));
      }
    }
    return lines;
  }
  function ascensionCharacterInfo(entries: ShixiangPersonAscension[]): string[] {
    if (!entries.length) return [];
    const block = (indent: string, label: string, value: string) => [
      `${indent}${label}: |`, ...value.split(/\r?\n/u).map(line => `${indent}  ${line}`),
    ];
    const result = ['登神长阶:'];
    for (const kind of ['element', 'authority', 'law', 'divinity', 'domain'] as const) {
      const selected = entries.filter(entry => entry.kind === kind);
      if (!selected.length) continue;
      if (kind !== 'divinity') result.push(`  ${SHIXIANG_ASCENSION_LABELS[kind]}:`);
      for (const entry of selected) {
        if (entry.kind === 'divinity') {
          result.push(...block('  ', '神位', [entry.name, entry.effect, entry.limit].join('\n')));
        } else if (entry.kind === 'domain') {
          result.push(`    名称: ${JSON.stringify(entry.name)}`, ...block('    ', '描述', [entry.description, entry.limit].join('\n')));
        } else {
          result.push(`    - 名称: ${JSON.stringify(entry.name)}`);
          if (entry.kind === 'law') {
            if (entry.passiveName && entry.passiveEffect) result.push(...block('      ', JSON.stringify(`被动·${entry.passiveName}`), entry.passiveEffect));
            if (entry.activeName && entry.activeEffect) result.push(...block('      ', JSON.stringify(`主动·${entry.activeName}`), entry.activeEffect));
            result.push(...block('      ', '描述', [entry.description, 'effect' in entry ? entry.effect : '', entry.limit].filter(Boolean).join('\n')));
          } else {
            result.push(...block('      ', '效果', [entry.effect, entry.limit].join('\n')));
          }
        }
      }
    }
    return result;
  }
  function renderPersonSnapshotStrip(item: ShixiangExhibit): string {
    const dossier = item.document.dossier;
    const profile = (dossier.profile ?? {}) as ShixiangPersonProfile;
    const numbers = profile.level && profile.stats ? shixiangPersonNumbers(profile.stats, profile.level) : undefined;
    const resourceValues = numbers?.resources;
    const resources = resourceValues ? ([['HP', '生命'], ['MP', '魔力'], ['SP', '耐力']] as const).map(([key, label]) => ({ key, label, value: resourceValues[key] })) : [];
    const birthNode = item.document.annals.find(node => node.stage === 'birth');
    const deathNode = item.document.annals.find(node => node.stage === 'death');
    const lastNode = [...item.document.annals].reverse().find(node => node.stage === 'last-record');
    const terminalNode = deathNode ?? lastNode;
    const anchor = personAnchor(item);
    const midLifeExplicitAnchor = Boolean(dossier.anchorId && terminalNode && anchor && anchor.id !== terminalNode.id);
    const ageLabel = deathNode && !midLifeExplicitAnchor ? '享年' : lastNode && !midLifeExplicitAnchor ? '现龄' : '实龄';
    let ageValue = profile.ageAtAnchor != null && String(profile.ageAtAnchor).trim() !== '' ? String(profile.ageAtAnchor).trim() : '';
    if (!ageValue && birthNode && terminalNode && !midLifeExplicitAnchor) {
      const born = parseWorldTime(birthNode.start || birthNode.era);
      const end = parseWorldTime(terminalNode.start || terminalNode.era);
      if (born.era && born.era === end.era && born.year != null && end.year != null && end.year >= born.year) {
        ageValue = `${end.year - born.year}岁`;
      }
    }
    const genderText = String(profile.gender ?? '').trim();
    const compactGender = Boolean(genderText) && [...genderText].length <= 10;
    const genderPill = compactGender ? renderPersonGenderPill(genderText) : '';
    const factItems: LedgerFactItem[] = ([
      ['种族', profile.species],
      ...(compactGender ? [] : [['性别', genderText] as [string, unknown]]),
      ['职业', profile.occupation], [ageLabel, ageValue], ['身高', profile.stature],
    ] as Array<[string, unknown]>)
      .filter(([, value]) => value != null && String(value).trim() !== '')
      .map(([label, value]) => ({ label, value: String(value) }));
    const profileFields = renderLedgerFacts(factItems);
    if (!profileFields && !genderPill && !numbers) return '';
    return `<section class="sx-person-snapshot sx-person-snapshot--header" aria-label="人物档案">
      <div class="sx-snapshot-head"><h2>人物档案</h2>${genderPill}</div>
      ${profileFields}
      ${numbers ? `<div class="sx-person-stats-row">${renderPersonRadarSvg(numbers.attributes)}<dl class="sx-person-attributes" aria-label="五维属性">${numbers.attributes.map(({ label, total }) => `<div><dt>${label}</dt><dd>${total}</dd></div>`).join('')}</dl></div>` : ''}
      ${resources.length ? `<dl class="sx-person-resources" aria-label="资源上限">${resources.map(({ key, label, value }) => `<div data-res="${key}"><dt>${label} <abbr title="${label}上限">${key}</abbr></dt><dd>${e(value.toLocaleString('zh-CN', { maximumFractionDigits: 3 }))}</dd></div>`).join('')}</dl>` : ''}
    </section>`;
  }
  function renderOriginDetails(item: ShixiangExhibit): string {
    const extras = (item.document.extraSections as { title: string; content: string }[] | undefined) ?? [];
    const legacyNotes = item.control.form === '民俗' ? renderCustomLegacyNotes(item) : '';
    return `<details class="sx-origin sx-person-module"><summary>归档依据</summary>${item.document.fusion.length ? `<h4>卡片作用</h4><ul>${item.document.fusion.map(entry => `<li>${e(entry.cardId)} → ${e(entry.target)}：${e(entry.contribution)}</li>`).join('')}</ul>` : ''}${item.document.worldClaims.length ? `<h4>世界设定依据</h4><ul>${item.document.worldClaims.map(entry => `<li>${e(entry.claim)}（${entry.sourceIds.map(e).join('、')}）</li>`).join('')}</ul>` : ''}${item.document.uncertainties.length ? `<h4>未确定</h4><ul>${item.document.uncertainties.map(entry => `<li>${e(entry)}</li>`).join('')}</ul>` : ''}${extras.length ? `<h4>补充档案</h4>${extras.map(entry => `<details><summary>${e(entry.title)}</summary><p>${e(entry.content)}</p></details>`).join('')}` : ''}${legacyNotes}</details>`;
  }
  function itemTimeSpan(item: ShixiangExhibit): { origin: string; latest: string; duration: string } {
    const originNode = item.document.annals.find(node => node.stage === 'origin') ?? item.document.annals[0];
    const terminalNode = [...item.document.annals].reverse().find(node => node.stage === 'last-record' || node.stage === 'end')
      ?? item.document.annals[item.document.annals.length - 1];
    const formatNode = (node: typeof originNode) => node ? [annalTime(node), node.place].filter(Boolean).join(' · ') : '';
    let duration = '';
    if (originNode && terminalNode && originNode !== terminalNode) {
      const start = parseWorldTime(originNode.start || originNode.era);
      const end = parseWorldTime(terminalNode.start || terminalNode.era);
      const startEra = start.era || originNode.era || '';
      const endEra = end.era || terminalNode.era || '';
      if (startEra && endEra && startEra === endEra && start.year != null && end.year != null && end.year >= start.year) {
        const diff = end.year - start.year;
        duration = diff === 0 ? '同年' : `历约 ${diff} 年`;
      } else if (startEra && endEra && startEra !== endEra) {
        const eras = new Set(item.document.annals.map(node => parseWorldTime(node.start || node.era).era || node.era).filter(Boolean));
        duration = eras.size > 1 ? `跨 ${eras.size} 纪元` : `${startEra} 至 ${endEra}`;
      }
    }
    return { origin: formatNode(originNode), latest: formatNode(terminalNode), duration };
  }
  function itemInfoText(item: ShixiangExhibit): string {
    const dossier = item.document.dossier;
    const explicit = String(dossier.itemInfo ?? '').replace(/^[ \t]*铭文[ \t]*[:：][^\r\n]*(?:\r?\n|$)/gmu, '').trim();
    if (explicit) return explicit;
    const specs = (dossier.specs ?? {}) as ShixiangItemSpecs;
    const tags = Array.isArray(dossier.tags) ? dossier.tags as string[] : [];
    const effects = Array.isArray(dossier.effects)
      ? (dossier.effects as Array<{ name: string; trigger?: string; effect: string; limit?: string }>)
      : [];
    const qLabel = SHIXIANG_QUALITY_LABELS[item.control.quality];
    const lines = [
      `${item.document.title}`,
      `品质: ${qLabel}`,
      `类型: ${specs.category || String(dossier.formFactor ?? '') || item.document.subtypes.join(' / ')}`,
      ...(specs.cost ? [`消耗: ${specs.cost}`] : []),
      ...(tags.length ? [`标签: ${tags.map(tag => `[${tag}]`).join('')}`] : specs.statLine ? [`标签: [${specs.statLine}]`] : []),
      ...(effects.length ? ['效果:', ...effects.map(eff => `  ${eff.name}: ${eff.effect}${eff.limit ? `（限制：${eff.limit}）` : ''}`)] : dossier.use ? [`用途: ${String(dossier.use)}`] : []),
      ...(dossier.lore ? [`描述: ${String(dossier.lore)}`] : []),
      ...(specs.valuation ? [`参考估值: ${specs.valuation}`] : []),
    ];
    return lines.join('\n');
  }
  function renderItemSnapshotStrip(item: ShixiangExhibit): string {
    const dossier = item.document.dossier;
    const specs = (dossier.specs ?? {}) as ShixiangItemSpecs;
    const categoryLabel = specs.category || String(dossier.formFactor ?? '').trim();
    const statCombined = [specs.statLine?.trim(), specs.effectiveRange?.trim()]
      .filter((part): part is string => Boolean(part))
      .filter((part, index, all) => index === 0 || !all[0]!.includes(part))
      .join(' · ');
    const costValue = specs.cost?.trim();
    const meaningfulCost = costValue && !/^(?:无|暂无|无消耗|不适用|none|-|—)$/iu.test(costValue) ? costValue : undefined;
    const rawFacts: Array<[string, string | undefined]> = [
      ['品类形制', categoryLabel],
      ['参考估值', specs.valuation],
      ['核心指标', statCombined || undefined],
      ['使用消耗', meaningfulCost],
    ];
    const factItems: LedgerFactItem[] = rawFacts
      .filter(([, value]) => typeof value === 'string' && value.trim())
      .map(([label, value]) => ({ label, value: String(value).trim() }));
    const facts = renderLedgerFacts(factItems, 'sx-item-facts');
    if (!facts) return '';
    return `<section class="sx-person-snapshot sx-person-snapshot--header sx-item-snapshot--header" aria-label="器物铭牌">
      <div class="sx-snapshot-head"><h2>器物铭牌</h2></div>
      ${facts}
    </section>`;
  }
  function renderItemArchive(item: ShixiangExhibit): string {
    const dossier = item.document.dossier;
    const qKey = normalizeDisplayQuality(item.control.quality) || 'common';
    const qLabel = SHIXIANG_QUALITY_LABELS[qKey];
    const tags = Array.isArray(dossier.tags) ? (dossier.tags as string[]) : [];
    const effects = Array.isArray(dossier.effects)
      ? (dossier.effects as Array<{ name: string; trigger?: string; effect: string; limit?: string }>)
      : [];
    const tagsHtml = tags.length
      ? `<div class="sx-entry-tags">${tags.map(tag => `<span${/徽记/u.test(tag) && !/无徽记|半毁|无统一/u.test(tag) ? ' class="sx-tag--seal"' : ''}>${e(tag)}</span>`).join('')}</div>`
      : '';
    const effectsHtml = effects.length
      ? `<ul class="sx-entry-effects">${effects.map(eff => `<li><b>${e(eff.name)}</b>${eff.trigger ? ` <span class="sx-item-trigger">〔${e(eff.trigger)}〕</span>` : ''}：${e(eff.effect)}${eff.limit ? ` <span class="sx-item-limit">（限：${e(eff.limit)}）</span>` : ''}</li>`).join('')}</ul>`
      : '';
    const lore = String(dossier.lore ?? '').trim();
    const useSummary = String(dossier.use ?? '').trim();
    const showUseFallback = !effectsHtml && useSummary && useSummary !== String(dossier.identity ?? '').trim();
    const featureCard = (tagsHtml || showUseFallback || effectsHtml || lore)
      ? `<section class="sx-person-module"><h2>器物效用与鉴藏</h2><ul class="sx-person-entries sx-item-feature-grid"><li class="sx-person-entry sx-person-entry--gear sx-item-feature-card" data-quality="${e(qKey)}"><h3><span>${e(item.document.title)}</span><small class="sx-entry-quality">${e(qLabel)}</small></h3>${tagsHtml}${showUseFallback ? `<p class="sx-person-entry-detail">用途：${e(useSummary)}</p>` : ''}${effectsHtml}${lore ? `<p class="sx-entry-lore">${e(lore)}</p>` : ''}</li></ul></section>`
      : '';
    const excerpt = itemInfoText(item);
    return `<div class="sx-person-layout"><div class="sx-person-column">
      <section class="sx-person-module sx-person-main"><h2>传世沿革</h2><p class="sx-reader-intro">${e(item.document.intro)}</p><div class="sx-reader-history">${renderHistory(item.document.history)}</div></section>
      ${featureCard}
      ${excerpt ? `<details class="sx-person-module sx-person-details"><summary>世界书器物摘录</summary><pre class="sx-character-info">${e(excerpt)}</pre><button type="button" class="quiet-button sx-copy-character sx-copy-item" data-copy="item-${e(item.id)}">复制器物条目</button></details>` : ''}
      ${renderOriginDetails(item)}
    </div></div>`;
  }
  function renderItemDetails(item: ShixiangExhibit): string {
    return renderItemDetailsHtml(item);
  }
  function renderPersonArchive(item: ShixiangExhibit): string {
    const dossier = item.document.dossier;
    const profile = (dossier.profile ?? {}) as ShixiangPersonProfile;
    const numbers = profile.level && profile.stats ? shixiangPersonNumbers(profile.stats, profile.level) : undefined;
    const resourceValues = numbers?.resources;
    const resources = resourceValues ? ([['HP', '生命'], ['MP', '魔力'], ['SP', '耐力']] as const).map(([key, label]) => ({ key, label, value: resourceValues[key] })) : [];
    const tier = profile.level ? Math.ceil(profile.level / 4) : 0;
    const allowedKinds = shixiangAscensionKinds(tier);
    const abilities = Array.isArray(dossier.ascension)
      ? (dossier.ascension as ShixiangPersonAscension[]).filter(entry => allowedKinds.includes(entry.kind)) : [];
    const ascension = abilities.map(entry => {
      const node = item.document.annals.find(row => row.id === entry.entryId);
      const lawEffects = entry.kind === 'law'
        ? [[entry.passiveName ? `被动 · ${entry.passiveName}` : '', entry.passiveEffect],
          [entry.activeName ? `主动 · ${entry.activeName}` : '', entry.activeEffect]]
          .filter(([, effect]) => effect).map(([label, effect]) => `<p><strong>${e(label)}</strong> ${e(effect)}</p>`).join('')
        : '';
      const description = 'description' in entry ? entry.description : '';
      const effect = 'effect' in entry ? entry.effect : '';
      return `<li class="sx-person-entry"><h3>${e(entry.name)}<small>${e(SHIXIANG_ASCENSION_LABELS[entry.kind])}</small></h3>${lawEffects}${description || effect ? `<p>${e(description || effect)}</p>` : ''}<p class="sx-person-entry-detail">${e(entry.limit)}</p>${node ? `<button type="button" class="quiet-button sx-annal-link" data-person-annal="${e(node.id)}">取得记录 · ${e(node.title)}</button>` : ''}</li>`;
    }).join('');
    const characterInfo = String(dossier.characterInfo ?? '').trim() || (profile.level ? [
      '<char_info>',
      ...[['姓名', item.document.title], ['生命层级', profile.lifeTier], ['等级', profile.level], ['种族', profile.species], ['性别', profile.gender],
        ['身份', dossier.identity], ['职业', profile.occupation], ['性格', dossier.disposition], ['喜爱', profile.likes],
        ['外貌特质', profile.appearance], ['衣物装饰', profile.clothing], ['背景故事', dossier.background ?? item.document.history]]
        .filter(([, value]) => typeof value === 'string' ? value.trim() : typeof value === 'number')
        .map(([key, value]) => typeof value === 'number' ? `${key}: ${value}` : `${key}: |\n${String(value).split(/\r?\n/u).map(line => `  ${line}`).join('\n')}`),
      ...(numbers ? ['属性:', ...numbers.attributes.map(({ label, formula }) => `  ${label}: ${formula}`)] : []),
      ...(resources.length ? ['资源:', ...resources.map(({ key, value }) => `  ${key}: ${value}`)] : []),
      ...personEntriesCharacterInfo('技能', dossier.abilities),
      ...personEntriesCharacterInfo('装备', dossier.gear),
      ...ascensionCharacterInfo(abilities),
      '</char_info>',
    ].join('\n') : '');
    return `<div class="sx-person-layout"><div class="sx-person-column">
      <section class="sx-person-module sx-person-main"><h2>生平</h2><p class="sx-reader-intro">${e(item.document.intro)}</p><div class="sx-reader-history">${renderHistory(item.document.history)}</div></section>
      ${ascension ? `<section class="sx-person-module sx-person-ascension"><h2>登神长阶</h2><ul class="sx-person-entries">${ascension}</ul></section>` : ''}
      ${renderPersonEntries('技能与本领', dossier.abilities, 'ability')}
      ${renderPersonEntries('随身物品与装备', dossier.gear, 'gear')}
      ${characterInfo ? `<details class="sx-person-module sx-person-details"><summary>角色资料摘录</summary><pre class="sx-character-info">${e(characterInfo)}</pre><button type="button" class="quiet-button sx-copy-character" data-copy="character-${e(item.id)}">复制角色资料</button></details>` : ''}
      ${renderOriginDetails(item)}
      </div></div>`;
  }
  function renderHistory(history: string): string {
    return history.split(/\r?\n(?:\s*\r?\n)*/u).map(paragraph => paragraph.trim()).filter(Boolean)
      .map(paragraph => `<p>${e(paragraph)}</p>`).join('');
  }

  function renderCustomArchive(item: ShixiangExhibit): string {
    const { dossier, intro, history } = item.document;
    const practice = dossierText(dossier.practice).trim();
    return `<div class="sx-person-column sx-custom-archive">
      ${practice && practice !== intro.trim() ? `<section class="sx-person-module sx-person-main"><h2>如何实行</h2><div class="sx-reader-history">${renderHistory(practice)}</div></section>` : ''}
      ${renderCustomDimensionsHtml(item)}
      ${renderCustomBenefitHtml(item)}
      <section class="sx-person-module"><h2>沿革</h2><div class="sx-reader-history">${renderHistory(history)}</div></section>
      ${renderOriginDetails(item)}
    </div>`;
  }

  function renderRitualArchive(item: ShixiangExhibit): string {
    return `<div class="sx-person-column sx-ritual-archive">
      ${renderRitualModulesHtml(item)}
      <section class="sx-person-module sx-person-main sx-ritual-history"><h2>仪式沿革</h2><div class="sx-reader-history">${renderHistory(item.document.history)}</div></section>
      ${renderOriginDetails(item)}
    </div>`;
  }

  function renderFaithArchive(item: ShixiangExhibit): string {
    const { history } = item.document;
    return `<div class="sx-person-column sx-faith-archive">
      ${renderFaithOverviewHtml(item)}
      <section class="sx-person-module sx-person-main"><h2>沿革</h2><div class="sx-reader-history">${renderHistory(history)}</div></section>
      ${renderFaithLegacyNotes(item)}
      ${renderOriginDetails(item)}
    </div>`;
  }

  function renderOrganizationArchive(item: ShixiangExhibit): string {
    const { intro, history } = item.document;
    return `<div class="sx-person-column sx-organization-archive">
      <section class="sx-person-module sx-person-main"><h2>组织沿革</h2>${intro.trim() ? `<p class="sx-reader-intro">${e(intro)}</p>` : ''}<div class="sx-reader-history">${renderHistory(history)}</div></section>
      ${renderOrganizationModulesHtml(item)}
      ${renderOriginDetails(item)}
    </div>`;
  }

  function renderNaturalArchive(item: ShixiangExhibit): string {
    const creature = item.control.form === '生物';
    const { history } = item.document;
    const chronicle = `<section class="sx-person-module sx-person-main"><h2>${creature ? '生物沿革' : '地点沿革'}</h2><div class="sx-reader-history">${renderHistory(history)}</div></section>`;
    return `<div class="sx-person-column sx-natural-archive">
      ${creature ? renderCreatureArchiveHtml(item, chronicle) : renderPlaceArchiveHtml(item, chronicle)}
      ${renderOriginDetails(item)}
    </div>`;
  }

  function renderShixiangAnnals(item: ShixiangExhibit): string {
    const person = item.control.form === '人物';
    const natural = item.control.form === '生物' || item.control.form === '地点';
    const placeDossier = item.control.form === '地点' ? item.document.dossier as ShixiangPlaceDossier : undefined;
    const terms = placeDossier?.tenures ?? [];
    const grouped = placeDossier && (terms.length || placeDossier.template === 'domain'
      || placeDossier.template === 'settlement' || placeDossier.polity || placeDossier.territory);
    let previousHeading = '';
    const rows = item.document.annals.map(node => {
      const stage = node.stage === 'development' && person ? '成长' : node.stage ? SHIXIANG_STAGE_LABELS[node.stage] : '';
      const place = e(node.place || '地点待考');
      const peopleHtml = item.control.form === '物品' && Array.isArray(node.people) && node.people.length
        ? `<div class="sx-annal-people">${node.people.map(name => `<span>${e(name)}</span>`).join('')}</div>`
        : '';
      const term = terms.length ? placeAnnalTenure(terms, node) : undefined;
      const era = node.era || parseWorldTime(node.start).era;
      const holder = term ? [term.role, term.holder].filter(Boolean).join(' · ') : '';
      const heading = grouped ? [era, holder].filter(Boolean).join(' ｜ ') : '';
      const divider = heading && heading !== previousHeading ? `<tr class="sx-annal-group" role="row"><th colspan="3" role="cell"><span>${e(era)}</span>${holder ? `<strong>${e(holder)}</strong>` : ''}</th></tr>` : '';
      previousHeading = heading;
      const stageTag = stage ? `<span class="sx-annal-stage">${e(stage)}</span>` : '';
      const when = e(annalTime(node));
      const date = natural ? `<div class="sx-annal-time-line"><span>${when}</span>${stageTag}</div>` : `${stageTag}${when}`;
      return `${divider}<tr tabindex="-1" data-annal-id="${e(node.id)}" role="row"><td class="sx-annal-date" role="cell">${date}<span class="sx-annal-place-mobile">${place}</span></td><td class="sx-annal-location" role="cell">${place}</td><td class="sx-annal-event" role="cell">${node.title !== node.change ? `<strong class="sx-annal-title">${e(node.title)}</strong>` : ''}${e(node.change)}${peopleHtml}</td></tr>`;
    }).join('');
    const selected = shixiangReferences.some(ref => ref.exhibitId === item.id);
    const clue = shixiangExplorationClue(item);
    const clueHtml = renderExplorationClueCard(clue, {
      referenced: selected,
      referenceAttr: { name: 'data-shixiang-reference', value: item.id },
      jumpAnnalId: clue.entryId,
      seed: {
        era: clue.era,
        location: clue.place,
        direction: clue.direction,
        sourceModule: 'shixiang',
      },
      showEnterRuinButton: Boolean(options.onExploreInRuin),
    });
    const tenureHistory = terms.length ? renderPlaceTenuresHtml(item) : '';
    return `<h2>年表</h2>${rows ? `<div class="sx-annals-wrap${natural ? ' sx-natural-annals' : ''}"><table class="sx-annals-table sx-person-annals" role="table"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">时间<span class="sx-annal-place-mobile">与地点</span></th><th scope="col" role="columnheader">地点</th><th scope="col" role="columnheader">事件与变化</th></tr></thead><tbody role="rowgroup">${rows}</tbody></table></div>` : '<p class="quiet">暂无可靠年表，旧档只保留可读资料。</p>'}${tenureHistory}${clueHtml}`;
  }
  function renderShixiangReader(item: ShixiangExhibit): string {
    const form = item.control.form;
    const person = form === '人物';
    const isItem = form === '物品';
    const custom = form === '民俗';
    const ritual = form === '仪式';
    const faith = form === '信仰';
    const organization = form === '组织';
    const natural = form === '生物' || form === '地点';
    const detailsLabel = person ? '人物细节' : isItem ? '器物细节' : '';
    const lifespan = person ? personLifespan(item) : '';
    const settlement = person ? personSettlement(item) : null;
    const itemSpan = isItem ? itemTimeSpan(item) : null;
    const itemIdentity = isItem ? String(item.document.dossier.identity ?? item.document.dossier.use ?? '').trim() : '';
    const profile = person ? item.document.dossier.profile as ShixiangPersonProfile | undefined : undefined;
    const personRank = [profile?.lifeTier, profile?.level ? `Lv.${profile.level}` : ''].filter(Boolean).join(' · ');
    const itemSpecs = isItem ? (item.document.dossier.specs as ShixiangItemSpecs | undefined) : undefined;
    const itemRank = isItem && itemSpecs?.currentState && [...itemSpecs.currentState.trim()].length <= 16
      ? itemSpecs.currentState.trim()
      : '';
    const selected = shixiangReferences.some(ref => ref.exhibitId === item.id);
    const lamp = shixiangLamp(item.id);
    const inWorld = lamp !== 'red';
    return `<div class="sx-reader" data-quality="${e(item.control.quality)}" data-form="${e(form)}">
      <header class="sx-reader-head">
        <div class="sx-reader-head-main">
          <div class="sx-reader-title-row">
            <span class="sx-seal" aria-hidden="true">${shixiangExhibitGlyph(item, 'sx-seal-glyph')}</span>
            <div class="sx-reader-heading">
              <span class="sx-exhibit-form">${e(shixiangClassification(item))}</span>
              <h1 id="sx-reader-title">${e(item.document.title)}</h1>
              <span class="sx-exhibit-quality">${e(SHIXIANG_QUALITY_LABELS[item.control.quality])}</span>
              ${personRank ? `<span class="sx-person-rank">${e(personRank)}</span>` : itemRank ? `<span class="sx-person-rank">${e(itemRank)}</span>` : ''}
              ${selected ? '<span class="sx-exhibit-ref">正作墟境参考</span>' : ''}
              ${lamp === 'blue' ? '<span class="sx-exhibit-world">蓝灯常驻</span>' : lamp === 'green' ? '<span class="sx-exhibit-world">主世界·绿灯</span>' : `<span class="sx-exhibit-muted">${shixiangRedLabel(item.id)}</span>`}
            </div>
          </div>
          ${person ? `<div class="sx-reader-meta-strip"><p class="sx-reader-identity">${e(item.document.dossier.identity)}</p><div class="sx-reader-timeplaces">${lifespan ? `<p class="sx-reader-timeplace"><span>生卒</span>${e(lifespan)}</p>` : ''}${settlement ? `<p class="sx-reader-timeplace"><span>${e(settlement.label)}</span>${e(settlement.value)}</p>` : ''}</div></div>` : ''}
          ${isItem ? `<div class="sx-reader-meta-strip">${itemIdentity ? `<p class="sx-reader-identity">${e(itemIdentity)}</p>` : ''}<div class="sx-reader-timeplaces">${itemSpan?.origin ? `<p class="sx-reader-timeplace"><span>起源</span>${e(itemSpan.origin)}</p>` : ''}${itemSpan?.latest ? `<p class="sx-reader-timeplace"><span>下落</span>${e(itemSpan.latest)}</p>` : ''}${itemSpan?.duration ? `<p class="sx-reader-timeplace"><span>历时</span>${e(itemSpan.duration)}</p>` : ''}</div></div>` : ''}
          ${!custom && item.control.quality === 'unique' && item.document.dossier.uniqueReason ? `<p class="sx-person-unique">${e(item.document.dossier.uniqueReason)}</p>` : ''}
          ${person ? renderPersonSnapshotStrip(item) : isItem ? renderItemSnapshotStrip(item) : ritual ? renderRitualSnapshotHtml(item) : ''}
        </div>
        <div class="sx-reader-head-controls">
          <details class="sx-reading-settings"><summary><span>阅读设置</span><svg class="sx-reading-glyph" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M7 3v4m6 1v4m-5 1v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></summary><div class="court-font-controls">
            <label>正文字体<select data-reader-font>${COURT_FONT_OPTIONS.map(([value, label]) => `<option value="${e(value)}" ${value === appearance.proseFont ? 'selected' : ''}>${e(label)}</option>`).join('')}</select></label>
            <label>正文字号<select data-reader-size>${[14, 16, 18, 20].map(size => `<option value="${size}" ${size === courtReadingSize(appearance) ? 'selected' : ''}>${size} px</option>`).join('')}</select></label>
          </div></details>
          <button type="button" class="icon-button sx-close" data-shixiang-close aria-label="关闭藏品并返回展柜">×</button>
        </div>
        ${custom ? renderCustomSnapshotHtml(item) : ''}
        ${organization ? renderOrganizationSnapshotHtml(item) : ''}
        ${faith ? renderFaithSnapshotHtml(item) : ''}
        ${natural ? renderNaturalSnapshotHtml(item) : ''}
        ${custom && item.control.quality === 'unique' && item.document.dossier.uniqueReason ? `<p class="sx-person-unique sx-custom-unique">${e(item.document.dossier.uniqueReason)}</p>` : ''}
      </header>
      ${error ? `<p class="notice error" role="alert">${e(error)}</p>` : notice ? `<p class="notice success" role="status">${e(notice)}</p>` : ''}
      <div class="sx-reader-tabs geo-modes" role="tablist" aria-label="档案与年表">
        <button id="sx-tab-archive" type="button" role="tab" data-shixiang-panel="archive" aria-selected="${shixiangPanel === 'archive'}" tabindex="${shixiangPanel === 'archive' ? 0 : -1}" aria-controls="sx-panel-archive">档案</button>
        <button id="sx-tab-annals" type="button" role="tab" data-shixiang-panel="annals" aria-selected="${shixiangPanel === 'annals'}" tabindex="${shixiangPanel === 'annals' ? 0 : -1}" aria-controls="sx-panel-annals">年表</button>
        ${detailsLabel ? `<button id="sx-tab-details" type="button" role="tab" data-shixiang-panel="details" aria-selected="${shixiangPanel === 'details'}" tabindex="${shixiangPanel === 'details' ? 0 : -1}" aria-controls="sx-panel-details">${detailsLabel}</button>` : ''}
      </div>
      <section id="sx-panel-archive" role="tabpanel" aria-labelledby="sx-tab-archive" class="sx-reader-panel" ${shixiangPanel === 'archive' ? '' : 'hidden'}>${person ? renderPersonArchive(item) : isItem ? renderItemArchive(item) : custom ? renderCustomArchive(item) : ritual ? renderRitualArchive(item) : faith ? renderFaithArchive(item) : organization ? renderOrganizationArchive(item) : renderNaturalArchive(item)}</section>
      <section id="sx-panel-annals" role="tabpanel" aria-labelledby="sx-tab-annals" class="sx-reader-panel" ${shixiangPanel === 'annals' ? '' : 'hidden'}>${renderShixiangAnnals(item)}</section>
      ${detailsLabel ? `<section id="sx-panel-details" role="tabpanel" aria-labelledby="sx-tab-details" class="sx-reader-panel sx-person-column" ${shixiangPanel === 'details' ? '' : 'hidden'}>${shixiangPanel === 'details' ? (person ? renderPersonDetails(item) : renderItemDetails(item)) : ''}</section>` : ''}
      <footer class="sx-reader-footer"><span class="quiet">在展柜中点「⋯」或右键管理参考与设定</span><div class="sx-reader-footer-actions"><button type="button" class="${inWorld ? 'quiet-button is-active sx-world-setting' : 'quiet-button sx-world-setting'}" data-shixiang-world-setting="${e(item.id)}" aria-pressed="${inWorld}">${inWorld ? '移出主世界设定' : '纳入主世界设定（绿灯）'}</button><button type="button" class="danger-button sx-delete" data-shixiang-delete="${e(item.id)}">删除藏品</button><button type="button" class="quiet-button" data-shixiang-close>关闭返回</button></div></footer>
    </div>`;
  }
  function updateExhibitReader(): void {
    const item = tab === 'museum' && shixiangExhibits.find(entry => entry.id === shixiangOpenId && (entry.status === 'ready' || entry.status === 'paid'));
    if (!item) { if (exhibitReader.open) closeShixiang(false); return; }
    exhibitReader.dataset.form = item.control.form;
    const markup = renderShixiangReader(item);
    if (markup !== exhibitMarkup) {
      const scroll = exhibitReader.scrollTop;
      const settingsOpen = exhibitReader.querySelector('details.sx-reading-settings')?.hasAttribute('open');
      exhibitReader.innerHTML = markup;
      if (options.embedded) styleMuseumReader(exhibitReader, appearance.mode);
      if (settingsOpen) exhibitReader.querySelector('details.sx-reading-settings')?.setAttribute('open', '');
      exhibitReader.scrollTop = scroll;
      exhibitMarkup = markup;
    }
    if (exhibitReader.open) return;
    if (typeof exhibitReader.showModal === 'function') exhibitReader.showModal();
    else { exhibitReader.setAttribute('open', ''); exhibitReader.setAttribute('aria-modal', 'true'); }
    exhibitReader.scrollTop = 0;
    exhibitReader.querySelector<HTMLElement>('[data-shixiang-close]')?.focus({ preventScroll: true });
  }
  function closeShixiang(restoreFocus = true): void {
    const id = shixiangOpenId;
    shixiangOpenId = '';
    exhibitMarkup = '';
    if (exhibitReader.open && typeof exhibitReader.close === 'function') exhibitReader.close();
    else exhibitReader.removeAttribute('open');
    exhibitReader.replaceChildren();
    if (!restoreFocus) return;
    requestAnimationFrame(() => {
      if (disposed || shixiangOpenId) return;
      const restored = Array.from(root.querySelectorAll<HTMLElement>('[data-shixiang-open]')).find(button => button.dataset.shixiangOpen === id);
      (restored ?? root.querySelector<HTMLElement>('[data-museum-form]'))?.focus({ preventScroll: true });
    });
  }
  exhibitReader.addEventListener('cancel', event => { event.preventDefault(); closeShixiang(); });
  exhibitReader.addEventListener('close', () => { if (shixiangOpenId && !exhibitReader.open) closeShixiang(); });
  exhibitReader.addEventListener('click', event => {
    if (event.target !== exhibitReader) return;
    const bounds = exhibitReader.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeShixiang();
  });
  function exhibitClue(item: ShixiangExhibit): string {
    if (item.control.form === '人物' || item.control.form === '物品') {
      return String(item.document.dossier.identity ?? '').trim() || item.document.hook?.title || item.document.intro;
    }
    return item.document.hook?.title || item.document.intro;
  }
  function renderMuseumContextMenu(paidAll: ShixiangExhibit[]): string {
    if (!museumContextMenu) return '';
    const item = paidAll.find(entry => entry.id === museumContextMenu!.exhibitId);
    if (!item) return '';
    const referenced = shixiangReferences.some(ref => ref.exhibitId === item.id);
    const lamp = shixiangLamp(item.id);
    const lampLabel = lamp === 'blue' ? '蓝灯常驻' : lamp === 'green' ? '主世界·绿灯' : shixiangRedLabel(item.id);
    return `<div class="sx-context-menu-shade" data-close-museum-menu></div>
      <div class="sx-context-menu" role="menu" aria-labelledby="sx-museum-menu-title" data-museum-menu data-quality="${e(item.control.quality)}" style="left:${museumContextMenu.x}px;top:${museumContextMenu.y}px">
        <div class="sx-context-menu-heading" role="presentation">
          <strong id="sx-museum-menu-title">${e(item.document.title)}</strong>
          <span>${e(SHIXIANG_QUALITY_LABELS[item.control.quality])} · ${lampLabel}</span>
        </div>
        <div class="sx-context-menu-actions" role="group">
          <button type="button" role="menuitem" data-museum-menu-reference="${e(item.id)}">${referenced ? '移出墟境参考' : '加入墟境参考'}</button>
          <button type="button" role="menuitem" data-museum-menu-world-setting="${e(item.id)}">${lamp === 'red' ? '纳入主世界设定（绿灯）' : '移出主世界设定（红灯）'}</button>
          <button type="button" role="menuitem" data-museum-menu-lamp-blue="${e(item.id)}">${lamp === 'blue' ? '退回绿灯（按词触发）' : '设为蓝灯（常驻全文）'}</button>
        </div>
        <div class="sx-context-menu-danger" role="group">
          <button type="button" role="menuitem" data-museum-menu-delete="${e(item.id)}">删除事相</button>
        </div>
      </div>`;
  }
  function renderMuseum(): string {
    const paidAll = shixiangExhibits.filter(item => item.status === 'paid' || item.status === 'ready');
    const paid = museumForm === '全部' ? paidAll : paidAll.filter(item => item.control.form === museumForm);
    const activeWorldCount = paidAll.filter(item => shixiangLamp(item.id) !== 'red').length;
    const tabs = `<div class="shelf-tabs museum-tabs geo-modes is-wrap" role="group" aria-label="事相大类筛选">${['全部', ...SHIXIANG_FORMS].map(form => `<button type="button" data-museum-form="${e(form)}" aria-pressed="${museumForm === form}">${e(form)}</button>`).join('')}</div>`;
    const head = `<div class="museum-head"><div class="museum-head-title"><h2>事相博物馆</h2><span class="quiet">${paidAll.length} 件藏品</span></div><div class="museum-head-pills">${shixiangReferences.length ? `<span class="museum-ref-pill">正作墟境参考 · ${shixiangReferences.length}</span>` : ''}${activeWorldCount ? `<span class="museum-world-pill">主世界设定 · ${activeWorldCount}</span>` : ''}</div></div>`;
    if (!paid.length) return `<section class="museum-screen">${head}${tabs}<div class="empty"><p>${paidAll.length ? '该大类暂无藏品。' : '炼成后的事相会进入这里，当前没有已入馆藏品。'}</p></div></section>`;
    return `<section class="museum-screen">${head}${tabs}<div class="sx-exhibit-grid">${paid.map(item => {
      const referenced = shixiangReferences.some(ref => ref.exhibitId === item.id);
      const lamp = shixiangLamp(item.id);
      const clue = exhibitClue(item);
      const lampBadge = lamp === 'blue'
        ? '<span class="sx-exhibit-world">蓝灯常驻</span>'
        : lamp === 'green'
          ? '<span class="sx-exhibit-world">主世界·绿灯</span>'
          : '';
      const lampAria = lamp === 'blue'
        ? '，蓝灯常驻'
        : lamp === 'green'
          ? '，已纳入主世界设定（绿灯触发）'
          : `，${shixiangRedLabel(item.id)}`;
      return `<button type="button" class="sx-exhibit" data-quality="${e(item.control.quality)}" data-shixiang-open="${e(item.id)}" aria-label="${e(item.document.title)}，${e(item.control.form)}，${e(SHIXIANG_QUALITY_LABELS[item.control.quality])}${referenced ? '，正作墟境参考' : ''}${lampAria}">
        <div class="sx-exhibit-top">
          <span class="sx-exhibit-form">${e(shixiangClassification(item, 2))}</span>
          <span class="sx-exhibit-badges">${referenced ? '<span class="sx-exhibit-ref">墟境参考</span>' : ''}${lampBadge}<span class="sx-exhibit-quality">${e(SHIXIANG_QUALITY_LABELS[item.control.quality])}</span></span>
        </div>
        <div class="sx-exhibit-emblem">${(options.embedded && exhibitArt(item.control.form, appearance.mode)) || shixiangExhibitGlyph(item)}</div>
        <strong>${e(item.document.title)}</strong>
        ${clue ? `<p class="sx-exhibit-clue">${e(clue)}</p>` : ''}
      </button>`;
    }).join('')}</div>${renderMuseumContextMenu(paidAll)}</section>`;
  }
  const CARD_CATEGORIES = ALCHEMY_CARD_CATEGORIES;
  function cardSource(card: NonNullable<typeof snapshot>['cards'][number]): { key: string; label: string } {
    const collections = snapshot?.collections ?? [];
    const direct = card.sourceKey ? collections.find(item => item.key === card.sourceKey) : undefined;
    const byChain = direct ?? (card.sourceChainId
      ? collections.find(item => (item.chains ?? []).some(chain => chain.id === card.sourceChainId))
      : undefined);
    if (!byChain) return { key: 'unknown', label: '来源未知' };
    const title = byChain.title.trim();
    return {
      key: byChain.key,
      label: byChain.source.kind === 'biography' ? `《${title.replace(/^《|》$/gu, '')}》` : title,
    };
  }
  function renderCardShelf(): string {
    const cards = snapshot?.cards ?? [];
    const cats = ['全部', ...CARD_CATEGORIES] as const;
    const visible = cardCategory === '全部' ? cards : cards.filter(item => item.category === cardCategory);
    const card = (item: typeof cards[number]) => {
      const effect = item.effect?.trim() || item.note?.trim() || '这份材料的来由仍在原文中，尚未整理出介绍';
      const inHand = handCardIds.includes(item.id);
      const tag = item.tags[1]?.trim() || item.tags[0]?.trim() || item.category;
      return `<article class="card-slot" draggable="true" data-card-id="${e(item.id)}" data-card-group="${e(item.category)}">
        <button type="button" class="alchemy-card-showcase" data-card-open="${e(item.id)}" data-category="${e(item.category)}" aria-label="查看${e(item.name)}">
          <span class="card-category-label">${e(item.category)}</span>
          ${cardImprint('shelf')}
          <span class="card-corner-tag">${e(tag)}</span>
          <strong class="card-title">${e(item.name)}</strong>
          <small class="card-effect">${e(effect)}</small>
        </button>
        <div class="card-actions"><button type="button" class="card-add" data-hand-add="${e(item.id)}" aria-pressed="${inHand}" ${!inHand && handCardIds.length >= SHIXIANG_MAX_HAND_DEFAULT ? 'disabled title="本炉最多 8 张，请先移出"' : ''}>${inHand ? '移出' : '投入'}</button><button type="button" class="card-delete" data-card-delete="${e(item.id)}" aria-label="删除${e(item.name)}">删除</button></div>
      </article>`;
    };
    let groups = '';
    if (cardSort === 'source') {
      const buckets = new Map<string, { label: string; cards: typeof visible }>();
      for (const item of visible) {
        const source = cardSource(item);
        const bucket = buckets.get(source.key) ?? { label: source.label, cards: [] };
        bucket.cards.push(item);
        buckets.set(source.key, bucket);
      }
      groups = [...buckets.entries()].sort((left, right) => left[1].label.localeCompare(right[1].label, 'zh')).map(([key, bucket]) =>
        `<div class="card-group" data-card-source="${e(key)}"><span class="card-group-label">${e(bucket.label)} · ${bucket.cards.length}</span><div class="card-group-body">${bucket.cards.map(card).join('')}</div></div>`).join('');
    } else {
      groups = CARD_CATEGORIES.map(category => {
        const list = visible.filter(item => item.category === category);
        if (!list.length && cardCategory !== '全部') return '';
        return `<div class="card-group"><span class="card-group-label">${category} · ${list.length}</span><div class="card-group-body">${list.map(card).join('')}</div></div>`;
      }).join('');
    }
    return `<div data-card-shelf class="card-shelf">
      <div class="timeline-panel-head"><div class="timeline-panel-title"><span class="stage-kicker">SHELF</span><h2>因果卡库</h2></div><span class="composer-count">${visible.length} / ${cards.length} 张</span></div>
      <div class="shelf-toolbar">
        <div class="shelf-toolbar-left">
          <button type="button" class="quiet-button shelf-drawer-toggle" data-card-drawer aria-expanded="${cardDrawerOpen}">分类 · ${e(cardCategory)}</button>
          <div class="shelf-sort geo-modes" role="group" aria-label="排序方式"><button type="button" data-card-sort="category" aria-pressed="${cardSort === 'category'}">按分类</button><button type="button" data-card-sort="source" aria-pressed="${cardSort === 'source'}">按来源</button></div>
        </div>
        <button type="button" class="danger-button card-clear" data-card-clear>清空因果卡</button>
      </div>
      ${cardDrawerOpen ? `<div class="shelf-drawer">${cats.map(cat => `<button type="button" data-card-category="${cat}" aria-pressed="${cardCategory === cat}">${cat}</button>`).join('')}</div>` : ''}
      ${groups || '<div class="empty">该分类暂无因果卡</div>'}
    </div>`;
  }
  async function deleteCard(id: string): Promise<void> {
    if (!snapshot?.cards.some(card => card.id === id)) return;
    if (typeof window.confirm === 'function' && !window.confirm('删除这张因果卡？删除后不会影响原文与世界书。')) return;
    // Reconcile after a successful delete, preserving the hand if storage rejects it.
    await run('删除因果卡', async (backend, current) => {
      await backend.deleteCard(id);
      if (current()) notice = '已删除这张因果卡';
    });
  }
  async function deleteShixiangExhibit(exhibitId: string): Promise<void> {
    if (!snapshot) return;
    if (typeof window.confirm === 'function' && !window.confirm('删除这份已入馆事相？其墟境参考也会一起移除。')) return;
    await run('删除事相', async (backend, current) => {
      await backend.deleteShixiangExhibit(exhibitId);
      if (!current()) return;
      const [items, refs, worldIds, mutedIds, lampModes] = await Promise.all([
        backend.listShixiangExhibits(),
        backend.listShixiangReferences(),
        backend.listWorldSettingShixiangIds?.() ?? Promise.resolve([]),
        backend.listMutedShixiangIds?.() ?? Promise.resolve([]),
        client.listMemoryLampModes(),
      ]);
      if (!current()) return;
      shixiangExhibits = items;
      shixiangReferences = refs;
      worldSettingShixiangIds = worldIds;
      mutedShixiangIds = mutedIds;
      memoryLampModes = lampModes;
      museumContextMenu = null;
      closeShixiang();
      notice = '已删除事相并清理参考与设定';
    });
  }
  async function toggleShixiangWorldSetting(exhibitId: string): Promise<void> {
    const backend = api();
    if (!backend?.toggleWorldSettingShixiang) return;
    const context = client.contextRevision();
    const included = shixiangLamp(exhibitId) !== 'red';
    try {
      const next = await backend.toggleWorldSettingShixiang(exhibitId);
      if (disposed || context !== client.contextRevision()) return;
      worldSettingShixiangIds = next;
      mutedShixiangIds = mutedShixiangIds.filter(id => id !== exhibitId);
      const nextModes = { ...memoryLampModes };
      if (!included) nextModes[`shixiang:${exhibitId}`] = 'green';
      else delete nextModes[`shixiang:${exhibitId}`];
      memoryLampModes = nextModes;
      museumContextMenu = null;
      error = '';
      notice = included ? '已移出主世界设定（恢复默认红灯，不再触发）' : '已纳入主世界设定（绿灯关键词触发）';
    } catch (cause) { if (disposed || context !== client.contextRevision()) return; error = errorText(cause); }
    render();
  }
  async function toggleShixiangBlue(exhibitId: string): Promise<void> {
    const context = client.contextRevision();
    const nextMode: MemoryLampMode = shixiangLamp(exhibitId) === 'blue' ? 'green' : 'blue';
    try {
      await client.setMemoryLampMode(`shixiang:${exhibitId}`, nextMode);
      if (disposed || context !== client.contextRevision()) return;
      memoryLampModes = { ...memoryLampModes, [`shixiang:${exhibitId}`]: nextMode };
      if (!worldSettingShixiangIds.includes(exhibitId)) {
        worldSettingShixiangIds = [...worldSettingShixiangIds, exhibitId];
      }
      mutedShixiangIds = mutedShixiangIds.filter(id => id !== exhibitId);
      museumContextMenu = null;
      error = '';
      notice = nextMode === 'blue' ? '已设为蓝灯常驻（全文常驻主楼）' : '已退回绿灯（按词触发全文）';
    } catch (cause) { if (disposed || context !== client.contextRevision()) return; error = errorText(cause); }
    render();
  }
  async function toggleShixiangReference(exhibitId: string): Promise<void> {
    const backend = api();
    if (!backend) return;
    const context = client.contextRevision();
    const selected = shixiangReferences.some(item => item.exhibitId === exhibitId);
    try {
      const refs = selected ? await backend.removeShixiangReference(exhibitId) : await backend.selectShixiangReference(exhibitId);
      if (disposed || context !== client.contextRevision()) return;
      shixiangReferences = refs;
      error = '';
      notice = selected ? '已移出墟境参考' : '已加入墟境参考';
    } catch (cause) { if (disposed || context !== client.contextRevision()) return; error = errorText(cause); }
    render();
  }
  async function forgeShixiang(): Promise<void> {
    const ids = [...handCardIds];
    if (ids.length < 2) { notice = '至少投入两张因果卡'; render(); return; }
    shixiangOperationId ||= `shixiang-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const operationId = shixiangOperationId;
    await run('炼成事相', async (backend, current) => {
      await backend.quoteShixiang(ids);
      const result = await backend.forgeShixiang({
        operationId,
        cardIds: ids,
        random: { form: Math.random(), quality: Math.random() },
      });
      if (!current()) return;
      notice = `炼成《${result.exhibit.document.title}》 · 免费 · ${result.exhibit.control.form}`;
      shixiangOperationId = '';
    });
  }
  async function clearAllCards(): Promise<void> {
    if (!snapshot?.cards.length) return;
    if (typeof window.confirm === 'function' && !window.confirm('删除全部因果卡？此操作不会影响原文、世界书与 FP。')) return;
    await run('清空因果卡', async (backend, current) => {
      await backend.deleteAllCards();
      if (current()) notice = '已删除全部因果卡';
    });
  }
  function wireCardDrag(): void {
    root.querySelectorAll<HTMLElement>('[data-card-id]').forEach(card => {
      card.addEventListener('dragstart', event => { (event as DragEvent).dataTransfer?.setData('text/plain', card.dataset.cardId ?? ''); });
    });
    root.querySelectorAll<HTMLElement>('[data-hand-drop], [data-card-shelf]').forEach(zone => {
      zone.addEventListener('dragover', event => event.preventDefault());
      zone.addEventListener('drop', event => {
        event.preventDefault();
        const id = (event as DragEvent).dataTransfer?.getData('text/plain');
        if (!id || !snapshot?.cards.some(item => item.id === id)) return;
        if (zone.matches('[data-hand-drop]')) {
          if (!handCardIds.includes(id)) {
            if (handCardIds.length >= SHIXIANG_MAX_HAND_DEFAULT) { error = '本炉最多 8 张，请先移出多余卡'; render(); return; }
            handCardIds = [...handCardIds, id];
          }
        } else {
          handCardIds = handCardIds.filter(item => item !== id);
        }
        syncHand();
      });
    });
  }
  function openCard(id: string): void {
    const card = snapshot?.cards.find(item => item.id === id);
    if (!card) return;
    const dialog = root.querySelector<HTMLDialogElement>('.alchemy-card-reader');
    if (!dialog) return;
    opener = root.activeElement instanceof HTMLElement ? root.activeElement : null;
    dialog.dataset.category = card.category;
    const intro = card.effect?.trim() || card.note?.trim() || '这份材料的来由仍在原文中，尚未整理出介绍';
    dialog.innerHTML = `<div class="alchemy-card-dialog-shell">
      <div class="alchemy-card-dialog-scroll">
        <article class="card-reader-card" data-category="${e(card.category)}">
          <button type="button" class="alchemy-card-close" data-card-close aria-label="关闭卡片详情">×</button>
          <header class="card-reader-identity"><span class="card-reader-category">${e(card.category)}</span></header>
          <h2 class="card-reader-name" tabindex="-1">${e(card.name)}</h2>
          <div class="card-reader-emblem" aria-hidden="true">${cardImprint('reader')}</div>
          <ul class="card-reader-tags">${card.tags.map(tag => `<li>${e(tag)}</li>`).join('') || '<li>无标签</li>'}</ul>
          <p class="card-reader-introduction">${e(intro)}</p>
        </article>
      </div>
    </div>`;
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    dialog.querySelector<HTMLElement>('.card-reader-name')?.focus();
    dialog.querySelectorAll<HTMLElement>('[data-card-close]').forEach(button => button.addEventListener('click', () => {
      if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open');
    }));
    dialog.addEventListener('close', () => { opener?.focus(); opener = null; }, { once: true });
  }

  function selectTab(next: ScreenTab): void {
    if (tab !== next) notice = '';
    tab = next; render();
    if (tab === 'table' && !sourcesLoaded) void loadSources(false);
  }
  function selectShixiangPanel(panel: ReaderPanel): void {
    shixiangPanel = panel;
    updateExhibitReader();
    exhibitReader.scrollTop = 0;
    exhibitReader.querySelector<HTMLElement>(`[data-shixiang-panel="${panel}"]`)?.focus({ preventScroll: true });
  }
  root.addEventListener('keydown', event => {
    if (shixiangOpenId && ((event as KeyboardEvent).key === 'ArrowLeft' || (event as KeyboardEvent).key === 'ArrowRight') && (event.target as HTMLElement | null)?.closest('.sx-reader-tabs')) {
      event.preventDefault();
      const panels = Array.from(exhibitReader.querySelectorAll<HTMLButtonElement>('button[data-shixiang-panel]'))
        .filter(button => button.getClientRects().length > 0);
      const index = panels.findIndex(button => button.dataset.shixiangPanel === shixiangPanel);
      const direction = (event as KeyboardEvent).key === 'ArrowLeft' ? -1 : 1;
      const next = panels[(index + direction + panels.length) % panels.length]?.dataset.shixiangPanel;
      if (next) selectShixiangPanel(next as ReaderPanel);
      return;
    }
    if ((event as KeyboardEvent).key === 'Escape' && shixiangOpenId) {
      event.preventDefault();
      closeShixiang();
    }
  });
  root.addEventListener('compositionstart', () => { composing = true; });
  root.addEventListener('toggle', event => {
    const detail = event.target as HTMLDetailsElement;
    if (detail.tagName !== 'DETAILS') return;
    if (detail.classList.contains('source-browser')) sourceBrowserOpen = detail.open;
  }, true);
  root.addEventListener('compositionend', () => { composing = false; if (pendingRender) { pendingRender = false; render(); } });
  root.addEventListener('change', event => {
    const target = event.target as HTMLInputElement;
    if (target.dataset.sourceId !== undefined) { selectedSource = target.dataset.sourceId; render(); }
    if (target.dataset.field === 'collection') { selectedCollectionKey = target.value; render(); }
    if (target.hasAttribute('data-reader-font') || target.hasAttribute('data-reader-size')) {
      const controls = target.closest('details, .reader-tools');
      const next = { ...appearance, proseFont: controls!.querySelector<HTMLSelectElement>('[data-reader-font]')!.value as WorkbenchAppearance['proseFont'], readingSize: Number(controls!.querySelector<HTMLSelectElement>('[data-reader-size]')!.value) as 14 | 16 | 18 | 20, readingSizeVersion: 1 as const };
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
    const next = keyboard.key === 'Home' ? 0 : keyboard.key === 'End' ? TABS.length - 1 : (index + (keyboard.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length;
    selectTab(TABS[next]![0]); root.querySelector<HTMLButtonElement>(`[data-tab="${tab}"]`)?.focus();
  });
  root.addEventListener('contextmenu', rawEvent => {
    const event = rawEvent as MouseEvent;
    const card = (event.target as Element).closest<HTMLElement>('.sx-exhibit[data-shixiang-open]');
    if (!card || !card.dataset.shixiangOpen) return;
    event.preventDefault();
    const position = { exhibitId: card.dataset.shixiangOpen, x: event.clientX, y: event.clientY };
    museumContextMenu = position;
    render();
    const menu = root.querySelector<HTMLElement>('[data-museum-menu]');
    if (menu) {
      const { width, height } = menu.getBoundingClientRect();
      position.x = Math.max(8, Math.min(position.x, window.innerWidth - width - 8));
      position.y = Math.max(8, Math.min(position.y, window.innerHeight - height - 8));
      menu.style.left = `${position.x}px`;
      menu.style.top = `${position.y}px`;
    }
  });
  root.addEventListener('click', event => {
    if ((event.target as Element).hasAttribute('data-close-museum-menu')) {
      museumContextMenu = null; render(); return;
    }
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button || button.disabled) {
      if (museumContextMenu) { museumContextMenu = null; render(); }
      return;
    }
    if (button.dataset.museumMenuReference) {
      const id = button.dataset.museumMenuReference; museumContextMenu = null;
      void toggleShixiangReference(id); return;
    }
    if (button.dataset.museumMenuWorldSetting) {
      const id = button.dataset.museumMenuWorldSetting; museumContextMenu = null;
      void toggleShixiangWorldSetting(id); return;
    }
    if (button.dataset.museumMenuLampBlue) {
      const id = button.dataset.museumMenuLampBlue; museumContextMenu = null;
      void toggleShixiangBlue(id); return;
    }
    if (button.dataset.museumMenuDelete) {
      const id = button.dataset.museumMenuDelete; museumContextMenu = null;
      void deleteShixiangExhibit(id); return;
    }
    if (button.dataset.tab) { selectTab(button.dataset.tab as ScreenTab); return; }
    if (button.hasAttribute('data-material-toggle')) {
      materialPickerOpen = !materialPickerOpen;
      const panel = button.closest<HTMLElement>('[data-material-panel]');
      const body = panel?.querySelector<HTMLElement>('#ax-material-body');
      const stateLabel = button.querySelector<HTMLElement>('[data-material-toggle-label]');
      if (panel && body) {
        panel.classList.toggle('is-open', materialPickerOpen);
        panel.closest('.ax-material-rail')?.classList.toggle('is-open', materialPickerOpen);
        button.setAttribute('aria-expanded', String(materialPickerOpen));
        body.setAttribute('aria-hidden', String(!materialPickerOpen));
        if (stateLabel) stateLabel.textContent = materialPickerOpen ? '收起' : '展开';
      } else {
        render();
      }
      return;
    }
    if (button.dataset.collectionKind) {
      const nextKind = button.dataset.collectionKind === 'biography' ? 'biography' : 'chat';
      collectionKind = nextKind;
      collectionKindTouched = true;
      const bucket = collectionsByKind(nextKind);
      if (!bucket.some(item => item.key === selectedCollectionKey)) {
        selectedCollectionKey = bucket[0]?.key ?? '';
      }
      syncSourceKind(nextKind, true);
      render();
      return;
    }
    if (button.dataset.tablePane) { tablePane = button.dataset.tablePane === 'shelf' ? 'shelf' : 'crucible'; render(); return; }
    if (button.hasAttribute('data-card-drawer')) { cardDrawerOpen = !cardDrawerOpen; render(); return; }
    if (button.dataset.cardSort) { cardSort = button.dataset.cardSort === 'source' ? 'source' : 'category'; render(); return; }
    if (button.hasAttribute('data-card-clear')) { void clearAllCards(); return; }
    if (button.dataset.cardCategory) { cardCategory = button.dataset.cardCategory; cardDrawerOpen = false; render(); return; }
    if (button.dataset.collection) { selectedCollectionKey = button.dataset.collection; render(); return; }
    if (button.dataset.cardOpen) { openCard(button.dataset.cardOpen); return; }
    if (button.dataset.cardDelete) { void deleteCard(button.dataset.cardDelete); return; }
    if (button.dataset.copy) {
      const pre = button.closest('details')?.querySelector('pre');
      const text = pre?.textContent ?? '';
      if (text) {
        const copying = navigator.clipboard?.writeText(text);
        if (copying) void copying.then(() => { notice = button.classList.contains('sx-copy-item') ? '器物条目已复制' : '角色资料已复制'; render(); }).catch(() => { notice = '复制失败，请手动选择文本'; render(); });
        else notice = '当前环境不支持复制，请手动选择文本';
      }
      return;
    }
    if (button.dataset.museumForm) { museumForm = button.dataset.museumForm as '全部' | ShixiangForm; shixiangOpenId = ''; museumContextMenu = null; render(); return; }
    if (button.dataset.shixiangOpen) { museumContextMenu = null; shixiangPanel = 'archive'; shixiangOpenId = button.dataset.shixiangOpen; error = ''; notice = ''; updateExhibitReader(); return; }
    if (button.dataset.shixiangPanel) { selectShixiangPanel(button.dataset.shixiangPanel as ReaderPanel); return; }
    if (button.dataset.personAnnal) {
      const id = button.dataset.personAnnal;
      selectShixiangPanel('annals');
      const row = Array.from(exhibitReader.querySelectorAll<HTMLElement>('[data-annal-id]')).find(node => node.dataset.annalId === id);
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (button.dataset.shixiangReference) { void toggleShixiangReference(button.dataset.shixiangReference); return; }
    if (button.dataset.shixiangWorldSetting) { void toggleShixiangWorldSetting(button.dataset.shixiangWorldSetting); return; }
    if (button.dataset.enterClueRuin) {
      const exhibitId = shixiangOpenId;
      let parsedSeed: RuinExplorationSeed = { sourceModule: 'shixiang' };
      try {
        parsedSeed = JSON.parse(button.dataset.enterClueRuin) as RuinExplorationSeed;
      } catch {
        // 容错回退为空种子
      }
      if (exhibitId && !shixiangReferences.some(ref => ref.exhibitId === exhibitId)) {
        void toggleShixiangReference(exhibitId);
      }
      closeShixiang(false);
      options.onExploreInRuin?.(parsedSeed);
      return;
    }
    if (button.dataset.shixiangDelete) { void deleteShixiangExhibit(button.dataset.shixiangDelete); return; }
    if (button.hasAttribute('data-shixiang-close')) { closeShixiang(); return; }
    if (button.dataset.handAdd) { const id = button.dataset.handAdd; if (!handCardIds.includes(id) && handCardIds.length >= SHIXIANG_MAX_HAND_DEFAULT) { error = '本炉最多 8 张，请先移出多余卡'; render(); return; } handCardIds = handCardIds.includes(id) ? handCardIds.filter(item => item !== id) : [...handCardIds, id]; syncHand(); return; }
    if (button.dataset.handRemove) { handCardIds = handCardIds.filter(item => item !== button.dataset.handRemove); syncHand(); return; }
    const action = button.dataset.action;
    if (action === 'forge-shixiang') { void forgeShixiang(); return; }
    if (action === 'refresh') { void refresh(); return; }
    if (action === 'cancel') { api()?.cancel(); notice = '已请求停止，正在核对是否已有结果保存'; render(); return; }
    if (action === 'to-table') { selectTab('table'); return; }
    if (action === 'reload-sources' || action === 'more-sources') { void loadSources(action === 'more-sources'); return; }
    if (locked()) return;
    if (action === 'collect') {
      const source = sources.find(item => item.id === selectedSource);
      if (!source) return;
      void run('正在收藏原文', async (backend, current) => {
        const collection = await backend.collect({ kind: source.kind, id: source.id, hash: source.hash });
        if (!current()) return;
        collectionKind = collection.source.kind;
        collectionKindTouched = true;
        selectedCollectionKey = collection.key;
        sourceBrowserOpen = false;
        materialPickerOpen = true;
        tab = 'table';
        notice = '已收藏完整原文，可直接点击「拆解因果卡」';
      });
    } else if (action === 'split-cards') {
      const key = selectedCollectionKey;
      if (!key) return;
      void run('正在拆解因果卡', async (backend, current) => {
        const cards = await backend.splitCards(key);
        if (!current()) return;
        notice = cards.length ? `已拆出 ${cards.length} 张因果卡` : '未从这份材料拆出新的因果卡，原有卡片已保留';
      });
    }
  });

  const offReady = client.onReady(() => void refresh());
  const offData = client.onDataChanged(detail => { if (detail.views.includes('alchemy') || detail.views.includes('timeline')) void refresh(); });
  const offContext = client.onContextChanged(() => {
    reads.invalidate(); operationVersion++; sourceVersion++;
    closeShixiang(false); shixiangExhibits = []; shixiangReferences = []; worldSettingShixiangIds = []; mutedShixiangIds = []; memoryLampModes = {}; museumContextMenu = null; shixiangOperationId = '';
    snapshot = null; selectedCollectionKey = ''; pendingCollectionKey = ''; collectionKind = 'chat'; collectionKindTouched = false; sources = []; sourceKind = 'chat'; selectedSource = ''; sourcesLoaded = false; sourceLoading = false; hasMoreSources = true;
    tab = 'table'; busy = false; busyText = ''; error = ''; notice = ''; composing = false; pendingRender = false;
    sourceBrowserOpen = false; materialPickerOpen = false; handCardIds = [];
    shixiangQuoteVersion++; shixiangQuotePreview = null; shixiangQuoteError = ''; crucible?.reset();
    render(); void refresh();
  });
  render(); void refresh();
  return {
    refresh,
    selectCollection(key) { crucible?.reset(); shixiangOperationId = ''; shixiangQuoteVersion++; shixiangQuotePreview = null; shixiangQuoteError = ''; selectedCollectionKey = key; pendingCollectionKey = key; materialPickerOpen = true; handCardIds = []; tab = 'table'; void refresh(); },
    closeReader() { closeShixiang(); },
    setTheme(mode) { appearance = { ...appearance, mode }; applyAppearance(host, appearance); workbench.dataset.theme = mode; exhibitReader.dataset.theme = mode; recolor(root, mode); },
    setAppearance(next) { appearance = next; applyAppearance(host, next); workbench.dataset.theme = next.mode; exhibitReader.dataset.theme = next.mode; recolor(root, next.mode); if (shixiangOpenId) render(); },
    dispose() { disposed = true; crucible?.dispose(); operationVersion++; sourceVersion++; reads.dispose(); closeShixiang(false); const cardDialog = root.querySelector<HTMLDialogElement>('.alchemy-card-reader'); if (cardDialog?.open) cardDialog.close(); handCardIds = []; offReady(); offData(); offContext(); host.remove(); },
  };
}

function errorText(cause: unknown): string { return cause instanceof Error ? cause.message : String(cause); }










