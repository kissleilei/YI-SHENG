/**
 * 活动数据共享同步层（2026-12-14）
 *
 * 背景：活动状态、报名人数原本只存在各人浏览器的 localStorage，
 * 31 个人看到的是各自独立的一份：后台改「已结束」只对管理员自己生效，
 * A 报名了 B 的报名人数不会变。
 *
 * 方案：服务端存权威快照（GET/PUT /api/activities），本地 localStorage 退化为缓存。
 *  - 进入活动时：拉服务端覆盖本地；服务端为空则把本机数据首次上传（迁移）
 *  - 任何写操作后：推送本地快照（带 baseVersion 乐观锁）
 *  - 停留活动时：8 秒轮询，发现版本变化自动刷新
 *  - 写冲突（别人刚改过）：服务端返回 409，用服务端数据覆盖本地并通知刷新
 *
 * 注意：个人报名态（isEnrolled / enrollmentStatus）仍按 uid 留在本机 localStorage，
 * 不进这个全局快照——那本来就是「谁报名了」的私人状态。全局的只有活动状态与报名人数。
 *
 * 公开预览站没有后端，fetch 会拿到 HTML → 全部静默降级，继续用本地数据。
 */
import { useUserStore } from '@/stores/user';
import { isServerDirectory } from '@/services/directory';
import type { Activity } from '@/types';

const ACTIVITIES_KEY = 'yisheng_activities_v2';

export interface ActivitiesSnapshot {
  version: number;
  updatedAt: string;
  activities: Activity[];
}

let version = -1; // -1 = 尚未与服务端建立同步
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function currentToken(): string {
  try {
    return useUserStore().accessToken || '';
  } catch {
    return '';
  }
}

function readLocal(): Activity[] {
  try {
    const raw = localStorage.getItem(ACTIVITIES_KEY);
    return raw ? (JSON.parse(raw) as Activity[]) : [];
  } catch {
    return [];
  }
}

export function writeLocalActivities(list: Activity[]): void {
  try {
    localStorage.setItem(ACTIVITIES_KEY, JSON.stringify(list));
  } catch {
    /* 配额满等场景静默降级 */
  }
}

function notify(): void {
  listeners.forEach(fn => {
    try { fn(); } catch { /* 单个监听失败不影响其他 */ }
  });
  // 同步层自己在当前页写入 localStorage，原生 storage 事件不会在当前页触发，
  // 故派发一个自定义事件，让 useActivityStorageSync 的监听者也能刷新界面。
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('yisheng:activities-changed'));
  }
}

function authHeaders(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${currentToken()}`
  };
}

/** 只读取，不改写本地版本号（轮询用） */
async function fetchState(): Promise<ActivitiesSnapshot | null> {
  if (!currentToken()) return null;
  try {
    const res = await fetch('/api/activities', {
      headers: { Authorization: `Bearer ${currentToken()}` }
    });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return null;
    return (await res.json()) as ActivitiesSnapshot;
  } catch {
    return null;
  }
}

async function pullState(): Promise<ActivitiesSnapshot | null> {
  const snap = await fetchState();
  if (snap) version = snap.version;
  return snap;
}

/**
 * 进入活动时调用一次：
 * - 服务端还是空的（首次启用）→ 把本机种子上传，作为全员初始活动
 * - 服务端已有数据 → 用服务端覆盖本机（别人的报名、管理员改的状态都会同步过来）
 */
export async function syncActivitiesOnStart(seed: Activity[]): Promise<'offline' | 'seeded' | 'synced'> {
  const snap = await pullState();
  if (!snap) return 'offline';

  const local = readLocal().filter(a => !isServerDirectory() || !/^act_00\d$/.test(a?.id || ''));
  const serverEmpty = snap.version === 0 && snap.activities.length === 0;

  if (serverEmpty) {
    const initial = local.length ? local : seed;
    if (initial.length) {
      writeLocalActivities(initial);
      await pushActivities(true);
      return 'seeded';
    }
  }

  writeLocalActivities(snap.activities);
  return 'synced';
}

/**
 * 把本地活动快照推到服务端；force=true 时不带版本校验（仅首次迁移）。
 * 冲突时以服务端为准覆盖本地并通知刷新，调用方应重新取数据再操作。
 */
export async function pushActivities(force = false): Promise<'ok' | 'conflict' | 'offline'> {
  if (!currentToken()) return 'offline';
  try {
    const res = await fetch('/api/activities', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({
        activities: readLocal(),
        ...(force || version < 0 ? {} : { baseVersion: version })
      })
    });
    if (res.status === 409) {
      const body = await res.json();
      if (body?.state) {
        version = Number(body.state.version) || 0;
        writeLocalActivities(body.state.activities || []);
        notify();
      }
      return 'conflict';
    }
    if (!res.ok) return 'offline';
    const body = await res.json();
    version = Number(body.version) || version + 1;
    return 'ok';
  } catch {
    return 'offline';
  }
}

/** 写操作后合并推送，避免连续点击产生多次请求 */
export function scheduleActivitiesPush(delay = 200): void {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void pushActivities();
  }, delay);
}

/** 注册"远端活动变化"回调 */
export function onActivitiesRemoteChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 停留页面时的准实时同步（8 秒，比社区更快，活动状态变更需要及时） */
export function startActivitiesPolling(): void {
  if (pollTimer) return;
  pollTimer = setInterval(async () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const snap = await fetchState();
    if (!snap || snap.version === version) return;
    version = snap.version;
    writeLocalActivities(snap.activities);
    notify();
  }, 8000);
}

export function stopActivitiesPolling(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}
