/**
 * 数据驾驶舱真实统计聚合（2026-12-17 数据真实性红线）
 *
 * 只从平台真实运行数据聚合，平台未采集的指标返回 null（页面显示「— 未采集」），
 * 绝不用 id 哈希、sin 波、常量、硬加常数编造。
 *
 * 真实来源：
 *  - 发帖 / 互动 / 话题 / 创作者 → feedStore.posts（社区真实动态）
 *  - 成员总数 → iamStore.members（真实组织目录）
 *  - 待审核 / 处置量 → adminOps.moderationQueue（真实审核队列）
 *  - 待核销订单 → growthStore.allOrders
 * 未采集：DAU/MAU 登录行为、新增注册时间、次日/7日留存、SLA 处理时长
 */
import { computed, type Ref } from 'vue';
import type { Post } from '@/types';
import { isDemoContent } from '@/data/demoContent';

export interface DashboardStats {
  activeAuthors: number;      // 近30天有发帖的真实作者数（非DAU，平台无登录日志）
  totalMembers: number;       // 真实目录人数
  postsTotal: number;         // 社区真实动态总数
  postsToday: number;         // 今日真实发帖
  postsInWindow: number;      // 当前时间窗真实发帖
  interactionsTotal: number;  // 真实赞+评+藏
  interactionPerPost: string; // 篇均互动
  topicDistribution: Array<{ name: string; count: number }>;
  topCreators: Array<{ id: string; name: string; avatar: string; department: string; posts: number; interactions: number }>;
  dailySeries: Array<{ date: string; posts: number; interactions: number }>;
  pendingModeration: number;
  handledModeration: number;
  pendingOrders: number;
  userRegistrations: null;    // 未采集
  retention: null;            // 未采集
  slaMins: null;              // 未采集
}

function dayKey(ts: string | number | Date): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function useRealDashboardStats(
  posts: Ref<Post[]>,
  members: Ref<Array<{ id: string; name: string; avatar: string; department: string }>>,
  moderationQueue: Ref<Array<{ status: string }>>,
  pendingOrders: Ref<number>,
  windowDays: Ref<'7D' | '30D' | 'QTD'>
) {
  const stats = computed<DashboardStats>(() => {
    // 排除平台内置演示内容（虚构人物/假互动数不进真实统计）
    const all = (posts.value || []).filter(p => !isDemoContent(p.id));
    const now = new Date();
    const days = windowDays.value === '7D' ? 7 : windowDays.value === 'QTD' ? 90 : 30;
    const cutoff = new Date(now.getTime() - days * 86400000);
    const inWindow = all.filter(p => {
      const t = new Date(p.createdAt).getTime();
      return !Number.isNaN(t) && t >= cutoff.getTime();
    });

    // 近窗真实作者数
    const authorIds = new Set(inWindow.map(p => p.author?.id).filter(Boolean));
    // 真实互动
    const interactions = (p: Post) => Number(p.likesCount || 0) + Number(p.commentsCount || 0) + Number(p.collectCount || 0);
    const interactionsTotal = all.reduce((s, p) => s + interactions(p), 0);

    // 真实每日序列（窗内按天聚合）
    const byDay = new Map<string, { posts: number; interactions: number }>();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      byDay.set(dayKey(d), { posts: 0, interactions: 0 });
    }
    for (const p of inWindow) {
      const k = dayKey(p.createdAt);
      const bucket = byDay.get(k);
      if (bucket) { bucket.posts += 1; bucket.interactions += interactions(p); }
    }
    const dailySeries = Array.from(byDay.entries()).map(([date, v]) => ({ date, ...v }));

    // 真实话题分布
    const topicMap = new Map<string, number>();
    for (const p of inWindow) topicMap.set(p.topic || '未分类', (topicMap.get(p.topic || '未分类') || 0) + 1);
    const topicDistribution = Array.from(topicMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    // 真实创作者榜（按窗内发帖 + 互动）
    const creatorMap = new Map<string, { posts: number; interactions: number }>();
    for (const p of inWindow) {
      const id = p.author?.id;
      if (!id) continue;
      const cur = creatorMap.get(id) || { posts: 0, interactions: 0 };
      cur.posts += 1;
      cur.interactions += interactions(p);
      creatorMap.set(id, cur);
    }
    const topCreators = Array.from(creatorMap.entries())
      .map(([id, v]) => {
        const m = (members.value || []).find(x => x.id === id);
        return { id, name: m?.name || pAuthorName(all, id), avatar: m?.avatar || '', department: m?.department || '', posts: v.posts, interactions: v.interactions };
      })
      .sort((a, b) => (b.posts * 10 + b.interactions) - (a.posts * 10 + a.interactions))
      .slice(0, 5);

    const queue = moderationQueue.value || [];
    return {
      activeAuthors: authorIds.size,
      totalMembers: (members.value || []).length,
      postsTotal: all.length,
      postsToday: byDay.get(dayKey(now))?.posts || all.filter(p => dayKey(p.createdAt) === dayKey(now)).length,
      postsInWindow: inWindow.length,
      interactionsTotal,
      interactionPerPost: all.length ? (interactionsTotal / all.length).toFixed(1) : '—',
      topicDistribution,
      topCreators,
      dailySeries,
      pendingModeration: queue.filter(m => m.status === 'PENDING').length,
      handledModeration: queue.filter(m => m.status !== 'PENDING').length,
      pendingOrders: pendingOrders.value,
      userRegistrations: null,
      retention: null,
      slaMins: null
    };
  });
  return { stats };
}

function pAuthorName(posts: Post[], id: string): string {
  return posts.find(p => p.author?.id === id)?.author?.name || id;
}
