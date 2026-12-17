/**
 * 社区数据共享同步层（2026-12-11）
 *
 * 背景：动态 / 夸夸卡 / 评论原本只存在各人浏览器的 localStorage，
 * 31 个人看到的是各自独立的一份"社区"，删除、发布都互不相通。
 *
 * 方案：服务端存一份权威快照（GET/PUT /api/community/state），本地 localStorage 退化为缓存。
 *  - 进入社区时：拉服务端覆盖本地；服务端为空则把本机数据首次上传（迁移）
 *  - 任何写操作后：防抖推送本地快照
 *  - 停留社区时：12 秒轮询，发现版本变化自动刷新
 *  - 写冲突（别人刚改过）：服务端返回 409，用服务端数据覆盖本地并通知刷新
 *
 * 公开预览站没有后端，fetch 会拿到 HTML → 全部静默降级，继续用本地数据。
 */
import { useUserStore } from '@/stores/user';
import type { Post, PraiseCard } from '@/types';

const POSTS_KEY = 'yisheng_posts_v1';
const PRAISES_KEY = 'yisheng_praises_v1';
const COMMENTS_KEY = 'yisheng_comments_v1';

export interface CommunitySnapshot {
  version: number;
  updatedAt: string;
  posts: Post[];
  praiseCards: PraiseCard[];
  comments: Record<string, unknown[]>;
}

type LocalState = Pick<CommunitySnapshot, 'posts' | 'praiseCards' | 'comments'>;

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

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function readLocal(): LocalState {
  return {
    posts: readJSON<Post[]>(POSTS_KEY, []),
    praiseCards: readJSON<PraiseCard[]>(PRAISES_KEY, []),
    comments: readJSON<Record<string, unknown[]>>(COMMENTS_KEY, {})
  };
}

function writeLocal(state: LocalState): void {
  try {
    localStorage.setItem(POSTS_KEY, JSON.stringify(state.posts || []));
    localStorage.setItem(PRAISES_KEY, JSON.stringify(state.praiseCards || []));
    localStorage.setItem(COMMENTS_KEY, JSON.stringify(state.comments || {}));
  } catch {
    /* 配额满等场景静默降级 */
  }
}

function notify(): void {
  listeners.forEach(fn => {
    try {
      fn();
    } catch {
      /* 单个监听失败不影响其他 */
    }
  });
}

function authHeaders(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${currentToken()}`
  };
}

/** 只读取，不改写本地版本号（轮询用） */
async function fetchState(): Promise<CommunitySnapshot | null> {
  if (!currentToken()) return null;
  try {
    const res = await fetch('/api/community/state', {
      headers: { Authorization: `Bearer ${currentToken()}` }
    });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return null;
    return (await res.json()) as CommunitySnapshot;
  } catch {
    return null;
  }
}

/** 拉取并记为当前已知版本 */
async function pullState(): Promise<CommunitySnapshot | null> {
  const snap = await fetchState();
  if (snap) version = snap.version;
  return snap;
}

/**
 * 进入社区时调用一次：
 * - 服务端还是空的（首次启用）→ 把本机现有数据上传，作为全公司初始内容
 * - 服务端已有数据 → 用服务端覆盖本机（别人发的动态、删掉的帖子都会同步过来）
 */
export async function syncCommunityOnStart(): Promise<'offline' | 'seeded' | 'synced'> {
  const snap = await pullState();
  if (!snap) return 'offline';

  const local = readLocal();
  const serverEmpty = snap.version === 0 && snap.posts.length === 0 && snap.praiseCards.length === 0;

  if (serverEmpty) {
    // 首次启用：本机缓存为空时，从种子数据初始化（否则新人进来会看到空社区）
    let posts = local.posts;
    let praiseCards = local.praiseCards;
    if (!posts.length || !praiseCards.length) {
      const { cultureApi } = await import('./api');
      if (!posts.length) posts = await cultureApi.getPosts('全部');
      if (!praiseCards.length) praiseCards = await cultureApi.getPraiseCards();
    }
    if (posts.length || praiseCards.length) {
      writeLocal({ posts, praiseCards, comments: local.comments });
      await pushCommunity(true);
      return 'seeded';
    }
  }

  writeLocal(snap);
  return 'synced';
}

/** 把本地快照推到服务端；force=true 时不带版本校验（仅首次迁移） */
export async function pushCommunity(force = false): Promise<'ok' | 'conflict' | 'offline'> {
  if (!currentToken()) return 'offline';
  try {
    const res = await fetch('/api/community/state', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({
        ...readLocal(),
        ...(force || version < 0 ? {} : { baseVersion: version })
      })
    });
    if (res.status === 409) {
      // 别人刚改过：以服务端为准，通知界面重新加载
      const body = await res.json();
      if (body?.state) {
        version = Number(body.state.version) || 0;
        writeLocal(body.state as LocalState);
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

/** 高频写操作（点赞等）合并成一次推送 */
export function scheduleCommunityPush(delay = 300): void {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void pushCommunity();
  }, delay);
}

/** 注册"远端数据变化"回调，由 store 重新加载本地缓存 */
export function onCommunityRemoteChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 停留页面时的准实时同步（12 秒） */
export function startCommunityPolling(): void {
  if (pollTimer) return;
  pollTimer = setInterval(async () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const snap = await fetchState();
    if (!snap || snap.version === version) return;
    version = snap.version;
    writeLocal(snap);
    notify();
  }, 12000);
}

export function stopCommunityPolling(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

/**
 * 切换账号后强制重新同步（2026-12-17）
 * 社区是服务端权威共享的，切换工号后必须重新拉服务端快照覆盖本地缓存，
 * 否则 feed store 的 syncReady/version 停留在旧状态，导致别人（或自己刚发的）
 * 动态看不到。重置版本号与定时器，下一次 pullState 会强制拉取。
 */
export async function resetCommunitySync(): Promise<void> {
  version = -1;
  stopCommunityPolling();
  const snap = await pullState();
  if (snap) {
    writeLocal(snap);
    notify();
  }
  startCommunityPolling();
}
