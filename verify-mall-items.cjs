/**
 * 积分商城礼品替换验收（L2 双视口 2026-12-16）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path=require('path'),fs=require('fs');
const BASE='https://10.10.3.7/YI-SHENG';
const OUT=path.resolve(__dirname,'shots-mall-items');fs.mkdirSync(OUT,{recursive:true});
const EXPECT=[['周边开瓶器',1680],['自动闭合收纳袋',1950],['手提袋',2180],['精品笔记本',2680],['手工咖啡',2980],['折叠伞',3480],['艾灸锤',3750],['午休 U 型枕',4080],['桌面小风扇',4560],['雨伞',4880],['洗浴旅行套装',5570],['玻璃餐具 6 件套',5890],['专属文化纪念品',7880],['保温杯',9800],['充电宝',13800],['公司月卡停车券',14800],['智能手环',17800],['筋膜枪',19800],['品牌拉杆箱',29800]];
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
  await p.goto(BASE+'/mall',{waitUntil:'domcontentloaded',timeout:90000});await p.waitForTimeout(3500);
  // 验证页面实际展示（首次访问无 v3 快照，store 走默认 INITIAL_MALL_ITEMS）
  const pageText=await p.evaluate(()=>document.body.innerText);
  let okCount=0;
  for(const [title] of EXPECT){ if(pageText.includes(title)) okCount++; else console.log('    页面缺: '+title); }
  ck(`[${tag}] 19个礼品名称全部展示`,okCount===19,`展示=${okCount}/19`);
  const oldNames=['机械键盘','全天带薪文化充电休假券','定制哑光不锈钢','模块化商务通勤','面对面咖啡午餐','畅饮周卡','地下车库全天免费停车'];
  const oldFound=oldNames.filter(n=>pageText.includes(n));
  ck(`[${tag}] 旧礼品已清除`,oldFound.length===0,`残留=${oldFound.join('、')}`);
  ck(`[${tag}] 无JS报错`,errs.length===0,errs.slice(0,1).join('')||'0条');
  await p.screenshot({path:path.join(OUT,`${tag}-礼品替换.png`)});
  await b.close();
}
(async()=>{
  console.log('\n===== 积分商城礼品替换验收 =====\n');
  await run({width:1440,height:1000},'desktop');
  await run({width:390,height:844},'mobile');
  const pass=results.filter(r=>r.ok).length;
  console.log(`\n===== 结果：${pass}/${results.length} 通过 =====\n截图：${OUT}`);
  process.exit(pass===results.length?0:1);
})().catch(e=>{console.error('异常',e.message);process.exit(1)});
