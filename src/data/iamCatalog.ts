import type {
  AbacPolicyRule,
  OrgDepartment,
  OrgMember,
  PermissionCode,
  UserRole
} from '../types';
import { PERSON_AVATARS } from '../utils/avatars';
import dingtalkDirectory from '@dir-data';

export const ORG_DEPARTMENTS: OrgDepartment[] = [
  {
    id: 'dept_root',
    name: '翼声科技集团',
    code: 'ORG-ROOT',
    parentId: null,
    leaderName: '王守模',
    costCenter: 'CC-000',
    headcount: 6
  },
  {
    id: 'dept_rnd',
    name: '平台研发中心',
    code: 'ORG-RND',
    parentId: 'dept_root',
    leaderName: '陈峻峰',
    costCenter: 'CC-100',
    headcount: 3
  },
  {
    id: 'dept_arch',
    name: '业务架构部',
    code: 'ORG-RND-ARCH',
    parentId: 'dept_rnd',
    leaderName: '林语澄',
    costCenter: 'CC-101',
    headcount: 2
  },
  {
    id: 'dept_infra',
    name: '基础架构部',
    code: 'ORG-RND-INFRA',
    parentId: 'dept_rnd',
    leaderName: '陈峻峰',
    costCenter: 'CC-102',
    headcount: 1
  },
  {
    id: 'dept_ux',
    name: '用户体验与设计中心',
    code: 'ORG-UXD',
    parentId: 'dept_root',
    leaderName: '韩筱婷',
    costCenter: 'CC-200',
    headcount: 1
  },
  {
    id: 'dept_hr',
    name: '人力资源与文化部',
    code: 'ORG-HRC',
    parentId: 'dept_root',
    leaderName: '苏曼宁',
    costCenter: 'CC-300',
    headcount: 1
  },
  // ===== 综合管理部（2026-12-10 按真实组织导入 31 人）=====
  {
    id: 'dept_1005366231',
    name: '综合管理部',
    code: 'ORG-HRC-GA',
    parentId: 'dept_root',
    leaderName: '张其美',
    costCenter: 'CC-310',
    headcount: 1
  },
  {
    id: 'dept_hr_policy',
    name: '人力政策与方案课',
    code: 'ORG-HRC-POLICY',
    parentId: 'dept_1005366231',
    leaderName: '李洁雪',
    costCenter: 'CC-311',
    headcount: 4
  },
  {
    id: 'dept_hr_bp',
    name: '业务伙伴课',
    code: 'ORG-HRC-BP',
    parentId: 'dept_1005366231',
    leaderName: '何欣艳',
    costCenter: 'CC-312',
    headcount: 5
  },
  {
    id: 'dept_hr_service',
    name: '员工服务课',
    code: 'ORG-HRC-SVC',
    parentId: 'dept_1005366231',
    leaderName: '袁占儿',
    costCenter: 'CC-313',
    headcount: 2
  },
  {
    id: 'dept_hr_logistics',
    name: '后勤及安全管理课',
    code: 'ORG-HRC-EHS',
    parentId: 'dept_1005366231',
    leaderName: '石义军',
    costCenter: 'CC-314',
    headcount: 10
  },
  {
    id: 'dept_hr_reception',
    name: '接待服务课',
    code: 'ORG-HRC-REC',
    parentId: 'dept_1005366231',
    leaderName: '李璐',
    costCenter: 'CC-315',
    headcount: 9
  },
  {
    id: 'dept_exec',
    name: '集团管理层',
    code: 'ORG-EXEC',
    parentId: 'dept_root',
    leaderName: '王守模',
    costCenter: 'CC-001',
    headcount: 1
  }
];

