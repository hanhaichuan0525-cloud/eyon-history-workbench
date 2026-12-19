import { courtSheets } from './eclipse/sheets.ts';
import { addWindowTracery, attachMoreActions } from './eclipse/interactions.ts';
import type { WorkbenchStatusDetail } from '../runtime/facade.ts';
import type { BiographyRecord } from '../storage/biographies.ts';
import type { RuinBiographyReference } from '../storage/ruinReferences.ts';
import { visibleBiographyItems, type BiographyShelfItem } from './biographyView.ts';
import { WorkbenchUiClient } from './workbenchClient.ts';
import { preserveDomState, ViewRefreshGuard } from './viewRefresh.ts';
import biographyCss from './biographyWorkbench.css?raw';
import { applyAppearance, courtModuleCss, type WorkbenchAppearance } from './appearance.ts';

export interface BiographyWorkbenchHandle {
  refresh(): Promise<void>;
  setTheme(theme: 'dark' | 'light'): void;
  setAppearance(appearance: WorkbenchAppearance): void;
  dispose(): void;
}

export interface BiographyWorkbenchOptions {
  theme?: 'dark' | 'light';
  embedded?: boolean;
  onAlchemyCollection?: (collectionKey: string) => void;
}

interface BiographyState {
  records: BiographyRecord[];
  ruinReferences: RuinBiographyReference[];
  worldSettingIds: string[];
  mutedIds: string[];
  query: string;
  directive: string;
  generating: boolean;
  selectedKey: string;
  open: boolean;
  status: WorkbenchStatusDetail | null;
  error: string;
  contextMenu: { recordKey: string; x: number; y: number } | null;
  disposed: boolean;
}

