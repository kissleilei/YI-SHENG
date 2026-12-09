import type {
  AbacPolicyRule,
  OrgDepartment,
  OrgMember,
  PermissionCode,
  PolicyEvaluationResult,
  SecurityLevel,
  SsoSessionContext,
  UserRole
} from '../types';
import { RBAC_ROLE_PERMISSIONS } from '../data/iamCatalog';

const LEVEL_RANK: Record<SecurityLevel, number> = {
  L1: 1,
  L2: 2,
  L3: 3,
  L4: 4
};

export function securityLevelRank(level: SecurityLevel): number {
  return LEVEL_RANK[level] || 1;
}

export function getSubtreeDeptIds(
  rootDeptId: string,
  departments: OrgDepartment[]
): string[] {
  const result = new Set<string>([rootDeptId]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const dept of departments) {
      if (dept.parentId && result.has(dept.parentId) && !result.has(dept.id)) {
        result.add(dept.id);
        expanded = true;
      }
    }
  }
  return Array.from(result);
}

export function evaluateAccess(
  subject: {
    roles?: string[];
    primaryRole?: string;
    securityLevel: SecurityLevel;
    employmentType: string;
    deptId: string;
  },
  sessionCtx: Pick<SsoSessionContext, 'mfaVerified' | 'networkZone' | 'deviceTrust'> | null,
  action: PermissionCode,
  policies: AbacPolicyRule[],
  resourceDeptId?: string,
  /**
   * 动态授权上下文（2026-12-09 新增）：
   * rolePermissions —— 后台角色模板里实际配置的权限清单（不再读死常量，改一处立即生效）
   * overrides —— 成员级直接授予 / 显式拒绝（拒绝优先于任何角色授权）
   */
  authz?: {
    rolePermissions?: Record<string, PermissionCode[]>;
    overrides?: { granted?: PermissionCode[]; denied?: PermissionCode[] };
  }
): PolicyEvaluationResult {
  const activeRoles: string[] = subject.roles?.length
    ? [...subject.roles]
    : [subject.primaryRole || 'EMPLOYEE'];

  const rolePermissionMap = authz?.rolePermissions || (RBAC_ROLE_PERMISSIONS as Record<string, PermissionCode[]>);

  // 超级管理员 = 全权角色（Wildcard）：不再依赖逐项勾选，也不受成员级"显式拒绝"影响。
  // 要收回某个超管的权力，正确做法是把他的角色降级，而不是逐项关权限。
  const isSuperAdmin = activeRoles.includes('SUPER_ADMIN');

  // 1-A. 显式拒绝（Deny 优先，用于临时收回高危权限；对全权角色不生效）
  if (!isSuperAdmin && authz?.overrides?.denied?.includes(action)) {
    return {
      allowed: false,
      decision: 'DENY',
      rbacGranted: false,
      matchedRoles: [],
      failedPolicies: [],
      reason: `成员级显式拒绝：该账号已被单独禁止权限码 ${action}（优先于角色授权）`
    };
  }

  // 1-B. RBAC 角色权限判定（含成员级直接授予）
  const matchedRoles = isSuperAdmin
    ? ['SUPER_ADMIN']
    : activeRoles.filter(role => (rolePermissionMap[role] || []).includes(action));
  const directGranted = Boolean(authz?.overrides?.granted?.includes(action));
  const rbacGranted = isSuperAdmin || matchedRoles.length > 0 || directGranted;

  if (!rbacGranted) {
    return {
      allowed: false,
      decision: 'DENY',
      rbacGranted: false,
      matchedRoles: [],
      failedPolicies: [],
      reason: `RBAC 拒绝：当前角色 [${activeRoles.join(', ')}] 未分配权限码 ${action}`
    };
  }

  // 2. ABAC 动态属性策略判定
  const failedPolicies: { id: string; name: string; reason: string }[] = [];
  const applicablePolicies = policies.filter(
    p => p.enabled && (p.targetAction === '*' || p.targetAction === action)
  );

  for (const policy of applicablePolicies) {
    if (policy.requireRegularEmployment && subject.employmentType !== 'REGULAR') {
      failedPolicies.push({
        id: policy.id,
        name: policy.name,
        reason: `当前用工类型为 ${subject.employmentType}，策略要求正式编制 (REGULAR)`
      });
    }

    if (
      policy.minSecurityLevel &&
      !isSuperAdmin && // 超管已是最可信身份，不再受密级分层阻断（否则会出现"超管密级不够→改不了权限"的死锁）
      securityLevelRank(subject.securityLevel) < securityLevelRank(policy.minSecurityLevel)
    ) {
      failedPolicies.push({
        id: policy.id,
        name: policy.name,
        reason: `账号密级为 ${subject.securityLevel}，低于策略最低要求 ${policy.minSecurityLevel}`
      });
    }

    if (policy.requireMfa && !sessionCtx?.mfaVerified) {
      failedPolicies.push({
        id: policy.id,
        name: policy.name,
        reason: '当前 SSO 会话未完成 MFA 二次认证核验'
      });
    }

    if (
      policy.allowedNetworkZones?.length &&
      (!sessionCtx || !policy.allowedNetworkZones.includes(sessionCtx.networkZone))
    ) {
      failedPolicies.push({
        id: policy.id,
        name: policy.name,
        reason: `当前网络环境为 ${sessionCtx?.networkZone || 'UNKNOWN'}，仅允许 [${policy.allowedNetworkZones.join(', ')}]`
      });
    }

    if (
      policy.sameDepartmentOnly &&
      resourceDeptId &&
      subject.deptId !== resourceDeptId &&
      !activeRoles.includes('SUPER_ADMIN')
    ) {
      failedPolicies.push({
        id: policy.id,
        name: policy.name,
        reason: '超出所属组织部门边界 (ABAC 部门隔离)'
      });
    }
  }

  if (failedPolicies.length > 0) {
    return {
      allowed: false,
      decision: 'DENY',
      rbacGranted: true,
      matchedRoles,
      failedPolicies,
      reason: `ABAC 拒绝：${failedPolicies[0].name} — ${failedPolicies[0].reason}`
    };
  }

  return {
    allowed: true,
    decision: 'ALLOW',
    rbacGranted: true,
    matchedRoles,
    failedPolicies: [],
    reason: `鉴权通过：角色 [${matchedRoles.join(', ')}] 且满足全部生效 ABAC 属性策略`
  };
}
