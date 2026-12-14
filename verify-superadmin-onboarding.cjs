/**
 * 超管跳过新人引导 · 浏览器验收（2026-12-14）
 *
 * 验收目标：
 *  1. 超级管理员（管理员账号库 admin）登录 → 不弹新人引导（改密页 + 功能速览）
 *  2. 普通员工（仍用初始密码）登录 → 仍要弹强制改密（不能误伤）
 *
 * 用法：node verify-superadmin-onboarding.cjs
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/YI-SHENG';
const PWD = String.fromCharCode(49, 50, 51, 52, 53, 54); // 初始密码
const OUT = path.resolve(__dirname, 'shots-superadmin');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function loginAndProbe(page, identifier, label) {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));

  await page.goto(BASE + '/login', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(800);
  const inputs = page.locator('input');
  await inputs.nth(0).fill(identifier);
  await inputs.nth(1).fill(PWD);
  await page.getByRole('button', { name: '账号密码登录' }).click();
  await page.waitForTimeout(4000);

  const loggedIn = !page.url().includes('/login');
  // 弹窗检测：新人指引用 .onboarding-modal；改密页文案含「初始密码」「设置你的密码」
  const modalCount = await page.locator('.onboarding-modal').count();
  const bodyText = await page.locator('body').innerText().catch(() => '');
  const hasPwdCopy = bodyText.includes('初始密码是') || bodyText.includes('开始之前，请先完成密码设置');
  const hasTour = bodyText.includes('新手指引') && bodyText.includes('第 1 /');

  await page.screenshot({ path: path.join(OUT, `${label}.png`), fullPage: false });
  return { loggedIn, modalCount, hasPwdCopy, hasTour, errors };
}

(async () => {
  console.log('\n===== 超管跳过新人引导 · 浏览器验收 =====');
  console.log('目标：' + BASE + '\n');

  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });

  // ===== 场景 1：超级管理员（管理员账号库 admin）=====
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const r = await loginAndProbe(page, 'admin', 'superadmin');
    console.log('【场景1】超级管理员 admin 登录');
    check('登录成功', r.loggedIn, page.url().replace(BASE, '') || '已进入工作台');
    check('未弹新人引导弹窗', r.modalCount === 0, `modal 数=${r.modalCount}`);
    check('无强制改密文案', !r.hasPwdCopy, r.hasPwdCopy ? '出现了初始密码提示' : '无');
    check('无功能速览弹窗', !r.hasTour, r.hasTour ? '出现了速览' : '无');
    check('无 JS 报错', r.errors.length === 0, r.errors.slice(0, 2).join(' | ') || '0 条');
    await ctx.close();
  }

  // ===== 场景 2：普通员工（仍用初始密码）—— 必须仍弹 =====
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const r = await loginAndProbe(page, '1004601', 'normal-employee');
    console.log('\n【场景2】普通员工 李洁雪（1004601，仍用初始密码）');
    check('登录成功', r.loggedIn, page.url().replace(BASE, '') || '已进入工作台');
    check('仍弹强制改密弹窗', r.modalCount > 0, `modal 数=${r.modalCount}`);
    check('显示初始密码告知', r.hasPwdCopy, r.hasPwdCopy ? '已提示初始密码' : '未提示');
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
