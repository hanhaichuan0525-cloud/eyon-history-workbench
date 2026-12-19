import { courtSheets } from './eclipse/sheets.ts';
import { addWindowTracery, attachMoreActions } from './eclipse/interactions.ts';
import type {
  GenealogyCharacterOption,
  WorkbenchStatusDetail,
} from '../runtime/facade.ts';
import type { GenealogyNode } from '../schemas/genealogy.ts';
import { genealogyDisplayDates, genealogyEdgeDescription, genealogyFamilyView, genealogyMilestone,
  genealogyRelationText, hasOriginFamily, lineageKindLabels, type GenealogyFamilyTrack } from '../core/genealogyIdentity.ts';
import { genealogyUnitLabel } from '../core/genealogyLocalView.ts';
import { genealogyBelongsToCharacter, type GenealogyRecord } from '../storage/genealogies.ts';
import {
  resolveExplicitLampMode,
  ruinCharacterReferenceIdentity,
  type MemoryLampMode,
  type RuinSelectedCharacter,
  type WorldSettingGenealogyRef,
  type WorldSettingGenealogyTreeRef,
} from '../storage/ruinReferences.ts';
import { WorkbenchUiClient } from './workbenchClient.ts';
import { preserveDomState, ViewRefreshGuard } from './viewRefresh.ts';
import genealogyCss from './genealogyWorkbench.css?raw';
import { applyAppearance, courtModuleCss, type WorkbenchAppearance } from './appearance.ts';
import { installScrollPan } from './scrollPan.ts';
import {
  createGenealogyBoardConnectors,
  createGenealogyBoardLayout,
  displayGenealogyDateLabel,
  type GenealogyBoardLayout,
} from './genealogyLayout.ts';

export interface GenealogyWorkbenchHandle {
  refresh(): Promise<void>;
  setTheme(theme: 'dark' | 'light'): void;
  setAppearance(appearance: WorkbenchAppearance): void;
  dispose(): void;
}

export interface GenealogyWorkbenchOptions {
  theme?: 'dark' | 'light';
  embedded?: boolean;
}

interface GenealogyState {
  characters: GenealogyCharacterOption[];
  records: GenealogyRecord[];
  ruinReferences: RuinSelectedCharacter[];
  worldSettingNodes: WorldSettingGenealogyRef[];
  worldSettingTrees: WorldSettingGenealogyTreeRef[];
  memoryLampModes: Record<string, MemoryLampMode>;
  selectedMvuId: string;
  identityByCharacter: Map<string, { kind: keyof typeof lineageKindLabels; note: string }>;
  selectedNodeId: string;
  inspectorOpen: boolean;
  focusHighlight: boolean;
  configExpanded: boolean | null;
  familyTracks: Map<string, GenealogyFamilyTrack>;
  contextMenu: { nodeId: string; x: number; y: number } | null;
  ancestors: number;
  descendants: number;
  maxPerGeneration: number;
  depthByCharacter: Map<string, {
    ancestors: number;
    descendants: number;
    maxPerGeneration: number;
  }>;
  zoom: number;
  busy: boolean;
  busyCharacterId: string;
  status: WorkbenchStatusDetail | null;
  error: string;
  disposed: boolean;
}

