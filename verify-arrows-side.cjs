/**
 * 轮播箭头两侧定位验收（L2 双视口 2026-12-16）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'shots-arrows-side');fs.mkdirSync(OUT,{recursive:true});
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
  const geo=await p.evaluate(()=>{
    const prev=document.querySelector('button[aria-label="上一批故事"]');
    const next=document.querySelector('button[aria-label="下一批故事"]');
    const grid=prev?.closest('.relative')?.querySelector('.grid');
    if(!prev||!next||!grid) return null;
    const g=grid.getBoundingClientRect(), a=prev.getBoundingClientRect(), c=next.getBoundingClientRect();
    return {
      gridX:Math.round(g.x), gridR:Math.round(g.right), gridMidY:Math.round(g.y+g.height/2),
      prevX:Math.round(a.x), prevMidY:Math.round(a.y+a.height/2), prevCenterX:Math.round(a.x+a.width/2),
      nextX:Math.round(c.x), nextCenterX:Math.round(c.x+c.width/2), nextR:Math.round(c.right),
      prevInViewport:a.x>0, nextInViewport:c.right<=window.innerWidth
    };
  });
  ck(`[${tag}] 左箭头在卡片左侧`,geo&&geo.prevCenterX<=geo.gridX+30,geo?`prev中=${geo.prevCenterX} gridX=${geo.gridX}`:'无');
  ck(`[${tag}] 右箭头在卡片右侧`,geo&&geo.nextCenterX>=geo.gridR-30,geo?`next中=${geo.nextCenterX} gridR=${geo.gridR}`:'无');
  ck(`[${tag}] 箭头垂直居中于卡片区`,geo&&Math.abs(geo.prevMidY-geo.gridMidY)<=6,geo?`btnY=${geo.prevMidY} gridMidY=${geo.gridMidY}`:'无');
  ck(`[${tag}] 箭头在视口内不溢出`,geo&&geo.prevInViewport&&geo.nextInViewport);
  // 功能仍正常
  await p.locator('button[aria-label="下一批故事"]').click();await p.waitForTimeout(500);
  const pageTxt=await p.evaluate(()=>document.body.innerText.match(/\d+ \/ \d+/)?.[0]||'');
  ck(`[${tag}] 点右箭头翻页(2/6)`,pageTxt==='2 / 6',pageTxt);
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-两侧箭头.png`)});
  await b.close();
}
(async()=>{
  console.log('\n===== 轮播箭头两侧定位验收 =====\n');
  await run({width:1440,height:1000},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
