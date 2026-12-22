<script setup lang="ts">
import { ref, onMounted, computed, nextTick } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import {
  NProgress,
  NButton,
  NAvatar,
  NModal,
  useMessage
} from 'naive-ui';
import { useGrowthStore } from '@/stores/growth';
import { useUserStore } from '@/stores/user';
import { useFeedStore } from '@/stores/feed';
import { useHonorStore } from '@/stores/honor';
import { useMessageStore } from '@/stores/message';
import { LEVEL_PRIVILEGES } from '@/mock/data';
// 2026-12-18 等级勋章图标（1-8级透明底高清图，256 webp）
import lvBadge1 from '@/assets/images/levels/level-1.webp';
import lvBadge2 from '@/assets/images/levels/level-2.webp';
import lvBadge3 from '@/assets/images/levels/level-3.webp';
import lvBadge4 from '@/assets/images/levels/level-4.webp';
import lvBadge5 from '@/assets/images/levels/level-5.webp';
import lvBadge6 from '@/assets/images/levels/level-6.webp';
import lvBadge7 from '@/assets/images/levels/level-7.webp';
import lvBadge8 from '@/assets/images/levels/level-8.webp';
const LEVEL_BADGE_IMGS = [lvBadge1, lvBadge2, lvBadge3, lvBadge4, lvBadge5, lvBadge6, lvBadge7, lvBadge8];
function levelBadgeImg(level: number): string {
  return LEVEL_BADGE_IMGS[Math.min(8, Math.max(1, level)) - 1];
}
import { useTimeFormat } from '@/composables/useTimeFormat';
import type { Task } from '@/types';
import PraiseCardModal from '@/components/common/PraiseCardModal.vue';
import CheckInCalendar from '@/components/growth/CheckInCalendar.vue';
import {
  Award,
  Sparkles,
  CheckCircle2,
  Clock,
  Check,
  Lock,
  ChevronRight,
  BookOpen,
  HeartHandshake,
  MessageSquarePlus,
  CalendarCheck,
  Shield,
  Crown,
  Compass,
  Flame,
  Gift,
  Eye
} from 'lucide-vue-next';
import { findTaskByTrigger } from '@/utils/taskUtils';
import { getTodayQuota } from '@/services/activityPoints';
import { cultureApi, getExpLedgerSummary } from '@/services/api';
import { loadTaskTemplates } from '@/data/taskTemplates';
import {
  loadTaskRules, renderRewardText, findRuleById,
  type TaskRule
} from '@/data/taskRuleConfig';

interface CultureBadgeItem {
  id: string;
  name: string;
  rarity: '普通' | '稀有' | '史诗' | '传说';
  category: string;
  desc: string;
  lore: string;
  holdersRate: string;
  unlocked: boolean;
  unlockedAt?: string;
  progress: number;
  target: number;
  unit: string;
  actionType: 'PRAISE' | 'FEED' | 'ACTIVITY' | 'HONOR' | 'CULTURE';
  actionLabel: string;
  iconComponent: 'Sparkles' | 'HeartHandshake' | 'Flame' | 'Shield' | 'Crown' | 'Compass';
}

const router = useRouter();
// 2026-12-19：成长足迹 / 积分流水 双视图切换。
// 原来「积分流水」按钮只是展开 growthRecords（EXP 记录），并未展示真正的积分流水，
// 导致「送出夸夸卡后积分流水看不到变化」。现在切到 flows 视图直接看 PointFlow。
const recordView = ref<'footprint' | 'flows'>('footprint');
const visibleRecords = computed(() => growthStore.growthRecords);
const visibleFlows = computed(() => growthStore.flows.slice(0, 100));
// 积分流水来源标签（与商城流水口径一致）
function flowSourceLabel(source: string): string {
  const map: Record<string, string> = {
    DAILY_TASK: '每日任务', DAILY_CHECKIN: '每日签到', DAILY_LIKE: '点赞互动', DAILY_COMMENT: '评论互动',
    CHECKIN: '每日签到', LIKE: '点赞互动', COMMENT: '评论互动', POST: '发布动态',
    PRAISE_RECEIVED: '收到夸夸卡', PRAISE_SENT: '送出夸夸卡', PRAISE_REFUND: '赠分回退',
    ACTIVITY_ATTEND: '活动签到', MALL_EXCHANGE: '积分商城', MANUAL_GRANT: '管理员发放',
    QUALITY_TASK: '文化贡献', STORY: '故事入库', FEATURED: '内容精选', LEVEL_UP: '等级权益'
  };
  return map[source] || '积分变动';
}
const route = useRoute();
const message = useMessage();
const { smartTime } = useTimeFormat();
// 历史记录里若有 NaN 文案（旧脏数据），展示时兜底为中性表述
function cleanRecordTitle(t: string): string {
  return (t || '').replace(/连续第?\s*NaN\s*天/g, '连续签到').replace(/NaN/g, '0');
}
const growthStore = useGrowthStore();
const userStore = useUserStore();
const feedStore = useFeedStore();
const honorStore = useHonorStore();
const messageStore = useMessageStore();

// 2026-12-21：签到日历显隐
const showCheckInCalendar = ref(false);

const activeTaskTab = ref<'DAILY' | 'ADVANCED' | 'WEEKLY' | 'ACHIEVEMENT'>('DAILY');
const activeBadgeFilter = ref<'ALL' | 'UNLOCKED' | 'LOCKED' | 'RARE'>('ALL');
function setBadgeFilter(v: any) { activeBadgeFilter.value = v; }
const selectedLevelNum = ref<number>(4);
const isPraiseModalOpen = ref(false);
const activeInspectBadge = ref<CultureBadgeItem | null>(null);
const isBadgeModalOpen = ref(false);

// ===== V17 成就领取仪式：勋章解锁后可领取一次性积分 + 揭晓动画 =====
const isBadgeClaimModalOpen = ref(false);
const claimCeremonyBadge = ref<CultureBadgeItem | null>(null);
const claimCeremonyStep = ref(0); // 0=揭晓中 1=已揭晓可领取
const claimedBadges = ref<string[]>([]);

const RARITY_REWARD: Record<CultureBadgeItem['rarity'], { point: number; exp: number }> = {
  '普通': { point: 50, exp: 100 },
  '稀有': { point: 100, exp: 200 },
  '史诗': { point: 150, exp: 300 },
  '传说': { point: 300, exp: 600 }
};

function loadClaimedBadges() {
  const uid = userStore.user?.id || '';
  if (!uid) return;
  try {
    claimedBadges.value = JSON.parse(localStorage.getItem(`yisheng_badge_claimed_v1:${uid}`) || '[]');
  } catch { claimedBadges.value = []; }
}
function isBadgeClaimed(name: string): boolean {
  return claimedBadges.value.includes(name);
}

onMounted(async () => {
  // ===== V22 应用内自助重置：访问 /growth?reset=1 触发（同 tab 已登录，不依赖跨 tab 读 token）=====
  if (route.query.reset === '1') {
    const uid = userStore.user?.id || '';
    if (uid) {
      const ok = window.confirm(
        '确认重置当前测试账号状态？\n\n将清空：勋章领取标记、积分、成长、流水、任务、每日额度，\n并重建服务端账本。此操作不可撤销。'
      );
      if (ok) {
        const keys = [
          'yisheng_badge_claimed_v1:', 'yisheng_daily_quota_v2:', 'yisheng_point_v2_v2:',
          'yisheng_growth_v2:', 'yisheng_flows_v2:', 'yisheng_tasks_v2_v2:', 'yisheng_growth_records_v2:',
          'yisheng_exp_ledger_v1:'
        ].map(p => p + uid);
        keys.forEach(k => { try { localStorage.removeItem(k); } catch { /* 忽略 */ } });
        // 重建服务端账本（force PUT，不带 baseVersion）
        try {
          let token = '';
          try { token = JSON.parse(sessionStorage.getItem('yisheng_session_v1') || '{}').token || ''; } catch { /* 忽略 */ }
          await fetch('/api/points/me', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
              state: {
                point: { userId: uid, balance: 0, frozen: 0, totalEarned: 0, totalSpent: 0 },
                // growth 带合法初始值，避免空对象导致连续签到天数变 NaN
                growth: { currentExp: 0, level: 1, continuousCheckInDays: 0, isCheckedInToday: false },
                flows: [], tasks: [], records: [], quota: {},
                ledger: { entries: [], levelBenefits: [] }
              }
            })
          });
        } catch { /* 服务端不可达时本地已清，不影响 */ }
        window.location.replace(window.location.pathname); // 去掉 ?reset=1 并重载
        return;
      }
    }
    // 取消或未登录：去掉参数，正常加载
    router.replace('/growth');
  }

  await Promise.all([
    growthStore.loadGrowthData(),
    feedStore.posts.length === 0 ? feedStore.loadPosts('全部') : Promise.resolve()
  ]);
  if (growthStore.growth?.level) {
    // 默认展示「当前等级」权益（下一级解锁提示在权益卡底部）
    selectedLevelNum.value = Math.min(8, growthStore.growth.level || 1);
  }
  refreshQuota();
  loadClaimedBadges();
  if (route.query.section === 'tasks') {
    await nextTick();
    document.getElementById('task-center')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
});

// 下一等级数据
const nextLevelInfo = computed(() => {
  const cur = growthStore.growth?.level || 1;
  return LEVEL_PRIVILEGES.find(l => l.level === cur + 1) || LEVEL_PRIVILEGES[LEVEL_PRIVILEGES.length - 1];
});

const remainingExpToNext = computed(() => {
  if (!growthStore.growth) return 0;
  return Math.max(0, growthStore.growth.nextLevelExp - growthStore.growth.currentExp);
});

const selectedLevelInfo = computed(() => {
  return LEVEL_PRIVILEGES.find(l => l.level === selectedLevelNum.value) || LEVEL_PRIVILEGES[0];
});

