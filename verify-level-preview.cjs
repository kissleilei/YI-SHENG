/**
 * 成长体系融合预告卡片验收（L2 双视口 2026-12-15）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE=process.env.BASE_URL||'https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,process.env.OUT_DIR||'shots-level-preview');fs.mkdirSync(OUT,{recursive:true});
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
  await login(p);await p.goto(BASE+'/growth',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(2800);
  // 预告卡片存在
  const card=p.locator('section').filter({hasText:'成长体系 · 解锁预告'}).first();
  ck(`[${tag}] 融合预告卡片存在`,await card.count()>0);
  const txt=await p.evaluate(()=>document.body.innerText);
  ck(`[${tag}] 底部独立路线图已移除`,!txt.includes('点击任意等级节点查看'));
  ck(`[${tag}] 左右切换按钮`,txt.includes('上一级')&&txt.includes('下一级'));
  ck(`[${tag}] 无NaN显示`,!txt.includes('NaN'),txt.match(/NaN[^\n]*/)?.[0]||'干净');
  // 点第5级节点（用title匹配）
  const node=p.locator('button[title^="Lv.5"]');
  if(await node.count()){
    await node.click();await p.waitForTimeout(500);
    const t2=await card.innerText();
    ck(`[${tag}] 点击等级节点切换`,t2.includes('领军人物')&&t2.includes('5000 EXP'),t2.match(/Lv\.\d · [^\n]+/)?.[0]||'');
  } else ck(`[${tag}] 点击等级节点切换`,false,'无Lv.5节点');
  // 点下一级按钮
  const nextBtn=p.getByRole('button',{name:'下一级'});
  if(await nextBtn.count()&&await nextBtn.isEnabled()){
    await nextBtn.click();await p.waitForTimeout(500);
    const t3=await card.innerText();
    ck(`[${tag}] 下一级按钮切换`,t3.includes('中流砥柱')&&t3.includes('8000 EXP'),t3.match(/Lv\.\d · [^\n]+/)?.[0]||'');
  } else ck(`[${tag}] 下一级按钮切换`,false,'按钮不可用');
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-成长体系预览.png`)});
  await b.close();
}
(async()=>{
  console.log('\n===== 成长体系融合验收 =====\n目标：'+BASE+'\n');
  await run({width:1440,height:900},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
