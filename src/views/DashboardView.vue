<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue';
import { useTimeFormat } from '@/composables/useTimeFormat';
import { useRouter, useRoute } from 'vue-router';
import {
  NButton,
  NSkeleton,
  NEmpty,
  useMessage
} from 'naive-ui';
import { useUserStore } from '@/stores/user';
import { useGrowthStore } from '@/stores/growth';
import { useFeedStore } from '@/stores/feed';
import { useConfigStore } from '@/stores/config';
import { useMessageStore } from '@/stores/message';
import { cultureApi } from '@/services/api';
import { useActivityStorageSync } from '@/composables/useActivityStorageSync';
import type { Activity } from '@/types';
import {
  getActivityStatusText,
  canEnrollActivity,
  canCheckInActivity
} from '@/utils/activityStatus';
import PraiseCardModal from '@/components/common/PraiseCardModal.vue';
import FeedCard from '@/components/community/FeedCard.vue';
import GrowthTaskOverviewCard from '@/components/dashboard/GrowthTaskOverviewCard.vue';
import {
  HeartHandshake,
  Heart,
  Sparkles,
  Award,
  Calendar,
  ShoppingBag,
  Compass,
  User as UserIcon,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  MapPin,
  Clock,
  MessageSquare,
  Medal,
  RefreshCw,
  Bell,
  Coins,
  Wallet,
  TrendingUp,
  Trophy
} from 'lucide-vue-next';
import { findTaskByTrigger } from '@/utils/taskUtils';

const router = useRouter();
const route = useRoute();
const message = useMessage();
const { smartTime } = useTimeFormat();
const userStore = useUserStore();
const growthStore = useGrowthStore();
const feedStore = useFeedStore();
const configStore = useConfigStore();

// 2026-12-10：后台隐藏某个前台板块后，首页快捷入口也同步隐藏，避免"菜单没了但入口还在"
const PATH_TO_NAV_KEY: Record<string, string> = {
  '/community': 'community',
  '/activities': 'activities',
  '/growth': 'growth',
  '/honor': 'honor',
  '/mall': 'mall',
  '/culture': 'culture'
};
const messageStore = useMessageStore();

const currentBannerIndex = ref(0);
const activities = ref<Activity[]>([]);
const loadingActivities = ref(false);
const activitiesError = ref(false);
const isPraiseModalOpen = ref(false);

const onlineBanners = computed(() => {
  return configStore.banners.filter(b => b.status === 'ONLINE');
});

watch(
  () => onlineBanners.value.length,
  (len) => {
    if (len === 0 || currentBannerIndex.value >= len) {
      currentBannerIndex.value = 0;
    }
  }
);

// 工作台激励金句库（默认首句贴合晨光主题，支持点击轻切换）
const dailyQuotesPool = [
  '每一次认真付出，都在为未来积蓄光。',
  '所谓极致，就是把业务里的每一个平凡细节做到令人动容。',
  '用同侪认可点亮组织微光，让每一份努力都被真诚看见。',
  '以客户价值为罗盘，用技术的专业与温度成就每一次交付。',
  '保持好奇与担当，今天的每一步都在筑牢明天的基石。'
];

const activeQuoteIndex = ref(0);
const isRotatingQuote = ref(false);

const currentHeroSubtitle = computed(() => {
  return dailyQuotesPool[activeQuoteIndex.value % dailyQuotesPool.length];
});

function handleRotateQuote() {
  isRotatingQuote.value = true;
  activeQuoteIndex.value = (activeQuoteIndex.value + 1) % dailyQuotesPool.length;
  setTimeout(() => {
    isRotatingQuote.value = false;
  }, 350);
}

