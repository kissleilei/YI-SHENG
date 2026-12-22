<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { 
  NButton, 
  NTag, 
  NAvatar, 
  NBadge,
  useMessage 
} from 'naive-ui';
import { useUserStore } from '@/stores/user';
import { useGrowthStore } from '@/stores/growth';
import { useMessageStore } from '@/stores/message';
import { useConfigStore } from '@/stores/config';
import { 
  Layers, 
  HeartHandshake,
  MessageSquare, 
  Compass, 
  Calendar, 
  Award, 
  ShoppingBag, 
  Sliders, 
  Sparkles, 
  Coins, 
  ShieldCheck, 
  Check, 
  Menu, 
  X, 
  ChevronDown,
  Bell,
  User as UserIcon,
  Medal,
  ExternalLink,
  LogOut
} from 'lucide-vue-next';
import OnboardingGuide from '@/components/common/OnboardingGuide.vue';
import FeedbackFab from '@/components/FeedbackFab.vue';
import { isPasscodeSkipActive } from '@/utils/passcodeSkip';
import { useActivitySync } from '@/composables/useActivitySync';
import { syncPointsOnStart } from '@/services/pointsSync';
import { localDateStr } from '@/services/api';

const userStore = useUserStore();
const growthStore = useGrowthStore();
const messageStore = useMessageStore();
const configStore = useConfigStore();

// 活动全局同步：服务端权威快照 + 8 秒轮询，后台改状态/他人报名全局可见
useActivitySync();
const route = useRoute();
const router = useRouter();
const message = useMessage();

const isMobileSidebarOpen = ref(false);
const isAccountMenuOpen = ref(false);

// ===== 新人首次进入引导（2026-12-11）=====
// 触发：仍在用初始密码（强制，先改密）→ 或首次登录（一次性功能速览）
const showOnboarding = ref(false);
const ONBOARDING_KEY = 'yisheng_onboarding_v1';

function hasCompletedOnboarding(): boolean {
  try {
    const raw = localStorage.getItem(ONBOARDING_KEY) || '{}';
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return Boolean(parsed[userStore.user?.id || '']);
  } catch {
    return false;
  }
}

/**
 * 是否超级管理员（2026-12-14）。
 * 超管是平台运营者，不是「新人」——不弹新人引导（不改初始密码、不做功能速览）。
 * 角色来源有两处，都要认：管理员账号库（admin）与后台授予 SUPER_ADMIN 的目录成员。
 */
function isSuperAdminUser(): boolean {
  const u = userStore.user;
  if (!u) return false;
  return u.role === 'SUPER_ADMIN' || (u.roles || []).includes('SUPER_ADMIN');
}

/** 指引触发判定：必须改密 > 首次进入；超管、24h 内已跳过者直接跳过 */
function shouldShowOnboarding(): boolean {
  if (isSuperAdminUser()) return false;
  // 2026-12-14：用户点了「跳过改密」后 24 小时内不再打扰；
  // 服务端 needChange 仍是权威状态，到期后会自动恢复弹出。
  if (isPasscodeSkipActive(userStore.user?.id)) return false;
  if (userStore.passcodeState.needChange) return true;
  return !hasCompletedOnboarding();
}

/**
 * 加载成长上下文：本地数据 → 服务端权威快照 → 再刷新一次。
 * 服务端快照覆盖后必须再 loadGrowthData，才能让任务周期重置与签到跨天复位重新生效。
 */
async function reloadGrowthContext() {
  await growthStore.loadGrowthData();
  const pointsResult = await syncPointsOnStart();
  if (pointsResult !== 'offline') {
    await growthStore.loadGrowthData(); // 用服务端数据刷新 store
  }
}

// ===== 2026-12-21：跨天自动刷新 =====
// 页面常开过 00:00 后，签到状态与每日任务必须自动复位，不能等用户手动刷新。
let dayWatcherId: number | undefined;
let currentDayKey = '';

function checkDayRollover() {
  const key = localDateStr();
  if (key === currentDayKey) return;
  currentDayKey = key;
  void reloadGrowthContext();
}

