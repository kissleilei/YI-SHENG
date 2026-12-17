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
import AdminAccountPanel from '@/components/admin/AdminAccountPanel.vue';
import { GRADE_RULE_TABLE, GRADE_SCOPE_KEYWORD } from '@/data/gradeRules';
import type { EnhancedAuditDiff } from '@/types/adminOps';
import type {
  DataScope,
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
  Database,
  Plus,
  Trash2,
  Users,
  Lock,
  Check,
  X,
  UserCog,
  Layers3,
  ShieldAlert,
  Sparkles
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

type TabKey = 'MEMBER_GRANT' | 'ROLE_TEMPLATE' | 'ABAC' | 'SYSTEM_ACCOUNT' | 'DEMO_PERSONA' | 'AUDIT_LOGS';

/** 平台内置演示人物（虚构，不属于真实钉钉目录，不计入真实榜单） */
const demoPersonas = computed(() => iamStore.members.filter(m => m._demo));
const activeTab = ref<TabKey>(props.mode === 'LOGS' ? 'AUDIT_LOGS' : 'MEMBER_GRANT');
// 2026-12-17 去重：RBAC 页只保留权限管理页签；审计快照集中在操作审计快照页
const visibleTabs = computed<Array<{ key: TabKey; label: string; icon: any }>>(() => [
  { key: 'MEMBER_GRANT', label: '成员权限分配', icon: UserCog },
  { key: 'ROLE_TEMPLATE', label: `角色模板 (${iamStore.roleDefs.length})`, icon: Layers3 },
  { key: 'ABAC', label: 'ABAC 策略', icon: ShieldCheck },
  { key: 'SYSTEM_ACCOUNT', label: '系统账号', icon: ShieldAlert },
  { key: 'DEMO_PERSONA', label: `演示人物 (${demoPersonas.length})`, icon: Sparkles },
  { key: 'AUDIT_LOGS', label: `审计快照 (${adminOps.enhancedAudits.length})`, icon: ScrollText }
].filter(t => props.mode === 'LOGS' ? t.key === 'AUDIT_LOGS' : t.key !== 'AUDIT_LOGS'));

function switchTab(key: TabKey) { activeTab.value = key; }

watch(
  () => props.mode,
  nextMode => {
    if (nextMode === 'LOGS') activeTab.value = 'AUDIT_LOGS';
    else if (activeTab.value === 'AUDIT_LOGS') activeTab.value = 'MEMBER_GRANT';
  }
);

const scopeOptions: { label: string; value: DataScope }[] = [
  { label: '全站数据（可写）', value: 'ALL_ORG' },
  { label: '全站数据（只读）', value: 'ALL_ORG_READONLY' },
  { label: '本部门及下级', value: 'DEPT_SCOPED' },
  { label: '仅本人数据', value: 'SELF_ONLY' }
];

const scopeLabel = (scope: DataScope) =>
  scopeOptions.find(s => s.value === scope)?.label || scope;

const roleDef = (key: string) =>
  iamStore.roleDefs.find(r => r.key === key) || {
    key,
    bTitle: key,
    desc: '',
    builtin: false,
    dataScope: 'SELF_ONLY' as DataScope,
    permissionCodes: [] as PermissionCode[],
    name: key
  };

/** 权限点按模块分组，成员授权页与角色模板页共用 */
const permissionGroups = computed(() => {
  const order = iamStore.permissionModuleOrder;
  const groups = new Map<string, typeof iamStore.permissionDefinitions>();
  for (const perm of iamStore.permissionDefinitions) {
    const list = groups.get(perm.module) || [];
    list.push(perm);
    groups.set(perm.module, list);
  }
  const sorted = [...groups.entries()].sort(
    (a, b) =>
      (order.indexOf(a[0]) < 0 ? 99 : order.indexOf(a[0])) -
      (order.indexOf(b[0]) < 0 ? 99 : order.indexOf(b[0]))
  );
  return sorted.map(([module, items]) => ({ module, items }));
});

// ==================== ①-A 新增员工（2026-12-14） ====================
// 后台此前只能给已有成员授权，无法加人。此弹窗调用服务端 POST /api/directory/members，
// 一次性写人员目录 + 初始口令并热加载，无需重启服务即可在列表中看到新人。
const showCreateMember = ref(false);
const creatingMember = ref(false);
const createMemberError = ref('');
const newMember = reactive({
  empNo: '', name: '', department: '', deptId: '', title: '',
  level: 'L2', email: '', location: '', dingtalkId: ''
});

function openCreateMember() {
  createMemberError.value = '';
  newMember.empNo = ''; newMember.name = ''; newMember.department = '';
  newMember.deptId = ''; newMember.title = ''; newMember.level = 'L2';
  newMember.email = ''; newMember.location = ''; newMember.dingtalkId = '';
  showCreateMember.value = true;
}

async function submitCreateMember() {
  createMemberError.value = '';
  if (!newMember.empNo.trim() || !newMember.name.trim()) {
    createMemberError.value = '工号和姓名必填'; return;
  }
  creatingMember.value = true;
  try {
    const token = userStore.accessToken || '';
    const res = await fetch('/api/directory/members', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        empNo: newMember.empNo.trim(), name: newMember.name.trim(),
        department: newMember.department.trim(), deptId: newMember.deptId.trim(),
        deptPath: newMember.department.trim(), title: newMember.title.trim(),
        level: newMember.level, email: newMember.email.trim(),
        location: newMember.location.trim(), dingtalkId: newMember.dingtalkId.trim(),
        reason: '后台新增钉钉正式员工'
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || '新增失败');

    // 重新拉服务端目录（热加载后立即拿到新人），并自动选中方便接着授权
    await iamStore.pullDirectory(token);
    const created = data.member;
    if (created?.id) selectedMemberId.value = created.id;

    message.success(`已新增 ${created?.name || '员工'}（${data.member?.empNo || ''}），初始密码 123456`);
    showCreateMember.value = false;
  } catch (e: any) {
    createMemberError.value = e.message || '新增员工失败，请重试';
  } finally {
    creatingMember.value = false;
  }
}

// ==================== ① 成员授权（按人分配权限） ====================
const memberSearch = ref('');
const memberDeptFilter = ref<string>('ALL');
// 默认选中：当前登录人（若在目录里），否则列表第一个 —— 避免右侧一片空白要用户先点人
const selectedMemberId = ref<string>(
  userStore.user?.id && iamStore.members.some(m => m.id === userStore.user?.id)
    ? userStore.user.id
    : iamStore.members[0]?.id || ''
);

const deptOptions = computed(() => [
  { label: '全部部门', value: 'ALL' },
  ...iamStore.departments.map(d => ({
    label: `${d.parentId ? '　' : ''}${d.name}`,
    value: d.id
  }))
]);

const memberList = computed(() => {
  const q = memberSearch.value.trim().toLowerCase();
  const deptId = memberDeptFilter.value;
  return iamStore.members.filter(m => {
    if (deptId !== 'ALL') {
      // 含子部门匹配
      const target = iamStore.departments.find(d => d.id === deptId);
      if (target) {
        const subtree = new Set<string>([deptId]);
        let expanded = true;
        while (expanded) {
          expanded = false;
          for (const d of iamStore.departments) {
            if (d.parentId && subtree.has(d.parentId) && !subtree.has(d.id)) {
              subtree.add(d.id);
              expanded = true;
            }
          }
        }
        if (!subtree.has(m.deptId)) return false;
      }
    }
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) ||
      m.empNo.toLowerCase().includes(q) ||
      (m.jobTitle || '').toLowerCase().includes(q)
    );
  });
});

const selectedMember = computed(
  () => iamStore.members.find(m => m.id === selectedMemberId.value) || null
);

const adminCapableCount = computed(
  () =>
    memberList.value.filter(m => {
      const g = iamStore.grantOf(m.id);
      return g.roleKeys.some(k => k !== 'EMPLOYEE') || g.extraPermissions.length > 0;
    }).length
);

/** 该成员是否已被授予后台权限（角色或单独授权） */
function isMemberGranted(memberId: string): boolean {
  const g = iamStore.grantOf(memberId);
  return g.roleKeys.some(k => k !== 'EMPLOYEE') || g.extraPermissions.length > 0;
}

/** 列表徽章文案：用两字短标，避免窄列里被截断 */
const ROLE_SHORT_TAG: Record<string, string> = {
  SUPER_ADMIN: '超管',
  DEPT_HEAD: '负责人',
  STAFF_CORE: '骨干',
  CONTENT_OPS: '内容',
  ACTIVITY_OPS: '活动',
  EMPLOYEE: '员工'
};

