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
  <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
    <!-- 头部 -->
    <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-amber-50/70 to-white">
      <div class="flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
          <Check class="w-[18px] h-[18px] text-amber-600" />
        </div>
        <div>
          <h3 class="text-sm font-bold text-slate-900">我的签到日历</h3>
          <p class="text-[11px] text-slate-500 mt-0.5">橙色日期为实际签到，可切换月份查看历史</p>
        </div>
      </div>
      <button
        type="button"
        class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
        title="关闭"
        @click="emit('close')"
      >
        <X class="w-4 h-4" />
      </button>
    </div>

    <div class="p-5 flex flex-col lg:flex-row gap-5">
      <!-- 左侧：日历主体 -->
      <div class="flex-1 min-w-0">
        <!-- 年月切换 -->
        <div class="flex items-center justify-between mb-3">
          <button
            type="button"
            class="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:border-amber-300 hover:text-amber-600 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            :disabled="!canGo(-1)"
            title="上个月"
            @click="shiftMonth(-1)"
          >
            <ChevronLeft class="w-4 h-4" />
          </button>
          <div class="flex items-center gap-2">
            <span class="text-sm font-bold text-slate-900 tabular-nums">{{ monthTitle }}</span>
            <button
              v-if="viewYear !== today.getFullYear() || viewMonth !== today.getMonth()"
              type="button"
              class="text-[11px] text-blue-600 hover:underline cursor-pointer"
              @click="goToday"
            >回到本月</button>
          </div>
          <button
            type="button"
            class="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:border-amber-300 hover:text-amber-600 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            :disabled="!canGo(1)"
            title="下个月"
            @click="shiftMonth(1)"
          >
            <ChevronRight class="w-4 h-4" />
          </button>
        </div>

        <!-- 星期表头 -->
        <div class="grid grid-cols-7 gap-1 mb-1">
          <div
            v-for="w in weekHeaders"
            :key="w"
            class="text-center text-[11px] font-semibold text-slate-400 py-1"
          >{{ w }}</div>
        </div>

        <!-- 日期网格 -->
        <div class="grid grid-cols-7 gap-1">
          <div
            v-for="cell in cells"
            :key="cell.key"
            class="relative aspect-square rounded-lg flex items-center justify-center text-xs transition-colors"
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
              class="w-2.5 h-2.5 absolute bottom-0.5 right-0.5 text-amber-600"
            />
            <span
              v-else-if="cell.inMonth && cell.isToday"
              class="absolute bottom-0.5 text-[8px] text-white/90"
            >今</span>
          </div>
        </div>

        <!-- 图例 -->
        <div class="flex items-center gap-4 mt-3 text-[11px] text-slate-500">
          <span class="inline-flex items-center gap-1.5">
            <span class="w-3 h-3 rounded bg-amber-100 ring-1 ring-amber-300" /> 已签到
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="w-3 h-3 rounded bg-blue-600" /> 今天
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="w-3 h-3 rounded bg-slate-100" /> 未签到
          </span>
        </div>
      </div>

      <!-- 右侧：本月统计 -->
      <div class="lg:w-44 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-100 pt-4 lg:pt-0 lg:pl-5 flex lg:flex-col gap-4 justify-around">
        <div>
          <div class="text-[11px] text-slate-500">本月签到</div>
          <div class="mt-0.5 text-2xl font-extrabold text-amber-600 tabular-nums">
            {{ monthSignedCount }} <span class="text-xs font-semibold text-slate-500">天</span>
          </div>
        </div>
        <div>
          <div class="text-[11px] text-slate-500">当前连续</div>
          <div class="mt-0.5 text-2xl font-extrabold text-blue-600 tabular-nums">
            {{ continuousDays }} <span class="text-xs font-semibold text-slate-500">天</span>
          </div>
        </div>
        <div>
          <div class="text-[11px] text-slate-500">今日状态</div>
          <div class="mt-1" :class="isCheckedInToday ? 'text-emerald-600' : 'text-slate-500'">
            <span class="inline-flex items-center gap-1 text-xs font-bold">
              <Check v-if="isCheckedInToday" class="w-3.5 h-3.5" />
              {{ isCheckedInToday ? '已签到' : '未签到' }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
