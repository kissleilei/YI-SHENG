/**
 * 企业故事轮播验收（L2 双视口 2026-12-16）
 * ①一页2张+左右箭头 ②模块位于分类导航下方
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'shots-carousel');fs.mkdirSync(OUT,{recursive:true});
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
  const info=await p.evaluate(()=>{
    const nav=document.querySelector('.bg-white.p-1\\.5');
    const storySection=Array.from(document.querySelectorAll('section')).find(e=>e.querySelector('h3')?.textContent?.includes('企业故事'));
    const cards=storySection?storySection.querySelectorAll('.grid > .bg-white').length:0;
    const pageText=storySection?.innerText.match(/共 \d+ 篇 · \d+ \/ \d+/)?.[0]||'';
    // 位置：storySection 是否在 nav 之后
    let afterNav=false;
    if(nav&&storySection){const cmp=nav.compareDocumentPosition(storySection); afterNav=!!(cmp&Node.DOCUMENT_POSITION_FOLLOWING);}
    const firstTitle=storySection?.querySelector('.grid h3')?.textContent||'';
    return {afterNav,cards,pageText,firstTitle,
      prevBtn:!!storySection?.querySelector('button[aria-label="上一批故事"]'),
      nextBtn:!!storySection?.querySelector('button[aria-label="下一批故事"]')};
  });
  ck(`[${tag}] 模块位于分类导航下方`,info.afterNav);
  ck(`[${tag}] 一页显示2张卡片`,info.cards===2,`实际=${info.cards}`);
  ck(`[${tag}] 页码指示`,info.pageText.includes('1 / 6'),info.pageText);
  ck(`[${tag}] 左右箭头按钮存在`,info.prevBtn&&info.nextBtn);
  ck(`[${tag}] 第一页显示前2篇`,info.firstTitle==='暴雨夜里的 20 分钟异地双活奇迹',info.firstTitle);
  // 点下一页
  const next=p.locator('button[aria-label="下一批故事"]');
  await next.click();await p.waitForTimeout(600);
  const info2=await p.evaluate(()=>{
    const storySection=Array.from(document.querySelectorAll('section')).find(e=>e.querySelector('h3')?.textContent?.includes('企业故事'));
    return {firstTitle:storySection?.querySelector('.grid h3')?.textContent||'',page:storySection?.innerText.match(/\d+ \/ \d+/)?.[0]||''};
  });
  ck(`[${tag}] 点右箭头切到第2页(第2页=sty_3凌晨两点)`,info2.firstTitle.includes('凌晨两点')&&(info2.page==='2 / 6'),`${info2.firstTitle.slice(0,12)} ${info2.page}`);
  // 回第一页
  const prev=p.locator('button[aria-label="上一批故事"]');
  await prev.click();await p.waitForTimeout(600);
  const back=await p.evaluate(()=>{
    const storySection=Array.from(document.querySelectorAll('section')).find(e=>e.querySelector('h3')?.textContent?.includes('企业故事'));
    return storySection?.innerText.match(/\d+ \/ \d+/)?.[0]||'';
  });
  ck(`[${tag}] 左箭头切回第1页`,back==='1 / 6',back);
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  if(tag==='desktop') await p.screenshot({path:path.join(OUT,'desktop-轮播.png')});
  await b.close();
}
(async()=>{
  console.log('\n===== 企业故事轮播验收 =====\n');
  await run({width:1440,height:1000},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
