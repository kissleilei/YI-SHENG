<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { useTimeFormat } from '@/composables/useTimeFormat';
import { useRouter } from 'vue-router';
import {
  NButton,
  NInput,
  NEmpty,
  useMessage
} from 'naive-ui';
import { useMessageStore } from '@/stores/message';
import type { NoticeMessage } from '@/types';
import {
  Bell,
  CheckCheck,
  MessageSquare,
  Calendar,
  Coins,
  ShieldAlert,
  Sparkles,
  Search,
  ArrowUpRight,
  MailOpen,
  Mail,
  Settings
} from 'lucide-vue-next';

const router = useRouter();
const message = useMessage();
const { smartTime } = useTimeFormat();
const messageStore = useMessageStore();

const activeTab = ref<string>('ALL');
const onlyUnread = ref(false);
const searchKeyword = ref('');
const selectedNoticeId = ref<string | null>(null);

const messageTabs = [
  { key: 'ALL', label: '全部消息' },
  { key: 'INTERACT', label: '互动感谢' },
  { key: 'ACTIVITY', label: '活动通知' },
  { key: 'POINT', label: '积分变动' },
  { key: 'AUDIT', label: '审核通知' },
  { key: 'SYSTEM', label: '系统公告' }
];

function getTabUnread(key: string) {
  if (key === 'ALL') return messageStore.unreadCount;
  return messageStore.notices.filter(n => n.type === key && !n.isRead).length;
}

const filteredNotices = computed(() => {
  return messageStore.notices.filter(n => {
    if (activeTab.value !== 'ALL' && n.type !== activeTab.value) return false;
    if (onlyUnread.value && n.isRead) return false;
    if (searchKeyword.value.trim()) {
      const q = searchKeyword.value.toLowerCase();
      return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
    }
    return true;
  });
});

onMounted(() => {
  if (messageStore.notices.length === 0) {
    void messageStore.loadNotices();
  }
});

// 默认选中当前列表首条消息
watch(
  filteredNotices,
  (list) => {
    if (list.length === 0) {
      selectedNoticeId.value = null;
      return;
    }
    if (!selectedNoticeId.value || !list.some(n => n.id === selectedNoticeId.value)) {
      selectedNoticeId.value = list[0].id;
    }
  },
  { immediate: true }
);

const selectedNotice = computed(() => {
  if (!selectedNoticeId.value) return null;
  return messageStore.notices.find(n => n.id === selectedNoticeId.value) || null;
});

async function handleSelectNotice(notice: NoticeMessage) {
  selectedNoticeId.value = notice.id;
  if (!notice.isRead) {
    await messageStore.markAsRead(notice.id);
  }
}

async function handleToggleReadState(notice: NoticeMessage) {
  const wasRead = notice.isRead;
  await messageStore.toggleReadState(notice.id);
  message.info(wasRead ? '已重新标记为未读' : '已标记为已读');
}

async function handleGoTarget(notice: NoticeMessage) {
  await messageStore.markAsRead(notice.id);
  if (notice.targetUrl) {
    router.push(notice.targetUrl);
  }
}

async function handleMarkAllRead() {
  await messageStore.markAllAsRead();
  message.success('已全部标记为已读');
}

function resetFilters() {
  activeTab.value = 'ALL';
  onlyUnread.value = false;
  searchKeyword.value = '';
}

function getNoticeIcon(type: NoticeMessage['type']) {
  switch (type) {
    case 'INTERACT': return MessageSquare;
    case 'ACTIVITY': return Calendar;
    case 'POINT': return Coins;
    case 'AUDIT': return ShieldAlert;
    default: return Sparkles;
  }
}

function getNoticeTypeLabel(type: NoticeMessage['type']) {
  switch (type) {
    case 'INTERACT': return '互动感谢';
    case 'ACTIVITY': return '活动通知';
    case 'POINT': return '积分变动';
    case 'AUDIT': return '审核通知';
    default: return '系统公告';
  }
}
</script>

