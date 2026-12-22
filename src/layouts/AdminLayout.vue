<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NAvatar, useMessage } from 'naive-ui';
import { useUserStore } from '@/stores/user';
import { useGrowthStore } from '@/stores/growth';
import { useAdminOpsStore } from '@/stores/adminOps';
import { useFeedStore } from '@/stores/feed';
import { useIamStore } from '@/stores/iam';
import UserQuickInspectDrawer from '@/components/admin/UserQuickInspectDrawer.vue';
import type { PermissionCode } from '@/types';
import {
  LayoutGrid,
  FileStack,
  FileText,
  ListChecks,
  ShieldAlert,
  Users,
  Megaphone,
  CalendarDays,
  Package,
  ClipboardCheck,
  Award,
  KeyRound,
  ScrollText,
  Settings,
  ExternalLink,
  Menu,
  X,
  ChevronDown,
  LogOut,
  ShieldCheck,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquare,
  HeartHandshake
} from 'lucide-vue-next';

const route = useRoute();
const router = useRouter();
const message = useMessage();
const userStore = useUserStore();
const growthStore = useGrowthStore();
const adminOps = useAdminOpsStore();
const feedStore = useFeedStore();
const iamStore = useIamStore();

const isMobileSidebarOpen = ref(false);
const isSidebarCollapsed = ref(false);
const isAccountMenuOpen = ref(false);
const globalSearchQuery = ref('');
const isSearchFocused = ref(false);
const globalSearchInputRef = ref<HTMLInputElement | null>(null);

function handleGlobalShortcut(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    globalSearchInputRef.value?.focus();
    isSearchFocused.value = true;
  } else if (e.key === 'Escape' && isSearchFocused.value) {
    isSearchFocused.value = false;
    globalSearchInputRef.value?.blur();
  }
}

onMounted(async () => {
  window.addEventListener('keydown', handleGlobalShortcut);
  await Promise.all([
    userStore.fetchUser(),
    growthStore.loadGrowthData(),
    growthStore.loadMallData(),
    growthStore.loadAllOrdersForAdmin(),
    feedStore.loadPosts('全部'),
    loadPendingStoryCount()
  ]);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalShortcut);
});

interface AdminNavItem {
  key: string;
  label: string;
  path: string;
  icon: any;
  permission: PermissionCode;
  badge?: number;
  badgeTone?: 'amber' | 'rose';
}

interface AdminNavGroup {
  groupTitle: string;
  items: AdminNavItem[];
}

const pendingOrderCount = computed(
  () => growthStore.allOrders.filter(o => o.status === 'PENDING_DELIVERY').length
);

// 夸夸墙待审卡数量（侧栏角标 + 直达入口）
const pendingPraiseCount = computed(
  () => feedStore.praiseCards.filter(c => (c.status || 'NORMAL') === 'PENDING').length
);

// 企业故事投稿待审核数（侧栏角标，2026-12-22：让审核入口在后台任何页面都可见）
const pendingStorySubmissionCount = ref(0);
async function loadPendingStoryCount() {
  if (!userStore.accessToken) return;
  try {
    const res = await fetch('/api/admin/culture/story-submissions?status=PENDING', {
      headers: { Authorization: `Bearer ${userStore.accessToken}` }
    });
    if (!res.ok) return;
    const data = await res.json();
    pendingStorySubmissionCount.value = Number(data?.counts?.PENDING ?? data?.items?.length ?? 0);
  } catch { /* 静默降级，不阻断后台 */ }
}

