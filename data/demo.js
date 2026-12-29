'use strict';
// 只指定候选课号与班号，学分、教师、上课节次和周次均在载入时从同一条记录读取。
(()=>{
  const C=globalThis.Catalog||require('../src/catalog');
  const time=globalThis.Timetable||require('../src/timetable');
  const pick=(id,...numbers)=>C.addable(C.byId.get(id),'化学',numbers.map(String));
  const first=C.historicalDemo();
  first.title='2026 秋季 · 大一上';
  first.term='2026秋';
  first.courses[0]=pick('00130201',1,6);
  first.courses[1]=pick('00130211',1,16);
  first.courses.push(pick('04031652',1,6),pick('60730020',1,3),pick('01035390',1));
  for(const c of first.courses) if(['00130201','00130211','04831410'].includes(c.id)) {
    if(!c.sections.every(s=>time.matchesNotice(c.id,s))) throw Error(c.name+'不符合 2026 秋统一时段，请核对班次。');
  }
  globalThis.CourseDemo=first;
  const completed=[
    ...ChemPlan.core.filter(c=>c.term.startsWith('大一')),
    ...ChemPlan.info.filter(c=>c.term==='大一上'),
    ...['02031540','04130050','04031652'].map(id=>{
      const c=C.byId.get(id);
      return {id,name:c.name,credits:c.credits,category:C.category(c,'化学')};
    })
  ];
  globalThis.SophomoreDemo={
    title:'大二上 · 秋季参考方案（已修为模拟）',track:'化学',completed,
    plan:['本学期必修课程：00431133、01034373','本学期专业选修至少 4 学分',
      '本学期通识至少 2 学分','本学期体育至少 1 学分',
      '有机化学（二）的先修课程为有机化学（一）','普通物理（Ⅱ）的先修课程为普通物理（Ⅰ）'].join('\n'),
    courses:[
      pick('00431133',1,3),pick('01034373',1,2),pick('01032390',1),pick('01034450',1),
      pick('01034460',1),pick('01034500',1),pick('01034630',1),pick('01034670',1),
      pick('01034721',1),pick('01035390',1),pick('03835270',1,4),pick('60730020',1,3),
      pick('02131250',1),pick('01630740',1),pick('00432265',1),pick('04130060',1,4,6)
    ]
  };
})();
