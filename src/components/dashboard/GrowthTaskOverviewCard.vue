<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useGrowthStore } from '@/stores/growth';
import { ChevronRight, Target } from 'lucide-vue-next';

const router = useRouter();
const growthStore = useGrowthStore();

const RADIUS = 34;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

// 1. 成长等级经验进度
const expPercentage = computed(() => growthStore.expProgressPercentage || 0);

const expDashOffset = computed(() => {
  return CIRCUMFERENCE * (1 - Math.min(100, Math.max(0, expPercentage.value)) / 100);
});

const remainingExp = computed(() => {
  if (!growthStore.growth) return 0;
  return Math.max(0, growthStore.growth.nextLevelExp - growthStore.growth.currentExp);
});

// 2. 任务完成率统计
const totalTasksCount = computed(() => growthStore.tasks.length);

const doneTasksCount = computed(() => {
  return growthStore.tasks.filter(t => t.status === 'DONE').length;
});

const claimableTasksCount = computed(() => {
  return growthStore.tasks.filter(t => t.status === 'CLAIMABLE').length;
});

const taskCompletionRate = computed(() => {
  if (!totalTasksCount.value) return 0;
  return Math.round((doneTasksCount.value / totalTasksCount.value) * 100);
});

const taskDashOffset = computed(() => {
  return CIRCUMFERENCE * (1 - Math.min(100, Math.max(0, taskCompletionRate.value)) / 100);
});

function goToTaskCenter() {
  router.push({ path: '/growth', query: { section: 'tasks' } });
}
</script>

<template>
  <section
    @click="goToTaskCenter"
    role="button"
    tabindex="0"
    @keydown.enter="goToTaskCenter"
    class="bg-white rounded-2xl border border-slate-200 hover:border-blue-300 hover:shadow-xs transition-all cursor-pointer group overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
  >
    <!-- 顶部标题与跳转指引 -->
    <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <Target class="w-4 h-4 text-blue-700" />
        <h3 class="text-sm font-bold text-slate-900">成长与任务概览</h3>
      </div>

      <span class="text-xs font-medium text-blue-700 inline-flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
        <span>前往任务中心</span>
        <ChevronRight class="w-3.5 h-3.5" />
      </span>
    </div>

    <!-- 双 SVG 环形进度展示 -->
    <div class="p-5 grid grid-cols-2 gap-4">

      <!-- 左环：等级成长进度 -->
      <div class="flex flex-col items-center text-center space-y-2.5">
        <div class="relative w-[88px] h-[88px] flex items-center justify-center">
          <svg class="w-full h-full -rotate-90" viewBox="0 0 88 88" aria-hidden="true">
            <circle
              cx="44"
              cy="44"
              :r="RADIUS"
              fill="none"
              stroke="#f1f5f9"
              stroke-width="8"
            />
            <circle
              cx="44"
              cy="44"
              :r="RADIUS"
              fill="none"
              stroke="#1d4ed8"
              stroke-width="8"
              stroke-linecap="round"
              :stroke-dasharray="CIRCUMFERENCE"
              :stroke-dashoffset="expDashOffset"
              class="transition-all duration-700 ease-out"
            />
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center">
            <span class="text-base font-bold text-slate-900 tabular-nums leading-none">
              {{ expPercentage }}%
            </span>
            <span class="text-[10px] font-semibold text-blue-700 mt-1 tabular-nums">
              Lv.{{ growthStore.growth?.level || 4 }}
            </span>
          </div>
        </div>

        <div class="space-y-0.5">
          <div class="text-xs font-bold text-slate-800">当前成长进度</div>
          <div class="text-[11px] text-slate-500 tabular-nums">
            距下级还需 {{ remainingExp }} EXP
          </div>
        </div>
      </div>

      <!-- 右环：任务完成率 -->
      <div class="flex flex-col items-center text-center space-y-2.5 border-l border-slate-100 pl-2">
        <div class="relative w-[88px] h-[88px] flex items-center justify-center">
          <svg class="w-full h-full -rotate-90" viewBox="0 0 88 88" aria-hidden="true">
            <circle
              cx="44"
              cy="44"
              :r="RADIUS"
              fill="none"
              stroke="#f1f5f9"
              stroke-width="8"
            />
            <circle
              cx="44"
              cy="44"
              :r="RADIUS"
              fill="none"
              stroke="#10b981"
              stroke-width="8"
              stroke-linecap="round"
              :stroke-dasharray="CIRCUMFERENCE"
              :stroke-dashoffset="taskDashOffset"
              class="transition-all duration-700 ease-out"
            />
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center">
            <span class="text-base font-bold text-slate-900 tabular-nums leading-none">
              {{ taskCompletionRate }}%
            </span>
            <span class="text-[10px] font-medium text-emerald-700 mt-1 tabular-nums">
              {{ doneTasksCount }} / {{ totalTasksCount }} 项
            </span>
          </div>
        </div>

        <div class="space-y-0.5">
          <div class="text-xs font-bold text-slate-800">任务完成率</div>
          <div
            class="text-[11px] tabular-nums"
            :class="claimableTasksCount > 0 ? 'text-amber-700 font-semibold' : 'text-slate-500'"
          >
            {{ claimableTasksCount > 0 ? `${claimableTasksCount} 项奖励待领取` : '保持日常文化践行' }}
          </div>
        </div>
      </div>

    </div>

    <!-- 底部轻提示条 -->
    <div class="px-5 py-2.5 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
      <span>点击卡片直达任务中心领取经验与积分</span>
      <span class="font-semibold text-blue-700 group-hover:underline">立即查看</span>
    </div>
  </section>
</template>