export function mountBiographyWorkbench(
  container: HTMLElement,
  client = new WorkbenchUiClient(),
  options: BiographyWorkbenchOptions = {},
): BiographyWorkbenchHandle {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  container.replaceChildren(host);
  let theme = options.theme ?? 'light';
  const reads = new ViewRefreshGuard(() => client.contextRevision());

  const state: BiographyState = {
    records: [],
    ruinReferences: [],
    worldSettingIds: [],
    mutedIds: [],
    query: '',
    directive: '',
    generating: false,
    selectedKey: '',
    open: false,
    status: null,
    error: '',
    contextMenu: null,
    disposed: false,
  };
  let revealAwaitingNarrative = false;
  let collectingCausality = false;
  let alchemyNotice = '';
  const offStatus = client.onStatus(detail => {
    if (detail.taskType && detail.taskType !== 'biography') return;
    state.status = detail;
    if (detail.phase === 'error') state.error = detail.detail;
    if (
      detail.status === 'awaiting_narrative'
      || detail.status === 'committed'
      || detail.phase === 'success'
    ) {
      if (detail.status === 'awaiting_narrative') revealAwaitingNarrative = true;
      void refresh();
      return;
    }
    if (!detail.request) {
      render();
    } else {
      const overlayText = root.querySelector<HTMLElement>('.biography-generation-overlay small');
      if (overlayText) {
        overlayText.textContent = detail.request.label || detail.detail || '正在整理史料';
      }
    }
  });
  const offReady = client.onReady(() => void refresh());
  const offContext = client.onContextChanged(() => {
    reads.invalidate(); state.records = []; state.ruinReferences = []; state.worldSettingIds = []; state.mutedIds = [];
    state.selectedKey = ''; state.open = false; state.query = ''; state.directive = ''; state.generating = false; state.status = null;
    state.error = ''; state.contextMenu = null; revealAwaitingNarrative = false;
    collectingCausality = false; alchemyNotice = ''; render();
  });
  const offDataChanged = client.onDataChanged(detail => {
    if (detail.views.includes('biography')) void refresh();
  });

  function items(): BiographyShelfItem[] {
    return visibleBiographyItems(state.records, state.query);
  }

  function selectedItem(): BiographyShelfItem | null {
    const available = items();
    return available.find(item => item.record.key === state.selectedKey)
      ?? available[0]
      ?? null;
  }

  async function refresh(): Promise<void> {
    if (state.disposed || !client.isReady()) {
      render();
      return;
    }
    const current = reads.begin();
    try {
      const [records, references, worldIds, mutedIds] = await Promise.all([
        client.listBiographies(),
        client.listRuinBiographyReferences(),
        client.listWorldSettingBiographyIds(),
        client.listMutedBiographyIds(),
      ]);
      if (!current()) return;
      state.records = records; state.ruinReferences = references; state.worldSettingIds = worldIds; state.mutedIds = mutedIds;
      const available = visibleBiographyItems(state.records, state.query);
      const awaitingNarrative = revealAwaitingNarrative
        ? available.find(item => item.record.status === 'validated')
        : undefined;
      revealAwaitingNarrative = false;
      if (awaitingNarrative) {
        state.selectedKey = awaitingNarrative.record.key;
        state.open = true;
      } else if (!available.some(item => item.record.key === state.selectedKey)) {
        state.selectedKey = available[0]?.record.key ?? '';
        state.open = false;
      }
      state.error = '';
    } catch (error) {
      if (!current()) return;
      state.error = error instanceof Error ? error.message : String(error);
    }
    render();
  }

  function render(): void {
    if (state.disposed) return;
    const restore = preserveDomState(root);
    const available = items();
    const selected = selectedItem();
    root.innerHTML = `
      <style>${biographyCss}\n${courtModuleCss}${options.embedded ? courtSheets(root, 'library') : ''}</style>
      <section class="workbench" data-theme="${theme}"
        ${options.embedded ? 'data-embedded' : ''}>
        ${options.embedded ? '' : `<header class="page-head">
          <div>
            <h1>传记书库</h1>
            <p>按当前聊天收纳传记全文，并参与谱系与墟境检索</p>
          </div>
        </header>`}
        <section class="library-shell">
          <header class="library-head">
            <div class="library-title">
              <span class="library-icon" aria-hidden="true">▣</span>
              <strong>虚嗣王庭传记书库</strong>
              <span>全文保存在当前聊天资料库</span>
            </div>
            <small>右键管理传记 · 选中后先查看封面</small>
          </header>
          <div class="library-layout">
            <aside class="shelf">
              <header class="shelf-head">
                <small>ARCHIVE SHELF · ${String(available.length).padStart(2, '0')}</small>
                <h2>藏书目录</h2>
              </header>
              <form class="trace-composer" data-biography-form>
                <input
                  type="text"
                  data-biography-directive
                  value="${escapeAttribute(state.directive)}"
                  placeholder="输入人物、地点或器物（可附方向）"
                  aria-label="寻根溯源目标"
                  ${state.generating ? 'disabled' : ''}
                >
                <button type="submit" data-generate-biography ${state.generating || !state.directive.trim() ? 'disabled' : ''}>
                  ${state.generating ? '整理史料中…' : '发起寻根溯源'}
                </button>
              </form>
              <label class="search-field">
                <span aria-hidden="true">⌕</span>
                <input type="search" value="${escapeAttribute(state.query)}" placeholder="检索传记" aria-label="检索传记">
              </label>
              <div class="book-list">
                ${available.map(item => renderBookTab(
                  item,
                  item.record.key === selected?.record.key,
                  isRuinReference(item.record.key),
                  isWorldSetting(item.record),
                  isMuted(item.record),
                )).join('')}
              </div>
              <footer class="shelf-foot">显示 ${available.length} 份档案 · 按最近更新排序</footer>
            </aside>
            <main class="codex-stage">
              ${renderAlchemyNotice()}
              ${renderGenerationOverlay(state.status)}
              ${renderCodexStage(selected, state.error, state.open)}
            </main>
          </div>
        </section>
        ${renderContextMenu(
          state.contextMenu,
          state.ruinReferences,
          state.records,
          state.worldSettingIds,
          state.mutedIds,
          client.isReady() && Boolean(client.facade().alchemy),
          collectingCausality,
        )}
      </section>
    `;
    bindEvents();
    if (options.embedded) {
      attachMoreActions(root, '.book-tab');
      addWindowTracery(root, '.codex-page-inner .opening');
    }
    restore();
  }

  function bindEvents(): void {
    const directiveInput = root.querySelector<HTMLInputElement>('[data-biography-directive]');
    const submitButton = root.querySelector<HTMLButtonElement>('[data-generate-biography]');
    directiveInput?.addEventListener('input', event => {
      state.directive = (event.currentTarget as HTMLInputElement).value;
      if (submitButton) submitButton.disabled = state.generating || !state.directive.trim();
    });
    root.querySelector<HTMLFormElement>('[data-biography-form]')
      ?.addEventListener('submit', async event => {
        event.preventDefault();
        const target = state.directive.trim();
        if (!target || state.generating) return;
        const context = client.contextRevision();
        const current = () => !state.disposed && context === client.contextRevision();
        state.generating = true;
        state.error = '';
        render();
        try {
          const created = await client.generateBiography(target);
          if (!current()) return;
          state.directive = '';
          state.selectedKey = created.key;
          state.open = true;
          await refresh();
        } catch (error) {
          if (!current()) return;
          state.error = error instanceof Error ? error.message : String(error);
        } finally {
          if (current()) {
            state.generating = false;
            render();
          }
        }
      });

    root.querySelector<HTMLInputElement>('.search-field input')
      ?.addEventListener('input', event => {
        state.query = (event.currentTarget as HTMLInputElement).value;
        const available = items();
        if (!available.some(item => item.record.key === state.selectedKey)) {
          state.selectedKey = available[0]?.record.key ?? '';
          state.open = false;
        }
        renderLibraryContent();
      });

    bindLibraryContentEvents();
  }

  function renderLibraryContent(): void {
    const restore = preserveDomState(root);
    const available = items();
    const selected = selectedItem();
    const bookList = root.querySelector<HTMLElement>('.book-list');
    const codexStage = root.querySelector<HTMLElement>('.codex-stage');
    if (!bookList || !codexStage) return;

    bookList.innerHTML = available
      .map(item => renderBookTab(
        item,
        item.record.key === selected?.record.key,
        isRuinReference(item.record.key),
        isWorldSetting(item.record),
        isMuted(item.record),
      ))
      .join('');
    codexStage.innerHTML = `${renderAlchemyNotice()}${renderGenerationOverlay(state.status)}${renderCodexStage(
      selected,
      state.error,
      state.open,
    )}`;
    bindLibraryContentEvents();
    if (options.embedded) {
      attachMoreActions(root, '.book-tab');
      addWindowTracery(root, '.codex-page-inner .opening');
    }
    restore();
  }

  function isRuinReference(recordKey: string): boolean {
    return state.ruinReferences.some(reference => reference.recordKey === recordKey);
  }

  function isWorldSetting(record: BiographyRecord): boolean {
    return state.worldSettingIds.includes(record.biographyId) || state.worldSettingIds.includes(record.key);
  }

  function isMuted(record: BiographyRecord): boolean {
    return state.mutedIds.includes(record.biographyId) || state.mutedIds.includes(record.key);
  }

  function renderAlchemyNotice(): string {
    if (!alchemyNotice) return '';
    return `<div class="alchemy-notice" role="status">${escapeHtml(alchemyNotice)}</div>`;
  }

  function bindLibraryContentEvents(): void {
    root.querySelector<HTMLButtonElement>('[data-collect-biography-causality]')?.addEventListener('click', async event => {
      event.stopPropagation();
      const key = (event.currentTarget as HTMLButtonElement).dataset.collectBiographyCausality;
      const backend = client.isReady() ? client.facade().alchemy : undefined;
      if (!key || !backend || collectingCausality) return;
      const context = client.contextRevision();
      const current = () => !state.disposed && context === client.contextRevision();
      state.contextMenu = null;
      collectingCausality = true;
      alchemyNotice = '正在收藏传记因果…';
      render();
      try {
        let offset = 0;
        let source;
        // The source service owns its hash and pagination; a biography record hash
        // is not necessarily the extraction source hash.
        while (current()) {
          const page = await backend.listSources('biography', offset);
          if (!current()) return;
          source = page.find(item => item.id === key);
          if (source || page.length === 0) break;
          offset += page.length;
          if (offset > state.records.length) break;
        }
        if (!source) throw new Error('这份传记已变化或不在当前材料列表，请刷新书库后重试');
        const collection = await backend.collect({ kind: 'biography', id: source.id, hash: source.hash });
        if (!current()) return;
        alchemyNotice = '完整原文已收藏，可前往因果炼金直接拆解因果卡';
        options.onAlchemyCollection?.(collection.key);
      } catch (cause) {
        if (current()) alchemyNotice = cause instanceof Error ? cause.message : String(cause);
      } finally {
        if (current()) { collectingCausality = false; render(); }
      }
    });
    root.querySelectorAll<HTMLButtonElement>('[data-book-key]').forEach(button => {
      button.addEventListener('click', () => {
        state.selectedKey = button.dataset.bookKey ?? '';
        state.open = false;
        state.error = '';
        renderLibraryContent();
      });
      button.addEventListener('contextmenu', event => {
        event.preventDefault();
        const position = {
          recordKey: button.dataset.bookKey ?? '',
          x: event.clientX,
          y: event.clientY,
        };
        state.contextMenu = position;
        render();
        const menu = root.querySelector<HTMLElement>('[data-biography-menu]');
        if (menu) {
          const { width, height } = menu.getBoundingClientRect();
          position.x = Math.max(8, Math.min(position.x, window.innerWidth - width - 8));
          position.y = Math.max(8, Math.min(position.y, window.innerHeight - height - 8));
          menu.style.left = `${position.x}px`;
          menu.style.top = `${position.y}px`;
        }
      });
    });

    root.querySelector<HTMLButtonElement>('[data-toggle-ruin-reference]')
      ?.addEventListener('click', async event => {
        event.stopPropagation();
        const recordKey = (event.currentTarget as HTMLButtonElement)
          .dataset.toggleRuinReference;
        if (!recordKey) return;
        const context = client.contextRevision();
        const current = () => !state.disposed && context === client.contextRevision();
        reads.invalidate();
        state.contextMenu = null;
        try {
          const references = await client.toggleBiographyRuinReference(recordKey);
          if (!current()) return;
          reads.invalidate();
          state.ruinReferences = references;
          state.error = '';
        } catch (error) {
          if (!current()) return;
          state.error = error instanceof Error ? error.message : String(error);
        }
        render();
      });

    root.querySelector<HTMLButtonElement>('[data-toggle-world-setting]')
      ?.addEventListener('click', async event => {
        event.stopPropagation();
        const recordKey = (event.currentTarget as HTMLButtonElement)
          .dataset.toggleWorldSetting;
        if (!recordKey) return;
        const context = client.contextRevision();
        const current = () => !state.disposed && context === client.contextRevision();
        reads.invalidate();
        state.contextMenu = null;
        try {
          const next = await client.toggleWorldSettingBiography(recordKey);
          if (!current()) return;
          reads.invalidate();
          state.worldSettingIds = next;
          const targetRecord = state.records.find(item => item.key === recordKey);
          if (targetRecord && (next.includes(targetRecord.biographyId) || next.includes(targetRecord.key))) {
            state.mutedIds = state.mutedIds.filter(id => id !== targetRecord.biographyId && id !== targetRecord.key);
          }
          state.error = '';
        } catch (error) {
          if (!current()) return;
          state.error = error instanceof Error ? error.message : String(error);
        }
        render();
      });

    root.querySelector<HTMLButtonElement>('[data-toggle-muted]')
      ?.addEventListener('click', async event => {
        event.stopPropagation();
        const recordKey = (event.currentTarget as HTMLButtonElement)
          .dataset.toggleMuted;
        if (!recordKey) return;
        const context = client.contextRevision();
        const current = () => !state.disposed && context === client.contextRevision();
        reads.invalidate();
        state.contextMenu = null;
        try {
          const next = await client.toggleMutedBiography(recordKey);
          if (!current()) return;
          reads.invalidate();
          state.mutedIds = next;
          const targetRecord = state.records.find(item => item.key === recordKey);
          if (targetRecord && (next.includes(targetRecord.biographyId) || next.includes(targetRecord.key))) {
            state.worldSettingIds = state.worldSettingIds.filter(id => id !== targetRecord.biographyId && id !== targetRecord.key);
          }
          state.error = '';
        } catch (error) {
          if (!current()) return;
          state.error = error instanceof Error ? error.message : String(error);
        }
        render();
      });

    root.querySelector('[data-close-biography-menu]')?.addEventListener('click', () => {
      state.contextMenu = null;
      render();
    });

    root.querySelector<HTMLButtonElement>('[data-delete-biography]')
      ?.addEventListener('click', async event => {
        event.stopPropagation();
        const recordKey = (event.currentTarget as HTMLButtonElement)
          .dataset.deleteBiography;
        if (!recordKey || !window.confirm('确定从当前聊天的传记书库中删除这本传记吗？')) {
          return;
        }
        state.contextMenu = null;
        const context = client.contextRevision();
        reads.invalidate();
        await client.deleteBiography(recordKey);
        if (state.disposed || context !== client.contextRevision()) return;
        if (state.selectedKey === recordKey) state.selectedKey = '';
        await refresh();
      });

    root.querySelector<HTMLElement>('[data-biography-menu]')?.addEventListener('keydown', event => {
      if ((event as KeyboardEvent).key === 'Escape' && state.contextMenu) {
        state.contextMenu = null;
        render();
      }
    });

    const openButton = root.querySelector<HTMLButtonElement>('[data-open-book]');
    const openBook = () => {
      state.open = true;
      root.querySelector<HTMLElement>('.codex-book')?.classList.add('open');
    };
    openButton?.addEventListener('click', openBook);

    const closeButton = root.querySelector<HTMLButtonElement>('[data-close-book]');
    const closeBook = () => {
      state.open = false;
      renderLibraryContent();
    };
    closeButton?.addEventListener('pointerup', event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeBook();
    });
    closeButton?.addEventListener('click', event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeBook();
    });
  }

  render();
  void refresh();

  return {
    refresh,
    setTheme(nextTheme) {
      theme = nextTheme;
      root.querySelector<HTMLElement>('.workbench')
        ?.setAttribute('data-theme', nextTheme);
    },
    setAppearance(appearance) {
      theme = appearance.mode;
      applyAppearance(host, appearance);
      root.querySelector<HTMLElement>('.workbench')
        ?.setAttribute('data-theme', appearance.mode);
    },
    dispose() {
      state.disposed = true;
      reads.dispose(); offContext();
      offStatus();
      offReady();
      offDataChanged();
      host.remove();
    },
  };
}

