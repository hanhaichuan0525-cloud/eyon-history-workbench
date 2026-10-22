/* Presentation proposal, not a host adapter. Only synthetic snapshot and local appearance settings. */
(() => {
  const $=id=>document.getElementById(id);
  const fonts={zhenkai:'EyonCourtKai,"LXGW ZhenKai",KaiTi,serif',sans:'"Microsoft YaHei","PingFang SC",system-ui,sans-serif',song:'"Noto Serif SC","Songti SC",STSong,SimSun,serif',kai:'"Kaiti SC",STKaiti,KaiTi,serif',fang:'STFangsong,FangSong,serif'};
  const settingsKey='eyon-timeline-lite:appearance';
  const params=new URLSearchParams(location.search);
  let appearance={mode:'light',proseFont:'zhenkai',size:14};
  try{const saved=JSON.parse(localStorage.getItem(settingsKey)||'{}');appearance={mode:saved.mode==='dark'?'dark':'light',proseFont:fonts[saved.proseFont]?saved.proseFont:'zhenkai',size:[14,16,18].includes(saved.size)?saved.size:14};}catch{/* Optional appearance storage. */}
  if(['dark','light'].includes(params.get('theme'))) appearance.mode=params.get('theme');
  let snapshot=structuredClone(ShadowCourtOverview.previewSnapshot),failures={};
  // Vary saved anchors to make the trip readable. This never alters supplied real records.
  const sampleAnchors=[
    {reality:{time:'复兴纪元488年 · 3月1日 · 10:25',location:'奥古斯提姆帝国 · 艾瑟嘉德 · 墨羽书肆门厅与沙龙回廊'},ruinEntry:{time:'神明纪元740年 · 8月15日 · 09:10',location:'艾尔文海姆 · 育木之环 · 上层配药室'},ruinExit:{time:'神明纪元740年 · 8月15日 · 11:35',location:'艾尔文海姆 · 育木之环 · 药圃外石阶'}},
    {reality:{time:'复兴纪元488年 · 3月1日 · 19:40',location:'艾瑟嘉德 · 军港调度分局 · 海事综合档案库房东侧借阅台'},ruinEntry:{time:'创世纪元129年 · 10月3日 · 23:12',location:'卡拉什利亚斯 · 孤悬天壁 · 背风岩隙'},ruinExit:{time:'创世纪元129年 · 10月4日 · 00:08',location:'卡拉什利亚斯 · 孤悬天壁 · 石龛台面'}},
    {reality:{time:'复兴纪元488年 · 3月1日 · 10:25',location:'奥古斯提姆帝国 · 艾瑟嘉德 · 军港调度分局门外'},ruinEntry:{time:'复兴纪元450年 · 4月5日 · 16:45',location:'梵尼亚 · 神迹群山 · 聚居峰谷 · 哈姆斯沃思旧宅石灶间'},ruinExit:{time:'复兴纪元450年 · 4月5日 · 16:50',location:'梵尼亚 · 神迹群山 · 聚居峰谷 · 旧宅石灶间'}},
  ];
  snapshot.butterflies.forEach((record,index)=>{record.request.anchors=sampleAnchors[index];record.updatedAt=300-index;});
  snapshot.runtime={...snapshot.runtime,realityTime:sampleAnchors[0].reality.time,realityLocation:sampleAnchors[0].reality.location,ruinTime:sampleAnchors[0].ruinExit.time,ruinLocation:sampleAnchors[0].ruinExit.location,flowState:params.get('state')==='active'?'exploring':'idle',runId:params.get('state')==='active'?'另一段探索旅程':''};
  const initialSnapshot=structuredClone(snapshot);
  let overview=ShadowCourtOverview.project(snapshot,failures),timeView=active()?'ruin':'reality',selectedKey='',opener=null;
  function active(){return overview.runtime.flowState!=='idle';}
  function setText(id,value){$(id).textContent=value;}
  function icon(name){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('aria-hidden','true');const use=document.createElementNS(svg.namespaceURI,'use');use.setAttribute('href','#i-'+name);svg.append(use);return svg;}
  function element(tag,className,value){const el=document.createElement(tag);if(className)el.className=className;if(value!==undefined)el.textContent=value;return el;}
  function timeText(value){
    const el=element('p','stage-time'),parts=value.split(' · ');
    if(parts.length>1&&parts[0].endsWith('年')){el.append(element('span','time-era',parts.shift()),element('span','time-delimiter',' · '),element('span','time-date',parts.join(' · ')));}
    else el.textContent=value;
    el.title=value;return el;
  }
  function openDialog(id){if(!$(id).open)$(id).showModal();}
  function notice(title,value){setText('notice-title',title);setText('notice-text',value);openDialog('notice');}
  function saveAppearance(){applyAppearance();try{localStorage.setItem(settingsKey,JSON.stringify(appearance));}catch{/* Storage failure does not block reading. */}}
  function applyAppearance(){document.documentElement.dataset.theme=appearance.mode;document.documentElement.style.setProperty('--prose',fonts[appearance.proseFont]);document.documentElement.style.setProperty('--prose-size',appearance.size+'px');$('theme-setting').value=appearance.mode;$('prose-font').value=appearance.proseFont;$('prose-size').value=String(appearance.size);$('theme-toggle').setAttribute('aria-label',appearance.mode==='light'?'切换夜晚模式':'切换白天模式');$('theme-toggle').replaceChildren(icon(appearance.mode==='light'?'moon':'sun'));}
  function renderTime(){
    const runtime=overview.runtime,isActive=active();
    setText('reality-time',runtime.realityTime||'时刻未记录');setText('reality-location',runtime.realityLocation||'地点未记录');setText('reality-note',isActive?'归返锚点 · 已锁定':'当前所在');
    setText('ruin-time',isActive?(runtime.ruinTime||'时刻未记录'):'未进入墟境');setText('ruin-location',isActive?(runtime.ruinLocation||'地点未记录'):'进入历史后可查阅');
    for(const name of ['reality','ruin']){const front=timeView===name;$(name+'-card').setAttribute('aria-hidden',String(!front));$(name+'-card').inert=!front;}
    $('time-switch').disabled=!isActive;$('time-switch').replaceChildren(icon(isActive?'river':'lock'),element('span','',!isActive?'墟境未进入':timeView==='ruin'?'查看现实锚点':'查看墟境'));
    setText('flow-state',runtime.stateLabel);setText('anchor-state',isActive?'现实锚点已锁定':'现实锚点随时地更新');setText('archive-count',overview.archives.length+' 份历史档案');setText('time-announcement',timeView==='ruin'?'正在查阅墟境时空':'正在查阅现实锚点');
    document.querySelectorAll('[data-panel]').forEach(button=>button.disabled=button.dataset.panel==='generation'?isActive:!isActive);
  }
  function renderArchives(){
    const focusKey=document.activeElement?.dataset?.archiveKey;
    $('archive-list').replaceChildren();setText('list-count',overview.archives.length+' 份');$('archive-empty').hidden=!!overview.archives.length;
    for(const record of overview.archives){
      const row=element('button','archive-row');row.type='button';row.dataset.archiveKey=record.key;row.setAttribute('aria-label','查阅'+record.title);
      const mark=element('span','archive-icon');mark.append(icon('book'));
      const body=element('span'),meta=element('span','archive-meta'),date=element('span','archive-date');
      const parts=(record.route[1][1]||'时刻未记录').split(' · ');
      if(parts.length>1){date.append(element('span','archive-date-part',parts.shift()),element('span','archive-date-part','· '+parts.join(' · ')));}else date.textContent=parts[0];
      meta.append(element('span','archive-kind',record.scope),date,element('span','archive-status',record.status));body.append(element('strong','archive-title',record.title),meta);
      const read=element('span','archive-read');read.append(element('span','','查阅'),icon('arrow'));row.append(mark,body,read);row.addEventListener('click',()=>readRecord(record.key,row));$('archive-list').append(row);
    }
    if(focusKey){const row=[...$('archive-list').children].find(el=>el.dataset.archiveKey===focusKey);row?.focus({preventScroll:true});}
  }
  function renderRecord(record){
    const scroll=$('reader').scrollTop;
    setText('reader-title',record.title);setText('record-scope',record.scope||'范围未记录');setText('record-status',record.status);setText('record-failure',record.failure);$('record-failure').hidden=!record.failure;
    $('record-route').replaceChildren();
    const labels=['现世出发','墟境进入','墟境离开'];
    labels.forEach((label,index)=>{const step=record.route[index]||[];const node=element('li','journey-node'+(index?' historical':''));const heading=element('div','node-heading');heading.append(element('span','node-num',String(index+1).padStart(2,'0')),element('strong','',label));node.append(heading,timeText(step[1]||'时刻未记录'),element('p','stage-location',step[2]||'地点未记录'));if(index<2){const connector=element('span','route-connector');connector.setAttribute('aria-hidden','true');connector.append(element('span','',index===0?'穿越':'探索'));node.append(connector);}$('record-route').append(node);});
    setText('record-action',record.action);$('record-evidence').replaceChildren();
    if(record.retryable)$('record-evidence').append(element('li','','等待重新归档后核定'));else record.evidence.forEach(value=>$('record-evidence').append(element('li','',value)));
    setText('record-history',record.retryable?'因果链已经冻结，等待重新归档后落定':record.text);$('record-retry').hidden=!record.retryable;$('reader').scrollTop=scroll;
  }
  function readRecord(key,trigger){const record=overview.archives.find(item=>item.key===key);if(!record)return;selectedKey=key;opener=trigger||document.activeElement;renderRecord(record);$('reader').scrollTop=0;openDialog('reader');}
  function applySnapshot(value,failedRunReasons={}){
    const previousRun=overview.runtime.runId,wasActive=active();snapshot=structuredClone(value);failures={...failedRunReasons};overview=ShadowCourtOverview.project(snapshot,failures);
    if(!active()||wasActive!==active()||previousRun!==overview.runtime.runId) timeView=active()?'ruin':'reality';
    renderTime();renderArchives();
    if(selectedKey){const record=overview.archives.find(item=>item.key===selectedKey);if(record)renderRecord(record);else{selectedKey='';$('notice').close();$('reader').close();$('archive-heading').focus({preventScroll:true});}}
  }
  $('time-switch').addEventListener('click',()=>{if(!active())return;timeView=timeView==='ruin'?'reality':'ruin';renderTime();});
  $('theme-toggle').addEventListener('click',()=>{appearance.mode=appearance.mode==='light'?'dark':'light';saveAppearance();});
  document.querySelectorAll('[data-settings]').forEach(button=>button.addEventListener('click',()=>openDialog('settings')));
  $('theme-setting').addEventListener('change',event=>{appearance.mode=event.target.value;saveAppearance();});$('prose-font').addEventListener('change',event=>{appearance.proseFont=event.target.value;saveAppearance();});$('prose-size').addEventListener('change',event=>{appearance.size=Number(event.target.value);saveAppearance();});
  $('reader-close').addEventListener('click',()=>$('reader').close());$('reader').addEventListener('close',()=>{const trigger=[...$('archive-list').children].find(el=>el.dataset.archiveKey===selectedKey)||opener;trigger?.focus({preventScroll:true});});
  document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>$(button.dataset.close).close()));
  document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}));
  $('record-delete').addEventListener('click',()=>notice('删除档案','本次是网页展示预览，没有删除正式存档；正式接入时沿用原版删除确认与因果摘要保留流程。'));
  $('record-retry').addEventListener('click',()=>notice('重新归档','本次没有提交存档或调用模型；正式接入时沿用原版重新归档流程。'));
  $('refresh').addEventListener('click',()=>{applySnapshot(snapshot,failures);setText('time-announcement','当前展示资料已刷新');});
  $('ruin-nav-toggle').addEventListener('click',()=>{const expanded=$('ruin-nav-toggle').getAttribute('aria-expanded')!=='true';$('ruin-nav-toggle').setAttribute('aria-expanded',String(expanded));$('ruin-nav').hidden=!expanded;});
  document.querySelectorAll('[data-space]').forEach(button=>button.addEventListener('click',()=>notice(button.dataset.space,'本次只预览历史长河与档案查阅，其他模块仍保持v0.14.40的原实现，没有执行任何生成或遣返。')));
  $('mobile-nav').append(...[...document.querySelector('.nav-list').children].map(node=>node.cloneNode(true)));
  $('mobile-nav').querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
  $('mobile-nav').querySelector('[aria-controls]').removeAttribute('aria-controls');
  $('mobile-nav').querySelector('.selected').addEventListener('click',()=>$('navigation').close());
  $('mobile-nav').querySelector('[aria-expanded]').addEventListener('click',event=>{const button=event.currentTarget,expanded=button.getAttribute('aria-expanded')!=='true';button.setAttribute('aria-expanded',String(expanded));$('mobile-nav').querySelector('.subnav').hidden=!expanded;});
  $('mobile-nav').querySelectorAll('[data-space]').forEach(button=>button.addEventListener('click',()=>{$('navigation').close();notice(button.dataset.space,'本次只预览历史长河与档案查阅，没有执行其他模块的业务操作。');}));
  $('menu-open').addEventListener('click',()=>openDialog('navigation'));
  applyAppearance();renderTime();renderArchives();
  window.EyonTimelinePreview=Object.freeze({applySnapshot,initialSnapshot:structuredClone(initialSnapshot),inspect:()=>({snapshot:structuredClone(snapshot),timeView,appearance:{...appearance},selectedKey})});
})();
