/**
 * 职级 → 后台权限 映射规则（2026-12-10）
 *
 * 设计原则：权限跟着「管多大事」走，不跟着「在哪个课」走。
 *  - 总监：看全公司、能发内容与活动、能处置举报、能授荣誉、能查审计；不给组织/权限改写、不给商城核销
 *  - 经理/副经理：看本部门及下级，能发内容与部门活动、能处置举报、能授荣誉；不做全站配置
 *  - 主管/副主管：看本部门，能发内容、能发起部门活动；不做举报裁决
 *  - 管理师/专员：只能投稿文化内容，数据仅本人
 *  - 无职位：普通员工，只有前台
 *
 * 改这个文件即可调整整条规则，不用逐人改授权。
 */
import type { AdminRoleDef, PermissionCode } from '@/types';

/** 规则只作用于这个组织范围内的人（避免财务/采购的人被误开文化后台） */
export const GRADE_SCOPE_KEYWORD = '综合管理部';

export const GRADE_ROLES: AdminRoleDef[] = [
  {
    key: 'DEPT_DIRECTOR',
    name: '部门总监',
    bTitle: '部门总监',
    desc: '部门一号位：全站数据可见，可发布内容与活动、处置举报、授予荣誉、查阅审计；不含组织与权限改写、商城核销。',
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
      'honor:grant',
      'audit:read'
    ]
  },
  {
    key: 'DEPT_MANAGER',
    name: '经理/副经理',
    bTitle: '经理 / 副经理',
    desc: '课级负责人：本部门及下级数据，可发布内容与部门活动、处置举报、授予荣誉。',
    builtin: true,
    dataScope: 'DEPT_SCOPED',
    permissionCodes: [
      'portal:access',
      'admin:console:enter',
      'community:moderate',
      'report:handle',
      'content:publish',
      'activity:publish',
      'honor:grant'
    ]
  },
  {
    key: 'DEPT_SUPERVISOR',
    name: '主管/副主管',
    bTitle: '主管 / 副主管',
    desc: '班组负责人：本部门数据可见，可发布内容、发起部门活动；不做举报裁决，不能授予荣誉。',
    builtin: true,
    dataScope: 'DEPT_SCOPED',
    permissionCodes: [
      'portal:access',
      'admin:console:enter',
      'content:publish',
      'activity:publish'
    ]
  },
  {
    key: 'STAFF_SPECIALIST',
    name: '管理师/专员',
    bTitle: '管理师 / 专员',
    desc: '专业执行岗：可投稿文化内容（故事、动态、价值观案例），数据仅本人；无审核、无活动发布权。',
    builtin: true,
    dataScope: 'SELF_ONLY',
    permissionCodes: ['portal:access', 'admin:console:enter', 'content:publish']
  }
];

/** 职级关键词 → 角色（从上到下命中即停，顺序不能乱） */
const GRADE_MATCHERS: Array<{ test: (jobTitle: string) => boolean; roleKey: string }> = [
  { test: t => t.includes('总监'), roleKey: 'DEPT_DIRECTOR' },
  { test: t => t.includes('经理'), roleKey: 'DEPT_MANAGER' },
  { test: t => t.includes('主管'), roleKey: 'DEPT_SUPERVISOR' },
  { test: t => /管理师|专员|工程师|HRBP|助理/.test(t), roleKey: 'STAFF_SPECIALIST' }
];

/** 岗位名称 → 职级角色 key；null 表示按普通员工处理 */
export function gradeRoleKeyOf(jobTitle: string | undefined): string | null {
  const title = (jobTitle || '').trim();
  if (!title) return null;
  for (const m of GRADE_MATCHERS) {
    if (m.test(title)) return m.roleKey;
  }
  return null;
}

export function gradeRoleOf(jobTitle: string | undefined): AdminRoleDef | null {
  const key = gradeRoleKeyOf(jobTitle);
  return key ? GRADE_ROLES.find(r => r.key === key) || null : null;
}

/** 规则说明（用于界面展示，避免用户去翻代码） */
export const GRADE_RULE_TABLE: Array<{
  grade: string;
  match: string;
  role: string;
  permissionCount: number;
  scope: string;
  highlight: string;
}> = GRADE_ROLES.map(r => ({
  grade: r.bTitle,
  match:
    r.key === 'DEPT_DIRECTOR'
      ? '含「总监」'
      : r.key === 'DEPT_MANAGER'
        ? '含「经理」'
        : r.key === 'DEPT_SUPERVISOR'
          ? '含「主管」'
          : '含「管理师 / 专员 / HRBP / 助理 / 工程师」',
  role: r.bTitle,
  permissionCount: r.permissionCodes.length,
  scope:
    r.dataScope === 'ALL_ORG'
      ? '全站数据'
      : r.dataScope === 'DEPT_SCOPED'
        ? '本部门及下级'
        : '仅本人',
  highlight:
    r.key === 'DEPT_DIRECTOR'
      ? '唯一能查审计、能发全员消息'
      : r.key === 'DEPT_MANAGER'
        ? '能审举报、能授荣誉'
        : r.key === 'DEPT_SUPERVISOR'
          ? '能发内容与部门活动，不能裁决'
          : '只能投稿内容'
}));

export const PERMISSION_LABEL_MAP: Partial<Record<PermissionCode, string>> = {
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
