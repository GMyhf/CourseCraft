'use strict';
// 换班只允许修改指定课号及其必须联动的配套课，原方案的其余课程和班次不动。
globalThis.SectionSwitch=(()=>{
  const T=globalThis.Timetable||require('./timetable');
  const C=globalThis.Catalog||require('./catalog');
  const R=globalThis.CourseRules||require('./rules');
  const S=globalThis.CourseSolver||require('./solver');

  function listSections(c,current) {
    const choices=c.sections.map(section=>({section}));
    const archive=C.byId.get(c.id);
    // 手动、当期教务表以本地候选为准。历史试排可选同课号的全部历史班次。
    if(current.source===T.history && archive?.sections && !c.sections.some(s=>s.source===T.imported)) {
      const seen=new Set(c.sections.map(s=>s.id));
      for(const raw of archive.sections) {
        if(seen.has(raw[0])) continue;
        if(C.canUse(archive,raw)) choices.push({section:C.historySection(archive,raw)});
        else choices.push({
          section:{id:raw[0],teacher:raw[1],weeks:raw[2],flags:raw[4],unit:raw[5]||archive.unit,source:T.history},
          unavailable:raw[4].match(/请勿选|免修成绩|补录成绩/)?'不开放选课':raw[3].length?'学分或时段需核实':'未公布时段',
          displayTime:C.describe(raw)
        });
      }
    }
    return choices.sort((a,b)=>a.section.id.localeCompare(b.section.id,'zh',{numeric:true}));
  }
  const occupied=s=>T.termMask(s,R.hours);
  function assess(data,course,section,remaining,busy,currentOnly) {
    if(!T.allowable(data,course,section,currentOnly)) return currentOnly?'已排除历史班次':'与 2026 秋统一时段不符';
    if(R.mask(section.slots)&busy) return '占用禁排时段';
    const bits=occupied(section), exam=R.examRange(section.exam);
    const clash=data.activities?.find(a=>bits&occupied(a));
    if(clash) return '与固定事务「'+clash.name+'」冲突';
    for(const x of remaining) {
      if(bits&occupied(x.section)) return '与'+x.course.name+'上课冲突';
      if(R.clashes(exam,R.examRange(x.section.exam))) return '与'+x.course.name+'考试冲突';
      if(!T.compatible(course.id,section,x.course.id,x.section)) return '与'+x.course.name+'班次不配套';
    }
    return '';
  }

  // 先看当前配套班是否仍然可用，不可用时查找同号上机或同教师习题课。
  function alternatives(data,plan,id,options={}) {
    const item=plan.items.find(x=>x.course.id===id);
    if(!item) throw Error('该课程不在当前课表中。');
    const rest=plan.items.filter(x=>x.course.id!==id);
    const busy=R.mask(options.busy||[]);
    const check=(c,s,others)=>assess(data,c,s,others,busy,options.currentOnly);
    const change=(x,s)=>({id:x.course.id,name:x.course.name,from:x.section,to:s});
    return listSections(item.course,item.section).filter(row=>row.section.id!==item.section.id).map(row=>{
      const s=row.section;
      if(row.unavailable) return {...row,reason:row.unavailable};
      const changes=[change(item,s)];
      const partner=rest.find(x=>!T.compatible(id,s,x.course.id,x.section));
      const other=partner?rest.filter(x=>x!==partner):rest;
      let reason=check(item.course,s,other);
      if(!reason && partner) {
        const paired=listSections(partner.course,partner.section).filter(r=>!r.unavailable&&
          T.compatible(id,s,partner.course.id,r.section));
        const against=other.concat({course:item.course,section:s});
        let problem='';
        const next=paired.find(r=>{
          problem=check(partner.course,r.section,against);
          return !problem;
        });
        if(next) changes.push(change(partner,next.section));
        else reason=problem?partner.course.name+problem:'缺少匹配的'+partner.course.name+'班次';
      }
      return {...row,changes,reason};
    });
  }

  function pin(course,section) {
    if(!course.sections.some(s=>s.id===section.id)) {
      course.sections.push(structuredClone(section));
    }
    course.fixedSection=section.id;
  }

  function prepare(data,plan,id,target,policy,options={}) {
    const row=alternatives(data,plan,id,options).find(x=>x.section.id===target);
    if(!row||row.reason) throw Error(row?.reason||'找不到该班次，请重新选择。');
    const next=structuredClone(data);
    const selected=new Map(plan.items.map(x=>[x.course.id,x.section.id]));
    for(const {id,to} of row.changes) {
      pin(next.courses.find(c=>c.id===id),to);
      selected.set(id,to.id);
    }
    // 用完整求解器复核所有硬约束。临时固定的其他班次不写回用户数据。
    const trial={...next,courses:next.courses.map(c=>selected.has(c.id)?{...c,fixedSection:selected.get(c.id)}:c)};
    const exclude=new Set(options.exclude||[]);
    for(const c of next.courses) if(!selected.has(c.id)) exclude.add(c.id);
    const result=S.solve(trial,policy,{...options,exclude:[...exclude]});
    const preferred=plan.gapsPending?{...plan}:result.plans[0];
    if(!preferred) throw Error(result.issues.join(' ')||'无法保留当前课表，请重新选择班次。');
    preferred.items=plan.items.map(x=>{
      const course=next.courses.find(c=>c.id===x.course.id);
      return {course,section:course.sections.find(s=>s.id===selected.get(course.id))};
    });
    if(plan.gapsPending) Object.assign(preferred,S.metrics(preferred.items.reduce((v,x)=>v|R.mask(x.section.slots),0n)));
    return {next,preferred,changes:row.changes};
  }

  function prioritize(result,preferred) {
    const selected=new Map(preferred.items.map(x=>[x.course.id,x.section.id]));
    const same=p=>p.items.length===selected.size&&p.items.every(x=>selected.get(x.course.id)===x.section.id);
    result.plans=[preferred,...result.plans.filter(p=>!same(p))].slice(0,3);
  }
  return {alternatives,prepare,prioritize,assess};
})();
if(typeof module!=='undefined') module.exports=globalThis.SectionSwitch;
