import {
  WORKBENCH_DATA_CHANGED_EVENT,
  WORKBENCH_CONTEXT_EVENT,
  WORKBENCH_GLOBAL,
  WORKBENCH_PROSE_PREVIEW_EVENT,
  WORKBENCH_READY_EVENT,
  WORKBENCH_RUIN_REFERENCES_EVENT,
  WORKBENCH_STATUS_EVENT,
  type EyonHistoryWorkbenchFacade,
  type WorkbenchDataChangedDetail,
  type WorkbenchStatusDetail,
} from '../runtime/facade.ts';
import type { GenerationSettings } from '../runtime/settings.ts';
import type {
  GenerationApiModule,
  WorkbenchSettings,
} from '../runtime/workbenchSettings.ts';
import type { RuinRuntimeSnapshot } from '../adapters/host.ts';
import type { MemoryLampMode } from '../storage/ruinReferences.ts';

export interface WorkbenchUiSnapshot {
  version: string;
  settings: ReturnType<EyonHistoryWorkbenchFacade['getSettings']>;
  runtime: RuinRuntimeSnapshot;
  biographies: Awaited<ReturnType<EyonHistoryWorkbenchFacade['listBiographies']>>;
  genealogies: Awaited<ReturnType<EyonHistoryWorkbenchFacade['listGenealogies']>>;
  ruins: Awaited<ReturnType<EyonHistoryWorkbenchFacade['listRuins']>>;
  butterflies: Awaited<ReturnType<EyonHistoryWorkbenchFacade['listButterflies']>>;
}

const EXTENSION_SETTINGS_KEY = 'eyon-history-workbench';
const SETTINGS_CHANGED_EVENT = 'eyon-history-workbench:settings-changed';

export class WorkbenchUiClient {
  private readonly globals: Record<string, unknown>;
  private readonly events: EventTarget;

  constructor(
    globals: Record<string, unknown> = globalThis as Record<string, unknown>,
    events: EventTarget = globalThis,
  ) {
    this.globals = globals;
    this.events = events;
  }

  isReady(): boolean {
    return isFacade(this.globals[WORKBENCH_GLOBAL]);
  }

  contextRevision(): number {
    return (this.globals[WORKBENCH_GLOBAL] as Partial<EyonHistoryWorkbenchFacade> | undefined)?.contextRevision ?? 0;
  }

  onContextChanged(listener: () => void): () => void {
    this.events.addEventListener(WORKBENCH_CONTEXT_EVENT, listener);
    return () => this.events.removeEventListener(WORKBENCH_CONTEXT_EVENT, listener);
  }

  onProsePreviewChanged(listener: () => void): () => void {
    this.events.addEventListener(WORKBENCH_PROSE_PREVIEW_EVENT, listener);
    return () => this.events.removeEventListener(WORKBENCH_PROSE_PREVIEW_EVENT, listener);
  }

  /**
   * The launcher is intentionally usable before the runtime facade is ready.
   * This is the narrow host-settings fallback used by the settings banner; all
   * other settings still require the real facade.
   */
  isWorkbenchEnabled(): boolean {
    const facade = this.globals[WORKBENCH_GLOBAL];
    if (isFacade(facade)) return facade.getSettings().workbenchEnabled !== false;
    const value = readExtensionSettings(this.globals)?.[EXTENSION_SETTINGS_KEY];
    return !isRecord(value) || value.workbenchEnabled !== false;
  }

  facade(): EyonHistoryWorkbenchFacade {
    const facade = this.globals[WORKBENCH_GLOBAL];
    if (!isFacade(facade)) {
      throw new Error('伊雍历史工作台尚未完成初始化');
    }
    return facade;
  }

  resolveDisplayText(text: string): string {
    return this.facade().resolveDisplayText?.(text)
      ?? text.replace(/玩家/gu, '<user>');
  }

