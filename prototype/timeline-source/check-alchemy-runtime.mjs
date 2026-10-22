import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(process.env.SHADOW_COURT_NODE_DEPS, 'playwright'));
const baseUrl = process.env.EYON_SOURCE_PREVIEW_URL || 'http://127.0.0.1:54492';
const evidence = path.join(import.meta.dirname, 'evidence', 'alchemy-runtime'); await mkdir(evidence, { recursive: true });
const bundle = await readFile(path.join(import.meta.dirname, 'build/alchemy-runtime-harness.js'));
const receipt = JSON.parse(await readFile(path.join(import.meta.dirname, 'runtime-source-receipt.json'), 'utf8'));
const browser = await chromium.launch({ headless: true, executablePath: process.env.SHADOW_COURT_BROWSER });
const rounds = [];
try {
  for (let round = 1; round <= 3; round++) {
    // Each run has a separate ephemeral browser storage partition. No existing
    // workbench or SillyTavern database is opened or deleted by this test.
    const context = await browser.newContext(); const page = await context.newPage();
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => requests.push(request.url()));
    await page.route(`${baseUrl}/__alchemy-runtime-test`, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><html lang="zh"><meta charset="utf-8"><title>Alchemy isolated runtime test</title><body>隔离的真实源码运行时测试<script type="module" src="/__alchemy-runtime-bundle.js"></script></body></html>' }));
    await page.route(`${baseUrl}/__alchemy-runtime-bundle.js`, route => route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: bundle }));
    await page.goto(`${baseUrl}/__alchemy-runtime-test`); await page.waitForFunction(() => !!window.AlchemyRuntimeHarness);
    const initial = await page.evaluate(() => window.AlchemyRuntimeHarness.initial());
    await page.reload(); await page.waitForFunction(() => !!window.AlchemyRuntimeHarness);
    const reloaded = await page.evaluate(() => window.AlchemyRuntimeHarness.afterReload());
    const bridge = await page.evaluate(() => window.AlchemyRuntimeHarness.historyBridge());
    const floorButtons = await page.evaluate(() => window.AlchemyRuntimeHarness.floorButtons());
    await page.evaluate(async () => { window.CombinedAlchemyTest = await window.AlchemyRuntimeHarness.combinedUi(); });
    const ui = [], uiCheck = (label, value) => { assert.ok(value, label); ui.push({ label, passed: true }); };
    const inspect = () => page.evaluate(() => window.CombinedAlchemyTest.inspect());
    const idle = () => page.waitForFunction(() => document.querySelector('#combined-alchemy-ui')?.firstElementChild?.shadowRoot?.querySelector('.alchemy-main')?.getAttribute('aria-busy') === 'false');
    const action = name => page.locator(`#combined-alchemy-ui [data-action="${name}"]`);
    await page.locator('#chat [data-eyon-alchemy-collect]').click();
    await page.locator('#combined-alchemy-ui [data-collection]').waitFor(); await idle();
    let observed = await inspect();
    uiCheck('小蛇收藏经实际事件通知自动进入材料页，完整原文入库且零调用零扣款', observed.storedCollections[0]?.sourceText === '旅人进城时被卫兵拦下，于是打算找一位担保人。' && observed.modelCalls === 0 && observed.variableWrites === 0 && observed.snapshot.balance === 10000);
    await page.locator('#combined-alchemy-ui [data-collection]').click(); await action('to-craft').click();
    await action('extract').click(); await page.locator('#combined-alchemy-ui [data-chain="chain_a"]').waitFor(); await idle();
    observed = await inspect();
    uiCheck('提取按钮调用实际解析与入库，意图仍为意图且不扣FP', observed.modelCalls === 1 && observed.storedCollections[0]?.chains[0]?.nodes[1]?.certainty === 'intention' && observed.variableWrites === 0);
    await page.locator('#combined-alchemy-ui [data-chain="chain_a"]').check();
    const chainBefore = JSON.stringify(observed.storedCollections[0].chains);
    for (const kind of ['empty', 'bad-quote', 'partial']) {
      await page.evaluate(value => window.CombinedAlchemyTest.extractionResponse(value), kind);
      await action('extract').click(); await idle(); observed = await inspect();
      const checked = await page.locator('#combined-alchemy-ui [data-chain="chain_a"]').isChecked();
      const text = await page.locator('#combined-alchemy-ui [data-notices]').innerText();
      if (kind === 'empty') {
        const state = { chainsPreserved: JSON.stringify(observed.storedCollections[0].chains) === chainBefore, checked, feedbackVisible: text.includes('此前因果链与选择均保留'), writes: observed.variableWrites, calls: observed.modelCalls };
        if (!state.chainsPreserved || !checked || !state.feedbackVisible || state.writes) console.log('Empty extraction UI diagnostic:', JSON.stringify({ ...state, text }));
        uiCheck('空结果真实UI保留旧链和勾选、显示非破坏性提示且不扣款', state.chainsPreserved && checked && state.feedbackVisible && state.writes === 0);
      }
      if (kind === 'bad-quote') uiCheck('引文不符真实UI保留旧链和勾选、解释具体节点而非裸Zod数组', JSON.stringify(observed.storedCollections[0].chains) === chainBefore && checked && text.includes('第1个节点的引文未逐字') && !text.includes('"code":') && observed.variableWrites === 0);
      if (kind === 'partial') uiCheck('部分成功真实UI保留合格链、说明单节点候选未采用并要求重新确认选择', observed.storedCollections[0].chains.length === 1 && !checked && text.includes('第2条未采用') && text.includes('不足两个节点') && observed.variableWrites === 0 && observed.snapshot.balance === 10000);
    }
    await page.setViewportSize({ width: 320, height: 800 });
    uiCheck('320px窄屏长校验反馈可换行且不撑出页面', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (round === 1) await page.screenshot({ path: path.join(evidence, 'extraction-partial-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 720 });
    const extractionCalls = observed.modelCalls;
    uiCheck('提取校验失败不会暗中重试，也不把反馈当成存档字段', extractionCalls === 4 && !('extraction' in observed.storedCollections[0]));
    await page.locator('#combined-alchemy-ui [data-chain="chain_a"]').check();
    await page.evaluate(() => window.CombinedAlchemyTest.craftResponse());
    await action('craft').click(); await page.locator('#combined-alchemy-ui .alchemy-reader[open]').waitFor(); await idle();
    observed = await inspect();
    uiCheck('生成按钮只保存300FP报价，余额不变、未自动启用且没有直接付款按钮', observed.snapshot.balance === 10000 && observed.variableWrites === 0 && observed.modelCalls === extractionCalls + 1 && observed.storedArtifacts.length === 1 && observed.snapshot.artifacts[0]?.state === 'ready' && observed.prompt === '' && await action('pay').count() === 0);
    await action('view-event-text').click();
    const editor = page.locator('#combined-alchemy-ui [data-event-source]');
    const source = await editor.inputValue();
    observed = await inspect();
    uiCheck('查看按钮展示真实入库的三关全文和逐字EJS，阅读不改变业务状态', await page.locator('#combined-alchemy-ui .event-path li').count() === 3 && source === observed.storedArtifacts[0].ejs && source.includes('getMessageVar') && observed.variableWrites === 0 && observed.modelCalls === extractionCalls + 1);
    const invalidEdit = source + '\n<% globalThis.stolen = true %>';
    await editor.fill(invalidEdit); await action('save-event').click(); await idle();
    observed = await inspect();
    uiCheck('编辑外壳被真实解析器拒绝，输入完整保留、原稿与FP不变、未执行JS', await editor.inputValue() === invalidEdit && observed.storedArtifacts[0].ejs === source && observed.variableWrites === 0 && await page.evaluate(() => globalThis.stolen === undefined));
    const edited = source.replace('守门人指出失踪的签名', '守门人正在核对一枚渡船铜扣');
    assert.notEqual(edited, source, 'Known source content exists for editing test');
    await editor.fill(edited);
    await page.evaluate(() => window.CombinedAlchemyTest.refreshUi()); await idle();
    uiCheck('普通数据刷新不覆盖尚未保存的全文与未保存状态', await editor.inputValue() === edited && (await page.locator('#combined-alchemy-ui [data-editor-state]').innerText()).includes('未保存'));
    await action('save-event').click(); await idle(); observed = await inspect();
    uiCheck('保存经实际控制器和IndexedDB回读，无模型调用、无重复扣费，安全编译后的正文一致', observed.storedArtifacts[0].document.nodes[0].content.includes('渡船铜扣') && observed.storedArtifacts[0].ejs.includes('渡船铜扣') && await editor.inputValue() === observed.storedArtifacts[0].ejs && observed.variableWrites === 0 && observed.modelCalls === extractionCalls + 1);
    if (round === 1) await page.screenshot({ path: path.join(evidence, 'combined-event-reader.png') });
    await action('activate').click(); await idle();
    observed = await inspect();
    uiCheck('未知宿主空闲能力不阻挡只读启用，首关和锁定报价已准备但未扣FP', observed.snapshot.artifacts[0]?.state === 'pending' && observed.prompt.includes('当前候选：查问') && observed.prompt.includes('首次正文启用与一次结算') && !observed.prompt.includes('当前候选：转交') && observed.variableWrites === 0 && observed.snapshot.balance === 10000);
    uiCheck('编辑后的场面真实进入活动投影，不是只改输入框', observed.prompt.includes('渡船铜扣'));
    if (round === 2) {
      await action('ask-abandon').click(); await action('confirm-abandon').click(); await idle(); observed = await inspect();
      uiCheck('第二轮取消未生效请求不扣款，卷宗保留并撤空追加内容', observed.snapshot.artifacts[0]?.state === 'ready' && observed.snapshot.balance === 10000 && observed.prompt === '' && observed.variableWrites === 0);
      await action('activate').click(); await idle();
    }
    if (round === 3) {
      await page.evaluate(() => window.CombinedAlchemyTest.bodySettlement('missing')); await idle(); observed = await inspect();
      uiCheck('第三轮首正文漏结算停在待核查，不改FP、不延后注入费用且不能重复启动', observed.snapshot.artifacts[0]?.settlement === 'unverified' && observed.snapshot.balance === 10000 && observed.prompt === '' && observed.variableWrites === 0 && await action('activate').count() === 0 && (await page.locator('#combined-alchemy-ui [data-settlement]').innerText()).includes('不会补扣'));
    }
    // Synthetic first-body MVU (round 3: explicit same-floor manual correction),
    // not production background payment or a live model call.
    await page.evaluate(() => window.CombinedAlchemyTest.bodySettlement('success')); await idle(); observed = await inspect();
    uiCheck('首正文MVU余额与付款记录被实际界面读回，工作台零变量写入且不再追加首次费用', observed.snapshot.balance === 9700 && observed.variableWrites === 0 && observed.snapshot.artifacts[0]?.state === 'active' && observed.snapshot.artifacts[0]?.settlement === 'confirmed' && !observed.prompt.includes('首次正文启用与一次结算'));
    for (const [count, title] of [[1, '转交'], [2, '归还']]) {
      await page.evaluate(n => window.CombinedAlchemyTest.advance(n), count); await idle(); observed = await inspect();
      uiCheck(`当前MVU合法推进到${title}，读卷保持展开且全文不被投影截断`, observed.prompt.includes(`当前候选：${title}`) && await page.locator('#combined-alchemy-ui .alchemy-reader[open]').count() === 1 && await page.locator('#combined-alchemy-ui .event-path li').count() === 3);
    }
    await page.evaluate(() => window.CombinedAlchemyTest.advance(3)); await idle(); observed = await inspect();
    uiCheck('结束自动清空实际追加内容，读卷仍存、无重复扣款或奖励', observed.prompt === '' && observed.snapshot.injectionStatus === 'clear' && observed.snapshot.artifacts[0]?.state === 'completed' && observed.variableWrites === 0 && observed.snapshot.balance === 9700 && observed.storedArtifacts.length === 1);
    await page.evaluate(() => window.CombinedAlchemyTest.remount()); await idle();
    await page.locator('#combined-alchemy-ui [data-tab="archive"]').click(); await page.locator('#combined-alchemy-ui [data-artifact]').click();
    await action('view-event-text').click(); observed = await inspect();
    uiCheck('界面卸载重挂后从实际数据库恢复完结卷宗，全文仍可查阅而不再追加', observed.snapshot.artifacts[0]?.state === 'completed' && observed.prompt === '' && await page.locator('#combined-alchemy-ui .event-path li').count() === 3 && observed.variableWrites === 0);
    await page.evaluate(() => window.CombinedAlchemyTest.dispose());
    uiCheck('联合流程清理阅读弹层、小蛇和组件，不遗留重复挂载', await page.locator('#combined-alchemy-ui, #chat [data-eyon-alchemy-collect], .alchemy-reader[open]').count() === 0);
    assert.equal(errors.length, 0, 'No uncaught browser errors');
    assert.ok(requests.every(url => url.startsWith(baseUrl + '/__alchemy-runtime-')), 'No remote or production API requests');
    const count = initial.checks.length + reloaded.checks.length + bridge.checks.length + floorButtons.checks.length + ui.length;
    rounds.push({ round, passed: count, initial, reloaded, bridge, floorButtons, combinedUi: { checks: ui, boundary: 'Real maintained UI/client, binder and controller share real IndexedDB; synthetic host/model/MVU only' }, errors, networkOnlyIsolatedHarness: true });
    console.log(`Real controller + IndexedDB round ${round}: ${count}/${count}`);
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(path.join(evidence, 'check-report.json'), JSON.stringify({
    boundary: '真实浏览器执行正式控制器/数据库/付款/投影；仅模型、宿主与MVU测试数据为合成',
    realHostVerified: false, realApiCalled: false, userDataTouched: false, sourceReceipt: receipt, rounds,
  }, null, 2));
}
