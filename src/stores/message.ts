/**
 * @license
 * 翼声 (Yisheng) - 消息中心 Store
 */
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { NoticeMessage } from '@/types';
import { cultureApi } from '@/services/api';

export const useMessageStore = defineStore('message', () => {
  const notices = ref<NoticeMessage[]>([]);
  const loading = ref(false);

  const unreadCount = computed(() => {
    return notices.value.filter(n => !n.isRead).length;
  });

  function reset() {
    notices.value = [];
  }

  async function loadNotices() {
    loading.value = true;
    try {
      notices.value = await cultureApi.getNotices();
    } finally {
      loading.value = false;
    }
  }

  async function markAsRead(id: string) {
    notices.value = await cultureApi.markNoticeRead(id);
  }

  async function toggleReadState(id: string) {
    notices.value = await cultureApi.toggleNoticeRead(id);
  }

  async function markAllAsRead() {
    notices.value = await cultureApi.markAllNoticesRead();
  }

  async function addNotice(
    notice: Omit<NoticeMessage, 'id' | 'isRead' | 'createdAt'>,
    uid?: string
  ) {
    notices.value = await cultureApi.addNotice(notice, uid);
  }

  return {
    notices,
    loading,
    unreadCount,
    reset,
    loadNotices,
    markAsRead,
    toggleReadState,
    markAllAsRead,
    addNotice
  };
});