function renderBookTab(
  item: BiographyShelfItem,
  selected: boolean,
  ruinReference: boolean,
  worldSetting: boolean,
  muted: boolean,
): string {
  return `
    <button class="book-tab${selected ? ' active' : ''}${ruinReference ? ' referenced' : ''}${muted ? ' is-muted' : ''}" type="button" data-book-key="${escapeAttribute(item.record.key)}">
      <span class="book-accent" style="--book-accent:${item.accent}" aria-hidden="true"></span>
      <span class="book-tab-copy">
        <strong>${escapeHtml(item.title)}</strong>
        <small>${escapeHtml(item.record.biography.stages.length.toString())}卷${item.metadata[0] ? ` · ${escapeHtml(item.metadata[0])}` : ''}${item.record.status === 'validated' ? ' · 待正文归档' : ''}</small>
      </span>
      ${(muted || worldSetting || ruinReference) ? `<span class="book-tab-badges">
        ${muted ? '<span class="reference-badge muted-badge">红灯禁用</span>' : ''}
        ${worldSetting ? '<span class="reference-badge">主世界</span>' : ''}
        ${ruinReference ? '<span class="reference-badge">墟境参考</span>' : ''}
      </span>` : ''}
    </button>
  `;
}

function renderContextMenu(
  menu: BiographyState['contextMenu'],
  references: RuinBiographyReference[],
  records: BiographyRecord[],
  worldSettingIds: string[],
  mutedIds: string[],
  alchemyAvailable: boolean,
  collectingCausality: boolean,
): string {
  if (!menu) return '';
  const selected = references.some(reference => reference.recordKey === menu.recordKey);
  const record = records.find(item => item.key === menu.recordKey);
  if (!record) return '';
  const inWorld = worldSettingIds.includes(record.biographyId) || worldSettingIds.includes(record.key);
  const muted = mutedIds.includes(record.biographyId) || mutedIds.includes(record.key);
  const title = record.biography.target.name || '未命名传记';
  const statusLabel = record.status !== 'committed'
    ? '待正文归档'
    : muted
      ? '红灯禁用'
      : inWorld
        ? '主世界常驻（蓝灯）'
        : '绿灯关键词触发';
  const subtitle = `${record.biography.stages.length} 卷 · ${statusLabel}`;
  return `<div class="biography-context-menu-shade" data-close-biography-menu></div>
    <div class="biography-context-menu" role="menu" aria-labelledby="bio-context-menu-title" data-biography-menu
      style="left:${menu.x}px;top:${menu.y}px">
      <div class="biography-context-menu-heading" role="presentation">
        <strong id="bio-context-menu-title">${escapeHtml(title)}</strong>
        <span>${escapeHtml(subtitle)}</span>
      </div>
      <div class="biography-context-menu-actions" role="group">
        <button type="button" role="menuitem" data-collect-biography-causality="${escapeAttribute(menu.recordKey)}" ${collectingCausality || !alchemyAvailable ? 'disabled' : ''}>
          ${collectingCausality ? '正在收藏因果…' : '收藏此传记因果'}
        </button>
        <button type="button" role="menuitem" data-toggle-ruin-reference="${escapeAttribute(menu.recordKey)}">
          ${selected ? '移出墟境参考' : '加入墟境参考'}
        </button>
        ${record.status === 'committed' ? `<button type="button" role="menuitem" data-toggle-world-setting="${escapeAttribute(menu.recordKey)}">
          ${inWorld ? '移出主世界设定' : '纳入主世界设定'}
        </button>
        <button type="button" role="menuitem" class="${muted ? 'is-muted-active' : ''}" data-toggle-muted="${escapeAttribute(menu.recordKey)}">
          ${muted ? '解除红灯（恢复触发）' : '设为红灯（禁止触发）'}
        </button>` : ''}
      </div>
      <div class="biography-context-menu-danger" role="group">
        <button type="button" role="menuitem" class="danger" data-delete-biography="${escapeAttribute(menu.recordKey)}">
          删除传记
        </button>
      </div>
    </div>`;
}

