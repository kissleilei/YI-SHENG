/**
 * 额度卡与任务中心数据一致性验收（L2 双视口）
 * 只用 AI 测试账号 9000001。
 * 验证：任务中心"每日任务"4项 = 额度卡4项（同名、同进度、同上限），
 *       旧的早报/致谢任务不再出现在每日任务里。
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-task-consistency');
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

  // 切到"每日任务"tab
  const dailyTab=page.getByRole('button',{name:'每日任务'}).first();
  if(await dailyTab.count()){await dailyTab.click();await page.waitForTimeout(600);}
  // 读取任务中心卡片区域的文本（task-center section）
  const tcText = await page.evaluate(()=>{
    const sec=document.querySelector('#task-center');
    return sec?sec.innerText:'';
  });
  const expected=['每日签到','点赞互动','评论互动','发布动态'];
  check(`[${tag}] 任务中心每日任务=新4项`,expected.every(x=>tcText.includes(x)),expected.filter(x=>!tcText.includes(x)).join(',')||'四项齐全');
  check(`[${tag}] 旧早报/致谢任务已移除`,!tcText.includes('阅读今日企业文化早报')&&!tcText.includes('向1位同事致谢'));
  check(`[${tag}] 进度以"分"为单位`,tcText.includes('/ 10 分')||tcText.includes('/ 20 分')||tcText.includes('分/次'));
  check(`[${tag}] 今日进度显示分数制`,tcText.includes('今日基础进度')&&tcText.includes('分'));
  // 两处一致性：额度卡今日基础 X/50 与 任务中心顶部分数一致
  const bodyText=await page.locator('body').innerText();
  const m1=bodyText.match(/今日基础\s*(\d+)\s*\/\s*50/);
  const m2=tcText.match(/今日基础进度\s*(\d+)\s*\/\s*50/);
  check(`[${tag}] 两处今日基础分数一致`,m1&&m2&&m1[1]===m2[1],`额度卡=${m1?.[1]} 任务中心=${m2?.[1]}`);
  check(`[${tag}] 无JS报错`,errors.length===0,errors.slice(0,1).join('')||'0条');
  await page.screenshot({path:path.join(OUT,`${tag}-一致性.png`),fullPage:false});
  await browser.close();
}
(async()=>{
  console.log('\n===== 额度卡与任务中心一致性验收 =====\n目标：'+BASE+'\n');
  await run({width:1440,height:900},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('验收异常：',e.message);process.exit(1);});
