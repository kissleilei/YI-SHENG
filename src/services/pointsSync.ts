/**
 * 用户成长/积分服务端同步层（2026-12-14）
 *
 * 背景：积分/成长/流水/任务原本只在浏览器 localStorage —— 清缓存丢分、可篡改、
 * 换设备看不到。服务端按 uid 存权威快照（GET/PUT /api/points/me），
 * 本地 localStorage 退化为缓存。
 *
 * 方案（与 communitySync 同构）：
 *  - 登录进入：拉服务端快照覆盖本地（服务端为空则把本地首次上传/迁移）
 *  - 任何积分变更后：防抖推送本地快照
 *  - 服务端做单调校验（单次增长上限 + 乐观锁），异常增长拦截并记审计
 *
 * 公开站无后端：fetch 静默降级，继续用本地数据（行为不变）。
 */
import { useUserStore } from '@/stores/user';
import { sanitizeGrowthRecords } from '@/services/growthRecordSanitize';

// 注意：point/tasks 的前缀本身已带 _v2，userKey 会再加一层 _v2，
// 与 api.ts 保持一致必须是 point_v2_v2 / tasks_v2_v2（历史遗留 key）。
const KEYS = {
  growth: 'yisheng_growth_v2',
  point: 'yisheng_point_v2_v2',
  flows: 'yisheng_flows_v2',
  tasks: 'yisheng_tasks_v2_v2',
  records: 'yisheng_growth_records_v2',
  quota: 'yisheng_daily_quota_v2',
  // 2026-12-18 经验体系V2.5：经验账本随账号同步（去重/频次/上限依赖它，换设备不能丢）
  ledger: 'yisheng_exp_ledger_v1'
};

export interface PointsSnapshot {
  version: number;
  updatedAt: string;
  point: Record<string, unknown>;
  growth: Record<string, unknown>;
  flows: unknown[];
  tasks: unknown[];
  records: unknown[];
  quota: Record<string, unknown>;
  ledger: Record<string, unknown>;
}

let version = -1;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

/**
 * 首次快照同步就绪信号（2026-12-18）：
 * 启动时 AppLayout 会拉服务端快照覆盖本地，任何「本地发奖/发分」都要等这次覆盖结束，
 * 否则刚发到本地的奖励会被远端旧快照盖掉（如投稿审核通过后的作者奖励补发）。
 */
let initialSyncDone = false;
let readyResolvers: Array<() => void> = [];
function markInitialSyncDone(): void {
  if (initialSyncDone) return;
  initialSyncDone = true;
  const fns = readyResolvers; readyResolvers = [];
  fns.forEach(fn => { try { fn(); } catch { /* 忽略 */ } });
}
/** 等待启动快照同步完成（最多等 4 秒；无后端/未调用同步时兜底放行） */
export function whenPointsReady(timeoutMs = 4000): Promise<void> {
  if (initialSyncDone) return Promise.resolve();
  return new Promise(resolve => {
    let settled = false;
    const done = () => { if (!settled) { settled = true; resolve(); } };
    readyResolvers.push(done);
    setTimeout(done, timeoutMs);
  });
}