// 成长体系预览：左右切换等级
function shiftLevel(delta: number) {
  const next = Math.min(LEVEL_PRIVILEGES.length, Math.max(1, selectedLevelNum.value + delta));
  selectedLevelNum.value = next;
}
// 选中等级与当前等级的关系文案
const selectedLevelStatus = computed(() => {
  const cur = growthStore.growth?.level || 0;
  const sel = selectedLevelInfo.value;
  if (cur === sel.level) return '当前所在等级';
  if (cur > sel.level) return '已解锁权益';
  return `还需 ${Math.max(0, sel.requiredExp - (growthStore.growth?.currentExp || 0))} EXP 升级`;
});

// ===== 2026-12-19 重构：任务中心全部任务以「统一规则配置」为单一事实源 =====
// 后台「成长任务管理」编辑配置后，前台标题/说明/规则文案/经验/积分/目标实时同步；
// 进度仍按真实额度账本/经验账本填充（一一对应，不借用手其他行为）。
const rulesTick = ref(0); // 组件内触发重算（切 tab / 保存后刷新）
const taskRules = computed<TaskRule[]>(() => { void rulesTick.value; return loadTaskRules(); });
function ruleByTrigger(trigger: string): TaskRule | undefined {
  return taskRules.value.find(r => r.trigger === trigger);
}
const checkinRewardText = computed(() => {
  const r = ruleByTrigger('CHECKIN');
  return r ? renderRewardText(r) : '每日签到 +5 经验 / +10 积分';
});

const dailyQuotaTasks = computed<Task[]>(() => {
  const c = todayQuota.value.counters || {};
  // 数据源：后台模板（新用户 tasks 为空时用同一份模板兜底），再叠加统一规则配置
  const source = growthStore.tasks.length ? growthStore.tasks : loadTaskTemplates();
  return source
    .filter(t => t.type === 'DAILY')
    .map(t => {
      const qk = t.trigger || '';
      const rule = ruleByTrigger(qk);
      // 签到进度以成长账户 isCheckedInToday 为准（权威、跨设备同步）；
      // 额度账本 counters.CHECKIN 可能是本设备旧快照，会与「已签到」状态矛盾
      let raw = qk in c ? (c[qk] || 0) : (t.progress || 0);
      if (qk === 'CHECKIN' && growthStore.growth?.isCheckedInToday) raw = 1;
      const target = rule?.target || t.target || 1;
      const earned = Math.min(raw, target);
      const full = raw >= target;
      return {
        ...t,
        title: rule?.title ?? t.title,
        description: rule?.description ?? t.description,
        icon: rule?.icon ?? t.icon,
        expReward: rule?.expReward ?? t.expReward,
        pointReward: rule?.pointReward ?? t.pointReward,
        target,
        progress: earned,
        status: (full ? 'DONE' : (earned > 0 ? 'DOING' : 'TODO')) as Task['status']
      } as Task;
    });
});

// 2026-12-18：被动成长任务（动态被赞/被评）归入「每日任务」（用户指定）
// 2026-12-19：标题/说明/上限/图标全部来自统一配置，后台可编辑
const passiveDailyTasks = computed<Task[]>(() => {
  const detail = todayQuota.value.advancedDetail || {};
  return taskRules.value
    .filter(r => r.group === 'PASSIVE')
    .map(r => {
      const cap = r.cap || r.target;
      const earned = Math.min(cap, detail[r.trigger] || 0);
      return {
        id: r.id, title: r.title, description: r.description, type: 'DAILY' as const,
        expReward: r.expReward, pointReward: r.pointReward, progress: earned, target: cap,
        status: (earned >= cap ? 'DONE' : (earned > 0 ? 'DOING' : 'TODO')) as Task['status'],
        icon: r.icon
      } as Task;
    });
});

// ===== 2026-12-18 进阶任务：4类质量行为（进度读经验账本，经验只增不减）=====
// 账本变化时刷新：refreshQuota / 切页签时 bump
const ledgerTick = ref(0);

const advancedQuotaTasks = computed<Task[]>(() => {
  const uid = userStore.user?.id || '';
  const UNLIMITED = 9999;
  void ledgerTick.value; // 触发响应式刷新
  const s = getExpLedgerSummary(uid);

  // 进度来源：按配置 trigger 映射到经验账本汇总
  const progressOf: Record<string, number> = {
    FEATURED: s.featuredTotal, PRAISE_RECEIVED: s.receivedThisMonth,
    PRAISE_SENT: s.sentThisWeek, STORY: s.storyTotal
  };
  // cumulative=true → 显示"累计 N 次"，不限次数不显示进度条
  return taskRules.value
    .filter(r => r.group === 'ADVANCED')
    .map(r => {
      const cumulative = r.target >= UNLIMITED;
      const progress = progressOf[r.trigger] ?? 0;
      const full = !cumulative && progress >= r.target;
      return {
        id: r.id, title: r.title, description: r.description, type: 'ADVANCED' as const,
        expReward: r.expReward, pointReward: r.pointReward, progress, target: r.target,
        status: (full ? 'DONE' : (progress > 0 ? 'DOING' : 'TODO')) as Task['status'],
        icon: r.icon, cumulative
      } as Task & { cumulative: boolean };
    });
});

// ===== V17 成就里程碑 = 勋章馆同源（badgesList 驱动），进度/解锁完全一致 =====
const achievementTasks = computed<Task[]>(() =>
  badgesList.value.map(b => {
    const claimed = isBadgeClaimed(b.name);
    const unlocked = b.unlocked;
    const reward = RARITY_REWARD[b.rarity];
    // status: 已领取=DONE，已解锁未领=CLAIMABLE，未解锁=TODO
    const status: Task['status'] = claimed ? 'DONE' : (unlocked ? 'CLAIMABLE' : 'TODO');
    return {
      id: `ach_${b.id}`,
      title: b.name,
      description: b.desc,
      type: 'ACHIEVEMENT' as const,
      expReward: reward.exp,
      pointReward: reward.point,
      progress: Math.min(b.progress, b.target),
      target: b.target,
      status,
      icon: 'Award'
    } as Task;
  })
);

// 非每日/非成就任务（仅每周）沿用旧模板
// 2026-12-18 管理层取消「本周报名参与任意1项文化活动」(tsk_04)：过滤掉老用户已存的任务
const nonDailyTasks = computed(() => growthStore.tasks.filter(t => t.type === 'WEEKLY' && t.id !== 'tsk_04'));

// 任务筛选与今日进度统计
const filteredTasks = computed<Task[]>(() => {
  if (activeTaskTab.value === 'ADVANCED') return advancedQuotaTasks.value;
  if (activeTaskTab.value === 'ACHIEVEMENT') return achievementTasks.value;
  if (activeTaskTab.value === 'DAILY') {
    // 2026-12-17 修复：进阶任务(adv_前缀)虽是每日额度，但专属「进阶任务」页签，
    // 不能因为 type==='DAILY' 就混进「每日任务」列表
    return [...dailyQuotaTasks.value, ...passiveDailyTasks.value];
  }
  const list = [...dailyQuotaTasks.value, ...nonDailyTasks.value, ...achievementTasks.value];
  return list.filter(t => t.type === activeTaskTab.value);
});

// ===== 任务列表分页：每页最多 6 条，超出翻页 =====
const TASK_PAGE_SIZE = 6;
const taskPage = ref(1);
const totalTaskPages = computed(() => Math.max(1, Math.ceil(filteredTasks.value.length / TASK_PAGE_SIZE)));
const pagedTasks = computed(() => {
  const start = (taskPage.value - 1) * TASK_PAGE_SIZE;
  return filteredTasks.value.slice(start, start + TASK_PAGE_SIZE);
});
// 2026-12-18：页签栏视觉升级——等宽卡片式 + 图标 + 副说明
const TASK_TAB_ICON: Record<string, any> = {
  DAILY: CalendarCheck,
  ADVANCED: Sparkles,
  WEEKLY: Flame,
  ACHIEVEMENT: Crown
};
const TASK_TAB_SUBTITLE: Record<string, string> = {
  DAILY: '每日 0 点刷新',
  ADVANCED: '高质量文化行为',
  WEEKLY: '本周限时挑战',
  ACHIEVEMENT: '解锁专属勋章'
};
// 2026-12-18：周任务全取消后，「每周挑战」页签自动隐藏，避免空页
const taskTabs = computed(() => {
  const tabs: { key: string; label: string }[] = [
    { key: 'DAILY', label: '每日任务' },
    { key: 'ADVANCED', label: '进阶任务' }
  ];
  if (nonDailyTasks.value.length > 0) tabs.push({ key: 'WEEKLY', label: '每周挑战' });
  tabs.push({ key: 'ACHIEVEMENT', label: '成就里程碑' });
  return tabs;
});

function switchTaskTab(key: string) {
  activeTaskTab.value = key as any;
  taskPage.value = 1; // 切换 tab 回到第 1 页
  refreshQuota(); // 刷新额度与经验账本进度
}
function goTaskPage(p: number) {
  if (p < 1 || p > totalTaskPages.value) return;
  taskPage.value = p;
}

// 判断是否为"被动型"进阶任务（无"去完成"按钮）
function isAdvancedTask(task: Task): boolean {
  return task.id.startsWith('adv_');
}

// 2026-12-19 修复：规则文案由统一配置驱动——后台改数值/文案，前台即时联动。
// 按 task.id → trigger 找到规则：auto 模式用占位符模板随数值渲染，custom 模式用后台自定义文案。
function taskRewardText(task: Task): string {
  const rule = findRuleById(task.id) || (task.trigger ? ruleByTrigger(task.trigger) : undefined);
  if (rule) return renderRewardText(rule);
  // 兜底：配置缺失时按任务数值动态生成，不再使用写死的数字
  if (isAdvancedTask(task)) return `被动获得 · 上限 ${task.target} 分`;
  if (task.type === 'DAILY') return `+${task.expReward} 经验 / +${task.pointReward} 积分 · 目标 ${task.target}`;
  return `+${task.expReward} EXP / +${task.pointReward} 积分`;
}

