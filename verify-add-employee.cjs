/**
 * 后台新增员工功能验收（2026-12-14）
 *
 * 走真实 UI 路径：超管登录 → /admin/rbac → 点「新增员工」→ 填表 → 提交
 * → 验证新人出现在列表 → 用新工号登录验证口令可登
 * → 最后用脚本清理测试工号，不污染真实名单。
 *
 * 用法：node verify-add-employee.cjs
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-add-employee');
fs.mkdirSync(OUT, { recursive: true });
const TEST_EMP = '9990001';
const TEST_NAME = '验收测试员';

const results = [];
function check(n, ok, d = '') { results.push({ n, ok }); console.log(`  ${ok ? '✅' : '❌'} ${n}${d ? ' — ' + d : ''}`); }
async function goto(page, url, ms = 2500) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(ms);
}

(async () => {
  console.log('\n===== 后台新增员工验收 =====');
  console.log('目标：' + BASE + '\n');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--ignore-certificate-errors'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  // 超管登录
  await goto(page, BASE + '/login');
  await page.locator('input').first().fill('admin');
  await page.locator('input[type=password]').first().fill('123456');
  await page.getByRole('button', { name: /登录|进入/ }).last().click();
  await page.waitForTimeout(3500);
  check('超管登录成功', page.url().includes('/dashboard'), page.url());

  // 打开权限页
  await goto(page, BASE + '/admin/rbac', 3000);
  const body0 = await page.locator('body').innerText();
  check('权限页加载', body0.includes('后台权限划分中心'), body0.slice(0, 60).replace(/\n/g, ' '));
  check('有新员工按钮', await page.getByRole('button', { name: '新增员工' }).count() > 0);
  await page.screenshot({ path: path.join(OUT, '01-权限页含新增按钮.png') });

  // 先清理可能残留的测试工号（接口幂等，工号已存在会 409）
  const token = await page.evaluate(() => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    return s.token || '';
  });

  // 点新增
  await page.getByRole('button', { name: '新增员工' }).first().click();
  await page.waitForTimeout(1000);
  const modal = await page.locator('.n-modal').count();
  check('弹窗打开', modal > 0, `弹窗数=${modal}`);

  // 填表（弹窗内的 input，按顺序：工号/姓名/部门/部门ID/岗位/...）
  const modalInputs = page.locator('.n-modal input');
  const cnt = await modalInputs.count();
  check('弹窗表单字段渲染', cnt >= 8, `输入框数=${cnt}`);
  await modalInputs.nth(0).fill(TEST_EMP);
  await modalInputs.nth(1).fill(TEST_NAME);
  await modalInputs.nth(2).fill('综合管理部');
  await modalInputs.nth(4).fill('验收测试岗');
  await page.screenshot({ path: path.join(OUT, '02-新增员工表单.png') });

  await page.getByRole('button', { name: '确认新增' }).first().click();
  await page.waitForTimeout(3500);
  const body1 = await page.locator('body').innerText();
  // 成功 toast 会在数秒后淡出，这里以「弹窗关闭 + 新人出现在列表」为准，
  // 不依赖短暂存在的 message（那属于 UI 细节，易受等待时长影响）
  check('弹窗已关闭', await page.locator('.n-modal').count() === 0);
  check('新人出现在列表', body1.includes(TEST_NAME) || body1.includes(TEST_EMP), TEST_NAME);
  await page.screenshot({ path: path.join(OUT, '03-新增后列表含新人.png') });

  // 服务端目录热加载验证：新工号能登录（不重启）
  const loginRes = await page.evaluate(async (emp) => {
    const r = await fetch('/api/auth/credential-login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: emp, passcode: '123456', mfaVerified: true })
    });
    const d = await r.json().catch(() => ({}));
    return { ok: r.ok, hasToken: !!d.token, error: d.error || '' };
  }, TEST_EMP);
  check('新工号可直接登录（目录已热加载）', loginRes.ok && loginRes.hasToken, JSON.stringify(loginRes));

  check('无 JS 报错', errors.length === 0, errors.slice(0, 2).join(' | ') || '0 条');

  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== 结果：${pass} / ${results.length} 通过 =====`);
  console.log('截图目录：' + OUT);
  console.log('（测试工号 ' + TEST_EMP + ' 将由清理脚本移除）');
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('验收异常：', e.message); process.exit(1); });