  async readSnapshot(): Promise<WorkbenchUiSnapshot> {
    const facade = this.facade();
    const [
      runtime,
      biographies,
      genealogies,
      ruins,
      butterflies,
    ] = await Promise.all([
      facade.getRuinRuntimeSnapshot(),
      facade.listBiographies(),
      facade.listGenealogies(),
      facade.listRuins(),
      facade.listButterflies(),
    ]);
    return {
      version: facade.version,
      settings: facade.getSettings(),
      runtime,
      biographies,
      genealogies,
      ruins,
      butterflies,
    };
  }

  setGeneration(
    taskType: GenerationApiModule,
    settings: GenerationSettings,
  ) {
    return this.facade().setGenerationSettings(taskType, settings);
  }

  applyGenerationToAll(settings: GenerationSettings) {
    return this.facade().applyGenerationSettingsToAll(settings);
  }

  updateSettings(
    patch: Parameters<EyonHistoryWorkbenchFacade['updateSettings']>[0],
  ): WorkbenchSettings | Pick<WorkbenchSettings, 'workbenchEnabled'> {
    const facade = this.globals[WORKBENCH_GLOBAL];
    if (isFacade(facade)) return facade.updateSettings(patch);
    if (!Object.prototype.hasOwnProperty.call(patch, 'workbenchEnabled')) {
      return this.facade().updateSettings(patch);
    }
    const extensionSettings = readExtensionSettings(this.globals, true);
    if (!extensionSettings) {
      throw new Error('SillyTavern.extensionSettings 不可用');
    }
    const enabled = patch.workbenchEnabled === true;
    extensionSettings[EXTENSION_SETTINGS_KEY] = {
      ...(isRecord(extensionSettings[EXTENSION_SETTINGS_KEY])
        ? extensionSettings[EXTENSION_SETTINGS_KEY]
        : {}),
      workbenchEnabled: enabled,
    };
    const host = isRecord(this.globals.SillyTavern)
      ? this.globals.SillyTavern
      : null;
    const context = typeof host?.getContext === 'function'
      ? host.getContext() as Record<string, unknown>
      : null;
    const saveSettingsDebounced = context?.saveSettingsDebounced
      ?? host?.saveSettingsDebounced;
    if (typeof saveSettingsDebounced === 'function') {
      void (saveSettingsDebounced as () => Promise<void> | void)();
    }
    this.events.dispatchEvent(new CustomEvent(SETTINGS_CHANGED_EVENT, {
      detail: { workbenchEnabled: enabled },
    }));
    return { workbenchEnabled: enabled };
  }

  listGenealogyCharacters() {
    return this.facade().listGenealogyCharacters();
  }

  listCharacterWorldbookEntries() {
    return this.facade().listCharacterWorldbookEntries();
  }

  setCharacterWorldbookEntryEnabled(entryKey: string, enabled: boolean) {
    return this.facade().setCharacterWorldbookEntryEnabled(entryKey, enabled);
  }

  setCharacterWorldbookEntriesEnabled(entryKeys: string[], enabled: boolean) {
    return this.facade().setCharacterWorldbookEntriesEnabled(entryKeys, enabled);
  }

  async generateGenealogy(
    input: Parameters<EyonHistoryWorkbenchFacade['generateGenealogy']>[0],
  ) {
    const record = await this.facade().generateGenealogy(input);
    this.publishDataChanged({
      views: ['genealogy', 'ruin'],
      reason: 'genealogy-generated',
    });
    return record;
  }

  listGenealogies() {
    return this.facade().listGenealogies();
  }

  async clearCharacterGenealogy(mvuId: string) {
    const context = this.contextRevision();
    const facade = this.facade();
    if (typeof facade.clearCharacterGenealogy !== 'function') {
      throw new Error('当前脚本版本不支持单人物清空，请载入最新版脚本');
    }
    const result = await facade.clearCharacterGenealogy(mvuId);
    if (context !== this.contextRevision()) throw new Error('聊天已切换，已忽略旧谱系清空通知');
    this.publishRuinReferences(result.references);
    this.publishDataChanged({ views: ['genealogy', 'ruin', 'settings'], reason: 'genealogy-cleared' });
    return result;
  }