// 2026-12-19：不再用写死的「全员基准榜」算名次，只认服务端真实榜单。
interface HonorRankRow { name?: string; userId?: string; rank?: number }
const honorLeaderboard = ref<HonorRankRow[]>([]);
async function loadLeaderboard() {
  try {
    const token = userStore.accessToken || '';
    const res = await fetch('/api/honor/leaderboard', { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return;
    const data = await res.json();
    honorLeaderboard.value = Array.isArray(data?.contribution) ? data.contribution : [];
  } catch { honorLeaderboard.value = []; }
}
const leaderboardRank = computed<number | null>(() => {
  if (!honorLeaderboard.value.length) return null;
  const uname = userStore.user?.name;
  const uid = userStore.user?.id;
  const found = honorLeaderboard.value.find(r => (uid && r.userId === uid) || (uname && r.name === uname));
  return found?.rank ?? null;
});

// 本周同侪点赞与累计发放积分统计：只统计真实夸夸卡，不再加 52 / 1255 的编造基数。
function weekStartMs(): number {
  const d = new Date();
  const day = d.getDay() || 7;
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - day + 1);
  return d.getTime();
}
const weeklyPraiseCards = computed(() => {
  const start = weekStartMs();
  return feedStore.visiblePraiseCards.filter(c => {
    const t = new Date(c.createdAt).getTime();
    return Number.isFinite(t) && t >= start;
  });
});
const weeklyPraisedPeopleCount = computed(() => {
  return new Set(weeklyPraiseCards.value.map(c => c.recipient.name)).size;
});
const weeklyPraisePointsTotal = computed(() => {
  return weeklyPraiseCards.value.reduce((sum, c) => sum + (c.pointGift || 0), 0);
});

// 最新认可横向滚动播报列表（优先读取实时夸夸卡数据）
const tickerPaused = ref(false);

const recognitionTickerItems = computed(() => {
  const fromCards = feedStore.visiblePraiseCards.map(card => ({
    id: card.id,
    sender: card.sender.name,
    recipient: card.recipient.name,
    valueTag: card.valueTag,
    points: card.pointGift,
    message: card.message
  }));
  return fromCards;
});

function prevBanner() {
  if (!onlineBanners.value.length) return;
  currentBannerIndex.value = (currentBannerIndex.value - 1 + onlineBanners.value.length) % onlineBanners.value.length;
}

function nextBanner() {
  if (!onlineBanners.value.length) return;
  currentBannerIndex.value = (currentBannerIndex.value + 1) % onlineBanners.value.length;
}

async function handleBannerCheckIn() {
  if (growthStore.growth?.isCheckedInToday) return;
  const res = await growthStore.performCheckIn();
  message.success(`签到成功！EXP +${res.gainedExp} · 积分 +${res.gainedPoints}`);
}

onMounted(() => {
  if (route.query.denied === 'admin') {
    message.warning('当前账号未授予运营控制台访问权限，已返回员工工作台');
  }
  void Promise.all([
    loadActivities(),
    feedStore.loadPosts(),
    feedStore.loadPraiseCards(),
    messageStore.loadNotices(),
    loadLeaderboard()
  ]);
});

async function loadActivities() {
  if (activities.value.length === 0) {
    loadingActivities.value = true;
  }
  activitiesError.value = false;
  try {
    activities.value = await cultureApi.getActivities();
  } catch {
    activitiesError.value = true;
  } finally {
    loadingActivities.value = false;
  }
}

/**
 * 跨标签页同步：后台改了活动状态，工作台「推荐文化活动」自动刷新，
 * 不会出现「后台已结束、工作台还在显示立即报名」的情况。
 */
useActivityStorageSync(() => {
  void loadActivities();
});

// 快捷入口九宫格定义 (支持单一横条与移动端网格自适应)
const quickActions = [
  {
    name: '送夸夸卡',
    icon: HeartHandshake,
    color: 'text-amber-600 bg-amber-50 group-hover:bg-amber-100',
    action: () => { isPraiseModalOpen.value = true; }
  },
  {
    name: '动态广场',
    icon: MessageSquare,
    color: 'text-blue-600 bg-blue-50 group-hover:bg-blue-100',
    path: '/community'
  },
  {
    name: '文化活动',
    icon: Calendar,
    color: 'text-emerald-600 bg-emerald-50 group-hover:bg-emerald-100',
    path: '/activities'
  },
  {
    name: '勋章成长',
    icon: Award,
    color: 'text-indigo-600 bg-indigo-50 group-hover:bg-indigo-100',
    path: '/growth'
  },
  {
    name: '荣誉殿堂',
    icon: Medal,
    color: 'text-rose-600 bg-rose-50 group-hover:bg-rose-100',
    path: '/honor'
  },
  {
    name: '积分商城',
    icon: ShoppingBag,
    color: 'text-orange-600 bg-orange-50 group-hover:bg-orange-100',
    path: '/mall'
  },
  {
    name: '企业文化',
    icon: Compass,
    color: 'text-cyan-600 bg-cyan-50 group-hover:bg-cyan-100',
    path: '/culture'
  },
  {
    name: '消息中心',
    icon: Bell,
    color: 'text-sky-600 bg-sky-50 group-hover:bg-sky-100',
    path: '/messages'
  },
  {
    name: '个人档案',
    icon: UserIcon,
    color: 'text-slate-700 bg-slate-100 group-hover:bg-slate-200',
    path: '/profile'
  }
];
// 按后台「前台板块显隐」过滤快捷入口（送夸夸卡归到夸夸墙板块）
const visibleQuickActions = computed(() =>
  quickActions.filter(action => {
    if (action.name === '送夸夸卡') return configStore.isNavEnabled('praise');
    const key = action.path ? PATH_TO_NAV_KEY[action.path] : '';
    return !key || configStore.isNavEnabled(key);
  })
);


async function handleClaimTask(taskId: string) {
  try {
    await growthStore.claimTaskReward(taskId);
    message.success('恭喜达成任务！成长 EXP 与心意积分奖励已发放至账户');
  } catch {
    message.error('领取失败');
  }
}

async function handleGoTask(task: { title: string }) {
  if (task.title.includes('致谢') || task.title.includes('夸夸')) {
    isPraiseModalOpen.value = true;
  } else if (task.title.includes('工作心得') || task.title.includes('动态')) {
    router.push({ path: '/community', query: { tab: 'feed', channel: '综合广场', tag: '极致创新', autoFocus: 'true' } });
  } else if (task.title.includes('早报') || task.title.includes('价值观')) {
    router.push('/culture');
  } else if (task.title.includes('活动')) {
    router.push('/activities');
  } else if (task.title.includes('签到')) {
    await handleBannerCheckIn();
  } else {
    router.push('/community');
  }
}

async function onPraiseSuccess() {
  await Promise.all([feedStore.loadPraiseCards(), messageStore.loadNotices()]);
  const targetTask = findTaskByTrigger(growthStore.tasks, 'PRAISE');
  if (targetTask && targetTask.status !== 'DONE') {
    await growthStore.markTaskClaimable(targetTask.id);
    message.success('太棒了！已达成「在夸夸墙向1位同事致谢」任务，请点击领取奖励！');
  }
}

async function handleToggleEnroll(act: Activity) {
  try {
    if (act.isEnrolled) {
      if (act.enrollmentStatus === 'CHECKED_IN') {
        message.info('该活动已完成签到完赛');
        return;
      }
      await growthStore.cancelActivity(act.id);
      activities.value = await cultureApi.getActivities();
      message.info(`已取消「${act.title}」的报名`);
    } else {
      // 状态守卫：活动已被后台关闭时不再跳转报名
      if (!canEnrollActivity(act.status)) {
        message.warning(`「${act.title}」当前状态为${getActivityStatusText(act.status)}，不接受报名`);
        return;
      }
      // 跳转活动中心并打开报名弹窗（需填写用餐偏好/紧急联系人等字段）
      router.push({ path: '/activities', query: { enroll: act.id } });
    }
  } catch (err: any) {
    message.error(err?.message || '操作失败');
  }
}

function openNotice(id: string, url?: string) {
  messageStore.markAsRead(id);
  router.push(url || '/messages');
}
</script>

<template>
  <div class="space-y-5">

    <!-- 1. 晨光晴空主视觉工作台 Hero（集成个人荣誉指标、签到、发感谢卡与右翼3D数字伙伴视觉） -->
    <section
      class="relative overflow-hidden rounded-[22px] border border-blue-200/80 bg-gradient-to-br from-[#EEF6FF] via-[#DCEEFF] to-[#C8E2FF] shadow-xs min-h-[290px] flex items-center"
    >
      <!-- 微妙弧形高光装饰 -->
      <div class="pointer-events-none absolute -left-24 -bottom-28 w-[480px] h-[220px] rounded-full bg-white/35 blur-2xl" />

      <!-- 右翼视觉场景：柔和羽化过渡，完整保留奖杯与数字伙伴视觉焦点 -->
      <div class="hidden lg:block absolute inset-y-0 right-0 w-[60%] pointer-events-none overflow-hidden hero-workbench-mask">
        <img
          src="/assets/aistudio/image_bea654cb.png"
          alt="翼声工作台荣誉奖杯与数字伙伴视觉场景"
          class="absolute -top-[5.7%] -right-4 h-[125.5%] w-auto max-w-none select-none"
        />
      </div>

      <!-- 左侧文字安全遮罩层（确保小屏或过渡区 4.5:1 高对比度可读） -->
      <div class="pointer-events-none absolute inset-y-0 left-0 w-full lg:w-[58%] bg-gradient-to-r from-[#EEF6FF] via-[#E1EFFD]/92 to-transparent" />

      <!-- 左侧核心内容与交互区 -->
      <div class="relative z-10 w-full lg:max-w-[58%] px-6 py-7 sm:px-9 sm:py-8 space-y-5">
        <!-- 顶部激励主题胶囊 -->
        <div class="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-blue-600 text-white text-xs font-semibold shadow-2xs">
          <Sparkles class="w-3.5 h-3.5 text-amber-200 shrink-0" />
          <span>每一分，都是被看见的努力</span>
        </div>

        <!-- 个人欢迎大标题与金句副标题 -->
        <div class="space-y-2">
          <h2 class="text-2xl sm:text-[32px] font-bold tracking-tight text-slate-900 leading-tight text-balance">
            {{ userStore.user?.name || '伙伴' }}，今天的你也在发光
          </h2>
          <div class="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-slate-600">
            <p class="leading-relaxed">{{ currentHeroSubtitle }}</p>
            <button
              type="button"
              @click="handleRotateQuote"
              title="切换激励语"
              class="p-1 rounded-md text-slate-400 hover:text-blue-700 hover:bg-white/70 transition-colors cursor-pointer"
            >
              <RefreshCw
                class="w-3.5 h-3.5 transition-transform duration-300"
                :class="isRotatingQuote ? 'rotate-180 text-blue-600' : ''"
              />
            </button>
          </div>
        </div>

        <!-- 4 项核心资产与成长指标：磨砂卡片式 -->
        <div
          v-if="configStore.moduleConfig.showGrowthCard"
          class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3"
        >
          <button type="button" @click="router.push('/growth')"
            class="group relative overflow-hidden rounded-xl bg-white/80 backdrop-blur-sm border border-white shadow-xs px-3 py-3 sm:px-4 sm:py-3.5 text-left hover:bg-white hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 cursor-pointer">
            <div class="flex items-center gap-1.5 mb-2">
              <span class="w-6 h-6 rounded-lg bg-blue-100 flex items-center justify-center"><Coins class="w-3.5 h-3.5 text-blue-600" /></span>
              <span class="text-[11px] font-medium text-slate-500">总积分</span>
            </div>
            <div class="flex items-baseline gap-1">
              <span class="text-xl sm:text-2xl font-bold text-[#1D4ED8] tabular-nums leading-none">{{ growthStore.point?.totalEarned ?? 0 }}</span>
              <span class="text-[10px] text-slate-400">分</span>
            </div>
            <div class="absolute -bottom-3 -right-2 w-12 h-12 rounded-full bg-blue-50/60 blur-md group-hover:bg-blue-100/70 transition-colors"></div>
          </button>
          <button type="button" @click="router.push('/mall')"
            class="group relative overflow-hidden rounded-xl bg-white/80 backdrop-blur-sm border border-white shadow-xs px-3 py-3 sm:px-4 sm:py-3.5 text-left hover:bg-white hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 cursor-pointer">
            <div class="flex items-center gap-1.5 mb-2">
              <span class="w-6 h-6 rounded-lg bg-indigo-100 flex items-center justify-center"><Wallet class="w-3.5 h-3.5 text-indigo-600" /></span>
              <span class="text-[11px] font-medium text-slate-500">可用积分</span>
            </div>
            <div class="flex items-baseline gap-1">
              <span class="text-xl sm:text-2xl font-bold text-[#4338CA] tabular-nums leading-none">{{ growthStore.point?.balance ?? 0 }}</span>
              <span class="text-[10px] text-slate-400">分</span>
            </div>
            <div class="absolute -bottom-3 -right-2 w-12 h-12 rounded-full bg-indigo-50/60 blur-md group-hover:bg-indigo-100/70 transition-colors"></div>
          </button>
          <button type="button" @click="router.push('/growth')"
            class="group relative overflow-hidden rounded-xl bg-white/80 backdrop-blur-sm border border-white shadow-xs px-3 py-3 sm:px-4 sm:py-3.5 text-left hover:bg-white hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 cursor-pointer">
            <div class="flex items-center gap-1.5 mb-2">
              <span class="w-6 h-6 rounded-lg bg-amber-100 flex items-center justify-center"><TrendingUp class="w-3.5 h-3.5 text-amber-600" /></span>
              <span class="text-[11px] font-medium text-slate-500">成长等级</span>
            </div>
            <div class="flex items-baseline gap-1">
              <span class="text-xl sm:text-2xl font-bold text-[#EA580C] tabular-nums leading-none">Lv.{{ growthStore.growth?.level ?? 1 }}</span>
            </div>
            <div class="absolute -bottom-3 -right-2 w-12 h-12 rounded-full bg-amber-50/60 blur-md group-hover:bg-amber-100/70 transition-colors"></div>
          </button>
          <button type="button" @click="router.push('/honor')"
            class="group relative overflow-hidden rounded-xl bg-white/80 backdrop-blur-sm border border-white shadow-xs px-3 py-3 sm:px-4 sm:py-3.5 text-left hover:bg-white hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 cursor-pointer">
            <div class="flex items-center gap-1.5 mb-2">
              <span class="w-6 h-6 rounded-lg bg-rose-100 flex items-center justify-center"><Trophy class="w-3.5 h-3.5 text-rose-600" /></span>
              <span class="text-[11px] font-medium text-slate-500">积分榜名次</span>
            </div>
            <div class="flex items-baseline gap-1">
              <span class="text-xl sm:text-2xl font-bold text-[#E11D48] tabular-nums leading-none">{{ leaderboardRank ?? '—' }}</span>
              <span class="text-[10px] text-slate-400">名</span>
            </div>
            <div class="absolute -bottom-3 -right-2 w-12 h-12 rounded-full bg-rose-50/60 blur-md group-hover:bg-rose-100/70 transition-colors"></div>
          </button>
        </div>

        <!-- 底部互动胶囊条：本周统计 + 每日签到 + 发感谢卡 -->
        <div class="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            @click="router.push('/community?tab=praise')"
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/90 hover:bg-white border border-white text-xs text-slate-700 shadow-2xs transition-colors cursor-pointer"
          >
            <Heart class="w-3.5 h-3.5 text-rose-500 fill-rose-500/20 shrink-0" />
            <span>
              本周已有
              <strong class="text-blue-700 font-bold tabular-nums">{{ weeklyPraisedPeopleCount }}</strong>
              位小伙伴被点赞，累计发放
              <strong class="text-orange-600 font-bold tabular-nums">{{ weeklyPraisePointsTotal }}</strong>
              积分
            </span>
          </button>

          <button
            type="button"
            @click="handleBannerCheckIn"
            :disabled="growthStore.growth?.isCheckedInToday"
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/95 border border-white text-xs font-semibold shadow-2xs transition-all whitespace-nowrap shrink-0"
            :class="growthStore.growth?.isCheckedInToday
              ? 'text-slate-700 cursor-default'
              : 'text-blue-700 hover:bg-blue-600 hover:text-white cursor-pointer'"
          >
            <CheckCircle2
              class="w-3.5 h-3.5 shrink-0"
              :class="growthStore.growth?.isCheckedInToday ? 'text-emerald-600' : ''"
            />
            <span>{{ growthStore.growth?.isCheckedInToday ? '已签到' : '每日签到 +5 经验 / +10 积分' }}</span>
          </button>

          <button
            type="button"
            @click="isPraiseModalOpen = true"
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/95 hover:bg-amber-50 border border-white text-xs font-semibold text-slate-800 shadow-2xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <HeartHandshake class="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>发感谢卡</span>
          </button>
        </div>
      </div>
    </section>

    <!-- 1.5 最新认可实时播报条（对齐参考图底部横向流动条） -->
    <section
      class="bg-white rounded-2xl border border-slate-200/90 px-3 py-2.5 shadow-2xs flex items-center gap-3 overflow-hidden"
    >
      <button
        type="button"
        @click="router.push('/community?tab=praise')"
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0 transition-colors cursor-pointer whitespace-nowrap"
      >
        <Sparkles class="w-3.5 h-3.5 text-amber-200 shrink-0" />
        <span>最新认可</span>
      </button>

      <div class="relative flex-1 overflow-hidden">
        <div class="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-white to-transparent z-10" />
        <div class="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent z-10" />

        <div
          class="animate-recognition-marquee items-center gap-8 text-xs"
          :style="{ animationPlayState: tickerPaused ? 'paused' : 'running' }"
          @mouseenter="tickerPaused = true"
          @mouseleave="tickerPaused = false"
        >
          <template v-for="loop in 2" :key="loop">
            <button
              v-for="item in recognitionTickerItems"
              :key="`${loop}-${item.id}`"
              type="button"
              @click="router.push('/community?tab=praise')"
              class="inline-flex items-center gap-1.5 whitespace-nowrap text-slate-700 hover:text-blue-700 transition-colors cursor-pointer shrink-0"
            >
              <strong class="font-semibold text-slate-900">{{ item.sender }}</strong>
              <span class="text-slate-400">认可</span>
              <strong class="font-semibold text-slate-900">{{ item.recipient }}</strong>
              <span class="text-slate-400">践行</span>
              <span class="font-semibold text-blue-600">{{ item.valueTag }}</span>
              <span class="font-semibold text-amber-600 tabular-nums">+{{ item.points }}分</span>
              <span class="text-slate-500 max-w-[260px] truncate">“{{ item.message }}”</span>
            </button>
          </template>
        </div>
      </div>
    </section>

    <!-- 1.8 运营配置活动专题横幅条（同步后台 Banner 配置且不抢占主 Hero 视觉焦点） -->
    <section
      v-if="configStore.moduleConfig.showBanner && onlineBanners.length > 0"
      class="bg-white rounded-xl border border-slate-200/90 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
    >
      <div class="flex items-center gap-2.5 min-w-0">
        <span class="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold shrink-0">
          {{ onlineBanners[currentBannerIndex]?.tag }}
        </span>
        <span class="font-bold text-slate-900 truncate">
          {{ onlineBanners[currentBannerIndex]?.title }}
        </span>
        <span class="hidden md:inline text-slate-500 truncate">
          — {{ onlineBanners[currentBannerIndex]?.subtitle }}
        </span>
      </div>

      <div class="flex items-center gap-2 shrink-0 self-end sm:self-auto">
        <div v-if="onlineBanners.length > 1" class="flex items-center gap-1 text-slate-500 mr-1">
          <button
            type="button"
            @click="prevBanner"
            class="p-1 rounded hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
            aria-label="上一条专题"
          >
            <ChevronLeft class="w-3.5 h-3.5" />
          </button>
          <span class="text-[11px] tabular-nums">{{ currentBannerIndex + 1 }}/{{ onlineBanners.length }}</span>
          <button
            type="button"
            @click="nextBanner"
            class="p-1 rounded hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
            aria-label="下一条专题"
          >
            <ChevronRight class="w-3.5 h-3.5" />
          </button>
        </div>

        <router-link
          :to="onlineBanners[currentBannerIndex]?.linkUrl || '/culture'"
          class="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-900 hover:bg-blue-700 text-white font-semibold transition-colors whitespace-nowrap"
        >
          <span>{{ onlineBanners[currentBannerIndex]?.buttonText || '立即查看' }}</span>
          <ArrowRight class="w-3 h-3" />
        </router-link>
      </div>
    </section>

    <!-- 2. 快捷业务直达通道 (横向统一功能坞，释放下方主内容区空间) -->
    <section
      v-if="configStore.moduleConfig.showQuickActions"
      class="bg-white rounded-2xl border border-slate-200 p-4"
    >
      <div class="flex items-center justify-between mb-3 px-1">
        <h3 class="text-xs font-semibold text-slate-500">快捷业务直达</h3>
      </div>

      <div class="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
        <template v-for="action in visibleQuickActions" :key="action.name">
          <button
            v-if="action.action"
            @click="action.action"
            class="group flex flex-col items-center justify-center p-2.5 rounded-xl border border-transparent hover:border-slate-200 hover:bg-slate-50 transition-all cursor-pointer"
          >
            <div class="w-9 h-9 rounded-lg flex items-center justify-center mb-1.5 transition-colors" :class="action.color">
              <component :is="action.icon" class="w-4 h-4" />
            </div>
            <span class="text-xs font-medium text-slate-700 group-hover:text-blue-700 whitespace-nowrap">
              {{ action.name }}
            </span>
          </button>

          <router-link
            v-else
            :to="action.path!"
            class="group flex flex-col items-center justify-center p-2.5 rounded-xl border border-transparent hover:border-slate-200 hover:bg-slate-50 transition-all"
          >
            <div class="w-9 h-9 rounded-lg flex items-center justify-center mb-1.5 transition-colors" :class="action.color">
              <component :is="action.icon" class="w-4 h-4" />
            </div>
            <span class="text-xs font-medium text-slate-700 group-hover:text-blue-700 whitespace-nowrap">
              {{ action.name }}
            </span>
          </router-link>
        </template>
      </div>
    </section>

    <!-- 3. 主工作区双栏节奏：左侧任务/活动/社区信息流 (8/12) + 右侧夸夸墙速报与消息提醒 (4/12) -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

      <!-- 左侧主力内容流 -->
      <div class="lg:col-span-8 space-y-6">

        <!-- 3.1 今日文化任务 -->
        <section
          v-if="configStore.moduleConfig.showTasks"
          class="bg-white rounded-2xl border border-slate-200 overflow-hidden"
        >
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 class="text-sm font-bold text-slate-900">今日文化任务</h3>
              <p class="text-xs text-slate-500 mt-0.5">完成日常或成就任务，获取成长 EXP 与心意积分</p>
            </div>
            <router-link to="/growth" class="text-xs font-medium text-blue-700 hover:underline flex items-center gap-0.5 whitespace-nowrap">
              <span>全部任务</span>
              <ChevronRight class="w-3.5 h-3.5" />
            </router-link>
          </div>

          <div class="divide-y divide-slate-100">
            <div
              v-for="task in growthStore.tasks"
              :key="task.id"
              class="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
            >
              <div class="min-w-0 space-y-0.5">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-xs font-bold text-slate-900">{{ task.title }}</span>
                  <span class="text-[11px] text-slate-400" aria-hidden="true">·</span>
                  <span class="text-[11px] font-medium text-amber-700 tabular-nums">
                    +{{ task.expReward }} EXP / +{{ task.pointReward }} 积分
                  </span>
                </div>
                <p class="text-xs text-slate-500 truncate">{{ task.description }}</p>
              </div>

              <div class="shrink-0">
                <NButton
                  v-if="task.status === 'CLAIMABLE'"
                  type="warning"
                  size="small"
                  @click="handleClaimTask(task.id)"
                >
                  领取奖励
                </NButton>
                <span
                  v-else-if="task.status === 'DONE'"
                  class="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium whitespace-nowrap"
                >
                  <CheckCircle2 class="w-3.5 h-3.5" />
                  <span>已达成</span>
                </span>
                <button
                  v-else
                  @click="handleGoTask(task)"
                  class="px-3 py-1.5 text-xs text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg font-medium transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>去完成</span>
                  <ChevronRight class="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- 3.2 推荐文化活动 -->
        <section
          v-if="configStore.moduleConfig.showActivities"
          class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
        >
          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-sm font-bold text-slate-900">推荐文化活动</h3>
              <p class="text-xs text-slate-500 mt-0.5">线下交流、极客竞赛与公益善行报名</p>
            </div>
            <router-link to="/activities" class="text-xs font-medium text-blue-700 hover:underline flex items-center gap-0.5 whitespace-nowrap">
              <span>全部活动</span>
              <ChevronRight class="w-3.5 h-3.5" />
            </router-link>
          </div>

          <div v-if="loadingActivities" class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div v-for="i in 2" :key="i" class="p-4 border border-slate-200 rounded-xl space-y-2">
              <NSkeleton height="128px" width="100%" />
              <NSkeleton height="18px" width="65%" />
              <NSkeleton height="14px" width="85%" />
            </div>
          </div>

          <div v-else-if="activitiesError" class="py-6 text-center space-y-2">
            <p class="text-xs text-rose-600">活动数据加载失败，请重试</p>
            <NButton size="tiny" secondary @click="loadActivities">
              <template #icon><RefreshCw class="w-3 h-3" /></template>
              重新加载
            </NButton>
          </div>

          <NEmpty v-else-if="activities.length === 0" description="暂无可报名的文化活动" />

          <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div
              v-for="act in activities.slice(0, 2)"
              :key="act.id"
              class="group rounded-xl border border-slate-200 overflow-hidden hover:border-blue-300 transition-all flex flex-col justify-between"
            >
              <div class="h-36 w-full overflow-hidden relative bg-slate-100">
                <img
                  :src="act.cover"
                  :alt="act.title"
                  referrerPolicy="no-referrer"
                  class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div class="absolute inset-0 bg-gradient-to-t from-slate-900/60 via-transparent to-transparent" />
                <span class="absolute bottom-2.5 left-3 text-[11px] font-medium text-white">
                  {{ act.category === 'TECH_TALK' ? '技术极客' : act.category === 'VOLUNTEER' ? '公益善行' : '活力运动' }}
                </span>
              </div>

              <div class="p-4 flex-1 flex flex-col justify-between space-y-3">
                <div class="space-y-1.5">
                  <h4 class="text-sm font-bold text-slate-900 line-clamp-1 group-hover:text-blue-700 transition-colors">
                    {{ act.title }}
                  </h4>
                  <div class="flex flex-col gap-1 text-xs text-slate-500">
                    <div class="flex items-center gap-1.5">
                      <Clock class="w-3.5 h-3.5 shrink-0" />
                      <span>{{ act.startTime }}</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <MapPin class="w-3.5 h-3.5 shrink-0" />
                      <span class="truncate">{{ act.location }}</span>
                    </div>
                  </div>
                </div>

                <div class="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span class="text-xs text-slate-500 tabular-nums">
                    已报 <strong class="text-slate-900">{{ act.enrolledCount }}</strong> / {{ act.maxCount }} 人
                  </span>
                  <NButton
                    v-if="act.enrollmentStatus === 'CHECKED_IN'"
                    size="small"
                    type="success"
                    disabled
                  >
                    已签到
                  </NButton>
                  <NButton
                    v-else-if="act.isEnrolled"
                    size="small"
                    type="default"
                    @click="handleToggleEnroll(act)"
                  >
                    {{ act.enrollmentStatus === 'WAITLIST' ? '取消候补' : '取消报名' }}
                  </NButton>
                  <!-- 仅「报名中」才开放报名入口；已结束 / 进行中 / 候补中 显示当前状态 -->
                  <NButton
                    v-else-if="canEnrollActivity(act.status)"
                    size="small"
                    type="primary"
                    @click="handleToggleEnroll(act)"
                  >
                    立即报名
                  </NButton>
                  <span
                    v-else
                    class="text-xs font-medium px-2 py-1 rounded bg-slate-100 text-slate-500"
                  >
                    {{ getActivityStatusText(act.status) }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 3.3 推荐社区动态 -->
        <section v-if="configStore.moduleConfig.showFeed" class="space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900">推荐社区动态</h3>
            <router-link to="/community" class="text-xs font-medium text-blue-700 hover:underline flex items-center gap-0.5 whitespace-nowrap">
              <span>进入动态广场</span>
              <ChevronRight class="w-3.5 h-3.5" />
            </router-link>
          </div>

          <FeedCard
            v-for="post in feedStore.posts.slice(0, 2)"
            :key="post.id"
            :post="post"
          />
        </section>

      </div>

      <!-- 右侧辅助脉冲区：成长任务SVG环形概览 + 夸夸墙速报 + 消息提醒入口 -->
      <div class="lg:col-span-4 space-y-6">

        <!-- 3.35 成长进度与任务完成率 SVG 环形概览卡 (点击快速跳转任务中心) -->
        <GrowthTaskOverviewCard />

        <!-- 3.4 夸夸墙同侪认可精选速报 -->
        <section class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <HeartHandshake class="w-4 h-4 text-amber-500" />
              <span>夸夸墙精选速报</span>
            </h3>
            <button
              @click="isPraiseModalOpen = true"
              class="text-xs font-medium text-amber-700 hover:underline cursor-pointer whitespace-nowrap"
            >
              发感谢卡
            </button>
          </div>

          <div class="divide-y divide-slate-100">
            <div
              v-for="card in feedStore.visiblePraiseCards.slice(0, 3)"
              :key="card.id"
              class="p-4 space-y-2 text-xs hover:bg-amber-50/30 transition-colors"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="truncate text-slate-700">
                  <strong class="text-slate-900">{{ card.sender.name }}</strong>
                  <span class="text-slate-400 mx-1">致谢</span>
                  <strong class="text-slate-900">{{ card.recipient.name }}</strong>
                </div>
                <span class="text-[11px] font-medium text-amber-700 shrink-0">#{{ card.valueTag }}</span>
              </div>

              <p class="text-slate-600 leading-relaxed line-clamp-2">
                “{{ card.message }}”
              </p>

              <div class="flex items-center justify-between text-[11px] text-slate-500">
                <span class="tabular-nums">心意赠礼 +{{ card.pointGift }} 积分</span>
                <span>{{ smartTime(card.createdAt) }}</span>
              </div>
            </div>
          </div>

          <div class="px-5 py-3 bg-slate-50/80 border-t border-slate-100 text-center">
            <router-link
              to="/community?tab=praise"
              class="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1"
            >
              <span>浏览完整文化夸夸墙</span>
              <ChevronRight class="w-3.5 h-3.5" />
            </router-link>
          </div>
        </section>

        <!-- 3.5 消息提醒快捷入口 -->
        <section class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div class="flex items-center gap-2">
              <Bell class="w-4 h-4 text-blue-700" />
              <h3 class="text-sm font-bold text-slate-900">消息提醒</h3>
              <span
                v-if="messageStore.unreadCount > 0"
                class="text-[11px] font-semibold text-rose-600 tabular-nums"
              >
                ({{ messageStore.unreadCount }} 未读)
              </span>
            </div>
            <router-link to="/messages" class="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap">
              全部消息
            </router-link>
          </div>

          <div v-if="messageStore.notices.length === 0" class="p-6 text-center text-xs text-slate-500">
            暂无新的系统或互动提醒
          </div>

          <div v-else class="divide-y divide-slate-100">
            <button
              v-for="notice in messageStore.notices.slice(0, 3)"
              :key="notice.id"
              @click="openNotice(notice.id, notice.targetUrl)"
              class="w-full text-left px-5 py-3.5 hover:bg-slate-50 transition-colors cursor-pointer space-y-1"
            >
              <div class="flex items-center justify-between gap-2">
                <span
                  class="text-xs truncate"
                  :class="notice.isRead ? 'font-medium text-slate-600' : 'font-bold text-slate-900'"
                >
                  {{ notice.title }}
                </span>
                <span class="text-[11px] text-slate-400 shrink-0">{{ smartTime(notice.createdAt) }}</span>
              </div>
              <p class="text-[11px] text-slate-500 line-clamp-1">
                {{ notice.content }}
              </p>
            </button>
          </div>
        </section>

      </div>

    </div>

    <!-- 弹窗：发送感谢卡 -->
    <PraiseCardModal
      v-model:show="isPraiseModalOpen"
      @success="onPraiseSuccess"
    />

  </div>
</template>
