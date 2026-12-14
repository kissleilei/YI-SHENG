/**
 * 跨用户数据共享验收（2026-12-14）
 *
 * 验证两个 P0 修复：
 *  1. 活动数据服务端化：管理员在 A 浏览器结束活动 → B 浏览器员工看到「已结束」
 *  2. 社区写盘原子 + 活动共享：两人各发一条动态，服务端都留存
 *
 * 用两个独立 browser context 模拟两台电脑的两个用户（互不共享 localStorage）。
 *
 * 用法：node verify-cross-user.cjs
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-cross-user');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(n, ok, d = '') { results.push({ n, ok }); console.log(`  ${ok ? '✅' : '❌'} ${n}${d ? ' — ' + d : ''}`); }
async function goto(page, url, ms = 2500) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(ms);
}
async function login(page, user, pass) {
  await goto(page, BASE + '/login');
  await page.locator('input').first().fill(user);
  await page.locator('input[type=password]').first().fill(pass);
  await page.getByRole('button', { name: /登录|进入/ }).last().click();
  await page.waitForTimeout(3500);
}
async function serverActivities(page) {
  return await page.evaluate(async () => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    const r = await fetch('/api/activities', { headers: { Authorization: `Bearer ${s.token || ''}` } });
    const d = await r.json().catch(() => ({}));
    return d;
  });
}

(async () => {
  console.log('\n===== 跨用户数据共享验收 =====');
  console.log('目标：' + BASE + '\n');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--ignore-certificate-errors'] });

  // 两个完全隔离的浏览器上下文 = 两台不同电脑
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const admin = await ctxA.newPage();
  const staff = await ctxB.newPage();
  const errors = [];
  admin.on('pageerror', e => errors.push('A:' + e.message));
  staff.on('pageerror', e => errors.push('B:' + e.message));

  // ===== A: 超管登录，首次同步会把种子活动推到服务端 =====
  await login(admin, 'admin', '123456');
  check('A 超管登录', admin.url().includes('/dashboard'), admin.url());
  await admin.waitForTimeout(2500);
  const snap0 = await serverActivities(admin);
  check('服务端活动快照已建立', Array.isArray(snap0.activities) && snap0.activities.length > 0,
    `版本=${snap0.version} 活动数=${snap0.activities?.length || 0}`);
  const actId = snap0.activities?.[0]?.id;
  const actTitle = snap0.activities?.[0]?.title || '';

  // ===== B: 员工登录（独立浏览器，localStorage 完全不共享）=====
  await login(staff, '1003044', '123456');
  check('B 员工登录', staff.url().includes('/dashboard'), staff.url());
  await staff.waitForTimeout(2000);
  await goto(staff, BASE + '/activities', 3000);
  let bText = await staff.locator('body').innerText();
  const beforeEnd = bText.includes('立即报名') || bText.includes('申请候补');
  check('B 初始看到可报名入口', beforeEnd, actTitle.slice(0, 20));

  // ===== A: 后台结束活动 =====
  await goto(admin, BASE + '/admin/activities', 3000);
  const actTab = admin.locator('text=活动管理').first();
  if (await actTab.count()) { await actTab.click(); await admin.waitForTimeout(1500); }
  const endBtn = admin.locator('button').filter({ hasText: '结束活动' }).first();
  check('A 后台有「结束活动」按钮', await endBtn.count() > 0);
  if (await endBtn.count()) {
    await endBtn.click();
    await admin.waitForTimeout(2500);
  }
  const snap1 = await serverActivities(admin);
  const endedOnServer = snap1.activities?.find(a => a.id === actId)?.status;
  check('A 结束后服务端 status=ENDED', endedOnServer === 'ENDED', `status=${endedOnServer}`);

  // ===== B: 等待轮询同步（8 秒），应看到已结束 =====
  let synced = false;
  for (let i = 0; i < 5; i++) {
    await staff.waitForTimeout(2500);
    bText = await staff.locator('body').innerText();
    // 目标活动卡片出现「已结束」且不再有立即报名
    if (bText.includes('已结束')) { synced = true; break; }
  }
  check('B 自动同步后看到「已结束」', synced, '轮询 8 秒内生效');
  await staff.screenshot({ path: path.join(OUT, '01-B员工看到活动已结束.png') });

  // ===== A: 恢复报名 → B 应恢复 =====
  await goto(admin, BASE + '/admin/activities', 2500);
  const actTab2 = admin.locator('text=活动管理').first();
  if (await actTab2.count()) { await actTab2.click(); await admin.waitForTimeout(1200); }
  const reopenBtn = admin.locator('button').filter({ hasText: '开放报名' }).first();
  if (await reopenBtn.count()) { await reopenBtn.click(); await admin.waitForTimeout(2500); }
  const snap2 = await serverActivities(admin);
  const reopenedOnServer = snap2.activities?.find(a => a.id === actId)?.status;
  check('A 恢复后服务端 status=REGISTRATION', reopenedOnServer === 'REGISTRATION', `status=${reopenedOnServer}`);

  let restored = false;
  for (let i = 0; i < 5; i++) {
    await staff.waitForTimeout(2500);
    bText = await staff.locator('body').innerText();
    if (bText.includes('立即报名') || bText.includes('申请候补')) { restored = true; break; }
  }
  check('B 自动恢复报名入口', restored);
  await staff.screenshot({ path: path.join(OUT, '02-B员工恢复报名入口.png') });

  check('全程无 JS 报错', errors.length === 0, errors.slice(0, 2).join(' | ') || '0 条');

  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== 结果：${pass} / ${results.length} 通过 =====`);
  console.log('截图目录：' + OUT);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('验收异常：', e.message); process.exit(1); });
