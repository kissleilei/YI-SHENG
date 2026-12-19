/**
 * @license
 * 翼声 (Yisheng) - 统一组织架构与权限中心 (IAM: Org + RBAC + ABAC)
 *
 * 2026-12-09 重构：后台权限从「固定的 5 个角色 × 只读矩阵」升级为
 *  ① 角色模板（可新建自定义角色、可编辑每个角色的权限点与数据范围）
 *  ② 成员授权（给现有用户逐个分配角色 / 直接加权限 / 显式收回权限 / 设有效期）
 *  ③ 权限点目录（按模块分组，三态：继承 · 直接授予 · 显式拒绝）
 * 参考飞书管理后台「管理员角色」模型 + AWS IAM policy 直接附加语义。
 */
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type {
  AbacPolicyRule,
  AdminRoleDef,
  DataScope,
  MemberGrant,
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
  PERMISSION_MODULE_ORDER,
  RBAC_ROLE_PERMISSIONS
} from '@/data/iamCatalog';
import { evaluateAccess, getSubtreeDeptIds } from '@/utils/iam';
import {
  getDirectoryDepartments,
  getDirectoryMembers,
  pullDirectoryFromServer
} from '@/services/directory';
import {
  EMPLOYEE_ROLE,
  GRADE_ROLES,
  GRADE_SCOPE_KEYWORD,
  SUPER_ADMIN_ROLE,
  baseRoleKeyOf,
  functionRoleKeysOf,
  maxDataScope
} from '@/data/gradeRules';

const ROLE_DEFS_KEY = 'yisheng_iam_role_defs_v2';
const MEMBER_GRANTS_KEY = 'yisheng_iam_member_grants_v2';

/** 角色模板默认值：超管 → 部门负责人 → 业务骨干 → 两个职能角色 → 员工基线 */
function defaultRoleDefs(): AdminRoleDef[] {
  const clone = (r: AdminRoleDef): AdminRoleDef => ({ ...r, permissionCodes: [...r.permissionCodes] });
  const order = ['DEPT_HEAD', 'STAFF_CORE', 'CONTENT_OPS', 'ACTIVITY_OPS'];
  const grades = order
    .map(k => GRADE_ROLES.find(r => r.key === k))
    .filter((r): r is AdminRoleDef => Boolean(r))
    .map(clone);
  return [clone(SUPER_ADMIN_ROLE), ...grades, clone(EMPLOYEE_ROLE)];
}

/** 全部权限码（超级管理员是全权角色，始终拥有这一份清单，含未来新增的权限点） */
export const ALL_PERMISSION_CODES: PermissionCode[] = PERMISSION_DEFINITIONS.map(p => p.code);

/** 角色模板归一化：修正历史缓存/服务端旧数据，确保权限口径唯一 */
function normalizeRoleDefs(defs: AdminRoleDef[]): AdminRoleDef[] {
  return defs.map(def => {
    if (def.key === 'SUPER_ADMIN') {
      // 超管永远保持全量，忽略历史 localStorage 里被逐项收回的结果
      return { ...def, dataScope: 'ALL_ORG', permissionCodes: [...ALL_PERMISSION_CODES] };
    }
    if (def.key === 'EMPLOYEE') {
      // 2026-12-14 迁移：历史版本把 admin:console:enter 放进普通员工基线，
      // 导致未授权员工显示「可进后台」。这里强制剔除，兼容旧浏览器缓存与服务端旧快照。
      return {
        ...def,
        permissionCodes: (def.permissionCodes || []).filter(c => c !== 'admin:console:enter')
      };
    }
    return def;
  });
}

/** 角色 → 默认数据范围（新模型：基线 + 可叠加角色） */
function scopeOfRole(roleKey: string): DataScope {
  const def =
    roleKey === 'EMPLOYEE'
      ? EMPLOYEE_ROLE
      : roleKey === 'SUPER_ADMIN'
        ? SUPER_ADMIN_ROLE
        : GRADE_ROLES.find(r => r.key === roleKey);
  return (def?.dataScope as DataScope) || 'SELF_ONLY';
}

