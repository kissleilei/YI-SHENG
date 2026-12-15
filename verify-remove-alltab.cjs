/**
 * 去掉「全部任务」tab 验收（L2 双视口 2026-12-15）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'shots-remove-alltab');fs.mkdirSync(OUT,{recursive:true});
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
  const info=await p.evaluate(()=>{
    const tc=document.querySelector('#task-center');
    const tabs=Array.from(tc?.querySelectorAll('button')||[]).map(e=>e.textContent.trim()).filter(t=>['全部任务','每日任务','进阶任务','每周挑战','成就里程碑'].includes(t));
    const activeTab=tc?.querySelector('button.bg-white')?.textContent?.trim()||'';
    const rows=tc?.querySelectorAll('.divide-y > div')?.length||0;
    return {tabs,activeTab,rows,text:tc?.innerText||''};
  });
  ck(`[${tag}] 「全部任务」tab 已移除`,!info.tabs.includes('全部任务'),JSON.stringify(info.tabs));
  ck(`[${tag}] 默认选中「每日任务」`,info.activeTab==='每日任务',info.activeTab);
  ck(`[${tag}] 任务列表有内容`,info.rows>0,`行数=${info.rows}`);
  ck(`[${tag}] 其余4个tab保留`,info.tabs.length===4,JSON.stringify(info.tabs));
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-任务中心.png`)});
  await b.close();
}
(async()=>{
  console.log('\n===== 去全部任务tab验收 =====\n');
  await run({width:1440,height:1000},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
