<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useTimeFormat } from '@/composables/useTimeFormat';
import { useRouter, useRoute } from 'vue-router';
import {
  NButton,
  NInput,
  NModal,
  NEmpty,
  useMessage
} from 'naive-ui';
import { useGrowthStore } from '@/stores/growth';
import { useUserStore } from '@/stores/user';
import { useMessageStore } from '@/stores/message';
import type { MallItem, MallOrder, Coupon, PointFlow } from '@/types';
import {
  MapPin,
  QrCode,
  Target,
  Gift,
  Coffee,
  Car,
  Clock,
  Ticket,
  TrendingUp,
  TrendingDown,
  CheckCircle2
} from 'lucide-vue-next';
import PickupQrModal from '@/components/mall/PickupQrModal.vue';
import RedemptionSuccessModal, {
  type RedemptionReceipt
} from '@/components/mall/RedemptionSuccessModal.vue';
import PointsBalanceBanner from '@/components/mall/PointsBalanceBanner.vue';
import PointsMallGrid, {
  type MallCategoryFilter,
  type MallSortOption
} from '@/components/mall/PointsMallGrid.vue';

const router = useRouter();
const route = useRoute();
const message = useMessage();
const { smartTime } = useTimeFormat();
const growthStore = useGrowthStore();
const userStore = useUserStore();
const messageStore = useMessageStore();

const activeMainTab = ref<'ITEMS' | 'ORDERS' | 'COUPONS' | 'LEDGER'>(
  route.query.tab === 'LEDGER' ? 'LEDGER' : 'ITEMS'
); // 个人中心积分卡片可直达账本
function setMallMainTab(v: any) { activeMainTab.value = v; }
const selectedCategory = ref<MallCategoryFilter>('ALL');
const searchKeyword = ref('');
const sortBy = ref<MallSortOption>('DEFAULT');
const ledgerFilter = ref<'ALL' | 'EARN' | 'SPEND'>('ALL');
function setLedgerFilter(v: any) { ledgerFilter.value = v; }

// 兑换确认与成功礼遇凭证模态
const activeItem = ref<MallItem | null>(null);
const exchangeRemark = ref('');
const isExchangeModalOpen = ref(false);
const isSubmittingExchange = ref(false);
const isSuccessModalOpen = ref(false);
const activeReceipt = ref<RedemptionReceipt | null>(null);

// 积分规则攻略弹窗
const isRulesModalOpen = ref(false);

// 提货核销二维码模态框
const isQrModalOpen = ref(false);
const activeQrOrder = ref<MallOrder | null>(null);

onMounted(async () => {
  await Promise.all([
    growthStore.loadGrowthData(),
    growthStore.loadMallData()
  ]);
});

const balance = computed(() => growthStore.point?.balance ?? 0);
// P3-5 修复：兑换弹窗打开时冻结余额，避免 loading 期余额被扣减导致预检闪负数
const frozenBalance = ref(0);

const affordableItemsCount = computed(() => {
  return growthStore.mallItems.filter(item => {
    const price = growthStore.getDiscountedPrice(item.points);
    return item.stock > 0 && balance.value >= price;
  }).length;
});

const filteredItems = computed(() => {
  let list = growthStore.mallItems.filter(item => {
    if (selectedCategory.value !== 'ALL' && item.category !== selectedCategory.value) {
      return false;
    }
    if (sortBy.value === 'AFFORDABLE') {
      const price = growthStore.getDiscountedPrice(item.points);
      if (balance.value < price || item.stock <= 0) return false;
    }
    if (searchKeyword.value.trim()) {
      const q = searchKeyword.value.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        (item.desc && item.desc.toLowerCase().includes(q))
      );
    }
    return true;
  });

  if (sortBy.value === 'PRICE_ASC') {
    list = [...list].sort((a, b) => a.points - b.points);
  } else if (sortBy.value === 'PRICE_DESC') {
    list = [...list].sort((a, b) => b.points - a.points);
  }
  return list;
});

