/**
 * 先审后发通过后前台可见验收（2026-12-14）
 *
 * 问题：后台审核通过只改任务状态，从未把内容发布到社区 feed，
 *       导致「后台已通过、前台看不到」。
 *
 * 验收：超管登录 → /admin/moderation → 选 PRE_REVIEW 任务 → 通过放行
 *       → 验证帖子写入服务端 communityStore → 员工浏览器看到该帖
 *
 * 用法：node verify-moderation-publish.cjs
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-moderation');
fs.mkdirSync(OUT, { recursive: true });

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
async function serverPosts(page) {
  return await page.evaluate(async () => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    const r = await fetch('/api/community/state', { headers: { Authorization: `Bearer ${s.token || ''}` } });
    const d = await r.json().catch(() => ({}));
    return d;
  });
}

(async () => {
  console.log('\n===== 先审后发通过后前台可见验收 =====');
  console.log('目标：' + BASE + '\n');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--ignore-certificate-errors'] });
  const ctxA = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const admin = await ctxA.newPage(), staff = await ctxB.newPage();
  const errors = [];
  admin.on('pageerror', e => errors.push('A:' + e.message));
  staff.on('pageerror', e => errors.push('B:' + e.message));

  await login(admin, 'admin');
  await goto(admin, BASE + '/admin/moderation', 3000);
  const body = await admin.locator('body').innerText();
  check('审核工作台加载', body.includes('审核') || body.includes('风控'), body.slice(0, 60).replace(/\n/g, ' '));

  // 服务端发布前帖子数
  const before = await serverPosts(admin);
  const beforeCount = (before.posts || []).length;
  check('读取服务端帖子数', beforeCount > 0, `posts=${beforeCount}`);

  // 找一条 PRE_REVIEW 待审任务并点通过
  // 任务列表里第一条应是 mod_101（先审后发），点它
  const firstTask = admin.locator('text=新入职首帖').first();
  if (await firstTask.count()) {
    await firstTask.click();
    await admin.waitForTimeout(1200);
  } else {
    // 兜底：点列表第一个待审任务
    const tasks = admin.locator('button').filter({ hasText: /首帖|拼车|待审/ });
    if (await tasks.count()) { await tasks.first().click(); await admin.waitForTimeout(1200); }
  }
  const approveBtn = admin.getByRole('button', { name: /通过放行/ }).first();
  const hasApprove = await approveBtn.count() > 0;
  check('存在「通过放行」按钮', hasApprove);
  if (hasApprove) {
    await approveBtn.click();
    await admin.waitForTimeout(3000);
  }
  await admin.screenshot({ path: path.join(OUT, '01-审核通过.png') });

  // 验证服务端 communityStore 多了帖子
  const after = await serverPosts(admin);
  const afterCount = (after.posts || []).length;
  check('服务端帖子数 +1（内容已发布）', afterCount === beforeCount + 1, `${beforeCount} -> ${afterCount}`);

  // 新帖内容特征
  const allPostsText = JSON.stringify(after.posts || []);
  const published = allPostsText.includes('入职第一周') || allPostsText.includes('自动化脚本');
  check('新帖含待审内容', published, allPostsText.includes('mod_101') ? '含任务标记' : '按正文匹配');

  // B 员工浏览器看到
  await login(staff, '1004601');
  await goto(staff, BASE + '/community', 3000);
  const staffBody = await staff.locator('body').innerText();
  check('员工在社区看到通过的帖子', staffBody.includes('入职第一周') || staffBody.includes('前端工程') || staffBody.includes('自动化脚本'),
    staffBody.slice(0, 100).replace(/\n/g, ' '));
  await staff.screenshot({ path: path.join(OUT, '02-员工看到已发布帖子.png') });

  check('无 JS 报错', errors.length === 0, errors.slice(0, 2).join(' | ') || '0 条');

  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== 结果：${pass} / ${results.length} 通过 =====`);
  console.log('截图目录：' + OUT);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('验收异常：', e.message); process.exit(1); });
