<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { useTimeFormat } from '@/composables/useTimeFormat';
import { useRouter } from 'vue-router';
import {
  NButton,
  NTag,
  NAvatar,
  NInput,
  NProgress,
  NSwitch,
  NEmpty,
  NPopconfirm,
  useMessage
} from 'naive-ui';
import { useUserStore } from '@/stores/user';
import { useGrowthStore } from '@/stores/growth';
import { useHonorStore } from '@/stores/honor';
import { useFeedStore } from '@/stores/feed';
import {
  Award,
  Coins,
  Settings,
  LogOut,
  Save,
  RotateCcw,
  Plus,
  Mail,
  Building2,
  Calendar,
  ShieldCheck,
  ChevronRight,
  MessageSquare,
  Medal,
  ArrowUpRight,
  HeartHandshake,
  Trash2
} from 'lucide-vue-next';

const router = useRouter();
const message = useMessage();
const { smartTime } = useTimeFormat();
const userStore = useUserStore();
const growthStore = useGrowthStore();
const honorStore = useHonorStore();
const feedStore = useFeedStore();

// 2026-12-22：直接打开个人档案时也要加载动态列表（原来只靠其它页面预热，刷新后可能为空）
onMounted(() => { void feedStore.loadPosts(); });

const activeTab = ref<'PROFILE' | 'ARCHIVES' | 'POSTS' | 'SETTINGS'>('PROFILE');

// ===== 修改密码（测试员工自助）=====
const pwdOld = ref('');
const pwdNew = ref('');
const pwdConfirm = ref('');
const pwdSaving = ref(false);
async function handleChangePassword() {
  if (!pwdOld.value || !pwdNew.value || !pwdConfirm.value) {
    message.warning('请填写完整密码信息'); return;
  }
  if (pwdNew.value.length < 6) { message.warning('新密码至少 6 位'); return; }
  if (pwdNew.value !== pwdConfirm.value) { message.warning('两次输入的新密码不一致'); return; }
  if (pwdNew.value === pwdOld.value) { message.warning('新密码不能与旧密码相同'); return; }
  pwdSaving.value = true;
  try {
    let token = '';
    try { token = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}').token || ''; } catch { /* noop */ }
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ oldPassword: pwdOld.value, newPassword: pwdNew.value })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || '密码修改失败');
    message.success('密码修改成功，下次登录请使用新密码');
    pwdOld.value = ''; pwdNew.value = ''; pwdConfirm.value = '';
  } catch (e: any) {
    message.error(e?.message || '密码修改失败');
  } finally { pwdSaving.value = false; }
}

// 2026-12-19：不再为未填写资料的新员工预填假简介、假技能标签。
const DEFAULT_BIO = '';

// 编辑资料表单
const editBio = ref(userStore.user?.bio || DEFAULT_BIO);
const newSkill = ref('');
const skillsList = ref<string[]>([...(userStore.user?.skills || [])]);
const isSaving = ref(false);

// 设置开关
const settingNotifyEmail = ref(userStore.user?.preferences?.notifyEmail ?? true);
const settingNotifyPraise = ref(userStore.user?.preferences?.notifyPraise ?? true);
const settingPublicProfile = ref(userStore.user?.preferences?.publicProfile ?? true);

// 监听 store 异步加载完成后同步表单与偏好初值
watch(
  () => userStore.user,
  (val) => {
    if (val) {
      editBio.value = val.bio?.trim() || DEFAULT_BIO;
      skillsList.value = [...(val.skills || [])];
      if (val.preferences) {
        settingNotifyEmail.value = val.preferences.notifyEmail;
        settingNotifyPraise.value = val.preferences.notifyPraise;
        settingPublicProfile.value = val.preferences.publicProfile;
      }
    }
  },
  { immediate: true }
);

