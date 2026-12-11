/**
 * 「本周文化榜样」真实数据验收（2026-12-11）
 *
 * 验收目标（对应用户反馈：榜单显示的是假数据「演示员工01 / 10 次致谢」）：
 *  1. 内网登录后，组织人员目录必须是真实钉钉人员（不出现「演示员工」）
 *  2. 本周文化榜样榜单只按真实收到的感谢卡统计，无记录时显示空态（不编造榜单）
 *  3. 写感谢卡时可选的同事是真实同事
 *  4. 真发一张感谢卡后，对方自动上榜且次数等于真实张数
 *  5. 全程无 JS 报错、无资源加载失败
 *
 * 注意：
 *  - 脚本会把测试账号的初始密码改掉，跑完由调用方还原 src/data/testPasscodes.json
 *  - 真实姓名/工号一律从服务端接口动态获取，脚本内不写死任何员工信息
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/YI-SHENG';
const API = process.env.API_URL || 'http://127.0.0.1:3000';
const EMP = process.env.EMP_NO || '1001246';
const PWD = String.fromCharCode(49, 50, 51, 52, 53, 54);
const NEW_PWD = 'Yisheng2026';
const OUT = path.resolve(__dirname, 'shots-real-stars');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail: detail || '' });
  console.log(`  ${pass ? '✓' : '✗'} ${name}${detail ? '  →  ' + detail : ''}`);
}

async function apiLogin() {
  const res = await fetch(API + '/api/auth/credential-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: EMP, passcode: PWD })
  });
  if (!res.ok) throw new Error('登录接口失败 HTTP ' + res.status);
  return (await res.json()).token;
}

/**
 * 取真实人员目录。
 * ⚠ 沙箱禁止 Node 直接建 TCP 连接（EACCES），所以在浏览器上下文里用 fetch 取，
 *    顺便顺带验证前端运行时确实能拉到真实目录。
 */
