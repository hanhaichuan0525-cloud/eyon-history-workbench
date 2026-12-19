import { illustration, recolor, scopeMark } from './eclipse/art.ts';
import { courtSheets } from './eclipse/sheets.ts';
import { WorkbenchUiClient } from './workbenchClient.ts';
import { applyAppearance, courtModuleCss, type WorkbenchAppearance } from './appearance.ts';
import { preserveDomState, ViewRefreshGuard } from './viewRefresh.ts';
import {
  BUTTERFLY_OPTIONS, BUTTERFLY_PRESETS, DEFAULT_BUTTERFLY_REFERENCES,
  randomButterflyReferences,
  BUTTERFLY_MEANINGS, BUTTERFLY_EXAMPLE_NOTICE, butterflyAbsurdityMeaning,
  type ActiveButterflySelectKey,
} from '../core/creativeReferences.ts';
import {
  BUTTERFLY_FIELD_LABELS, BUTTERFLY_PRESET_LABELS,
  butterflyOptionCopy, butterflyAbsurdityCopy, butterflyStylePreview,
} from './butterflyReferencePresentation.ts';
import ruinCss from './ruinWorkbench.css?raw';
import creativeCss from './creativeWorkbench.css?raw';

export function mountButterflyWorkbench(container: HTMLElement, client: WorkbenchUiClient, embedded = false) {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  container.append(host);
  const reads = new ViewRefreshGuard(() => client.contextRevision());
  let refs = { ...DEFAULT_BUTTERFLY_REFERENCES };
  let runId = '';
  let ruinAnchor = '';
  let confirmed = false;
  let locked = true;
  let theme: 'light' | 'dark' = 'light';
  let error = '';
  let saving = 0;
  let queue: Promise<unknown> = Promise.resolve();
  let disposed = false;
  let returning = false;
  let pendingRun = '';
  let saveEpoch = 0;
  let referenceRevision = 0;
  let debounce: ReturnType<typeof setTimeout> | null = null;
  let editing = false;
  let composing = false;
  let deferredRender = false;
  root.addEventListener('compositionstart', () => {
    composing = true; editing = true;
    if (debounce) clearTimeout(debounce); debounce = null;
  });
  root.addEventListener('compositionend', () => {
    composing = false;
    const epoch = saveEpoch;
    // 最终 input 先落到本地草稿，不能把拼音预编辑文本写入保存队列。
    setTimeout(() => {
      if (disposed || epoch !== saveEpoch) return;
      markEdited();
      if (deferredRender) { deferredRender = false; render(); }
    }, 0);
  });
  const offContext = client.onContextChanged(() => {
    saveEpoch++; queue = Promise.resolve(); saving = 0; returning = false; editing = false;
    composing = false; deferredRender = false;
    if (debounce) clearTimeout(debounce); debounce = null;
    reads.invalidate(); runId = ''; ruinAnchor = ''; pendingRun = ''; locked = true; confirmed = false; refs = { ...DEFAULT_BUTTERFLY_REFERENCES }; error = ''; render();
  });
  const offData = client.onDataChanged(detail => { if (detail.views.includes('ruin')) void refresh(); });
  const offStatus = client.onStatus(detail => {
    if (detail.taskType === 'butterfly' && !detail.request && !saving) void refresh();
  });

  async function refresh(): Promise<void> {
    if (disposed || !client.isReady()) return;
    const current = reads.begin();
    const capturedReferenceRevision = referenceRevision;
    try {
      const [runtime, saved, pending] = await Promise.all([
        client.facade().getRuinRuntimeSnapshot(), client.facade().getButterflyReferences(),
        client.facade().listButterflyPending(),
      ]);
      if (!current()) return;
      const previousRun = runId, previousLocked = locked, previousAnchor = ruinAnchor;
      locked = !saved || !['exploring', 'anchored'].includes(runtime.flowState);
      ruinAnchor = [runtime.ruinTime, runtime.ruinLocation].map(part => (typeof part === 'string' ? part.trim() : '')).filter(Boolean).join(' · ');
      if (saved && ((!saving && !editing && capturedReferenceRevision === referenceRevision) || runId !== saved.runId)) {
        refs = { ...saved.references }; runId = saved.runId; confirmed = saved.confirmed;
      }
      pendingRun = pending.find(item => item.failure)?.runId ?? '';
      if (!saved) { runId = ''; confirmed = false; }
      render(previousRun !== runId || previousLocked !== locked || previousAnchor !== ruinAnchor);
    } catch (cause) {
      if (current()) { error = message(cause); render(); }
    }
  }

  function save(confirm: boolean): Promise<unknown> {
    if (composing) return Promise.resolve();
    if (debounce) clearTimeout(debounce); debounce = null; editing = false;
    const capturedRun = runId;
    const capturedRefs = { ...refs };
    const capturedReferenceRevision = ++referenceRevision;
    const revision = client.contextRevision();
    const epoch = saveEpoch;
    confirmed = false; saving++;
    queue = queue.catch(() => undefined).then(async () => {
      if (disposed || epoch !== saveEpoch || client.contextRevision() !== revision || runId !== capturedRun) return;
      await client.facade().setButterflyReferences(capturedRun, capturedRefs, confirm);
      if (!disposed && client.contextRevision() === revision && runId === capturedRun && confirm
        && referenceRevision === capturedReferenceRevision && !editing) confirmed = true;
    }).catch(cause => {
      if (!disposed && client.contextRevision() === revision && runId === capturedRun) { error = message(cause); confirmed = false; }
    }).finally(() => { if (epoch === saveEpoch) { saving--; if (!disposed) updateControls(); } });
    return queue;
  }
  function markEdited(): void {
    referenceRevision++;
    if (confirmed && !composing) void save(false);
    editing = true; confirmed = false;
    root.querySelector('[data-return]')?.setAttribute('disabled', '');
    const badge = root.querySelector('.confirmation-state');
    if (badge) badge.textContent = '本轮方案待确认';
    if (debounce) clearTimeout(debounce);
    if (!composing) debounce = setTimeout(() => void save(false), 500);
    updateControls();
  }

  function statusKey(): 'locked' | 'confirmed' | 'saving' | 'pending' {
    return locked ? 'locked' : confirmed ? 'confirmed' : saving ? 'saving' : 'pending';
  }
  function statusLabel(): string {
    return locked ? '进入墟境后解锁' : confirmed ? '本轮方案已确认' : saving ? '正在保存…' : '本轮方案待确认';
  }
  function matchesPreset(target: typeof refs): boolean {
    return refs.scope === target.scope && refs.intensity === target.intensity
      && refs.mood === target.mood && refs.domain === target.domain && refs.absurdity === target.absurdity;
  }
  function updateControls(): void {
    const stateKey = statusKey();
    const badge = root.querySelector('.confirmation-state');
    if (badge) { badge.textContent = statusLabel(); badge.setAttribute('data-state', stateKey); }
    const confirmButton = root.querySelector<HTMLButtonElement>('[data-confirm]');
    if (confirmButton) {
      confirmButton.disabled = locked || returning || Boolean(saving);
      confirmButton.textContent = confirmed ? '方案已确认' : '确认本轮参考方案';
      confirmButton.setAttribute('data-state', confirmed ? 'confirmed' : 'ready');
    }
    const returnReady = !locked && confirmed && !saving && !returning;
    const returnButton = root.querySelector<HTMLButtonElement>('[data-return]');
    if (returnButton) { returnButton.disabled = !returnReady; returnButton.setAttribute('data-state', returnReady ? 'ready' : 'locked'); }
    const actionNote = root.querySelector('[data-actions-note]');
    if (actionNote) actionNote.textContent = confirmed ? '方案已确认，可随时启动遣返现世；若继续微调选项需重新确认。' : '第一步先确认本轮方案，再点击遣返现世；关注对象可留空。';
    root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach(button => {
      const preset = BUTTERFLY_PRESETS[Number(button.dataset.preset)];
      if (preset) button.setAttribute('aria-pressed', matchesPreset(preset.references) ? 'true' : 'false');
    });
    const feedback = root.querySelector<HTMLElement>('[data-console-error]');
    if (feedback) { feedback.textContent = error; feedback.hidden = !error; }
    if (!composing) {
      if (embedded) {
        const symbol = root.querySelector<HTMLElement>('[data-scope-mark]');
        const next = scopeMark(refs.scope);
        if (symbol && symbol.querySelector('img')?.dataset.eclipse !== next) symbol.innerHTML = illustration(next, theme);
      }
      const preview = root.querySelector('[data-style-preview]');
      if (preview) preview.textContent = butterflyStylePreview(refs);
      const absurdityMeaning = root.querySelector('[data-absurdity-meaning]');
      if (absurdityMeaning) absurdityMeaning.textContent = butterflyAbsurdityMeaning(refs.absurdity);
      const chipValues: Array<[string, string]> = [
        ['[data-chip-scope]', butterflyOptionCopy('scope', refs.scope)[0]],
        ['[data-chip-intensity]', butterflyOptionCopy('intensity', refs.intensity)[0]],
        ['[data-chip-absurdity]', `离奇 ${refs.absurdity}`],
        ['[data-chip-mood]', butterflyOptionCopy('mood', refs.mood)[0]],
        ['[data-chip-domain]', butterflyOptionCopy('domain', refs.domain)[0]],
      ];
      for (const [selector, text] of chipValues) {
        const chip = root.querySelector(selector);
        if (chip) chip.textContent = text;
      }
    }
  }

  function render(force = false): void {
    if (disposed) return;
    if (composing) { deferredRender = true; return; }
    // 保存/资料通知只刷新状态，不替换玩家仍在编辑或拖动的节点。
    if (!force && !locked && !returning && root.activeElement?.matches('[data-focus], [data-absurdity]')) { updateControls(); return; }
    const restore = preserveDomState(root);
    const disabled = locked || returning;
    const stateKey = statusKey();
    const returnReady = !locked && confirmed && !saving && !returning;
    const clampedAbsurdity = Math.max(0, Math.min(100, Number.isFinite(refs.absurdity) ? refs.absurdity : 35));
    root.innerHTML = `<style>${ruinCss}\n${creativeCss}\n${courtModuleCss}${embedded ? courtSheets(root, 'ruin') : ''}</style>
      <main class="ruin-app butterfly-console" data-theme="${theme}">
        <header class="creative-heading"><div class="butterfly-heading-copy"><span class="ruin-eyebrow">THE SHAPE OF A RIPPLE</span>
          <h2>蝴蝶效应工作台</h2><p>微调归返现世时的叙事倾向与观察尺度；实际行动与史实优先，不预定结局。</p></div>
          <div class="butterfly-heading-meta">${ruinAnchor ? `<span class="butterfly-anchor-chip">${escape(ruinAnchor)}</span>` : ''}<span class="confirmation-state" data-state="${stateKey}">${statusLabel()}</span></div></header>
        ${locked ? `<div class="empty-state"><div class="butterfly-empty-emblem" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="2.2"/><circle cx="12" cy="12" r="6" opacity=".68"/><circle cx="12" cy="12" r="9.6" opacity=".36"/></svg></div><strong>先走进一段历史</strong><p>进入墟境后设置本轮偏好；其他轮次的方案不会带进来。</p></div>` : `<div class="butterfly-workspace-body">
        <section class="reference-presets" aria-label="默认参考方案"><span class="reference-presets-label">快速预设</span>
          ${BUTTERFLY_PRESETS.map((preset, i) => `<button type="button" class="quiet-button" data-preset="${i}" aria-pressed="${matchesPreset(preset.references) ? 'true' : 'false'}" ${disabled ? 'disabled' : ''}>${escape(BUTTERFLY_PRESET_LABELS[preset.name] ?? preset.name)}</button>`).join('')}
          <button type="button" class="quiet-button butterfly-random-btn" data-random ${disabled ? 'disabled' : ''}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="8.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="8.5" cy="15.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="15.5" r="1.1" fill="currentColor" stroke="none"/></svg>随机一组</button>
        </section>
        <div class="butterfly-reference-grid">
          <section class="reference-group reference-group--focus" aria-label="影响重点"><header><span aria-hidden="true">01</span><div class="reference-group-title"><h3>观察哪里</h3><small class="reference-group-note">短例${BUTTERFLY_EXAMPLE_NOTICE}</small></div></header>
            ${select('scope')}
            <label class="field"><strong>关注对象（可选）</strong><input data-focus value="${escape(refs.focus)}" placeholder="人物、事件、地方或问题；可留空" ${disabled ? 'disabled' : ''}><small class="field-note">想靠近什么，不指定结局。如：某人去留、会战、聚落形成。</small></label>
          </section>
          <section class="reference-group reference-group--history" aria-label="历史发展"><header><span aria-hidden="true">02</span><div class="reference-group-title"><h3>怎样走岔</h3><small class="reference-group-note">短例${BUTTERFLY_EXAMPLE_NOTICE}</small></div></header>
            ${select('intensity')}
            <label class="field"><strong class="field-range-label"><span>离奇程度</span><output data-absurdity-label>${refs.absurdity}　${escape(butterflyAbsurdityCopy(refs.absurdity)[0])}</output></strong>
              <div class="butterfly-range-wrap"><input type="range" aria-label="离奇程度" min="0" max="100" step="1" data-absurdity value="${refs.absurdity}" style="--range-pct:${clampedAbsurdity}%" ${disabled ? 'disabled' : ''}><div class="butterfly-range-scale" aria-hidden="true"><span>朴素</span><span>微妙</span><span>离奇</span><span>奇诞</span><span>极诞</span></div></div><small class="field-note" data-absurdity-meaning>${escape(butterflyAbsurdityMeaning(refs.absurdity))}</small></label>
          </section>
          <section class="reference-group reference-group--experience" aria-label="阅读体验"><header><span aria-hidden="true">03</span><div class="reference-group-title"><h3>读来如何</h3><small class="reference-group-note">短例${BUTTERFLY_EXAMPLE_NOTICE}</small></div></header>
            ${select('mood')}${select('domain')}
          </section>
        </div>
        <footer class="creative-actions"><p class="creative-actions-note" data-actions-note>${confirmed ? '方案已确认，可随时启动遣返现世；若继续微调选项需重新确认。' : '第一步先确认本轮方案，再点击遣返现世；关注对象可留空。'}</p><div class="creative-actions-buttons">
          <button type="button" class="primary-button" data-confirm data-state="${confirmed ? 'confirmed' : 'ready'}" ${disabled || saving ? 'disabled' : ''}>${confirmed ? '方案已确认' : '确认本轮参考方案'}</button>
          <button type="button" class="quiet-button butterfly-return-btn" data-return data-state="${returnReady ? 'ready' : 'locked'}" ${!confirmed || saving || returning ? 'disabled' : ''}>${returning ? '正在准备归返…' : '遣返现世'}</button>
        </div></footer>
        ${pendingRun ? `<button type="button" class="quiet-button butterfly-retry-btn" data-retry ${returning ? 'disabled' : ''}>重试已冻结的蝴蝶效应</button>` : ''}
        <p class="error-message" data-console-error role="alert" ${error ? '' : 'hidden'}>${escape(error)}</p>
        <section class="butterfly-style-preview" aria-label="当前组合风格提示">
          <div class="butterfly-preview-head"><div class="butterfly-preview-title"><span class="butterfly-preview-kicker">RIPPLE PREVIEW</span><h3>这组可能写出…</h3></div><div class="butterfly-preview-chips" aria-hidden="true"><span class="butterfly-preview-chip" data-chip-scope></span><span class="butterfly-preview-chip" data-chip-intensity></span><span class="butterfly-preview-chip" data-chip-absurdity></span><span class="butterfly-preview-chip" data-chip-mood></span><span class="butterfly-preview-chip" data-chip-domain></span></div></div>
          <p data-style-preview role="status" aria-live="polite"></p>
          <small>仅提示风格；实际行动与史实优先，不预定结局。</small>
        </section></div>`}
        ${locked && pendingRun ? `<div class="butterfly-workspace-body"><button type="button" class="quiet-button butterfly-retry-btn" data-retry ${returning ? 'disabled' : ''}>重试已冻结的蝴蝶效应</button><p class="error-message" data-console-error role="alert" ${error ? '' : 'hidden'}>${escape(error)}</p></div>` : locked ? `<div class="butterfly-workspace-body" ${error ? '' : 'hidden'}><p class="error-message" data-console-error role="alert" ${error ? '' : 'hidden'}>${escape(error)}</p></div>` : ''}
      </main>`;
    root.querySelectorAll<HTMLSelectElement>('[data-reference]').forEach(element => element.addEventListener('change', () => {
      refs = { ...refs, [element.dataset.reference!]: element.value }; error = ''; void save(false); render();
    }));
    root.querySelector<HTMLInputElement>('[data-focus]')?.addEventListener('input', event => {
      refs.focus = (event.currentTarget as HTMLInputElement).value; markEdited();
    });
    root.querySelector<HTMLInputElement>('[data-absurdity]')?.addEventListener('input', event => {
      const slider = event.currentTarget as HTMLInputElement;
      refs.absurdity = Number(slider.value);
      const pct = Math.max(0, Math.min(100, Number.isFinite(refs.absurdity) ? refs.absurdity : 35));
      slider.style?.setProperty?.('--range-pct', `${pct}%`);
      const output = root.querySelector('[data-absurdity-label]');
      if (output) output.textContent = `${refs.absurdity}　${butterflyAbsurdityCopy(refs.absurdity)[0]}`;
      markEdited();
    });
    root.querySelector('[data-absurdity]')?.addEventListener('change', () => void save(false));
    root.querySelector('[data-focus]')?.addEventListener('change', () => void save(false));
    root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach(button => button.addEventListener('click', () => {
      refs = { ...BUTTERFLY_PRESETS[Number(button.dataset.preset)].references }; void save(false); render();
    }));
    root.querySelector('[data-random]')?.addEventListener('click', () => {
      refs = { ...randomButterflyReferences(), focus: refs.focus }; void save(false); render();
    });
    root.querySelector('[data-confirm]')?.addEventListener('click', () => { error = ''; void save(true); render(); });
    root.querySelector('[data-return]')?.addEventListener('click', () => void act(() => client.facade().returnRuin()));
    root.querySelector('[data-retry]')?.addEventListener('click', () => void act(() => client.facade().retryButterfly(pendingRun)));
    updateControls();
    restore();
  }
  function select(key: ActiveButterflySelectKey): string {
    return `<label class="field"><strong>${embedded && key === 'scope' ? '<span data-scope-mark aria-hidden="true">' + illustration(scopeMark(refs.scope), theme) + '</span>' : ''}${BUTTERFLY_FIELD_LABELS[key]}</strong><select data-reference="${key}" ${locked || returning ? 'disabled' : ''}>
      ${BUTTERFLY_OPTIONS[key].map(value => `<option value="${escape(value)}" ${refs[key] === value ? 'selected' : ''}>${escape(butterflyOptionCopy(key, value)[0])}</option>`).join('')}</select><small class="field-note">${escape((BUTTERFLY_MEANINGS[key] as Record<string, string>)[refs[key]])}</small></label>`;
  }
  async function act(work: () => Promise<unknown>): Promise<void> {
    if (returning) return;
    const revision = client.contextRevision();
    returning = true; error = ''; render();
    try { await work(); } catch (cause) { if (revision === client.contextRevision()) error = message(cause); }
    finally { if (!disposed && revision === client.contextRevision()) { returning = false; await refresh(); } }
  }
  render();
  return {
    refresh,
    setAppearance(appearance: WorkbenchAppearance) { theme = appearance.mode; applyAppearance(host, appearance); if (embedded) recolor(root, theme); root.querySelector('main')?.setAttribute('data-theme', theme); },
    dispose() { disposed = true; saveEpoch++; if (debounce) clearTimeout(debounce); reads.dispose(); offContext(); offData(); offStatus(); host.remove(); },
  };
}
function escape(value: string): string { return value.replace(/[&<>"']/gu, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!)); }
function message(cause: unknown): string { return cause instanceof Error ? cause.message : String(cause); }