  async generateBiography(directive: string) {
    const generate = this.facade().generateBiography;
    if (!generate) throw new Error('当前脚本版本不支持在传记书库内直接发起寻根溯源，请刷新页面或重新加载脚本');
    return generate(directive);
  }

  listBiographies() {
    return this.facade().listBiographies();
  }

  deleteBiography(recordKey: string) {
    return this.facade().deleteBiography(recordKey);
  }

  listRuinBiographyReferences() {
    return this.facade().listRuinBiographyReferences();
  }

  toggleBiographyRuinReference(recordKey: string) {
    return this.facade().toggleBiographyRuinReference(recordKey);
  }

  removeRuinBiographyReference(referenceId: string) {
    return this.facade().removeRuinBiographyReference(referenceId);
  }

  listRuinShixiangReferences() {
    return this.facade().listRuinShixiangReferences();
  }

  removeRuinShixiangReference(exhibitId: string) {
    return this.facade().removeRuinShixiangReference(exhibitId);
  }

  listWorldSettingBiographyIds() {
    return this.facade().listWorldSettingBiographyIds?.() ?? Promise.resolve([]);
  }

  async toggleWorldSettingBiography(biographyRecordKey: string) {
    const toggle = this.facade().toggleWorldSettingBiography;
    if (!toggle) throw new Error('当前脚本版本不支持传记主世界设定切换，请刷新页面或重新加载脚本');
    return toggle(biographyRecordKey);
  }

  listMutedBiographyIds() {
    return this.facade().listMutedBiographyIds?.() ?? Promise.resolve([]);
  }

  async toggleMutedBiography(biographyRecordKey: string) {
    const toggle = this.facade().toggleMutedBiography;
    if (!toggle) throw new Error('当前脚本版本不支持传记红灯禁令切换，请刷新页面或重新加载脚本');
    return toggle(biographyRecordKey);
  }

  listMutedButterflyRunIds() {
    return this.facade().listMutedButterflyRunIds?.() ?? Promise.resolve([]);
  }

  async toggleMutedButterfly(runId: string) {
    const toggle = this.facade().toggleMutedButterfly;
    if (!toggle) throw new Error('当前脚本版本不支持蝴蝶效应红灯禁令切换，请刷新页面或重新加载脚本');
    return toggle(runId);
  }

  listWorldSettingGenealogyNodes() {
    return this.facade().listWorldSettingGenealogyNodes?.() ?? Promise.resolve([]);
  }

  async toggleWorldSettingGenealogyNode(genealogyRecordKey: string, nodeId: string) {
    const toggle = this.facade().toggleWorldSettingGenealogyNode;
    if (!toggle) throw new Error('当前脚本版本不支持主世界设定切换，请刷新页面或重新加载脚本');
    return toggle(genealogyRecordKey, nodeId);
  }

  listWorldSettingGenealogyTrees() {
    return this.facade().listWorldSettingGenealogyTrees?.() ?? Promise.resolve([]);
  }

  async toggleWorldSettingGenealogyTree(genealogyRecordKey: string) {
    const toggle = this.facade().toggleWorldSettingGenealogyTree;
    if (!toggle) throw new Error('当前脚本版本不支持整树主世界设定切换，请刷新页面或重新加载脚本');
    return toggle(genealogyRecordKey);
  }

  listButterflies() {
    return this.facade().listButterflies();
  }

  listButterflyPending() {
    return this.facade().listButterflyPending();
  }

  deleteButterfly(runId: string) {
    return this.facade().deleteButterfly(runId);
  }

  /** internal.87：清理旧版蝴蝶镜像世界书（摘全局绑定 + 删镜像条目）。 */
  retireButterflyMirrors() {
    return this.facade().retireButterflyMirrors();
  }