export function mountGenealogyWorkbench(
  container: HTMLElement,
  client = new WorkbenchUiClient(),
  options: GenealogyWorkbenchOptions = {},
): GenealogyWorkbenchHandle {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  const stopScrollPan = installScrollPan(root, '[data-board-scroll]', 'both');
  container.replaceChildren(host);
  let theme = options.theme ?? 'light';

  let configuredDepth = client.isReady()
    ? client.facade().getSettings().genealogyDepth
    : { ancestors: 4, descendants: 3, maxPerGeneration: 4 };
  const state: GenealogyState = {
    characters: [],
    records: [],
    ruinReferences: [],
    worldSettingNodes: [],
    worldSettingTrees: [],
    memoryLampModes: {},
    selectedMvuId: '',
    identityByCharacter: new Map(),
    selectedNodeId: '',
    inspectorOpen: false,
    focusHighlight: false,
    configExpanded: null,
    familyTracks: new Map(),
    contextMenu: null,
    ancestors: configuredDepth.ancestors,
    descendants: configuredDepth.descendants,
    maxPerGeneration: configuredDepth.maxPerGeneration,
    depthByCharacter: new Map(),
    zoom: 1,
    busy: false,
    busyCharacterId: '',
    status: null,
    error: '',
    disposed: false,
  };
  const offStatus = client.onStatus(detail => {
    if (detail.taskType === 'butterfly' && detail.phase === 'success') void refresh();
    if (detail.taskType !== 'genealogy') return;
    if (detail.phase === 'cancelled') {
      mutations.invalidate(); refreshEpoch += 1;
      state.busy = false; state.busyCharacterId = '';
    }
    if (
      state.busyCharacterId
      && state.busyCharacterId !== state.selectedMvuId
    ) return;
    state.status = detail;
    if (detail.phase === 'error') state.error = detail.detail;
    if (!detail.request) render();
  });
  const offReady = client.onReady(() => {
    configuredDepth = client.facade().getSettings().genealogyDepth;
    void refresh();
  });
  const offContext = client.onContextChanged(() => {
    mutations.invalidate();
    refreshEpoch += 1; state.characters = []; state.records = []; state.ruinReferences = [];
    state.worldSettingNodes = []; state.worldSettingTrees = []; state.memoryLampModes = {};
    state.selectedMvuId = ''; state.selectedNodeId = ''; state.inspectorOpen = false;
    state.focusHighlight = false; state.configExpanded = null; state.familyTracks.clear();
    state.identityByCharacter.clear(); state.depthByCharacter.clear(); state.contextMenu = null;
    state.busy = false; state.busyCharacterId = ''; state.status = null; state.error = ''; render();
  });
  const offDataChanged = options.embedded ? () => {} : client.onDataChanged(detail => {
    if (detail.views.includes('genealogy')) void refresh();
  });
  let refreshEpoch = 0;
  const mutations = new ViewRefreshGuard(() => client.contextRevision());
  const changeDepth = (button: HTMLButtonElement): void => {
    if (button.disabled) return;
    const key = button.dataset.stepper as
      | 'ancestors'
      | 'descendants'
      | 'maxPerGeneration';
    const delta = Number(button.dataset.delta);
    const limits = key === 'ancestors'
      ? { min: 1, max: 8 }
      : key === 'descendants'
        ? { min: 0, max: 6 }
        : { min: 1, max: 7 };
    if (!Number.isFinite(delta)) return;

    state[key] = clamp(state[key] + delta, limits.min, limits.max);
    const character = selectedCharacter();
    if (character) {
      state.depthByCharacter.set(character.mvuId, {
        ancestors: state.ancestors,
        descendants: state.descendants,
        maxPerGeneration: state.maxPerGeneration,
      });
    }
    if (client.isReady()) {
      client.setGenealogyDepth(
        state.ancestors,
        state.descendants,
        state.maxPerGeneration,
      );
    }
    render();
  };
  const onPersistentClick = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>('[data-stepper]');
    if (!button || !root.contains(button)) return;
    event.preventDefault();
    event.stopPropagation();
    changeDepth(button);
  };
  root.addEventListener('click', onPersistentClick);

  function selectedCharacter(): GenealogyCharacterOption | null {
    return state.characters.find(item => item.mvuId === state.selectedMvuId)
      ?? state.characters[0]
      ?? null;
  }

  function selectedRecord(): GenealogyRecord | null {
    const character = selectedCharacter();
    if (!character) return null;
    return newestRecordForCharacter(state.records, character);
  }

  function restoreDepthForCharacter(
    character: GenealogyCharacterOption | null,
  ): void {
    if (!character) return;
    const identityRecord = newestRecordForCharacter(state.records, character);
    if (!state.identityByCharacter.has(character.mvuId) && identityRecord) {
      state.identityByCharacter.set(character.mvuId, {
        kind: identityRecord.input.lineageKind ?? 'auto', note: identityRecord.input.identityNote ?? '',
      });
    }
    const saved = state.depthByCharacter.get(character.mvuId);
    if (saved) {
      state.ancestors = saved.ancestors;
      state.descendants = saved.descendants;
      state.maxPerGeneration = saved.maxPerGeneration;
      return;
    }
    const record = newestRecordForCharacter(state.records, character);
    const depth = record?.result.depth ?? configuredDepth;
    state.ancestors = depth.ancestors;
    state.descendants = depth.descendants;
    state.maxPerGeneration = depth.maxPerGeneration;
    state.depthByCharacter.set(character.mvuId, { ...depth });
  }

  function selectedNode(record: GenealogyRecord | null): GenealogyNode | null {
    if (!record) return null;
    return record.result.nodes.find(node => node.id === state.selectedNodeId)
      ?? record.result.nodes.find(node => node.isFocus)
      ?? record.result.nodes[0]
      ?? null;
  }

  async function refresh(): Promise<void> {
    if (state.disposed) return;
    if (!client.isReady()) {
      state.error = '伊雍历史工作台尚未完成初始化';
      render();
      return;
    }
    const epoch = ++refreshEpoch;
    const context = client.contextRevision();
    state.error = '';
    try {
      const [characters, records, ruinReferences, worldSettingNodes, worldSettingTrees, memoryLampModes] = await Promise.all([
        client.listGenealogyCharacters(),
        client.listGenealogies(),
        client.listRuinCharacterReferences(),
        client.listWorldSettingGenealogyNodes(),
        client.listWorldSettingGenealogyTrees(),
        client.listMemoryLampModes(),
      ]);
      if (state.disposed || epoch !== refreshEpoch || context !== client.contextRevision()) return;
      state.characters = characters;
      state.records = records;
      state.ruinReferences = ruinReferences;
      state.worldSettingNodes = worldSettingNodes;
      state.worldSettingTrees = worldSettingTrees;
      state.memoryLampModes = memoryLampModes;
      if (!characters.some(item => item.mvuId === state.selectedMvuId)) {
        state.selectedMvuId = characters[0]?.mvuId ?? '';
      }
      restoreDepthForCharacter(selectedCharacter());
      const record = selectedRecord();
      if (!record?.result.nodes.some(node => node.id === state.selectedNodeId)) {
        state.selectedNodeId = record?.result.nodes.find(node => node.isFocus)?.id ?? record?.result.nodes[0]?.id ?? '';
      }
    } catch (error) {
      if (epoch !== refreshEpoch || context !== client.contextRevision()) return;
      state.error = error instanceof Error ? error.message : String(error);
    } finally {
      if (!state.disposed && epoch === refreshEpoch && context === client.contextRevision()) render();
    }
  }

  async function toggleRuinReference(
    record: GenealogyRecord,
    nodeId: string,
  ): Promise<void> {
    const context = client.contextRevision();
    const current = () => !state.disposed && context === client.contextRevision();
    refreshEpoch += 1;
    state.contextMenu = null;
    state.error = '';
    render();
    try {
      const references = await client.toggleGenealogyNodeRuinReference(
        record.key,
        nodeId,
      );
      if (!current()) return;
      refreshEpoch += 1;
      state.ruinReferences = references;
    } catch (error) {
      if (!current()) return;
      state.error = error instanceof Error ? error.message : String(error);
    }
    render();
  }

  async function toggleWorldSetting(
    record: GenealogyRecord,
    nodeId: string,
  ): Promise<void> {
    const context = client.contextRevision();
    const current = () => !state.disposed && context === client.contextRevision();
    const lampKey = `genealogy:${record.key}::${nodeId}`;
    const wasIncluded = genealogyNodeLamp(record.key, nodeId, state) !== 'red';
    const inTree = state.worldSettingTrees.some(item => item.recordKey === record.key);
    refreshEpoch += 1;
    state.contextMenu = null;
    state.error = '';
    render();
    try {
      const next = await client.toggleWorldSettingGenealogyNode(record.key, nodeId);
      if (!current()) return;
      refreshEpoch += 1;
      state.worldSettingNodes = next;
      const nextModes = { ...state.memoryLampModes };
      if (!wasIncluded) nextModes[lampKey] = 'green';
      else if (inTree) nextModes[lampKey] = 'red';
      else delete nextModes[lampKey];
      state.memoryLampModes = nextModes;
    } catch (error) {
      if (!current()) return;
      state.error = error instanceof Error ? error.message : String(error);
    }
    render();
  }

  async function toggleTreeWorldSetting(record: GenealogyRecord): Promise<void> {
    const context = client.contextRevision();
    const current = () => !state.disposed && context === client.contextRevision();
    refreshEpoch += 1;
    state.contextMenu = null;
    state.error = '';
    render();
    try {
      const next = await client.toggleWorldSettingGenealogyTree(record.key);
      if (!current()) return;
      refreshEpoch += 1;
      state.worldSettingTrees = next;
    } catch (error) {
      if (!current()) return;
      state.error = error instanceof Error ? error.message : String(error);
    }
    render();
  }

  async function clearCharacterGenealogy(): Promise<void> {
    const character = selectedCharacter();
    if (!character || state.busy || !selectedRecord()) return;
    if (!window.confirm(`清空「${character.name}」在当前聊天中的全部谱系记录？\n\n其谱系人物的墟境参考也会移除；其他人物、MVU、已生成史稿与历史档案不受影响。`)) return;
    const current = mutations.begin();
    refreshEpoch += 1;
    state.busy = true; state.busyCharacterId = character.mvuId;
    state.status = { status: 'clearing_genealogy', detail: '正在清空此人物的谱系' };
    state.contextMenu = null; state.error = ''; render();
    try {
      const result = await client.clearCharacterGenealogy(character.mvuId);
      if (!current()) return;
      refreshEpoch += 1;
      const deleted = new Set(result.recordKeys);
      for (const record of state.records) if (deleted.has(record.key)) state.familyTracks.delete(record.requestId);
      state.records = state.records.filter(record => !deleted.has(record.key));
      state.ruinReferences = result.references;
      state.worldSettingNodes = state.worldSettingNodes.filter(item => !deleted.has(item.recordKey));
      state.worldSettingTrees = state.worldSettingTrees.filter(item => !deleted.has(item.recordKey));
      state.memoryLampModes = Object.fromEntries(
        Object.entries(state.memoryLampModes).filter(
          ([key]) => ![...deleted].some(recKey => key.startsWith(`genealogy:${recKey}::`)),
        ),
      );
      if (state.selectedMvuId === character.mvuId) {
        state.selectedNodeId = '';
        state.inspectorOpen = false;
        state.focusHighlight = false;
        state.configExpanded = null;
      }
      state.status = { status: 'genealogy_cleared', detail: '此人物的谱系已清空' };
    } catch (error) {
      if (!current()) return;
      state.error = error instanceof Error ? error.message : String(error);
    } finally {
      if (!current()) return;
      state.busy = false; state.busyCharacterId = ''; render();
    }
  }

  async function generate(): Promise<void> {
    const character = selectedCharacter();
    if (!character || state.busy) return;
    const current = mutations.begin();
    refreshEpoch += 1;
    const generationCharacterId = character.mvuId;
    const generationDepth = {
      ancestors: state.ancestors,
      descendants: state.descendants,
      maxPerGeneration: state.maxPerGeneration,
    };
    state.busy = true;
    state.busyCharacterId = generationCharacterId;
    state.error = '';
    state.status = {
      status: 'generating_genealogy',
      detail: '伊雍正在梳理宗脉',
    };
    render();
    try {
      client.setGenealogyDepth(
        generationDepth.ancestors,
        generationDepth.descendants,
        generationDepth.maxPerGeneration,
      );
      const record = await client.generateGenealogy({
        focusCharacter: {
          mvuId: character.mvuId,
          name: character.name,
          aliases: character.aliases,
        },
        depth: generationDepth,
        lineageKind: state.identityByCharacter.get(character.mvuId)?.kind ?? 'auto',
        identityNote: state.identityByCharacter.get(character.mvuId)?.note ?? '',
      });
      if (!current()) return;
      refreshEpoch += 1;
      state.records = [
        ...state.records.filter(item => item.key !== record.key),
        record,
      ];
      const references = await client.listRuinCharacterReferences();
      if (!current()) return;
      refreshEpoch += 1;
      state.ruinReferences = references;
      if (state.selectedMvuId === generationCharacterId) {
        state.selectedNodeId = record.result.nodes.find(node => node.isFocus)?.id
          ?? record.result.nodes[0]?.id
          ?? '';
        state.inspectorOpen = false;
        state.focusHighlight = false;
        state.configExpanded = false;
      }
      state.status = { status: 'ready', detail: '宗族谱系已经完成' };
    } catch (error) {
      if (!current()) return;
      state.error = '谱系生成未完成，技术详情已保存到设置中的错误日志。';
      state.status = { status: 'failed', detail: state.error };
    } finally {
      if (!current()) return;
      state.busy = false;
      state.busyCharacterId = '';
      render();
    }
  }

  function render(): void {
    if (state.disposed) return;
    const restore = preserveDomState(root);
    const previousScroll = root.querySelector<HTMLElement>('[data-board-scroll]');
    const scrollLeft = previousScroll?.scrollLeft ?? 0;
    const scrollTop = previousScroll?.scrollTop ?? 0;
    const character = selectedCharacter();
    const record = selectedRecord();
    const track = record ? state.familyTracks.get(record.requestId) ?? 'body' : 'body';
    const viewRecord = record ? { ...record, result: genealogyFamilyView(record.result, track) } : null;
    const node = selectedNode(viewRecord);
    const dates = node ? genealogyDisplayDates(node, track) : null;
    const milestone = node ? genealogyMilestone(node) : null;
    const isCreation = record?.result.nodes.find(item => item.isFocus)?.identity?.lineageKind === 'creation';
    const layout = viewRecord ? createGenealogyBoardLayout(viewRecord.result) : null;
    const configOpen = state.configExpanded ?? !record;
    const showInspector = Boolean(viewRecord && node && state.inspectorOpen);
    root.innerHTML = `
      <style>${genealogyCss}\n${courtModuleCss}${options.embedded ? courtSheets(root, 'library') : ''}</style>
      <main class="genealogy-app" data-theme="${theme}">
        ${options.embedded ? '' : renderWorkingState(state)}
        <div class="genealogy-layout">
          <aside class="focus-person">
            <div class="focus-bar-main">
              <div class="focus-heading">
                <div class="large-avatar">${escapeHtml(initial(character?.name))}</div>
                <div class="focus-heading-text">
                  <span>谱系中心人物${character?.race ? ` · ${escapeHtml(character.race)}` : ''}${character?.lifeLevel ? ` · ${escapeHtml(character.lifeLevel)}` : ''}</span>
                  <h2>${escapeHtml(character?.name || '尚未选择')}</h2>
                </div>
              </div>
              <label class="field focus-character-select">
                <span class="sr-only">选择 MVU 已有角色</span>
                <select data-character aria-label="选择 MVU 已有角色">
                  ${state.characters.length
                    ? state.characters.map(item => `
                      <option value="${escapeAttribute(item.mvuId)}"
                        ${item.mvuId === character?.mvuId ? 'selected' : ''}>
                        ${escapeHtml(item.name)}
                      </option>`).join('')
                    : '<option value="">当前聊天没有可用的 MVU 人物</option>'}
                </select>
              </label>
              <div class="focus-bar-actions">
                <button type="button" class="config-toggle-button" data-toggle-config aria-expanded="${configOpen}">
                  <span>构建设定</span>
                  <small>${state.ancestors}祖·${state.descendants}后·限${state.maxPerGeneration}人</small>
                  <i aria-hidden="true">${configOpen ? '▴' : '▾'}</i>
                </button>
                <button class="primary-button" data-generate
                  ${!character || state.busy ? 'disabled' : ''}>
                  <span aria-hidden="true">⑂</span>
                  ${record ? '重新构建谱系' : '构建宗族谱系'}
                </button>
                ${record ? `<button type="button" class="clear-genealogy-button" data-clear-genealogy ${state.busy ? 'disabled' : ''}>清空此人物谱系</button>` : ''}
              </div>
            </div>
            <div class="genealogy-config" data-genealogy-config ${configOpen ? '' : 'hidden'}>
              <div class="genealogy-config-body">
                <div class="config-col-left">
                  <div class="character-brief">
                    <dl>
                      <dt>种族</dt><dd>${escapeHtml(character?.race || '未记录')}</dd>
                      <dt>身份</dt><dd>${escapeHtml(joinSummary(character?.identities))}</dd>
                      <dt>职业</dt><dd>${escapeHtml(joinSummary(character?.professions))}</dd>
                      <dt>层级</dt><dd>${escapeHtml(character?.lifeLevel || '未记录')}</dd>
                    </dl>
                  </div>
                  <label class="field">
                    <strong>身份与谱系方式</strong>
                    <select data-identity-kind ${state.busy ? 'disabled' : ''}>
                      ${Object.entries(lineageKindLabels).map(([kind, label]) => `<option value="${kind}" ${kind === (state.identityByCharacter.get(character?.mvuId ?? '')?.kind ?? 'auto') ? 'selected' : ''}>${label}</option>`).join('')}
                    </select>
                  </label>
                </div>
                <div class="config-col-right">
                  <details class="identity-supplement" data-identity-supplement open>
                    <summary>身份补充（可选）</summary>
                  <label class="field">
                    <textarea data-identity-note maxlength="240" rows="2" ${state.busy ? 'disabled' : ''}
                      placeholder="如：灵魂来自异界，保留宿主血缘；启动时间不是出生">${escapeHtml(state.identityByCharacter.get(character?.mvuId ?? '')?.note ?? '')}</textarea>
                    <small>只约束本次谱系，不修改世界书或 MVU；来源不详时保留待考。</small>
                  </label>
                  </details>
                  <div class="stepper-grid">
                    <div class="field stepper-compact">
                      <strong>${isCreation ? '源流' : '祖辈'}</strong>
                      ${renderStepper('ancestors', state.ancestors, 1, 8, false)}
                    </div>
                    <div class="field stepper-compact">
                      <strong>${isCreation ? '传承' : '后代'}</strong>
                      ${renderStepper('descendants', state.descendants, 0, 6, false)}
                    </div>
                    <div class="field stepper-compact">
                      <strong>每代上限</strong>
                      ${renderStepper('maxPerGeneration', state.maxPerGeneration, 1, 7, false)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            ${state.error ? `<p class="error-message">${escapeHtml(state.error)}</p>` : ''}
          </aside>
          <section class="kinship-shell" aria-label="宗族谱系图">
            <header class="kinship-toolbar">
              <div>
                <strong>谱系人物</strong>
                <span>${viewRecord ? `${viewRecord.result.nodes.length} 人` : '尚未构建'}</span>
              </div>
              ${(() => {
                if (!record) return '';
                const usableNodes = record.localView?.nodes ?? [];
                const treeInWorld = state.worldSettingTrees.some(item => item.recordKey === record.key);
                return `<div class="kinship-tree-actions" role="group" aria-label="整棵谱系设置">
                  <button type="button" data-toggle-tree-world aria-pressed="${treeInWorld}" ${!usableNodes.length || state.busy ? 'disabled' : ''}>
                    ${treeInWorld ? '整树移出主世界设定' : '整树纳入主世界设定'}
                  </button>
                </div>`;
              })()}
              ${record && hasOriginFamily(record.result) ? `<div class="family-switch" role="group" aria-label="选择家族">
                <button type="button" data-family-track="body" aria-pressed="${track === 'body'}">肉身家族</button>
                <button type="button" data-family-track="soul" aria-pressed="${track === 'soul'}">原身份家族</button>
              </div>` : ''}
              <div class="toolbar">
                ${viewRecord ? `<button type="button" class="inspector-toggle-button" data-toggle-inspector aria-pressed="${state.inspectorOpen}" title="${state.inspectorOpen ? '收起人物卷宗' : '展开人物卷宗'}">卷宗</button>` : ''}
                <button class="icon-button" data-zoom="-0.1" title="缩小谱系"
                  ${!record ? 'disabled' : ''}>−</button>
                <button class="icon-button" data-center title="居中当前人物"
                  ${!record ? 'disabled' : ''}>◎</button>
                <button class="icon-button" data-zoom="0.1" title="放大谱系"
                  ${!record ? 'disabled' : ''}>＋</button>
                <button class="icon-button" data-refresh title="重新读取当前变量">↻</button>
              </div>
            </header>
            ${record ? `<p class="board-pan-hint">拖动画布查看谱系 · 点击人物查看卷宗与亲缘脉络${state.focusHighlight ? ' · 点击空白处恢复全览' : ' · ◎ 回到本人'}</p>` : ''}
            <div class="kinship-workspace ${showInspector ? 'has-inspector' : ''}">
              ${viewRecord && layout
                ? renderBoard(
                  viewRecord,
                  layout,
                  state.zoom,
                  state.selectedNodeId,
                  state.focusHighlight,
                  new Set(state.ruinReferences.map(ruinCharacterReferenceIdentity)),
                  new Set(
                    (viewRecord.localView?.nodes ?? viewRecord.result.nodes)
                      .filter(item => genealogyNodeLamp(viewRecord.key, item.id, state) !== 'red')
                      .map(item => item.id),
                  ),
                  character,
                  track,
                )
                : renderEmptyState(state.characters.length > 0)}
              ${showInspector && viewRecord && node
                ? renderInspector(viewRecord, node, character, track, dates, milestone)
                : ''}
            </div>
          </section>
        </div>
        ${record ? renderContextMenu(record, state) : ''}
      </main>
    `;
    bind(layout);
    if (options.embedded) {
      attachMoreActions(root, '.kin-node');
      addWindowTracery(root, '.kinship-inspector .dossier-header');
    }
    restore();
    const nextScroll = root.querySelector<HTMLElement>('[data-board-scroll]');
    if (nextScroll) {
      nextScroll.scrollLeft = scrollLeft;
      nextScroll.scrollTop = scrollTop;
    }
  }

  function bind(layout: GenealogyBoardLayout | null): void {
    root.querySelector('[data-toggle-config]')?.addEventListener('click', () => {
      const record = selectedRecord();
      const currentlyOpen = state.configExpanded ?? !record;
      state.configExpanded = !currentlyOpen;
      render();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-family-track]').forEach(button => {
      button.addEventListener('click', () => {
        const record = selectedRecord();
        const track = button.dataset.familyTrack;
        if (!record || (track !== 'body' && track !== 'soul')) return;
        state.familyTracks.set(record.requestId, track);
        state.selectedNodeId = record.result.nodes.find(node => node.isFocus)?.id ?? '';
        state.focusHighlight = false;
        state.contextMenu = null;
        render();
        root.querySelector<HTMLButtonElement>(`[data-family-track="${track}"]`)?.focus();
        root.querySelector<HTMLButtonElement>('[data-center]')?.click();
      });
    });
    const updateIdentityDraft = (): void => {
      if (!state.selectedMvuId) return;
      const kind = root.querySelector<HTMLSelectElement>('[data-identity-kind]')?.value as keyof typeof lineageKindLabels;
      if (!Object.hasOwn(lineageKindLabels, kind)) return;
      state.identityByCharacter.set(state.selectedMvuId, {
        kind, note: root.querySelector<HTMLTextAreaElement>('[data-identity-note]')?.value.slice(0, 240) ?? '',
      });
    };
    root.querySelector('[data-identity-kind]')?.addEventListener('change', updateIdentityDraft);
    root.querySelector('[data-identity-note]')?.addEventListener('input', updateIdentityDraft);
    root.querySelector<HTMLSelectElement>('[data-character]')
      ?.addEventListener('change', event => {
        state.selectedMvuId = (event.currentTarget as HTMLSelectElement).value;
        state.contextMenu = null;
        state.inspectorOpen = false;
        state.focusHighlight = false;
        state.configExpanded = null;
        restoreDepthForCharacter(selectedCharacter());
        const record = selectedRecord();
        state.selectedNodeId = record?.result.nodes.find(node => node.isFocus)?.id
          ?? record?.result.nodes[0]?.id
          ?? '';
        render();
      });
    root.querySelector('[data-generate]')?.addEventListener('click', () => {
      void generate();
    });
    root.querySelector('[data-clear-genealogy]')?.addEventListener('click', () => {
      void clearCharacterGenealogy();
    });
    root.querySelector('[data-refresh]')?.addEventListener('click', () => {
      void refresh();
    });
    root.querySelector('[data-toggle-tree-world]')?.addEventListener('click', () => {
      const record = selectedRecord();
      if (record) void toggleTreeWorldSetting(record);
    });
    const centerOnNode = (nodeId: string): void => {
      if (!layout || !nodeId) return;
      const scroll = root.querySelector<HTMLElement>('[data-board-scroll]');
      const position = layout.positions.find(item => item.node.id === nodeId);
      if (!scroll || !position) return;
      scroll.scrollTo({
        left: Math.max(0, position.x * state.zoom - scroll.clientWidth / 2),
        top: Math.max(0, position.y * state.zoom - scroll.clientHeight / 2),
        behavior: 'smooth',
      });
    };
    const scrollInspectorIntoView = (): void => {
      const inspector = root.querySelector<HTMLElement>('.kinship-inspector');
      if (inspector && typeof inspector.scrollIntoView === 'function') {
        inspector.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    };
    root.querySelectorAll<HTMLButtonElement>('[data-node-id]').forEach(button => {
      button.addEventListener('click', () => {
        state.contextMenu = null;
        state.selectedNodeId = button.dataset.nodeId ?? '';
        state.inspectorOpen = true;
        state.focusHighlight = true;
        render();
      });
      button.addEventListener('contextmenu', event => {
        const record = selectedRecord();
        const nodeId = button.dataset.nodeId ?? '';
        const node = record?.result.nodes.find(item => item.id === nodeId);
        if (!record || !node) return;
        event.preventDefault();
        state.selectedNodeId = nodeId;
        const position = {
          nodeId,
          x: event.clientX,
          y: event.clientY,
        };
        state.contextMenu = position;
        render();
        const menu = root.querySelector<HTMLElement>('[data-genealogy-menu]');
        if (menu) {
          const { width, height } = menu.getBoundingClientRect();
          position.x = Math.max(8, Math.min(position.x, window.innerWidth - width - 8));
          position.y = Math.max(8, Math.min(position.y, window.innerHeight - height - 8));
          menu.style.left = `${position.x}px`;
          menu.style.top = `${position.y}px`;
        }
      });
    });
    root.querySelector<HTMLElement>('[data-board-scroll]')?.addEventListener('click', event => {
      if (!state.focusHighlight && !state.inspectorOpen) return;
      const target = event.target;
      if (target instanceof Element && target.closest('[data-node-id]')) return;
      state.focusHighlight = false;
      state.inspectorOpen = false;
      render();
    });
    root.querySelector('[data-toggle-inspector]')?.addEventListener('click', () => {
      state.inspectorOpen = !state.inspectorOpen;
      render();
      if (state.inspectorOpen) scrollInspectorIntoView();
    });
    root.querySelectorAll('[data-close-inspector]').forEach(el => {
      el.addEventListener('click', () => {
        state.inspectorOpen = false;
        render();
      });
    });
    root.querySelector('[data-center-selected]')?.addEventListener('click', () => {
      centerOnNode(state.selectedNodeId);
    });
    root.querySelectorAll<HTMLButtonElement>('[data-jump-node-id]').forEach(button => {
      button.addEventListener('click', () => {
        const targetId = button.dataset.jumpNodeId ?? '';
        if (!targetId) return;
        state.contextMenu = null;
        state.selectedNodeId = targetId;
        state.inspectorOpen = true;
        state.focusHighlight = true;
        render();
        centerOnNode(targetId);
      });
    });
    root.querySelector<HTMLButtonElement>('[data-toggle-ruin-reference]')
      ?.addEventListener('click', () => {
        const record = selectedRecord();
        const nodeId = state.contextMenu?.nodeId;
        if (record && nodeId) void toggleRuinReference(record, nodeId);
      });
    root.querySelector<HTMLButtonElement>('[data-toggle-world-setting]')
      ?.addEventListener('click', () => {
        const record = selectedRecord();
        const nodeId = state.contextMenu?.nodeId;
        if (record && nodeId) void toggleWorldSetting(record, nodeId);
      });
    root.querySelector('[data-close-context-menu]')?.addEventListener('click', () => {
      state.contextMenu = null;
      render();
    });
    root.querySelector('[data-genealogy-menu]')?.addEventListener('keydown', event => {
      if ((event as KeyboardEvent).key === 'Escape' && state.contextMenu) {
        state.contextMenu = null;
        render();
      }
    });
    root.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach(button => {
      button.addEventListener('click', () => {
        state.zoom = clamp(state.zoom + Number(button.dataset.zoom), 0.7, 1.3);
        render();
      });
    });
    root.querySelector('[data-center]')?.addEventListener('click', () => {
      const record = selectedRecord();
      const focus = record?.result.nodes.find(node => node.isFocus);
      if (focus) centerOnNode(focus.id);
    });
  }

  render();
  void refresh();

  return {
    refresh,
    setTheme(nextTheme) {
      theme = nextTheme;
      root.querySelector<HTMLElement>('.genealogy-app')
        ?.setAttribute('data-theme', nextTheme);
    },
    setAppearance(appearance) {
      theme = appearance.mode;
      applyAppearance(host, appearance);
      root.querySelector<HTMLElement>('.workbench')
        ?.setAttribute('data-theme', appearance.mode);
    },
    dispose() {
      mutations.dispose();
      state.disposed = true;
      refreshEpoch += 1; offContext();
      stopScrollPan();
      offStatus();
      offReady();
      offDataChanged();
      root.removeEventListener('click', onPersistentClick);
      container.replaceChildren();
    },
  };
}

