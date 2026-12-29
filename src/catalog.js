'use strict';
// 目录只负责检索与候选构造。未主动加入的课程不会占用搜索预算。
globalThis.Catalog = (() => {
  if (typeof module !== 'undefined' && !globalThis.CourseArchive) require('../data/catalog');
  const English=globalThis.CollegeEnglish||require('./english');
  const time=globalThis.Timetable||require('./timetable');
  const {tracks,records} = globalThis.CourseArchive;
  const byId = new Map(records.map(c=>[c.id,c]));
  const series = {I:'人类文明及其传统',II:'现代社会及其问题',III:'艺术与人文',IV:'数学、自然与技术'};
  const norm = s=>String(s||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
  const trackInfo = (c,track)=>c.plan?.[tracks.indexOf(track)];
  const teachingUnits = c=>[...new Set([c.unit,...(c.sections||[]).map(s=>s[5]).filter(Boolean)])];
  const units=[...new Set(records.flatMap(teachingUnits))].sort((a,b)=>a.localeCompare(b,'zh'));
  const index=new Map(), sectionIndex=new Map();
  const available = s=>s[3].length>0 && s[3].every(([d,a,b])=>d>=1&&d<=7&&a>=1&&a<=b&&b<=12)
    && !/免修成绩|补录成绩|请勿选/.test(s[4]);
  const canUse = (c,s)=>c.oldCredits===undefined && available(s);
  const hasHistory=c=>!!c.sections?.some(s=>canUse(c,s));
  const generalEligible=c=>c.ge && c.unit!=='化学与分子工程学院';
  function category(c,track) {
    const hit=trackInfo(c,track);
    if (hit) return hit[0];
    if (generalEligible(c)) return '通识';
    if (c.id==='04031652') return '思政必修';
    if (['体育','大学英语','军事理论'].includes(c.kind)) return c.kind;
    return '待认定';
  }
  function group(c) {
    if(c.ge) return c.ge[1]+' '+c.ge[0];
    return English.level(c)?English.label(c):c.kind||'其他课程';
  }
  for (const c of records) {
    const sections=c.sections||[];
    sections.sort((a,b)=>a[0].localeCompare(b[0],'zh',{numeric:true}));
    const fields=[c.id,c.name,c.oldName,group(c),series[c.ge?.[0]],
      ...Object.values(c.plan||{}).flatMap(row=>[row[0],row[2],row[3]])];
    for (const s of sections) sectionIndex.set(s,[s[1],s[4],s[5]||c.unit].map(norm).join('\n'));
    index.set(c.id,fields.filter(Boolean).map(norm).join('\n'));
  }
  const sectionsCount = records.reduce((sum,c)=>sum+(c.sections?.length||0),0);
  const tokenize=query=>query.trim().split(/\s+/).map(norm).filter(Boolean);
  // 院系、教师与星期必须来自同一教学班，不能把不同班的信息拼成命中。
  function matchingSections(c,{query='',unit='',day='',onlyTimed=false}={},tokens=tokenize(query)) {
    const terms=tokens.filter(t=>!index.get(c.id).includes(t));
    return (c.sections||[]).filter(s=>
      (!unit||(s[5]||c.unit)===unit) && (!(onlyTimed||day)||canUse(c,s)) &&
      (!day||s[3].some(r=>r[0]===+day)) && terms.every(t=>sectionIndex.get(s).includes(t)));
  }
  // 手动班次与历史目录的字段结构不同，直接按本学期数据检索。
  function manualSections(c,{query='',scope='',unit='',day='',credit=''}={}) {
    const source=byId.get(c.id);
    if(!c.manual&&!c.sections.some(s=>s.mooc)) return [];
    if(scope==='manual'&&!c.manual) return [];
    if(unit&&unit!==source?.unit) return [];
    if(credit!==''&&(credit==='4+'?Number(c.credits)<4:Number(c.credits)!==Number(credit))) return [];
    if(!['','manual','reviewed','unlinked'].includes(scope)&&
      !(scope==='ge'&&c.category==='通识')&&scope!=='cat:'+c.category&&scope!=='kind:'+c.category&&
      !(scope.startsWith('en:')&&English.level(c)===scope.slice(3))) return [];
    const tokens=tokenize(query);
    return c.sections.filter(s=>{
      if(day&&(day==='mooc'?!s.mooc:!s.slots.some(x=>x[0]===+day))) return false;
      const text=norm([c.id,c.name,English.label(c),s.teacher,s.room,time.format(s,false)].join(' '));
      return tokens.every(t=>text.includes(t));
    });
  }
  function filter(options={}) {
    const {track='',query='',scope='',unit='',day='',credit='',onlyTimed=false}=options;
    if(scope==='manual'||day==='mooc') return [];
    const tokens=tokenize(query);
    const out=[];
    for (const c of records) {
      const plan=trackInfo(c,track);
      if (scope==='track'&&!plan || scope==='allChem'&&!c.plan || scope==='ge'&&!c.ge ||
          scope==='core'&&c.ge?.[1]!=='通识核心课' || scope==='required'&&!['必修','方向必修'].includes(plan?.[2]) ||
          scope==='archive'&&!c.sections || scope==='ai'&&!['专业科学类','人工智能类'].includes(plan?.[2])) continue;
      if (scope.startsWith('en:') && English.level(c)!==scope.slice(3)) continue;
      if (scope.startsWith('ge:') && c.ge?.[0]!==scope.slice(3)) continue;
      if (scope.startsWith('cat:') && category(c,track)!==scope.slice(4)) continue;
      if (scope.startsWith('kind:') && c.kind!==scope.slice(5)) continue;
      if (credit!=='' && (credit==='4+' ? c.credits<4 : c.credits!==Number(credit))) continue;
      const courseHit=!onlyTimed&&!day&&(!unit||unit===c.unit)&&
        tokens.every(t=>index.get(c.id).includes(t)||norm(c.unit).includes(t));
      if (!courseHit&&!matchingSections(c,options,tokens).length) continue;
      const score = (tokens.length===1 && (norm(c.name)===tokens[0]||norm(c.id)===tokens[0])?-100:0)
        + (plan ? ['必修','方向必修'].includes(plan[2])?0:plan[0]==='专业选修'?1:2
          : c.unit==='化学与分子工程学院'?3:c.ge?4:['体育','大学英语'].includes(c.kind)?5:6);
      out.push({c,score});
    }
    return out.sort((a,b)=>a.score-b.score).map(x=>x.c);
  }
  function describe(s) {
    return s[3].map(([d,a,b,flag])=>'周'+'一二三四五六日'[d-1]+a+(a===b?'':'–'+b)+'节'+(flag?'（'+flag+'周）':'')).join('、') || '时间未列出';
  }
  function historySection(c,s) {
    if (!canUse(c,s)) throw Error('该班次需手工核对时间或学分，不能直接试排。');
    return {id:s[0],teacher:s[1]||undefined,slots:s[3].map(row=>row.slice(0,3)),exam:'',
      source:time.history,weeks:s[2],parity:s[3].map(row=>row[3]||''),originalTime:describe(s),unit:s[5]||c.unit,flags:s[4]};
  }
  // 旧版导出的 JSON 没有结构化单双周。只允许从同一课号、班号的原记录补回。
  function checkSection(course,s) {
    const c=byId.get(course.id), raw=c?.sections?.find(row=>row[0]===s.id);
    const error=()=>{throw Error(course.name+' '+s.id+' 班与 2025 秋课表不一致，请从课程库重新选择，或用“编辑教学班”录入本学期安排。');};
    if(!raw||!canUse(c,raw)||Number(course.credits)!==c.credits) error();
    const ref=historySection(c,raw);
    for(const k of ['slots','weeks','teacher','parity','unit']) {
      if(k==='parity'&&s.parity===undefined) continue;
      if(JSON.stringify(s[k])!==JSON.stringify(ref[k])) error();
    }
    if(s.parity===undefined) s.parity=ref.parity;
  }
  function addable(c, track, sectionIds) {
    if(sectionIds.some(id=>!c.sections?.some(s=>s[0]===id))) throw Error('课程库中找不到所选班号，请重新核对。');
    const sections=c.sections?.filter(s=>sectionIds.includes(s[0])).map(s=>historySection(c,s))||[];
    if (!sections.length || sections.length>40) throw Error('请选择 1–40 个可试排的班次。');
    return {id:c.id,name:c.name,credits:c.credits,category:category(c,track),sections,fromCatalog:true};
  }
  // 接受从北大课表查询页复制的表格。各课整体替换，不能给新班次拼接上一年的时段。
  function matchAutumn(data,text) {
    if (data.term!=='2026秋') throw Error('请先载入 2026 秋季大一上方案。');
    const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());
    if(!lines.length) throw Error('请粘贴课程表。');
    const split=l=>l.split(/\t|\|/).map(x=>x.trim());
    const head=split(lines[0]);
    const header=head.includes('课程号')||head.includes('课号');
    if (header) lines.shift();
    const group=new Map(), next=structuredClone(data);
    let count=0;
    for (const [i,line] of lines.entries()) {
      const fields=split(line), labels=header?head:fields.length>=10?
        ['序号','课程号','课程名称','开课单位','课程类型','班号','学分','起止周','上课时间','教师','备注']:
        ['课程号','班号','起止周','上课时间','教师','教室'];
      const field=(...names)=>fields[labels.findIndex(k=>names.includes(k))]||'';
      const error=reason=>{throw Error('第 '+(i+1)+' 条记录'+reason);};
      let id=field('课号','课程号'), sid=field('班号','教学班号');
      if (/^\d{1,7}$/.test(id)) id=id.padStart(8,'0');
      if(!id||!sid) error('缺少课号或班号。');
      let c=next.courses.find(x=>x.id===id);
      const row=byId.get(id),name=field('课程名称','课名','课程');
      if(!c&&!row&&/^038\d{5}$/.test(id)&&English.lookup(name)&&Number(field('学分'))===2) {
        c={id,name:English.lookup(name),category:'大学英语',credits:2,englishLevel:'C',sections:[]};
        next.courses.push(c);
      }
      if(!c&&!row) error('的课程号 '+id+' 未收录，请核对课号。');
      if(name&&!(id==='03835984'&&norm(name)==='英语创意表述-ted演讲视听说')&&![c?.name,row?.name,row?.oldName].some(n=>norm(n)===norm(name))) error('的课程名称与课号不一致。');
      if(field('学分')&&Number(field('学分'))!==(c||row).credits) error('的学分与课程资料不一致。');
      if(field('执行计划编号')&&!field('执行计划编号').startsWith('BZ26271')) error('不属于 2026 秋季。');
      const weeks=field('起止周','周次').replace(/[第周\s]/g,'').replace(/[~至–—]/g,'-');
      const raw=field('上课时间','时段');
      if(!weeks&&raw!=='慕课') error('未提供起止周。');
      if(!raw) error('缺少上课时间。');
      const s={id:sid,teacher:field('教师','任课教师')||undefined,room:field('教室','地点')||undefined,
        weeks:raw==='慕课'?'':weeks,exam:'',source:time.imported,...time.readSlots(raw)};
      if(!group.has(id)) group.set(id,[]);
      if(group.get(id).some(x=>x.id.replace(/^0+/,'')===sid.replace(/^0+/,''))) error('的班号重复，请把同一班的时段合并成一行。');
      group.get(id).push(s); count++;
    }
    if(!count) throw Error('未找到教学班记录。');
    for (const [id,sections] of group) {
      const c=next.courses.find(x=>x.id===id), row=byId.get(id);
      if(c) {c.sections=sections;time.unpin(next,id);}
      else next.courses.push({id,name:row.name,credits:row.credits,category:category(row,data.track),sections,fromCatalog:true});
    }
    return {next,count,courses:group.size};
  }
  // 只在用户勾选补充候选时加入，不覆盖已录入的班次、删除标记和手动选择。
  function supplementEnglish(data) {
    const study=English.study(data);
    const known=new Set([...data.courses,...data.completed].flatMap(c=>[c.id,norm(c.name)]));
    const added=[];
    for(const c of records) {
      if(c.kind!==English.category||English.archive.has(c.id)||!hasHistory(c)) continue;
      if(known.has(c.id)||known.has(norm(c.name))) continue;
      if(!study||!study.allowed.includes(English.level(c))) continue;
      added.push(addable(c,data.track,c.sections.filter(s=>canUse(c,s)).map(s=>s[0])));
    }
    if(data.courses.length+added.length>80) throw Error('补充这些英语课会超过 80 门候选。请取消勾选，改从课程库单独添加。');
    return {...data,courses:[...data.courses,...added]};
  }
  function historicalDemo() {
    const choices=[
      ['00130201','1'],['00130211','1'],['01034310','1','2'],['01034322','1','2'],
      ['01030200','1'],['01031100','1'],['04831410','7','11'],['04831650','7','11'],
      ['02031540'],['02131250'],['01630740'],['01832760'],['02034500'],['00432265'],
      ['00432270'],['04130050','3','5','9'],['04130060','1','4','6']
    ];
    const courses=choices.map(([id,...ids])=>{
      const c=byId.get(id);
      return addable(c,'化学',ids.length?ids:c.sections.filter(s=>canUse(c,s)).map(s=>s[0]));
    });
    return {title:'2025 秋季 · 历史试排',track:'化学',completed:[],courses,plan:[
      '本学期必修课程：00130201、00130211、01034310、01034322、01030200、01031100、04831410、04831650',
      '本学期通识至少 2 学分','本学期体育至少 1 学分'].join('\n')};
  }
  return {records,tracks,byId,units,series,category,group,trackInfo,filter,manualSections,matchingSections,hasHistory,canUse,
    describe,sectionsCount,supplementEnglish,matchAutumn,checkSection,historySection,addable,historicalDemo,norm};
})();
if (typeof module !== 'undefined') module.exports=globalThis.Catalog;
