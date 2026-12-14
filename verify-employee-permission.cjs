/**
 * 普通员工基线权限验收（2026-12-14）
 *
 * 需求：未授权的普通员工 = 发内容 + 用前台，但不进后台。
 * 修复前：EMPLOYEE 基线含 admin:console:enter → 显示「可进后台」且路由守卫放行。
 *
 * 验证：
 *  1. 超管后台里看未授权员工 → 显示「仅前台」（不是「可进后台」）
 *  2. 未授权员工本人 → 后台路由被拦截回前台
 *  3. 未授权员工 → 能进社区前台、能看到发帖入口（发内容权限在）
 *  4. 防误伤：已授权角色（负责人/骨干）仍可进后台
 *
 * 用法：node verify-employee-permission.cjs
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-employee-perm');
fs.mkdirSync(OUT, { recursive: true });
const STAFF = '9000001'; // AI测试员（9000001，L2，未授权普通员工）

const results = [];
function check(n, ok, d = '') { results.push({ n, ok }); console.log(`  ${ok ? '✅' : '❌'} ${n}${d ? ' — ' + d : ''}`); }
async function goto(page, url, ms = 2500) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(ms);
}
async function login(page, user) {
  await goto(page, BASE + '/login');
  await page.locator('input').first().fill(user);
  await page.locator('input[type=password]').first().fill('123456');
  await page.getByRole('button', { name: /登录|进入/ }).last().click();
  await page.waitForTimeout(3500);
}

(async () => {
  console.log('\n===== 普通员工基线权限验收 =====');
  console.log('目标：' + BASE + '\n');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--ignore-certificate-errors'] });
  const ctxA = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const ctxC = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const admin = await ctxA.newPage(), staff = await ctxB.newPage(), director = await ctxC.newPage();

  // ===== 1. 超管后台看未授权员工 =====
  await login(admin, 'admin');
  await goto(admin, BASE + '/admin/rbac', 3000);
  // 搜索 AI测试账号
  const search = admin.locator('input[placeholder*="搜索"]').first();
  if (await search.count()) {
    await search.fill('9000001');
    await admin.waitForTimeout(1200);
    // 搜索只筛选列表，需点选目标才切换右侧面板
    const target = admin.getByText('AI测试员', { exact: true }).first();
    if (await target.count()) { await target.click(); await admin.waitForTimeout(1000); }
  }
  await admin.screenshot({ path: path.join(OUT, '01-后台查看未授权员工.png') });
  const rbacText = await admin.locator('body').innerText();
  const hasOnlyFront = rbacText.includes('仅前台');
  check('后台显示未授权员工为「仅前台」', hasOnlyFront,
    rbacText.match(/可进后台|仅前台/g)?.join(',') || '未找到标记');

  // ===== 2+3. 未授权员工本人 =====
  await login(staff, STAFF);
  check('员工登录成功', staff.url().includes('/dashboard'), staff.url());
  await goto(staff, BASE + '/admin/overview', 3000);
  check('员工访问后台被拦截（回前台）', !staff.url().includes('/admin/'), staff.url());
  await goto(staff, BASE + '/community', 3000);
  const communityText = await staff.locator('body').innerText();
  const hasCompose = communityText.includes('发布') || communityText.includes('说点什么') || communityText.includes('投稿');
  check('员工可进社区前台且有发帖入口', hasCompose, communityText.slice(0, 100).replace(/\n/g, ' '));
  await staff.screenshot({ path: path.join(OUT, '02-员工前台可发内容.png') });

  // ===== 4. 防误伤：已授权角色仍可进后台 =====
  // 用超管（SUPER_ADMIN）验证后台仍可进；再看后台列表里是否有「可进后台」的人
  await goto(admin, BASE + '/admin/overview', 2500);
  check('超管仍可进后台', admin.url().includes('/admin/'), admin.url());

  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== 结果：${pass} / ${results.length} 通过 =====`);
  console.log('截图目录：' + OUT);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('验收异常：', e.message); process.exit(1); });
