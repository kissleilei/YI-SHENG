/**
 * 成就与勋章同步 + 领取仪式验收（L3，2026-12-15）
 * 只用 AI 测试账号 9000001。
 * 验证：
 *  1. 成就里程碑进度与勋章馆一致（客户第一守护神 42/50）
 *  2. 已解锁成就显示「领取勋章」按钮
 *  3. 点领取 → 仪式弹窗（勋章揭晓 + 奖励）
 *  4. 确认收入 → 积分到账 + 按钮变「已领取」（防重复）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-badge-claim');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
function check(n, ok, d='') { results.push({n,ok}); console.log(`  ${ok?'✅':'❌'} ${n}${d?' — '+d:''}`); }
async function goto(p,u,ms=2500){ await p.goto(u,{waitUntil:'domcontentloaded',timeout:90000}); await p.waitForTimeout(ms); }
async function login(p){
  await goto(p,BASE+'/login');
  await p.locator('input').first().fill('9000001');
  await p.locator('input[type=password]').first().fill('123456');
  await p.getByRole('button',{name:/登录|进入/}).last().click(); await p.waitForTimeout(4500);
  const skip=p.getByText('跳过，24 小时内不再提醒',{exact:false});
  if(await skip.count()){await skip.first().click();await p.waitForTimeout(700);}
}
(async()=>{
  console.log('\n===== 成就勋章同步+领取仪式验收 =====\n目标：'+BASE+'\n');
  const browser=await chromium.launch({headless:true,args:['--no-sandbox','--ignore-certificate-errors']});
  const ctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});
  const page=await ctx.newPage();
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await login(page);
  // 清理已领取标记，保证测试可重复（AI账号测试环境）
  await page.evaluate(()=>{
    const uid=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}').member?.id||'';
    localStorage.removeItem('yisheng_badge_claimed_v1:'+uid);
  });
  await goto(page,BASE+'/growth',2800);

  // 成就里程碑 tab
  const achTab=page.getByRole('button',{name:'成就里程碑'}).first();
  if(await achTab.count()){await achTab.click();await page.waitForTimeout(600);}
  const tc=await page.evaluate(()=>{const s=document.querySelector('#task-center');return s?s.innerText:'';});
  check('成就进度与勋章馆一致(客户第一守护神42/50)',tc.includes('42 / 50'),tc.match(/客户第一守护神[\s\S]{0,120}/)?.[0]?.replace(/\n/g,' ').slice(0,80)||'');
  const claimBtns=page.getByRole('button',{name:'领取勋章'});
  const claimN=await claimBtns.count();
  check('已解锁成就显示「领取勋章」按钮',claimN>=1,`可领取=${claimN}`);
  await page.screenshot({path:path.join(OUT,'01-成就里程碑与勋章同步.png')});

  // 领取仪式
  if(claimN>0){
    const balBefore=await page.evaluate(()=>{
      const uid=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}').member?.id||'';
      return JSON.parse(localStorage.getItem('yisheng_point_v2_v2:'+uid)||'{}').balance||0;
    });
    await claimBtns.first().click();
    await page.waitForTimeout(1200);
    const modal=await page.locator('body').innerText();
    check('弹出勋章揭晓仪式',modal.includes('ACHIEVEMENT UNLOCKED')&&modal.includes('收入囊中'));
    await page.screenshot({path:path.join(OUT,'02-勋章揭晓仪式.png')});
    // 确认领取
    const confirmBtn=page.getByRole('button',{name:'收入囊中'});
    if(await confirmBtn.count()){
      await confirmBtn.click();await page.waitForTimeout(1500);
      const balAfter=await page.evaluate(()=>{
        const uid=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}').member?.id||'';
        return JSON.parse(localStorage.getItem('yisheng_point_v2_v2:'+uid)||'{}').balance||0;
      });
      check('确认领取后积分到账',balAfter>balBefore,`${balBefore} -> ${balAfter}`);
      const claimAfter=await page.getByRole('button',{name:'领取勋章'}).count();
      check('领取后按钮消失(防重复)',claimAfter===claimN-1,`${claimN} -> ${claimAfter}`);
    } else {
      check('确认领取后积分到账',false,'无确认按钮');
      check('领取后按钮消失(防重复)',false,'无确认按钮');
    }
  } else {
    check('弹出勋章揭晓仪式',false,'无可领取成就');
    check('确认领取后积分到账',false,'跳过');
    check('领取后按钮消失(防重复)',false,'跳过');
  }

  // 移动端：验证成就tab与弹窗可见
  const mctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:390,height:844},isMobile:true});
  const mp=await mctx.newPage();
  await login(mp);
  await goto(mp,BASE+'/growth',2800);
  const mTab=mp.getByRole('button',{name:'成就里程碑'}).first();
  if(await mTab.count()){await mTab.click();await mp.waitForTimeout(500);}
  const mtc=await mp.evaluate(()=>{const s=document.querySelector('#task-center');return s?s.innerText:'';});
  check('[mobile] 成就进度一致',mtc.includes('42 / 50'));
  await mp.screenshot({path:path.join(OUT,'03-mobile-成就里程碑.png')});

  check('无 JS 报错',errors.length===0,errors.slice(0,2).join(' | ')||'0 条');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  await browser.close();
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('验收异常：',e.message);process.exit(1);});