// 心愿目标计算
const wishlistTargetPrice = computed(() => {
  if (!growthStore.wishlistItem) return 0;
  return growthStore.getDiscountedPrice(growthStore.wishlistItem.points);
});

const wishlistProgressPct = computed(() => {
  if (!wishlistTargetPrice.value) return 0;
  return Math.min(100, Math.round((balance.value / wishlistTargetPrice.value) * 100));
});

const wishlistRemaining = computed(() => {
  return Math.max(0, wishlistTargetPrice.value - balance.value);
});

// 积分账本筛选与汇总
const filteredFlows = computed(() => {
  if (ledgerFilter.value === 'ALL') return growthStore.flows;
  return growthStore.flows.filter(f => f.type === ledgerFilter.value);
});

function getDeliveryLabel(type?: MallItem['deliveryType']) {
  if (type === 'HR_APPROVAL') return 'HR线上确认';
  if (type === 'INSTANT_COUPON') return '卡包即时发放';
  return '驿站扫码自提';
}

function getVoucherIcon(item: MallItem) {
  if (item.title.includes('停车')) return Car;
  if (item.title.includes('咖啡')) return Coffee;
  if (item.title.includes('下班') || item.title.includes('假')) return Clock;
  return Ticket;
}

function getSourceLabel(source: PointFlow['source']) {
  switch (source) {
    case 'DAILY_TASK': return '成长任务奖励';
    case 'PRAISE_RECEIVED': return '同侪致谢赠礼';
    case 'ACTIVITY_ATTEND': return '文化活动激励';
    case 'MALL_EXCHANGE': return '福利中心兑换';
    case 'PRAISE_REFUND': return '夸夸卡删除·赠分回退';
    default: return '专项文化激励';
  }
}

function openExchangeConfirm(item: MallItem) {
  frozenBalance.value = balance.value;
  activeItem.value = item;
  exchangeRemark.value = '';
  isExchangeModalOpen.value = true;
}

async function handleConfirmExchange() {
  if (!activeItem.value) return;
  isSubmittingExchange.value = true;
  try {
    const item = activeItem.value;
    const res = await growthStore.redeemBenefit(item.id, exchangeRemark.value.trim() || undefined);
    isExchangeModalOpen.value = false;

    if (item.deliveryType === 'HR_APPROVAL') {
      await messageStore.loadNotices();
    }

    activeReceipt.value = {
      item: { ...item },
      order: res.order,
      coupon: res.coupon,
      actualPoints: res.actualPoints,
      savedPoints: res.savedPoints,
      remainingBalance: res.point.balance,
      userName: userStore.user?.name || '翼声伙伴',
      userLevel: growthStore.growth?.level || 1,
      discountLabel: growthStore.discountInfo.label
    };
    isSuccessModalOpen.value = true;
  } catch (err: any) {
    message.error(err.message || '兑换失败');
  } finally {
    isSubmittingExchange.value = false;
  }
}

function handleSuccessOpenPickupQr(order: MallOrder) {
  isSuccessModalOpen.value = false;
  activeMainTab.value = 'ORDERS';
  openPickupQr(order);
}

function handleSuccessUseCoupon(coupon: Coupon) {
  isSuccessModalOpen.value = false;
  activeMainTab.value = 'COUPONS';
  openCouponPickup(coupon);
}

function handleSuccessViewOrders() {
  isSuccessModalOpen.value = false;
  activeMainTab.value = 'ORDERS';
}

async function handleQuickClaimPendingTasks() {
  const res = await growthStore.claimAllTasks();
  if (res.count > 0) {
    message.success(`已领取 ${res.count} 项任务奖励：+${res.totalExp} EXP · +${res.totalPoints} 积分`);
  }
}

