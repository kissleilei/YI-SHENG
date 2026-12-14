/**
 * 公网演示账号验收脚本（2026-12-14）
 *
 * 验收目标：
 *  1. 登录页展示两个公网演示账号卡片（普通员工 / 超级管理员）
 *  2. 普通员工账号进入后：无「运营后台」入口
 *  3. 超级管理员账号进入后：有「运营后台」入口，且 /admin/overview 能打开
 *  4. 两者都无 JS 报错
 *
 * 用法：node verify-public-demo-accounts.cjs
 *      BASE_URL=http://127.0.0.1:4188/YI-SHENG node verify-public-demo-accounts.cjs
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4188/YI-SHENG';
/**
 * 公网形态模拟：
 * 登录页用 location.hostname 判定「内网 / 公网」，本机 127.0.0.1 会被判成内网，
 * 演示账号卡片就不渲染了。这里统一加 ?preview=1 显式预览开关，
 * 强制走公网分支（登录页已支持该开关，生产上同样可用）。
 *
 * 线上真实公网站（kissleilei.github.io）本身就是公网域名，不需要该开关，
 * 用 PREVIEW_FLAG= 置空即可。
 */
const PREVIEW_FLAG = process.env.PREVIEW_FLAG === '' ? '' : (process.env.PREVIEW_FLAG || '?preview=1');
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-public-demo');
fs.mkdirSync(OUT, { recursive: true });

/**
 * 等待策略：
 * 本地静态预览可用 networkidle；但线上 GitHub Pages 存在持续连接（analytics 等），
 * networkidle 永远不触发，故统一用 domcontentloaded + 显式等待业务元素出现。
 */
async function gotoAndWait(page, url, settleMs = 1500) {
  // 线上公网站点的主 JS 约 2.3MB，实测冷加载可达 60s+，超时需放宽（本地 4188 预览站则很快）
  const navTimeout = Number(process.env.NAV_TIMEOUT_MS || 45000);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: navTimeout });
  await page.waitForTimeout(settleMs);
}

/**
 * 浏览器不会自动继承 shell 的 HTTP_PROXY/HTTPS_PROXY，
 * 访问公网（GitHub Pages）时必须显式告知 Chromium 走系统代理，否则直连超时。
 * NO_PROXY 里的地址（127.0.0.1 / localhost）由 Chromium 自行处理。
 */
