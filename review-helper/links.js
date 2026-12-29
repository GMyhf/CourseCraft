'use strict';
(async()=>{
  const entries=Object.entries(await chrome.storage.local.get(null))
    .filter(([k,v])=>/^[A-Za-z0-9]{8}$/.test(k)&&/^[1-9]\d{0,8}$/.test(v));
  const rows=entries.map(([code,id])=>({code,url:'https://courses.pinzhixiaoyuan.com/courses/view/'+id}));
  document.getElementById('count').textContent=rows.length;
  const download=document.getElementById('export'),clear=document.getElementById('clear');
  if(!rows.length) {download.hidden=clear.hidden=true;return;}
  download.href=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:'application/json'}));
  clear.onclick=async()=>{
    if(!confirm('清空助手中记住的课程链接？不会影响已导入选课优化器的链接。')) return;
    await chrome.storage.local.remove(rows.map(row=>row.code));location.reload();
  };
})();