// ===== V29 任务分类视觉标识（每日基础=蓝 / 互动成长=青 / 每周挑战=橙 / 成就=紫）=====
type TaskCategoryKey = 'basic' | 'advanced' | 'weekly' | 'achievement';
function getTaskCategory(task: Task): TaskCategoryKey {
  // adv_=被动互动(现归每日), q*=6类质量任务(进阶任务), 均显示为进阶成长标签
  if (task.id.startsWith('adv_') || task.id.startsWith('q')) return 'advanced';
  if (task.id.startsWith('ach_')) return 'achievement';
  if (task.type === 'WEEKLY') return 'weekly';
  return 'basic';
}
const CATEGORY_META: Record<TaskCategoryKey, { label: string; iconBg: string; tag: string }> = {
  basic: { label: '每日基础', iconBg: 'bg-blue-50 text-blue-600', tag: 'bg-blue-50 text-blue-700 border-blue-100' },
  advanced: { label: '互动成长', iconBg: 'bg-cyan-50 text-cyan-600', tag: 'bg-cyan-50 text-cyan-700 border-cyan-100' },
  weekly: { label: '每周挑战', iconBg: 'bg-amber-50 text-amber-600', tag: 'bg-amber-50 text-amber-700 border-amber-100' },
  achievement: { label: '成就里程碑', iconBg: 'bg-violet-50 text-violet-600', tag: 'bg-violet-50 text-violet-700 border-violet-100' }
};

// 成长足迹：行为标签/颜色区分（积分收入橙色突出，成就达成蓝/紫突出）
function recTagLabel(type: string): string {
  const map: Record<string, string> = { TASK: '行为', LEVEL_UP: '升级', BADGE: '勋章', HONOR: '荣誉' };
  return map[type] || '记录';
}
function recTagStyle(type: string): string {
  return type === 'LEVEL_UP' || type === 'HONOR'
    ? 'bg-violet-50 text-violet-700'
    : 'bg-blue-50 text-blue-700';
}
function recDotColor(type: string): string {
  return type === 'LEVEL_UP' || type === 'HONOR' ? 'bg-violet-500' : 'bg-blue-500';
}

// 当前等级信息（用于「成就 & 等级」大卡片）
const currentLevelInfo = computed(() => {
  const lvl = growthStore.growth?.level || 1;
  return LEVEL_PRIVILEGES.find(l => l.level === lvl) || LEVEL_PRIVILEGES[0];
});
// 升级进度百分比（当前级门槛 → 下一级门槛之间）
const levelProgressPct = computed(() => {
  const g = growthStore.growth;
  if (!g) return 0;
  const cur = currentLevelInfo.value.requiredExp;
  const next = g.nextLevelExp || cur || 1;
  const span = Math.max(1, next - cur);
  return Math.min(100, Math.max(0, Math.round(((g.currentExp - cur) / span) * 100)));
});

// V34：选中等级联动（大卡片徽章/名称/EXP/进度条跟随点击的等级切换）
const selectedLevelProgress = computed(() => {
  const cur = growthStore.growth?.level || 1;
  const curExp = growthStore.growth?.currentExp || 0;
  const sel = selectedLevelInfo.value;
  if (sel.level === cur) {
    return {
      pct: levelProgressPct.value,
      text: `${curExp} / ${growthStore.growth?.nextLevelExp || 0} EXP`,
      badge: `${levelProgressPct.value}%`,
      badgeClass: 'text-blue-700'
    };
  }
  if (sel.level < cur) {
    return { pct: 100, text: `门槛 ${sel.requiredExp} EXP`, badge: '已解锁', badgeClass: 'text-emerald-600' };
  }
  return {
    pct: Math.min(100, Math.max(0, Math.round((curExp / Math.max(1, sel.requiredExp)) * 100))),
    text: `门槛 ${sel.requiredExp} EXP`,
    badge: `还差 ${Math.max(0, sel.requiredExp - curExp)} EXP`,
    badgeClass: 'text-amber-600'
  };
});

const dailyTasksStats = computed(() => {
  const earned = Math.min(50, basicEarned.value);
  return { total: 50, done: earned, pct: Math.round(earned / 50 * 100) };
});

// 待领取数只算非每日任务（每日已改为自动发分，无"领取"概念）
const claimableCount = computed(() => nonDailyTasks.value.filter(t => t.status === 'CLAIMABLE').length);

// ===== V13 积分额度账本（数据来源，供任务中心每日/进阶任务使用）=====
const todayQuota = ref<{ basic: number; advanced: number; advancedDetail?: Record<string, number>; counters: Record<string, number> }>({
  basic: 0, advanced: 0, advancedDetail: {}, counters: {}
});
function refreshQuota() {
  const uid = userStore.user?.id || '';
  if (uid) todayQuota.value = getTodayQuota(uid);
  ledgerTick.value += 1;
  rulesTick.value += 1; // 重新读取任务规则配置（后台可能已改）
}
// 每项：label / 单次 / 上限 / 今日已获（按行为次数×单次，取额度内）
const quotaItems = computed(() => {
  const c = todayQuota.value.counters || {};
  const keys = ['CHECKIN', 'LIKE', 'COMMENT', 'POST'];
  return keys.map(key => {
    const r = ruleByTrigger(key);
    const per = r?.pointReward ?? ({ CHECKIN: 10, LIKE: 2, COMMENT: 5, POST: 10 } as Record<string, number>)[key];
    const cap = r?.cap ?? ({ CHECKIN: 10, LIKE: 10, COMMENT: 10, POST: 20 } as Record<string, number>)[key];
    const count = c[key] || 0;
    return { key, label: r?.title || key, per, cap, count, earned: Math.min(count * per, cap) };
  });
});
const basicEarned = computed(() => quotaItems.value.reduce((s, i) => s + i.earned, 0));

// 文化勋章收藏馆（依据当前登录员工真实档案与交互行为动态计算）
const badgesList = computed<CultureBadgeItem[]>(() => {
  const uid = userStore.user?.id || 'usr_001';
  const uname = userStore.user?.name || '';
  const praiseGot = userStore.user?.praiseCount ?? 0;
  const praiseSent = userStore.user?.praiseSentCount ?? 0;
  const level = growthStore.growth?.level ?? 1;
  const myPostsCount = feedStore.posts.filter(
    p => p.author.id === uid || (uname && p.author.name === uname)
  ).length;
  const myHonorsCount = honorStore.honors.filter(h => h.recipientName === uname).length;

  // 2026-12-19：勋章只按真实行为解锁，不再用等级兜底白送。
  // 破冰新星原条件 level>=2||praiseSent>=3，新账号默认 exp500→Lv2，导致没送过卡也点亮。
  const icebreakerUnlocked = praiseSent >= 3;
  const praiseExpertUnlocked = praiseSent >= 20;
  const innovatorUnlocked = level >= 4;
  const evangelistUnlocked = myPostsCount >= 5 || level >= 4;
  const guardianUnlocked = praiseGot >= 50;
  const legendUnlocked = myHonorsCount >= 2 || level >= 7;

  return [
    {
      id: 'bdg_01',
      name: '破冰新星',
      rarity: '普通',
      category: '文化启蒙',
      desc: '入职初期送出 3 张文化感谢卡，完成组织文化破冰',
      lore: '每一个宏大故事的开端，都始于一次真诚的问候。这枚徽章铭记你融入翼声大家庭的最初微光。',
      holdersRate: '全司拥有比例：未采集',
      unlocked: icebreakerUnlocked,
      // 无真实解锁时间数据源，不编造日期（原用 joinedAt/写死日期冒充）
      unlockedAt: undefined,
      progress: Math.min(3, praiseSent),
      target: 3,
      unit: '张',
      actionType: 'PRAISE',
      actionLabel: '送出感谢卡',
      iconComponent: 'Sparkles'
    },
    {
      id: 'bdg_02',
      name: '同侪致谢达人',
      rarity: '稀有',
      category: '同侪认可',
      desc: '累计向 20 位以上伙伴传递正向文化认可',
      lore: '善于发现他人闪光点的人，往往自身也自带光芒。你用赞美连接了跨部门之间的协作信任。',
      holdersRate: '全司拥有比例：未采集',
      unlocked: praiseExpertUnlocked,
      unlockedAt: undefined,
      progress: praiseSent,
      target: 20,
      unit: '次',
      actionType: 'PRAISE',
      actionLabel: '继续传递致谢',
      iconComponent: 'HeartHandshake'
    },
    {
      id: 'bdg_03',
      name: '极致创新践行者',
      rarity: '史诗',
      category: '技术创新',
      desc: '成长等级达到 Lv.4 文化领航员，在核心实践中贡献关键突破',
      lore: '对平庸说不，用工程美学打磨每一行代码。佩戴此勋章，将在全站个人头像亮起专属荣誉光环。',
      holdersRate: '全司拥有比例：未采集',
      unlocked: innovatorUnlocked,
      unlockedAt: undefined,
      progress: Math.min(4, level),
      target: 4,
      unit: '级',
      actionType: 'ACTIVITY',
      actionLabel: '参与创新活动',
      iconComponent: 'Flame'
    },
    {
      id: 'bdg_04',
      name: '价值观布道使者',
      rarity: '稀有',
      category: '内容共创',
      desc: '系统研读企业文化准则并在社区发表 5 篇深度思考（或 Lv.4 解锁）',
      lore: '文化不仅在于铭记，更在于用真实的故事与洞见去影响身边的同行者。',
      holdersRate: '全司拥有比例：未采集',
      unlocked: evangelistUnlocked,
      unlockedAt: undefined,
      progress: Math.min(5, myPostsCount),
      target: 5,
      unit: '篇',
      actionType: 'FEED',
      actionLabel: '去动态广场分享',
      iconComponent: 'Compass'
    },
    {
      id: 'bdg_05',
      name: '客户第一守护神',
      rarity: '史诗',
      category: '卓越担当',
      desc: '累计获得同事及客户一线赞誉感谢达 50 次',
      lore: '关键时刻站得出来、顶得上去，以客户价值为最终检验标准，是组织最信赖的压舱石。',
      holdersRate: '全司拥有比例：未采集',
      unlocked: guardianUnlocked,
      unlockedAt: undefined,
      progress: praiseGot,
      target: 50,
      unit: '次获赞',
      actionType: 'PRAISE',
      actionLabel: '去夸夸墙互动',
      iconComponent: 'Shield'
    },
    {
      id: 'bdg_06',
      name: '卓越文化领航人',
      rarity: '传说',
      category: '至高荣誉',
      desc: '累计获颁 2 项以上公司年度荣誉表彰或晋升至 Lv.7',
      lore: '殿堂级传奇印记。不仅代表个人持续的卓越贡献，更象征着引领组织向上向善的精神标杆。',
      holdersRate: '全司拥有比例：未采集',
      unlocked: legendUnlocked,
      unlockedAt: undefined,
      progress: myHonorsCount,
      target: 2,
      unit: '项荣誉',
      actionType: 'HONOR',
      actionLabel: '查看荣誉殿堂',
      iconComponent: 'Crown'
    }
  ];
});

