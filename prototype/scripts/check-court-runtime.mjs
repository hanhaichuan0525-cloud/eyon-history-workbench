import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(process.env.EYON_NODE_DEPENDENCIES, 'playwright'));
const output = path.resolve(import.meta.dirname, '../court-runtime-evidence');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.EYON_BROWSER_BINARY });
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
const errors = [], failures = [], external = [], checks = [];
page.on('pageerror', e => errors.push(e.message));
page.on('response', r => { if (r.status() >= 400) failures.push(r.url() + ':' + r.status()); });
page.on('request', r => { if (!/^(http:\/\/127\.0\.0\.1:54486\/|data:|blob:)/.test(r.url())) external.push(r.url()); });
const check = (label, pass) => { checks.push({ label, pass: Boolean(pass) }); assert.ok(pass, label); };
const nav = view => page.locator(`nav.nav [data-view="${view}"]`);
const content = () => page.locator('.content');
async function shoot(name) {
  await content().evaluate(el => { el.scrollTop = 0; });
  await page.locator('.view.active').evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished.catch(() => {}))));
  await page.screenshot({ path: path.join(output, name + '.jpg'), type: 'jpeg', quality: 88 });
}
async function open(params = '') {
  await page.goto('http://127.0.0.1:54486/prototype/workbench-runtime.html?' + params, { waitUntil: 'networkidle' });
  await nav('ruin').waitFor();
  await page.evaluate(() => document.fonts.ready);
}
try {
  await open('view=ruin&mode=dark&simulate=ruin');
  check('正式 bundle 挂载新王庭，不是演示重写界面', await page.locator('.palace-hero').count() === 1);
  check('字库加载成功', await page.evaluate(() => [...document.fonts].filter(f => f.family.startsWith('EyonCourt')).every(f => f.status === 'loaded')));
  check('界面固定旧黑体，不受正文字体影响', await page.locator('.ruin-app').first().evaluate(el => getComputedStyle(el).fontFamily.includes('Microsoft YaHei') && !getComputedStyle(el).fontFamily.includes('EyonCourtKai')));
  check('标题与徽印贴图为内嵌资源', await page.locator('.court-art-title,.brand-mark img').evaluateAll(list => list.length === 2 && list.every(i => i.complete && i.naturalWidth && i.src.startsWith('data:image/webp'))));
  check('功能小图标仍为 SVG', await page.locator('.nav-icon svg').count() === 5);
  check('没有右上角色插画', await page.locator('.saint-portrait').count() === 0);
  await shoot('desktop-ruin-night');
  await page.locator('[data-geo-mode="search"]').click();
  const search = await page.locator('[data-geo-search]').elementHandle();
  await page.locator('[data-geo-search]').fill('幽谷');
  check('中文地点检索保留输入节点', await search.evaluate(el => el.isConnected && el.value === '幽谷'));
  check('搜索路径保留大陆名称', (await page.locator('[data-geo-results]').innerText()).includes('阿斯塔利亚大陆'));
  await page.locator('[data-geo-result="r"]').click();
  check('地点选择带入完整路径', (await page.locator('.geo-current-path').innerText()).includes('幽谷溪畔'));
  for (const view of ['timeline', 'genealogy', 'biography', 'settings']) {
    await nav(view).click();
    await shoot('desktop-' + view + '-night');
    check(view + ' 页面存在且无水平越界', await content().evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  }
  await page.locator('[data-tab="appearance"]').click();
  check('只有正文提供字体选择，界面选择已移除', await page.locator('[data-court-font="uiFont"]').count() === 0 && await page.locator('[data-court-font="proseFont"] option').count() === 5);
  check('正文初始为 14px 霞鹜臻楷', await page.locator('[data-court-font="readingSize"]').inputValue() === '14' && await page.locator('[data-court-font="proseFont"]').inputValue() === 'zhenkai');
  await page.locator('[data-court-font="proseFont"]').selectOption('song');
  await page.waitForFunction(() => EyonHistoryWorkbench.getSettings().appearance.proseFont === 'song');
  check('独立字体设置保存成功', await page.locator('.court-prose-preview').evaluate(el => getComputedStyle(el).fontFamily.includes('Songti')));
  await page.locator('[data-court-font="proseFont"]').selectOption('zhenkai');
  await page.locator('[data-appearance="mode"][data-value="light"]').click();
  await page.waitForFunction(() => EyonHistoryWorkbench.getSettings().appearance.mode === 'light');
  await nav('ruin').click();
  check('切页后中文地点保留', (await page.locator('.geo-current-path').innerText()).includes('幽谷溪畔'));
  await shoot('desktop-ruin-day');
  const light = await page.locator('.palace-hero').evaluate(el => getComputedStyle(el).backgroundImage);
  await nav('settings').click(); await page.locator('[data-tab="appearance"]').click();
  await page.locator('[data-appearance="mode"][data-value="dark"]').click();
  await nav('ruin').click();
  check('日夜使用不同宫殿头图', light !== await page.locator('.palace-hero').evaluate(el => getComputedStyle(el).backgroundImage));
  // UI-only facade generates fixture records; no model or Tavern message calls.
  await page.locator('[data-direction]').fill('女皇在卧室读书时的趣闻');
  await page.locator('.generate-button[data-generate]').click();
  await page.locator('.history-prose').first().waitFor({ timeout: 20000 });
  check('首篇完成自动出现全文', (await page.locator('.history-prose').first().innerText()).includes('寝殿只剩下一盏灯'));
  await page.waitForFunction(() => EyonHistoryWorkbench.listRuins().then(r => r[0]?.expandedCandidateIds.length === 3));
  check('三篇候选逐篇刷新', await page.locator('[data-candidate-tab-id]').count() === 3);
  check('正文字体与小字号生效', await page.locator('.history-prose').first().evaluate(el => getComputedStyle(el).fontFamily.includes('EyonCourtKai') && getComputedStyle(el).fontSize === '14px'));
  await shoot('desktop-ruin-generated');
  await page.evaluate(() => {
    previewRuinRecords[0].result.candidates[0].historyProse = '王庭原文与换行。\n\n'.repeat(2000) + '末尾完整标记：影蛇未眠。';
  });
  await page.locator('[data-candidate-tab-id="preview-candidate-0"]').click();
  await page.evaluate(() => EyonHistoryWorkbenchShell.refresh());
  check('长史稿完整显示，没有字符切断', (await page.locator('.history-prose').first().innerText()).endsWith('末尾完整标记：影蛇未眠。'));
  await nav('biography').click();
  await page.locator('[data-open-book]').click();
  check('传记正文使用独立楷体与小字号', await page.locator('.chapter-body').first().evaluate(el => getComputedStyle(el).fontFamily.includes('EyonCourtKai') && getComputedStyle(el).fontSize === '14px'));
  await shoot('desktop-biography-open-night');
  for (const width of [1366, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await open('view=timeline&mode=light&dossier=long');
    const sections = page.locator('.dossier-evidence-grid p,.dossier-evidence-grid li,.dossier-conclusion p');
    check(`${width}px 档案行动/证据/演变统一为 14px 正文字体`, await sections.evaluateAll(list => list.length === 5 && list.every(el => {
      const style = getComputedStyle(el);
      return style.fontSize === '14px' && style.fontFamily.includes('EyonCourtKai');
    })));
    check(`${width}px 档案完整显示且无横向溢出`, (await page.locator('.dossier-conclusion p').innerText()).endsWith('原文完整标记：长风仍在。') && await content().evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.locator('.causal-dossier').evaluate(el => el.scrollIntoView());
    await page.screenshot({ path: path.join(output, `archive-${width}-day.jpg`), type: 'jpeg', quality: 88 });
  }
  await page.setViewportSize({ width: 1366, height: 900 });
  await open('view=ruin&run=active&mode=dark');
  await nav('ruin').click();
  check('探索中锁定生成，开放任务/蝴蝶', !await page.locator('[data-ruin-child="generation"]').isEnabled() && await page.locator('[data-ruin-child="tasks"]').isEnabled());
  await page.locator('[data-ruin-child="tasks"]').click();
  await shoot('desktop-tasks-night');
  await page.locator('[data-ruin-child="butterfly"]').click();
  await page.locator('[data-focus]').fill('二叶的去留，幽谷的未来');
  check('蝴蝶中文关注对象可完整输入', await page.locator('[data-focus]').inputValue() === '二叶的去留，幽谷的未来');
  await shoot('desktop-butterfly-night');
  await page.locator('[data-ruin-child="tasks"]').click();
  await page.locator('[data-ruin-child="butterfly"]').click();
  check('任务与蝴蝶可反复切换', await page.locator('[data-focus]').isVisible());
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    check(`移动 ${width}px 无多余品牌占位`, !await page.locator('.brand').isVisible());
    for (const view of ['timeline', 'genealogy', 'biography', 'settings', 'ruin']) {
      await nav(view).click();
      check(`移动 ${width}px ${view} 无横向越界`, await content().evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      await shoot(`mobile-${width}-${view}`);
    }
    if (await nav('ruin').getAttribute('aria-expanded') !== 'true') await nav('ruin').click();
    check(`移动 ${width}px 展开三个子栏目`, await page.locator('[data-ruin-child="butterfly"]').isVisible());
    await page.locator('[data-ruin-child="butterfly"]').click();
    check(`移动 ${width}px 三张控制卡片不遮挡`, await content().evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await shoot(`mobile-${width}-butterfly`);
  }
  for (const mode of ['light', 'dark']) {
    await open('view=ruin&mode=' + mode);
    await page.locator('[data-geo-mode="custom"]').click();
    await page.locator('[data-location]').fill('阿斯塔利亚大陆-幽谷-溪畔');
    await page.locator('[data-direction]').fill('中文草稿，白蛇未眠。');
    check(`移动 ${mode} 地点和方向可完整输入`, await page.locator('[data-direction]').inputValue() === '中文草稿，白蛇未眠。');
    await shoot('mobile-320-ruin-' + mode);
  }
  await page.evaluate(() => EyonHistoryWorkbenchShell.dispose());
  check('卸载清理注册字体', await page.evaluate(() => [...document.fonts].every(f => !f.family.startsWith('EyonCourt'))));
  check('浏览器零运行错误', errors.length === 0);
  check('无缺失资源', failures.length === 0);
  check('没有字体/贴图外部请求', external.length === 0);
} catch (e) {
  errors.push(e.stack);
  await page.screenshot({ path: path.join(output, 'failure.jpg'), fullPage: true });
} finally {
  await writeFile(path.join(output, 'report.json'), JSON.stringify({ preview: 'production bundle + UI-only fixture facade; not live ST/model evidence', checks, errors, failures, externalRequests: external }, null, 2));
  await browser.close();
}
console.info(JSON.stringify({ checks: checks.length, failed: checks.filter(c => !c.pass).map(c => c.label), errors, failures, externalRequests: external }, null, 2));
if (errors.length || failures.length || external.length || checks.some(c => !c.pass)) process.exitCode = 1;
