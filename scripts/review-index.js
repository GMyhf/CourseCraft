'use strict';
// 仅解析课程标题和教学单位等匹配信息。课程链接不依赖测评正文或统计。
const {parseURL}=require('../src/reviews');
const normalize=s=>String(s||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const title=s=>normalize(s).replace(/[()]/g,'');
function matchCourse({name,dept,cr},records) {
  const hits=records.filter(c=>title(c.name)===title(name)&&normalize(c.unit)===normalize(dept)&&c.credits===cr);
  if(hits.length===1) return hits[0];
}
function visibleText(html) {
  return html.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
    .replace(/<\/?(?:p|div|h\d|section|li|br|article)\b[^>]*>/gi,'\n')
    .replace(/<[^>]+>/g,'').replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g,'&')
    .replace(/\r/g,'').replace(/[ \t]+/g,' ').replace(/\n[ \t]*/g,'\n');
}
function parsePage({url,text}) {
  const siteId=parseURL(url);
  if(!siteId||typeof text!=='string') return;
  const body=visibleText(text), start=body.lastIndexOf('\n### ');
  const t=(start<0?body:body.slice(start)).trim();
  const heading=t.match(/^(?:###\s*)?([^\n]+)\n+(?:####[ \t]*\n+)?([^\n]{2,35}?)\s*(\d+(?:\.\d+)?)\s*学分/m);
  if(!heading) return;
  return {siteId,name:heading[1].trim(),dept:heading[2].trim(),cr:+heading[3]};
}
module.exports={matchCourse,parsePage};