const filteredBadges = computed(() => {
  return badgesList.value.filter(b => {
    if (activeBadgeFilter.value === 'UNLOCKED') return b.unlocked;
    if (activeBadgeFilter.value === 'LOCKED') return !b.unlocked;
    if (activeBadgeFilter.value === 'RARE') return b.rarity === '史诗' || b.rarity === '传说';
    return true;
  });
});

const unlockedBadgesCount = computed(() => {
  return badgesList.value.filter(b => b.unlocked).length;
});

function getTaskIcon(iconName?: string) {
  switch (iconName) {
    case 'Sparkles': return Sparkles;
    case 'BookOpen': return BookOpen;
    case 'HeartHandshake': return HeartHandshake;
    case 'MessageSquarePlus': return MessageSquarePlus;
    case 'CalendarCheck': return CalendarCheck;
    default: return Award;
  }
}

function getBadgeIcon(name: CultureBadgeItem['iconComponent']) {
  switch (name) {
    case 'Sparkles': return Sparkles;
    case 'HeartHandshake': return HeartHandshake;
    case 'Flame': return Flame;
    case 'Shield': return Shield;
    case 'Crown': return Crown;
    default: return Compass;
  }
}

function getRarityStyles(rarity: CultureBadgeItem['rarity'], unlocked: boolean) {
  if (!unlocked) {
    return {
      card: 'bg-slate-50/80 border-slate-200 hover:border-slate-300',
      crest: 'bg-slate-200 text-slate-500 border-slate-300',
      label: 'text-slate-500'
    };
  }
  switch (rarity) {
    case '传说':
      return {
        card: 'bg-gradient-to-br from-amber-50/90 via-white to-orange-50/50 border-amber-300 hover:border-amber-400',
        crest: 'bg-gradient-to-br from-amber-500 to-orange-600 text-white border-amber-300 shadow-sm',
        label: 'text-amber-700 font-semibold'
      };
    case '史诗':
      return {
        card: 'bg-gradient-to-br from-indigo-50/70 via-white to-blue-50/40 border-indigo-200 hover:border-indigo-300',
        crest: 'bg-gradient-to-br from-indigo-600 to-blue-700 text-white border-indigo-400 shadow-sm',
        label: 'text-indigo-700 font-semibold'
      };
    case '稀有':
      return {
        card: 'bg-gradient-to-br from-sky-50/70 via-white to-slate-50 border-sky-200 hover:border-sky-300',
        crest: 'bg-gradient-to-br from-blue-600 to-sky-600 text-white border-blue-400',
        label: 'text-blue-700 font-medium'
      };
    default:
      return {
        card: 'bg-white border-slate-200 hover:border-slate-300',
        crest: 'bg-slate-700 text-white border-slate-500',
        label: 'text-slate-600 font-medium'
      };
  }
}

async function handleCheckIn() {
  if (growthStore.growth?.isCheckedInToday) return;
  const res = await growthStore.performCheckIn();
  refreshQuota();
  message.success(`签到成功！EXP +${res.gainedExp} · 积分 +${res.gainedPoints}`);
}

async function handleClaim(task: Task) {
  // V17 成就任务：走勋章揭晓仪式
  if (task.id.startsWith('ach_')) {
    const badge = badgesList.value.find(b => `ach_${b.id}` === task.id);
    if (!badge) return;
    if (isBadgeClaimed(badge.name)) { message.warning('该勋章奖励已领取'); return; }
    claimCeremonyBadge.value = badge;
    claimCeremonyStep.value = 0;
    isBadgeClaimModalOpen.value = true;
    // 揭晓动画：600ms 后展示领取按钮
    setTimeout(() => { claimCeremonyStep.value = 1; }, 650);
    return;
  }
  try {
    await growthStore.claimTaskReward(task.id);
    message.success(
      task.type === 'DAILY'
        ? `「${task.title}」已完成，积分已随行为自动发放`
        : `已领取「${task.title}」奖励：+${task.expReward} EXP · +${task.pointReward} 积分！`
    );
  } catch (err: any) {
    message.error(err.message || '领取失败');
  }
}

/** 确认领取勋章：一次性积分+EXP 到账，标记已领取，写入成长账户 */
async function confirmBadgeClaim() {
  const badge = claimCeremonyBadge.value;
  if (!badge || isBadgeClaimed(badge.name)) return;
  const reward = RARITY_REWARD[badge.rarity];
  const uid = userStore.user?.id || '';
  // 发放积分+EXP（复用 grantPoints，走流水与服务端同步）
  await cultureApi.grantPoints(uid, reward.point, `成就勋章「${badge.name}」`);
  // 标记已领取
  claimedBadges.value = [...claimedBadges.value, badge.name];
  try { localStorage.setItem(`yisheng_badge_claimed_v1:${uid}`, JSON.stringify(claimedBadges.value)); } catch { /* 忽略 */ }
  // 刷新成长数据
  await growthStore.loadGrowthData();
  isBadgeClaimModalOpen.value = false;
  message.success(`恭喜解锁「${badge.name}」！+${reward.point} 积分 · +${reward.exp} EXP 已到账`);
}

async function handleClaimAll() {
  const res = await growthStore.claimAllTasks();
  if (res.count === 0) return;
  message.success(`太棒了！共领取 ${res.count} 项奖励：+${res.totalExp} EXP · +${res.totalPoints} 积分`);
}

function handleGoTask(task: Task) {
  // V13 每日任务：签到在本页签，其余跳社区
  if (task.id.startsWith('quota_')) {
    if (task.title.includes('签到')) {
      handleCheckIn();
    } else {
      router.push({ path: '/community', query: { tab: 'feed' } });
    }
    return;
  }
  if (task.title.includes('致谢') || task.title.includes('夸夸')) {
    isPraiseModalOpen.value = true;
  } else if (task.title.includes('心得') || task.title.includes('动态')) {
    router.push({ path: '/community', query: { tab: 'feed', channel: '综合广场', tag: '极致创新', autoFocus: 'true' } });
  } else if (task.title.includes('早报') || task.title.includes('价值观')) {
    router.push('/culture');
  } else if (task.title.includes('活动')) {
    router.push('/activities');
  } else {
    router.push('/community');
  }
}

async function onPraiseSuccess() {
  await Promise.all([
    feedStore.loadPraiseCards(),
    (async () => { const t = findTaskByTrigger(growthStore.tasks, 'PRAISE'); if (t && t.status !== 'DONE') await growthStore.markTaskClaimable(t.id); })(),
    messageStore.loadNotices()
  ]);
  message.success('已致谢同事！感谢卡积分已自动到账');
}

async function toggleEquipBadge(badge: CultureBadgeItem) {
  if (!badge.unlocked) return;
  const next = await userStore.equipBadge(badge.name);
  if (next === badge.name) {
    message.success(`已佩戴「${badge.name}」，头像专属成就光环已在全站生效`);
  } else {
    message.info(`已卸下「${badge.name}」勋章`);
  }
}

function openBadgeInspect(badge: CultureBadgeItem) {
  activeInspectBadge.value = badge;
  isBadgeModalOpen.value = true;
}

function handleLockedBadgeAction(badge: CultureBadgeItem) {
  isBadgeModalOpen.value = false;
  if (badge.actionType === 'PRAISE') {
    isPraiseModalOpen.value = true;
  } else if (badge.actionType === 'FEED') {
    router.push('/community');
  } else if (badge.actionType === 'ACTIVITY') {
    router.push('/activities');
  } else if (badge.actionType === 'HONOR') {
    router.push('/honor');
  } else {
    router.push('/culture');
  }
}
</script>

