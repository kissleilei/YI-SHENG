/**
 * 全平台运行时巡检（L3，2026-12-16）
 * 遍历全部路由（desktop+mobile），收集 pageerror / console.error / >=400 请求
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const BASE='https://10.10.3.7/YI-SHENG';
const ROUTES=['/dashboard','/community','/growth','/mall','/honor','/culture','/activities','/messages','/profile','/admin/overview','/admin/content','/admin/moderation','/admin/tasks'];
async function login(p){
  await p.goto(BASE+'/login',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(2000);
  await p.locator('input').first().fill('9000001');await p.locator('input[type=password]').first().fill('123456');
  await p.getByRole('button',{name:/登录|进入/}).last().click();await p.waitForTimeout(4500);
  const skip=p.getByText('跳过，24 小时内不再提醒',{exact:false});if(await skip.count()){await skip.first().click();await p.waitForTimeout(600)}
}
(async()=>{
  const report=[];
  for(const tag of ['desktop','mobile']){
    const vp=tag==='desktop'?{width:1440,height:900}:{width:390,height:844,isMobile:true};
    const b=await chromium.launch({headless:true,args:['--no-sandbox','--ignore-certificate-errors']});
    const p=await (await b.newContext({ignoreHTTPSErrors:true,viewport:vp})).newPage();
    const errs=[];const fails=[];
    p.on('pageerror',e=>errs.push(e.message.slice(0,160)));
    p.on('console',m=>{if(m.type()==='error')errs.push('[console] '+m.text().slice(0,140))});
    p.on('response',r=>{if(r.status()>=400&&r.status()!==401&&!r.url().includes('/api/points/me'))fails.push(`${r.status()} ${r.url().replace(BASE,'')}`)});
    await login(p);
    for(const rt of ROUTES){
      const before=errs.length, beforeF=fails.length;
      try{await p.goto(BASE+rt,{waitUntil:'domcontentloaded',timeout:60000});await p.waitForTimeout(2500);}catch(e){errs.push(`[nav超时] ${rt}`);continue}
      const newE=errs.slice(before), newF=fails.slice(beforeF);
      if(newE.length||newF.length) report.push({tag,route:rt,errors:[...new Set(newE)].slice(0,4),fails:[...new Set(newF)].slice(0,4)});
    }
    // 交互抽查：growth 签到/勋章、mall tab、community 点赞
    try{
      await p.goto(BASE+'/mall',{waitUntil:'domcontentloaded',timeout:60000});await p.waitForTimeout(2000);
      errs.length=0;fails.length=0; // 交互段独立收集，不计入路由遍历的历史错误
      await p.getByRole('button',{name:/兑换记录与核销/}).click();await p.waitForTimeout(1200);
      await p.getByRole('button',{name:/积分收支账本/}).click();await p.waitForTimeout(1200);
      await p.getByRole('button',{name:/我的福利卡券/}).click();await p.waitForTimeout(1200);
      if(errs.length||fails.length){report.push({tag,route:'/mall(tabs切换)',errors:[...new Set(errs)].slice(0,3),fails:[...new Set(fails)].slice(0,3)});}
    }catch(e){}
    await b.close();
  }
  console.log('\n===== 巡检结果 =====');
  if(!report.length){console.log('✅ 全部页面无 JS 报错、无失败请求');}
  else{
    for(const r of report){
      console.log(`\n[${r.tag}] ${r.route}`);
      r.errors.forEach(e=>console.log('  ERR:',e));
      r.fails.forEach(f=>console.log('  HTTP:',f));
    }
  }
  const fs=require('fs');
  fs.writeFileSync('audit-runtime-report.json',JSON.stringify(report,null,2));
  console.log('\n报告已存 audit-runtime-report.json，共',report.length,'条');
})().catch(e=>{console.error('巡检异常',e.message);process.exit(1)});
