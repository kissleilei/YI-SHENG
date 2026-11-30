<script setup lang="ts">
import { NCard, NAvatar, NTag, NButton, useMessage } from 'naive-ui';
import { Heart, Coins, Share2, Sparkles } from 'lucide-vue-next';
import { useFeedStore } from '@/stores/feed';
import { useCultureTheme } from '@/composables/useCultureTheme';
import type { PraiseCard } from '@/types';

const props = defineProps<{
  card: PraiseCard;
}>();

const emit = defineEmits<{
  (e: 'share', card: PraiseCard): void;
}>();

const feedStore = useFeedStore();
const message = useMessage();
const { getValueTagType, getCardThemeClass } = useCultureTheme();

function handleToggleLike() {
  feedStore.toggleLikePraise(props.card.id);
  message.success(props.card.isLiked ? '为这份真诚致谢点赞！' : '已取消点赞');
}
</script>

<template>
  <div 
    class="rounded-xl border p-4 shadow-xs transition-all relative overflow-hidden flex flex-col justify-between space-y-3 group hover:shadow-md"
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
        <span class="text-[10px] text-slate-600">{{ card.createdAt }}</span>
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
          size="tiny"
          secondary
          @click="emit('share', card)"
          title="生成企业微信/飞书分享卡片"
        >
          <template #icon><Share2 class="w-3 h-3" /></template>
          分享
        </NButton>

        <NButton
          size="tiny"
          secondary
          :type="card.isLiked ? 'error' : 'default'"
          @click="handleToggleLike"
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
