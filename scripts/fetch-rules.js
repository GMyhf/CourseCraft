'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const sources = [
  {title: '北京大学本科生选课办法（2025 年 6 月修订）', url: 'https://dean.pku.edu.cn/web/rules_info.php?id=17'},
  {title: '2026–2027 学年第一学期本科生选课通知', url: 'https://dean.pku.edu.cn/web/notice_details.php?id=751'}
];

// 两份公开文件交叉核对。网页结构变化或范围不一致时保留旧快照。
function plain(html) {
  return html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, '').replace(/&(?:nbsp|ensp|emsp|#160);|\s+/gi, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).normalize('NFKC');
}
function extract(pages) {
  const [general, term] = pages.map(plain);
  const a = general.match(/主修专业每学期选课量为(\d+)[—–－~至-](\d+)学分/);
  const b = term.match(/每学期主修专业选课一般不低于(\d+)学分[,，]不超过(\d+)学分/);
  const pe = term.match(/体育课为全校公共必修课程[,，]须修满(\d+)学分/);
  if (!a || !b || a[1] !== b[1] || a[2] !== b[2] || +a[1] <= 0 || +a[2] < +a[1] || +a[2] > 60 ||
      !pe || +pe[1] <= 0 || !term.includes('每学期只能选修一门体育课程') ||
      !general.includes('不允许选择上课时间或考试时间冲突的课程') || !general.includes('已及格的课程不得申请重修')) {
    throw Error('未识别完整规则，或两份文件学分范围不一致，请人工核对原文。');
  }
  return {min: +a[1], max: +a[2], maxPE: 1, graduationPE: +pe[1],
    noOverlap: true, noRepeat: true, sources, fetchedAt: new Date().toISOString()};
}
async function crawl() {
  const pages = [];
  for (const {url} of sources) {
    const response = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(9000)});
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html'))
      throw Error('教务网页访问失败，HTTP ' + response.status);
    pages.push(await response.text());
  }
  return extract(pages);
}
async function refresh() {
  const policy = await crawl();
  const target = path.resolve(__dirname, '../data/policy.js');
  const tmp = target + '.' + process.pid + '.tmp';
  await fs.writeFile(tmp, 'globalThis.CoursePolicy = ' + JSON.stringify(policy, null, 2) + ';\n', 'utf8');
  await fs.rename(tmp, target);
  return policy;
}
module.exports = {extract, crawl, refresh};
if (require.main === module) refresh().then(console.log).catch(e => {
  console.error('更新失败，未改动已有规则。', e.message);
  process.exitCode = 1;
});
