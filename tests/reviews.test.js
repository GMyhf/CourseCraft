'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../src/catalog');
const R=require('../src/reviews');
const index=require('../data/reviews');
const {parsePage,matchCourse}=require('../scripts/review-index');
const {crawl,update,serialize}=require('../scripts/fetch-reviews');
const psy=C.byId.get('01630047'),soc=C.byId.get('03130210');
const base='https://courses.pinzhixiaoyuan.com/courses/view/';
const url=base+'2463';
const memory=()=>({data:null,getItem(){return this.data;},setItem(key,value){this.data=value;}});
test('内置表只含唯一课程网址编号，不含评价资料',()=>{
  const ids=Object.values(index);
  assert.ok(ids.length>=41);
  assert.equal(new Set(ids).size,ids.length);
  for(const [code,id] of Object.entries(index)) {
    assert.match(id,/^[1-9]\d*$/);
    assert.equal(R.lookup(C.byId.get(code)),id);
    assert.equal(R.link(id),base+id);
  }
});
test('社会心理学按课号区分，心理学院直达 2463，社会学系保留 239',()=>{
  assert.equal(psy.name,soc.name);
  assert.equal(R.link(R.lookup(psy)),url);
  assert.equal(R.link(R.lookup(soc)),base+'239');
  assert.equal(R.lookup(C.byId.get('01630727')),undefined);
});
test('同名异课或资料变动不误连，未知课程回退到搜索',()=>{
  for(const patch of [{id:'new'},{name:'社会心理学（B）'},{credits:4},{unit:soc.unit}])
    assert.equal(R.lookup({...psy,...patch}),undefined);
  assert.equal(R.link(undefined),R.base+'/search');
});
test('仅接受原站 HTTPS 课程链接，清除教师筛选参数',()=>{
  assert.equal(R.parseURL(' '+url+'?teacher=abc '),'2463');
  assert.equal(R.parseURL(url.replace('https://','https://www.')),'2463');
  for(const s of ['javascript:alert(1)',url+'?next=other',url.replace('https:','http:'),
    url.replace('.com/','.com.evil.org/'),base+'0',base+'..']) assert.equal(R.parseURL(s),undefined);
});
test('可补充和恢复链接，不改变默认映射',()=>{
  const store=memory();
  for(const c of [C.byId.get('01034310'),psy]) {
    R.save(c,base+'999999',store);
    assert.equal(R.lookup(c),'999999');
    assert.equal(R.custom(c),true);
    R.save(c,null,store);
    assert.equal(R.lookup(c),index[c.id]);
  }
});
test('拒绝重复绑定和跨站链接，存储失败时保留原值',()=>{
  const store=memory();
  assert.throws(()=>R.save(soc,url,store),/其他课号/);
  assert.throws(()=>R.save(soc,'not a URL',store),/链接/);
  store.setItem=()=>{throw Error('quota');};
  assert.throws(()=>R.save(psy,base+'999999',store),/保留/);
  assert.equal(R.lookup(psy),'2463');
});
test('批量导入拒绝重复、未知课号或覆盖已收录的地址',()=>{
  const input=[{code:psy.id,url},{code:soc.id,url},{code:psy.id,url:base+'123'},
    {code:'00000000',url:base+'333'},{code:soc.id,url:'https://example.org/'}];
  const result=update({},input);
  assert.deepEqual(result.next,{'01630047':'2463'});
  assert.deepEqual(update(index,input).changes,[]);
  assert.doesNotMatch(serialize(result.next),/teachers|reported|terms|total/);
});
const text='### 社会心理学\n心理与认知科学学院3 学分';
test('无测评正文时也能按课名、院系和学分唯一匹配',()=>{
  const page=parsePage({url,text});
  assert.equal(matchCourse(page,C.records),psy);
  assert.equal(matchCourse({...page,cr:4},C.records),undefined);
  assert.equal(matchCourse(page,[psy,psy]),undefined);
  assert.deepEqual(update({},[{url,text}]).next,{'01630047':'2463'});
});
test('空页面、冲突课号和非原站页面不破坏现有链接',()=>{
  assert.deepEqual(update(index,[{url,text:'<script></script>'}]).next,index);
  assert.deepEqual(update({},[{url,code:soc.id,text}]).changes,[]);
  assert.equal(parsePage({url:'https://example.org/courses/view/2463',text}),undefined);
});
test('抓取仅限允许访问的公开课程页，限制变化时停止',async()=>{
  const stub=async u=>u.endsWith('robots.txt')?new Response('User-agent: *\nDisallow:'):
    new Response('<h3>社会心理学</h3><div>心理与认知科学学院3 学分</div>',{headers:{'content-type':'text/html'}});
  assert.deepEqual(update({},[await crawl(url,stub)]).next,{'01630047':'2463'});
  await assert.rejects(crawl(url,async()=>new Response('User-agent: *\nDisallow: /')),/抓取规则/);
  await assert.rejects(crawl('https://example.org/test',stub),/仅支持/);
});

