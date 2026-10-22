/* Isolated source preview: only this synthetic batch and appearance storage are writable. */
const clone = value => structuredClone(value);
const params = new URLSearchParams(location.search);
const base = ShadowCourtOverview.previewSnapshot;
let runtime = clone(base.runtime);
if (params.get('state') === 'active') Object.assign(runtime, { flowState: 'exploring', runId: 'new-preview-journey', ruinTime: '神明纪元740年 · 8月15日 · 11:35', ruinLocation: '艾尔文海姆 · 育木之环 · 药圃外石阶' });
let butterflies = clone(base.butterflies).map((record,index)=>({
  ...record, key:'preview::'+record.runId, namespace:{characterKey:'preview',chatId:'source-preview'},
  requestId:'preview-'+record.runId, sourceHash:'synthetic-preview', panel:'',
  archiveEntry:'### 《蝴蝶效应日志：'+record.result.effect.title+'》',
  updatedAt:3-index, createdAt:3-index, revision:1, assistantMessageId:10+index,
})), pending = [], revision = 0;
// The same approved visual sample batch, completed to the real record contract.
const savedRoutes = [
  {reality:{time:'复兴纪元488年 · 3月1日 · 10:25',location:'奥古斯提姆帝国 · 艾瑟嘉德 · 墨羽书肆门厅与沙龙回廊'},ruinEntry:{time:'神明纪元740年 · 8月15日 · 09:10',location:'艾尔文海姆 · 育木之环 · 上层配药室'},ruinExit:{time:'神明纪元740年 · 8月15日 · 11:35',location:'艾尔文海姆 · 育木之环 · 药圃外石阶'}},
  {reality:{time:'复兴纪元488年 · 3月1日 · 19:40',location:'艾瑟嘉德 · 军港调度分局 · 海事综合档案库房东侧借阅台'},ruinEntry:{time:'创世纪元129年 · 10月3日 · 23:12',location:'卡拉什利亚斯 · 孤悬天壁 · 背风岩隙'},ruinExit:{time:'创世纪元129年 · 10月4日 · 00:08',location:'卡拉什利亚斯 · 孤悬天壁 · 石龛台面'}},
  {reality:{time:'复兴纪元488年 · 3月1日 · 10:25',location:'奥古斯提姆帝国 · 艾瑟嘉德 · 军港调度分局门外'},ruinEntry:{time:'复兴纪元450年 · 4月5日 · 16:45',location:'梵尼亚 · 神迹群山 · 聚居峰谷 · 旧宅石灶间'},ruinExit:{time:'复兴纪元450年 · 4月5日 · 16:50',location:'梵尼亚 · 神迹群山 · 聚居峰谷 · 旧宅石灶间'}},
];
butterflies.forEach((record,index)=>record.request.anchors=clone(savedRoutes[index]));
const settingsKey = 'eyon-timeline-source:appearance';
const generation = Object.fromEntries(['genealogy','ruin','biography','butterfly'].map(key => [key, { apiurl:'', key:'', model:'', source:'openai', maxTokens:60000, temperature:0.8 }]));
let appearance = { mode: 'light', accent: 'jade', text: 'neutral', uiFont: 'mixed', proseFont: 'zhenkai', readingSize: 14, readingSizeVersion: 1 };
try { Object.assign(appearance, JSON.parse(localStorage.getItem(settingsKey) || '{}')); } catch {}
if (['light','dark'].includes(params.get('mode'))) appearance.mode = params.get('mode');
let settings = { schemaVersion: 1, workbenchEnabled: true, generation, appearance,
  retries: { genealogy:2, ruin:2, biography:2, butterfly:2 }, retrieval: { biographyEnabled:false, worldbookScope:'eyon', mergeAliases:true, worldbookEntryExclusions:{} },
  genealogyDepth: { ancestors:4, descendants:3, maxPerGeneration:7 }, ruinPreferences: { candidateCount:3 }, ruinDraft:null, errorLog:[] };
