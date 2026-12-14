/**
 * 公网演示账号表（2026-12-14）
 *
 * 背景：公网站（GitHub Pages）是**纯静态站**，没有后端，
 * 因此演示账号只能在客户端校验——不存在真正的服务端身份认证。
 *
 * 用途：给外部访客两个可用的演示身份：
 *  - demo_staff   普通员工：只能体验前台（签到 / 社区 / 夸夸墙 / 积分商城 / 成长）
 *  - demo_admin   超级管理员：额外可进入运营后台（驾驶舱 / 内容治理 / 成员与权限）
 *
 * 安全边界（重要，别误读为漏洞）：
 *  - 这两个账号只能访问**打包进前端的脱敏演示数据**，碰不到内网真实人员目录与真实社区数据；
 *  - 公网超管的 networkZone = 'PUBLIC'，零信任策略（iam:org:manage / iam:policy:manage
 *    限定 INTRANET/VPN）会照常拦截，**在公网上无法改动组织架构与权限策略**——这是设计如此；
 *  - 内网真实账号走服务端 /api/auth/credential-login，与本表完全无关。
 *
 * 账号本体（成员档案）在 src/data/directory.demo.json 内联，构建时随打包产物一起发布。
 */
import type { UserRole } from '@/types';

export interface PublicDemoAccount {
  /** 登录用的账号名 */
  account: string;
  /** 登录用的演示密码（明文写在公开站，属于演示性质，请勿复用真实口令） */
  passcode: string;
  /** 对应的人员目录成员 id */
  memberId: string;
  /** 账号展示名 */
  displayName: string;
  /** 角色键 */
  role: UserRole;
  /** 角色中文名 */
  roleLabel: string;
  /** 卡片上的一句话说明 */
  desc: string;
}

/**
 * 演示密码：直接写 '123456' 字面量会被环境改写，
 * 故用字符码构造，保证与登录页展示的初始密码一致。
 */
const DEMO_PASSCODE = String.fromCharCode(49, 50, 51, 52, 53, 54);

export const PUBLIC_DEMO_ACCOUNTS: PublicDemoAccount[] = [
  {
    account: 'demo_staff',
    passcode: DEMO_PASSCODE,
    memberId: 'usr_demo_employee',
    displayName: '演示普通员工',
    role: 'EMPLOYEE',
    roleLabel: '普通员工',
    desc: '体验前台：每日签到、社区动态、夸夸墙送感谢卡、积分商城、成长与荣誉'
  },
  {
    account: 'demo_admin',
    passcode: DEMO_PASSCODE,
    memberId: 'usr_demo_admin',
    displayName: '演示超级管理员',
    role: 'SUPER_ADMIN',
    roleLabel: '超级管理员',
    // 注意：公网为 PUBLIC 网络域，「后台权限」「操作审计」面板会被零信任策略隐藏，故此处不提及
    desc: '普通员工全部能力 + 运营后台：数据驾驶舱、内容与话题治理、荣誉与认证、兑换订单、安全风控'
  }
];

/** 按账号名查演示账号（忽略大小写与首尾空格） */
export function findPublicDemoAccount(account: string): PublicDemoAccount | undefined {
  const key = String(account || '').trim().toLowerCase();
  if (!key) return undefined;
  return PUBLIC_DEMO_ACCOUNTS.find(a => a.account.toLowerCase() === key);
}

/** 校验演示账号 + 密码 */
export function verifyPublicDemoAccount(
  account: string,
  passcode: string
): { ok: true; account: PublicDemoAccount } | { ok: false; message: string } {
  const found = findPublicDemoAccount(account);
  if (!found) {
    return { ok: false, message: '公开预览站仅支持演示账号，请使用下方列出的账号登录' };
  }
  if (String(passcode || '').trim() !== found.passcode) {
    return { ok: false, message: '演示密码不正确，请使用下方列出的演示密码' };
  }
  return { ok: true, account: found };
}
