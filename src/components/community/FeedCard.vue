<script setup lang="ts">
import { ref, computed } from 'vue';
import { useTimeFormat } from '@/composables/useTimeFormat';
import {
  NCard,
  NAvatar,
  NTag,
  NButton,
  NImage,
  NImageGroup,
  NModal,
  NRadioGroup,
  NRadio,
  NPopconfirm,
  useMessage
} from 'naive-ui';
import { MessageSquare, Bookmark, Share2, ShieldAlert, Trash2, Hash } from 'lucide-vue-next';
import { useFeedStore } from '@/stores/feed';
import { useGrowthStore } from '@/stores/growth';
import { useUserStore } from '@/stores/user';
import { useConfigStore } from '@/stores/config';
import { useIamStore } from '@/stores/iam';
import type { Post } from '@/types';
import LikeButton from './LikeButton.vue';
import CommentPanel from './CommentPanel.vue';
import { renderEmojiHtml } from '@/utils/emojiRender';

const props = defineProps<{
  post: Post;
}>();

const feedStore = useFeedStore();
const userStore = useUserStore();
const configStore = useConfigStore();
const message = useMessage();
const growthStore = useGrowthStore();
const { smartTime } = useTimeFormat();

const isAuthorEquipped = computed(() => {
  return (
    (props.post.author.id === userStore.user?.id && !!userStore.equippedBadge) ||
    props.post.author.level >= 5
  );
});
const iamStore = useIamStore();

/**
 * 是否 AI 生成内容（2026-12-10）：
 * 优先看数据标记；没有标记时按「作者是否在当前组织目录里」判定——
 * 目录里的真人员工发的动态不加标，演示/系统生成的内容加 AI 标。
 */
const isAiGenerated = computed(() => {
  if (props.post.origin === 'AI') return true;
  if (props.post.origin === 'STAFF') return false;
  const authorId = props.post.author?.id || '';
  if (!authorId) return true;
  return !iamStore.members.some(m => m.id === authorId);
});

const authorBadgeName = computed(() => {
  if (props.post.author.id === userStore.user?.id) {
    return userStore.equippedBadge || '极致创新践行者';
  }
  return '卓越先锋';
});

const canDeleteSelf = computed(() => {
  return props.post.author.id === userStore.user?.id;
});

const showComments = ref(false);
const isReportModalOpen = ref(false);
const reportReason = ref('广告或垃圾信息');
const reportDetail = ref(''); // 举报原因为“其他”时的补充说明

// 点赞冷却机制：点赞后 1 分钟内不可取消（防误触/刷赞）
const LIKE_COOLDOWN_MS = 60 * 1000;
function likeTimeKey(): string {
  const uid = userStore.user?.id || '';
  return `yisheng_like_time:${uid}:${props.post.id}`;
}
async function handleToggleLike() {
  const willCancel = props.post.isLiked; // 当前已赞 -> 本次是取消
  if (willCancel) {
    const likedAt = Number(localStorage.getItem(likeTimeKey()) || 0);
    if (likedAt && Date.now() - likedAt < LIKE_COOLDOWN_MS) {
      message.info('你对作者的鼓励正在奔赴途中，请稍等～');
      return;
    }
    // 超过 1 分钟，允许取消并清除时间戳
    localStorage.removeItem(likeTimeKey());
  } else {
    // 新点赞：记录时间戳
    localStorage.setItem(likeTimeKey(), String(Date.now()));
  }
  const res = await feedStore.toggleLikePost(props.post.id);
  // 2026-12-17：点赞实时反馈——拿到真实发放的积分即时提示并刷新成长数据
  // 2026-12-18：当日满 5 个赞额外 +10 经验，一并提示
  const parts: string[] = [];
  if (res.gainedPoints && res.gainedPoints > 0) parts.push(`+${res.gainedPoints} 积分`);
  if ((res as any).gainedExp && (res as any).gainedExp > 0) parts.push(`+${(res as any).gainedExp} 经验`);
  if (parts.length) {
    message.success(`点赞成功，${parts.join(' · ')}`);
    void growthStore.loadGrowthData();
  }
}

async function handleToggleCollect() {
  const res = await feedStore.toggleCollectPost(props.post.id);
  message.success(res.isCollected ? '已收藏动态' : '已取消收藏');
}

async function handleShare() {
  const shareText = `[翼声 · ${props.post.topic}] ${props.post.author.name}：${props.post.content.slice(0, 80)}`;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(shareText);
    }
  } catch {
    // Fallback silent ignore
  }
  message.info('动态内容与分享链接已复制到剪贴板');
}