function memberRoleTag(memberId: string): string {
  const g = iamStore.grantOf(memberId);
  const main = g.roleKeys.find(k => k !== 'EMPLOYEE');
  if (main) return ROLE_SHORT_TAG[main] || roleDef(main).bTitle.slice(0, 2);
  return g.extraPermissions.length ? '授权' : '';
}

// ---- 编辑草稿（选中成员时载入，保存时才写回 store） ----
const draft = reactive({
  roleKeys: [] as string[],
  extraPermissions: [] as PermissionCode[],
  deniedPermissions: [] as PermissionCode[],
  dataScope: 'SELF_ONLY' as DataScope,
  expiresAt: ''
});

function loadDraft(memberId: string) {
  const g = iamStore.grantOf(memberId);
  draft.roleKeys = [...g.roleKeys];
  draft.extraPermissions = [...g.extraPermissions];
  draft.deniedPermissions = [...g.deniedPermissions];
  draft.dataScope = g.dataScope;
  draft.expiresAt = g.expiresAt || '';
}

watch(selectedMemberId, loadDraft, { immediate: true });

/** 草稿态的实际生效权限（保存前即可预览，不依赖 store 落库） */
const draftEntries = computed(() => {
  const denied = new Set<string>(draft.deniedPermissions);
  const direct = new Set<string>(draft.extraPermissions);
  const fromRoles = new Map<string, string[]>();
  for (const key of draft.roleKeys) {
    const role = roleDef(key);
    for (const code of role.permissionCodes) {
      const arr = fromRoles.get(code) || [];
      arr.push(role.bTitle);
      fromRoles.set(code, arr);
    }
  }
  return iamStore.permissionDefinitions.map(perm => {
    const code = perm.code;
    if (denied.has(code)) {
      return { code, effective: false, source: 'DENIED' as const, roles: fromRoles.get(code) || [] };
    }
    if (direct.has(code)) {
      return { code, effective: true, source: 'DIRECT' as const, roles: fromRoles.get(code) || [] };
    }
    const roles = fromRoles.get(code) || [];
    return {
      code,
      effective: roles.length > 0,
      source: roles.length ? ('ROLE' as const) : ('NONE' as const),
      roles
    };
  });
});

const draftEffective = computed(() =>
  draftEntries.value.filter(e => e.effective).map(e => e.code)
);

const permState = (code: PermissionCode): 'INHERIT' | 'GRANT' | 'DENY' => {
  if (draft.deniedPermissions.includes(code)) return 'DENY';
  if (draft.extraPermissions.includes(code)) return 'GRANT';
  return 'INHERIT';
};

const draftHasSuperAdmin = computed(() => draft.roleKeys.includes('SUPER_ADMIN'));

function warnSuperAdminWildcard() {
  message.info('超级管理员是全权角色：所有权限默认全部生效（含今后新增），无需逐项调整');
}

function setPermState(code: PermissionCode, state: 'INHERIT' | 'GRANT' | 'DENY') {
  if (draftHasSuperAdmin.value) {
    warnSuperAdminWildcard();
    return;
  }
  draft.extraPermissions = draft.extraPermissions.filter(c => c !== code);
  draft.deniedPermissions = draft.deniedPermissions.filter(c => c !== code);
  if (state === 'GRANT') draft.extraPermissions.push(code);
  if (state === 'DENY') draft.deniedPermissions.push(code);
}

function toggleDraftRole(roleKey: string) {
  // 普通员工 = 全员隐式基线（normalizeRoleKeys 保证每个人 roleKeys 都含 EMPLOYEE），
  // 所以它永远是"勾选"态。点击这张卡片的语义固定为「降回普通员工」：
  // 清空所有管理角色与逐项授权，只留 EMPLOYEE —— 即"发内容 + 用前台，不进后台"。
  if (roleKey === 'EMPLOYEE') {
    const hasManageRoles = draft.roleKeys.some(k => k !== 'EMPLOYEE');
    draft.roleKeys = ['EMPLOYEE'];
    draft.extraPermissions = [];
    draft.deniedPermissions = [];
    draft.dataScope = 'SELF_ONLY';
    message.info(
      hasManageRoles
        ? '已降回普通员工基线：仅发内容 + 用前台，不进后台'
        : '当前已是普通员工基线，无需重复设置'
    );
    return;
  }

  if (draft.roleKeys.includes(roleKey)) {
    draft.roleKeys = draft.roleKeys.filter(k => k !== roleKey);
  } else {
    draft.roleKeys = [...draft.roleKeys, roleKey];
    // 超级管理员是全权角色，逐项授予/拒绝都失去意义，一并清空避免脏数据
    if (roleKey === 'SUPER_ADMIN') {
      draft.extraPermissions = [];
      draft.deniedPermissions = [];
    }
  }
}

const draftDirty = computed(() => {
  if (!selectedMember.value) return false;
  const g = iamStore.grantOf(selectedMemberId.value);
  const same = (a: string[], b: string[]) =>
    a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');
  return !(
    same(draft.roleKeys, g.roleKeys) &&
    same(draft.extraPermissions, g.extraPermissions) &&
    same(draft.deniedPermissions, g.deniedPermissions) &&
    draft.dataScope === g.dataScope &&
    (draft.expiresAt || '') === (g.expiresAt || '')
  );
});

const canGrant = computed(() => draftEffective.value.includes('admin:console:enter'));

// ===== 界面简化：低频配置默认收起 =====
const advancedOpen = ref(false);
const lookupOpen = ref(false);

/** 把权限码翻译成"人能听懂的能力"，默认视图只展示这个，不展示 code */
const CAPABILITY_GROUPS: Array<{ title: string; items: Array<[PermissionCode, string]> }> = [
  {
    title: '内容',
    items: [
      ['content:publish', '发内容'],
      ['community:moderate', '审内容'],
      ['report:handle', '处理举报'],
      ['topic:manage', '管话题'],
      ['banner:manage', '配 Banner']
    ]
  },
  {
    title: '活动荣誉',
    items: [
      ['activity:publish', '发活动'],
      ['honor:grant', '授荣誉'],
      ['point:grant', '发积分'],
      ['message:broadcast', '全站消息']
    ]
  },
  {
    title: '商城',
    items: [
      ['mall:inventory', '管库存'],
      ['mall:verify', '核销订单']
    ]
  },
  {
    title: '平台',
    items: [
      ['admin:console:enter', '进后台'],
      ['iam:org:manage', '管组织'],
      ['iam:policy:manage', '配权限'],
      ['system:config', '改系统配置'],
      ['audit:read', '查审计'],
      ['user:risk:read', '看风险画像'],
      ['portal:access', '用前台']
    ]
  }
];

const capabilityGroups = computed(() =>
  CAPABILITY_GROUPS.map(group => ({
    title: group.title,
    hit: group.items.filter(([code]) => draftEffective.value.includes(code)).map(([, label]) => label)
  }))
);

// ===== 服务端授权表同步 =====
let pushTimer: ReturnType<typeof setTimeout> | null = null;
/** 角色模板类的高频改动合并成一次推送，避免每次输入都打服务端 */
function schedulePush(delay = 800) {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    void iamStore.pushToServer(userStore.accessToken || '');
  }, delay);
}

/** 成员授权保存：显式推送并告知是否真正落地到服务端 */
async function syncPermissionsToServer(label: string) {
  const ok = await iamStore.pushToServer(userStore.accessToken || '');
  if (ok) message.success(`${label}：已同步到服务端，被授权人重新登录后生效`);
  else message.warning(`${label}：已保存到本地。服务端同步失败（公开预览站无后端属正常）`);
}

// ---- 保存确认 ----
const isGrantConfirmOpen = ref(false);
const grantReason = ref('');

function requestSaveGrant() {
  if (!selectedMember.value) return;
  const decision = userStore.evaluatePermission('iam:org:manage');
  if (!decision.allowed) {
    message.error(decision.reason);
    return;
  }
  if (!draftDirty.value) {
    message.info('授权没有任何变化');
    return;
  }
  grantReason.value = '';
  isGrantConfirmOpen.value = true;
}

