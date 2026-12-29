'use strict';
// 课号与测评站编号是两套独立的标识，不按课名猜测链接。
globalThis.CourseReviews=(()=>{
  const C=globalThis.Catalog||require('./catalog');
  const index=globalThis.ReviewIndex||require('../data/reviews');
  const base='https://courses.pinzhixiaoyuan.com';
  const key='CourseCraft.reviewLinks.v1';
  const nameKey=s=>C.norm(s).replace(/[()]/g,'');
  const valid=id=>typeof id==='string'&&/^[1-9]\d{0,8}$/.test(id);
  const site=/^https:\/\/(?:www\.)?courses\.pinzhixiaoyuan\.com\/courses\/view\/([1-9]\d{0,8})\/?(?:\?teacher=[a-zA-Z0-9]{1,80})?$/;
  function parseURL(value) {return typeof value==='string'?site.exec(value.trim())?.[1]:undefined;}
  function link(id) {return valid(id)?base+'/courses/view/'+id:base+'/search';}
  function matches(c) {
    const original=C.byId.get(c.id);
    return !!original&&nameKey(original.name)===nameKey(c.name)&&original.credits===c.credits&&
      (!c.unit||C.norm(c.unit)===C.norm(original.unit));
  }
  // 片段只给可选的浏览器助手读取，并非原站查询参数。非目录数据不写入链接。
  function destination(c) {
    const id=lookup(c);
    if(id) return {url:link(id),type:'direct'};
    if(matches(c)&&/^[a-z0-9]{8}$/i.test(c.id)) return {url:link()+'#coursecraft='+c.id,type:'code',query:c.id};
    return {url:link(),type:'name',query:c.name};
  }
  function read(storage) {
    const entries=JSON.parse(storage.getItem(key)||'{}');
    if(!entries||Array.isArray(entries)||typeof entries!=='object') throw Error('链接记录损坏');
    return Object.fromEntries(Object.entries(entries).filter(([id,value])=>C.byId.has(id)&&valid(value)));
  }
  let personal={};
  try {if(typeof window!=='undefined') personal=read(window.localStorage);} catch { /* 内置链接仍可用 */ }
  function lookup(c) {
    const id=personal[c.id]||index[c.id];
    return valid(id)&&matches(c)?id:undefined;
  }
  function save(c,value,storage) {
    if(!matches(c)) throw Error('课程资料不匹配，请先核对课号。');
    const id=parseURL(value);
    if(value!==null&&!id) throw Error('请粘贴原站课程详情页的 HTTPS 链接。');
    if(id&&Object.keys(index).some(k=>index[k]===id&&k!==c.id)) throw Error('该链接已对应其他课号，请核对课程和院系。');
    let next;
    try {storage??=window.localStorage;next=read(storage);}
    catch {throw Error('浏览器无法读取已保存的链接。');}
    if(id&&Object.keys(next).some(k=>next[k]===id&&k!==c.id)) throw Error('该链接已用于其他课号。');
    if(id&&id!==index[c.id]) next[c.id]=id;
    else delete next[c.id];
    try {storage.setItem(key,JSON.stringify(next));}
    catch {throw Error('浏览器无法保存链接，原有设置已保留。');}
    personal=next;
  }
  // 同一个课号对应多个地址或同一地址对应多门课时，整组跳过。
  function preview(rows,existing=personal) {
    const byCode=new Map(),byId=new Map();
    const add=(map,key,value)=>{
      if(!map.has(key)) map.set(key,new Set());
      map.get(key).add(value);
    };
    const reserved=new Set([...Object.values(index),...Object.values(existing)]);
    if(!Array.isArray(rows)) throw Error('文件需要包含课号和网址组成的数组。');
    for(const row of rows) {
      const code=row?.code,id=parseURL(row?.url);
      if(!id||!C.byId.has(code)) continue;
      add(byCode,code,id);add(byId,id,code);
    }
    const items=[];
    for(const [code,ids] of byCode) {
      const id=ids.values().next().value;
      if(ids.size!==1||byId.get(id).size!==1||index[code]||existing[code]||reserved.has(id)) continue;
      items.push({code,url:link(id)});
    }
    return {items,skipped:rows.length-items.length};
  }
  function merge(rows,storage) {
    let saved;
    try {storage??=window.localStorage;saved=read(storage);}
    catch {throw Error('读取浏览器存储失败，原有链接保持不变。');}
    const {items}=preview(rows,saved);
    if(!items.length) return 0;
    for(const item of items) saved[item.code]=parseURL(item.url);
    try {storage.setItem(key,JSON.stringify(saved));} catch {throw Error('未能保存链接，原有设置已保留。');}
    personal=saved;
    return items.length;
  }
  const exportLinks=()=>C.records.filter(c=>lookup(c)).map(c=>({code:c.id,url:link(lookup(c))}));
  const custom=c=>matches(c)&&Object.hasOwn(personal,c.id);
  return {base,site,parseURL,link,lookup,matches,save,custom,destination,preview,merge,exportLinks};
})();
if(typeof module!=='undefined') module.exports=globalThis.CourseReviews;
