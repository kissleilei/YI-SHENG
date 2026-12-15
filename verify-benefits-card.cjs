/**
 * 成长权益卡参照样式验收（L2 双视口 2026-12-15）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'shots-benefits-card');fs.mkdirSync(OUT,{recursive:true});
const results=[];
function ck(n,ok,d=''){results.push({n,ok});console.log(`  ${ok?'✅':'❌'} ${n}${d?' — '+d:''}`)}
async function login(p){
  await p.goto(BASE+'/login',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(2000);
  await p.locator('input').first().fill('9000001');await p.locator('input[type=password]').first().fill('123456');
  await p.getByRole('button',{name:/登录|进入/}).last().click();await p.waitForTimeout(4500);
  const skip=p.getByText('跳过，24 小时内不再提醒',{exact:false});if(await skip.count()){await skip.first().click();await p.waitForTimeout(600)}
}
async function run(vp,tag){
  const b=await chromium.launch({headless:true,args:['--no-sandbox','--ignore-certificate-errors']});
  const p=await (await b.newContext({ignoreHTTPSErrors:true,viewport:vp,isMobile:tag==='mobile'})).newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await login(p);await p.goto(BASE+'/growth',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(3200);
  // 找成长权益卡片 section
  const sec=p.locator('section:has(h3:text-is("成长权益"))').first();
  ck(`[${tag}] 成长权益卡存在`,await sec.count()>0);
  const info=await sec.evaluate(el=>{
    const svg=el.querySelector('svg rect, svg path');
    const txt=el.innerText;
    return {
      hasGiftSvg: !!svg,
      hasViewAll: txt.includes('查看全部'),
      hasRoundChecks: el.querySelectorAll('.rounded-full.bg-blue-600').length,
      hasCircleArrow: !!el.querySelector('button[aria-label="查看全部成长权益"]'),
      hasBlueGradient: !!el.querySelector('.bg-gradient-to-br'),
      hasNextHint: txt.includes('下一级可解锁')
    };
  });
  ck(`[${tag}] 礼盒插画SVG`,info.hasGiftSvg);
  ck(`[${tag}] 查看全部入口`,info.hasViewAll);
  ck(`[${tag}] 蓝色圆形勾`,info.hasRoundChecks>=1,`数量=${info.hasRoundChecks}`);
  ck(`[${tag}] 圆形箭头按钮`,info.hasCircleArrow);
  ck(`[${tag}] 浅蓝渐变卡底`,info.hasBlueGradient);
  ck(`[${tag}] 下一级解锁提示`,info.hasNextHint);
  // 点查看全部 → 弹窗
  await sec.getByText('查看全部',{exact:false}).first().click();await p.waitForTimeout(900);
  const modalTxt=await p.evaluate(()=>document.body.innerText);
  ck(`[${tag}] 查看全部弹窗打开(8级权益)`,modalTxt.includes('成长权益总览')&&modalTxt.includes('Lv.8 · 终身荣誉家'),modalTxt.match(/成长权益总览/)?.[0]||'');
  await p.screenshot({path:path.join(OUT,`${tag}-权益弹窗.png`)});
  await p.keyboard.press('Escape');await p.waitForTimeout(500);
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-权益卡.png`)});
  await b.close();
}
(async()=>{
  console.log('\n===== 成长权益卡验收 =====\n');
  await run({width:1440,height:1000},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
