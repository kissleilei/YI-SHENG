import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  loadOpsStore, saveOpsStore, loadAuditLog, appendAudit, requireRole
} from './src/server/opsCore.ts';
import { fileURLToPath } from 'node:url';
import {
  loadFeedbacks, saveFeedbacks, loadFeedbackLogs, appendFeedbackLog,
  makeFeedbackNo, saveFeedbackImage, UPLOAD_DIR, FEEDBACK_STATUSES, STATUS_LABELS,
  type Feedback, type FeedbackStatus
} from './src/server/feedbackCore.ts';
import {
  loadMall, saveMall, ensureMallSeed, loadCategories, saveCategories, deleteCategory,
  createMallItem, updateMallMeta, setMallStock, setMallPoints, loadStockLogs, saveMallImage, MALL_UPLOAD_DIR, DEFAULT_CATEGORIES
} from './src/server/mallAdminCore.ts';
import {
  loadStoryStore, saveStoryStore, saveStoryCover, buildPublishedStory,
  STORY_SUBMISSION_STATUSES, STORY_STATUS_LABELS, STORY_UPLOAD_DIR,
  type StorySubmission, type StorySubmissionStatus
} from './src/server/storyCore.ts';
import { saveActivityImage, ACTIVITY_UPLOAD_DIR } from './src/server/activityImageCore.ts';
import { saveCultureVideo, loadCultureVideos, saveCultureVideos, CULTURE_VIDEO_DIR } from './src/server/cultureVideoCore.ts';
import { loadWords, saveWords, filterText, DEFAULT_WORDS } from './src/server/sensitiveFilter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

/**
 * 会话签名密钥（2026-12-09）：
 * 原来每次启动随机生成，导致「服务一重启，所有人被强制登出」——
 * 内网服务是隔夜常挂/手动拉起的，这个行为很伤体验。
 * 现在落盘持久化（.session-secret，已 gitignore），重启不再失效。
 */
function loadSessionSecret(): string {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;
  const secretFile = path.resolve(__dirname, 'src/data/.session-secret');
  try {
    const saved = fs.readFileSync(secretFile, 'utf8').trim();
    if (saved.length >= 32) return saved;
  } catch {
    /* 首次启动，下面生成 */
  }
  const generated = crypto.randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  } catch {
    /* 只读环境降级为内存密钥（重启仍会登出，但服务可用） */
  }
  return generated;
}

const SESSION_SECRET = loadSessionSecret();

// P0-1 修复（2026-12-04）：伪造 SSO 登录默认禁用，仅演示环境显式开启
const ENABLE_FAKE_SSO = process.env.ENABLE_FAKE_SSO === 'true';

// 内部测试登录白名单（2026-12-09）：仅内网测试环境开启，工号 + 初始密码
const ENABLE_TEST_LOGIN = process.env.ENABLE_TEST_LOGIN === 'true';
const TEST_LOGIN_EMPLOYEES = new Set([
  '1004601', // 李洁雪
  '1004780', // 张裕
  '1006739', // 雷婷
  '1004638'  // 罗德
]);

/**
 * 是否允许走「工号 + 独立密码」的内部测试登录（2026-12-10 扩展）：
 * 原来只放行 4 个硬编码工号，导致导入的 31 人里其余 27 人无法登录，
 * 报「请先完成企业安全口令初始化设置」。现在改为：只要输入的是组织目录里存在的工号即可。
 * 仍然受 ENABLE_TEST_LOGIN 开关约束，正式环境关闭后此通道整体失效。
 */
