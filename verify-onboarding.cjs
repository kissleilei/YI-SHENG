/**
 * 新人指引双视口验证脚本（2026-12-11）
 * 验证：首次进入平台是否弹出「请修改初始密码」指引，第 1 步是否强制改密。
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3222';
const PWD = String.fromCharCode(49, 50, 51, 52, 53, 54); // 初始密码
const EMP = process.env.EMP_NO || '1001246';
const OUT = path.resolve(__dirname, 'shots');
require('fs').mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900, emp: process.env.EMP_NO || '1001246' },
  { name: 'mobile', width: 390, height: 844, emp: process.env.EMP_NO2 || '1001375' }
];

(async () => {
  const browser = await chromium.launch({ headless: true });
  const results = [];

  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));

    try {
      // 1. 打开登录页
      await page.goto(BASE + '/login', { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(800);

      // 2. 用初始密码登录
      const inputs = page.locator('input');
      await inputs.nth(0).fill(vp.emp);
      await inputs.nth(1).fill(PWD);
      await page.getByRole('button', { name: '账号密码登录' }).click();
      await page.waitForTimeout(3500);

      const url = page.url();
      const loggedIn = !url.includes('/login');

      // 3. 断言：新人指引弹窗出现
      const modal = page.locator('.n-modal').first();
      const modalVisible = await modal.isVisible().catch(() => false);

      let modalText = '';
      if (modalVisible) modalText = (await modal.innerText().catch(() => '')) || '';

      // 4. 断言：弹窗里出现初始密码提示 + 强制改密文案
      const hasDefaultPwd = modalText.includes(PWD);
      const hasChangeTitle = /密码/.test(modalText);
      const hasSetBtn = /设置密码并继续/.test(modalText);
      // 强制态：右上角关闭按钮应被隐藏
      const closeBtnCount = await modal.locator('.n-card-header__close').count().catch(() => 0);

      await page.screenshot({ path: path.join(OUT, `onboarding-${vp.name}.png`), fullPage: false });

      // 5. 断言：错误密码无法提交（前端校验）
      if (modalVisible) {
        const pwInputs = modal.locator('input[type="password"], .n-input input');
        const n = await pwInputs.count();
        if (n >= 3) {
          await pwInputs.nth(0).fill(PWD);
          await pwInputs.nth(1).fill('123456');   // 与初始密码相同
          await pwInputs.nth(2).fill('123456');
          await modal.getByRole('button', { name: /设置密码并继续/ }).click();
          await page.waitForTimeout(800);
          const errText = await modal.innerText().catch(() => '');
          const errLine = (errText.match(/新密码[^\n]{0,40}/) || [''])[0];
          results.push({
            viewport: vp.name,
            case: '弱密码被拦截',
            pass: /不能使用初始密码|不能与当前密码相同|需同时包含/.test(errText),
            detail: errLine || errText.slice(0, 60)
          });
        }
      }

      results.push({
        viewport: vp.name,
        case: '登录成功进入工作台',
        pass: loggedIn,
        detail: url.replace(BASE, '')
      });
      results.push({ viewport: vp.name, case: '新人指引弹窗自动弹出', pass: modalVisible, detail: modalVisible ? '已弹出' : '未弹出' });
      results.push({ viewport: vp.name, case: '弹窗含初始密码提示', pass: hasDefaultPwd, detail: hasDefaultPwd ? '含初始密码' : '缺失' });
      results.push({ viewport: vp.name, case: '第一步为强制改密', pass: hasChangeTitle && hasSetBtn, detail: hasSetBtn ? '有"设置密码并继续"按钮' : '缺少强制改密按钮' });
      results.push({ viewport: vp.name, case: '强制态隐藏关闭按钮', pass: closeBtnCount === 0, detail: `关闭按钮数=${closeBtnCount}` });
      results.push({ viewport: vp.name, case: '无 JS 运行时错误', pass: errors.length === 0, detail: errors.slice(0, 3).join(' | ') || '无' });

      // 6. 完整闭环：改密成功 → 应进入第 2 步功能速览
      if (modalVisible) {
        const pwInputs = modal.locator('input[type="password"], .n-input input');
        const n = await pwInputs.count();
        if (n >= 3) {
          const NEW = 'Ys@2026' + vp.name.slice(0, 2);
          await pwInputs.nth(0).fill(PWD);
          await pwInputs.nth(1).fill(NEW);
          await pwInputs.nth(2).fill(NEW);
          await modal.getByRole('button', { name: /设置密码并继续/ }).click();
          await page.waitForTimeout(2500);
          const step2 = await modal.innerText().catch(() => '');
          const movedOn = /员工工作台|社区广场|夸夸墙|成长|积分商城|消息中心/.test(step2);
          results.push({
            viewport: vp.name,
            case: '改密成功进入速览第2步',
            pass: movedOn,
            detail: movedOn ? (step2.match(/第 \d+ \/ \d+ 站[^\n]*/) || ['已进入速览'])[0] : '未进入'
          });
          await page.screenshot({ path: path.join(OUT, `tour-${vp.name}.png`) });
        }
      }
    } catch (e) {
      results.push({ viewport: vp.name, case: '执行异常', pass: false, detail: e.message });
      await page.screenshot({ path: path.join(OUT, `error-${vp.name}.png`) }).catch(() => {});
    }
    await ctx.close();
  }

  await browser.close();

  console.log('\n===== 新人指引验证结果 =====');
  let allPass = true;
  for (const r of results) {
    if (!r.pass) allPass = false;
    console.log(`${r.pass ? 'PASS' : 'FAIL'} | ${r.viewport.padEnd(8)} | ${r.case.padEnd(22)} | ${r.detail}`);
  }
  console.log('\n总判定:', allPass ? '全部通过' : '存在失败项');
  process.exit(allPass ? 0 : 1);
})();
