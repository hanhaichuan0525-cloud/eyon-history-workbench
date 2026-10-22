/* Pure display projection for the existing timeline module; never discovers or writes a host. */
(() => {
  const text = value => typeof value === 'string' ? value : '';
  const FLOW_LABELS = {idle:'现实待命',exploring:'墟境探索中',anchored:'历史锚定中',returning:'遣返结算中'};
  function project(snapshot, failedRunReasons = {}) {
    const runtime = snapshot?.runtime || {};
    const records = Array.isArray(snapshot?.butterflies) ? snapshot.butterflies : [];
    const archives = records.filter(record => ['committed','message_committed','mirror_pending'].includes(record?.status) || record?.status==='validated' && text(failedRunReasons[record.runId]))
      .sort((left,right)=>(Number(right.updatedAt)||0)-(Number(left.updatedAt)||0))
      .map(record => {
        const effect = record?.result?.effect || {}, anchors = record?.request?.anchors;
        const archivedTitle=text(record.archiveEntry).match(/《蝴蝶效应(?:锚定)?日志[^》]*》/u)?.[0];
        const title=(archivedTitle||text(effect.title)||text(effect.logTitle)||'历史余波').replace(/^《?蝴蝶效应(?:锚定)?日志[：:]?\s*/u,'').replace(/》$/u,'');
        return {key:text(record.runId),title,type:'蝴蝶效应',scope:text(effect.scope),status:record.status==='committed'?'已归档':record.status==='validated'?'待重试':'待归档',retryable:record.status!=='committed',failure:text(failedRunReasons[record.runId]),
          time:text(anchors?.ruinEntry?.time),text:text(effect.historicalEvolution),action:text(effect.ruinActionRecord),landing:text(effect.presentLanding),
          evidence:Array.isArray(effect.perceptibleEvidence)?effect.perceptibleEvidence.filter(v=>typeof v==='string'):[],
          route:[['现实锚点',text(anchors?.reality?.time),text(anchors?.reality?.location)],['墟境进入',text(anchors?.ruinEntry?.time),text(anchors?.ruinEntry?.location)],['墟境离开',text(anchors?.ruinExit?.time),text(anchors?.ruinExit?.location)],['改写后现世','',record.status==='committed'?text(effect.presentLanding):'等待重新归档']]};
      });
    return {runtime:{flowState:FLOW_LABELS[runtime.flowState]?runtime.flowState:'idle',stateLabel:FLOW_LABELS[runtime.flowState]||FLOW_LABELS.idle,
      runId:text(runtime.runId),realityTime:text(runtime.realityTime),realityLocation:text(runtime.realityLocation),ruinTime:text(runtime.ruinTime),ruinLocation:text(runtime.ruinLocation)}, archives};
  }
  const anchors={reality:{time:'复兴纪元488年 · 3月1日',location:'奥古斯提姆帝国 · 艾瑟嘉德 · 墨羽书肆门厅与沙龙回廊'},ruinEntry:{time:'神明纪元740年 · 8月15日',location:'艾尔文海姆 · 育木之环 · 上层配药室'},ruinExit:{time:'神明纪元740年 · 8月15日',location:'艾尔文海姆 · 育木之环 · 上层配药室'}};
  const samples=[
    {runId:'花庭',result:{effect:{title:'晨露之后',scope:'城市',ruinActionRecord:'海因里希在育木之环药圃与幼年二叶缔结命定契约，并在遣返时将她抱在怀中，一同带离原历史',presentLanding:'艾瑟嘉德大市集东侧，墨羽书肆门厅与沙龙回廊',perceptibleEvidence:['一位送药的花灵在门前收拢藤编小车，车上的茶壶仍冒着热气，等候的旅人熟练地递来自己的空杯','二叶安稳地留在海因里希怀中，头顶的花苞轻轻摇晃'],historicalEvolution:'在奥斯林的主持下，育木之环在东部山林区谷地开辟出一处专门庇护、抚育初生草木精魅与花灵的晨露花庭，由德鲁伊与巡林客轮流照看，提供甘露与安宁居所。时光流转，晨露花庭随着花灵与光翅妖精的聚集，逐渐扩展为木精灵城邦东翼的百卉集。花灵们依托德鲁伊留下的互助传统，在此筑起层层叠叠的活体藤屋，将花蜜、药茶与手编花环同翻越山岭前来的兽族商队、林间旅人交易。'}}},
    {runId:'天壁',result:{effect:{title:'天壁风痕',scope:'大陆',ruinActionRecord:'海因里希在孤悬天壁记录神战景象，并把牛皮纸笔记留在背风石龛',presentLanding:'艾瑟嘉德军港调度分局，海事综合档案库房东侧借阅台',perceptibleEvidence:['窗外的重型气运驳船缓缓滑入船坞，船首折翼迎风收拢','一支沙鹏空骑在远处的风暴上方掠过，羽翼下悬着破旧的皮鼓'],historicalEvolution:'几名追猎沙兽的求索者发现了那幅图景，将飞禽的俯冲姿态看作一套战斗图谱。他们用骨骼与皮索扎成滑空风筝，从断崖上试着跃向长空。氏族后裔带着残卷迁入草原，随后开始驯养沙鹏，把原本危险的扑火习性转用于暴风中的围猎。位面战争中，空骑编队沿逆风侧肋穿过异界舰队；后来帝国工匠为了抵御这支空行卫队，沿残图试制出新的舰首折翼。那张笔记的原作者早已无人知晓，天空中的两条道路却还在彼此改变。'}}},
    {runId:'礼仪',result:{effect:{title:'逆风回响',scope:'跨国',ruinActionRecord:'海因里希将一幅标有风轨与偏斜分流线的测绘图留在绝壁石龛',presentLanding:'艾瑟嘉德军港地下，海事综合档案库廊道',perceptibleEvidence:['巡哨军官与兽盟信使擦肩而过，彼此抚胸平视，未拔剑搜检'],historicalEvolution:'古老图谱在荒原骑手之间辗转，被当作辨识风轨的经验代代传下。后来一次争夺空域的议会中，双方发现彼此珍重的起手式竟来自同一道偏斜线，争执在撕裂残卷的一刻停了下来。数十年后，驻守边境的老骑手把这个手势教给来往信使；那些本该拔刀搜检的人，开始先抬眼看清对方，再决定是否伸手。更替巡哨的铸铁门外脚步回响，一名混血信使走进逼仄廊道，老军官平扣前襟铜扣，掌心微微向外，信使停住脚步，回以同样的手势。'}}}
  ].map(item=>({...item,status:'committed',request:{anchors}}));
  const previewSnapshot={runtime:{flowState:'idle',runId:'',realityTime:anchors.reality.time,realityLocation:anchors.reality.location,ruinTime:anchors.ruinEntry.time,ruinLocation:anchors.ruinEntry.location},butterflies:samples};
  window.ShadowCourtOverview=Object.freeze({project,previewSnapshot});
})();