// 演示用 mock（USE_MOCK_DIRECTORY 场景）；默认导出下方钉钉真实目录
const MOCK_ORG_MEMBERS: OrgMember[] = [
  {
    id: 'usr_001',
    empNo: 'YS-1001',
    name: '林语澄',
    email: 'yucheng.lin@yisheng-corp.com',
    avatar: PERSON_AVATARS.linYucheng,
    jobTitle: '资深全栈架构师',
    deptId: 'dept_arch',
    deptPath: '翼声科技集团 / 平台研发中心 / 业务架构部',
    department: '平台研发中心 · 业务架构部',
    roles: ['EMPLOYEE'],
    primaryRole: 'EMPLOYEE',
    securityLevel: 'L2',
    employmentType: 'REGULAR',
    workLocation: '上海总部园区 A座',
    joinedAt: '2023-04-12',
    status: 'ACTIVE',
    mfaEnforced: false
  },
  {
    id: 'usr_002',
    empNo: 'YS-1002',
    name: '陈峻峰',
    email: 'junfeng.chen@yisheng-corp.com',
    avatar: PERSON_AVATARS.chenJunfeng,
    jobTitle: '基础架构部总监',
    deptId: 'dept_infra',
    deptPath: '翼声科技集团 / 平台研发中心 / 基础架构部',
    department: '平台研发中心 · 基础架构部',
    roles: ['DEPT_LEADER', 'EMPLOYEE'],
    primaryRole: 'DEPT_LEADER',
    securityLevel: 'L3',
    employmentType: 'REGULAR',
    workLocation: '上海总部园区 A座',
    joinedAt: '2021-08-19',
    status: 'ACTIVE',
    mfaEnforced: true
  },
  {
    id: 'usr_003',
    empNo: 'YS-1003',
    name: '苏曼宁',
    email: 'manning.su@yisheng-corp.com',
    avatar: PERSON_AVATARS.suManning,
    jobTitle: '高级企业文化运营专家',
    deptId: 'dept_hr',
    deptPath: '翼声科技集团 / 人力资源与文化部',
    department: '人力资源与文化部',
    roles: ['HR_OPERATOR', 'EMPLOYEE'],
    primaryRole: 'HR_OPERATOR',
    securityLevel: 'L3',
    employmentType: 'REGULAR',
    workLocation: '上海总部园区 B座',
    joinedAt: '2022-03-01',
    status: 'ACTIVE',
    mfaEnforced: true
  },
  {
    id: 'usr_004',
    empNo: 'YS-1004',
    name: '韩筱婷',
    email: 'xiaoting.han@yisheng-corp.com',
    avatar: PERSON_AVATARS.hanXiaoting,
    jobTitle: '文化社区主编 & 体验负责人',
    deptId: 'dept_ux',
    deptPath: '翼声科技集团 / 用户体验与设计中心',
    department: '用户体验与设计中心',
    roles: ['CULTURE_ADMIN', 'EMPLOYEE'],
    primaryRole: 'CULTURE_ADMIN',
    securityLevel: 'L3',
    employmentType: 'REGULAR',
    workLocation: '北京研发分部',
    joinedAt: '2022-11-15',
    status: 'ACTIVE',
    mfaEnforced: true
  },
  {
    id: 'usr_005',
    empNo: 'YS-1005',
    name: '王守模',
    email: 'jingyuan.zhang@yisheng-corp.com',
    avatar: PERSON_AVATARS.wangShoumo,
    jobTitle: '联合创始人 / CTO',
    deptId: 'dept_exec',
    deptPath: '翼声科技集团 / 集团管理层',
    department: '集团管理层',
    roles: ['SUPER_ADMIN', 'DEPT_LEADER', 'EMPLOYEE'],
    primaryRole: 'SUPER_ADMIN',
    securityLevel: 'L4',
    employmentType: 'REGULAR',
    workLocation: '上海总部园区 A座',
    joinedAt: '2018-01-10',
    status: 'ACTIVE',
    mfaEnforced: true
  },
  {
    id: 'usr_006',
    empNo: 'YS-1098',
    name: '周子昂',
    email: 'ziang.zhou@yisheng-corp.com',
    avatar: PERSON_AVATARS.zhouZiang,
    jobTitle: '前端开发实习生',
    deptId: 'dept_arch',
    deptPath: '翼声科技集团 / 平台研发中心 / 业务架构部',
    department: '平台研发中心 · 业务架构部',
    roles: ['EMPLOYEE'],
    primaryRole: 'EMPLOYEE',
    securityLevel: 'L1',
    employmentType: 'INTERN',
    workLocation: '上海总部园区 A座',
    joinedAt: '2026-07-01',
    status: 'ACTIVE',
    mfaEnforced: false
  }
];

/**
 * 钉钉真实通讯录同步（2026-12-01）。
 * directory.json 由钉钉通讯录同步脚本生成（28 人试点，邮箱已脱敏）。
 * 字段缺失处留空，不编造；status 默认 ACTIVE，mfaEnforced 默认 false。
 *
 * 2026-12-09 角色规范化：钉钉侧把 12 人标成 'ADMIN'，但平台 RBAC 只认 5 个标准角色，
 * 导致这批人「目录里有角色、系统里没权限」。这里统一映射为「文化内容管理员」，
 * 之后可在后台「成员权限分配」里按人微调。
 */
const ROLE_ALIAS: Record<string, UserRole> = {
  // 钉钉侧 ADMIN 只是"管理员标记"，平台不认这一档，统一落到员工级，
  // 由职级规则按岗位名称重新判定（避免又出现"标了 ADMIN 却零权限"）。
  ADMIN: 'EMPLOYEE',
  ADMINISTRATOR: 'SUPER_ADMIN',
  MANAGER: 'EMPLOYEE',
  LEADER: 'EMPLOYEE'
};

