<script setup lang="ts">
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { NSkeleton, NButton } from 'naive-ui';
import { useFeedStore } from '@/stores/feed';
import { useAdminOpsStore } from '@/stores/adminOps';
import { useIamStore } from '@/stores/iam';
import { useGrowthStore } from '@/stores/growth';
import {
  TrendingUp,
  RefreshCw,
  AlertTriangle,
  ArrowRight,
  Clock,
  ShieldAlert,
  Users,
  FileText,
  Sparkles,
  UserPlus,
  ChevronRight
} from 'lucide-vue-next';

const router = useRouter();
const feedStore = useFeedStore();
const adminOps = useAdminOpsStore();
const iamStore = useIamStore();
const growthStore = useGrowthStore();

const rangeMode = ref<'7D' | '30D' | 'QTD'>('30D');
function setRangeMode(v: any) { rangeMode.value = v; }
const isLoading = ref(false);
const hasLoadError = ref(false);
const hoveredDayIndex = ref<number | null>(null);
const hoveredTopicId = ref<string | null>(null);

function handleRefreshDashboard() {
  isLoading.value = true;
  hasLoadError.value = false;
  setTimeout(() => {
    isLoading.value = false;
  }, 320);
}

const activeSeries = computed(() => {
  const list = adminOps.thirtyDaySeries;
  if (rangeMode.value === '7D') return list.slice(-7);
  if (rangeMode.value === 'QTD') return list;
  return list;
});

const latestPoint = computed(() => activeSeries.value[activeSeries.value.length - 1]);

const kpiCards = computed(() => {
  const dau = latestPoint.value?.dau ?? 1380;
  const mau = 2140;
  const stickiness = ((dau / mau) * 100).toFixed(1);
  const dailyPosts = latestPoint.value?.posts ?? 134;

  return [
    {
      label: 'DAU / MAU（活跃粘性）',
      value: `${dau.toLocaleString()} / ${mau.toLocaleString()}`,
      subValue: `粘性比 ${stickiness}%`,
      mom: '+8.4%',
      yoy: '+24.2%',
      positive: true,
      icon: Users
    },
    {
      label: '新增注册用户',
      value: rangeMode.value === '7D' ? '42' : '168',
      subValue: '转正入职同步率 100%',
      mom: '+12.0%',
      yoy: '+19.5%',
      positive: true,
      icon: UserPlus
    },
    {
      label: '日发帖量（UGC 生产）',
      value: `${dailyPosts}`,
      subValue: `社区累计 ${feedStore.posts.length} 篇`,
      mom: '+6.3%',
      yoy: '+31.0%',
      positive: true,
      icon: FileText
    },
    {
      label: '整体互动率（赞/评/藏/转）',
      value: '34.8%',
      subValue: '人均互动 5.2 次/日',
      mom: '+2.1%',
      yoy: '+9.4%',
      positive: true,
      icon: Sparkles
    },
    {
      label: '次日 / 7日留存率',
      value: '78.4% / 61.2%',
      subValue: '较上月基准稳步提升',
      mom: '+1.6%',
      yoy: '+5.8%',
      positive: true,
      icon: TrendingUp
    }
  ];
});

// 社区健康度指标
const healthMetrics = computed(() => {
  const pendingCount = adminOps.pendingModerationCount;
  const totalMod = adminOps.moderationQueue.length || 1;
  const deletedOrBanned = adminOps.moderationQueue.filter(
    m => m.status === 'DELETED' || m.status === 'BANNED'
  ).length;
  const violationRate = Number((((deletedOrBanned + 2) / (totalMod + 40)) * 100).toFixed(2));
  const pendingOrders = growthStore.allOrders.filter(o => o.status === 'PENDING_DELIVERY').length;

  return {
    pendingCount,
    slaAvgMins: 11.4,
    slaTargetMins: 15,
    violationRate,
    violationThreshold: 4.5,
    pendingOrders
  };
});