async function confirmSaveGrant() {
  if (!selectedMember.value) return;
  if (grantReason.value.trim().length < 4) {
    message.warning('保存授权必须填写不少于 4 个字的变动事由（用于审计追溯）');
    return;
  }
  const member = selectedMember.value;
  const before = iamStore.grantOf(member.id);
  const beforeSnapshot = {
    roleKeys: [...before.roleKeys],
    extraPermissions: [...before.extraPermissions],
    deniedPermissions: [...before.deniedPermissions],
    dataScope: before.dataScope,
    expiresAt: before.expiresAt || ''
  };
  const afterSnapshot = {
    roleKeys: [...draft.roleKeys],
    extraPermissions: [...draft.extraPermissions],
    deniedPermissions: [...draft.deniedPermissions],
    dataScope: draft.dataScope,
    expiresAt: draft.expiresAt || ''
  };

  iamStore.saveMemberGrant(member.id, {
    roleKeys: afterSnapshot.roleKeys,
    extraPermissions: afterSnapshot.extraPermissions,
    deniedPermissions: afterSnapshot.deniedPermissions,
    dataScope: afterSnapshot.dataScope,
    expiresAt: afterSnapshot.expiresAt,
    reason: grantReason.value.trim()
  });


  adminOps.recordAuditSnapshot({
    action: '变更成员后台权限',
    targetId: member.id,
    targetLabel: `${member.name}（${member.empNo}）`,
    reason: grantReason.value.trim(),
    beforeSnapshot,
    afterSnapshot
  });

  isGrantConfirmOpen.value = false;
  loadDraft(member.id);
  adminOps.recordAuditSnapshot({
    action: '同步权限配置到服务端',
    targetId: member.id,
    targetLabel: member.name,
    reason: grantReason.value.trim(),
    beforeSnapshot: null,
    afterSnapshot: afterSnapshot
  });
  await syncPermissionsToServer(`「${member.name}」的后台权限`);

  // 如果改的是自己，立刻重新拉一次身份（服务端已写入授权表），身份标签马上更新
  if (userStore.user?.id === member.id) {
    await userStore.refreshIdentity();
  }
}

function resetDraft() {
  if (selectedMember.value) loadDraft(selectedMemberId.value);
}

// ---- 权限点反查：谁拥有这个权限 ----
const lookupCode = ref<PermissionCode>('iam:org:manage');
const lookupResult = computed(() => iamStore.membersWithPermission(lookupCode.value));

// ==================== 职级自动匹配 ====================
const isGradeConfirmOpen = ref(false);
const gradePreview = computed(() => iamStore.previewGradeRules());
const gradePreviewSummary = computed(() => {
  const map: Record<string, string[]> = {};
  for (const item of gradePreview.value) {
    (map[item.roleTitle] ||= []).push(item.member.name);
  }
  return map;
});

function requestApplyGradeRules() {
  if (gradePreview.value.length === 0) {
    message.warning(`「${GRADE_SCOPE_KEYWORD}」范围内没有可识别的职级（岗位名称为空的人按普通员工处理）`);
    return;
  }
  const decision = userStore.evaluatePermission('iam:org:manage');
  if (!decision.allowed) {
    message.error(decision.reason);
    return;
  }
  isGradeConfirmOpen.value = true;
}

async function confirmApplyGradeRules() {
  const before = gradePreview.value.map(i => ({
    id: i.member.id,
    name: i.member.name,
    jobTitle: i.member.jobTitle,
    roleTitle: i.roleTitle
  }));
  const result = iamStore.applyGradeRules();
  adminOps.recordAuditSnapshot({
    action: '按职级规则批量匹配后台权限',
    targetId: `grade-rule:${GRADE_SCOPE_KEYWORD}`,
    targetLabel: `${GRADE_SCOPE_KEYWORD} · ${result.changed} 人`,
    reason: '职级权限规则批量应用',
    beforeSnapshot: null,
    afterSnapshot: { summary: result.summary, members: before }
  });
  isGradeConfirmOpen.value = false;
  await syncPermissionsToServer(`职级规则已匹配 ${result.changed} 人`);
}

// ==================== ② 角色模板 ====================
const roleEditKey = ref<string>('DEPT_HEAD');
const editingRole = computed(() => roleDef(roleEditKey.value));

const isCreateRoleOpen = ref(false);
const newRole = reactive({
  bTitle: '',
  desc: '',
  dataScope: 'ALL_ORG' as DataScope,
  baseFrom: '' as string
});

function openCreateRole() {
  newRole.bTitle = '';
  newRole.desc = '';
  newRole.dataScope = 'ALL_ORG';
  newRole.baseFrom = '';
  isCreateRoleOpen.value = true;
}

function confirmCreateRole() {
  if (newRole.bTitle.trim().length < 2) {
    message.warning('角色名称至少 2 个字');
    return;
  }
  if (iamStore.roleDefs.some(r => r.bTitle === newRole.bTitle.trim())) {
    message.warning('已存在同名角色');
    return;
  }
  const base = newRole.baseFrom ? roleDef(newRole.baseFrom) : null;
  const created = iamStore.createCustomRole({
    bTitle: newRole.bTitle.trim(),
    desc: newRole.desc.trim() || '自定义管理员角色',
    dataScope: newRole.dataScope,
    permissionCodes: base ? [...base.permissionCodes] : ['admin:console:enter']
  });
  adminOps.recordAuditSnapshot({
    action: '新建自定义管理员角色',
    targetId: created.key,
    targetLabel: created.bTitle,
    reason: '后台角色模板维护',
    beforeSnapshot: null,
    afterSnapshot: {
      bTitle: created.bTitle,
      dataScope: created.dataScope,
      permissionCodes: created.permissionCodes
    }
  });
  roleEditKey.value = created.key;
  isCreateRoleOpen.value = false;
  schedulePush(0);
  message.success(`角色「${created.bTitle}」已创建，请继续勾选它的权限点`);
}

/** 角色模板里勾选权限（立即生效，持有该角色的所有成员同步变化） */
function toggleRoleTemplatePermission(roleKey: string, code: PermissionCode, current: boolean) {
  if (roleKey === 'SUPER_ADMIN') {
    message.info('超级管理员为全权角色，始终拥有全部权限；要收回某人的权力请给他降级角色');
    return;
  }
  const decision = userStore.evaluatePermission('iam:policy:manage');
  if (!decision.allowed) {
    message.error(decision.reason);
    return;
  }
  iamStore.toggleRolePermission(roleKey, code, !current);
  adminOps.recordAuditSnapshot({
    action: !current ? '角色模板授予权限点' : '角色模板收回权限点',
    targetId: `${roleKey}:${code}`,
    targetLabel: `${roleDef(roleKey).bTitle} · ${code}`,
    reason: '后台角色模板维护',
    beforeSnapshot: { role: roleKey, code, enabled: current },
    afterSnapshot: { role: roleKey, code, enabled: !current }
  });
  message.success(
    `角色「${roleDef(roleKey).bTitle}」已${!current ? '授予' : '收回'} ${code}，持有者重新登录后生效`
  );
  schedulePush();
}

function handleDeleteRole(roleKey: string) {
  const role = roleDef(roleKey);
  if (role.builtin) {
    message.warning('内置角色不可删除，可清空其权限点使其失效');
    return;
  }
  const usedBy = iamStore.roleUsage[roleKey] || 0;
  if (usedBy > 0 && !window.confirm(`该角色仍被 ${usedBy} 名成员持有，删除后会自动摘除授权，确认？`)) {
    return;
  }
  const decision = userStore.evaluatePermission('iam:policy:manage');
  if (!decision.allowed) {
    message.error(decision.reason);
    return;
  }
  adminOps.recordAuditSnapshot({
    action: '删除自定义管理员角色',
    targetId: roleKey,
    targetLabel: role.bTitle,
    reason: '后台角色模板维护',
    beforeSnapshot: { bTitle: role.bTitle, permissionCodes: role.permissionCodes },
    afterSnapshot: null
  });
  iamStore.deleteRole(roleKey);
  schedulePush(0);
  if (roleEditKey.value === roleKey) roleEditKey.value = 'DEPT_HEAD';
  message.success(`角色「${role.bTitle}」已删除，相关成员的授权已同步摘除`);
}

function patchEditingRole(patch: { bTitle?: string; desc?: string; dataScope?: DataScope }) {
  const decision = userStore.evaluatePermission('iam:policy:manage');
  if (!decision.allowed) {
    message.error(decision.reason);
    return;
  }
  iamStore.updateRoleMeta(roleEditKey.value, patch);
  schedulePush(1200);
}