function renderCodexStage(
  selected: BiographyShelfItem | null,
  error: string,
  open: boolean,
): string {
  if (error) return `<div class="empty-state error">${escapeHtml(error)}</div>`;
  if (selected) return renderCodex(selected, open);
  return '<div class="empty-state"><strong>尚无传记</strong><span>在左侧输入人物、地点或器物并点击「发起寻根溯源」，典籍会直接收录于此。</span></div>';
}

function renderCodex(
  item: BiographyShelfItem,
  open: boolean,
): string {
  const biography = item.record.biography;
  return `
    <article class="codex-book${open ? ' open' : ''}">
      <section class="codex-cover">
        <div class="cover-content">
          <small>ROOT TRACE · SERPENT BIOGRAPHY</small>
          <h2>${escapeHtml(item.title)}</h2>
          <p>${escapeHtml(item.subtitle)}</p>
          <div class="cover-tags">
            ${item.metadata.map(tag => `<span>${escapeHtml(tag)}</span>`).join('')}
          </div>
          <button type="button" data-open-book><span aria-hidden="true">▤</span> 展开王庭典籍</button>
        </div>
      </section>
      <button class="codex-close" type="button" data-close-book aria-label="返回传记封面">×</button>
      <section class="codex-spread" aria-label="${escapeAttribute(item.title)}正文">
        <div class="codex-page">
          <div class="codex-page-inner">
            <section class="opening">
              <span>ORIGIN · 起源</span>
              <h2>${escapeHtml(biography.origin.title)}</h2>
              <p>${escapeHtml(biography.origin.content)}</p>
            </section>
            <div class="chapters">
              ${biography.stages.map((stage, index) => `
                <details class="chapter" data-chapter-key="${escapeHtml(`${item.record.key}:${index}`)}">
                  <summary>
                    <span>${escapeHtml(stage.title)} · ${escapeHtml(stageTypeLabel(stage.type))}</span>
                    <small>${escapeHtml(stage.span)}</small>
                    <i aria-hidden="true"></i>
                  </summary>
                  <div class="chapter-body">
                    <p>${escapeHtml(stage.content)}</p>
                  </div>
                </details>
              `).join('')}
            </div>
            <div class="present-divider"><span>PRESENT · 现世续章</span></div>
            <section class="present">
              <span>STATUS · 现状</span>
              <h2>${escapeHtml(biography.status.title)}</h2>
              <p>${escapeHtml(biography.status.content)}</p>
            </section>
            <section class="biography-summary">
              <h3>传记总结</h3>
              <p>${escapeHtml(biography.summary)}</p>
            </section>
          </div>
        </div>
      </section>
    </article>
  `;
}

function stageTypeLabel(type: 'stable' | 'transition' | 'turbulent'): string {
  if (type === 'stable') return '稳定期';
  if (type === 'transition') return '过渡期';
  return '动荡期';
}

function renderGenerationOverlay(status: WorkbenchStatusDetail | null): string {
  if (!isBiographyGenerating(status)) return '';
  return `
    <div class="biography-generation-overlay" role="status" aria-live="polite">
      <span class="biography-generation-spinner" aria-hidden="true"></span>
      <div>
        <strong class="eyon-voice">伊雍正在整理史料</strong>
        <small>${escapeHtml(status?.detail || '正在检索正文、世界书与既有典藏')}</small>
      </div>
    </div>`;
}

function isBiographyGenerating(status: WorkbenchStatusDetail | null): boolean {
  if (!status || status.taskType !== 'biography') return false;
  return status.phase === 'running' || status.phase === 'retrying'
    ? status.status !== 'awaiting_narrative'
    : false;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function escapeAttribute(value: string): string {
  return escapeHtml(value);
}
