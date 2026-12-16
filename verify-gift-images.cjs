/**
 * 礼品图接入验收（L2 双视口 2026-12-16）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'shots-gift-images');fs.mkdirSync(OUT,{recursive:true});
const results=[];
function ck(n,ok,d=''){results.push({n,ok});console.log(`  ${ok?'✅':'❌'} ${n}${d?' — '+d:''}`)}
async function run(vp,tag){
  const b=await chromium.launch({headless:true,args:['--no-sandbox','--ignore-certificate-errors']});
  const p=await (await b.newContext({ignoreHTTPSErrors:true,viewport:vp,isMobile:tag==='mobile'})).newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  const failed=[];p.on('response',r=>{if(r.status()>=400&&r.url().includes('/gifts/'))failed.push(r.status()+' '+r.url().split('/').pop())});
  await p.goto(BASE+'/login',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(2000);
  await p.locator('input').first().fill('9000001');await p.locator('input[type=password]').first().fill('123456');
  await p.getByRole('button',{name:/登录|进入/}).last().click();await p.waitForTimeout(4500);
  const skip=p.getByText('跳过，24 小时内不再提醒',{exact:false});if(await skip.count()){await skip.first().click();await p.waitForTimeout(600)}
  await p.goto(BASE+'/mall',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(4000);
  const imgs=await p.evaluate(()=>Array.from(document.querySelectorAll('img')).map(i=>({src:i.src,ok:i.complete&&i.naturalWidth>0,nw:i.naturalWidth})).filter(x=>x.src.includes('/gifts/')||x.src.includes('gift_')));
  ck(`[${tag}] 商品卡展示礼品图`,imgs.length>0,`命中=${imgs.length}`);
  const broken=imgs.filter(i=>!i.ok);
  ck(`[${tag}] 礼品图全部加载成功`,broken.length===0,`失败=${broken.length}`);
  ck(`[${tag}] 图片请求无404`,failed.length===0,failed.slice(0,2).join(',')||'0');
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-礼品图.png`)});
  await b.close();
}
(async()=>{
  console.log('\n===== 礼品图接入验收 =====\n');
  await run({width:1440,height:1000},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