const allNavGroups = computed<AdminNavGroup[]>(() => [
  {
    groupTitle: '数据驾驶舱',
    items: [
      { key: 'overview', label: '运营数据驾驶舱', path: '/admin/overview', icon: LayoutGrid, permission: 'admin:console:enter' }
    ]
  },
  {
    groupTitle: '内容与风控',
    items: [
      { key: 'content', label: '内容与话题管理', path: '/admin/content', icon: FileStack, permission: 'community:moderate' },
      {
        key: 'praise',
        label: '夸夸墙管理',
        path: '/admin/praise',
        icon: HeartHandshake,
        permission: 'community:moderate',
        badge: pendingPraiseCount.value || undefined,
        badgeTone: 'amber'
      },
      {
        key: 'culture',
        label: '企业文化内容管理',
        path: '/admin/culture',
        icon: FileText,
        permission: 'content:publish',
        badge: pendingStorySubmissionCount.value || undefined,
        badgeTone: 'amber'
      },
      { key: 'tasks', label: '成长任务管理', path: '/admin/tasks', icon: ListChecks, permission: 'activity:publish' },
      {
        key: 'moderation',
        label: '安全风控审核台',
        path: '/admin/moderation',
        icon: ShieldAlert,
        permission: 'community:moderate',
        badge: adminOps.pendingModerationCount || undefined,
        badgeTone: 'rose'
      }
    ]
  },
  {
    groupTitle: '用户与创作者',
    items: [
      {
        key: 'users',
        label: '用户与创作者体系',
        path: '/admin/users',
        icon: Users,
        permission: 'admin:console:enter',
        badge: adminOps.pendingAppealCount || undefined,
        badgeTone: 'amber'
      }
    ]
  },
  {
    groupTitle: '运营与商业化',
    items: [
      { key: 'operations', label: '运营位与触达中心', path: '/admin/operations', icon: Megaphone, permission: 'banner:manage' },
      { key: 'activities', label: '官方活动管理', path: '/admin/activities', icon: CalendarDays, permission: 'activity:publish' },
      { key: 'mall-items', label: '福利商品管理', path: '/admin/mall-items', icon: Package, permission: 'mall:inventory' },
      {
        key: 'mall-orders',
        label: '兑换订单核销',
        path: '/admin/mall-orders',
        icon: ClipboardCheck,
        permission: 'mall:verify',
        badge: pendingOrderCount.value || undefined,
        badgeTone: 'amber'
      },
      { key: 'honors', label: '荣誉与认证授勋', path: '/admin/honors', icon: Award, permission: 'honor:grant' }
    ]
  },
  {
    groupTitle: '权限与系统审计',
    items: [
      { key: 'rbac', label: '后台权限分配', path: '/admin/rbac', icon: KeyRound, permission: 'iam:org:manage' },
      { key: 'logs', label: '权限审计日志', path: '/admin/logs', icon: ScrollText, permission: 'audit:read' },
      { key: 'feedback', label: '平台意见反馈', path: '/admin/feedback', icon: MessageSquare, permission: 'system:config' },
      { key: 'settings', label: '前台系统配置', path: '/admin/settings', icon: Settings, permission: 'system:config' }
    ]
  }
]);

// 严格按当前账号 RBAC 角色与 ABAC 属性策略动态过滤可见菜单
const navGroups = computed<AdminNavGroup[]>(() =>
  allNavGroups.value
    .map(group => ({
      ...group,
      items: group.items.filter(item => userStore.can(item.permission))
    }))
    .filter(group => group.items.length > 0)
);

const activeSectionKey = computed(() => {
  const sec = route.params.section as string | undefined;
  if (sec === 'audit') return 'moderation';
  if (sec === 'banners') return 'operations';
  return sec || 'overview';
});

const currentBreadcrumb = computed(() => {
  for (const grp of allNavGroups.value) {
    const matched = grp.items.find(i => i.key === activeSectionKey.value);
    if (matched) {
      return { group: grp.groupTitle, page: matched.label };
    }
  }
  return { group: '运营后台', page: '统一权限校验' };
});

// 全局快捷搜索结果
interface SearchResultItem {
  id: string;
  category: string;
  title: string;
  meta: string;
  path: string;
}