function handleVisibilityChange() {
  if (document.visibilityState === 'visible') checkDayRollover();
}

onMounted(async () => {
  // V13：先确定用户身份，再加载其成长数据（seedWrite 依赖 user.id，不能并行）
  await userStore.fetchUser();
  currentDayKey = localDateStr();
  await Promise.all([
    reloadGrowthContext(),
    messageStore.loadNotices()
  ]);
  // V13：从服务端拉取积分/成长权威快照覆盖本地（防清缓存丢分、跨设备同步）
  void configStore.loadPraiseReviewFromServer();
  // 拉取初始密码状态（服务端权威），拿到后再决定是否弹指引，避免先闪一下再弹
  await userStore.pullPasscodeStatus();
  if (shouldShowOnboarding()) {
    // 延后一帧，等用户身份渲染完成再弹，避免遮罩卡在加载态
    setTimeout(() => { showOnboarding.value = true; }, 260);
  }
  // 常开页面跨天自检：定时器 + 回到前台补检
  dayWatcherId = window.setInterval(checkDayRollover, 30_000);
  document.addEventListener('visibilitychange', handleVisibilityChange);
});

onBeforeUnmount(() => {
  if (dayWatcherId !== undefined) window.clearInterval(dayWatcherId);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
});

/** 指引完成后：不再重复打扰（改密状态已由 store 更新） */
function handleOnboardingCompleted() {
  showOnboarding.value = false;
}

// 品牌 Logo（带 Vite base，兼容 GitHub Pages 子路径与内网根路径）
const logoUrl = `${import.meta.env.BASE_URL}logo-wing-160.webp`;

/** 菜单高亮判断：path 单独比，query 逐项比（兼容部署子路径与带参菜单） */
function isLinkActive(path: string): boolean {
  const [basePath, queryString] = path.split('?');
  if (route.path !== basePath) return false;
  if (!queryString) return true;
  const expected = new URLSearchParams(queryString);
  return [...expected.entries()].every(([k, v]) => String(route.query[k] ?? '') === v);
}

// 左侧分组导航链接（navKey 对应后台「前台板块显隐」开关，隐藏后菜单不出现）
const navGroups = computed(() => {
  const groups = [
  {
    title: '文化互动中心',
    links: [
      { navKey: 'dashboard', name: '员工工作台', path: '/dashboard', icon: Layers, badge: '' },
      { navKey: 'community', name: '社区广场', path: '/community?tab=feed', icon: MessageSquare, badge: '' },
      { navKey: 'praise', name: '夸夸墙', path: '/community?tab=praise', icon: HeartHandshake, badge: 'Hot' },
      { navKey: 'culture', name: '企业文化中心', path: '/culture', icon: Compass, badge: '' },
      { navKey: 'activities', name: '文化活动中心', path: '/activities', icon: Calendar, badge: '' }
    ]
  },
  {
    title: '成长激励体系',
    links: [
      { navKey: 'growth', name: '成长中心', path: '/growth', icon: Award, badge: '' },
      { navKey: 'honor', name: '荣誉与名人堂', path: '/honor', icon: Medal, badge: '勋章' },
      { navKey: 'mall', name: '积分商城', path: '/mall', icon: ShoppingBag, badge: '' }
    ]
  },
  {
    title: '个人与消息',
    links: [
      { name: '消息中心', path: '/messages', icon: Bell, badge: messageStore.unreadCount ? `${messageStore.unreadCount}` : '' },
      { name: '个人档案', path: '/profile', icon: UserIcon, badge: '' }
    ]
  },
  {
    title: '协同系统',
    links: [
      {
        name: '奖惩公示平台',
        path: 'https://kissleilei.github.io/HYNN-JCPT/?tab=publicity',
        icon: ShieldCheck,
        badge: '↗',
        external: true
      }
    ]
  }
  ];

  // 按后台「前台板块显隐」过滤；整组都被隐藏时该分组标题也不显示
  return groups
    .map(group => ({
      ...group,
      links: group.links.filter(link => !('navKey' in link) || configStore.isNavEnabled((link as { navKey: string }).navKey))
    }))
    .filter(group => group.links.length > 0);
});

