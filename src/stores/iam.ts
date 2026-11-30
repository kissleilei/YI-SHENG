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
    rbacRolePermissions: RBAC_ROLE_PERMISSIONS,
    selectDepartment,
    updateMemberRoleAndLevel,
    toggleAbacPolicy,
    simulateAccess
  };
});
