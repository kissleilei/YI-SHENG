<script setup lang="ts">
import { NCard, NAvatar, NTag, NButton, useMessage } from 'naive-ui';
import { useTimeFormat } from '@/composables/useTimeFormat';
import { Heart, Coins, Share2, Sparkles } from 'lucide-vue-next';
import { useFeedStore } from '@/stores/feed';
import { useCultureTheme } from '@/composables/useCultureTheme';
import type { PraiseCard } from '@/types';

const props = defineProps<{
  card: PraiseCard;
}>();

const emit = defineEmits<{
  (e: 'share', card: PraiseCard): void;
  (e: 'open', card: PraiseCard): void;
}>();

const feedStore = useFeedStore();
const message = useMessage();
const { smartTime } = useTimeFormat();
const { getValueTagType, getCardThemeClass } = useCultureTheme();

async function handleToggleLike() {
  // 修复（2026-12-01）：toggleLikePraise 是 async，原实现没 await，
  // message 读到的是点击前的旧 isLiked，导致提示与操作相反。
  // 用服务端返回的权威状态 res.isLiked 判断。
  const res = await feedStore.toggleLikePraise(props.card.id);
  // 不弹全局 toast（连点会堆叠）；卡片点赞图标变色即为反馈
}
</script>

<template>
  <div 
    class="rounded-xl border p-4 shadow-xs transition-all relative overflow-hidden flex flex-col justify-between space-y-3 group hover:shadow-md cursor-pointer" @click="emit('open', card)"
    :class="getCardThemeClass(card.cardTheme)"
  >
    <!-- 装饰性信笺底纹印章 -->
    <div class="absolute -right-3 -bottom-3 w-20 h-20 rounded-full border border-current opacity-5 pointer-events-none" />

    <div class="space-y-2.5">
      <!-- 头部价值观标签与时间 -->
      <div class="flex items-center justify-between">
        <NTag :type="getValueTagType(card.valueTag)" size="small" round :bordered="false">
          #{{ card.valueTag }}
        </NTag>
        <span class="text-[10px] text-slate-600">{{ smartTime(card.createdAt) }}</span>
      </div>

      <!-- 致谢双方头像对视 -->
      <div class="flex items-center gap-2.5">
        <div class="flex items-center -space-x-2">
          <NAvatar round size="small" :src="card.sender.avatar" class="border-2 border-white shadow-xs" />
          <NAvatar round size="small" :src="card.recipient.avatar" class="border-2 border-white shadow-xs" />
        </div>
        <div class="text-xs text-slate-800 leading-tight">
          <span class="font-bold text-slate-900">{{ card.sender.name }}</span>
          <span class="text-slate-600 px-1">致谢</span>
          <span class="font-bold text-slate-900">{{ card.recipient.name }}</span>
          <div class="text-[10px] text-slate-600 truncate mt-0.5">
            {{ card.recipient.department }}
          </div>
        </div>
      </div>

      <!-- 感谢卡留言 (信笺质感) -->
      <div class="p-3 bg-white/90 rounded-lg border border-white/80 text-xs text-slate-700 leading-relaxed italic shadow-2xs">
        “{{ card.message }}”
      </div>
    </div>

    <!-- 底部心意积分、点赞与分享海报按钮 -->
    <div class="flex items-center justify-between text-xs pt-2 border-t border-slate-200/60">
      <span class="inline-flex items-center gap-1 font-semibold text-amber-700 text-[11px]">
        <Coins class="w-3.5 h-3.5" />
        <span>心意赠礼: +{{ card.pointGift }} 积分</span>
      </span>

      <div class="flex items-center gap-1.5">
        <NButton
          class="no-ring-btn"
          size="tiny"
          quaternary
          @click.stop="emit('share', card)"
          title="生成企业微信/飞书分享卡片"
        >
          <template #icon><Share2 class="w-3 h-3" /></template>
          分享
        </NButton>

        <NButton
          class="no-ring-btn"
          size="tiny"
          quaternary
          :type="card.isLiked ? 'error' : 'default'"
          @click.stop="handleToggleLike"
        >
          <template #icon>
            <Heart class="w-3 h-3" :class="card.isLiked ? 'fill-rose-500' : ''" />
          </template>
          <span class="tabular-nums">{{ card.likesCount }}</span>
        </NButton>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 彻底去掉分享/点赞按钮的"印圈"：quaternary 静态无框，但 hover/focus 会显浅灰底，
   这里强制所有状态背景透明，只留图标与数字 */
:deep(.no-ring-btn),
:deep(.no-ring-btn:hover),
:deep(.no-ring-btn:focus),
:deep(.no-ring-btn:active) {
  background-color: transparent !important;
  box-shadow: none !important;
  --n-color: transparent !important;
  --n-color-hover: transparent !important;
  --n-color-focus: transparent !important;
  --n-color-pressed: transparent !important;
}
</style>
