<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useRoute } from 'vue-router';
import {
  NButton,
  NTag,
  NInput,
  NSelect,
  NModal,
  NRadioGroup,
  NRadioButton,
  NEmpty,
  useMessage
} from 'naive-ui';
import { cultureApi } from '@/services/api';
import { useGrowthStore } from '@/stores/growth';
import { useMessageStore } from '@/stores/message';
import { useActivityStorageSync } from '@/composables/useActivityStorageSync';
import type { Activity } from '@/types';
import {
  getActivityBadge,
  getActivityStatusText,
  canEnrollActivity,
  canCheckInActivity
} from '@/utils/activityStatus';
import {
  Calendar,
  MapPin,
  Clock,
  Users,
  Sparkles,
  CheckCircle2,
  Search
} from 'lucide-vue-next';

const message = useMessage();
const growthStore = useGrowthStore();
const messageStore = useMessageStore();

const activities = ref<Activity[]>([]);
const loading = ref(false);
const searchQuery = ref('');
const selectedCategory = ref<string>('ALL');
const activeMyTab = ref<'ALL' | 'ENROLLED' | 'WAITLIST' | 'DONE'>('ALL');
const sortBy = ref<'time' | 'enrolled'>('time');

// 详情与报名弹窗
const activeActivity = ref<Activity | null>(null);
const isDetailModalOpen = ref(false);
const route = useRoute();
const isEnrollModalOpen = ref(false);
const isSubmittingEnroll = ref(false);

// 自定义报名表单项
const customFieldAnswers = ref<Record<string, string>>({
  'T恤尺码': 'L',
  '用餐偏好': '常规正常',
  '紧急联系人电话': '13800138000'
});

onMounted(async () => {
  loading.value = true;
  try {
    activities.value = await cultureApi.getActivities();
    // 从工作台「立即报名」跳转过来：自动打开对应活动的报名弹窗
    const enrollId = route.query.enroll as string | undefined;
    if (enrollId) {
      const target = activities.value.find(a => a.id === enrollId);
      // 活动可能已被后台关闭，openEnrollModal 内部有状态守卫，此处仅在可报名时自动弹出
      if (target && canEnrollActivity(target.status)) openEnrollModal(target);
    }
  } finally {
    loading.value = false;
  }
});

/**
 * 跨标签页同步：后台改了活动状态（如切到「已结束」），
 * 本页若开在另一个标签页，通过 storage 事件自动感知并刷新，无需手动 F5。
 */
useActivityStorageSync(async () => {
  activities.value = await cultureApi.getActivities();
  // 详情弹窗打开时同步刷新其中的活动，避免弹窗里还显示旧状态
  if (activeActivity.value) {
    const fresh = activities.value.find(a => a.id === activeActivity.value?.id);
    if (fresh) activeActivity.value = fresh;
  }
});

const categoryOptions = [
  { label: '全部分类', value: 'ALL' },
  { label: '技术极客', value: 'TECH_TALK' },
  { label: '公益善行', value: 'VOLUNTEER' },
  { label: '活力运动', value: 'SPORTS' }
];

const sortOptions = [
  { label: '按时间最近', value: 'time' },
  { label: '按报名热度', value: 'enrolled' }
];

const statusTabs: { key: 'ALL' | 'ENROLLED' | 'WAITLIST' | 'DONE'; label: string }[] = [
  { key: 'ALL', label: '全部活动' },
  { key: 'ENROLLED', label: '我的报名' },
  { key: 'WAITLIST', label: '候补队列' },
  { key: 'DONE', label: '已完成 / 结束' }
];