async function handlePinWishlist(item: MallItem) {
  // 心愿为单选：点当前心愿=取消，点其他=改设
  const isCurrent = growthStore.wishlistItemId === item.id;
  await growthStore.setWishlistGoal(isCurrent ? '' : item.id);
  if (isCurrent) {
    message.success(`已取消「${item.title}」的心愿目标`);
  } else {
    message.success(`已将「${item.title}」设为你的心愿兑换目标`);
  }
}

function openPickupQr(order: MallOrder) {
  activeQrOrder.value = order;
  isQrModalOpen.value = true;
}

function openCouponPickup(cpn: Coupon) {
  if (cpn.isUsed) return;
  activeQrOrder.value = {
    id: cpn.id,
    itemId: cpn.id,
    itemTitle: cpn.title,
    itemImage: '',
    pointsSpent: 0,
    status: 'PENDING_DELIVERY',
    exchangeTime: '即刻可用',
    pickupLocation: cpn.category === 'PARKING'
      ? '园区地下车库出口扫码核销'
      : cpn.category === 'LEAVE'
        ? '考勤系统 / 直属 Leader 核验'
        : '园区合作门店柜台出示核销'
  };
  isQrModalOpen.value = true;
}

async function handleOrderVerified(targetId: string) {
  try {
    if (targetId.startsWith('cpn_')) {
      await growthStore.useBenefitCoupon(targetId);
      message.success('电子特权券已完成核销！');
    } else {
      await growthStore.verifyOrderPickup(targetId, 'EMPLOYEE');
      message.success('提货凭证核销成功！福利已领取完成。');
    }
    isQrModalOpen.value = false;
  } catch (err: any) {
    message.error(err?.message || '核销失败');
  }
}
</script>

