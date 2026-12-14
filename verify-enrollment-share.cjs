/**
 * 报名人数跨用户共享验收（2026-12-14）
 *
 * 验证活动服务端化后：员工报名 → 服务端人数变化 → 其他用户/管理员可见。
 * 两个独立 browser context 模拟两台电脑。
 *
 * 用法：node verify-enrollment-share.cjs
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');

const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const EMP = '1004601'; // 用固定测试员工；其个人报名态在浏览器本地，每次新 context 都是干净的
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
  // 关掉新人改密引导（点跳过），避免遮挡后续点击
  const skip = page.getByText('跳过，24 小时内不再提醒', { exact: false });
  if (await skip.count()) { await skip.first().click(); await page.waitForTimeout(700); }
}
async function serverCounts(page) {
  await goto(page, BASE + '/dashboard', 700);
  return await page.evaluate(async () => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    const r = await fetch('/api/activities', { headers: { Authorization: `Bearer ${s.token || ''}` } });
    const d = await r.json().catch(() => ({}));
    const out = {};
    (d.activities || []).forEach(a => { out[a.id] = a.enrolledCount; });
    return out;
  });
}

(async () => {
  console.log('\n===== 报名人数跨用户共享验收 =====');
  console.log('目标：' + BASE + '\n');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--ignore-certificate-errors'] });
  const ctxA = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const admin = await ctxA.newPage(), staff = await ctxB.newPage();

  await login(admin, 'admin');
  const before = await serverCounts(admin);
  check('读取服务端报名数', Object.keys(before).length > 0, JSON.stringify(before));

  await login(staff, EMP);
  await goto(staff, BASE + '/activities', 2500);
  const enrollBtn = staff.getByRole('button', { name: '立即报名' }).first();
  check('员工看到报名按钮', await enrollBtn.count() > 0);
  await enrollBtn.click();
  await staff.waitForTimeout(1200);
  const submit = staff.locator('.n-modal button').filter({ hasText: '提交报名' }).first();
  check('报名弹窗可提交', await submit.count() > 0);
  if (await submit.count()) { await submit.click(); await staff.waitForTimeout(2500); }

  const after = await serverCounts(admin);
  const changed = Object.keys(before).filter(id => after[id] === before[id] + 1);
  check('报名后服务端某活动人数 +1', changed.length === 1,
    `变化=${changed.join(',')} | ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
  console.log('  （测试产生的 1 人增量将由清理脚本恢复）');

  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== 结果：${pass} / ${results.length} 通过 =====`);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('验收异常：', e.message); process.exit(1); });
