/**
 * @license
 * 翼声 (Yisheng) - 成长、积分与企业福利兑换统一 Store
 * 严格分离：EXP(经验值，只增不减用于等级与折扣特权) vs Point(积分，可增可减用于内部福利兑换)
 */
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type {
  GrowthAccount,
  GrowthRecord,
  PointAccount,
  PointFlow,
  Task,
  MallItem,
  MallOrder,
  Coupon
} from '@/types';
import { cultureApi, getLevelDiscountRate } from '@/services/api';
import { useUserStore } from './user';
import { resetTasksByPeriod } from '@/services/activityPoints';

export const useGrowthStore = defineStore('growth', () => {
  const growth = ref<GrowthAccount | null>(null);
  const point = ref<PointAccount | null>(null);
  const flows = ref<PointFlow[]>([]);
  const tasks = ref<Task[]>([]);
  const mallItems = ref<MallItem[]>([]);
  const orders = ref<MallOrder[]>([]);
  const allOrders = ref<MallOrder[]>([]);
  const coupons = ref<Coupon[]>([]);
  const growthRecords = ref<GrowthRecord[]>([]);
  const wishlistItemId = ref<string>('item_03');
  const loading = ref(false);

  // 经验值百分比进度
  const expProgressPercentage = computed(() => {
    if (!growth.value) return 0;
    const pct = (growth.value.currentExp / growth.value.nextLevelExp) * 100;
    return Math.min(100, Math.round(pct));
  });

  // 待领取任务数
  const claimableTasksCount = computed(() => {
    return tasks.value.filter(t => t.status === 'CLAIMABLE').length;
  });

  // 待领取任务总积分收益
  const claimablePointsTotal = computed(() => {
    return tasks.value
      .filter(t => t.status === 'CLAIMABLE')
      .reduce((sum, t) => sum + t.pointReward, 0);
  });

  // 当前成长等级对应的福利兑换折扣
  const discountInfo = computed(() => {
    return getLevelDiscountRate(growth.value?.level || 1);
  });

  function getDiscountedPrice(basePoints: number): number {
    return Math.round(basePoints * discountInfo.value.rate);
  }

  // 当前置顶兑换心愿福利
  const wishlistItem = computed(() => {
    if (!mallItems.value.length) return null;
    return mallItems.value.find(i => i.id === wishlistItemId.value) || mallItems.value[0];
  });

  function reset() {
    growth.value = null;
    point.value = null;
    flows.value = [];
    tasks.value = [];
    orders.value = [];
    allOrders.value = [];
    coupons.value = [];
    growthRecords.value = [];
    wishlistItemId.value = 'item_03';
  }

  async function loadGrowthData() {
    if (!growth.value) {
      loading.value = true;
    }
    try {
      const [growthData, pointData, flowsData, tasksData, itemsData, wishId, recordsData] =
        await Promise.all([
          cultureApi.getGrowthAccount(),
          cultureApi.getPointAccount(),
          cultureApi.getPointFlows(),
          cultureApi.getTasks(),
          cultureApi.getMallItems(),
          cultureApi.getWishlistItemId(),
          cultureApi.getGrowthRecords()
        ]);
      // V13：跨天/跨周重置任务状态（DAILY 每日、WEEKLY 每周一），成就不重置
      const uid0 = useUserStore().user?.id || '';
      if (uid0 && resetTasksByPeriod(uid0, tasksData as any)) {
        // 重置后持久化任务
        localStorage.setItem(`yisheng_tasks_v2_v2:${uid0}`, JSON.stringify(tasksData));
      }
      growth.value = growthData;
      point.value = pointData;
      flows.value = flowsData;
      tasks.value = tasksData;
      mallItems.value = itemsData;
      wishlistItemId.value = wishId;
      // 数据迁移：清洗历史脏数据里的 NaN 文案（旧版空快照导致）
      const cleanedRecords = (recordsData || []).map((r: any) => ({
        ...r,
        title: String(r.title || '').replace(/连续第?\s*NaN\s*天/g, '连续签到').replace(/NaN/g, '0'),
        desc: String(r.desc || '').replace(/NaN/g, '0')
      }));
      growthRecords.value = cleanedRecords as typeof growthRecords.value;
      // V13：新用户首次进入时，把种子账户落盘到 localStorage，
      // 否则积分同步层 readLocalSnapshot() 读到空、无法把初始账户推到服务端。
      const uid = useUserStore().user?.id || '';
      if (uid) {
        const seedWrite = (k: string, v: unknown) => {
          const key = `${k}:${uid}`;
          if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(v));
        };
        seedWrite('yisheng_growth_v2', growthData);
        // point/tasks 的 key 带双 _v2（与 api.ts 的 userKey 保持一致）
        seedWrite('yisheng_point_v2_v2', pointData);
        seedWrite('yisheng_flows_v2', flowsData);
        seedWrite('yisheng_tasks_v2_v2', tasksData);
        seedWrite('yisheng_growth_records_v2', cleanedRecords);
      }
    } finally {
      loading.value = false;
    }
  }

  async function loadMallData() {
    const [itemsData, ordersData, couponsData, wishId] = await Promise.all([
      cultureApi.getMallItems(),
      cultureApi.getMallOrders(),
      cultureApi.getCoupons(),
      cultureApi.getWishlistItemId()
    ]);
    mallItems.value = itemsData;
    orders.value = ordersData;
    coupons.value = couponsData;
    wishlistItemId.value = wishId;
  }

  async function loadAllOrdersForAdmin() {
    allOrders.value = await cultureApi.getAllMallOrders();
    return allOrders.value;
  }

  // 每日签到
  async function performCheckIn() {
    const res = await cultureApi.checkIn();
    growth.value = res.growth;
    point.value = res.point;
    growthRecords.value = res.records;
    flows.value = await cultureApi.getPointFlows();
    return res;
  }

  // 领取任务奖励
  async function claimTaskReward(taskId: string) {
    const res = await cultureApi.claimTask(taskId);
    growth.value = res.growth;
    point.value = res.point;
    growthRecords.value = res.records;
    tasks.value = await cultureApi.getTasks();
    flows.value = await cultureApi.getPointFlows();
    return res;
  }

  // 一键领取全部待领任务
  async function claimAllTasks() {
    const claimable = tasks.value.filter(t => t.status === 'CLAIMABLE');
    if (claimable.length === 0) {
      return { count: 0, totalExp: 0, totalPoints: 0 };
    }
    let totalExp = 0;
    let totalPoints = 0;
    let claimedCount = 0;
    for (const t of claimable) {
      const res = await cultureApi.claimTask(t.id);
      if (!res.alreadyClaimed) {
        totalExp += t.expReward;
        totalPoints += t.pointReward;
        claimedCount += 1;
      }
      growth.value = res.growth;
      point.value = res.point;
      growthRecords.value = res.records;
    }
    tasks.value = await cultureApi.getTasks();
    flows.value = await cultureApi.getPointFlows();
    return { count: claimedCount, totalExp, totalPoints };
  }

  // 推进任务至可领取
  async function markTaskClaimable(taskId: string) {
    tasks.value = await cultureApi.markTaskClaimable(taskId);
  }

  // 活动报名、取消与签到
  async function enrollActivity(activityId: string, customAnswers?: Record<string, string>) {
    const res = await cultureApi.enrollActivity(activityId, customAnswers);
    tasks.value = res.tasks;
    return res;
  }

  async function cancelActivity(activityId: string) {
    return cultureApi.cancelEnrollActivity(activityId);
  }

  async function checkInActivity(activityId: string) {
    const res = await cultureApi.checkInActivity(activityId);
    growth.value = res.growth;
    point.value = res.point;
    flows.value = res.flows;
    tasks.value = res.tasks;
    growthRecords.value = res.records;
    return res;
  }

  // 设定心愿兑换目标
  async function setWishlistGoal(itemId: string) {
    wishlistItemId.value = await cultureApi.setWishlistItemId(itemId);
  }

  // 兑换企业内部福利
  async function redeemBenefit(itemId: string, remark?: string) {
    const res = await cultureApi.exchangeMallItem(itemId, remark);
    point.value = res.point;
    orders.value.unshift(res.order);
    if (res.coupon) {
      coupons.value.unshift(res.coupon);
    }
    const [itemsData, flowsData] = await Promise.all([
      cultureApi.getMallItems(),
      cultureApi.getPointFlows()
    ]);
    mallItems.value = itemsData;
    flows.value = flowsData;
    return res;
  }

  // 核销自提或审批订单
  async function verifyOrderPickup(orderId: string, actorRole: 'EMPLOYEE' | 'ADMIN' = 'EMPLOYEE') {
    const updated = await cultureApi.verifyMallOrder(orderId, actorRole);
    if (actorRole === 'ADMIN') {
      allOrders.value = updated;
      orders.value = await cultureApi.getMallOrders();
    } else {
      orders.value = updated;
    }
    return updated;
  }

  // 使用福利电子卡券
  async function useBenefitCoupon(couponId: string) {
    coupons.value = await cultureApi.useCoupon(couponId);
  }

  // 管理员发放专项积分奖励（支持指定目标员工）
  async function grantPointsBonus(amount: number, reason: string, targetUserId?: string) {
    const updatedPoint = await cultureApi.grantBonusPoints(amount, reason, targetUserId);
    if (!targetUserId || targetUserId === cultureApi.getActiveUserId()) {
      point.value = updatedPoint;
      flows.value = await cultureApi.getPointFlows();
    }
    return updatedPoint;
  }

  return {
    growth,
    point,
    flows,
    tasks,
    mallItems,
    orders,
    allOrders,
    coupons,
    growthRecords,
    wishlistItemId,
    wishlistItem,
    loading,
    expProgressPercentage,
    claimableTasksCount,
    claimablePointsTotal,
    discountInfo,
    getDiscountedPrice,
    reset,
    loadGrowthData,
    loadMallData,
    loadAllOrdersForAdmin,
    performCheckIn,
    claimTaskReward,
    claimAllTasks,
    markTaskClaimable,
    enrollActivity,
    cancelActivity,
    checkInActivity,
    setWishlistGoal,
    redeemBenefit,
    verifyOrderPickup,
    useBenefitCoupon,
    grantPointsBonus
  };
});
