'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../data/curriculum');
require('../data/policy');
const R=require('../src/rules');
const C=require('../src/catalog');
const {solve}=require('../src/solver');
const trial=d=>solve(d,CoursePolicy,{min:20,max:25,target:22});

test('目录按课号合并且保留两个通识版本的页码',()=>{
  assert.equal(C.byId.size,C.records.length);
  assert.equal(C.byId.size,2344);
  assert.equal(C.filter({scope:'archive'}).length,2037);
  assert.equal(C.sectionsCount,3152);
  assert.equal(C.filter({scope:'ge'}).length,329);
  assert.equal(C.records.filter(c=>c.refs?.ge25).length,325);
  assert.equal(C.records.filter(c=>c.refs?.spring26).length,326);
  assert.equal(C.filter({scope:'allChem'}).length,196);
  assert.equal(C.records.filter(c=>c.ge&&c.plan).length,2);
  assert.equal(C.units.length,46);
});

test('按专业方向切换时必修与指定选修和原培养规则一致',()=>{
  assert.deepEqual(C.tracks,Object.keys(ChemPlan.tracks));
  assert.deepEqual(C.tracks.map(track=>C.filter({track,scope:'track'}).length),[123,195,122,121,122]);
  for(const track of C.tracks) for(const c of R.reference({track})) {
    const row=C.byId.get(c.id);
    assert.equal(row.credits,c.credits);
    assert.equal(C.category(row,track),c.category);
  }
  const lab=C.byId.get('NEW-CHEMBIO-LAB');
  assert.equal(C.trackInfo(lab,'化学生物学')[2],'方向必修');
  assert.equal(C.hasHistory(lab),false);
});

test('交叉收录的课程只计入一个类别，本院通识、外院专业课谨慎归类',()=>{
  const c=C.byId.get('04834630');
  assert.equal(C.category(c,'化学'),'通识');
  assert.equal(C.category(c,'化学（人工智能方向）'),'自主选修');
  assert.equal(C.category(C.byId.get('01033090'),'化学'),'待认定');
  assert.equal(C.category(C.byId.get('00130211'),'化学'),'待认定');
  assert.ok(C.filter({scope:'ai',track:C.tracks[1]}).includes(c));
});

test('组合筛选时教师、开课单位和上课日来自同一班次',()=>{
  const opts={query:'高等数学(B) 楚健春',credit:'4+',unit:'数学科学学院',day:'2'};
  const c=C.byId.get('00130201');
  assert.ok(C.filter(opts).includes(c));
  assert.deepEqual(C.matchingSections(c,opts).map(s=>s[0]),['1']);
  assert.ok(!C.filter({...opts,day:'1'}).includes(c));
  assert.ok(!C.filter({query:'00130201 楚健春 柳彬'}).includes(c));
  assert.deepEqual(C.matchingSections(C.byId.get('01034322'),{unit:'环境科学与工程学院'}).map(s=>s[0]),['3']);
  assert.equal(C.filter({query:'AI for Science'}).some(c=>c.id==='23205015'),true);
});

test('遍历全部历史班次，可试排数据均能通过求解器输入校验',()=>{
  assert.equal(C.filter({onlyTimed:true}).length,1933);
  let count=0;
  for(const c of C.records) {
    const rows=c.sections||[];
    assert.equal(new Set(rows.map(s=>s[0])).size,rows.length);
    const ids=rows.filter(s=>C.canUse(c,s)).map(s=>s[0]);
    count+=ids.length;
    while(ids.length) {
      const course=C.addable(c,'化学',ids.splice(0,40));
      R.validate({plan:'',completed:[],courses:[course]});
      for(const s of course.sections) {
        assert.equal(s.source,'2025秋历史班次');
        assert.equal(s.exam,'');
        assert.ok(s.originalTime);
      }
    }
  }
  assert.equal(count,3012);
});

test('学分版本冲突、无有效班次、一次超过 40 班都会阻止直接加入',()=>{
  const c=C.byId.get('02930209');
  assert.deepEqual([c.credits,c.oldCredits],[2,3]);
  assert.ok(!C.hasHistory(c));
  assert.throws(()=>C.addable(c,'化学',['1']),/核对/);
  assert.throws(()=>C.addable(C.byId.get('01034310'),'化学',['4']),/核对/);
  const pe=C.records.find(c=>c.sections?.filter(s=>C.canUse(c,s)).length>40);
  assert.throws(()=>C.addable(pe,'化学',pe.sections.filter(s=>C.canUse(pe,s)).map(s=>s[0])),/40/);
});

test('历史试排能满足学分区间、通识和体育要求，计算概论与上机班号一致',()=>{
  const d=C.historicalDemo();
  const {plans,stats}=trial(d);
  assert.equal(d.courses.length,17);
  assert.equal(stats.limited,false);
  assert.equal(plans.length,3);
  for(const {credits,items} of plans) {
    assert.ok(credits>=20&&credits<=25);
    const creditsOf=cat=>items.reduce((sum,x)=>sum+(x.course.category===cat?x.course.credits:0),0);
    assert.ok(creditsOf('通识')>=2);
    assert.equal(creditsOf('体育'),1);
    const section=id=>items.find(x=>x.course.id===id).section;
    assert.equal(section('04831410').id,section('04831650').id);
    R.mask(items.flatMap(x=>x.section.slots));
  }
});

test('历史试排不得拼接班号不一致的理论课和上机',()=>{
  const d=C.historicalDemo();
  for(const [id,number] of [['04831410','7'],['04831650','11']]) {
    const c=d.courses.find(c=>c.id===id);
    c.sections=c.sections.filter(s=>s.id===number);
  }
  const {plans,stats}=trial(d);
  assert.equal(plans.length,0);
  assert.ok(stats.pair>0);
});