<template>
  <div class="space-y-6">

    <!-- 0. 紧凑双轨成长总览与下一里程碑指引 -->
    <section class="relative bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white rounded-2xl p-5 sm:p-6">
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <!-- 左侧：头像光环 + 等级定位 + 下一级目标 -->
        <div class="flex items-start sm:items-center gap-4 min-w-0">
          <NAvatar
            round
            :size="60"
            :src="userStore.user?.avatar"
            class="shrink-0 transition-all"
            :class="userStore.equippedBadge ? 'ring-3 ring-amber-400 ring-offset-2 ring-offset-slate-900' : 'border-2 border-white/20'"
          />
          <div class="space-y-1.5 min-w-0">
            <div class="flex flex-wrap items-baseline gap-2">
              <h2 class="text-xl font-bold tracking-tight">{{ userStore.user?.name }}</h2>
              <span class="text-xs font-semibold text-amber-300">{{ growthStore.growth?.levelTitle }}</span>
              <span v-if="userStore.equippedBadge" class="text-xs text-slate-300">
                · 佩戴：{{ userStore.equippedBadge }}
              </span>
            </div>
            <p class="text-xs text-slate-300">
              距离晋级 <strong class="text-white">Lv.{{ nextLevelInfo.level }} {{ nextLevelInfo.title }}</strong>
              还需 <strong class="text-amber-300 tabular-nums">{{ remainingExpToNext }} EXP</strong>
              <span class="hidden sm:inline text-slate-400">（解锁：{{ nextLevelInfo.privileges[0] }}）</span>
            </p>
            <div class="max-w-md pt-0.5 flex items-center gap-3">
              <div class="flex-1">
                <NProgress
                  type="line"
                  :percentage="growthStore.expProgressPercentage"
                  :show-indicator="false"
                  color="#f59e0b"
                  rail-color="rgba(255,255,255,0.16)"
                />
              </div>
              <span class="text-xs font-bold tabular-nums text-amber-300 shrink-0">
                {{ growthStore.expProgressPercentage }}%
              </span>
            </div>
          </div>
        </div>

        <!-- 右侧：EXP / 积分双轨账户与每日签到激励 -->
        <div class="flex flex-wrap sm:flex-nowrap items-center gap-4 lg:border-l lg:border-white/10 lg:pl-6 shrink-0">
          <div>
            <span class="text-[11px] text-blue-200 block">累计经验 (EXP)</span>
            <span class="text-xl font-bold tabular-nums text-white">{{ growthStore.growth?.currentExp }}</span>
          </div>
          <div class="w-px h-8 bg-white/15" />
          <div>
            <span class="text-[11px] text-amber-200 block">可用积分 (Point)</span>
            <span class="text-xl font-bold tabular-nums text-amber-400">{{ growthStore.point?.balance }}</span>
          </div>
          <div class="w-px h-8 bg-white/15 hidden sm:block" />
          <button
            @click="handleCheckIn"
            :disabled="growthStore.growth?.isCheckedInToday"
            class="px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0"
            :class="growthStore.growth?.isCheckedInToday
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 cursor-default'
              : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-xs cursor-pointer'"
          >
            <CheckCircle2 v-if="growthStore.growth?.isCheckedInToday" class="w-3.5 h-3.5" />
            <Sparkles v-else class="w-3.5 h-3.5" />
            <span>
              {{ growthStore.growth?.isCheckedInToday
                ? `已连签 ${growthStore.growth?.continuousCheckInDays} 天`
                : checkinRewardText }}
            </span>
          </button>
          <div class="relative shrink-0">
            <button
              type="button"
              @click="showCheckInCalendar = !showCheckInCalendar"
              class="px-3 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap bg-white/10 hover:bg-white/20 text-white border border-white/25 cursor-pointer"
              :title="showCheckInCalendar ? '收起签到日历' : '查看签到日历'"
            >
              <CalendarCheck class="w-3.5 h-3.5" />
              <span>签到日历</span>
            </button>
            <!-- 签到日历浮层：绝对定位悬浮在按钮下方，不占文档流高度 -->
            <div
              v-if="showCheckInCalendar"
              class="absolute right-0 top-full mt-2 z-40 origin-top-right w-[300px]"
            >
              <CheckInCalendar
                :check-in-dates="growthStore.growth?.checkInDates || []"
                :continuous-days="growthStore.growth?.continuousCheckInDays || 0"
                :is-checked-in-today="!!growthStore.growth?.isCheckedInToday"
                @close="showCheckInCalendar = false"
              />
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 1. 第一顺位核心行动区：任务中心 (8/12) + 晋升激励预告与成长时间轴 (4/12) -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

      <!-- 1.1 任务中心 (核心动力引擎，置于页面最上方优先触达) -->
      <section id="task-center" class="lg:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-hidden scroll-mt-20">
        <!-- 蓝色渐变头部：标题+说明 | 今日进度 -->
        <div class="relative bg-gradient-to-r from-blue-600 via-blue-500 to-indigo-500 px-6 py-5 text-white overflow-hidden">
          <div class="absolute -right-12 -top-20 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none" aria-hidden="true"></div>
          <div class="relative flex items-center justify-between gap-4">
            <div class="flex items-center gap-3">
              <div class="w-11 h-11 rounded-2xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0">
                <Award class="w-6 h-6" />
              </div>
              <div>
                <div class="flex items-center gap-2">
                  <h3 class="text-base font-extrabold">任务中心</h3>
                  <span v-if="claimableCount > 0" class="text-[11px] font-bold bg-amber-400 text-amber-950 px-2 py-0.5 rounded-full">
                    {{ claimableCount }} 项待领取
                  </span>
                </div>
                <p class="text-xs text-white/80 mt-0.5">完成任务获取积分，解锁更多成长权益</p>
              </div>
            </div>
          </div>

          <!-- 今日进度条：已获得积分 / 进度条 / 完成率 -->
          <div class="relative mt-4 rounded-xl bg-white/10 border border-white/15 px-4 py-3">
            <div class="flex items-center justify-between text-[11px] text-white/85 mb-1.5">
              <span>今日已完成任务 <strong class="text-white tabular-nums">{{ dailyTasksStats.done }} / {{ dailyTasksStats.total }}</strong> 分 · 行为达标自动发放</span>
              <span class="font-extrabold tabular-nums text-white text-sm">{{ dailyTasksStats.pct }}%</span>
            </div>
            <div class="h-2 rounded-full bg-white/20 overflow-hidden">
              <div class="h-full rounded-full bg-gradient-to-r from-amber-300 to-yellow-200 transition-all duration-500" :style="{ width: dailyTasksStats.pct + '%' }"></div>
            </div>
          </div>
        </div>

        <!-- 心愿福利 / 兑换目标联动条 -->
        <div
          v-if="growthStore.wishlistItem && growthStore.wishlistItemId"
          class="px-6 py-3 bg-gradient-to-r from-amber-50 to-orange-50/60 border-b border-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
        >
          <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-700">
            <span class="inline-flex items-center gap-1 font-bold text-amber-800">
              <Flame class="w-3.5 h-3.5 text-orange-500" />
              心愿福利
            </span>
            <span class="text-slate-300" aria-hidden="true">·</span>
            <span class="font-semibold text-slate-800">{{ growthStore.wishlistItem.title }}</span>
            <span class="text-slate-300" aria-hidden="true">·</span>
            <span class="tabular-nums">可用 <strong class="text-slate-900">{{ growthStore.point?.balance ?? 0 }}</strong> / {{ growthStore.getDiscountedPrice(growthStore.wishlistItem.points) }} 积分</span>
            <span class="text-slate-300" aria-hidden="true">·</span>
            <span class="text-slate-500">
              {{ (growthStore.point?.balance ?? 0) >= growthStore.getDiscountedPrice(growthStore.wishlistItem.points)
                ? '积分已充足，可立刻兑换'
                : `再赚 ${growthStore.getDiscountedPrice(growthStore.wishlistItem.points) - (growthStore.point?.balance ?? 0)} 分即可兑换` }}
            </span>
          </div>
          <router-link to="/mall" class="text-blue-700 font-semibold hover:underline inline-flex items-center gap-0.5 whitespace-nowrap shrink-0">
            <span>前往福利商城</span>
            <ChevronRight class="w-3.5 h-3.5" />
          </router-link>
        </div>

        <!-- 任务分类切换栏（由头部右上角下移，紧贴任务列表） -->
        <div class="px-4 sm:px-6 py-3.5 border-b border-slate-100 bg-gradient-to-b from-slate-50/80 to-white flex items-center gap-2.5 flex-wrap">
          <div class="flex items-stretch gap-2.5 flex-1 min-w-0">
            <button
              v-for="tab in taskTabs"
              :key="tab.key"
              @click="switchTaskTab(tab.key)"
              class="group flex-1 min-w-0 flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-2xl border transition-all duration-200 cursor-pointer"
              :class="activeTaskTab === tab.key
                ? 'bg-gradient-to-r from-blue-600 via-blue-500 to-indigo-500 border-transparent text-white shadow-lg shadow-blue-600/25'
                : 'bg-white border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-700 hover:bg-blue-50/40'"
            >
              <span
                class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors"
                :class="activeTaskTab === tab.key ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500 group-hover:bg-blue-100 group-hover:text-blue-600'"
              >
                <component :is="TASK_TAB_ICON[tab.key]" class="w-[18px] h-[18px]" />
              </span>
              <span class="flex flex-col items-start leading-tight min-w-0">
                <span class="text-sm font-bold whitespace-nowrap">{{ tab.label }}</span>
                <span class="text-[10px] mt-0.5 whitespace-nowrap" :class="activeTaskTab === tab.key ? 'text-white/80' : 'text-slate-400'">
                  {{ TASK_TAB_SUBTITLE[tab.key] }}
                </span>
              </span>
            </button>
          </div>
          <button
            v-if="claimableCount > 0"
            @click="handleClaimAll"
            class="px-4 py-3 rounded-2xl text-xs font-bold bg-amber-400 text-amber-950 hover:bg-amber-300 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-sm shadow-amber-400/30"
          >
            <Gift class="w-4 h-4" /> 一键领取 ({{ claimableCount }})
          </button>
        </div>

        <!-- 任务列表（参照图3：图标 | 名称+规则+说明 | 进度 | 操作） -->
        <div class="divide-y divide-slate-100">
          <div
            v-for="task in pagedTasks"
            :key="task.id"
            class="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 transition-colors"
            :class="task.status === 'CLAIMABLE' ? 'bg-amber-50/40' : 'hover:bg-slate-50/70'"
          >
            <!-- 左：图标 + 分类标签 + 名称 + 积分规则 + 说明 -->
            <div class="flex items-start gap-3.5 min-w-0 flex-1">
              <div class="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" :class="CATEGORY_META[getTaskCategory(task)].iconBg">
                <component :is="getTaskIcon(task.icon)" class="w-5 h-5" />
              </div>
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-bold text-slate-900">{{ task.title }}</span>
                  <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded border" :class="CATEGORY_META[getTaskCategory(task)].tag">
                    {{ CATEGORY_META[getTaskCategory(task)].label }}
                  </span>
                </div>
                <div class="text-[11px] font-semibold text-amber-700 tabular-nums">
                  {{ taskRewardText(task) }}
                </div>
                <p class="text-xs text-slate-500 leading-relaxed">{{ task.description }}</p>
              </div>
            </div>

            <!-- 右：任务进度 + 操作入口 -->
            <div class="flex items-center gap-4 shrink-0 w-full sm:w-auto">
              <div class="flex-1 sm:w-36 sm:flex-none">
                <template v-if="(task as any).cumulative">
                  <div class="flex items-center justify-between text-[11px]">
                    <span class="text-slate-400">累计次数</span>
                    <span class="font-bold tabular-nums text-blue-700">{{ task.progress }} 次</span>
                  </div>
                  <div class="text-[10px] text-slate-400 mt-1">不限次数 · 每次均发放</div>
                </template>
                <template v-else>
                  <div class="flex items-center justify-between text-[11px] mb-1">
                    <span class="text-slate-400">任务进度</span>
                    <span class="font-bold tabular-nums" :class="task.status === 'DONE' ? 'text-emerald-600' : 'text-slate-700'">
                      {{ task.progress }} / {{ task.target }}
                    </span>
                  </div>
                  <div class="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div class="h-full rounded-full transition-all duration-300"
                         :class="task.status === 'DONE' ? 'bg-emerald-500' : task.status === 'CLAIMABLE' ? 'bg-amber-500' : 'bg-blue-600'"
                         :style="{ width: Math.min(100, Math.round((task.progress / task.target) * 100)) + '%' }"></div>
                  </div>
                </template>
              </div>
              <div class="shrink-0">
                <NButton v-if="task.status === 'CLAIMABLE' && task.type !== 'DAILY'" type="warning" size="small" @click="handleClaim(task)">
                  {{ task.id.startsWith('ach_') ? '领取勋章' : '领取奖励' }}
                </NButton>
                <span v-else-if="task.status === 'DONE'" class="inline-flex items-center gap-1 text-xs text-emerald-700 font-semibold px-3 py-1.5 bg-emerald-50 rounded-full">
                  <CheckCircle2 class="w-3.5 h-3.5" /><span>已达成</span>
                </span>
                <span v-else-if="isAdvancedTask(task)" class="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 px-3 py-1.5 bg-teal-50 rounded-full whitespace-nowrap">
                  自动累计
                </span>
                <button v-else @click="handleGoTask(task)" class="px-3.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-full transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap">
                  <span>去完成</span><ChevronRight class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 任务分页：每页最多 6 条 -->
        <div v-if="totalTaskPages > 1" class="px-6 py-3 border-t border-slate-100 flex items-center justify-between gap-3 bg-slate-50/50">
          <span class="text-[11px] text-slate-500 tabular-nums">
            共 {{ filteredTasks.length }} 项 · 第 {{ taskPage }} / {{ totalTaskPages }} 页
          </span>
          <div class="flex items-center gap-1">
            <button
              @click="goTaskPage(taskPage - 1)"
              :disabled="taskPage <= 1"
              class="px-2.5 py-1 rounded-md text-xs font-medium border transition-colors"
              :class="taskPage <= 1 ? 'text-slate-300 border-slate-200 cursor-not-allowed' : 'text-slate-600 border-slate-200 hover:bg-white hover:border-blue-300 cursor-pointer'"
            >上一页</button>
            <button
              v-for="p in totalTaskPages"
              :key="p"
              @click="goTaskPage(p)"
              class="w-7 h-7 rounded-md text-xs font-semibold transition-colors cursor-pointer"
              :class="p === taskPage ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-white hover:text-blue-700'"
            >{{ p }}</button>
            <button
              @click="goTaskPage(taskPage + 1)"
              :disabled="taskPage >= totalTaskPages"
              class="px-2.5 py-1 rounded-md text-xs font-medium border transition-colors"
              :class="taskPage >= totalTaskPages ? 'text-slate-300 border-slate-200 cursor-not-allowed' : 'text-slate-600 border-slate-200 hover:bg-white hover:border-blue-300 cursor-pointer'"
            >下一页</button>
          </div>
        </div>
      </section>

      <!-- 1.2 右侧：成就&等级 + 成长权益 + 近期成长足迹 -->
      <aside class="lg:col-span-4 space-y-6">

        <!-- 成就 & 等级 卡片（参照图1/图4：大徽章 + 等级名 + 经验条 + 等级节点） -->
        <section class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-1.5">
              <Award class="w-4 h-4 text-amber-500" />
              <h3 class="text-sm font-bold text-slate-900">成就 &amp; 等级</h3>
            </div>
            <span class="text-xs font-semibold text-blue-700">当前 Lv.{{ growthStore.growth?.level || 1 }}</span>
          </div>

          <!-- 大徽章 + 等级信息 + 进度条（跟随选中等级联动） -->
          <div class="flex items-center gap-4">
            <div class="shrink-0">
              <img
                :src="levelBadgeImg(selectedLevelInfo.level)"
                :alt="`Lv.${selectedLevelInfo.level} ${selectedLevelInfo.title} 勋章`"
                class="w-[76px] h-[76px] object-contain drop-shadow-[0_4px_10px_rgba(37,99,235,0.18)] select-none"
                draggable="false"
              />
            </div>
            <div class="min-w-0 flex-1">
              <div class="text-base font-extrabold text-slate-900">{{ selectedLevelInfo.title }}</div>
              <p class="text-[11px] text-slate-400 mt-0.5">在企业文化社区不断成长</p>
              <div class="flex items-center justify-between text-[11px] mt-2 text-slate-500 tabular-nums">
                <span>{{ selectedLevelProgress.text }}</span>
                <span class="font-semibold" :class="selectedLevelProgress.badgeClass">{{ selectedLevelProgress.badge }}</span>
              </div>
              <div class="h-1.5 rounded-full bg-slate-100 overflow-hidden mt-1">
                <div class="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-500" :style="{ width: selectedLevelProgress.pct + '%' }"></div>
              </div>
            </div>
          </div>

        <!-- 成长权益（并入同一板块，随选中等级联动） -->
        <div class="pt-3 border-t border-slate-100 space-y-2.5">
          <div class="flex items-center gap-1.5">
            <Gift class="w-4 h-4 text-amber-500" />
            <h4 class="text-xs font-bold text-slate-900">成长权益</h4>
            <span class="text-[11px] text-slate-400 truncate">· Lv.{{ selectedLevelInfo.level }} {{ selectedLevelInfo.title }}</span>
          </div>

          <div class="relative overflow-hidden rounded-xl border border-blue-100/80 bg-gradient-to-br from-blue-50 via-sky-50/80 to-indigo-50/60 p-3.5">
            <!-- 角落装饰 -->
            <div class="absolute -right-10 -bottom-12 w-36 h-36 rounded-full bg-blue-200/25 pointer-events-none" aria-hidden="true"></div>
            <div class="absolute -right-4 top-0 w-16 h-16 rounded-full bg-sky-200/20 pointer-events-none" aria-hidden="true"></div>

            <div class="relative flex items-center gap-3">
              <!-- 礼物盒插画 -->
              <div class="w-14 h-14 shrink-0" aria-hidden="true">
                <svg viewBox="0 0 96 96" class="w-full h-full" fill="none">
                  <defs>
                    <linearGradient id="giftBox" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stop-color="#60a5fa"/><stop offset="1" stop-color="#3b82f6"/>
                    </linearGradient>
                    <linearGradient id="giftLid" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stop-color="#bfdbfe"/><stop offset="1" stop-color="#60a5fa"/>
                    </linearGradient>
                    <linearGradient id="giftRibbon" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stop-color="#fde68a"/><stop offset="0.55" stop-color="#fbbf24"/><stop offset="1" stop-color="#f59e0b"/>
                    </linearGradient>
                  </defs>
                  <ellipse cx="48" cy="85" rx="29" ry="5" fill="#bfdbfe" opacity="0.55"/>
                  <!-- 盒身 -->
                  <rect x="20" y="43" width="56" height="37" rx="7" fill="url(#giftBox)"/>
                  <rect x="24" y="47" width="7" height="28" rx="3.5" fill="#ffffff" opacity="0.22"/>
                  <!-- 盒盖 -->
                  <rect x="15" y="30" width="66" height="16" rx="6" fill="url(#giftLid)"/>
                  <rect x="18" y="33" width="60" height="3" rx="1.5" fill="#ffffff" opacity="0.25"/>
                  <!-- 竖丝带 -->
                  <rect x="43" y="43" width="10" height="37" fill="url(#giftRibbon)"/>
                  <rect x="42" y="30" width="12" height="16" fill="url(#giftRibbon)"/>
                  <!-- 蝴蝶结 -->
                  <path d="M48 31 C 43 17, 27 15, 23 27 C 31 32, 41 33, 48 31 Z" fill="url(#giftRibbon)"/>
                  <path d="M48 31 C 53 17, 69 15, 73 27 C 65 32, 55 33, 48 31 Z" fill="url(#giftRibbon)"/>
                  <path d="M48 31 C 43 21, 31 20, 28 27 C 34 29, 42 30, 48 31 Z" fill="#ffffff" opacity="0.25"/>
                  <circle cx="48" cy="31" r="4.2" fill="#f59e0b"/>
                  <!-- 倾斜高光 -->
                  <path d="M20 50 L42 50 L44 80 L20 77 Z" fill="#ffffff" opacity="0.10"/>
                </svg>
              </div>

              <!-- 等级 + 权益 -->
              <div class="min-w-0 flex-1 space-y-1">
                <div class="text-sm font-extrabold text-slate-900">
                  Lv.{{ selectedLevelInfo.level }} · {{ selectedLevelInfo.title }}
                </div>
                <!-- 2026-12-18 固定高度：权益最多 5 条，预留 5 行高度 + 单行截断，
                     切换等级时卡片高度不变，下方 8 级节点/下一级提示不再上下跳动 -->
                <div class="space-y-1 min-h-[108px]">
                  <div
                    v-for="priv in selectedLevelInfo.privileges"
                    :key="priv"
                    class="flex items-start gap-1.5 text-[11px] min-w-0"
                    :class="(growthStore.growth?.level || 0) >= selectedLevelInfo.level ? 'text-slate-700' : 'text-slate-400'"
                  >
                    <span
                      class="w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0 mt-px"
                      :class="(growthStore.growth?.level || 0) >= selectedLevelInfo.level ? 'bg-blue-600 text-white' : 'bg-slate-300 text-white'"
                    >
                      <Check v-if="(growthStore.growth?.level || 0) >= selectedLevelInfo.level" class="w-2.5 h-2.5" />
                      <Lock v-else class="w-2 h-2" />
                    </span>
                    <span class="truncate" :title="priv">{{ priv }}</span>
                  </div>
                </div>
              </div>

            </div>
          </div>

        </div>

          <!-- 8 级节点（可点击预览） -->
          <div class="grid grid-cols-8 gap-1">
            <button
              v-for="lvl in LEVEL_PRIVILEGES"
              :key="lvl.level"
              type="button"
              @click="selectedLevelNum = lvl.level"
              :title="`Lv.${lvl.level} ${lvl.title} · ${lvl.requiredExp} EXP`"
              class="group py-1 rounded-lg border flex flex-col items-center gap-0.5 transition-all cursor-pointer"
              :class="selectedLevelNum === lvl.level
                ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-500/30 shadow-sm'
                : (growthStore.growth?.level || 0) >= lvl.level
                  ? 'bg-blue-50/50 border-blue-200 hover:border-blue-400'
                  : 'bg-slate-50 border-slate-200 hover:border-slate-300'"
            >
              <img
                :src="levelBadgeImg(lvl.level)"
                :alt="`Lv.${lvl.level} ${lvl.title}`"
                class="w-8 h-8 object-contain transition-transform group-hover:scale-110 select-none"
                :class="((growthStore.growth?.level || 0) < lvl.level && selectedLevelNum !== lvl.level) ? 'opacity-60' : ''"
                draggable="false"
              />
              <span
                class="text-[9px] font-bold tabular-nums leading-none"
                :class="selectedLevelNum === lvl.level ? 'text-blue-700' : ((growthStore.growth?.level || 0) >= lvl.level ? 'text-blue-600' : 'text-slate-400')"
              >{{ lvl.level }}</span>
            </button>
          </div>
          <div class="flex items-center justify-between gap-2">
            <button
              type="button"
              @click="shiftLevel(-1)"
              :disabled="selectedLevelNum <= 1"
              class="text-[11px] font-semibold px-2 py-1 rounded-md border transition-colors"
              :class="selectedLevelNum <= 1 ? 'text-slate-300 border-slate-200 cursor-not-allowed' : 'text-blue-700 border-blue-200 hover:bg-blue-50 cursor-pointer'"
            >‹ 上一级</button>
            <span class="text-[11px] text-slate-400 tabular-nums">{{ selectedLevelNum }} / {{ LEVEL_PRIVILEGES.length }}</span>
            <button
              type="button"
              @click="shiftLevel(1)"
              :disabled="selectedLevelNum >= LEVEL_PRIVILEGES.length"
              class="text-[11px] font-semibold px-2 py-1 rounded-md border transition-colors"
              :class="selectedLevelNum >= LEVEL_PRIVILEGES.length ? 'text-slate-300 border-slate-200 cursor-not-allowed' : 'text-blue-700 border-blue-200 hover:bg-blue-50 cursor-pointer'"
            >下一级 ›</button>
          </div>

          <!-- 下一级目标提示 -->
          <div class="flex items-center justify-between gap-2 pt-2 text-[11px] border-t border-slate-100">
            <span class="text-slate-500 truncate">下一级：Lv.{{ nextLevelInfo.level }} · {{ nextLevelInfo.title }}</span>
            <span class="text-blue-700 font-semibold tabular-nums shrink-0">还差 {{ remainingExpToNext }} EXP</span>
          </div>

        </section>

        <!-- 近期成长足迹 / 积分流水（2026-12-19：双视图切换，流水视图展示真实 PointFlow） -->
        <section class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Clock class="w-4 h-4 text-blue-700" />
              <span>{{ recordView === 'flows' ? '积分流水' : '近期成长足迹' }}</span>
            </h3>
            <div class="inline-flex p-0.5 bg-slate-100 rounded-lg text-[11px]">
              <button
                type="button"
                @click="recordView = 'footprint'"
                class="px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer"
                :class="recordView === 'footprint' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500'"
              >成长足迹</button>
              <button
                type="button"
                @click="recordView = 'flows'"
                class="px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer"
                :class="recordView === 'flows' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500'"
              >积分流水</button>
            </div>
          </div>

          <!-- 视图一：成长足迹（EXP 记录） -->
          <div v-if="recordView === 'footprint'" class="space-y-3 max-h-64 overflow-y-auto pr-1.5 scroll-thin">
            <div
              v-for="rec in visibleRecords"
              :key="rec.id"
              class="flex items-start justify-between gap-2"
            >
              <div class="flex items-start gap-2.5 min-w-0">
                <span class="mt-1.5 w-2 h-2 rounded-full shrink-0" :class="recDotColor(rec.type)"></span>
                <div class="min-w-0 space-y-0.5">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-[10px] font-semibold px-1.5 py-px rounded" :class="recTagStyle(rec.type)">{{ recTagLabel(rec.type) }}</span>
                    <h4 class="text-xs font-bold text-slate-900 group-hover:text-blue-700 transition-colors">{{ cleanRecordTitle(rec.title) }}</h4>
                  </div>
                  <p class="text-[11px] text-slate-500 leading-relaxed">{{ rec.desc }}</p>
                  <span class="text-[10px] text-slate-400">{{ smartTime(rec.date) }}</span>
                </div>
              </div>
              <span
                v-if="rec.expChange > 0"
                class="text-xs font-extrabold tabular-nums shrink-0"
                :class="rec.type === 'LEVEL_UP' || rec.type === 'HONOR' ? 'text-violet-600' : 'text-amber-500'"
              >+{{ rec.expChange }} EXP</span>
            </div>
            <div v-if="!visibleRecords.length" class="text-[11px] text-slate-400 text-center py-6">暂无成长足迹</div>
          </div>

          <!-- 视图二：积分流水（真实 PointFlow，含夸夸卡送出/收到） -->
          <div v-else class="space-y-2 max-h-64 overflow-y-auto pr-1.5 scroll-thin">
            <div
              v-for="flow in visibleFlows"
              :key="flow.id"
              class="flex items-center justify-between gap-2 py-1.5 border-b border-slate-50 last:border-0"
            >
              <div class="min-w-0 space-y-0.5">
                <div class="text-xs font-semibold text-slate-800 truncate">{{ flow.reason }}</div>
                <div class="text-[10px] text-slate-400">{{ flowSourceLabel(flow.source) }} · {{ smartTime(flow.createdAt) }}</div>
              </div>
              <span
                class="text-xs font-extrabold tabular-nums shrink-0"
                :class="flow.type === 'EARN' ? 'text-emerald-700' : 'text-slate-700'"
              >{{ flow.type === 'EARN' ? '+' : '-' }}{{ flow.amount }} 分</span>
            </div>
            <div v-if="!visibleFlows.length" class="text-[11px] text-slate-400 text-center py-6">暂无积分流水</div>
          </div>
        </section>

      </aside>

    </div>

    <!-- 2. 升级版文化勋章陈列馆 (金属/宝石稀有度分级 + 解锁进度条 + 点击鉴赏与佩戴) -->
    <section class="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 class="text-base font-bold text-slate-900">文化勋章陈列馆</h3>
          <p class="text-xs text-slate-500 mt-0.5">
            已点亮 <strong class="text-slate-900 tabular-nums">{{ unlockedBadgesCount }} / {{ badgesList.length }}</strong> 枚荣誉印记 · 点击勋章查看典藏故事，佩戴即可激活全站头像成就光环
          </p>
        </div>

        <div class="inline-flex max-w-full overflow-x-auto p-1 bg-slate-100 rounded-lg text-xs self-start sm:self-auto">
          <button
            v-for="f in [
              { key: 'ALL', label: `全部 (${badgesList.length})` },
              { key: 'UNLOCKED', label: `已点亮 (${unlockedBadgesCount})` },
              { key: 'LOCKED', label: `待冲击 (${badgesList.length - unlockedBadgesCount})` },
              { key: 'RARE', label: '史诗与传说' }
            ]"
            :key="f.key"
            @click="setBadgeFilter(f.key)"
            class="px-3 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap"
            :class="activeBadgeFilter === f.key ? 'bg-white text-blue-700 shadow-xs font-semibold' : 'text-slate-600 hover:text-slate-900'"
          >
            {{ f.label }}
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div
          v-for="b in filteredBadges"
          :key="b.id"
          @click="openBadgeInspect(b)"
          class="rounded-2xl border p-4 transition-all cursor-pointer flex flex-col justify-between gap-4 group"
          :class="[
            getRarityStyles(b.rarity, b.unlocked).card,
            userStore.equippedBadge === b.name ? 'ring-2 ring-amber-400 ring-offset-2' : ''
          ]"
        >
          <div class="flex items-start gap-3.5">
            <!-- 精铸金属徽章盾牌（替换原普通 Emoji） -->
            <div
              class="w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105"
              :class="getRarityStyles(b.rarity, b.unlocked).crest"
            >
              <component
                :is="b.unlocked ? getBadgeIcon(b.iconComponent) : Lock"
                class="w-6 h-6"
              />
            </div>

            <div class="space-y-1 min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <span class="text-sm font-bold text-slate-900 truncate">{{ b.name }}</span>
                <span class="text-[11px] shrink-0" :class="getRarityStyles(b.rarity, b.unlocked).label">
                  {{ b.rarity }}
                </span>
              </div>
              <div class="text-[11px] text-slate-500">
                {{ b.category }} · {{ b.holdersRate }}
              </div>
              <p class="text-xs text-slate-600 leading-relaxed pt-0.5 line-clamp-2">
                {{ b.desc }}
              </p>
            </div>
          </div>

          <!-- 底部：解锁状态 / 佩戴交互 / 待解锁冲刺进度条 -->
          <div class="pt-3 border-t border-slate-200/70 flex items-center justify-between gap-3">
            <template v-if="b.unlocked">
              <span class="text-[11px] text-slate-500 flex items-center gap-1">
                <Eye class="w-3.5 h-3.5 text-slate-400" />
                <span>{{ userStore.equippedBadge === b.name ? '光环佩戴展示中' : (b.unlockedAt ? `解锁于 ${b.unlockedAt}` : '已点亮') }}</span>
              </span>

              <NButton
                size="tiny"
                :type="userStore.equippedBadge === b.name ? 'warning' : 'primary'"
                :secondary="userStore.equippedBadge !== b.name"
                @click.stop="toggleEquipBadge(b)"
              >
                {{ userStore.equippedBadge === b.name ? '正在佩戴' : '佩戴展示' }}
              </NButton>
            </template>

            <template v-else>
              <div class="flex-1 space-y-1">
                <div class="flex justify-between text-[11px]">
                  <span class="text-slate-500">达成进度</span>
                  <span class="font-semibold text-slate-700 tabular-nums">{{ b.progress }} / {{ b.target }} {{ b.unit }}</span>
                </div>
                <div class="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    class="h-full rounded-full bg-blue-600"
                    :style="{ width: `${Math.min(100, Math.round((b.progress / b.target) * 100))}%` }"
                  />
                </div>
              </div>

              <button
                @click.stop="handleLockedBadgeAction(b)"
                class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-blue-700 text-white transition-colors shrink-0 cursor-pointer whitespace-nowrap"
              >
                去冲刺
              </button>
            </template>
          </div>
        </div>
      </div>
    </section>

    <!-- 弹窗 1：勋章荣誉典藏鉴赏弹窗 -->
    <NModal v-model:show="isBadgeModalOpen" preset="card" style="width: 440px" :bordered="false">
      <template #header>
        <span class="text-sm font-bold text-slate-900">文化勋章典藏详情</span>
      </template>

      <div v-if="activeInspectBadge" class="space-y-5 text-center py-2">
        <div
          class="w-20 h-20 rounded-2xl border mx-auto flex items-center justify-center"
          :class="getRarityStyles(activeInspectBadge.rarity, activeInspectBadge.unlocked).crest"
        >
          <component
            :is="activeInspectBadge.unlocked ? getBadgeIcon(activeInspectBadge.iconComponent) : Lock"
            class="w-10 h-10"
          />
        </div>

        <div class="space-y-1">
          <h4 class="text-lg font-bold text-slate-900">{{ activeInspectBadge.name }}</h4>
          <p class="text-xs text-slate-500">
            {{ activeInspectBadge.rarity }}级别 · {{ activeInspectBadge.category }} · {{ activeInspectBadge.holdersRate }}
          </p>
        </div>

        <div class="p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-left space-y-2 text-xs">
          <div class="font-semibold text-slate-800">达成条件：{{ activeInspectBadge.desc }}</div>
          <p class="text-slate-600 leading-relaxed italic">“{{ activeInspectBadge.lore }}”</p>
        </div>

        <div class="flex items-center justify-center gap-3 pt-1">
          <NButton
            v-if="activeInspectBadge.unlocked"
            :type="userStore.equippedBadge === activeInspectBadge.name ? 'warning' : 'primary'"
            @click="toggleEquipBadge(activeInspectBadge)"
          >
            {{ userStore.equippedBadge === activeInspectBadge.name ? '卸下当前勋章' : '立即佩戴展示光环' }}
          </NButton>
          <NButton
            v-else
            type="primary"
            @click="handleLockedBadgeAction(activeInspectBadge)"
          >
            {{ activeInspectBadge.actionLabel }}
          </NButton>
        </div>
      </div>
    </NModal>

    <!-- 弹窗 3：勋章揭晓领取仪式（V17） -->
    <NModal
      v-model:show="isBadgeClaimModalOpen"
      :mask-closable="false"
      :close-on-esc="false"
      style="width: 420px; max-width: 92vw"
      :bordered="false"
    >
      <div v-if="claimCeremonyBadge" class="relative overflow-hidden rounded-2xl px-6 py-8 text-center ceremony-gold text-white">
        <!-- 光芒背景 -->
        <div class="ceremony-rays pointer-events-none"></div>
        <div class="relative z-10 text-white">
          <p class="text-[11px] tracking-[0.3em] font-semibold text-white/70 mb-5">ACHIEVEMENT UNLOCKED</p>
          <!-- 勋章本体：弹出动画（渐变底 + 白色图标，避免继承深色文字） -->
          <div class="w-24 h-24 rounded-3xl border-2 border-white/30 mx-auto flex items-center justify-center ceremony-badge ceremony-crest">
            <component
              :is="getBadgeIcon(claimCeremonyBadge.iconComponent)"
              class="w-12 h-12 text-white"
            />
          </div>
          <h3 class="text-xl font-extrabold mt-5 text-white">{{ claimCeremonyBadge.name }}</h3>
          <p class="text-xs mt-1 text-white/75">{{ claimCeremonyBadge.rarity }}勋章 · {{ claimCeremonyBadge.category }}</p>
          <p class="text-[11px] mt-3 leading-relaxed text-white/80 px-2">{{ claimCeremonyBadge.lore }}</p>

          <!-- 奖励揭晓 -->
          <div v-if="claimCeremonyStep === 1" class="mt-5 p-3 rounded-xl bg-amber-300/10 border border-amber-300/30 ceremony-reward">
            <div class="text-xs font-semibold text-white">领取成就奖励</div>
            <div class="text-lg font-extrabold mt-1 tabular-nums text-white">
              +{{ RARITY_REWARD[claimCeremonyBadge.rarity].point }} 积分 · +{{ RARITY_REWARD[claimCeremonyBadge.rarity].exp }} EXP
            </div>
          </div>
          <p v-else class="mt-6 text-xs text-white/60 animate-pulse">勋章揭晓中…</p>

          <div v-if="claimCeremonyStep === 1" class="flex gap-2 mt-5">
            <button
              @click="isBadgeClaimModalOpen = false"
              class="flex-1 py-2 rounded-lg border border-blue-500 bg-transparent text-white text-sm font-semibold"
            >
              稍后领取
            </button>
            <NButton size="medium" type="warning" @click="confirmBadgeClaim" class="flex-1">
              收入囊中
            </NButton>
          </div>
        </div>
      </div>
    </NModal>

    <!-- 弹窗 2：站内即时发送感谢卡完成任务 -->
    <PraiseCardModal
      v-model:show="isPraiseModalOpen"
      @success="onPraiseSuccess"
    />

  </div>
