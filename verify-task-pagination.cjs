/**
 * 任务分页 + 勋章弹窗白字验收（L2 双视口，2026-12-15）
 * 只用 AI 测试账号 9000001。
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-task-pagination');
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
async function countTaskRows(p){
  return await p.evaluate(()=>{
    const sec=document.querySelector('#task-center');
    if(!sec) return 0;
    // 任务项特征：含"去完成"/"领取"/"自动累计"/"已达成"按钮的 divide-y 子项
    return Array.from(sec.querySelectorAll('.divide-y > div')).length;
  });
}
async function run(vp, tag) {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--ignore-certificate-errors'] });
  const page = await (await browser.newContext({ ignoreHTTPSErrors: true, viewport: vp, isMobile: tag==='mobile' })).newPage();
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await login(page);
  await goto(page,BASE+'/growth',2800);
  // 全部任务tab（默认）
  const allTab=page.getByRole('button',{name:'全部任务'}).first();
  if(await allTab.count()){await allTab.click();await page.waitForTimeout(500);}
  const n1=await countTaskRows(page);
  check(`[${tag}] 每页任务数≤6`,n1>0&&n1<=6,`实际=${n1}`);
  const tc=await page.evaluate(()=>{const s=document.querySelector('#task-center');return s?s.innerText:''});
  check(`[${tag}] 分页控件出现`,/第\s*\d+\s*\/\s*\d+\s*页/.test(tc),tc.match(/第\s*\d+\s*\/\s*\d+\s*页/)?.[0]||'未见');
  // 翻到第2页
  const nextBtn=page.getByRole('button',{name:'下一页'});
  if(await nextBtn.count() && await nextBtn.isEnabled()){
    await nextBtn.click();await page.waitForTimeout(500);
    const tc2=await page.evaluate(()=>{const s=document.querySelector('#task-center');return s?s.innerText:''});
    check(`[${tag}] 翻页生效`,/第\s*2\s*\//.test(tc2),tc2.match(/第\s*\d+\s*\/\s*\d+\s*页/)?.[0]||'');
    const n2=await countTaskRows(page);
    check(`[${tag}] 第2页任务数≤6`,n2<=6,`实际=${n2}`);
  } else {
    check(`[${tag}] 翻页生效`,false,'无下一页按钮或禁用');
    check(`[${tag}] 第2页任务数≤6`,false,'跳过');
  }
  await page.screenshot({path:path.join(OUT,`${tag}-任务分页.png`)});
  check(`[${tag}] 无JS报错`,errors.length===0,errors.slice(0,1).join('')||'0条');
  await browser.close();
}
(async()=>{
  console.log('\n===== 任务分页 + 弹窗白字验收 =====\n目标：'+BASE+'\n');
  await run({width:1440,height:900},'desktop');
  await run({width:390,height:844},'mobile');
  // 桌面额外验证勋章弹窗文字颜色
  const browser=await chromium.launch({headless:true,args:['--no-sandbox','--ignore-certificate-errors']});
  const page=await (await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}})).newPage();
  await login(page);await goto(page,BASE+'/growth',2500);
  await page.evaluate(()=>{const uid=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}').member?.id||'';localStorage.removeItem('yisheng_badge_claimed_v1:'+uid)});
  await goto(page,BASE+'/growth',2500);
  const ach=page.getByRole('button',{name:'成就里程碑'}).first();if(await ach.count()){await ach.click();await page.waitForTimeout(500)}
  const claim=page.getByRole('button',{name:'领取勋章'}).first();
  if(await claim.count()){
    await claim.click();await page.waitForTimeout(1200);
    const colors=await page.evaluate(()=>{
      const out=[];
      // 只在仪式弹窗容器内查找（特征：含 ACHIEVEMENT UNLOCKED 的容器）
      const modal=Array.from(document.querySelectorAll('div')).find(e=>e.textContent?.includes('ACHIEVEMENT UNLOCKED') && e.className.includes('relative'));
      if(!modal) return out;
      modal.querySelectorAll('h3,p,div').forEach(e=>{
        if(e.children.length>2) return; // 跳过父容器
        const t=(e.textContent||'').trim();
        if(t.includes('积分')||t.includes('EXP')||t.includes('领取成就奖励')){
          out.push({t:t.slice(0,30),c:getComputedStyle(e).color});
        }
      });
      return out;
    });
    const allWhite=colors.length>0 && colors.every(x=>x.c==='rgb(255, 255, 255)');
    check('勋章弹窗奖励文字为白色',allWhite,JSON.stringify(colors).slice(0,150));
    await page.screenshot({path:path.join(OUT,'desktop-勋章弹窗白字.png')});
  } else { check('勋章弹窗奖励文字为白色',false,'无可领取成就'); }
  await browser.close();
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('验收异常：',e.message);process.exit(1);});