// ==================== ③ ABAC 策略引擎 ====================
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
  memberId: userStore.user?.id || iamStore.members[0]?.id || '',
  action: 'honor:grant' as PermissionCode,
  mfaVerified: true,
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

// ==================== ④ 操作审计快照与 Diff ====================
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
  <div class="space-y-5 ops-panel">
    <!-- 顶部导航 -->
    <div class="bg-white rounded-xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div>
        <h2 class="text-base font-bold text-slate-900">{{ props.mode === 'LOGS' ? '权限变更审计' : '后台权限划分中心' }}</h2>
        <p class="text-xs text-slate-500 mt-0.5">
          {{ props.mode === 'LOGS' ? '完整记录权限变更操作人、IP、目标对象与变更前后快照' : '公司员工在这里按人分配后台权限（先选人 → 勾角色 / 单独授权 → 保存留痕）；钉钉目录之外的账号在「系统账号」页签维护' }}
        </p>
      </div>

      <div v-if="props.mode !== 'LOGS'" class="inline-flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg text-xs shrink-0">
        <button
          v-for="tab in visibleTabs"
          :key="tab.key"
          type="button"
          @click="switchTab(tab.key)"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap"
          :class="activeTab === tab.key ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'"
        >
          <component :is="tab.icon" class="w-3.5 h-3.5" />
          <span>{{ tab.label }}</span>
        </button>
      </div>
    </div>

    <!-- ==================== ① 成员权限分配 ==================== -->
    <template v-if="activeTab === 'MEMBER_GRANT'">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <!-- 成员列表 -->
        <aside class="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Users class="w-4 h-4 text-blue-600" />
              <span>选择要授权的成员</span>
            </h3>
            <NButton size="tiny" type="primary" ghost @click="openCreateMember">
              <template #icon><Plus class="w-3.5 h-3.5" /></template>
              新增员工
            </NButton>
          </div>
          <div class="text-[11px] text-slate-500 tabular-nums">
            {{ adminCapableCount }} 人已有后台权限 · 共 {{ memberList.length }} 人
          </div>

          <div class="space-y-2">
            <NInput v-model:value="memberSearch" size="small" clearable placeholder="输入姓名 / 工号 / 岗位搜索">
              <template #prefix><Search class="w-3.5 h-3.5 text-slate-400" /></template>
            </NInput>
            <NSelect
              v-model:value="memberDeptFilter"
              size="small"
              :options="deptOptions"
              placeholder="按部门筛选"
            />
          </div>

          <div class="max-h-[560px] overflow-y-auto space-y-1 pr-1">
            <div
              v-if="memberList.length === 0"
              class="py-8 text-center text-xs text-slate-400"
            >
              没有匹配的成员
            </div>
            <button
              v-for="m in memberList"
              :key="m.id"
              type="button"
              @click="selectedMemberId = m.id"
              class="relative w-full text-left pl-3 pr-2 py-2 rounded-lg border transition-colors cursor-pointer flex items-center gap-2.5"
              :class="
                selectedMemberId === m.id
                  ? 'bg-blue-50/70 border-blue-200'
                  : 'border-transparent hover:bg-slate-50'
              "
            >
              <span
                v-if="selectedMemberId === m.id"
                class="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-blue-600"
              />
              <span
                class="w-9 h-9 rounded-full shrink-0 grid place-items-center text-[11px] font-bold"
                :class="
                  isMemberGranted(m.id)
                    ? 'bg-blue-100 text-blue-700'
                    : 'bg-slate-100 text-slate-500'
                "
              >
                {{ (m.name || '?').slice(-2) }}
              </span>
              <span class="min-w-0 flex-1 py-0.5">
                <span class="flex items-center gap-1.5">
                  <span class="text-xs font-bold text-slate-900 truncate">{{ m.name }}</span>
                  <span
                    v-if="m._demo"
                    class="text-[9px] px-1 py-0.5 rounded bg-amber-100 text-amber-700 font-semibold shrink-0"
                    title="平台内置虚构演示人物，不计入真实榜单"
                  >演示</span>
                  <span
                    v-if="memberRoleTag(m.id)"
                    class="text-[9px] px-1 py-0.5 rounded bg-blue-600 text-white font-semibold shrink-0"
                  >
                    {{ memberRoleTag(m.id) }}
                  </span>
                </span>
                <span class="block text-[10px] text-slate-400 font-mono truncate mt-1">
                  {{ m.empNo }} · {{ m.department || m.deptPath }}
                </span>
              </span>
              <span class="text-[10px] font-bold text-slate-400 shrink-0 ml-1">{{ m.securityLevel }}</span>
            </button>
          </div>
        </aside>

        <!-- 授权面板 -->
        <div v-if="selectedMember" class="lg:col-span-8 space-y-4">
          <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
            <!-- 顶部：身份 + 权限状态 + 保存 -->
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="flex items-center gap-3">
                <span class="w-11 h-11 rounded-xl bg-slate-900 text-white grid place-items-center text-sm font-bold">
                  {{ (selectedMember.name || '?').slice(-2) }}
                </span>
                <div>
                  <div class="flex items-center gap-2">
                    <span class="text-sm font-bold text-slate-900">{{ selectedMember.name }}</span>
                    <span class="text-[10px] font-mono text-slate-400">{{ selectedMember.empNo }}</span>
                    <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">L{{ selectedMember.securityLevel.replace('L','') }}</span>
                  </div>
                  <div class="text-[11px] text-slate-500 mt-0.5">
                    {{ selectedMember.jobTitle || '未填岗位' }} · {{ selectedMember.department || selectedMember.deptPath }}
                  </div>
                </div>
              </div>

              <div class="flex items-center gap-2">
                <span
                  class="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg"
                  :class="canGrant ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'"
                >
                  <component :is="canGrant ? Check : Lock" class="w-3.5 h-3.5" />
                  {{ canGrant ? '可进后台' : '仅前台' }}
                </span>
                <NButton size="small" :disabled="!draftDirty" @click="resetDraft">还原</NButton>
                <NButton size="small" type="primary" :disabled="!draftDirty" @click="requestSaveGrant">
                  保存{{ draftDirty ? '（有改动）' : '' }}
                </NButton>
              </div>
            </div>

            <!-- 1. 角色 -->
            <div class="space-y-2 pt-4 border-t border-slate-100">
              <div class="flex flex-wrap items-baseline justify-between gap-2">
                <h4 class="text-xs font-bold text-slate-900">1. 选择角色<span class="font-normal text-slate-400 ml-1">可多选，权限自动叠加</span></h4>
                <span class="text-[10px] text-slate-400">勾选「普通员工」可一键降回基线（仅前台）</span>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  v-for="role in iamStore.roleDefs.filter(r => r.key !== 'EMPLOYEE')"
                  :key="role.key"
                  type="button"
                  @click="toggleDraftRole(role.key)"
                  class="text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer flex items-start gap-2"
                  :class="draft.roleKeys.includes(role.key) ? 'bg-blue-50/70 border-blue-300' : 'border-slate-200 hover:border-slate-300'"
                >
                  <span
                    class="mt-0.5 w-4 h-4 rounded border grid place-items-center shrink-0"
                    :class="draft.roleKeys.includes(role.key) ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300'"
                  >
                    <Check v-if="draft.roleKeys.includes(role.key)" class="w-3 h-3" />
                  </span>
                  <span class="min-w-0">
                    <span class="flex items-center gap-1.5 flex-wrap">
                      <span class="text-xs font-bold text-slate-900">{{ role.bTitle }}</span>
                      <span
                        v-if="role.key === 'SUPER_ADMIN'"
                        class="text-[9px] px-1 py-0.5 rounded bg-slate-900 text-white font-semibold"
                      >全权</span>
                      <span class="text-[10px] text-slate-400 tabular-nums">
                        {{ role.permissionCodes.length }} 项 · {{ iamStore.roleUsage[role.key] || 0 }} 人
                      </span>
                    </span>
                    <span class="block text-[10px] text-slate-500 leading-snug mt-0.5 line-clamp-2">{{ role.desc }}</span>
                  </span>
                </button>
                <!-- 普通员工：放在最后（2026-12-14）。勾选=降回基线（发内容+用前台，不进后台） -->
                <button
                  type="button"
                  @click="toggleDraftRole('EMPLOYEE')"
                  class="text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer flex items-start gap-2"
                  :class="draft.roleKeys.includes('EMPLOYEE') ? 'bg-slate-50 border-slate-300' : 'border-slate-200 hover:border-slate-300'"
                >
                  <span
                    class="mt-0.5 w-4 h-4 rounded border grid place-items-center shrink-0"
                    :class="draft.roleKeys.includes('EMPLOYEE') ? 'bg-slate-600 border-slate-600 text-white' : 'border-slate-300'"
                  >
                    <Check v-if="draft.roleKeys.includes('EMPLOYEE')" class="w-3 h-3" />
                  </span>
                  <span class="min-w-0">
                    <span class="flex items-center gap-1.5 flex-wrap">
                      <span class="text-xs font-bold text-slate-900">普通员工</span>
                      <span class="text-[9px] px-1 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">基线</span>
                      <span class="text-[10px] text-slate-400 tabular-nums">
                        {{ (iamStore.roleDefs.find(r => r.key === 'EMPLOYEE')?.permissionCodes || []).length }} 项 · {{ iamStore.roleUsage['EMPLOYEE'] || 0 }} 人
                      </span>
                    </span>
                    <span class="block text-[10px] text-slate-500 leading-snug mt-0.5 line-clamp-2">
                      发内容、用前台，不进后台。全员基线，勾选即降回此权限。
                    </span>
                  </span>
                </button>
              </div>
            </div>

            <!-- 2. 能做什么（中文能力，不展示权限码） -->
            <div class="space-y-2 pt-4 border-t border-slate-100">
              <h4 class="text-xs font-bold text-slate-900">2. 当前能做什么</h4>
              <div class="space-y-1.5">
                <div
                  v-for="group in capabilityGroups.filter(g => g.hit.length)"
                  :key="group.title"
                  class="flex items-start gap-2"
                >
                  <span class="w-14 shrink-0 text-[10px] text-slate-400 pt-1">{{ group.title }}</span>
                  <div class="flex flex-wrap gap-1">
                    <span
                      v-for="cap in group.hit"
                      :key="cap"
                      class="text-[11px] px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-medium"
                    >{{ cap }}</span>
                  </div>
                </div>
                <div v-if="draftEffective.length <= 1" class="text-[11px] text-slate-400 py-1">
                  只能访问员工文化前台，进不了运营后台
                </div>
                <div v-if="draftHasSuperAdmin" class="px-3 py-2 rounded-lg bg-slate-900 text-white text-[11px] leading-relaxed">
                  已选超级管理员：全部 {{ iamStore.permissionDefinitions.length }} 项能力默认开启，不受密级门槛限制（仍须 MFA + 内网/VPN）。
                </div>
              </div>
              <p class="text-[10px] text-slate-400 pt-1">
                数据范围：<span class="text-slate-600 font-medium">{{ scopeLabel(draft.dataScope) }}</span>
                <span class="mx-1">·</span>
                保存后立即写入服务端，该成员<span class="text-slate-600 font-medium">重新登录</span>即拿到新身份
              </p>
            </div>

            <!-- 高级：逐项权限 / 范围 / 有效期 -->
            <div class="pt-3 border-t border-slate-100">
              <button
                type="button"
                class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                @click="advancedOpen = !advancedOpen"
              >
                <SlidersHorizontal class="w-3.5 h-3.5" />
                <span>高级设置：逐项微调权限 / 数据范围 / 授权有效期</span>
                <span class="text-slate-400">{{ advancedOpen ? '收起' : '展开' }}</span>
              </button>

              <div v-show="advancedOpen" class="mt-3 space-y-4">
                <div class="space-y-2">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="text-[11px] font-semibold text-slate-700">逐项权限（默认跟随角色，无需修改）</span>
                    <div class="flex items-center gap-3 text-[10px] text-slate-500">
                      <span class="inline-flex items-center gap-1"><Lock class="w-3 h-3" />继承角色</span>
                      <span class="inline-flex items-center gap-1 text-emerald-700"><Plus class="w-3 h-3" />单独授予</span>
                      <span class="inline-flex items-center gap-1 text-rose-600"><X class="w-3 h-3" />单独禁止</span>
                    </div>
                  </div>

                  <div class="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                    <div v-for="group in permissionGroups" :key="group.module" class="space-y-1">
                      <div class="text-[10px] font-bold text-slate-400 tracking-wider uppercase">{{ group.module }}</div>
                      <div
                        v-for="perm in group.items"
                        :key="perm.code"
                        class="flex items-center justify-between gap-2 py-1.5 px-2 rounded-lg hover:bg-slate-50"
                      >
                        <div class="min-w-0">
                          <div class="flex items-center gap-1.5">
                            <span class="text-xs font-medium text-slate-800">{{ perm.label }}</span>
                            <span v-if="perm.sensitivity === 'HIGH'" class="text-[9px] px-1 rounded bg-rose-50 text-rose-600 font-semibold">高敏</span>
                          </div>
                          <div class="text-[10px] text-slate-400 mt-0.5">
                            <span v-if="permState(perm.code) === 'INHERIT' && draftEntries.find(e => e.code === perm.code)?.roles.length" class="text-blue-600">
                              ← {{ draftEntries.find(e => e.code === perm.code)?.roles.join(' / ') }}
                            </span>
                            <span v-else-if="permState(perm.code) === 'INHERIT'" class="text-slate-300">未授予</span>
                            <span v-else-if="permState(perm.code) === 'GRANT'" class="text-emerald-600">单独授予</span>
                            <span v-else class="text-rose-500">已禁止</span>
                          </div>
                        </div>
                        <div class="inline-flex p-0.5 rounded-md bg-slate-100 shrink-0" :class="draftHasSuperAdmin ? 'opacity-40' : ''">
                          <button
                            v-for="opt in [{ key: 'INHERIT', label: '继承' }, { key: 'GRANT', label: '授予' }, { key: 'DENY', label: '禁止' }]"
                            :key="opt.key"
                            type="button"
                            @click="setPermState(perm.code, String(opt.key))"
                            class="px-2 py-1 rounded text-[10px] font-semibold transition-colors cursor-pointer"
                            :class="
                              permState(perm.code) === opt.key
                                ? opt.key === 'DENY'
                                  ? 'bg-rose-600 text-white'
                                  : opt.key === 'GRANT'
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-white text-slate-700 shadow-sm'
                                : 'text-slate-500 hover:text-slate-800'
                            "
                          >{{ opt.label }}</button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="text-[11px] font-semibold text-slate-700 block mb-1">数据可见范围</label>
                    <NSelect v-model:value="draft.dataScope" size="small" :options="scopeOptions" />
                    <p class="text-[10px] text-slate-400 mt-1">决定他在后台能管理哪些部门的数据</p>
                  </div>
                  <div>
                    <label class="text-[11px] font-semibold text-slate-700 block mb-1">授权有效期（留空=长期）</label>
                    <NInput v-model:value="draft.expiresAt" size="small" type="date" />
                    <p class="text-[10px] text-slate-400 mt-1">临时授权到期自动失效，适合代班</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 反查（低频，默认收起） -->
          <div class="bg-white rounded-xl border border-slate-200 p-4">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 cursor-pointer"
              @click="lookupOpen = !lookupOpen"
            >
              <Eye class="w-3.5 h-3.5 text-slate-500" />
              权限反查：谁能操作某个功能
              <span class="text-[10px] font-normal text-slate-400">{{ lookupOpen ? '收起' : '展开' }}</span>
            </button>
            <div v-show="lookupOpen" class="mt-3 space-y-2">
              <NSelect
                v-model:value="lookupCode"
                size="small"
                style="width: 100%; max-width: 320px;"
                :options="iamStore.permissionDefinitions.map(p => ({ label: `${p.label} (${p.code})`, value: p.code }))"
              />
              <div class="flex flex-wrap gap-1.5">
                <span
                  v-for="item in lookupResult"
                  :key="item.member.id"
                  class="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-lg border border-slate-200"
                  :title="item.source"
                >
                  <span class="font-semibold text-slate-800">{{ item.member.name }}</span>
                  <span class="text-slate-400 font-mono text-[10px]">{{ item.member.empNo }}</span>
                  <span class="text-[10px] text-blue-600">{{ item.source }}</span>
                </span>
                <span v-if="lookupResult.length === 0" class="text-[11px] text-slate-400">当前没有成员拥有该权限</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== ①-B 演示人物（2026-12-14） ==================== -->
    <template v-else-if="activeTab === 'DEMO_PERSONA'">
      <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div class="p-5 border-b border-slate-100">
          <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Sparkles class="w-4 h-4 text-amber-500" />
            演示人物（平台内置虚构角色）
          </h3>
          <p class="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
            以下人物来自平台内置的 3 条演示动态与 3 张演示致谢卡（如「韩筱婷 致谢 林语澄」），
            是<strong class="text-amber-700">虚构示例</strong>，不属于真实钉钉通讯录，
            <strong class="text-amber-700">不计入任何真实榜单统计</strong>。
            他们已加入员工目录，可在「成员权限分配」中查看其员工角色信息（均为普通员工基线）；
            工号以 <code class="px-1 bg-slate-100 rounded font-mono">DEMO-</code> 开头，与真实员工区分。
          </p>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 p-5">
          <div
            v-for="p in demoPersonas"
            :key="p.id"
            class="flex items-start gap-3 p-3 rounded-lg border border-amber-100 bg-amber-50/40"
          >
            <img :src="p.avatar" class="w-10 h-10 rounded-full shrink-0" :alt="p.name" />
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-xs font-bold text-slate-900">{{ p.name }}</span>
                <span class="text-[9px] px-1 py-0.5 rounded bg-amber-100 text-amber-700 font-semibold">演示</span>
              </div>
              <div class="text-[10px] text-slate-500 mt-0.5">{{ p.jobTitle || '演示角色' }}</div>
              <div class="text-[10px] text-slate-400 mt-0.5">{{ p.department || p.deptPath }}</div>
              <div class="text-[10px] font-mono text-slate-400 mt-1">{{ p.empNo }} · {{ p.securityLevel }}</div>
            </div>
          </div>
          <div v-if="!demoPersonas.length" class="col-span-full py-10 text-center text-xs text-slate-400">
            未找到演示人物（目录尚未包含演示档案）
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== ② 角色模板 ==================== -->
    <template v-else-if="activeTab === 'ROLE_TEMPLATE'">
      <div class="space-y-4">
        <div class="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900">角色模板（权限包）</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">
              把常见职责打包成角色，再在「成员权限分配」里把角色给人；勾选改动立即对所有持有者生效
            </p>
          </div>
          <NButton size="small" type="primary" @click="openCreateRole">
            <template #icon><Plus class="w-3.5 h-3.5" /></template>
            新建自定义角色
          </NButton>
        </div>

        <!-- 职级 → 权限规则 -->
        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Layers3 class="w-4 h-4 text-blue-600" />
                <span>角色规则（基线 + 可叠加）</span>
              </h3>
              <p class="text-[11px] text-slate-500 mt-0.5">
                普通员工是全员基线，其余角色按岗位名称自动叠加；多角色权限取并集、数据范围取最大。只作用于「{{ GRADE_SCOPE_KEYWORD }}」范围内的人
              </p>
            </div>
            <NButton size="small" type="primary" secondary @click="requestApplyGradeRules">
              <template #icon><UserCog class="w-3.5 h-3.5" /></template>
              按规则一键匹配（{{ gradePreview.length }} 人）
            </NButton>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500 font-medium">
                  <th class="py-2 px-3">角色</th>
                  <th class="py-2 px-3">识别规则（按岗位名）</th>
                  <th class="py-2 px-3 text-center">权限点</th>
                  <th class="py-2 px-3">数据范围</th>
                  <th class="py-2 px-3">关键边界</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr v-for="r in GRADE_RULE_TABLE" :key="r.role" class="hover:bg-slate-50/70">
                  <td class="py-2.5 px-3">
                    <div class="font-bold text-slate-900">{{ r.role }}</div>
                    <div class="text-[10px] text-slate-400">{{ r.kind }}</div>
                  </td>
                  <td class="py-2.5 px-3 text-slate-600">{{ r.position }}</td>
                  <td class="py-2.5 px-3 text-center tabular-nums text-slate-700">{{ r.permissionCount }}</td>
                  <td class="py-2.5 px-3">
                    <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 whitespace-nowrap">{{ r.scope }}</span>
                  </td>
                  <td class="py-2.5 px-3 text-slate-500">{{ r.boundary }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- 角色卡片 -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            v-for="role in iamStore.roleDefs"
            :key="role.key"
            type="button"
            @click="roleEditKey = role.key"
            class="text-left bg-white rounded-xl border p-3.5 flex flex-col gap-2 transition-colors cursor-pointer h-full"
            :class="
              roleEditKey === role.key
                ? 'border-blue-400 ring-1 ring-blue-200'
                : 'border-slate-200 hover:border-slate-300'
            "
          >
            <div class="flex items-start justify-between gap-2">
              <span class="text-xs font-bold text-slate-900">{{ role.bTitle }}</span>
              <span class="flex items-center gap-1 shrink-0">
                <span
                  v-if="role.key === 'SUPER_ADMIN'"
                  class="text-[9px] px-1.5 py-0.5 rounded font-semibold bg-slate-900 text-white"
                >
                  全权
                </span>
                <span
                  class="text-[9px] px-1.5 py-0.5 rounded font-semibold"
                  :class="
                    role.builtin
                      ? 'bg-slate-100 text-slate-500'
                      : 'bg-violet-100 text-violet-700'
                  "
                >
                  {{ role.builtin ? '内置' : '自定义' }}
                </span>
              </span>
            </div>
            <div class="text-[10px] text-slate-500 leading-snug line-clamp-2 min-h-[26px] flex-1">
              {{ role.desc }}
            </div>
            <div class="flex items-center justify-between text-[10px] text-slate-500 pt-1.5 border-t border-slate-100">
              <span class="tabular-nums">{{ role.permissionCodes.length }} 个权限点</span>
              <span class="tabular-nums">{{ iamStore.roleUsage[role.key] || 0 }} 人在用</span>
            </div>
            <div class="text-[10px] text-slate-400">{{ scopeLabel(role.dataScope) }}</div>
          </button>
        </div>

        <!-- 角色编辑 -->
        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h4 class="text-sm font-bold text-slate-900">
                编辑角色：{{ editingRole.bTitle }}
                <span class="text-[10px] font-mono text-slate-400 ml-1">{{ editingRole.key }}</span>
              </h4>
              <p class="text-[11px] text-slate-500 mt-0.5">
                勾选后该角色立即获得/失去对应权限，{{ iamStore.roleUsage[roleEditKey] || 0 }} 名持有成员同步生效
              </p>
            </div>
            <div class="flex items-center gap-2">
              <NButton
                v-if="!editingRole.builtin"
                size="tiny"
                quaternary
                type="error"
                @click="handleDeleteRole(roleEditKey)"
              >
                <template #icon><Trash2 class="w-3.5 h-3.5" /></template>
                删除角色
              </NButton>
              <span class="text-[10px] px-2 py-1 rounded bg-slate-100 text-slate-600">
                {{ scopeLabel(editingRole.dataScope) }}
              </span>
            </div>
          </div>

          <div
            v-if="editingRole.key === 'SUPER_ADMIN'"
            class="px-3 py-2 rounded-lg bg-slate-900 text-white text-[11px] leading-relaxed flex items-start gap-2"
          >
            <ShieldAlert class="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              全权角色：固定拥有全部 {{ iamStore.permissionDefinitions.length }} 项权限（含今后新增），不可逐项关闭，且不受安全密级门槛限制（仍受 MFA / 网络区域约束）。
              要收回某个成员的超级管理员权力，正确做法是在「成员权限分配」里把他的角色降级。
            </span>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div class="lg:col-span-2 space-y-2.5">
              <div
                v-for="group in permissionGroups"
                :key="group.module"
                class="border border-slate-100 rounded-lg p-2.5"
              >
                <div class="text-[10px] font-bold text-slate-400 tracking-wider uppercase mb-1">
                  {{ group.module }}
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-1">
                  <button
                    v-for="perm in group.items"
                    :key="perm.code"
                    type="button"
                    @click="
                      toggleRoleTemplatePermission(
                        roleEditKey,
                        perm.code,
                        editingRole.permissionCodes.includes(perm.code)
                      )
                    "
                    class="flex items-center gap-2 px-2 py-1 rounded text-left transition-colors cursor-pointer"
                    :class="
                      editingRole.permissionCodes.includes(perm.code)
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'hover:bg-slate-50 text-slate-600'
                    "
                  >
                    <span
                      class="w-3.5 h-3.5 rounded border grid place-items-center shrink-0"
                      :class="
                        editingRole.permissionCodes.includes(perm.code)
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300'
                      "
                    >
                      <Check
                        v-if="editingRole.permissionCodes.includes(perm.code)"
                        class="w-2.5 h-2.5"
                      />
                    </span>
                    <span class="text-[11px] truncate">{{ perm.label }}</span>
                    <span
                      v-if="perm.sensitivity === 'HIGH'"
                      class="text-[9px] text-rose-500 font-bold ml-auto shrink-0"
                    >
                      高敏
                    </span>
                  </button>
                </div>
              </div>
            </div>

            <div class="space-y-3">
              <div>
                <label class="text-[11px] font-semibold text-slate-700 block mb-1">角色名称</label>
                <NInput
                  :value="editingRole.bTitle"
                  size="small"
                  @update:value="val => patchEditingRole({ bTitle: val })"
                />
              </div>
              <div>
                <label class="text-[11px] font-semibold text-slate-700 block mb-1">职责说明</label>
                <NInput
                  :value="editingRole.desc"
                  size="small"
                  type="textarea"
                  :rows="3"
                  @update:value="val => patchEditingRole({ desc: val })"
                />
              </div>
              <div>
                <label class="text-[11px] font-semibold text-slate-700 block mb-1">默认数据范围</label>
                <NSelect
                  :value="editingRole.dataScope"
                  size="small"
                  :options="scopeOptions"
                  @update:value="val => patchEditingRole({ dataScope: val })"
                />
              </div>
              <div class="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[10px] text-amber-800 leading-relaxed">
                <div class="font-bold flex items-center gap-1 mb-0.5">
                  <ShieldAlert class="w-3 h-3" /> 权限集中度提醒
                </div>
                该角色拥有 {{ editingRole.permissionCodes.length }} / {{ iamStore.permissionDefinitions.length }} 个权限点，
                {{ editingRole.permissionCodes.length > 12 ? '已超过 60%，建议拆分职责避免单点风险' : '处于合理范围' }}。
              </div>
            </div>
          </div>
        </div>

        <!-- 总览矩阵 -->
        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900">角色 × 权限总览矩阵</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">一眼看清每个角色能做什么，✓ 可点，改动即时生效</p>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500 font-medium">
                  <th class="py-2.5 px-3">权限点</th>
                  <th
                    v-for="role in iamStore.roleDefs"
                    :key="role.key"
                    class="py-2.5 px-2 text-center whitespace-nowrap"
                  >
                    <div class="text-[11px]">{{ role.bTitle }}</div>
                    <div class="text-[10px] font-normal text-slate-400">
                      {{ role.key === 'SUPER_ADMIN' ? '全权 · 自动全选' : `${role.permissionCodes.length} 项` }}
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr v-for="perm in iamStore.permissionDefinitions" :key="perm.code" class="hover:bg-slate-50/70">
                  <td class="py-2 px-3">
                    <div class="font-semibold text-slate-900">{{ perm.label }}</div>
                    <div class="text-[10px] font-mono text-slate-400">{{ perm.module }} · {{ perm.code }}</div>
                  </td>
                  <td
                    v-for="role in iamStore.roleDefs"
                    :key="`${perm.code}-${role.key}`"
                    class="py-2 px-2 text-center"
                  >
                    <button
                      type="button"
                      class="inline-flex items-center justify-center w-6 h-6 rounded-md font-bold transition-colors cursor-pointer"
                      :class="
                        role.permissionCodes.includes(perm.code)
                          ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          : 'text-slate-300 hover:bg-slate-100 hover:text-slate-500'
                      "
                      @click="
                        toggleRoleTemplatePermission(
                          role.key,
                          perm.code,
                          role.permissionCodes.includes(perm.code)
                        )
                      "
                    >
                      {{ role.permissionCodes.includes(perm.code) ? '✓' : '—' }}
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- 行级数据域 -->
        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Database class="w-4 h-4 text-blue-600" />
            <span>数据行级可见范围规则</span>
          </h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <div
              v-for="s in scopeOptions"
              :key="s.value"
              class="p-2.5 rounded-lg border border-slate-200 space-y-1"
            >
              <div class="text-[11px] font-bold text-slate-900">{{ s.label }}</div>
              <div class="text-[10px] text-slate-500 leading-relaxed">
                {{
                  s.value === 'ALL_ORG'
                    ? '可读写全公司后台数据，对应部门总监及以上'
                    : s.value === 'ALL_ORG_READONLY'
                      ? '全公司数据仅可查阅导出，不能改动，适合内控与审计岗'
                      : s.value === 'DEPT_SCOPED'
                        ? '仅本部门及下级部门数据，对应部门主管'
                        : '仅本人发帖、积分、任务数据，对应普通员工'
                }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== ③ ABAC 策略引擎 ==================== -->
    <template v-else-if="activeTab === 'ABAC'">
      <div class="space-y-5">
        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck class="w-4 h-4 text-blue-600" />
              <span>ABAC 动态属性策略引擎</span>
            </h3>
            <p class="text-[11px] text-slate-500 mt-0.5">
              在角色授权基础上叠加员工性质、密级、MFA 核验状态与接入网络区域限制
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
              <NSwitch :value="rule.enabled" size="small" @update:value="() => handleToggleAbacRule(rule.id, rule.name)" />
            </div>
          </div>
        </div>

        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                <SlidersHorizontal class="w-4 h-4 text-slate-700" />
                <span>实时鉴权仿真器（用真实授权试算）</span>
              </h3>
              <p class="text-[11px] text-slate-500 mt-0.5">选人和动作，直接按他当前的授权 + ABAC 策略判定放行/拦截</p>
            </div>
            <NButton type="primary" size="small" @click="runPolicySimulator">执行评估</NButton>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label class="text-[11px] text-slate-500 block mb-1">测试主体</label>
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
            :class="
              simulatorResult.allowed
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            "
          >
            <div class="space-y-0.5">
              <div class="font-bold">
                决策结果：{{ simulatorResult.allowed ? 'ALLOW（允许放行）' : 'DENY（拦截拒绝）' }}
              </div>
              <div class="text-[11px]">{{ simulatorResult.reason }}</div>
            </div>
            <span class="font-mono text-[11px] font-bold shrink-0">{{ simulatorResult.decision }}</span>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== ④ 系统账号（目录外） ==================== -->
    <template v-else-if="activeTab === 'SYSTEM_ACCOUNT'">
      <AdminAccountPanel />
    </template>

    <!-- ==================== ⑤ 操作审计 ==================== -->
    <template v-else>
      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900">权限变更审计快照</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">
              完整记录操作人、IP、目标对象、审批事由以及变更前后的权限快照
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
                { label: '部门负责人', value: 'DEPT_HEAD' },
                { label: '业务骨干', value: 'STAFF_CORE' },
                { label: '文化内容运营', value: 'CONTENT_OPS' },
                { label: '活动与福利运营', value: 'ACTIVITY_OPS' }
              ]"
              @update:value="auditPage = 1"
            />
            <NInput
              v-model:value="auditSearch"
              size="small"
              clearable
              placeholder="搜索操作人、目标或事由..."
              style="width: 240px;"
              @update:value="auditPage = 1"
            >
              <template #prefix><Search class="w-3.5 h-3.5 text-slate-400" /></template>
            </NInput>
          </div>
        </div>

        <div v-if="pagedAudits.length === 0" class="py-12">
          <NEmpty description="未检索到匹配的审计日志" />
        </div>

        <div v-else class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500 font-medium">
                <th class="py-3 px-3">时间 / IP</th>
                <th class="py-3 px-3">操作人</th>
                <th class="py-3 px-3">关键动作</th>
                <th class="py-3 px-3">目标对象</th>
                <th class="py-3 px-3">事由</th>
                <th class="py-3 px-3 text-right">快照</th>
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
                <td class="py-3 px-3 text-slate-600 max-w-[200px] truncate">{{ log.reason || '—' }}</td>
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
          <span class="tabular-nums">共 {{ filteredAudits.length }} 条，第 {{ auditPage }} / {{ auditTotalPages }} 页</span>
          <div class="flex items-center gap-2">
            <NButton size="tiny" :disabled="auditPage <= 1" @click="auditPage--">上一页</NButton>
            <NButton size="tiny" :disabled="auditPage >= auditTotalPages" @click="auditPage++">下一页</NButton>
          </div>
        </div>
      </div>
    </template>

    <!-- 弹窗：保存成员授权 -->
    <NModal v-model:show="isGrantConfirmOpen" preset="card" title="确认变更成员后台权限" style="width: 480px; max-width: 95vw;">
      <div v-if="selectedMember" class="space-y-3.5 text-xs">
        <div class="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5">
          <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div class="space-y-1">
            <div class="font-bold">正在变更「{{ selectedMember.name }}」的后台权限</div>
            <div class="text-[11px]">
              角色：{{ draft.roleKeys.map(k => roleDef(k).bTitle).join(' + ') || '无' }}
            </div>
            <div class="text-[11px]">
              单独授予 {{ draft.extraPermissions.length }} 项 · 单独禁止 {{ draft.deniedPermissions.length }} 项 ·
              范围 {{ scopeLabel(draft.dataScope) }}
            </div>
          </div>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">
            变更事由 <span class="text-rose-600">*</span>
          </label>
          <NInput
            v-model:value="grantReason"
            type="textarea"
            :rows="2"
            placeholder="例如：接任企业文化运营角色，需开通活动发布与内容审核（必填，最小 4 字）"
          />
        </div>
        <div class="pt-2 border-t border-slate-100 flex justify-end gap-2.5">
          <NButton size="small" @click="isGrantConfirmOpen = false">取消</NButton>
          <NButton size="small" type="primary" @click="confirmSaveGrant">确认保存并留痕</NButton>
        </div>
      </div>
    </NModal>

    <!-- 弹窗：新建角色 -->
    <NModal v-model:show="isCreateRoleOpen" preset="card" title="新建自定义管理员角色" style="width: 460px; max-width: 95vw;">
      <div class="space-y-3.5 text-xs">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">角色名称 <span class="text-rose-600">*</span></label>
          <NInput v-model:value="newRole.bTitle" size="small" placeholder="例如：园区活动管理员、车间文化宣导员" />
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">职责说明</label>
          <NInput v-model:value="newRole.desc" size="small" type="textarea" :rows="2" placeholder="这个角色负责什么、不该做什么" />
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">默认数据范围</label>
          <NSelect v-model:value="newRole.dataScope" size="small" :options="scopeOptions" />
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">复制现有角色权限（可选）</label>
          <NSelect
            v-model:value="newRole.baseFrom"
            size="small"
            clearable
            placeholder="不复制，从空权限开始"
            :options="iamStore.roleDefs.map(r => ({ label: `${r.bTitle}（${r.permissionCodes.length} 项）`, value: r.key }))"
          />
        </div>
        <div class="pt-2 border-t border-slate-100 flex justify-end gap-2.5">
          <NButton size="small" @click="isCreateRoleOpen = false">取消</NButton>
          <NButton size="small" type="primary" @click="confirmCreateRole">创建并配置权限</NButton>
        </div>
      </div>
    </NModal>

    <!-- 弹窗：职级规则匹配预览 -->
    <NModal v-model:show="isGradeConfirmOpen" preset="card" title="按职级匹配权限 · 预览" style="width: 620px; max-width: 95vw;">
      <div class="space-y-3 text-xs">
        <div class="p-3 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 text-[11px] leading-relaxed">
          将对「{{ GRADE_SCOPE_KEYWORD }}」范围内 <strong>{{ gradePreview.length }}</strong> 人按岗位名称套用角色（基线 + 可叠加）。
          手工额外挂的自定义角色会保留，单独授予/禁止的权限点不受影响。
        </div>
        <div class="max-h-[320px] overflow-y-auto divide-y divide-slate-100">
          <div v-for="(names, roleTitle) in gradePreviewSummary" :key="roleTitle" class="py-2.5">
            <div class="flex items-center gap-2 mb-1">
              <span class="text-[11px] font-bold text-slate-900">{{ roleTitle }}</span>
              <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 tabular-nums">{{ names.length }} 人</span>
            </div>
            <div class="text-[11px] text-slate-600 leading-relaxed">{{ names.join('、') }}</div>
          </div>
        </div>
        <div class="pt-2 border-t border-slate-100 flex justify-end gap-2.5">
          <NButton size="small" @click="isGradeConfirmOpen = false">取消</NButton>
          <NButton size="small" type="primary" @click="confirmApplyGradeRules">确认应用并留痕</NButton>
        </div>
      </div>
    </NModal>

    <!-- 弹窗：状态 Diff -->
    <NModal v-model:show="isDiffModalOpen" preset="card" title="权限变更前后快照" style="width: 680px; max-width: 95vw;">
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
            <span class="text-slate-400 block text-[10px]">事由</span>
            <strong class="text-slate-900">{{ selectedDiffAudit.reason || '常规操作记录' }}</strong>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="border border-rose-200 rounded-xl overflow-hidden">
            <div class="px-3 py-2 bg-rose-50 text-rose-800 font-bold text-[11px] border-b border-rose-200">
              Before（变更前）
            </div>
            <pre class="p-3 bg-white text-[11px] font-mono text-slate-700 overflow-x-auto leading-relaxed">{{
              selectedDiffAudit.beforeSnapshot
                ? JSON.stringify(selectedDiffAudit.beforeSnapshot, null, 2)
                : '// 初始创建，无变更前快照'
            }}</pre>
          </div>
          <div class="border border-emerald-200 rounded-xl overflow-hidden">
            <div class="px-3 py-2 bg-emerald-50 text-emerald-800 font-bold text-[11px] border-b border-emerald-200">
              After（变更后）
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

    <!-- ===== 新增员工弹窗（2026-12-14） ===== -->
    <NModal
      v-model:show="showCreateMember"
      preset="card"
      title="新增员工（钉钉正式员工）"
      style="width: 620px; max-width: 94vw;"
      :bordered="false"
      :mask-closable="!creatingMember"
      :close-on-esc="!creatingMember"
    >
      <div class="space-y-3">
        <div class="p-3 rounded-lg bg-blue-50 border border-blue-100 text-[11px] text-blue-800 leading-relaxed">
          新增后会立即出现在成员列表，用工号 + 初始密码 <strong class="font-mono">123456</strong> 登录。
          新人默认是普通员工（仅前台）；要开后台权限，请在列表里选中他后按正常授权流程操作。
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="text-xs font-semibold text-slate-700 block mb-1.5">工号 <span class="text-rose-500">*</span></label>
            <NInput v-model:value="newMember.empNo" size="small" placeholder="如 1007999" />
          </div>
          <div>
            <label class="text-xs font-semibold text-slate-700 block mb-1.5">姓名 <span class="text-rose-500">*</span></label>
            <NInput v-model:value="newMember.name" size="small" placeholder="真实姓名" />
          </div>
          <div>
            <label class="text-xs font-semibold text-slate-700 block mb-1.5">部门</label>
            <NInput v-model:value="newMember.department" size="small" placeholder="如 综合管理部" />
          </div>
          <div>
            <label class="text-xs font-semibold text-slate-700 block mb-1.5">部门 ID</label>
            <NInput v-model:value="newMember.deptId" size="small" placeholder="可留空，沿用 dept_unassigned" />
          </div>
          <div>
            <label class="text-xs font-semibold text-slate-700 block mb-1.5">岗位</label>
            <NInput v-model:value="newMember.title" size="small" placeholder="如 薪酬专员" />
          </div>
          <div>
            <label class="text-xs font-semibold text-slate-700 block mb-1.5">安全等级</label>
            <NSelect
              v-model:value="newMember.level" size="small"
              :options="[{label:'L2 · 普通员工',value:'L2'},{label:'L3 · 负责人',value:'L3'},{label:'L4 · 管理层',value:'L4'}]"
            />
          </div>
          <div>
            <label class="text-xs font-semibold text-slate-700 block mb-1.5">邮箱</label>
            <NInput v-model:value="newMember.email" size="small" placeholder="选填" />
          </div>
          <div>
            <label class="text-xs font-semibold text-slate-700 block mb-1.5">工作地点</label>
            <NInput v-model:value="newMember.location" size="small" placeholder="选填" />
          </div>
        </div>

        <div>
          <label class="text-xs font-semibold text-slate-700 block mb-1.5">钉钉 userId</label>
          <NInput v-model:value="newMember.dingtalkId" size="small" placeholder="选填，便于日后与钉钉目录对照" />
          <p class="text-[10px] text-slate-400 mt-1">这里只是手动记录，不会自动与钉钉通讯录双向同步。</p>
        </div>

        <div v-if="createMemberError" class="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700 font-medium">
          {{ createMemberError }}
        </div>
      </div>

      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton size="small" :disabled="creatingMember" @click="showCreateMember = false">取消</NButton>
          <NButton size="small" type="primary" :loading="creatingMember" @click="submitCreateMember">
            确认新增
          </NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
