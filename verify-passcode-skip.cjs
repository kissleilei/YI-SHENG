/**
 * 初始密码「跳过 24 小时」功能验收（2026-12-14）
 *
 * 用法：node verify-passcode-skip.cjs
 * 目标：默认 https://10.10.3.7/YI-SHENG/（可用 BASE_URL 覆盖）
 *
 * 走真实员工账号（9000001，仍为初始密码）：
 *  1. 登录 → 弹出强制改密弹窗，含「跳过，24 小时内不再提醒」按钮
 *  2. 点跳过 → 弹窗关闭，留在工作台
 *  3. 刷新页面 → 24h 内不再弹
 *  4. 把 localStorage 里的跳过时间戳改为 25 小时前 → 刷新 → 再次弹出（模拟到期）
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'https://10.10.3.7/YI-SHENG';
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-passcode-skip');
fs.mkdirSync(OUT, { recursive: true });
const SKIP_KEY = 'yisheng_passcode_skip_v1';
const EMP_ID = '9000001';
const PASSWORD = '123456';

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log(`  ${ok ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function goto(page, url, ms = 2500) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(ms);
}

async function login(page) {
  await goto(page, BASE + '/login');
  await page.locator('input').first().fill(EMP_ID);
  const pwd = page.locator('input[type=password]');
  if (await pwd.count()) await pwd.first().fill(PASSWORD);
  await page.getByRole('button', { name: /登录|进入/ }).last().click();
  await page.waitForTimeout(4000);
}

function dialogCount(page) { return page.locator('.n-modal').count(); }

(async () => {
  console.log('\n===== 初始密码跳过功能验收 =====');
  console.log('目标：' + BASE + '\n');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--ignore-certificate-errors'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await login(page);
  check('真实员工登录成功', page.url().includes('/dashboard'), page.url());

  await page.waitForTimeout(1500);
  const modal1 = await dialogCount(page);
  check('弹出初始密码强制修改弹窗', modal1 > 0, `弹窗数=${modal1}`);
  const body1 = await page.locator('body').innerText();
  check('弹窗含跳过按钮', body1.includes('跳过，24 小时内不再提醒'));
  await page.screenshot({ path: path.join(OUT, '01-弹窗含跳过按钮.png') });

  // 点跳过
  await page.getByText('跳过，24 小时内不再提醒', { exact: false }).first().click();
  await page.waitForTimeout(1500);
  const modal2 = await dialogCount(page);
  check('点跳过后弹窗关闭', modal2 === 0, `弹窗数=${modal2}`);
  await page.screenshot({ path: path.join(OUT, '02-跳过后回到工作台.png') });

  // 验证 localStorage 标记写入
  const store = await page.evaluate(k => localStorage.getItem(k), SKIP_KEY);
  check('跳过标记已写入 localStorage', !!store, String(store).slice(0, 100));

  // 刷新页面：24h 内不应再弹
  await goto(page, BASE + '/dashboard', 3500);
  const modal3 = await dialogCount(page);
  check('24 小时内刷新不再弹出', modal3 === 0, `弹窗数=${modal3}`);

  // 模拟 25 小时后：把时间戳改成 25 小时前
  const patched = await page.evaluate(k => {
    const raw = JSON.parse(localStorage.getItem(k) || '{}');
    const uid = Object.keys(raw)[0];
    if (!uid) return false;
    raw[uid] = Date.now() - 25 * 60 * 60 * 1000;
    localStorage.setItem(k, JSON.stringify(raw));
    return true;
  }, SKIP_KEY);
  check('模拟跳过已过期（25 小时前）', patched);

  await goto(page, BASE + '/dashboard', 3500);
  const modal4 = await dialogCount(page);
  check('过期后再次弹出强制改密', modal4 > 0, `弹窗数=${modal4}`);
  await page.screenshot({ path: path.join(OUT, '03-过期后再次弹出.png') });

  check('无 JS 报错', errors.length === 0, errors.slice(0, 2).join(' | ') || '0 条');

  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== 结果：${pass} / ${results.length} 通过 =====`);
  console.log('截图目录：' + OUT);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('验收异常：', e.message); process.exit(1); });