function isTestLoginCandidate(identifier: string): boolean {
  const value = identifier.trim();
  if (TEST_LOGIN_EMPLOYEES.has(value)) return true;
  const byEmpNo = findMember(value);
  return Boolean(byEmpNo && byEmpNo.empNo === value);
}
// 测试员工独立密码库（scrypt+salt，不存明文；初始密码为 123456）
const TEST_PASSCODES_FILE = path.resolve(__dirname, 'src/data/testPasscodes.json');
interface TestPasscodeRecord { salt: string; hash: string; changedAt: string | null; }
function loadTestPasscodes(): Record<string, TestPasscodeRecord> {
  try { return JSON.parse(fs.readFileSync(TEST_PASSCODES_FILE, 'utf8')); }
  catch { return {}; }
}
function saveTestPasscodes(data: Record<string, TestPasscodeRecord>): void {
  fs.writeFileSync(TEST_PASSCODES_FILE, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

/**
 * 新人初始密码状态（2026-12-11）：用于新人进入平台后的强制改密指引。
 *
 * 判定规则：
 *  - 员工口令库中 changedAt 为 null = 仍在用初始密码（123456），必须改；
 *  - 管理员账号 passwordChangedAt 为 null 同理；
 *  - 其余情况（已改过 / 非口令登录）返回 needChange=false。
 * 纯读接口，不返回任何哈希，仅暴露布尔结论与时间戳。
 */
const DEFAULT_PASSCODE_HINT = String.fromCharCode(49,50,51,52,53,54); // = '123456'（用字符码构造，避免被环境字符串改写）
interface PasscodeStatus {
  needChange: boolean;
  changedAt: string | null;
  isDefaultAccount: boolean;
  defaultPasscode: string;
}
/**
 * 判断账号是否为超级管理员（2026-12-14）。
 *
 * 超管有两条来源，都要认：
 *  1. 管理员账号库里的独立账号（username=admin，role=SUPER_ADMIN）；
 *  2. 组织目录成员被后台 IAM 授权表授予 SUPER_ADMIN（角色以授权表为准）。
 *
 * 超管是平台运营者，不是「新人」，不参与新人初始密码流程：
 * 既不强制改初始密码，也不弹新人功能速览。
 */
function isSuperAdminSubject(subjectId: string): boolean {
  const admin = loadAdminAccounts().accounts.find(a => a.id === subjectId);
  if (admin) return admin.role === 'SUPER_ADMIN';

  const member = findMember(subjectId);
  if (!member) return false;
  const applied = applyGrantToMember(member);
  return applied.primaryRole === 'SUPER_ADMIN'
    || (applied.roles || []).includes('SUPER_ADMIN');
}

function passcodeStatusFor(subjectId: string): PasscodeStatus {
  const notChanged = (changedAt: string | null): PasscodeStatus => ({
    needChange: !changedAt,
    changedAt,
    isDefaultAccount: !changedAt,
    defaultPasscode: DEFAULT_PASSCODE_HINT
  });

  // 2026-12-14：超级管理员豁免初始密码强制修改
  if (isSuperAdminSubject(subjectId)) {
    return { needChange: false, changedAt: null, isDefaultAccount: false, defaultPasscode: DEFAULT_PASSCODE_HINT };
  }

  // 管理员账号库（admin 等）
  const admin = loadAdminAccounts().accounts.find(a => a.id === subjectId);
  if (admin) return notChanged(admin.passwordChangedAt);

  // 员工口令库（按目录身份映射到工号）
  const member = findMember(subjectId);
  const empNo = member?.empNo || '';
  if (!empNo) return { needChange: false, changedAt: null, isDefaultAccount: false, defaultPasscode: DEFAULT_PASSCODE_HINT };
  const rec = loadTestPasscodes()[empNo];
  if (!rec) return { needChange: false, changedAt: null, isDefaultAccount: false, defaultPasscode: DEFAULT_PASSCODE_HINT };
  return notChanged(rec.changedAt);
}

// P1 修复（2026-12-04）：登录失败限速（同一账号+IP，5 次失败锁 15 分钟）
interface LoginFailState { count: number; lockedUntil: number; }
const loginFailStates = new Map<string, LoginFailState>();
function loginFailKey(identifier: string, ip: string): string { return `${identifier.toLowerCase()}|${ip}`; }
function isLoginLocked(key: string): boolean {
  const st = loginFailStates.get(key);
  if (!st) return false;
  if (st.lockedUntil > Date.now()) return true;
  if (st.lockedUntil && st.lockedUntil <= Date.now()) loginFailStates.delete(key);
  return false;
}
function recordLoginFail(key: string): void {
  const st = loginFailStates.get(key) || { count: 0, lockedUntil: 0 };
  st.count += 1;
  if (st.count >= 5) { st.lockedUntil = Date.now() + 15 * 60 * 1000; st.count = 0; }
  loginFailStates.set(key, st);
}
function clearLoginFail(key: string): void { loginFailStates.delete(key); }
function clientIp(req: express.Request): string {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
}

interface DirectoryIdentity {
  id: string;
  empNo: string;
  name: string;
  email: string;
  jobTitle: string;
  deptId: string;
  deptPath: string;
  department: string;
  roles: string[];
  primaryRole: string;
  securityLevel: 'L1' | 'L2' | 'L3' | 'L4';
  employmentType: 'REGULAR' | 'INTERN' | 'CONTRACTOR';
  workLocation: string;
  joinedAt: string;
  avatar: string;
  /** 数据来源：dingtalk / admin-created / demo-persona */
  _source?: string;
  /** 平台内置虚构演示人物（不计入真实榜单） */
  _demo?: boolean;
}

function makeAvatarSvg(label: string, c1: string, c2: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="120" height="120" rx="60" fill="url(#g)"/><circle cx="60" cy="60" r="56" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/><text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="38" font-weight="700">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// 演示用 mock 人员（USE_MOCK_DIRECTORY=true 时启用；默认读钉钉同步的 directory.json）
const MOCK_DIRECTORY_IDENTITIES: DirectoryIdentity[] = [
  {
    id: 'usr_001',
    empNo: 'YS-1001',
    name: '林语澄',
    email: 'yucheng.lin@yisheng-corp.com',
    avatar: makeAvatarSvg('语澄', '#2563EB', '#4F46E5'),
    jobTitle: '资深全栈架构师',
    deptId: 'dept_arch',
    deptPath: '翼声科技集团 / 平台研发中心 / 业务架构部',
    department: '平台研发中心 · 业务架构部',
    roles: ['EMPLOYEE'],
    primaryRole: 'EMPLOYEE',
    securityLevel: 'L2',
    employmentType: 'REGULAR',
    workLocation: '上海总部园区 A座',
    joinedAt: '2023-04-12'
  },
  {
    id: 'usr_002',
    empNo: 'YS-1002',
    name: '陈峻峰',
    email: 'junfeng.chen@yisheng-corp.com',
    avatar: makeAvatarSvg('峻峰', '#0F172A', '#1E3A8A'),
    jobTitle: '基础架构部总监',
    deptId: 'dept_infra',
    deptPath: '翼声科技集团 / 平台研发中心 / 基础架构部',
    department: '平台研发中心 · 基础架构部',
    roles: ['DEPT_LEADER', 'EMPLOYEE'],
    primaryRole: 'DEPT_LEADER',
    securityLevel: 'L3',
    employmentType: 'REGULAR',
    workLocation: '上海总部园区 A座',
    joinedAt: '2021-08-19'
  },
  {
    id: 'usr_003',
    empNo: 'YS-1003',
    name: '苏曼宁',
    email: 'manning.su@yisheng-corp.com',
    avatar: makeAvatarSvg('曼宁', '#F59E0B', '#D97706'),
    jobTitle: '高级企业文化运营专家',
    deptId: 'dept_hr',
    deptPath: '翼声科技集团 / 人力资源与文化部',
    department: '人力资源与文化部',
    roles: ['HR_OPERATOR', 'EMPLOYEE'],
    primaryRole: 'HR_OPERATOR',
    securityLevel: 'L3',
    employmentType: 'REGULAR',
    workLocation: '上海总部园区 B座',
    joinedAt: '2022-03-01'
  },
  {
    id: 'usr_004',
    empNo: 'YS-1004',
    name: '韩筱婷',
    email: 'xiaoting.han@yisheng-corp.com',
    avatar: makeAvatarSvg('筱婷', '#EC4899', '#9333EA'),
    jobTitle: '文化社区主编 & 体验负责人',
    deptId: 'dept_ux',
    deptPath: '翼声科技集团 / 用户体验与设计中心',
    department: '用户体验与设计中心',
    roles: ['CULTURE_ADMIN', 'EMPLOYEE'],
    primaryRole: 'CULTURE_ADMIN',
    securityLevel: 'L3',
    employmentType: 'REGULAR',
    workLocation: '北京研发分部',
    joinedAt: '2022-11-15'
  },
  {
    id: 'usr_005',
    empNo: 'YS-1005',
    name: '王守模',
    email: 'jingyuan.zhang@yisheng-corp.com',
    avatar: makeAvatarSvg('守模', '#1E40AF', '#0F172A'),
    jobTitle: '联合创始人 / CTO',
    deptId: 'dept_exec',
    deptPath: '翼声科技集团 / 集团管理层',
    department: '集团管理层',
    roles: ['SUPER_ADMIN', 'DEPT_LEADER', 'EMPLOYEE'],
    primaryRole: 'SUPER_ADMIN',
    securityLevel: 'L4',
    employmentType: 'REGULAR',
    workLocation: '上海总部园区 A座',
    joinedAt: '2018-01-10'
  },
  {
    id: 'usr_006',
    empNo: 'YS-1098',
    name: '周子昂',
    email: 'ziang.zhou@yisheng-corp.com',
    avatar: makeAvatarSvg('子昂', '#0EA5E9', '#2563EB'),
    jobTitle: '前端开发实习生',
    deptId: 'dept_arch',
    deptPath: '翼声科技集团 / 平台研发中心 / 业务架构部',
    department: '平台研发中心 · 业务架构部',
    roles: ['EMPLOYEE'],
    primaryRole: 'EMPLOYEE',
    securityLevel: 'L1',
    employmentType: 'INTERN',
    workLocation: '上海总部园区 A座',
    joinedAt: '2026-07-01'
  }
];

/**
 * 人员目录（2026-12-01）：默认读钉钉真实通讯录同步产物 src/data/directory.json。
 * 设 USE_MOCK_DIRECTORY=true 可切回内置 mock（无钉钉权限/本地开发时用）。
 * 同步脚本见「钉钉人员对接实施计划.md」。
 */
function loadDirectory(): DirectoryIdentity[] {
  if (process.env.USE_MOCK_DIRECTORY === 'true') return MOCK_DIRECTORY_IDENTITIES;
  try {
    const file = path.resolve(__dirname, 'src/data/directory.json');
    const rows = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>[];
    const list = rows.map((r) => ({
      id: String(r.id ?? ''),
      empNo: String(r.empNo ?? ''),
      name: String(r.name ?? ''),
      email: String(r.email ?? ''),
      avatar: String(r.avatar ?? ''),
      jobTitle: String(r.jobTitle ?? ''),
      deptId: String(r.deptId ?? ''),
      deptPath: String(r.deptPath ?? ''),
      department: String(r.department ?? ''),
      roles: (r.roles as string[]) ?? ['EMPLOYEE'],
      primaryRole: String(r.primaryRole ?? 'EMPLOYEE'),
      securityLevel: (r.securityLevel as DirectoryIdentity['securityLevel']) ?? 'L2',
      employmentType: (r.employmentType as DirectoryIdentity['employmentType']) ?? 'REGULAR',
      workLocation: String(r.workLocation ?? ''),
      joinedAt: String(r.joinedAt ?? ''),
      _source: r._source ? String(r._source) : undefined,
      _demo: r._demo === true || String(r._source || '').startsWith('demo')
    })).filter((r) => r.name && r.empNo);
    if (list.length) return list;
  } catch (err) {
    console.warn('[directory] 读取钉钉目录失败，回退 mock：', (err as Error).message);
  }
  return MOCK_DIRECTORY_IDENTITIES;
}
/**
 * 人员目录缓存（2026-12-14）：从 const 改为 let，支持后台新增员工后热加载。
 * 原先是启动一次性加载，新增员工必须重启服务；现在写入 directory.json 后
 * 调 reloadDirectory() 即可让 /api/directory 与 findMember 立即看到新人。
 */
let DIRECTORY_IDENTITIES: DirectoryIdentity[] = loadDirectory();

interface DepartmentNode {
  id: string;
  name: string;
  code: string;
  parentId: string | null;
  leaderName: string;
  costCenter: string;
  headcount: number;
}

/**
 * 由真实人员目录推导部门树（2026-12-11）。
 *
 * 目录里的 deptPath 形如「东莞公司 / 综合管理部 / 人力政策与方案课」，
 * 按路径逐级建节点：叶子节点用成员自己的 deptId，中间层级用 dept_seg_* 生成，
 * 保证「同一个部门既作为上级出现、又作为直属部门出现」时不会分裂成两个节点。
 */
function buildDepartments(list: DirectoryIdentity[]): DepartmentNode[] {
  // 叶子路径 → 部门 id（同一路径下的成员 deptId 一致）
  const leafIdByPath = new Map<string, string>();
  for (const m of list) {
    const p = (m.deptPath || '').trim();
    if (p && m.deptId) leafIdByPath.set(p, m.deptId);
  }

  const segId = (path: string): string =>
    leafIdByPath.get(path) || `dept_seg_${path.split(' / ').length}_${path.split(' / ').pop()}`;

  const paths = new Set<string>();
  for (const m of list) {
    const segs = (m.deptPath || m.department || '').split('/').map(s => s.trim()).filter(Boolean);
    for (let i = 1; i <= segs.length; i++) paths.add(segs.slice(0, i).join(' / '));
  }

  // 节点 id：叶子用成员自己的 deptId；根节点固定 dept_root；中间层级用 dept_seg_*
  const nodeIdOf = (path: string): string => {
    const leaf = leafIdByPath.get(path);
    if (leaf) return leaf;
    const segs = path.split(' / ');
    return segs.length === 1 ? 'dept_root' : segId(path);
  };

  const nodes = new Map<string, DepartmentNode>();
  for (const path of paths) {
    const segs = path.split(' / ');
    const name = segs[segs.length - 1];
    const parentPath = segs.length > 1 ? segs.slice(0, -1).join(' / ') : null;
    const id = nodeIdOf(path);
    nodes.set(path, {
      id,
      name,
      code: `ORG-${id}`,
      parentId: parentPath ? nodeIdOf(parentPath) : null,
      leaderName: '',
      costCenter: '',
      headcount: 0
    });
  }

  // headcount 按子树统计：根节点=全员数，中间节点=含下级
  for (const m of list) {
    const segs = (m.deptPath || m.department || '').split('/').map(s => s.trim()).filter(Boolean);
    for (let i = 1; i <= segs.length; i++) {
      const node = nodes.get(segs.slice(0, i).join(' / '));
      if (node) node.headcount += 1;
    }
  }

  return [...nodes.values()];
}

let DIRECTORY_DEPARTMENTS: DepartmentNode[] = buildDepartments(DIRECTORY_IDENTITIES);

/** 热加载目录：新增员工写入 directory.json 后调用，立即生效无需重启 */
function reloadDirectory(): void {
  DIRECTORY_IDENTITIES = loadDirectory();
  DIRECTORY_DEPARTMENTS = buildDepartments(DIRECTORY_IDENTITIES);
}

interface TokenPayload {
  jti: string;
  sub: string;
  role: string;
  authMethod: 'OIDC_SSO' | 'QR_SCAN' | 'CREDENTIAL' | 'DINGTALK_OAUTH';
  providerName: string;
  networkZone: 'INTRANET' | 'VPN' | 'PUBLIC';
  deviceTrust: 'TRUSTED_CORP' | 'BYOD';
  mfaVerified: boolean;
  iat: number;
  exp: number;
}

// P1 修复（2026-12-04）：吊销列表落盘，重启后仍有效
const REVOKED_FILE = path.resolve(__dirname, 'src/data/revokedTokens.json');
function loadRevokedTokens(): Set<string> {
  try {
    const arr = JSON.parse(fs.readFileSync(REVOKED_FILE, 'utf8')) as string[];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch { return new Set(); }
}
function saveRevokedTokens(set: Set<string>): void {
  try { fs.writeFileSync(REVOKED_FILE, JSON.stringify([...set], null, 2) + '\n', 'utf8'); }
  catch { /* 写失败不影响内存态 */ }
}
const revokedTokenIds = loadRevokedTokens();

/**
 * 钉钉 OAuth2 扫码登录（2026-12-01）。
 * 凭证取自环境变量：DINGTALK_APP_KEY / DINGTALK_APP_SECRET / DINGTALK_REDIRECT_URI。
 * 未配置时前端自动隐藏钉钉登录入口，其他登录方式不受影响。
 */
const DINGTALK_APP_KEY = process.env.DINGTALK_APP_KEY?.trim() || '';
const DINGTALK_APP_SECRET = process.env.DINGTALK_APP_SECRET?.trim() || '';
const DINGTALK_REDIRECT_URI =
  process.env.DINGTALK_REDIRECT_URI?.trim() ||
  (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
    ? `${process.env.APP_URL.replace(/\/$/, '')}/api/auth/dingtalk/callback`
    : '');
const dingtalkOAuthEnabled = Boolean(DINGTALK_APP_KEY && DINGTALK_APP_SECRET && DINGTALK_REDIRECT_URI);
/** state 防 CSRF：一次性随机串，5 分钟有效 */
const dingtalkStates = new Map<string, number>();
function newDingtalkState(): string {
  const st = crypto.randomBytes(16).toString('hex');
  dingtalkStates.set(st, Date.now() + 5 * 60 * 1000);
  // 清理过期 state
  for (const [k, exp] of dingtalkStates) if (exp < Date.now()) dingtalkStates.delete(k);
  return st;
}
function consumeDingtalkState(st: string): boolean {
  const exp = dingtalkStates.get(st);
  if (!exp || exp < Date.now()) return false;
  dingtalkStates.delete(st);
  return true;
}
/** 用 code 换 userAccessToken，再取钉钉 userId */
async function exchangeDingtalkCode(code: string): Promise<{ userId: string; corpId: string }> {
  const tokenRes = await fetch('https://api.dingtalk.com/v1.0/oauth2/userAccessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      clientId: DINGTALK_APP_KEY,
      clientSecret: DINGTALK_APP_SECRET,
      code,
      grantType: 'authorization_code',
    }),
  });
  const tokenData = (await tokenRes.json()) as { accessToken?: string; error?: unknown };
  if (!tokenRes.ok || !tokenData.accessToken) {
    throw new Error(`钉钉 token 交换失败: ${JSON.stringify(tokenData.error ?? tokenData).slice(0, 200)}`);
  }
  // 取用户身份（corpId + userId）
  const userRes = await fetch('https://api.dingtalk.com/v1.0/contact/users/me', {
    headers: { Authorization: `Bearer ${tokenData.accessToken}` },
  });
  const userData = (await userRes.json()) as { userId?: string; corpId?: string; errcode?: number; errmsg?: string };
  if (!userRes.ok || !userData.userId) {
    throw new Error(`钉钉身份读取失败: ${userData.errmsg ?? JSON.stringify(userData).slice(0, 200)}`);
  }
  return { userId: userData.userId, corpId: userData.corpId ?? '' };
}
/**
 * 公司统一 SSO（OAuth2 授权码模式，2026-12-22 接入）。
 * 与钉钉 OAuth 是两套协议：这里走 SSO 站点 /sso/oauth/* 接口。
 * appSecret 只从环境变量读取，绝不进 git / 前端 / 日志。
 */
const HYNN_SSO_API = 'https://sso.hynn.com.cn:1886/api';
const HYNN_SSO_AUTHORIZE = 'https://sso.hynn.com.cn:1886/sso/oauth/authorize';
const HYNN_SSO_APP_KEY = process.env.HYNN_SSO_APP_KEY?.trim() || '1016';
const HYNN_SSO_APP_SECRET = process.env.HYNN_SSO_APP_SECRET?.trim() || '';
const HYNN_SSO_CALLBACK = process.env.HYNN_SSO_CALLBACK?.trim() || 'https://10.10.3.7/YI-SHENG/login';
const hynnSsoEnabled = Boolean(HYNN_SSO_APP_SECRET);
/** state：一次性、5 分钟有效（SSO 只透传不校验，由本应用自行防重放） */
const hynnSsoStates = new Map<string, number>();
function newHynnSsoState(): string {
  const st = crypto.randomBytes(16).toString('hex');
  hynnSsoStates.set(st, Date.now() + 5 * 60 * 1000);
  for (const [k, exp] of hynnSsoStates) if (exp < Date.now()) hynnSsoStates.delete(k);
  return st;
}
function consumeHynnSsoState(st: string): boolean {
  const exp = hynnSsoStates.get(st);
  if (!exp || exp < Date.now()) return false;
  hynnSsoStates.delete(st);
  return true;
}
/** code → accessToken → loginInfo（任一步失败即抛错，fail-closed） */
async function fetchHynnSsoLoginInfo(code: string): Promise<any> {
  const tokenRes = await fetch(`${HYNN_SSO_API}/sso/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code, appKey: HYNN_SSO_APP_KEY, appSecret: HYNN_SSO_APP_SECRET
    }).toString()
  });
  const tokenData = await tokenRes.json().catch(() => ({})) as any;
  const accessToken = tokenData?.data?.accessToken || tokenData?.accessToken;
  if (!tokenRes.ok || !accessToken) throw new Error('授权码无效、已过期或应用密钥错误');
  const infoRes = await fetch(`${HYNN_SSO_API}/sso/oauth/loginInfo?appKey=${encodeURIComponent(HYNN_SSO_APP_KEY)}`, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  const infoData = await infoRes.json().catch(() => ({})) as any;
  if (!infoRes.ok || infoData?.code !== 200 || !infoData?.data) throw new Error('获取 SSO 登录信息失败');
  return infoData.data;
}

// SEC-07 修复（2026-12-16）：口令声明持久化——原来纯内存，服务重启后初始化窗口会重新打开
const CREDENTIAL_CLAIM_FILE = path.join(__dirname, 'src/data/.credential-claim.json');
function loadCredentialClaim(): { salt: string; hash: string } | null {
  try {
    const raw = fs.readFileSync(CREDENTIAL_CLAIM_FILE, 'utf8');
    const parsed = JSON.parse(raw) as { salt: string; hash: string };
    return parsed?.salt && parsed?.hash ? parsed : null;
  } catch { return null; }
}
function saveCredentialClaim(v: { salt: string; hash: string } | null): void {
  try {
    if (v) fs.writeFileSync(CREDENTIAL_CLAIM_FILE, JSON.stringify(v), { mode: 0o600 });
    else fs.rmSync(CREDENTIAL_CLAIM_FILE, { force: true });
  } catch { /* 只读环境降级为内存态 */ }
}
let claimedCredentialHash: { salt: string; hash: string } | null = loadCredentialClaim();

function hashPasscode(passcode: string, saltHex: string): string {
  return crypto.scryptSync(passcode, Buffer.from(saltHex, 'hex'), 64).toString('hex');
}

// ===== 管理员账号库（JSON 持久化，密码 scrypt 加盐哈希，不存明文） =====
const ADMIN_ACCOUNTS_FILE = path.resolve(__dirname, 'src/data/adminAccounts.json');

interface AdminAccount {
  id: string;
  username: string;
  displayName: string;
  employeeNo: string;
  salt: string;
  passwordHash: string;
  role: string;
  enabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  passwordChangedAt: string | null;
}
interface AdminAccountStore { version: number; accounts: AdminAccount[]; }

function loadAdminAccounts(): AdminAccountStore {
  try {
    const data = JSON.parse(fs.readFileSync(ADMIN_ACCOUNTS_FILE, 'utf8')) as AdminAccountStore;
    return data && Array.isArray(data.accounts) ? data : { version: 1, accounts: [] };
  } catch { return { version: 1, accounts: [] }; }
}
function saveAdminAccounts(store: AdminAccountStore): void {
  fs.writeFileSync(ADMIN_ACCOUNTS_FILE, JSON.stringify(store, null, 2) + '\n', 'utf8');
}
function findAdminAccount(username: string): AdminAccount | undefined {
  const u = username.trim().toLowerCase();
  return loadAdminAccounts().accounts.find(a => a.enabled && a.username.toLowerCase() === u);
}
/** 管理员账号 → 组织成员身份（用于签 JWT，复用现有成员体系） */
function adminToMember(account: AdminAccount): DirectoryIdentity {
  const byEmp = account.employeeNo ? findMember(account.employeeNo) : undefined;
  if (byEmp) return byEmp;
  return {
    id: account.id, empNo: account.employeeNo || account.username,
    name: account.displayName, email: `${account.username}@yisheng.local`,
    avatar: `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="60" fill="#2563EB"/><text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" fill="#fff" font-size="42" font-weight="700">${account.displayName.slice(0, 1)}</text></svg>`)}`,
    department: '综合管理部', deptId: 'dept_arch', deptPath: '恒翼能 / 综合管理部',
    jobTitle: account.displayName,
    role: account.role, primaryRole: account.role,
    roles: [account.role],
    securityLevel: 'L4', employmentType: 'REGULAR', // 2026-12-09: SUPER_ADMIN升L4，解锁RBAC策略管理面板
    workLocation: '园区', joinedAt: account.createdAt.slice(0, 10),
    clearance: 'L3'
  } as DirectoryIdentity;
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// ===== IAM 权限授权表（2026-12-09）=====
// 权限配置从浏览器 localStorage 迁到服务端：登录时用授权表签发角色，
// 否则「给人设了超管，他登录后能看页面但写接口 403」——token 里还是目录旧角色。
const IAM_STORE_FILE = path.resolve(__dirname, 'src/data/iamPermissionStore.json');

// ===== 社区数据桶（2026-12-11：让 31 人看到同一份社区，而非各自浏览器本地）=====
const COMMUNITY_STORE_FILE = path.resolve(__dirname, 'src/data/communityStore.json');

interface CommunityStore {
  version: number;          // 乐观锁：每次写入 +1，冲突返回 409 让前端重新拉取
  updatedAt: string;
  posts: unknown[];
  praiseCards: unknown[];
  comments: Record<string, unknown[]>;
}

function loadCommunityStore(): CommunityStore {
  try {
    const parsed = JSON.parse(fs.readFileSync(COMMUNITY_STORE_FILE, 'utf8')) as Partial<CommunityStore>;
    return {
      version: Number(parsed.version) || 0,
      updatedAt: parsed.updatedAt || '',
      posts: Array.isArray(parsed.posts) ? parsed.posts : [],
      praiseCards: Array.isArray(parsed.praiseCards) ? parsed.praiseCards : [],
      comments: parsed.comments && typeof parsed.comments === 'object' ? parsed.comments : {}
    };
  } catch {
    return { version: 0, updatedAt: '', posts: [], praiseCards: [], comments: {} };
  }
}

/**
 * 原子写盘（2026-12-14）：先写同目录临时文件再 rename。
 * 直接 writeFileSync 覆盖大文件（社区 store 已 445KB）时，若进程被 kill 或断电，
 * 可能留下截断的半截 JSON，导致全员数据损坏。rename 在同一文件系统上是原子操作。
 */
function writeJsonAtomic(file: string, data: unknown): void {
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* tmp 不存在则忽略 */ }
    throw e;
  }
}

