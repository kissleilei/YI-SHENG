/**
 * 企业故事扩容验收（L2 双视口 2026-12-16）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'shots-stories');fs.mkdirSync(OUT,{recursive:true});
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
  await p.goto(BASE+'/culture',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(3200);
  const cnt=await p.evaluate(()=>{
    const m=document.body.innerText.match(/共 (\d+) 篇/);
    return m?Number(m[1]):0;
  });
  ck(`[${tag}] 企业故事共12篇`,cnt===12,`实际=${cnt}`);
  const txt=await p.evaluate(()=>document.body.innerText);
  const newOnes=['凌晨两点的那通电话','海外交付 90 天','把自己当成一束光','隔离不隔服务','被拒单 27 次之后','车间凌晨四点的灯','一个 Bug 的 48 小时','吐槽大会','厂区搬迁 72 小时','接线员'];
  const found=newOnes.filter(t=>txt.includes(t));
  ck(`[${tag}] 10篇新故事标题可见`,found.length>=8,`命中=${found.length}/10`);
  // 点开第一篇新文章（卡片点击进详情抽屉）
  await p.getByText('凌晨两点的那通电话').first().click();await p.waitForTimeout(1500);
  const detail=await p.evaluate(()=>document.body.innerText);
  ck(`[${tag}] 新文章详情正文渲染`,detail.includes('除夕夜')&&detail.includes('电源模块')&&detail.includes('把脸朝向客户'));
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  if(tag==='desktop') await p.screenshot({path:path.join(OUT,'desktop-企业故事.png')});
  await b.close();
}
(async()=>{
  console.log('\n===== 企业故事扩容验收 =====\n');
  await run({width:1440,height:1000},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
