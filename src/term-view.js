'use strict';
function englishSource() {
  return '<a href="https://dean.pku.edu.cn/web/rules_info.php?id=66" target="_blank" rel="noreferrer">大学英语培养方案 ↗</a> · '+
    '<a href="https://dean.pku.edu.cn/web/notice_details.php?id=762" target="_blank" rel="noreferrer">2026 级课程介绍 ↗</a>';
}
function englishState(study) {
  if(!study) return '尚未设置入学分级，暂不按级别限制选课。';
  const next=study.allowed.length?'当前可修 '+study.allowed.join(' / ')+' 级':'本级学分已修满';
  return study.placement+' 级入学 · 已修计入 '+study.earned+' / '+study.total+' 学分 · '+next+
    (study.unknown?'。另有 '+study.unknown+' 学分级别未确认，暂不计入分级进度。':'');
}
function renderTerm() {
  const rules=result?.rules;
  const summary=$('termSummary');
  if(!rules) {summary.textContent='查看学期安排与英语分级';return;}
  const goal=cat=>rules.off.has(cat)?'不选':rules.term.get(cat)?'≥ '+rules.term.get(cat)/100+' 学分':'灵活';
  summary.innerHTML=['体育','通识','大学英语'].map(cat=>
    '<span>'+cat+(cat==='大学英语'&&rules.english?' · '+rules.english.placement+' 级入学':'')+
    '<b>'+goal(cat)+'</b></span>').join('');
}
function renderEnglishProgress(memory) {
  const study=memory?memory.english:CollegeEnglish.study(data);
  const selected=currentPlan()?.items.find(x=>x.course.category==='大学英语')?.course;
  const picked=memory?'已选课程的预计进度见下方学分统计。':selected?'本期试排 '+esc(selected.name)+'（'+esc(CollegeEnglish.level(selected)||'级别待核')+'，'+esc(selected.credits)+' 学分）。':'';
  $('englishProgress').innerHTML='<div class="row flexible"><b>大学英语 · '+englishState(study)+'</b><button class="link" id="adjustEnglish">调整分级与安排</button></div>'+
    (!study&&data.track?'<p>未设置分级时，毕业进度仅按英语最低 2 学分估算。实际需修 2–8 学分。</p>':'')+
    (study?'<p>'+study.route+'。'+picked+(data.track&&study.total<8?'另用选修课补齐 '+(8-study.total)+' 学分。':'')+'</p>':'')+
    '<details><summary>查看各分级修读路径</summary>'+
    Object.entries(CollegeEnglish.paths).map(([g,v])=>'<p>'+g+' 级入学 · '+v.total+' 学分　'+v.route+'</p>').join('')+
    '<p>原则上每学期修一门，入学后三年内修完。C+ 级需经免修考试并取得认定，才可按免修计入。已修记录可在“课表记忆”中标记通过，或在“数据管理”中补充。</p>'+
    '<p>'+englishSource()+'</p></details>';
  $('adjustEnglish').onclick=openTerm;
}
function renderEnglishNote(filters) {
  const box=$('englishNote'),scope=filters.scope;
  const q=Catalog.norm(filters.query);
  const english=scope.startsWith('en:')||scope==='kind:大学英语';
  const inList=new Set(data.courses.filter(c=>c.category==='大学英语').map(c=>Catalog.norm(c.name)));
  const extras=(!scope||scope==='en:C'||scope==='kind:大学英语')&&!filters.onlyTimed&&!filters.day&&
    (!filters.credit||filters.credit==='2')&&(!filters.unit||filters.unit==='英语语言文学系')?
    CollegeEnglish.extra.filter(n=>!inList.has(Catalog.norm(n))&&Catalog.norm(n+' 大学英语 C 级').includes(q)):[];
  box.hidden=!english&&!(q&&extras.length);
  if(box.hidden) return;
  box.innerHTML='<div class="row flexible"><b>'+englishState(CollegeEnglish.study(data))+'</b><button class="link" id="catalogEnglish">调整分级</button></div>'+
    '<p>目录按课程级别展示，选课按入学分级与已修进度检查。Y 级为单独的预备课程。'+englishSource()+'</p>'+
    (extras.length?'<p>另有 '+extras.length+' 门 C 级课未附班次，未计入下表。可通过“匹配 2026 秋季班次”导入含课号、课名、学分和时段的教务表。</p>'+
      '<div class="extraEn">'+extras.map(n=>'<span>'+esc(n)+'</span>').join('')+
      (data.term==='2026秋'?'<button class="link" id="englishImport">导入班次 ↗</button>':'')+'</div>':'');
  if($('englishImport')) $('englishImport').onclick=()=>$('matchAutumn').click();
  $('catalogEnglish').onclick=openTerm;
}
function openTerm() {
  let r;
  try {r=CourseRules.parse(data,policy);} catch(e) {message('message',e.message);return;}
  if($('planInput').value!==data.plan) {
    dialog('学期计划有未应用的编辑','<p>请先应用或还原培养方案页的文字修改，避免覆盖刚才的输入。</p>',[
      ['取消',closeDialog],['查看编辑',()=>{closeDialog();setPage('curriculum');$('planInput').focus();},'primary']]);
    return;
  }
  const en=CollegeEnglish,base=['体育','通识','大学英语'];
  const cats=[...new Set([...base,...r.term.keys(),...r.off,...data.courses.map(c=>c.category)])];
  const subjects=[...new Set([...r.mandatory,...r.optional,...r.deferred])];
  const option=(v,t,current)=>'<option value="'+esc(v)+'"'+(v===current?' selected':'')+'>'+esc(t)+'</option>';
  function categoryRow(cat) {
    const val=r.off.has(cat)?'off':(r.term.get(cat)||0)/100;
    const choices=cat==='体育'?[1]:cat===en.category?[2]:[1,2,3,4,5,6,7,8];
    if(typeof val==='number'&&val&&!choices.includes(val)) choices.push(val);
    const key=cat==='体育'?'termPE':cat==='通识'?'termGE':cat===en.category?'termEN':'termCat'+cats.indexOf(cat);
    const credit=v=>cat==='体育'&&v===1?'选 1 门 · 1 学分':cat===en.category&&v===2?'选 1 门 · 2 学分':'至少 '+v+' 学分';
    return '<label class="termRow"><span>'+esc(cat)+'</span><select id="'+key+'" data-term-cat="'+esc(cat)+'">'+
      option(0,'灵活选择',val)+choices.map(n=>option(n,credit(n),val)).join('')+option('off','本学期不选',val)+'</select></label>';
  }
  const subjectRows=subjects.map(id=>{
    const v=r.mandatory.has(id)?'must':r.deferred.has(id)?'off':'auto';
    return '<label class="termRow"><span>'+esc(nameOf(id))+'</span><select data-subject="'+esc(id)+'">'+
      option('must','本学期必修',v)+option('auto','灵活选择',v)+option('off','延后修读',v)+'</select></label>';
  }).join('');
  const gradeOptions=option('','未设置',data.englishPlacement||'')+Object.keys(en.paths).map(g=>option(g,g+' 级入学',data.englishPlacement)).join('');
  const body='<div id="termForm"><p>“灵活选择”允许系统按空档和学分安排。“本学期不选”会排除该类课程，毕业要求保留。</p>'+
    '<div class="termGroup">'+categoryRow('体育')+categoryRow('通识')+'</div>'+
    '<small>体育毕业需修满 '+policy.graduationPE+' 学分，每学期至多 '+policy.maxPE+' 门。<a href="https://dean.pku.edu.cn/web/rules_info.php?id=69" target="_blank" rel="noreferrer">体育培养方案 ↗</a></small>'+
    '<div class="termGroup termEnglish"><label class="termRow"><span>英语入学分级</span><select id="englishPlacement">'+gradeOptions+'</select></label>'+
    categoryRow(en.category)+'<div id="englishGuide" aria-live="polite"></div>'+
    '<label class="termAdd" id="supplyWrap"><input type="checkbox" id="supplyEnglish" checked> 补充当前可修级别的 2025 秋参考班次到候选</label>'+
    '<small>按每学期一门试排，三年内修完。'+englishSource()+'</small></div>'+
    (cats.length>3?'<details><summary>其他类别的最低学分</summary>'+cats.slice(3).map(categoryRow).join('')+'</details>':'')+
    (subjects.length?'<details><summary>逐门调整学期计划 · '+subjects.length+' 门</summary>'+subjectRows+'</details>':'')+
    '<small>应用后会重新排课，并解除与新安排冲突的课程锁定和班次固定。调整建议学期前，请核对先修和后续开课安排。</small></div>';
  function update() {
    const study=en.study({...data,englishPlacement:$('englishPlacement').value});
    const required=Number($('termEN').value)>0;
    $('englishGuide').textContent=(study?study.route+'。':'')+englishState(study)+
      (required&&!study?' 请设置分级以补充相应班次，或在课程库自行添加。':'');
    $('supplyWrap').hidden=!study?.allowed.length||!required||$('currentOnly').checked;
  }
  function save() {
    const fields=[...$('termForm').querySelectorAll('[data-term-cat]')];
    const choices=new Map(fields.map(el=>[el.dataset.termCat,el.value]));
    const modules=new Map([...$('termForm').querySelectorAll('[data-subject]')].map(el=>[el.dataset.subject,el.value]));
    let next=structuredClone(data);
    next.plan=CourseRules.writeTerm(r,choices,modules);
    next.englishPlacement=$('englishPlacement').value;
    if(!$('supplyWrap').hidden&&$('supplyEnglish').checked) next=Catalog.supplementEnglish(next);
    const study=en.study(next);
    if(Number(choices.get(en.category))>0&&study&&!study.allowed.length)
      throw Error('该分级大学英语已修满，请将大学英语设为灵活选择或本学期不选。');
    const rules=CourseRules.parse(next,policy);
    const release=[];
    for(const c of next.courses) {
      const reason=CourseRules.restriction(next,rules,c);
      if(reason&&rules.mandatory.has(c.id)) throw Error(c.name+'仍在本学期必修清单中。请展开逐门调整，或修改类别设置。');
      if(reason) {
        if(c.fixedSection) Timetable.unpin(next,c.id);
        release.push(c.id);
      }
    }
    if(!next.courses.some(c=>c.category===en.category)&&Number(choices.get(en.category))>0)
      throw Error('暂无英语候选。请设置分级并勾选补充参考班次，或先录入本学期英语教学班。');
    for(const id of release) locked.delete(id);
    data=next;
    $('planInput').value=data.plan;message('planError');
    closeDialog();compute();setPage('schedule');
  }
  dialog('本学期安排',body,[['取消',closeDialog],['应用并排课',save,'primary']]);
  $('dialog').scrollTop=0;
  $('englishPlacement').onchange=$('termEN').onchange=update;
  // 同一组的理论与配套课保持一致，避免只延后其中一门。
  const inputs=[...$('termForm').querySelectorAll('[data-subject]')];
  for(const el of inputs) el.onchange=()=>{
    const pair=[...r.pairs,['00130201','00130211']].find(a=>a.includes(el.dataset.subject));
    for(const other of inputs) if(pair?.includes(other.dataset.subject)) other.value=el.value;
  };
  update();
}
