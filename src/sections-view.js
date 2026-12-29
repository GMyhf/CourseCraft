'use strict';
// 只在用户确认时修改计划。关闭弹窗、筛选和预览都不改变选课结果。
function showItem({course:c,section:s}) {
  const plan=currentPlan(), options=getOptions();
  const fixed=result.rules.mandatory.has(c.id);
  const choices=SectionSwitch.alternatives(data,plan,c.id,options);
  const available=choices.filter(x=>!x.reason).length;
  const source=s.source===Timetable.history?'2025 秋历史班次':s.source||'手动录入';
  const details=x=>[x.room,x.unit,x.flags,x.exam?'考试 '+x.exam:'考试待定'].filter(Boolean).map(esc).join(' · ');
  const teacher=x=>esc(x.teacher||'教师待定');
  const currentBlock=`<div class="sectionMeta">${esc(c.id)} · ${esc(CollegeEnglish.label(c))} · ${esc(c.credits)} 学分 · ${fixed?'计划必修':'可选课程'}</div>
    <div class="activeClass">
      <div class="row"><b>${esc(s.id)} 班 · ${teacher(s)}</b><span class="tag">${c.fixedSection?'当前已固定':'当前班次'}</span></div>
      <div>${esc(when(s))}</div><small>${details(s)}</small>
    </div>
    <div class="sectionOrigin">${esc(source)} · ${esc(Timetable.status(data,c,s))}
      ${s.source===Timetable.history&&data.term==='2026秋'?' · 请核对本学期班号、教师和周次。<a target="_blank" rel="noreferrer" href="https://dean.pku.edu.cn/web/notice_details.php?id=738">排课通知 ↗</a>':''}
    </div>
    <div class="editActions">${ReviewUI.anchor(c)}<button id="replaceCourse" class="outline">改选其他课</button>
      <button id="dropCourse" class="link danger">删除选课</button></div>${ReviewUI.editor(c)}`;
  const entries=choices.map(({section:x,changes,reason,displayTime},i)=>{
    const pair=changes?.[1];
    const label=reason|| (pair?'同步更换配套班':'可直接换班');
    return `<label class="switchOption${reason?' unavailable':''}" data-alternative="${i}">
      <input type="radio" name="switchClass" value="${i}" ${reason?'disabled':''}>
      <span class="switchInfo">
        <span class="row"><strong>${esc(x.id)} 班 · ${teacher(x)}</strong><em>${esc(label)}</em></span>
        <span>${esc(displayTime||when(x))}</span>
        <small>${esc(x.source===Timetable.history?'2025 秋':x.source||'手动录入')} · ${details(x)}</small>
        ${pair&&!reason?'<span class="pairNote">同时将'+esc(pair.name)+'换为 '+esc(pair.to.id)+' 班 · '+esc(when(pair.to))+'</span>':''}
      </span></label>`;
  }).join('');
  const picker=choices.length?`<div class="row switchHeading">
      <h3>其他班次 <span>${available} / ${choices.length} 可换</span></h3>
      <label><input type="checkbox" id="showAvailable"> 只看可换</label></div>
    ${choices.length>=6?'<input type="search" id="classSearch" placeholder="搜索班号、教师、星期或地点" aria-label="搜索其他班次">':''}
    <div id="switchList" role="radiogroup" aria-label="其他班次">${entries}<p id="switchEmpty" hidden>没有符合筛选条件的班次。</p></div>
    <div id="changePreview" aria-live="polite">${available?'选择班次可预览变化。确认后固定所选班次，保留其他课程。':'没有可直接更换的班次。请查看各班的限制原因。'}</div>`:
    '<div class="switchNone">同课号暂无其他班次。可以用“修改班次时间”补录。</div>';
  let preview=null;
  const actions=[['修改班次时间',()=>{closeDialog();editSections(data.courses.findIndex(row=>row.id===c.id));}],
    ['查看候选',()=>{closeDialog();setPage('catalog');catalogUI.switchPane(true);$('localSearch').value=c.id;renderCatalog();}]];
  if(c.manual) actions.unshift(['修改课程',()=>{
    closeDialog();ManualUI.open({courseIndex:data.courses.findIndex(row=>row.id===c.id),sectionId:s.id});
  }]);
  if (c.fixedSection) actions.push(['解除班次固定',()=>{
    Timetable.unpin(data,c.id);closeDialog();compute();
  }]);
  else if(!fixed) actions.push([locked.has(c.id)?'解除锁定':'锁定这门课',()=>{
    if(locked.has(c.id)) locked.delete(c.id);else locked.add(c.id);
    closeDialog();compute();
  }]);
  if(available) actions.push(['确认换班',()=>{
    if(!preview) return;
    const summary=preview.changes.map(x=>x.name+' '+x.from.id+' 班 → '+x.to.id+' 班').join('、');
    commitPlanEdit(preview,'换班','已固定 · '+summary+'。总学分 '+plan.credits+'，其他课程不变。');
  },'primary']);
  dialog(c.name,currentBlock+picker,actions);
  $('dialog').scrollTop=0;
  $('replaceCourse').onclick=()=>openCoursePicker({drop:c.id});
  $('dropCourse').onclick=()=>confirmCourseDrop(c.id);
  ReviewUI.bind(c);
  if(!choices.length) return;
  const confirm=$('dialogActions').querySelector('.primary');
  if(confirm) confirm.disabled=true;
  const previewBox=$('changePreview'),start=previewBox.textContent;
  const rows=[...$('switchList').querySelectorAll('[data-alternative]')];
  const resetPreview=()=>{
    preview=null;previewBox.textContent=start;
    message('dialogError');
    if(confirm) {confirm.disabled=true;confirm.textContent='确认换班';}
  };
  const filter=()=>{
    const query=Catalog.norm($('classSearch')?.value).replaceAll('星期','周');
    rows.forEach((el,i)=>{
      const row=choices[i],radio=el.querySelector('input');
      const hidden=($('showAvailable').checked&&!!row.reason)||!Catalog.norm(el.textContent).includes(query);
      el.hidden=hidden;
      if(hidden&&radio.checked) {radio.checked=false;resetPreview();}
    });
    $('switchEmpty').hidden=rows.some(el=>!el.hidden);
  };
  if($('classSearch')) $('classSearch').oninput=filter;
  $('showAvailable').onchange=filter;
  $('switchList').onchange=e=>{
    resetPreview();
    const selected=choices[Number(e.target.value)];
    if(!selected||selected.reason) return;
    try {
      preview=SectionSwitch.prepare(data,plan,c.id,selected.section.id,policy,options);
      const after=preview.preferred;
      const delta=(label,k)=>label+' '+plan[k]+(plan[k]===after[k]?'':' → '+after[k]);
      previewBox.textContent=[plan.credits+' 学分不变',delta('早八','early')+' 天',delta('晚课','late')+' 天',
        delta('空档','gaps')+' 节'].join(' · ')+(preview.changes.length>1?'。将同步固定配套班次。':'。其他班次不变。');
      confirm.textContent='确认换到 '+selected.section.id+' 班';
      confirm.disabled=false;
    } catch(error) {message('dialogError',error.message);}
  };
}
