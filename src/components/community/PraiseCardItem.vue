<script setup lang="ts">
import { NAvatar, NTag } from 'naive-ui';
import { useTimeFormat } from '@/composables/useTimeFormat';
import { Heart, Coins } from 'lucide-vue-next';
import { useFeedStore } from '@/stores/feed';
import { useCultureTheme } from '@/composables/useCultureTheme';
import type { PraiseCard } from '@/types';

const props = defineProps<{
  card: PraiseCard;
}>();

const emit = defineEmits<{
  (e: 'open', card: PraiseCard): void;
}>();

const feedStore = useFeedStore();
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

    <!-- 底部心意积分与点赞（2026-12-19：取消分享入口，放大点赞交互） -->
    <div class="flex items-center justify-between text-xs pt-2 border-t border-slate-200/60">
      <span class="inline-flex items-center gap-1 font-semibold text-amber-700 text-[11px]">
        <Coins class="w-3.5 h-3.5" />
        <span>心意赠礼: +{{ card.pointGift }} 积分</span>
      </span>

      <button
        type="button"
        class="like-btn group inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border transition-all cursor-pointer select-none"
        :class="card.isLiked
          ? 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100'
          : 'bg-white border-slate-200 text-slate-500 hover:border-rose-300 hover:text-rose-500 hover:bg-rose-50/60'"
        :title="card.isLiked ? '取消点赞' : '点赞致敬'"
        @click.stop="handleToggleLike"
      >
        <Heart
          class="w-[18px] h-[18px] transition-transform duration-150 group-hover:scale-110"
          :class="card.isLiked ? 'fill-rose-500 text-rose-500' : ''"
        />
        <span class="text-[13px] font-semibold tabular-nums">{{ card.likesCount }}</span>
      </button>
    </div>
  </div>
</template>

