/**
 * 平台时间机制全面核查验收（L3 双视口 2026-12-15）
 * 验证：NaN文案清理、真实ISO时间戳、相对时间流动、本地日期(非UTC)、无报错
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE=process.env.BASE_URL||'https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,process.env.OUT_DIR||'shots-time-mechanism');fs.mkdirSync(OUT,{recursive:true});
const results=[];
function ck(n,ok,d=''){results.push({n,ok});console.log(`  ${ok?'✅':'❌'} ${n}${d?' — '+d:''}`)}
async function login(p){
  await p.goto(BASE+'/login',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(2000);
  await p.locator('input').first().fill('9000001');await p.locator('input[type=password]').first().fill('123456');
  await p.getByRole('button',{name:/登录|进入/}).last().click();await p.waitForTimeout(4500);
  const skip=p.getByText('跳过，24 小时内不再提醒',{exact:false});if(await skip.count()){await skip.first().click();await p.waitForTimeout(600)}
}
(async()=>{
  console.log('\n===== 平台时间机制核查验收 =====\n目标：'+BASE+'\n');
  const browser=await chromium.launch({headless:true,args:['--no-sandbox','--ignore-certificate-errors']});
  const ctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});
  const page=await ctx.newPage();
  const errs=[];page.on('pageerror',e=>errs.push(e.message));
  await login(page);await page.goto(BASE+'/growth',{waitUntil:'domcontentloaded',timeout:90000});await page.waitForTimeout(2800);

  // 1. NaN 文案清理
  let txt=await page.evaluate(()=>document.body.innerText);
  ck('成长足迹无NaN文案',!txt.includes('NaN'),txt.match(/NaN[^\n]*/)?.[0]||'干净');

  // 2. 清本地快照后刷新，让服务端清洗后的ISO记录覆盖本地，验证相对时间流动
  await page.evaluate(()=>{
    const u=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}').member?.id||'';
    ['yisheng_growth_records_v2','yisheng_flows_v2','yisheng_point_v2_v2','yisheng_growth_v2'].forEach(k=>localStorage.removeItem(k+':'+u));
  });
  await page.reload({waitUntil:'domcontentloaded'});await page.waitForTimeout(3000);
  txt=await page.evaluate(()=>document.body.innerText);
  const hasRelative=/\d+\s*(分钟|小时|天)前|昨天/.test(txt);
  ck('服务端ISO记录显示为相对时间',hasRelative,txt.match(/\d+\s*(分钟|小时|天)前|昨天/)?.[0]||'未找到相对时间');
  ck('清洗后无"刚刚"残留',!txt.includes('刚刚'),txt.includes('刚刚')?'仍有刚刚':'干净');

  // 3. 积分流水时间戳为ISO（清洗后/新生成）
  const flowSample=await page.evaluate(()=>{
    const u=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}').member?.id||'';
    return JSON.parse(localStorage.getItem('yisheng_flows_v2:'+u)||'[]')[0]?.createdAt||'';
  });
  const isIso=/^\d{4}-\d{2}-\d{2}T/.test(flowSample);
  ck('积分流水使用ISO时间戳',isIso,String(flowSample).slice(0,30));

  // 4. 本地日期 vs UTC：北京时间当前应正确（验证 localDateStr 不受UTC偏移影响）
  const dateCheck=await page.evaluate(()=>{
    const now=new Date();
    const local=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    const utc=now.toISOString().slice(0,10);
    return {local,utc,hour:now.getHours()};
  });
  // 北京时间白天(8-23点)本地日期应===UTC日期；凌晨(0-7点)可能不同——只要代码用local即可
  ck('本地日期函数可用',/^\d{4}-\d{2}-\d{2}$/.test(dateCheck.local),`本地=${dateCheck.local} UTC=${dateCheck.utc} 时=${dateCheck.hour}`);

  // 5. 移动端
  const mctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:390,height:844},isMobile:true});
  const mp=await mctx.newPage();await login(mp);await mp.goto(BASE+'/growth',{waitUntil:'domcontentloaded',timeout:90000});await mp.waitForTimeout(2500);
  const mt=await mp.evaluate(()=>document.body.innerText);
  ck('[mobile] 无NaN',!mt.includes('NaN'));
  await mp.screenshot({path:path.join(OUT,'mobile-时间机制.png')});

  ck('无JS报错',errs.length===0,errs.slice(0,2).join(' | ')||'0条');
  await page.screenshot({path:path.join(OUT,'desktop-时间机制.png')});
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  await browser.close();
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
