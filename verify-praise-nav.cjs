/**
 * 夸夸墙后台独立入口验收（2026-12-19）
 * 1) 侧栏出现独立「夸夸墙管理」菜单（带待审角标）
 * 2) 点击进入 /admin/praise 直达审核台，无需再点 Tab
 * 3) 独立页隐藏另外两个栏目，标题为「夸夸墙管理」
 * 4) 原 /admin/content 三栏目新命名：动态内容 / 话题频道 / 夸夸墙
 * 5) 待审概览条可见、先审后发开关可用
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');
const BASE = 'http://127.0.0.1:3010/YI-SHENG';
const OUT = path.resolve(__dirname, 'V129-夸夸墙后台入口-验证截图-2026-12-19');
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
  console.log('\n===== 夸夸墙后台独立入口验收 =====');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await login(page, 'admin', '123456');

  // === 场景A：独立入口 ===
  await goto(page, BASE + '/admin/praise', 2800);
  const bodyA = await page.locator('body').innerText();

  check('独立页标题为「夸夸墙管理」', /夸夸墙管理/.test(bodyA));
  check('直达审核台：显示先审后发开关', /先审后发/.test(bodyA));
  check('直达审核台：显示待审概览条', /待审核的夸夸卡|张夸夸卡待审核/.test(bodyA));
  check('独立页隐藏「动态内容」栏目', !/动态内容\s*\(/.test(bodyA));
  check('独立页隐藏「话题频道」栏目', !/话题频道\s*\(/.test(bodyA));
  check('独立页显示夸夸墙检索框', /检索发送人|接收人/.test(bodyA));
  await page.screenshot({ path: path.join(OUT, '01-独立入口-夸夸墙管理.png') });

  // 侧栏「夸夸墙管理」菜单存在
  const sideMenu = page.getByText('夸夸墙管理', { exact: true });
  check('侧栏存在独立「夸夸墙管理」菜单', await sideMenu.count() > 0);
  check('URL 停在 /admin/praise', /\/admin\/praise/.test(page.url()), page.url());

  // === 场景B：从侧栏点击进入（模拟管理员导航） ===
  await goto(page, BASE + '/admin/overview', 2000);
  const menuLink = page.getByText('夸夸墙管理', { exact: true }).first();
  if (await menuLink.count()) {
    await menuLink.click();
    await page.waitForTimeout(2200);
    check('点击侧栏菜单跳转到 /admin/praise', /\/admin\/praise/.test(page.url()), page.url());
    check('跳转后看到夸夸墙审核内容', /先审后发/.test(await page.locator('body').innerText()));
  } else {
    check('点击侧栏菜单跳转到 /admin/praise', false, '菜单未找到');
  }

  // === 场景C：原内容页三栏目新命名 ===
  await goto(page, BASE + '/admin/content', 2500);
  const bodyC = await page.locator('body').innerText();
  check('内容页栏目「动态内容」', /动态内容\s*\(/.test(bodyC));
  check('内容页栏目「话题频道」', /话题频道\s*\(/.test(bodyC));
  check('内容页栏目「夸夸墙」', /夸夸墙\s*\(/.test(bodyC));
  check('旧命名「内容池治理」已移除', !/内容池治理/.test(bodyC));
  check('旧命名「话题与同义词」已移除', !/话题与同义词/.test(bodyC));
  await page.screenshot({ path: path.join(OUT, '02-内容页-栏目新命名.png') });

  check('无 JS 报错', errors.length === 0, errors.slice(0, 3).join(' | ') || '0 条');

  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== 结果：${pass} / ${results.length} 通过 =====`);
  console.log(`截图目录：${OUT}`);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('验证异常:', e); process.exit(1); });
