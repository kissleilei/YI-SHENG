/**
 * 成长中心体验升级验收（L3 双视口 2026-12-15）
 * 6 点：任务中心头部/进度、任务行层级、分类视觉、成长卡片、权益卡、成长足迹
 * 只用 AI 测试账号 9000001。
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'shots-growth-redesign');fs.mkdirSync(OUT,{recursive:true});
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
    const aside=Array.from(document.querySelectorAll('aside')).find(e=>(e.innerText||'').includes('成就 & 等级'))||document.querySelector('aside');
    const body=document.body.innerText;
    const labels=[];tc?.querySelectorAll('span').forEach(e=>{if(e.children.length===0&&/^(每日基础|互动成长|每周挑战|成就里程碑)$/.test((e.textContent||'').trim()))labels.push(e.textContent.trim())});
    return {
      hasGradient: !!tc?.querySelector('.bg-gradient-to-r'),
      tabs: body.includes('全部任务')&&body.includes('每日任务')&&body.includes('进阶任务')&&body.includes('每周挑战')&&body.includes('成就里程碑'),
      todayDone: body.includes('今日已完成任务'),
      pct: /\d+%/.test(body),
      taskProgressLabel: (tc?.innerText||'').includes('任务进度'),
      labels,
      hex: !!aside?.querySelector('.level-hex'),
      asideText: aside?.innerText||'',
      footerFlow: body.includes('近期成长足迹')&&body.includes('积分流水'),
      overall: body
    };
  });
  ck(`[${tag}] ①任务中心蓝色渐变头部`,info.hasGradient);
  ck(`[${tag}] ①五个任务分类tab`,info.tabs);
  ck(`[${tag}] ①今日已完成任务+进度率`,info.todayDone&&info.pct);
  ck(`[${tag}] ②任务行"任务进度"结构`,info.taskProgressLabel);
  ck(`[${tag}] ③任务分类视觉标签(每日基础/互动成长/成就里程碑)`,info.labels.includes('每日基础')&&info.labels.includes('互动成长')&&info.labels.includes('成就里程碑'),JSON.stringify([...new Set(info.labels)]));
  ck(`[${tag}] ④成就&等级卡(六边形徽章)`,info.hex&&info.asideText.includes('成就 & 等级'));
  ck(`[${tag}] ⑤成长权益卡(当前/下一级)`,info.asideText.includes('成长权益')&&info.asideText.includes('当前等级权益已全部解锁')&&info.asideText.includes('下一级可解锁'));
  ck(`[${tag}] ⑥成长足迹+积分流水入口`,info.footerFlow&&info.asideText.includes('近期成长足迹'));
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-成长中心.png`),fullPage:false});
  await b.close();
}
(async()=>{
  console.log('\n===== 成长中心体验升级验收 =====\n目标：'+BASE+'\n');
  await run({width:1440,height:1000},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
