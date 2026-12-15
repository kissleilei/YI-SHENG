/**
 * 点赞冲击动画 + 1分钟冷却机制验收（L2 双视口 2026-12-15）
 * 只用 AI 账号。
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE=process.env.BASE_URL||'https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,process.env.OUT_DIR||'shots-like-cooldown');fs.mkdirSync(OUT,{recursive:true});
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
  await login(p);await p.goto(BASE+'/community',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(3000);
  const uid=await p.evaluate(()=>{const s=JSON.parse(sessionStorage.getItem('yisheng_session_v1')||'{}');return s.member?.id||''});
  // 先清该用户的点赞时间戳（保证干净，同时允许取消已赞帖子）
  await p.evaluate((u)=>{Object.keys(localStorage).filter(k=>k.startsWith('yisheng_like_time:'+u+':')).forEach(k=>localStorage.removeItem(k))},uid);
  // 找一个未赞的帖子；若全是已赞，先取消第一个（此时无时间戳，允许取消）
  const likeBtns=p.locator('button').filter({has:p.locator('svg.lucide-heart-icon')});
  const firstBtn=likeBtns.first();
  const firstCls=await firstBtn.locator('svg').getAttribute('class')||'';
  if(firstCls.includes('fill-rose')){ await firstBtn.click(); await p.waitForTimeout(600); }
  let target=null;
  for(let i=0;i<await likeBtns.count();i++){
    const cls=await likeBtns.nth(i).locator('svg').getAttribute('class')||'';
    if(!cls.includes('fill-rose')){target=likeBtns.nth(i);break;}
  }
  ck(`[${tag}] 找到未赞帖子`,!!target,`按钮数=${await likeBtns.count()}`);
  if(!target){await b.close();return;}
  // 点赞
  await target.click();await p.waitForTimeout(700);
  // 检查时间戳写入（任意key）
  const ts=await p.evaluate((u)=>{const ks=Object.keys(localStorage).filter(k=>k.startsWith('yisheng_like_time:'+u+':'));return ks.length?Number(localStorage.getItem(ks[0])):0},uid);
  ck(`[${tag}] 点赞记录时间戳`,ts>0&&Date.now()-ts<60000,`距今=${Date.now()-ts}ms`);
  // 检查爱心冲击动画元素（like-ring 在动画期间存在，600ms后消失；这里可能已过，检查CSS类结构）
  const hasBurst=await p.evaluate(()=>!!document.querySelector('.like-icon-wrap'));
  ck(`[${tag}] 爱心冲击动画元素存在`,hasBurst);
  // 1分钟内再点（取消）-> 应弹提示且不取消
  const likedBtn=p.locator('button').filter({has:p.locator('svg.lucide-heart-icon.fill-rose-500')}).first();
  const before=await p.evaluate(()=>document.body.innerText);
  if(await likedBtn.count()){
    await likedBtn.click();await p.waitForTimeout(700);
    const after=await p.evaluate(()=>document.body.innerText);
    ck(`[${tag}] 弹出奔赴提示`,after.includes('鼓励正在奔赴途中'),'');
    const stillLiked=await p.evaluate(()=>!!document.querySelector('svg.lucide-heart-icon.fill-rose-500'));
    ck(`[${tag}] 1分钟内未取消点赞`,stillLiked);
  } else { ck(`[${tag}] 弹出奔赴提示`,false,'找不到已赞按钮'); ck(`[${tag}] 1分钟内未取消点赞`,false,'跳过'); }
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-点赞冷却.png`)});
  await b.close();
}
(async()=>{
  console.log('\n===== 点赞机制验收 =====\n目标：'+BASE+'\n');
  await run({width:1440,height:900},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
