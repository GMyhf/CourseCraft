'use strict';
// 2026 级《大学英语课程介绍》第 3、4、9–13 页，按逐项课名核对本地课号。
// 2025 秋班次只作为试排数据，未从 2026 年的班级总数推断具体上课时段。
globalThis.CollegeEnglish=(()=>{
  const category='大学英语';
  const ids={
    A:'03835543 03835552 03835800',
    B:'03835730 03835760 03835900 03835551 03835850 03835978 03835260 03835460 03835270 03835660 03835880 03835680 03835890 03835998 03835967 03835984',
    C:'03835530 03835710 03835670 03835975 03835130 03835987 03835740 03835544 03835860 03835997 03835650 03835360 03835968',
    'C+':'03835780',
    Y:'03835401 03835403'
  };
  // 仅见于往年选课列表。03835963 的级别依据 2024 秋教务部课程列表。
  const older={B:'03835950 03835400 03835961',C:'03835470 03835830 03835963'};
  const levels=new Map(),archive=new Set();
  for(const group of [ids,older]) for(const [grade,list] of Object.entries(group)) {
    for(const id of list.split(' ')) {
      levels.set(id,grade);
      if(group===older) archive.add(id);
    }
  }
  // 2026 秋列出的另五门 C 级课尚无本地班次。仅按教务表中的完整课程名匹配。
  const extra=['英国浪漫主义诗歌','英文学术文献阅读','西方古典文化：影视与文本','商务沟通与表达','英语散文选读：19世纪维多利亚时期至20世纪'];
  const norm=name=>String(name||'').normalize('NFKC').replace(/\s+/g,'');
  const lookup=name=>extra.find(n=>norm(n)===norm(name));
  const paths={
    A:{total:8,route:'A 级 4 学分 → B 级 4 学分'},
    B:{total:6,route:'B 级 4 学分 → C 级 2 学分'},
    C:{total:4,route:'C 级 4 学分，或 C 级 2 学分加 C+ 级 2 学分'},
    'C+':{total:2,route:'C+ 级 2 学分 · 批判性思维与学术写作'}
  };
  function level(c) {
    if(c.category!==category&&c.kind!==category) return '';
    return levels.get(c.id)||(lookup(c.name)?'C':Object.hasOwn(ids,c.englishLevel)?c.englishLevel:'');
  }
  const label=c=>level(c)?category+' · '+level(c)+' 级':c.category||c.kind;
  function study(data) {
    const placement=data.englishPlacement||'';
    if(!placement) return null;
    if(!Object.hasOwn(paths,placement)) throw Error('入学英语分级须为 A、B、C 或 C+。');
    const credits={A:0,B:0,C:0,'C+':0};
    let unknown=0;
    for(const c of data.completed) if(c.category===category) {
      const l=level(c);
      if(Object.hasOwn(credits,l)) credits[l]+=Number(c.credits);
      else unknown+=Number(c.credits);
    }
    const {total,route}=paths[placement];
    let earned,allowed=[];
    if(placement==='A'||placement==='B') {
      const first=placement,second=placement==='A'?'B':'C';
      earned=Math.min(4,credits[first])+Math.min(total-4,credits[second]);
      if(credits[first]<4) allowed=[first];
      else if(earned<total) allowed=[second];
    } else if(placement==='C') {
      earned=Math.min(4,credits.C+Math.min(2,credits['C+']));
      if(earned<4) allowed=credits['C+']>=2?['C']:['C','C+'];
    } else {
      earned=Math.min(2,credits['C+']);
      if(earned<2) allowed=['C+'];
    }
    return {placement,total,route,allowed,earned,unknown};
  }
  function reason(data,study,c) {
    if(c.category!==category||!study) return '';
    if(!study.allowed.length) return '该分级的大学英语已修满';
    if(!level(c)) return '大学英语级别待核对';
    if(!study.allowed.includes(level(c))) return '当前应修 '+study.allowed.join(' / ')+' 级大学英语';
    if(data.term==='2026秋'&&archive.has(c.id)&&!c.sections?.some(s=>s.source!=='2025秋历史班次'))
      return '2026 秋课程介绍未列出此课，请核对开课情况';
    return '';
  }
  return {category,paths,level,label,lookup,extra,archive,study,reason};
})();
if(typeof module!=='undefined') module.exports=globalThis.CollegeEnglish;