const searchResults = computed<SearchResultItem[]>(() => {
  const q = globalSearchQuery.value.trim().toLowerCase();
  if (!q) return [];
  const results: SearchResultItem[] = [];

  for (const grp of navGroups.value) {
    for (const nav of grp.items) {
      if (nav.label.toLowerCase().includes(q) || grp.groupTitle.toLowerCase().includes(q)) {
        results.push({
          id: `nav_${nav.key}`,
          category: '功能模块',
          title: nav.label,
          meta: grp.groupTitle,
          path: nav.path
        });
      }
    }
  }

  for (const m of iamStore.members) {
    if (
      m.name.toLowerCase().includes(q) ||
      m.empNo.toLowerCase().includes(q) ||
      m.department.toLowerCase().includes(q)
    ) {
      results.push({
        id: `usr_${m.id}`,
        category: '用户',
        title: `${m.name} (${m.empNo})`,
        meta: m.department,
        path: `/admin/users?q=${encodeURIComponent(m.name)}`
      });
    }
  }

  for (const p of feedStore.posts.slice(0, 20)) {
    if (p.content.toLowerCase().includes(q) || p.topic.toLowerCase().includes(q)) {
      results.push({
        id: `post_${p.id}`,
        category: '内容',
        title: p.content.slice(0, 36),
        meta: `${p.author.name} · ${p.topic}`,
        path: `/admin/content?q=${encodeURIComponent(p.author.name)}`
      });
    }
  }

  for (const t of adminOps.topics) {
    if (t.name.toLowerCase().includes(q) || t.synonyms.some(s => s.toLowerCase().includes(q))) {
      results.push({
        id: `top_${t.id}`,
        category: '话题',
        title: `#${t.name}`,
        meta: `${t.postCount} 篇内容 · 权重 ${t.weight}`,
        path: '/admin/content?tab=topics'
      });
    }
  }

  return results.slice(0, 8);
});

function handleSelectSearchResult(item: SearchResultItem) {
  isSearchFocused.value = false;
  globalSearchQuery.value = '';
  router.push(item.path);
}

function handleBackToPortal() {
  router.push('/dashboard');
}

async function handleLogout() {
  isAccountMenuOpen.value = false;
  await userStore.logout();
  message.success('已退出后台并注销 SSO 会话');
  router.push('/login');
}
</script>

