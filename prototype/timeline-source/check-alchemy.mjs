import { createRequire } from 'node:module';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(process.env.SHADOW_COURT_NODE_DEPS, 'playwright'));
let packedUi = null, packedArtifact = null;
if (process.env.EYON_ALCHEMY_ARTIFACT) {
  assert.ok(process.env.EYON_ALCHEMY_MANIFEST, 'Packed-UI verification requires its exact build manifest');
  const file = path.resolve(process.env.EYON_ALCHEMY_ARTIFACT);
  const bytes = await readFile(file), artifact = JSON.parse(bytes);
  const manifest = JSON.parse(await readFile(process.env.EYON_ALCHEMY_MANIFEST, 'utf8'));
  // Decode only the maintained loader's JSON string literal. Never evaluate the
  // packaged runtime or import it into an existing/user browser session.
  const marker = 'const moduleUrl = hostWindow.URL.createObjectURL(new hostWindow.Blob(';
  const offset = artifact.content.lastIndexOf(marker);
  assert.ok(offset >= 0 && artifact.content.indexOf(marker) === offset, 'Expected exactly one maintained UI embedding');
  let start = artifact.content.indexOf('[', offset) + 1;
  while (/\s/u.test(artifact.content[start])) start++;
  assert.equal(artifact.content[start], '"');
  let end = start + 1, escaped = false;
  for (; end < artifact.content.length; end++) {
    const character = artifact.content[end];
    if (escaped) { escaped = false; continue; }
    if (character === '\\') { escaped = true; continue; }
    if (character === '"') break;
  }
  assert.ok(end < artifact.content.length, 'Embedded UI string must be complete');
  packedUi = JSON.parse(artifact.content.slice(start, end + 1));
  const uiSha256 = createHash('sha256').update(packedUi).digest('hex');
  assert.equal(uiSha256, manifest.workbenchSha256, 'Tested UI must exactly match the packaged build manifest');
  packedArtifact = { file: path.relative(path.resolve(import.meta.dirname, '../..'), file).replaceAll('\\', '/'),
    sha256: createHash('sha256').update(bytes).digest('hex'), version: manifest.version, uiSha256,
    runtimeExecuted: false, syntheticFacade: true };
}
const evidence = path.join(import.meta.dirname, 'evidence', packedArtifact ? 'alchemy-package' : 'alchemy');
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.SHADOW_COURT_BROWSER });
const rounds = [];
const baseUrl = process.env.EYON_SOURCE_PREVIEW_URL || 'http://127.0.0.1:54491';
try {
  for (let round = 1; round <= 3; round++) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
    const page = await context.newPage(), checks = [], errors = [];
    page.on('pageerror', error => errors.push(error.message));
    if (packedUi) await page.route('**/build/workbench.js*', route => route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: packedUi }));
    const check = (label, result) => { checks.push({ label, passed: Boolean(result) }); assert.ok(result, label); };
    const main = () => page.locator('.alchemy-main');
    const reader = () => page.locator('.alchemy-reader');
    const capture = async options => {
      if (await reader().isVisible()) await reader().evaluate(el => { el.scrollTop = 0; });
      await page.evaluate(async () => { const animations = []; const visit = root => { for (const element of root.querySelectorAll('*')) { animations.push(...element.getAnimations()); if (element.shadowRoot) visit(element.shadowRoot); } }; visit(document); await Promise.all(animations.map(animation => animation.finished.catch(() => {}))); });
      await page.screenshot(options);
    };
    const tab = name => page.locator(`.alchemy-tabs [data-tab=${name}]`).click();
    const action = name => page.locator(`.alchemy-main [data-action=${name}]`);
    const activeReaderAction = name => page.locator(`.alchemy-reader [data-action=${name}]`);
    const showSourceBrowser = async () => { const section = page.locator('.source-browser'); if (await section.count() && await section.getAttribute('open') === null) await section.locator('[data-source-browser]').click(); };
    const state = () => page.evaluate(() => EyonAlchemyPreview.inspect());
    const saved = async count => { await page.waitForFunction(n => EyonAlchemyPreview.inspect().data.artifacts.length === n, count); };
    const idle = async () => { await page.waitForFunction(() => { let busy; const visit = root => { busy ||= root.querySelector('.alchemy-main[aria-busy=true]'); for (const el of root.querySelectorAll('*')) if (el.shadowRoot) visit(el.shadowRoot); }; visit(document); return !busy; }); };
    await page.goto(`${baseUrl}/?view=alchemy`, { waitUntil: 'networkidle' });
    await page.locator('.source-browser').waitFor();
    check('材料页默认只露主操作，列表收藏入口按需展开且不重复大头图', await page.locator('.source-browser').getAttribute('open') === null && !await page.locator('.palace-hero').isVisible());
    await showSourceBrowser();
    await showSourceBrowser(); await page.locator('[data-source-id="23"]').waitFor();
    check('真实外壳独立炼金入口与三步页已挂载', await page.locator('nav [data-view=alchemy]').count() === 1 && await page.locator('.alchemy-tabs [role=tab]').count() === 3);
    if (round === 1) await capture({ path: path.join(evidence, 'desktop-materials.png') });
    await page.locator('[data-source-id="23"]').check(); await action('collect').click();
    await page.locator('[data-field=preference]').waitFor(); await idle();
    check('收藏只保存来源，不偷偷调用提取或炼成', (await state()).calls.filter(call => ['extract', 'craft'].includes(call)).length === 0 && (await state()).data.collections.length === 1);
    check('出处默认收起，不影响主要炼成操作', await page.locator('.material-audit').getAttribute('open') === null);
    await page.locator('.material-audit > summary').click();
    check('没有已绑定因果时可按需查看说明而非报错', await page.locator('.material-provenance summary').innerText().then(text => text.includes('0 条 · 未绑定')));
    await page.locator('.material-audit > summary').click();
    const preference = `英雄纪元的城门与桥梁，第 ${round} 种走向`;
    await page.locator('[data-field=preference]').fill(preference);
    await page.locator('[data-kind=monster]').click(); await page.locator('[data-field=tier]').selectOption(String(round + 1));
    await page.locator('.topbar [data-action=refresh]').click(); await idle();
    check('普通刷新保留未提交偏好、路线和层级', await page.locator('[data-field=preference]').inputValue() === preference && await page.locator('[data-field=tier]').inputValue() === String(round + 1));
    await action('extract').click(); await page.locator('[data-chain=gate]').waitFor(); await idle();
    await page.locator('.chain-detail').first().locator('summary').first().click();
    check('因果树展开为相连节点并保留逐条原文依据', await page.locator('.causal-tree .chain-link').count() === 5 && await page.locator('.chain-detail').first().getAttribute('open') !== null);
    if (round === 1) await capture({ path: path.join(evidence, 'desktop-causal-tree.png') });
    check('提取明确调用模型流程，没改FP余额', (await state()).calls.filter(call => call === 'extract').length === 1 && (await state()).data.balance === 12500);
    await page.locator('[data-chain=gate]').check(); await page.locator('[data-kind=event]').click();
    await page.evaluate(() => { const data = EyonAlchemyPreview.inspect().data; data.collections[0].provenance = { schema: 'eyon.alchemy.provenance.v1', status: 'stale', refs: [{kind:'canon-support',id:'old',branchId:'old',revision:2,status:'stale',match:'same-floor',claim:'<img src=x onerror=alert(1)>旧门被封',sourceRefs:['chat:23']}], warnings:['只作创作原料'] }; data.collections[0].sourceChanged = true; EyonAlchemyPreview.apply(data); }); await idle();
    check('旧史料保留冻结材料并可炼成，引用只按文字呈现', await page.locator('.material-provenance summary').textContent().then(text => text.includes('1 条 · 旧史料')) && await action('craft').isEnabled() && await page.locator('.material-provenance img').count() === 0);
    await page.evaluate(() => EyonAlchemyPreview.apply({ balance: null }));
    await page.waitForFunction(() => document.body.textContent !== '');
    await page.locator('.craft-settings .help').filter({ hasText: '尚未读到 FP' }).waitFor();
    check('未知余额不当作零或默认可支付', await action('craft').isDisabled());
    await page.evaluate(() => EyonAlchemyPreview.apply({ balance: 12500 })); await idle();
    await action('craft').click(); await saved(1); await reader().waitFor(); await idle();
    check('事件炼成按报价扣一次且未自动启用', (await state()).data.balance === 12200 && (await state()).data.artifacts[0].state === 'ready');
    check('默认读卷不展开整条事件链，留有明确查看按钮', await page.locator('#alchemy-event-text').isHidden() && await activeReaderAction('view-event-text').isVisible());
    await activeReaderAction('view-event-text').click();
    check('点击即可查阅完整事件链，未改变付款和激活状态', await page.locator('#alchemy-event-text').isVisible() && await page.locator('.event-path li').count() === 3 && (await state()).data.artifacts[0].state === 'ready');
    if (round === 1) await capture({ path: path.join(evidence, 'desktop-event-chain.png') });
    const editor = page.locator('[data-event-source]'), original = await editor.inputValue();
    check('EJS全文在大输入框完整展示且不执行', original.includes('getMessageVar') && original === (await state()).data.artifacts[0].ejs && await page.locator('#alchemy-event-text script').count() === 0);
    const draftText = original.replace('值夜人递来一张尚未晾干的通行凭证', '值夜人递来一枚刻着明日日期的铜扣');
    assert.notEqual(draftText, original);
    await editor.fill(draftText); await activeReaderAction('save-event').click(); await idle();
    check('保存事件全文真正更新结构文稿且不扣FP', (await state()).data.artifacts[0].document.nodes[0].content.includes('铜扣') && (await state()).data.balance === 12200);
    await editor.fill(draftText + '\n<script>mustNotRun()</script>');
    await activeReaderAction('save-event').click(); await idle();
    check('修改外壳失败完整保留输入，不执行或覆盖原稿', await editor.inputValue() === draftText + '\n<script>mustNotRun()</script>' && !(await state()).data.artifacts[0].ejs.includes('mustNotRun') && await page.locator('#alchemy-event-text script').count() === 0);
    await activeReaderAction('reset-event').click(); await activeReaderAction('confirm-reset-event').click();
    await activeReaderAction('view-event-text').click();
    check('可再次收起全文，查看不扣FP不启动事件', await page.locator('#alchemy-event-text').isHidden() && (await state()).data.balance === 12200 && (await state()).data.artifacts[0].state === 'ready');
    check('正文14px与操作字体分离', await page.locator('.alchemy-reader .alchemy-prose').first().evaluate(el => getComputedStyle(el).fontSize === '14px') && await page.locator('.alchemy-tabs button').first().evaluate(el => !getComputedStyle(el).fontFamily.includes('EyonCourtKai')));
    await page.locator('[data-reader-font]').selectOption('sans'); await idle();
    await page.locator('[data-reader-size]').selectOption('16'); await idle();
    check('读卷字体与字号保存并保持弹窗', await reader().isVisible() && await page.locator('.alchemy-reader .alchemy-prose').first().evaluate(el => getComputedStyle(el).fontSize === '16px'));
    await activeReaderAction('activate').click(); await idle();
    check('启用事件链与生成分离', (await state()).data.artifacts[0].state === 'active' && (await state()).calls.filter(call => call === 'activate').length === 1);
    await activeReaderAction('ask-abandon').click();
    check('首次点击放弃只出现确认，不改变进程', (await state()).data.artifacts[0].state === 'active' && await page.locator('.confirm-abandon').isVisible());
    await activeReaderAction('cancel-abandon').click();
    check('取消放弃保持进程', (await state()).data.artifacts[0].state === 'active');
    await activeReaderAction('ask-abandon').click(); await activeReaderAction('confirm-abandon').click(); await idle();
    check('确认放弃保留卷宗并停止接入', (await state()).data.artifacts.length === 1 && (await state()).data.artifacts[0].state === 'abandoned' && (await state()).data.injectionStatus === 'clear');
    await page.keyboard.press('Escape');
    check('Escape关闭读卷并把焦点交回条目', !await reader().isVisible() && await page.locator('[data-artifact]').first().evaluate(el => el.getRootNode().activeElement === el));
    await tab('craft'); await page.locator('[data-kind=monster]').click(); await page.locator('[data-field=tier]').selectOption(String(round));
    const expectedPrice = [200, 500, 1200][round - 1];
    await page.evaluate(() => EyonAlchemyPreview.fail('payment'));
    await action('craft').click(); await saved(2); await idle();
    check('生成后付款失败仍保留卷宗，余额没变', (await state()).data.artifacts[0].state === 'unpaid' && (await state()).data.balance === 12200);
    await tab('archive'); await page.locator('[data-artifact]').first().click();
    await page.evaluate(() => EyonAlchemyPreview.fail('payment', false));
    await activeReaderAction('pay').click(); await idle();
    check('恢复付款不重复生成，使用原报价', (await state()).data.balance === 12200 - expectedPrice && (await state()).calls.filter(call => call === 'craft').length === 2);
    check('展示怪物使用与实际入境契约相符的完整纪元时间和4至8层地点', (await state()).data.artifacts[0].document.time.startsWith('英雄纪元214年') && (await state()).data.artifacts[0].document.location.split('-').length >= 4 && (await state()).data.artifacts[0].document.location.split('-').length <= 8);
    await page.evaluate(() => EyonAlchemyPreview.apply({ canEnterHistory: false })); await idle();
    check('已有墟境时不能叠加入史', await activeReaderAction('enter-history').isDisabled());
    await page.evaluate(() => EyonAlchemyPreview.apply({ canEnterHistory: true })); await idle();
    if (round === 1) await capture({ path: path.join(evidence, 'desktop-monster.png') });
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      check(`${width}px读卷不横向溢出`, await reader().evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      if (width === 390 && round === 1) await capture({ path: path.join(evidence, 'mobile-monster.png') });
    }
    await activeReaderAction('enter-history').click(); await idle();
    check('入史是单独确认的接口调用，不自动宣告胜利', (await state()).calls.filter(call => call === 'enterHistory').length === 1 && (await state()).data.artifacts[0].state === 'active');
    await page.locator('nav [data-view=alchemy]').click(); await tab('archive'); await page.locator('[data-artifact]').first().click();
    await page.evaluate(() => { const data = EyonAlchemyPreview.inspect().data; data.artifacts[0].state = 'outside-history'; data.artifacts[0].currentPrompt = ''; data.canEnterHistory = true; data.injectionStatus = 'clear'; EyonAlchemyPreview.apply(data); }); await idle();
    check('离开历史仍显示可重返，绝不误标完成', await activeReaderAction('enter-history').isEnabled() && await page.locator('.alchemy-reader .reader-head').innerText().then(text => text.includes('未在挑战历史中')));
    await page.evaluate(() => { const data = EyonAlchemyPreview.inspect().data; data.artifacts[0].state = 'completed'; data.artifacts[0].currentPrompt = ''; data.injectionStatus = 'clear'; EyonAlchemyPreview.apply(data); }); await idle();
    check('终态卷宗不保留重入或领取按钮，正文接入已清空', await activeReaderAction('enter-history').count() === 0 && !await reader().innerText().then(text => text.includes('领取奖励')) && (await state()).data.injectionStatus === 'clear');
    await activeReaderAction('close-reader').click(); await tab('craft');
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      check(`${width}px炼成页无横向溢出`, await page.locator('.content').evaluate(el => el.scrollWidth <= el.clientWidth + 1) && await main().evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      if (width <= 390) check(`${width}px手机六个短标签可见`, await page.locator('nav .nav-short-label').evaluateAll(items => items.length === 6 && items.every(el => getComputedStyle(el).display !== 'none')));
      if (width === 390 && round === 1) await capture({ path: path.join(evidence, 'mobile-craft.png') });
    }
    await page.locator('.price-settings summary').click(); await page.locator('[data-price="0"]').fill(String(330 + round)); await action('save-prices').click(); await idle();
    check('调整价格只影响未来报价，旧卷宗与余额保留', (await state()).data.prices.event === 330 + round && (await state()).data.artifacts[1].price === 300 && (await state()).data.balance === 12200 - expectedPrice);
    await page.reload({ waitUntil: 'networkidle' }); await showSourceBrowser(); await page.locator('[data-source-id="23"]').waitFor();
    check('页面重载后材料、卷宗和已保存报价读回', (await state()).data.collections.length === 1 && (await state()).data.artifacts.length === 2 && (await state()).data.prices.event === 330 + round);
    await page.locator('nav [data-view=biography]').click(); await page.locator('[data-collect-biography-causality]').waitFor(); await page.locator('[data-collect-biography-causality]').click(); await page.locator('[data-field=preference]').waitFor(); await idle();
    check('传记可见入口收藏完整原文并转到炼成，不调用模型', (await state()).data.collections.length === 2 && (await state()).calls.filter(call => call === 'extract').length === 0);
    await page.locator('nav [data-view=settings]').click(); await page.locator('[data-tab=appearance]').click(); await page.locator('[data-appearance=mode][data-value=dark]').click(); await page.locator('nav [data-view=alchemy]').click();
    await tab('archive'); await page.locator('[data-artifact]').first().click(); await idle();
    check('夜间外观同步到炼金正文和读卷', await reader().evaluate(el => getComputedStyle(el).backgroundColor === 'rgb(32, 27, 43)'));
    if (round === 1) await capture({ path: path.join(evidence, 'desktop-night-monster.png') });
    const tiers = [];
    for (let tier = 1; tier <= 6; tier++) {
      await page.evaluate(tier => { const data = EyonAlchemyPreview.inspect().data; data.artifacts[0].document.tier = tier; EyonAlchemyPreview.apply(data); }, tier); await idle();
      tiers.push(await page.locator('.hunt-rank').evaluate(el => getComputedStyle(el).color));
      check(`第${tier}层狩猎卷宗有明确层级、追索征兆、弱点与条件战利品`, await page.locator('.hunt-rank').innerText().then(t => t.includes(['第一','第二','第三','第四','第五','第六'][tier-1])) && await page.locator('.hunt-rewards').count() === 1 && await page.locator('.hunt-grid').first().innerText().then(t => t.includes('追索征兆') && t.includes('破绽与准备')));
      if (round === 1 && tier === 4) {
        await capture({ path: path.join(evidence, 'desktop-night-epic.png') });
        await reader().evaluate(el => { el.style.maxHeight = 'none'; });
        await reader().screenshot({ path: path.join(evidence, 'hunt-dossier-full.png') });
        await reader().evaluate(el => { el.style.maxHeight = ''; });
      }
    }
    check('六个层级配色互异，不只依赖颜色识别等级', new Set(tiers).size === 6);
    await page.evaluate(() => { const data = EyonAlchemyPreview.inspect().data; data.artifacts[0].state = 'invalid'; data.artifacts[0].currentPrompt = '<script>alert("unsafe")</script>信号前置缺失'; data.artifacts[0].document.hook = '<img src=x onerror=alert(1)>' + '完整长文'.repeat(600); EyonAlchemyPreview.apply(data); }); await idle();
    check('异常状态不会冒充终态，所有来源文本按文字显示', await page.locator('.alchemy-reader .reader-head').innerText().then(text => text.includes('进程信号异常')) && await reader().locator('script,img').count() === 0 && await reader().innerText().then(text => text.includes('完整长文'.repeat(600))));
    await page.evaluate(() => { document.documentElement.style.zoom = '200%'; });
    check('200%阅读缩放时读卷仍可横向容纳', await reader().evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.evaluate(() => { document.documentElement.style.zoom = ''; });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    check('减少动效下状态切换直接到位', await page.locator('.alchemy-tabs').evaluate(el => getComputedStyle(el, '::before').transitionDuration === '0s'));
    await activeReaderAction('close-reader').click();
    await page.locator('nav [data-view=settings]').click(); await page.locator('[data-tab=api]').click(); await page.locator('[data-task=alchemy]').click();
    check('旧设置没有炼金API项时显示空白凭据，不误用别的模块', await page.locator('#api-url').inputValue() === '' && await page.locator('#api-key').inputValue() === '');
    await page.locator('nav [data-view=alchemy]').click(); await tab('materials'); await showSourceBrowser(); await page.locator('[data-source-id="21"]').check();
    await page.evaluate(() => EyonAlchemyPreview.fail('collect')); await action('collect').click(); await idle();
    check('收藏失败保持原文选择，未增加材料', await page.locator('[data-source-id="21"]').isChecked() && (await state()).data.collections.length === 2);
    await page.evaluate(() => EyonAlchemyPreview.fail('collect', false));
    await page.evaluate(() => EyonAlchemyPreview.pause('collect')); await action('collect').click();
    await page.evaluate(() => EyonSourcePreview.switchContext(EyonSourcePreview.initial)); await page.evaluate(() => EyonAlchemyPreview.release('collect')); await idle();
    await showSourceBrowser(); await page.locator('[data-source-id="23"]').waitFor();
    check('切换聊天清空旧选择和草稿，延迟结果不污染新聊天', (await state()).data.collections.length === 0 && !await page.locator('[data-source-id="21"]').isChecked() && !await reader().isVisible());
    await page.evaluate(() => { EyonHistoryWorkbench.alchemy = undefined; }); await page.locator('.topbar [data-action=refresh]').click(); await main().getByText('因果炼金尚未就绪').waitFor();
    check('接口缺失清楚显示未就绪，不伪装成功或保留旧余额', await page.locator('[data-balance]').innerText() === '未读取' && await action('craft').count() === 0);
    if (errors.length) console.error(JSON.stringify({ round, errors }, null, 2));
    check('浏览器没有未捕获异常', errors.length === 0);
    rounds.push({ round, passed: checks.length, checks, errors });
    console.log(`Alchemy UI round ${round}: ${checks.length}/${checks.length}`);
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(path.join(evidence, 'check-report.json'), JSON.stringify({ source: packedArtifact ? 'exact UI decoded from delivered script + synthetic preview facade' : 'real maintained UI + synthetic preview facade', packedArtifact, realHostVerified: false, driverAccepted: false, rounds }, null, 2));
}
