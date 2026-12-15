/**
 * 成就&等级+成长权益合并为一块 + 圆形箭头切下一等级 验收（L2 双视口 2026-12-15）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'shots-merged-benefits');fs.mkdirSync(OUT,{recursive:true});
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
  await p.goto(BASE+'/growth',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(3200);
  const info=async()=>p.evaluate(()=>{
    const secs=Array.from(document.querySelectorAll('section')).filter(e=>e.querySelector('h3')?.textContent?.includes('成就 & 等级'));
    return {secCount:secs.length, txt:secs[0]?.innerText||'', cardCount:document.querySelectorAll('aside > section').length, hasViewAll:document.body.innerText.includes('查看全部')};
  });
  let i=await info();
  ck(`[${tag}] 成就&等级与成长权益合并为1个板块`,i.secCount===1&&i.txt.includes('成长权益'),`板块数=${i.secCount} aside卡片数=${i.cardCount}`);
  ck(`[${tag}] 已去掉「查看全部」入口`,!i.hasViewAll);
  // 选 Lv.3
  await p.locator('button[title^="Lv.3 "]').first().click();await p.waitForTimeout(500);
  i=await info();
  ck(`[${tag}] 点Lv.3→敏捷骨干`,i.txt.includes('敏捷骨干'));
  // 点圆形箭头（切换到下一等级）
  const arrow=p.locator('button[aria-label="切换到下一等级"]');
  ck(`[${tag}] 圆形箭头按钮存在`,await arrow.count()>0);
  await arrow.click();await p.waitForTimeout(500);
  i=await info();
  const hasLv4=i.txt.includes('卓越先锋');
  ck(`[${tag}] 点箭头→切到下一等级 Lv.4 卓越先锋`,hasLv4);
  const noModal=!((await p.locator('.n-modal').count())>0);
  ck(`[${tag}] 点箭头不弹「查看全部」弹窗`,noModal);
  // 点箭头再切 Lv.5
  await arrow.click();await p.waitForTimeout(500);
  i=await info();
  ck(`[${tag}] 再点箭头→Lv.5 领军人物`,i.txt.includes('领军人物'));
  // 切到 Lv.8 后箭头禁用
  await p.locator('button[title^="Lv.8 "]').first().click();await p.waitForTimeout(400);
  ck(`[${tag}] Lv.8 时箭头禁用`,await arrow.isDisabled());
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-合并板块.png`)});
  await b.close();
}
(async()=>{
  console.log('\n===== 板块合并 + 箭头切下一级 验收 =====\n');
  await run({width:1440,height:1000},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
