/**
 * 「普通员工」角色卡片验收（2026-12-14）
 *
 * 需求：角色选择区要有一个可勾选的「普通员工」角色卡片，
 *       勾选=降回基线（发内容+用前台，不进后台）。
 * 只用 AI 测试账号 9000001 与管理员 admin，不碰真实员工。
 *
 * 用法：node verify-employee-role-card.cjs
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-employee-role-card');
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
async function selectEmployee(page) {
  const search = page.locator('input[placeholder*="搜索"]').first();
  await search.fill('9000001');
  await page.waitForTimeout(1200);
  const target = page.getByText('AI测试员', { exact: true }).first();
  if (await target.count()) { await target.click(); await page.waitForTimeout(900); }
}

(async () => {
  console.log('\n===== 普通员工角色卡片验收 =====');
  console.log('目标：' + BASE + '\n');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--ignore-certificate-errors'] });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await login(page, 'admin');
  await goto(page, BASE + '/admin/rbac', 3000);
  await selectEmployee(page);

  const body = await page.locator('body').innerText();
  // 1. 角色卡片存在
  check('角色区出现「普通员工」卡片', body.includes('普通员工') && body.includes('基线'));
  // 2. 未勾选任何管理角色 → 仅前台
  check('未授权时状态为「仅前台」', body.includes('仅前台'));
  await page.screenshot({ path: path.join(OUT, '01-角色区含普通员工卡片.png') });

  // 3. 点「部门负责人」→ 可进后台
  const deptHead = page.getByText('部门负责人', { exact: true }).first();
  if (await deptHead.count()) { await deptHead.click(); await page.waitForTimeout(700); }
  let b2 = await page.locator('body').innerText();
  check('勾选管理角色后状态为「可进后台」', b2.includes('可进后台'));

  // 4. 点「普通员工」卡片 → 降回基线，状态变回仅前台
  // 精确定位角色卡片：button 内文本以「普通员工」开头（避开顶部提示文字）
  const empCard = page.locator('button').filter({ hasText: /普通员工/ }).first();
  const empCardText = await empCard.innerText().catch(()=>'');
  console.log('    诊断: 匹配按钮文本=', JSON.stringify(empCardText.slice(0,60)));
  check('普通员工卡片可点击', await empCard.count() > 0);
  if (await empCard.count()) { await empCard.click(); await page.waitForTimeout(1000); }
  let b3 = await page.locator('body').innerText();
  check('点普通员工后状态降回「仅前台」', b3.includes('仅前台') && !b3.includes('可进后台'));
  await page.screenshot({ path: path.join(OUT, '02-点普通员工降回基线.png') });

  check('无 JS 报错', errors.length === 0, errors.slice(0, 2).join(' | ') || '0 条');

  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== 结果：${pass} / ${results.length} 通过 =====`);
  console.log('截图目录：' + OUT);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('验收异常：', e.message); process.exit(1); });
