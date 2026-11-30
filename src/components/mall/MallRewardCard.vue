<script setup lang="ts">
import { ref, computed } from 'vue';
import type { MallItem } from '@/types';
import {
  Bookmark,
  Coffee,
  Car,
  Clock,
  Ticket,
  Gift,
  ArrowRight
} from 'lucide-vue-next';

const props = defineProps<{
  item: MallItem;
  discountedPrice: number;
  userBalance: number;
  discountRate: number;
  isWishlisted: boolean;
}>();

const emit = defineEmits<{
  (e: 'exchange', item: MallItem): void;
  (e: 'toggleWishlist', item: MallItem): void;
}>();

const imageBroken = ref(false);

const isOutOfStock = computed(() => props.item.stock <= 0);
const canRedeem = computed(() => !isOutOfStock.value && props.userBalance >= props.discountedPrice);
const missingPoints = computed(() => Math.max(0, props.discountedPrice - props.userBalance));
const progressRatio = computed(() => {
  if (props.discountedPrice <= 0) return 1;
  return Math.min(1, Math.max(0, props.userBalance / props.discountedPrice));
});

const savedByDiscount = computed(() => Math.max(0, props.item.points - props.discountedPrice));

const categoryLabel = computed(() => {
  switch (props.item.category) {
    case 'BENEFIT':
      return '弹性特权';
    case 'OFFICE':
      return '办公装备';
    case 'CULTURE_GIFT':
      return '文化定制';
    default:
      return '园区电子券';
  }
});

const deliveryLabel = computed(() => {
  if (props.item.deliveryType === 'HR_APPROVAL') return 'HR线上确认';
  if (props.item.deliveryType === 'INSTANT_COUPON') return '卡包即时发放';
  return '驿站扫码自提';
});

const voucherIcon = computed(() => {
  if (props.item.title.includes('停车')) return Car;
  if (props.item.title.includes('咖啡')) return Coffee;
  if (props.item.title.includes('下班') || props.item.title.includes('假')) return Clock;
  return Ticket;
});
</script>

