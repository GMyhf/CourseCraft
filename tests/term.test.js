'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../data/curriculum');
require('../data/policy');
require('../data/demo');
const E=require('../src/english');
const C=require('../src/catalog');
const R=require('../src/rules');
const S=require('../src/solver');
const P=require('../src/plan-edit');
const parse=d=>R.parse(d,CoursePolicy),solve=d=>S.solve(d,CoursePolicy);
const scope=g=>C.filter({scope:'en:'+g});
const passed=id=>{
  const {name,credits}=C.byId.get(id);
  return {id,name,credits,category:'大学英语'};
};
function planFor(base,goals={},subjects={}) {
  const r=parse(base);
  const chosen=new Map([...r.mandatory].map(id=>[id,'must']));
  for(const [id,value] of Object.entries(subjects)) chosen.set(id,value);
  const floors=new Map([...r.term].map(([c,n])=>[c,n/100]));
  for(const [cat,value] of Object.entries(goals)) floors.set(cat,value);
  return {...base,plan:R.writeTerm(r,floors,chosen)};
}

test('学期安排可放开体育和通识，不改变毕业要求、总学分边界或先修课',()=>{
  const d=planFor(SophomoreDemo,{体育:'off',通识:0,专业选修:2});
  const r=parse(JSON.parse(JSON.stringify(d)));
  assert.equal(r.graduation.get('体育'),400);
  assert.equal(r.graduation.get('通识'),1200);
  assert.equal(r.term.has('体育'),false);
  assert.equal(r.term.has('通识'),false);
  assert.ok(r.off.has('体育'));
  assert.equal(r.term.get('专业选修'),200);
  assert.deepEqual(r.prerequisites,parse(SophomoreDemo).prerequisites);
  assert.equal(r.total,13900);
  assert.equal(r.max,parse(SophomoreDemo).max);
});

test('本期不选会同时限制自动排课和空档查询，灵活模式允许删除或重新加课',()=>{
  const d=planFor(CourseDemo,{体育:'off',通识:0});
  const r=solve(d);
  assert.equal(r.plans.length,3);
  for(const plan of r.plans) {
    assert.ok(plan.credits>=20&&plan.credits<=25);
    assert.ok(!plan.items.some(x=>x.course.category==='体育'));
  }
  const list=P.start(d,r.plans[0],CoursePolicy).list();
  assert.ok(!list.some(x=>x.course.category==='体育'));
  const free=planFor(CourseDemo,{体育:0});
  const p=solve(CourseDemo).plans[0];
  const drop=P.start(free,p,CoursePolicy,{},{drop:'04130050'}).prepare();
  assert.equal(drop.preferred.gapsPending,undefined);
  assert.ok(P.start(drop.next,drop.preferred,CoursePolicy).list().some(x=>x.course.category==='体育'));
});

test('缓修和灵活安排仅改变当前学期，仍保留专业毕业必修和用户的补充规则',()=>{
  const base={...CourseDemo,plan:CourseDemo.plan+'\n本学期学分：20–24\n毕业通识至少 14 学分'};
  const d=planFor(base,{}, {'01034310':'off','01034322':'auto'});
  const r=parse(d);
  assert.equal(r.max,2400);
  assert.equal(r.graduation.get('通识'),1400);
  assert.ok(r.eventually.has('01034310')&&r.deferred.has('01034310'));
  assert.ok(r.optional.has('01034322')&&!r.mandatory.has('01034322'));
  assert.throws(()=>parse({...d,plan:d.plan+'\n本学期必修课程：01034310'}),/缓修/);
  assert.throws(()=>parse({...d,plan:d.plan+'\n本学期不选类别：体育'}),/最低学分/);
});

test('英语课分级覆盖全部 41 条大学英语记录，Y 与通选课独立',()=>{
  assert.deepEqual(['A','B','C','C+','Y'].map(x=>scope(x).length),[3,19,16,1,2]);
  assert.ok(C.records.filter(c=>c.kind==='大学英语').every(c=>E.level(c)));
  assert.deepEqual(scope('C+').map(c=>c.id),['03835780']);
  assert.equal(E.level(C.byId.get('01832760')),'');
  assert.equal(E.level(C.byId.get('03835670')),'C');
  assert.equal(E.level(C.byId.get('03835680')),'B');
  assert.equal(E.archive.size,6);
  assert.equal(E.extra.length,5);
  assert.equal(C.filter({scope:'en:B',query:'英语阅读'}).some(c=>c.name==='英语阅读'),false);
});

