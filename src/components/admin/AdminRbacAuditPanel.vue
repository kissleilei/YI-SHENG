<script setup lang="ts">
import { ref, reactive, computed, watch } from 'vue';
import {
  NButton,
  NInput,
  NSelect,
  NSwitch,
  NModal,
  NEmpty,
  useMessage
} from 'naive-ui';
import { useUserStore } from '@/stores/user';
import { useIamStore } from '@/stores/iam';
import { useAdminOpsStore } from '@/stores/adminOps';
import type { EnhancedAuditDiff } from '@/types/adminOps';
import type {
  NetworkZone,
  PermissionCode,
  PolicyEvaluationResult,
  SecurityLevel,
  UserRole
} from '@/types';
import {
  KeyRound,
  Building2,
  ShieldCheck,
  SlidersHorizontal,
  ScrollText,
  Search,
  Eye,
  AlertTriangle,
  Database
} from 'lucide-vue-next';

const props = withDefaults(
  defineProps<{
    mode?: 'RBAC' | 'LOGS';
  }>(),
  { mode: 'RBAC' }
);

const message = useMessage();
const userStore = useUserStore();
const iamStore = useIamStore();
const adminOps = useAdminOpsStore();

const activeTab = ref<'RBAC_MATRIX' | 'DIRECTORY' | 'ABAC' | 'AUDIT_LOGS'>(
  props.mode === 'LOGS' ? 'AUDIT_LOGS' : 'RBAC_MATRIX'
);

watch(
  () => props.mode,
  nextMode => {
    if (nextMode === 'LOGS') {
      activeTab.value = 'AUDIT_LOGS';
    } else if (activeTab.value === 'AUDIT_LOGS') {
      activeTab.value = 'RBAC_MATRIX';
    }
  }
);

// B 端标准角色别名与数据行级作用域（Row-Level Scope）映射
const bSideRoleMeta: Record<
  UserRole,
  {
    bTitle: string;
    rowScope: '全站数据 (ALL_ORG)' | '本部门数据 (DEPT_SCOPED)' | '脱敏只读 (MASKED_READONLY)';
    scopeBadgeClass: string;
    desc: string;
  }
> = {
  SUPER_ADMIN: {
    bTitle: '超级管理员',
    rowScope: '全站数据 (ALL_ORG)',
    scopeBadgeClass: 'bg-slate-900 text-white',
    desc: '拥有全域按钮操作权、组织架构与 RBAC/ABAC 策略控制权及明文日志审计权。'
  },
  CULTURE_ADMIN: {
    bTitle: '内容审核员 / 文化主编',
    rowScope: '全站数据 (ALL_ORG)',
    scopeBadgeClass: 'bg-blue-50 text-blue-700 border border-blue-200',
    desc: '负责先审后发/AI初筛/举报池处置、话题频道运营及全站资源位投放。'
  },
  HR_OPERATOR: {
    bTitle: '社区运营 / 福利专员',
    rowScope: '全站数据 (ALL_ORG)',
    scopeBadgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    desc: '负责官方活动、积分商城库存核销、定向消息触达与荣誉勋章授勋。'
  },
  DEPT_LEADER: {
    bTitle: '数据分析师 / 部门主管',
    rowScope: '本部门数据 (DEPT_SCOPED)',
    scopeBadgeClass: 'bg-amber-50 text-amber-800 border border-amber-200',
    desc: '仅可查阅本部门活跃度看板及部门活动发起，敏感用户设备指纹默认脱敏。'
  },
  EMPLOYEE: {
    bTitle: '普通社区成员',
    rowScope: '脱敏只读 (MASKED_READONLY)',
    scopeBadgeClass: 'bg-slate-100 text-slate-600',
    desc: '仅具备员工社区前台访问权限，后台全路由均受 RBAC + ABAC 零信任拦截。'
  }
};