// 各页面对应的文化专属标语
const pageSlogans: Record<string, string> = {
  '/dashboard': '聚力同行，每一份微光都在照亮组织未来',
  '/community': '倾听真实声音，用同侪认可构筑信任基石',
  '/community?tab=feed': '动态广场：分享工作心得，看见伙伴的真实声音',
  '/community?tab=praise': '夸夸墙：向同侪致谢，让每一份认可被看见',
  '/culture': '坚守初心使命，让企业价值观在实践中生根',
  '/activities': '同行致远，在精彩连接中激活团队温度',
  '/growth': '自我迭代，每一次突破都值得被铭记',
  '/honor': '致敬卓越，让每一位奋斗者闪耀光芒',
  '/mall': '心意流转，用文化积分兑现美好回响',
  '/messages': '连接你我，不错过每一次认可与重要进展',
  '/profile': '记录成长轨迹，成就独一无二的自己'
};

// 当前页面标语
const currentPageSlogan = computed(() => {
  return pageSlogans[route.path] || '以客户为中心，用同侪认可点亮组织微光';
});

// 当前页面标题计算
const currentPageTitle = computed(() => {
  for (const group of navGroups.value) {
    const found = group.links.find(l => l.path === route.path);
    if (found) return found.name;
  }
  return '企业文化平台';
});

async function handleCheckIn() {
  if (growthStore.growth?.isCheckedInToday) return;
  const res = await growthStore.performCheckIn();
  message.success(`签到成功！EXP +${res.gainedExp} · 积分 +${res.gainedPoints}`);
}

async function handleLogout() {
  isAccountMenuOpen.value = false;
  await userStore.logout();
  message.success('已安全注销当前 SSO 统一身份会话');
  router.push('/login');
}
</script>