// SVG 双轴折线图坐标计算 (ViewBox 680 x 230)
const chartGeometry = computed(() => {
  const data = activeSeries.value;
  const width = 680;
  const height = 230;
  const padL = 44;
  const padR = 44;
  const padT = 18;
  const padB = 32;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const dauVals = data.map(d => d.dau);
  const postVals = data.map(d => d.posts);
  const minDau = Math.min(...dauVals) - 80;
  const maxDau = Math.max(...dauVals) + 80;
  const minPost = Math.max(0, Math.min(...postVals) - 15);
  const maxPost = Math.max(...postVals) + 15;

  const pts = data.map((d, idx) => {
    const x = data.length === 1 ? padL + plotW / 2 : padL + (idx / (data.length - 1)) * plotW;
    const yDau = padT + plotH - ((d.dau - minDau) / Math.max(1, maxDau - minDau)) * plotH;
    const yPost = padT + plotH - ((d.posts - minPost) / Math.max(1, maxPost - minPost)) * plotH;
    return { ...d, idx, x, yDau, yPost };
  });

  const dauLine = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yDau.toFixed(1)}`).join(' ');
  const postLine = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yPost.toFixed(1)}`).join(' ');
  const dauArea = pts.length
    ? `${dauLine} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
    : '';

  return { width, height, padL, padR, padT, padB, plotH, minDau, maxDau, minPost, maxPost, pts, dauLine, postLine, dauArea };
});

// 热门话题流量分布饼图（Donut SVG）
const topicDistribution = computed(() => {
  const colors = ['#1D4ED8', '#0F172A', '#0284C7', '#059669', '#D97706', '#64748B'];
  const totalPosts = adminOps.topics.reduce((s, t) => s + t.postCount, 0) || 1;
  let accPct = 0;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;

  return adminOps.topics.map((t, idx) => {
    const share = t.postCount / totalPosts;
    const dashLen = share * circumference;
    const dashOffset = -accPct * circumference;
    accPct += share;
    return {
      id: t.id,
      name: t.name,
      postCount: t.postCount,
      pct: (share * 100).toFixed(1),
      color: colors[idx % colors.length],
      dashArray: `${dashLen.toFixed(2)} ${circumference.toFixed(2)}`,
      dashOffset: dashOffset.toFixed(2)
    };
  });
});

// 高潜创作者榜单
const topCreators = computed(() => {
  return iamStore.members
    .map(m => {
      const gov = adminOps.getUserGov(m.id);
      const dynamicScore = gov.postsCount * 12 + gov.commentsCount * 3 + (gov.creditScore >= 95 ? 40 : 0);
      return {
        id: m.id,
        name: m.name,
        avatar: m.avatar,
        department: m.department,
        postsCount: gov.postsCount,
        commentsCount: gov.commentsCount,
        certification: gov.certification,
        tags: gov.tags,
        score: dynamicScore
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
});
</script>

<template>
  <div class="space-y-5">
    <!-- 顶部控制栏 -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h1 class="text-lg font-bold text-slate-900 tracking-tight">社区运营数据驾驶舱</h1>
        <p class="text-xs text-slate-500 mt-0.5">
          实时监控全员活跃趋势、内容产能、安全审核 SLA 及创作者生态健康度
        </p>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <div class="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200/80 text-xs">
          <button
            v-for="opt in [
              { key: '7D', label: '近 7 日' },
              { key: '30D', label: '近 30 日' },
              { key: 'QTD', label: '本季度' }
            ]"
            :key="opt.key"
            type="button"
            @click="setRangeMode(opt.key)"
            class="px-3 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap"
            :class="rangeMode === opt.key ? 'bg-white text-slate-900 font-semibold shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
          >
            {{ opt.label }}
          </button>
        </div>

        <button
          type="button"
          @click="handleRefreshDashboard"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
        >
          <RefreshCw class="w-3.5 h-3.5 text-slate-500" :class="isLoading ? 'animate-spin' : ''" />
          <span>刷新指标</span>
        </button>
      </div>
    </div>

    <!-- 错误边界容错态 -->
    <div
      v-if="hasLoadError"
      class="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-3"
    >
      <AlertTriangle class="w-8 h-8 text-rose-500 mx-auto" />
      <div class="text-sm font-bold text-slate-900">数据指标拉取失败</div>
      <p class="text-xs text-slate-500">请检查数据聚合服务连通性后重试</p>
      <NButton size="small" type="primary" @click="handleRefreshDashboard">重新加载</NButton>
    </div>

    <!-- 骨架屏 Loading 态 -->
    <template v-else-if="isLoading">
      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div v-for="i in 5" :key="i" class="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
          <NSkeleton text style="width: 55%" />
          <NSkeleton text style="width: 75%; height: 24px" />
          <NSkeleton text style="width: 65%" />
        </div>
      </div>
      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <NSkeleton text style="width: 30%" />
        <NSkeleton style="height: 220px" />
      </div>
    </template>

    <template v-else>
      <!-- 1. 核心 KPI 指标卡 -->
      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div
          v-for="kpi in kpiCards"
          :key="kpi.label"
          class="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between space-y-3 hover:border-slate-300 transition-colors"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-medium text-slate-500 truncate">{{ kpi.label }}</span>
            <component :is="kpi.icon" class="w-4 h-4 text-slate-400 shrink-0" />
          </div>

          <div>
            <div class="text-xl font-bold text-slate-900 tracking-tight tabular-nums">
              {{ kpi.value }}
            </div>
            <div class="text-[11px] text-slate-500 mt-0.5 tabular-nums">{{ kpi.subValue }}</div>
          </div>

          <div class="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] tabular-nums">
            <span class="text-emerald-700 font-semibold inline-flex items-center gap-0.5">
              <TrendingUp class="w-3 h-3" />
              环比 {{ kpi.mom }}
            </span>
            <span class="text-slate-500">同比 {{ kpi.yoy }}</span>
          </div>
        </div>
      </div>

      <!-- 2. 社区健康度实时监控条 -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div class="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-4">
          <div class="space-y-1">
            <div class="text-xs font-medium text-slate-500">待审核内容积压量</div>
            <div class="flex items-baseline gap-2">
              <span
                class="text-2xl font-bold tabular-nums"
                :class="healthMetrics.pendingCount >= 5 ? 'text-rose-600' : 'text-slate-900'"
              >
                {{ healthMetrics.pendingCount }} 条
              </span>
              <span class="text-[11px] font-semibold" :class="healthMetrics.pendingCount >= 5 ? 'text-rose-600' : 'text-emerald-700'">
                {{ healthMetrics.pendingCount >= 5 ? '需优先清理' : '队列负荷正常' }}
              </span>
            </div>
            <div class="text-[11px] text-slate-400">含先审后发 · AI 初筛 · 用户举报池</div>
          </div>
          <button
            type="button"
            @click="router.push('/admin/moderation')"
            class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
          >
            <span>进入审队列</span>
            <ArrowRight class="w-3.5 h-3.5" />
          </button>
        </div>

        <div class="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-4">
          <div class="space-y-1">
            <div class="text-xs font-medium text-slate-500">举报处理平均时长（SLA）</div>
            <div class="flex items-baseline gap-2">
              <span class="text-2xl font-bold text-slate-900 tabular-nums">
                {{ healthMetrics.slaAvgMins }} 分钟
              </span>
              <span class="text-[11px] font-semibold text-emerald-700">
                低于 {{ healthMetrics.slaTargetMins }}m 红线
              </span>
            </div>
            <div class="text-[11px] text-slate-400">近 24h 极速响应达标率 96.8%</div>
          </div>
          <div class="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
            <Clock class="w-5 h-5" />
          </div>
        </div>

        <div
          @click="router.push({ path: '/admin/moderation', query: { queue: 'USER_REPORT' } })"
          class="bg-white rounded-xl border border-slate-200 hover:border-slate-300 p-4 flex items-center justify-between gap-4 cursor-pointer transition-colors group"
        >
          <div class="space-y-1">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-medium text-slate-500">违规内容占比预警</span>
            </div>
            <div class="flex items-baseline gap-2">
              <span
                class="text-2xl font-bold tabular-nums"
                :class="healthMetrics.violationRate > healthMetrics.violationThreshold ? 'text-rose-600' : 'text-amber-700'"
              >
                {{ healthMetrics.violationRate }}%
              </span>
              <span class="text-[11px] text-slate-500 tabular-nums">
                警戒线 {{ healthMetrics.violationThreshold }}%
              </span>
            </div>
            <div class="text-[11px] text-slate-400 flex items-center gap-1.5">
              <span>灰产引流与刷屏 · 待核销 {{ healthMetrics.pendingOrders }} 笔</span>
              <span class="text-blue-700 font-semibold group-hover:underline inline-flex items-center gap-0.5">
                进入举报池
                <ArrowRight class="w-3 h-3" />
              </span>
            </div>
          </div>
          <div class="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 group-hover:bg-amber-100 flex items-center justify-center shrink-0 transition-colors">
            <ShieldAlert class="w-5 h-5" />
          </div>
        </div>
      </div>

      <!-- 3. 数据可视化区：近 30 天双轴折线图 + 热门话题分布 -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <!-- 双轴折线图 -->
        <div class="lg:col-span-8 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-bold text-slate-900">活跃用户 (DAU) 与内容生产双轴趋势</h2>
              <p class="text-[11px] text-slate-500 mt-0.5">移动鼠标查看每日精准活跃人数与日发帖量</p>
            </div>
            <div class="flex items-center gap-4 text-[11px] font-medium">
              <span class="inline-flex items-center gap-1.5 text-slate-700">
                <span class="w-3 h-0.5 bg-blue-700 inline-block" />
                日活跃 DAU (左轴)
              </span>
              <span class="inline-flex items-center gap-1.5 text-slate-700">
                <span class="w-3 h-0.5 bg-amber-600 border-b border-dashed border-amber-600 inline-block" />
                日发帖量 (右轴)
              </span>
            </div>
          </div>

          <div class="relative w-full">
            <svg
              :viewBox="`0 0 ${chartGeometry.width} ${chartGeometry.height}`"
              class="w-full h-60 overflow-visible select-none"
              @mouseleave="hoveredDayIndex = null"
            >
              <defs>
                <linearGradient id="dauAreaFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#1D4ED8" stop-opacity="0.16" />
                  <stop offset="100%" stop-color="#1D4ED8" stop-opacity="0" />
                </linearGradient>
              </defs>

              <!-- 水平辅助线 -->
              <g v-for="step in 4" :key="step">
                <line
                  :x1="chartGeometry.padL"
                  :x2="chartGeometry.width - chartGeometry.padR"
                  :y1="chartGeometry.padT + ((step - 1) / 3) * chartGeometry.plotH"
                  :y2="chartGeometry.padT + ((step - 1) / 3) * chartGeometry.plotH"
                  stroke="#E2E8F0"
                  stroke-dasharray="3 3"
                />
                <text
                  :x="chartGeometry.padL - 8"
                  :y="chartGeometry.padT + ((step - 1) / 3) * chartGeometry.plotH + 3"
                  text-anchor="end"
                  class="fill-slate-400 text-[10px] font-mono"
                >
                  {{
                    Math.round(
                      chartGeometry.maxDau -
                        ((step - 1) / 3) * (chartGeometry.maxDau - chartGeometry.minDau)
                    )
                  }}
                </text>
                <text
                  :x="chartGeometry.width - chartGeometry.padR + 8"
                  :y="chartGeometry.padT + ((step - 1) / 3) * chartGeometry.plotH + 3"
                  text-anchor="start"
                  class="fill-amber-700 text-[10px] font-mono"
                >
                  {{
                    Math.round(
                      chartGeometry.maxPost -
                        ((step - 1) / 3) * (chartGeometry.maxPost - chartGeometry.minPost)
                    )
                  }}
                </text>
              </g>

              <!-- 面积与曲线 -->
              <path :d="chartGeometry.dauArea" fill="url(#dauAreaFill)" />
              <path :d="chartGeometry.dauLine" fill="none" stroke="#1D4ED8" stroke-width="2.2" stroke-linejoin="round" />
              <path
                :d="chartGeometry.postLine"
                fill="none"
                stroke="#D97706"
                stroke-width="2"
                stroke-dasharray="5 3"
                stroke-linejoin="round"
              />

              <!-- X 轴日期标签（间隔抽样避免拥挤） -->
              <template v-for="(pt, i) in chartGeometry.pts" :key="pt.date">
                <text
                  v-if="i === 0 || i === chartGeometry.pts.length - 1 || i % Math.max(1, Math.floor(chartGeometry.pts.length / 6)) === 0"
                  :x="pt.x"
                  :y="chartGeometry.height - 8"
                  text-anchor="middle"
                  class="fill-slate-400 text-[10px] font-mono"
                >
                  {{ pt.date }}
                </text>
              </template>

              <!-- 交互感应热区与准星 -->
              <g v-for="pt in chartGeometry.pts" :key="`hover_${pt.idx}`">
                <line
                  v-if="hoveredDayIndex === pt.idx"
                  :x1="pt.x"
                  :x2="pt.x"
                  :y1="chartGeometry.padT"
                  :y2="chartGeometry.padT + chartGeometry.plotH"
                  stroke="#94A3B8"
                  stroke-dasharray="2 2"
                />
                <circle
                  v-if="hoveredDayIndex === pt.idx"
                  :cx="pt.x"
                  :cy="pt.yDau"
                  r="4.5"
                  fill="#1D4ED8"
                  stroke="#FFFFFF"
                  stroke-width="2"
                />
                <circle
                  v-if="hoveredDayIndex === pt.idx"
                  :cx="pt.x"
                  :cy="pt.yPost"
                  r="4.5"
                  fill="#D97706"
                  stroke="#FFFFFF"
                  stroke-width="2"
                />
                <rect
                  :x="pt.x - 12"
                  :y="chartGeometry.padT"
                  width="24"
                  :height="chartGeometry.plotH"
                  fill="transparent"
                  class="cursor-crosshair"
                  @mouseenter="hoveredDayIndex = pt.idx"
                />
              </g>
            </svg>

            <!-- 悬浮读数面板 -->
            <div
              v-if="hoveredDayIndex !== null && chartGeometry.pts[hoveredDayIndex]"
              class="mt-2 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] flex flex-wrap items-center justify-between gap-4 tabular-nums"
            >
              <span class="font-mono font-semibold">{{ chartGeometry.pts[hoveredDayIndex].date }}</span>
              <span>DAU：<strong class="text-blue-300">{{ chartGeometry.pts[hoveredDayIndex].dau }}</strong> 人</span>
              <span>日发帖：<strong class="text-amber-300">{{ chartGeometry.pts[hoveredDayIndex].posts }}</strong> 篇</span>
              <span>全站互动：<strong class="text-emerald-300">{{ chartGeometry.pts[hoveredDayIndex].interactions }}</strong> 次</span>
            </div>
          </div>
        </div>

        <!-- 热门话题流量分布饼图 -->
        <div class="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between space-y-4">
          <div>
            <h2 class="text-sm font-bold text-slate-900">热门话题 / 板块流量分布</h2>
            <p class="text-[11px] text-slate-500 mt-0.5">点击扇区或图例下钻筛选对应话题内容</p>
          </div>

          <div class="flex items-center justify-center py-2">
            <div class="relative w-36 h-36">
              <svg viewBox="0 0 140 140" class="w-full h-full -rotate-90">
                <circle
                  v-for="seg in topicDistribution"
                  :key="seg.id"
                  cx="70"
                  cy="70"
                  r="54"
                  fill="none"
                  :stroke="seg.color"
                  :stroke-width="hoveredTopicId === seg.id ? 18 : 14"
                  :stroke-dasharray="seg.dashArray"
                  :stroke-dashoffset="seg.dashOffset"
                  class="transition-all duration-150 cursor-pointer"
                  @mouseenter="hoveredTopicId = seg.id"
                  @mouseleave="hoveredTopicId = null"
                  @click="router.push({ path: '/admin/content', query: { topic: seg.name } })"
                />
              </svg>
              <div class="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span class="text-[10px] text-slate-400">总话题内容</span>
                <span class="text-base font-bold text-slate-900 tabular-nums">
                  {{ adminOps.topics.reduce((s, t) => s + t.postCount, 0) }}
                </span>
              </div>
            </div>
          </div>

          <div class="space-y-1.5 text-xs">
            <div
              v-for="seg in topicDistribution"
              :key="seg.id"
              @mouseenter="hoveredTopicId = seg.id"
              @mouseleave="hoveredTopicId = null"
              @click="router.push({ path: '/admin/content', query: { topic: seg.name } })"
              class="flex items-center justify-between px-2 py-1.5 rounded-md transition-colors cursor-pointer group"
              :class="hoveredTopicId === seg.id ? 'bg-slate-100/90' : 'hover:bg-slate-50'"
            >
              <span class="flex items-center gap-2 text-slate-700 font-medium group-hover:text-blue-700 transition-colors">
                <span class="w-2.5 h-2.5 rounded-xs shrink-0" :style="{ backgroundColor: seg.color }" />
                <span>{{ seg.name }}</span>
              </span>
              <span class="text-slate-500 tabular-nums inline-flex items-center gap-1">
                <span>{{ seg.postCount }} 篇 · <strong class="text-slate-900">{{ seg.pct }}%</strong></span>
                <ChevronRight class="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600 transition-colors" />
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- 4. 高潜创作者榜单 -->
      <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 class="text-sm font-bold text-slate-900">高潜创作者与 KOL 影响力榜单</h2>
            <p class="text-[11px] text-slate-500 mt-0.5">点击任意创作者行可直接呼出 360° 用户画像与治理抽屉</p>
          </div>
          <button
            type="button"
            @click="router.push('/admin/users')"
            class="text-xs font-semibold text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>进入用户与创作者中心</span>
            <ArrowRight class="w-3.5 h-3.5" />
          </button>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="bg-slate-50 text-slate-500 border-b border-slate-100">
              <tr>
                <th class="px-5 py-2.5 font-semibold">排名</th>
                <th class="px-5 py-2.5 font-semibold">创作者</th>
                <th class="px-5 py-2.5 font-semibold">官方认证 & 标签</th>
                <th class="px-5 py-2.5 font-semibold text-right">发帖量</th>
                <th class="px-5 py-2.5 font-semibold text-right">评论互动</th>
                <th class="px-5 py-2.5 font-semibold text-right">创作者指数</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr
                v-for="(creator, idx) in topCreators"
                :key="creator.id"
                @click="adminOps.openUserInspector(creator.id)"
                class="hover:bg-slate-50/90 transition-colors cursor-pointer group"
              >
                <td class="px-5 py-3 font-mono font-bold tabular-nums" :class="idx < 3 ? 'text-blue-700' : 'text-slate-400'">
                  0{{ idx + 1 }}
                </td>
                <td class="px-5 py-3">
                  <div class="flex items-center gap-2.5">
                    <img :src="creator.avatar" :alt="creator.name" class="w-7 h-7 rounded-full border border-slate-200 object-cover shrink-0" />
                    <div>
                      <div class="font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                        {{ creator.name }}
                      </div>
                      <div class="text-[11px] text-slate-500">{{ creator.department }}</div>
                    </div>
                  </div>
                </td>
                <td class="px-5 py-3 text-[11px] text-slate-600">
                  <span class="font-semibold text-blue-700">
                    {{
                      creator.certification === 'QUALITY_CREATOR'
                        ? '优质创作者'
                        : creator.certification === 'OFFICIAL_OPS'
                          ? '官方运营'
                          : creator.certification === 'MODERATOR'
                            ? '版主导师'
                            : '活跃作者'
                    }}
                  </span>
                  <span class="text-slate-300 mx-1.5">·</span>
                  <span>{{ creator.tags.join(' / ') }}</span>
                </td>
                <td class="px-5 py-3 text-right font-semibold tabular-nums text-slate-800">{{ creator.postsCount }}</td>
                <td class="px-5 py-3 text-right tabular-nums text-slate-600">{{ creator.commentsCount }}</td>
                <td class="px-5 py-3 text-right font-bold font-mono tabular-nums text-slate-900">
                  <div class="inline-flex items-center gap-1.5">
                    <span>{{ creator.score }}</span>
                    <ChevronRight class="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600 transition-colors" />
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>
