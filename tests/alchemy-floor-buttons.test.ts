import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { alchemyHostDocument } from '../src/ui/alchemyFloorButtons.ts';

const document = (chat = false) => ({ body: {}, querySelector: () => chat ? {} : null }) as unknown as Document;

test('floor entry prefers the readable host chat, not its own script iframe', () => {
  const top = document(), parent = document(true), local = document();
  assert.equal(alchemyHostDocument({ top: { document: top }, parent: { document: parent }, document: local }), parent);
});
test('late-created chat observes the accessible outer document rather than a permanently empty script iframe', () => {
  const top = document(), local = document();
  assert.equal(alchemyHostDocument({ top: { document: top }, document: local }), top);
});
test('cross-origin host access fails safely without weakening isolation', () => {
  const denied = Object.defineProperty({}, 'document', { get() { throw new Error('cross origin'); } });
  const local = document();
  assert.equal(alchemyHostDocument({ top: denied, parent: denied, document: local }), local);
  assert.equal(alchemyHostDocument({ top: denied }), null);
});
test('floor binder uses native floor headers, freezes raw source and cleans only owned controls', async () => {
  const source = await readFile(new URL('../src/ui/alchemyFloorButtons.ts', import.meta.url), 'utf8');
  assert.match(source, /#chat \.mes\[mesid\]/u);
  assert.match(source, /querySelector\('\.mes_buttons'\)/u);
  assert.match(source, /message\.message/u);
  assert.match(source, /options\.collect\(input\)/u);
  assert.match(source, /owned\.has\(button\)/u);
  assert.match(source, /observer\?\.disconnect\(\)/u);
  assert.doesNotMatch(source, /captureFloorHtml|messageFormatting|saveSnapshot|fetch\(/u);
  const entry = await readFile(new URL('../src/entry.ts', import.meta.url), 'utf8');
  assert.match(entry, /floorButtons\?\.dispose\(\)/u);
  assert.match(entry, /notice:.*emitStatus.*taskType: 'system'/u);
});
test('event text has an explicit reveal action and escaped EJS, while provenance and source browsing are folded', async () => {
  const ui = await readFile(new URL('../src/ui/alchemyWorkbench.ts', import.meta.url), 'utf8');
  assert.match(ui, /data-action="view-event-text" aria-expanded="\$\{eventTextOpen\}"/u);
  assert.match(ui, /<textarea[^\n]*class="event-source"[^\n]*\$\{e\(value\.text\)\}/u);
  assert.match(ui, /<details class="source-browser".*sourceBrowserOpen/u);
  assert.match(ui, /<details class="material-audit".*materialAuditOpen/u);
  assert.match(ui, /renderAlchemyTree\(collection, draft\.chainIds, chainDetailsOpen, locked\(\)\)/u);
  const tree = await readFile(new URL('../src/ui/shadowTree.ts', import.meta.url), 'utf8');
  assert.match(tree, /<details class="chain-detail".*opened\.has/u);
});
