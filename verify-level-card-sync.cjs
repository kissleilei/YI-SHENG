/**
 * 成就&等级大卡片随选中等级联动验收（L2 双视口 2026-12-15）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'shots-level-card-sync');fs.mkdirSync(OUT,{recursive:true});
const results=[];
function ck(n,ok,d=''){results.push({n,ok});console.log(`  ${ok?'✅':'❌'} ${n}${d?' — '+d:''}`)}
async function run(vp,tag){
  const b=await chromium.launch({headless:true,args:['--no-sandbox','--ignore-certificate-errors']});
  const p=await (await b.newContext({ignoreHTTPSErrors:true,viewport:vp,isMobile:tag==='mobile'})).newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(BASE+'/login',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(2000);
  await p.locator('input').first().fill('9000001');await p.locator('input[type=password]').first().fill('123456');
  await p.getByRole('button',{name:/登录|进入/}).last().click();await p.waitForTimeout(4500);
  const skip=p.getByText('跳过，24 小时内不再提醒',{exact:false});if(await skip.count()){await skip.first().click();await p.waitForTimeout(600)}
  await p.goto(BASE+'/growth',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(3200);
  const cardText=()=>p.evaluate(()=>{
    const sec=Array.from(document.querySelectorAll('section')).find(e=>e.querySelector('h3')?.textContent?.trim()==='成就 & 等级');
    return sec?sec.innerText:'';
  });
  // 初始：当前 Lv.1 文化新星
  let t=await cardText();
  ck(`[${tag}] 初始显示当前等级文化新星`,t.includes('文化新星')&&t.includes('Lv.')&&/\d+ \/ \d+ EXP/.test(t),t.split('\n').slice(1,6).join(' | ').slice(0,90));
  // 点 Lv.2 节点（button title 以 Lv.2 开头）
  await p.locator('button[title^="Lv.2 "]').first().click();await p.waitForTimeout(500);
  t=await cardText();
  ck(`[${tag}] 点Lv.2→大卡切为活力践行者`,t.includes('活力践行者'));
  ck(`[${tag}] 点Lv.2→徽章数字2`,/Lv\.\s*\n?2\b/.test(t)||t.includes('\n2\n'),t.split('\n').slice(1,4).join('|'));
  const curExp=Number(await p.evaluate(()=>{const u=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}').member?.id||'';return JSON.parse(localStorage.getItem('yisheng_growth_v2:'+u)||'{}').currentExp||0}));
  const need=800-curExp;
  ck(`[${tag}] 点Lv.2→门槛800 EXP + 还差${need} EXP`,t.includes('门槛 800 EXP')&&t.includes(`还差 ${need} EXP`),t.split('\n').filter(x=>/EXP/.test(x)).slice(0,3).join(' | '));
  // 点 Lv.5
  await p.locator('button[title^="Lv.5 "]').first().click();await p.waitForTimeout(500);
  t=await cardText();
  ck(`[${tag}] 点Lv.5→领军人物 + 5000 EXP`,t.includes('领军人物')&&t.includes('门槛 5000 EXP'));
  // 点回 Lv.1
  await p.locator('button[title^="Lv.1 "]').first().click();await p.waitForTimeout(500);
  t=await cardText();
  ck(`[${tag}] 点回Lv.1→文化新星`,t.includes('文化新星')&&/\d+ \/ \d+ EXP/.test(t));
  // 下一级按钮也会联动
  await p.getByRole('button',{name:/下一级/}).first().click();await p.waitForTimeout(500);
  t=await cardText();
  ck(`[${tag}] 下一级按钮联动`,t.includes('活力践行者'));
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-Lv2联动.png`)});
  await b.close();
}
(async()=>{
  console.log('\n===== 等级大卡片联动验收 =====\n');
  await run({width:1440,height:1000},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
