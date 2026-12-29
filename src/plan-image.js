'use strict';
// 从已显示的教学班生成可离线查看的 PNG。横向滚动或手机屏幕宽度不影响导出。
function timetableImage(p) {
  const n=showWeekend||hasWeekend(p)?7:5;
  const pad=36,axis=86,col=226,header=116,headRow=48,top=header+headRow;
  const width=pad*2+axis+n*col,edge=width-pad,green='#126553',muted='#536b65';
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  const font=(size,bold)=>ctx.font=(bold?'600 ':'400 ')+size+'px "Microsoft YaHei", "PingFang SC", sans-serif';
  function wrap(value,size,bold=false) {
    font(size,bold);
    const lines=[];
    let line='';
    for(const ch of String(value)) {
      if(line&&ctx.measureText(line+ch).width>col-38) {lines.push(line);line='';}
      line+=ch;
    }
    if(line) lines.push(line);
    return lines;
  }
  const heights=Array(12).fill(68);
  const boxes=[...$('scheduleCard').querySelectorAll('.lesson')].map(el=>{
    const activity=data.activities?.[el.dataset.activity];
    const {course:c,section:s}=activity?{course:{name:activity.name},section:activity}:p.items[el.dataset.item];
    const j=Number(el.dataset.slot),slot=s.slots[j],[day,a,b]=slot;
    const css=getComputedStyle(el),grade=CollegeEnglish.level(c);
    const title=wrap(c.name,17,true);
    const details=[
      [grade&&grade+' 级',activity?'固定事务':s.id+' 班',s.teacher,s.room].filter(Boolean).join(' · '),
      [Timetable.clock(slot),Timetable.weekLabel(s,j)].filter(Boolean).join(' · ')
    ].flatMap(line=>wrap(line,13));
    const needed=title.length*24+details.length*19+32;
    for(let i=a-1;i<b;i++) heights[i]=Math.max(heights[i],Math.ceil(needed/(b-a+1)));
    return {day,a,b,title,details,fg:css.color,bg:css.backgroundColor,accent:css.getPropertyValue('--accent')};
  });
  const y=[top];
  for(const h of heights) y.push(y.at(-1)+h);
  const online=p.items.filter(x=>x.section.mooc);
  const bottom=y.at(-1),height=bottom+76+online.length*27;
  const scale=Math.min(2,8000/height,Math.sqrt(15000000/(width*height)));
  canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
  ctx.scale(scale,scale);ctx.textBaseline='middle';
  function rect(x,y,w,h,color,r=0) {
    ctx.fillStyle=color;
    if(!r) {ctx.fillRect(x,y,w,h);return;}
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
  }
  function print(t,x,y,size,fill,bold=false,align='left',max=width) {
    ctx.fillStyle=fill;ctx.textAlign=align;font(size,bold);ctx.fillText(t,x,y,max);
  }
  rect(0,0,width,height,'#f4f7f5');
  const which=p.gapsPending?'待补选草稿':'方案 '+'ABC'[current];
  const week=displayWeek?'第 '+displayWeek+' 周':'全学期';
  print('我的课表',pad,46,29,'#193631',true);
  print(which+'   /   '+week,pad+147,47,18,p.gapsPending?'#995317':green,true);
  print($('school').textContent,pad,84,15,muted,false,'left',width-510);
  print('CourseCraft',edge,44,22,green,true,'right');
  print('本学期 '+p.credits+' 学分   ·   '+p.items.length+' 门课   ·   早八 '+p.early+' 天   ·   晚课 '+p.late+' 天',
    edge,84,15,muted,false,'right');
  const x=d=>pad+axis+(d-1)*col;
  rect(pad,header,edge-pad,bottom-header,'#fff',12);
  rect(pad,header,edge-pad,headRow,green,10);
  rect(pad,header+headRow-10,edge-pad,10,green);
  print('节次',pad+axis/2,header+24,15,'white',true,'center');
  for(let d=1;d<=n;d++) {
    print(days[d-1],x(d)+col/2,header+24,16,'white',true,'center');
    rect(x(d),top,1,bottom-top,'#e2eae6');
  }
  for(let i=0;i<12;i++) {
    const mid=y[i]+heights[i]/2;
    print(i+1,pad+axis/2,mid-9,16,'#24453e',true,'center');
    print(times[i],pad+axis/2,mid+12,13,muted,false,'center');
    rect(pad,y[i+1]-1,edge-pad,1,'#e2eae6');
    for(const [day,a,b] of busy) if(i+1>=a&&i+1<=b) {
      rect(x(day)+4,y[i]+4,col-8,heights[i]-8,'#f4f4f4',7);
      print('禁排',x(day)+col/2,mid,13,'#7c8580',false,'center');
    }
  }
  for(const box of boxes) {
    const {day,a,b,title,details,fg,bg,accent}=box;
    const left=x(day)+5,start=y[a-1]+5,h=y[b]-y[a-1]-10;
    rect(left,start,col-10,h,bg,9);
    rect(left,start+6,4,h-12,accent,2);
    let pos=start+(h-title.length*24-details.length*19)/2;
    for(const t of title) {print(t,left+14,pos+11,17,fg,true);pos+=24;}
    for(const t of details) {print(t,left+14,pos+11,13,fg);pos+=19;}
  }
  const historical=p.items.some(x=>x.section.source===Timetable.history);
  const note=historical?'含 2025 秋参考班次，时间及选课资格请以当期教务系统为准。':'本地规划课表，时间及选课资格请以教务系统为准。';
  print(p.gapsPending?'待补选 · '+p.gapsPending.join('、'):note,pad,bottom+30,14,
    p.gapsPending?'#994618':muted,false,'left',width-2*pad);
  if(p.gapsPending) print(note,pad,bottom+54,13,muted);
  online.forEach(({course:c,section:s},i)=>{
    const line=['慕课',c.name,c.credits+' 学分',s.id+' 班',s.teacher,s.exam&&'考试 '+s.exam].filter(Boolean).join('   ·   ');
    print(line,pad,bottom+76+i*27,15,green,true,'left',width-2*pad);
  });
  return canvas;
}
$('saveImage').onclick=async()=>{
  const plan=currentPlan();
  if(!plan) return;
  const button=$('saveImage');
  button.disabled=true;
  try {
    const filename='CourseCraft-'+(plan.gapsPending?'待补选草稿':'方案'+'ABC'[current])+'-'+
      (displayWeek?'第'+displayWeek+'周':'全学期')+'.png';
    const canvas=timetableImage(plan);
    const file=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!file) throw Error('图片生成失败，请核对教学班信息。');
    download(filename,file,'image/png');
  } catch(e) {message('saveHint','图片未能保存。'+e.message);}
  finally {button.disabled=!currentPlan();}
};
