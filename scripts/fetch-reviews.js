'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const C=require('../src/catalog');
const R=require('../src/reviews');
const index=require('../data/reviews');
const {matchCourse,parsePage}=require('./review-index');

async function read(url,format,request) {
  const resp=await request(url,{redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{'User-Agent':'CourseCraft/0.9.0 (public course metadata)'}});
  if(!resp.ok||!resp.headers.get('content-type')?.toLowerCase().includes(format)) throw Error('响应类型或状态异常，HTTP '+resp.status);
  return resp.text();
}
// 仅允许公开课程页面。站点若增加了爬取限制，暂停并重新核对。
async function crawl(url,request=fetch) {
  if(!R.parseURL(url)||!url.startsWith(R.base+'/')) throw Error('仅支持原站公开课程详情链接。');
  const robots=await read(R.base+'/robots.txt','text/plain',request);
  const rules=robots.split(/\r?\n/).map(x=>x.split('#')[0].trim()).filter(Boolean);
  if(!rules.some(x=>/^user-agent:\s*\*$/i.test(x))||rules.some(x=>!/^user-agent:\s*\*$|^disallow:\s*$/i.test(x)))
    throw Error('站点抓取规则有变化，请先核对 robots.txt。');
  return {url,text:await read(url,'text/html',request)};
}
function update(entries,pages) {
  const next={...entries},changes=[];
  for(const source of pages) {
    if(!source||!R.parseURL(source.url)) continue;
    const page=parsePage(source);
    const c=page?matchCourse(page,C.records):C.byId.get(source.code);
    const siteId=R.parseURL(source.url);
    if(!c||source.code&&source.code!==c.id||Object.hasOwn(next,c.id)||Object.values(next).includes(siteId)) continue;
    next[c.id]=siteId;
    changes.push(c.id);
  }
  return {next,changes};
}
function serialize(data) {
  return "'use strict';\n// 北京大学课号 → 非官方课程测评的详情页编号。只保存链接映射。\nglobalThis.ReviewIndex={\n"+
    Object.keys(data).sort().map(k=>JSON.stringify(k)+':'+JSON.stringify(data[k])).join(',\n')+
    "\n};\nif(typeof module!=='undefined') module.exports=globalThis.ReviewIndex;\n";
}
async function main(argv) {
  const [mode,arg,option,...rest]=argv;
  if(!argv.length||mode==='--help') {
    console.log('当前收录 '+Object.keys(index).length+' 门课程。使用 --course 本地课号 查看网址，使用 --url 原站详情链接 或 --input 映射文件.json 预览新增链接。确认写入时追加 --write。');return;
  }
  if(!arg||!['--course','--url','--input'].includes(mode)||option&&option!=='--write'||rest.length)
    throw Error('参数不正确，运行 node scripts/fetch-reviews.js --help 查看用法。');
  let pages;
  if(mode==='--input') {
    if((await fs.stat(arg)).size>12e6) throw Error('索引文件过大。');
    pages=JSON.parse(await fs.readFile(arg,'utf8'));
    if(!Array.isArray(pages)) throw Error('需要公开索引数组。');
  } else if(mode==='--course') {
    if(!Object.hasOwn(index,arg)) throw Error('未匹配该课号，可用 --url 指定原站详情页。');
    console.log(R.link(index[arg]));return;
  } else {
    pages=[await crawl(arg)];
  }
  const {next,changes}=update(index,pages);
  if(!changes.length) {
    console.log('没有可新增的链接。课程可能已绑定、无法唯一匹配，或仅返回 JavaScript 外壳。原有链接保持不变。');return;
  }
  console.table(changes.map(id=>({课号:id,课程:C.byId.get(id).name,原站:R.link(next[id])})));
  if(!option) {console.log('仅预览，未写入。');return;}
  const dest=path.resolve(__dirname,'../data/reviews.js'),tmp=dest+'.'+process.pid+'.tmp';
  await fs.writeFile(tmp,serialize(next),{encoding:'utf8',flag:'wx'});
  await fs.rename(tmp,dest);
  console.log('已更新 '+changes.length+' 门课程的测评链接。');
}
module.exports={crawl,update,serialize};
if(require.main===module) main(process.argv.slice(2)).catch(e=>{console.error('更新中止，原索引不变。'+e.message);process.exitCode=1;});