const filteredActivities = computed(() => {
  const list = activities.value.filter(a => {
    if (selectedCategory.value !== 'ALL' && a.category !== selectedCategory.value) {
      return false;
    }
    if (activeMyTab.value === 'ENROLLED' && !a.isEnrolled) {
      return false;
    }
    if (
      activeMyTab.value === 'WAITLIST' &&
      a.enrollmentStatus !== 'WAITLIST' &&
      !(a.enrolledCount >= a.maxCount && a.status !== 'ENDED')
    ) {
      return false;
    }
    if (
      activeMyTab.value === 'DONE' &&
      a.status !== 'ENDED' &&
      a.enrollmentStatus !== 'CHECKED_IN'
    ) {
      return false;
    }
    if (searchQuery.value.trim()) {
      const q = searchQuery.value.toLowerCase();
      return (
        a.title.toLowerCase().includes(q) ||
        a.location.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q)
      );
    }
    return true;
  });

  if (sortBy.value === 'enrolled') {
    return [...list].sort((x, y) => y.enrolledCount - x.enrolledCount);
  }
  return list;
});

function getCategoryLabel(cat: Activity['category']) {
  if (cat === 'TECH_TALK') return '技术极客';
  if (cat === 'VOLUNTEER') return '公益善行';
  if (cat === 'SPORTS') return '活力运动';
  if (cat === 'TEAM_BUILDING') return '团队共创';
  return '节日盛典';
}

function openDetailModal(act: Activity) {
  activeActivity.value = act;
  isDetailModalOpen.value = true;
}

function openEnrollModal(act: Activity) {
  // 状态守卫：后台已把活动设为「已结束 / 进行中 / 候补中」时，不再开放报名入口。
  // 这层是前端第一道闸，后端 api.ts → enrollActivity 还有第二道。
  if (!canEnrollActivity(act.status)) {
    message.warning(`「${act.title}」当前状态为${getActivityStatusText(act.status)}，不接受报名`);
    return;
  }
  activeActivity.value = act;
  if (act.customFormFields?.length) {
    for (const field of act.customFormFields) {
      if (!(field in customFieldAnswers.value)) {
        customFieldAnswers.value[field] = field.includes('尺码') ? 'L' : '';
      }
    }
  }
  isDetailModalOpen.value = false;
  isEnrollModalOpen.value = true;
}

async function handleConfirmEnroll() {
  if (!activeActivity.value) return;
  isSubmittingEnroll.value = true;
  try {
    const act = activeActivity.value;
    const res = await growthStore.enrollActivity(act.id, { ...customFieldAnswers.value });
    activities.value = res.activities;
    activeActivity.value = res.activity;
    await messageStore.loadNotices();

    isEnrollModalOpen.value = false;
    if (res.waitlisted) {
      message.warning('当前活动已满员，已为您登记入「候补队列」，有名额空出时将站内提醒！');
    } else {
      message.success(`报名成功！已完成日程锁定，活动签到可获 +${act.expReward} EXP · +${act.pointReward} 积分`);
    }
  } catch (err: any) {
    message.error(err?.message || '活动报名失败');
  } finally {
    isSubmittingEnroll.value = false;
  }
}

async function handleCancelEnroll(act: Activity) {
  try {
    const res = await growthStore.cancelActivity(act.id);
    activities.value = res.activities;
    if (activeActivity.value?.id === act.id) {
      activeActivity.value = res.activity;
    }
    message.info(`已取消「${act.title}」的报名`);
  } catch (err: any) {
    message.error(err?.message || '取消报名失败');
  }
}

async function handleSimulateCheckIn(act: Activity) {
  try {
    const res = await growthStore.checkInActivity(act.id);
    activities.value = res.activities;
    if (activeActivity.value?.id === act.id) {
      activeActivity.value = res.activity;
    }
    await messageStore.loadNotices();
    isDetailModalOpen.value = false;
    message.success(`签到成功！已入账 +${act.expReward} EXP 与 +${act.pointReward} 文化积分`);
  } catch (err: any) {
    message.error(err?.message || '活动签到失败');
  }
}
</script>

