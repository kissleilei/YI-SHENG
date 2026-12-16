/**
 * 企业故事独立栏目验收（L2 双视口 2026-12-16）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'shots-story-category');fs.mkdirSync(OUT,{recursive:true});
const results=[];
function ck(n,ok,d=''){results.push({n,ok});console.log(`  ${ok?'✅':'❌'} ${n}${d?' — '+d:''}`)}
async function run(vp,tag){
  const b=await chromium.launch({headless:true,args:['--no-sandbox','--ignore-certificate-errors']});
  const p=await (await b.newContext({ignoreHTTPSErrors:true,viewport:vp,isMobile:tag==='mobile'})).newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(BASE+'/login',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(2000);
  await p.locator('input').first().fill('9000001');await p.locator('input[type=password]').first().fill('123456');
  await p.getByRole('button',{name:/登录|进入/}).last().click();await p.waitForTimeout(4500);
  const skip=p.getByText('跳过，24 小时内不再提醒',{exact:false});if(await skip.count()){await skip.first().click();await p.waitForTimeout(600)}
  await p.goto(BASE+'/culture',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(3200);
  const navCount=await p.locator('div.bg-white.p-1\\.5 > button').count();
  ck(`[${tag}] 导航含7个栏目`,navCount===7,`实际=${navCount}`);
  const storyTab=p.locator('div.bg-white.p-1\\.5 > button').filter({hasText:'企业故事'});
  ck(`[${tag}] 导航有「企业故事」栏目`,await storyTab.count()>0);
  const active=await p.evaluate(()=>Array.from(document.querySelectorAll('div.bg-white.p-1\\.5 > button')).find(b=>b.className.includes('bg-blue-600'))?.textContent?.trim());
  ck(`[${tag}] 默认选中「企业故事」`,active==='企业故事',active||'无');
  ck(`[${tag}] 默认显示轮播(2张卡片)`,await p.locator('button[aria-label="下一批故事"]').count()>0);
  // 点企业价值观 → 轮播消失,价值观卡显示
  await p.locator('div.bg-white.p-1\\.5 > button').filter({hasText:'企业价值观'}).click();await p.waitForTimeout(600);
  const afterValue=await p.evaluate(()=>({hasCarousel:!!document.querySelector('button[aria-label="下一批故事"]'),hasValue:document.body.innerText.includes('极致创新')||document.body.innerText.includes('行为指引')}));
  ck(`[${tag}] 切到企业价值观→轮播隐藏`,!afterValue.hasCarousel);
  ck(`[${tag}] 价值观内容显示`,afterValue.hasValue);
  // 点回企业故事 → 轮播回来
  await storyTab.click();await p.waitForTimeout(600);
  ck(`[${tag}] 点回企业故事→轮播显示`,await p.locator('button[aria-label="下一批故事"]').count()>0);
  // 轮播仍可用
  await p.locator('button[aria-label="下一批故事"]').click();await p.waitForTimeout(500);
  const pageTxt=await p.evaluate(()=>document.body.innerText.match(/\d+ \/ \d+/)?.[0]||'');
  ck(`[${tag}] 轮播翻页正常`,pageTxt==='2 / 6',pageTxt);
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  if(tag==='desktop') await p.screenshot({path:path.join(OUT,'desktop-独立栏目.png')});
  await b.close();
}
(async()=>{
  console.log('\n===== 企业故事独立栏目验收 =====\n');
  await run({width:1440,height:1000},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
