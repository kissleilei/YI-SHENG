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
import type { Task } from '@/types';
import PraiseCardModal from '@/components/common/PraiseCardModal.vue';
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
import { cultureApi } from '@/services/api';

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
const route = useRoute();
const message = useMessage();
const growthStore = useGrowthStore();
const userStore = useUserStore();
const feedStore = useFeedStore();
const honorStore = useHonorStore();
const messageStore = useMessageStore();

const activeTaskTab = ref<'ALL' | 'DAILY' | 'ADVANCED' | 'WEEKLY' | 'ACHIEVEMENT'>('ALL');
const activeBadgeFilter = ref<'ALL' | 'UNLOCKED' | 'LOCKED' | 'RARE'>('ALL');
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
          'yisheng_growth_v2:', 'yisheng_flows_v2:', 'yisheng_tasks_v2_v2:', 'yisheng_growth_records_v2:'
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
                flows: [], tasks: [], records: [], quota: {}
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
    selectedLevelNum.value = Math.min(8, growthStore.growth.level + 1);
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
  const cur = growthStore.growth?.level || 4;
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

// ===== V13 统一：任务中心的每日任务 = 额度账本（与上方额度卡同源）=====
// 把新账本 4 项映射为 Task 形状，进度用"已得分/上限分"，避免与旧模板显示不一致
const dailyQuotaTasks = computed<Task[]>(() => {
  const iconMap: Record<string, string> = {
    CHECKIN: 'Sparkles', LIKE: 'HeartHandshake', COMMENT: 'MessageSquarePlus', POST: 'BookOpen'
  };
  const descMap: Record<string, string> = {
    CHECKIN: '每日签到一次，即可获得 10 积分',
    LIKE: '为同事的动态点赞，每次 2 积分，每日最多 10 分',
    COMMENT: '评论同事的动态，每条 5 积分，每日最多 10 分',
    POST: '发布工作心得动态，每条 10 积分，每日最多 20 分'
  };
  return quotaItems.value.map(item => {
    const full = item.earned >= item.cap;
    return {
      id: `quota_${item.key}`,
      title: item.label,
      description: descMap[item.key] || '',
      type: 'DAILY' as const,
      expReward: item.per * 2,
      pointReward: item.per,
      progress: item.earned,
      target: item.cap,
      status: (full ? 'DONE' : (item.earned > 0 ? 'DOING' : 'TODO')) as Task['status'],
      icon: iconMap[item.key] || 'Award'
    } as Task;
  });
});