  inspectCurrentArtifactCanonConsumption() {
    return this.facade().inspectCurrentArtifactCanonConsumption();
  }

  async inspectCurrentContinuityAnchors() {
    const inspect = this.facade().inspectCurrentContinuityAnchors;
    if (!inspect) throw new Error('当前脚本版本不支持连续性关系诊断');
    return inspect();
  }

  /** internal.86：蝴蝶记忆注入通道快照（诊断面板）。 */
  inspectCanonMemory() {
    return this.facade().inspectCanonMemory();
  }

  /** internal.86：手动重算并重新注入。 */
  refreshCanonMemory() {
    return this.facade().refreshCanonMemory();
  }

  listMemoryKeywordOverrides() {
    const list = this.facade().listMemoryKeywordOverrides;
    return list ? list() : Promise.resolve({});
  }

  setMemoryKeywordOverride(itemId: string, keywords: string[] | null) {
    const update = this.facade().setMemoryKeywordOverride;
    if (!update) throw new Error('当前脚本版本不支持自定义绿灯触发词');
    return update(itemId, keywords);
  }

  listMemoryLampModes(): Promise<Record<string, MemoryLampMode>> {
    const list = this.facade().listMemoryLampModes;
    return list ? list() : Promise.resolve({});
  }

  setMemoryLampMode(itemId: string, mode: MemoryLampMode) {
    const update = this.facade().setMemoryLampMode;
    if (!update) throw new Error('当前脚本版本不支持切换记忆灯色');
    return update(itemId, mode);
  }

  inspectCurrentData() {
    return this.facade().inspectCurrentData();
  }

  exportCurrentData() {
    return this.facade().exportCurrentData();
  }

  async clearGenerationCache() {
    const context = this.contextRevision();
    const result = await this.facade().clearGenerationCache();
    if (context !== this.contextRevision()) throw new Error('聊天已切换，已忽略旧缓存清理通知');
    this.publishRuinReferences([]);
    this.publishDataChanged({
      views: ['genealogy', 'ruin', 'biography', 'alchemy', 'settings'],
      reason: 'cache-cleared',
    });
    return result;
  }

  clearTemporaryCache(): void {
    const facade = this.facade();
    const clear = facade.clearTemporaryCache ?? facade.clearContinuityCache;
    if (!clear) throw new Error('当前脚本不支持安全清理临时缓存，请更新脚本');
    clear();
  }

  clearErrorLog() {
    return this.facade().clearErrorLog();
  }

  getRuinPresenceDiagnostics() {
    return this.facade().getRuinPresenceDiagnostics();
  }

  getRuinRuntimeSnapshot() {
    return this.facade().getRuinRuntimeSnapshot();
  }

  returnRuin() {
    return this.facade().returnRuin();
  }

  retryButterfly(runId: string) {
    return this.facade().retryButterfly(runId);
  }

  listRuinCharacterReferences() {
    return this.facade().listRuinCharacterReferences();
  }

  setRuinDraft(
    input: Parameters<EyonHistoryWorkbenchFacade['setRuinDraft']>[0],
  ) {
    return this.facade().setRuinDraft(input);
  }

  async generateRuin(
    input: Parameters<EyonHistoryWorkbenchFacade['generateRuin']>[0],
  ) {
    const record = await this.facade().generateRuin(input);
    this.publishDataChanged({ views: ['ruin'], reason: 'ruin-generated' });
    return record;
  }

  listRuins() {
    return this.facade().listRuins();
  }

  async retryRuinCandidate(recordKey: string, candidateId: string) {
    const facade = this.facade();
    if (typeof facade.retryRuinCandidate !== 'function') {
      throw new Error('当前脚本版本不支持单项墟境重试，请重新载入最新版脚本');
    }
    const record = await facade.retryRuinCandidate(recordKey, candidateId);
    this.publishDataChanged({
      views: ['ruin'], reason: 'ruin-candidate-retried',
    });
    return record;
  }