function currentToken(): string {
  try { return useUserStore().accessToken || ''; } catch { return ''; }
}
let cachedUid = '';
function currentUid(): string {
  try {
    const id = useUserStore().user?.id || '';
    if (id) cachedUid = id; // 缓存，避免页面切换时 user 短暂为空导致读到空 key
    return id || cachedUid;
  } catch { return cachedUid; }
}
function uidSuffix(): string {
  return currentUid();
}
/** 清除任务周期重置标记，使下一次 loadGrowthData 必定按当前日期重新重置任务。 */
function resetTaskPeriodMeta(): void {
  try { localStorage.removeItem(`yisheng_task_reset_meta:${currentUid()}`); } catch { /* ignore */ }
}
function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`${key}:${uidSuffix()}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch { return fallback; }
}
function writeJSON(key: string, data: unknown): void {
  try { localStorage.setItem(`${key}:${uidSuffix()}`, JSON.stringify(data)); } catch { /* 配额满降级 */ }
}

/** 读取本地用户态快照（按当前 uid） */
export function readLocalSnapshot(): Omit<PointsSnapshot, 'version' | 'updatedAt'> {
  return {
    point: readJSON<Record<string, unknown>>(KEYS.point, {}),
    growth: readJSON<Record<string, unknown>>(KEYS.growth, {}),
    flows: readJSON<unknown[]>(KEYS.flows, []),
    tasks: readJSON<unknown[]>(KEYS.tasks, []),
    // 2026-12-19：过滤历史「初始余额伪装成 +500 EXP」的种子记录，避免再次推回服务端
    records: sanitizeGrowthRecords(readJSON<unknown[]>(KEYS.records, [])),
    quota: readJSON<Record<string, unknown>>(KEYS.quota, {}),
    ledger: readJSON<Record<string, unknown>>(KEYS.ledger, {})
  };
}

export function writeLocalSnapshot(snap: Partial<PointsSnapshot>): void {
  if (snap.point) writeJSON(KEYS.point, snap.point);
  if (snap.growth) writeJSON(KEYS.growth, snap.growth);
  if (snap.flows) writeJSON(KEYS.flows, snap.flows);
  if (snap.tasks) writeJSON(KEYS.tasks, snap.tasks);
  if (snap.records) writeJSON(KEYS.records, sanitizeGrowthRecords(snap.records));
  if (snap.quota) writeJSON(KEYS.quota, snap.quota);
  if (snap.ledger) writeJSON(KEYS.ledger, snap.ledger);
}

function notify(): void {
  listeners.forEach(fn => { try { fn(); } catch { /* 忽略单个失败 */ } });
}
function authHeaders(): Record<string, string> {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${currentToken()}` };
}

async function fetchState(): Promise<PointsSnapshot | null> {
  if (!currentToken()) return null;
  try {
    const res = await fetch('/api/points/me', { headers: { Authorization: `Bearer ${currentToken()}` } });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return null;
    const body = await res.json();
    return body?.state || null;
  } catch { return null; }
}

/**
 * 登录进入时调用：服务端有快照 → 覆盖本地；服务端为空 → 把本地首次上传（迁移老用户）。
 */
export async function syncPointsOnStart(): Promise<'offline' | 'seeded' | 'synced'> {
  try {
    const remote = await fetchState();
    if (!remote) return 'offline';
    const localHasData = Object.keys(readLocalSnapshot().point || {}).length > 0;
    if (!remote.point || Object.keys(remote.point).length === 0) {
      if (localHasData) {
        await pushPoints(true);
        return 'seeded';
      }
      return 'synced';
    }
    version = Number(remote.version) || 0;
    writeLocalSnapshot(remote);
    // 2026-12-21：服务端快照可能携带昨天的任务状态，覆盖后必须让周期重置重新判定。
    resetTaskPeriodMeta();
    notify();
    return 'synced';
  } finally {
    markInitialSyncDone();
  }
}

export async function pushPoints(force = false): Promise<'ok' | 'conflict' | 'offline' | 'rejected'> {
  if (!currentToken()) return 'offline';
  try {
    const res = await fetch('/api/points/me', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({
        state: readLocalSnapshot(),
        ...(force || version < 0 ? {} : { baseVersion: version })
      })
    });
    if (res.status === 409) {
      const body = await res.json().catch(() => ({}));
      if (body?.state) {
        version = Number(body.state.version) || 0;
        writeLocalSnapshot(body.state);
        resetTaskPeriodMeta();
        notify();
      }
      return 'conflict';
    }
    if (res.status === 403) return 'rejected'; // 服务端判定异常增长
    if (!res.ok) return 'offline';
    const body = await res.json();
    version = Number(body.version) || version + 1;
    return 'ok';
  } catch { return 'offline'; }
}

export function schedulePointsPush(delay = 500): void {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { pushTimer = null; void pushPoints(); }, delay);
}

export function onPointsRemoteChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