function formatTenure(joinedAt?: string): string {
  if (!joinedAt) return '司龄计算中';
  const start = new Date(`${joinedAt}T00:00:00`);
  const refDate = new Date();
  if (Number.isNaN(start.getTime())) return `${joinedAt} 入职`;
  let totalMonths =
    (refDate.getFullYear() - start.getFullYear()) * 12 + (refDate.getMonth() - start.getMonth());
  if (refDate.getDate() < start.getDate()) {
    totalMonths -= 1;
  }
  totalMonths = Math.max(0, totalMonths);
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years === 0) {
    return `入职不足 1 年 (${Math.max(1, months)}个月 · ${joinedAt} 入职)`;
  }
  return months > 0
    ? `司龄 ${years}年${months}个月 (${joinedAt} 入职)`
    : `司龄 ${years}年 (${joinedAt} 入职)`;
}

const displayBio = computed(() => {
  return userStore.user?.bio?.trim() || editBio.value.trim() || DEFAULT_BIO;
});

// 灵感宣言快捷模板
const bioPresets = [
  '保持对代码的敬畏，践行第一性原理；热衷敏捷架构与同侪文化。',
  '以客户价值为罗盘，把每一次技术交付打磨成团队的骄傲。',
  '保持好奇与坦诚，在跨团队协作中创造可持续的组织影响力。'
];

// 推荐业务技能快捷标签
const recommendedSkills = ['云原生架构', 'AI 工程化', '敏捷教练', '跨团队协同', '用户洞察', '高并发治理'];

const availableRecommendedSkills = computed(() => {
  return recommendedSkills.filter(s => !skillsList.value.includes(s));
});

// 个人荣誉与动态过滤
const myHonors = computed(() => {
  const uname = userStore.user?.name;
  if (!uname) return [];
  return honorStore.honors.filter(h => h.recipientName === uname);
});

const myPosts = computed(() => {
  const uid = userStore.user?.id;
  const uname = userStore.user?.name;
  return feedStore.posts.filter(
    p => (uid ? p.author.id === uid : false) || (uname ? p.author.name === uname : false) || p.isCollected
  );
});

/** 仅能删除自己发布的动态（收藏的别人的动态不显示删除入口） */
function isOwnPost(post: any): boolean {
  return !!userStore.user?.id && post?.author?.id === userStore.user.id;
}

async function handleDeletePost(postId: string) {
  try {
    await feedStore.deletePost(postId);
    message.success('动态已删除');
  } catch (e: any) {
    message.error(e?.message || '删除失败');
  }
}

function addSkill(skillName?: string) {
  const target = (typeof skillName === 'string' ? skillName : newSkill.value).trim();
  if (!target) return;
  if (skillsList.value.length >= 12) {
    message.warning('技能标签最多保留 12 项');
    return;
  }
  if (!skillsList.value.includes(target)) {
    skillsList.value.push(target);
  }
  if (typeof skillName !== 'string') {
    newSkill.value = '';
  }
}

function removeSkill(idx: number) {
  skillsList.value.splice(idx, 1);
}

function resetProfileForm() {
  editBio.value = userStore.user?.bio?.trim() || DEFAULT_BIO;
  skillsList.value = [...(userStore.user?.skills || ['Vue 3', 'TypeScript', '微服务', '领域驱动设计', '团队协同'])];
  message.info('已还原为当前保存的资料内容');
}

async function handleSaveProfile() {
  isSaving.value = true;
  try {
    await userStore.updateProfile({
      bio: editBio.value,
      skills: skillsList.value
    });
    message.success('个人文化档案已保存');
  } finally {
    isSaving.value = false;
  }
}

async function handleSettingChange(label: string, val: boolean) {
  await userStore.updatePreferences({
    notifyEmail: settingNotifyEmail.value,
    notifyPraise: settingNotifyPraise.value,
    publicProfile: settingPublicProfile.value
  });
  message.success(`「${label}」已${val ? '开启' : '关闭'}`);
}

async function handleLogout() {
  await userStore.logout();
  message.success('已安全注销当前 SSO 会话');
  router.push('/login');
}

async function handleQuickCheckIn() {
  if (growthStore.growth?.isCheckedInToday) {
    router.push({ path: '/growth', query: { section: 'tasks' } });
    return;
  }
  const res = await growthStore.performCheckIn();
  message.success(`签到成功！EXP +${res.gainedExp} · 积分 +${res.gainedPoints}`);
}

const remainingExpToNext = computed(() => {
  if (!growthStore.growth) return 0;
  return Math.max(0, growthStore.growth.nextLevelExp - growthStore.growth.currentExp);
});

