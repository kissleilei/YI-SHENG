/**
 * 内网真实访问验收：用浏览器走一遍用户点链接的完整路径
 * 验证：页面能打开 → 渲染出登录页 → 静态资源加载成功 → 无 JS 报错
 */
const path = require('path');
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');

const BASE = process.env.BASE_URL || 'http://10.6.197.78:3000';
const OUT = path.join(__dirname, 'shots-verify');

(async () => {
  const results = [];
  const push = (n, pass, d) => {
    results.push({ n, pass, d });
    console.log(`  ${pass ? '✓' : '✗'} ${n}${d ? '  →  ' + d : ''}`);
  };

  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  const errors = [];
  const failedRequests = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('requestfailed', (r) => failedRequests.push(r.url() + ' → ' + (r.failure()?.errorText || '')));
  page.on('response', (r) => { if (r.status() >= 400) failedRequests.push(r.url() + ' → HTTP ' + r.status()); });

  console.log('\n===== 内网浏览器访问验收 =====');
  console.log('目标：' + BASE + '\n');

  // 1. 导航到内网地址
  let navOk = true, navErr = '';
  try {
    const resp = await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 20000 });
    push('内网地址可打开', !!resp, resp ? 'HTTP ' + resp.status() : '无响应');
  } catch (e) {
    navOk = false; navErr = e.message;
    push('内网地址可打开', false, e.message.split('\n')[0]);
  }

  if (navOk) {
    await page.waitForTimeout(2500);

    // 2. 渲染出真实内容
    const title = await page.title();
    push('页面标题正确', /翼声|YI|文化|OS/i.test(title), title || '(空)');

    // 3. Vue 应用已挂载
    const mounted = await page.evaluate(() => {
      const root = document.querySelector('#app');
      return !!(root && root.children.length > 0);
    });
    push('前端应用已渲染（非白屏）', mounted);

    // 4. 登录页关键元素
    const hasLogin = await page.evaluate(() => {
      const t = document.body.innerText || '';
      return /登录|工号|密码/.test(t);
    });
    push('登录页内容可见', hasLogin);

    // 5. 样式已加载（避免裸 HTML 无样式）
    const styled = await page.evaluate(() => {
      const body = getComputedStyle(document.body);
      return body.fontFamily && body.fontFamily !== '' && body.fontFamily !== 'initial';
    });
    push('CSS 样式已加载', styled);

    // 6. 静态资源全部 2xx
    push('无资源加载失败', failedRequests.length === 0, failedRequests.slice(0, 3).join(' | ') || '无');

    // 7. 无 JS 运行时错误
    push('无 JS 运行时错误', errors.length === 0, errors.slice(0, 2).join(' | ') || '无');

    await page.screenshot({ path: path.join(OUT, 'intranet-access.png'), fullPage: false });
  }

  await browser.close();

  const failed = results.filter((r) => !r.pass);
  console.log('\n-------------------------------------');
  if (failed.length === 0) {
    console.log(`✅ 浏览器验收全部 ${results.length} 项通过 —— 用户点链接可以正常打开`);
  } else {
    console.log(`❌ ${failed.length}/${results.length} 项失败`);
    failed.forEach((f) => console.log(`   - ${f.name}${f.d ? '：' + f.d : ''}`));
  }
  console.log('');
  process.exit(failed.length === 0 ? 0 : 1);
})();