function renderWorkingState(state: GenealogyState): string {
  if (!state.busy && state.status?.status !== 'failed') return '';
  const detail = state.status?.detail
    || (state.busy ? '伊雍正在梳理宗脉' : state.error);
  return `
    <aside class="working-state ${state.busy ? 'active' : 'failed'}" role="status">
      <span class="working-mark" aria-hidden="true">伊</span>
      <div><strong>${state.busy ? '王庭档案处理中' : '谱系生成未完成'}</strong>
      <p>${escapeHtml(detail)}</p></div>
    </aside>
  `;
}

function renderStepper(
  key: 'ancestors' | 'descendants' | 'maxPerGeneration',
  value: number,
  min: number,
  max: number,
  disabled: boolean,
): string {
  return `
    <div class="stepper">
      <button type="button" data-stepper="${key}" data-delta="-1"
        ${disabled || value <= min ? 'disabled' : ''} aria-label="减少">−</button>
      <strong>${value} ${key === 'maxPerGeneration' ? '人' : '代'}</strong>
      <button type="button" data-stepper="${key}" data-delta="1"
        ${disabled || value >= max ? 'disabled' : ''} aria-label="增加">＋</button>
    </div>
  `;
}

function renderEmptyState(hasCharacters: boolean): string {
  return `
    <div class="empty-state">
      <span aria-hidden="true">⑂</span>
      <strong>${hasCharacters ? '尚未建立这位人物的宗族谱系' : '当前聊天没有可用的 MVU 人物'}</strong>
      <p>${hasCharacters
        ? '设定追溯代数后构建谱系；生成结果只保存在当前聊天。'
        : '请先让 MVU 关系列表记录人物，再重新读取当前变量。'}</p>
    </div>
  `;
}