const log = [], failures = new Set();
const event = (name, detail) => { log.push({ name, detail: detail?.version ? {version:detail.version,contextRevision:detail.contextRevision} : clone(detail), revision }); window.dispatchEvent(new CustomEvent(name,{ detail })); };
const changed = () => event('eyon-history-workbench:data-changed',{ views:['timeline'], reason:'preview-data' });
const unsupported = async () => { throw new Error('此网页未连接酒馆，不执行生成、遣返或世界书操作'); };
const empty = async () => [];
const facade = {
  version: '0.14.40-source-preview', get contextRevision() { return revision; },
  getSettings: () => clone(settings),
  setRuinDraft: draft => { settings.ruinDraft = clone(draft); log.push({ action: 'preview-ruin-draft', era: draft?.era ?? null, revision }); },
  updateSettings: patch => {
    if (failures.has('settings')) throw new Error('预览模拟：外观保存失败');
    if (!patch.appearance || Object.keys(patch).some(key=>key!=='appearance')) throw new Error('此预览只允许保存外观设置');
    const next = { ...settings.appearance, ...patch.appearance };
    localStorage.setItem(settingsKey, JSON.stringify(next)); settings = { ...settings, appearance:next };
    event('eyon-history-workbench:settings-changed',{}); return clone(settings);
  },
  getRuinRuntimeSnapshot: async () => { if (failures.has('read')) throw new Error('预览模拟：读取失败'); return clone(runtime); },
  listButterflies: async () => clone(butterflies), listButterflyPending: async () => clone(pending),
  resolveDisplayText: text => text.replaceAll('<user>','海因里希').replaceAll('{{user}}','海因里希'),
  deleteButterfly: async runId => {
    log.push({ action:'delete',runId,revision });
    if (failures.has('delete')) throw new Error('预览模拟：删除失败');
    const length = butterflies.length; butterflies = butterflies.filter(record=>record.runId!==runId); changed(); return butterflies.length!==length;
  },
  retryButterfly: async runId => {
    log.push({ action:'retry',runId,revision });
    if (failures.has('retry')) throw new Error('预览模拟：重试失败');
    const record = butterflies.find(record=>record.runId===runId); if (!record) throw new Error('此记录不存在');
    record.status = 'committed'; pending = pending.filter(record=>record.runId!==runId); changed(); return clone(record);
  },
  listBiographies: empty, listGenealogies: empty, listRuins: empty, listGenealogyCharacters: empty,
  listCharacterWorldbookEntries: empty, listRuinCharacterReferences: empty,
  setGenerationSettings: unsupported, applyGenerationSettingsToAll: unsupported,
  setCharacterWorldbookEntryEnabled: unsupported, setCharacterWorldbookEntriesEnabled: unsupported,
  generateRuin: unsupported, generateGenealogy: unsupported, generateBiography: unsupported,
  removeRuinCharacterReference: unsupported, fetchCustomApiModels: unsupported, inspectCurrentData: unsupported,
  exportCurrentData: unsupported, clearGenerationCache: unsupported, clearErrorLog: unsupported,
  enterRuin: unsupported, getRuinTaskReview: unsupported, generateRuinTaskDraft: unsupported,
  updateRuinTaskDraft: unsupported, confirmRuinTaskDraft: unsupported, returnRuin: unsupported,
};
window.EyonHistoryWorkbench = facade;
window.EyonSourcePreview = {
  inspect: () => clone({ runtime, butterflies, pending, settings, revision, log }),
  initial: clone({ runtime, butterflies, pending }),
  fail: (operation, value=true) => value ? failures.add(operation) : failures.delete(operation),
  apply: snapshot => { runtime=clone(snapshot.runtime); butterflies=clone(snapshot.butterflies); pending=clone(snapshot.pending||[]); changed(); },
  switchContext: snapshot => { revision+=1; runtime=clone(snapshot.runtime); butterflies=clone(snapshot.butterflies); pending=clone(snapshot.pending||[]); event('eyon-history-workbench:context-changed',{}); event('eyon-history-workbench:ready',facade); },
};
window.dispatchEvent(new CustomEvent('eyon-history-workbench:ready',{detail:facade}));