/** 历史数据里的非标准/已废弃角色键做一次规范化（2026-12-10 角色精简后统一落回员工级） */
function normalizeRoleKeys(keys: string[]): string[] {
  const alias: Record<string, string> = {
    ADMIN: 'EMPLOYEE',
    ADMINISTRATOR: 'SUPER_ADMIN',
    // 第一版职级角色 → 第二版「基线 + 可叠加」
    DEPT_DIRECTOR: 'DEPT_HEAD',
    DEPT_MANAGER: 'DEPT_HEAD',
    DEPT_SUPERVISOR: 'DEPT_HEAD',
    STAFF_SPECIALIST: 'STAFF_CORE',
    // 更早的三档角色（已废弃）
    CULTURE_ADMIN: 'CONTENT_OPS',
    HR_OPERATOR: 'ACTIVITY_OPS',
    DEPT_LEADER: 'DEPT_HEAD'
  };
  return [...new Set([...keys.map(k => alias[k] || k), 'EMPLOYEE'])];
}

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    /* 解析失败降级默认 */
  }
  return fallback;
}

export const useIamStore = defineStore('iam', () => {
  const departments = ref<OrgDepartment[]>([...ORG_DEPARTMENTS]);
  const members = ref<OrgMember[]>(ORG_MEMBERS.map(m => ({ ...m, roles: [...m.roles] })));
  const abacPolicies = ref<AbacPolicyRule[]>(INITIAL_ABAC_POLICIES.map(p => ({ ...p })));
  const selectedDeptId = ref<string>('dept_root');

  // ================== ① 角色模板 ==================
  const roleDefs = ref<AdminRoleDef[]>(
    normalizeRoleDefs(
      loadJSON<AdminRoleDef[]>(ROLE_DEFS_KEY, []).length
        ? loadJSON<AdminRoleDef[]>(ROLE_DEFS_KEY, [])
        : defaultRoleDefs()
    )
  );

  function saveRoleDefs(): void {
    try {
      localStorage.setItem(ROLE_DEFS_KEY, JSON.stringify(roleDefs.value));
    } catch {
      /* 配额满忽略 */
    }
  }

  // 把归一化后的超级管理员写回本地，修正老浏览器里被逐项收回的历史数据
  saveRoleDefs();

  /** 角色 → 权限码清单（鉴权引擎读取此 map，改这里立即生效） */
  const rolePermissionMap = computed<Record<string, PermissionCode[]>>(() => {
    const map: Record<string, PermissionCode[]> = {};
    for (const role of roleDefs.value) map[role.key] = [...role.permissionCodes];
    // 双保险：不管本地存了什么，超级管理员一律按全量权限参与鉴权
    map.SUPER_ADMIN = [...ALL_PERMISSION_CODES];
    return map;
  });

  /** 兼容旧调用方的视图（角色 → 权限码） */
  const rbacRolePermissions = rolePermissionMap;

  /** 是否为「全权角色」（权限点不可逐项关闭） */
  function isWildcardRole(roleKey: string): boolean {
    return roleKey === 'SUPER_ADMIN';
  }

  // ================== ② 成员授权 ==================
  /** 组织目录的原始角色快照：成员授权保存时会同步 member.roles，
   *  用它做"是否等于默认"的判断基准，否则例外会被误判成默认。 */
  const directoryBaseline = new Map<string, { roleKeys: string[]; dataScope: DataScope }>();

  function buildDefaultGrant(member: OrgMember): MemberGrant {
    // 所有员工都保留 EMPLOYEE 兜底角色（前台访问权），再叠加目录里的其他角色
    const roleKeys = [...new Set([...(member.roles?.length ? member.roles : [member.primaryRole]), 'EMPLOYEE'])];
    return {
      memberId: member.id,
      roleKeys,
      extraPermissions: [],
      deniedPermissions: [],
      dataScope: scopeOfRole(member.primaryRole),
      expiresAt: '',
      updatedAt: ''
    };
  }

  const memberGrants = ref<Record<string, MemberGrant>>(
    (() => {
      const saved = loadJSON<Record<string, MemberGrant>>(MEMBER_GRANTS_KEY, {});
      const map: Record<string, MemberGrant> = {};
      for (const m of members.value) {
        const base = buildDefaultGrant(m);
        const prev = saved[m.id];
        map[m.id] = prev
          ? {
              ...base,
              ...prev,
              roleKeys: normalizeRoleKeys(prev.roleKeys?.length ? prev.roleKeys : base.roleKeys),
              extraPermissions: [...(prev.extraPermissions || [])],
              deniedPermissions: [...(prev.deniedPermissions || [])]
            }
          : base;
      }
      return map;
    })()
  );

  function saveMemberGrants(): void {
    try {
      localStorage.setItem(MEMBER_GRANTS_KEY, JSON.stringify(memberGrants.value));
    } catch {
      /* 配额满忽略 */
    }
  }

  // 清掉历史版本遗留的目录外授权记录（旧逻辑会给管理员账号写一条 EMPLOYEE 授权）
  saveMemberGrants();

  // 目录基准快照（必须在任何成员授权变更之前建立）
  for (const m of members.value) {
    const base = buildDefaultGrant(m);
    directoryBaseline.set(m.id, { roleKeys: [...base.roleKeys], dataScope: base.dataScope });
  }

  /**
   * 角色卡片统计用：每个角色被分配给了多少成员。
   * EMPLOYEE 是人人兜底的角色，只统计「仅有员工角色」的人，
   * 否则会显示成全部人数（58 人在用），误导判断。
   */
  const roleUsage = computed<Record<string, number>>(() => {
    const counts: Record<string, number> = {};
    for (const role of roleDefs.value) counts[role.key] = 0;
    for (const grant of Object.values(memberGrants.value)) {
      const others = grant.roleKeys.filter(k => k !== 'EMPLOYEE');
      if (others.length === 0 && grant.roleKeys.includes('EMPLOYEE')) {
        counts.EMPLOYEE = (counts.EMPLOYEE || 0) + 1;
      }
      for (const key of others) counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  });

  function grantOf(memberId: string): MemberGrant {
    const existing = memberGrants.value[memberId];
    if (existing) return existing;
    const member = members.value.find(m => m.id === memberId);
    if (member) {
      const g = buildDefaultGrant(member);
      memberGrants.value[memberId] = g;
      saveMemberGrants();
      return g;
    }
    // 目录外账号（管理员账号库 / 未同步进组织目录的人）不生成授权记录，
    // 否则会凭空造出一个 EMPLOYEE 默认角色，把超管锁死在后台之外。
    // 这类账号的权限由其登录身份（token 角色）决定。
    return {
      memberId,
      roleKeys: [],
      extraPermissions: [],
      deniedPermissions: [],
      dataScope: 'SELF_ONLY',
      expiresAt: '',
      updatedAt: ''
    };
  }

  /** 该 id 是否为组织目录内成员（只有目录成员才走成员级授权） */
  function isDirectoryMember(memberId: string): boolean {
    return members.value.some(m => m.id === memberId);
  }

  /** 权限来源三分：角色继承 / 直接授予 / 显式拒绝 */
  interface PermissionEntry {
    code: PermissionCode;
    effective: boolean;
    source: 'ROLE' | 'DIRECT' | 'DENIED';
    roles: string[];
  }

  function permissionEntriesOf(memberId: string): PermissionEntry[] {
    const grant = grantOf(memberId);
    const denied = new Set<string>(grant.deniedPermissions || []);
    const direct = new Set<string>(grant.extraPermissions || []);
    const fromRoles = new Map<string, string[]>();

    for (const roleKey of grant.roleKeys || []) {
      const role = roleDefs.value.find(r => r.key === roleKey);
      for (const code of role?.permissionCodes || []) {
        const arr = fromRoles.get(code) || [];
        arr.push(role?.bTitle || roleKey);
        fromRoles.set(code, arr);
      }
    }

    const entries: PermissionEntry[] = [];
    for (const perm of PERMISSION_DEFINITIONS) {
      const code = perm.code;
      if (denied.has(code)) {
        entries.push({ code, effective: false, source: 'DENIED', roles: fromRoles.get(code) || [] });
        continue;
      }
      if (direct.has(code)) {
        entries.push({ code, effective: true, source: 'DIRECT', roles: fromRoles.get(code) || [] });
        continue;
      }
      const roles = fromRoles.get(code);
      if (roles?.length) {
        entries.push({ code, effective: true, source: 'ROLE', roles });
      }
    }
    return entries;
  }

  function effectivePermissionsOf(memberId: string): PermissionCode[] {
    return permissionEntriesOf(memberId)
      .filter(e => e.effective)
      .map(e => e.code);
  }

  /** 保存成员授权（只提交变更后的完整快照，调用方负责审计） */
  function saveMemberGrant(
    memberId: string,
    patch: Partial<Omit<MemberGrant, 'memberId'>>
  ): void {
    const current = grantOf(memberId);
    const next: MemberGrant = {
      ...current,
      ...patch,
      memberId,
      roleKeys: [...(patch.roleKeys ?? current.roleKeys)],
      extraPermissions: [...(patch.extraPermissions ?? current.extraPermissions)],
      deniedPermissions: [...(patch.deniedPermissions ?? current.deniedPermissions)],
      updatedAt: new Date().toISOString()
    };
    memberGrants.value[memberId] = next;
    saveMemberGrants();

    // 主角色同步到组织目录（保证前台导航/徽章与授权一致）
    const member = members.value.find(m => m.id === memberId);
    if (member && next.roleKeys.length) {
      const DISPLAY_PRIORITY = ['SUPER_ADMIN', 'DEPT_HEAD', 'CONTENT_OPS', 'ACTIVITY_OPS', 'STAFF_CORE'];
      const primary =
        (DISPLAY_PRIORITY.find(k => next.roleKeys.includes(k)) as UserRole) ||
        (next.roleKeys.find(k => k !== 'EMPLOYEE') as UserRole) ||
        member.primaryRole;
      member.primaryRole = primary;
      member.roles = [...new Set([...next.roleKeys, 'EMPLOYEE'])] as UserRole[];
    }
  }

  /** 谁拥有某个权限码（飞书式反向查询） */
  function membersWithPermission(code: PermissionCode): Array<{
    member: OrgMember;
    source: string;
  }> {
    const result: Array<{ member: OrgMember; source: string }> = [];
    for (const member of members.value) {
      const entry = permissionEntriesOf(member.id).find(e => e.code === code && e.effective);
      if (entry) {
        result.push({
          member,
          source:
            entry.source === 'DIRECT'
              ? '直接授予'
              : `角色继承：${entry.roles.join(' / ')}`
        });
      }
    }
    return result;
  }

  // ================== ⑤ 按职级批量匹配权限 ==================
  /**
   * 按「岗位名称 → 职级角色」规则批量给指定范围内的人分配权限。
   * 只覆盖职级角色，保留手工加的额外角色；extra/denied 不动。
   */
  function applyGradeRules(): { changed: number; summary: Record<string, number> } {
    // 确保规则角色在模板里存在（离线/首次场景）
    for (const rule of GRADE_ROLES) {
      if (!roleDefs.value.some(r => r.key === rule.key)) {
        roleDefs.value.push({ ...rule, permissionCodes: [...rule.permissionCodes] });
      }
    }

    const summary: Record<string, number> = {};
    let changed = 0;
    const now = new Date().toISOString();
    const ruleRoleKeys = new Set(['EMPLOYEE', 'SUPER_ADMIN', ...GRADE_ROLES.map(r => r.key)]);

    for (const m of members.value) {
      if (!(m.deptPath || '').includes(GRADE_SCOPE_KEYWORD)) continue;

      const baseKey = baseRoleKeyOf(m.jobTitle);
      const funcKeys = functionRoleKeysOf(m.jobTitle);
      const current = grantOf(m.id);
      // 保留人工额外挂的自定义角色（不属于规则内置的角色）
      const keptManual = current.roleKeys.filter(k => !ruleRoleKeys.has(k));
      const nextRoleKeys = [...new Set(['EMPLOYEE', baseKey, ...funcKeys, ...keptManual])];

      memberGrants.value[m.id] = {
        ...current,
        roleKeys: nextRoleKeys,
        dataScope: maxDataScope(nextRoleKeys),
        updatedAt: now,
        reason: `按角色规则匹配（${nextRoleKeys.filter(k => k !== 'EMPLOYEE').join(' + ') || '员工基线'}）`
      };
      changed++;
      const label =
        baseKey === 'EMPLOYEE'
          ? funcKeys.length
            ? `员工 + ${funcKeys.length} 项职能`
            : '员工基线'
          : `${baseKey === 'DEPT_HEAD' ? '部门负责人' : '业务骨干'}${funcKeys.length ? ' + 职能' : ''}`;
      summary[label] = (summary[label] || 0) + 1;
    }

    saveRoleDefs();
    saveMemberGrants();
    return { changed, summary };
  }

  /** 只预览不写入：看看按规则会命中谁（含职能叠加与基线） */
  function previewGradeRules(): Array<{ member: OrgMember; roleTitle: string }> {
    const result: Array<{ member: OrgMember; roleTitle: string }> = [];
    for (const m of members.value) {
      if (!(m.deptPath || '').includes(GRADE_SCOPE_KEYWORD)) continue;
      const baseKey = baseRoleKeyOf(m.jobTitle);
      const funcKeys = functionRoleKeysOf(m.jobTitle);
      const titles: string[] = [];
      if (baseKey !== 'EMPLOYEE') {
        titles.push(
          (GRADE_ROLES.find(r => r.key === baseKey) || { bTitle: baseKey }).bTitle
        );
      }
      for (const k of funcKeys) {
        const def = GRADE_ROLES.find(r => r.key === k);
        if (def) titles.push(def.bTitle);
      }
      if (titles.length === 0) titles.push('普通员工（基线）');
      result.push({ member: m, roleTitle: titles.join(' + ') });
    }
    return result;
  }

  // ================== ④ 服务端授权表同步（内网完整版） ==================
  // 权限配置的真正权威源在服务端：登录时用授权表签发角色，被授权人才能真正写后台。
  // 公开预览站没有后端，fetch 会拿到 HTML，下面统一做 content-type 判断后静默降级到本地。

  function normalizeGrant(g: Partial<MemberGrant> & { memberId: string }): MemberGrant {
    return {
      memberId: g.memberId,
      roleKeys: normalizeRoleKeys(g.roleKeys || ['EMPLOYEE']),
      extraPermissions: [...((g.extraPermissions || []) as PermissionCode[])],
      deniedPermissions: [...((g.deniedPermissions || []) as PermissionCode[])],
      dataScope: (g.dataScope || 'SELF_ONLY') as DataScope,
      expiresAt: g.expiresAt || '',
      updatedAt: g.updatedAt || '',
      reason: g.reason
    };
  }

  async function readJson(res: Response): Promise<any | null> {
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return null;
    try {
      return await res.json();
    } catch {
      return null;
    }
  }

  /** 拉取授权表：普通员工拿到自己的授权，后台管理员拿全量 */
  /**
   * 拉取服务端真实人员目录（2026-12-11）。
   *
   * 打包产物内置的是脱敏演示目录（公开站用），内网必须换成服务端真实钉钉目录，
   * 否则组织架构、感谢卡收件人、文化榜样榜单全是「演示员工」这类假数据。
   * 公开静态站没有后端 → 拉取失败，静默保留打包目录，行为不变。
   */
  async function pullDirectory(token: string): Promise<boolean> {
    const ok = await pullDirectoryFromServer(token);
    if (!ok) return false;

    members.value = getDirectoryMembers().map(m => ({ ...m, roles: [...m.roles] }));
    const nextDepartments = getDirectoryDepartments();
    if (nextDepartments.length) {
      departments.value = nextDepartments.map(d => ({ ...d }));
      selectedDeptId.value = nextDepartments[0].id;
    }

    // 成员 id 整体换了一套（演示目录 → 真实目录），成员授权表必须按新 id 重建，
    // 否则后台授权、角色统计会全部对不上人。
    const saved = loadJSON<Record<string, MemberGrant>>(MEMBER_GRANTS_KEY, {});
    const rebuilt: Record<string, MemberGrant> = {};
    for (const m of members.value) {
      const base = buildDefaultGrant(m);
      const prev = saved[m.id];
      rebuilt[m.id] = prev
        ? {
            ...base,
            ...prev,
            roleKeys: normalizeRoleKeys(prev.roleKeys?.length ? prev.roleKeys : base.roleKeys),
            extraPermissions: [...(prev.extraPermissions || [])],
            deniedPermissions: [...(prev.deniedPermissions || [])]
          }
        : base;
    }
    memberGrants.value = rebuilt;

    // 2026-12-19 修复：成员 id 换套后，必须同步重建「目录基准快照」。
    // 否则 directoryBaseline 仍是打包演示目录的 id，pushToServer 里Real成员
    // 的授权会因 `!baseline` 被 continue 跳过 —— 后台给真实员工（如罗德
    // usr_51035072）授予 SUPER_ADMIN 后提示"已同步"，但服务端授权表根本没写进去，
    // 重新登录仍是普通员工。这里按新目录重建基准，保证例外授权能被正确识别并推送。
    directoryBaseline.clear();
    for (const m of members.value) {
      const base = buildDefaultGrant(m);
      directoryBaseline.set(m.id, { roleKeys: [...base.roleKeys], dataScope: base.dataScope });
    }

    saveMemberGrants();
    return true;
  }

  // 2026-12-16 全局巡检修复：普通员工访问 /api/iam/permissions 恒 403（无管理权限），
  // 此前每次登录/刷新都会重复请求，console 出现大量 403 噪声。
  // 会话级记住 403，本会话不再重复拉取；路由守卫进后台时用 force=true 强制拉取。
  const IAM_PERMS_FORBIDDEN_KEY = 'yisheng_iam_perms_forbidden_v1';
  function isPermsForbidden(): boolean {
    try { return sessionStorage.getItem(IAM_PERMS_FORBIDDEN_KEY) === '1'; } catch { return false; }
  }
  function markPermsForbidden(): void {
    try { sessionStorage.setItem(IAM_PERMS_FORBIDDEN_KEY, '1'); } catch { /* 忽略 */ }
  }

  async function pullFromServer(token: string, force = false): Promise<boolean> {
    if (!token) return false;
    if (!force && isPermsForbidden()) return false;
    let changed = false;
    try {
      const mine = await readJson(
        await fetch('/api/iam/me', { headers: { Authorization: `Bearer ${token}` } })
      );
      if (mine) {
        if (Array.isArray(mine.roleDefs) && mine.roleDefs.length) {
          roleDefs.value = normalizeRoleDefs(mine.roleDefs as AdminRoleDef[]);
          changed = true;
        }
        if (mine.grant?.memberId && isDirectoryMember(mine.grant.memberId)) {
          memberGrants.value[mine.grant.memberId] = normalizeGrant(mine.grant);
          changed = true;
        }
      }

      const permsRes = await fetch('/api/iam/permissions', { headers: { Authorization: `Bearer ${token}` } });
      if (permsRes.status === 403) {
        // 普通员工无管理权限：会话内记住，不再重复请求
        markPermsForbidden();
        return false;
      }
      const all = await readJson(permsRes);
      if (all && Array.isArray(all.roleDefs) && all.roleDefs.length) {
        roleDefs.value = normalizeRoleDefs(all.roleDefs as AdminRoleDef[]);
        // 全量以服务端为准重建：服务端删掉的授权，本地也要同步消失
        const rebuilt: Record<string, MemberGrant> = {};
        for (const m of members.value) rebuilt[m.id] = buildDefaultGrant(m);
        for (const [id, g] of Object.entries(all.memberGrants || {})) {
          if (rebuilt[id] && g) rebuilt[id] = normalizeGrant({ ...(g as any), memberId: id });
        }
        memberGrants.value = rebuilt;
        changed = true;
      }
    } catch {
      return false;
    }
    if (changed) {
      saveRoleDefs();
      saveMemberGrants();
    }
    return changed;
  }

  /**
   * 推送授权表到服务端（失败返回 false，调用方提示"仅本地保存"）。
   * 只提交「与组织目录默认不同」的授权（例外表）：
   *  - 避免把 32 人的目录角色全部固化成快照，日后目录调整会失真；
   *  - 服务端是整体替换，不带等于删除，授权恢复默认时旧例外自然被清掉。
   */
  async function pushToServer(token: string): Promise<boolean> {
    if (!token) return false;
    const sameList = (a: string[], b: string[]) =>
      a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');
    const explicit: Record<string, MemberGrant> = {};
    for (const [id, g] of Object.entries(memberGrants.value)) {
      const baseline = directoryBaseline.get(id);
      if (!baseline) continue;
      const isDefault =
        sameList(g.roleKeys, baseline.roleKeys) &&
        g.extraPermissions.length === 0 &&
        g.deniedPermissions.length === 0 &&
        g.dataScope === baseline.dataScope &&
        !g.expiresAt;
      if (!isDefault) explicit[id] = g;
    }
    try {
      const res = await fetch('/api/iam/permissions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          roleDefs: roleDefs.value,
          memberGrants: explicit
        })
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  // ================== ③ 角色模板维护 ==================
  function toggleRolePermission(roleKey: string, code: PermissionCode, enabled: boolean): void {
    // 超级管理员是全权角色，不接受逐项开关（避免把唯一超管改废、把自己锁在后台外）
    if (isWildcardRole(roleKey)) return;
    const role = roleDefs.value.find(r => r.key === roleKey);
    if (!role) return;
    const list = role.permissionCodes;
    const idx = list.indexOf(code);
    if (enabled && idx < 0) list.push(code);
    if (!enabled && idx >= 0) list.splice(idx, 1);
    role.permissionCodes = [...list];
    saveRoleDefs();
  }

  function createCustomRole(payload: {
    bTitle: string;
    desc: string;
    dataScope: DataScope;
    permissionCodes: PermissionCode[];
  }): AdminRoleDef {
    const key = `CUSTOM_${Date.now().toString(36).toUpperCase()}`;
    const role: AdminRoleDef = {
      key,
      name: payload.bTitle,
      bTitle: payload.bTitle,
      desc: payload.desc,
      builtin: false,
      dataScope: payload.dataScope,
      permissionCodes: [...payload.permissionCodes]
    };
    roleDefs.value.push(role);
    saveRoleDefs();
    return role;
  }

  function updateRoleMeta(
    roleKey: string,
    patch: Partial<Pick<AdminRoleDef, 'bTitle' | 'desc' | 'dataScope'>>
  ): void {
    const role = roleDefs.value.find(r => r.key === roleKey);
    if (!role) return;
    Object.assign(role, patch);
    saveRoleDefs();
  }

  function deleteRole(roleKey: string): boolean {
    const role = roleDefs.value.find(r => r.key === roleKey);
    if (!role || role.builtin) return false;
    // 自动从所有成员的授权里摘掉该角色，避免悬空授权
    for (const grant of Object.values(memberGrants.value)) {
      if (grant.roleKeys.includes(roleKey)) {
        grant.roleKeys = grant.roleKeys.filter(k => k !== roleKey);
      }
    }
    roleDefs.value = roleDefs.value.filter(r => r.key !== roleKey);
    saveRoleDefs();
    saveMemberGrants();
    return true;
  }

  // ================== 组织树 / 兼容旧 API ==================
  const selectedDepartment = computed(
    () => departments.value.find(d => d.id === selectedDeptId.value) || departments.value[0]
  );

  const filteredMembers = computed(() => {
    const allowedDepts = getSubtreeDeptIds(selectedDeptId.value, departments.value);
    return members.value.filter(m => allowedDepts.includes(m.deptId));
  });

  function selectDepartment(deptId: string) {
    selectedDeptId.value = deptId;
  }

  /**
   * 确保成员在授权表里带上指定角色（2026-12-14）。
   * 公开预览站的超管演示账号用它把 SUPER_ADMIN 真正写进授权表，
   * 否则按目录默认授权只会落到员工态、进不了运营后台。
   * 已存在的角色不会重复添加；不影响内网真实授权（内网走服务端授权表）。
   */
  function ensureMemberRole(memberId: string, roleKeys: string[]) {
    const target = members.value.find(m => m.id === memberId);
    if (!target || !roleKeys.length) return;
    const current = memberGrants.value[memberId] || buildDefaultGrant(target);
    const merged = [...new Set([...(current.roleKeys || []), ...roleKeys])];
    memberGrants.value[memberId] = {
      ...current,
      memberId,
      roleKeys: merged,
      dataScope: roleKeys.includes('SUPER_ADMIN') ? 'ALL_ORG' : current.dataScope,
      updatedAt: new Date().toISOString()
    };
    saveMemberGrants();
  }

  /**
   * 收回成员的某项权限码（2026-12-14）。
   * 用于临时收回某项权限（如已授权角色的后台入口）。
   * 2026-12-14 起普通员工基线已不含 admin:console:enter，
   * 未授权员工天然只有「发内容 + 用前台」，无需再显式拒绝后台权限。
   */
  function revokeMemberPermission(memberId: string, permissionCode: PermissionCode) {
    const current = memberGrants.value[memberId];
    if (!current) return;
    memberGrants.value[memberId] = {
      ...current,
      deniedPermissions: [...new Set([...(current.deniedPermissions || []), permissionCode])],
      updatedAt: new Date().toISOString()
    };
    saveMemberGrants();
  }

  /** 兼容旧入口：直接改主角色 + 密级（内部转成成员授权） */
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
    saveMemberGrant(memberId, {
      roleKeys: [...target.roles],
      dataScope: scopeOfRole(primaryRole)
    });
  }

  function toggleAbacPolicy(policyId: string) {
    const target = abacPolicies.value.find(p => p.id === policyId);
    if (target) target.enabled = !target.enabled;
  }

  /** 用某成员的真实授权做一次策略仿真 */
  function simulateAccess(params: {
    memberId: string;
    action: PermissionCode;
    mfaVerified: boolean;
    networkZone: NetworkZone;
    deviceTrust: SsoSessionContext['deviceTrust'];
    resourceDeptId?: string;
  }): PolicyEvaluationResult {
    const member = members.value.find(m => m.id === params.memberId) || members.value[0];
    const grant = grantOf(member.id);
    return evaluateAccess(
      {
        roles: grant.roleKeys,
        primaryRole: member.primaryRole,
        securityLevel: member.securityLevel,
        employmentType: member.employmentType,
        deptId: member.deptId
      },
      {
        mfaVerified: params.mfaVerified,
        networkZone: params.networkZone,
        deviceTrust: params.deviceTrust
      },
      params.action,
      abacPolicies.value,
      params.resourceDeptId,
      {
        rolePermissions: rolePermissionMap.value,
        overrides: {
          granted: grant.extraPermissions,
          denied: grant.deniedPermissions
        }
      }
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
    permissionModuleOrder: PERMISSION_MODULE_ORDER,
    roleDefs,
    roleUsage,
    rolePermissionMap,
    rbacRolePermissions,
    allPermissionCodes: ALL_PERMISSION_CODES,
    isWildcardRole,
    memberGrants,
    grantOf,
    isDirectoryMember,
    permissionEntriesOf,
    effectivePermissionsOf,
    saveMemberGrant,
    membersWithPermission,
    pullDirectory,
    pullFromServer,
    pushToServer,
    applyGradeRules,
    previewGradeRules,
    toggleRolePermission,
    createCustomRole,
    updateRoleMeta,
    deleteRole,
    selectDepartment,
    updateMemberRoleAndLevel,
    ensureMemberRole,
    revokeMemberPermission,
    toggleAbacPolicy,
    simulateAccess
  };
});