function handleConfirmReport() {
  const reason = reportReason.value;
  const detail = reportDetail.value.trim();
  if (reason === '其他' && !detail) {
    message.warning('选择“其他”时请填写具体情况说明'); return;
  }
  if (detail.length > 200) { message.warning('情况说明请控制在 200 字以内'); return; }
  isReportModalOpen.value = false;
  configStore.addAuditLog(
    '收到社区动态举报',
    `${props.post.author.name} 的动态（${reason}${detail ? `：${detail}` : ''}）`
  );
  message.success('已提交违规举报，运营团队将在24小时内审核处理');
  reportDetail.value = '';
}

async function handleDeleteOwnPost() {
  await feedStore.deletePost(props.post.id);
  message.success('已删除该条动态');
}

function handleCommentAdded(nextCount: number) {
  const target = feedStore.posts.find(p => p.id === props.post.id);
  if (target) {
    target.commentsCount = nextCount;
  }
}
/** 自己的评论被删除后同步评论数（2026-12-14） */
function handleCommentRemoved(nextCount: number) {
  const target = feedStore.posts.find(p => p.id === props.post.id);
  if (target) {
    target.commentsCount = nextCount;
  }
}
/** 评论列表加载后，用真实条数校正显示（修复 mock 写死数字与实际不符） */
function handleCommentsLoaded(realCount: number) {
  const target = feedStore.posts.find(p => p.id === props.post.id);
  if (target && target.commentsCount !== realCount) {
    target.commentsCount = realCount;
  }
}
</script>

