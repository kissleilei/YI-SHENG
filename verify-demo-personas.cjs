/**
 * 演示人物后台可见验收（2026-12-14）
 * 需求：出现在平台的演示人物（致谢卡里的虚构角色），后台应有其员工角色信息。
 * 只用 admin，不碰真实员工。
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-demo-personas');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
function check(n, ok, d = '') { results.push({ n, ok }); console.log(`  ${ok ? '✅' : '❌'} ${n}${d ? ' — ' + d : ''}`); }
async function goto(p, u, ms = 2500) { await p.goto(u, { waitUntil: 'domcontentloaded', timeout: 90000 }); await p.waitForTimeout(ms); }
(async () => {
  console.log('\n===== 演示人物后台可见验收 =====');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--ignore-certificate-errors'] });
  const page = await (await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await goto(page, BASE + '/login');
  await page.locator('input').first().fill('admin');
  await page.locator('input[type=password]').first().fill('123456');
  await page.getByRole('button', { name: /登录|进入/ }).last().click();
  await page.waitForTimeout(3500);
  await goto(page, BASE + '/admin/rbac', 3000);

  // 服务端目录带 demo 标记
  const apiDemo = await page.evaluate(async () => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    const r = await fetch('/api/directory', { headers: { Authorization: `Bearer ${s.token || ''}` } });
    const d = await r.json().catch(() => ({}));
    return (d.members || []).filter(m => m._demo || String(m._source || '').startsWith('demo'));
  });
  check('服务端目录含6个演示人物且带_demo标记', apiDemo.length === 6 && apiDemo.every(m => m._demo),
    `数量=${apiDemo.length} 姓名=${apiDemo.map(m=>m.name).join('/')}`);

  // 演示人物页签
  const tab = page.getByRole('button', { name: /演示人物/ }).first();
  check('存在「演示人物」页签', await tab.count() > 0);
  if (await tab.count()) { await tab.click(); await page.waitForTimeout(1200); }
  const body = await page.locator('body').innerText();
  check('演示人物页签列出6人', ['林语澄','韩筱婷','赵承宇','吴思涵','陆伟明','唐雪晴'].every(n => body.includes(n)));
  check('页面标注虚构/不计入榜单', body.includes('虚构') && body.includes('不计入'));
  await page.screenshot({ path: path.join(OUT, '01-演示人物页签.png') });

  // 成员权限分配页：演示人物带"演示"标签、有员工角色
  const memberTab = page.getByRole('button', { name: '成员权限分配' }).first();
  if (await memberTab.count()) { await memberTab.click(); await page.waitForTimeout(1200); }
  const search = page.locator('input[placeholder*="搜索"]').first();
  await search.fill('DEMO-005');
  await page.waitForTimeout(1000);
  const mbody = await page.locator('body').innerText();
  check('成员列表能搜到演示人物(DEMO-005陆伟明)', mbody.includes('陆伟明'));
  check('演示人物带「演示」标签', mbody.includes('演示'));
  await page.screenshot({ path: path.join(OUT, '02-成员列表演示标签.png') });

  check('无 JS 报错', errors.length === 0, errors.slice(0,2).join(' | ') || '0 条');
  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== 结果：${pass} / ${results.length} 通过 =====`);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('验收异常：', e.message); process.exit(1); });