<template>
  <div class="min-h-screen bg-slate-50 flex font-sans">

    <!-- 1. 移动端遮罩背景 -->
    <div
      v-if="isMobileSidebarOpen"
      @click="isMobileSidebarOpen = false"
      class="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-xs lg:hidden"
    />

    <!-- 2. 左侧固定侧边栏 (Sidebar Navigation, 260px) -->
    <aside
      class="fixed top-0 bottom-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0"
      :class="isMobileSidebarOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'"
    >
      <!-- 2.1 顶部品牌区 -->
      <div class="h-16 flex items-center justify-between px-5 border-b border-slate-100 shrink-0">
        <router-link to="/dashboard" class="flex items-center gap-3 group" @click="isMobileSidebarOpen = false">
          <img :src="logoUrl" alt="翼声 Logo"
            class="w-9 h-9 object-contain shrink-0 drop-shadow-sm" />
          <div class="flex flex-col">
            <div class="flex items-center gap-1.5">
              <span class="text-base font-bold text-slate-900 tracking-tight">翼声</span>
              <span class="text-xs font-semibold text-blue-600">Yisheng</span>
            </div>
            <span class="text-[10px] text-slate-600 tracking-wide font-medium">企业文化社区操作系统</span>
          </div>
        </router-link>

        <button 
          @click="isMobileSidebarOpen = false"
          class="lg:hidden p-1 rounded-md text-slate-600 hover:text-slate-700 hover:bg-slate-100"
        >
          <X class="w-5 h-5" />
        </button>
      </div>


      <!-- 2.2 签到状态条快捷卡 -->
      <div class="p-3 mx-3 my-2 rounded-xl bg-gradient-to-r from-blue-50 via-indigo-50 to-amber-50/40 border border-blue-100/80">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-1.5 text-xs">
            <Sparkles class="w-3.5 h-3.5 text-amber-500" />
            <span class="font-bold text-slate-800">
              {{ growthStore.growth?.isCheckedInToday ? '今日已签到' : '每日签到打卡' }}
            </span>
          </div>
          <span class="text-[10px] text-slate-600">
            连签 {{ growthStore.growth?.continuousCheckInDays }} 天
          </span>
        </div>
        <div class="mt-2 flex items-center justify-between text-[11px]">
          <span class="text-slate-600">当前等级: <strong>{{ growthStore.growth?.levelTitle }}</strong></span>
          <NButton
            size="tiny"
            :type="growthStore.growth?.isCheckedInToday ? 'default' : 'warning'"
            :disabled="growthStore.growth?.isCheckedInToday"
            @click="handleCheckIn"
          >
            {{ growthStore.growth?.isCheckedInToday ? '已签到' : '签到 +15' }}
          </NButton>
        </div>
      </div>

      <!-- 2.3 核心纵向导航菜单 (分组排列，带激活高亮) -->
      <nav class="flex-1 overflow-y-auto px-3 py-2 space-y-5">
        <div v-for="group in navGroups" :key="group.title" class="space-y-1">
          <!-- 分组标题：浅灰胶囊底 + 左侧蓝色竖条，与下方菜单项明显区分 -->
          <div class="flex items-center gap-2 px-2.5 py-1.5 mb-2 rounded-md bg-slate-100/80 border-l-[3px] border-blue-500">
            <span class="text-[10px] font-bold text-slate-500 tracking-[0.12em]">
              {{ group.title }}
            </span>
          </div>
          <component
            :is="link.external ? 'a' : 'router-link'"
            v-for="link in group.links"
            :key="link.path"
            v-bind="link.external ? { href: link.path, target: '_blank', rel: 'noopener noreferrer' } : { to: link.path }"
            @click="isMobileSidebarOpen = false"
            class="flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-semibold transition-all group"
            :class="[
              !link.external && isLinkActive(link.path)
                ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/20'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
            ]"
          >
            <div class="flex items-center gap-2.5">
              <component
                :is="link.icon"
                class="w-4 h-4 transition-colors"
                :class="!link.external && isLinkActive(link.path) ? 'text-white' : 'text-slate-600 group-hover:text-blue-600'"
              />
              <span>{{ link.name }}</span>
            </div>

            <span
              v-if="link.badge"
              class="text-[10px] px-1.5 py-0.2 rounded font-bold"
              :class="[
                !link.external && isLinkActive(link.path)
                  ? 'bg-white/20 text-white'
                  : link.badge === 'Hot'
                  ? 'bg-amber-100 text-amber-800'
                  : link.external
                  ? 'text-slate-400'
                  : 'bg-indigo-100 text-indigo-800'
              ]"
            >
              {{ link.badge }}
            </span>
          </component>
        </div>
      </nav>

      <!-- 2.4 侧边栏底部：当前用户档案与 RBAC 快速切换 -->
      <div class="p-3 border-t border-slate-100 bg-slate-50/50 space-y-2 shrink-0">
        <!-- 积分小卡片 -->
        <router-link
          to="/mall"
          class="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200 text-xs hover:border-amber-300 transition-colors"
        >
          <div class="flex items-center gap-1.5">
            <Coins class="w-4 h-4 text-amber-500" />
            <span class="text-slate-600 font-medium">可用积分</span>
          </div>
          <span class="font-bold text-amber-600 tabular-nums">
            {{ growthStore.point?.balance ?? '--' }} 分
          </span>
        </router-link>

        <!-- 仅对拥有后台准入权限的账号显示运营后台入口 -->
        <button
          v-if="userStore.canEnterAdminConsole"
          type="button"
          @click="router.push('/admin/overview')"
          class="w-full flex items-center justify-between p-2 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer group"
        >
          <div class="flex items-center gap-1.5">
            <Sliders class="w-3.5 h-3.5 text-blue-300 group-hover:text-white transition-colors" />
            <span>进入运营后台</span>
          </div>
          <ExternalLink class="w-3.5 h-3.5 opacity-80 group-hover:translate-x-0.5 transition-transform" />
        </button>

        <!-- 当前已认证 SSO 账号卡与会话操作 -->
        <div class="relative">
          <button
            type="button"
            @click="isAccountMenuOpen = !isAccountMenuOpen"
            class="w-full flex items-center justify-between p-2 rounded-lg hover:bg-slate-200/50 transition-colors text-left cursor-pointer"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="relative shrink-0">
                <NAvatar
                  round
                  size="small"
                  :src="userStore.user?.avatar"
                  class="transition-all"
                  :class="userStore.equippedBadge ? 'ring-2 ring-amber-400 ring-offset-1 border-2 border-amber-300' : 'border border-slate-200'"
                />
                <span 
                  v-if="userStore.equippedBadge" 
                  class="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-amber-500 rounded-full border border-white"
                  title="已激活成就光环" 
                />
              </div>
              <div class="min-w-0 truncate">
                <div class="text-xs font-bold text-slate-900 truncate flex items-center gap-1">
                  <span>{{ userStore.user?.name }}</span>
                  <span v-if="userStore.user?.securityLevel" class="text-[9px] bg-slate-100 text-slate-700 font-bold px-1 rounded">
                    {{ userStore.user.securityLevel }}
                  </span>
                </div>
                <div class="text-[10px] text-slate-600 truncate">
                  {{ userStore.currentRoleInfo.name }} · {{ userStore.user?.empNo || 'YS-1001' }}
                </div>
              </div>
            </div>
            <ChevronDown class="w-3.5 h-3.5 text-slate-600 shrink-0" />
          </button>

          <div
            v-if="isAccountMenuOpen"
            class="absolute bottom-full left-0 right-0 mb-1.5 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50 text-xs"
          >
            <div class="px-3 py-2 border-b border-slate-100 space-y-0.5">
              <div class="font-bold text-slate-900 truncate">
                {{ userStore.user?.name }} · {{ userStore.currentRoleInfo.name }}
              </div>
              <div class="text-[10px] text-slate-500 truncate">
                {{ userStore.user?.deptPath || userStore.user?.department }}
              </div>
              <div class="text-[10px] text-slate-500 font-mono">
                {{ userStore.user?.securityLevel || 'L2' }} · {{ userStore.sessionContext?.mfaVerified ? 'MFA已核验' : '未验证MFA' }}
              </div>
            </div>
            <div class="p-1 space-y-0.5">
              <button
                type="button"
                @click="isAccountMenuOpen = false; router.push('/profile')"
                class="w-full text-left px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-50 font-medium flex items-center gap-2 transition-colors cursor-pointer"
              >
                <UserIcon class="w-3.5 h-3.5 text-slate-500" />
                <span>个人身份与权限档案</span>
              </button>
              <button
                type="button"
                @click="handleLogout"
                class="w-full text-left px-2.5 py-2 rounded-lg text-rose-600 hover:bg-rose-50 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut class="w-3.5 h-3.5" />
                <span>切换 SSO 账号 / 退出</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </aside>

    <!-- 3. 主内容区域 (偏移左侧栏 260px) -->
    <div class="flex-1 flex flex-col min-w-0 lg:ml-64">

      <!-- 3.1 顶部工作台上下文 Header -->
      <header class="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
        
        <!-- 左侧：汉堡按钮 + 当前视图名称与企业格言 -->
        <div class="flex items-center gap-3 min-w-0">
          <button
            @click="isMobileSidebarOpen = true"
            class="lg:hidden p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          >
            <Menu class="w-5 h-5" />
          </button>

          <div class="flex items-center gap-2.5 min-w-0">
            <h1 class="text-base font-bold text-slate-900 tracking-tight whitespace-nowrap">{{ currentPageTitle }}</h1>
            <div class="hidden md:flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50/80 border border-blue-100 text-[11px] text-blue-700 font-medium truncate max-w-lg shadow-2xs">
              <Sparkles class="w-3 h-3 text-amber-500 shrink-0" />
              <span class="truncate">“{{ currentPageSlogan }}”</span>
            </div>
          </div>
        </div>

        <!-- 右侧：全局快捷入口与状态指标 -->
        <div class="flex items-center gap-3 shrink-0">
          
          <!-- 签到快捷胶囊（响应式隐藏交给普通 span：naive 组件非分层样式会盖掉 Tailwind 的 hidden） -->
          <span class="hidden sm:inline-flex">
            <NButton
              size="small"
              :type="growthStore.growth?.isCheckedInToday ? 'default' : 'warning'"
              :disabled="growthStore.growth?.isCheckedInToday"
              @click="handleCheckIn"
            >
              <template #icon>
                <Check v-if="growthStore.growth?.isCheckedInToday" class="w-3.5 h-3.5 text-emerald-600" />
                <Sparkles v-else class="w-3.5 h-3.5 text-amber-200" />
              </template>
              {{ growthStore.growth?.isCheckedInToday ? '今日已签到' : '每日签到 +5 经验 / +10 积分' }}
            </NButton>
          </span>

          <!-- 跳转运营后台入口 (仅授权管理员可见) -->
          <button
            v-if="userStore.canEnterAdminConsole"
            type="button"
            @click="router.push('/admin/overview')"
            class="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-blue-300 hover:text-blue-700 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <Sliders class="w-3.5 h-3.5" />
            <span>运营后台</span>
            <ExternalLink class="w-3 h-3 text-slate-400" />
          </button>

          <!-- 当前账号权限与密级徽章（响应式隐藏交给普通 span，避开 naive 非分层样式覆盖 hidden） -->
          <span class="hidden sm:inline-flex">
            <NTag
              size="small"
              round
              :bordered="true"
              type="info"
            >
              <template #icon>
                <ShieldCheck class="w-3 h-3" />
              </template>
              {{ userStore.currentRoleInfo.name }} · {{ userStore.user?.securityLevel || 'L2' }}
            </NTag>
          </span>

          <!-- 消息提醒入口 (带动态未读红点) -->
          <router-link
            to="/messages"
            class="p-2 rounded-lg text-slate-600 hover:text-blue-600 hover:bg-slate-100 transition-colors relative"
            title="消息中心"
          >
            <Bell class="w-4 h-4" />
            <span 
              v-if="messageStore.unreadCount > 0"
              class="absolute top-1 right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white"
            >
              {{ messageStore.unreadCount }}
            </span>
          </router-link>

          <!-- 头像跳个人中心 -->
          <router-link to="/profile" title="进入个人中心" class="shrink-0">
            <NAvatar
              round
              size="small"
              :src="userStore.user?.avatar"
              class="hover:ring-2 hover:ring-blue-200 transition-all cursor-pointer"
              :class="userStore.equippedBadge ? 'ring-2 ring-amber-400 ring-offset-1 border border-amber-300' : 'border border-slate-200'"
            />
          </router-link>

          <!-- 安全退出 SSO -->
          <button
            type="button"
            @click="handleLogout"
            title="注销当前 SSO 会话"
            class="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
          >
            <LogOut class="w-4 h-4" />
          </button>
        </div>

      </header>

      <!-- 3.2 页面主内容路由视口 -->
      <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <router-view />
      </main>

      <!-- 3.3 页脚 (轻量企业规范) -->
      <footer class="border-t border-slate-200 bg-white text-slate-600 text-xs py-5 mt-auto">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div class="flex items-center gap-2">
            <span class="font-bold text-slate-800">翼声 Yisheng</span>
            <span>·</span>
            <span>企业内部文化运营平台 (Culture OS)</span>
            <span>·</span>
            <span>工作台模式</span>
          </div>
          <div class="flex items-center gap-4 text-slate-600">
            <router-link to="/culture" class="hover:text-blue-600 transition-colors">企业价值观准则</router-link>
            <span>·</span>
            <router-link to="/honor" class="hover:text-blue-600 transition-colors">荣誉名人堂</router-link>
            <template v-if="userStore.canEnterAdminConsole">
              <span>·</span>
              <router-link to="/admin/overview" class="hover:text-blue-600 transition-colors inline-flex items-center gap-1">
                <span>前往运营后台</span>
                <ExternalLink class="w-3 h-3" />
              </router-link>
            </template>
          </div>
        </div>
      </footer>

    </div>

    <!-- 新人首次进入引导：第一步强制改密（初始密码 123456），之后是平台功能速览 -->
    <OnboardingGuide
      v-model:show="showOnboarding"
      @completed="handleOnboardingCompleted"
    />

    <!-- 全局悬浮式意见反馈入口（2026-12-16 临时功能） -->
    <FeedbackFab />

  </div>
</template>