// 数据行级权限域矩阵
const rowLevelMatrix = [
  {
    domain: '内容与审核池 (posts / moderation_tasks)',
    SUPER_ADMIN: '全站读写 + 永久封禁',
    CULTURE_ADMIN: '全站审核 + 删帖限流',
    HR_OPERATOR: '只读预览',
    DEPT_LEADER: '仅本部门发帖统计'
  },
  {
    domain: '用户设备与 IP 指纹 (user_risk_profiles)',
    SUPER_ADMIN: '明文可见 + 设备拉黑',
    CULTURE_ADMIN: '风险分可见（IP末段脱敏）',
    HR_OPERATOR: '仅基础部门工号可见',
    DEPT_LEADER: '禁止访问 (DENY)'
  },
  {
    domain: '积分流水与福利核销 (point_ledger / orders)',
    SUPER_ADMIN: '全站读写 + 专项发放',
    CULTURE_ADMIN: '仅文化活动奖励发放',
    HR_OPERATOR: '全站核销 + 库存调拨',
    DEPT_LEADER: '仅本部门积分汇总'
  },
  {
    domain: '不可变审计日志 (admin_audit_snapshots)',
    SUPER_ADMIN: '全站日志 + 状态Diff对比',
    CULTURE_ADMIN: '仅内容与运营域日志',
    HR_OPERATOR: '仅活动与商城域日志',
    DEPT_LEADER: '禁止访问 (DENY)'
  }
];

// ================== 成员角色与密级变更（带二次确认 + 必填原因） ==================
const isRoleConfirmOpen = ref(false);
const pendingRoleChange = reactive({
  memberId: '',
  memberName: '',
  prevRole: 'EMPLOYEE' as UserRole,
  nextRole: 'EMPLOYEE' as UserRole,
  prevLevel: 'L1' as SecurityLevel,
  nextLevel: 'L1' as SecurityLevel,
  reason: ''
});

/** 权限矩阵格子点击（2026-12-09）：toggle 角色权限码 + 审计留痕 */
function handleTogglePermission(role: UserRole, permCode: string, currentlyEnabled: boolean) {
  const decision = userStore.evaluatePermission('iam:policy:manage');
  if (!decision.allowed) { message.error(decision.reason); return; }
  const next = !currentlyEnabled;
  iamStore.toggleRolePermission(role, permCode, next);
  adminOps.recordAuditSnapshot({
    action: next ? '授予角色权限码' : '收回角色权限码',
    targetId: `${role}:${permCode}`,
    targetLabel: permCode,
    reason: 'RBAC 权限矩阵可视化配置',
    beforeSnapshot: { role, code: permCode, enabled: currentlyEnabled },
    afterSnapshot: { role, code: permCode, enabled: next }
  });
  message.success(`已${next ? '授予' : '收回'}权限：${permCode}`);
}

function requestMemberRoleChange(
  memberId: string,
  nextRole: UserRole,
  nextLevel: SecurityLevel
) {
  const decision = userStore.evaluatePermission('iam:org:manage');
  if (!decision.allowed) {
    message.error(decision.reason);
    return;
  }
  const member = iamStore.members.find(m => m.id === memberId);
  if (!member) return;
  if (member.primaryRole === nextRole && member.securityLevel === nextLevel) return;

  pendingRoleChange.memberId = member.id;
  pendingRoleChange.memberName = member.name;
  pendingRoleChange.prevRole = member.primaryRole;
  pendingRoleChange.nextRole = nextRole;
  pendingRoleChange.prevLevel = member.securityLevel;
  pendingRoleChange.nextLevel = nextLevel;
  pendingRoleChange.reason = '';
  isRoleConfirmOpen.value = true;
}

