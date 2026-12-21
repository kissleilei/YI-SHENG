/**
 * 全平台假日期/假数据专项验收（2026-12-19）
 *
 * 目标：
 *  1. 内网真实新员工登录后不继承演示种子（0 EXP / 0 致谢 / 0 勋章 / 0 流水 / 0 通知）
 *  2. 个人档案、工作台、成长中心不显示写死的 Lv.4 / 3480 / 42 / 38 / 14 天
 *  3. 新员工专区不写死入职日期、不按假用户 id 标记完成
 *  4. 后台运营种子（审核队列/申诉/活动/触达/审计）在内网默认空态
 *  5. 关键页面无 JS 错误、无写死 YYYY-MM-DD 日期
 *
 * 本地服务：http://127.0.0.1:3010/YI-SHENG
 */
const { chromium } = require('C:/Users/HYNN/.workbuddy/binaries/node/workspace/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3010/YI-SHENG';
const OUT = path.resolve(__dirname, 'shots-fake-data-audit');
fs.mkdirSync(OUT, { recursive: true });

const UID = '9000999';
const MEMBER = {
  id: UID, empNo: UID, name: '真实新员工', email: 'audit@example.com', avatar: '',
  jobTitle: '研发工程师', deptId: 'D_AUDIT', deptPath: '研发中心 / 审计组', department: '审计组',
  roles: ['EMPLOYEE'], primaryRole: 'EMPLOYEE', securityLevel: 'L2',
  employmentType: 'REGULAR', workLocation: '', joinedAt: '2026-12-19',
  status: 'ACTIVE', mfaEnforced: false, _source: 'dingtalk'
};

const results = [];
function check(n, ok, d = '') { results.push({ n, ok }); console.log(`  ${ok ? '✅' : '❌'} ${n}${d ? ' — ' + d : ''}`); }
async function goto(p, u, ms = 1800) { await p.goto(u, { waitUntil: 'domcontentloaded', timeout: 90000 }); await p.waitForTimeout(ms); }
async function dismiss(p) {
  const skip = p.getByRole('button', { name: /跳过|不再提醒/ }).first();
  if (await skip.count() > 0 && await skip.isVisible().catch(() => false)) {
    await skip.click().catch(() => {});
    await p.waitForTimeout(500);
  }
}

(async () => {
  console.log('\n===== 全平台假日期/假数据专项验收 =====');
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--ignore-certificate-errors'] });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  // 模拟内网服务端：真实目录 + 真实账号登录；其余 API 返回空态，避免服务端快照覆盖种子逻辑。
  await ctx.route('**/api/**', async route => {
    const url = route.request().url();
    const method = route.request().method();
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/api/directory')) return json({ members: [MEMBER], departments: [{ id: 'D_AUDIT', name: '审计组', code: 'AUDIT', parentId: null, leaderName: '', costCenter: '', headcount: 0 }] });
    if (url.includes('/api/auth/credential-login')) {
      return json({
        token: 'audit.test.token',
        session: { sessionId: 'audit', authMethod: 'CREDENTIAL', issuedAt: '2026-12-19', expiresAt: '2026-12-20', ipAddress: '', networkZone: 'INTRANET', deviceTrust: 'TRUSTED_CORP', mfaVerified: true },
        member: MEMBER,
        passcode: { needChange: false, changedAt: null, isDefaultAccount: false }
      });
    }
    if (url.includes('/api/iam/permissions')) return json({ roleDefs: [], grants: {} }, 403);
    if (url.includes('/api/iam/')) return json({});
    if (url.includes('/api/points/me')) {
      if (method === 'GET') return json({ state: null }, 404);
      return json({ ok: true });
    }
    if (url.includes('/api/community/state')) {
      if (method === 'GET') return json({ version: 1, updatedAt: '', posts: [], praiseCards: [], comments: {} });
      return json({ ok: true, version: 2 });
    }
    if (url.includes('/api/activities')) {
      if (method === 'GET') return json({ version: 0, updatedAt: '', activities: [] });
      return json({ ok: true, version: 1 });
    }
    return json({ ok: true });
  });

  await goto(page, BASE + '/login', 1000);
  await page.locator('input').first().fill(UID);
  await page.locator('input[type=password]').first().fill('123456');
  await page.getByRole('button', { name: /登录|进入/ }).last().click();
  await page.waitForTimeout(3500);
  await dismiss(page);

  const session = await page.evaluate(() => {
    const s = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}');
    return { uid: s.member?.id || '', name: s.member?.name || '', role: s.member?.role || '' };
  });
  check('模拟内网真实账号登录成功', session.uid === UID && session.name === '真实新员工', JSON.stringify(session));

  const state = await page.evaluate((uid) => {
    const read = (key) => {
      if (!localStorage.getItem(key)) return null;
      try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
    };
    const userParse = (prefix) => read(`${prefix}:${uid}`);
    let sessionMember = null;
    try { sessionMember = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}').member || null; } catch { /* ignore */ }
    return {
      sessionMember,
      growth: userParse('yisheng_growth_v2'),
      profile: userParse('yisheng_profile_v2'),
      flows: userParse('yisheng_flows_v2'),
      notices: userParse('yisheng_notices_v2'),
      records: userParse('yisheng_growth_records_v2'),
      ops: {
        mod: read('yisheng_ops_mod_queue_v1'),
        appeals: read('yisheng_ops_appeals_v1'),
        campaigns: read('yisheng_ops_campaigns_v1'),
        slots: read('yisheng_ops_slots_v1'),
        reach: read('yisheng_ops_reach_v1'),
        audits: read('yisheng_ops_enhanced_audits_v1')
      }
    };
  }, UID);

  check('真实新员工初始经验为 0（不是 500）', state.growth?.currentExp === 0, `currentExp=${state.growth?.currentExp}`);
  check('真实新员工等级为 Lv.1（不是 Lv.4）', state.growth?.level === 1, `level=${state.growth?.level}`);
  check('真实新员工连续签到为 0（不是 14）', state.growth?.continuousCheckInDays === 0, `streak=${state.growth?.continuousCheckInDays}`);
  check('真实新员工勋章数为 0', state.growth?.badgesCount === 0, `badges=${state.growth?.badgesCount}`);
  check('真实新员工致谢数为 0（不是 3/42/38）', state.sessionMember?.praiseCount === 0 && state.sessionMember?.praiseSentCount === 0,
    `got=${state.sessionMember?.praiseCount} sent=${state.sessionMember?.praiseSentCount}`);
  check('真实新员工简介/技能为空（不编造）', !state.sessionMember?.bio && (!state.sessionMember?.skills || state.sessionMember.skills.length === 0));
  check('真实新员工无假积分流水', !state.flows || state.flows.length === 0, `flows=${state.flows?.length ?? 0}`);
  check('真实新员工无假通知', !state.notices || state.notices.length === 0, `notices=${state.notices?.length ?? 0}`);
  check('真实新员工无假成长足迹', !state.records || state.records.length === 0, `records=${state.records?.length ?? 0}`);
  check('内网后台审核队列为空态', !state.ops.mod || state.ops.mod.length === 0);
  check('内网后台申诉为空态', !state.ops.appeals || state.ops.appeals.length === 0);
  check('内网后台活动为空态', !state.ops.campaigns || state.ops.campaigns.length === 0);
  check('内网后台资源位为空态', !state.ops.slots || state.ops.slots.length === 0);
  check('内网后台触达记录为空态', !state.ops.reach || state.ops.reach.length === 0);
  check('内网后台审计快照为空态', !state.ops.audits || state.ops.audits.length === 0);

  // 页面文案检查
  const pages = [
    ['/profile', '个人档案'],
    ['/growth', '成长中心'],
    ['/dashboard', '工作台'],
    ['/culture', '文化中心']
  ];
  for (const [routePath, label] of pages) {
    await goto(page, BASE + routePath, 1600);
    const body = await page.locator('body').innerText();
    const fakeNums = ['3480', '42 次', '38 次', '14 天', '当前 Lv.4', '演示员工01', '52 位小伙伴', '1255 积分'].filter(x => body.includes(x));
    check(`${label}无写死假数字/假人名`, fakeNums.length === 0, fakeNums.join(',') || '干净');
    // 企业文化文章发布日期属于设计内静态内容，不作为假日期统计；其余页面不应出现写死日期。
    if (label !== '文化中心') {
      const dated = (body.match(/\b20\d\d-\d\d-\d\d\b/g) || []).filter(x => x !== '2026-12-19');
      check(`${label}无写死日期`, dated.length === 0, dated.slice(0, 3).join(',') || '干净');
    }
    await page.screenshot({ path: path.join(OUT, `${routePath.replace('/', '') || 'home'}-审计.png`) });
  }

  // 新员工专区状态：导师碰头会不能凭空「已达成」
  await goto(page, BASE + '/culture', 1200);
  const newcomerTab = page.getByRole('button', { name: /新员工专区/ }).first();
  if (await newcomerTab.count()) {
    await newcomerTab.click();
    await page.waitForTimeout(800);
  }
  const newcomer = await page.locator('body').innerText();
  const idx = newcomer.indexOf('专属文化导师');
  const segment = idx >= 0 ? newcomer.slice(idx, idx + 220) : '';
  check('新员工专区不再伪造导师碰头会完成状态', /待开启/.test(segment), segment.slice(0, 100).replace(/\n/g, ' '));

  check('无 JS 报错', errors.length === 0, errors.slice(0, 3).join(' | ') || '0 条');
  const pass = results.filter(r => r.ok).length;
  console.log(`\n===== 结果：${pass} / ${results.length} 通过 =====`);
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('验收异常：', e.stack || e.message); process.exit(1); });
