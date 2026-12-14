/**
 * 活动状态前后台一致性验收（2026-12-14）
 *
 * 背景：后台「活动运营管理」把活动切到「已结束」，前台「活动中心」仍显示
 * 「立即报名 / 申请候补」——根因是前台从未读取 Activity.status。
 *
 * 本脚本走**真实操作路径**（不直接改 localStorage）：
 *   超管登录 → 后台「运营-活动管理」点「结束活动」→ 回前台活动中心验证展示
 *
 * 验收目标：
 *  1. 后台「结束活动」操作成功，状态落到存储层
 *  2. 前台活动中心卡片角标显示「已结束」，不再出现「立即报名 / 申请候补」
 *  3. 前台通过 ?enroll= 参数无法绕过守卫打开报名弹窗
 *  4. 后台切回「开放报名」后，前台恢复「立即报名」（状态可逆）
 *  5. 全程无 JS 报错
 *
 * 用法：node verify-activity-status.cjs
 *      BASE_URL=http://127.0.0.1:4188/YI-SHENG node verify-activity-status.cjs
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4188/YI-SHENG';
const PREVIEW_FLAG = process.env.PREVIEW_FLAG === '' ? '' : (process.env.PREVIEW_FLAG || '?preview=1');
const OUT = path.resolve(__dirname, process.env.OUT_DIR || 'shots-activity-status');
fs.mkdirSync(OUT, { recursive: true });

/** 活动数据在 localStorage 里的 key（与 src/services/api.ts 的 SHARED_KEYS.ACTIVITIES 一致） */
const ACTIVITIES_KEY = 'yisheng_activities_v2';

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function gotoAndWait(page, url, settleMs = 1800) {
  // 线上公网站点的主 JS 约 2.3MB，实测冷加载可达 60s+，超时需放宽（本地 4188 预览站则很快）
  const navTimeout = Number(process.env.NAV_TIMEOUT_MS || 45000);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: navTimeout });
  await page.waitForTimeout(settleMs);
}

function proxyArgs() {
  const proxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || '';
  if (!proxy) return [];
  const m = proxy.match(/^(?:https?:\/\/)?([^:/]+):(\d+)/);
  if (!m) return [];
  return [`--proxy-server=http://${m[1]}:${m[2]}`];
}

/** 读取 localStorage 中活动的 status，确认写入落到了存储层 */
async function readStatuses(page) {
  return await page.evaluate(key => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw).map(a => ({ id: a.id, status: a.status }));
    } catch { return null; }
  }, ACTIVITIES_KEY);
}

/** 取某活动的状态（优先读 localStorage，读不到则返回 null） */
async function statusOf(page, id) {
  const list = await readStatuses(page);
  return list?.find(s => s.id === id)?.status ?? null;
}

