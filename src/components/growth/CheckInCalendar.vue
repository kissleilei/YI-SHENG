<script setup lang="ts">
/**
 * 签到日历（2026-12-21）
 * 展示当月签到表：真实签到日期高亮、今日标记、可切换月份查看历史。
 * 数据源统一来自 GrowthAccount.checkInDates（YYYY-MM-DD，本地时区），
 * 老数据由 api.getGrowthFor 从成长足迹回填，保证历史签到可见。
 */
import { ref, computed } from 'vue';
import { ChevronLeft, ChevronRight, Check, X } from 'lucide-vue-next';

const props = defineProps<{
  checkInDates: string[];
  continuousDays: number;
  isCheckedInToday: boolean;
}>();

const emit = defineEmits<{ (e: 'close'): void }>();

function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const today = new Date();
const todayKey = dateKey(today);
// 当前显示的年月（0 = 本月）
const viewYear = ref(today.getFullYear());
const viewMonth = ref(today.getMonth()); // 0-11

const monthTitle = computed(() => `${viewYear.value} 年 ${viewMonth.value + 1} 月`);

const signedSet = computed(() => new Set(props.checkInDates || []));

const weekHeaders = ['一', '二', '三', '四', '五', '六', '日'];

interface Cell {
  key: string;
  day: number;
  inMonth: boolean;
  signed: boolean;
  isToday: boolean;
  isFuture: boolean;
}

const cells = computed<Cell[]>(() => {
  const y = viewYear.value;
  const m = viewMonth.value;
  const first = new Date(y, m, 1);
  // 周一为一周起点：getDay() 0=周日 → 6；其余 1..6 → 0..5
  const leading = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const list: Cell[] = [];

  // 上月补位（灰色）
  const prevDays = new Date(y, m, 0).getDate();
  for (let i = 0; i < leading; i++) {
    const day = prevDays - leading + 1 + i;
    list.push({
      key: `prev-${day}`,
      day,
      inMonth: false,
      signed: false,
      isToday: false,
      isFuture: false
    });
  }

  // 本月
  for (let d = 1; d <= daysInMonth; d++) {
    const key = dateKey(new Date(y, m, d));
    list.push({
      key,
      day: d,
      inMonth: true,
      signed: signedSet.value.has(key),
      isToday: key === todayKey,
      isFuture: key > todayKey
    });
  }

  // 下月补位（灰色），补齐到 7 的整数倍
  const rest = (7 - (list.length % 7)) % 7;
  for (let d = 1; d <= rest; d++) {
    list.push({
      key: `next-${d}`,
      day: d,
      inMonth: false,
      signed: false,
      isToday: false,
      isFuture: false
    });
  }
  return list;
});

const monthSignedCount = computed(() => {
  const prefix = `${viewYear.value}-${String(viewMonth.value + 1).padStart(2, '0')}-`;
  return (props.checkInDates || []).filter(k => k.startsWith(prefix)).length;
});

function canGo(delta: number): boolean {
  const target = new Date(viewYear.value, viewMonth.value + delta, 1);
  const now = new Date(today.getFullYear(), today.getMonth(), 1);
  return target <= now;
}

function shiftMonth(delta: number) {
  if (!canGo(delta)) return;
  const d = new Date(viewYear.value, viewMonth.value + delta, 1);
  viewYear.value = d.getFullYear();
  viewMonth.value = d.getMonth();
}

function goToday() {
  viewYear.value = today.getFullYear();
  viewMonth.value = today.getMonth();
}
</script>

<template>
  <div class="block w-full bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden">
    <!-- 头部：紧凑单行 -->
    <div class="flex items-center justify-between gap-3 px-3.5 py-2.5 border-b border-slate-100 bg-gradient-to-r from-amber-50/70 to-white">
      <div class="flex items-center gap-2 min-w-0">
        <div class="w-6 h-6 rounded-lg bg-amber-100 flex items-center justify-center shrink-0">
          <Check class="w-3.5 h-3.5 text-amber-600" />
        </div>
        <h3 class="text-xs font-bold text-slate-900 whitespace-nowrap">我的签到日历</h3>
      </div>
      <button
        type="button"
        class="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
        title="关闭"
        @click="emit('close')"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>

    <div class="p-3">
      <!-- 年月切换 -->
      <div class="flex items-center justify-between mb-2">
        <button
          type="button"
          class="p-0.5 rounded-md text-slate-500 hover:text-amber-600 hover:bg-amber-50 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          :disabled="!canGo(-1)"
          title="上个月"
          @click="shiftMonth(-1)"
        >
          <ChevronLeft class="w-3.5 h-3.5" />
        </button>
        <div class="flex items-center gap-1.5">
          <span class="text-xs font-bold text-slate-800 tabular-nums">{{ monthTitle }}</span>
          <button
            v-if="viewYear !== today.getFullYear() || viewMonth !== today.getMonth()"
            type="button"
            class="text-[10px] text-blue-600 hover:underline cursor-pointer"
            @click="goToday"
          >回到本月</button>
        </div>
        <button
          type="button"
          class="p-0.5 rounded-md text-slate-500 hover:text-amber-600 hover:bg-amber-50 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          :disabled="!canGo(1)"
          title="下个月"
          @click="shiftMonth(1)"
        >
          <ChevronRight class="w-3.5 h-3.5" />
        </button>
      </div>

      <!-- 星期表头 -->
      <div class="grid grid-cols-7 gap-0.5 mb-0.5">
        <div
          v-for="w in weekHeaders"
          :key="w"
          class="text-center text-[10px] font-semibold text-slate-400 py-0.5"
        >{{ w }}</div>
      </div>

      <!-- 日期网格：固定小尺寸 -->
      <div class="grid grid-cols-7 gap-0.5">
        <div
          v-for="cell in cells"
          :key="cell.key"
          class="relative w-7 h-7 sm:w-8 sm:h-8 rounded-md flex items-center justify-center text-[11px] transition-colors"
          :class="[
            !cell.inMonth
              ? 'text-slate-300 bg-slate-50/50'
              : cell.signed
              ? 'bg-amber-100 text-amber-800 font-bold ring-1 ring-amber-300'
              : cell.isToday
              ? 'bg-blue-600 text-white font-bold shadow-sm shadow-blue-500/30'
              : cell.isFuture
              ? 'text-slate-300 bg-slate-50/60'
              : 'text-slate-600 hover:bg-slate-100'
          ]"
        >
          <span>{{ cell.day }}</span>
          <Check
            v-if="cell.inMonth && cell.signed"
            class="w-2 h-2 absolute bottom-0 right-0 text-amber-600"
          />
        </div>
      </div>

      <!-- 紧凑统计行 -->
      <div class="flex items-center justify-between gap-1 flex-nowrap mt-2.5 pt-2.5 border-t border-slate-100 text-[11px] whitespace-nowrap">
        <span class="text-slate-500">已签 <strong class="text-amber-600 tabular-nums">{{ monthSignedCount }}</strong> 天</span>
        <span class="text-slate-300">·</span>
        <span class="text-slate-500">连签 <strong class="text-blue-600 tabular-nums">{{ continuousDays }}</strong> 天</span>
        <span class="text-slate-300">·</span>
        <span :class="isCheckedInToday ? 'text-emerald-600' : 'text-slate-400'" class="font-semibold">
          {{ isCheckedInToday ? '今日已签' : '今日未签' }}
        </span>
      </div>
    </div>
  </div>
</template>
