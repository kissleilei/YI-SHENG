/**
 * 积分商城版面优化验收（L2 双视口 2026-12-16，web-site-beautifier Mode A）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'shots-mall-beautify');fs.mkdirSync(OUT,{recursive:true});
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
  await p.goto(BASE+'/mall',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(3000);
  const r=await p.evaluate(()=>{
    const banner=document.querySelector('section');
    const dark=banner?banner.querySelector('.bg-slate-900'):null;
    const grid=document.getElementById('mall-balance-grid');
    // 心愿进度条
    const progWrap=Array.from(document.querySelectorAll('div')).find(e=>e.className.includes&&String(e.className).includes('gap-3')&&e.querySelector('.h-2.rounded-full'));
    const bar=progWrap?progWrap.querySelector('.h-2.rounded-full'):null;
    const barW=bar?Math.round(bar.parentElement.getBoundingClientRect().width):0;
    // tabs 选中
    const activeTab=Array.from(document.querySelectorAll('button')).find(e=>String(e.className).includes('bg-blue-600')&&e.textContent.includes('内部福利货架'));
    const activeDark=Array.from(document.querySelectorAll('button')).find(e=>String(e.className).includes('bg-slate-900'));
    return {hasDarkCard:!!dark, hasGrid:!!grid, barW, hasBlueTab:!!activeTab, hasDarkTab:!!activeDark};
  });
  ck(`[${tag}] 积分卡已浅色化(无深色块)`,!r.hasDarkCard);
  ck(`[${tag}] 网格纹理已移除`,!r.hasGrid);
  ck(`[${tag}] 心愿进度条占满(rail>200px)`,r.barW>200,`rail宽=${r.barW}px`);
  ck(`[${tag}] tab选中为蓝色`,r.hasBlueTab&&!r.hasDarkTab);
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-商城.png`)});
  await b.close();
}
(async()=>{
  console.log('\n===== 积分商城版面优化验收 =====\n');
  await run({width:1440,height:900},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
