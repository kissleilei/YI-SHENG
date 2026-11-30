/**
 * @license
 * 翼声 (Yisheng) - 动态搜索与过滤 Composable (整合 @vueuse/core 与 lodash-es)
 */
import { ref, computed } from 'vue';
import { useDebounceFn, useLocalStorage } from '@vueuse/core';
import { cloneDeep, groupBy } from 'lodash-es';
import type { Post } from '@/types';

export function useFeedSearch(postsSource: () => Post[]) {
  const searchQuery = ref('');
  const debouncedQuery = ref('');
  
  // 历史搜索关键词持久化 (借助 @vueuse/core)
  const searchHistory = useLocalStorage<string[]>('yisheng_search_history', [
    '极致创新',
    '分布式网关',
    '客户第一',
    '黑客松'
  ]);

  // 防抖输入处理 (借助 @vueuse/core)
  const updateQuery = useDebounceFn((val: string) => {
    debouncedQuery.value = val.trim().toLowerCase();
    if (val.trim() && !searchHistory.value.includes(val.trim())) {
      searchHistory.value.unshift(val.trim());
      if (searchHistory.value.length > 8) {
        searchHistory.value.pop();
      }
    }
  }, 250);

  // 过滤后的帖子
  const filteredPosts = computed(() => {
    const list = postsSource();
    if (!debouncedQuery.value) return list;

    return list.filter(p => {
      const matchContent = p.content.toLowerCase().includes(debouncedQuery.value);
      const matchAuthor = p.author.name.toLowerCase().includes(debouncedQuery.value);
      const matchTopic = p.topic.toLowerCase().includes(debouncedQuery.value);
      const matchTags = p.tags.some(t => t.toLowerCase().includes(debouncedQuery.value));
      return matchContent || matchAuthor || matchTopic || matchTags;
    });
  });

  // 按话题分组 (借助 lodash-es)
  const postsByTopic = computed(() => {
    const cloned = cloneDeep(postsSource());
    return groupBy(cloned, 'topic');
  });

  function clearHistory() {
    searchHistory.value = [];
  }

  return {
    searchQuery,
    debouncedQuery,
    searchHistory,
    filteredPosts,
    postsByTopic,
    updateQuery,
    clearHistory
  };
}