<template>
  <NCard size="small" :bordered="true" class="shadow-xs hover:border-slate-300 transition-all">
    <!-- 作者信息与所属频道 -->
    <div class="flex items-center justify-between mb-3 gap-2">
      <div class="flex items-center gap-3 min-w-0">
        <div class="relative shrink-0">
          <NAvatar
            round
            size="medium"
            :src="post.author.avatar"
            class="transition-all"
            :class="isAuthorEquipped ? 'ring-2 ring-amber-400 ring-offset-1 border-2 border-amber-300' : 'border border-slate-200'"
          />
          <span
            v-if="isAuthorEquipped"
            class="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-gradient-to-r from-amber-500 to-orange-500 rounded-full border border-white flex items-center justify-center text-[8px] text-white font-bold shadow-2xs"
            title="已激活成就光环"
          >
            ★
          </span>
        </div>
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span
              class="text-xs font-bold text-slate-900"
              :title="isAiGenerated ? '该内容为 AI 生成的演示内容，非真人发布' : ''"
            >
              {{ post.author.name }}<span v-if="isAiGenerated" class="text-violet-500 font-semibold">-AI</span>
            </span>
            <NTag size="tiny" type="info" :bordered="false" round>
              Lv.{{ post.author.level }}
            </NTag>
            <NTag v-if="isAuthorEquipped" size="tiny" type="warning" :bordered="false" round class="font-medium text-[10px]">
              {{ authorBadgeName }}
            </NTag>
            <NTag v-if="post.isTop" size="tiny" type="error" :bordered="false" round>
              置顶
            </NTag>
          </div>
          <!-- 纯净元数据 -->
          <div class="flex items-center gap-1.5 text-[11px] text-slate-600 mt-0.5 flex-wrap">
            <span>{{ post.author.department }}</span>
            <span>·</span>
            <span>{{ post.author.jobTitle }}</span>
            <span>·</span>
            <span>{{ smartTime(post.createdAt) }}</span>
          </div>
        </div>
      </div>

      <!-- 频道徽标 (区分于底部的 #标签，点击可按频道筛选) -->
      <button
        type="button"
        @click="feedStore.selectChannel(post.topic)"
        class="px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold transition-colors shrink-0 cursor-pointer"
        title="点击按此频道筛选"
      >
        {{ post.topic }}
      </button>
    </div>

    <!-- 动态正文 -->
    <p v-if="post.content" class="text-xs text-slate-800 leading-relaxed mb-3" v-html="renderEmojiHtml(post.content)"></p>

    <!-- 图片矩阵 (支持单图大图及多图自适应网格) -->
    <div v-if="post.images && post.images.length > 0" class="mb-3">
      <NImageGroup>
        <div
          class="grid gap-2"
          :class="[
            post.images.length === 1 ? 'grid-cols-1 max-w-md' :
            post.images.length === 2 || post.images.length === 4 ? 'grid-cols-2' :
            'grid-cols-2 sm:grid-cols-3'
          ]"
        >
          <div
            v-for="(img, idx) in post.images"
            :key="idx"
            class="rounded-lg overflow-hidden border border-slate-200 bg-slate-100"
            :class="post.images.length === 1 ? 'h-56' : 'h-36 sm:h-40'"
          >
            <img
              :src="img"
              :alt="`动态配图 ${idx + 1}`"
              class="w-full h-full object-cover block"
              loading="lazy"
            />
          </div>
        </div>
      </NImageGroup>
    </div>

    <!-- #号识别出来的标签（可点击按标签筛选） -->
    <div v-if="post.tags && post.tags.length > 0" class="flex flex-wrap items-center gap-1.5 mb-3">
      <button
        v-for="tg in post.tags"
        :key="tg"
        type="button"
        @click="feedStore.selectTag(tg)"
        class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer"
        :class="feedStore.selectedTag === tg
          ? 'bg-blue-600 text-white'
          : 'bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-blue-700'"
      >
        <Hash class="w-3 h-3" />
        <span>{{ tg }}</span>
      </button>
    </div>

    <!-- 统一交互组件栏 (点赞、评论、收藏、分享、删除/举报)：小屏允许换行，避免左右两组挤爆 -->
    <div class="flex flex-wrap items-center justify-between gap-y-1.5 pt-2.5 border-t border-slate-100 text-xs text-slate-600">
      <div class="flex items-center gap-4">
        <LikeButton
          :is-liked="post.isLiked"
          :count="post.likesCount"
          @toggle="handleToggleLike"
        />

        <NButton
          text
          size="small"
          @click="showComments = !showComments"
        >
          <template #icon>
            <MessageSquare class="w-3.5 h-3.5" />
          </template>
          <span class="tabular-nums ml-1">{{ post.commentsCount }}</span>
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
          <span class="ml-1">{{ post.isCollected ? '已收藏' : '收藏' }}</span>
        </NButton>
      </div>

      <div class="flex items-center gap-3">
        <NButton text size="small" @click="handleShare">
          <template #icon><Share2 class="w-3.5 h-3.5" /></template>
          <span>分享</span>
        </NButton>

        <NPopconfirm
          v-if="canDeleteSelf"
          positive-text="确认删除"
          negative-text="取消"
          @positive-click="handleDeleteOwnPost"
        >
          <template #trigger>
            <NButton text size="small" type="default">
              <template #icon><Trash2 class="w-3.5 h-3.5 text-slate-500" /></template>
              <span class="text-slate-600">删除</span>
            </NButton>
          </template>
          确定要删除这条自己发布的动态吗？
        </NPopconfirm>

        <NButton text size="small" type="default" @click="isReportModalOpen = true">
          <template #icon><ShieldAlert class="w-3.5 h-3.5 text-slate-600" /></template>
          <span class="text-slate-600">举报</span>
        </NButton>
      </div>
    </div>

    <!-- 评论区 -->
    <CommentPanel
      v-if="showComments"
      :post-id="post.id"
      :initial-count="post.commentsCount"
      @added="handleCommentAdded"
      @removed="handleCommentRemoved"
      @loaded="handleCommentsLoaded"
    />

    <!-- 举报违规动态 Modal -->
    <NModal
      v-model:show="isReportModalOpen"
      preset="card"
      title="动态内容违规举报"
      style="width: 420px; max-width: 95vw;"
    >
      <div class="space-y-4 text-xs">
        <div class="text-slate-600 leading-relaxed">
          请选择举报原因，平台倡导积极向上、坦诚有爱的企业文化氛围：
        </div>

        <NRadioGroup v-model:value="reportReason">
          <div class="space-y-2">
            <NRadio value="广告或垃圾信息">广告营销或刷屏垃圾信息</NRadio>
            <NRadio value="不友善或言语攻击">不友善攻击、泄露他人隐私</NRadio>
            <NRadio value="违背企业核心价值观">违反廉洁红线或企业合规制度</NRadio>
            <NRadio value="其他">其他（请说明具体情况）</NRadio>
          </div>
        </NRadioGroup>

        <div v-if="reportReason === '其他'" class="space-y-1.5">
          <div class="text-slate-600">情况说明 <span class="text-rose-600">*</span></div>
          <NInput
            v-model:value="reportDetail"
            type="textarea"
            size="small"
            :rows="3"
            maxlength="200"
            show-count
            placeholder="请具体描述遇到的问题，便于运营团队核实处理"
          />
        </div>

        <div class="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
          <NButton size="small" @click="isReportModalOpen = false">取消</NButton>
          <NButton size="small" type="error" @click="handleConfirmReport">确认提交</NButton>
        </div>
      </div>
    </NModal>
  </NCard>
</template>
