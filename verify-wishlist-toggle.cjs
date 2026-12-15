/**
 * 心愿可取消验收（L2 双视口 2026-12-15）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE=process.env.BASE_URL||'https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,process.env.OUT_DIR||'shots-wishlist-toggle');fs.mkdirSync(OUT,{recursive:true});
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
  await p.goto(BASE+'/mall',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(2800);
  // 心愿按钮列表
  const wishBtns=p.getByText('设为心愿',{exact:true});
  const n0=await wishBtns.count();
  ck(`[${tag}] 有可设心愿的商品`,n0>0,`设为心愿按钮=${n0}`);
  // 点第一个设为心愿
  await wishBtns.first().click();await p.waitForTimeout(1200);
  const inWish=await p.getByText('心愿中',{exact:true}).count();
  ck(`[${tag}] 设为心愿生效`,inWish>=1,`心愿中按钮=${inWish}`);
  // 顶部心愿卡片出现
  const cardBefore=await p.locator('body').innerText();
  ck(`[${tag}] 顶部心愿目标显示`,cardBefore.includes('我的心愿目标'),'');
  // 再点心愿中的按钮 -> 取消
  const wishlisted=p.getByText('心愿中',{exact:true}).first();
  await wishlisted.click();await p.waitForTimeout(1200);
  const inWishAfter=await p.getByText('心愿中',{exact:true}).count();
  ck(`[${tag}] 再点可取消心愿`,inWishAfter===0,`剩余心愿中=${inWishAfter}`);
  const cardAfter=await p.locator('body').innerText();
  ck(`[${tag}] 取消后心愿卡片隐藏`,!cardAfter.includes('我的心愿目标'),'');
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-心愿取消.png`)});
  await b.close();
}
(async()=>{
  console.log('\n===== 心愿可取消验收 =====\n目标：'+BASE+'\n');
  await run({width:1440,height:900},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