function confirmMemberRoleChange() {
  if (pendingRoleChange.reason.trim().length < 4) {
    message.warning('变更后台角色或安全密级必须填写不少于 4 个字的审批理由');
    return;
  }
  iamStore.updateMemberRoleAndLevel(
    pendingRoleChange.memberId,
    pendingRoleChange.nextRole,
    pendingRoleChange.nextLevel
  );
  const member = iamStore.members.find(m => m.id === pendingRoleChange.memberId);
  if (member) {
    userStore.syncFromDirectoryMember(member);
  }
  adminOps.recordAuditSnapshot({
    action: '变更成员 RBAC 角色与密级',
    targetId: pendingRoleChange.memberId,
    targetLabel: `${pendingRoleChange.memberName}`,
    reason: pendingRoleChange.reason.trim(),
    beforeSnapshot: {
      primaryRole: pendingRoleChange.prevRole,
      securityLevel: pendingRoleChange.prevLevel
    },
    afterSnapshot: {
      primaryRole: pendingRoleChange.nextRole,
      securityLevel: pendingRoleChange.nextLevel
    }
  });
  isRoleConfirmOpen.value = false;
  message.success(`已更新「${pendingRoleChange.memberName}」的权限角色与密级，并留存状态 Diff`);
}

// ================== ABAC 策略开关与仿真器 ==================
function handleToggleAbacRule(policyId: string, policyName: string) {
  const policyDecision = userStore.evaluatePermission('iam:policy:manage');
  if (!policyDecision.allowed) {
    message.error(policyDecision.reason);
    return;
  }
  const target = iamStore.abacPolicies.find(p => p.id === policyId);
  const prevEnabled = target?.enabled;
  iamStore.toggleAbacPolicy(policyId);
  adminOps.recordAuditSnapshot({
    action: '切换 ABAC 属性策略状态',
    targetId: policyId,
    targetLabel: policyName,
    reason: '后台安全策略动态调整',
    beforeSnapshot: { enabled: prevEnabled },
    afterSnapshot: { enabled: !prevEnabled }
  });
  message.success(`ABAC 策略「${policyName}」已更新`);
}

const simulatorForm = reactive({
  memberId: 'usr_001',
  action: 'honor:grant' as PermissionCode,
  mfaVerified: false,
  networkZone: 'INTRANET' as NetworkZone,
  deviceTrust: 'TRUSTED_CORP' as 'TRUSTED_CORP' | 'BYOD'
});
const simulatorResult = ref<PolicyEvaluationResult | null>(null);

function runPolicySimulator() {
  simulatorResult.value = iamStore.simulateAccess({
    memberId: simulatorForm.memberId,
    action: simulatorForm.action,
    mfaVerified: simulatorForm.mfaVerified,
    networkZone: simulatorForm.networkZone,
    deviceTrust: simulatorForm.deviceTrust
  });
}

// ================== 操作审计快照与 Diff 弹窗 ==================
const auditSearch = ref('');
const auditRoleFilter = ref<string>('ALL');
const auditPage = ref(1);
const auditPageSize = 8;

const filteredAudits = computed(() => {
  const q = auditSearch.value.trim().toLowerCase();
  return adminOps.enhancedAudits.filter(item => {
    if (auditRoleFilter.value !== 'ALL' && item.operatorRole !== auditRoleFilter.value) {
      return false;
    }
    if (!q) return true;
    return (
      item.operator.toLowerCase().includes(q) ||
      item.action.toLowerCase().includes(q) ||
      item.targetId.toLowerCase().includes(q) ||
      item.targetLabel.toLowerCase().includes(q) ||
      (item.reason || '').toLowerCase().includes(q)
    );
  });
});

const pagedAudits = computed(() => {
  const start = (auditPage.value - 1) * auditPageSize;
  return filteredAudits.value.slice(start, start + auditPageSize);
});

const auditTotalPages = computed(() =>
  Math.max(1, Math.ceil(filteredAudits.value.length / auditPageSize))
);

const selectedDiffAudit = ref<EnhancedAuditDiff | null>(null);
const isDiffModalOpen = ref(false);

function openDiffModal(item: EnhancedAuditDiff) {
  selectedDiffAudit.value = item;
  isDiffModalOpen.value = true;
}
</script>