const wishlistTargetPoints = computed(() => {
  if (!growthStore.wishlistItem) return 0;
  return growthStore.getDiscountedPrice(growthStore.wishlistItem.points);
});

const wishlistProgressPct = computed(() => {
  if (!wishlistTargetPoints.value) return 0;
  const bal = growthStore.point?.balance ?? 0;
  return Math.min(100, Math.round((bal / wishlistTargetPoints.value) * 100));
});

const praiseRatioPct = computed(() => {
  const got = userStore.user?.praiseCount ?? 0;
  const sent = userStore.user?.praiseSentCount ?? 0;
  const total = got + sent;
  return total > 0 ? Math.round((got / total) * 100) : 0;
});

const tabs = [
  { key: 'PROFILE' as const, label: '资料与技能' },
  { key: 'ARCHIVES' as const, label: '成长与荣誉档案' },
  { key: 'POSTS' as const, label: '我的动态与收藏' },
  { key: 'SETTINGS' as const, label: '系统偏好设置' }
];
</script>

<template>
  <div class="space-y-6 w-full">

    <!-- 1. 个人名片（独立白卡） -->
    <section class="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
      <!-- 头像 + 身份信息 + 快捷跳转操作 -->
      <div class="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div class="flex flex-col sm:flex-row sm:items-center gap-5 min-w-0">
          <NAvatar
            round
            :size="88"
            :src="userStore.user?.avatar"
            class="shrink-0 border-[3px] border-blue-100 shadow-sm"
          />

          <div class="space-y-1.5 min-w-0">
            <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <h2 class="text-[22px] font-bold tracking-tight text-slate-900">
                {{ userStore.user?.name || '林语澄' }}
              </h2>
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-semibold">
                <Award class="w-3 h-3" /> {{ userStore.currentRoleInfo.name }}
              </span>
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[11px] font-semibold">
                <Sparkles class="w-3 h-3" /> {{ growthStore.growth?.levelTitle }}
              </span>
            </div>

            <div class="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{{ userStore.user?.department }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ userStore.user?.jobTitle }}</span>
              <span aria-hidden="true">·</span>
              <span class="tabular-nums">{{ formatTenure(userStore.user?.joinedAt) }}</span>
            </div>

            <p class="text-xs text-slate-700 max-w-2xl pt-0.5 leading-relaxed">
              {{ displayBio }}
            </p>
          </div>
        </div>

        <!-- 右侧动作组 -->
        <div class="flex flex-wrap items-center gap-2.5 shrink-0">
          <NButton
            size="small"
            secondary
            @click="router.push('/growth')"
          >
            <template #icon><Award class="w-3.5 h-3.5" /></template>
            管理勋章与等级
          </NButton>
          <NButton
            size="small"
            type="primary"
            @click="router.push('/mall')"
          >
            <template #icon><Coins class="w-3.5 h-3.5" /></template>
            积分福利兑换
          </NButton>
        </div>
      </div>

    </section>

    <!-- 1.5 四项核心资产卡（独立白卡，参考个人档案版式） -->
    <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <!-- 1. 同侪认可 -->
        <button
          @click="router.push({ path: '/community', query: { tab: 'praise' } })"
          class="bg-white hover:bg-slate-50/90 rounded-2xl border border-slate-200/90 shadow-xs px-5 py-4 text-left transition-all hover:shadow-sm cursor-pointer group flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
        >
          <div class="flex items-center justify-between gap-2 w-full">
            <span class="text-xs font-medium text-slate-600 inline-flex items-center gap-1.5"><HeartHandshake class="w-3.5 h-3.5 text-blue-600" />同侪认可</span>
            <span class="text-[11px] font-medium text-slate-500 group-hover:text-blue-700 transition-colors inline-flex items-center gap-0.5">
              <span>夸夸墙</span>
              <ArrowUpRight class="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </div>

          <div class="flex items-baseline gap-1.5">
            <span class="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {{ userStore.user?.praiseCount ?? 0 }}
            </span>
            <span class="text-xs text-slate-500">次获赞</span>
          </div>

          <div class="space-y-1.5 w-full">
            <div class="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                class="h-full rounded-full bg-blue-700 transition-all duration-300"
                :style="{ width: `${praiseRatioPct}%` }"
              />
            </div>
            <div class="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
              <span>已发出 {{ userStore.user?.praiseSentCount ?? 0 }} 次</span>
              <span class="group-hover:text-blue-700 transition-colors">去写感谢卡</span>
            </div>
          </div>
        </button>

        <!-- 2. 累计成长经验 -->
        <button
          @click="router.push('/growth')"
          class="bg-white hover:bg-slate-50/90 rounded-2xl border border-slate-200/90 shadow-xs px-5 py-4 text-left transition-all hover:shadow-sm cursor-pointer group flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
        >
          <div class="flex items-center justify-between gap-2 w-full">
            <span class="text-xs font-medium text-slate-600 inline-flex items-center gap-1.5"><Award class="w-3.5 h-3.5 text-amber-600" />累计成长经验</span>
            <span class="text-[11px] font-semibold text-blue-700 tabular-nums inline-flex items-center gap-0.5">
              <span>Lv.{{ growthStore.growth?.level ?? 1 }} · {{ growthStore.expProgressPercentage }}%</span>
              <ArrowUpRight class="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </div>

          <div class="flex items-baseline gap-1.5">
            <span class="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {{ (growthStore.growth?.currentExp ?? 0).toLocaleString() }}
            </span>
            <span class="text-xs text-slate-500">EXP</span>
          </div>

          <div class="space-y-1.5 w-full">
            <div class="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                class="h-full rounded-full bg-blue-700 transition-all duration-500"
                :style="{ width: `${growthStore.expProgressPercentage}%` }"
              />
            </div>
            <div class="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
              <span>距下级还差 {{ remainingExpToNext }} EXP</span>
              <span class="group-hover:text-blue-700 transition-colors">查看特权</span>
            </div>
          </div>
        </button>

        <!-- 3. 可用福利积分 -->
        <button
          @click="router.push('/mall?tab=LEDGER')"
          class="bg-white hover:bg-slate-50/90 rounded-2xl border border-slate-200/90 shadow-xs px-5 py-4 text-left transition-all hover:shadow-sm cursor-pointer group flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
        >
          <div class="flex items-center justify-between gap-2 w-full">
            <span class="text-xs font-medium text-slate-600 inline-flex items-center gap-1.5"><Coins class="w-3.5 h-3.5 text-indigo-600" />可用福利积分</span>
            <span class="text-[11px] font-medium text-slate-600 group-hover:text-blue-700 transition-colors inline-flex items-center gap-0.5">
              <span>{{ growthStore.discountInfo.label }}</span>
              <ArrowUpRight class="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </div>

          <div class="flex items-baseline gap-1.5">
            <span class="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {{ growthStore.point?.balance ?? 0 }}
            </span>
            <span class="text-xs text-slate-500">分</span>
          </div>

          <div class="space-y-1.5 w-full">
            <div class="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                class="h-full rounded-full bg-blue-700 transition-all duration-500"
                :style="{ width: `${wishlistProgressPct}%` }"
              />
            </div>
            <div class="flex items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
              <span class="truncate">
                {{ growthStore.wishlistItem ? `心愿进度 ${wishlistProgressPct}%` : '可兑换内部福利' }}
              </span>
              <span class="group-hover:text-blue-700 transition-colors shrink-0">查看明细</span>
            </div>
          </div>
        </button>

        <!-- 4. 连续文化签到 -->
        <button
          @click="handleQuickCheckIn"
          class="bg-white hover:bg-slate-50/90 rounded-2xl border border-slate-200/90 shadow-xs px-5 py-4 text-left transition-all hover:shadow-sm cursor-pointer group flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
        >
          <div class="flex items-center justify-between gap-2 w-full">
            <span class="text-xs font-medium text-slate-600 inline-flex items-center gap-1.5"><Calendar class="w-3.5 h-3.5 text-emerald-600" />连续文化签到</span>
            <span
              class="text-[11px] font-semibold inline-flex items-center gap-0.5"
              :class="growthStore.growth?.isCheckedInToday ? 'text-emerald-700' : 'text-blue-700'"
            >
              <span>{{ growthStore.growth?.isCheckedInToday ? '今日已签' : '点击立即签到' }}</span>
              <ArrowUpRight class="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </div>

          <div class="flex items-baseline gap-1.5">
            <span class="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {{ growthStore.growth?.continuousCheckInDays ?? 0 }}
            </span>
            <span class="text-xs text-slate-500">天</span>
          </div>

          <div class="space-y-1.5 w-full">
            <!-- 7日连续打卡节奏条 -->
            <div class="grid grid-cols-7 gap-1" aria-hidden="true">
              <span
                v-for="day in 7"
                :key="day"
                class="h-1.5 rounded-full transition-colors"
                :class="day < 7 || growthStore.growth?.isCheckedInToday ? 'bg-blue-700' : 'bg-slate-200'"
              />
            </div>
            <div class="flex items-center justify-between text-[11px] text-slate-500">
              <span>{{ growthStore.growth?.isCheckedInToday ? '已保持本周全勤' : '今日可领 +30 EXP' }}</span>
              <span class="group-hover:text-blue-700 transition-colors">
                {{ growthStore.growth?.isCheckedInToday ? '日常任务' : '立即打卡' }}
              </span>
            </div>
          </div>
        </button>
    </section>

    <!-- 2. 主工作区左右分栏：左侧常驻档案概览 (4/12) + 右侧功能编辑与档案面板 (8/12) -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

      <!-- 左侧常驻身份档案与成长快照 -->
      <aside class="lg:col-span-4 space-y-5">

        <!-- 组织归属与基本信息 -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <h3 class="text-sm font-bold text-slate-900">组织与联系信息</h3>

          <div class="divide-y divide-slate-100 text-xs">
            <div class="py-2.5 flex items-center justify-between gap-3">
              <span class="text-slate-500 flex items-center gap-1.5 shrink-0">
                <Building2 class="w-3.5 h-3.5 text-slate-400" />
                <span>所属部门</span>
              </span>
              <span class="font-medium text-slate-800 text-right truncate">{{ userStore.user?.department }}</span>
            </div>

            <div class="py-2.5 flex items-center justify-between gap-3">
              <span class="text-slate-500 flex items-center gap-1.5 shrink-0">
                <Mail class="w-3.5 h-3.5 text-slate-400" />
                <span>企业邮箱</span>
              </span>
              <span class="font-medium text-slate-800 text-right truncate">{{ userStore.user?.email }}</span>
            </div>

            <div class="py-2.5 flex items-center justify-between gap-3">
              <span class="text-slate-500 flex items-center gap-1.5 shrink-0">
                <Calendar class="w-3.5 h-3.5 text-slate-400" />
                <span>入职时间</span>
              </span>
              <span class="font-medium text-slate-800 tabular-nums">{{ userStore.user?.joinedAt }}</span>
            </div>

            <div class="py-2.5 flex items-center justify-between gap-3">
              <span class="text-slate-500 flex items-center gap-1.5 shrink-0">
                <ShieldCheck class="w-3.5 h-3.5 text-slate-400" />
                <span>系统权限</span>
              </span>
              <span class="font-medium text-blue-700">{{ userStore.currentRoleInfo.name }}</span>
            </div>
          </div>
        </div>

        <!-- 成长等级与荣誉概览 -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900">成长进度与徽章</h3>
            <router-link to="/growth" class="text-xs font-medium text-blue-700 hover:underline">
              详情
            </router-link>
          </div>

          <div class="space-y-2">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold text-slate-800">{{ growthStore.growth?.levelTitle }}</span>
              <span class="tabular-nums text-slate-600 font-medium">{{ growthStore.expProgressPercentage }}%</span>
            </div>
            <NProgress
              type="line"
              :percentage="growthStore.expProgressPercentage"
              :show-indicator="false"
              color="#1d4ed8"
              rail-color="#f1f5f9"
            />
            <div class="flex justify-between text-[11px] text-slate-500 tabular-nums">
              <span>当前 {{ growthStore.growth?.currentExp }} EXP</span>
              <span>下级目标 {{ growthStore.growth?.nextLevelExp }} EXP</span>
            </div>
          </div>

          <div class="pt-3 border-t border-slate-100 space-y-2.5 text-xs">
            <div class="flex items-center justify-between">
              <span class="text-slate-500">当前佩戴成就</span>
              <span class="font-semibold text-amber-700">
                {{ userStore.equippedBadge || '暂未佩戴' }}
              </span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-slate-500">已解锁勋章</span>
              <span class="font-semibold text-slate-900 tabular-nums">{{ growthStore.growth?.badgesCount }} 枚</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-slate-500">连续签到天数</span>
              <span class="font-semibold text-emerald-600 tabular-nums">{{ growthStore.growth?.continuousCheckInDays }} 天</span>
            </div>
          </div>
        </div>

      </aside>

      <!-- 右侧一体化 Tab 工作面板 -->
      <main class="lg:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-hidden">

        <!-- 集成式顶部分段导航栏 (消除悬浮独立条的割裂感) -->
        <div class="px-6 pt-4 border-b border-slate-200 flex items-center gap-6 overflow-x-auto">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            @click="activeTab = tab.key"
            class="pb-3.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer"
            :class="activeTab === tab.key
              ? 'border-blue-700 text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-900'"
          >
            {{ tab.label }}
          </button>
        </div>

        <!-- Tab 1: 资料与技能编辑 -->
        <div v-if="activeTab === 'PROFILE'" class="p-6 space-y-6">
          <div class="flex items-center justify-between">
            <div>
              <h3 class="text-sm font-bold text-slate-900">个性化文化宣言与专长</h3>
              <p class="text-xs text-slate-500 mt-0.5">展示在社区名片、夸夸墙与荣誉殿堂，帮助跨团队伙伴更快认识你</p>
            </div>
          </div>

          <!-- 宣言输入区 -->
          <div class="space-y-2">
            <div class="flex items-center justify-between text-xs">
              <label class="font-semibold text-slate-800">个性文化宣言 / 简介</label>
            </div>
            <NInput
              v-model:value="editBio"
              type="textarea"
              :rows="3"
              maxlength="140"
              placeholder="写下你的工作座右铭、技术追求或团队寄语..."
            />
            <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[11px] text-slate-400">快捷填入：</span>
                <button
                  v-for="(preset, idx) in bioPresets"
                  :key="idx"
                  @click="editBio = preset"
                  class="text-[11px] text-blue-700 hover:underline cursor-pointer"
                >
                  灵感模板 {{ idx + 1 }}
                </button>
              </div>
              <span class="text-[11px] text-slate-400 tabular-nums">{{ editBio.length }} / 140</span>
            </div>
          </div>

          <!-- 业务专长与技能标签区 -->
          <div class="space-y-3 pt-4 border-t border-slate-100">
            <div class="flex items-center justify-between text-xs">
              <label class="font-semibold text-slate-800">业务专长与技能标签</label>
              <span class="text-[11px] text-slate-400 tabular-nums">已添加 {{ skillsList.length }} / 12 项</span>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <NTag
                v-for="(skill, idx) in skillsList"
                :key="skill"
                size="medium"
                closable
                type="info"
                @close="removeSkill(idx)"
              >
                {{ skill }}
              </NTag>
              <span v-if="skillsList.length === 0" class="text-xs text-slate-400">暂未添加技能标签</span>
            </div>

            <div class="flex items-center gap-2 max-w-sm">
              <NInput
                v-model:value="newSkill"
                size="small"
                placeholder="输入专长标签后按回车添加"
                @keydown.enter="addSkill()"
              />
              <NButton size="small" secondary @click="addSkill()">
                <template #icon><Plus class="w-3.5 h-3.5" /></template>
                添加
              </NButton>
            </div>

            <div v-if="availableRecommendedSkills.length > 0" class="flex flex-wrap items-center gap-2 pt-1">
              <span class="text-[11px] text-slate-400">推荐标签：</span>
              <button
                v-for="rec in availableRecommendedSkills"
                :key="rec"
                @click="addSkill(rec)"
                class="text-[11px] px-2 py-0.5 rounded border border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-700 transition-colors cursor-pointer"
              >
                + {{ rec }}
              </button>
            </div>
          </div>

          <!-- 底部操作栏 -->
          <div class="pt-5 border-t border-slate-100 flex items-center justify-between gap-3">
            <NButton size="small" quaternary @click="resetProfileForm">
              <template #icon><RotateCcw class="w-3.5 h-3.5" /></template>
              还原修改
            </NButton>
            <NButton type="primary" size="small" :loading="isSaving" @click="handleSaveProfile">
              <template #icon><Save class="w-3.5 h-3.5" /></template>
              保存资料修改
            </NButton>
          </div>
        </div>

        <!-- Tab 2: 成长与荣誉档案 -->
        <div v-else-if="activeTab === 'ARCHIVES'" class="p-6 space-y-6">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-5 border-b border-slate-100">
            <div class="space-y-1">
              <span class="text-xs text-slate-500">当前文化等级</span>
              <div class="text-base font-bold text-slate-900 flex items-center gap-2">
                <Award class="w-4 h-4 text-blue-700" />
                <span>{{ growthStore.growth?.levelTitle }}</span>
              </div>
              <p class="text-xs text-slate-500">享动态优先加精与白银荣誉勋章权益</p>
            </div>

            <div class="space-y-1">
              <span class="text-xs text-slate-500">积分账户概览</span>
              <div class="text-base font-bold text-amber-600 flex items-center gap-2 tabular-nums">
                <Coins class="w-4 h-4" />
                <span>{{ growthStore.point?.balance }} 积分可用</span>
              </div>
              <p class="text-xs text-slate-500 tabular-nums">
                累计获取 {{ growthStore.point?.totalEarned }} · 已兑换 {{ growthStore.point?.totalSpent }}
              </p>
            </div>
          </div>

          <div class="space-y-3">
            <div class="flex items-center justify-between">
              <h4 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Medal class="w-4 h-4 text-amber-500" />
                <span>历史荣誉档案</span>
              </h4>
              <router-link to="/honor" class="text-xs font-medium text-blue-700 hover:underline flex items-center gap-0.5">
                <span>前往荣誉殿堂</span>
                <ChevronRight class="w-3.5 h-3.5" />
              </router-link>
            </div>

            <div v-if="myHonors.length === 0" class="py-8 border border-slate-200 rounded-xl bg-slate-50/40">
              <NEmpty description="暂无个人荣誉授奖记录" />
            </div>

            <div v-else class="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              <div
                v-for="h in myHonors"
                :key="h.id"
                class="p-4 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
              >
                <div class="space-y-1 min-w-0">
                  <div class="text-xs font-bold text-slate-900">
                    {{ h.title }} · <span class="text-amber-700 font-medium">{{ h.year }} 年度</span>
                  </div>
                  <p class="text-xs text-slate-600 line-clamp-1">{{ h.reason }}</p>
                </div>
                <router-link
                  to="/honor"
                  class="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  查看证书
                </router-link>
              </div>
            </div>
          </div>
        </div>

        <!-- Tab 3: 我的动态与收藏 -->
        <div v-else-if="activeTab === 'POSTS'" class="p-6 space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <MessageSquare class="w-4 h-4 text-blue-700" />
              <span>我的动态与收藏记录</span>
            </h3>
            <router-link to="/community" class="text-xs font-medium text-blue-700 hover:underline flex items-center gap-0.5">
              <span>前往动态广场</span>
              <ChevronRight class="w-3.5 h-3.5" />
            </router-link>
          </div>

          <NEmpty v-if="myPosts.length === 0" description="暂无发布或收藏的动态内容">
            <template #extra>
              <NButton size="small" type="primary" @click="router.push('/community')">
                去动态广场看看
              </NButton>
            </template>
          </NEmpty>

          <div v-else class="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            <div
              v-for="post in myPosts"
              :key="post.id"
              class="p-4 space-y-2 text-xs hover:bg-slate-50/70 transition-colors"
            >
              <div class="flex items-center justify-between text-[11px] text-slate-500">
                <span class="font-medium text-blue-700">{{ post.topic }}</span>
                <div class="flex items-center gap-2">
                  <span>{{ smartTime(post.createdAt) }}</span>
                  <NPopconfirm
                    v-if="isOwnPost(post)"
                    @positive-click="handleDeletePost(post.id)"
                    positive-text="确认删除"
                    negative-text="取消"
                  >
                    <template #trigger>
                      <button
                        type="button"
                        title="删除这条动态"
                        class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      >
                        <Trash2 class="w-3 h-3" />删除
                      </button>
                    </template>
                    确定删除这条动态吗？删除后不可恢复。
                  </NPopconfirm>
                </div>
              </div>
              <p class="text-slate-800 leading-relaxed">{{ post.content }}</p>
              <div class="flex items-center gap-4 text-[11px] text-slate-500 tabular-nums pt-1">
                <span>{{ post.likesCount }} 点赞</span>
                <span aria-hidden="true">·</span>
                <span>{{ post.commentsCount }} 评论</span>
                <span v-if="post.isCollected" class="text-amber-600 font-medium">· 已收藏</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Tab 4: 系统偏好设置与退出 -->
        <div v-else class="p-6 space-y-5">
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Settings class="w-4 h-4 text-slate-700" />
              <span>通知与隐私偏好设置</span>
            </h3>
            <p class="text-xs text-slate-500 mt-0.5">配置文化互动提醒方式与组织内可见范围</p>
          </div>

          <!-- 修改密码（测试员工自助） -->
          <div class="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
            <div class="flex items-center gap-1.5">
              <RotateCcw class="w-4 h-4 text-slate-700" />
              <span class="text-xs font-bold text-slate-900">修改登录密码</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <NInput v-model:value="pwdOld" type="password" show-password-on="click" size="small" placeholder="当前密码" />
              <NInput v-model:value="pwdNew" type="password" show-password-on="click" size="small" placeholder="新密码（至少6位）" />
              <NInput v-model:value="pwdConfirm" type="password" show-password-on="click" size="small" placeholder="确认新密码" />
            </div>
            <div class="flex justify-end">
              <NButton size="small" type="primary" :loading="pwdSaving" @click="handleChangePassword">确认修改</NButton>
            </div>
          </div>

          <div class="divide-y divide-slate-100 text-xs">
            <div class="py-4 flex items-center justify-between gap-4">
              <div>
                <div class="font-semibold text-slate-900">邮件同步通知</div>
                <div class="text-slate-500 mt-0.5">有新感谢卡或重要活动审核结果时发送邮件提醒</div>
              </div>
              <NSwitch
                v-model:value="settingNotifyEmail"
                size="small"
                @update:value="(v: boolean) => handleSettingChange('邮件同步通知', v)"
              />
            </div>

            <div class="py-4 flex items-center justify-between gap-4">
              <div>
                <div class="font-semibold text-slate-900">夸夸卡即时弹窗</div>
                <div class="text-slate-500 mt-0.5">收到同事认可卡片时在系统顶部弹出祝贺通知</div>
              </div>
              <NSwitch
                v-model:value="settingNotifyPraise"
                size="small"
                @update:value="(v: boolean) => handleSettingChange('夸夸卡即时弹窗', v)"
              />
            </div>

            <div class="py-4 flex items-center justify-between gap-4">
              <div>
                <div class="font-semibold text-slate-900">公开个人成长档案</div>
                <div class="text-slate-500 mt-0.5">允许其他同事在排行榜或动态广场点击查看你的荣誉墙</div>
              </div>
              <NSwitch
                v-model:value="settingPublicProfile"
                size="small"
                @update:value="(v: boolean) => handleSettingChange('公开个人成长档案', v)"
              />
            </div>

            <div class="pt-6 flex items-center justify-between gap-4">
              <div>
                <div class="font-semibold text-rose-700">注销当前 SSO 统一身份会话</div>
                <div class="text-slate-500 mt-0.5">退出当前员工账号并返回统一身份认证页切换其他账号</div>
              </div>
              <NButton type="error" size="small" secondary @click="handleLogout">
                <template #icon><LogOut class="w-3.5 h-3.5" /></template>
                退出并切换账号
              </NButton>
            </div>
          </div>
        </div>

      </main>

    </div>

  </div>
</template>
