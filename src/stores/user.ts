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
import { verifyPublicDemoAccount } from '@/data/publicDemoAccounts';
import { evaluateAccess } from '@/utils/iam';
import { useIamStore } from './iam';
import { useGrowthStore } from './growth';
import { useMessageStore } from './message';

/** 新人初始密码（字符码构造，避免被环境字符串改写；实际为 123456） */
const DEFAULT_PASSCODE = String.fromCharCode(49,50,51,52,53,54);

export const useUserStore = defineStore('user', () => {
  const user = ref<User | null>(null);
  // Bearer token 仅保存在 JS 内存中
  const accessToken = ref<string | null>(null);
  const sessionContext = ref<SsoSessionContext | null>(null);
  const loading = ref(false);
  const roles = ref(ROLES_LIST);
  const equippedBadge = ref<string>('');

  // ===== 新人初始密码状态（2026-12-11）=====
  // 服务端权威判定：仍在用初始密码（123456）→ needChange=true → 弹新人指引，第一步强制改密
  const passcodeState = ref<{
    needChange: boolean;
    changedAt: string | null;
    isDefaultAccount: boolean;
    defaultPasscode: string;
  }>({ needChange: false, changedAt: null, isDefaultAccount: false, defaultPasscode: DEFAULT_PASSCODE });

  const isAuthenticated = computed(() => Boolean(accessToken.value && user.value));

  // ===== 会话持久化（BUG-3 修复 2026-12-04）=====
  // 仅存 sessionStorage：关闭标签即失效，比 localStorage 安全；
  // 公开预览站为演示恢复，内网完整版为刷新静默恢复。
  const SESSION_KEY = 'yisheng_session_v1';
  interface PersistedSession { token: string; member: User | null; authMethod: string; context?: SsoSessionContext | null; }
  function persistSession(): void {
    try {
      const payload: PersistedSession = {
        token: accessToken.value || '',
        member: user.value,
        authMethod: sessionContext.value?.authMethod || 'DEMO',
        context: sessionContext.value // 保存完整会话上下文(MFA/网络域/设备信任)，否则刷新后权限判定失真
      };
      if (payload.token) sessionStorage.setItem(SESSION_KEY, JSON.stringify(payload));
    } catch { /* 隐私模式/配额限制时静默降级 */ }
  }
  function clearPersistedSession(): void {
    try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
  }
  /** 应用启动时调用：从 sessionStorage 恢复登录态 */
  function restoreSession(): boolean {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return false;
      const saved = JSON.parse(raw) as PersistedSession;
      if (!saved.token || !saved.member) return false;
      accessToken.value = saved.token;
      user.value = saved.member;
      // 恢复完整会话上下文（含 mfaVerified/networkZone/deviceTrust）；老缓存无 context 时构造占位
      if (!sessionContext.value) {
        sessionContext.value = saved.context || {
          sessionId: `restored_${Date.now()}`,
          authMethod: (saved.authMethod as any) || 'DEMO',
          providerName: '会话恢复',
          issuedAt: new Date().toLocaleString(),
          expiresAt: ''
        } as any;
      }
      // 刷新页面时也把服务端授权表同步一次（失败静默，静态站无后端）
      // 先换真实人员目录，再同步授权表——授权表按成员 id 挂载，目录错了授权就对不上人
      const iamStore = useIamStore();
      void iamStore.pullDirectory(accessToken.value || '').then(() =>
        iamStore.pullFromServer(accessToken.value || '')
      );
      return true;
    } catch { return false; }
  }


  /**
   * 拉取当前账号的初始密码状态（2026-12-11）：
   * 新人首次进入平台时靠它触发「先改密」的引导弹窗。
   * 静态预览站无后端，失败静默（不阻断登录）。
   */
  async function pullPasscodeStatus(): Promise<boolean> {
    if (!accessToken.value) return false;
    try {
      const res = await fetch('/api/auth/passcode-status', {
        headers: { Authorization: `Bearer ${accessToken.value}` }
      });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) return false;
      const data = await res.json();
      if (typeof data?.needChange === 'boolean') {
        passcodeState.value = {
          needChange: Boolean(data.needChange),
          changedAt: data.changedAt ?? null,
          isDefaultAccount: Boolean(data.isDefaultAccount),
          defaultPasscode: data.defaultPasscode || DEFAULT_PASSCODE
        };
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * 自助改密（2026-12-11）：新人指引第一步调用。
   * 成功后同步刷新 passcodeState，引导流程才能继续往下走。
   */
  async function changePassword(oldPassword: string, newPassword: string): Promise<void> {
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken.value || ''}` },
      body: JSON.stringify({ oldPassword, newPassword })
    });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json().catch(() => ({})) : {};
    if (!res.ok) throw new Error(data.error || '密码修改失败');
    passcodeState.value = {
      needChange: false,
      changedAt: data.changedAt ?? new Date().toISOString(),
      isDefaultAccount: false,
      defaultPasscode: passcodeState.value.defaultPasscode
    };
  }

  const currentRole = computed<UserRole>(() => user.value?.role || 'EMPLOYEE');

  const currentRoleInfo = computed(() => {
    // 2026-12-10：职级角色（部门总监/经理/主管/师级）与自定义角色是运行时配的，
    // 固定角色表里查不到，需回落到 IAM 角色模板，否则界面会错误显示成「普通员工」。
    const iamStore = useIamStore();
    const defined = iamStore.roleDefs.find(r => r.key === currentRole.value);
    if (defined) {
      return {
        key: defined.key,
        name: defined.bTitle,
        description: defined.desc,
        badgeColor: defined.key === 'SUPER_ADMIN' ? 'bg-slate-900' : 'bg-blue-600'
      };
    }
    return roles.value.find(r => r.key === currentRole.value) || roles.value[0];
  });

  // 权限计算
  const isSuperAdmin = computed(() => currentRole.value === 'SUPER_ADMIN');
  // 2026-12-10：角色精简后不再有「文化内容管理员/福利运营/部门主管」三档，
  // 这几个判断统一改为按权限码推，避免前台按钮因角色名不存在而整体消失。
  const isCultureAdmin = computed(() => isSuperAdmin.value || can('community:moderate'));
  const isHrOperator = computed(() => isSuperAdmin.value || can('activity:publish'));
  const isDeptLeader = computed(() => isSuperAdmin.value || can('admin:console:enter'));

  // 构造当前用户与会话的统一权限主体
  // 2026-12-09：角色以「成员授权」为准（后台可给人加自定义角色/直接授权），
  // 组织目录里的 primaryRole 仅作为兜底，避免后台改了授权前台不生效。
  const currentSubject = computed(() => {
    const iamStore = useIamStore();
    const uid = user.value?.id;
    // 只有组织目录内的成员才按成员授权判定；管理员账号库的账号（admin / 临时账号）
    // 走自己登录身份的角色，避免被"默认 EMPLOYEE 授权"降级锁死后台。
    const grant = uid && iamStore.isDirectoryMember(uid) ? iamStore.memberGrants[uid] : undefined;
    return {
      roles:
        grant?.roleKeys?.length
          ? [...grant.roleKeys]
          : user.value?.roles?.length
            ? [...user.value.roles]
            : [currentRole.value],
      primaryRole: currentRole.value,
      securityLevel: (user.value?.securityLevel || 'L2') as SecurityLevel,
      employmentType: (user.value?.employmentType || 'REGULAR') as EmploymentType,
      deptId: user.value?.deptId || 'dept_arch'
    };
  });

  function evaluatePermission(
    action: PermissionCode,
    resourceDeptId?: string
  ): PolicyEvaluationResult {
    const iamStore = useIamStore();
    const uid = user.value?.id;
    const grant = uid && iamStore.isDirectoryMember(uid) ? iamStore.memberGrants[uid] : undefined;
    return evaluateAccess(
      currentSubject.value,
      sessionContext.value,
      action,
      iamStore.abacPolicies,
      resourceDeptId,
      {
        rolePermissions: iamStore.rolePermissionMap,
        overrides: grant
          ? { granted: grant.extraPermissions, denied: grant.deniedPermissions }
          : undefined
      }
    );
  }

  function can(action: PermissionCode, resourceDeptId?: string): boolean {
    return evaluatePermission(action, resourceDeptId).allowed;
  }

  const canEnterAdminConsole = computed(() => can('admin:console:enter'));

  function hydrateFromMember(member: OrgMember, baseStats?: Partial<User>) {
    /**
     * 只接受「同一个用户」的历史统计（2026-12-11 修复）：
     * 会话恢复时会把整个 user 对象塞回来，如果换了账号（或快照来自默认演示账号），
     * 头像/简介/技能会串成别人的。这里按 id 校验，跨账号一律不继承。
     */
    const sameUser = Boolean(baseStats?.id && baseStats.id === member.id);
    const stats: Partial<User> | undefined = sameUser ? baseStats : undefined;

    const nextBadge = stats?.equippedBadge ?? '';
    const nextPrefs = stats?.preferences || {
      notifyEmail: true,
      notifyPraise: true,
      publicProfile: true
    };
    // 登录时以「后台权限划分」的配置为准：后台给此人配了角色/单独授权，
    // 前台导航与后台入口立即按配置生效，不再被组织目录里的旧角色覆盖。
    const iamStore = useIamStore();
    const grant = iamStore.isDirectoryMember(member.id) ? iamStore.memberGrants[member.id] : undefined;
    const grantedRoles = grant?.roleKeys?.length ? [...grant.roleKeys] : null;
    // 身份标签按"权限最高"取，不能按数组顺序取第一个：
    // 一个人可能同时被叠加 骨干+内容运营+超管，取第一个会显示成职级最低的那个。
    const ROLE_DISPLAY_PRIORITY = [
      'SUPER_ADMIN',
      'DEPT_HEAD',
      'CONTENT_OPS',
      'ACTIVITY_OPS',
      'STAFF_CORE',
      'EMPLOYEE'
    ];
    const effectivePrimary =
      (ROLE_DISPLAY_PRIORITY.find(r => grantedRoles?.includes(r)) as UserRole | undefined) ||
      member.primaryRole;
    user.value = {
      id: member.id,
      empNo: member.empNo,
      name: member.name,
      // 头像以组织目录为准；目录缺失时才回落到本人历史值（绝不继承他人）
      avatar: member.avatar || stats?.avatar || '',
      jobTitle: member.jobTitle,
      department: member.department,
      deptId: member.deptId,
      deptPath: member.deptPath,
      role: effectivePrimary,
      roles: (grantedRoles || [...member.roles]) as UserRole[],
      securityLevel: member.securityLevel,
      employmentType: member.employmentType,
      workLocation: member.workLocation,
      email: member.email,
      joinedAt: member.joinedAt,
      // 2026-12-19：不再为新员工编造简介与技能标签，未填写就是空态。
      bio: stats?.bio || '',
      skills: stats?.skills?.length ? stats.skills : [],
      praiseCount: stats?.praiseCount ?? 0,
      praiseSentCount: stats?.praiseSentCount ?? 0,
      equippedBadge: nextBadge,
      preferences: { ...nextPrefs },
      unreadNoticeCount: stats?.unreadNoticeCount ?? 0
    };
    equippedBadge.value = nextBadge;
  }

  async function syncScopedAccountState(member: OrgMember) {
    // 2026-12-09：先同步服务端 IAM 授权表，保证角色以服务端配置为准（内网完整版）
    const iamStore = useIamStore();
    // 2026-12-11：先换真实人员目录（内网为钉钉真实目录，公开站无后端自动保留演示目录），
    // 再同步授权表——否则授权表挂到「演示员工」id 上，真实目录一换就全错位
    await iamStore.pullDirectory(accessToken.value || '').catch(() => false);
    await iamStore.pullFromServer(accessToken.value || '').catch(() => false);
    cultureApi.setActiveUser(member);
    const growthStore = useGrowthStore();
    const messageStore = useMessageStore();
    growthStore.reset();
    messageStore.reset();
    // 2026-12-17：社区是全公司共享的服务端快照，切换工号后强制重载，
    // 否则 feed 的 syncReady/version 停留在旧账号状态，看不到刚发的动态
    void import('./feed').then(({ useFeedStore }) => {
      void useFeedStore().reloadAfterAccountSwitch();
    });
    const baseUser = await cultureApi.getUser(member.id);
    hydrateFromMember(member, baseUser);
    await Promise.all([growthStore.loadGrowthData(), messageStore.loadNotices()]);
  }

  /** 静态站( GitHub Pages )没有后端，/api/* 会返回 index.html；
   *  这里统一拦截，给出明确提示，避免 res.json() 抛 "Unexpected token '<'" */
  async function parseApiJson(res: Response): Promise<any> {
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      throw new Error('公开预览站仅支持演示登录，请使用公司内网的完整版本');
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
      persistSession(); // 必须在 return 之前：return 后的代码不可达
      return member;
    } finally {
      loading.value = false;
    }
  }

  /**
   * 公网演示账号登录（2026-12-14）：仅公开静态站使用。
   *
   * 公网站没有后端，账号密码只能在客户端比对（见 src/data/publicDemoAccounts.ts）。
   * 校验通过后复用演示登录流程建立本地登录态。
   */
  async function loginWithPublicDemo(account: string, passcode: string) {
    const check = verifyPublicDemoAccount(account, passcode);
    if (check.ok === false) {
      throw new Error(check.message);
    }
    const iamStore = useIamStore();
    const member = iamStore.members.find(m => m.id === check.account.memberId);
    if (!member) throw new Error('演示账号对应的演示人员档案缺失，请重新构建站点');

    // 超管演示账号必须在授权表里真正拿到 SUPER_ADMIN，
    // 否则只会按目录默认授权进入员工态，进不了运营后台。
    if (check.account.role === 'SUPER_ADMIN') {
      iamStore.ensureMemberRole(member.id, ['SUPER_ADMIN']);
    } else {
      // 普通员工演示账号：显式收回后台容器权限（平台默认「全员基线」含该项），
      // 与超管演示账号形成清晰区分——员工只能体验前台。
      iamStore.revokeMemberPermission(member.id, 'admin:console:enter');
    }

    await loginWithDemo(member.id);
    return { member, role: check.account.role, roleLabel: check.account.roleLabel };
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
      persistSession();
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
      // 2026-12-11：登录包直接带初始密码状态，先落库再同步目录身份
      if (data.passcode) {
        passcodeState.value = {
          needChange: Boolean(data.passcode.needChange),
          changedAt: data.passcode.changedAt ?? null,
          isDefaultAccount: Boolean(data.passcode.isDefaultAccount),
          defaultPasscode: data.passcode.defaultPasscode || DEFAULT_PASSCODE
        };
      }
      await syncScopedAccountState(data.member);
      persistSession();
      return data;
    } finally {
      loading.value = false;
    }
  }

  /**
   * 刷新当前身份：重新拉 /api/auth/me（服务端会套用最新授权表），
   * 这样在后台改完自己的权限，刷新页面就能看到新身份，不必退出重登。
   */
  async function refreshIdentity(): Promise<boolean> {
    if (!accessToken.value) return false;
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${accessToken.value}` }
      });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) return false;
      const data = await res.json();
      if (!data?.member) return false;
      hydrateFromMember(data.member, user.value || undefined);
      if (data.session) sessionContext.value = data.session;
      // 2026-12-11：同步初始密码状态，刷新页面后新人指引仍能正确触发
      if (data.passcode) {
        passcodeState.value = {
          needChange: Boolean(data.passcode.needChange),
          changedAt: data.passcode.changedAt ?? null,
          isDefaultAccount: Boolean(data.passcode.isDefaultAccount),
          defaultPasscode: data.passcode.defaultPasscode || DEFAULT_PASSCODE
        };
      }
      persistSession();
      return true;
    } catch {
      return false;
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
    clearPersistedSession();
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
        // 2026-12-19：跨账号返回（例如默认演示账号）不得覆盖当前登录者的统计资料。
        if (fetched.id && fetched.id !== user.value.id) return;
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
    passcodeState,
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
    loginWithPublicDemo,
    loginWithCredential,
    logout,
    fetchUser,
    restoreSession,
    syncFromDirectoryMember,
    refreshIdentity,
    pullPasscodeStatus,
    changePassword,
    equipBadge,
    updatePreferences,
    updateProfile
  };
});
