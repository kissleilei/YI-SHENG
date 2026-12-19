/**
 * 部署产物(dist)冒烟：夸夸墙独立入口
 * 纯静态站（无后端），用公网演示超管 demo_admin 登录，验证独立入口可达。
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const BASE = 'http://127.0.0.1:3011/YI-SHENG';
const results = [];
function check(n, ok, d = '') { results.push({ n, ok }); console.log(`  ${ok ? '✅' : '❌'} ${n}${d ? ' — ' + d : ''}`); }
async function goto(p, u, ms = 2000) { await p.goto(u, { waitUntil: 'domcontentloaded', timeout: 90000 }); await p.waitForTimeout(ms); }

(async () => {
  console.log('\n===== dist 产物冒烟：夸夸墙独立入口 =====');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await goto(page, BASE + '/login?preview=1', 1500);

  // 公网预览站形态：点演示超管卡片（demo_admin = 第 2 个「点击进入」）
  const enterBtns = page.getByRole('button', { name: /点击进入/ });
  check('dist: 公网预览站显示演示账号卡片', await enterBtns.count() >= 2);
  if (await enterBtns.count() >= 2) {
    await enterBtns.nth(1).click();
    await page.waitForTimeout(2800);
  }
  const skip = page.getByRole('button', { name: /跳过/ }).first();
  if (await skip.count() && await skip.isVisible().catch(() => false)) { await skip.click(); await page.waitForTimeout(600); }

  // 直接访问独立入口路由
  await goto(page, BASE + '/admin/praise', 2800);
  const body = await page.locator('body').innerText();
  check('dist: 独立页标题「夸夸墙管理」', /夸夸墙管理/.test(body));
  check('dist: 显示先审后发开关', /先审后发/.test(body));
  check('dist: 显示待审概览条', /待审核的夸夸卡|张夸夸卡待审核/.test(body));
  check('dist: 侧栏独立菜单存在', await page.getByText('夸夸墙管理', { exact: true }).count() > 0);
  check('dist: 无 JS 报错', errors.length === 0, errors.slice(0, 3).join(' | ') || '0 条');

  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== dist 结果：${pass} / ${results.length} 通过 =====`);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('冒烟异常:', e); process.exit(1); });
