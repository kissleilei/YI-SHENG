const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const OUT='C:/Users/HYNN/WorkBuddy/HYNN 项目册（2.0）/【平台】翼声IAM文化OS运行（2026-12-01）/V22-测试账号重置-验证截图-2026-12-15';
const fs=require('fs');fs.mkdirSync(OUT,{recursive:true});
const BASE='https://10.10.3.7/YI-SHENG';
const results=[];
function ck(n,ok,d=''){results.push({n,ok});console.log(`  ${ok?'✅':'❌'} ${n}${d?' — '+d:''}`)}
(async()=>{
  console.log('\n===== 测试账号重置验收（AI账号）=====\n');
  const b=await chromium.launch({headless:true,args:['--no-sandbox','--ignore-certificate-errors']});
  const ctx=await b.newContext({ignoreHTTPSErrors:true,viewport:{width:1280,height:800}});
  const p=await ctx.newPage();
  // 登录AI账号
  await p.goto(BASE+'/login',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(2000);
  await p.locator('input').first().fill('9000001');await p.locator('input[type=password]').first().fill('123456');
  await p.getByRole('button',{name:/登录|进入/}).last().click();await p.waitForTimeout(4500);
  const skip=p.getByText('跳过，24 小时内不再提醒',{exact:false});if(await skip.count()){await skip.first().click();await p.waitForTimeout(700)}
  const uid=await p.evaluate(()=>{const s=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}');return s.member?.id||''});
  console.log('AI账号uid:',uid);
  // 先确认当前有状态
  const before=await p.evaluate((u)=>({pt:!!localStorage.getItem('yisheng_point_v2_v2:'+u),cl:localStorage.getItem('yisheng_badge_claimed_v1:'+u)}),uid);
  console.log('重置前状态:',JSON.stringify(before).slice(0,120));
  // 打开重置页并点确认
  await p.goto(BASE+'/reports/reset-test.html',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(1500);
  await p.screenshot({path:`${OUT}/01-重置页.png`});
  const info=await p.locator('#info').innerText();
  ck('重置页识别登录账号',info.includes(uid),info.replace(/\n/g,' '));
  await p.getByRole('button',{name:'确认重置'}).click();await p.waitForTimeout(2500);
  ck('重置后跳回成长页',p.url().includes('/growth'),p.url());
  const after=await p.evaluate((u)=>({pt:localStorage.getItem('yisheng_point_v2_v2:'+u),cl:localStorage.getItem('yisheng_badge_claimed_v1:'+u),q:localStorage.getItem('yisheng_daily_quota_v2:'+u)}),uid);
  ck('本地积分状态已清空重建',!!after.pt,`新balance=${JSON.parse(after.pt||'{}').balance}`);
  ck('勋章领取标记已清空',after.cl===null||after.cl==='[]',String(after.cl).slice(0,50));
  // 检查勋章领取按钮恢复
  await p.waitForTimeout(1500);
  const ach=p.getByRole('button',{name:'成就里程碑'}).first();if(await ach.count()){await ach.click();await p.waitForTimeout(600)}
  const claimN=await p.getByRole('button',{name:'领取勋章'}).count();
  ck('勋章领取按钮已恢复',claimN>=1,`可领取=${claimN}`);
  await p.screenshot({path:`${OUT}/02-重置后可领取.png`});
  // 服务端账本确认AI账号已清
  const srv=await p.evaluate(async(u)=>{
    const s=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}');
    const r=await fetch('/api/points/me',{headers:{Authorization:'Bearer '+(s.token||'')}});
    const d=await r.json().catch(()=>({}));
    return d?.state?.point?.balance ?? null;
  },uid);
  ck('服务端账本已重建(非旧114)',srv!==null&&srv!==114,`服务端balance=${srv}`);
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====`);
  await b.close();process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