  async expandRuinCandidate(recordKey: string, candidateId: string) {
    const facade = this.facade();
    if (typeof facade.expandRuinCandidate !== 'function') {
      throw new Error('当前脚本版本不支持点选扩写，请重新载入最新版脚本');
    }
    return facade.expandRuinCandidate(recordKey, candidateId);
  }

  enterRuin(
    recordKey: string,
    candidateId: string,
    nodeId: string,
  ) {
    return this.facade().enterRuin(recordKey, candidateId, nodeId);
  }

  getRuinTaskReview() {
    return this.facade().getRuinTaskReview();
  }

  generateRuinTaskDraft(
    request: Parameters<EyonHistoryWorkbenchFacade['generateRuinTaskDraft']>[0],
  ) {
    return this.facade().generateRuinTaskDraft(request);
  }

  updateRuinTaskDraft(
    patch: Parameters<EyonHistoryWorkbenchFacade['updateRuinTaskDraft']>[0],
  ) {
    return this.facade().updateRuinTaskDraft(patch);
  }

  async confirmRuinTaskDraft() {
    const submission = await this.facade().confirmRuinTaskDraft();
    this.publishDataChanged({ views: ['ruin'], reason: 'ruin-task-requested' });
    return submission;
  }

  async toggleGenealogyNodeRuinReference(
    genealogyRecordKey: string,
    nodeId: string,
  ) {
    const context = this.contextRevision();
    const references = await this.facade().toggleGenealogyNodeRuinReference(
      genealogyRecordKey,
      nodeId,
    );
    if (context !== this.contextRevision()) throw new Error('聊天已切换，已忽略旧引用结果');
    this.publishRuinReferences(references);
    this.publishDataChanged({
      views: ['genealogy', 'ruin'],
      reason: 'ruin-references',
    });
    return references;
  }

  async removeRuinCharacterReference(referenceId: string) {
    const context = this.contextRevision();
    const references = await this.facade().removeRuinCharacterReference(referenceId);
    if (context !== this.contextRevision()) throw new Error('聊天已切换，已忽略旧引用结果');
    this.publishRuinReferences(references);
    this.publishDataChanged({
      views: ['genealogy', 'ruin'],
      reason: 'ruin-references',
    });
    return references;
  }

  fetchCustomApiModels(apiurl: string, key: string) {
    return this.facade().fetchCustomApiModels(apiurl, key);
  }

  onRuinReferences(
    listener: (references: Awaited<ReturnType<
      EyonHistoryWorkbenchFacade['listRuinCharacterReferences']
    >>) => void,
  ): () => void {
    const handler = (event: Event) => {
      if (!(event instanceof CustomEvent) || !Array.isArray(event.detail)) return;
      listener(event.detail);
    };
    this.events.addEventListener(WORKBENCH_RUIN_REFERENCES_EVENT, handler);
    return () => this.events.removeEventListener(
      WORKBENCH_RUIN_REFERENCES_EVENT,
      handler,
    );
  }

  onDataChanged(
    listener: (detail: WorkbenchDataChangedDetail) => void,
  ): () => void {
    const handler = (event: Event) => {
      if (!(event instanceof CustomEvent) || !isDataChangedDetail(event.detail)) {
        return;
      }
      listener(event.detail);
    };
    this.events.addEventListener(WORKBENCH_DATA_CHANGED_EVENT, handler);
    return () => this.events.removeEventListener(
      WORKBENCH_DATA_CHANGED_EVENT,
      handler,
    );
  }

  setGenealogyDepth(
    ancestors: number,
    descendants: number,
    maxPerGeneration: number,
  ) {
    return this.facade().updateSettings({
      genealogyDepth: { ancestors, descendants, maxPerGeneration },
    });
  }