function renderInspector(
  record: GenealogyRecord,
  node: GenealogyNode,
  character: GenealogyCharacterOption | null,
  track: GenealogyFamilyTrack,
  dates: ReturnType<typeof genealogyDisplayDates> | null,
  milestone: ReturnType<typeof genealogyMilestone> | null,
): string {
  const relationText = genealogyRelationText(record.result, node, track);
  const fullLifeSpan = lifeSpan(node, node.isFocus ? character : null, track);
  const isAlive = node.death.status === 'alive';
  const nodeById = new Map(record.result.nodes.map(item => [item.id, item]));
  const directKinIds = new Set<string>();
  for (const edge of record.result.edges) {
    if (edge.from === node.id && edge.to !== node.id) directKinIds.add(edge.to);
    if (edge.to === node.id && edge.from !== node.id) directKinIds.add(edge.from);
  }
  const directKin = [...directKinIds]
    .map(id => nodeById.get(id))
    .filter((item): item is GenealogyNode => Boolean(item))
    .slice(0, 8);

  return `
    <div class="kinship-inspector-backdrop" data-close-inspector></div>
    <aside class="kinship-inspector" aria-label="选中人物卷宗">
      <div class="inspector-sheet-handle" aria-hidden="true"><span></span></div>
      <section class="focus-detail" aria-live="polite">
        <header class="dossier-header">
          <div class="dossier-seal" aria-hidden="true">${escapeHtml(initial(node.name))}</div>
          <div class="dossier-title">
            <div class="dossier-kicker">
              <span class="dossier-relation">${escapeHtml(relationText)}</span>
              <span class="dossier-life-pill ${isAlive ? 'is-alive' : 'is-deceased'}">${isAlive ? '在世' : '已故 / 待考'}</span>
            </div>
            <strong>${escapeHtml(node.name)}</strong>
          </div>
          <div class="dossier-actions">
            <button type="button" class="dossier-icon-btn" data-center-selected title="在谱系图中定位此人" aria-label="在谱系图中定位此人">◎</button>
            <button type="button" class="dossier-icon-btn" data-close-inspector title="收起人物卷宗" aria-label="收起人物卷宗">✕</button>
          </div>
        </header>
        <div class="dossier-body">
          <div class="dossier-col dossier-col-meta">
            <dl class="dossier-meta">
              <div class="dossier-meta-item dossier-meta-wide">
                <dt>${escapeHtml(dates?.title ?? '生卒')}</dt>
                <dd>${escapeHtml(fullLifeSpan)}</dd>
              </div>
              ${node.isFocus && track === 'soul' && node.identity?.soul?.name
                ? `<div class="dossier-meta-item"><dt>曾用名</dt><dd>${escapeHtml(node.identity.soul.name)}</dd></div>`
                : ''}
              ${milestone && track !== 'soul'
                ? `<div class="dossier-meta-item"><dt>${escapeHtml(milestone.title)}</dt><dd>${escapeHtml(displayGenealogyDateLabel(milestone.label))}</dd></div>`
                : ''}
              ${node.identities.length
                ? `<div class="dossier-meta-item dossier-meta-wide"><dt>身份</dt><dd>${escapeHtml(joinSummary(node.identities))}</dd></div>`
                : ''}
              <div class="dossier-meta-item dossier-meta-wide">
                <dt>职业</dt>
                <dd>${escapeHtml(joinSummary(node.professions))}</dd>
              </div>
            </dl>
          </div>
          <div class="dossier-col dossier-col-personality">
            <div class="dossier-prose-block">
              <span class="dossier-section-label">性格</span>
              <p>${escapeHtml(node.profile.personality || '未记录')}</p>
            </div>
          </div>
          <div class="dossier-col dossier-col-experience">
            <div class="dossier-prose-block">
              <span class="dossier-section-label">生平经历</span>
              <p>${escapeHtml(node.profile.lifeExperience || '未记录')}</p>
            </div>
            ${directKin.length ? `
              <div class="dossier-kin-block">
                <span class="dossier-section-label">直系与关联亲缘</span>
                <div class="dossier-kin-chips">
                  ${directKin.map(kin => `
                    <button type="button" class="dossier-kin-chip" data-jump-node-id="${escapeAttribute(kin.id)}">
                      <small>${escapeHtml(genealogyRelationText(record.result, kin, track))}</small>
                      <span>${escapeHtml(kin.name)}</span>
                    </button>`).join('')}
                </div>
              </div>` : ''}
          </div>
        </div>
      </section>
    </aside>
  `;
}