test('A、B、C、C+ 自动补充相应候选，单学期仅选一门，毕业进度按分级显示',()=>{
  for(const [grade,need] of [['A',8],['B',6],['C',4],['C+',2]]) {
    const d=C.supplementEnglish({...planFor(CourseDemo,{大学英语:2}),englishPlacement:grade});
    const r=solve(d);
    assert.equal(r.stats.limited,false);
    assert.equal(r.plans.length,3);
    assert.ok(!d.courses.some(c=>E.archive.has(c.id)));
    assert.equal(C.supplementEnglish(d).courses.length,d.courses.length);
    for(const p of r.plans) {
      const english=p.items.filter(x=>x.course.category==='大学英语');
      assert.equal(english.length,1);
      assert.ok(r.rules.english.allowed.includes(E.level(english[0].course)));
      const row=p.progress.rows.find(x=>x.label==='大学英语');
      assert.equal(row.need,need);
      assert.equal(row.left,need-2);
      assert.equal(p.credits,22);
    }
  }
});

test('A、B 级须完成前四学分才能进阶，已修记录不重复计入分级进度',()=>{
  const study=(grade,ids)=>E.study({englishPlacement:grade,completed:ids.map(passed)});
  assert.deepEqual(study('A',['03835543']).allowed,['A']);
  assert.deepEqual(study('A',['03835543','03835552']).allowed,['B']);
  assert.deepEqual(study('B',['03835543','03835552']).allowed,['B']);
  const doc=study('B',['03835730','03835760']);
  assert.equal(doc.earned,4);
  assert.deepEqual(doc.allowed,['C']);
  assert.deepEqual(study('B',['03835730','03835760','03835710']).allowed,[]);
  assert.equal(study('B',['03835730','03835760','03835900']).earned,4);
  const d={...CourseDemo,englishPlacement:'B',completed:['03835730','03835760','03835900'].map(passed)};
  const r=parse(d),progress=S.progress(d,r,[]).rows;
  assert.equal(progress.find(x=>x.label==='大学英语').from,4);
  assert.equal(progress.find(x=>x.label==='毕业总学分').from,6);
  assert.equal(R.termGoals(r,new Map([['大学英语',600]]),true).get('大学英语'),200);
});

test('C 级可走两条路径，C+ 级仅接受指定课程，未知级别不自动抵扣',()=>{
  const check=(grade,ids)=>E.study({englishPlacement:grade,completed:ids.map(passed)});
  assert.deepEqual(check('C',[]).allowed,['C','C+']);
  assert.deepEqual(check('C',['03835780']).allowed,['C']);
  assert.deepEqual(check('C',['03835780','03835710']).allowed,[]);
  assert.deepEqual(check('C',['03835710','03835130']).allowed,[]);
  assert.deepEqual(check('C+',['03835130']).allowed,['C+']);
  assert.deepEqual(check('C+',['03835780']).allowed,[]);
  assert.throws(()=>parse({...CourseDemo,englishPlacement:'D'}),/入学英语分级/);
  const unknown=E.study({englishPlacement:'A',completed:[{id:'x',category:'大学英语',credits:2}]});
  assert.equal(unknown.unknown,2);
  assert.equal(unknown.earned,0);
});

test('英语分级同样约束手动加课、改选和固定班次',()=>{
  const d={...CourseDemo,englishPlacement:'A'};
  const p=solve(d).plans[0];
  const e=P.start(d,p,CoursePolicy);
  const rows=e.list().filter(x=>x.course.category==='大学英语');
  assert.ok(rows.length>0&&rows.every(x=>E.level(x.course)==='A'));
  const {next,preferred}=e.prepare(rows[0]);
  assert.ok(!P.start(next,preferred,CoursePolicy).list().some(x=>x.course.category==='大学英语'));
  const change=P.start(next,preferred,CoursePolicy,{},{drop:rows[0].course.id});
  const others=change.list().filter(x=>x.course.category==='大学英语');
  assert.ok(others.length&&others.every(x=>E.level(x.course)==='A'));
  const other=solve({...next,englishPlacement:'C+'});
  assert.equal(other.plans.length,0);
  assert.match(other.issues.join(' '),/当前应修 C\+ 级/);
});

test('新列出的 C 级课程仅在录入真实格式的教务表后才有教学班',()=>{
  const input='课程号|课程名称|学分|班号|起止周|上课时间\n03839999|商务沟通与表达|2|01|1-16|1:5-6';
  const {next}=C.matchAutumn(CourseDemo,input);
  const c=next.courses.at(-1);
  assert.equal(c.category,'大学英语');
  assert.equal(E.level(c),'C');
  assert.equal(c.sections[0].source,'2026秋教务表录入');
  assert.equal(C.byId.has('03839999'),false);
  assert.throws(()=>C.matchAutumn(CourseDemo,input.replace('商务沟通与表达','未知课程')),/未收录/);
  assert.throws(()=>C.matchAutumn(CourseDemo,input.replace('|2|','|3|')),/未收录/);
});
