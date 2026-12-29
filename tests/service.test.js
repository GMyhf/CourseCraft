'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const respond=require('../server');
const host='127.0.0.1:8765';
async function request(url,method='GET',headers={host}) {
  const result={};
  await respond({url,method,headers},{
    writeHead(code,types) { result.status=code;result.mime=types['Content-Type']; },
    end(data) { result.text=data.toString(); }
  });
  return result;
}
test('本地服务能返回主页面和页面引用的全部脚本、样式',async()=>{
  const home=await request('/');
  assert.equal(home.status,200);
  const assets=[...home.text.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)];
  assert.ok(assets.length>=10);
  assert.ok(assets.some(m=>m[1]==='data/catalog.js'));
  for(const [,name] of assets) assert.equal((await request('/'+name)).status,200);
});
test('服务仅开放页面所需资源和同源更新操作',async()=>{
  assert.equal((await request('/README.md')).status,404);
  assert.equal((await request('/refresh','POST')).status,404);
  assert.equal((await request('/','GET',{host:'other'})).status,403);
});
