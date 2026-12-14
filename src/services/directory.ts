/**
 * 运行时人员目录（2026-12-11）
 *
 * 背景：前端打包产物里内置的是「脱敏演示目录」（directory.demo.json，公开站用），
 * 内网跑同一份产物时，组织架构、致谢收件人、文化榜样榜单全部显示成
 * 「演示员工01 / 采购部」这类假数据。
 *
 * 方案：
 *  - 内网（有后端）：登录后拉 GET /api/directory，用服务端真实钉钉目录替换演示目录。
 *  - 公开静态站（GitHub Pages，无后端）：拉取失败，静默保留打包内置的演示目录。
 *  - 组件统一从这里取人，不再直接 import ORG_MEMBERS，避免又绕回假数据。
 */
import { ORG_MEMBERS, ORG_DEPARTMENTS, normalizeRole } from '@/data/iamCatalog';
import type { OrgMember, OrgDepartment, UserRole } from '@/types';

export type DirectorySource = 'bundled' | 'server';

interface DirectoryMemberRow {
  id?: unknown;
  empNo?: unknown;
  name?: unknown;
  email?: unknown;
  avatar?: unknown;
  jobTitle?: unknown;
  deptId?: unknown;
  deptPath?: unknown;
  department?: unknown;
  roles?: unknown;
  primaryRole?: unknown;
  securityLevel?: unknown;
  employmentType?: unknown;
  workLocation?: unknown;
  joinedAt?: unknown;
  _source?: unknown;
  _demo?: unknown;
}

interface DirectoryDeptRow {
  id?: unknown;
  name?: unknown;
  code?: unknown;
  parentId?: unknown;
  leaderName?: unknown;
  costCenter?: unknown;
  headcount?: unknown;
}

let members: OrgMember[] = ORG_MEMBERS.map(m => ({ ...m, roles: [...m.roles] }));
let departments: OrgDepartment[] = ORG_DEPARTMENTS.map(d => ({ ...d }));
let source: DirectorySource = 'bundled';

/** 当前生效的人员目录（内网=真实钉钉目录；公开站=打包演示目录） */
export function getDirectoryMembers(): OrgMember[] {
  return members;
}

/** 当前生效的部门树 */
export function getDirectoryDepartments(): OrgDepartment[] {
  return departments;
}

/** 目录来源：server = 服务端真实目录；bundled = 打包内置演示目录 */
export function getDirectorySource(): DirectorySource {
  return source;
}

/** 是否已切换到服务端真实目录 */
export function isServerDirectory(): boolean {
  return source === 'server';
}

/** 用服务端返回的真实目录替换本地目录 */
export function applyServerDirectory(
  rawMembers: DirectoryMemberRow[],
  rawDepartments: DirectoryDeptRow[]
): boolean {
  if (!Array.isArray(rawMembers) || !rawMembers.length) return false;

  const nextMembers: OrgMember[] = rawMembers
    .filter(r => r && r.name)
    .map(r => ({
      id: String(r.id ?? ''),
      empNo: String(r.empNo ?? ''),
      name: String(r.name ?? ''),
      email: String(r.email ?? ''),
      avatar: String(r.avatar ?? ''),
      jobTitle: String(r.jobTitle ?? ''),
      deptId: String(r.deptId ?? ''),
      deptPath: String(r.deptPath ?? ''),
      department: String(r.department ?? ''),
      roles: (Array.isArray(r.roles) ? (r.roles as string[]) : ['EMPLOYEE']).map(x => normalizeRole(x)),
      primaryRole: normalizeRole(r.primaryRole ?? (Array.isArray(r.roles) ? r.roles[0] : 'EMPLOYEE')),
      securityLevel: (r.securityLevel as OrgMember['securityLevel']) ?? 'L2',
      employmentType: (r.employmentType as OrgMember['employmentType']) ?? 'REGULAR',
      workLocation: String(r.workLocation ?? ''),
      joinedAt: String(r.joinedAt ?? ''),
      status: 'ACTIVE' as const,
      mfaEnforced: false,
      _source: r._source ? String(r._source) : undefined,
      _demo: r._demo === true || String(r._source || '').startsWith('demo')
    }));

  if (!nextMembers.length) return false;

  const nextDepartments: OrgDepartment[] = Array.isArray(rawDepartments)
    ? rawDepartments
        .filter(d => d && d.id && d.name)
        .map(d => ({
          id: String(d.id),
          name: String(d.name),
          code: String(d.code ?? `ORG-${d.id}`),
          parentId: d.parentId ? String(d.parentId) : null,
          leaderName: String(d.leaderName ?? ''),
          costCenter: String(d.costCenter ?? ''),
          headcount: Number(d.headcount ?? 0)
        }))
    : [];

  members = nextMembers;
  if (nextDepartments.length) departments = nextDepartments;
  source = 'server';
  return true;
}

/**
 * 从服务端拉取真实人员目录。
 * 公开静态站没有后端（fetch 拿到 index.html），这里一律静默失败并保留打包数据。
 */
export async function pullDirectoryFromServer(token: string): Promise<boolean> {
  if (!token) return false;
  try {
    const res = await fetch('/api/directory', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return false;
    const body = await res.json();
    return applyServerDirectory(body?.members || [], body?.departments || []);
  } catch {
    return false;
  }
}

/** 按 id 或姓名在当前目录里找人 */
export function findDirectoryMember(idOrName: string): OrgMember | undefined {
  const key = String(idOrName ?? '').trim();
  if (!key) return undefined;
  return members.find(m => m.id === key) || members.find(m => m.name === key);
}

/** 角色归一化（对外暴露，便于服务端目录的角色字段沿用同一套规则） */
export const normalizeDirectoryRole = (raw: unknown): UserRole => normalizeRole(raw);