function renderBoard(
  record: GenealogyRecord,
  layout: GenealogyBoardLayout,
  zoom: number,
  selectedNodeId: string,
  focusHighlight: boolean,
  ruinReferenceIds: Set<string>,
  worldSettingNodeIds: Set<string>,
  focusCharacter: GenealogyCharacterOption | null,
  track: GenealogyFamilyTrack,
): string {
  const edgesById = new Map(record.result.edges.map(edge => [edge.id, edge]));
  const connectors = createGenealogyBoardConnectors(record.result, layout);
  const highlightActive = focusHighlight && Boolean(selectedNodeId);
  const relatedNodeIds = new Set<string>();
  if (highlightActive) {
    relatedNodeIds.add(selectedNodeId);
    for (const edge of record.result.edges) {
      if (edge.from === selectedNodeId || edge.to === selectedNodeId) {
        relatedNodeIds.add(edge.from);
        relatedNodeIds.add(edge.to);
      }
    }
    for (const connector of connectors) {
      if (connector.parentIds.includes(selectedNodeId) || connector.childIds.includes(selectedNodeId)) {
        for (const id of connector.parentIds) relatedNodeIds.add(id);
        for (const id of connector.childIds) relatedNodeIds.add(id);
      }
    }
  }
  const edges = connectors.map(connector => {
    const edgeRecords = connector.edgeIds.flatMap(edgeId => {
      const edge = edgesById.get(edgeId);
      return edge ? [edge] : [];
    });
    const units = connector.edgeIds.map(edgeId =>
      record.localView?.units.find(item => item.unitType === 'edge' && item.unitId === edgeId));
    const title = edgeRecords.map((edge, index) =>
      `${genealogyEdgeDescription(edge)}：${genealogyUnitLabel(units[index])}`).join('；');
    const isHighlighted = highlightActive && (
      connector.parentIds.includes(selectedNodeId)
      || connector.childIds.includes(selectedNodeId)
      || edgeRecords.some(edge => edge.from === selectedNodeId || edge.to === selectedNodeId)
    );
    const edgeStateClass = highlightActive
      ? (isHighlighted ? 'is-highlighted' : 'is-dimmed')
      : '';
    return `<path class="kin-edge-${connector.kind} ${edgeStateClass}" d="${connector.path}"><title>${escapeHtml(title)}</title></path>`;
  }).join('');
  return `
    <div class="kinship-scroll" data-board-scroll tabindex="0" role="region"
      aria-label="宗族谱系画布，可上下左右滑动或使用方向键查看">
      <div class="kinship-stage"
        style="width:${layout.width * zoom}px;height:${layout.height * zoom}px">
        <div class="kinship-board ${highlightActive ? 'has-focus-highlight' : ''}"
          style="width:${layout.width}px;height:${layout.height}px;transform:scale(${zoom})">
          ${layout.generationLabels.map(mark => `
            <div class="generation-rule" style="top:${mark.y}px" aria-hidden="true"></div>
            <span class="generation-mark" style="top:${mark.y}px">
              ${escapeHtml(mark.label)}
            </span>`).join('')}
          <svg viewBox="0 0 ${layout.width} ${layout.height}"
            preserveAspectRatio="none" aria-hidden="true">${edges}</svg>
          ${layout.positions.map(({ node, x, y, branch }) => {
            const isAlive = node.death.status === 'alive';
            const highlightClass = highlightActive
              ? (relatedNodeIds.has(node.id) ? 'is-related' : 'is-dimmed')
              : '';
            return `
            <button class="kin-node ${node.id === selectedNodeId ? 'active' : ''}
              ${node.isFocus ? 'is-focus' : ''}
              ${branch === 'collateral' ? 'collateral' : 'is-direct'}
              ${isAlive ? 'is-alive' : 'is-deceased'}
              ${highlightClass}
              ${nodeIsReferenced(record, node, ruinReferenceIds) ? 'ruin-reference' : ''}
              ${worldSettingNodeIds.has(node.id) ? 'world-setting' : ''}"
              style="left:${x}px;top:${y}px"
              data-node-id="${escapeAttribute(node.id)}"
              aria-pressed="${nodeIsReferenced(record, node, ruinReferenceIds)}"
              title="${escapeAttribute(genealogyUnitLabel(record.localView?.units.find(unit => unit.unitType === 'node' && unit.unitId === node.id)))}；右键管理参考与主世界设定">
              <span class="kin-node-head">
                <small>${escapeHtml(genealogyRelationText(record.result, node, track))}</small>
                ${worldSettingNodeIds.has(node.id) || nodeIsReferenced(record, node, ruinReferenceIds)
                  ? `<span class="kin-node-marks">${worldSettingNodeIds.has(node.id) ? '<i class="world-setting-mark">主世界</i>' : ''}${nodeIsReferenced(record, node, ruinReferenceIds) ? '<i class="ruin-reference-mark">墟境参考</i>' : ''}</span>`
                  : ''}
              </span>
              <strong>${escapeHtml(node.name)}</strong>
              <em>${renderBoardLifeSpan(node, node.isFocus ? focusCharacter : null, track, isAlive)}</em>
            </button>`;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderBoardLifeSpan(
  node: GenealogyNode,
  focusCharacter: GenealogyCharacterOption | null,
  track: GenealogyFamilyTrack,
  isAlive: boolean,
): string {
  const full = lifeSpan(node, focusCharacter, track);
  const dot = isAlive ? '<span class="kin-life-dot" aria-hidden="true"></span>' : '';
  const parts = full.split(/[—–-]/u).map(part => part.trim()).filter(Boolean);
  if (parts.length === 2) {
    const startMatch = parts[0].match(/^(约)?(.+?纪元)(.+)$/u);
    if (startMatch) {
      const approxStart = startMatch[1] ?? '';
      const era = startMatch[2];
      const startRest = startMatch[3];
      const endMatch = parts[1].match(/^(约)?(.+?纪元)(.+)$/u);
      if (endMatch && endMatch[2] === era) {
        const endPrefix = endMatch[1] && !approxStart ? endMatch[1] : '';
        return `<span class="kin-era">${escapeHtml(era)}</span><span class="kin-years">${dot}${escapeHtml(`${approxStart}${startRest} — ${endPrefix}${endMatch[3]}`)}</span>`;
      }
      if (!endMatch) {
        return `<span class="kin-era">${escapeHtml(era)}</span><span class="kin-years">${dot}${escapeHtml(`${approxStart}${startRest} — ${parts[1]}`)}</span>`;
      }
    }
  }
  return `<span class="kin-years">${dot}${escapeHtml(full)}</span>`;
}

function renderContextMenu(
  record: GenealogyRecord,
  state: GenealogyState,
): string {
  if (!state.contextMenu) return '';
  const node = record.result.nodes.find(item =>
    item.id === state.contextMenu?.nodeId);
  if (!node) return '';
  const referenceId = genealogyNodeReferenceId(record, node.id);
  const included = state.ruinReferences.some(item =>
    ruinCharacterReferenceIdentity(item) === referenceId
    || (!item.referenceId && item.mvuId === node.mvuId));
  const lamp = genealogyNodeLamp(record.key, node.id, state);
  const inTree = state.worldSettingTrees.some(item => item.recordKey === record.key);
  const explicit = resolveExplicitLampMode(state.memoryLampModes, `genealogy:${record.key}::${node.id}`);
  const usable = record.localView?.nodes.some(item => item.id === node.id) ?? false;
  const lampText = lamp === 'green'
    ? '绿灯触发'
    : (inTree || explicit === 'red')
      ? '红灯禁用'
      : '默认红灯（未纳入）';
  const subtitleParts = [
    node.relationToFocus?.trim() || '',
    !usable ? '非当前历史版本' : lampText,
    usable && included ? '墟境重点参考' : '',
  ].filter(Boolean);
  return `
    <div class="context-menu-shade" data-close-context-menu></div>
    <div class="genealogy-context-menu" role="menu" aria-labelledby="gen-context-menu-title" data-genealogy-menu
      style="left:${state.contextMenu.x}px;top:${state.contextMenu.y}px">
      <div class="genealogy-context-menu-heading" role="presentation">
        <strong id="gen-context-menu-title">${escapeHtml(node.name)}</strong>
        <span>${escapeHtml(subtitleParts.join(' · '))}</span>
      </div>
      <div class="genealogy-context-menu-actions" role="group">
        <button type="button" role="menuitem" data-toggle-ruin-reference ${usable ? '' : 'disabled'}>
          ${included ? '移出墟境重点参考' : '加入墟境重点参考'}
        </button>
        <button type="button" role="menuitem" data-toggle-world-setting ${usable ? '' : 'disabled'}>
          ${lamp === 'red' ? '纳入主世界设定（绿灯）' : '移出主世界设定（红灯）'}
        </button>
      </div>
      ${!usable ? '<div class="genealogy-context-menu-note">不属于当前历史版本；原档案仍保留。</div>' : ''}
    </div>
  `;
}

function genealogyNodeLamp(
  recordKey: string,
  nodeId: string,
  state: Pick<GenealogyState, 'worldSettingNodes' | 'worldSettingTrees' | 'memoryLampModes'>,
): 'green' | 'red' {
  const explicit = resolveExplicitLampMode(state.memoryLampModes, `genealogy:${recordKey}::${nodeId}`);
  if (explicit === 'red') return 'red';
  if (explicit === 'green' || explicit === 'blue') return 'green';
  if (state.worldSettingNodes.some(item => item.recordKey === recordKey && item.nodeId === nodeId)) return 'green';
  if (state.worldSettingTrees.some(item => item.recordKey === recordKey)) return 'green';
  return 'red';
}

function genealogyNodeReferenceId(
  record: GenealogyRecord,
  nodeId: string,
): string {
  return `genealogy:${record.requestId}:${nodeId}`;
}

function nodeIsReferenced(
  record: GenealogyRecord,
  node: GenealogyNode,
  referenceIds: Set<string>,
): boolean {
  return referenceIds.has(genealogyNodeReferenceId(record, node.id))
    || (!!node.mvuId && referenceIds.has(node.mvuId));
}

function lifeSpan(
  node: GenealogyNode,
  focusCharacter: GenealogyCharacterOption | null = null,
  track: GenealogyFamilyTrack = 'body',
): string {
  if (node.identity) return displayGenealogyDateLabel(genealogyDisplayDates(node, track).label);
  const birth = displayGenealogyDateLabel(node.birth.label);
  const death = node.death.status === 'alive' ? '在世' : displayGenealogyDateLabel(node.death.label);
  if (node.birth.status === 'unknown' && node.isFocus) {
    const age = normalizedAge(focusCharacter?.age);
    if (age) return `现年${age}—${death || '生卒未详'}`;
  }
  if (!birth) return death || '生卒未详';
  return `${birth}—${death || '未详'}`;
}

function normalizedAge(value: string | undefined): string {
  if (!value?.trim()) return '';
  const normalized = value.trim();
  return /岁$/u.test(normalized) ? normalized : `${normalized}岁`;
}

function joinSummary(values: string[] | undefined): string {
  return values?.length ? values.slice(0, 3).join('、') : '未记录';
}

function newestRecordForCharacter(
  records: GenealogyRecord[],
  character: GenealogyCharacterOption,
): GenealogyRecord | null {
  const matching = records.filter(record => genealogyBelongsToCharacter(record, character));
  const exact = matching.filter(record => record.result.focusCharacterId || record.input.focusCharacter?.mvuId);
  return (exact.length ? exact : matching).reduce<GenealogyRecord | null>(
    (latest, record) => !latest || record.createdAt >= latest.createdAt
      ? record
      : latest,
    null,
  );
}

function initial(value: string | undefined): string {
  return value?.trim().slice(0, 1) || '谱';
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number(value.toFixed(2))));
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
