/**
 * 时间标准化：把历史写死的中文相对文案（"2小时前"/"昨天 16:40"）转成真实 ISO 时间戳。
 *
 * 背景（2026-12-16）：种子数据的 createdAt 曾是写死的相对文案，smartTime 遇到这类文案
 * 原样返回，导致"昨天显示2小时前，今天还是2小时前"——永久运行的系统会一直错。
 * 现在统一：写入时用真实时间戳；读取旧快照时把残留文案迁移成 ISO（以迁移时刻为基准换算一次）。
 */

/** 把中文相对时间文案换算成 ISO；已是 ISO/时间戳原样返回；无法识别返回 null */
export function normalizeCreatedAt(value: unknown, now: Date = new Date()): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return new Date(value).toISOString();
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (!s) return null;
  // 已是标准时间戳（ISO / yyyy-mm-dd）→ 校验后原样返回
  if (/^\d{4}-\d{2}-\d{2}([T ].*)?$/.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const H = 3600_000, D = 24 * H;
  const t = now.getTime();
  // "刚刚"
  if (/^刚刚$/.test(s)) return new Date(t).toISOString();
  // "今天 HH:mm" / "昨天 HH:mm"
  const todayMatch = /^今天\s*(\d{1,2}):(\d{2})$/.exec(s);
  if (todayMatch) {
    const d = new Date(now);
    d.setHours(+todayMatch[1], +todayMatch[2], 0, 0);
    return d.toISOString();
  }
  const yestMatch = /^昨天\s*(\d{1,2}):(\d{2})$/.exec(s);
  if (yestMatch) {
    const d = new Date(t - D);
    d.setHours(+yestMatch[1], +yestMatch[2], 0, 0);
    return d.toISOString();
  }
  // "N分钟前" / "N 分钟前" / "N小时前" / "N天前" / "N周前"
  const rel = /^(\d+)\s*(分钟|小时|天|周)前$/.exec(s);
  if (rel) {
    const n = +rel[1];
    const unit = rel[2];
    const delta = unit === '分钟' ? n * 60_000 : unit === '小时' ? n * H : unit === '天' ? n * D : n * 7 * D;
    return new Date(t - delta).toISOString();
  }
  // "前天"
  if (/^前天$/.test(s)) return new Date(t - 2 * D).toISOString();
  return null;
}

/**
 * 兼容迁移：对象数组里残留的中文 createdAt 转成 ISO。
 * @returns 是否发生了修改（用于 dirty 写回）
 */
export function migrateTimeFields<T extends { createdAt?: string }>(items: T[], now?: Date): boolean {
  let dirty = false;
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    const iso = normalizeCreatedAt(it.createdAt, now);
    if (iso && iso !== it.createdAt) {
      it.createdAt = iso;
      dirty = true;
    }
  }
  return dirty;
}
