/**
 * 弹窗打开时背景零位移验收（L2 双视口 2026-12-15）
 * 覆盖：NModal 锁滚动补偿修复（html margin-right 覆盖 + scrollbar-gutter）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'shots-modal-no-shift');fs.mkdirSync(OUT,{recursive:true});
const results=[];
function ck(n,ok,d=''){results.push({n,ok});console.log(`  ${ok?'✅':'❌'} ${n}${d?' — '+d:''}`)}
const closeEnough=(a,b)=>Math.abs(a-b)<=1;
async function run(vp,tag){
  const b=await chromium.launch({headless:true,args:['--no-sandbox','--ignore-certificate-errors']});
  const p=await (await b.newContext({ignoreHTTPSErrors:true,viewport:vp,isMobile:tag==='mobile'})).newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(BASE+'/login',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(2000);
  await p.locator('input').first().fill('9000001');await p.locator('input[type=password]').first().fill('123456');
  await p.getByRole('button',{name:/登录|进入/}).last().click();await p.waitForTimeout(4500);
  const skip=p.getByText('跳过，24 小时内不再提醒',{exact:false});if(await skip.count()){await skip.first().click();await p.waitForTimeout(600)}
  await p.goto(BASE+'/growth',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(3200);
  const measure=()=>p.evaluate(()=>{
    const main=document.querySelector('main')||document.querySelector('#app');
    const h=document.documentElement;
    return {w:Math.round(main.getBoundingClientRect().width), hx:Math.round(main.getBoundingClientRect().x), mr:getComputedStyle(h).marginRight, gutter:getComputedStyle(h).scrollbarGutter};
  });
  const before=await measure();
  // 打开 成长权益总览弹窗
  await p.getByRole('button',{name:/查看全部/}).first().click();await p.waitForTimeout(1000);
  const modalVisible=await p.getByText('成长权益总览').isVisible().catch(()=>false);
  ck(`[${tag}] 弹窗打开`,modalVisible);
  const opened=await measure();
  ck(`[${tag}] 打开弹窗后背景宽度不变`,closeEnough(before.w,opened.w),`前=${before.w} 后=${opened.w}`);
  ck(`[${tag}] 打开弹窗后背景不偏移(x不变)`,closeEnough(before.hx,opened.hx),`前x=${before.hx} 后x=${opened.hx}`);
  ck(`[${tag}] html margin-right 被压为0`,opened.mr==='0px',`computed=${opened.mr}`);
  ck(`[${tag}] scrollbar-gutter=stable`,opened.gutter==='stable',opened.gutter);
  await p.screenshot({path:path.join(OUT,`${tag}-弹窗打开.png`)});
  await p.keyboard.press('Escape');await p.waitForTimeout(800);
  const closed=await measure();
  ck(`[${tag}] 关闭弹窗后宽度还原一致`,closeEnough(before.w,closed.w),`前=${before.w} 后=${closed.w}`);
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await b.close();
}
(async()=>{
  console.log('\n===== 弹窗背景零位移验收 =====\n');
  await run({width:1440,height:900},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