(async () => {
  console.log('\n===== 活动状态前后台一致性验收 =====');
  console.log('目标：' + BASE + PREVIEW_FLAG + '\n');

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--ignore-certificate-errors', ...proxyArgs()]
  });

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  const failed = [];
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (t.includes('Failed to load resource')) return;
    errors.push(t);
  });
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('response', r => {
    if (r.status() < 400) return;
    if (r.url().includes('/api/')) return;
    // GitHub Pages 是纯静态托管，没有 SPA fallback：直接访问 /login、/activities 等
    // 子路由会先命中 404.html（由其内置脚本重定向回首页并恢复路由），属于托管
    // 固有行为而非真实资源缺失，故不计入失败。本地 4188 预览站无此 404。
    if (r.status() === 404 && /\/YI-SHENG\/[a-z\/-]+\/?(\?|$)/.test(r.url())) return;
    failed.push(r.status() + ' ' + r.url());
  });

  // ===== 登录超管 =====
  await gotoAndWait(page, BASE + '/login' + PREVIEW_FLAG, 2200);
  const loginText = await page.locator('body').innerText();
  if (loginText.includes('demo_admin')) {
    await page.getByText('demo_admin', { exact: false }).first().click();
  } else {
    const inputs = page.locator('input');
    await inputs.nth(0).fill('1004601');
    await inputs.nth(1).fill('123456');
    await page.locator('button').filter({ hasText: /登录|登 录/ }).first().click();
  }
  await page.waitForTimeout(4000);
  check('登录成功', !page.url().includes('/login'), page.url().replace(BASE, '') || '已进入工作台');

  // ===== 进入后台「活动管理」 =====
  await gotoAndWait(page, BASE + '/admin/overview' + PREVIEW_FLAG, 3000);
  const adminText = await page.locator('body').innerText();
  check('进入运营后台', adminText.includes('运营') || adminText.includes('后台'), '后台已加载');

  // 切到「活动管理」分区
  const activitiesTab = page.locator('text=活动管理').first();
  if (await activitiesTab.count()) {
    await activitiesTab.click();
    await page.waitForTimeout(1500);
  }
  const manageText = await page.locator('body').innerText();
  check('打开活动运营管理面板', manageText.includes('企业文化活动运营管理'), '面板已渲染');

  // 记录活动 id
  // 注意：活动数据在 localStorage 里是「首次写操作时才落盘」的——
  // getSharedActivitiesTemplate 只在封面 URL 需要修正时回写，
  // 而后台的「结束活动 / 开放报名」是第一次真正的写操作。
  // 因此这里不能在写操作之前断言存储层可读，改为先读出活动标题再执行写操作。
  const firstRow = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('table tbody tr'));
    const cell = rows[0]?.querySelector('td .font-semibold');
    return { title: cell?.textContent?.trim() || null };
  });
  const firstTitle = firstRow.title;

  // ===== 场景 1：后台点「结束活动」 =====
  const endBtn = page.locator('button').filter({ hasText: '结束活动' }).first();
  check('[后台] 存在「结束活动」操作按钮', await endBtn.count() > 0,
    `按钮数=${await endBtn.count()}`);
  if (await endBtn.count()) {
    await endBtn.click();
    await page.waitForTimeout(2000);
  }

  // 写操作完成后活动数据才落盘，此时才能读存储层
  const statusesAfter = await readStatuses(page);
  const targetId = statusesAfter?.[0]?.id || null;
  check('活动数据已落盘到 localStorage', !!targetId && statusesAfter.length > 0,
    statusesAfter ? statusesAfter.map(s => `${s.id}=${s.status}`).join(', ') : '无');

  const afterEnd = await statusOf(page, targetId);
  check('[后台] 结束活动后状态写入为 ENDED', afterEnd === 'ENDED', `status=${afterEnd}`);

  const adminEndedText = await page.locator('body').innerText();
  check('[后台] 状态列显示「已结束」', adminEndedText.includes('已结束'), '后台文案正确');

  // ===== 场景 2：回前台活动中心验证 =====
  await gotoAndWait(page, BASE + '/activities' + PREVIEW_FLAG, 2500);
  const frontText = await page.locator('body').innerText();
  check('[前台] 活动中心已渲染', frontText.includes('企业文化活动中心'), '前台已加载');

  const cardSel = firstTitle
    ? page.locator('.group').filter({ hasText: firstTitle.slice(0, 12) }).first()
    : page.locator('.group').first();
  const cardText = await cardSel.innerText().catch(() => '');
  check('[前台] 目标活动卡片显示「已结束」', cardText.includes('已结束'),
    cardText.replace(/\n/g, ' ').slice(0, 80) || '卡片文本为空');
  check('[前台] 目标活动不再显示「立即报名」', !cardText.includes('立即报名'),
    cardText.replace(/\n/g, ' ').slice(0, 80) || '卡片文本为空');
  check('[前台] 目标活动不再显示「申请候补」', !cardText.includes('申请候补'),
    '报名入口已关闭');
  await page.screenshot({ path: path.join(OUT, '01-activity-ended-front.png') });

  // ===== 场景 3：绕过前端直接开报名弹窗 → 应被守卫拦住 =====
  await gotoAndWait(page, BASE + '/activities?enroll=' + targetId + PREVIEW_FLAG, 2500);
  const modalCount = await page.locator('.n-modal').count();
  check('[前台] 带 enroll 参数无法绕过守卫打开报名弹窗', modalCount === 0, `弹窗数=${modalCount}`);

  // ===== 场景 4：后台切回「开放报名」→ 前台恢复报名入口 =====
  await gotoAndWait(page, BASE + '/admin/overview' + PREVIEW_FLAG, 3000);
  const actTab2 = page.locator('text=活动管理').first();
  if (await actTab2.count()) {
    await actTab2.click();
    await page.waitForTimeout(1500);
  }
  const reopenBtn = page.locator('button').filter({ hasText: '开放报名' }).first();
  check('[后台] 存在「开放报名」操作按钮', await reopenBtn.count() > 0,
    `按钮数=${await reopenBtn.count()}`);
  if (await reopenBtn.count()) {
    await reopenBtn.click();
    await page.waitForTimeout(2000);
  }
  const afterReopen = await statusOf(page, targetId);
  check('[后台] 重新开放报名后状态写回 REGISTRATION', afterReopen === 'REGISTRATION',
    `status=${afterReopen}`);

  await gotoAndWait(page, BASE + '/activities' + PREVIEW_FLAG, 2500);
  const backCardText = await page.locator('.group').filter({ hasText: firstTitle.slice(0, 12) })
    .first().innerText().catch(() => '');
  check('[前台] 切回报名中后恢复报名入口',
    backCardText.includes('立即报名') || backCardText.includes('申请候补'),
    backCardText.replace(/\n/g, ' ').slice(0, 80) || '卡片文本为空');
  await page.screenshot({ path: path.join(OUT, '02-activity-reopened-front.png') });

  check('无 JS 报错', errors.length === 0, errors.slice(0, 3).join(' | ') || '0 条');
  check('无资源加载失败', failed.length === 0, failed.slice(0, 3).join(' | ') || '0 条');

  // ===== 场景 5：跨标签页自动同步（storage 事件） =====
  // 模拟「另一个标签页改了状态」：用同源 iframe 写 localStorage，
  // 浏览器会在当前页派发 storage 事件，前台应自动刷新（无需手动 F5）。
  await page.evaluate(async (storageKey) => {
    const f = document.createElement('iframe');
    f.style.display = 'none';
    f.src = '/YI-SHENG/favicon.ico';
    document.body.appendChild(f);
    await new Promise(r => { f.onload = r; setTimeout(r, 2000); });
    const raw = localStorage.getItem(storageKey);
    if (!raw) return;
    const list = JSON.parse(raw);
    const target = list.find(a => a.status !== 'ENDED') || list[0];
    target.status = 'ENDED';
    f.contentWindow.localStorage.setItem(storageKey, JSON.stringify(list));
  }, ACTIVITIES_KEY);
  await page.waitForTimeout(3000);
  const syncedText = await page.locator('body').innerText();
  const syncedCards = await page.locator('div.rounded-2xl').filter({ hasText: '2026 翼声极客创新' })
    .first().innerText().catch(() => '');
  check('[跨标签页] 外部写入后前台自动刷新为「已结束」',
    syncedCards.includes('已结束') || syncedText.includes('已结束'),
    syncedCards.replace(/\n/g, ' ').slice(0, 60) || '卡片文本为空');

  await ctx.close();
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
