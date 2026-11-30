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
  subject: Pick<OrgMember, 'roles' | 'primaryRole' | 'securityLevel' | 'employmentType' | 'deptId'>,
  sessionCtx: Pick<SsoSessionContext, 'mfaVerified' | 'networkZone' | 'deviceTrust'> | null,
  action: PermissionCode,
  policies: AbacPolicyRule[],
  resourceDeptId?: string
): PolicyEvaluationResult {
  const activeRoles: UserRole[] = subject.roles?.length
    ? subject.roles
    : [subject.primaryRole || 'EMPLOYEE'];

  // 1. RBAC 角色权限判定
  const matchedRoles = activeRoles.filter(role =>
    (RBAC_ROLE_PERMISSIONS[role] || []).includes(action)
  );
  const rbacGranted = matchedRoles.length > 0;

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
