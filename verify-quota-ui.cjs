/**
 * 积分额度说明页验收（2026-12-14，L2 双视口）
 * 只用 AI 测试账号 9000001。
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-quota-ui');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
function check(n, ok, d='') { results.push({n,ok}); console.log(`  ${ok?'✅':'❌'} ${n}${d?' — '+d:''}`); }
async function run(vp, tag) {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--ignore-certificate-errors'] });
  const page = await (await browser.newContext({ ignoreHTTPSErrors: true, viewport: vp, isMobile: tag==='mobile' })).newPage();
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.goto(BASE+'/login',{waitUntil:'domcontentloaded',timeout:90000}); await page.waitForTimeout(2000);
  await page.locator('input').first().fill('9000001');
  await page.locator('input[type=password]').first().fill('123456');
  await page.getByRole('button',{name:/登录|进入/}).last().click(); await page.waitForTimeout(4500);
  const skip=page.getByText('跳过，24 小时内不再提醒',{exact:false});
  if(await skip.count()){await skip.first().click();await page.waitForTimeout(700);}
  await page.goto(BASE+'/growth',{waitUntil:'domcontentloaded',timeout:90000}); await page.waitForTimeout(3000);
  const body=await page.locator('body').innerText();
  check(`[${tag}] 额度说明卡片存在`,body.includes('我的积分额度说明'));
  check(`[${tag}] 今日基础进度显示`,body.includes('今日基础') && body.includes('/ 50'));
  check(`[${tag}] 每日基础4项齐全`,['每日签到','点赞互动','评论互动','发布动态'].every(x=>body.includes(x)));
  check(`[${tag}] 进阶规则显示`,body.includes('动态被点赞') && body.includes('动态被评论'));
  check(`[${tag}] 每周与成就预告`,body.includes('每周任务') && body.includes('永久成就'));
  check(`[${tag}] 无JS报错`,errors.length===0,errors.slice(0,1).join('')||'0条');
  await page.screenshot({path:path.join(OUT,`${tag}-额度说明页.png`),fullPage:false});
  await browser.close();
}
(async()=>{
  console.log('\n===== 积分额度说明页验收（双视口）=====\n目标：'+BASE+'\n');
  await run({width:1440,height:900},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('验收异常：',e.message);process.exit(1);});
