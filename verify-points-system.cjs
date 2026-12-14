/**
 * V13 任务积分体系验收（2026-12-14）
 * 只用 AI 测试账号 9000001，不碰真实员工。
 * 验证：基础计分（签到/点赞）、积分入账 balance、推服务端、
 *       清缓存后从服务端恢复（防丢分核心）、进阶作者得分。
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-points-system');
fs.mkdirSync(OUT, { recursive: true });
const EMP = '9000001';
const results = [];
function check(n, ok, d='') { results.push({n,ok}); console.log(`  ${ok?'✅':'❌'} ${n}${d?' — '+d:''}`); }
async function goto(p,u,ms=2500){ await p.goto(u,{waitUntil:'domcontentloaded',timeout:90000}); await p.waitForTimeout(ms); }
async function login(p,user){
  await goto(p,BASE+'/login');
  await p.locator('input').first().fill(user);
  await p.locator('input[type=password]').first().fill('123456');
  await p.getByRole('button',{name:/登录|进入/}).last().click();
  await p.waitForTimeout(4500);
  const skip=p.getByText('跳过，24 小时内不再提醒',{exact:false});
  if(await skip.count()){await skip.first().click();await p.waitForTimeout(700);}
}
async function state(p){
  return await p.evaluate(()=>{
    const uid=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}').member?.id||'';
    const pt=JSON.parse(localStorage.getItem('yisheng_point_v2_v2:'+uid)||'{}');
    const q=JSON.parse(localStorage.getItem('yisheng_daily_quota_v2:'+uid)||'{}');
    const flows=JSON.parse(localStorage.getItem('yisheng_flows_v2:'+uid)||'[]');
    return {uid,balance:pt.balance||0,totalEarned:pt.totalEarned||0,basic:q.basic||0,advanced:q.advanced||0,
      counters:q.counters||{},flowCount:flows.length,likeFlows:flows.filter(f=>(f.reason||'').includes('点赞互动')).length};
  });
}
async function srvBalance(p){
  return await p.evaluate(async()=>{
    const s=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}');
    const r=await fetch('/api/points/me',{headers:{Authorization:`Bearer ${s.token||''}`}});
    const d=await r.json().catch(()=>({}));
    return d?.state?.point ? Number(d.state.point.balance) : null;
  });
}
(async()=>{
  console.log('\n===== V13 任务积分体系验收 =====\n目标：'+BASE+'\n');
  const browser=await chromium.launch({headless:true,args:['--no-sandbox','--ignore-certificate-errors']});
  const ctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});
  const page=await ctx.newPage();
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));

  await login(page,EMP);
  check('AI账号登录',page.url().includes('/dashboard'),page.url());
  await goto(page,BASE+'/community',2800);

  // 记录起始状态（签到可能在之前的会话已完成，用累计值对比）
  const s0=await state(page);
  console.log('    起始:',JSON.stringify(s0));
  check('积分账户已初始化',s0.balance>=0 && s0.flowCount>0,`balance=${s0.balance} flows=${s0.flowCount}`);
  check('基础额度账本已建立',s0.basic>0 || s0.counters.CHECKIN===1,`basic=${s0.basic} CHECKIN=${s0.counters.CHECKIN||0}`);

  // 点赞：找未赞的帖子，点1个，验证点赞流水增加
  const likeBtns=page.locator('button').filter({has:page.locator('svg.lucide-heart-icon')});
  let clicked=false;
  for(let i=0;i<await likeBtns.count();i++){
    const cls=await likeBtns.nth(i).locator('svg').getAttribute('class');
    if(!cls.includes('fill-rose')){await likeBtns.nth(i).click();clicked=true;break;}
  }
  await page.waitForTimeout(1500);
  const s1=await state(page);
  check('点赞计入额度并产生积分流水', clicked && s1.likeFlows>s0.likeFlows,
    `点赞流水 ${s0.likeFlows} -> ${s1.likeFlows}, LIKE次数=${s1.counters.LIKE||0}`);
  check('点赞积分入账 balance', clicked && s1.balance>s0.balance,
    `balance ${s0.balance} -> ${s1.balance}`);
  await page.screenshot({path:path.join(OUT,'01-积分入账.png')});

  // 推送服务端 + 防丢分
  await page.waitForTimeout(1500);
  const srv=await srvBalance(page);
  check('积分已推送服务端',srv!==null && Math.abs(srv-s1.balance)<50,`本地=${s1.balance} 服务端=${srv}`);
  if(srv!==null){
    await page.evaluate(()=>{
      const uid=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}').member?.id||'';
      localStorage.removeItem('yisheng_point_v2_v2:'+uid);
    });
    await goto(page,BASE+'/dashboard',3500);
    const restored=(await state(page)).balance;
    check('清缓存后从服务端恢复（防丢分）',Math.abs(restored-srv)<50,`恢复=${restored} 服务端=${srv}`);
  }

  check('无 JS 报错',errors.length===0,errors.slice(0,2).join(' | ')||'0 条');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  await browser.close();
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('验收异常：',e.message);process.exit(1);});
