/**
 * 用户级点赞状态（2026-12-19 修复）
 *
 * 背景：动态 / 夸夸卡的 `isLiked` 原先写在全公司共享的 communityStore.json 里，
 * 一个人点赞，所有账号登录都看到"已赞"（截图里别的同事账号全是红心）。
 * `likesCount` 是全局总数，保持全局；但"我是否赞过"必须按人隔离。
 *
 * 方案：每个用户各自存一份「我赞过的 id 集合」到 localStorage（按 uid 后缀隔离），
 * 读取时覆盖 Post/PraiseCard 的 isLiked 展示字段，共享快照里的 isLiked 不再作为权威。
 * 老数据兼容：共享快照里曾为 true 的 isLiked 不再被信任；每人从空集合开始，
 * likesCount 仍保留历史累计（显示总数不受影响）。
 */

const POST_KEY = 'yisheng_post_likes_v1';
const PRAISE_KEY = 'yisheng_praise_likes_v1';

function keyFor(base: string, uid: string): string { return `${base}:${uid}`; }

function readSet(base: string, uid: string): Set<string> {
  try {
    const raw = localStorage.getItem(keyFor(base, uid));
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function writeSet(base: string, uid: string, set: Set<string>): void {
  try { localStorage.setItem(keyFor(base, uid), JSON.stringify([...set])); } catch { /* 配额满忽略 */ }
}

/** 我是否赞过这条动态 */
export function isPostLikedByMe(uid: string, postId: string): boolean {
  return readSet(POST_KEY, uid).has(postId);
}

/** 切换我对某条动态的点赞状态，返回切换后的 isLiked */
export function togglePostLikedByMe(uid: string, postId: string): boolean {
  const s = readSet(POST_KEY, uid);
  const liked = !s.has(postId);
  if (liked) s.add(postId); else s.delete(postId);
  writeSet(POST_KEY, uid, s);
  return liked;
}

/** 我是否赞过这张夸夸卡 */
export function isPraiseLikedByMe(uid: string, cardId: string): boolean {
  return readSet(PRAISE_KEY, uid).has(cardId);
}

/** 切换我对某张夸夸卡的点赞状态，返回切换后的 isLiked */
export function togglePraiseLikedByMe(uid: string, cardId: string): boolean {
  const s = readSet(PRAISE_KEY, uid);
  const liked = !s.has(cardId);
  if (liked) s.add(cardId); else s.delete(cardId);
  writeSet(PRAISE_KEY, uid, s);
  return liked;
}
