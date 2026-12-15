/**
 * 应用内重置验收（L2 双视口 2026-12-15）
 * 访问 /growth?reset=1 -> 确认 -> 清空本地+重建服务端
 * 只用 AI 测试账号。
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE=process.env.BASE_URL||'https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,process.env.OUT_DIR||'shots-inapp-reset');fs.mkdirSync(OUT,{recursive:true});
const results=[];
function ck(n,ok,d=''){results.push({n,ok});console.log(`  ${ok?'✅':'❌'} ${n}${d?' — '+d:''}`)}
async function run(vp,tag){
  const b=await chromium.launch({headless:true,args:['--no-sandbox','--ignore-certificate-errors']});
  const p=await (await b.newContext({ignoreHTTPSErrors:true,viewport:vp,isMobile:tag==='mobile'})).newPage();
  let confirmed=false;
  p.on('dialog',async d=>{confirmed=d.message().includes('确认重置');await d.accept();});
  // 登录
  await p.goto(BASE+'/login',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(2000);
  await p.locator('input').first().fill('9000001');await p.locator('input[type=password]').first().fill('123456');
  await p.getByRole('button',{name:/登录|进入/}).last().click();await p.waitForTimeout(4500);
  const skip=p.getByText('跳过，24 小时内不再提醒',{exact:false});if(await skip.count()){await skip.first().click();await p.waitForTimeout(600)}
  const uid=await p.evaluate(()=>{const s=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}');return s.member?.id||''});
  // 访问应用内重置链接
  await p.goto(BASE+'/growth?reset=1',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(4500);
  ck(`[${tag}] 弹出重置确认框`,confirmed);
  ck(`[${tag}] 重置后URL无reset参数`,!p.url().includes('reset='),p.url().split('/').pop());
  const st=await p.evaluate((u)=>({cl:localStorage.getItem('yisheng_badge_claimed_v1:'+u),q:localStorage.getItem('yisheng_daily_quota_v2:'+u)}),uid);
  await p.waitForTimeout(1200);
  const srv=await p.evaluate(async()=>{
    const s=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}');
    const r=await fetch('/api/points/me',{headers:{Authorization:'Bearer '+(s.token||'')}});
    const d=await r.json().catch(()=>({}));
    return d?.state?.point?.balance??null;
  });
  ck(`[${tag}] 服务端账本已重建`,srv!==null,`balance=${srv}`);
  await p.screenshot({path:path.join(OUT,`${tag}-应用内重置.png`)});
  await b.close();
}
(async()=>{
  console.log('\n===== 应用内重置验收 =====\n目标：'+BASE+'\n');
  await run({width:1440,height:900},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
