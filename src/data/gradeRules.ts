/**
 * 后台角色模型（2026-12-10 第二版：基线 + 可叠加）
 *
 * 设计要点：
 *  1. 「普通员工」是全员基线，不作为"管理权限"看待，人人具备；
 *  2. 管理/职能角色都是「叠加」的，一个人可以同时是 部门负责人 + 文化内容运营；
 *  3. 越权的东西显式不给：部门负责人没有举报裁决权、没有全站数据；
 *     内容运营没有组织与权限改写；活动福利运营没有内容审核；
 *  4. 叠加多角色时：权限取并集，数据范围取最大。
 *
 * 改这个文件即可调整整条规则，不用逐人改授权。
 */
import type { AdminRoleDef } from '@/types';

/** 规则只作用于这个组织范围内的人（避免财务/采购等被误开文化后台） */
export const GRADE_SCOPE_KEYWORD = '综合管理部';

/** 基线角色：全员标配，不算"管理权限" */
export const EMPLOYEE_ROLE: AdminRoleDef = {
  key: 'EMPLOYEE',
  name: '普通员工',
  bTitle: '普通员工',
  desc: '全员基线：员工社区前台访问、个人数据可见、可投稿文化内容（故事/动态/案例）。不含后台入口——需后台权限请叠加职级/职能角色。',
  builtin: true,
  dataScope: 'SELF_ONLY',
  // 2026-12-14 修正：普通员工基线不再含 admin:console:enter。
  // 未授权员工只保留「发内容 + 用前台」；需要进后台的角色（STAFF_CORE / DEPT_HEAD /
  // CONTENT_OPS / ACTIVITY_OPS）各自显式持有该权限码，不受影响。
  permissionCodes: ['portal:access', 'content:publish']
};

/** 可叠加的角色（管理 + 职能） */
export const GRADE_ROLES: AdminRoleDef[] = [
  {
    key: 'STAFF_CORE',
    name: '业务骨干/专员',
    bTitle: '业务骨干 / 专员',
    desc: '执行增强：在员工基础上可发起部门级活动、查看本班组基础动态（敏感字段脱敏）；无审核裁决、无荣誉授勋、无商城核销。',
    builtin: true,
    dataScope: 'DEPT_SCOPED',
    permissionCodes: ['portal:access', 'admin:console:enter', 'content:publish', 'activity:publish']
  },
  {
    key: 'DEPT_HEAD',
    name: '部门负责人',
    bTitle: '部门负责人',
    desc: '团队管理：本部门及下级数据可见、可发起部门活动、可在授权范围内授予本部门荣誉；默认敏感字段脱敏。举报裁决与全站数据不在此角色，需按需单独授权。',
    builtin: true,
    dataScope: 'DEPT_SCOPED',
    permissionCodes: [
      'portal:access',
      'admin:console:enter',
      'content:publish',
      'activity:publish',
      'honor:grant'
    ]
  },
  {
    key: 'CONTENT_OPS',
    name: '文化内容运营',
    bTitle: '文化内容运营',
    desc: '内容与风控职能：先审后发、举报池处置、话题频道与首页资源位运营；不含组织架构/权限变更、不含商城库存核销。',
    builtin: true,
    dataScope: 'ALL_ORG',
    permissionCodes: [
      'portal:access',
      'admin:console:enter',
      'content:publish',
      'community:moderate',
      'report:handle',
      'topic:manage',
      'banner:manage'
    ]
  },
  {
    key: 'ACTIVITY_OPS',
    name: '活动与福利运营',
    bTitle: '活动与福利运营',
    desc: '活动与激励职能：官方活动、积分商城库存核销、定向消息触达、全员/活动类荣誉授勋；不含内容审核与组织权限。',
    builtin: true,
    dataScope: 'ALL_ORG',
    permissionCodes: [
      'portal:access',
      'admin:console:enter',
      'activity:publish',
      'point:grant',
      'mall:inventory',
      'mall:verify',
      'message:broadcast',
      'honor:grant'
    ]
  }
];

/** 超管单独定义（不入可叠加列表） */
export const SUPER_ADMIN_ROLE: AdminRoleDef = {
  key: 'SUPER_ADMIN',
  name: '超级管理员',
  bTitle: '超级管理员',
  desc: '平台治理/应急：全域操作权、组织架构与策略控制、明文审计；仅限应急与系统配置，日常不常驻。',
  builtin: true,
  dataScope: 'ALL_ORG',
  permissionCodes: [
    'portal:access',
    'admin:console:enter',
    'community:moderate',
    'report:handle',
    'content:publish',
    'topic:manage',
    'banner:manage',
    'activity:publish',
    'message:broadcast',
    'mall:inventory',
    'mall:verify',
    'point:grant',
    'honor:grant',
    'user:risk:read',
    'iam:org:manage',
    'iam:policy:manage',
    'system:config',
    'audit:read'
  ]
};

/** 岗位名称 → 管理类角色（基线之上叠加）；EMPLOYEE 表示只保留基线 */
const GRADE_MATCHERS: Array<{ test: (t: string) => boolean; roleKey: string }> = [
  // 总监 / 经理 / 主管 合并为同一档「部门负责人」
  { test: t => /总监|经理|主管/.test(t), roleKey: 'DEPT_HEAD' },
  { test: t => /管理师|专员|工程师|HRBP|助理|班长|组长/.test(t), roleKey: 'STAFF_CORE' }
];