// ===== V13 每日进阶任务（被动获得：靠内容被赞/被评，非"去完成"）=====
const advancedQuotaTasks = computed<Task[]>(() => {
  const detail = todayQuota.value.advancedDetail || {};
  const defs = [
    { id: 'adv_LIKE_RECEIVED', key: 'LIKE_RECEIVED', title: '动态被点赞', cap: 6,
      desc: '别人为你的动态点赞即可获得：每 5 个赞 +2 分，每日最多 6 分（需 15 个赞）。同一人当天只计 1 次。', icon: 'HeartHandshake' },
    { id: 'adv_COMMENT_RECEIVED', key: 'COMMENT_RECEIVED', title: '动态被评论', cap: 4,
      desc: '别人评论你的动态即可获得：每 2 条评论 +2 分，每日最多 4 分（需 4 条）。互刷互动不计分。', icon: 'MessageSquarePlus' }
  ];
  return defs.map(d => {
    const earned = Math.min(d.cap, detail[d.key] || 0);
    return {
      id: d.id, title: d.title, description: d.desc, type: 'DAILY' as const,
      expReward: 2, pointReward: 2, progress: earned, target: d.cap,
      status: (earned >= d.cap ? 'DONE' : (earned > 0 ? 'DOING' : 'TODO')) as Task['status'],
      icon: d.icon
    } as Task;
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
const nonDailyTasks = computed(() => growthStore.tasks.filter(t => t.type === 'WEEKLY'));

// 任务筛选与今日进度统计
const filteredTasks = computed<Task[]>(() => {
  if (activeTaskTab.value === 'ADVANCED') return advancedQuotaTasks.value;
  if (activeTaskTab.value === 'ACHIEVEMENT') return achievementTasks.value;
  const list = [...dailyQuotaTasks.value, ...advancedQuotaTasks.value, ...nonDailyTasks.value, ...achievementTasks.value];
  if (activeTaskTab.value === 'ALL') {
    const order: Record<string, number> = { CLAIMABLE: 0, TODO: 1, DOING: 2, DONE: 3 };
    return [...list].sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));
  }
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
function switchTaskTab(key: string) {
  activeTaskTab.value = key as any;
  taskPage.value = 1; // 切换 tab 回到第 1 页
}
function goTaskPage(p: number) {
  if (p < 1 || p > totalTaskPages.value) return;
  taskPage.value = p;
}

// 判断是否为"被动型"进阶任务（无"去完成"按钮）
function isAdvancedTask(task: Task): boolean {
  return task.id.startsWith('adv_');
}

const dailyTasksStats = computed(() => {
  const earned = Math.min(50, basicEarned.value);
  return { total: 50, done: earned, pct: Math.round(earned / 50 * 100) };
});

// 待领取数只算非每日任务（每日已改为自动发分，无"领取"概念）
const claimableCount = computed(() => nonDailyTasks.value.filter(t => t.status === 'CLAIMABLE').length);

// ===== V13 积分额度说明：展示四层规则 + 今日实时进度 =====
const quotaOpen = ref(true);
const todayQuota = ref<{ basic: number; advanced: number; advancedDetail?: Record<string, number>; counters: Record<string, number> }>({
  basic: 0, advanced: 0, advancedDetail: {}, counters: {}
});
function refreshQuota() {
  const uid = userStore.user?.id || '';
  if (uid) todayQuota.value = getTodayQuota(uid);
}
// 每项：label / 单次 / 上限 / 今日已获（按行为次数×单次，取额度内）
const quotaItems = computed(() => {
  const c = todayQuota.value.counters || {};
  return [
    { key: 'CHECKIN', label: '每日签到', per: 10, cap: 10, count: c.CHECKIN || 0, earned: Math.min((c.CHECKIN || 0) * 10, 10) },
    { key: 'LIKE', label: '点赞互动', per: 2, cap: 10, count: c.LIKE || 0, earned: Math.min((c.LIKE || 0) * 2, 10) },
    { key: 'COMMENT', label: '评论互动', per: 5, cap: 10, count: c.COMMENT || 0, earned: Math.min((c.COMMENT || 0) * 5, 10) },
    { key: 'POST', label: '发布动态', per: 10, cap: 20, count: c.POST || 0, earned: Math.min((c.POST || 0) * 10, 20) }
  ];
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

  const icebreakerUnlocked = level >= 2 || praiseSent >= 3;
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
      holdersRate: '全司 91.2% 伙伴拥有',
      unlocked: icebreakerUnlocked,
      unlockedAt: icebreakerUnlocked ? userStore.user?.joinedAt || '2026-11-01' : undefined,
      progress: icebreakerUnlocked ? 3 : Math.min(3, praiseSent),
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
      holdersRate: '全司 28.5% 伙伴拥有',
      unlocked: praiseExpertUnlocked,
      unlockedAt: praiseExpertUnlocked ? '2025-11-06' : undefined,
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
      holdersRate: '全司 8.4% 伙伴拥有',
      unlocked: innovatorUnlocked,
      unlockedAt: innovatorUnlocked ? '2026-10-20' : undefined,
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
      holdersRate: '全司 19.6% 伙伴拥有',
      unlocked: evangelistUnlocked,
      unlockedAt: evangelistUnlocked ? '2026-08-14' : undefined,
      progress: evangelistUnlocked ? 5 : Math.min(5, myPostsCount),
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
      holdersRate: '全司 6.1% 伙伴拥有',
      unlocked: guardianUnlocked,
      unlockedAt: guardianUnlocked ? '2026-11-12' : undefined,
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
      holdersRate: '全司仅 1.2% 伙伴拥有',
      unlocked: legendUnlocked,
      unlockedAt: legendUnlocked ? '2026-11-18' : undefined,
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
    message.success(`已领取「${task.title}」奖励：+${task.expReward} EXP · +${task.pointReward} 积分！`);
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
    <section class="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white rounded-2xl p-5 sm:p-6">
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
                : '每日签到 +10 积分' }}
            </span>
          </button>
        </div>
      </div>
    </section>

    <!-- 0.5 V13 积分额度说明：四层规则 + 今日实时进度 -->
    <section class="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <button
        type="button"
        @click="quotaOpen = !quotaOpen"
        class="w-full flex items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
      >
        <span class="flex items-center gap-2 min-w-0">
          <Sparkles class="w-4 h-4 text-amber-500 shrink-0" />
          <span class="text-sm font-bold text-slate-900">我的积分额度说明</span>
          <span class="text-[11px] text-slate-400 hidden sm:inline">每天基础最高 50 分 · 进阶最高 10 分</span>
        </span>
        <span class="flex items-center gap-2 shrink-0">
          <span class="text-[11px] text-amber-700 font-semibold tabular-nums">今日基础 {{ basicEarned }} / 50</span>
          <ChevronRight class="w-4 h-4 text-slate-400 transition-transform" :class="quotaOpen ? 'rotate-90' : ''" />
        </span>
      </button>

      <div v-if="quotaOpen" class="px-5 pb-5 pt-1 border-t border-slate-100">
        <!-- 每日基础 4 项 -->
        <div class="pt-4">
          <div class="flex items-baseline gap-2 mb-2">
            <h4 class="text-xs font-bold text-slate-900">① 每日基础任务</h4>
            <span class="text-[10px] text-slate-400">自己可控，当天封顶 50 分</span>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div v-for="item in quotaItems" :key="item.key" class="p-2.5 rounded-lg border border-slate-100 bg-slate-50/60">
              <div class="flex items-center justify-between gap-1">
                <span class="text-[11px] font-semibold text-slate-700 truncate">{{ item.label }}</span>
                <span class="text-[10px] font-mono text-slate-400 shrink-0">{{ item.earned }}/{{ item.cap }}</span>
              </div>
              <div class="mt-1.5 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                <div class="h-full bg-blue-500 rounded-full transition-all" :style="{ width: Math.min(100, item.earned / item.cap * 100) + '%' }" />
              </div>
              <div class="text-[10px] text-slate-400 mt-1">{{ item.per }} 分/次 · 已 {{ item.count }} 次</div>
            </div>
          </div>
        </div>

        <!-- 每日进阶 -->
        <div class="pt-4">
          <div class="flex items-baseline gap-2 mb-2">
            <h4 class="text-xs font-bold text-slate-900">② 每日进阶任务</h4>
            <span class="text-[10px] text-slate-400">靠内容质量获得，别人互动才计分，当天封顶 10 分</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div class="p-2.5 rounded-lg border border-teal-100 bg-teal-50/40">
              <div class="flex items-center justify-between gap-1">
                <span class="text-[11px] font-semibold text-slate-700">动态被点赞</span>
                <span class="text-[10px] font-mono text-teal-700">每5赞 +2 · 顶6</span>
              </div>
              <div class="text-[10px] text-slate-500 mt-1">同一人当天只计1次 · 需 15 个赞拿满</div>
            </div>
            <div class="p-2.5 rounded-lg border border-teal-100 bg-teal-50/40">
              <div class="flex items-center justify-between gap-1">
                <span class="text-[11px] font-semibold text-slate-700">动态被评论</span>
                <span class="text-[10px] font-mono text-teal-700">每2评 +2 · 顶4</span>
              </div>
              <div class="text-[10px] text-slate-500 mt-1">互刷不计分且记审计 · 需 4 条评拿满</div>
            </div>
          </div>
        </div>

        <!-- 每周 + 成就预告 -->
        <div class="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div class="p-3 rounded-lg border border-amber-100 bg-amber-50/40">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold text-amber-800">③ 每周任务</span>
              <span class="text-[10px] font-mono text-amber-700">最高 75 分/周</span>
            </div>
            <div class="text-[10px] text-slate-600 mt-1.5">发3张感谢卡30 · 周签到满4天25 · 参与活动20</div>
            <div class="text-[10px] text-amber-600 mt-1">规划中，即将上线</div>
          </div>
          <div class="p-3 rounded-lg border border-purple-100 bg-purple-50/40">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold text-purple-800">④ 永久成就</span>
              <span class="text-[10px] font-mono text-purple-700">一次性 · 共 600 分</span>
            </div>
            <div class="text-[10px] text-slate-600 mt-1.5">内容达人 / 讨论先锋 / 文化榜样 / 坚持之星 / 正能量之源</div>
            <div class="text-[10px] text-purple-600 mt-1">达标领一次性积分 + 成就徽章</div>
          </div>
        </div>

        <p class="text-[10px] text-slate-400 mt-4 leading-relaxed">
          说明：积分发放后同步到服务端，清除浏览器缓存不会丢失。进阶分以「有效互动数」计算，演示账号与本人互动不计分。
        </p>
      </div>
    </section>

    <!-- 1. 第一顺位核心行动区：任务中心 (8/12) + 晋升激励预告与成长时间轴 (4/12) -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

      <!-- 1.1 任务中心 (核心动力引擎，置于页面最上方优先触达) -->
      <section id="task-center" class="lg:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-hidden scroll-mt-20">
        <div class="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div class="flex items-center gap-2">
              <h3 class="text-base font-bold text-slate-900">任务中心</h3>
              <span
                v-if="claimableCount > 0"
                class="text-xs font-semibold text-amber-700 tabular-nums"
              >
                · {{ claimableCount }} 项奖励待领取
              </span>
            </div>
            <p class="text-xs text-slate-500 mt-0.5">
              今日基础进度 {{ dailyTasksStats.done }} / {{ dailyTasksStats.total }} 分 · 行为达标自动发放，实时到账
            </p>
          </div>

          <div class="flex items-center gap-2.5 flex-wrap">
            <NButton
              v-if="claimableCount > 0"
              type="warning"
              size="small"
              @click="handleClaimAll"
            >
              <template #icon><Gift class="w-3.5 h-3.5" /></template>
              一键领取 ({{ claimableCount }})
            </NButton>

            <div class="inline-flex p-1 bg-slate-100 rounded-lg text-xs">
              <button
                v-for="tab in [
                  { key: 'ALL', label: '全部任务' },
                  { key: 'DAILY', label: '每日任务' },
                  { key: 'ADVANCED', label: '进阶任务' },
                  { key: 'WEEKLY', label: '每周挑战' },
                  { key: 'ACHIEVEMENT', label: '成就里程碑' }
                ]"
                :key="tab.key"
                @click="switchTaskTab(tab.key)"
                class="px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap"
                :class="activeTaskTab === tab.key ? 'bg-white text-blue-700 shadow-xs font-semibold' : 'text-slate-600 hover:text-slate-900'"
              >
                {{ tab.label }}
              </button>
            </div>
          </div>
        </div>

        <!-- 今日激励进度条 -->
        <div class="px-6 py-3 bg-slate-50/70 border-b border-slate-100 flex items-center gap-4 text-xs">
          <span class="text-slate-600 font-medium whitespace-nowrap">今日日常达成率</span>
          <div class="flex-1">
            <NProgress
              type="line"
              :percentage="dailyTasksStats.pct"
              :show-indicator="false"
              color="#10b981"
              rail-color="#e2e8f0"
            />
          </div>
          <span class="font-bold text-emerald-700 tabular-nums whitespace-nowrap">{{ dailyTasksStats.pct }}%</span>
        </div>

        <!-- 任务积分 -> 福利兑换目标联动驱动条 -->
        <div
          v-if="growthStore.wishlistItem && growthStore.wishlistItemId"
          class="px-6 py-2.5 bg-amber-50/45 border-b border-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
        >
          <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-700">
            <span class="font-semibold text-amber-800">心愿福利：{{ growthStore.wishlistItem.title }}</span>
            <span class="text-slate-300" aria-hidden="true">·</span>
            <span class="tabular-nums">
              可用 <strong class="text-slate-900">{{ growthStore.point?.balance ?? 0 }}</strong> / {{ growthStore.getDiscountedPrice(growthStore.wishlistItem.points) }} 积分
            </span>
            <span class="text-slate-300" aria-hidden="true">·</span>
            <span class="text-slate-500">
              {{ (growthStore.point?.balance ?? 0) >= growthStore.getDiscountedPrice(growthStore.wishlistItem.points)
                ? '积分已充足，可立刻兑换'
                : `再赚 ${growthStore.getDiscountedPrice(growthStore.wishlistItem.points) - (growthStore.point?.balance ?? 0)} 分即可兑换` }}
            </span>
          </div>
          <router-link
            to="/mall"
            class="text-blue-700 font-semibold hover:underline inline-flex items-center gap-0.5 whitespace-nowrap shrink-0"
          >
            <span>前往福利商城</span>
            <ChevronRight class="w-3.5 h-3.5" />
          </router-link>
        </div>

        <!-- 任务列表 -->
        <div class="divide-y divide-slate-100">
          <div
            v-for="task in pagedTasks"
            :key="task.id"
            class="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors"
            :class="task.status === 'CLAIMABLE' ? 'bg-amber-50/40' : 'hover:bg-slate-50/70'"
          >
            <div class="flex items-start gap-3.5 min-w-0 flex-1">
              <div
                class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                :class="task.status === 'DONE'
                  ? 'bg-emerald-50 text-emerald-600'
                  : task.status === 'CLAIMABLE'
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-blue-50 text-blue-700'"
              >
                <component :is="getTaskIcon(task.icon)" class="w-5 h-5" />
              </div>

              <div class="space-y-1.5 min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span class="text-sm font-bold text-slate-900">{{ task.title }}</span>
                  <span class="text-slate-300" aria-hidden="true">·</span>
                  <span class="text-xs font-semibold text-amber-700 tabular-nums">
                    {{ isAdvancedTask(task) ? `被动获得 · 上限 ${task.target} 分` : (task.type === 'DAILY' ? `${task.pointReward} 分/次 · 上限 ${task.target}` : `+${task.expReward} EXP / +${task.pointReward} 积分`) }}
                  </span>
                </div>

                <p class="text-xs text-slate-600 leading-relaxed">{{ task.description }}</p>

                <div class="flex items-center gap-3 max-w-xs pt-0.5">
                  <div class="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      class="h-full rounded-full transition-all duration-300"
                      :class="task.status === 'DONE' ? 'bg-emerald-500' : task.status === 'CLAIMABLE' ? 'bg-amber-500' : 'bg-blue-600'"
                      :style="{ width: `${Math.min(100, Math.round((task.progress / task.target) * 100))}%` }"
                    />
                  </div>
                  <span class="text-[11px] text-slate-500 tabular-nums shrink-0">
                    {{ task.progress }} / {{ task.target }} {{ task.type === 'DAILY' ? '分' : '' }}
                  </span>
                </div>
              </div>
            </div>

            <div class="shrink-0 self-end sm:self-center">
              <NButton
                v-if="task.status === 'CLAIMABLE' && task.type !== 'DAILY'"
                type="warning"
                size="small"
                @click="handleClaim(task)"
              >
                {{ task.id.startsWith('ach_') ? '领取勋章' : '领取奖励' }}
              </NButton>
              <span
                v-else-if="task.status === 'DONE'"
                class="inline-flex items-center gap-1.5 text-xs text-emerald-700 font-semibold px-3 py-1.5 bg-emerald-50 rounded-lg"
              >
                <CheckCircle2 class="w-3.5 h-3.5" />
                <span>已达成</span>
              </span>
              <span
                v-else-if="isAdvancedTask(task)"
                class="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 px-3 py-1.5 bg-teal-50 rounded-lg whitespace-nowrap"
              >
                自动累计
              </span>
              <button
                v-else
                @click="handleGoTask(task)"
                class="px-3.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>去完成</span>
                <ChevronRight class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <!-- 任务分页：每页最多 6 条 -->
        <div
          v-if="totalTaskPages > 1"
          class="px-6 py-3 border-t border-slate-100 flex items-center justify-between gap-3 bg-slate-50/50"
        >
          <span class="text-[11px] text-slate-500 tabular-nums">
            共 {{ filteredTasks.length }} 项 · 第 {{ taskPage }} / {{ totalTaskPages }} 页
          </span>
          <div class="flex items-center gap-1">
            <button
              @click="goTaskPage(taskPage - 1)"
              :disabled="taskPage <= 1"
              class="px-2.5 py-1 rounded-md text-xs font-medium border transition-colors"
              :class="taskPage <= 1
                ? 'text-slate-300 border-slate-200 cursor-not-allowed'
                : 'text-slate-600 border-slate-200 hover:bg-white hover:border-blue-300 cursor-pointer'"
            >
              上一页
            </button>
            <button
              v-for="p in totalTaskPages"
              :key="p"
              @click="goTaskPage(p)"
              class="w-7 h-7 rounded-md text-xs font-semibold transition-colors cursor-pointer"
              :class="p === taskPage
                ? 'bg-blue-600 text-white'
                : 'text-slate-500 hover:bg-white hover:text-blue-700'"
            >
              {{ p }}
            </button>
            <button
              @click="goTaskPage(taskPage + 1)"
              :disabled="taskPage >= totalTaskPages"
              class="px-2.5 py-1 rounded-md text-xs font-medium border transition-colors"
              :class="taskPage >= totalTaskPages
                ? 'text-slate-300 border-slate-200 cursor-not-allowed'
                : 'text-slate-600 border-slate-200 hover:bg-white hover:border-blue-300 cursor-pointer'"
            >
              下一页
            </button>
          </div>
        </div>
      </section>

      <!-- 1.2 右侧：下一级权益预告 + 近期成长轨迹 -->
      <aside class="lg:col-span-4 space-y-6">

        <!-- 成长体系路线图 + 晋升解锁预告（合并：可左右切换预览各等级） -->
        <section class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <h3 class="text-sm font-bold text-slate-900">成长体系 · 解锁预告</h3>
              <p class="text-[11px] text-slate-400 mt-0.5">左右切换预览各等级特权</p>
            </div>
            <span class="text-xs font-semibold text-blue-700 shrink-0">
              当前 Lv.{{ growthStore.growth?.level || 1 }}
            </span>
          </div>

          <!-- 横向 8 阶等级步进器（紧凑） -->
          <div class="grid grid-cols-8 gap-1">
            <button
              v-for="lvl in LEVEL_PRIVILEGES"
              :key="lvl.level"
              type="button"
              @click="selectedLevelNum = lvl.level"
              :title="`Lv.${lvl.level} ${lvl.title} · ${lvl.requiredExp} EXP`"
              class="py-2 rounded-lg border text-center transition-all cursor-pointer"
              :class="[
                selectedLevelNum === lvl.level
                  ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                  : (growthStore.growth?.level || 0) >= lvl.level
                    ? 'bg-blue-50/70 border-blue-200 text-blue-700 hover:border-blue-400'
                    : 'bg-slate-50 border-slate-200 text-slate-400 hover:border-slate-300'
              ]"
            >
              <div class="text-[10px] font-bold tabular-nums">{{ lvl.level }}</div>
              <Check
                v-if="(growthStore.growth?.level || 0) >= lvl.level"
                class="w-3 h-3 mx-auto mt-0.5"
                :class="selectedLevelNum === lvl.level ? 'text-amber-300' : 'text-emerald-600'"
              />
              <Lock v-else class="w-2.5 h-2.5 mx-auto mt-0.5 opacity-60" />
            </button>
          </div>

          <!-- 左右切换按钮 -->
          <div class="flex items-center justify-between gap-2">
            <button
              type="button"
              @click="shiftLevel(-1)"
              :disabled="selectedLevelNum <= 1"
              class="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors"
              :class="selectedLevelNum <= 1
                ? 'text-slate-300 border-slate-200 cursor-not-allowed'
                : 'text-blue-700 border-blue-200 hover:bg-blue-50 cursor-pointer'"
            >
              <ChevronRight class="w-3 h-3 rotate-180" /> 上一级
            </button>
            <span class="text-[11px] text-slate-400 tabular-nums">
              {{ selectedLevelNum }} / {{ LEVEL_PRIVILEGES.length }}
            </span>
            <button
              type="button"
              @click="shiftLevel(1)"
              :disabled="selectedLevelNum >= LEVEL_PRIVILEGES.length"
              class="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors"
              :class="selectedLevelNum >= LEVEL_PRIVILEGES.length
                ? 'text-slate-300 border-slate-200 cursor-not-allowed'
                : 'text-blue-700 border-blue-200 hover:bg-blue-50 cursor-pointer'"
            >
              下一级 <ChevronRight class="w-3 h-3" />
            </button>
          </div>

          <!-- 选中等级详情 -->
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
            <div class="flex items-baseline justify-between gap-2">
              <span class="text-sm font-bold text-slate-900">
                Lv.{{ selectedLevelInfo.level }} · {{ selectedLevelInfo.title }}
              </span>
              <span class="text-[11px] tabular-nums text-slate-500">{{ selectedLevelInfo.requiredExp }} EXP</span>
            </div>
            <p
              class="text-[11px] font-semibold"
              :class="(growthStore.growth?.level || 0) >= selectedLevelInfo.level ? 'text-emerald-700' : 'text-amber-700'"
            >
              {{ selectedLevelStatus }}
            </p>
            <div class="pt-1.5 border-t border-slate-200/80 space-y-1.5">
              <div
                v-for="priv in selectedLevelInfo.privileges"
                :key="priv"
                class="flex items-start gap-1.5 text-[11px] text-slate-600"
              >
                <Check class="w-3 h-3 text-amber-600 shrink-0 mt-0.5" />
                <span>{{ priv }}</span>
              </div>
            </div>
          </div>

          <!-- 下一级目标提示（保留原预告信息） -->
          <div class="flex items-center justify-between gap-2 pt-1 text-[11px]">
            <span class="text-slate-500">下一级目标：{{ nextLevelInfo.title }}</span>
            <span class="text-blue-700 font-semibold tabular-nums">还差 {{ remainingExpToNext }} EXP</span>
          </div>
        </section>

        <!-- 成长记录时间轴 -->
        <section class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Clock class="w-4 h-4 text-blue-700" />
              <span>近期成长足迹</span>
            </h3>
            <router-link to="/mall" class="text-xs text-blue-700 hover:underline">
              积分流水
            </router-link>
          </div>

          <div class="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-1.5 before:top-1.5 before:bottom-1.5 before:w-px before:bg-slate-200">
            <div
              v-for="rec in growthStore.growthRecords.slice(0, 6)"
              :key="rec.id"
              class="relative space-y-0.5"
            >
              <span class="absolute -left-[18px] top-1.5 w-2.5 h-2.5 rounded-full bg-blue-600 ring-4 ring-white" />
              <div class="flex items-center justify-between text-[11px] text-slate-400">
                <span>{{ rec.date }}</span>
                <span v-if="rec.expChange > 0" class="text-amber-700 font-semibold tabular-nums">+{{ rec.expChange }} EXP</span>
              </div>
              <h4 class="text-xs font-bold text-slate-900">{{ rec.title }}</h4>
              <p class="text-[11px] text-slate-500 leading-relaxed">{{ rec.desc }}</p>
            </div>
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

        <div class="inline-flex p-1 bg-slate-100 rounded-lg text-xs self-start sm:self-auto">
          <button
            v-for="f in [
              { key: 'ALL', label: `全部 (${badgesList.length})` },
              { key: 'UNLOCKED', label: `已点亮 (${unlockedBadgesCount})` },
              { key: 'LOCKED', label: `待冲击 (${badgesList.length - unlockedBadgesCount})` },
              { key: 'RARE', label: '史诗与传说' }
            ]"
            :key="f.key"
            @click="activeBadgeFilter = f.key as any"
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
                <span>{{ userStore.equippedBadge === b.name ? '光环佩戴展示中' : `解锁于 ${b.unlockedAt}` }}</span>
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
</style>
