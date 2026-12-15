/**
 * 进阶任务 Tab 验收（L2 双视口，2026-12-15）
 * 只用 AI 测试账号 9000001。
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-advanced-tab');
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
  await page.goto(BASE+'/growth',{waitUntil:'domcontentloaded',timeout:90000}); await page.waitForTimeout(2800);

  const advTab=page.getByRole('button',{name:'进阶任务'}).first();
  check(`[${tag}] 任务中心有「进阶任务」tab`,await advTab.count()>0);
  if(await advTab.count()){await advTab.click();await page.waitForTimeout(600);}
  const tcText=await page.evaluate(()=>{const s=document.querySelector('#task-center');return s?s.innerText:'';});
  check(`[${tag}] 显示被赞与被评两项`,tcText.includes('动态被点赞')&&tcText.includes('动态被评论'));
  check(`[${tag}] 标注被动获得+上限`,tcText.includes('被动获得')&&tcText.includes('上限'));
  check(`[${tag}] 进阶项显示自动累计`,tcText.includes('自动累计'));
  check(`[${tag}] 进阶项无「去完成」按钮`,!tcText.includes('去完成'));
  check(`[${tag}] 无JS报错`,errors.length===0,errors.slice(0,1).join('')||'0条');
  await page.screenshot({path:path.join(OUT,`${tag}-进阶任务tab.png`),fullPage:false});
  await browser.close();
}
(async()=>{
  console.log('\n===== 进阶任务 Tab 验收 =====\n目标：'+BASE+'\n');
  await run({width:1440,height:900},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('验收异常：',e.message);process.exit(1);});
