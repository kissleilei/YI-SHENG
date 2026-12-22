<script setup lang="ts">
import { ref } from 'vue';
import { useTimeFormat } from '@/composables/useTimeFormat';
import { 
  NCard, 
  NAvatar, 
  NTag, 
  NButton, 
  NSpace, 
  NImage, 
  NImageGroup, 
  NInput,
  useMessage 
} from 'naive-ui';
import { Heart, MessageSquare, Bookmark, Share2 } from 'lucide-vue-next';
import { useFeedStore } from '@/stores/feed';
import type { Post } from '@/types';
import { renderEmojiHtml } from '@/utils/emojiRender';

const props = defineProps<{
  post: Post;
}>();

const feedStore = useFeedStore();
const message = useMessage();
const { smartTime } = useTimeFormat();
const showCommentInput = ref(false);
const commentContent = ref('');

function handleToggleLike() {
  feedStore.toggleLikePost(props.post.id);
}

function handleToggleCollect() {
  feedStore.toggleCollectPost(props.post.id);
  message.success(props.post.isCollected ? '已收藏该动态' : '已取消收藏');
}

function handleShare() {
  message.info('已复制动态链接至剪贴板');
}

function submitComment() {
  if (!commentContent.value.trim()) return;
  props.post.commentsCount += 1;
  commentContent.value = '';
  showCommentInput.value = false;
  message.success('评论发表成功');
}
</script>

<template>
  <NCard size="small" :bordered="true" class="shadow-xs hover:border-slate-300 transition-all">
    <!-- 作者信息 -->
    <div class="flex items-center justify-between mb-3">
      <div class="flex items-center gap-3">
        <NAvatar
          round
          size="medium"
          :src="post.author.avatar"
          class="border border-slate-200"
        />
        <div>
          <div class="flex items-center gap-2">
            <span class="text-xs font-bold text-slate-900">{{ post.author.name }}</span>
            <NTag size="tiny" type="info" :bordered="false" round>
              Lv.{{ post.author.level }}
            </NTag>
            <NTag v-if="post.isTop" size="tiny" type="error" :bordered="false" round>
              置顶
            </NTag>
          </div>
          <!-- 纯净元数据 -->
          <div class="flex items-center gap-2 text-[11px] text-slate-600 mt-0.5">
            <span>{{ post.author.department }}</span>
            <span>·</span>
            <span>{{ post.author.jobTitle }}</span>
            <span>·</span>
            <span>{{ smartTime(post.createdAt) }}</span>
          </div>
        </div>
      </div>

      <NTag size="small" type="primary" :bordered="false">
        #{{ post.topic }}
      </NTag>
    </div>

    <!-- 动态正文 -->
    <p class="text-xs text-slate-800 leading-relaxed mb-3" v-html="renderEmojiHtml(post.content)"></p>

    <!-- 图片矩阵 -->
    <div v-if="post.images && post.images.length > 0" class="mb-3">
      <NImageGroup>
        <div class="grid grid-cols-2 gap-2">
          <div 
            v-for="(img, idx) in post.images" 
            :key="idx" 
            class="h-40 rounded-lg overflow-hidden border border-slate-200"
          >
            <NImage
              :src="img"
              object-fit="cover"
              class="w-full h-full"
            />
          </div>
        </div>
      </NImageGroup>
    </div>

    <!-- 标签 -->
    <div v-if="post.tags && post.tags.length > 0" class="flex flex-wrap items-center gap-1.5 mb-3">
      <NTag
        v-for="tg in post.tags"
        :key="tg"
        size="tiny"
        :bordered="false"
        type="default"
      >
        #{{ tg }}
      </NTag>
    </div>

    <!-- 交互操作栏：小屏允许换行 -->
    <div class="flex flex-wrap items-center justify-between gap-y-1.5 pt-2.5 border-t border-slate-100 text-xs text-slate-600">
      <div class="flex items-center gap-4">
        <NButton
          text
          size="small"
          :type="post.isLiked ? 'error' : 'default'"
          @click="handleToggleLike"
        >
          <template #icon>
            <Heart class="w-3.5 h-3.5" :class="post.isLiked ? 'fill-rose-500' : ''" />
          </template>
          <span class="tabular-nums">{{ post.likesCount }}</span>
        </NButton>

        <NButton
          text
          size="small"
          @click="showCommentInput = !showCommentInput"
        >
          <template #icon>
            <MessageSquare class="w-3.5 h-3.5" />
          </template>
          <span class="tabular-nums">{{ post.commentsCount }}</span>
        </NButton>

        <NButton
          text
          size="small"
          :type="post.isCollected ? 'warning' : 'default'"
          @click="handleToggleCollect"
        >
          <template #icon>
            <Bookmark class="w-3.5 h-3.5" :class="post.isCollected ? 'fill-amber-500' : ''" />
          </template>
          <span>{{ post.isCollected ? '已收藏' : '收藏' }}</span>
        </NButton>
      </div>

      <NButton text size="small" @click="handleShare">
        <template #icon>
          <Share2 class="w-3.5 h-3.5" />
        </template>
        <span>分享</span>
      </NButton>
    </div>

    <!-- 简易内嵌评论输入区 -->
    <div v-if="showCommentInput" class="mt-3 pt-3 border-t border-slate-100 flex items-center gap-2">
      <NInput
        v-model:value="commentContent"
        size="small"
        placeholder="探讨交流，践行坦诚有爱..."
      />
      <NButton type="primary" size="small" @click="submitComment">
        发表
      </NButton>
    </div>
  </NCard>
</template>
