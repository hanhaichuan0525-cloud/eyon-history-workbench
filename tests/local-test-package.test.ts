import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const version = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8')).version;
const artifact = new URL(`../release/酒馆助手脚本-伊雍历史工作台-v${version}.json`, import.meta.url);
const hash = () => createHash('sha256').update(readFileSync(artifact)).digest('hex');

for (const local of [false, true]) test(`script package dry-run keeps existing artifacts and ${local ? 'explicitly labels local testing' : 'preserves default naming'}`, () => {
  const before = hash();
  const result = spawnSync(process.execPath, ['scripts/build-tavern-test-loader.mjs', '--dry-run', '--script-only', ...(local ? ['--local-test'] : [])], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.valid, true);
  assert.equal(report.localTest, local);
  assert.equal(report.scriptOnly, true);
  assert.equal(report.scriptId, 'eyon-history-workbench-loader');
  assert.equal(report.scriptName.includes('本地测试'), local);
  assert.equal(hash(), before, 'dry-run must not overwrite the installed/published artifact');
});
