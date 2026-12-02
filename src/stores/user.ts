/**
 * @license
 * 翼声 (Yisheng) - 统一身份认证 (SSO) 与用户权限会话 Store
 * 会话 Bearer Token 严格仅保存在内存状态中，不写入 localStorage/sessionStorage
 */
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type {
  EmploymentType,
  NetworkZone,
  OrgMember,
  PermissionCode,
  PolicyEvaluationResult,
  SecurityLevel,
  SsoSessionContext,
  User,
  UserRole
} from '@/types';
import { ROLES_LIST } from '@/mock/data';
import { cultureApi } from '@/services/api';
import { evaluateAccess } from '@/utils/iam';
import { useIamStore } from './iam';
import { useGrowthStore } from './growth';
import { useMessageStore } from './message';

export const useUserStore = defineStore('user', () => {
  const user = ref<User | null>(null);
  // Bearer token 仅保存在 JS 内存中
  const accessToken = ref<string | null>(null);
  const sessionContext = ref<SsoSessionContext | null>(null);
  const loading = ref(false);
  const roles = ref(ROLES_LIST);
  const equippedBadge = ref<string>('');

  const isAuthenticated = computed(() => Boolean(accessToken.value && user.value));

  const currentRole = computed<UserRole>(() => user.value?.role || 'EMPLOYEE');

  const currentRoleInfo = computed(() => {
    return roles.value.find(r => r.key === currentRole.value) || roles.value[0];
  });

  // 权限计算
  const isSuperAdmin = computed(() => currentRole.value === 'SUPER_ADMIN');
  const isCultureAdmin = computed(
    () => currentRole.value === 'CULTURE_ADMIN' || isSuperAdmin.value
  );
  const isHrOperator = computed(
    () => currentRole.value === 'HR_OPERATOR' || isSuperAdmin.value
  );
  const isDeptLeader = computed(
    () => currentRole.value === 'DEPT_LEADER' || isSuperAdmin.value
  );

  // 构造当前用户与会话的统一权限主体
  const currentSubject = computed(() => ({
    roles: user.value?.roles?.length ? user.value.roles : [currentRole.value],
    primaryRole: currentRole.value,
    securityLevel: (user.value?.securityLevel || 'L2') as SecurityLevel,
    employmentType: (user.value?.employmentType || 'REGULAR') as EmploymentType,
    deptId: user.value?.deptId || 'dept_arch'
  }));

  function evaluatePermission(
    action: PermissionCode,
    resourceDeptId?: string
  ): PolicyEvaluationResult {
    const iamStore = useIamStore();
    return evaluateAccess(
      currentSubject.value,
      sessionContext.value,
      action,
      iamStore.abacPolicies,
      resourceDeptId
    );
  }

  function can(action: PermissionCode, resourceDeptId?: string): boolean {
    return evaluatePermission(action, resourceDeptId).allowed;
  }

  const canEnterAdminConsole = computed(() => can('admin:console:enter'));

  function hydrateFromMember(member: OrgMember, baseStats?: Partial<User>) {
    const nextBadge = baseStats?.equippedBadge ?? '';
    const nextPrefs = baseStats?.preferences || {
      notifyEmail: true,
      notifyPraise: true,
      publicProfile: true
    };
    user.value = {
      id: member.id,
      empNo: member.empNo,
      name: member.name,
      avatar: baseStats?.avatar || member.avatar,
      jobTitle: member.jobTitle,
      department: member.department,
      deptId: member.deptId,
      deptPath: member.deptPath,
      role: member.primaryRole,
      roles: [...member.roles],
      securityLevel: member.securityLevel,
      employmentType: member.employmentType,
      workLocation: member.workLocation,
      email: member.email,
      joinedAt: member.joinedAt,
      bio: baseStats?.bio || `所属 ${member.deptPath}，践行第一性原理与同侪文化。`,
      skills: baseStats?.skills?.length
        ? baseStats.skills
        : ['企业协同', '敏捷实践', member.jobTitle],
      praiseCount: baseStats?.praiseCount ?? 0,
      praiseSentCount: baseStats?.praiseSentCount ?? 0,
      equippedBadge: nextBadge,
      preferences: { ...nextPrefs },
      unreadNoticeCount: baseStats?.unreadNoticeCount ?? 0
    };
    equippedBadge.value = nextBadge;
  }

  async function syncScopedAccountState(member: OrgMember) {
    cultureApi.setActiveUser(member);
    const growthStore = useGrowthStore();
    const messageStore = useMessageStore();
    growthStore.reset();
    messageStore.reset();
    const baseUser = await cultureApi.getUser(member.id);
    hydrateFromMember(member, baseUser);
    await Promise.all([growthStore.loadGrowthData(), messageStore.loadNotices()]);
  }

  /** 静态站( GitHub Pages )没有后端，/api/* 会返回 index.html；
   *  这里统一拦截，给出明确提示，避免 res.json() 抛 "Unexpected token '<'" */
  async function parseApiJson(res: Response): Promise<any> {
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      throw new Error('公开预览站不支持登录，请使用内网完整版（http://10.6.197.78:3000）');
    }
    return res.json();
  }

  /**
   * 调试模式登录（仅公开预览站用）：直接用前端演示人员构建登录态，
   * 不请求任何后端 API。token 是本地构造的假值，仅用于让页面进入已登录视图。
   */
  async function loginWithDemo(memberId?: string) {
    const iamStore = useIamStore();
    const member = (memberId && iamStore.members.find(m => m.id === memberId))
      || iamStore.members[0];
    if (!member) throw new Error('演示人员数据不可用');
    loading.value = true;
    try {
      cultureApi.setActiveUser(member);
      hydrateFromMember(member);
      // 构造一个本地假 token（base64url 时间戳，非服务端签发，仅前端演示）
      const fakePayload = btoa(unescape(encodeURIComponent(JSON.stringify({
        sub: member.id, role: member.primaryRole, demo: true, iat: Date.now()
      })))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      accessToken.value = `demo.${fakePayload}.preview`;
      const now = Date.now();
      sessionContext.value = {
        sessionId: `demo_${now}`,
        authMethod: 'DEMO',
        providerName: '公开预览站调试模式',
        issuedAt: new Date(now).toLocaleString(),
        expiresAt: new Date(now + 8 * 60 * 60 * 1000).toLocaleString(),
        ipAddress: 'Preview-Mode',
        networkZone: 'PUBLIC',
        deviceTrust: 'BYOD',
        // 调试模式模拟已完成 MFA（部分后台菜单如 system:config 要求 MFA+L3）
        mfaVerified: true
      };
      return member;
    } finally {
      loading.value = false;
    }
  }

  async function loginWithSso(payload: {
    identifier: string;
    authMethod: 'OIDC_SSO' | 'QR_SCAN';
    networkZone: NetworkZone;
    deviceTrust: 'TRUSTED_CORP' | 'BYOD';
    mfaVerified: boolean;
  }) {
    loading.value = true;
    try {
      const res = await fetch('/api/auth/sso-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await parseApiJson(res);
      if (!res.ok) {
        throw new Error(data.error || 'SSO 单点认证失败');
      }
      accessToken.value = data.token;
      sessionContext.value = data.session;
      await syncScopedAccountState(data.member);
      return data;
    } finally {
      loading.value = false;
    }
  }

  async function loginWithCredential(payload: {
    identifier: string;
    passcode: string;
    networkZone: NetworkZone;
    mfaVerified: boolean;
  }) {
    loading.value = true;
    try {
      const res = await fetch('/api/auth/credential-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await parseApiJson(res);
      if (!res.ok) {
        throw new Error(data.error || '企业安全凭证认证失败');
      }
      accessToken.value = data.token;
      sessionContext.value = data.session;
      await syncScopedAccountState(data.member);
      return data;
    } finally {
      loading.value = false;
    }
  }

  async function logout() {
    if (accessToken.value) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken.value}` }
        });
      } catch {
        // Ignore network disconnect on logout
      }
    }
    accessToken.value = null;
    sessionContext.value = null;
    user.value = null;
    equippedBadge.value = '';
    cultureApi.setActiveUser(null);
    useGrowthStore().reset();
    useMessageStore().reset();
  }

  // 初始化或刷新用户信息（保持与当前 SSO 认证主体同步）
  async function fetchUser() {
    loading.value = true;
    try {
      if (isAuthenticated.value && user.value) {
        cultureApi.setActiveUser(user.value);
        const fetched = await cultureApi.getUser(user.value.id);
        user.value = {
          ...user.value,
          bio: fetched.bio,
          skills: fetched.skills,
          praiseCount: fetched.praiseCount,
          praiseSentCount: fetched.praiseSentCount,
          equippedBadge: fetched.equippedBadge ?? '',
          preferences: fetched.preferences,
          unreadNoticeCount: fetched.unreadNoticeCount
        };
        equippedBadge.value = fetched.equippedBadge ?? '';
        return;
      }
      const fetched = await cultureApi.getUser();
      if (!user.value) {
        user.value = fetched;
        equippedBadge.value = fetched.equippedBadge ?? '';
      }
    } finally {
      loading.value = false;
    }
  }

  // 仅当拥有统一组织权限管理权的操作员修改自身目录数据时同步当前会话属性
  function syncFromDirectoryMember(member: OrgMember) {
    if (!can('iam:org:manage') || !user.value || user.value.id !== member.id) {
      return;
    }
    hydrateFromMember(member, user.value);
  }

  async function equipBadge(badgeName: string) {
    const nextBadge = equippedBadge.value === badgeName ? '' : badgeName;
    equippedBadge.value = nextBadge;
    if (user.value) {
      user.value.equippedBadge = nextBadge;
    }
    await cultureApi.updateEquippedBadge(nextBadge);
    return nextBadge;
  }

  async function updatePreferences(prefs: NonNullable<User['preferences']>) {
    const saved = await cultureApi.updateUserPreferences(prefs);
    if (user.value) {
      user.value.preferences = { ...saved };
    }
    return saved;
  }

  async function updateProfile(payload: { bio: string; skills: string[] }) {
    const updated = await cultureApi.updateUserProfile(payload);
    if (user.value) {
      user.value.bio = updated.bio;
      user.value.skills = updated.skills;
    }
  }

  return {
    user,
    accessToken,
    sessionContext,
    isAuthenticated,
    loading,
    roles,
    equippedBadge,
    currentRole,
    currentRoleInfo,
    isSuperAdmin,
    isCultureAdmin,
    isHrOperator,
    isDeptLeader,
    canEnterAdminConsole,
    evaluatePermission,
    can,
    loginWithSso,
    loginWithDemo,
    loginWithCredential,
    logout,
    fetchUser,
    syncFromDirectoryMember,
    equipBadge,
    updatePreferences,
    updateProfile
  };
});
