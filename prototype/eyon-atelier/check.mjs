import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(process.env.EYON_NODE_DEPENDENCIES, 'playwright'));
const output = path.join(import.meta.dirname, 'evidence');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.EYON_BROWSER_BINARY });
const page = await browser.newPage({ viewport: { width:1366, height:900 } });
const failures = [];
const errors = [];
const checks = [];
const externalRequests=[];
page.on('request',request=>{if(!request.url().startsWith('http://127.0.0.1:54484/'))externalRequests.push(request.url());});
page.on('pageerror', error => errors.push(error.message));
page.on('response', response => { if(response.status() >= 400) failures.push(response.url()+':'+response.status()); });
const check = (label, condition) => { assert.ok(condition, label); checks.push(label); };
const nav = view => page.locator(`nav#navigation button[data-view="${view}"]`);
async function overflow(){return page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);}
async function themeSurface(){
  return page.evaluate(()=>{
    const root=getComputedStyle(document.documentElement),sidebar=getComputedStyle(document.querySelector('.sidebar'));
    return {image:getComputedStyle(document.querySelector('.palace-hero'),'::before').backgroundImage,sidebar:sidebar.backgroundImage,ink:sidebar.color,title:getComputedStyle(document.querySelector('.hero-art-title img')).filter,top:root.getPropertyValue('--sidebar-top').trim()};
  });
}
async function sidebarContrast(){
  return page.evaluate(()=>{
    const rgb=value=>value.startsWith('#')?[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)):value.match(/[\d.]+/g).slice(0,3).map(Number);
    const luminance=value=>rgb(value).map(n=>{const s=n/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;}).reduce((a,n,i)=>a+n*[.2126,.7152,.0722][i],0);
    const root=getComputedStyle(document.documentElement),top=root.getPropertyValue('--sidebar-top').trim(),bottom=root.getPropertyValue('--sidebar-bottom').trim();
    return ['.nav-caption','.sidebar-footer small','.nav-button:not(.active):not(:disabled)','.nav-button:disabled','.nav-lock','.nav-button.active'].map(selector=>{
      const node=document.querySelector(selector);if(!node)return {selector,ratio:21};
      const color=luminance(getComputedStyle(node).color),backgrounds=selector==='.nav-button.active'?[getComputedStyle(node).backgroundColor]:[top,bottom];
      return {selector,ratio:Math.min(...backgrounds.map(background=>{const lum=luminance(background);return (Math.max(color,lum)+.05)/(Math.min(color,lum)+.05);} ))};
    });
  });
}
try {
  await page.goto('http://127.0.0.1:54484/',{waitUntil:'networkidle'});
  await page.evaluate(()=>document.fonts.ready);
  check('正文楷体加载',await page.evaluate(()=>document.fonts.check('18px CourtKai')));
  check('工作台与正文默认均为霞鹜臻楷',await page.evaluate(()=>getComputedStyle(document.body).fontFamily.includes('CourtKai')&&getComputedStyle(document.querySelector('.prose')).fontFamily.includes('CourtKai')));
  check('全部首屏贴图加载',await page.evaluate(()=>[...document.images].every(i=>i.complete&&i.naturalWidth)));
  check('右上角角色已删除',await page.locator('.saint-portrait').count()===0);
  check('功能小图标全部保留原SVG',await page.locator('img.art-icon').count()===0&&await page.locator('#navigation .nav-button svg').count()===await page.locator('#navigation .nav-button').count());
  check('左上大徽印使用新平面贴图',await page.locator('.court-brand img.crest-image').evaluate(el=>el.getAttribute('src')==='assets/crest-flat-v2.png'&&el.complete&&el.naturalWidth>0));
  check('SVG符号引用有效',await page.locator('svg use').evaluateAll(nodes=>nodes.every(node=>document.getElementById(node.getAttribute('href').slice(1)))));
  check('日夜头图均已预加载',await page.evaluate(()=>['palace.png','palace-day.png'].every(name=>performance.getEntriesByType('resource').some(entry=>entry.name.endsWith('/assets/'+name)&&entry.responseEnd>0))));
  const night=await themeSurface();
  check('夜间宫殿与侧边栏配色',night.image.includes('palace.png')&&night.top==='#1a1425'&&night.title==='none');
  check('夜间侧栏文字对比度', (await sidebarContrast()).every(item=>item.ratio>=4.5));
  check('初始任务与蝴蝶锁定',!await nav('task').isEnabled()&&!await nav('butterfly').isEnabled());
  const ratio=await page.locator('.ruin-layout').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').map(parseFloat));
  check('桌面30/70比例',Math.abs(ratio[0]/(ratio[0]+ratio[1])-.3)<.015);
  await page.locator('[data-geo-mode="search"]').click();
  const geoControl=await page.getByLabel('检索 / 自定义地点').elementHandle();
  await page.getByLabel('检索 / 自定义地点').fill('幽谷');
  check('中文地名搜索对应层级',await page.locator('#geo-results').innerText().then(t=>t.includes('幽谷深林')&&t.includes('阿斯塔利亚大陆')));
  check('搜索输入没有重绘控件',await geoControl.evaluate(el=>el.isConnected));
  await page.locator('#geo-results [data-place="valley"]').click();
  await page.locator('.geo-path [data-place="valley"]').waitFor({state:'visible'});
  check('地点路径保留大陆全名',await page.locator('.geo-path').innerText().then(t=>t.includes('阿斯塔利亚大陆')&&t.includes('幽谷深林')));
  await page.locator('[data-place="continent"]').click();
  await page.getByLabel('继续选择地点').selectOption('empire');
  await page.getByLabel('继续选择地点').selectOption('province');
  await page.getByLabel('继续选择地点').selectOption('aethergard');
  check('四级地点选择可逐步前进',await page.locator('.geo-path').innerText().then(t=>t.includes('奥古斯提姆帝国')&&t.includes('艾瑟嘉德')));
  await page.locator('[data-geo-mode="custom"]').click();
  await page.getByLabel('检索 / 自定义地点').fill('阿斯塔利亚大陆的幽谷与王庭');
  await page.getByLabel('参考方向').fill('白蛇与旧钟楼，<img src=x onerror=alert(1)>');
  await page.locator('#theme-toggle').click();
  await page.waitForLoadState('networkidle');
  const day=await themeSurface();
  check('白天宫殿切换独立日光头图',day.image.includes('palace-day.png')&&day.image!==night.image);
  check('白天侧栏和标题同步切色',day.sidebar!==night.sidebar&&day.ink!==night.ink&&day.title!=='none');
  check('徽印随白天同步深色',await page.locator('.crest-image').evaluate(el=>getComputedStyle(el).filter!=='none'));
  check('白天侧栏文字对比度', (await sidebarContrast()).every(item=>item.ratio>=4.5));
  await page.screenshot({path:path.join(output,'desktop-ruin-day.jpg'),type:'jpeg',quality:90});
  check('配色切换保留草稿',await page.getByLabel('检索 / 自定义地点').inputValue()==='阿斯塔利亚大陆的幽谷与王庭');
  await nav('biography').click();await nav('ruin').click();
  check('切页保留中文与特殊字符',await page.getByLabel('参考方向').inputValue()==='白蛇与旧钟楼，<img src=x onerror=alert(1)>');
  check('草稿没有变成HTML',await page.locator('img[src="x"]').count()===0);
  await page.locator('#theme-toggle').click();
  check('切回夜晚恢复原图与配色',JSON.stringify(await themeSurface())===JSON.stringify(night));
  check('夜晚徽印恢复冷银原色',await page.locator('.crest-image').evaluate(el=>getComputedStyle(el).filter==='none'));
  await page.getByLabel('候选史稿 2',{exact:true}).click();
  check('候选切换刷新标题',await page.getByRole('heading',{name:'白蛇与未署名的来信'}).isVisible());
  await page.getByLabel('候选史稿 1',{exact:true}).click();
  await page.screenshot({path:path.join(output,'desktop-ruin.jpg'),type:'jpeg',quality:90});
  await page.getByRole('button',{name:'演示生成 3 篇史稿',exact:true}).click();
  check('生成开始即刷新等待状态',await page.locator('#generation-progress').isVisible()&&await page.locator('.pending-sheet').isVisible());
  await page.getByRole('heading',{name:'钟楼下的最后一盏灯',exact:true}).waitFor({state:'visible'});
  check('第一篇完成自动刷新',await page.locator('#progress-caption').innerText().then(t=>t.includes('1 / 3')));
  await page.getByRole('button',{name:'演示生成 3 篇史稿',exact:true}).waitFor({state:'visible'});
  check('三篇生成自动刷新',await page.getByRole('heading',{name:'雨中的无名旌旗'}).isVisible());
  check('节点随史稿切换对应现场',await page.locator('.node-detail').innerText().then(t=>t.includes('雨中')||t.includes('旗帜')));
  await page.getByRole('button',{name:'从此处进入',exact:true}).click();
  await page.getByRole('button',{name:'确认',exact:true}).click();
  await page.getByRole('heading',{name:'墟境任务',exact:true}).waitFor({state:'visible'});
  check('进入后解锁任务与蝴蝶',await nav('task').isEnabled()&&await nav('butterfly').isEnabled());
  await page.getByLabel('你想做什么').fill('我想问问雨中士兵，愿不愿意先放下旗帜。');
  await page.getByRole('button',{name:'拟定任务草案',exact:true}).click();
  check('任务草案读取演示意向',await page.getByLabel('任务详情').inputValue()==='我想问问雨中士兵，愿不愿意先放下旗帜。');
  await page.getByLabel('任务名称').fill('听见雨中的回答');
  await page.getByRole('button',{name:'写入演示输入框，待我发送',exact:true}).click();
  check('任务核准后仅暂存输入框',await page.getByLabel('演示输入框',{exact:true}).inputValue()==='我接受任务：听见雨中的回答。');
  check('核准后草案暂锁',!await page.getByLabel('任务名称').isEnabled());
  await page.screenshot({path:path.join(output,'desktop-task.jpg'),type:'jpeg',quality:90,fullPage:true});
  await nav('ruin').click();
  check('墟境内生成页锁定',await page.getByRole('heading',{name:'您已置身墟境'}).isVisible());
  await nav('butterfly').click();
  await page.getByLabel('波及范围',{exact:true}).selectOption('大陆');
  await page.getByLabel('关注对象',{exact:true}).fill('新的聚落和旧钟楼');
  const focusControl=await page.getByLabel('关注对象',{exact:true}).elementHandle();
  await page.getByLabel('关注对象',{exact:true}).fill('新的聚落和旧钟楼');
  check('关注对象中文输入不重绘',await focusControl.evaluate(el=>el.isConnected));
  await page.getByLabel('离奇程度',{exact:true}).press('End');
  check('选项释义即时更新',(await page.locator('#wave-preview').innerText()).includes('大陆')&&(await page.locator('#wave-preview').innerText()).includes('极诞'));
  check('未确认不能遣返',!await page.locator('#return-button').isEnabled());
  await nav('task').click();await nav('butterfly').click();
  check('任务与蝴蝶可来回切换',await page.getByLabel('关注对象',{exact:true}).inputValue()==='新的聚落和旧钟楼');
  await page.screenshot({path:path.join(output,'desktop-butterfly.jpg'),type:'jpeg',quality:90,fullPage:true});
  const views=['history','family','ruin','task','butterfly','biography','settings'];
  for(const width of [390,320]) {
    await page.setViewportSize({width,height:844});
    for(const theme of ['night','moon']){
      if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#theme-toggle').click();
      for(const view of views) {await nav(view).click();check(`${width}px/${theme}/${view}/无页面横溢`,!await overflow());}
    }
  }
  await page.setViewportSize({width:390,height:844});
  await nav('biography').click();
  await page.screenshot({path:path.join(output,'mobile-biography-day.jpg'),type:'jpeg',quality:90,fullPage:true});
  await page.locator('#theme-toggle').click();
  await page.screenshot({path:path.join(output,'mobile-biography.jpg'),type:'jpeg',quality:90,fullPage:true});
  await page.setViewportSize({width:1366,height:900});
  await nav('biography').click();await page.locator('#theme-toggle').click();
  await page.locator('[data-chapter="1"]').click();
  check('传记章节切换',await page.getByRole('heading',{name:'迁徙：河对岸的第一声'}).isVisible());
  await page.screenshot({path:path.join(output,'desktop-biography-moon.jpg'),type:'jpeg',quality:90});
  await nav('family').click();await page.getByRole('button',{name:'清空当前人物谱系',exact:true}).click();await page.keyboard.press('Escape');
  check('确认框Escape关闭',!await page.locator('dialog').isVisible());
  check('确认框焦点返回',await page.getByRole('button',{name:'清空当前人物谱系',exact:true}).evaluate(el=>el===document.activeElement));
  await nav('butterfly').click();
  await page.locator('#confirm-plan').click();
  await page.getByLabel('改写深度',{exact:true}).selectOption('时代回响');
  check('修改选项自动撤销遣返确认',!await page.locator('#return-button').isEnabled());
  await page.getByLabel('正文输入框（演示）').fill('我将围巾留给雨中的士兵，然后道别。');
  await page.locator('#confirm-plan').click();
  check('确认后允许演示遣返',await page.locator('#return-button').isEnabled());
  await page.locator('#return-button').click();await page.getByRole('button',{name:'确认',exact:true}).click();
  await page.getByRole('heading',{name:'历史长河',exact:true}).waitFor({state:'visible'});
  await page.locator('.departure-receipt summary').click();
  check('遣返保留输入框完整行动',await page.locator('.departure-receipt p').innerText()==='我将围巾留给雨中的士兵，然后道别。');
  check('遣返后回现世并重新锁定',!await nav('task').isEnabled()&&!await nav('butterfly').isEnabled());
  await nav('settings').click();
  check('工作台六项与正文五项字体可选',await page.locator('#workbench-font option').count()===6&&await page.locator('#prose-font option').count()===5);
  const fontControl=await page.locator('#workbench-font').elementHandle();
  for(const [key,family] of [['default','Microsoft YaHei'],['zhenkai','CourtKai'],['sans','Microsoft YaHei'],['song','Songti SC'],['kai','KaiTi'],['fang','FangSong']]){
    await page.locator('#workbench-font').selectOption(key);
    const actual=await page.evaluate(()=>['body','#workbench-font','#navigation .nav-button','.font-ui-preview'].map(selector=>getComputedStyle(document.querySelector(selector)).fontFamily));
    check(`工作台字体/${key}/即时应用`,actual.every(stack=>stack.includes(family)));
    for(const width of [320,390]){
      await page.setViewportSize({width,height:844});
      check(`${width}px/字体设置/${key}/无页面横溢`,!await overflow());
    }
  }
  check('字体切换未重绘控件',await fontControl.evaluate(el=>el.isConnected));
  await page.locator('#workbench-font').selectOption('zhenkai');
  for(const [key,family] of [['zhenkai','CourtKai'],['sans','Microsoft YaHei'],['song','Songti SC'],['kai','KaiTi'],['fang','FangSong']]){
    await page.locator('#prose-font').selectOption(key);
    const preview=await page.locator('.font-prose-preview').evaluate(el=>getComputedStyle(el).fontFamily);
    await nav('biography').click();
    const reading=await page.locator('.prose').evaluate(el=>getComputedStyle(el).fontFamily);
    const title=await page.locator('.manuscript h3').evaluate(el=>getComputedStyle(el).fontFamily);
    check(`正文字体/${key}/预览和实际阅读一致`,preview===reading&&title===reading&&reading.includes(family));
    check(`正文字体/${key}/不改变工作台`,await nav('biography').evaluate(el=>getComputedStyle(el).fontFamily.includes('CourtKai')));
    check(`390px/传记/${key}/无页面横溢`,!await overflow());
    await nav('settings').click();
    check(`正文字体/${key}/切页保留选项`,await page.locator('#prose-font').inputValue()===key);
  }
  await page.locator('#prose-font').selectOption('song');
  await page.locator('#reading-size').selectOption('较大');
  await page.locator('#theme-toggle').click();
  await nav('ruin').click();
  check('改字体和字号仍保留内容草稿',await page.getByLabel('参考方向').inputValue()==='白蛇与旧钟楼，<img src=x onerror=alert(1)>');
  check('阅读字号实际应用',await page.locator('.prose').evaluate(el=>getComputedStyle(el).fontSize)==='20px');
  await nav('settings').click();
  check('配色与切页保留三项排字设置',await page.locator('#workbench-font').inputValue()==='zhenkai'&&await page.locator('#prose-font').inputValue()==='song'&&await page.locator('#reading-size').inputValue()==='较大');
  check('英文品牌和标题贴图不受字体设置影响',await page.locator('.blackletter').evaluate(el=>getComputedStyle(el).fontFamily.includes('CourtBlackletter'))&&await page.locator('.hero-art-title img').evaluate(el=>el.complete&&el.naturalWidth>0));
  await page.locator('[data-settings-tab="data"]').click();
  await page.getByRole('button',{name:'重置演示草稿',exact:true}).click();await page.getByRole('button',{name:'确认',exact:true}).click();
  await page.locator('[data-settings-tab="appearance"]').click();
  check('重置草稿不重置外观设置',await page.locator('#workbench-font').inputValue()==='zhenkai'&&await page.locator('#prose-font').inputValue()==='song'&&await page.locator('#reading-size').inputValue()==='较大');
  await page.locator('#prose-font').selectOption('zhenkai');await page.locator('#reading-size').selectOption('标准');
  await page.screenshot({path:path.join(output,'mobile-font-settings.jpg'),type:'jpeg',quality:90,fullPage:true});
  await page.setViewportSize({width:1366,height:900});
  await nav('history').click();await nav('settings').click();
  await page.keyboard.press('Control+Home');
  await page.screenshot({path:path.join(output,'desktop-font-settings.jpg'),type:'jpeg',quality:90});
  // 最终网页的完整栏目和反复探索路径；仍不连接任何宿主能力。
  await page.locator('[data-settings-tab="api"]').click();
  check('API页不接收真实密钥',!await page.getByLabel('API 密钥（不接收凭据）').isEnabled());
  check('API地址只读示意',await page.getByLabel('接口地址（只读示意）').getAttribute('readonly')!==null);
  await page.locator('[data-settings-tab="retrieval"]').click();
  check('资料检索分组默认展开',await page.locator('.source-group[open]').count()===2);
  await page.locator('[data-draft="source:places"]').uncheck();
  await page.locator('[data-settings-tab="data"]').click();await page.locator('[data-settings-tab="retrieval"]').click();
  check('资料选项切页保留',!await page.locator('[data-draft="source:places"]').isChecked());
  await nav('history').click();
  await page.locator('[data-archive="1"]').click();
  check('档案标题与原文同步切换',await page.locator('.archive-reading').innerText().then(t=>t.includes('迟到的钟声')&&t.includes('渡船上')));
  await page.screenshot({path:path.join(output,'desktop-history.jpg'),type:'jpeg',quality:90,fullPage:true});
  await nav('biography').click();
  await page.getByLabel('检索传记').fill('不存在的典籍');
  check('书库没有命中时显示空态',await page.locator('#book-results').innerText().then(t=>t.includes('没有匹配')));
  await page.getByLabel('检索传记').fill('制琴');
  const bookSearch=await page.getByLabel('检索传记').elementHandle();
  check('书库搜索不重绘输入',await bookSearch.evaluate(el=>el.isConnected));
  await page.locator('.book-tab').click();
  await page.locator('.book-cover').waitFor({state:'visible'});
  check('书库点击结果打开封面',await page.locator('.book-cover').isVisible());
  await page.locator('[data-action="book-open"]').click();
  check('封面进入全文阅读',await page.locator('.prose').isVisible());
  await page.locator('[data-action="toggle-bio"]').click();
  await nav('ruin').click();
  check('传记跨模块加入重点参考',await page.locator('.reference-token').innerText().then(t=>t.includes('守钟人与制琴师')));
  await page.getByLabel('移除重点参考传记').click();
  check('传记参考可单独移除',await page.locator('.reference-token').count()===0);
  await page.getByLabel('所属纪元',{exact:true}).selectOption('自定义纪元');
  await page.getByLabel('纪年名称').fill('银鳞纪年');await nav('history').click();await nav('ruin').click();
  check('自定义纪年保留中文',await page.getByLabel('纪年名称').inputValue()==='银鳞纪年');
  await page.getByLabel('候选数量').selectOption('5');
  check('五候选对应五份史稿与时期',await page.locator('[data-candidate]').count()===5&&await page.locator('.period-config select').count()===5);
  await page.getByLabel('候选 5',{exact:true}).selectOption('稳定期');
  await page.getByLabel('候选史稿 5',{exact:true}).click();
  check('每候选时期可独立调整',await page.locator('.date-line').innerText().then(t=>t.includes('稳定期')));
  check('第五份节点对应渡口现场',await page.locator('.node-options').innerText().then(t=>t.includes('渡船')&&t.includes('粮袋')));
  await page.getByRole('button',{name:'演示生成 5 篇史稿',exact:true}).click();
  await page.getByRole('button',{name:'演示生成 5 篇史稿',exact:true}).waitFor({state:'visible'});
  check('五篇逐步生成完成后自动刷新',await page.getByRole('heading',{name:'渡口没有姓名的旅人',exact:true}).isVisible());
  await page.getByLabel('候选数量').selectOption('4');
  check('数量减少不留下越界候选',await page.locator('[data-candidate]').count()===4&&await page.getByRole('heading',{name:'小镇的无声戏台',exact:true}).isVisible());
  await page.getByRole('button',{name:'演示生成 4 篇史稿',exact:true}).click();
  await page.locator('[data-action="stop-generation"]').click();
  check('停止演示解除配置锁定',await page.getByLabel('参考方向').isEnabled()&&!await page.locator('#generation-progress').isVisible());
  await page.locator('[data-action="random-style"]').click();
  check('随机气质更新释义',Boolean(await page.locator('#ruin-style-hint').innerText()));
  await page.getByLabel('参考方向').fill('最后网页样稿的静态示例');
  await page.getByRole('button',{name:'从此处进入',exact:true}).click();await page.getByRole('button',{name:'确认',exact:true}).click();
  await nav('butterfly').click();
  check('新一轮不继承上轮遣返确认',!await page.locator('#return-button').isEnabled());
  await page.locator('[data-preset="3"]').click();
  check('默认方案对应当前六项设置',await page.getByLabel('波及范围',{exact:true}).inputValue()==='跨国'&&await page.getByLabel('改写深度',{exact:true}).inputValue()==='时代回响');
  await page.locator('#confirm-plan').click();await page.locator('[data-action="random-wave"]').click();
  check('随机替换后重新确认',!await page.locator('#return-button').isEnabled());
  const longAction='我把最后的决定交还给现场的人。'.repeat(120);
  await page.getByLabel('正文输入框（演示）').fill(longAction);
  await page.locator('#confirm-plan').click();await nav('task').click();await nav('butterfly').click();
  check('最后行动切页不截断',await page.getByLabel('正文输入框（演示）').inputValue()===longAction);
  await page.locator('#return-button').click();await page.getByRole('button',{name:'确认',exact:true}).click();
  await page.locator('.departure-receipt summary').click();
  check('较长遣返行动完整保留',await page.locator('.departure-receipt p').innerText()===longAction);
  await nav('family').click();
  await page.locator('[data-person="马修"]').click();
  check('谱系详情随所选人物更新',await page.locator('#person-detail h3').innerText()==='马修');
  await page.locator('[data-action="family-reference"]').click();await nav('ruin').click();
  check('人物加入墟境参考',await page.getByLabel('重点参考人物').inputValue()==='马修');
  await nav('family').click();
  await page.getByLabel('身份与谱系方式').selectOption('构装体／机器人／创造物');
  check('特殊谱系展示创造链而非血亲',await page.locator('.family-toolbar').innerText().then(t=>t.includes('创造与传承'))&&await page.locator('[data-person]').count()===7);
  await page.locator('[data-person="艾琳二号"]').click();
  check('构装体详情区分同批个体',await page.locator('#person-detail').innerText().then(t=>t.includes('艾琳二号')&&t.includes('同批个体')));
  await page.getByLabel('放大谱系').click();await page.getByLabel('居中谱系').click();
  check('谱系缩放可恢复居中',await page.locator('.family-tree').evaluate(el=>Number(getComputedStyle(el).zoom)===1));
  await page.getByRole('button',{name:'清空当前人物谱系',exact:true}).click();await page.getByRole('button',{name:'确认',exact:true}).click();
  await page.getByRole('heading',{name:'尚无谱系',exact:true}).waitFor({state:'visible'});
  check('清空谱系呈现可恢复空态',await page.getByRole('heading',{name:'尚无谱系',exact:true}).isVisible());
  await page.getByRole('button',{name:'构建宗族谱系',exact:true}).click();
  check('谱系示例可重新构建',await page.locator('[data-person]').count()===7);
  await page.getByRole('button',{name:'清空当前人物谱系',exact:true}).click();await page.keyboard.press('Escape');
  check('确认后下一次Escape不执行旧动作',await page.locator('[data-person]').count()===7);
  await page.screenshot({path:path.join(output,'desktop-family.jpg'),type:'jpeg',quality:90,fullPage:true});
  for(const width of [768,900]){
    await page.setViewportSize({width,height:900});
    for(const view of ['history','family','biography','settings','ruin']){await nav(view).click();check(`${width}px/${view}/无页面横溢`,!await overflow());}
  }
  await page.setViewportSize({width:390,height:844});await nav('ruin').click();
  await page.screenshot({path:path.join(output,'mobile-ruin.jpg'),type:'jpeg',quality:90,fullPage:true});
  await page.locator('[data-action="reset-ruin"]').click();await page.getByRole('button',{name:'确认',exact:true}).click();
  await page.getByLabel('所属纪元',{exact:true}).selectOption('复兴纪元');
  for(const width of [320,390]){
    await page.setViewportSize({width,height:844});
    for(const appearance of ['night','moon']){
      if(await page.locator('html').getAttribute('data-theme')!==appearance)await page.locator('#theme-toggle').click();
      check(`${width}px/${appearance}/解锁的墟境完整配置无横溢`,!await overflow());
    }
  }
  const finalPage=await browser.newPage({viewport:{width:1366,height:900}});
  await finalPage.goto('http://127.0.0.1:54484/',{waitUntil:'networkidle'});
  await finalPage.evaluate(()=>document.fonts.ready);
  for(const appearance of ['night','moon']){
    if(await finalPage.locator('html').getAttribute('data-theme')!==appearance)await finalPage.locator('#theme-toggle').click();
    await finalPage.screenshot({path:path.join(output,'final-'+appearance+'.jpg'),type:'jpeg',quality:90});
  }
  await finalPage.close();
  check('整个流程没有外部网络请求',externalRequests.length===0);
  check('浏览器脚本无报错',errors.length===0);
  check('静态资源无404',failures.length===0);
  const report={status:'offline-preview-verified',checks,errors,failures,scope:'仅独立网页，不代表真实酒馆或模型验收',driverAccepted:false};
  await writeFile(path.join(output,'checks.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({passed:checks.length,errors,failures}));
} finally { await browser.close(); }
