'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../data/curriculum');
require('../data/policy');
require('../data/demo');
const S=require('../src/solver');
const R=require('../src/rules');
const T=require('../src/timetable');
const H=require('../src/study-memory');
const B=require('../src/saved-plans');
const Edit=require('../src/plan-edit');
const Switch=require('../src/sections');
const C=require('../src/catalog');
const fixed=(id,day,parity='')=>({id,slots:[[day,1,2]],parity:[parity],weeks:'1-16'});
const duty=()=>({...fixed('d',1,'单'),name:'学工值班',room:'学生活动中心'});
const online=()=>({id:'网班',...T.readSlots('慕课')});
const course=(id,sections,credits=2)=>({id,name:'自录'+id,manual:true,category:'通识',credits,sections});
const pack=()=>({plan:'本学期必修课程：M、F',completed:[],courses:[
  course('M',[online()]),course('F',[fixed('甲',1,'单'),fixed('乙',1,'双')])],activities:[duty()]});
const policy={min:0,max:25,graduationPE:4,maxPE:1};
const opts={min:4,max:4,target:4,currentOnly:true};

test('固定事务按周避让，慕课不占课表、可选时段和早八天数',()=>{
  const d=pack(),r=S.solve(d,policy,opts);
  assert.equal(r.plans.length,1);
  const plan=r.plans[0];
  assert.equal(plan.credits,4);assert.equal(plan.items.length,2);
  assert.equal(plan.items.find(x=>x.course.id==='F').section.id,'乙');
  assert.equal(plan.early,1);
  assert.equal(plan.days,1);
  const only={...d,plan:'本学期必修课程：M',courses:[d.courses[0]]};
  const m=S.solve(only,policy,{min:2,max:2,target:2,busy:[[1,1,12]]}).plans[0];
  assert.equal(m.days,0);assert.equal(m.early,0);assert.equal(m.credits,2);
  assert.equal(T.format(m.items[0].section),'慕课');
  assert.equal(T.termMask(m.items[0].section,R.hours),0n);
  assert.ok(!Edit.hasSlot(online(),{day:1,period:1,week:1}));
  assert.equal(S.solve(d,policy,{...opts,max:3,min:3,target:3}).plans.length,0);
});

test('事务与必选课冲突时明确说明名称，移除事务后恢复可行班次',()=>{
  const d=pack();d.activities[0].parity=[''];
  const r=S.solve(d,policy,opts);
  assert.equal(r.plans.length,0);
  assert.match(r.issues.join(''),/固定事务.*学工值班/);
  d.activities=[];
  assert.equal(S.solve(d,policy,opts).plans.length,2);
});

test('换班、空档加课和改选均遵循事务占用，慕课只在不限时段时可选',()=>{
  const d=pack(),plan=S.solve(d,policy,opts).plans[0];
  assert.match(Switch.alternatives(d,plan,'F',opts)[0].reason,/学工值班/);
  d.courses.push(course('X',[fixed('一',1,'单'),fixed('二',3),online()]));
  const options={...opts,max:6};
  const edit=Edit.start(d,plan,policy,options);
  assert.deepEqual(edit.list().map(x=>x.section.id).sort(),['二','网班'].sort());
  const slotEdit=Edit.start(d,plan,policy,options,{slot:{day:1,period:1,week:1}});
  assert.equal(slotEdit.list().length,0);
  const drop=Edit.start(d,plan,policy,options,{drop:'F'});
  assert.ok(!drop.list().some(x=>x.section.id==='一'));
});

test('仅明确设置慕课才允许空时段，慕课仍检查考试重叠',()=>{
  const d=pack();
  d.courses[0].sections[0]={id:'空',slots:[]};
  assert.throws(()=>R.validate(d),/时段/);
  d.courses[0].sections[0]={...fixed('x',2),mooc:true};
  assert.throws(()=>R.validate(d),/慕课/);
  d.courses[0].sections[0]={...online(),exam:'2027-01-06 09:00-11:00'};
  d.courses[1].sections[1].exam='2027-01-06 10:00-12:00';
  const result=S.solve(d,policy,opts);
  assert.equal(result.plans.length,0);assert.ok(result.stats.exam);
});