/** 岗位名称 → 职能角色（可叠加多个） */
const FUNCTION_MATCHERS: Array<{ test: (t: string) => boolean; roleKey: string }> = [
  { test: t => /企业文化|文化|宣传|编辑|内容|新媒体|品牌/.test(t), roleKey: 'CONTENT_OPS' },
  { test: t => /活动|福利|工会|行政|员工关系/.test(t), roleKey: 'ACTIVITY_OPS' }
];

export function baseRoleKeyOf(jobTitle: string | undefined): string {
  const title = (jobTitle || '').trim();
  if (!title) return 'EMPLOYEE';
  for (const m of GRADE_MATCHERS) {
    if (m.test(title)) return m.roleKey;
  }
  return 'EMPLOYEE';
}

export function functionRoleKeysOf(jobTitle: string | undefined): string[] {
  const title = (jobTitle || '').trim();
  if (!title) return [];
  return FUNCTION_MATCHERS.filter(m => m.test(title)).map(m => m.roleKey);
}

/** 兼容旧调用：返回管理类角色 key（员工基线返回 null） */
export function gradeRoleKeyOf(jobTitle: string | undefined): string | null {
  const key = baseRoleKeyOf(jobTitle);
  return key === 'EMPLOYEE' ? null : key;
}

/** 数据范围取最大：全站 > 本部门 > 仅本人 */
const SCOPE_RANK: Record<string, number> = {
  SELF_ONLY: 1,
  DEPT_SCOPED: 2,
  ALL_ORG_READONLY: 3,
  ALL_ORG: 4
};

export function maxDataScope(keys: string[]): 'ALL_ORG' | 'DEPT_SCOPED' | 'SELF_ONLY' {
  let best: 'ALL_ORG' | 'DEPT_SCOPED' | 'SELF_ONLY' = 'SELF_ONLY';
  for (const key of keys) {
    const def =
      key === 'EMPLOYEE'
        ? EMPLOYEE_ROLE
        : key === 'SUPER_ADMIN'
          ? SUPER_ADMIN_ROLE
          : GRADE_ROLES.find(r => r.key === key);
    if (!def) continue;
    const scope = def.dataScope as 'ALL_ORG' | 'DEPT_SCOPED' | 'SELF_ONLY';
    if ((SCOPE_RANK[scope] || 0) > (SCOPE_RANK[best] || 0)) best = scope;
  }
  return best;
}

/** 规则说明（界面展示，避免用户去翻代码） */
export const GRADE_RULE_TABLE: Array<{
  role: string;
  position: string;
  kind: string;
  permissionCount: number;
  scope: string;
  boundary: string;
}> = [
  {
    role: '普通员工',
    position: '全员基线（无需勾选）',
    kind: '基线',
    permissionCount: EMPLOYEE_ROLE.permissionCodes.length,
    scope: '仅本人',
    boundary: '前台 + 投稿内容；不能审核、不能发活动'
  },
  {
    role: '业务骨干 / 专员',
    position: '岗位含「管理师 / 专员 / HRBP / 助理 / 组长」',
    kind: '执行增强',
    permissionCount: (GRADE_ROLES.find(r => r.key === 'STAFF_CORE') || { permissionCodes: [] }).permissionCodes.length,
    scope: '本部门及下级',
    boundary: '可发起部门活动；无审核、无授勋、无核销'
  },
  {
    role: '部门负责人',
    position: '岗位含「总监 / 经理 / 主管」',
    kind: '团队管理',
    permissionCount: (GRADE_ROLES.find(r => r.key === 'DEPT_HEAD') || { permissionCodes: [] }).permissionCodes.length,
    scope: '本部门及下级',
    boundary: '可授本部门荣誉；举报裁决与全站数据不在此角色'
  },
  {
    role: '文化内容运营',
    position: '岗位含「企业文化 / 宣传 / 编辑 / 内容 / 品牌」',
    kind: '职能（可叠加）',
    permissionCount: (GRADE_ROLES.find(r => r.key === 'CONTENT_OPS') || { permissionCodes: [] }).permissionCodes.length,
    scope: '全站数据',
    boundary: '审核/举报/话题/Banner；不含组织权限、不含商城'
  },
  {
    role: '活动与福利运营',
    position: '岗位含「活动 / 福利 / 工会 / 行政 / 员工关系」',
    kind: '职能（可叠加）',
    permissionCount: (GRADE_ROLES.find(r => r.key === 'ACTIVITY_OPS') || { permissionCodes: [] }).permissionCodes.length,
    scope: '全站数据',
    boundary: '活动/商城核销/定向消息/授勋；不含内容审核'
  },
  {
    role: '超级管理员',
    position: '仅 IT 负责人（应急）',
    kind: '平台治理',
    permissionCount: SUPER_ADMIN_ROLE.permissionCodes.length,
    scope: '全站数据',
    boundary: '全权；日常不常驻'
  }
];

export const PERMISSION_LABEL_MAP: Record<string, string> = {
  'portal:access': '前台访问',
  'admin:console:enter': '进后台',
  'community:moderate': '动态置顶/下架',
  'report:handle': '举报裁决',
  'content:publish': '发文化内容',
  'topic:manage': '话题频道',
  'banner:manage': '首页 Banner',
  'activity:publish': '发活动',
  'message:broadcast': '全员消息',
  'honor:grant': '授荣誉',
  'audit:read': '查审计',
  'mall:inventory': '商城库存',
  'mall:verify': '订单核销',
  'point:grant': '发积分',
  'user:risk:read': '风险画像',
  'iam:org:manage': '组织与成员',
  'iam:policy:manage': '权限策略',
  'system:config': '系统配置'
};