test('目录中每门课程都有入口，八位课号保留前导零和字母，课号未定则复制课名',()=>{
  assert.ok(Object.keys(index).length>=46);
  for(const c of C.records) {
    const d=R.destination(c);
    if(index[c.id]) assert.equal(d.url,base+index[c.id]);
    else if(c.id==='NEW-CHEMBIO-LAB') {
      assert.equal(d.type,'name');assert.equal(d.query,c.name);
    } else {
      assert.equal(d.type,'code');assert.equal(d.query,c.id);
      assert.equal(d.url,R.base+'/search#coursecraft='+c.id);
    }
  }
  assert.equal(R.destination({...psy,id:'12345678'}).type,'name');
});
test('新增课程匹配正确课号，讨论班不借用理论课链接',()=>{
  for(const [code,id] of Object.entries({'04833040':'115','00431156':'253','00431141':'111','00113690':'2242','04830145':'3729'}))
    assert.equal(R.destination(C.byId.get(code)).url,base+id);
  assert.notEqual(R.lookup(C.byId.get('04832363')),'115');
  assert.notEqual(R.lookup(C.byId.get('00431144')),'253');
});
test('批量预览拒绝未知课号、跨站网址、重复绑定及双向歧义',()=>{
  const rows=[['01034310',433301],['01034322',433302],['01034322',433303],['00130201',433304],['00130202',433304],
    ['00000000',433305],['01630047',433306],['04831410',2463]].map(([code,n])=>({code,url:base+n}));
  rows.push({code:'01034310',url:'https://example.org/courses/view/111'});
  const {items,skipped}=R.preview(rows);
  assert.deepEqual(items,[rows[0]]);assert.equal(skipped,8);
  assert.throws(()=>R.preview({}),/数组/);
});
test('批量写入重新检查存储状态，重复导入不覆盖自定义链接',()=>{
  const storage=memory(),rows=[{code:'01034310',url:base+'433301'}],c=C.byId.get('01034310');
  assert.equal(R.merge(rows,storage),1);assert.equal(R.merge(rows,storage),0);
  assert.equal(R.merge([{code:c.id,url:base+'433302'}],storage),0);
  assert.equal(R.destination(c).url,rows[0].url);
  assert.ok(R.exportLinks().some(x=>x.code===c.id&&x.url===rows[0].url));
  R.save(c,null,storage);
  storage.setItem=()=>{throw Error('quota');};
  assert.throws(()=>R.merge(rows,storage),/保留/);
  assert.equal(R.lookup(c),undefined);
});
test('可选定位助手只在原站高级搜索页运行',()=>{
  const manifest=require('../review-helper/manifest.json');
  assert.deepEqual(manifest.permissions,['storage']);
  assert.deepEqual(manifest.content_scripts[0].matches,[R.base+'/search*']);
  assert.equal(manifest.host_permissions,undefined);
});
