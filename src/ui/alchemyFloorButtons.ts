import type { AlchemyCollection } from '../alchemy/contracts.ts';
import { namespaceKey, type WorkbenchNamespace } from '../core/namespace.ts';
import type { TavernRuntime } from '../runtime/contracts.ts';
import { WORKBENCH_CONTEXT_EVENT, WORKBENCH_DATA_CHANGED_EVENT } from '../runtime/facade.ts';
import { fingerprintText } from '../runtime/transactionIdentity.ts';

const BUTTON = 'data-eyon-alchemy-collect';
const STYLE_ID = 'eyon-alchemy-floor-button-style';
const installations = new WeakMap<Document, () => void>();
const SNAKE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 3.5c2.7-1 6.5.3 6.5 2.6 0 1.8-2 2.9-4.5 2.9h-4c-3.8 0-6.5 1.7-6.5 4.1S7 17 10.5 17H14c2.9 0 4.5 1.1 4.5 2.8 0 1.6-1.7 2.7-4 2.7H8"/><circle cx="16.4" cy="5.3" r=".6" fill="currentColor" stroke="none"/><path d="m19.5 6 2-1m-2 1 2 1"/></svg>';

interface Options {
  document: Document;
  events: EventTarget;
  runtime: Pick<TavernRuntime, 'getChatMessages' | 'getMessageSwipeId'>;
  namespace(): WorkbenchNamespace;
  collections(namespace: WorkbenchNamespace): Promise<AlchemyCollection[]>;
  collect(input: { kind: 'chat'; id: string; hash: string }): Promise<AlchemyCollection>;
  notice(text: string, error: boolean): void;
}

/** Gouhua reference: #chat / .mes[mesid], header-local buttons, idempotent
 * rescanning and debounced DOM observation. Only the attachment pattern is used:
 * we freeze authoritative raw text, never copy/render HTML or toggle deletion. */
