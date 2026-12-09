/**
 * 运营后台服务端权威核心（2026-12-04 第一批四件套）
 * - 统一 requireRole 中间件：以服务端账号库/目录为准，不信 token.role 声明
 * - 四模块数据落库（审核处置/内容治理/触达下发/审计日志）
 * - 审计先落库后返回
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
/** 会话载荷（与 server.ts 结构一致，独立定义避免循环依赖） */
export interface TokenPayloadLike {
  sub: string; jti: string; iat: number; exp: number;
  [key: string]: unknown;
}

const DATA_DIR = path.resolve(process.cwd(), 'src/data');
const OPS_FILE = path.join(DATA_DIR, 'opsStore.json');
const AUDIT_FILE = path.join(DATA_DIR, 'auditLog.json');

export interface OpsStore {
  moderationTasks: unknown[];
  postMeta: Record<string, unknown>;
  topics: unknown[];
  reachHistory: unknown[];
  [key: string]: unknown;
}

function readJson<T>(file: string, fallback: T): T {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    return JSON.parse(raw) as T;
  } catch { return fallback; }
}
function writeJson(file: string, data: unknown): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

export function loadOpsStore(): OpsStore {
  return readJson<OpsStore>(OPS_FILE, {
    moderationTasks: [], postMeta: {}, topics: [], reachHistory: []
  });
}
export function saveOpsStore(store: OpsStore): void { writeJson(OPS_FILE, store); }

export interface AuditEntry {
  id: string;
  action: string;
  operator: string;
  targetId?: string;
  targetLabel?: string;
  reason?: string;
  before?: unknown;
  after?: unknown;
  at: string;
}
export function loadAuditLog(): AuditEntry[] {
  return readJson<AuditEntry[]>(AUDIT_FILE, []);
}
/** 审计先落库后返回：写文件成功才 resolve */
export function appendAudit(entry: Omit<AuditEntry, 'id' | 'at'>): AuditEntry {
  const full: AuditEntry = {
    ...entry,
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString()
  };
  const log = loadAuditLog();
  log.unshift(full);
  writeJson(AUDIT_FILE, log); // 同步写盘，落库失败直接抛错
  return full;
}

/** 服务端真实角色解析（不信 token.role 声明） */
export type RoleResolver = (subjectId: string) => { roles: string[]; name: string } | null;

/** 统一 RBAC 中间件工厂 */
export function requireRole(
  resolveRole: RoleResolver,
  allowed: string[] | (() => string[]),
  verifyToken: (token: string) => TokenPayloadLike | null
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = verifyToken(token);
    if (!claims) { res.status(401).json({ error: '会话未认证或已过期' }); return; }

    // 以服务端解析的角色为准，忽略 claims.role（防伪造）
    const identity = resolveRole(claims.sub);
    if (!identity) { res.status(403).json({ error: '身份未在服务端授权目录中' }); return; }
    // 白名单支持函数：IAM 授权表里的自定义角色会在运行时动态加入
    const allowList = typeof allowed === 'function' ? allowed() : allowed;
    const ok = identity.roles.some(r => allowList.includes(r)) || identity.roles.includes('SUPER_ADMIN');
    if (!ok) { res.status(403).json({ error: '角色权限不足' }); return; }

    (req as any).operator = identity.name;
    (req as any).operatorId = claims.sub;
    next();
  };
}
