'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../data/curriculum');
require('../data/policy');
require('../data/demo');
const C=require('../src/catalog');
const S=require('../src/solver');
const W=require('../src/sections');
const T=require('../src/timetable');
const run=(data,options={})=>S.solve(data,CoursePolicy,options);
const item=(p,id)=>p.items.find(x=>x.course.id===id);
const section=(p,id)=>item(p,id).section.id;
const option=(d,p,id,to,opts)=>W.alternatives(d,p,id,opts).find(x=>x.section.id===to);
const change=(d,p,id,to,opts)=>W.prepare(d,p,id,to,CoursePolicy,opts);
const plan=run(CourseDemo).plans[0];

test('按课号取完整历史班次，保留原候选及不可选记录，不重复当前班',()=>{
  const rows=W.alternatives(CourseDemo,plan,'01034310');
  assert.deepEqual(rows.map(x=>x.section.id),['2','3','4']);
  assert.equal(rows[1].section.teacher,'杨娟');
  assert.match(rows[2].reason,/不开放/);
  assert.throws(()=>change(CourseDemo,plan,'01034310','4'),/不开放/);
  assert.deepEqual(W.alternatives(CourseDemo,plan,'01030200'),[]);
  assert.throws(()=>change(CourseDemo,plan,'01034310','1'),/找不到/);
  assert.throws(()=>change(CourseDemo,plan,'01034310','99'),/找不到/);
});

test('可从方案 B 换到候选外的班，预览不修改原计划，所有其他班次和学分不变',()=>{
  const d=structuredClone(CourseDemo), p=run(d).plans[1], before=JSON.stringify(d);
  const {next,preferred}=change(d,p,'01034310','3');
  assert.equal(JSON.stringify(d),before);
  assert.equal(preferred.credits,p.credits);
  assert.equal(section(preferred,'01034310'),'3');
  for(const x of p.items) if(x.course.id!=='01034310') assert.equal(section(preferred,x.course.id),x.section.id);
  const result=run(JSON.parse(JSON.stringify(next)));
  assert.ok(result.plans.length&&result.plans.every(x=>section(x,'01034310')==='3'));
  W.prioritize(result,preferred);
  assert.equal(result.plans[0],preferred);
  const signatures=result.plans.map(x=>x.items.map(i=>i.course.id+'-'+i.section.id).sort().join(','));
  assert.equal(new Set(signatures).size,result.plans.length);
});

test('计算概论上机与理论课双向联动，冲突时显示实际冲突课程',()=>{
  for(const id of ['04831410','04831650']) {
    const {preferred,changes,next}=change(CourseDemo,plan,id,'4');
    assert.equal(changes.length,2);
    assert.equal(section(preferred,'04831410'),'4');
    assert.equal(section(preferred,'04831650'),'4');
    assert.equal(preferred.late,plan.late+1);
    assert.equal(next.courses.filter(c=>c.fixedSection).length,2);
    T.unpin(next,id);
    assert.ok(!next.courses.some(c=>c.fixedSection));
  }
  assert.match(option(CourseDemo,plan,'04831410','3').reason,/普通化学实验/);
  assert.match(option(CourseDemo,plan,'04831650','1').reason,/今日化学/);
  assert.match(option(CourseDemo,plan,'04831410','20').reason,/统一时段/);
});

test('高数按教师匹配习题课，统一时段、当前课程和禁排限制均生效',()=>{
  const {preferred}=change(CourseDemo,plan,'00130201','2');
  assert.equal(section(preferred,'00130211'),'4');
  assert.equal(item(preferred,'00130211').section.teacher,item(preferred,'00130201').section.teacher);
  assert.match(option(CourseDemo,plan,'00130201','6').reason,/中国古代文化/);
  assert.match(option(CourseDemo,plan,'00130201','8').reason,/统一时段/);
  assert.throws(()=>change(CourseDemo,plan,'01034322','1',{busy:[[4,2,2]]}),/禁排/);
  assert.throws(()=>change(CourseDemo,plan,'01034322','1',{currentOnly:true}),/历史班次/);
});

test('用户导入后只展示当期班次，换班固定随新一次导入清除',()=>{
  const text='01034310|08|1-16|1:3-4,3:1-2|甲\n01034310|12|1-16|1:3-4,3:1-2|乙';
  const {next:d}=C.matchAutumn(CourseDemo,text);
  const p=run(d).plans[0];
  const rows=W.alternatives(d,p,'01034310');
  assert.equal(rows.length,1);
  assert.equal(rows[0].section.id,'12');
  assert.equal(rows[0].section.source,T.imported);
  const {next}=change(d,p,'01034310','12');
  const updated=C.matchAutumn(next,'01034310|09|1-16|1:3-4,3:1-2|丙').next;
  assert.equal(section(run(updated).plans[0],'01034310'),'09');
});

test('自定义班次按教学周、单双周和考试判定，不能因换班挤掉选修课',()=>{
  const slot=(id,day,parity='',weeks='1-16',exam='')=>({id,slots:[[day,3,4]],weeks,parity:[parity],exam});
  const d={plan:'本学期必修课程：A',completed:[],courses:[
    {id:'A',name:'必修',credits:20,category:'其他',sections:[slot('1',1,'单','1-8','2027-01-08 09:00-11:00')]},
    {id:'B',name:'选修',credits:2,category:'其他',sections:[
      slot('1',2),slot('2',1,'双'),slot('3',1,'单'),slot('4',2,'','1-16','2027-01-08 10:30-12:00'),slot('5',1,'单','9-16')
    ]}]};
  const p=run(d).plans[0];
  assert.equal(section(p,'B'),'1');
  assert.match(option(d,p,'B','3').reason,/必修上课冲突/);
  assert.match(option(d,p,'B','4').reason,/必修考试冲突/);
  for(const id of ['2','5']) {
    const {next,preferred}=change(d,p,'B',id);
    assert.equal(preferred.credits,22);
    assert.equal(run(next,{min:20,max:20,target:20}).plans.length,0);
    T.unpin(next,'B');
    assert.equal(run(next,{min:20,max:20,target:20}).plans[0].credits,20);
  }
  d.courses[1].fixedSection='不存在';
  assert.throws(()=>run(d),/固定的班号/);
});

test('已有 40 个候选班时换入目录第 44 班，不删除原有选择',()=>{
  const row=C.byId.get('04130030');
  const pe=C.addable(row,'化学',row.sections.slice(0,40).map(s=>s[0]));
  const d={completed:[],plan:'本学期必修课程：A、04130030',courses:[
    {id:'A',name:'基础',category:'其他',credits:21,sections:[{id:'1',slots:[[7,12,12]]}]},pe
  ]};
  const p=run(d).plans[0];
  const {next,preferred}=change(d,p,pe.id,'44');
  assert.equal(section(preferred,pe.id),'44');
  assert.deepEqual(next.courses[1].sections.slice(0,40),pe.sections);
  T.unpin(next);
  assert.equal(run(next).stats.feasible,41);
});