export function installAlchemyFloorButtons(options: Options): { refresh(): Promise<void>; dispose(): void } {
  const doc = options.document;
  installations.get(doc)?.();
  let disposed = false, epoch = 0, reading = 0;
  let scope = '';
  let saved = new Map<string, string>();
  const pending = new Set<string>();
  const owned = new Set<HTMLButtonElement>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const style = doc.createElement('style'); style.id = STYLE_ID;
  doc.getElementById(STYLE_ID)?.remove();
  style.textContent = `
    #chat button[${BUTTON}]{display:inline-flex;vertical-align:middle;align-items:center;justify-content:center;flex:0 0 auto;width:28px;height:28px;padding:4px;margin:0 2px;border:0;border-radius:5px;background:transparent;color:var(--SmartThemeBodyColor,#bba5d3);opacity:.68;cursor:pointer;touch-action:manipulation}
    #chat button[${BUTTON}] svg{width:18px;height:18px;pointer-events:none}
    #chat button[${BUTTON}][aria-pressed="true"]{color:var(--SmartThemeBodyColor,#9d75b8);background:rgba(158,119,193,.15);opacity:1}
    #chat button[${BUTTON}]:hover,#chat button[${BUTTON}]:focus-visible{opacity:1;background:rgba(158,119,193,.15);outline:1px solid currentColor;outline-offset:1px}
    #chat button[${BUTTON}]:disabled{opacity:.35;cursor:wait}
    @media(pointer:coarse){#chat button[${BUTTON}]{width:44px;height:44px}}
  `;
  (doc.head ?? doc.body).append(style);
  const currentScope = () => { try { return namespaceKey(options.namespace()); } catch { return ''; } };
  const keyOf = (id: string, hash: string) => `${id}:${hash}`;
  const source = (id: string) => {
    if (!/^\d+$/u.test(id)) return null;
    const message = options.runtime.getChatMessages(Number(id), { include_swipes: false })
      .find(item => item.message_id === Number(id));
    if (!message || message.role === 'system' || message.is_hidden || !message.message.trim()) return null;
    return { kind: 'chat' as const, id, hash: fingerprintText(`${message.swipe_id ?? options.runtime.getMessageSwipeId(message.message_id)}:${message.message}`) };
  };
  function scan() {
    if (disposed) return;
    for (const button of owned) if (!button.isConnected) owned.delete(button);
    const activeScope = currentScope();
    for (const row of Array.from(doc.querySelectorAll<HTMLElement>('#chat .mes[mesid]'))) {
      // Message-body HTML cannot impersonate an outer native floor.
      if (row.parentElement?.closest('.mes[mesid]')) continue;
      const id = row.getAttribute('mesid') ?? '';
      const input = activeScope ? source(id) : null;
      let button = Array.from(row.querySelectorAll<HTMLButtonElement>(`button[${BUTTON}]`)).find(button => owned.has(button));
      if (!input) { if (button) { button.remove(); owned.delete(button); } continue; }
      const header = row.querySelector('.mes_buttons') ?? row.querySelector('.extraMesButtons') ?? row.querySelector('.name_text');
      if (!header) continue;
      if (!button) {
        button = doc.createElement('button'); button.type = 'button';
        button.setAttribute(BUTTON, ''); button.innerHTML = SNAKE;
        owned.add(button);
        header.append(button);
      }
      const stored = activeScope === scope && saved.has(keyOf(input.id, input.hash));
      button.dataset.eyonScope = activeScope; button.dataset.eyonHash = input.hash;
      button.disabled = pending.has(`${activeScope}:${keyOf(input.id, input.hash)}`);
      button.setAttribute('aria-busy', String(button.disabled));
      button.setAttribute('aria-pressed', String(stored));
      button.title = stored ? '已收藏此楼的当前版本' : '收藏此楼，作为因果炼金材料';
      button.setAttribute('aria-label', `${stored ? '已收藏' : '收藏'}第 ${id} 楼的当前版本`);
    }
  }
  function schedule() {
    if (disposed || timer !== undefined) return;
    timer = setTimeout(() => { timer = undefined; scan(); }, 120);
  }
  async function refresh() {
    const ticket = ++reading, revision = epoch;
    let namespace: WorkbenchNamespace;
    try { namespace = options.namespace(); } catch { scope = ''; saved.clear(); scan(); return; }
    const nextScope = namespaceKey(namespace);
    if (nextScope !== scope) { scope = nextScope; saved.clear(); }
    scan();
    try {
      const collections = await options.collections(namespace);
      if (disposed || ticket !== reading || revision !== epoch || currentScope() !== nextScope) return;
      saved = new Map(collections.flatMap(item => item.source.kind === 'chat' && namespaceKey(item.namespace) === nextScope
        ? [[keyOf(String(item.source.messageId), item.source.hash), item.key]] : []));
      scan();
    } catch { /* An unreadable cache is not evidence of a saved floor. */ }
  }
  const click = (event: Event) => {
    const target = event.target as Element | null;
    const button = typeof target?.closest === 'function' ? target.closest<HTMLButtonElement>(`button[${BUTTON}]`) : null;
    if (!button || !owned.has(button) || !doc.querySelector('#chat')?.contains(button)) return;
    event.preventDefault(); event.stopPropagation();
    const row = button.closest('.mes[mesid]'), id = row?.getAttribute('mesid') ?? '';
    const input = source(id), key = currentScope();
    if (!input || !key || button.dataset.eyonScope !== key || button.dataset.eyonHash !== input.hash) {
      options.notice('楼层或分页刚刚变化，请再点一次小蛇确认收藏', true); void refresh(); return;
    }
    const identity = `${key}:${keyOf(id, input.hash)}`;
    if (pending.has(identity)) return;
    if (scope === key && saved.has(keyOf(id, input.hash))) { options.notice('这个楼层版本已经收藏，材料保留在因果炼金中', false); return; }
    const revision = epoch; pending.add(identity); scan();
    void options.collect(input).then(collection => {
      if (disposed || revision !== epoch || key !== currentScope()) return;
      scope = key; saved.set(keyOf(id, input.hash), collection.key);
      options.notice('已收藏此楼完整原文；未调用模型，也未消耗 FP', false);
    }).catch(error => {
      if (!disposed && revision === epoch && key === currentScope()) options.notice(error instanceof Error ? error.message : '收藏失败，请稍后重试', true);
    }).finally(() => { pending.delete(identity); if (!disposed) scan(); });
  };
  const context = () => { epoch++; reading++; scope = ''; saved.clear(); pending.clear(); for (const button of owned) button.remove(); owned.clear(); void refresh(); };
  const changed = (event: Event) => {
    const views = (event as CustomEvent<{ views?: string[] }>).detail?.views;
    if (!views || views.includes('alchemy')) void refresh(); else schedule();
  };
  const Observer = doc.defaultView?.MutationObserver;
  const observer = Observer ? new Observer(schedule) : null;
  observer?.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['mesid', 'is_user', 'is_system'] });
  // Handle our button before a native header's own bubbling click action.
  doc.addEventListener('click', click, true);
  options.events.addEventListener(WORKBENCH_CONTEXT_EVENT, context);
  options.events.addEventListener(WORKBENCH_DATA_CHANGED_EVENT, changed);
  function dispose() {
    if (disposed) return; disposed = true; epoch++; reading++;
    if (timer !== undefined) clearTimeout(timer);
    observer?.disconnect(); doc.removeEventListener('click', click, true);
    options.events.removeEventListener(WORKBENCH_CONTEXT_EVENT, context);
    options.events.removeEventListener(WORKBENCH_DATA_CHANGED_EVENT, changed);
    for (const button of owned) button.remove(); owned.clear(); style.remove();
    if (installations.get(doc) === dispose) installations.delete(doc);
  }
  installations.set(doc, dispose);
  void refresh();
  return { refresh, dispose };
}

export function alchemyHostDocument(globalObject: Record<string, unknown>): Document | null {
  let fallback: Document | null = null;
  for (const name of ['top', 'parent', 'window']) {
    try {
      const document = (globalObject[name] as Window | undefined)?.document;
      if (document?.body) fallback ??= document;
      if (document?.body && document.querySelector('#chat')) return document;
    } catch { /* No cross-origin access workaround. */ }
  }
  const document = globalObject.document as Document | undefined;
  return fallback ?? (document?.body ? document : null);
}
