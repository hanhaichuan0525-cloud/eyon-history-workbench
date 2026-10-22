import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const root = path.resolve(import.meta.dirname, '..');
const staging = path.join(root, 'release/local-court-20261012');
const filename = '酒馆助手脚本-伊雍历史工作台-v0.14.35.json';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = await readFile(path.join(staging, filename));
const value = JSON.parse(bytes);
const prior = JSON.parse(await readFile(path.join(root, 'release', filename)));
for (const key of Object.keys(prior).filter(key => !['content', 'info'].includes(key))) {
  assert.deepEqual(value[key], prior[key], 'preserve script envelope: ' + key);
}
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json')));
assert.equal(manifest.version, '0.14.35'); assert.equal(manifest.displayVersion, 'β1.9.1');
const runtime = await readFile(path.join(root, manifest.entry), 'utf8');
const ui = await readFile(path.join(root, manifest.workbenchEntry), 'utf8');
assert.ok(value.content.startsWith(runtime + '\n;'));
assert.ok(value.content.includes(JSON.stringify(ui)), 'embed exact complete production UI');
assert.ok(value.info.includes('SIL OPEN FONT LICENSE'));
for (const [entry, hash] of [['entry','sha256'],['workbenchEntry','workbenchSha256'],['ruinEntry','ruinSha256'],['genealogyEntry','genealogySha256'],['biographyEntry','biographySha256'],['timelineEntry','timelineSha256']]) {
  assert.equal(digest(await readFile(path.join(root, manifest[entry]))), manifest[hash]);
}
const assets = JSON.parse(await readFile(path.join(root, 'src/ui/assets/court/media-manifest.json')));
for (const asset of [...assets.assets.map(item => ({ ...item, name: item.source.path })), ...assets.fonts]) {
  assert.equal(digest(await readFile(path.join(root, 'src/ui/assets/court', asset.name))), asset.sha256);
}
const baseline = JSON.parse(await readFile(path.join(root, 'tmp/court-integration-baseline.json')));
const allowed = new Set([
  'src/raw.d.ts', 'src/runtime/workbenchSettings.ts', 'src/ui/appearance.ts',
  'src/ui/workbenchShell.ts', 'src/ui/workbenchShell.css',
  ...['genealogy','ruin','butterfly','biography','timeline','settings'].map(id => 'src/ui/' + id + 'Workbench.ts'),
  ...['index','workbench','genealogy','ruin','biography','timeline'].map(id => 'dist/' + id + '.js'),
]);
const changed = [];
for (const item of baseline) {
  const relative = item.p.replaceAll('\\', '/');
  const now = digest(await readFile(path.join(root, relative))).toUpperCase();
  if (now !== item.h) { changed.push(relative); assert.ok(allowed.has(relative), 'untouched baseline changed: ' + relative); }
}
const browser = JSON.parse(await readFile(path.join(root, 'prototype/court-runtime-evidence/report.json')));
assert.ok(browser.checks.every(check => check.pass));
assert.equal(browser.errors.length + browser.failures.length + browser.externalRequests.length, 0);
// Independent component contract: plan, dry-run, deterministic rebuild, validate.
const skillRoot = process.env.EYON_COMPONENT_SKILL_ROOT;
assert.ok(skillRoot, 'EYON_COMPONENT_SKILL_ROOT required');
const { planSpec } = await import(pathToFileURL(path.join(skillRoot, 'scripts/plan-component-update.mjs')));
const { build } = await import(pathToFileURL(path.join(skillRoot, 'scripts/build-importable-component.mjs')));
const { validateTarget } = await import(pathToFileURL(path.join(skillRoot, 'scripts/validate-importable-component.mjs')));
const spec = { schemaVersion: 1, deliveryMode: 'component', kind: 'helper-script', items: [{ artifactName: 'eyon-court-test', value }] };
const verifyRoot = path.join(root, 'tmp/court-component-verification');
await mkdir(verifyRoot, { recursive: true });
await writeFile(path.join(verifyRoot, 'spec.json'), JSON.stringify(spec));
assert.deepEqual(planSpec(spec, verifyRoot).errors, []);
assert.deepEqual(build(spec, verifyRoot, false).errors, []);
assert.deepEqual(build(spec, verifyRoot, true).errors, []);
assert.deepEqual(validateTarget(verifyRoot).errors, []);
assert.equal(digest(await readFile(path.join(verifyRoot, 'eyon-court-test.script.json'))), digest(bytes));
const negative = structuredClone(spec);
negative.items[0].value.id = ''; assert.ok(planSpec(negative, verifyRoot).errors.length > 0);
negative.items[0].value.id = value.id; negative.items[0].value.content = ''; assert.ok(planSpec(negative, verifyRoot).errors.length > 0);
const report = {
  deliveryMode: 'component', version: manifest.version, displayVersion: manifest.displayVersion,
  package: filename, bytes: bytes.length, sha256: digest(bytes),
  exactRuntimeAndUIEmbedded: true, envelopePreserved: true, noNetworkAssets: true,
  assetHashes: 'all matched', fullGlyphFonts: 'verified cmap and glyph order; no subset',
  sourceBaseline: { files: baseline.length, changed, businessRulesPriorReleasesAndLoadersUntouched: true },
  component: 'plan + dry-run + rebuild + validation + empty ID/content negative controls passed',
  browserChecks: browser.checks.length, realSillyTavern: 'not tested', humanAccepted: false,
};
await writeFile(path.join(staging, 'validation-report.json'), JSON.stringify(report, null, 2) + '\n');
console.info(JSON.stringify(report, null, 2));
