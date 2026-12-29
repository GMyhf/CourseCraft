'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../data/curriculum');
require('../data/policy');
require('../data/demo');
const T=require('../src/timetable'), C=require('../src/catalog');
const {solve,suggested}=require('../src/solver');
const run=(d,opts)=>solve(d,CoursePolicy,opts);
const find=(d,id)=>d.courses.find(c=>c.id===id);

test('2026 秋大一上的默认任务和所有整数目标均严格遵守学分范围',()=>{
  assert.deepEqual(suggested,{min:20,target:22,max:25});
  assert.equal(CourseDemo.term,'2026秋');
  assert.equal(run(CourseDemo).plans[0].credits,22);
  for(let n=20;n<=25;n++) {
    const r=run(CourseDemo,{min:n,max:n,target:n});
    assert.equal(r.plans.length,3);
    assert.ok(r.plans.every(p=>p.credits===n));
    assert.equal(r.stats.limited,false);
  }
  assert.equal(run(CourseDemo,{min:22.5,max:22.5,target:22.5}).plans.length,0);
});

test('大一上校本部时段取自秋季排课通知，理论课、习题和上机正确配对',()=>{
  for(const p of run(CourseDemo).plans) {
    const get=id=>p.items.find(x=>x.course.id===id).section;
    const math=get('00130201'),rec=get('00130211');
    assert.ok(['2,1,2|5,3,4','2,3,4|5,1,2'].includes(math.slots.join('|')));
    assert.deepEqual(rec.slots,[[2,10,11]]);
    assert.equal(rec.teacher,math.teacher);
    assert.deepEqual(get('04831410').slots,[[2,7,9]]);
    assert.equal(get('04831410').id,get('04831650').id);
    assert.equal(p.items.filter(x=>T.status(CourseDemo,x.course,x.section)==='统一时段').length,3);
    assert.equal(T.status(CourseDemo,{id:'01034310'},get('01034310')),'时段待核');
  }
  const d=structuredClone(CourseDemo);
  find(d,'00130201').sections=C.addable(C.byId.get('00130201'),'化学',['8']).sections;
  assert.match(run(d).issues.join(''),/统一时段不符/);
  find(d,'00130201').sections=C.addable(C.byId.get('00130201'),'化学',['1']).sections;
  find(d,'00130211').sections=C.addable(C.byId.get('00130211'),'化学',['16']).sections;
  assert.equal(run(d).plans.length,0);
});

test('课号、班号、教师、周次和时段须对应原记录，旧时间文本不能覆盖排课时间',()=>{
  const d=structuredClone(CourseDemo);
  const s=find(d,'01034322').sections[1];
  s.originalTime='周二1–4节';
  assert.match(T.format(s),/周四 5–8 节 13:00–17:00/);
  assert.ok(run(d).plans.length);
  s.slots[0][0]=2;
  assert.throws(()=>run(d),/不一致/);
  assert.throws(()=>C.addable(C.byId.get('01034322'),'化学',['1','99']),/班号/);
});

test('起止周、时段各自的单双周及节次时刻换算',()=>{
  const s={...T.readSlots('星期二(第1节-第2节)星期五(第3节-第4节)(单)'),weeks:'6-14'};
  assert.deepEqual(s.parity,['','单']);
  assert.equal(T.active(s,0,5),false);
  assert.equal(T.active(s,0,6),true);
  assert.equal(T.active(s,1,6),false);
  assert.equal(T.active(s,1,7),true);
  assert.equal(T.active(s,0,14),true);
  assert.equal(T.active(s,0,15),false);
  assert.equal(T.clock([2,7,9]),'15:10–18:00');
  assert.equal(T.clock([2,10,11]),'18:40–20:30');
  const safety=find(CourseDemo,'01030200').sections[0];
  assert.equal(safety.weeks,'6-14');
  assert.equal(find(CourseDemo,'01031100').sections[0].weeks,'1-10');
});

test('同一节次可排不同教学周的课程，实际同周重叠和禁排均拦截',()=>{
  const make=(id,weeks,flag)=>({id,name:id,credits:11,category:'其他',sections:[{id:'1',weeks,parity:[flag],slots:[[3,5,6]]}]});
  const d={plan:'本学期必修课程：A、B',completed:[],courses:[make('A','1-8',''),make('B','9-16','')]};
  assert.equal(run(d).plans.length,1);
  d.courses[1].sections[0].weeks='8-16';
  assert.equal(run(d).plans.length,0);
  d.courses=[make('A','1-16','单'),make('B','1-16','双')];
  assert.equal(run(d).plans.length,1);
  assert.equal(run(d,{busy:[[3,5,5]]}).plans.length,0);
  d.courses[1].sections[0].parity=['单'];
  assert.equal(run(d).plans.length,0);
  d.courses[1].sections[0].weeks='8-4';
  assert.throws(()=>run(d),/起止周/);
});

test('教务查询表按课号整体替换，能保留一班多时段和单独周次',()=>{
  const table='序号\t课程号\t课程名称\t开课单位\t课程类型\t班号\t学分\t起止周\t上课时间\t教师\t备注\n'+
    '1\t01034310\t普通化学\t化学与分子工程学院\t专业必修\t9\t4\t1-16\t星期一(第3节-第4节)星期三(第1节-第2节)(双)\t测试教师\t';
  const {next,courses,count}=C.matchAutumn(CourseDemo,table);
  assert.deepEqual([courses,count],[1,1]);
  assert.equal(find(next,'01034310').sections.length,1);
  assert.equal(find(CourseDemo,'01034310').sections.length,2);
  const item=run(next).plans[0].items.find(x=>x.course.id==='01034310');
  assert.equal(item.section.id,'9');
  assert.equal(item.section.source,T.imported);
  assert.deepEqual(item.section.parity,['','双']);
  assert.throws(()=>C.matchAutumn(CourseDemo,table.replace('普通化学','无机化学')),/名称/);
  assert.throws(()=>C.matchAutumn(CourseDemo,table.replace('\t4\t','\t3\t')),/学分/);
  assert.throws(()=>C.matchAutumn(CourseDemo,'01034310|9|1-16|未知'),/无法识别/);
  assert.throws(()=>C.matchAutumn(CourseDemo,'01034310|9|1-16|1:3-4\n01034310|09|1-16|2:1-2'),/重复/);
});

test('禁用历史数据时不靠旧班次补足学分，新课表导入后可以独立求解',()=>{
  const d=CourseDemo, opts={currentOnly:true};
  assert.equal(run(d,opts).plans.length,0);
  const rows=run(d).plans[0].items.map(({course:c,section:s})=>
    [c.id,s.id,s.weeks,s.slots.map(([day,a,b],i)=>day+':'+a+'-'+b+s.parity[i]).join(','),s.teacher].join('|'));
  const {next}=C.matchAutumn(d,rows.join('\n'));
  const result=run(next,opts);
  assert.equal(result.plans[0].credits,22);
  assert.ok(result.plans[0].items.every(x=>x.section.source===T.imported));
  const partial=C.matchAutumn(d,rows.find(r=>r.startsWith('04831410'))).next;
  assert.equal(run(partial).plans.length,0);
});