<template>
  <article
    class="bg-white rounded-2xl border overflow-hidden flex flex-col justify-between group transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-14px_rgba(15,23,42,0.14)]"
    :class="isWishlisted
      ? 'border-blue-400 ring-1 ring-blue-100'
      : 'border-slate-200 hover:border-slate-300'"
  >
    <!-- 主体展示内容 -->
    <div class="flex-1 flex flex-col">
      <!-- 视觉展示区：实体摄影图 或 建筑感电子凭证 -->
      <div class="h-48 w-full overflow-hidden bg-slate-100 relative shrink-0">
        <img
          v-if="item.image && !imageBroken"
          :src="item.image"
          :alt="item.title"
          referrerPolicy="no-referrer"
          @error="imageBroken = true"
          class="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />

        <!-- 电子特权券或降级占位视觉 -->
        <div
          v-else
          class="w-full h-full relative flex flex-col items-center justify-center p-5 text-center transition-transform duration-300 ease-out group-hover:scale-[1.02]"
          :class="item.category === 'BENEFIT'
            ? 'bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 text-white'
            : 'bg-gradient-to-br from-amber-50/90 via-stone-50 to-slate-100 text-slate-900'"
        >
          <svg
            aria-hidden="true"
            class="pointer-events-none absolute inset-0 w-full h-full opacity-[0.09]"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern :id="`grid-${item.id}`" width="18" height="18" patternUnits="userSpaceOnUse">
                <path d="M 18 0 L 0 0 0 18" fill="none" stroke="currentColor" stroke-width="0.6" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" :fill="`url(#grid-${item.id})`" />
          </svg>

          <div
            class="relative w-12 h-12 rounded-2xl flex items-center justify-center mb-2.5 transition-transform duration-200 group-hover:scale-105"
            :class="item.category === 'BENEFIT'
              ? 'bg-white/10 text-amber-300 border border-white/15'
              : 'bg-white text-amber-600 border border-amber-200/80 shadow-xs'"
          >
            <component :is="voucherIcon" class="w-6 h-6" />
          </div>
          <span class="relative text-xs font-bold tracking-wide">
            {{ item.highlight || categoryLabel }}
          </span>
          <span
            class="relative text-[11px] mt-0.5"
            :class="item.category === 'BENEFIT' ? 'text-slate-300' : 'text-slate-500'"
          >
            {{ deliveryLabel }}
          </span>
        </div>

        <!-- 已兑罄遮罩提示 -->
        <div
          v-if="isOutOfStock"
          class="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center"
        >
          <span class="px-3 py-1 rounded-lg bg-slate-950/80 text-white text-xs font-semibold tracking-wide">
            已兑罄 · 补货中
          </span>
        </div>

        <!-- 稀缺余量轻提示（最多 1 个角标，不堆叠） -->
        <span
          v-else-if="item.stock <= 5"
          class="absolute top-2.5 left-2.5 px-2 py-1 rounded-lg bg-slate-900/75 text-amber-200 text-[11px] font-semibold tabular-nums backdrop-blur-xs"
        >
          仅余 {{ item.stock }} 份
        </span>

        <!-- 设为心愿快捷交互按钮 -->
        <button
          type="button"
          @click.stop="emit('toggleWishlist', item)"
          :title="isWishlisted ? '当前心愿目标' : '设为兑换心愿'"
          class="group/wish absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold backdrop-blur-xs transition-all duration-150 cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          :class="isWishlisted
            ? 'bg-blue-700 text-white shadow-xs'
            : 'bg-white/92 text-slate-700 hover:bg-white hover:text-blue-700'"
        >
          <Bookmark
            class="w-3 h-3 transition-transform duration-150 group-hover/wish:scale-110"
            :class="isWishlisted ? 'fill-white' : ''"
          />
          <span>{{ isWishlisted ? '心愿中' : '设为心愿' }}</span>
        </button>
      </div>

      <!-- 卡片正文：无框元信息 · 标题 · 描述 · 价格基线对齐 -->
      <div class="p-4 flex-1 flex flex-col">
        <div class="text-[11px] text-slate-500 flex items-center gap-1.5 truncate">
          <span class="font-semibold text-blue-700">{{ categoryLabel }}</span>
          <span aria-hidden="true">·</span>
          <span>{{ deliveryLabel }}</span>
          <template v-if="item.highlight">
            <span aria-hidden="true">·</span>
            <span class="text-amber-700 font-medium truncate">{{ item.highlight }}</span>
          </template>
        </div>

        <h3
          class="mt-1.5 text-[15px] font-bold text-slate-900 line-clamp-1 transition-colors duration-200 group-hover:text-blue-700"
        >
          {{ item.title }}
        </h3>

        <p class="mt-1 text-xs text-slate-500 line-clamp-2 leading-relaxed min-h-[2.25rem]">
          {{ item.desc }}
        </p>

        <!-- 价格与库存基线对齐 -->
        <div class="mt-auto pt-3 border-t border-slate-100 flex items-baseline justify-between gap-2">
          <div class="flex items-baseline gap-1.5 min-w-0">
            <span class="text-lg font-bold text-slate-900 tabular-nums leading-none">
              {{ discountedPrice.toLocaleString() }}
            </span>
            <span class="text-xs font-semibold text-amber-700">积分</span>
            <span
              v-if="discountRate < 1 && savedByDiscount > 0"
              class="text-[11px] text-slate-400 line-through tabular-nums ml-0.5"
            >
              {{ item.points }}
            </span>
          </div>

          <span class="text-[11px] text-slate-400 tabular-nums shrink-0">
            余 {{ item.stock }} · 已兑 {{ item.salesCount }}
          </span>
        </div>
      </div>
    </div>

    <!-- 底部兑换操作区：带悬停动效的主兑换按钮 -->
    <div class="px-4 pb-4 pt-0.5">
      <button
        v-if="canRedeem"
        type="button"
        @click="emit('exchange', item)"
        class="group/btn relative w-full h-10 rounded-xl overflow-hidden bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors duration-200 ease-out active:scale-[0.98] shadow-[0_2px_8px_-2px_rgba(15,23,42,0.22)] hover:shadow-[0_10px_20px_-8px_rgba(29,78,216,0.45)]"
      >
        <!-- 纯合成层高光扫掠动效 -->
        <span
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 -translate-x-full group-hover/btn:translate-x-full transition-transform duration-500 ease-out bg-gradient-to-r from-transparent via-white/20 to-transparent"
        />
        <Gift class="relative w-3.5 h-3.5 transition-transform duration-200 group-hover/btn:-rotate-12 group-hover/btn:scale-110" />
        <span class="relative">立即兑换福利</span>
        <ArrowRight class="relative w-3.5 h-3.5 opacity-80 transition-all duration-200 group-hover/btn:translate-x-1 group-hover/btn:opacity-100" />
      </button>

      <button
        v-else-if="!isOutOfStock"
        type="button"
        disabled
        class="relative w-full h-10 rounded-xl overflow-hidden bg-slate-100 text-slate-500 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-not-allowed border border-slate-200/80"
      >
        <span
          aria-hidden="true"
          class="pointer-events-none absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600/45 origin-left transition-transform duration-300"
          :style="{ transform: `scaleX(${progressRatio})` }"
        />
        <span class="tabular-nums">还差 {{ missingPoints.toLocaleString() }} 分可兑</span>
      </button>

      <button
        v-else
        type="button"
        disabled
        class="w-full h-10 rounded-xl bg-slate-100 text-slate-400 text-xs font-semibold flex items-center justify-center cursor-not-allowed border border-slate-200/60"
      >
        <span>已兑罄，等待补货</span>
      </button>
    </div>
  </article>
</template>
