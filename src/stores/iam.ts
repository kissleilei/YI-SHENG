/**
 * @license
 * 翼声 (Yisheng) - 统一组织架构与权限中心 (IAM: Org + RBAC + ABAC) Store
 */
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type {
  AbacPolicyRule,
  NetworkZone,
  OrgDepartment,
  OrgMember,
  PermissionCode,
  PolicyEvaluationResult,
  SecurityLevel,
  SsoSessionContext,
  UserRole
} from '@/types';
import {
  INITIAL_ABAC_POLICIES,
  ORG_DEPARTMENTS,
  ORG_MEMBERS,
  PERMISSION_DEFINITIONS,
  RBAC_ROLE_PERMISSIONS
} from '@/data/iamCatalog';
import { evaluateAccess, getSubtreeDeptIds } from '@/utils/iam';

export const useIamStore = defineStore('iam', () => {
  const departments = ref<OrgDepartment[]>([...ORG_DEPARTMENTS]);
  const members = ref<OrgMember[]>(ORG_MEMBERS.map(m => ({ ...m, roles: [...m.roles] })));
  const abacPolicies = ref<AbacPolicyRule[]>(INITIAL_ABAC_POLICIES.map(p => ({ ...p })));

  // RBAC 权限矩阵（2026-12-09）：改成可编辑 + localStorage 持久化
  const RBAC_PERM_KEY = 'yisheng_rbac_role_permissions_v1';
  function loadRbacPermissions(): Record<string, string[]> {
    try {
      const raw = localStorage.getItem(RBAC_PERM_KEY);
      if (raw) return JSON.parse(raw) as Record<string, string[]>;
    } catch { /* 降级用默认 */ }
    return JSON.parse(JSON.stringify(RBAC_ROLE_PERMISSIONS));
  }
  const rbacRolePermissions = ref<Record<string, string[]>>(loadRbacPermissions());
  function saveRbacPermissions(): void {
    try { localStorage.setItem(RBAC_PERM_KEY, JSON.stringify(rbacRolePermissions.value)); }
    catch { /* 配额满忽略 */ }
  }
  function toggleRolePermission(role: string, code: string, enabled: boolean): void {
    const list = rbacRolePermissions.value[role] || [];
    const idx = list.indexOf(code);
    if (enabled && idx < 0) list.push(code);
    if (!enabled && idx >= 0) list.splice(idx, 1);
    rbacRolePermissions.value[role] = [...list];
    saveRbacPermissions();
  }
  const selectedDeptId = ref<string>('dept_root');

  const selectedDepartment = computed(
    () => departments.value.find(d => d.id === selectedDeptId.value) || departments.value[0]
  );

  // 按选中的组织树节点（含子部门）过滤成员目录
  const filteredMembers = computed(() => {
    const allowedDepts = getSubtreeDeptIds(selectedDeptId.value, departments.value);
    return members.value.filter(m => allowedDepts.includes(m.deptId));
  });

  function selectDepartment(deptId: string) {
    selectedDeptId.value = deptId;
  }

  function updateMemberRoleAndLevel(
    memberId: string,
    primaryRole: UserRole,
    securityLevel: SecurityLevel
  ) {
    const target = members.value.find(m => m.id === memberId);
    if (!target) return;
    target.primaryRole = primaryRole;
    target.roles = primaryRole === 'EMPLOYEE' ? ['EMPLOYEE'] : [primaryRole, 'EMPLOYEE'];
    target.securityLevel = securityLevel;
  }

  function toggleAbacPolicy(policyId: string) {
    const target = abacPolicies.value.find(p => p.id === policyId);
    if (target) {
      target.enabled = !target.enabled;
    }
  }

  function simulateAccess(params: {
    memberId: string;
    action: PermissionCode;
    mfaVerified: boolean;
    networkZone: NetworkZone;
    deviceTrust: SsoSessionContext['deviceTrust'];
    resourceDeptId?: string;
  }): PolicyEvaluationResult {
    const member = members.value.find(m => m.id === params.memberId) || members.value[0];
    return evaluateAccess(
      member,
      {
        mfaVerified: params.mfaVerified,
        networkZone: params.networkZone,
        deviceTrust: params.deviceTrust
      },
      params.action,
      abacPolicies.value,
      params.resourceDeptId
    );
  }

  return {
    departments,
    members,
    abacPolicies,
    selectedDeptId,
    selectedDepartment,
    filteredMembers,
    permissionDefinitions: PERMISSION_DEFINITIONS,
    rbacRolePermissions,
    toggleRolePermission,
    selectDepartment,
    updateMemberRoleAndLevel,
    toggleAbacPolicy,
    simulateAccess
  };
});