<template>
  <div class="space-y-6 w-full">

    <!-- 1. 顶部积分资产与等级折扣特权看板 -->
    <PointsBalanceBanner
      :balance="balance"
      :total-earned="growthStore.point?.totalEarned ?? 0"
      :total-spent="growthStore.point?.totalSpent ?? 0"
      :level="growthStore.growth?.level || 1"
      :discount-info="growthStore.discountInfo"
      :affordable-count="affordableItemsCount"
      @open-rules="isRulesModalOpen = true"
    />

    <!-- 2. 心愿福利目标进度驱动条（直接打通任务奖励与福利兑换动力） -->
    <section
      v-if="growthStore.wishlistItem && growthStore.wishlistItemId"
      class="bg-white rounded-2xl border border-slate-200 px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
    >
      <div class="flex items-start sm:items-center gap-3.5 flex-1 min-w-0">
        <div class="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
          <Target class="w-5 h-5" />
        </div>

        <div class="space-y-1.5 flex-1 min-w-0">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span class="font-bold text-slate-900">我的心愿目标：{{ growthStore.wishlistItem.title }}</span>
            <span class="text-slate-300" aria-hidden="true">·</span>
            <span class="text-amber-700 font-semibold tabular-nums">
              需 {{ wishlistTargetPrice }} 积分
            </span>
            <span class="text-slate-300" aria-hidden="true">·</span>
            <span
              class="font-medium tabular-nums"
              :class="wishlistRemaining === 0 ? 'text-emerald-700 font-semibold' : 'text-slate-600'"
            >
              {{ wishlistRemaining === 0 ? '积分已达成，可立即兑换' : `还差 ${wishlistRemaining} 分` }}
            </span>
          </div>

          <div class="flex items-center gap-3">
            <div class="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                class="h-full rounded-full transition-all duration-500"
                :class="wishlistRemaining === 0 ? 'bg-emerald-500' : 'bg-blue-700'"
                :style="{ width: `${wishlistProgressPct}%` }"
              />
            </div>
            <span class="text-xs font-bold text-slate-700 tabular-nums shrink-0">{{ wishlistProgressPct }}%</span>
          </div>
        </div>
      </div>

      <div class="flex items-center gap-2.5 shrink-0">
        <NButton
          v-if="growthStore.claimableTasksCount > 0"
          size="small"
          type="warning"
          @click="handleQuickClaimPendingTasks"
        >
          <template #icon><Gift class="w-3.5 h-3.5" /></template>
          领取待领任务 (+{{ growthStore.claimablePointsTotal }} 分)
        </NButton>

        <NButton
          v-if="wishlistRemaining === 0 && growthStore.wishlistItem.stock > 0"
          size="small"
          type="primary"
          @click="openExchangeConfirm(growthStore.wishlistItem)"
        >
          立即兑换心愿
        </NButton>

        <NButton
          v-else
          size="small"
          secondary
          type="primary"
          @click="router.push({ path: '/growth', query: { section: 'tasks' } })"
        >
          去完成任务赚分
        </NButton>
      </div>
    </section>

    <!-- 3. 主导航 Tabs（内部福利货架 / 兑换记录与核销 / 我的福利卡券 / 积分收支账本） -->
    <div class="bg-white p-1.5 rounded-2xl border border-slate-200 flex items-center gap-1.5 overflow-x-auto">
      <button
        v-for="tab in [
          { key: 'ITEMS', label: `内部福利货架 (${growthStore.mallItems.length})` },
          { key: 'ORDERS', label: `兑换记录与核销 (${growthStore.orders.length})` },
          { key: 'COUPONS', label: `我的福利卡券 (${growthStore.coupons.filter(c => !c.isUsed).length})` },
          { key: 'LEDGER', label: `积分收支账本 (${growthStore.flows.length})` }
        ]"
        :key="tab.key"
        @click="setMallMainTab(tab.key)"
        class="px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        :class="activeMainTab === tab.key
          ? 'bg-blue-600 text-white shadow-sm'
          : 'text-slate-600 hover:text-blue-700 hover:bg-blue-50'"
      >
        {{ tab.label }}
      </button>
    </div>

    <!-- Tab 1: 内部福利货架 -->
    <PointsMallGrid
      v-if="activeMainTab === 'ITEMS'"
      :items="filteredItems"
      :balance="balance"
      :discount-rate="growthStore.discountInfo.rate"
      :get-discounted-price="growthStore.getDiscountedPrice"
      :wishlist-item-id="growthStore.wishlistItemId"
      v-model:selected-category="selectedCategory"
      v-model:search-keyword="searchKeyword"
      v-model:sort-by="sortBy"
      @exchange="openExchangeConfirm"
      @toggle-wishlist="handlePinWishlist"
      @reset-filters="selectedCategory = 'ALL'; searchKeyword = ''; sortBy = 'DEFAULT';"
    />

    <!-- Tab 2: 兑换记录与核销 -->
    <div v-else-if="activeMainTab === 'ORDERS'" class="space-y-4">
      <div v-if="growthStore.orders.length === 0" class="bg-white rounded-2xl border border-slate-200 py-14">
        <NEmpty description="暂无福利兑换记录">
          <template #extra>
            <NButton size="small" type="primary" @click="activeMainTab = 'ITEMS'">
              逛一逛福利货架
            </NButton>
          </template>
        </NEmpty>
      </div>

      <div v-else class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div
          v-for="ord in growthStore.orders"
          :key="ord.id"
          class="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-4 text-xs"
        >
          <div class="flex items-center gap-3.5 min-w-0">
            <img
              v-if="ord.itemImage"
              :src="ord.itemImage"
              :alt="ord.itemTitle"
              referrerPolicy="no-referrer"
              class="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
            />
            <div
              v-else
              class="w-16 h-16 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0"
            >
              <Ticket class="w-6 h-6" />
            </div>

            <div class="space-y-1 min-w-0">
              <h4 class="font-bold text-slate-900 truncate">{{ ord.itemTitle }}</h4>
              <div class="text-[11px] text-slate-600 flex items-center gap-1">
                <MapPin class="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span class="truncate">{{ ord.pickupLocation }}</span>
              </div>
              <div class="text-[11px] text-slate-400 tabular-nums">
                兑换时间：{{ ord.exchangeTime }}
                <template v-if="ord.remark"> · 备注：{{ ord.remark }}</template>
              </div>
            </div>
          </div>

          <div class="text-right space-y-2 flex flex-col items-end shrink-0">
            <span class="font-bold text-amber-700 tabular-nums">-{{ ord.pointsSpent }} 积分</span>
            <span
              class="text-[11px] font-semibold"
              :class="ord.status === 'COMPLETED' ? 'text-emerald-700' : 'text-amber-700'"
            >
              {{ ord.status === 'COMPLETED' ? '已核销完成' : ord.deliveryType === 'HR_APPROVAL' ? 'HR审批确认中' : '待自提核销' }}
            </span>
            <NButton
              v-if="ord.status === 'PENDING_DELIVERY' && ord.deliveryType !== 'HR_APPROVAL'"
              size="tiny"
              type="primary"
              secondary
              @click="openPickupQr(ord)"
            >
              <template #icon><QrCode class="w-3.5 h-3.5" /></template>
              出示凭证码
            </NButton>
            <span
              v-else-if="ord.status === 'PENDING_DELIVERY'"
              class="text-[11px] text-slate-400"
            >
              等待 HRBP 审批确认
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- Tab 3: 我的福利卡券 -->
    <div v-else-if="activeMainTab === 'COUPONS'">
      <div v-if="growthStore.coupons.length === 0" class="bg-white rounded-2xl border border-slate-200 py-14">
        <NEmpty description="卡包暂无可用福利卡券" />
      </div>

      <div v-else class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div
          v-for="cpn in growthStore.coupons"
          :key="cpn.id"
          class="bg-white p-5 rounded-2xl border transition-all flex flex-col justify-between space-y-4"
          :class="cpn.isUsed ? 'border-slate-200 opacity-65' : 'border-amber-200'"
        >
          <div class="space-y-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-bold text-amber-700">{{ cpn.discountText }}</span>
              <span :class="cpn.isUsed ? 'text-slate-400' : 'text-emerald-700 font-semibold'">
                {{ cpn.isUsed ? '已使用核销' : '生效待使用' }}
              </span>
            </div>
            <h4 class="text-sm font-bold text-slate-900">{{ cpn.title }}</h4>
            <p class="text-[11px] text-slate-500 tabular-nums">有效期至：{{ cpn.expiresAt }}</p>
          </div>

          <NButton
            size="small"
            :type="cpn.isUsed ? 'default' : 'warning'"
            :disabled="cpn.isUsed"
            block
            @click="openCouponPickup(cpn)"
          >
            {{ cpn.isUsed ? '已核销' : '立即出示核销' }}
          </NButton>
        </div>
      </div>
    </div>

    <!-- Tab 4: 积分收支账本 -->
    <div v-else class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div class="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 class="text-sm font-bold text-slate-900">积分收支明细账本</h3>
          <p class="text-xs text-slate-500 mt-0.5 tabular-nums">
            历史累计入账 +{{ growthStore.point?.totalEarned ?? 0 }} 分 · 累计福利支出 -{{ growthStore.point?.totalSpent ?? 0 }} 分
          </p>
        </div>

        <div class="inline-flex p-1 bg-slate-100 rounded-lg text-xs self-start sm:self-auto">
          <button
            v-for="opt in [
              { key: 'ALL', label: '全部流水' },
              { key: 'EARN', label: '任务与激励入账' },
              { key: 'SPEND', label: '兑换与赠礼支出' }
            ]"
            :key="opt.key"
            @click="setLedgerFilter(opt.key)"
            class="px-3 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap"
            :class="ledgerFilter === opt.key ? 'bg-white text-blue-700 font-semibold' : 'text-slate-600 hover:text-slate-900'"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <div v-if="filteredFlows.length === 0" class="py-12">
        <NEmpty description="暂无相关积分流动记录" />
      </div>

      <div v-else class="divide-y divide-slate-100">
        <div
          v-for="flow in filteredFlows"
          :key="flow.id"
          class="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors text-xs"
        >
          <div class="flex items-center gap-3 min-w-0">
            <div
              class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              :class="flow.type === 'EARN' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'"
            >
              <TrendingUp v-if="flow.type === 'EARN'" class="w-4 h-4" />
              <TrendingDown v-else class="w-4 h-4" />
            </div>
            <div class="min-w-0 space-y-0.5">
              <div class="font-semibold text-slate-900 truncate">{{ flow.reason }}</div>
              <div class="text-[11px] text-slate-500">
                {{ getSourceLabel(flow.source) }} · {{ smartTime(flow.createdAt) }}
              </div>
            </div>
          </div>

          <span
            class="text-sm font-bold tabular-nums shrink-0"
            :class="flow.type === 'EARN' ? 'text-emerald-700' : 'text-slate-700'"
          >
            {{ flow.type === 'EARN' ? `+${flow.amount}` : `-${flow.amount}` }} 分
          </span>
        </div>
      </div>
    </div>

    <!-- 兑换确认模态框 -->
    <NModal
      v-model:show="isExchangeModalOpen"
      preset="card"
      title="确认兑换公司内部福利"
      style="width: 480px; max-width: 95vw;"
    >
      <div v-if="activeItem" class="space-y-4 text-xs">
        <div class="flex items-center gap-3.5 p-3.5 bg-slate-50 rounded-xl border border-slate-100">
          <img
            v-if="activeItem.image"
            :src="activeItem.image"
            :alt="activeItem.title"
            referrerPolicy="no-referrer"
            class="w-16 h-16 rounded-lg object-cover shrink-0"
          />
          <div
            v-else
            class="w-16 h-16 rounded-lg bg-slate-900 text-amber-300 flex items-center justify-center shrink-0"
          >
            <component :is="getVoucherIcon(activeItem)" class="w-7 h-7" />
          </div>

          <div class="space-y-1">
            <h4 class="text-sm font-bold text-slate-900">{{ activeItem.title }}</h4>
            <div class="flex items-center gap-2">
              <span class="text-amber-700 font-bold text-sm tabular-nums">
                {{ growthStore.getDiscountedPrice(activeItem.points) }} 积分
              </span>
              <span
                v-if="growthStore.discountInfo.rate < 1"
                class="text-[11px] text-slate-400 line-through tabular-nums"
              >
                原价 {{ activeItem.points }} 分
              </span>
              <span
                v-if="growthStore.discountInfo.rate < 1"
                class="text-[11px] font-semibold text-blue-700"
              >
                {{ growthStore.discountInfo.label }}
              </span>
            </div>
          </div>
        </div>

        <div class="space-y-2 text-slate-600 leading-relaxed bg-white border border-slate-200/80 rounded-xl p-3.5">
          <div class="flex justify-between">
            <span>履约交付方式</span>
            <strong class="text-slate-900">{{ getDeliveryLabel(activeItem.deliveryType) }}</strong>
          </div>
          <div class="flex justify-between">
            <span>当前可用积分</span>
            <strong class="text-slate-900 tabular-nums">{{ frozenBalance }} 分</strong>
          </div>
          <div class="flex justify-between">
            <span>兑换后预计结余</span>
            <strong class="text-emerald-700 tabular-nums">
              {{ frozenBalance - growthStore.getDiscountedPrice(activeItem.points) }} 分
            </strong>
          </div>
        </div>

        <div v-if="activeItem.deliveryType === 'HR_APPROVAL'" class="space-y-1.5">
          <label class="font-semibold text-slate-800 block">期望使用日期 / 补充说明（选填）</label>
          <NInput
            v-model:value="exchangeRemark"
            size="small"
            placeholder="例如：期望 11 月 28 日（周五）使用带薪充电休假"
          />
        </div>

        <div class="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
          <NButton size="small" @click="isExchangeModalOpen = false">取消</NButton>
          <NButton
            size="small"
            type="primary"
            :loading="isSubmittingExchange"
            @click="handleConfirmExchange"
          >
            确认扣减 {{ growthStore.getDiscountedPrice(activeItem.points) }} 积分并兑换
          </NButton>
        </div>
      </div>
    </NModal>

    <!-- 积分规则与赚取攻略弹窗 -->
    <NModal
      v-model:show="isRulesModalOpen"
      preset="card"
      title="翼声企业积分体系与内部福利规则"
      style="width: 560px; max-width: 95vw;"
    >
      <div class="space-y-4 text-xs text-slate-700">
        <div class="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/70 space-y-1">
          <div class="font-bold text-slate-900">1. 双轨设计：成长经验值 (EXP) 与福利积分 (Point) 严格分离</div>
          <p class="leading-relaxed text-slate-600">
            EXP 只增不减，用于晋升成长等级；兑换福利仅扣减可用积分，绝不影响个人成长等级与历史勋章荣誉。
          </p>
        </div>

        <div class="space-y-2">
          <div class="font-bold text-slate-900">2. 高效赚取积分路径</div>
          <div class="grid grid-cols-2 gap-2.5">
            <div class="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
              <div class="font-semibold text-slate-900">每日文化签到与早报</div>
              <div class="text-amber-700 font-bold mt-0.5 tabular-nums">+15 ~ +25 积分 / 天</div>
            </div>
            <div class="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
              <div class="font-semibold text-slate-900">夸夸墙致谢与动态互动</div>
              <div class="text-amber-700 font-bold mt-0.5 tabular-nums">+15 ~ +50 积分 / 次</div>
            </div>
            <div class="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
              <div class="font-semibold text-slate-900">周常挑战与活动完赛</div>
              <div class="text-amber-700 font-bold mt-0.5 tabular-nums">+40 ~ +80 积分 / 场</div>
            </div>
            <div class="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
              <div class="font-semibold text-slate-900">成就里程碑与荣誉嘉奖</div>
              <div class="text-amber-700 font-bold mt-0.5 tabular-nums">+150 ~ +500 积分</div>
            </div>
          </div>
        </div>

        <div class="space-y-2">
          <div class="font-bold text-slate-900">3. 等级越高，兑换内部福利越省分</div>
          <div class="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            <div
              v-for="tier in [
                { range: 'Lv.1 ~ Lv.2 (0 - 1,799 EXP)', perk: '全站福利标准原价兑换' },
                { range: 'Lv.3 ~ Lv.4 (1,800 - 4,999 EXP)', perk: '全站内部福利尊享 95 折（当前或已解锁）' },
                { range: 'Lv.5 ~ Lv.8 (5,000+ EXP)', perk: '全站内部福利尊享 9 折 + 稀缺权益优先席位' }
              ]"
              :key="tier.range"
              class="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white"
            >
              <span class="font-medium text-slate-800">{{ tier.range }}</span>
              <span class="text-blue-700 font-semibold flex items-center gap-1">
                <CheckCircle2 class="w-3.5 h-3.5" />
                <span>{{ tier.perk }}</span>
              </span>
            </div>
          </div>
        </div>

        <div class="flex justify-end pt-1">
          <NButton size="small" type="primary" @click="isRulesModalOpen = false">
            我知道了
          </NButton>
        </div>
      </div>
    </NModal>

    <!-- 兑换成功仪式感纪念凭证弹窗 -->
    <RedemptionSuccessModal
      v-model:show="isSuccessModalOpen"
      :receipt="activeReceipt"
      @open-pickup-qr="handleSuccessOpenPickupQr"
      @use-coupon="handleSuccessUseCoupon"
      @view-orders="handleSuccessViewOrders"
    />

    <!-- 动态提货核销凭证模态框 -->
    <PickupQrModal
      v-model:show="isQrModalOpen"
      :order="activeQrOrder"
      @verified="handleOrderVerified"
    />

  </div>
</template>
