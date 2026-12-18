<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useTimeFormat } from '@/composables/useTimeFormat';
import { NInput, NButton, NAvatar, NPopconfirm, useMessage } from 'naive-ui';
import { Trash2 } from 'lucide-vue-next';
import { useUserStore } from '@/stores/user';
import { useGrowthStore } from '@/stores/growth';
import { cultureApi } from '@/services/api';
import { scheduleCommunityPush } from '@/services/communitySync';
import type { Comment } from '@/types';

const props = defineProps<{
  postId: string;
  initialCount?: number;
}>();

const emit = defineEmits<{
  (e: 'added', count: number): void;
  (e: 'loaded', count: number): void;
  (e: 'removed', count: number): void;
}>();

const message = useMessage();
const { smartTime } = useTimeFormat();
const userStore = useUserStore();
const growthStore = useGrowthStore();

const newComment = ref('');
const comments = ref<Comment[]>([]);
const submitting = ref(false);
const deletingId = ref('');

/** 当前登录用户 id —— 只有作者本人的评论才显示删除入口 */
const currentUserId = computed(() => userStore.user?.id || '');
function isMine(c: Comment): boolean {
  return Boolean(currentUserId.value) && c.author?.id === currentUserId.value;
}

onMounted(async () => {
  comments.value = await cultureApi.getComments(props.postId);
  emit('loaded', comments.value.length);
});

async function handleSendComment() {
  const text = newComment.value.trim();
  if (!text || submitting.value) return;

  submitting.value = true;
  try {
    const active = userStore.user;
    const res = await cultureApi.addComment({
      postId: props.postId,
      content: text,
      author: active
        ? {
            id: active.id,
            name: active.name,
            avatar: active.avatar,
            department: active.department
          }
        : undefined
    });

    comments.value = res.comments;
    newComment.value = '';
    // 评论在共享 COMMENTS key 里，必须推送服务端，其他人才看得到（此前遗漏）
    scheduleCommunityPush();
    if (res.gainedPoints && res.gainedPoints > 0) {
      message.success(`评论发布成功，+${res.gainedPoints} 积分${res.gainedExp ? ` · +${res.gainedExp} 经验` : ''}`);
      void growthStore.loadGrowthData();
    } else if (res.gainedExp && res.gainedExp > 0) {
      message.success(`评论发布成功，+${res.gainedExp} 经验`);
      void growthStore.loadGrowthData();
    } else {
      message.success('评论探讨已发布');
    }
    emit('added', res.commentsCount);
  } finally {
    submitting.value = false;
  }
}

async function handleDeleteComment(comment: Comment) {
  if (!isMine(comment) || deletingId.value) return;
  deletingId.value = comment.id;
  try {
    const res = await cultureApi.deleteComment(props.postId, comment.id, currentUserId.value);
    comments.value = res.comments;
    scheduleCommunityPush();
    message.success('评论已删除');
    emit('removed', res.commentsCount);
  } catch (e: any) {
    message.error(e?.message || '删除失败，请重试');
  } finally {
    deletingId.value = '';
  }
}
</script>

<template>
  <div class="mt-3 pt-3 border-t border-slate-100 space-y-3 bg-slate-50/70 p-3 rounded-lg text-xs">
    <!-- 发表评论行 -->
    <div class="flex items-center gap-2">
      <NInput
        v-model:value="newComment"
        size="small"
        placeholder="友好交流，践行坦诚有爱..."
        @keydown.enter="handleSendComment"
      />
      <NButton
        type="primary"
        size="small"
        :disabled="!newComment.trim()"
        :loading="submitting"
        @click="handleSendComment"
      >
        探讨
      </NButton>
    </div>

    <!-- 评论列表 -->
    <div class="space-y-2 pt-1">
      <div
        v-for="c in comments"
        :key="c.id"
        class="flex items-start gap-2.5 p-2 bg-white rounded-md border border-slate-100"
      >
        <NAvatar round size="tiny" :src="c.author.avatar" />
        <div class="flex-1 min-w-0">
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-slate-800 truncate">{{ c.author.name }} ({{ c.author.department }})</span>
            <div class="flex items-center gap-1.5 shrink-0">
              <span class="text-[10px] text-slate-500">{{ smartTime(c.createdAt) }}</span>
              <NPopconfirm
                v-if="isMine(c)"
                :positive-text="'删除'"
                :negative-text="'取消'"
                @positive-click="handleDeleteComment(c)"
              >
                <template #trigger>
                  <NButton
                    size="tiny"
                    quaternary
                    type="error"
                    :disabled="deletingId === c.id"
                    :title="'删除我的评论'"
                    class="!px-1"
                  >
                    <template #icon><Trash2 class="w-3 h-3" /></template>
                  </NButton>
                </template>
                确定删除这条评论？删除后其他人也将看不到。
              </NPopconfirm>
            </div>
          </div>
          <p class="text-slate-700 mt-0.5 leading-relaxed">{{ c.content }}</p>
        </div>
      </div>
    </div>
  </div>
</template>
