/**
 * 企业故事投稿待审核数（2026-12-22）
 * 后台侧栏角标 + 文化面板顶部横幅 + 企业故事 tab 角标共用同一份数据，
 * 避免两处各自 fetch 导致审核后角标停留在旧值。
 * 只统计 PENDING——通过/驳回后计数立即归零，提醒随之消失。
 */
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { useUserStore } from './user';

export const useStoryReviewStore = defineStore('storyReview', () => {
  const pendingCount = ref(0);

  async function refresh(): Promise<void> {
    const token = useUserStore().accessToken;
    if (!token) { pendingCount.value = 0; return; }
    try {
      const res = await fetch('/api/admin/culture/story-submissions?status=PENDING', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        pendingCount.value = Number(data?.counts?.PENDING ?? 0);
      }
    } catch { /* 离线/无后端时静默降级 */ }
  }

  return { pendingCount, refresh };
});
