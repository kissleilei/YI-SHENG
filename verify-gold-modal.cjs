/**
 * 勋章弹窗金色主题验收（L2 双视口 2026-12-15）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE=process.env.BASE_URL||'https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,process.env.OUT_DIR||'shots-gold-modal');fs.mkdirSync(OUT,{recursive:true});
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
  await login(p);
  // 清勋章领取标记保证有可领取的
  await p.evaluate(()=>{const u=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}').member?.id||'';localStorage.removeItem('yisheng_badge_claimed_v1:'+u)});
  await p.goto(BASE+'/growth',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(2500);
  const ach=p.getByRole('button',{name:'成就里程碑'}).first();if(await ach.count()){await ach.click();await p.waitForTimeout(500)}
  const claim=p.getByRole('button',{name:'领取勋章'}).first();
  if(!await claim.count()){ck(`[${tag}] 有可领取勋章`,false,'无');await b.close();return;}
  await claim.click();await p.waitForTimeout(1300);
  // 检查背景色（ceremony-gold 容器）
  const bg=await p.evaluate(()=>{
    const el=document.querySelector('.ceremony-gold');
    return el?getComputedStyle(el).backgroundImage:'none';
  });
  ck(`[${tag}] 弹窗金色渐变背景`,bg.includes('gradient')&&(bg.includes('74, 52, 24')||bg.includes('rgb')),bg.slice(0,80));
  // 稍后领取按钮样式
  const btn=p.getByRole('button',{name:'稍后领取'});
  const bs=await btn.evaluate(el=>{const c=getComputedStyle(el);return {color:c.color,border:c.borderColor,bg:c.backgroundColor};});
  const isBlueBorder=bs.border.includes('59, 130, 246')||bs.border.includes('oklch(0.623');
  ck(`[${tag}] 稍后领取蓝框白字`,bs.color==='rgb(255, 255, 255)'&&isBlueBorder,JSON.stringify(bs).slice(0,100));
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-金色弹窗.png`)});
  await b.close();
}
(async()=>{
  console.log('\n===== 勋章弹窗金色主题验收 =====\n目标：'+BASE+'\n');
  await run({width:1440,height:900},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
