'use strict';
// 使用原生超链接，点击时不重绘课表、不改变勾选，也不在本页加载第三方内容。
globalThis.ReviewUI=(()=>{
  const R=CourseReviews;
  function anchor(c,compact=false) {
    const {type,url,query}=R.destination(c);
    const label=type==='direct'?'查看课程测评':type==='code'?'复制课号查测评':'复制课名查测评';
    const hint=query?'打开原站高级搜索，粘贴到“'+(type==='code'?'课程编号':'课程名称')+'”中。装有定位助手时可按课号自动查询。':'在新标签页打开非官方课程测评@北京大学';
    return '<a class="reviewLink'+(compact?' compact':'')+'" data-review="'+esc(c.id)+'" href="'+esc(url)+
      '"'+(query?' data-review-query="'+esc(query)+'"':'')+' target="_blank" rel="noopener noreferrer" title="'+hint+
      '" aria-label="'+esc(c.name)+' · '+label+'（新标签页）">'+label+' ↗</a>';
  }
  document.addEventListener('click',async event=>{
    const a=event.target.closest('a[data-review-query]');
    if(!a||event.defaultPrevented) return;
    const query=a.dataset.reviewQuery;
    let copied=false;
    try {await navigator.clipboard.writeText(query);copied=true;} catch {}
    const editor=document.getElementById('reviewEditor');
    if(editor?.closest('dialog[open]')?.contains(a)) {
      editor.open=true;
      $('reviewURLStatus').textContent=(copied?'已复制 ':'请手动复制 ')+query+'。找到对应课程后，在这里粘贴网址。';
    }
    const before=a.textContent;
    a.textContent=(copied?'已复制 ':'请复制 ')+query;
    setTimeout(()=>{a.textContent=before;},4000);
  });
  function editor(c) {
    if(!R.matches(c)) return '';
    const id=R.lookup(c);
    return '<details class="reviewEditor" id="reviewEditor"><summary>'+(id?'修改测评链接':'补充测评直达链接')+'</summary>'+
      '<p>请核对 '+esc(c.id)+' · '+esc(Catalog.byId.get(c.id).unit)+'，粘贴原站课程详情页网址。仅保存在本浏览器。</p>'+
      '<input type="url" aria-label="测评详情页网址" id="reviewURL" value="'+(id?R.link(id):'')+'" placeholder="https://courses.pinzhixiaoyuan.com/courses/view/…">'+
      '<div><button class="link" type="button" id="saveReviewURL">保存链接</button>'+
      '<button class="link" type="button" id="resetReviewURL" '+(R.custom(c)?'':'hidden')+'>恢复默认</button>'+
      '<span role="status" id="reviewURLStatus"></span></div></details>';
  }
  function bind(c) {
    if(!$('reviewEditor')) return;
    function apply(value) {
      try {R.save(c,value);}
      catch(e) {$('reviewURLStatus').textContent=e.message;return;}
      const id=R.lookup(c);
      $('reviewURL').value=id?R.link(id):'';
      $('resetReviewURL').hidden=!R.custom(c);
      $('reviewEditor').querySelector('summary').textContent=id?'修改测评链接':'补充测评直达链接';
      $('reviewURLStatus').textContent=value===null?'已恢复默认':'已保存';
      const a=$('dialogContent').querySelector('[data-review]');
      if(a) a.outerHTML=anchor(c);
      renderCatalog();
      catalogUI.refresh();
    }
    $('saveReviewURL').onclick=()=>apply($('reviewURL').value);
    $('resetReviewURL').onclick=()=>apply(null);
    $('reviewURL').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('saveReviewURL').click();}};
  }
  function rowsFromHTML(html) {
    // template 内的内容不挂到页面上，不执行导入的脚本或读取学生评价。
    const tpl=document.createElement('template');
    tpl.innerHTML=html;
    const rows=[];
    for(const a of tpl.content.querySelectorAll('a[href*="/courses/view/"]')) {
      const raw=a.getAttribute('href');
      const url=raw.startsWith('/courses/view/')?R.base+raw:raw;
      if(!R.parseURL(url)) continue;
      const box=a.closest('tr,li,.list-group-item,article')||a;
      if(box!==a&&box.querySelectorAll('a[href*="/courses/view/"]').length!==1) continue;
      const hits=(box.textContent||'').match(/(?<![a-zA-Z0-9])[a-zA-Z0-9]{8}(?![a-zA-Z0-9])/g)||[];
      const codes=new Set(hits.filter(k=>Catalog.byId.has(k)));
      if(codes.size===1) rows.push({code:[...codes][0],url});
    }
    return rows;
  }
  function readLinks(text) {
    const t=text.trim();
    if(t.startsWith('[')) return JSON.parse(t);
    if(t.startsWith('<')) return rowsFromHTML(t);
    return t.split(/\r?\n/).filter(Boolean).map(line=>{
      const [code,url]=line.trim().split(/\s*[,，|\t ]\s*/);
      return {code,url};
    });
  }
  function manage() {
    const known=R.exportLinks();
    const count=known.length;
    const body='<div id="reviewManage"><p>已保存 <b>'+count+'</b> / '+Catalog.records.length+' 门课程的直达链接。其他课程可在原站按课号或课名查找。</p>'+
      '<p>点“复制课号查测评”，在原站“课程编号”栏粘贴并搜索。核对院系和教师后，复制课程页的网址，回到这门课的“补充测评直达链接”中保存。</p>'+
      '<details><summary>可选 · 自动按课号查询</summary><p>在 Edge 或 Chrome 的扩展管理页加载项目内的 review-helper 文件夹。点击未绑定的课程搜索链接时，助手会在高级搜索页填写课号、提交一次，匹配唯一时打开课程页。结果不确定时请在原站核对。助手导出的 JSON 可在下方导入。</p></details>'+
      '<label for="reviewBatch">批量补充链接</label><p>每行填写课号和网址，中间用空格分隔。也可导入链接 JSON 或带课号和详情链接的课程列表 HTML。</p>'+
      '<input type="file" id="reviewFile" accept=".html,.htm,.json,.txt,.csv,.tsv">'+
      '<textarea id="reviewBatch" placeholder="01630047 https://courses.pinzhixiaoyuan.com/courses/view/2463"></textarea>'+
      '<div id="reviewCheck" role="status"></div><div id="reviewRows"></div></div>';
    let items=[];
    dialog('测评链接',body,[['关闭',closeDialog],['导出链接',()=>download('CourseCraft-links.json',JSON.stringify(known,null,2),'application/json')],
      ['保存新增链接',()=>{
        const n=R.merge(items);
        closeDialog();renderCatalog();catalogUI.refresh();
        if($('discovery').hidden) catalogUI.switchPane(false);
        message('catalogAlert','已新增 '+n+' 门课程的直达链接。');
      },'primary']]);
    const apply=$('dialogActions').querySelector('.primary'),area=$('reviewBatch'),rows=$('reviewRows');
    function preview() {
      items=[];apply.disabled=true;rows.replaceChildren();message('dialogError');
      $('reviewCheck').textContent='';
      if(!area.value.trim()) return;
      try {
        const parsed=R.preview(readLinks(area.value));
        items=parsed.items;
        $('reviewCheck').textContent='可新增 '+items.length+' 门 · 跳过 '+parsed.skipped+' 条。已收录、无效或冲突的链接不会覆盖现有数据。';
        rows.innerHTML=items.map(x=>'<div>'+esc(x.code)+'　'+esc(Catalog.byId.get(x.code).name)+
          '　<a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">核对 ↗</a></div>').join('');
        apply.disabled=!items.length;
      } catch {message('dialogError','未能解析链接，请检查文件或输入格式。');}
    }
    area.oninput=preview;
    $('reviewFile').onchange=async e=>{
      const file=e.target.files[0];if(!file) return;
      area.value='';preview();
      if(file.size>12000000) return message('dialogError','文件超出 12 MB，请拆分后导入。');
      try {
        const raw=await file.text();
        if(/\.html?$/i.test(file.name)) {
          const pairs=rowsFromHTML(raw);
          if(!pairs.length) return message('dialogError','网页中没有可配对的课号和详情页链接。');
          area.value=JSON.stringify(pairs,null,2);
        } else area.value=raw;
        preview();
      } catch {message('dialogError','无法读取文件，请检查格式。');}
    };
    preview();
  }
  return {anchor,editor,bind,manage};
})();