export function normalizeRole(raw: unknown): UserRole {
  const key = String(raw ?? '').toUpperCase();
  return ROLE_ALIAS[key] || (key as UserRole) || 'EMPLOYEE';
}

/**
 * 头像兜底（2026-12-10）：目录里若有人的 avatar 为空，
 * <img src=""> 会渲染成浏览器破图图标。这里按姓名末两字生成 SVG 兜底，
 * 保证任何来源的数据都不会出现破图。
 */
const AVATAR_PALETTE = [
  ['#2563EB', '#4F46E5'],
  ['#7C3AED', '#4F46E5'],
  ['#0891B2', '#2563EB'],
  ['#059669', '#0D9488'],
  ['#EA580C', '#DB2777'],
  ['#DC2626', '#7C3AED']
];

function fallbackAvatar(name: string, index: number): string {
  const label = (name || '员工').slice(-2);
  const [c1, c2] = AVATAR_PALETTE[index % AVATAR_PALETTE.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="120" height="120" rx="60" fill="url(#g)"/><text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="38" font-weight="700">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const ORG_MEMBERS: OrgMember[] = (dingtalkDirectory as unknown as Array<Record<string, unknown>>).map((r, idx) => ({
  id: String(r.id ?? ''),
  empNo: String(r.empNo ?? ''),
  name: String(r.name ?? ''),
  email: String(r.email ?? ''),
  avatar: String(r.avatar ?? '').trim() || fallbackAvatar(String(r.name ?? ''), idx),
  jobTitle: String(r.jobTitle ?? ''),
  deptId: String(r.deptId ?? ''),
  deptPath: String(r.deptPath ?? ''),
  department: String(r.department ?? ''),
  roles: ((r.roles as string[]) ?? ['EMPLOYEE']).map(normalizeRole),
  primaryRole: normalizeRole(r.primaryRole ?? (r.roles as string[] | undefined)?.[0]),
  securityLevel: (r.securityLevel as OrgMember['securityLevel']) ?? 'L2',
  employmentType: (r.employmentType as OrgMember['employmentType']) ?? 'REGULAR',
  workLocation: String(r.workLocation ?? ''),
  joinedAt: String(r.joinedAt ?? ''),
  status: 'ACTIVE' as const,
  mfaEnforced: false,
  _source: r._source ? String(r._source) : undefined,
  _demo: r._demo === true || String(r._source || '').startsWith('demo'),
}));
export { MOCK_ORG_MEMBERS };

export const PERMISSION_DEFINITIONS: {
  code: PermissionCode;
  label: string;
  module: string;
  sensitivity: 'LOW' | 'MEDIUM' | 'HIGH';
}[] = [
  { code: 'portal:access', label: '员工文化前台访问', module: '工作台', sensitivity: 'LOW' },
  { code: 'admin:console:enter', label: '进入运营控制台后台', module: '控制台', sensitivity: 'MEDIUM' },
  { code: 'community:moderate', label: '社区动态置顶与下架', module: '内容审核', sensitivity: 'MEDIUM' },
  { code: 'report:handle', label: '举报池处置与申诉裁决', module: '内容审核', sensitivity: 'MEDIUM' },
  { code: 'content:publish', label: '文化故事/价值观内容发布', module: '文化内容', sensitivity: 'MEDIUM' },
  { code: 'topic:manage', label: '话题频道创建与归档', module: '文化内容', sensitivity: 'MEDIUM' },
  { code: 'banner:manage', label: '首页 Banner 配置管理', module: '运营配置', sensitivity: 'MEDIUM' },
  { code: 'activity:publish', label: '文化活动发布与状态管理', module: '活动管理', sensitivity: 'MEDIUM' },
  { code: 'message:broadcast', label: '全员消息与定向触达', module: '活动管理', sensitivity: 'HIGH' },
  { code: 'mall:inventory', label: '商城福利上架与库存调拨', module: '积分商城', sensitivity: 'MEDIUM' },
  { code: 'mall:verify', label: '订单核销与发货确认', module: '积分商城', sensitivity: 'HIGH' },
  { code: 'point:grant', label: '专项积分发放与追扣', module: '积分商城', sensitivity: 'HIGH' },
  { code: 'honor:grant', label: '荣誉证书颁发与名人堂管理', module: '组织荣誉', sensitivity: 'HIGH' },
  { code: 'user:risk:read', label: '用户风险画像与设备指纹查阅', module: '安全审计', sensitivity: 'HIGH' },
  { code: 'iam:org:manage', label: '统一组织架构与成员管理', module: '权限中心', sensitivity: 'HIGH' },
  { code: 'iam:policy:manage', label: 'RBAC/ABAC 策略引擎配置', module: '权限中心', sensitivity: 'HIGH' },
  { code: 'system:config', label: '前台模块显隐与皮肤配置', module: '系统设置', sensitivity: 'HIGH' },
  { code: 'audit:read', label: '后台操作审计日志查阅', module: '安全审计', sensitivity: 'HIGH' }
];

/** 权限模块展示顺序（与后台菜单一致，用于成员授权页分组渲染） */
export const PERMISSION_MODULE_ORDER = [
  '工作台',
  '控制台',
  '内容审核',
  '文化内容',
  '运营配置',
  '活动管理',
  '积分商城',
  '组织荣誉',
  '权限中心',
  '系统设置',
  '安全审计'
];

export const RBAC_ROLE_PERMISSIONS: Record<string, PermissionCode[]> = {
  // 2026-12-10 精简：角色只保留「系统管理员 + 员工」两个基础身份，
  // 中间的部门总监/经理/主管由 src/data/gradeRules.ts 的职级规则提供。
  // 2026-12-14：普通员工基线不含后台入口（与 gradeRules.EMPLOYEE_ROLE 保持一致）
  EMPLOYEE: ['portal:access', 'content:publish'],
  SUPER_ADMIN: PERMISSION_DEFINITIONS.map(p => p.code)
};

export const INITIAL_ABAC_POLICIES: AbacPolicyRule[] = [
  {
    id: 'abac_admin_regular',
    name: '运营后台正式编制与职级准入',
    description: '限制实习生与外包人员访问运营控制台，且要求 L2 及以上安全密级。',
    targetAction: 'admin:console:enter',
    effect: 'ALLOW',
    conditionSummary: 'employmentType == REGULAR AND securityLevel >= L2',
    minSecurityLevel: 'L2',
    requireRegularEmployment: true,
    enabled: true
  },
  {
    id: 'abac_mfa_high_sensitivity',
    name: '高敏权限强 MFA 二次认证约束',
    description: '涉及荣誉授予、组织权限变更或系统全局配置时，当前 SSO 会话必须完成 MFA 核验且密级 >= L3。',
    targetAction: 'honor:grant',
    effect: 'ALLOW',
    conditionSummary: 'mfaVerified == true AND securityLevel >= L3',
    minSecurityLevel: 'L3',
    requireMfa: true,
    enabled: true
  },
  {
    id: 'abac_iam_org_strict_mfa',
    name: '统一组织架构与角色变更零信任保护',
    description: '调整成员主角色或安全密级必须由 L4 高密级账号在内网或安全 VPN 下通过 MFA 二次核验操作。',
    targetAction: 'iam:org:manage',
    effect: 'ALLOW',
    conditionSummary: 'mfaVerified == true AND securityLevel >= L4 AND networkZone IN [INTRANET, VPN]',
    minSecurityLevel: 'L4',
    requireMfa: true,
    allowedNetworkZones: ['INTRANET', 'VPN'],
    enabled: true
  },
  {
    id: 'abac_iam_strict_mfa',
    name: '统一权限与策略修改零信任保护',
    description: '调整 RBAC 角色授权或 ABAC 策略规则必须处于内网/VPN 及 MFA 已验证状态。',
    targetAction: 'iam:policy:manage',
    effect: 'ALLOW',
    conditionSummary: 'mfaVerified == true AND securityLevel >= L4 AND networkZone IN [INTRANET, VPN]',
    minSecurityLevel: 'L4',
    requireMfa: true,
    allowedNetworkZones: ['INTRANET', 'VPN'],
    enabled: true
  },
  {
    id: 'abac_system_config_mfa',
    name: '前台全局模块与主题配置 MFA 约束',
    description: '变更首页工作台模块开关与全站主题皮肤时，要求 L3 及以上密级并完成 MFA 核验。',
    targetAction: 'system:config',
    effect: 'ALLOW',
    conditionSummary: 'mfaVerified == true AND securityLevel >= L3',
    minSecurityLevel: 'L3',
    requireMfa: true,
    enabled: true
  },
  {
    id: 'abac_intranet_audit',
    name: '安全审计日志内网环境隔离',
    description: '查阅安全审计台账需处于集团内网 (INTRANET) 或安全 VPN 环境下，禁止公网未加密环境查阅。',
    targetAction: 'audit:read',
    effect: 'ALLOW',
    conditionSummary: 'networkZone IN [INTRANET, VPN] AND securityLevel >= L3',
    minSecurityLevel: 'L3',
    allowedNetworkZones: ['INTRANET', 'VPN'],
    enabled: true
  }
];