<template>
  <div class="space-y-6">

    <!-- 1. 顶部控制栏：搜索 + 分类 + 排序 + 我的活动 Tab -->
    <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
            <Calendar class="w-4 h-4 text-blue-600" />
            <span>企业文化活动中心</span>
          </h2>
          <p class="text-xs text-slate-600 mt-0.5">跨界交流、公益志愿与活力赛事，与伙伴们一起践行组织文化</p>
        </div>

        <div class="flex items-center gap-2">
          <NInput
            v-model:value="searchQuery"
            size="small"
            clearable
            placeholder="搜索活动主题或地点..."
            style="width: 240px;"
          >
            <template #prefix>
              <Search class="w-3.5 h-3.5 text-slate-500" />
            </template>
          </NInput>
        </div>
      </div>

      <!-- 筛选栏 -->
      <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
        <div class="flex items-center gap-2">
          <NSelect
            v-model:value="selectedCategory"
            :options="categoryOptions"
            size="small"
            style="width: 130px;"
          />
          <NSelect
            v-model:value="sortBy"
            :options="sortOptions"
            size="small"
            style="width: 130px;"
          />
        </div>

        <!-- 4态切换：全部 / 我的报名 / 候补 / 已完成 -->
        <div class="inline-flex p-1 bg-slate-100 rounded-xl text-xs overflow-x-auto max-w-full">
          <button
            v-for="tab in statusTabs"
            :key="tab.key"
            @click="activeMyTab = tab.key"
            class="px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0"
            :class="activeMyTab === tab.key ? 'bg-white text-blue-700' : 'text-slate-600 hover:text-slate-900'"
          >
            {{ tab.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- 2. 活动卡片网格 -->
    <div v-if="filteredActivities.length === 0" class="bg-white rounded-2xl border border-slate-200 py-14">
      <NEmpty description="未找到符合筛选条件的文化活动">
        <template #extra>
          <NButton
            size="small"
            @click="activeMyTab = 'ALL'; selectedCategory = 'ALL'; searchQuery = '';"
          >
            查看全部活动
          </NButton>
        </template>
      </NEmpty>
    </div>

    <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      <div
        v-for="act in filteredActivities"
        :key="act.id"
        class="bg-white rounded-2xl border border-slate-200 overflow-hidden hover:border-blue-300 transition-all flex flex-col justify-between group"
      >
        <div>
          <div
            @click="openDetailModal(act)"
            class="h-44 w-full overflow-hidden relative bg-slate-100 cursor-pointer"
          >
            <img
              :src="act.cover"
              :alt="act.title"
              referrerPolicy="no-referrer"
              class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
            <div class="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-slate-900/60 to-transparent pointer-events-none" />

            <div class="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-md bg-slate-900/80 text-white text-[10px] font-semibold backdrop-blur-xs">
              {{ getCategoryLabel(act.category) }}
            </div>

            <div
              class="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-md text-white text-[10px] font-bold"
              :class="getActivityBadge(act).className"
            >
              {{ getActivityBadge(act).text }}
            </div>
          </div>

          <div class="p-4 space-y-2.5">
            <h3
              @click="openDetailModal(act)"
              class="text-sm font-bold text-slate-900 leading-snug cursor-pointer hover:text-blue-600 transition-colors"
            >
              {{ act.title }}
            </h3>
            <p class="text-xs text-slate-600 leading-relaxed line-clamp-2">{{ act.description }}</p>

            <!-- 激励回报：原挂在封面角标，角标改为表达活动状态后移到这里，避免信息丢失 -->
            <div class="flex items-center gap-1.5 text-[11px]">
              <Sparkles class="w-3 h-3 text-amber-500 shrink-0" />
              <span class="tabular-nums text-blue-700 font-semibold">+{{ act.expReward }} EXP</span>
              <span class="text-slate-300">·</span>
              <span class="tabular-nums text-amber-700 font-semibold">+{{ act.pointReward }} 积分</span>
            </div>

            <div class="pt-2.5 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
              <div class="flex items-center gap-2">
                <Clock class="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span class="tabular-nums">{{ act.startTime }}</span>
              </div>
              <div class="flex items-center gap-2">
                <MapPin class="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span class="truncate">{{ act.location }}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="p-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between gap-2">
          <span class="text-xs text-slate-600 flex items-center gap-1.5">
            <Users class="w-3.5 h-3.5 text-slate-500" />
            <span class="tabular-nums">
              <strong class="text-slate-900">{{ act.enrolledCount }}</strong> / {{ act.maxCount }} 人
            </span>
          </span>

          <div class="flex items-center gap-2 shrink-0">
            <NButton size="small" quaternary @click="openDetailModal(act)">
              详情
            </NButton>

            <!-- 已签到：个人完赛状态 -->
            <NTag
              v-if="act.enrollmentStatus === 'CHECKED_IN'"
              size="small"
              type="success"
              :bordered="false"
            >
              已参与
            </NTag>

            <!-- 已报名：按活动状态决定是否还能签到领奖 / 取消报名 -->
            <template v-else-if="act.isEnrolled">
              <NButton
                v-if="act.enrollmentStatus === 'CONFIRMED' && canCheckInActivity(act.status)"
                size="small"
                type="success"
                @click="handleSimulateCheckIn(act)"
              >
                现场签到领奖
              </NButton>
              <NButton
                size="small"
                type="default"
                @click="handleCancelEnroll(act)"
              >
                {{ act.enrollmentStatus === 'WAITLIST' ? '取消候补' : '取消报名' }}
              </NButton>
            </template>

            <!-- 未报名：仅「报名中」允许报名；已结束 / 进行中 / 候补中一律关闭入口 -->
            <NButton
              v-else-if="canEnrollActivity(act.status)"
              size="small"
              :type="act.enrolledCount >= act.maxCount ? 'warning' : 'primary'"
              @click="openEnrollModal(act)"
            >
              {{ act.enrolledCount >= act.maxCount ? '申请候补' : '立即报名' }}
            </NButton>

            <!-- 状态关闭：明确告知，不可点击（不再显示误导性的「立即报名」） -->
            <NTag
              v-else
              size="small"
              :bordered="false"
              type="default"
              class="!text-slate-500 !bg-slate-100"
            >
              {{ getActivityStatusText(act.status) }}
            </NTag>
          </div>
        </div>
      </div>
    </div>

    <!-- 3. 活动详情预览弹窗 -->
    <NModal
      v-model:show="isDetailModalOpen"
      preset="card"
      :title="activeActivity?.title || '活动详情'"
      style="width: 560px; max-width: 95vw;"
    >
      <div v-if="activeActivity" class="space-y-4 text-xs">
        <div class="h-48 w-full rounded-xl overflow-hidden bg-slate-100">
          <img
            :src="activeActivity.cover"
            :alt="activeActivity.title"
            referrerPolicy="no-referrer"
            class="w-full h-full object-cover"
          />
        </div>

        <div class="flex flex-wrap items-center gap-2 text-slate-700">
          <span class="font-semibold text-blue-700">{{ getCategoryLabel(activeActivity.category) }}</span>
          <span class="text-slate-300">·</span>
          <span
            class="px-1.5 py-0.5 rounded text-[11px] font-bold"
            :class="getActivityBadge(activeActivity).className + ' text-white'"
          >
            {{ getActivityStatusText(activeActivity.status) }}
          </span>
          <span class="text-slate-300">·</span>
          <span class="tabular-nums">{{ activeActivity.startTime }}</span>
          <span class="text-slate-300">·</span>
          <span>{{ activeActivity.location }}</span>
        </div>

        <p class="text-xs text-slate-700 leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-200/70">
          {{ activeActivity.description }}
        </p>

        <div class="grid grid-cols-2 gap-3">
          <div class="p-3 rounded-xl border border-blue-200 bg-blue-50/50">
            <div class="text-[11px] text-blue-700 font-semibold">活动完赛激励</div>
            <div class="text-sm font-bold text-blue-950 mt-0.5 tabular-nums">
              +{{ activeActivity.expReward }} EXP · +{{ activeActivity.pointReward }} 积分
            </div>
          </div>
          <div class="p-3 rounded-xl border border-slate-200 bg-slate-50/60">
            <div class="text-[11px] text-slate-600 font-semibold">当前席位进度</div>
            <div class="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
              {{ activeActivity.enrolledCount }} / {{ activeActivity.maxCount }} 人已报
            </div>
          </div>
        </div>

        <div v-if="activeActivity.customFormFields?.length" class="space-y-1.5">
          <div class="font-semibold text-slate-800">报名需收集信息</div>
          <div class="flex flex-wrap gap-2 text-[11px] text-slate-600">
            <span
              v-for="field in activeActivity.customFormFields"
              :key="field"
              class="px-2.5 py-1 rounded-md bg-slate-100"
            >
              {{ field }}
            </span>
          </div>
        </div>

        <div class="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
          <NButton size="small" @click="isDetailModalOpen = false">关闭</NButton>
          <NButton
            v-if="activeActivity.isEnrolled && activeActivity.enrollmentStatus === 'CONFIRMED' && canCheckInActivity(activeActivity.status)"
            size="small"
            type="success"
            @click="handleSimulateCheckIn(activeActivity)"
          >
            <template #icon><CheckCircle2 class="w-3.5 h-3.5" /></template>
            现场签到领奖
          </NButton>
          <NButton
            v-else-if="!activeActivity.isEnrolled && canEnrollActivity(activeActivity.status)"
            size="small"
            :type="activeActivity.enrolledCount >= activeActivity.maxCount ? 'warning' : 'primary'"
            @click="openEnrollModal(activeActivity)"
          >
            {{ activeActivity.enrolledCount >= activeActivity.maxCount ? '申请候补' : '立即报名' }}
          </NButton>
          <NTag
            v-else-if="!activeActivity.isEnrolled"
            size="small"
            :bordered="false"
            type="default"
            class="!text-slate-500 !bg-slate-100"
          >
            {{ getActivityStatusText(activeActivity.status) }}
          </NTag>
        </div>
      </div>
    </NModal>

    <!-- 4. 报名确认弹窗 (支持自定义表单项) -->
    <NModal
      v-model:show="isEnrollModalOpen"
      preset="card"
      :title="`报名活动 - ${activeActivity?.title}`"
      style="width: 500px; max-width: 95vw;"
    >
      <div v-if="activeActivity" class="space-y-4 text-xs">
        <div class="p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-900 space-y-1">
          <div class="font-bold flex items-center gap-1.5">
            <Sparkles class="w-3.5 h-3.5 text-blue-600" />
            <span>活动激励：完成签到可获得 +{{ activeActivity.expReward }} EXP · +{{ activeActivity.pointReward }} 积分</span>
          </div>
          <div class="text-[11px] text-blue-700">时间: {{ activeActivity.startTime }} · 地点: {{ activeActivity.location }}</div>
        </div>

        <div v-if="activeActivity.customFormFields?.length" class="space-y-3">
          <div v-for="field in activeActivity.customFormFields" :key="field" class="space-y-1">
            <label class="font-bold text-slate-700 block">{{ field }}</label>
            <NRadioGroup
              v-if="field.includes('尺码')"
              v-model:value="customFieldAnswers[field]"
              size="small"
            >
              <NRadioButton value="S">S 码</NRadioButton>
              <NRadioButton value="M">M 码</NRadioButton>
              <NRadioButton value="L">L 码</NRadioButton>
              <NRadioButton value="XL">XL 码</NRadioButton>
            </NRadioGroup>
            <NInput
              v-else
              v-model:value="customFieldAnswers[field]"
              size="small"
              :placeholder="`请输入${field}`"
            />
          </div>
        </div>

        <div v-else class="space-y-3">
          <div class="space-y-1">
            <label class="font-bold text-slate-700">用餐与特别偏好</label>
            <NInput v-model:value="customFieldAnswers['用餐偏好']" size="small" placeholder="如素食、清真或无特殊偏好" />
          </div>

          <div class="space-y-1">
            <label class="font-bold text-slate-700">紧急联系电话</label>
            <NInput v-model:value="customFieldAnswers['紧急联系人电话']" size="small" />
          </div>
        </div>

        <div class="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
          <NButton size="small" @click="isEnrollModalOpen = false">取消</NButton>
          <NButton
            size="small"
            :type="activeActivity.enrolledCount >= activeActivity.maxCount ? 'warning' : 'primary'"
            :loading="isSubmittingEnroll"
            @click="handleConfirmEnroll"
          >
            {{ activeActivity.enrolledCount >= activeActivity.maxCount ? '确认登记候补' : '提交报名' }}
          </NButton>
        </div>
      </div>
    </NModal>

  </div>
</template>
