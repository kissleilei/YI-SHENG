<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { NInput, NButton, NAvatar, useMessage } from 'naive-ui';
import { useUserStore } from '@/stores/user';
import { cultureApi } from '@/services/api';
import type { Comment } from '@/types';

const props = defineProps<{
  postId: string;
  initialCount?: number;
}>();

const emit = defineEmits<{
  (e: 'added', count: number): void;
  (e: 'loaded', count: number): void;
}>();

const message = useMessage();
const userStore = useUserStore();

const newComment = ref('');
const comments = ref<Comment[]>([]);
const submitting = ref(false);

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
    message.success('评论探讨已发布');
    emit('added', res.commentsCount);
  } finally {
    submitting.value = false;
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
            <span class="text-[10px] text-slate-500 shrink-0">{{ c.createdAt }}</span>
          </div>
          <p class="text-slate-700 mt-0.5 leading-relaxed">{{ c.content }}</p>
        </div>
      </div>
    </div>
  </div>
</template>