<template>
  <div class="space-y-6 w-full">

    <!-- 1. 顶部一体化收件箱工具栏 -->
    <section class="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div class="space-y-1">
        <div class="flex items-center gap-2.5">
          <h2 class="text-lg font-bold tracking-tight text-slate-900">消息中心</h2>
          <span class="text-xs text-slate-400" aria-hidden="true">·</span>
          <span class="text-xs font-medium text-slate-600 tabular-nums">
            共 {{ messageStore.notices.length }} 条，其中
            <strong :class="messageStore.unreadCount > 0 ? 'text-rose-600' : 'text-emerald-700'">
              {{ messageStore.unreadCount }}
            </strong> 条未读
          </span>
        </div>
        <p class="text-xs text-slate-500">
          汇总文化感谢卡互动、活动审核进度、积分账户变动与全员重要通知
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <NInput
          v-model:value="searchKeyword"
          size="small"
          clearable
          placeholder="搜索消息标题或关键词..."
          style="width: 220px;"
        >
          <template #prefix>
            <Search class="w-3.5 h-3.5 text-slate-400" />
          </template>
        </NInput>

        <button
          @click="onlyUnread = !onlyUnread"
          class="px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap"
          :class="onlyUnread
            ? 'bg-blue-50 border-blue-200 text-blue-700 font-semibold'
            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'"
        >
          {{ onlyUnread ? '已筛选：仅看未读' : '仅看未读' }}
        </button>

        <NButton
          size="small"
          type="primary"
          secondary
          :disabled="messageStore.unreadCount === 0"
          @click="handleMarkAllRead"
        >
          <template #icon><CheckCheck class="w-3.5 h-3.5" /></template>
          全部标为已读
        </NButton>
      </div>
    </section>

    <!-- 2. 主体左右分栏收件箱 (7/12 分类与列表 + 5/12 沉浸式详情检视面板) -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

      <!-- 左侧：一体式分类导航 + 通知列表 -->
      <section class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <!-- 嵌入式分类导航栏 -->
        <div class="px-5 pt-3.5 border-b border-slate-200 flex items-center gap-5 overflow-x-auto">
          <button
            v-for="tab in messageTabs"
            :key="tab.key"
            @click="activeTab = tab.key"
            class="pb-3 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer flex items-center gap-1.5"
            :class="activeTab === tab.key
              ? 'border-blue-700 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-900'"
          >
            <span>{{ tab.label }}</span>
            <span
              v-if="getTabUnread(tab.key) > 0"
              class="text-[11px] font-bold tabular-nums"
              :class="activeTab === tab.key ? 'text-blue-700' : 'text-rose-600'"
            >
              ({{ getTabUnread(tab.key) }})
            </span>
          </button>
        </div>

        <!-- 空状态 -->
        <div v-if="filteredNotices.length === 0" class="py-14 px-6 text-center">
          <NEmpty description="当前筛选条件下暂无相关消息">
            <template #extra>
              <NButton size="small" secondary @click="resetFilters">
                查看全部消息
              </NButton>
            </template>
          </NEmpty>
        </div>

        <!-- 消息流列表 -->
        <div v-else class="divide-y divide-slate-100">
          <button
            v-for="notice in filteredNotices"
            :key="notice.id"
            @click="handleSelectNotice(notice)"
            class="w-full text-left px-5 py-4 transition-colors cursor-pointer flex items-start gap-3.5"
            :class="[
              selectedNoticeId === notice.id
                ? 'bg-blue-50/60'
                : notice.isRead
                  ? 'bg-white hover:bg-slate-50/70'
                  : 'bg-slate-50/50 hover:bg-blue-50/30'
            ]"
          >
            <div
              class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
              :class="notice.isRead ? 'bg-slate-100 text-slate-500' : 'bg-blue-100 text-blue-700'"
            >
              <component :is="getNoticeIcon(notice.type)" class="w-4 h-4" />
            </div>

            <div class="flex-1 min-w-0 space-y-1">
              <div class="flex items-center justify-between gap-3">
                <div class="flex items-center gap-2 min-w-0">
                  <span
                    class="text-xs truncate"
                    :class="notice.isRead ? 'font-medium text-slate-700' : 'font-bold text-slate-900'"
                  >
                    {{ notice.title }}
                  </span>
                  <span
                    v-if="!notice.isRead"
                    class="text-[11px] font-semibold text-rose-600 shrink-0"
                  >
                    未读
                  </span>
                </div>
                <span class="text-[11px] text-slate-400 tabular-nums shrink-0">{{ smartTime(notice.createdAt) }}</span>
              </div>

              <p class="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                {{ notice.content }}
              </p>

              <div class="text-[11px] text-slate-400 flex items-center gap-2 pt-0.5">
                <span>{{ getNoticeTypeLabel(notice.type) }}</span>
                <template v-if="notice.targetUrl">
                  <span aria-hidden="true">·</span>
                  <span class="text-blue-700 font-medium">支持直达关联业务</span>
                </template>
              </div>
            </div>
          </button>
        </div>
      </section>

      <!-- 右侧：选中消息详情检视与操作面板 -->
      <aside class="lg:col-span-5 space-y-5 lg:sticky lg:top-24">
        <div class="bg-white rounded-2xl border border-slate-200 p-6 min-h-[300px] flex flex-col justify-between">
          <template v-if="selectedNotice">
            <div class="space-y-4">
              <!-- 类型与阅读状态 -->
              <div class="flex items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div class="flex items-center gap-2 text-xs text-slate-600">
                  <component :is="getNoticeIcon(selectedNotice.type)" class="w-4 h-4 text-blue-700" />
                  <span class="font-semibold text-slate-800">{{ getNoticeTypeLabel(selectedNotice.type) }}</span>
                  <span aria-hidden="true">·</span>
                  <span class="tabular-nums text-slate-400">{{ smartTime(selectedNotice.createdAt) }}</span>
                </div>

                <button
                  @click="handleToggleReadState(selectedNotice)"
                  class="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-blue-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <MailOpen v-if="selectedNotice.isRead" class="w-3.5 h-3.5" />
                  <Mail v-else class="w-3.5 h-3.5" />
                  <span>{{ selectedNotice.isRead ? '标为未读' : '标为已读' }}</span>
                </button>
              </div>

              <!-- 标题与正文 -->
              <div class="space-y-2.5">
                <h3 class="text-base font-bold text-slate-900 leading-snug">
                  {{ selectedNotice.title }}
                </h3>
                <p class="text-xs sm:text-sm text-slate-700 leading-relaxed bg-slate-50/80 border border-slate-100 rounded-xl p-4">
                  {{ selectedNotice.content }}
                </p>
              </div>
            </div>

            <!-- 业务跳转动作 -->
            <div class="pt-6 mt-6 border-t border-slate-100 flex items-center justify-between gap-3">
              <span class="text-xs text-slate-400">
                {{ selectedNotice.isRead ? '状态：已阅读' : '状态：未读' }}
              </span>
              <NButton
                v-if="selectedNotice.targetUrl"
                type="primary"
                size="small"
                @click="handleGoTarget(selectedNotice)"
              >
                <span>前往关联页面查看</span>
                <template #icon><ArrowUpRight class="w-3.5 h-3.5" /></template>
              </NButton>
            </div>
          </template>

          <div v-else class="flex-1 flex flex-col items-center justify-center text-center py-10 space-y-2">
            <Bell class="w-8 h-8 text-slate-300" />
            <p class="text-xs text-slate-500">点击左侧任意消息，即可在此查阅完整通知与关联业务入口</p>
          </div>
        </div>

        <!-- 消息偏好设置直达卡片 -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5 flex items-center justify-between gap-4">
          <div class="space-y-0.5">
            <div class="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Settings class="w-3.5 h-3.5 text-slate-500" />
              <span>通知提醒偏好设置</span>
            </div>
            <p class="text-[11px] text-slate-500">管理邮件同步推送与夸夸卡即时弹窗提醒</p>
          </div>
          <router-link
            to="/profile"
            class="px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
          >
            去配置
          </router-link>
        </div>
      </aside>

    </div>

  </div>
</template>