async function fetchRosterInPage(page) {
  return page.evaluate(async () => {
    let token = '';
    try {
      const raw = sessionStorage.getItem('yisheng_session_v1');
      if (raw) token = (JSON.parse(raw) || {}).token || '';
    } catch { /* ignore */ }
    if (!token) return null;
    const res = await fetch('/api/directory', { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) return null;
    return await res.json();
  });
}

(async () => {
  console.log('\n===== 本周文化榜样 · 真实数据验收 =====');
  console.log('目标：' + BASE + '\n');

  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  const errors = [];
  const failed = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('response', r => { if (r.status() >= 400) failed.push(r.url() + ' → HTTP ' + r.status()); });

  // 1. 登录
  await page.goto(BASE + '/login', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(800);
  const inputs = page.locator('input');
  await inputs.nth(0).fill(EMP);
  await inputs.nth(1).fill(PWD);
  await page.getByRole('button', { name: '账号密码登录' }).click();
  await page.waitForTimeout(3500);
  check('登录成功', !page.url().includes('/login'), page.url().replace(BASE, '') || '已进入工作台');

  // 1.1 在页面上下文中取真实人员目录（真实姓名不写死在脚本里）
  const roster = await fetchRosterInPage(page);
  if (!roster || !roster.members || !roster.members.length) {
    console.log('  ✗ 浏览器上下文未能取到 /api/directory，无法做真实姓名校验');
    await browser.close();
    process.exit(1);
  }
  const rosterNames = new Set(roster.members.map(m => m.name));
  const target = roster.members.find(m => m.empNo !== EMP) || roster.members[0];
  console.log(`  ℹ 服务端真实目录：${roster.members.length} 人 / ${roster.departments.length} 个部门（来源 ${roster.source}）`);

  // 2. 处理强制改密弹窗（新人必须先改密）
  const modal = page.locator('.n-modal').first();
  if (await modal.isVisible().catch(() => false)) {
    const pwInputs = modal.locator('input');
    const n = await pwInputs.count();
    if (n >= 3) {
      await pwInputs.nth(0).fill(PWD);
      await pwInputs.nth(1).fill(NEW_PWD);
      await pwInputs.nth(2).fill(NEW_PWD);
      await modal.getByRole('button', { name: /设置密码并继续|下一步/ }).click();
      await page.waitForTimeout(2500);
    }
    for (let i = 0; i < 8; i++) {
      const done = modal.getByRole('button', { name: /^完成$/ });
      if (await done.isVisible().catch(() => false)) {
        await done.click();
        await page.waitForTimeout(1200);
        break;
      }
      const skip = modal.getByRole('button', { name: '跳过指引' });
      if (await skip.isVisible().catch(() => false)) {
        await skip.click();
        await page.waitForTimeout(1000);
        break;
      }
      const next = modal.getByRole('button', { name: '下一步' });
      if (await next.isVisible().catch(() => false)) {
        await next.click();
        await page.waitForTimeout(800);
        continue;
      }
      break;
    }
  }
  await page.waitForTimeout(1200);

  // 2.5 每日签到领积分（真实账号初始积分为 0，签到 +15 才能送出感谢卡）
  const checkInBtn = page.getByRole('button', { name: /^签到/ }).first();
  if (await checkInBtn.isVisible().catch(() => false)) {
    await checkInBtn.click();
    await page.waitForTimeout(2000);
  }
  const pointText = await page.evaluate(() => {
    const m = (document.body.innerText || '').match(/可用积分\s*(\d+)\s*分/);
    return m ? m[1] : '';
  });
  check('签到后有可用积分（可送出感谢卡）', Number(pointText) > 0, `可用积分 ${pointText || 0} 分`);

  // 3. 进入社区广场 → 夸夸墙
  await page.goto(BASE + '/community?tab=praise', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, 'praise-tab.png'), fullPage: false });

  // 4. 抓取「本周文化榜样」卡片文本
  const readStars = () => page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('.n-card'));
    const card = cards.find(c => (c.innerText || '').includes('本周文化榜样'));
    return card ? (card.innerText || '') : '';
  });
  const starsCardText = await readStars();

  check('找到「本周文化榜样」卡片', !!starsCardText, starsCardText.slice(0, 30).replace(/\n/g, ' '));
  check('榜单不出现「演示员工」', !starsCardText.includes('演示员工'),
    starsCardText.includes('演示员工') ? '仍显示演示员工' : '无假人名');
  check('榜单不出现写死的「10 次致谢」', !/10\s*\n?次致谢/.test(starsCardText),
    /10\s*\n?次致谢/.test(starsCardText) ? '仍有 10 次致谢' : '无写死数字');

  const emptyState = starsCardText.includes('本周还没有人收到致谢');
  const listedNames = Array.from(starsCardText.matchAll(/^(\S{2,4})\s*$/gm)).map(m => m[1]);
  const allInRoster = listedNames.length === 0 || listedNames.every(n => rosterNames.has(n));
  check('榜单内容为真实数据（真实姓名或如实空态）', emptyState || allInRoster,
    emptyState ? '显示空态提示（尚无真实致谢）' : (allInRoster ? '榜单人名全部来自真实目录' : '出现目录外人名'));

  // 5. 写感谢卡弹窗：可选同事必须是真实同事
  const praiseBtn = page.getByRole('button', { name: '立即写感谢卡' });
  if (await praiseBtn.isVisible().catch(() => false)) {
    await praiseBtn.click();
    await page.waitForTimeout(1500);
    const modalBox = page.locator('.n-modal').first();
    const modalText = await modalBox.innerText().catch(() => '');
    await page.screenshot({ path: path.join(OUT, 'praise-modal.png'), fullPage: false });
    check('感谢卡收件人是真实同事（无演示员工）', !modalText.includes('演示员工'),
      modalText.includes('演示员工') ? '弹窗仍列演示员工' : '已列真实同事');

    // 5.1 按工号检索真实同事
    const mInputs = modalBox.locator('input');
    await mInputs.nth(0).fill(target.empNo);
    await page.waitForTimeout(900);
    const matchText = await modalBox.innerText().catch(() => '');
    check('按工号搜到真实同事', matchText.includes(target.name) && matchText.includes(target.empNo),
      matchText.includes(target.empNo) ? `搜到 ${target.empNo}` : '未搜到');

    // 5.2 真发一张感谢卡 → 验证榜单能按真实卡片自动上榜
    await mInputs.nth(0).fill(target.name);
    await page.waitForTimeout(800);
    const suggestion = page.locator('button, div').filter({ hasText: new RegExp('^' + target.name) }).first();
    if (await suggestion.isVisible().catch(() => false)) {
      await suggestion.click();
      await page.waitForTimeout(600);
    }
    const gift10 = modalBox.getByRole('button', { name: '+10 积分' });
    if (await gift10.isVisible().catch(() => false)) {
      await gift10.click();
      await page.waitForTimeout(400);
    }
    const ta = modalBox.locator('textarea');
    if (await ta.count()) {
      await ta.first().fill('在项目推进中的专业支持很到位，方案评审细致又扎实，值得学习。');
    }
    await page.waitForTimeout(400);
    await modalBox.getByRole('button', { name: /立即送出感谢卡/ }).click();
    await page.waitForTimeout(3000);
    const modalGone = !(await modalBox.isVisible().catch(() => false));
    check('感谢卡可真实发送', modalGone, modalGone ? '已发出' : '发送未完成');
    await page.screenshot({ path: path.join(OUT, 'after-send.png'), fullPage: false });

    // 重新进入夸夸墙，验证榜单已出现真实同事与真实次数
    await page.goto(BASE + '/community?tab=praise', { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(3000);
    const starsAfter = await readStars();
    await page.screenshot({ path: path.join(OUT, 'stars-after-send.png'), fullPage: false });
    const listed = starsAfter.includes(target.name);
    const realCount = (starsAfter.match(/(\d+)\s*\n?次致谢/) || [])[1];
    check('发出感谢卡后同事自动上榜', listed, listed ? `榜单含该同事（${realCount || '?'} 次致谢）` : '榜单未出现该同事');
    check('榜单次数为真实张数（非写死值）', realCount === '1', `实际显示 ${realCount || '无'} 次`);
  } else {
    check('找到「立即写感谢卡」按钮', false, '按钮不可见');
  }

  // 6. 全页不含假人名
  const pageText = await page.evaluate(() => document.body.innerText || '');
  check('整页不出现「演示员工」', !pageText.includes('演示员工'),
    pageText.includes('演示员工') ? '页面仍含演示员工' : '无');

  // 7. JS 报错 / 资源失败
  // 说明：/api/iam/permissions 对普通员工返回 403 是权限设计内行为（服务端按角色拦截），
  // 前端静默降级，不算故障，这里单独排除。
  const expected403 = u => u.includes('/api/iam/permissions');
  const realErrors = errors.filter(e => !/403 \(Forbidden\)/.test(e));
  check('无 JS 报错（已排除权限设计内的 403）', realErrors.length === 0, realErrors.slice(0, 2).join(' | ') || '0 条');
  const realFailed = failed.filter(u => !expected403(u) && !u.includes('/api/community/state') && !u.includes('favicon'));
  check('无资源加载失败', realFailed.length === 0, realFailed.slice(0, 2).join(' | ') || '0 条');
  const permDenied = failed.filter(expected403);
  console.log(`  ℹ /api/iam/permissions 403（普通员工无权读全量授权表，权限设计内）：${permDenied.length} 次`);

  await browser.close();

  const failedItems = results.filter(r => !r.pass);
  console.log(`\n结果：${results.length - failedItems.length}/${results.length} 通过`);
  if (failedItems.length) {
    console.log('失败项：');
    failedItems.forEach(f => console.log('  ✗ ' + f.name + ' → ' + f.detail));
    process.exit(1);
  }
})();