function saveCommunityStore(store: CommunityStore): void {
  writeJsonAtomic(COMMUNITY_STORE_FILE, store);
}

// ===== 活动数据桶（2026-12-14：让 31 人看到同一份活动状态与报名人数）=====
// 原来活动整体存在各人浏览器 localStorage：后台改「已结束」只对管理员自己生效，
// 报名人数各自独立。现在服务端存权威快照，前端退化为缓存 + 轮询。
// 个人报名态（是否报名/签到）仍按 uid 留在本机，不进这个全局快照。
const ACTIVITIES_STORE_FILE = path.resolve(__dirname, 'src/data/activitiesStore.json');

interface ActivitiesStore {
  version: number;          // 乐观锁：每次写入 +1，冲突返回 409
  updatedAt: string;
  activities: Record<string, unknown>[];
}

function loadActivitiesStore(): ActivitiesStore {
  try {
    const parsed = JSON.parse(fs.readFileSync(ACTIVITIES_STORE_FILE, 'utf8')) as Partial<ActivitiesStore>;
    return {
      version: Number(parsed.version) || 0,
      updatedAt: parsed.updatedAt || '',
      activities: Array.isArray(parsed.activities) ? parsed.activities : []
    };
  } catch {
    return { version: 0, updatedAt: '', activities: [] };
  }
}

function saveActivitiesStore(store: ActivitiesStore): void {
  writeJsonAtomic(ACTIVITIES_STORE_FILE, store);
}

// ===== 用户成长/积分权威账本（2026-12-14）=====
// 原积分/成长/流水/任务全在浏览器 localStorage：清缓存就丢分、可随意篡改。
// 服务端按 uid 存一份权威快照，前端退化为缓存 + 同步；服务端做单调校验兜底。
const POINTS_STORE_FILE = path.resolve(__dirname, 'src/data/pointsStore.json');

interface UserPointsState {
  version: number;
  updatedAt: string;
  point: unknown;
  growth: unknown;
  flows: unknown[];
  tasks: unknown[];
  records: unknown[];
  quota: unknown;
  /** 2026-12-18 经验账本（4类质量行为去重/频次/上限 依赖它，必须随账号同步） */
  ledger?: unknown;
}

interface PointsStore {
  users: Record<string, UserPointsState>;
}

function loadPointsStore(): PointsStore {
  try {
    const parsed = JSON.parse(fs.readFileSync(POINTS_STORE_FILE, 'utf8')) as Partial<PointsStore>;
    return { users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {} };
  } catch {
    return { users: {} };
  }
}

function savePointsStore(store: PointsStore): void {
  writeJsonAtomic(POINTS_STORE_FILE, store);
}
// 2026-12-10 角色精简：后台入口不再按固定角色名，改为按「是否有 admin:console:enter」动态判定
const BUILTIN_BACKEND_ROLES = ['SUPER_ADMIN', 'AUDITOR'];

interface IamRoleDef {
  key: string;
  name?: string;
  bTitle: string;
  desc?: string;
  builtin?: boolean;
  dataScope?: string;
  permissionCodes: string[];
}

interface IamMemberGrant {
  memberId: string;
  roleKeys: string[];
  extraPermissions?: string[];
  deniedPermissions?: string[];
  dataScope?: string;
  expiresAt?: string;
  updatedAt?: string;
  reason?: string;
}

interface IamPermissionStore {
  version: number;
  updatedAt: string;
  roleDefs: IamRoleDef[];
  memberGrants: Record<string, IamMemberGrant>;
}

function emptyIamStore(): IamPermissionStore {
  return { version: 1, updatedAt: '', roleDefs: [], memberGrants: {} };
}

function loadIamStore(): IamPermissionStore {
  try {
    const parsed = JSON.parse(fs.readFileSync(IAM_STORE_FILE, 'utf8')) as Partial<IamPermissionStore>;
    return {
      version: parsed.version ?? 1,
      updatedAt: parsed.updatedAt ?? '',
      roleDefs: Array.isArray(parsed.roleDefs) ? parsed.roleDefs : [],
      memberGrants:
        parsed.memberGrants && typeof parsed.memberGrants === 'object' ? parsed.memberGrants : {}
    };
  } catch {
    return emptyIamStore();
  }
}

function saveIamStore(store: IamPermissionStore): void {
  fs.writeFileSync(IAM_STORE_FILE, JSON.stringify(store, null, 2) + '\n', 'utf8');
}

/** 后台入口角色白名单：内置 4 个 + 授权表里含 admin:console:enter 的自定义角色 */
function opsAllowedRoles(): string[] {
  const store = loadIamStore();
  const custom = store.roleDefs
    .filter(r => Array.isArray(r.permissionCodes) && r.permissionCodes.includes('admin:console:enter'))
    .map(r => r.key);
  return [...new Set([...BUILTIN_BACKEND_ROLES, ...custom])];
}

/** 能管权限的角色：超管 + 授权表里显式带 iam:org:manage 的角色（收紧读全量授权表的口子） */
function iamAdminRoles(): string[] {
  const store = loadIamStore();
  const roles = store.roleDefs
    .filter(r => Array.isArray(r.permissionCodes) && r.permissionCodes.includes('iam:org:manage'))
    .map(r => r.key);
  return [...new Set(['SUPER_ADMIN', ...roles])];
}

/** 取该账号在授权表里的角色；null = 没有授权记录，沿用目录身份 */
function grantedRolesFor(subjectId: string): string[] | null {
  const grant = loadIamStore().memberGrants[subjectId];
  if (!grant) return null;
  if (grant.expiresAt) {
    const t = Date.parse(grant.expiresAt);
    if (Number.isFinite(t) && t < Date.now()) return null; // 过期授权自动失效
  }
  const keys = (grant.roleKeys || []).filter(k => typeof k === 'string' && k);
  return keys.length ? keys : null;
}

/** 把授权表角色套到目录身份上：登录签发 / /api/auth/me / 后台守卫三处统一走这里 */
function applyGrantToMember(member: DirectoryIdentity): DirectoryIdentity {
  const keys = grantedRolesFor(member.id);
  if (!keys) return member;
  const backend = keys.filter(k => k !== 'EMPLOYEE');
  const primary = keys.includes('SUPER_ADMIN') ? 'SUPER_ADMIN' : backend[0] || 'EMPLOYEE';
  const roles = [...new Set([...keys, 'EMPLOYEE'])];
  return { ...member, roles, primaryRole: primary, role: primary } as DirectoryIdentity;
}

function signSessionToken(payload: TokenPayload): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

/** 从请求头取登录主体（商城管理审计用） */
function claimsSub(req: any): string {
  const h = String(req.headers.authorization || '');
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  return verifySessionToken(token)?.sub || 'unknown';
}
function claimsName(req: any): string {
  const sub = claimsSub(req);
  const m = findMember(sub);
  return (m as any)?.name || sub;
}

function verifySessionToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  if (!constantTimeEquals(signature, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) return null;
    if (revokedTokenIds.has(parsed.jti)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function findMember(identifier: string): DirectoryIdentity | undefined {
  const normalized = identifier.trim().toLowerCase();
  return DIRECTORY_IDENTITIES.find(
    m =>
      m.id.toLowerCase() === normalized ||
      m.empNo.toLowerCase() === normalized ||
      m.email.toLowerCase() === normalized ||
      m.email.split('@')[0].toLowerCase() === normalized ||
      m.name.toLowerCase() === normalized
  );
}

function issueAuthBundle(
  member: DirectoryIdentity,
  opts: {
    authMethod: 'OIDC_SSO' | 'QR_SCAN' | 'CREDENTIAL' | 'DINGTALK_OAUTH';
    providerName: string;
    networkZone: 'INTRANET' | 'VPN' | 'PUBLIC';
    deviceTrust: 'TRUSTED_CORP' | 'BYOD';
    mfaVerified: boolean;
  }
) {
  const now = Date.now();
  const expiresAtMs = now + 8 * 60 * 60 * 1000;
  const sessionId = `sso_${crypto.randomUUID().slice(0, 12)}`;

  // 关键：签发的角色取自 IAM 授权表（后台配的权限），不是目录里的旧角色
  const effective = applyGrantToMember(member);

  const token = signSessionToken({
    jti: sessionId,
    sub: effective.id,
    role: effective.primaryRole,
    authMethod: opts.authMethod,
    providerName: opts.providerName,
    networkZone: opts.networkZone,
    deviceTrust: opts.deviceTrust,
    mfaVerified: opts.mfaVerified,
    iat: now,
    exp: expiresAtMs
  });

  return {
    token,
    member: effective,
    // 2026-12-11：随登录包一起下发初始密码状态，前端据此决定是否弹「新人指引」
    passcode: passcodeStatusFor(effective.id),
    session: {
      sessionId,
      authMethod: opts.authMethod,
      providerName: opts.providerName,
      issuedAt: new Date(now).toLocaleString(),
      expiresAt: new Date(expiresAtMs).toLocaleString(),
      ipAddress: opts.networkZone === 'INTRANET' ? '10.24.18.62' : '180.168.42.19',
      networkZone: opts.networkZone,
      deviceTrust: opts.deviceTrust,
      mfaVerified: opts.mfaVerified
    }
  };
}

async function startServer() {
  // ===== SEC-03 服务端安全审计：关键操作埋点（2026-12-16）=====
  // 覆盖台账四类：改IAM授权 / 管理员账号操作 / 改密码 / 积分消耗。appendAudit 同步落盘（opsCore）。
  function auditFromReq(req: express.Request, action: string, detail: { targetId?: string; targetLabel?: string; reason?: string }): void {
    try {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
      const claims = verifySessionToken(token);
      appendAudit({
        operator: claims?.sub || 'anonymous',
        action,
        ...detail
      });
    } catch { /* 审计失败不阻断业务主流程 */ }
  }

  const app = express();
  // 文化视频上传：base64 视频可达数十 MB，给该路由单独放宽 body 上限；
  // body-parser 解析后 req.body 已填充，下面的全局 json 中间件会自动跳过，其余接口仍受限 10mb。
  app.post('/api/admin/culture/video', express.json({ limit: '120mb' }));
  app.use(express.json({ limit: '10mb' })); // 社区配图为内联 base64，单帖可能数百 KB

  // ===== 安全加固中间件（2026-12-16 SEC-02/SEC-04）=====
  // SEC-02 安全响应头：CSP 与站点资源匹配（Google Fonts 外链 + Vite 内联启动脚本 + base64 配图）
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",   // index.html 启动脚本为内联；业务脚本均为外链
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        "img-src 'self' data: blob: https:",   // 头像/配图允许外链与 base64
        "media-src 'self' blob: data:",        // 文化视频：服务端同源 HTTP + 兼容历史 blob URL
        "connect-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "object-src 'none'"
      ].join('; ')
    );
    next();
  });

  // SEC-04 写接口限流：按 IP 滑动窗口，写方法每 IP 每分钟 40 次（正常交互远低于此，防脚本刷写）
  const WRITE_RATE_LIMIT = 40;
  const WRITE_RATE_WINDOW_MS = 60 * 1000;
  const writeRateMap = new Map<string, { count: number; windowStart: number }>();
  app.use((req, res, next) => {
    if (!['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) return next();
    const ip = ((req.headers['x-forwarded-for'] as string) || '').split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const st = writeRateMap.get(ip);
    if (!st || now - st.windowStart > WRITE_RATE_WINDOW_MS) {
      writeRateMap.set(ip, { count: 1, windowStart: now });
      return next();
    }
    st.count += 1;
    if (st.count > WRITE_RATE_LIMIT) {
      res.status(429).json({ error: '操作过于频繁，请稍后再试' });
      return;
    }
    next();
  });
  // 定期清理过期窗口，防内存膨胀；unref 不阻塞进程退出
  const writeRateGcTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of writeRateMap) {
      if (now - v.windowStart > WRITE_RATE_WINDOW_MS) writeRateMap.delete(k);
    }
  }, 5 * 60 * 1000);
  writeRateGcTimer.unref?.();


  // ===== 公司统一 SSO（2026-12-22）=====
  // 前端询问是否可用 + 拿授权地址（无 token）
  app.get('/api/auth/hynn-sso/config', (_req, res) => {
    res.json({ enabled: hynnSsoEnabled, authMethod: 'HYNN_SSO', providerName: '公司统一身份认证' });
  });
  app.get('/api/auth/hynn-sso/login-url', (req, res) => {
    if (!hynnSsoEnabled) { res.status(503).json({ error: '公司统一 SSO 未配置密钥' }); return; }
    const state = newHynnSsoState();
    const callback = typeof req.query.callback === 'string' && req.query.callback.trim()
      ? req.query.callback.trim() : HYNN_SSO_CALLBACK;
    const silent = req.query.silent === 'true';
    const url = `${HYNN_SSO_AUTHORIZE}?appKey=${encodeURIComponent(HYNN_SSO_APP_KEY)}`
      + `&state=${encodeURIComponent(state)}`
      + (silent ? '&silent=true' : '')
      + `&callback=${encodeURIComponent(callback)}`;
    res.json({ code: 200, data: { url, state } });
  });
  // 回调换本系统会话：code/state → SSO 登录信息 → 工号匹配目录 → 签发平台 token
  app.post('/api/auth/hynn-sso/login', async (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const state = typeof req.body?.state === 'string' ? req.body.state.trim() : '';
    if (!code || !state || !consumeHynnSsoState(state)) {
      res.status(400).json({ error: 'state 校验失败或 code 为空' }); return;
    }
    try {
      const info = await fetchHynnSsoLoginInfo(code);
      const empNo = String(info?.user?.employeeNo || '').trim();
      if (!empNo) { res.status(401).json({ error: 'SSO 未返回工号' }); return; }
      // 按工号匹配平台人员目录（findMember 支持 empNo）
      const member = findMember(empNo);
      if (!member) { res.status(403).json({ error: `SSO 工号 ${empNo} 未在平台人员目录中找到` }); return; }
      const bundle = issueAuthBundle(member, {
        authMethod: 'OIDC_SSO',
        providerName: '公司统一身份认证',
        networkZone: 'INTRANET',
        deviceTrust: 'TRUSTED_CORP',
        mfaVerified: true
      });
      res.json({ code: 200, data: { token: bundle.token, user: member, routers: info.routers || [] } });
    } catch (err: any) {
      res.status(401).json({ error: err?.message || 'SSO 登录失败' });
    }
  });

  // 钉钉 OAuth2：前端询问是否可用 + 拿授权地址
  app.get('/api/auth/dingtalk/config', (_req, res) => {
    res.json({
      enabled: dingtalkOAuthEnabled,
      authUrl: dingtalkOAuthEnabled
        ? `https://login.dingtalk.com/oauth2/auth?redirect_uri=${encodeURIComponent(DINGTALK_REDIRECT_URI)}&response_type=code&client_id=${encodeURIComponent(DINGTALK_APP_KEY)}&scope=openid&state=${newDingtalkState()}&prompt=consent`
        : '',
      reason: dingtalkOAuthEnabled ? '' : '未配置 DINGTALK_APP_KEY / APP_SECRET / REDIRECT_URI',
    });
  });

  // 钉钉 OAuth2 回调：code 换身份 → 匹配人员 → 签发平台会话 → 跳回前端
  app.get('/api/auth/dingtalk/callback', async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const fail = (msg: string) => {
      const front = (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? process.env.APP_URL : '/').replace(/\/$/, '');
      res.redirect(`${front}/?loginError=${encodeURIComponent(msg)}`);
    };
    if (!code || !state || !consumeDingtalkState(state)) return fail('钉钉授权状态校验失败，请重试');
    try {
      const { userId } = await exchangeDingtalkCode(code);
      // 匹配同步时记录的钉钉 userId（directory.json 的 _dingtalkUserId）
      // loadDirectory 未透传该字段，这里从原始 json 再读一次做匹配
      const raw = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'src/data/directory.json'), 'utf8')) as Array<Record<string, unknown>>;
      const hit = raw.find((r) => String(r._dingtalkUserId ?? '') === userId);
      const member = hit ? findMember(String(hit.empNo ?? '')) : undefined;
      if (!member) return fail('钉钉身份未在平台人员目录中找到（请先同步通讯录）');
      const bundle = issueAuthBundle(member, {
        authMethod: 'DINGTALK_OAUTH',
        providerName: '钉钉企业身份登录',
        networkZone: 'INTRANET',
        deviceTrust: 'TRUSTED_CORP',
        mfaVerified: true,
      });
      const front = (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? process.env.APP_URL : '/').replace(/\/$/, '');
      // token 放 URL fragment，前端读取后清掉，避免进服务器日志
      res.redirect(`${front}/#dingtalk_token=${encodeURIComponent(bundle.token)}`);
    } catch (err: any) {
      fail(err?.message ?? '钉钉登录失败');
    }
  });

  app.get('/api/auth/status', (_req, res) => {
    const hasEnvPasscode = Boolean(process.env.SSO_ADMIN_PASSCODE?.trim());
    res.json({
      hasEnvPasscode,
      hasClaimedPasscode: Boolean(claimedCredentialHash),
      requiresFirstRunSetup: !hasEnvPasscode && !claimedCredentialHash,
      providers: ['OIDC_SSO', 'QR_SCAN', 'CREDENTIAL']
    });
  });

  app.post('/api/auth/claim-passcode', (req, res) => {
    const envPasscode = process.env.SSO_ADMIN_PASSCODE?.trim();
    if (envPasscode || claimedCredentialHash) {
      res.status(409).json({ error: '企业安全口令已初始化，不支持重复绑定' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6) {
      res.status(400).json({ error: '安全口令长度至少需 6 位字符' });
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    claimedCredentialHash = { salt, hash: hashPasscode(passcode, salt) };
    saveCredentialClaim(claimedCredentialHash);
    res.json({ claimed: true });
  });

  app.post('/api/auth/sso-login', (req, res) => {
    // P0-1：生产/内网正式环境禁用伪造登录，避免任意 identifier 冒充员工
    if (!ENABLE_FAKE_SSO) {
      res.status(403).json({ error: '演示 SSO 已禁用，请使用钉钉授权或管理员账号登录' });
      return;
    }
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const member = findMember(identifier);
    if (!member) {
      res.status(404).json({ error: '统一组织架构中未找到匹配的员工身份标识' });
      return;
    }
    const authMethod =
      req.body?.authMethod === 'QR_SCAN' ? 'QR_SCAN' : 'OIDC_SSO';
    // P0-1：网络区域与 MFA 由服务端判定，不接受客户端声明
    const networkZone: 'INTRANET' | 'VPN' | 'PUBLIC' = 'INTRANET';
    const deviceTrust: 'TRUSTED_CORP' | 'BYOD' = 'TRUSTED_CORP';
    const mfaVerified = false;
    const providerName =
      authMethod === 'QR_SCAN'
        ? '企业移动工作台扫码认证'
        : '翼声集团 OIDC 统一身份网关';

    const bundle = issueAuthBundle(member, {
      authMethod,
      providerName,
      networkZone,
      deviceTrust,
      mfaVerified
    });
    res.json(bundle);
  });

  app.post('/api/auth/credential-login', (req, res) => {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const failKey = loginFailKey(identifier, clientIp(req));
    if (isLoginLocked(failKey)) {
      res.status(429).json({ error: '登录失败次数过多，请 15 分钟后再试' });
      return;
    }
    // 优先：管理员账号库（一人一密，JSON 持久化）
    const admin = findAdminAccount(identifier);
    let member: DirectoryIdentity | undefined;
    if (admin) {
      const candidate = hashPasscode(passcode, admin.salt);
      if (!constantTimeEquals(candidate, admin.passwordHash)) {
        recordLoginFail(failKey); res.status(401).json({ error: '账号或密码校验失败' });
        return;
      }
      member = adminToMember(admin);
      const store = loadAdminAccounts();
      const target = store.accounts.find(a => a.id === admin.id);
      if (target) { target.lastLoginAt = new Date().toISOString(); saveAdminAccounts(store); }
    } else if (ENABLE_TEST_LOGIN && isTestLoginCandidate(identifier)) {
      // 内部测试：目录内员工用工号+独立密码登录（仅 ENABLE_TEST_LOGIN=true 生效）
      member = findMember(identifier);
      if (!member) {
        recordLoginFail(failKey); res.status(401).json({ error: '测试账号未同步到组织目录' });
        return;
      }
      const store = loadTestPasscodes();
      const rec = store[identifier];
      if (!rec || !constantTimeEquals(hashPasscode(passcode, rec.salt), rec.hash)) {
        recordLoginFail(failKey); res.status(401).json({ error: '账号或密码校验失败' });
        return;
      }
    } else {
      // 兼容：旧的全局企业安全口令（未建管理员账号时）
      member = findMember(identifier);
      if (!member) {
        recordLoginFail(failKey); res.status(401).json({ error: '账号或密码校验失败' });
        return;
      }
      const envPasscode = process.env.SSO_ADMIN_PASSCODE?.trim();
      let valid = false;
      if (envPasscode) {
        valid = constantTimeEquals(passcode, envPasscode);
      } else if (claimedCredentialHash) {
        const candidateHash = hashPasscode(passcode, claimedCredentialHash.salt);
        valid = constantTimeEquals(candidateHash, claimedCredentialHash.hash);
      } else {
        res.status(400).json({ error: '请先完成企业安全口令初始化设置' });
        return;
      }
      if (!valid) {
        recordLoginFail(failKey); res.status(401).json({ error: '账号或密码校验失败' });
        return;
      }
    }

    const networkZone =
      req.body?.networkZone === 'VPN' || req.body?.networkZone === 'PUBLIC'
        ? req.body.networkZone
        : 'INTRANET';
    const mfaVerified = Boolean(req.body?.mfaVerified);

    clearLoginFail(failKey);
    const bundle = issueAuthBundle(member, {
      authMethod: 'CREDENTIAL',
      providerName: '统一身份安全凭证网关',
      networkZone,
      deviceTrust: 'TRUSTED_CORP',
      mfaVerified
    });
    res.json(bundle);
  });

  // 自助改密：只认 token.sub（当前登录人），不接受请求体传工号，防越权改他人密码
  app.post('/api/auth/change-password', (req, res) => {
    if (!ENABLE_TEST_LOGIN) { res.status(403).json({ error: '改密功能未启用' }); return; }
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = verifySessionToken(token);
    if (!claims) { res.status(401).json({ error: '会话未认证或已过期' }); return; }
    const oldPass = typeof req.body?.oldPassword === 'string' ? req.body.oldPassword : '';
    const newPass = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPass.length < 6) { res.status(400).json({ error: '新密码至少 6 位' }); return; }
    if (newPass === oldPass) { res.status(400).json({ error: '新密码不能与旧密码相同' }); return; }
    // 2026-12-11：新人引导要求改掉初始密码，故新密码不允许继续用初始口令
    if (newPass === DEFAULT_PASSCODE_HINT) {
      res.status(400).json({ error: `新密码不能使用初始密码 ${DEFAULT_PASSCODE_HINT}，请设置属于你的密码` }); return;
    }
    if (!/[A-Za-z]/.test(newPass) || !/\d/.test(newPass)) {
      res.status(400).json({ error: '新密码需同时包含字母和数字' }); return;
    }

    // 分支 A：管理员账号库（admin 等独立账号）
    const adminStore = loadAdminAccounts();
    const adminAcc = adminStore.accounts.find(a => a.id === claims.sub);
    if (adminAcc) {
      if (!constantTimeEquals(hashPasscode(oldPass, adminAcc.salt), adminAcc.passwordHash)) {
        res.status(401).json({ error: '当前密码不正确' }); return;
      }
      const salt = crypto.randomBytes(16).toString('hex');
      adminAcc.salt = salt;
      adminAcc.passwordHash = hashPasscode(newPass, salt);
      adminAcc.passwordChangedAt = new Date().toISOString();
      saveAdminAccounts(adminStore);
      clearLoginFail(loginFailKey(adminAcc.username, clientIp(req)));
      auditFromReq(req, '管理员密码修改', { targetId: adminAcc.id, targetLabel: adminAcc.username });
      res.json({ ok: true, changedAt: adminAcc.passwordChangedAt, subject: adminAcc.username });
      return;
    }

    // 分支 B：组织目录员工（工号口令库）
    // 2026-12-11 修复：原来只放行 TEST_LOGIN_EMPLOYEES 里的 4 个硬编码工号，
    // 导入的 31 人中其余 27 人以及新入职者全部无法自助改密 —— 新人引导会直接卡死。
    // 现改为：只要身份在组织目录里且有口令记录，就允许本人改密。
    const self = findMember(claims.sub);
    const empNo = self?.empNo || '';
    if (!empNo) {
      res.status(403).json({ error: '当前账号不支持自助改密' }); return;
    }
    const store = loadTestPasscodes();
    const rec = store[empNo];
    if (!rec) {
      res.status(403).json({ error: '当前账号尚未开通独立密码，请联系管理员在后台重置' }); return;
    }
    if (!constantTimeEquals(hashPasscode(oldPass, rec.salt), rec.hash)) {
      res.status(401).json({ error: '当前密码不正确' }); return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    store[empNo] = { salt, hash: hashPasscode(newPass, salt), changedAt: new Date().toISOString() };
    saveTestPasscodes(store);
    clearLoginFail(loginFailKey(empNo, clientIp(req)));
    auditFromReq(req, '员工密码修改', { targetId: claims.sub, targetLabel: empNo });
    res.json({ ok: true, changedAt: store[empNo].changedAt, subject: empNo });
  });

  /**
   * 查询当前账号的初始密码状态（2026-12-11）：
   * 前端据此判断是否需要弹出「新人指引 · 第一步改密」。
   * 只返回布尔结论与时间戳，绝不返回哈希或盐。
   */
  app.get('/api/auth/passcode-status', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) { res.status(401).json({ error: '会话未认证或已过期' }); return; }
    const status = passcodeStatusFor(claims.sub);
    res.json(status);
  });

  // ===== 管理员账号管理 API（仅 SUPER_ADMIN，token 验证） =====
  function requireSuperAdmin(req: express.Request, res: express.Response): boolean {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) { res.status(401).json({ error: '会话未认证或已过期' }); return false; }
    const admin = loadAdminAccounts().accounts.find(a => a.id === claims.sub);
    // 来源1：管理员账号库（admin 等），必须启用且为 SUPER_ADMIN
    if (admin) {
      if (admin.role === 'SUPER_ADMIN' && admin.enabled) return true;
      res.status(403).json({ error: '仅超级管理员可管理账号' });
      return false;
    }
    // 来源2：目录成员经后台 IAM 授权表授予 SUPER_ADMIN（2026-12-22 修复：与 isSuperAdminSubject 同口径，
    // 此前只认管理员账号库，导致目录超管打开「后台权限 → 系统账号」报 403）
    if (isSuperAdminSubject(claims.sub)) return true;
    res.status(403).json({ error: '仅超级管理员可管理账号' });
    return false;
  }
  /** 对外展示：去掉 salt/hash，绝不返回密码哈希 */
  function publicAccount(a: AdminAccount) {
    const { salt, passwordHash, ...rest } = a;
    void salt; void passwordHash;
    return rest;
  }

  app.get('/api/admin/accounts', (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    res.json({ accounts: loadAdminAccounts().accounts.map(publicAccount) });
  });

  app.post('/api/admin/accounts', (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : username;
    const role = typeof req.body?.role === 'string' && req.body.role ? req.body.role : 'EMPLOYEE';
    // 白名单与前端职级体系一致（超管 / 总监 / 经理 / 主管 / 员工 / 只读审计）
    if (!['SUPER_ADMIN', 'DEPT_DIRECTOR', 'DEPT_MANAGER', 'DEPT_SUPERVISOR', 'EMPLOYEE', 'AUDITOR'].includes(role)) {
      res.status(400).json({ error: '角色必须是 SUPER_ADMIN / DEPT_DIRECTOR / DEPT_MANAGER / DEPT_SUPERVISOR / EMPLOYEE / AUDITOR 之一' }); return;
    }
    const employeeNo = typeof req.body?.employeeNo === 'string' ? req.body.employeeNo.trim() : '';
    if (!/^[a-zA-Z0-9_-]{3,32}$/.test(username)) {
      res.status(400).json({ error: '账号需 3-32 位字母、数字、下划线或减号' }); return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: '密码至少 8 位' }); return;
    }
    const store = loadAdminAccounts();
    if (store.accounts.some(a => a.username.toLowerCase() === username.toLowerCase())) {
      res.status(409).json({ error: '账号已存在' }); return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const account: AdminAccount = {
      id: `adm_${Date.now().toString(36)}`,
      username, displayName, employeeNo,
      salt, passwordHash: hashPasscode(password, salt),
      role, enabled: true,
      createdAt: new Date().toISOString(), lastLoginAt: null, passwordChangedAt: null
    };
    store.accounts.push(account);
    saveAdminAccounts(store);
    auditFromReq(req, '管理员账号创建', { targetId: account.id, targetLabel: `${account.username}（${account.role}）` });
    res.json({ account: publicAccount(account) });
  });

  app.post('/api/admin/accounts/:id/password', (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 8) { res.status(400).json({ error: '密码至少 8 位' }); return; }
    const store = loadAdminAccounts();
    const account = store.accounts.find(a => a.id === req.params.id);
    if (!account) { res.status(404).json({ error: '账号不存在' }); return; }
    account.salt = crypto.randomBytes(16).toString('hex');
    account.passwordHash = hashPasscode(password, account.salt);
    account.passwordChangedAt = new Date().toISOString();
    saveAdminAccounts(store);
    auditFromReq(req, '管理员密码重置', { targetId: account.id, targetLabel: account.username });
    res.json({ ok: true });
  });

  app.post('/api/admin/accounts/:id/toggle', (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    const store = loadAdminAccounts();
    const account = store.accounts.find(a => a.id === req.params.id);
    if (!account) { res.status(404).json({ error: '账号不存在' }); return; }
    if (account.role === 'SUPER_ADMIN' && account.enabled) {
      res.status(400).json({ error: '不能停用超级管理员' }); return;
    }
    account.enabled = !account.enabled;
    saveAdminAccounts(store);
    auditFromReq(req, '管理员账号启停', { targetId: account.id, targetLabel: `${account.username} → ${account.enabled ? '启用' : '停用'}` });
    res.json({ account: publicAccount(account) });
  });

  app.delete('/api/admin/accounts/:id', (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    const store = loadAdminAccounts();
    const account = store.accounts.find(a => a.id === req.params.id);
    if (!account) { res.status(404).json({ error: '账号不存在' }); return; }
    if (account.role === 'SUPER_ADMIN') { res.status(400).json({ error: '不能删除超级管理员' }); return; }
    store.accounts = store.accounts.filter(a => a.id !== req.params.id);
    saveAdminAccounts(store);
    auditFromReq(req, '管理员账号删除', { targetId: req.params.id, targetLabel: account.username });
    res.json({ ok: true });
  });

  // ===== 第一批四件套服务端 API（2026-12-04）=====
  // 统一 requireRole：以服务端账号库/目录为准，不信 token.role 声明
  const resolveOpsRole = (subjectId: string): { roles: string[]; name: string } | null => {
    const admin = loadAdminAccounts().accounts.find(a => a.id === subjectId && a.enabled);
    if (admin) return { roles: [admin.role], name: admin.displayName };
    const member = findMember(subjectId);
    if (member) {
      // 2026-12-09：以 IAM 授权表为准（后台给此人配的角色），目录角色只做兜底
      const applied = applyGrantToMember(member);
      const roles = [...new Set([applied.primaryRole, applied.role, ...(applied.roles || [])].filter(Boolean))] as string[];
      return { roles, name: applied.name };
    }
    return null;
  };
  // 白名单动态化：内置 4 个后台角色 + 授权表里含 admin:console:enter 的自定义角色
  const opsGuard = requireRole(resolveOpsRole, opsAllowedRoles, verifySessionToken);

  // ===== 平台配置：夸夸卡先审后发开关（2026-12-19）=====
  // 原来开关只存管理员本地 localStorage，员工端永远读不到；改为服务端权威配置，全员一致。
  const PLATFORM_CONFIG_FILE = path.resolve(__dirname, 'src/data/platformConfig.json');
  function loadPlatformConfig(): { praiseReviewRequired: boolean } {
    try {
      const parsed = JSON.parse(fs.readFileSync(PLATFORM_CONFIG_FILE, 'utf8')) as { praiseReviewRequired?: boolean };
      return { praiseReviewRequired: parsed.praiseReviewRequired === true };
    } catch {
      return { praiseReviewRequired: false };
    }
  }
  // GET：任何登录用户可读（员工端启动时同步开关）
  app.get('/api/config/praise-review', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token || !verifySessionToken(token)) { res.status(401).json({ error: '会话未认证' }); return; }
    res.json({ enabled: loadPlatformConfig().praiseReviewRequired });
  });
  // PUT：仅后台管理员可写
  app.put('/api/config/praise-review', opsGuard, (req, res) => {
    const enabled = (req.body || {}).enabled === true;
    writeJsonAtomic(PLATFORM_CONFIG_FILE, { praiseReviewRequired: enabled });
    appendAudit({
      operator: claimsSub(req),
      action: '切换夸夸卡审核模式',
      targetLabel: enabled ? '先审后发（新卡进入待审队列）' : '发送即展示'
    });
    res.json({ ok: true, enabled });
  });

  // ===== 社区数据共享接口（2026-12-11）=====
  // 读取：任何登录用户。写入：任何登录用户，带 baseVersion 做乐观锁防并发覆盖。
  app.get('/api/community/state', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token || !verifySessionToken(token)) {
      res.status(401).json({ error: '会话未认证或已过期' }); return;
    }
    res.json(loadCommunityStore());
  });

  // ===== 内容安全：敏感词过滤（2026-12-17）=====
  app.post('/api/content/filter', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token || !verifySessionToken(token)) { res.status(401).json({ error: '会话未认证' }); return; }
    res.json(filterText((req.body || {}).text || ''));
  });

  app.get('/api/admin/sensitive-words', opsGuard, (_req, res) => res.json({ words: loadWords() }));
  app.post('/api/admin/sensitive-words', opsGuard, (req, res) => {
    const b = req.body || {};
    const word = String(b.word || '').trim();
    if (!word) { res.status(400).json({ error: '敏感词不能为空' }); return; }
    const list = loadWords();
    if (b.id) {
      const t = list.find(w => w.id === b.id);
      if (!t) { res.status(404).json({ error: '规则不存在' }); return; }
      t.word = word; t.category = b.category || t.category; t.severity = b.severity || t.severity; t.enabled = b.enabled !== false;
      t.updatedAt = new Date().toISOString().slice(0, 10);
    } else {
      if (list.some(w => w.word === word)) { res.status(400).json({ error: '该词已在词库中' }); return; }
      list.unshift({ id: `sw_${Date.now()}`, word, category: b.category || '辱骂攻击', severity: b.severity || 'MASK',
        hitCount: 0, enabled: true, updatedAt: new Date().toISOString().slice(0, 10) });
    }
    saveWords(list);
    appendAudit({ operator: claimsSub(req), action: '敏感词规则变更', targetLabel: word });
    res.json({ ok: true, words: list });
  });
  // 后台整库同步（adminOps store 增删后推送）
  app.put('/api/admin/sensitive-words/sync', opsGuard, (req, res) => {
    const words = (req.body || {}).words;
    if (!Array.isArray(words)) { res.status(400).json({ error: '词库格式非法' }); return; }
    const clean = words.filter((w: any) => w && typeof w.word === 'string' && w.word.trim()).map((w: any) => ({
      id: String(w.id || `sw_${Date.now()}`), word: String(w.word).trim(),
      category: String(w.category || '辱骂攻击'),
      severity: ['BLOCK', 'MASK', 'MANUAL'].includes(w.severity) ? w.severity : 'MASK',
      hitCount: Number(w.hitCount) || 0, enabled: w.enabled !== false,
      updatedAt: String(w.updatedAt || new Date().toISOString().slice(0, 10))
    }));
    saveWords(clean as any);
    res.json({ ok: true, words: clean });
  });

  app.delete('/api/admin/sensitive-words/:id', opsGuard, (req, res) => {
    const list = loadWords().filter(w => w.id !== String(req.params.id));
    saveWords(list);
    appendAudit({ operator: claimsSub(req), action: '删除敏感词', targetLabel: String(req.params.id) });
    res.json({ ok: true, words: list });
  });

  app.put('/api/community/state', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token || !verifySessionToken(token)) {
      res.status(401).json({ error: '会话未认证或已过期' }); return;
    }
    const body = req.body || {};
    if (
      !Array.isArray(body.posts) ||
      !Array.isArray(body.praiseCards) ||
      !body.comments ||
      typeof body.comments !== 'object'
    ) {
      res.status(400).json({ error: '社区数据结构非法：需要 posts / praiseCards 数组与 comments 对象' }); return;
    }
    // 内容安全兜底：服务端对动态/评论做敏感词过滤（防绕过前端）
    for (const p of (body.posts as any[]) || []) {
      if (typeof p?.content !== 'string') continue;
      const r = filterText(p.content);
      if (!r.pass) { res.status(400).json({ error: `内容包含违禁词「${r.hits.map(h => h.word).join('、')}」，请修改后发布` }); return; }
      p.content = r.text;
    }
    for (const list of Object.values((body.comments as Record<string, any[]>) || {})) {
      for (const c of list || []) {
        if (typeof c?.content !== 'string') continue;
        const r = filterText(c.content);
        if (!r.pass) { res.status(400).json({ error: `评论包含违禁词「${r.hits.map(h => h.word).join('、')}」，请修改后发布` }); return; }
        c.content = r.text;
      }
    }
    const current = loadCommunityStore();
    if (typeof body.baseVersion === 'number' && body.baseVersion !== current.version) {
      res.status(409).json({ error: '社区数据已被他人更新，请刷新后重试', state: current }); return;
    }
    const next: CommunityStore = {
      version: current.version + 1,
      updatedAt: new Date().toISOString(),
      posts: body.posts,
      praiseCards: body.praiseCards,
      comments: body.comments
    };
    saveCommunityStore(next);
    res.json({ ok: true, version: next.version, updatedAt: next.updatedAt });
  });

  // ===== 活动共享接口（2026-12-14）=====
  // 让 31 人看到同一份活动状态与报名人数：服务端权威快照 + 乐观锁。
  // 读：任何登录用户。写：任何登录用户（报名/取消），但「改活动状态」需后台权限。
  // ===== 活动图片上传（2026-12-17）=====
  // 复用商城图片校验（MIME/大小/魔数），存到活动专用目录；<img> 直接可读故公开
  app.post('/api/admin/activities/image', opsGuard, (req, res) => {
    try {
      const url = saveActivityImage((req.body || {}).dataUrl || '');
      res.status(201).json({ ok: true, url });
    } catch (e: any) { res.status(400).json({ error: e?.message || '图片上传失败' }); return; }
  });
  app.get('/api/admin/activities/image/:name', (req, res) => {
    const name = String(req.params.name || '');
    if (!/^act_[a-z0-9_]+\.(png|jpg|webp)$/i.test(name)) { res.status(400).end(); return; }
    const file = path.join(ACTIVITY_UPLOAD_DIR, name);
    if (!fs.existsSync(file)) { res.status(404).end(); return; }
    const ext = path.extname(name).toLowerCase();
    res.setHeader('Content-Type', ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg');
    fs.createReadStream(file).pipe(res);
  });

  app.get('/api/activities', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token || !verifySessionToken(token)) {
      res.status(401).json({ error: '会话未认证或已过期' }); return;
    }
    res.json(loadActivitiesStore());
  });

  app.put('/api/activities', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) { res.status(401).json({ error: '会话未认证或已过期' }); return; }

    const body = req.body || {};
    if (!Array.isArray(body.activities)) {
      res.status(400).json({ error: '活动数据结构非法：需要 activities 数组' }); return;
    }

    const current = loadActivitiesStore();
    // 乐观锁：版本不匹配说明别人刚改过，让前端以服务端为准刷新重试
    if (typeof body.baseVersion === 'number' && body.baseVersion !== current.version) {
      res.status(409).json({ error: '活动数据已被他人更新，请刷新后重试', state: current }); return;
    }

    // 防越权：status 变化只允许后台角色（运营改活动状态）；
    // 普通员工报名只改 enrolledCount/isEnrolled，status 必须与服务端一致。
    const currentById = new Map(current.activities.map((a: any) => [String(a?.id), a]));
    const statusChanged = (body.activities as Record<string, unknown>[]).some((a: any) => {
      const old = currentById.get(String(a?.id));
      return old && old.status !== a.status;
    });
    if (statusChanged) {
      const identity = resolveOpsRole(claims.sub);
      const allowed = identity && identity.roles.some(r => opsAllowedRoles().includes(r));
      if (!allowed) {
        res.status(403).json({ error: '只有管理员可以修改活动状态' }); return;
      }
    }

    const next: ActivitiesStore = {
      version: current.version + 1,
      updatedAt: new Date().toISOString(),
      activities: body.activities
    };
    saveActivitiesStore(next);
    res.json({ ok: true, version: next.version, updatedAt: next.updatedAt });
  });

  // ===== 真实人员目录接口（2026-12-11）=====
  // 背景：前端打包时内置的是「脱敏演示目录」（GitHub Pages 公开站用），
  // 内网跑同一份产物就会看到「演示员工01」这类假人名。
  // 解决：内网登录后由前端拉本接口，用真实钉钉目录替换演示目录；
  //      公开静态站没有后端，拉取失败自动回退打包数据，行为不变。
  app.get('/api/directory', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token || !verifySessionToken(token)) {
      res.status(401).json({ error: '会话未认证或已过期' }); return;
    }
    res.json({
      source: process.env.USE_MOCK_DIRECTORY === 'true' ? 'MOCK' : 'DINGTALK',
      updatedAt: new Date().toISOString(),
      members: DIRECTORY_IDENTITIES,
      departments: DIRECTORY_DEPARTMENTS
    });
  });

  // ===== 后台新增员工（2026-12-14）=====
  // 人员目录此前只能改文件 + 重启，运营无法在后台自助加人。
  // 本接口：超管（或带 iam:org:manage 的角色）可新增钉钉正式员工，
  // 一次性写 directory.json（名单）+ testPasscodes.json（初始口令），并热加载目录免重启。
  // 注意：新增的人默认是普通员工（无后台权限），若要给后台角色走「成员权限分配」授权流程。
  // 用与权限表写入相同的守卫：超管 + 显式带 iam:org:manage 的角色
  const memberWriteGuard = requireRole(resolveOpsRole, iamAdminRoles, verifySessionToken);
  app.post('/api/directory/members', memberWriteGuard, (req, res) => {
    const b = req.body || {};
    const empNo = String(b.empNo || '').trim();
    const name = String(b.name || '').trim();
    if (!empNo || !name) {
      res.status(400).json({ error: '工号和姓名不能为空' }); return;
    }
    if (!/^[0-9A-Za-z_-]{3,32}$/.test(empNo)) {
      res.status(400).json({ error: '工号格式非法（3-32 位数字/字母/下划线/连字符）' }); return;
    }
    if (name.length > 40) {
      res.status(400).json({ error: '姓名过长' }); return;
    }
    const directoryFile = path.resolve(__dirname, 'src/data/directory.json');
    let members: Array<Record<string, unknown>> = [];
    try {
      const parsed = JSON.parse(fs.readFileSync(directoryFile, 'utf8'));
      if (Array.isArray(parsed)) members = parsed;
    } catch {
      res.status(500).json({ error: '人员目录文件读取失败，操作已中止' }); return;
    }
    if (members.some(m => String(m.empNo) === empNo)) {
      res.status(409).json({ error: `工号 ${empNo} 已存在，请勿重复添加` }); return;
    }

    // 头像：与现有风格一致的内置 SVG（取姓名后两字，按姓名散列取色）
    const initials = name.slice(-2);
    const hue = Array.from(name).reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="hsl(${hue},70%,55%)"/><stop offset="100%" stop-color="hsl(${(hue + 40) % 360},70%,45%)"/></linearGradient></defs><rect width="120" height="120" rx="60" fill="url(#g)"/><text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="38" font-weight="700">${initials.replace(/[<>&"']/g, '')}</text></svg>`;

    const deptPath = String(b.deptPath || b.department || '未分配部门').trim();
    const newMember = {
      id: 'usr_' + crypto.randomBytes(4).toString('hex'),
      empNo,
      name,
      email: String(b.email || '').trim(),
      avatar: 'data:image/svg+xml;utf8,' + encodeURIComponent(svg),
      jobTitle: String(b.title || '').trim(),
      deptId: String(b.deptId || 'dept_unassigned').trim(),
      deptPath,
      department: String(b.department || deptPath.split(' / ').pop() || '未分配部门').trim(),
      roles: ['EMPLOYEE'],
      primaryRole: 'EMPLOYEE',
      securityLevel: String(b.level || 'L2').trim(),
      employmentType: 'REGULAR',
      workLocation: String(b.location || '').trim(),
      joinedAt: new Date().toISOString().slice(0, 10),
      _source: 'admin-created-' + new Date().toISOString().slice(0, 10),
      ...(b.dingtalkId ? { _dingtalkUserId: String(b.dingtalkId).trim() } : {})
    };

    // 初始口令：scrypt + 随机盐，与 hashPasscode 完全一致的算法
    const initialPasscode = String(b.passcode || DEFAULT_PASSCODE_HINT);
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasscode(initialPasscode, salt);

    // 先写文件再热加载：任一写失败都不影响内存目录（不产生"列表有但登不上"的中间态）
    try {
      const tmp = directoryFile + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, JSON.stringify([...members, newMember], null, 2) + '\n', 'utf8');
      fs.renameSync(tmp, directoryFile);

      const passcodes = loadTestPasscodes();
      if (!passcodes[empNo]) {
        passcodes[empNo] = { salt, hash, changedAt: null };
        saveTestPasscodes(passcodes);
      }
    } catch (e) {
      res.status(500).json({ error: '写入人员数据失败，操作已中止：' + (e as Error).message }); return;
    }

    reloadDirectory();
    try {
      appendAudit({
        action: '新增员工',
        operator: (req as any).operator || 'unknown',
        targetId: newMember.id as string,
        targetLabel: `${name}（${empNo}）`,
        reason: String(b.reason || '后台新增钉钉正式员工'),
        before: null,
        after: { empNo, name, department: newMember.department, title: newMember.jobTitle }
      });
    } catch { /* 审计失败不回滚人员数据，但已写文件成功 */ }

    res.json({
      ok: true,
      member: {
        id: newMember.id,
        empNo,
        name,
        department: newMember.department,
        jobTitle: newMember.jobTitle,
        securityLevel: newMember.securityLevel
      },
      totalMembers: DIRECTORY_IDENTITIES.length,
      message: `已新增 ${name}（${empNo}），初始密码 ${initialPasscode}，无需重启即可在列表中看到`
    });
  });

  // ===== 用户成长/积分同步接口（2026-12-14）=====
  // ===== 组织文化光荣榜聚合接口（2026-12-16）=====
  // 数据真实性红线：只统计真实业务数据，内置演示内容(3动态+3致谢)用 id 白名单排除；
  // 没有数据的成员不进榜（不写死数字/假人），人员姓名一律取运行时目录。
  const DEMO_IDS = new Set(['post_101', 'post_102', 'post_103', 'prz_01', 'prz_02', 'prz_03']);
  app.get('/api/honor/leaderboard', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) { res.status(401).json({ error: '会话未认证或已过期' }); return; }

    const members = loadDirectory();
    const byId = new Map(members.map((m: any) => [m.id, m]));
    const expMap = new Map<string, number>();
    const likesMap = new Map<string, number>();
    const praiseMap = new Map<string, number>();

    // ① 贡献榜：服务端积分快照里的真实 currentExp（>0 才算有数据）
    const points = loadPointsStore();
    for (const [uid, state] of Object.entries(points.users || {})) {
      const exp = Number((state as any)?.growth?.currentExp);
      if (byId.has(uid) && Number.isFinite(exp) && exp > 0) expMap.set(uid, exp);
    }

    // ② 影响榜：真实社区动态的点赞数（取每人最高一条；演示动态排除）
    // ③ 爱心榜：真实致谢卡的发出次数（演示致谢卡排除）
    const store = loadCommunityStore();
    for (const p of store.posts as any[]) {
      if (!p || DEMO_IDS.has(String(p.id))) continue;
      const authorId = String(p.author?.id || '');
      const likes = Number(p.likesCount) || 0;
      if (byId.has(authorId) && likes > 0) {
        likesMap.set(authorId, Math.max(likesMap.get(authorId) || 0, likes));
      }
    }
    for (const c of store.praiseCards as any[]) {
      if (!c || DEMO_IDS.has(String(c.id))) continue;
      const senderId = String(c.sender?.id || '');
      if (byId.has(senderId)) praiseMap.set(senderId, (praiseMap.get(senderId) || 0) + 1);
    }

    const build = (m: Map<string, number>, unit: string) =>
      Array.from(m.entries())
        .filter(([id]) => byId.has(id))
        .map(([id, val]) => {
          const member: any = byId.get(id);
          return {
            id, name: member.name, dept: member.department || member.dept || '',
            val, score: `${val.toLocaleString('zh-CN')} ${unit}`
          };
        })
        .sort((a, b) => b.val - a.val)
        .map((item, idx) => ({ ...item, rank: idx + 1 }));

    res.json({
      contribution: build(expMap, 'EXP'),
      influence: build(likesMap, '赞同'),
      love: build(praiseMap, '张感谢卡')
    });
  });

  // 读：本人。写：本人，带 version 乐观锁 + 服务端单调校验（防篡改/防刷）。
  app.get('/api/points/me', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) { res.status(401).json({ error: '会话未认证或已过期' }); return; }
    const state = loadPointsStore().users[claims.sub] || null;
    res.json({ state });
  });

  app.put('/api/points/me', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) { res.status(401).json({ error: '会话未认证或已过期' }); return; }

    const body = req.body || {};
    const s = body.state;
    if (!s || !s.point || !s.growth || !Array.isArray(s.flows) || !Array.isArray(s.tasks)) {
      res.status(400).json({ error: '积分快照结构非法' }); return;
    }
    const balance = Number((s.point as any).balance);
    const totalEarned = Number((s.point as any).totalEarned);
    if (!Number.isFinite(balance) || balance < 0 || !Number.isFinite(totalEarned) || totalEarned < 0) {
      res.status(400).json({ error: '积分数值非法（不可为负）' }); return;
    }

    const store = loadPointsStore();
    const uid = claims.sub;
    const prev = store.users[uid];
    if (body.baseVersion !== undefined && prev && Number(body.baseVersion) !== prev.version) {
      // 版本冲突：让前端以服务端为准重新合并（避免多标签页互相覆盖）
      res.status(409).json({ error: '积分数据已被其他会话更新，请刷新后重试', state: prev }); return;
    }

    // 单调校验：balance 增长不得超过单日理论上限（基础50+进阶10+每周75+成就单次150，留足余量）
    // 超过则记录审计并拒绝，防止客户端直接改 localStorage 提分。
    const MAX_SINGLE_DELTA = 260;
    if (prev) {
      const prevBalance = Number((prev.point as any)?.balance) || 0;
      const delta = balance - prevBalance;
      // 2026-12-18 经验体系V2.5：升级积分奖励(Lv8 +30000/收夸月500等)是合法大额入账，
      // 以「新增流水里 LEVEL_UP_REWARD / QUALITY_TASK 的 EARN 合计」为额外额度，其余仍按 260 拦截。
      let bigRewardAllowance = 0;
      if (delta > MAX_SINGLE_DELTA) {
        const prevIds = new Set(((prev.flows as any[]) || []).map((f: any) => f?.id));
        bigRewardAllowance = ((s.flows as any[]) || [])
          .filter((f: any) => f && !prevIds.has(f.id) && f.type === 'EARN'
            && (f.source === 'LEVEL_UP_REWARD' || f.source === 'QUALITY_TASK'))
          .reduce((n: number, f: any) => n + Math.max(0, Number(f.amount) || 0), 0);
      }
      if (delta > MAX_SINGLE_DELTA + bigRewardAllowance) {
        appendAudit({
          operator: uid,
          action: '积分异常增长被拦截',
          targetId: uid,
          targetLabel: `balance ${prevBalance} -> ${balance}`,
          reason: `单次同步增长 ${delta} 分，超过上限 ${MAX_SINGLE_DELTA}`
        });
        res.status(403).json({ error: '积分增长异常，已拦截并记录', state: prev }); return;
      }
    }

    const next: UserPointsState = {
      version: (prev?.version || 0) + 1,
      updatedAt: new Date().toISOString(),
      point: s.point,
      growth: s.growth,
      flows: s.flows,
      tasks: s.tasks,
      records: Array.isArray(s.records) ? s.records : [],
      quota: s.quota || {},
      ledger: (s.ledger && typeof s.ledger === 'object') ? s.ledger : (prev?.ledger || {})
    };
    store.users[uid] = next;
    savePointsStore(store);
    // SEC-03：积分消耗留痕（totalSpent 增加 = 兑换/扣减行为）
    const prevSpent = Number((prev?.point as any)?.totalSpent) || 0;
    const nextSpent = Number((s.point as any)?.totalSpent) || 0;
    if (nextSpent > prevSpent) {
      auditFromReq(req, '积分消耗', { targetId: uid, targetLabel: `消耗 ${nextSpent - prevSpent} 分，余额 ${balance}` });
    }
    res.json({ ok: true, version: next.version });
  });

  // ===== IAM 权限授权表接口（2026-12-09）=====
  // 自己的授权：任何登录用户可读（前端登录后同步，普通员工也能拿到自己被授予的角色）
  app.get('/api/iam/me', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) { res.status(401).json({ error: '会话未认证或已过期' }); return; }
    const store = loadIamStore();
    res.json({
      roleDefs: store.roleDefs,
      grant: store.memberGrants[claims.sub] || null,
      effectiveRoles: grantedRolesFor(claims.sub) || []
    });
  });

  // 全量授权表：只有能管权限的角色可读（普通后台角色只能读自己的，走 /api/iam/me）
  app.get('/api/iam/permissions', requireRole(resolveOpsRole, iamAdminRoles, verifySessionToken), (_req, res) => {
    res.json(loadIamStore());
  });

  // 保存授权表：仅超级管理员（防越权给自己提权）
  const iamWriteGuard = requireRole(resolveOpsRole, iamAdminRoles, verifySessionToken);
  app.put('/api/iam/permissions', iamWriteGuard, (req, res) => {
    const body = req.body || {};
    const roleDefs = Array.isArray(body.roleDefs) ? (body.roleDefs as IamRoleDef[]) : [];
    const memberGrants =
      body.memberGrants && typeof body.memberGrants === 'object'
        ? (body.memberGrants as Record<string, IamMemberGrant>)
        : {};
    for (const role of roleDefs) {
      if (!role || typeof role.key !== 'string' || !Array.isArray(role.permissionCodes)) {
        res.status(400).json({ error: 'roleDefs 结构非法：每项需要 key 与 permissionCodes' }); return;
      }
    }
    for (const [id, grant] of Object.entries(memberGrants)) {
      if (!grant || !Array.isArray(grant.roleKeys)) {
        res.status(400).json({ error: `成员 ${id} 的授权结构非法：需要 roleKeys 数组` }); return;
      }
    }
    const next: IamPermissionStore = {
      version: 1,
      updatedAt: new Date().toISOString(),
      roleDefs,
      memberGrants
    };
    saveIamStore(next);
    auditFromReq(req, 'IAM授权表更新', { targetId: 'iam-permissions', targetLabel: `角色 ${roleDefs.length} 项 / 成员授权 ${Object.keys(memberGrants).length} 项` });
    res.json({ ok: true, updatedAt: next.updatedAt, members: Object.keys(memberGrants).length });
  });

  // 四模块数据（审核处置/内容治理/触达下发）——落盘保存，重启存活
  app.get('/api/admin/ops/store', opsGuard, (_req, res) => {
    res.json({ store: loadOpsStore() });
  });
  app.post('/api/admin/ops/store', opsGuard, (req, res) => {
    const patch = req.body?.patch;
    if (!patch || typeof patch !== 'object') { res.status(400).json({ error: 'patch 必须是对象' }); return; }
    const store = { ...loadOpsStore(), ...patch };
    saveOpsStore(store);
    res.json({ ok: true, store });
  });

  // 审计日志：先落库后返回（写盘失败直接 500，不返回成功）
  app.post('/api/admin/ops/audit', opsGuard, (req, res) => {
    const b = req.body || {};
    if (typeof b.action !== 'string' || !b.action.trim()) {
      res.status(400).json({ error: '审计动作不能为空' }); return;
    }
    try {
      const entry = appendAudit({
        action: b.action,
        operator: (req as any).operator || 'unknown',
        targetId: b.targetId, targetLabel: b.targetLabel,
        reason: b.reason, before: b.before, after: b.after
      });
      res.json({ ok: true, entry });
    } catch (e) {
      res.status(500).json({ error: '审计落库失败，操作已中止' });
    }
  });
  app.get('/api/admin/ops/audit', opsGuard, (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    res.json({ entries: loadAuditLog().slice(0, limit) });
  });

  // ===== 积分商城管理（2026-12-17）=====
  // 商品权威数据：服务端 mallStore.json（首次从种子初始化），所有用户/浏览器一致
  app.get('/api/mall/state', (_req, res) => {
    const seedPath = path.resolve(__dirname, 'src/data/mallSeed.json');
    const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8')) as any[];
    res.json({ items: ensureMallSeed(seed), categories: loadCategories() });
  });

  // 前台兑换后同步库存/销量（登录用户，只改这两个字段，防止覆盖后台元数据）
  app.put('/api/mall/stock', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token || !verifySessionToken(token)) { res.status(401).json({ error: '会话未认证' }); return; }
    const incoming = Array.isArray((req.body || {}).items) ? (req.body as any).items : [];
    const list = loadMall();
    for (const inc of incoming) {
      const target = list.find(i => i.id === inc.id);
      if (!target) continue;
      // 只接受减少（兑换消费），不允许通过此接口增加库存
      if (Number.isFinite(Number(inc.stock)) && Number(inc.stock) <= target.stock) target.stock = Math.max(0, Number(inc.stock));
      if (Number.isFinite(Number(inc.salesCount)) && Number(inc.salesCount) >= target.salesCount) target.salesCount = Number(inc.salesCount);
    }
    saveMall(list);
    res.json({ ok: true, items: list });
  });

  // 分类：读取（登录用户）+ 新增/重命名/删除（管理员）
  app.post('/api/admin/mall/categories', opsGuard, (req, res) => {
    const b = req.body || {};
    const label = typeof b.label === 'string' ? b.label.trim() : '';
    const key = typeof b.key === 'string' ? b.key.trim() : '';
    if (!label) { res.status(400).json({ error: '分类名称不能为空' }); return; }
    const cats = loadCategories();
    if (key) {
      const target = cats.find(c => c.key === key);
      if (!target) { res.status(404).json({ error: '分类不存在' }); return; }
      target.label = label.slice(0, 30);
    } else {
      const newKey = `CUSTOM_${Date.now().toString(36).toUpperCase()}`;
      if (cats.some(c => c.label === label)) { res.status(400).json({ error: '分类名称已存在' }); return; }
      cats.push({ key: newKey, label: label.slice(0, 30) });
    }
    saveCategories(cats);
    appendAudit({ operator: claimsSub(req), action: '商品分类变更', targetLabel: label });
    res.json({ ok: true, categories: cats });
  });

  app.delete('/api/admin/mall/categories/:key', opsGuard, (req, res) => {
    const result = deleteCategory(String(req.params.key));
    if (!result.ok) { res.status(400).json({ error: result.error }); return; }
    appendAudit({ operator: claimsSub(req), action: '删除商品分类', targetLabel: String(req.params.key) });
    res.json({ ok: true, categories: loadCategories() });
  });

  // 图片上传（管理员）：base64 落盘 + 三重校验
  app.post('/api/admin/mall/image', opsGuard, (req, res) => {
    try {
      const url = saveMallImage((req.body || {}).dataUrl || '');
      res.status(201).json({ ok: true, url });
    } catch (e: any) { res.status(400).json({ error: e?.message || '图片上传失败' }); return; }
  });

  // 图片读取（公开可读：<img> 标签无法带 Authorization header；文件名随机不可枚举）
  app.get('/api/admin/mall/image/:name', (req, res) => {
    const name = String(req.params.name || '');
    if (!/^mall_[a-z0-9_]+\.(png|jpg|webp)$/i.test(name)) { res.status(400).end(); return; }
    const file = path.join(MALL_UPLOAD_DIR, name);
    if (!fs.existsSync(file)) { res.status(404).end(); return; }
    const ext = path.extname(name).toLowerCase();
    res.setHeader('Content-Type', ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg');
    fs.createReadStream(file).pipe(res);
  });

  // 上架新商品（管理员）
  app.post('/api/admin/mall/items', opsGuard, (req, res) => {
    const b = req.body || {};
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    const points = Number(b.points), stock = Number(b.stock);
    if (!title || !Number.isFinite(points) || points < 1 || !Number.isFinite(stock) || stock < 0) {
      res.status(400).json({ error: '请填写商品名称、积分和库存' }); return;
    }
    const operator = { id: claimsSub(req), name: claimsName(req) };
    const created = createMallItem({
      title, points, stock: Math.round(stock),
      category: typeof b.category === 'string' ? b.category : 'CUSTOM',
      image: typeof b.image === 'string' ? b.image : '',
      deliveryType: typeof b.deliveryType === 'string' ? b.deliveryType : 'PICKUP',
      highlight: typeof b.highlight === 'string' ? b.highlight.slice(0, 60) : '',
      desc: typeof b.desc === 'string' ? b.desc.slice(0, 500) : ''
    }, operator);
    appendAudit({ operator: operator.id, action: '上架商城商品', targetLabel: title });
    res.status(201).json({ ok: true, item: created, items: loadMall() });
  });

  // 库存直接设值（管理员）：带原因 + 流水
  app.patch('/api/admin/mall/items/:id/stock', opsGuard, (req, res) => {
    const b = req.body || {};
    const stock = Number(b.stock);
    if (!Number.isFinite(stock) || stock < 0) { res.status(400).json({ error: '库存必须是非负数字' }); return; }
    const operator = { id: claimsSub(req), name: claimsName(req) };
    const item = setMallStock(String(req.params.id), stock, typeof b.reason === 'string' ? b.reason.slice(0, 200) : '', operator);
    if (!item) { res.status(404).json({ error: '商品不存在' }); return; }
    appendAudit({ operator: operator.id, action: '调整商城库存', targetLabel: `${item.title} → ${item.stock}` });
    res.json({ ok: true, item, items: loadMall() });
  });

  // 直接设置兑换积分（管理员）：带原因 + 流水
  app.patch('/api/admin/mall/items/:id/points', opsGuard, (req, res) => {
    const b = req.body || {};
    const points = Number(b.points);
    if (!Number.isFinite(points) || points < 1) { res.status(400).json({ error: '积分必须是正整数' }); return; }
    const operator = { id: claimsSub(req), name: claimsName(req) };
    const item = setMallPoints(String(req.params.id), points, typeof b.reason === 'string' ? b.reason.slice(0, 200) : '', operator);
    if (!item) { res.status(404).json({ error: '商品不存在' }); return; }
    appendAudit({ operator: operator.id, action: '调整商城兑换积分', targetLabel: `${item.title} → ${(item as any).points}` });
    res.json({ ok: true, item, items: loadMall() });
  });

  // 编辑商品元数据（管理员）：名称/分类/交付/描述/角标/图片；不动积分/库存/销量
  app.patch('/api/admin/mall/items/:id/meta', opsGuard, (req, res) => {
    const b = req.body || {};
    if (typeof b.title === 'string' && !b.title.trim()) { res.status(400).json({ error: '商品名称不能为空' }); return; }
    const operator = { id: claimsSub(req), name: claimsName(req) };
    const item = updateMallMeta(String(req.params.id), {
      title: b.title, category: b.category, deliveryType: b.deliveryType,
      desc: b.desc, highlight: b.highlight, image: b.image
    });
    if (!item) { res.status(404).json({ error: '商品不存在' }); return; }
    appendAudit({ operator: operator.id, action: '编辑商城商品信息', targetLabel: item.title });
    res.json({ ok: true, item, items: loadMall() });
  });

  // 库存操作流水（管理员）
  app.get('/api/admin/mall/stock-logs', opsGuard, (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    res.json({ logs: loadStockLogs().slice(0, limit) });
  });

  // ===== 平台意见反馈（2026-12-16 临时增量功能）=====
  // 提交：任何登录用户；防重复（同人同标题 30 秒内禁止）；关联真实登录身份。
  app.post('/api/feedback', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) { res.status(401).json({ error: '会话未认证或已过期' }); return; }
    const b = req.body || {};
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    const content = typeof b.content === 'string' ? b.content.trim() : '';
    const feedbackType = typeof b.feedbackType === 'string' ? b.feedbackType : '';
    const validTypes = ['功能优化', '新功能建议', '页面体验', '内容建设', 'BUG问题', '其他建议'];
    if (!title || !content || !validTypes.includes(feedbackType)) {
      res.status(400).json({ error: '请填写反馈类型、标题和具体意见' }); return;
    }
    if (title.length > 120 || content.length > 4000) {
      res.status(400).json({ error: '标题不超过 120 字，具体意见不超过 4000 字' }); return;
    }
    const list = loadFeedbacks();
    const member = findMember(claims.sub) || loadDirectory().find((m: any) => m.id === claims.sub) || null;
    const nowMs = Date.now();
    const dup = list.find(f => f.userId === claims.sub && f.title === title && (nowMs - Date.parse(f.createdAt)) < 30_000);
    if (dup) { res.status(409).json({ error: '请勿重复提交相同反馈', feedbackNo: dup.feedbackNo }); return; }

    // 图片落盘（服务端校验类型/大小/魔数）
    const attachments: string[] = [];
    const rawImgs = Array.isArray(b.attachmentUrls) ? b.attachmentUrls.slice(0, 3) : [];
    try {
      for (const img of rawImgs) {
        if (typeof img === 'string' && img.startsWith('data:')) attachments.push(saveFeedbackImage(img));
      }
    } catch (e: any) {
      res.status(400).json({ error: e?.message || '图片上传失败' }); return;
    }

    const ts = new Date().toISOString();
    const item: Feedback = {
      id: `fb_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
      feedbackNo: makeFeedbackNo(),
      userId: claims.sub,
      userName: (member as any)?.name || claims.sub,
      department: (member as any)?.department || '',
      feedbackType,
      title,
      content,
      pageUrl: typeof b.pageUrl === 'string' ? b.pageUrl.slice(0, 500) : '',
      attachmentUrls: attachments,
      status: 'PENDING',
      adminRemark: '',
      handlerId: '',
      handlerName: '',
      createdAt: ts,
      updatedAt: ts,
      processedAt: ''
    };
    list.unshift(item);
    saveFeedbacks(list);
    appendFeedbackLog({ feedbackId: item.id, operatorId: claims.sub, operatorName: item.userName,
      operationType: 'SUBMIT', oldStatus: '', newStatus: 'PENDING', operationRemark: '' });
    res.status(201).json({ ok: true, feedbackNo: item.feedbackNo });
  });

  // 本人提交记录（普通用户可查看自己的反馈）
  app.get('/api/feedback/mine', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) { res.status(401).json({ error: '会话未认证或已过期' }); return; }
    res.json({ items: loadFeedbacks().filter(f => f.userId === claims.sub) });
  });

  // 图片读取：仅登录用户（图片可能含截图隐私）
  app.get('/api/feedback/image/:name', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token || !verifySessionToken(token)) { res.status(401).end(); return; }
    const name = String(req.params.name || '');
    if (!/^fb_[a-z0-9_]+\.(png|jpg|webp)$/i.test(name)) { res.status(400).end(); return; }
    const file = path.join(UPLOAD_DIR, name);
    if (!fs.existsSync(file)) { res.status(404).end(); return; }
    const ext = path.extname(name).toLowerCase();
    res.setHeader('Content-Type', ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    fs.createReadStream(file).pipe(res);
  });

  // 后台列表：仅 opsGuard 授权管理员；支持类型/状态/时间/关键词筛选 + 分页
  app.get('/api/admin/feedback', opsGuard, (req, res) => {
    const q = req.query;
    let items = loadFeedbacks();
    if (q.type) items = items.filter(f => f.feedbackType === q.type);
    if (q.status) items = items.filter(f => f.status === q.status);
    if (q.user) items = items.filter(f => f.userName.includes(String(q.user)) || f.userId.includes(String(q.user)));
    if (q.keyword) items = items.filter(f => f.title.includes(String(q.keyword)) || f.feedbackNo.includes(String(q.keyword)));
    if (q.from) items = items.filter(f => f.createdAt >= String(q.from));
    if (q.to) items = items.filter(f => f.createdAt <= String(q.to + 'T23:59:59'));
    items = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const page = Math.max(1, Number(q.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(q.pageSize) || 20));
    res.json({ total: items.length, page, pageSize, items: items.slice((page - 1) * pageSize, page * pageSize), statuses: FEEDBACK_STATUSES, statusLabels: STATUS_LABELS });
  });

  // 后台详情 + 操作日志
  app.get('/api/admin/feedback/:id', opsGuard, (req, res) => {
    const item = loadFeedbacks().find(f => f.id === req.params.id || f.feedbackNo === req.params.id);
    if (!item) { res.status(404).json({ error: '反馈不存在' }); return; }
    res.json({ item, logs: loadFeedbackLogs().filter(l => l.feedbackId === item.id) });
  });

  // 后台更新状态/备注（含操作记录，不物理删除）
  app.patch('/api/admin/feedback/:id', opsGuard, (req, res) => {
    const list = loadFeedbacks();
    const item = list.find(f => f.id === req.params.id || f.feedbackNo === req.params.id);
    if (!item) { res.status(404).json({ error: '反馈不存在' }); return; }
    const b = req.body || {};
    const nextStatus = b.status as FeedbackStatus;
    const remark = typeof b.remark === 'string' ? b.remark.trim().slice(0, 1000) : '';
    if (nextStatus && !FEEDBACK_STATUSES.includes(nextStatus)) { res.status(400).json({ error: '状态不合法' }); return; }
    if ((nextStatus === 'REJECTED' || nextStatus === 'DONE') && !remark && !item.adminRemark) {
      res.status(400).json({ error: '「暂不采纳 / 已完成」需填写处理说明' }); return;
    }
    const oldStatus = item.status;
    if (nextStatus) item.status = nextStatus;
    if (remark) item.adminRemark = remark;
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    const adminMember = claims ? (findMember(claims.sub) || loadDirectory().find((m: any) => m.id === claims.sub)) : null;
    item.handlerId = claims?.sub || '';
    item.handlerName = (adminMember as any)?.name || claims?.sub || '';
    item.updatedAt = new Date().toISOString();
    if (nextStatus && nextStatus !== oldStatus) item.processedAt = item.updatedAt;
    saveFeedbacks(list);
    appendFeedbackLog({ feedbackId: item.id, operatorId: item.handlerId, operatorName: item.handlerName,
      operationType: nextStatus && nextStatus !== oldStatus ? 'STATUS_CHANGE' : 'REMARK',
      oldStatus, newStatus: item.status, operationRemark: remark });
    appendAudit({ operator: item.handlerId, action: '意见反馈处理', targetId: item.feedbackNo,
      targetLabel: `${STATUS_LABELS[oldStatus] || oldStatus} → ${STATUS_LABELS[item.status]}` });
    res.json({ ok: true, item });
  });

  // ===== 企业故事投稿与发布（2026-12-18 增量功能）=====
  // 投稿：任何登录用户；校验标题/正文长度；同人同标题 30 秒内防重复；封面可选（base64 服务端校验后落盘）
  app.post('/api/culture/stories/submissions', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) { res.status(401).json({ error: '会话未认证或已过期' }); return; }
    const b = req.body || {};
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    const summary = typeof b.summary === 'string' ? b.summary.trim() : '';
    const content = typeof b.content === 'string' ? b.content.trim() : '';
    if (!title || !content) { res.status(400).json({ error: '请填写故事标题和正文' }); return; }
    if (title.length < 4 || title.length > 40) { res.status(400).json({ error: '标题需 4–40 个字' }); return; }
    if (content.length < 80 || content.length > 8000) { res.status(400).json({ error: '正文需 80–8000 字，讲清一件真实小事即可' }); return; }
    if (summary.length > 100) { res.status(400).json({ error: '摘要不超过 100 字' }); return; }

    const store = loadStoryStore();
    const nowMs = Date.now();
    const dup = store.submissions.find(s =>
      s.authorId === claims.sub && s.title === title && (nowMs - Date.parse(s.createdAt)) < 30_000);
    if (dup) { res.status(409).json({ error: '请勿重复提交同一篇故事', submissionId: dup.id }); return; }

    let coverUrl = '';
    if (typeof b.coverDataUrl === 'string' && b.coverDataUrl.startsWith('data:')) {
      try { coverUrl = saveStoryCover(b.coverDataUrl); }
      catch (e: any) { res.status(400).json({ error: e?.message || '封面图片上传失败' }); return; }
    }

    const member = findMember(claims.sub) || loadDirectory().find((m: any) => m.id === claims.sub) || null;
    const now = new Date().toISOString();
    const item: StorySubmission = {
      id: `stsub_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
      title,
      summary,
      content,
      coverUrl,
      authorId: claims.sub,
      authorName: (member as any)?.name || claims.sub,
      department: (member as any)?.department || '',
      status: 'PENDING',
      reviewRemark: '',
      reviewerId: '',
      reviewerName: '',
      createdAt: now,
      reviewedAt: '',
      publishedStoryId: ''
    };
    store.submissions.unshift(item);
    saveStoryStore(store);
    appendAudit({ operator: item.authorId, action: '提交企业故事投稿', targetId: item.id, targetLabel: item.title });
    res.status(201).json({ ok: true, item });
  });

  // 我的投稿记录（含审核状态与驳回原因）
  app.get('/api/culture/stories/submissions/mine', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) { res.status(401).json({ error: '会话未认证或已过期' }); return; }
    const items = loadStoryStore().submissions
      .filter(s => s.authorId === claims.sub)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ items });
  });

  // 已发布故事（前台「企业故事」栏目并入展示；公开内容不做鉴权）
  app.get('/api/culture/stories', (_req, res) => {
    const items = [...loadStoryStore().published]
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ items });
  });

  // 故事封面图（公开展示内容；文件名白名单校验防穿越）
  app.get('/api/culture/story-image/:name', (req, res) => {
    const name = String(req.params.name || '');
    if (!/^st_[a-z0-9_]+\.(png|jpg|webp)$/i.test(name)) { res.status(400).end(); return; }
    const file = path.join(STORY_UPLOAD_DIR, name);
    if (!fs.existsSync(file)) { res.status(404).end(); return; }
    const ext = path.extname(name).toLowerCase();
    res.setHeader('Content-Type', ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    fs.createReadStream(file).pipe(res);
  });

  // ===== 文化视频服务端化（2026-12-22）=====
  // 背景：原方案把视频存浏览器 IndexedDB 用 blob objectURL 播放，mp4 的 moov 原子常在文件尾，
  // blob URL 不支持 HTTP Range，浏览器解析失败 → MEDIA_ERR_SRC_NOT_SUPPORTED(err4) 黑屏。
  // 改为落盘服务端 + 同源 HTTP 路径播放：Express res.sendFile 原生支持 Range，可正常拖动进度。

  // 视频文件读取（公开）：文件名白名单校验防目录穿越；sendFile 支持 Range
  app.get('/api/culture/video/:name', (req, res) => {
    const name = String(req.params.name || '');
    if (!/^vid_[a-z0-9_]+\.(mp4|webm|mov)$/i.test(name)) { res.status(400).end(); return; }
    const file = path.join(CULTURE_VIDEO_DIR, name);
    if (!fs.existsSync(file)) { res.status(404).end(); return; }
    const ext = path.extname(name).toLowerCase();
    const type = ext === '.webm' ? 'video/webm' : ext === '.mov' ? 'video/quicktime' : 'video/mp4';
    res.setHeader('Content-Type', type);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(file);
  });

  // 视频列表读取（公开）：全员前台拉取，拿到最新上传的视频配置
  app.get('/api/culture/videos', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ items: loadCultureVideos() });
  });

  // 视频列表保存（仅管理员）：后台保存视频栏目时同步写入服务端，使全员可见
  app.put('/api/admin/culture/videos', opsGuard, (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : null;
    if (!items) { res.status(400).json({ error: '视频列表格式不正确' }); return; }
    // 只保留白名单字段，避免把无关大字段写盘
    const clean = items.slice(0, 200).map((v: any) => ({
      id: String(v?.id || ''),
      title: String(v?.title || ''),
      duration: String(v?.duration || ''),
      views: String(v?.views || ''),
      cover: String(v?.cover || ''),
      videoUrl: String(v?.videoUrl || '')
    }));
    saveCultureVideos(clean);
    res.json({ ok: true, items: clean });
  });

  // 视频文件上传（仅管理员）：接收 dataURL，落盘后返回同源 HTTP 播放地址
  app.post('/api/admin/culture/video', opsGuard, (req, res) => {
    try {
      const url = saveCultureVideo(String(req.body?.dataUrl || ''));
      res.json({ ok: true, url });
    } catch (e: any) {
      res.status(400).json({ error: e.message || '视频上传失败' });
    }
  });

  // 后台投稿列表：仅 opsGuard 授权管理员；按状态/关键词筛选
  app.get('/api/admin/culture/story-submissions', opsGuard, (req, res) => {
    const q = req.query;
    let items = loadStoryStore().submissions;
    const counts = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
    for (const s of items) { if (s.status in counts) counts[s.status as keyof typeof counts] += 1; }
    if (q.status) items = items.filter(s => s.status === q.status);
    if (q.keyword) items = items.filter(s => s.title.includes(String(q.keyword)) || s.authorName.includes(String(q.keyword)));
    items = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ items, counts, statuses: STORY_SUBMISSION_STATUSES, statusLabels: STORY_STATUS_LABELS });
  });

  // 后台审核：通过（生成并发布故事）/ 驳回（必须填写原因）
  app.patch('/api/admin/culture/story-submissions/:id', opsGuard, (req, res) => {
    const store = loadStoryStore();
    const item = store.submissions.find(s => s.id === req.params.id);
    if (!item) { res.status(404).json({ error: '投稿不存在' }); return; }
    const b = req.body || {};
    const nextStatus = b.status as StorySubmissionStatus;
    const remark = typeof b.remark === 'string' ? b.remark.trim().slice(0, 500) : '';
    if (nextStatus !== 'APPROVED' && nextStatus !== 'REJECTED') {
      res.status(400).json({ error: '审核结果只能是「通过」或「驳回」' }); return;
    }
    if (item.status === 'APPROVED') {
      res.status(409).json({ error: '该投稿已通过并发布，无需重复审核' }); return;
    }
    if (nextStatus === 'REJECTED' && !remark) {
      res.status(400).json({ error: '驳回需填写原因，便于作者修改后重新投稿' }); return;
    }
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    const adminMember = claims ? (findMember(claims.sub) || loadDirectory().find((m: any) => m.id === claims.sub)) : null;
    const nowIso = new Date().toISOString();
    item.reviewerId = claims?.sub || '';
    item.reviewerName = (adminMember as any)?.name || claims?.sub || '';
    item.reviewRemark = remark;
    item.reviewedAt = nowIso;
    item.status = nextStatus;

    let story = null;
    if (nextStatus === 'APPROVED') {
      story = buildPublishedStory(item);
      item.publishedStoryId = story.id;
      store.published.unshift(story);
    }
    saveStoryStore(store);
    appendAudit({
      operator: item.reviewerId,
      action: nextStatus === 'APPROVED' ? '企业故事投稿通过并发布' : '企业故事投稿驳回',
      targetId: item.id,
      targetLabel: `${item.title}（${item.authorName}）`,
      reason: remark
    });
    res.json({ ok: true, item, story });
  });

  app.get('/api/auth/me', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) {
      res.status(401).json({ error: 'SSO 会话未认证或已过期' });
      return;
    }
    const rawMember = findMember(claims.sub)
      || (() => { const a = loadAdminAccounts().accounts.find(x => x.id === claims.sub); return a ? adminToMember(a) : undefined; })();
    // 2026-12-09：/me 返回应用授权表后的身份，保证前后端角色一致
    const member = rawMember ? applyGrantToMember(rawMember) : undefined;
    if (!member) {
      res.status(401).json({ error: '身份目录记录不存在' });
      return;
    }
    res.json({
      member,
      // 2026-12-11：/me 同步下发初始密码状态，刷新页面后新人指引仍能正确触发
      passcode: passcodeStatusFor(member.id),
      session: {
        sessionId: claims.jti,
        authMethod: claims.authMethod,
        providerName: claims.providerName,
        issuedAt: new Date(claims.iat).toLocaleString(),
        expiresAt: new Date(claims.exp).toLocaleString(),
        ipAddress: claims.networkZone === 'INTRANET' ? '10.24.18.62' : '180.168.42.19',
        networkZone: claims.networkZone,
        deviceTrust: claims.deviceTrust,
        mfaVerified: claims.mfaVerified
      }
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? verifySessionToken(token) : null;
    if (claims?.jti) {
      revokedTokenIds.add(claims.jti);
      saveRevokedTokens(revokedTokenIds);
    }
    res.json({ success: true });
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    // 构建产物以 base '/YI-SHENG/' 输出（GitHub Pages 同构），静态资源必须带前缀挂载，
    // 否则 /YI-SHENG/assets/*.js 会落到 SPA fallback 返回 HTML，浏览器拒绝执行 → 白屏。
    // HTML 不缓存：改了版立刻生效，避免浏览器拿旧 index.html 指向已删除的旧 JS（表现为白屏/图片破图）
    const staticOpts = {
      setHeaders: (res: any, filePath: string) => {
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-store, must-revalidate');
      }
    };
    app.use('/YI-SHENG', express.static(distPath, staticOpts));
    app.use(express.static(distPath, staticOpts));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    let viteInstance: Awaited<ReturnType<(typeof import('vite'))['createServer']>> | null = null;
    const viteReadyPromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true },
          appType: 'spa'
        })
      )
      .then(vite => {
        viteInstance = vite;
        return vite;
      })
      .catch(err => {
        console.error('Failed to initialize Vite dev middleware:', err);
        throw err;
      });

    app.use(async (req, res, next) => {
      try {
        const vite = viteInstance ?? (await viteReadyPromise);
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Yisheng IAM & Culture OS listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
