/**
 * 意见反馈功能联调验收（L2 双视口 2026-12-16）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'V65-意见反馈功能-验证截图-2026-12-16');
const results=[];
function ck(n,ok,d=''){results.push({n,ok});console.log(`  ${ok?'✅':'❌'} ${n}${d?' — '+d:''}`)}
async function login(p){
 await p.goto(BASE+'/login',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(2000);
 await p.locator('input').first().fill('9000001');await p.locator('input[type=password]').first().fill('123456');
 await p.getByRole('button',{name:/登录|进入/}).last().click();await p.waitForTimeout(4500);
 const skip=p.getByText('跳过，24 小时内不再提醒',{exact:false});if(await skip.count()){await skip.first().click();await p.waitForTimeout(600)}
}
(async()=>{
 const b=await chromium.launch({headless:true,args:['--no-sandbox','--ignore-certificate-errors']});
 for(const [tag,vp] of [['desktop',{width:1440,height:1000}],['mobile',{width:390,height:844}]]){
  const p=await (await b.newContext({ignoreHTTPSErrors:true,viewport:vp,isMobile:tag==='mobile'})).newPage();
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await login(p);
  await p.goto(BASE+'/dashboard',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(3000);
  const fab=p.locator('button[aria-label="意见反馈"]');
  ck(`[${tag}] 悬浮入口显示`,await fab.count()>0);
  const box=await fab.boundingBox();
  ck(`[${tag}] 悬浮在右侧且不遮挡`,box&&box.x>vp.width*0.7,`x=${box?Math.round(box.x):'-'}`);
  await fab.click();await p.waitForTimeout(900);
  const txt=await p.evaluate(()=>document.body.innerText);
  ck(`[${tag}] 弹窗标题与辅助文案`,txt.includes('让平台变得更好')&&txt.includes('持续进步的动力'));
  ck(`[${tag}] 表单字段齐全(类型/标题/意见/截图)`,txt.includes('反馈类型')&&txt.includes('反馈标题')&&txt.includes('具体意见')&&txt.includes('相关截图'));
  ck(`[${tag}] 自动带出反馈人与页面`,txt.includes('反馈人：')&&txt.includes('页面：'));
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-反馈弹窗.png`)});
  await p.close();
 }
 // 后台页（管理员账号：用 adm_001? 用 AI 测管权限——AI 是普通员工403，只验证菜单不可见）
 const p=await (await b.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:1000}})).newPage();
 await login(p);
 await p.goto(BASE+'/admin/feedback',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(3000);
 const adminTxt=await p.evaluate(()=>document.body.innerText);
 ck('[后台] 员工访问管理页无真实数据泄露',!adminTxt.includes('FB-20261216-954D')||adminTxt.includes('暂无')||adminTxt.includes('权限'));
 await p.screenshot({path:path.join(OUT,'admin-员工访问.png')});
 await p.close();
 await b.close();
 const pass=results.filter(r=>r.ok).length;
 console.log(`\n===== 结果：${pass}/${results.length} 通过 =====`);
 process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