<template>
  <div class="min-h-screen bg-[#F8FAFC] flex font-sans text-slate-900">
    <!-- 移动端遮罩 -->
    <div
      v-if="isMobileSidebarOpen"
      @click="isMobileSidebarOpen = false"
      class="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs lg:hidden"
    />

    <!-- 左侧固定可折叠多级导航栏 -->
    <aside
      class="fixed top-0 bottom-0 left-0 z-50 bg-white border-r border-slate-200 flex flex-col transition-all duration-200 ease-out lg:translate-x-0"
      :class="[
        isSidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-64',
        isMobileSidebarOpen ? 'w-64 translate-x-0 shadow-xl' : 'w-64 -translate-x-full'
      ]"
    >
      <!-- 后台品牌与折叠控制 -->
      <div class="h-14 flex items-center justify-between px-3.5 border-b border-slate-100 shrink-0">
        <router-link
          to="/admin/overview"
          @click="isMobileSidebarOpen = false"
          class="flex items-center gap-2.5 min-w-0 group"
        >
          <div class="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center text-white font-bold text-sm shrink-0 group-hover:bg-blue-700 transition-colors">
            翼
          </div>
          <div v-if="!isSidebarCollapsed" class="leading-tight truncate">
            <div class="text-sm font-bold text-slate-900 tracking-tight truncate">社区运营控制台</div>
            <div class="text-[11px] text-slate-400 font-medium truncate">Community Operations</div>
          </div>
        </router-link>

        <button
          type="button"
          @click="isSidebarCollapsed = !isSidebarCollapsed"
          :title="isSidebarCollapsed ? '展开侧边栏' : '收起侧边栏'"
          class="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
        >
          <PanelLeftOpen v-if="isSidebarCollapsed" class="w-4 h-4" />
          <PanelLeftClose v-else class="w-4 h-4" />
        </button>

        <button
          type="button"
          @click="isMobileSidebarOpen = false"
          class="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- 多级运营导航 -->
      <nav class="flex-1 overflow-y-auto px-2.5 py-4 space-y-4">
        <div v-for="group in navGroups" :key="group.groupTitle" class="space-y-1">
          <!-- 一级分组标题：浅灰胶囊底 + 左侧蓝色竖条，与菜单项明显分层 -->
          <div
            v-if="!isSidebarCollapsed"
            class="flex items-center px-2.5 py-1.5 mb-2 rounded-md bg-slate-100/80 border-l-[3px] border-blue-500"
          >
            <span class="text-[10px] font-bold text-slate-500 tracking-[0.12em]">
              {{ group.groupTitle }}
            </span>
          </div>
          <div v-else class="border-t border-slate-100 mx-2 my-1" />

          <router-link
            v-for="item in group.items"
            :key="item.key"
            :to="item.path"
            :title="isSidebarCollapsed ? item.label : undefined"
            @click="isMobileSidebarOpen = false"
            class="flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors"
            :class="[
              activeSectionKey === item.key
                ? 'bg-slate-900 text-white font-semibold'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70',
              isSidebarCollapsed ? 'lg:justify-center lg:px-0' : ''
            ]"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <component
                :is="item.icon"
                class="w-4 h-4 shrink-0"
                :class="activeSectionKey === item.key ? 'text-blue-300' : 'text-slate-400'"
              />
              <span v-if="!isSidebarCollapsed" class="truncate whitespace-nowrap">{{ item.label }}</span>
            </div>
            <span
              v-if="item.badge && !isSidebarCollapsed"
              class="text-[10px] font-semibold px-1.5 py-0.5 rounded tabular-nums shrink-0"
              :class="item.badgeTone === 'rose'
                ? 'bg-rose-500 text-white'
                : activeSectionKey === item.key
                  ? 'bg-amber-400 text-slate-900'
                  : 'bg-amber-100 text-amber-800'"
            >
              {{ item.badge }}
            </span>
          </router-link>
        </div>
      </nav>

      <!-- 底部返回员工端 & 管理员会话信息 -->
      <div class="p-2.5 border-t border-slate-100 space-y-1.5 shrink-0 bg-white">
        <button
          type="button"
          @click="handleBackToPortal"
          :title="isSidebarCollapsed ? '返回员工端' : undefined"
          class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-blue-700 hover:bg-blue-50/70 transition-colors cursor-pointer"
          :class="isSidebarCollapsed ? 'lg:justify-center lg:px-0' : ''"
        >
          <ExternalLink class="w-4 h-4 shrink-0" />
          <span v-if="!isSidebarCollapsed" class="whitespace-nowrap">返回员工社区端</span>
        </button>

        <div class="relative">
          <button
            type="button"
            @click="isAccountMenuOpen = !isAccountMenuOpen"
            class="w-full flex items-center justify-between px-2 py-2 rounded-lg hover:bg-slate-50 transition-colors text-left cursor-pointer"
            :class="isSidebarCollapsed ? 'lg:justify-center lg:px-0' : ''"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <NAvatar
                round
                size="small"
                :src="userStore.user?.avatar"
                class="border border-slate-200 shrink-0"
              />
              <div v-if="!isSidebarCollapsed" class="min-w-0">
                <div class="text-xs font-bold text-slate-900 truncate">
                  {{ userStore.user?.name || '管理员' }}
                </div>
                <div class="text-[11px] text-slate-500 truncate">
                  {{ userStore.currentRoleInfo.name }} · {{ userStore.user?.securityLevel || 'L2' }}
                </div>
              </div>
            </div>
            <ChevronDown v-if="!isSidebarCollapsed" class="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          <div
            v-if="isAccountMenuOpen"
            class="absolute bottom-full left-0 w-56 mb-1.5 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50 text-xs"
          >
            <div class="px-3 py-2 border-b border-slate-100 space-y-0.5">
              <div class="font-bold text-slate-900 truncate">
                {{ userStore.user?.name }} ({{ userStore.user?.empNo }})
              </div>
              <div class="text-[10px] text-slate-500 truncate">
                {{ userStore.user?.deptPath || userStore.user?.department }}
              </div>
            </div>
            <div class="p-1 space-y-0.5">
              <button
                type="button"
                @click="isAccountMenuOpen = false; handleBackToPortal()"
                class="w-full text-left px-2.5 py-2 rounded-lg text-slate-700 hover:bg-slate-50 font-medium flex items-center gap-2 transition-colors cursor-pointer"
              >
                <ExternalLink class="w-3.5 h-3.5 text-slate-500" />
                <span>返回员工端工作台</span>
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

    <!-- 右侧主工作区 -->
    <div
      class="flex-1 flex flex-col min-w-0 transition-all duration-200"
      :class="isSidebarCollapsed ? 'lg:ml-[72px]' : 'lg:ml-64'"
    >
      <!-- 顶部全局搜索 / 面包屑 / 管理员状态栏 -->
      <header class="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
        <div class="flex items-center gap-3 min-w-0">
          <button
            type="button"
            @click="isMobileSidebarOpen = true"
            class="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
          >
            <Menu class="w-5 h-5" />
          </button>

          <nav class="flex items-center gap-2 text-xs min-w-0">
            <span class="text-slate-400 font-medium whitespace-nowrap">{{ currentBreadcrumb.group }}</span>
            <span class="text-slate-300">/</span>
            <span class="text-slate-900 font-semibold truncate">{{ currentBreadcrumb.page }}</span>
          </nav>
        </div>

        <!-- 中部：全局指令检索 (⌘K) -->
        <div class="relative hidden md:block w-72 lg:w-88">
          <div class="relative flex items-center">
            <Search class="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              ref="globalSearchInputRef"
              v-model="globalSearchQuery"
              @focus="isSearchFocused = true"
              @blur="setTimeout(() => { isSearchFocused = false; }, 160)"
              type="text"
              placeholder="全局检索用户、内容、话题或功能 (⌘K)"
              class="w-full h-8 pl-8 pr-12 rounded-lg bg-slate-100/80 border border-slate-200/80 focus:bg-white focus:border-blue-500 text-xs text-slate-800 placeholder:text-slate-400 outline-none transition-colors"
            />
            <span class="absolute right-2 px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono text-slate-400 pointer-events-none">
              ⌘K
            </span>
          </div>

          <div
            v-if="isSearchFocused && globalSearchQuery.trim()"
            class="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-50 text-xs"
          >
            <div v-if="searchResults.length === 0" class="px-3.5 py-4 text-center text-slate-400">
              未检索到匹配项，请尝试用户姓名、工号或模块名
            </div>
            <button
              v-for="res in searchResults"
              :key="res.id"
              type="button"
              @mousedown.prevent="handleSelectSearchResult(res)"
              class="w-full text-left px-3.5 py-2 hover:bg-slate-50 flex items-center justify-between gap-2 transition-colors cursor-pointer"
            >
              <div class="min-w-0">
                <div class="font-semibold text-slate-900 truncate">{{ res.title }}</div>
                <div class="text-[11px] text-slate-500 truncate">{{ res.meta }}</div>
              </div>
              <span class="text-[10px] font-semibold text-blue-700 shrink-0">{{ res.category }}</span>
            </button>
          </div>
        </div>

        <!-- 右侧：安全上下文状态与返回前台 -->
        <div class="flex items-center gap-2.5 shrink-0">
          <span class="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-medium">
            <ShieldCheck class="w-3.5 h-3.5 text-blue-600" />
            <span class="tabular-nums">
              {{ userStore.user?.securityLevel || 'L2' }} ·
              {{ userStore.sessionContext?.networkZone || 'INTRANET' }} ·
              {{ userStore.sessionContext?.mfaVerified ? 'MFA 已核验' : '未验证 MFA' }}
            </span>
          </span>

          <span class="hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[11px] font-semibold whitespace-nowrap">
            生产环境
          </span>

          <button
            type="button"
            @click="handleBackToPortal"
            class="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ExternalLink class="w-3.5 h-3.5 text-slate-500" />
            <span>返回员工端</span>
          </button>

          <button
            type="button"
            @click="handleLogout"
            title="注销 SSO 会话"
            class="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
          >
            <LogOut class="w-4 h-4" />
          </button>
        </div>
      </header>

      <!-- 主工作区视口 -->
      <main class="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        <router-view />
      </main>
    </div>

    <!-- 全局 360° 用户画像与治理抽屉 -->
    <UserQuickInspectDrawer />
  </div>
</template>
