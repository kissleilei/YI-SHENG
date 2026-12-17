/**
 * 用户治理真实统计聚合（2026-12-17 数据真实性红线）
 *
 * 发帖数 = 社区真实动态中 author.id === 用户id 的条数
 * 评论数 = 社区真实评论（按 postId 分组）中 author.id === 用户id 的条数
 * 被举报数 = 平台未采集 → null（页面显示「—」，不编造）
 */
import { computed, type Ref } from 'vue';

export interface RealUserStats { posts: number; comments: number; reports: null }

export function useRealUserStats(
  posts: Ref<Array<{ author?: { id?: string }; authorId?: string }>>,
  commentsByPost: Ref<Record<string, Array<{ author?: { id?: string } }>>>
) {
  const stats = computed<Record<string, RealUserStats>>(() => {
    const map: Record<string, RealUserStats> = {};
    const ensure = (id: string) => (map[id] ||= { posts: 0, comments: 0, reports: null });
    for (const p of posts.value || []) {
      const id = p.author?.id || p.authorId;
      if (id) ensure(id).posts += 1;
    }
    for (const list of Object.values(commentsByPost.value || {})) {
      for (const c of list || []) {
        const id = c.author?.id;
        if (id) ensure(id).comments += 1;
      }
    }
    return map;
  });

  function getStats(userId: string): RealUserStats {
    return stats.value[userId] || { posts: 0, comments: 0, reports: null };
  }
  return { stats, getStats };
}