function proxyArgs() {
  const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || '';
  if (!proxy) return [];
  const m = proxy.match(/^(?:https?:\/\/)?([^:/]+):(\d+)/);
  if (!m) return [];
  return [`--proxy-server=http://${m[1]}:${m[2]}`];
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function newPage(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  const failed = [];
  page.on('console', m => { if (m.type() !== 'error') return; const t = m.text(); if (t.includes('Failed to load resource')) return; errors.push(t); });
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('response', r => {
    if (r.status() < 400) return;
    // 静态站没有后端，/api/* 请求必然失败且代码已做静默降级，不计入资源失败
    if (r.url().includes('/api/')) return;
    // GitHub Pages 无 SPA fallback，子路由会先命中 404.html 再重定向，属托管固有行为
    if (r.status() === 404 && /\/YI-SHENG\/[a-z\/-]+\/?(\?|$)/.test(r.url())) return;
    failed.push(r.status() + ' ' + r.url());
  });
  return { ctx, page, errors, failed };
}

(async () => {
  console.log('\n===== 公网演示账号验收 =====');
  console.log('目标：' + BASE + PREVIEW_FLAG + '\n');

  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--ignore-certificate-errors', ...proxyArgs()] });

  // ===== 场景 1：登录页展示两个演示账号卡片 =====
  {
    const { ctx, page, errors, failed } = await newPage(browser);
    await gotoAndWait(page, BASE + '/login' + PREVIEW_FLAG, 1800);

    const bodyText = await page.locator('body').innerText();
    check('显示「公网演示账号」区块', bodyText.includes('公网演示账号'));
    check('展示普通员工账号', bodyText.includes('demo_staff'), 'demo_staff');
    check('展示超级管理员账号', bodyText.includes('demo_admin'), 'demo_admin');
    check('标注角色「普通员工」', bodyText.includes('普通员工'));
    check('标注角色「超级管理员」', bodyText.includes('超级管理员'));
    check('演示密码可见', /密码\s*\d{6}/.test(bodyText.replace(/\s+/g, ' ')) || bodyText.includes('123456'),
      '密码已标注');

    await page.screenshot({ path: path.join(OUT, '01-login-accounts.png') });
    await ctx.close();
  }

  // ===== 场景 2：普通员工登录 → 无后台入口 =====
  {
    const { ctx, page, errors, failed } = await newPage(browser);
    await gotoAndWait(page, BASE + '/login' + PREVIEW_FLAG, 1500);
    await page.getByText('demo_staff', { exact: false }).first().click();
    await page.waitForTimeout(4000);

    const loggedIn = !page.url().includes('/login');
    check('[普通员工] 登录成功', loggedIn, page.url().replace(BASE, '') || '已进入工作台');

    // 后台入口：侧栏「进入运营后台」按钮 / 顶部「运营后台」链接
    const adminEntry = await page.locator('text=运营后台').count();
    const adminConsoleBtn = await page.locator('text=进入运营后台').count();
    check('[普通员工] 无运营后台入口', adminEntry === 0 && adminConsoleBtn === 0,
      `运营后台=${adminEntry} 进入运营后台=${adminConsoleBtn}`);

    // 直接访问后台应被路由守卫踢回
    await gotoAndWait(page, BASE + '/admin/overview' + PREVIEW_FLAG, 2200);
    // 线上公网站点主 JS 冷加载可达 60s+，路由守卫可能尚未执行完，这里等它落地
    await page.waitForFunction(
      () => !location.pathname.includes('/admin/overview'),
      undefined, { timeout: Number(process.env.GUARD_TIMEOUT_MS || 120000) }
    ).catch(() => {});
    check('[普通员工] 直达 /admin/overview 被拦截', !page.url().includes('/admin/overview'),
      page.url().replace(BASE, ''));

    await gotoAndWait(page, BASE + '/dashboard' + PREVIEW_FLAG, 1500);
    await page.screenshot({ path: path.join(OUT, '02-employee-dashboard.png') });
    check('[普通员工] 无 JS 报错', errors.length === 0, errors.slice(0, 2).join(' | ') || '0 条');
    check('[普通员工] 无资源加载失败', failed.length === 0, failed.slice(0, 2).join(' | ') || '0 条');
    await ctx.close();
  }

  // ===== 场景 3：超级管理员登录 → 可进后台 =====
  {
    const { ctx, page, errors, failed } = await newPage(browser);
    await gotoAndWait(page, BASE + '/login' + PREVIEW_FLAG, 1500);
    await page.getByText('demo_admin', { exact: false }).first().click();
    await page.waitForTimeout(4000);

    const loggedIn = !page.url().includes('/login');
    check('[超管] 登录成功', loggedIn, page.url().replace(BASE, '') || '已进入工作台');

    const adminEntry = await page.locator('text=运营后台').count()
      + await page.locator('text=进入运营后台').count();
    check('[超管] 出现运营后台入口', adminEntry > 0, `匹配 ${adminEntry} 处`);

    await gotoAndWait(page, BASE + '/admin/overview' + PREVIEW_FLAG, 3000);
    const onAdmin = page.url().includes('/admin/overview');
    check('[超管] 可打开 /admin/overview', onAdmin, page.url().replace(BASE, ''));

    const adminText = await page.locator('body').innerText().catch(() => '');
    check('[超管] 驾驶舱有内容', adminText.includes('驾驶舱') || adminText.includes('DAU'),
      adminText.slice(0, 60).replace(/\n/g, ' '));

    // 超管应看到运营与治理面板；注意「后台权限」「操作审计」被 ABAC 网络域策略
    // 限定 INTRANET/VPN，公网上即使超管也不可见——这是零信任设计，不是缺陷。
    const menuText = await page.locator('aside, nav').first().innerText().catch(() => '');
    const visible = ['安全风控', '内容与话题', '荣誉与认证', '兑换订单'].filter(k => menuText.includes(k));
    check('[超管] 可见运营治理面板', visible.length >= 3, `可见：${visible.join('、') || '无'}`);
    check('[超管] 公网不暴露权限/审计面板（ABAC 网络域限制）',
      !menuText.includes('后台权限') && !menuText.includes('操作审计'),
      menuText.includes('后台权限') ? '后台权限可见' : '后台权限已隐藏');

    await page.screenshot({ path: path.join(OUT, '03-admin-overview.png') });
    check('[超管] 无 JS 报错', errors.length === 0, errors.slice(0, 2).join(' | ') || '0 条');
    check('[超管] 无资源加载失败', failed.length === 0, failed.slice(0, 2).join(' | ') || '0 条');
    await ctx.close();
  }

  await browser.close();

  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== 结果：${pass} / ${results.length} 通过 =====`);
  if (pass < results.length) {
    console.log('未通过项：');
    results.filter(r => !r.ok).forEach(r => console.log('  ✗ ' + r.name + ' — ' + r.detail));
  }
  console.log('截图目录：' + OUT);
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => {
  console.error('验收脚本异常：', e);
  process.exit(1);
});