  onStatus(listener: (detail: WorkbenchStatusDetail) => void): () => void {
    const handler = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      if (!isStatusDetail(event.detail)) return;
      listener(event.detail);
    };
    this.events.addEventListener(WORKBENCH_STATUS_EVENT, handler);
    return () => this.events.removeEventListener(WORKBENCH_STATUS_EVENT, handler);
  }

  onReady(listener: (facade: EyonHistoryWorkbenchFacade) => void): () => void {
    const handler = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      if (!isFacade(event.detail)) return;
      listener(event.detail);
    };
    this.events.addEventListener(WORKBENCH_READY_EVENT, handler);
    return () => this.events.removeEventListener(WORKBENCH_READY_EVENT, handler);
  }

  private publishRuinReferences(
    references: Awaited<ReturnType<
      EyonHistoryWorkbenchFacade['listRuinCharacterReferences']
    >>,
  ): void {
    this.events.dispatchEvent(new CustomEvent(WORKBENCH_RUIN_REFERENCES_EVENT, {
      detail: structuredClone(references),
    }));
  }

  private publishDataChanged(detail: WorkbenchDataChangedDetail): void {
    this.events.dispatchEvent(new CustomEvent(WORKBENCH_DATA_CHANGED_EVENT, {
      detail: structuredClone(detail),
    }));
  }
}

function isFacade(value: unknown): value is EyonHistoryWorkbenchFacade {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<EyonHistoryWorkbenchFacade>;
  return (
    typeof candidate.version === 'string'
    && typeof candidate.getSettings === 'function'
    && typeof candidate.getRuinRuntimeSnapshot === 'function'
    && typeof candidate.setGenerationSettings === 'function'
    && typeof candidate.listGenealogyCharacters === 'function'
    && typeof candidate.listCharacterWorldbookEntries === 'function'
    && typeof candidate.setCharacterWorldbookEntryEnabled === 'function'
    && typeof candidate.setCharacterWorldbookEntriesEnabled === 'function'
    && typeof candidate.generateRuin === 'function'
    && typeof candidate.generateGenealogy === 'function'
    && typeof candidate.removeRuinCharacterReference === 'function'
    && typeof candidate.fetchCustomApiModels === 'function'
    && typeof candidate.deleteButterfly === 'function'
    && typeof candidate.inspectCurrentData === 'function'
    && typeof candidate.exportCurrentData === 'function'
    && typeof candidate.clearGenerationCache === 'function'
    && typeof candidate.clearErrorLog === 'function'
    && typeof candidate.enterRuin === 'function'
    && typeof candidate.getRuinTaskReview === 'function'
    && typeof candidate.generateRuinTaskDraft === 'function'
    && typeof candidate.updateRuinTaskDraft === 'function'
    && typeof candidate.confirmRuinTaskDraft === 'function'
    && typeof candidate.returnRuin === 'function'
  );
}

function readExtensionSettings(
  globals: Record<string, unknown>,
  create = false,
): Record<string, unknown> | null {
  const host = isRecord(globals.SillyTavern) ? globals.SillyTavern : null;
  const context = typeof host?.getContext === 'function'
    ? host.getContext() as Record<string, unknown>
    : null;
  const fromContext = context?.extensionSettings;
  if (isRecord(fromContext)) return fromContext;
  const fromHost = host?.extensionSettings;
  if (isRecord(fromHost)) return fromHost;
  return create ? null : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isStatusDetail(value: unknown): value is WorkbenchStatusDetail {
  if (!value || typeof value !== 'object') return false;
  const detail = value as Partial<WorkbenchStatusDetail>;
  return typeof detail.status === 'string' && typeof detail.detail === 'string';
}

function isDataChangedDetail(value: unknown): value is WorkbenchDataChangedDetail {
  if (!value || typeof value !== 'object') return false;
  const detail = value as Partial<WorkbenchDataChangedDetail>;
  return Array.isArray(detail.views) && typeof detail.reason === 'string';
}
