/**
 * 夸夸卡五问验收（2026-12-19）
 * 覆盖：1)员工识别 2)每周只送1张 3)先审后发+审核结算 4)超管角色 5)积分流水真实展示
 * 本地服务：http://localhost:3010/YI-SHENG （ENABLE_TEST_LOGIN=true）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3010/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-praise-five');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
function check(n, ok, d = '') { results.push({ n, ok }); console.log(`  ${ok ? '✅' : '❌'} ${n}${d ? ' — ' + d : ''}`); }
async function goto(p, u, ms = 2000) { await p.goto(u, { waitUntil: 'domcontentloaded', timeout: 90000 }); await p.waitForTimeout(ms); }
async function dismissOnboarding(p) {
  const skip = p.getByRole('button', { name: /跳过|不再提醒/ }).first();
  if (await skip.count() > 0 && await skip.isVisible().catch(() => false)) {
    await skip.click().catch(() => {});
    await p.waitForTimeout(600);
  }
}
async function login(p, account, pass) {
  await goto(p, BASE + '/login');
  await p.locator('input').first().fill(account);
  await p.locator('input[type=password]').first().fill(pass);
  await p.getByRole('button', { name: /登录|进入/ }).last().click();
  await p.waitForTimeout(3500);
  await dismissOnboarding(p);
}

(async () => {
  console.log('\n===== 夸夸卡五问验收 =====');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--ignore-certificate-errors'] });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  // ===== 准备：拦截社区快照，返回干净的夸夸卡列表（隔离每周限制测试）=====
  await ctx.route('**/api/community/state', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ version: 1, updatedAt: '', posts: [], praiseCards: [], comments: {} })
      });
    } else {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, version: 2 }) });
    }
  });
  // ===== 准备：拦截积分快照注入充足积分 + 清空测试账号本地状态 =====
  // 服务端权威快照会覆盖本地积分，故用 route 拦截 GET 注入高余额
  await ctx.route('**/api/points/me', async (route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      const header = req.headers()['authorization'] || '';
      let uid = '9000001';
      try {
        const t = header.replace(/^Bearer\s+/, '');
        const payload = JSON.parse(Buffer.from(t.split('.')[1] || '', 'base64url').toString());
        uid = payload.sub || uid;
      } catch {}
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({
          version: 1,
          state: {
            point: { userId: uid, balance: 1000, frozen: 0, totalEarned: 1000, totalSpent: 0 },
            growth: { userId: uid, level: 3, currentExp: 200, nextLevelExp: 500 },
            flows: [], tasks: [], records: [], quota: {},
            ledger: { entries: [], levelBenefits: [] }
          }
        })
      });
    } else {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ version: 2 }) });
    }
  });
  await login(page, '9000001', '123456');
  await page.evaluate(() => {
    localStorage.removeItem('yisheng_praise_review_v1');
    Object.keys(localStorage).forEach(k => {
      if (/yisheng_praises|point_v2|flows_v2|tasks_v2|exp_ledger|like_time|praise_sent/.test(k)) localStorage.removeItem(k);
    });
  });
  // 本地也写入充足积分，避免首屏读取时序问题（key 是 yisheng_point_v2_v2:{uid}）
  await page.evaluate(() => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    const uid = s.member?.id || 'usr_5cbfd406';
    localStorage.setItem('yisheng_point_v2_v2:' + uid, JSON.stringify({ userId: uid, balance: 1000, frozen: 0, totalEarned: 1000, totalSpent: 0 }));
  });
  // 场景A：强制「发送即展示」（先审后发关闭），确保送卡立即结算流水
  await page.evaluate(async () => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    await fetch('/api/config/praise-review', {
      method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.token || ''}` },
      body: JSON.stringify({ enabled: false })
    }).catch(() => {});
    localStorage.setItem('yisheng_praise_review_v1', 'false');
  });
  await goto(page, BASE + '/community?tab=praise', 2500);

  // 送卡入口：文本是「送文化感谢卡」/「立即写感谢卡」，避免匹配到 tab
  const praiseEntry = page.getByRole('button', { name: /送文化感谢卡|立即写感谢卡/ }).first();
  check('夸夸墙存在送卡入口', await praiseEntry.count() > 0);
  await praiseEntry.click(); await page.waitForTimeout(1000);
  const nameInput = page.locator('input[placeholder*="姓名"]').first();
  check('送卡弹窗打开且有姓名输入框', await nameInput.count() > 0);

  // ===== 问1：员工识别 —— 搜索框能匹配到同事 =====
  if (await nameInput.count()) {
    // 快捷选择区已列出真实同事 = 员工目录识别正常（内网真实姓名 / 公网演示员工）
    const modalText = await page.locator('.n-modal:visible').first().innerText().catch(() => '');
    const hasColleagues = /快捷选择/.test(modalText) && /张其美|李洁雪|张裕|演示员工/.test(modalText);
    check('员工目录识别正常（列出可选同事）', hasColleagues, hasColleagues ? '有真实同事可选' : modalText.slice(0,80));
    // 搜索联想：输入工号应能匹配
    await nameInput.fill('9000001'); await page.waitForTimeout(600);
    const searchText = await page.locator('.n-modal:visible').first().innerText().catch(() => '');
    check('按工号可搜索到员工', /AI测试员|工号 9000001/.test(searchText), searchText.includes('AI测试员') ? '匹配 AI测试员' : '未匹配');
    await page.screenshot({ path: path.join(OUT, '01-员工识别.png') });
    await nameInput.fill('');
  }

  // ===== 问5+问2：发送即展示模式下，送1张后流水变化 + 第2张被拦截 =====
  const beforeFlows = await page.evaluate(() => {
    const k = Object.keys(localStorage).find(x => x.startsWith('yisheng_flows_v2'));
    return k ? (JSON.parse(localStorage.getItem(k) || '[]') || []).length : 0;
  });
  const submitBtn = page.getByRole('button', { name: /确认|发送|送出|送达/ }).last();
  const textArea = page.locator('textarea').first();
  if (await nameInput.count() && await textArea.count()) {
    await nameInput.fill('演示员工01');
    await textArea.fill('自动化测试：感谢你的出色协作！');
    await page.waitForTimeout(300);
    await submitBtn.click(); await page.waitForTimeout(2000);
    const afterSend = await page.evaluate(() => {
      const k = Object.keys(localStorage).find(x => x.startsWith('yisheng_flows_v2'));
      const flows = k ? (JSON.parse(localStorage.getItem(k) || '[]') || []) : [];
      return { count: flows.length, praiseSpend: flows.filter(f => f.source === 'PRAISE_SENT').length };
    });
    check('送卡后积分流水新增 PRAISE_SENT 支出', afterSend.count > beforeFlows && afterSend.praiseSpend >= 1,
      `前=${beforeFlows} 后=${afterSend.count} 送卡流水=${afterSend.praiseSpend}`);
    await page.screenshot({ path: path.join(OUT, '02-送卡后积分流水.png') });
    // 弹窗提交后应自动关闭
    await page.waitForTimeout(400);

    // 再送第2张，应被「每周1张」拦截
    const entry2 = page.getByRole('button', { name: /送文化感谢卡|立即写感谢卡/ }).first();
    if (await entry2.count()) {
      await entry2.click(); await page.waitForTimeout(800);
      const n3 = page.locator('input[placeholder*="姓名"]').first();
      const t3 = page.locator('textarea').first();
      if (await n3.count() && await t3.count()) {
        await n3.fill('演示员工02'); await t3.fill('自动化测试：第二张应被拦截');
        await page.waitForTimeout(300);
        await page.getByRole('button', { name: /确认|发送|送出|送达/ }).last().click();
        await page.waitForTimeout(1200);
        const toast = (await page.locator('.n-message').allTextContents().catch(() => [])).join(' | ');
        check('第2张被「每周1张」拦截', /每周只能送出 1 张|下周再来/.test(toast), toast.slice(0,80));
        await page.screenshot({ path: path.join(OUT, '03-每周限制拦截.png') });
      }
    }
  }

  // ===== 问5：成长中心「积分流水」按钮展示真实 flows =====
  await goto(page, BASE + '/growth', 2500);
  const flowTab = page.getByRole('button', { name: '积分流水' }).last();
  check('成长中心有「积分流水」切换按钮', await flowTab.count() > 0);
  if (await flowTab.count()) {
    await flowTab.click(); await page.waitForTimeout(1000);
    const body = await page.locator('body').innerText();
    check('积分流水视图显示送卡支出记录', /送出夸夸卡|文化感谢卡|PRAISE/.test(body) || /-\s*\d+\s*分/.test(body));
    await page.screenshot({ path: path.join(OUT, '04-成长中心积分流水.png') });
  }

  // ===== 问4：超管角色 —— admin 账号登录是 SUPER_ADMIN =====
  const adminPage = await ctx.newPage();
  adminPage.on('pageerror', e => errors.push('[admin] ' + e.message));
  await login(adminPage, 'admin', '123456');
  const adminRole = await adminPage.evaluate(() => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    return { token: !!s.token, sub: s.member?.id || '', role: s.member?.role || '' };
  });
  check('admin 登录会话有效且角色为 SUPER_ADMIN', adminRole.token && adminRole.role === 'SUPER_ADMIN',
    `sub=${adminRole.sub} role=${adminRole.role}`);
  await goto(adminPage, BASE + '/admin', 2500);
  const adminBody = await adminPage.locator('body').innerText();
  check('超管可进入运营后台', !/无权限|权限不足|访问被拒| denied/.test(adminBody));
  await adminPage.screenshot({ path: path.join(OUT, '05-超管后台.png') });

  // ===== 问4（公网演示站）：demo_admin 卡片登录 = 超管；demo_staff = 普通员工 =====
  const PUBLIC = 'https://kissleilei.github.io/YI-SHENG';
  const demoPage = await ctx.newPage();
  demoPage.on('pageerror', e => errors.push('[demo] ' + e.message));
  await goto(demoPage, PUBLIC + '/login', 2500);
  const adminCard = demoPage.locator('button', { hasText: /超级管理员/ }).first();
  check('公网演示站显示 demo_admin 卡片', await adminCard.count() > 0);
  if (await adminCard.count()) {
    await adminCard.click(); await demoPage.waitForTimeout(2500);
    await dismissOnboarding(demoPage);
    const demoRole = await demoPage.evaluate(() => {
      const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
      return { role: s.member?.role || '', id: s.member?.id || '' };
    });
    check('公网演示站 demo_admin 登录为超级管理员', demoRole.role === 'SUPER_ADMIN',
      `role=${demoRole.role} id=${demoRole.id}`);
    await goto(demoPage, PUBLIC + '/admin', 2000);
    const dB = await demoPage.locator('body').innerText();
    check('公网演示站 demo_admin 可进后台', !/无权限|权限不足|访问被拒/.test(dB));
    await demoPage.screenshot({ path: path.join(OUT, '05b-公网演示站超管.png') });
  }

  // ===== 问3：先审后发 —— 开关服务端化 + 审核通过才结算 =====
  // 用 admin token 打开先审后发
  const cfgPut = await adminPage.evaluate(async () => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    const r = await fetch('/api/config/praise-review', {
      method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.token || ''}` },
      body: JSON.stringify({ enabled: true })
    });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  });
  check('服务端配置接口 PUT 可用', cfgPut.status === 200 && cfgPut.body?.enabled === true,
    `status=${cfgPut.status} enabled=${cfgPut.body?.enabled}`);
  const cfgGet = await adminPage.evaluate(async () => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    const r = await fetch('/api/config/praise-review', { headers: { Authorization: `Bearer ${s.token || ''}` } });
    return await r.json().catch(() => ({}));
  });
  check('服务端配置接口 GET 回读一致', cfgGet?.enabled === true);

  // 员工端同步开关后送卡 → 应进 PENDING，不立即扣积分/写流水
  await goto(page, BASE + '/community?tab=praise', 2000);
  await page.evaluate(async () => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    const r = await fetch('/api/config/praise-review', { headers: { Authorization: `Bearer ${s.token || ''}` } });
    const d = await r.json().catch(() => ({}));
    if (typeof d?.enabled === 'boolean') localStorage.setItem('yisheng_praise_review_v1', JSON.stringify(d.enabled));
  });
  // 清本周送卡标记，允许再送（跨周逻辑用本地时间，这里直接清 praises 里的本周卡）
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find(x => x.startsWith('yisheng_praises'));
    if (k) localStorage.setItem(k, '[]');
  });
  await goto(page, BASE + '/community?tab=praise', 1500);
  const beforePendFlow = await page.evaluate(() => {
    const k = Object.keys(localStorage).find(x => x.startsWith('yisheng_flows_v2'));
    return k ? (JSON.parse(localStorage.getItem(k) || '[]') || []).filter(f => f.source === 'PRAISE_SENT').length : 0;
  });
  const entry3 = page.getByRole('button', { name: /送文化感谢卡|立即写感谢卡/ }).first();
  if (await entry3.count()) {
    await entry3.click(); await page.waitForTimeout(800);
    const n4 = page.locator('input[placeholder*="姓名"]').first();
    const t4 = page.locator('textarea').first();
    if (await n4.count() && await t4.count()) {
      await n4.fill('演示员工03'); await t4.fill('自动化测试：先审后发测试卡');
      await page.waitForTimeout(300);
      await page.getByRole('button', { name: /确认|发送|送出|送达/ }).last().click();
      await page.waitForTimeout(1800);
      const pend = await page.evaluate(() => {
        const k = Object.keys(localStorage).find(x => x.startsWith('yisheng_praises'));
        const cards = k ? (JSON.parse(localStorage.getItem(k) || '[]') || []) : [];
        const fk = Object.keys(localStorage).find(x => x.startsWith('yisheng_flows_v2'));
        const flows = fk ? (JSON.parse(localStorage.getItem(fk) || '[]') || []) : [];
        return {
          pending: cards.filter(c => c.status === 'PENDING').length,
          settled: cards.filter(c => c.pointSettled === true).length,
          praiseFlows: flows.filter(f => f.source === 'PRAISE_SENT').length
        };
      });
      check('先审后发：新卡进入 PENDING', pend.pending >= 1, `PENDING=${pend.pending}`);
      check('先审后发：PENDING 卡不立即结算积分/流水', pend.praiseFlows === beforePendFlow,
        `送前=${beforePendFlow} 送后=${pend.praiseFlows}`);
      await page.screenshot({ path: path.join(OUT, '06-先审后发待审.png') });
    }
  }

  check('无 JS 报错', errors.length === 0, errors.slice(0, 3).join(' | ') || '0 条');
  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== 结果：${pass} / ${results.length} 通过 =====`);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('验收异常：', e.stack || e.message); process.exit(1); });