</template>

<style scoped>
/* 金色仪式感背景：金棕深底 + 金色放射光芒 */
.ceremony-gold {
  background: linear-gradient(145deg, #4a3418 0%, #2e2110 45%, #1c1409 100%);
}
.ceremony-rays {
  position: absolute;
  inset: -60%;
  background: repeating-conic-gradient(from 0deg, rgba(251,191,36,0.20) 0deg 8deg, transparent 8deg 20deg);
  animation: ceremony-spin 14s linear infinite;
}
.ceremony-badge {
  animation: ceremony-pop 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) both;
  box-shadow: 0 10px 40px rgba(0,0,0,0.28);
}
.ceremony-crest {
  background: linear-gradient(135deg, #3b82f6 0%, #2563eb 60%, #1d4ed8 100%);
}
.ceremony-reward {
  animation: ceremony-fade-up 0.4s ease-out both;
}
@keyframes ceremony-spin { to { transform: rotate(360deg); } }
@keyframes ceremony-pop {
  0% { transform: scale(0.2) rotate(-25deg); opacity: 0; }
  100% { transform: scale(1) rotate(0); opacity: 1; }
}
@keyframes ceremony-fade-up {
  from { transform: translateY(10px); opacity: 0; }
  to { transform: translateY(0); opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .ceremony-rays, .ceremony-badge, .ceremony-reward { animation: none; }
}

/* 成就 & 等级 · 六边形大徽章 */
.level-hex {
  width: 72px;
  height: 82px;
  clip-path: polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%);
  background: linear-gradient(145deg, #60a5fa 0%, #2563eb 55%, #4338ca 100%);
  box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.28);
  position: relative;
}
.level-hex::after {
  content: '';
  position: absolute;
  inset: 4px;
  clip-path: polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%);
  border: 1px solid rgba(255, 255, 255, 0.25);
  pointer-events: none;
}
</style>