test('固定事务拦截重叠、空名称和缺失节次，允许分周使用同一时间',()=>{
  const first=duty(),second={...duty(),name:'课题组组会'};
  assert.throws(()=>R.activityMask([first,second]),/课题组组会/);
  assert.throws(()=>R.activityMask([{...first,name:' '}]),/名称/);
  assert.throws(()=>R.activityMask([{...first,slots:[]}]),/时段/);
  assert.throws(()=>R.activityMask([{...first,mooc:true}]),/慕课/);
  assert.ok(R.activityMask([first,{...second,parity:['双']}]));
  assert.ok(R.activityMask([{...first,weeks:'1-8'},{...second,weeks:'9-16'}]));
});

test('排课备份、课表记忆与编辑后恢复保留事务，进度仅计课程',()=>{
  const data=pack(),prefs={early:10,late:4,gaps:1,friday:5};
  const form={...opts,min:'4',max:'4',target:'4',busy:[],lock:[],exclude:[],exact:true,
    finalTerm:false,early:true,late:true,gaps:true,friday:true};
  const state=B.capture({data,form,plans:S.solve(data,policy,opts).plans,current:0,week:1,weekend:true});
  const rec=H.parseImport(JSON.stringify(B.make(state,'课表')));
  assert.equal(rec.activities[0].name,'学工值班');
  assert.equal(rec.rows.filter(x=>x.section.mooc).length,1);
  const updated=H.edit(rec,rec.rows.map(x=>({...x,status:'已通过'})),[{...duty(),name:'组会'}]);
  const db={getItem(){return this.val??null;},setItem(k,val){this.val=val;}};
  H.commit(db,{大一上:updated},H.empty(),'大一上');
  const vault=H.parseImport(db.val).vault;
  const restored=B.restore(H.stateOf(vault.records.大一上),policy,prefs);
  assert.equal(restored.data.activities[0].name,'组会');
  assert.equal(restored.result.plans[0].credits,4);
  assert.equal(H.totals(data,vault).earned,4);
  assert.equal(H.newSemester('大一下',data,vault).completed.length,2);
  assert.throws(()=>H.edit(rec,rec.rows,[{...duty(),parity:['双']}]),/与固定事务/);
  assert.equal(H.edit(rec,rec.rows.slice(0,1)).activities[0].name,'学工值班');
});

test('CSV 能区分慕课、时段缺失和零学分事务，并检查相同周次的冲突',()=>{
  const raw='课号,课程,类别,学分,上课节次与周次,教室\n'+
    'M,网络通识,通识,2,慕课,\nF,待补录,通识,1,,\n,学工值班,固定事务,,周一 1–2 节（单周） 08:00–09:50 · 第 1-16 周,中心';
  const r=H.parseImport(raw);
  assert.equal(r.rows.length,2);
  assert.equal(r.rows[0].section.mooc,true);
  assert.ok(!r.rows[1].section.mooc);
  assert.equal(r.activities.length,1);
  assert.equal(r.activities[0].room,'中心');
  assert.equal(H.sum(r.rows),3);
  assert.throws(()=>H.parseImport(raw.replace('待补录,通识,1,,','待补录,通识,1,1:1-2单,')),/学工值班/);
});

test('本学期手动课程支持按教师、课程名称、类别、学分及慕课筛选',()=>{
  const c=course('课程甲',[fixed('1',2),{...online(),teacher:'张老师'}]);
  const matched=C.manualSections(c,{query:'课程甲 张老师',day:'mooc',scope:'manual',credit:'2'});
  assert.equal(matched.length,1);assert.ok(matched[0].mooc);
  assert.equal(C.manualSections(c,{scope:'ge',day:'2'})[0].id,'1');
  assert.equal(C.manualSections(c,{scope:'kind:体育'}).length,0);
  assert.equal(C.manualSections(c,{day:'mooc',credit:'3'}).length,0);
  assert.equal(C.filter({day:'mooc'}).length,0);
  assert.equal(C.filter({scope:'manual'}).length,0);
});

test('教学班录入可将上课时段标成慕课，不再要求提供起止周',()=>{
  const input={...pack(),term:'2026秋'};
  const {next}=C.matchAutumn(input,'M | 01 | | 慕课 | 任课教师 |');
  const section=next.courses[0].sections[0];
  assert.equal(section.mooc,true);assert.equal(T.format(section),'慕课');
  assert.deepEqual(section.slots,[]);
  assert.equal(S.solve(next,policy,opts).plans.length,1);
});
