'use strict';
globalThis.CourseRules = (() => {
  const English=globalThis.CollegeEnglish||require('./english');
  const time=globalThis.Timetable||require('./timetable');
  // 用 0.01 学分为整数单位。禁止静默四舍五入或把空值解释为 0。
  function units(value) {
    if (!['number','string'].includes(typeof value) || !/^\d{1,4}(?:\.\d{1,2})?$/.test(String(value)))
      throw Error('学分须为非负数，最多保留两位小数：' + String(value));
    return Math.round(Number(value) * 100);
  }
  const hours = (day, first, last) => {
    if (![day, first, last].every(Number.isInteger) || day < 1 || day > 7 || first < 1 || last > 12 || first > last)
      throw Error('时段应为 [星期 1–7, 起始节 1–12, 结束节 1–12]。');
    return ((1n << BigInt(last - first + 1)) - 1n) << BigInt((day - 1) * 12 + first - 1);
  };
  function mask(slots) {
    if (!Array.isArray(slots)) throw Error('时段必须为数组。');
    let result = 0n;
    for (const slot of slots) {
      if (!Array.isArray(slot) || slot.length !== 3) throw Error('时段需包含星期、起始节和结束节。');
      const bit = hours(...slot);
      if (bit & result) throw Error('同一组时段存在重叠。');
      result |= bit;
    }
    return result;
  }
  function examRange(value) {
    if (value === '无') return null;
    if (value === undefined || value === null || value === '') return undefined;
    const m = typeof value === 'string' && value.match(/^(\d{4}-\d\d-\d\d) ([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/);
    if (!m || !Number.isFinite(Date.parse(m[1])) || new Date(m[1]).toISOString().slice(0,10) !== m[1])
      throw Error('考试时间格式为 YYYY-MM-DD HH:MM-HH:MM，免试填“无”，待定留空。');
    const start = +m[2] * 60 + +m[3], end = +m[4] * 60 + +m[5];
    if (end <= start) throw Error('考试结束时间须晚于开始时间。');
    return {date:m[1], start, end};
  }
  const clashes = (a,b) => !!(a && b && a.date === b.date && a.start < b.end && b.start < a.end);

  // 事务只有时间，不进入候选、学分或先修清单。按教学周检查重复占用。
  function activityMask(list=[]) {
    if(!Array.isArray(list)) throw Error('固定事务须为列表。');
    let used=0n;
    for(const x of list) {
      if(!x||typeof x.name!=='string'||!x.name.trim()||x.name.length>100||
        (x.room!=null&&(typeof x.room!=='string'||x.room.length>100))||
        x.mooc||!mask(x.slots)) throw Error('固定事务须有名称和有效时段，不能设为慕课。');
      const bits=time.termMask(x,hours);
      if(used&bits) throw Error('「'+x.name+'」与另一项固定事务时间重叠，请调整时段或周次。');
      used|=bits;
    }
    return used;
  }

  function validate(data) {
    if (!Array.isArray(data?.courses) || (!data.courses.length && !/^大[一二三四][上下]$/.test(data.studyTerm)) || data.courses.length > 80 ||
        !Array.isArray(data.completed) || typeof data.plan !== 'string')
      throw Error('请提供 1–80 门候选课程、已修清单和培养方案。');
    const valid = x => typeof x === 'string' && x.trim() === x && x.length > 0 && x.length <= 100;
    activityMask(data.activities);
    const names = new Map(), ids = new Map();
    for (const list of [data.completed, data.courses]) {
      const seen = new Set();
      for (const c of list) {
        if (!c || ![c.id,c.name,c.category].every(valid))
          throw Error('每门课均须填写课号、名称、类别。');
        units(c.credits); // 允许零学分上机课，但仍需提供时段。
        if (seen.has(c.id) || (names.has(c.name) && names.get(c.name) !== c.id) ||
            (ids.has(c.id) && ids.get(c.id) !== c.name)) throw Error('课号或名称重复或不一致：' + c.name);
        names.set(c.name,c.id); ids.set(c.id,c.name); seen.add(c.id);
        if (list === data.completed) continue;
        if (c.requires !== undefined && (!Array.isArray(c.requires) || !c.requires.every(valid)))
          throw Error(c.name + ' 的先修课号必须为数组。');
        // 手动班次最多 40 个。换班时可追加同课号历史班，逐班核验，保留原有班次。
        if (!Array.isArray(c.sections) || !c.sections.length ||
            c.sections.slice(40).some(s=>s?.source!==time.history))
          throw Error(c.name + ' 需要 1–40 个教学班，超出部分仅接受目录中可核验的历史班次。');
        const sectionIds = new Set();
        for (const s of c.sections) {
          if (!s || !valid(s.id) || sectionIds.has(s.id) || (!mask(s.slots)&&s.mooc!==true) ||
              (s.teacher !== undefined && !valid(s.teacher)) || (s.room !== undefined && !valid(s.room)))
            throw Error(c.name + ' 的班号、上课时段或教师教室信息有误。');
          sectionIds.add(s.id);
          time.termMask(s,hours);
          if(s.source===time.history) {
            const catalog=globalThis.Catalog||require('./catalog');
            catalog.checkSection(c,s);
          }
          examRange(s.exam);
        }
        if (c.removed!==undefined && typeof c.removed!=='boolean')
          throw Error(c.name+' 的删除标记须为布尔值。');
        if (c.removed && c.fixedSection!==undefined)
          throw Error(c.name+' 已删除，请先恢复课程再固定班次。');
        if (c.fixedSection!==undefined && !sectionIds.has(c.fixedSection))
          throw Error(c.name+' 固定的班号不在候选中，请重新选择。');
      }
    }
    return names;
  }

  // 化院模板中的方向必修包含在专业选修内，不额外加到总学分上。
  function reference(data) {
    const plan = globalThis.ChemPlan;
    if (!data.track) return [];
    if (!plan || !Object.hasOwn(plan.tracks,data.track)) throw Error('专业方向无效。');
    const track = plan.tracks[data.track];
    return [...plan.core,...plan.info,...track.extra,...track.required];
  }

  // 只有整句匹配的规则才生效。未知或有歧义的句子阻止生成，需用户修正。
  function parse(data, policy) {
    const names = validate(data);
    const catalog = reference(data);
    for (const c of catalog) {
      const record = [...data.courses,...data.completed].find(x=>x.id===c.id);
      if (record && (record.category !== c.category || units(record.credits) !== units(c.credits)))
        throw Error(c.name + ' 与 2026 培养方案的学分或类别不符。');
      if (names.has(c.name) && names.get(c.name)!==c.id) throw Error(c.name + ' 的课号应为 ' + c.id);
      names.set(c.name,c.id);
    }
    const norm = s=>s.normalize('NFKC').replace(/\s+/g,'');
    for (const [name,id] of [...names]) {
      if (names.has(norm(name)) && names.get(norm(name))!==id) throw Error('课程名称重复：'+name);
      names.set(norm(name),id);
    }
    const known = new Set(names.values());
    const categories = new Set([...data.courses,...data.completed].map(c=>c.category).concat('体育','通识','大学英语'));
    const term = new Map(), graduation = new Map([['体育',units(policy.graduationPE)]]);
    const english=English.study(data);
    const deferred=new Set(),optional=new Set(),off=new Set(),otherLines=[];
    const mandatory = new Set(), eventually = new Set(), prerequisites = new Map();
    let total = 0, min = units(policy.min), max = units(policy.max);
    if (data.track) {
      total = units(globalThis.ChemPlan.total);
      const track = globalThis.ChemPlan.tracks[data.track];
      for (const [cat,val] of Object.entries(track.needs)) {
        categories.add(cat);
        graduation.set(cat,Math.max(graduation.get(cat)||0,units(val)));
      }
      for (const c of catalog) {
        if (c.id !== '01031100' || track.todayRequired) eventually.add(c.id);
      }
    }
    if(english) graduation.set(English.category,units(english.total));
    const resolve = str => {
      const id = names.get(str) ?? str;
      if (!known.has(id)) throw Error('清单里找不到课程“' + str + '”。请补充开课或已修记录。');
      return id;
    };
    const lines = data.plan.normalize('NFKC').split(/[。\n;；]+/).map(l=>l.trim()).filter(Boolean);
    if (!lines.length) throw Error('请先填写培养方案。');
    for (const original of lines) {
      const line = original.replace(/\s+/g,'');
      let m;
      if ((m = line.match(/^本学期(缓修课程|可选课程|不选类别):(.+)$/))) {
        for(const value of m[2].split(/[、,]/)) {
          if(m[1]==='不选类别') {
            if(!categories.has(value)) throw Error('清单里找不到类别“'+value+'”。');
            off.add(value);
          } else (m[1]==='缓修课程'?deferred:optional).add(resolve(value));
        }
        continue;
      }
      if ((m = line.match(/^(本学期|毕业)(?:须修|必修)(?:课程|课)?:(.+)$/))) {
        const dest = m[1] === '本学期' ? mandatory : eventually;
        for (const member of m[2].split(/[、,]/)) dest.add(resolve(member));
        if(dest===mandatory) continue;
      } else if ((m = line.match(/^(?:本学期|每学期)(?:总)?学分:?(\d+(?:\.\d+)?)[—–~至-](\d+(?:\.\d+)?)(?:学分)?$/))) {
        min = Math.max(min,units(m[1])); max = Math.min(max,units(m[2]));
      } else if ((m = line.match(/^毕业(?:要求:?)?总学分(?:至少|不低于|不少于|须修满|:)(\d+(?:\.\d+)?)(?:学分)?$/))) {
        total = Math.max(total,units(m[1]));
      } else if ((m = line.match(/^(本学期|毕业)(.+?)(?:至少修满|至少修读|至少|不低于|不少于|须修满|:)(\d+(?:\.\d+)?)学分$/))) {
        const dest = m[1] === '本学期' ? term : graduation;
        const cat = categories.has(m[2]) ? m[2] : m[2].replace(/课程$|课$/,'');
        if (!categories.has(cat)) throw Error('清单里找不到类别“' + m[2] + '”。');
        dest.set(cat,Math.max(dest.get(cat) || 0,units(m[3])));
        if(dest===term) continue;
      } else if ((m = line.match(/^(.+?)(?:的)?先修(?:课程|课)?(?:为|:)(.+)$/))) {
        const id = resolve(m[1]);
        const req = prerequisites.get(id) || new Set();
        for (const member of m[2].split(/[、,]/)) req.add(resolve(member));
        prerequisites.set(id,req);
      } else throw Error('未识别“' + original + '”。请按示例拆为独立规则，核对后再排课。');
      otherLines.push(original);
    }
    for(const cat of off) if(term.get(cat)) throw Error(cat+'已设为本学期不选，请取消对应的最低学分。');
    for(const id of mandatory) if(deferred.has(id)) throw Error('同一门课不能同时设为本学期必修和缓修。');
    if (min > max) throw Error('培养方案与学校的学分范围没有交集。');
    // 将理论课、上机课作为同修组处理，仍分别检查各自的教学班和时段。
    const pairs = data.track ? [['04831410','04831650'],['04831421','04830496']] : [];
    return {min,max,term,graduation,mandatory,eventually,prerequisites,total,lines,pairs,
      english,deferred,optional,off,otherLines};
  }
  // 只重写学期选择，保留用户的学分区间、先修和毕业规则。
  function writeTerm(rules,choices,subjects) {
    const lines=[],skip=[];
    for(const [cat,v] of choices) {
      if(v==='off') skip.push(cat);
      else if(units(v)>0) lines.push('本学期'+cat+'至少 '+v+' 学分');
    }
    if(skip.length) lines.push('本学期不选类别：'+skip.join('、'));
    for(const [mode,label] of [['must','必修'],['auto','可选'],['off','缓修']]) {
      const ids=[...subjects].filter(([,v])=>v===mode).map(([id])=>id);
      if(ids.length) lines.push('本学期'+label+'课程：'+ids.join('、'));
    }
    lines.push(...rules.otherLines);
    return lines.join('\n')||'本学期体育至少 0 学分';
  }
  function restriction(data,rules,c) {
    if(rules.off.has(c.category)) return c.category+'已设为本学期不选';
    if(rules.deferred.has(c.id)) return '本学期缓修';
    return English.reason(data,rules.english,c);
  }
  function termGoals(rules,past,finalTerm) {
    const goals=new Map(rules.term);
    if(finalTerm) for(const [cat,floor] of rules.graduation) {
      const earned=cat===English.category&&rules.english?units(rules.english.earned):past.get(cat)||0;
      goals.set(cat,Math.max(goals.get(cat)||0,floor-earned));
    }
    return goals;
  }
  return {reference,units,mask,hours,activityMask,examRange,clashes,validate,parse,restriction,termGoals,writeTerm};
})();
if (typeof module !== 'undefined') module.exports = globalThis.CourseRules;
