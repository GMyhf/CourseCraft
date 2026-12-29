'use strict';
// 只处理从 CourseCraft 点选的单门课。使用公开搜索表单，不调用后台接口。
(()=>{
  const source='https://courses.pinzhixiaoyuan.com';
  const code=/^#coursecraft=([A-Za-z0-9]{8})$/.exec(location.hash)?.[1];
  if(!code||location.origin!==source||location.pathname!=='/search') return;
  const field=()=>document.querySelector('input[placeholder="00432140"],input[name="course_internal_id"]');
  const visible=el=>el&&el.getClientRects().length>0;
  const valid=id=>typeof id==='string'&&/^[1-9]\d{0,8}$/.test(id);
  const route=id=>source+'/courses/view/'+id;
  const active=()=>location.pathname==='/search'&&location.hash==='#coursecraft='+code;
  function result() {
    // 仅采信原站明确标记的精确匹配，或同一行可见的完整课号。不以结果排序判定。
    const hits=new Set();
    const candidates=[...document.querySelectorAll('a[href*="/courses/view/"]')].filter(visible);
    for(const a of candidates) {
      const href=new URL(a.href);
      const id=href.pathname.match(/^\/courses\/view\/([1-9]\d{0,8})\/?$/)?.[1];
      if(href.origin!==source||!id) continue;
      for(let box=a;box&&box!==document.body;box=box.parentElement) {
        if(candidates.filter(x=>box.contains(x)).length!==1) break;
        const text=box.innerText||'';
        if(text.length>650) break;
        const numbers=text.match(/(?<![A-Za-z0-9])(?=[A-Za-z0-9]{0,7}\d)[A-Za-z0-9]{8}(?![A-Za-z0-9])/g)||[];
        if(numbers.length&&numbers.some(x=>x!==code)) break;
        if(numbers.includes(code)||text.includes('已按课程编号定位到精确课程')) {hits.add(id);break;}
      }
    }
    return hits.size===1?[...hits][0]:null;
  }
  function open(id) {if(active()&&valid(id)) location.replace(route(id));}
  async function run() {
    let old;
    try {old=(await chrome.storage.local.get(code))[code];} catch {}
    if(valid(old)) return open(old);
    let submitted=false,stopped=false,wait;
    function stop() {
      stopped=true;watcher.disconnect();clearTimeout(deadline);clearTimeout(wait);
      document.removeEventListener('input',cancel,true);
    }
    const cancel=e=>{if(e.isTrusted) stop();};
    function check() {
      if(stopped||!active()) return stop();
      const input=field();
      if(!input||!visible(input)) return;
      if(!submitted) {
        const form=input.closest('form')||document;
        const button=[...form.querySelectorAll('button')].find(b=>visible(b)&&b.textContent.trim()==='搜索');
        if(!button) return;
        if(input.value&&input.value!==code) return stop();
        if(!input.value) {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,code);
          input.dispatchEvent(new Event('input',{bubbles:true}));
          wait=setTimeout(check,100);
          return;
        }
        if(button.disabled) return;
        submitted=true;button.click();return;
      }
      if(input.value!==code) return stop();
      const id=result();
      if(!id) return;
      clearTimeout(wait);
      wait=setTimeout(async()=>{
        if(stopped||!active()||field()?.value!==code||result()!==id) return;
        stop();
        try {await chrome.storage.local.set({[code]:id});} catch {}
        open(id);
      },250);
    }
    const watcher=new MutationObserver(check),deadline=setTimeout(stop,20000);
    document.addEventListener('input',cancel,true);
    watcher.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['disabled']});
    check();
  }
  run();
})();