<template>
  <div class="space-y-5">
    <!-- 顶部子标签导航 -->
    <div class="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h2 class="text-base font-bold text-slate-900">统一权限治理与操作审计中心 (RBAC + ABAC + Audit Diff)</h2>
        <p class="text-xs text-slate-500 mt-0.5">
          覆盖按钮级权限码、数据行级访问域、组织架构授权以及高敏变更前后状态快照溯源
        </p>
      </div>

      <div class="inline-flex flex-wrap p-1 bg-slate-100 rounded-lg text-xs shrink-0">
        <button
          v-for="tab in [
            { key: 'RBAC_MATRIX', label: '角色与行级矩阵', icon: KeyRound },
            { key: 'DIRECTORY', label: `组织授权 (${iamStore.filteredMembers.length})`, icon: Building2 },
            { key: 'ABAC', label: 'ABAC 策略引擎', icon: ShieldCheck },
            { key: 'AUDIT_LOGS', label: `操作审计快照 (${adminOps.enhancedAudits.length})`, icon: ScrollText }
          ]"
          :key="tab.key"
          type="button"
          @click="activeTab = tab.key as any"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap"
          :class="activeTab === tab.key ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'"
        >
          <component :is="tab.icon" class="w-3.5 h-3.5" />
          <span>{{ tab.label }}</span>
        </button>
      </div>
    </div>

    <!-- ==================== 1. RBAC 按钮级 + 行级权限矩阵 ==================== -->
    <template v-if="activeTab === 'RBAC_MATRIX'">
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          v-for="r in userStore.roles.filter(role => role.key !== 'EMPLOYEE')"
          :key="r.key"
          class="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold text-slate-900">{{ bSideRoleMeta[r.key].bTitle }}</span>
            <span class="text-[10px] font-semibold px-2 py-0.5 rounded" :class="bSideRoleMeta[r.key].scopeBadgeClass">
              {{ bSideRoleMeta[r.key].rowScope.split(' ')[0] }}
            </span>
          </div>
          <p class="text-[11px] text-slate-500 leading-relaxed">{{ bSideRoleMeta[r.key].desc }}</p>
          <div class="text-[11px] font-mono text-slate-400 pt-1 border-t border-slate-100">
            授权权限码：{{ (iamStore.rbacRolePermissions[r.key] || []).length }} 项
          </div>
        </div>
      </div>

      <!-- 按钮级权限码矩阵 -->
      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div>
          <h3 class="text-sm font-bold text-slate-900">按钮级操作权限矩阵 (Action / Button Level)</h3>
          <p class="text-[11px] text-slate-500 mt-0.5">
            点击 ✓/— 格子即可授予或收回对应角色权限，所有变更自动留痕（建议仅在联调环境调整）
          </p>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500 font-medium">
                <th class="py-2.5 px-3">功能模块 / 按钮权限码</th>
                <th v-for="r in userStore.roles" :key="r.key" class="py-2.5 px-2 text-center whitespace-nowrap">
                  <div>{{ bSideRoleMeta[r.key].bTitle }}</div>
                  <div class="text-[10px] font-normal text-slate-400">{{ r.name }}</div>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="perm in iamStore.permissionDefinitions" :key="perm.code" class="hover:bg-slate-50/70">
                <td class="py-2.5 px-3">
                  <div class="flex items-center gap-2">
                    <span class="font-semibold text-slate-900">{{ perm.label }}</span>
                    <span
                      class="text-[10px] px-1.5 py-0.5 rounded font-semibold"
                      :class="perm.sensitivity === 'HIGH' ? 'bg-rose-50 text-rose-700' : perm.sensitivity === 'MEDIUM' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'"
                    >
                      {{ perm.sensitivity }}
                    </span>
                  </div>
                  <div class="text-[10px] font-mono text-slate-400 mt-0.5">{{ perm.module }} · {{ perm.code }}</div>
                </td>
                <td
                  v-for="r in userStore.roles"
                  :key="`${perm.code}-${r.key}`"
                  class="py-2.5 px-2 text-center"
                >
                  <button
                    type="button"
                    class="inline-flex items-center justify-center w-6 h-6 rounded-md font-bold transition-colors cursor-pointer"
                    :class="(iamStore.rbacRolePermissions[r.key] || []).includes(perm.code)
                      ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      : 'text-slate-300 hover:bg-slate-100 hover:text-slate-500'"
                    :title="`点击${(iamStore.rbacRolePermissions[r.key] || []).includes(perm.code) ? '收回' : '授予'} ${r.name} 的 ${perm.code} 权限`"
                    @click="handleTogglePermission(r.key, perm.code, (iamStore.rbacRolePermissions[r.key] || []).includes(perm.code))"
                  >
                    {{ (iamStore.rbacRolePermissions[r.key] || []).includes(perm.code) ? '✓' : '—' }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 数据行级权限域矩阵 -->
      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div>
          <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Database class="w-4 h-4 text-blue-600" />
            <span>数据行级可见域控制矩阵 (Row-Level Scope)</span>
          </h3>
          <p class="text-[11px] text-slate-500 mt-0.5">
            不同角色访问同一业务表时自动注入 dept_id 范围过滤与敏感字段掩码规则
          </p>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500 font-medium">
                <th class="py-2.5 px-3">核心数据实体</th>
                <th class="py-2.5 px-3">超级管理员</th>
                <th class="py-2.5 px-3">内容审核员</th>
                <th class="py-2.5 px-3">社区运营</th>
                <th class="py-2.5 px-3">数据分析师</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="row in rowLevelMatrix" :key="row.domain" class="hover:bg-slate-50/70">
                <td class="py-3 px-3 font-semibold text-slate-900">{{ row.domain }}</td>
                <td class="py-3 px-3 text-emerald-700 font-medium">{{ row.SUPER_ADMIN }}</td>
                <td class="py-3 px-3 text-blue-700">{{ row.CULTURE_ADMIN }}</td>
                <td class="py-3 px-3 text-slate-700">{{ row.HR_OPERATOR }}</td>
                <td class="py-3 px-3 text-amber-800">{{ row.DEPT_LEADER }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- ==================== 2. 统一组织架构与成员授权 ==================== -->
    <template v-else-if="activeTab === 'DIRECTORY'">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <aside class="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-4 space-y-3 h-fit">
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building2 class="w-4 h-4 text-blue-600" />
              <span>统一组织架构树</span>
            </h3>
            <p class="text-[11px] text-slate-500 mt-0.5">按组织节点筛选后台管理人员与业务汇报线</p>
          </div>
          <div class="space-y-1">
            <button
              v-for="dept in iamStore.departments"
              :key="dept.id"
              type="button"
              @click="iamStore.selectDepartment(dept.id)"
              class="w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2 text-xs"
              :class="[
                iamStore.selectedDeptId === dept.id
                  ? 'bg-blue-50 border-blue-200 text-blue-800 font-semibold'
                  : 'border-transparent hover:bg-slate-50 text-slate-700',
                dept.parentId === 'dept_root' ? 'pl-5' : dept.parentId ? 'pl-8' : ''
              ]"
            >
              <div class="min-w-0 truncate">
                <div class="truncate">{{ dept.name }}</div>
                <div class="text-[10px] text-slate-400 font-normal truncate">
                  负责人: {{ dept.leaderName }} · {{ dept.costCenter }}
                </div>
              </div>
              <span class="text-[11px] font-semibold tabular-nums text-slate-500 shrink-0">{{ dept.headcount }}人</span>
            </button>
          </div>
        </aside>

        <div class="lg:col-span-8 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div>
            <h3 class="text-sm font-bold text-slate-900">{{ iamStore.selectedDepartment.name }} — 后台角色与密级授权</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">
              任意角色或密级变更均需经二次确认弹窗并填写审批理由，变更前后的快照将不可篡改写入审计表
            </p>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500 font-medium">
                  <th class="py-2.5 px-2.5">工号 / 成员</th>
                  <th class="py-2.5 px-2.5">部门岗位</th>
                  <th class="py-2.5 px-2.5">安全密级</th>
                  <th class="py-2.5 px-2.5">RBAC 主角色</th>
                  <th class="py-2.5 px-2.5">行级作用域</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr v-for="m in iamStore.filteredMembers" :key="m.id" class="hover:bg-slate-50/70">
                  <td class="py-3 px-2.5">
                    <div class="font-bold text-slate-900">{{ m.name }}</div>
                    <div class="text-[11px] font-mono text-slate-400">{{ m.empNo }}</div>
                  </td>
                  <td class="py-3 px-2.5">
                    <div class="text-slate-800 font-medium">{{ m.jobTitle }}</div>
                    <div class="text-[11px] text-slate-400 truncate max-w-[200px]">{{ m.department }}</div>
                  </td>
                  <td class="py-3 px-2.5">
                    <NSelect
                      size="tiny"
                      style="width: 76px;"
                      :value="m.securityLevel"
                      :options="[
                        { label: 'L1', value: 'L1' },
                        { label: 'L2', value: 'L2' },
                        { label: 'L3', value: 'L3' },
                        { label: 'L4', value: 'L4' }
                      ]"
                      @update:value="val => requestMemberRoleChange(m.id, m.primaryRole, val)"
                    />
                  </td>
                  <td class="py-3 px-2.5">
                    <NSelect
                      size="tiny"
                      style="width: 148px;"
                      :value="m.primaryRole"
                      :options="userStore.roles.map(r => ({ label: `${bSideRoleMeta[r.key].bTitle} (${r.name})`, value: r.key }))"
                      @update:value="val => requestMemberRoleChange(m.id, val, m.securityLevel)"
                    />
                  </td>
                  <td class="py-3 px-2.5">
                    <span class="text-[11px] text-slate-600">{{ bSideRoleMeta[m.primaryRole].rowScope }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== 3. ABAC 策略引擎与仿真器 ==================== -->
    <template v-else-if="activeTab === 'ABAC'">
      <div class="space-y-5">
        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck class="w-4 h-4 text-blue-600" />
              <span>ABAC 动态属性策略引擎</span>
            </h3>
            <p class="text-[11px] text-slate-500 mt-0.5">
              在 RBAC 角色授权基础上叠加员工性质、密级、MFA 核验状态及接入网络区域限制
            </p>
          </div>
          <div class="divide-y divide-slate-100">
            <div
              v-for="rule in iamStore.abacPolicies"
              :key="rule.id"
              class="py-3.5 flex items-start justify-between gap-4 text-xs"
            >
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-bold text-slate-900">{{ rule.name }}</span>
                  <span class="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                    {{ rule.targetAction }}
                  </span>
                </div>
                <p class="text-[11px] text-slate-500">{{ rule.description }}</p>
                <div class="font-mono text-[10px] text-blue-700">{{ rule.conditionSummary }}</div>
              </div>
              <NSwitch
                :value="rule.enabled"
                size="small"
                @update:value="() => handleToggleAbacRule(rule.id, rule.name)"
              />
            </div>
          </div>
        </div>

        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                <SlidersHorizontal class="w-4 h-4 text-slate-700" />
                <span>RBAC + ABAC 实时鉴权决策仿真器</span>
              </h3>
              <p class="text-[11px] text-slate-500 mt-0.5">选择成员与会话上下文，模拟统一权限中心实时放行或拦截决策</p>
            </div>
            <NButton type="primary" size="small" @click="runPolicySimulator">执行策略评估</NButton>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label class="text-[11px] text-slate-500 block mb-1">测试主体成员</label>
              <NSelect
                v-model:value="simulatorForm.memberId"
                size="small"
                :options="iamStore.members.map(m => ({ label: `${m.name} (${m.securityLevel})`, value: m.id }))"
              />
            </div>
            <div>
              <label class="text-[11px] text-slate-500 block mb-1">目标权限动作</label>
              <NSelect
                v-model:value="simulatorForm.action"
                size="small"
                :options="iamStore.permissionDefinitions.map(p => ({ label: `${p.label} (${p.code})`, value: p.code }))"
              />
            </div>
            <div>
              <label class="text-[11px] text-slate-500 block mb-1">接入网络区域</label>
              <NSelect
                v-model:value="simulatorForm.networkZone"
                size="small"
                :options="[
                  { label: '集团内网 (INTRANET)', value: 'INTRANET' },
                  { label: '安全 VPN (VPN)', value: 'VPN' },
                  { label: '公网 (PUBLIC)', value: 'PUBLIC' }
                ]"
              />
            </div>
            <div class="flex items-center justify-between pt-4 px-1">
              <span class="text-[11px] font-medium text-slate-700">MFA 已核验</span>
              <NSwitch v-model:value="simulatorForm.mfaVerified" size="small" />
            </div>
          </div>

          <div
            v-if="simulatorResult"
            class="p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            :class="simulatorResult.allowed ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'"
          >
            <div class="space-y-0.5">
              <div class="font-bold">
                决策结果：{{ simulatorResult.decision === 'ALLOW' ? 'ALLOW（允许放行）' : 'DENY（拦截拒绝）' }}
              </div>
              <div class="text-[11px]">{{ simulatorResult.reason }}</div>
            </div>
            <span class="font-mono text-[11px] font-bold shrink-0">{{ simulatorResult.decision }}</span>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== 4. 操作审计日志与状态快照 Diff ==================== -->
    <template v-else>
      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900">全链路不可变操作审计快照</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">
              完整记录操作人、IP、目标对象 ID、审批事由以及动作前后的 JSON 状态变更快照
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <NSelect
              v-model:value="auditRoleFilter"
              size="small"
              style="width: 150px;"
              :options="[
                { label: '全部管理员角色', value: 'ALL' },
                { label: '超级管理员', value: 'SUPER_ADMIN' },
                { label: '内容审核员', value: 'CULTURE_ADMIN' },
                { label: '社区运营', value: 'HR_OPERATOR' }
              ]"
              @update:value="auditPage = 1"
            />
            <NInput
              v-model:value="auditSearch"
              size="small"
              clearable
              placeholder="搜索操作人、目标 ID 或事由..."
              style="width: 240px;"
              @update:value="auditPage = 1"
            >
              <template #prefix><Search class="w-3.5 h-3.5 text-slate-400" /></template>
            </NInput>
          </div>
        </div>

        <div v-if="pagedAudits.length === 0" class="py-12">
          <NEmpty description="未检索到匹配的操作审计日志" />
        </div>

        <div v-else class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500 font-medium">
                <th class="py-3 px-3">操作时间 / 来源 IP</th>
                <th class="py-3 px-3">操作人</th>
                <th class="py-3 px-3">关键动作</th>
                <th class="py-3 px-3">目标对象与 ID</th>
                <th class="py-3 px-3">操作事由</th>
                <th class="py-3 px-3 text-right">变更快照</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="log in pagedAudits" :key="log.id" class="hover:bg-slate-50/70">
                <td class="py-3 px-3 whitespace-nowrap">
                  <div class="text-slate-700 tabular-nums">{{ log.time }}</div>
                  <div class="text-[10px] font-mono text-slate-400">{{ log.ipAddress }}</div>
                </td>
                <td class="py-3 px-3 font-semibold text-slate-900">{{ log.operator }}</td>
                <td class="py-3 px-3 font-semibold text-blue-700">{{ log.action }}</td>
                <td class="py-3 px-3">
                  <div class="text-slate-800 font-medium max-w-[220px] truncate">{{ log.targetLabel }}</div>
                  <div class="text-[10px] font-mono text-slate-400">{{ log.targetId }}</div>
                </td>
                <td class="py-3 px-3 text-slate-600 max-w-[200px] truncate">
                  {{ log.reason || '—' }}
                </td>
                <td class="py-3 px-3 text-right whitespace-nowrap">
                  <NButton
                    size="tiny"
                    secondary
                    type="primary"
                    :disabled="!log.beforeSnapshot && !log.afterSnapshot"
                    @click="openDiffModal(log)"
                  >
                    <template #icon><Eye class="w-3 h-3" /></template>
                    查看 Diff
                  </NButton>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-500">
          <span class="tabular-nums">共 {{ filteredAudits.length }} 条审计记录，第 {{ auditPage }} / {{ auditTotalPages }} 页</span>
          <div class="flex items-center gap-2">
            <NButton size="tiny" :disabled="auditPage <= 1" @click="auditPage--">上一页</NButton>
            <NButton size="tiny" :disabled="auditPage >= auditTotalPages" @click="auditPage++">下一页</NButton>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== 弹窗 1：角色/密级高危变更二次确认 ==================== -->
    <NModal
      v-model:show="isRoleConfirmOpen"
      preset="card"
      title="高危权限变更二次确认"
      style="width: 460px; max-width: 95vw;"
    >
      <div class="space-y-3.5 text-xs">
        <div class="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5">
          <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div class="space-y-1">
            <div class="font-bold">正在变更「{{ pendingRoleChange.memberName }}」的后台访问权限</div>
            <div class="font-mono text-[11px]">
              {{ pendingRoleChange.prevRole }} ({{ pendingRoleChange.prevLevel }}) →
              {{ pendingRoleChange.nextRole }} ({{ pendingRoleChange.nextLevel }})
            </div>
          </div>
        </div>

        <div>
          <label class="font-semibold text-slate-700 block mb-1">
            权限调整审批理由 <span class="text-rose-600">*</span>
          </label>
          <NInput
            v-model:value="pendingRoleChange.reason"
            type="textarea"
            :rows="2"
            placeholder="请填写审批单号或权限调整原因（必填，最小 4 字）"
          />
        </div>

        <div class="pt-2 border-t border-slate-100 flex justify-end gap-2.5">
          <NButton size="small" @click="isRoleConfirmOpen = false">取消</NButton>
          <NButton size="small" type="primary" @click="confirmMemberRoleChange">确认变更并写入快照</NButton>
        </div>
      </div>
    </NModal>

    <!-- ==================== 弹窗 2：状态变更快照 Before/After Diff ==================== -->
    <NModal
      v-model:show="isDiffModalOpen"
      preset="card"
      title="操作前后状态变更快照 (State Snapshot Diff)"
      style="width: 680px; max-width: 95vw;"
    >
      <div v-if="selectedDiffAudit" class="space-y-4 text-xs">
        <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-2 gap-2.5">
          <div>
            <span class="text-slate-400 block text-[10px]">操作行为</span>
            <strong class="text-slate-900">{{ selectedDiffAudit.action }}</strong>
          </div>
          <div>
            <span class="text-slate-400 block text-[10px]">操作人 / IP</span>
            <strong class="text-slate-900">{{ selectedDiffAudit.operator }} · {{ selectedDiffAudit.ipAddress }}</strong>
          </div>
          <div>
            <span class="text-slate-400 block text-[10px]">变更对象</span>
            <strong class="text-slate-900">{{ selectedDiffAudit.targetLabel }} ({{ selectedDiffAudit.targetId }})</strong>
          </div>
          <div>
            <span class="text-slate-400 block text-[10px]">审批事由</span>
            <strong class="text-slate-900">{{ selectedDiffAudit.reason || '常规操作记录' }}</strong>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="border border-rose-200 rounded-xl overflow-hidden">
            <div class="px-3 py-2 bg-rose-50 text-rose-800 font-bold text-[11px] border-b border-rose-200">
              Before（变更前状态）
            </div>
            <pre class="p-3 bg-white text-[11px] font-mono text-slate-700 overflow-x-auto leading-relaxed">{{
              selectedDiffAudit.beforeSnapshot
                ? JSON.stringify(selectedDiffAudit.beforeSnapshot, null, 2)
                : '// 初始创建，无变更前快照'
            }}</pre>
          </div>

          <div class="border border-emerald-200 rounded-xl overflow-hidden">
            <div class="px-3 py-2 bg-emerald-50 text-emerald-800 font-bold text-[11px] border-b border-emerald-200">
              After（变更后状态）
            </div>
            <pre class="p-3 bg-white text-[11px] font-mono text-slate-700 overflow-x-auto leading-relaxed">{{
              selectedDiffAudit.afterSnapshot
                ? JSON.stringify(selectedDiffAudit.afterSnapshot, null, 2)
                : '// 状态已移除'
            }}</pre>
          </div>
        </div>
      </div>
    </NModal>
  </div>
</template>
