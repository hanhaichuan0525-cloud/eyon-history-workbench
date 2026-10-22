import { createRequire } from 'node:module';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(process.env.SHADOW_COURT_NODE_DEPS, 'playwright'));
const base = process.env.EYON_SOURCE_PREVIEW_URL || 'http://127.0.0.1:54493';
const evidence = path.join(import.meta.dirname, 'evidence/auto-era'); await mkdir(evidence, { recursive: true });
const receipt = JSON.parse(await readFile(path.join(import.meta.dirname, 'source-receipt.json'), 'utf8'));
const browser = await chromium.launch({ headless: true, executablePath: process.env.SHADOW_COURT_BROWSER });
const rounds = [];
try {
  for (let round = 1; round <= 3; round++) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 950 } }); const page = await context.newPage();
    const checks = [], errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message)); page.on('request', request => requests.push(request.url()));
    const check = (label, result) => { assert.ok(result, label); checks.push({ label, passed: true }); };
    await page.goto(`${base}/?revision=auto-era-navigation`, { waitUntil: 'networkidle' });
    const ruin = page.locator('.nav-button[data-view=ruin]'); await ruin.click();
    const era = page.locator('[data-era]'); await era.waitFor();
    check('新草稿默认自动识别，五个已知纪元和自定义仍可选择', await era.inputValue() === '自动识别纪元' && await era.locator('option').count() === 7);
    check('自动不是自定义占位，不显示自定义名称框', await page.locator('[data-custom-era]').count() === 0);
    check('侧栏计数与小箭头从DOM移除，保留真实折叠状态和子菜单', await page.locator('.nav-count,.nav-disclosure,.nav [data-count]').count() === 0 && await ruin.getAttribute('aria-expanded') === 'true' && await page.locator('[data-ruin-child=generation]').isVisible());
    await ruin.click(); check('没有箭头仍可折叠子菜单', await ruin.getAttribute('aria-expanded') === 'false');
    await ruin.click(); check('再次点击可展开原有子菜单', await page.locator('[data-ruin-child=generation]').isVisible());
    await page.locator('[data-direction]').fill('二叶的童年'); await page.locator('[data-location]').fill('艾尔文海姆-育木之环');
    await page.locator('[data-date="start.year"]').fill('740');
    await era.selectOption('神明纪元');
    check('手选纪元保留方向和已填年份，并保存正确的新选项而非旧值', await page.locator('[data-direction]').inputValue() === '二叶的童年' && await page.locator('[data-date="start.year"]').inputValue() === '740' && await page.evaluate(() => EyonHistoryWorkbench.getSettings().ruinDraft?.era) === '神明纪元');
    await era.selectOption('__custom_era__'); await page.locator('[data-custom-era]').fill('星辉历'); await page.locator('[data-direction]').focus();
    check('自定义纪年输入继续可用，未回落到默认时代', await page.locator('[data-custom-era]').inputValue() === '星辉历');
    await era.selectOption('自动识别纪元');
    check('切回自动保持年份和方向，草稿真实保存自动模式', await page.locator('[data-date="start.year"]').inputValue() === '740' && await page.evaluate(() => EyonHistoryWorkbench.getSettings().ruinDraft?.era) === '自动识别纪元');
    const before = await page.evaluate(() => JSON.stringify(EyonSourcePreview.inspect().runtime));
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 950 });
      check(`${width}px表单无横向溢出且可读取自动选项`, await page.locator('.content').evaluate(el => el.scrollWidth <= el.clientWidth + 1) && await era.inputValue() === '自动识别纪元');
      if (round === 1 && width !== 320) {
        await page.evaluate(() => { const visit = root => { for (const el of root.querySelectorAll('*')) { el.scrollTop = 0; if (el.shadowRoot) visit(el.shadowRoot); } }; visit(document); });
        await page.screenshot({ path: path.join(evidence, `${width}-era-form.png`) });
      }
    }
    await page.locator('[data-new-task]').click();
    check('新建任务回到自动模式，清空日期和方向，不改正式时地', await era.inputValue() === '自动识别纪元' && await page.locator('[data-date="start.year"]').inputValue() === '' && await page.locator('[data-direction]').inputValue() === '' && before === await page.evaluate(() => JSON.stringify(EyonSourcePreview.inspect().runtime)));
    check('没有调用生成或外部模型请求', requests.every(url => url.startsWith(base + '/')));
    check('浏览器没有未捕获异常', errors.length === 0);
    rounds.push({ round, checks, passed: checks.length, errors });
    console.log(`Auto-era/navigation UI round ${round}: ${checks.length}/${checks.length}`);
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(path.join(evidence, 'check-report.json'), JSON.stringify({ sourceReceipt: receipt, rounds, syntheticHost: true, realModelCalled: false, realHostVerified: false, driverAccepted: false }, null, 2));
}
