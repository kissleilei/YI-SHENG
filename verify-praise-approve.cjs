/**
 * 先审后发闭环验收（2026-12-19）
 * 超管后台审核通过 PENDING 卡 → 卡变 NORMAL + pointSettled（幂等标记）
 * 使用服务端 communityStore 中已存在的 PENDING 卡（测试账号送出）。
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');
const BASE = 'http://127.0.0.1:3010/YI-SHENG';
const OUT = path.resolve(__dirname, 'shots-praise-five');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
function check(n, ok, d = '') { results.push({ n, ok }); console.log(`  ${ok ? '✅' : '❌'} ${n}${d ? ' — ' + d : ''}`); }
async function goto(p, u, ms = 2000) { await p.goto(u, { waitUntil: 'domcontentloaded', timeout: 90000 }); await p.waitForTimeout(ms); }
async function login(p, account, pass) {
  await goto(p, BASE + '/login', 1200);
  await p.locator('input').first().fill(account);
  await p.locator('input[type=password]').first().fill(pass);
  await p.getByRole('button', { name: /登录|进入/ }).last().click();
  await p.waitForTimeout(3000);
  const skip = p.getByRole('button', { name: /跳过/ }).first();
  if (await skip.count() && await skip.isVisible().catch(() => false)) { await skip.click(); await p.waitForTimeout(500); }
}

(async () => {
  console.log('\n===== 先审后发闭环验收 =====');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await login(page, 'admin', '123456');
  // 公网演示站同浏览器场景：admin 浏览器 localStorage 里需有 sender 的积分副本，
  // 审核结算才能扣赠分。注入测试账号 sender 积分，模拟"同浏览器先送卡再审核"。
  await page.evaluate(() => {
    const senderId = 'usr_5cbfd406';
    localStorage.setItem('yisheng_point_v2_v2:' + senderId, JSON.stringify({
      userId: senderId, balance: 1000, frozen: 0, totalEarned: 1000, totalSpent: 0
    }));
  });

  // 后台：内容治理 → 夸夸墙审核 → 待审核
  await goto(page, BASE + '/admin/content', 2500);
  const praiseTab = page.getByRole('button', { name: /夸夸墙审核/ }).first();
  check('后台存在夸夸墙审核 Tab', await praiseTab.count() > 0);
  if (await praiseTab.count()) { await praiseTab.click(); await page.waitForTimeout(1200); }
  // 待审筛选
  const pendingFilter = page.getByRole('button', { name: /待审核/ }).first();
  if (await pendingFilter.count()) { await pendingFilter.click(); await page.waitForTimeout(800); }

  const pendingCount = await page.evaluate(async () => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    const r = await fetch('/api/community/state', { headers: { Authorization: `Bearer ${s.token || ''}` } });
    const d = await r.json().catch(() => ({}));
    return (d.praiseCards || []).filter(c => c.status === 'PENDING').length;
  });
  check('服务端存在待审卡', pendingCount >= 1, `PENDING=${pendingCount}`);
  const bodyBefore = await page.locator('body').innerText();
  check('后台可见待审卡内容', /自动化测试：感谢你的出色协作/.test(bodyBefore));
  await page.screenshot({ path: path.join(OUT, '07-闭环-待审列表.png') });

  // 找到「自动化测试：感谢你的出色协作」卡，点其「审核通过」
  const cardText = '自动化测试：感谢你的出色协作';
  const approveBtn = page.locator('div').filter({ hasText: cardText }).last().getByRole('button', { name: /审核通过/ }).first();
  check('待审卡有「审核通过」按钮', await approveBtn.count() > 0);
  if (await approveBtn.count()) {
    await approveBtn.click(); await page.waitForTimeout(600);
    // 确认弹窗
    const modalText = await page.locator('.n-modal:visible').first().innerText().catch(() => '');
    check('弹出审核确认框', /审核|通过|确认/.test(modalText), modalText.slice(0,60));
    await page.screenshot({ path: path.join(OUT, '08-闭环-审核确认.png') });
    const confirmBtn = page.locator('.n-modal:visible').first().getByRole('button', { name: /确认已通过|确认通过/ }).first();
    check('找到确认审核按钮', await confirmBtn.count() > 0);
    if (await confirmBtn.count()) await confirmBtn.click();
    await page.waitForTimeout(2500);
  }

  // 验证服务端卡片状态 + pointSettled
  const after = await page.evaluate(async () => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    const r = await fetch('/api/community/state', { headers: { Authorization: `Bearer ${s.token || ''}` } });
    const d = await r.json().catch(() => ({}));
    const t = (d.praiseCards || []).find(c => (c.message || '').includes('自动化测试：感谢你的出色协作'));
    return { status: t?.status, settled: t?.pointSettled === true, moderateNote: t?.moderateNote };
  });
  check('审核通过后卡状态变 NORMAL', after.status === 'NORMAL', `status=${after.status}`);
  check('审核通过标记 pointSettled（幂等防重复发分）', after.settled, `settled=${after.settled}`);
  await page.screenshot({ path: path.join(OUT, '09-闭环-审核通过结果.png') });

  check('无 JS 报错', errors.length === 0, errors.slice(0, 3).join(' | ') || '0 条');
  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== 结果：${pass} / ${results.length} 通过 =====`);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('验收异常：', e.stack || e.message); process.exit(1); });
