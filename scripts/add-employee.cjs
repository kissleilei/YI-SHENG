/**
 * 新增钉钉正式员工到翼声平台（2026-12-14）
 *
 * 背景：平台没有「新增员工」界面——人员目录来自钉钉同步产物 src/data/directory.json，
 *       登录口令在 src/data/testPasscodes.json。新人入职后需把人补进这两个文件。
 *
 * 用法：
 *   node scripts/add-employee.cjs \
 *     --empNo 1007999 --name 张三 --dept "综合管理部" \
 *     --deptId dept_hr_general --title "薪酬专员" --level L2
 *
 * 可选参数：
 *   --email 邮箱        --location 工作地点   --dingtalkId 钉钉userId
 *   --dataDir 路径      默认 ./src/data（在服务器上跑时用绝对路径）
 *   --passcode 密码     默认 123456（初始密码，服务端 scrypt 加盐哈希）
 *
 * 安全：
 *  - 幂等：工号已存在则跳过，不会重复添加
 *  - 不覆盖已改过的密码：只在该工号无记录时写入初始口令
 *  -  atomically 写回：先写临时文件再 rename，避免中途崩溃损坏数据
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function arg(name, def = '') {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')
    ? process.argv[i + 1] : def;
}

const empNo = arg('empNo');
const name = arg('name');
const department = arg('dept', '未分配部门');
const deptId = arg('deptId', 'dept_unassigned');
const title = arg('title', '');
const level = arg('level', 'L2');
const email = arg('email', '');
const location = arg('location', '');
const dingtalkId = arg('dingtalkId', '');
const initialPasscode = arg('passcode', '123456');
const dataDir = path.resolve(arg('dataDir', path.join(__dirname, '..', 'src', 'data')));

if (!empNo || !name) {
  console.error('缺少必填参数 --empNo 和 --name');
  process.exit(1);
}

const dirFile = path.join(dataDir, 'directory.json');
const passFile = path.join(dataDir, 'testPasscodes.json');

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return fallback; }
}
function writeJsonAtomic(file, data) {
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

// ---- 1. 人员目录 ----
const members = readJson(dirFile, []);
if (!Array.isArray(members)) {
  console.error('directory.json 不是数组结构，已中止');
  process.exit(1);
}
const exists = members.find(m => String(m.empNo) === empNo);
if (exists) {
  console.log(`[目录] 工号 ${empNo}（${exists.name}）已存在，跳过目录写入`);
} else {
  // 生成头像：与现有风格一致的内置 SVG（取姓名后两字）
  const initials = name.slice(-2);
  const hue = Array.from(name).reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="hsl(${hue},70%,55%)"/><stop offset="100%" stop-color="hsl(${(hue + 40) % 360},70%,45%)"/></linearGradient></defs><rect width="120" height="120" rx="60" fill="url(#g)"/><text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="38" font-weight="700">${initials}</text></svg>`;
  const avatar = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);

  members.push({
    id: 'usr_' + crypto.randomBytes(4).toString('hex'),
    empNo,
    name,
    email,
    avatar,
    jobTitle: title,
    deptId,
    deptPath: department,
    department,
    roles: ['EMPLOYEE'],
    primaryRole: 'EMPLOYEE',
    securityLevel: level,
    employmentType: 'REGULAR',
    workLocation: location,
    joinedAt: new Date().toISOString().slice(0, 10),
    _source: 'manual-import-' + new Date().toISOString().slice(0, 10),
    ...(dingtalkId ? { _dingtalkUserId: dingtalkId } : {})
  });
  writeJsonAtomic(dirFile, members);
  console.log(`[目录] 已新增 ${name}（${empNo}），当前 ${members.length} 人`);
}

// ---- 2. 登录口令 ----
const passcodes = readJson(passFile, {});
if (passcodes[empNo] && passcodes[empNo].changedAt) {
  console.log(`[口令] 工号 ${empNo} 已有改过的密码，不覆盖`);
} else if (passcodes[empNo] && !passcodes[empNo].changedAt) {
  console.log(`[口令] 工号 ${empNo} 已有初始口令记录，跳过`);
} else {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(initialPasscode, Buffer.from(salt, 'hex'), 64).toString('hex');
  passcodes[empNo] = { salt, hash, changedAt: null };
  writeJsonAtomic(passFile, passcodes);
  console.log(`[口令] 已写入初始口令（${initialPasscode}，scrypt 加盐），当前 ${Object.keys(passcodes).length} 条`);
}

console.log('\n完成。请重启服务使目录生效：sudo systemctl restart yisheng');
console.log('新人用工号 ' + empNo + ' / 初始密码 ' + initialPasscode + ' 登录，首次会弹改密引导。');
