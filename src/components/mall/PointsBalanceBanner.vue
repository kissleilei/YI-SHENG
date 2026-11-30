<script setup lang="ts">
import { ShoppingBag, Coins, HelpCircle, ArrowUpRight, Sparkles } from 'lucide-vue-next';

interface DiscountInfo {
  rate: number;
  label: string;
  nextTierLevel: number | null;
  nextTierLabel: string | null;
}

defineProps<{
  balance: number;
  totalEarned: number;
  totalSpent: number;
  level: number;
  discountInfo: DiscountInfo;
  affordableCount: number;
}>();

const emit = defineEmits<{
  (e: 'openRules'): void;
}>();
</script>

<template>
  <section
    class="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
  >
    <!-- 左侧：权益说明与规则导引 -->
    <div class="space-y-2.5 flex-1 min-w-0">
      <div class="flex flex-wrap items-center gap-2.5">
        <div class="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center shrink-0">
          <ShoppingBag class="w-4 h-4 text-amber-600" />
        </div>
        <h2 class="text-lg font-bold text-slate-900 tracking-tight">
          企业内部福利兑换中心
        </h2>
        <span class="text-slate-300" aria-hidden="true">·</span>
        <span class="inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
          <Sparkles class="w-3.5 h-3.5" />
          <span>Lv.{{ level }} 当前享 {{ discountInfo.label }}</span>
        </span>
      </div>

      <p class="text-xs text-slate-600 max-w-2xl leading-relaxed">
        完成文化任务、每日签到与同侪致谢所获得的积分，可直接兑换带薪充电假、错峰下班特权、办公装备及园区消费券。兑换仅扣减可用积分，绝不影响个人成长等级。
        <span v-if="discountInfo.nextTierLevel" class="text-slate-500">
          升级至 Lv.{{ discountInfo.nextTierLevel }} 可解锁{{ discountInfo.nextTierLabel }}。
        </span>
      </p>

      <div class="flex flex-wrap items-center gap-3 pt-1 text-xs">
        <button
          type="button"
          @click="emit('openRules')"
          class="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-blue-700 transition-colors cursor-pointer"
        >
          <HelpCircle class="w-3.5 h-3.5" />
          <span>积分规则与赚取攻略</span>
        </button>
        <span class="text-slate-300" aria-hidden="true">·</span>
        <router-link
          to="/growth?section=tasks"
          class="inline-flex items-center gap-1 font-semibold text-blue-700 hover:text-blue-800 transition-colors group"
        >
          <span>做任务加速赚积分</span>
          <ArrowUpRight class="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </router-link>
      </div>
    </div>

    <!-- 右侧：高对比度积分余额主视觉面板 -->
    <div
      class="relative overflow-hidden rounded-2xl bg-slate-900 text-white p-4 sm:p-5 lg:min-w-[340px] shrink-0 border border-slate-800"
    >
      <!-- 克制的几何纹理背景 -->
      <svg
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 w-full h-full opacity-[0.07]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id="mall-balance-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="currentColor" stroke-width="0.75" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#mall-balance-grid)" />
      </svg>

      <div class="relative space-y-3.5">
        <div class="flex items-start justify-between gap-4">
          <div>
            <span class="text-[11px] font-medium text-slate-400 tracking-wide block">
              可用福利积分余额
            </span>
            <div class="mt-1 flex items-baseline gap-1.5">
              <span class="text-3xl font-bold tracking-tight text-amber-300 tabular-nums">
                {{ balance.toLocaleString() }}
              </span>
              <span class="text-xs font-semibold text-amber-200/80">分</span>
            </div>
          </div>

          <div class="w-10 h-10 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center text-amber-300 shrink-0">
            <Coins class="w-5 h-5" />
          </div>
        </div>

        <div class="pt-3 border-t border-white/10 grid grid-cols-3 gap-3 text-[11px]">
          <div>
            <span class="text-slate-400 block">当前可兑</span>
            <span class="mt-0.5 font-bold text-white tabular-nums block">
              {{ affordableCount }} 项福利
            </span>
          </div>
          <div>
            <span class="text-slate-400 block">累计赚取</span>
            <span class="mt-0.5 font-bold text-emerald-300 tabular-nums block">
              +{{ totalEarned.toLocaleString() }}
            </span>
          </div>
          <div>
            <span class="text-slate-400 block">已兑消耗</span>
            <span class="mt-0.5 font-bold text-slate-200 tabular-nums block">
              {{ totalSpent.toLocaleString() }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
