/**
 * @license
 * 翼声 (Yisheng) - RESTful API 客户端适配层
 * 模拟 /api/v1/* 规范，支持按登录账号 (userId) 隔离的状态持久化与跨账号互动联动
 */
import {
  INITIAL_USER,
  INITIAL_GROWTH,
  INITIAL_POINT,
  INITIAL_POINT_FLOWS,
  INITIAL_BANNERS,
  INITIAL_TASKS,
  INITIAL_POSTS,
  INITIAL_PRAISE_CARDS,
  INITIAL_ACTIVITIES,
  INITIAL_MALL_ITEMS,
  INITIAL_ORDERS,
  INITIAL_COUPONS,
  INITIAL_GROWTH_RECORDS,
  INITIAL_NOTICES,
  LEVEL_PRIVILEGES
} from '@/mock/data';
import { loadTaskTemplates } from '@/data/taskTemplates';
import { getDirectoryMembers } from '@/services/directory';
import { writeLocalActivities, scheduleActivitiesPush } from '@/services/activitySync';
import { decideAward } from '@/services/activityPoints';
import { schedulePointsPush } from '@/services/pointsSync';
import { getAvatarForName, sanitizeAvatarUrl } from '@/utils/avatars';
import { normalizeCreatedAt } from '@/utils/timeNormalize';
import { pullMall, pushMallStock } from '@/services/mallSync';
import { useUserStore } from '@/stores/user';
import sceneHackathonImg from '@/assets/images/scene_hackathon_team_1795607119935.webp';
import sceneVolunteerReadingImg from '@/assets/images/scene_volunteer_reading_1795607120055.webp';
import sceneNightRunImg from '@/assets/images/scene_night_run_1795607120800.webp';
import sceneCultureCollabImg from '@/assets/images/scene_culture_collaboration_1795607121820.webp';
import type {
  User,
  GrowthAccount,
  GrowthRecord,
  PointAccount,
  PointFlow,
  Post,
  Comment,
  PraiseCard,
  Task,
  Activity,
  Banner,
  MallItem,
  MallOrder,
  Coupon,
  NoticeMessage,
  OrgMember
} from '@/types';

/**
 * 本地日期字符串 YYYY-MM-DD（按浏览器本地时区，非 UTC）。
 * 不用 toISOString().slice(0,10) —— 那是 UTC，北京时间 00:00-08:00 会算成前一天，
 * 导致「每日去重 key / 今日额度」跨日错乱。
 */
export function localDateStr(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const memoryStorageFallback = new Map<string, string>();

export function safeGetRaw(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key);
    }
  } catch {
    // Fallback to memory storage
  }
  return memoryStorageFallback.get(key) ?? null;
}

export function safeSetRaw(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
      return;
    }
  } catch (e) {
    console.error('Storage quota or error', e);
  }
  memoryStorageFallback.set(key, value);
}

export function activeToken(): string { return useUserStore().accessToken || ''; }

export function getStored<T>(key: string, fallback: T): T {
  try {
    const raw = safeGetRaw(key);
    if (!raw) return cloneData(fallback);
    return JSON.parse(raw) as T;
  } catch {
    return cloneData(fallback);
  }
}

export function setStored<T>(key: string, data: T): void {
  try {
    safeSetRaw(key, JSON.stringify(data));
  } catch (e) {
    console.error('Storage serialization error', e);
  }
}

function cloneData<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

const SHARED_KEYS = {
  POSTS: 'yisheng_posts_v1',
  COMMENTS: 'yisheng_comments_v1',
  PRAISES: 'yisheng_praises_v1',
  ACTIVITIES: 'yisheng_activities_v2',
  MALL: 'yisheng_mall_v3'
};

function userKey(prefix: string, uid: string): string {
  return `yisheng_${prefix}_v2:${uid}`;
}

interface UserProfileStats {
  id: string;
  name: string;
  department: string;
  jobTitle: string;
  bio: string;
  skills: string[];
  praiseCount: number;
  praiseSentCount: number;
  equippedBadge: string;
  preferences: {
    notifyEmail: boolean;
    notifyPraise: boolean;
    publicProfile: boolean;
  };
}

interface UserActivityState {
  isEnrolled: boolean;
  enrollmentStatus?: Activity['enrollmentStatus'];
  customAnswers?: Record<string, string>;
}

let activeUserId = 'usr_001';

const LOCAL_SCENE_FALLBACKS = [
  sceneHackathonImg,
  sceneCultureCollabImg,
  sceneVolunteerReadingImg,
  sceneNightRunImg
];

/**
 * 配图地址清洗（2026-12-11 改为白名单）：
 * 只放行「内联 base64」与「构建产物里的静态资源」，其余一律换成内置场景图。
 * 原实现只挡 unsplash，导致开发模式遗留的 /src/assets/... 路径、其他外链、
 * 旧 hash 资源都会原样保留 → 内网加载失败 → 破图。
 */
function sanitizeSceneUrl(url: string | undefined, idx = 0): string {
  if (!url) return '';
  const s = String(url).trim();
  if (!s) return '';
  const fallback = LOCAL_SCENE_FALLBACKS[idx % LOCAL_SCENE_FALLBACKS.length];
  // 1) 内联图片
  if (s.startsWith('data:image/') && s.includes('base64')) return s;
  // 2) 构建产物静态资源（带 hash 的 assets 目录）
  if (/\/assets\/[A-Za-z0-9._-]+\.(webp|png|jpe?g|avif|gif)$/i.test(s)) return s;
  // 3) 其余：外链、开发模式路径、旧资源、未知协议 → 用本地场景图兜底
  return fallback;
}

export function recalculateLevel(growth: GrowthAccount): GrowthAccount {
  let matched = LEVEL_PRIVILEGES[0];
  for (const lvl of LEVEL_PRIVILEGES) {
    if (growth.currentExp >= lvl.requiredExp) {
      matched = lvl;
    }
  }
  const nextLvl = LEVEL_PRIVILEGES.find(l => l.level === matched.level + 1);
  growth.level = matched.level;
  growth.levelTitle = `${matched.title} (Level ${matched.level})`;
  growth.nextLevelExp = nextLvl ? nextLvl.requiredExp : matched.requiredExp;
  return growth;
}

export function getLevelDiscountRate(level: number): {
  rate: number;
  label: string;
  nextTierLevel: number | null;
  nextTierLabel: string | null;
} {
  if (level >= 5) {
    return { rate: 0.9, label: '9 折专属特权', nextTierLevel: null, nextTierLabel: null };
  }
  if (level >= 3) {
    return { rate: 0.95, label: '95 折会员特权', nextTierLevel: 5, nextTierLabel: '9 折专属特权' };
  }
  return { rate: 1, label: '标准原价', nextTierLevel: 3, nextTierLabel: '95 折会员特权' };
}

function findMember(uid: string): OrgMember | undefined {
  // 2026-12-11：走运行时目录（内网=服务端真实钉钉目录），不再直接读打包内的演示目录
  return getDirectoryMembers().find(m => m.id === uid);
}

interface AccountSeedBundle {
  profile: UserProfileStats;
  growth: GrowthAccount;
  point: PointAccount;
  flows: PointFlow[];
  tasks: Task[];
  orders: MallOrder[];
  coupons: Coupon[];
  wishlist: string;
  growthRecords: GrowthRecord[];
  userActivities: Record<string, UserActivityState>;
  notices: NoticeMessage[];
}

function getSeedForUser(uid: string): AccountSeedBundle {
  const member = findMember(uid);

  if (uid === 'usr_001' || !member) {
    return {
      profile: {
        id: INITIAL_USER.id,
        name: INITIAL_USER.name,
        department: INITIAL_USER.department,
        jobTitle: INITIAL_USER.jobTitle,
        bio: INITIAL_USER.bio,
        skills: [...INITIAL_USER.skills],
        praiseCount: INITIAL_USER.praiseCount,
        praiseSentCount: INITIAL_USER.praiseSentCount,
        equippedBadge: '极致创新践行者',
        preferences: { notifyEmail: true, notifyPraise: true, publicProfile: true }
      },
      growth: cloneData(INITIAL_GROWTH),
      point: cloneData(INITIAL_POINT),
      flows: cloneData(INITIAL_POINT_FLOWS),
      tasks: loadTaskTemplates().map(t => ({ ...t })),
      orders: cloneData(INITIAL_ORDERS),
      coupons: cloneData(INITIAL_COUPONS),
      wishlist: 'item_03',
      growthRecords: cloneData(INITIAL_GROWTH_RECORDS),
      userActivities: {
        act_001: { isEnrolled: true, enrollmentStatus: 'CONFIRMED' }
      },
      notices: cloneData(INITIAL_NOTICES)
    };
  }

  // 按组织目录账号精准初始化各自成长、积分、任务与个人档案
  const presets: Record<
    string,
    {
      exp: number;
      badgesCount: number;
      streak: number;
      balance: number;
      totalEarned: number;
      totalSpent: number;
      praiseCount: number;
      praiseSentCount: number;
      equippedBadge: string;
      bio: string;
      skills: string[];
      enrolledAct001?: boolean;
    }
  > = {
    usr_002: {
      exp: 5420,
      badgesCount: 11,
      streak: 21,
      balance: 0,
      totalEarned: 0,
      totalSpent: 0,
      praiseCount: 38,
      praiseSentCount: 44,
      equippedBadge: '极致创新践行者',
      bio: '深耕高可用基础架构与云原生网关，带领团队打造零故障工程文化。',
      skills: ['云原生架构', '分布式系统', 'Go', '高可用治理', '技术管理'],
      enrolledAct001: true
    },
    usr_003: {
      exp: 3650,
      badgesCount: 8,
      streak: 18,
      balance: 0,
      totalEarned: 0,
      totalSpent: 0,
      praiseCount: 46,
      praiseSentCount: 52,
      equippedBadge: '同侪致谢达人',
      bio: '用温度连接人与组织，让每一次坦诚赞美成为团队向心力。',
      skills: ['组织文化', '员工体验', '活动策划', '敏捷教练'],
      enrolledAct001: false
    },
    usr_004: {
      exp: 3310,
      badgesCount: 7,
      streak: 12,
      balance: 0,
      totalEarned: 0,
      totalSpent: 0,
      praiseCount: 31,
      praiseSentCount: 29,
      equippedBadge: '价值观布道使者',
      bio: '关注设计系统美学与社区内容生态，推动体验与工程同频共振。',
      skills: ['设计系统', 'Design Token', '体验策略', '社区运营'],
      enrolledAct001: false
    },
    usr_005: {
      exp: 8600,
      badgesCount: 14,
      streak: 35,
      balance: 0,
      totalEarned: 0,
      totalSpent: 0,
      praiseCount: 64,
      praiseSentCount: 71,
      equippedBadge: '极致创新践行者',
      bio: '用科技传递组织温度，持续打造透明、敏捷、有爱的技术共同体。',
      skills: ['战略架构', '组织协同', 'AI 工程化', '工程文化'],
      enrolledAct001: true
    },
    usr_006: {
      exp: 160,
      badgesCount: 0,
      streak: 3,
      balance: 0,
      totalEarned: 0,
      totalSpent: 0,
      praiseCount: 4,
      praiseSentCount: 2,
      equippedBadge: '',
      bio: '保持好奇与热情，快速融入团队前端工程化与开源协同实践。',
      skills: ['Vue 3', 'TypeScript', 'Tailwind CSS'],
      enrolledAct001: false
    }
  };

  const preset = presets[uid] || {
    exp: 500,
    badgesCount: 1,
    streak: 1,
    balance: 0,
    totalEarned: 0,
    totalSpent: 0,
    praiseCount: 3,
    praiseSentCount: 2,
    equippedBadge: '',
    bio: `所属 ${member.deptPath}，践行第一性原理与同侪文化。`,
    skills: [member.jobTitle, '团队协同']
  };

  const growth: GrowthAccount = recalculateLevel({
    userId: uid,
    level: 1,
    levelTitle: '文化新星 (Level 1)',
    currentExp: preset.exp,
    nextLevelExp: 800,
    badgesCount: preset.badgesCount,
    continuousCheckInDays: preset.streak,
    isCheckedInToday: false
  });

  const tasks: Task[] = loadTaskTemplates().map(t => ({ ...t }));

  const userActivities: Record<string, UserActivityState> = {};
  if (preset.enrolledAct001) {
    userActivities.act_001 = { isEnrolled: true, enrollmentStatus: 'CONFIRMED' };
  }

  return {
    profile: {
      id: uid,
      name: member.name,
      department: member.department,
      jobTitle: member.jobTitle,
      bio: preset.bio,
      skills: preset.skills,
      praiseCount: preset.praiseCount,
      praiseSentCount: preset.praiseSentCount,
      equippedBadge: preset.equippedBadge,
      preferences: { notifyEmail: true, notifyPraise: true, publicProfile: true }
    },
    growth,
    point: {
      userId: uid,
      balance: preset.balance,
      frozen: 0,
      totalEarned: preset.totalEarned,
      totalSpent: preset.totalSpent
    },
    flows: [
      {
        id: `flow_seed_${uid}`,
        userId: uid,
        type: 'EARN',
        amount: preset.balance,
        reason: uid === 'usr_006' ? '新员工文化启航礼包入账' : '企业文化季度贡献与活跃激励结算',
        source: 'MANUAL_GRANT',
        createdAt: '2026-12-13T21:00:00+08:00'
      }
    ],
    tasks,
    orders: [],
    coupons: [],
    wishlist: uid === 'usr_006' ? 'item_08' : 'item_03',
    growthRecords: [
      {
        id: `rec_seed_${uid}`,
        title: `当前成长等级：${growth.levelTitle}`,
        desc: `累计成长经验 ${growth.currentExp} EXP，连续文化签到 ${growth.continuousCheckInDays} 天`,
        date: member.joinedAt,
        type: 'LEVEL_UP',
        expChange: growth.currentExp
      }
    ],
    userActivities,
    notices: [
      {
        id: `ntc_welcome_${uid}`,
        type: 'SYSTEM',
        title: `欢迎来到翼声企业文化平台，${member.name}`,
        content:
          uid === 'usr_006'
            ? '你是业务架构部的新星力量！前往「文化中心 → 新员工专区」解锁你的入职文化锦囊。'
            : '2026 全员企业文化季已启动，可在工作台每日签到或在夸夸墙向跨部门伙伴发送致谢卡。',
        targetUrl: uid === 'usr_006' ? '/culture' : '/community?tab=praise',
        isRead: false,
        createdAt: '2026-12-16T20:00:00+08:00'
      }
    ]
  };
}

function getProfileFor(uid: string): UserProfileStats {
  const seed = getSeedForUser(uid);
  const stored = getStored<UserProfileStats>(userKey('profile', uid), seed.profile);
  return {
    ...seed.profile,
    ...stored,
    skills: Array.isArray(stored.skills) && stored.skills.length ? stored.skills : seed.profile.skills,
    preferences: {
      ...seed.profile.preferences,
      ...(stored.preferences || {})
    }
  };
}

function getGrowthFor(uid: string): GrowthAccount {
  const seed = getSeedForUser(uid);
  const g = getStored<GrowthAccount>(userKey('growth', uid), seed.growth);
  // 防御：本地空快照/脏数据可能让关键数值变 NaN，兜底为种子值
  if (!Number.isFinite(g.continuousCheckInDays)) {
    g.continuousCheckInDays = Number.isFinite(seed.growth.continuousCheckInDays) ? seed.growth.continuousCheckInDays : 0;
  }
  if (!Number.isFinite(g.currentExp)) {
    g.currentExp = Number.isFinite(seed.growth.currentExp) ? seed.growth.currentExp : 0;
  }
  // 防御：今日已签到但连签为 0（历史脏数据）——至少算 1 天，避免显示「连签 0 天」
  if (g.isCheckedInToday && !(Number.isFinite(g.continuousCheckInDays) && g.continuousCheckInDays > 0)) {
    g.continuousCheckInDays = 1;
  }
  return recalculateLevel(g);
}

function getPointFor(uid: string): PointAccount {
  const seed = getSeedForUser(uid);
  return getStored<PointAccount>(userKey('point_v2', uid), seed.point);
}

function getFlowsFor(uid: string): PointFlow[] {
  const seed = getSeedForUser(uid);
  return getStored<PointFlow[]>(userKey('flows', uid), seed.flows);
}

/**
 * 夸夸卡赠分回退（2026-12-10）。
 * direction = 1：退还（赠与人 +分、接收人 -分）；direction = -1：重新扣回。
 * 两条积分流水都会记 source = PRAISE_REFUND，便于在积分明细里追溯。
 */
function applyPraiseGiftRollback(card: PraiseCard, direction: 1 | -1, reason: string): void {
  const gift = card.pointGift || 0;
  if (gift <= 0) return;
  const now = Date.now();

  const senderId = card.sender?.id;
  if (senderId) {
    const pt = getPointFor(senderId);
    const flows = getFlowsFor(senderId);
    pt.balance = Math.max(0, pt.balance + direction * gift);
    if (direction === 1) pt.totalSpent = Math.max(0, pt.totalSpent - gift);
    else pt.totalSpent += gift;
    flows.unshift({
      id: `flow_refund_s_${now}`,
      userId: senderId,
      type: direction === 1 ? 'EARN' : 'SPEND',
      amount: gift,
      reason:
        direction === 1
          ? `送给「${card.recipient?.name || '同事'}」的感谢卡被删除，赠分退回（${reason}）`
          : `恢复夸夸卡，重新扣除赠予「${card.recipient?.name || '同事'}」的积分`,
      source: 'PRAISE_REFUND',
      createdAt: new Date().toISOString()
    });
    setStored(userKey('point_v2', senderId), pt);
    setStored(userKey('flows', senderId), flows);
    schedulePointsPush();
  }

  const recipientId = card.recipient?.id;
  if (recipientId) {
    const pt = getPointFor(recipientId);
    const flows = getFlowsFor(recipientId);
    pt.balance = Math.max(0, pt.balance - direction * gift);
    if (direction === 1) pt.totalEarned = Math.max(0, pt.totalEarned - gift);
    else pt.totalEarned += gift;
    flows.unshift({
      id: `flow_refund_r_${now}`,
      userId: recipientId,
      type: direction === 1 ? 'SPEND' : 'EARN',
      amount: gift,
      reason:
        direction === 1
          ? `来自「${card.sender?.name || '同事'}」的感谢卡被删除，赠分回收（${reason}）`
          : `夸夸卡恢复展示，重新计入「${card.sender?.name || '同事'}」的赠礼积分`,
      source: 'PRAISE_REFUND',
      createdAt: new Date().toISOString()
    });
    setStored(userKey('point_v2', recipientId), pt);
    setStored(userKey('flows', recipientId), flows);
    schedulePointsPush();
  }
}

function getTasksFor(uid: string): Task[] {
  const seed = getSeedForUser(uid);
  const stored = getStored<Task[]>(userKey('tasks_v2', uid), seed.tasks);
  // 2026-12-17 迁移：老用户的旧内容型任务(tsk_01/02/03)换成额度账本 4 项
  if (Array.isArray(stored) && stored.some(t => ['tsk_01', 'tsk_02', 'tsk_03'].includes(t.id))) {
    const migrated = seed.tasks.map(t => ({ ...t }));
    setStored(userKey('tasks_v2', uid), migrated);
    return migrated;
  }
  return stored;
}

/** 通用任务推进：行为发生时按 trigger 匹配任务并推进（不再写死任务ID）
 * @param value 可选进度值（如收到感谢次数），不传则直接置满
 */
function advanceTasksByTrigger(tasks: Task[], trigger: string, value?: number): void {
  for (const task of tasks) {
    if (task.trigger !== trigger || task.status === 'DONE') continue;
    if (value !== undefined) {
      task.progress = Math.min(task.target, value);
      if (task.progress >= task.target) task.status = 'CLAIMABLE';
    } else {
      task.progress = task.target;
      task.status = 'CLAIMABLE';
    }
  }
}

function getGrowthRecordsFor(uid: string): GrowthRecord[] {
  const seed = getSeedForUser(uid);
  return getStored<GrowthRecord[]>(userKey('growth_records', uid), seed.growthRecords);
}

function getOrdersFor(uid: string): MallOrder[] {
  const seed = getSeedForUser(uid);
  return getStored<MallOrder[]>(userKey('orders', uid), seed.orders);
}

function getCouponsFor(uid: string): Coupon[] {
  const seed = getSeedForUser(uid);
  return getStored<Coupon[]>(userKey('coupons', uid), seed.coupons);
}

function getNoticesFor(uid: string): NoticeMessage[] {
  const seed = getSeedForUser(uid);
  return getStored<NoticeMessage[]>(userKey('notices', uid), seed.notices);
}

function pushNoticeFor(uid: string, notice: Omit<NoticeMessage, 'id' | 'isRead' | 'createdAt'>): NoticeMessage[] {
  const list = getNoticesFor(uid);
  list.unshift({
    ...notice,
    id: `ntc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    isRead: false,
    createdAt: new Date().toISOString()
  });
  setStored(userKey('notices', uid), list);
  return list;
}

function getSharedActivitiesTemplate(): Activity[] {
  const raw = getStored<Activity[]>(SHARED_KEYS.ACTIVITIES, INITIAL_ACTIVITIES);
  let dirty = false;
  const mapped = raw.map((act, idx) => {
    const cleanCover = sanitizeSceneUrl(act.cover, idx === 1 ? 2 : idx === 2 ? 3 : 0);
    if (cleanCover !== act.cover) dirty = true;
    return {
      ...act,
      cover: cleanCover,
      isEnrolled: false,
      enrollmentStatus: undefined
    };
  });
  if (dirty) {
    setStored(SHARED_KEYS.ACTIVITIES, mapped);
  }
  return mapped;
}

/**
 * 活动主体写回（2026-12-14）：本地缓存 + 服务端推送。
 * 所有改活动状态/报名人数的操作都走这里，保证 31 人看到同一份数据。
 * 公开站没有后端时 push 静默降级，行为与原来一致。
 */
function persistActivities(list: Activity[]): void {
  writeLocalActivities(list);
  scheduleActivitiesPush();
}

export const cultureApi = {
  setActiveUser(member?: { id: string } | null) {
    activeUserId = member?.id || 'usr_001';
  },

  getActiveUserId(): string {
    return activeUserId;
  },

  /**
   * V13 通用发分入口：给指定用户加积分 + 流水 + 成长(EXP=积分×2) + 升级检测。
   * 只写本地账户，推送由 pointsSync 统一负责（避免多处推送打架）。
   */
  grantPoints(uid: string, amount: number, reason: string): void {
    if (!amount || amount <= 0) return;
    const point = getPointFor(uid);
    const growth = getGrowthFor(uid);
    const flows = getFlowsFor(uid);
    const records = getGrowthRecordsFor(uid);
    const exp = amount * 2;
    const prevLevel = growth.level;

    point.balance += amount;
    point.totalEarned += amount;
    growth.currentExp += exp;
    recalculateLevel(growth);
    flows.unshift({
      id: `flow_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: uid, type: 'EARN', amount,
      reason: `${reason} +${amount} 心意积分`,
      source: 'DAILY_TASK', createdAt: new Date().toISOString()
    });
    records.unshift({
      id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${reason} +${amount} 积分`,
      desc: `获得 +${exp} EXP · +${amount} 心意积分`,
      date: new Date().toISOString(), type: 'TASK', expChange: exp
    });
    if (growth.level > prevLevel) {
      records.unshift({
        id: `rec_lvl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: `晋级至 ${growth.levelTitle}`,
        desc: `累计成长经验达到 ${growth.currentExp} EXP`,
        date: new Date().toISOString(), type: 'LEVEL_UP', expChange: 0
      });
    }
    setStored(userKey('point_v2', uid), point);
    setStored(userKey('growth', uid), growth);
    setStored(userKey('flows', uid), flows);
    setStored(userKey('growth_records', uid), records);
    schedulePointsPush();
  },

  /**
   * V13 进阶分：动态作者因「被点赞/被评论」得分。
   * 基于该帖的有效互动数按阶梯折算（赞每5个+2顶6，评论每2条+2顶4），
   * 去重防互刷；只不计分+审计，不扣作者分（用户拍板）。
   */
  awardQualityToAuthor(authorId: string, postId: string): void {
    const todayStr = localDateStr();
    const posts = getStored<Post[]>(SHARED_KEYS.POSTS, INITIAL_POSTS);
    const post = posts.find(p => p.id === postId);
    if (!post) return;
    // 被赞：该帖 likesCount 作为阶梯基数
    const likeDecision = decideAward(authorId, 'LIKE_RECEIVED', {
      dedupeKey: `liked|${postId}|${todayStr}`,
      step: post.likesCount
    });
    if (likeDecision.granted > 0) {
      this.grantPoints(authorId, likeDecision.granted, '动态获赞');
    }
  },

  /** 评论触发的进阶分（评论数作为阶梯基数） */
  awardQualityCommentToAuthor(authorId: string, postId: string): void {
    const todayStr = localDateStr();
    const posts = getStored<Post[]>(SHARED_KEYS.POSTS, INITIAL_POSTS);
    const post = posts.find(p => p.id === postId);
    if (!post) return;
    const decision = decideAward(authorId, 'COMMENT_RECEIVED', {
      dedupeKey: `commented|${postId}|${todayStr}`,
      step: post.commentsCount
    });
    if (decision.granted > 0) {
      this.grantPoints(authorId, decision.granted, '动态获评');
    }
  },

  // 1. 用户与权限
  async getUser(uid = activeUserId): Promise<User> {
    const member = findMember(uid);
    const profile = getProfileFor(uid);
    const notices = getNoticesFor(uid);
    const unread = notices.filter(n => !n.isRead).length;

    if (!member) {
      return {
        ...INITIAL_USER,
        avatar: sanitizeAvatarUrl(INITIAL_USER.avatar, INITIAL_USER.name),
        bio: profile.bio,
        skills: profile.skills,
        praiseCount: profile.praiseCount,
        praiseSentCount: profile.praiseSentCount,
        equippedBadge: profile.equippedBadge,
        preferences: profile.preferences,
        unreadNoticeCount: unread
      };
    }

    return {
      id: member.id,
      empNo: member.empNo,
      name: member.name,
      avatar: sanitizeAvatarUrl(member.avatar, member.name),
      jobTitle: member.jobTitle,
      department: member.department,
      deptId: member.deptId,
      deptPath: member.deptPath,
      role: member.primaryRole,
      roles: [...member.roles],
      securityLevel: member.securityLevel,
      employmentType: member.employmentType,
      workLocation: member.workLocation,
      email: member.email,
      joinedAt: member.joinedAt,
      bio: profile.bio,
      skills: profile.skills,
      praiseCount: profile.praiseCount,
      praiseSentCount: profile.praiseSentCount,
      equippedBadge: profile.equippedBadge,
      preferences: profile.preferences,
      unreadNoticeCount: unread
    };
  },

  async updateUserProfile(payload: { bio: string; skills: string[] }): Promise<User> {
    const profile = getProfileFor(activeUserId);
    profile.bio = payload.bio.trim() || profile.bio;
    profile.skills = [...payload.skills];
    setStored(userKey('profile', activeUserId), profile);
    return this.getUser(activeUserId);
  },

  async updateEquippedBadge(badgeName: string): Promise<string> {
    const profile = getProfileFor(activeUserId);
    profile.equippedBadge = badgeName;
    setStored(userKey('profile', activeUserId), profile);
    return badgeName;
  },

  async updateUserPreferences(preferences: NonNullable<User['preferences']>): Promise<NonNullable<User['preferences']>> {
    const profile = getProfileFor(activeUserId);
    profile.preferences = { ...preferences };
    setStored(userKey('profile', activeUserId), profile);
    return profile.preferences;
  },

  // 2. 成长账户、轨迹与每日签到
  async getGrowthAccount(uid = activeUserId): Promise<GrowthAccount> {
    return getGrowthFor(uid);
  },

  async getGrowthRecords(uid = activeUserId): Promise<GrowthRecord[]> {
    return getGrowthRecordsFor(uid);
  },

  async checkIn(uid = activeUserId): Promise<{
    growth: GrowthAccount;
    point: PointAccount;
    gainedExp: number;
    gainedPoints: number;
    records: GrowthRecord[];
  }> {
    const growth = getGrowthFor(uid);
    const point = getPointFor(uid);
    const flows = getFlowsFor(uid);
    const records = getGrowthRecordsFor(uid);

    if (growth.isCheckedInToday) {
      return { growth, point, gainedExp: 0, gainedPoints: 0, records };
    }

    const prevLevel = growth.level;
    // V13 规则：签到 10 分，EXP = 积分×2；额度与去重由 activityPoints 统一管
    const decision = decideAward(uid, 'CHECKIN');
    const gainedPoints = decision.granted;
    const gainedExp = decision.exp;

    growth.isCheckedInToday = true;
    // 防御：脏数据（如重置后空快照）导致连续天数为 undefined/NaN，兜底为 0 再 +1
    growth.continuousCheckInDays = (Number.isFinite(growth.continuousCheckInDays) ? growth.continuousCheckInDays : 0) + 1;
    growth.currentExp += gainedExp;
    recalculateLevel(growth);

    point.balance += gainedPoints;
    point.totalEarned += gainedPoints;

    flows.unshift({
      id: `flow_${Date.now()}`,
      userId: uid,
      type: 'EARN',
      amount: gainedPoints,
      reason: `每日签到成功（连续${growth.continuousCheckInDays}天）`,
      source: 'DAILY_TASK',
      createdAt: new Date().toISOString()
    });

    records.unshift({
      id: `rec_${Date.now()}`,
      title: `完成每日文化签到（连续第 ${growth.continuousCheckInDays} 天）`,
      desc: `获得 +${gainedExp} EXP 与 +${gainedPoints} 心意积分`,
      date: new Date().toISOString(),
      type: 'TASK',
      expChange: gainedExp
    });

    if (growth.level > prevLevel) {
      records.unshift({
        id: `rec_lvl_${Date.now()}`,
        title: `晋级至 ${growth.levelTitle}`,
        desc: `累计成长经验达到 ${growth.currentExp} EXP，解锁新一阶专属文化特权`,
        date: new Date().toISOString(),
        type: 'LEVEL_UP',
        expChange: 0
      });
    }

    setStored(userKey('growth', uid), growth);
    setStored(userKey('point_v2', uid), point);
    setStored(userKey('flows', uid), flows);
    setStored(userKey('growth_records', uid), records);

    return { growth, point, gainedExp, gainedPoints, records };
  },

  // 3. 积分账户与流水
  async getPointAccount(uid = activeUserId): Promise<PointAccount> {
    return getPointFor(uid);
  },

  async getPointFlows(uid = activeUserId): Promise<PointFlow[]> {
    return getFlowsFor(uid);
  },

  // 4. 社区动态 Feed
  async getPosts(topic?: string): Promise<Post[]> {
    const rawPosts = getStored<Post[]>(SHARED_KEYS.POSTS, INITIAL_POSTS);
    const legacyTopicTags = ['极致创新', '敏捷协同'];
    let dirty = false;
    const posts = rawPosts.map((p, postIdx) => {
      const nextAvatar = sanitizeAvatarUrl(p.author?.avatar, p.author?.name || '');
      const nextImages = (p.images || []).map((img, imgIdx) => {
        const clean = sanitizeSceneUrl(img, postIdx + imgIdx);
        if (clean !== img) dirty = true;
        return clean;
      });
      if (nextAvatar !== p.author?.avatar) dirty = true;

      let nextTopic = p.topic || '综合广场';
      let nextTags = Array.isArray(p.tags) ? [...p.tags] : [];
      if (legacyTopicTags.includes(nextTopic)) {
        if (!nextTags.includes(nextTopic)) {
          nextTags = [nextTopic, ...nextTags];
        }
        nextTopic = '综合广场';
        dirty = true;
      }

      // 旧快照里写死的中文相对时间 → 迁移成真实 ISO（一次性，之后自然流逝）
      const nextCreatedAt = normalizeCreatedAt(p.createdAt) || p.createdAt;
      if (nextCreatedAt !== p.createdAt) dirty = true;
      return {
        ...p,
        createdAt: nextCreatedAt,
        topic: nextTopic,
        tags: nextTags,
        author: {
          ...p.author,
          avatar: nextAvatar
        },
        images: nextImages
      };
    });
    if (dirty) {
      setStored(SHARED_KEYS.POSTS, posts);
    }
    if (!topic || topic === '全部') {
      return posts;
    }
    return posts.filter(p => p.topic === topic || p.tags.includes(topic));
  },

  /** 命中敏感词的内容提交先审后发队列（不进社区、不计分） */
  submitForReview(payload: { content: string; topic: string; images?: string[]; author?: any }, uid: string, words: string, action: string) {
    try {
      const KEY = 'yisheng_ops_mod_queue_v1';
      const queue = getStored<any[]>(KEY, []);
      const member = null;
      queue.unshift({
        id: `mod_review_${Date.now()}`,
        queueType: 'PRE_REVIEW', targetType: 'POST',
        title: payload.content.slice(0, 40) || '待审动态',
        content: payload.content,
        images: payload.images || [], topic: payload.topic || '综合广场',
        authorId: uid, authorName: payload.author?.name || uid,
        authorDept: payload.author?.department || '',
        authorCreditScore: 100, authorViolationCount: 0,
        matchedKeywords: words.split('、').filter(Boolean),
        aiRiskScore: action === 'MASK' ? 65 : 50,
        aiRiskReason: `发布时命中敏感词【${words}】，进入先审后发队列`,
        reportCount: 0, reportReasons: [], slaRemainingMins: 60,
        createdAt: new Date().toISOString(), status: 'PENDING'
      });
      setStored(KEY, queue);
    } catch { /* 提交失败不阻断用户提示 */ }
  },

  async createPost(payload: {
    content: string;
    topic: string;
    tags: string[];
    images?: string[];
    author?: Post['author'];
  }): Promise<{
    post: Post;
    growth: GrowthAccount;
    point: PointAccount;
    tasks: Task[];
    flows: PointFlow[];
    records: GrowthRecord[];
    award: { exp: number; points: number; capped: boolean };
    pendingReview?: boolean;
    reviewReason?: string;
  }> {
    const uid = payload.author?.id || activeUserId;
    const currentUser = await this.getUser(uid);
    const growth = getGrowthFor(uid);
    const point = getPointFor(uid);
    const tasks = getTasksFor(uid);
    const flows = getFlowsFor(uid);
    const records = getGrowthRecordsFor(uid);
    const posts = getStored<Post[]>(SHARED_KEYS.POSTS, INITIAL_POSTS);

    // 内容安全：发布前敏感词过滤（服务端权威词库；BLOCK拒绝/MASK打码/MANUAL标记）
    let finalContent = payload.content;
    try {
      const res = await fetch('/api/content/filter', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeToken()}` },
        body: JSON.stringify({ text: payload.content })
      });
      if (res.ok) {
        const result = await res.json();
        if (!result.pass) throw new Error(`内容包含违禁词「${(result.hits || []).map((h: any) => h.word).join('、')}」，请修改后发布`);
        // 先审后发：命中 MASK/MANUAL → 不直接发布，提交后台待审队列
        if (result.action === 'MASK' || result.action === 'MANUAL') {
          const words = (result.hits || []).map((h: any) => h.word).join('、');
          this.submitForReview(payload, uid, words, result.action);
          const none = { exp: 0, points: 0, capped: false };
          return { post: null as any, growth: getGrowthFor(uid),
            point: getPointFor(uid), tasks: getTasksFor(uid), flows: getFlowsFor(uid),
            records: getGrowthRecordsFor(uid), award: none, pendingReview: true,
            reviewReason: `内容触及社区规则（命中：${words}），已提交后台审核，通过后才会公开展示` };
        }
        finalContent = result.text;
      }
    } catch (e: any) {
      if (e?.message?.includes('违禁词')) throw e;
      // 网络失败不阻止发布（服务端 community 写入口还有兜底过滤）
    }

    const resolvedAuthor: Post['author'] = payload.author
      ? {
          ...payload.author,
          avatar: sanitizeAvatarUrl(payload.author.avatar, payload.author.name)
        }
      : {
          id: currentUser.id,
          name: currentUser.name,
          avatar: sanitizeAvatarUrl(currentUser.avatar, currentUser.name),
          department: currentUser.department,
          jobTitle: currentUser.jobTitle,
          level: growth.level
        };

    const newPost: Post = {
      id: `post_${Date.now()}`,
      author: resolvedAuthor,
      content: finalContent,
      images: payload.images || [],
      topic: payload.topic || '综合广场',
      tags: payload.tags,
      likesCount: 0,
      commentsCount: 0,
      collectCount: 0,
      isLiked: false,
      isCollected: false,
      createdAt: new Date().toISOString()
    };

    posts.unshift(newPost);
    setStored(SHARED_KEYS.POSTS, posts);

    const prevLevel = growth.level;
    // V13：发动态 10 分/次，每日上限 20（2 条）；EXP = 积分×2
    const postDecision = decideAward(uid, 'POST');
    const gainedPoints = postDecision.granted;
    const gainedExp = postDecision.exp;
    growth.currentExp += gainedExp;
    recalculateLevel(growth);
    point.balance += gainedPoints;
    point.totalEarned += gainedPoints;

    advanceTasksByTrigger(tasks, 'POST');

    flows.unshift({
      id: `flow_${Date.now()}`,
      userId: uid,
      type: 'EARN',
      amount: gainedPoints,
      reason: `在「${newPost.topic}」频道发布社区动态`,
      source: 'DAILY_TASK',
      createdAt: new Date().toISOString()
    });

    records.unshift({
      id: `rec_${Date.now()}`,
      title: `在「${newPost.topic}」频道分享心得`,
      desc: `发布动态激励 +${gainedExp} EXP · +${gainedPoints} 积分`,
      date: new Date().toISOString(),
      type: 'TASK',
      expChange: gainedExp
    });

    if (growth.level > prevLevel) {
      records.unshift({
        id: `rec_lvl_${Date.now()}`,
        title: `晋级至 ${growth.levelTitle}`,
        desc: `累计成长经验达到 ${growth.currentExp} EXP`,
        date: new Date().toISOString(),
        type: 'LEVEL_UP',
        expChange: 0
      });
    }

    setStored(userKey('growth', uid), growth);
    setStored(userKey('point_v2', uid), point);
    setStored(userKey('tasks_v2', uid), tasks);
    setStored(userKey('flows', uid), flows);
    setStored(userKey('growth_records', uid), records);
    schedulePointsPush();

    return { post: newPost, growth, point, tasks, flows, records, award: { exp: gainedExp, points: gainedPoints, capped: postDecision.capped } };
  },

  async toggleLikePost(postId: string): Promise<{ isLiked: boolean; likesCount: number; gainedPoints?: number }> {
    const uid = activeUserId;
    const posts = getStored<Post[]>(SHARED_KEYS.POSTS, INITIAL_POSTS);
    const post = posts.find(p => p.id === postId);
    if (!post) throw new Error('Post not found');

    const wasLiked = post.isLiked;
    post.isLiked = !post.isLiked;
    post.likesCount = Math.max(0, post.likesCount + (post.isLiked ? 1 : -1));
    setStored(SHARED_KEYS.POSTS, posts);

    // V13：点赞者得 2 分/次，每日上限 10（5 次）；取消点赞不扣分、不计分。
    // 去重键含日期，保证同一帖当天点赞只计一次（撤销再点不重复）。
    let gainedPoints = 0;
    if (post.isLiked && !wasLiked) {
      const decision = decideAward(uid, 'LIKE', {
        dedupeKey: `like|${postId}|${localDateStr()}`
      });
      if (decision.granted > 0) {
        gainedPoints = decision.granted;
        this.grantPoints(uid, decision.granted, '点赞互动');
      }
    }

    // V13 进阶：动态作者获得「被赞」积分（每 5 个有效赞 +2，日顶 6）
    if (post.isLiked && !wasLiked && post.author?.id && post.author.id !== uid) {
      this.awardQualityToAuthor(post.author.id, postId);
    }

    return { isLiked: post.isLiked, likesCount: post.likesCount, gainedPoints };
  },

  async toggleCollectPost(postId: string): Promise<{ isCollected: boolean }> {
    const posts = getStored<Post[]>(SHARED_KEYS.POSTS, INITIAL_POSTS);
    const post = posts.find(p => p.id === postId);
    if (!post) throw new Error('Post not found');

    post.isCollected = !post.isCollected;
    post.collectCount = Math.max(0, post.collectCount + (post.isCollected ? 1 : -1));
    setStored(SHARED_KEYS.POSTS, posts);

    return { isCollected: post.isCollected };
  },

  async toggleTopPost(postId: string): Promise<{ isTop: boolean }> {
    const posts = getStored<Post[]>(SHARED_KEYS.POSTS, INITIAL_POSTS);
    const post = posts.find(p => p.id === postId);
    if (!post) throw new Error('Post not found');

    post.isTop = !post.isTop;
    setStored(SHARED_KEYS.POSTS, posts);
    return { isTop: post.isTop };
  },

  async deletePost(postId: string): Promise<void> {
    const posts = getStored<Post[]>(SHARED_KEYS.POSTS, INITIAL_POSTS);
    const nextPosts = posts.filter(p => p.id !== postId);
    setStored(SHARED_KEYS.POSTS, nextPosts);

    const commentsMap = getStored<Record<string, Comment[]>>(SHARED_KEYS.COMMENTS, {});
    if (commentsMap[postId]) {
      delete commentsMap[postId];
      setStored(SHARED_KEYS.COMMENTS, commentsMap);
    }
  },

  async getComments(postId: string): Promise<Comment[]> {
    const commentsMap = getStored<Record<string, Comment[]>>(SHARED_KEYS.COMMENTS, {});
    if (commentsMap[postId]) {
      return commentsMap[postId].map(c => ({
        ...c,
        author: {
          ...c.author,
          avatar: sanitizeAvatarUrl(c.author?.avatar, c.author?.name || '')
        }
      }));
    }
    const posts = getStored<Post[]>(SHARED_KEYS.POSTS, INITIAL_POSTS);
    const targetPost = posts.find(p => p.id === postId);
    if (!targetPost || targetPost.commentsCount === 0) {
      return [];
    }
    const seeded: Comment[] = [
      {
        id: `cmt_seed_${postId}`,
        postId,
        author: {
          id: 'usr_003',
          name: '苏曼宁',
          avatar: getAvatarForName('苏曼宁'),
          department: 'HR与文化部'
        },
        content: '为团队的坚守点赞！践行极致创新，这就是榜样的力量！',
        createdAt: '2026-12-16T20:00:00+08:00',
        likesCount: 5
      }
    ];
    return seeded;
  },

  async addComment(payload: {
    postId: string;
    content: string;
    author?: Comment['author'];
  }): Promise<{ comment: Comment; comments: Comment[]; commentsCount: number; gainedPoints?: number }> {
    const currentUser = await this.getUser(activeUserId);
    const commentsMap = getStored<Record<string, Comment[]>>(SHARED_KEYS.COMMENTS, {});
    const existing = commentsMap[payload.postId] || (await this.getComments(payload.postId));

    const newComment: Comment = {
      id: `cmt_${Date.now()}`,
      postId: payload.postId,
      author: payload.author
        ? {
            ...payload.author,
            avatar: sanitizeAvatarUrl(payload.author.avatar, payload.author.name)
          }
        : {
            id: currentUser.id,
            name: currentUser.name,
            avatar: sanitizeAvatarUrl(currentUser.avatar, currentUser.name),
            department: currentUser.department
          },
      content: payload.content.trim(),
      createdAt: new Date().toISOString(),
      likesCount: 0
    };

    const nextList = [newComment, ...existing];
    commentsMap[payload.postId] = nextList;
    setStored(SHARED_KEYS.COMMENTS, commentsMap);

    const posts = getStored<Post[]>(SHARED_KEYS.POSTS, INITIAL_POSTS);
    const targetPost = posts.find(p => p.id === payload.postId);
    let nextCount = nextList.length;
    if (targetPost) {
      targetPost.commentsCount += 1;
      nextCount = targetPost.commentsCount;
      setStored(SHARED_KEYS.POSTS, posts);
    }

    // V13：评论者得 5 分/次，每日上限 10（2 条）；同一帖当天只计一次
    const commenterId = newComment.author?.id || activeUserId;
    const cDecision = decideAward(commenterId, 'COMMENT', {
      dedupeKey: `comment|${payload.postId}|${localDateStr()}`
    });
    const commentGained = cDecision.granted || 0;
    if (commentGained > 0) {
      this.grantPoints(commenterId, commentGained, '评论互动');
    }
    // 进阶：动态作者获得「被评」分（排除自评）
    if (targetPost?.author?.id && targetPost.author.id !== commenterId) {
      this.awardQualityCommentToAuthor(targetPost.author.id, payload.postId);
    }

    return { comment: newComment, comments: nextList, commentsCount: nextCount, gainedPoints: commentGained };
  },

  /**
   * 删除评论（2026-12-14）：仅评论作者本人可删。
   * 评论存在共享的 COMMENTS key（社区同步层），删除后同步到服务端，跨用户生效。
   * 同时把对应帖子的 commentsCount 减 1。
   */
  async deleteComment(
    postId: string,
    commentId: string,
    uid = activeUserId
  ): Promise<{ comments: Comment[]; commentsCount: number }> {
    const commentsMap = getStored<Record<string, Comment[]>>(SHARED_KEYS.COMMENTS, {});
    const list = commentsMap[postId] || [];
    const target = list.find(c => c.id === commentId);
    if (!target) throw new Error('评论不存在或已被删除');
    if (target.author?.id !== uid) throw new Error('只能删除自己发表的评论');

    const nextList = list.filter(c => c.id !== commentId);
    commentsMap[postId] = nextList;
    setStored(SHARED_KEYS.COMMENTS, commentsMap);

    const posts = getStored<Post[]>(SHARED_KEYS.POSTS, INITIAL_POSTS);
    const targetPost = posts.find(p => p.id === postId);
    let nextCount = nextList.length;
    if (targetPost) {
      targetPost.commentsCount = Math.max(0, targetPost.commentsCount - 1);
      nextCount = targetPost.commentsCount;
      setStored(SHARED_KEYS.POSTS, posts);
    }
    return { comments: nextList, commentsCount: nextCount };
  },

  // 5. 夸夸墙与文化感谢卡
  async getPraiseCards(): Promise<PraiseCard[]> {
    const raw = getStored<PraiseCard[]>(SHARED_KEYS.PRAISES, INITIAL_PRAISE_CARDS);
    let dirty = false;
    const cards = raw.map(c => {
      const senderAvatar = sanitizeAvatarUrl(c.sender?.avatar, c.sender?.name || '');
      const recipientAvatar = sanitizeAvatarUrl(c.recipient?.avatar, c.recipient?.name || '');
      if (senderAvatar !== c.sender?.avatar || recipientAvatar !== c.recipient?.avatar) {
        dirty = true;
      }
      // 旧快照中文时间迁移（同上）
      const nextCreatedAt = normalizeCreatedAt(c.createdAt) || c.createdAt;
      if (nextCreatedAt !== c.createdAt) dirty = true;
      return {
        ...c,
        createdAt: nextCreatedAt,
        sender: { ...c.sender, avatar: senderAvatar },
        recipient: { ...c.recipient, avatar: recipientAvatar }
      };
    });
    if (dirty) {
      setStored(SHARED_KEYS.PRAISES, cards);
    }
    return cards;
  },

  async markPraiseCardOpened(cardId: string): Promise<PraiseCard[]> {
    const praises = await this.getPraiseCards();
    const card = praises.find(c => c.id === cardId);
    if (card && !card.isOpened) {
      card.isOpened = true;
      setStored(SHARED_KEYS.PRAISES, praises);
    }
    return praises;
  },

  async sendPraiseCard(payload: {
    recipientName: string;
    recipientDept: string;
    valueTag: PraiseCard['valueTag'];
    message: string;
    pointGift: number;
    cardTheme: PraiseCard['cardTheme'];
    sender?: PraiseCard['sender'];
  }): Promise<{ card: PraiseCard; point: PointAccount; tasks: Task[]; praiseSentCount: number }> {
    const senderId = payload.sender?.id || activeUserId;
    const senderUser = await this.getUser(senderId);
    const senderProfile = getProfileFor(senderId);
    const praises = await this.getPraiseCards();
    const senderPoint = getPointFor(senderId);
    const senderFlows = getFlowsFor(senderId);
    const senderTasks = getTasksFor(senderId);

    // 2026-12-11：收件人按运行时目录匹配（内网=真实钉钉目录），
    // 这样卡上的 recipient.id 才是真实工号 id，致谢榜才统计得准
    const matchedRecipient = getDirectoryMembers().find(
      m => m.name === payload.recipientName.trim() || m.id === payload.recipientName.trim()
    );
    if (matchedRecipient && matchedRecipient.id === senderId) {
      throw new Error('不能给自己发送感谢卡哦，快去赞美身边的同行伙伴吧！');
    }

    if (senderPoint.balance < payload.pointGift) {
      throw new Error(`积分余额不足（当前可用 ${senderPoint.balance} 分）`);
    }

    senderPoint.balance -= payload.pointGift;
    senderPoint.totalSpent += payload.pointGift;
    senderProfile.praiseSentCount += 1;

    const resolvedSender: PraiseCard['sender'] = payload.sender
      ? {
          ...payload.sender,
          avatar: sanitizeAvatarUrl(payload.sender.avatar, payload.sender.name)
        }
      : {
          id: senderUser.id,
          name: senderUser.name,
          avatar: sanitizeAvatarUrl(senderUser.avatar, senderUser.name),
          department: senderUser.department
        };

    const newCard: PraiseCard = {
      id: `prz_${Date.now()}`,
      sender: resolvedSender,
      recipient: {
        id: matchedRecipient?.id || `rec_${Date.now()}`,
        name: matchedRecipient?.name || payload.recipientName.trim(),
        avatar: matchedRecipient?.avatar || getAvatarForName(payload.recipientName.trim()),
        department: matchedRecipient?.department || payload.recipientDept
      },
      valueTag: payload.valueTag,
      message: payload.message,
      pointGift: payload.pointGift,
      cardTheme: payload.cardTheme,
      likesCount: 0,
      isLiked: false,
      isOpened: false,
      // 后台开启「夸夸卡先审后发」时，新卡进入待审队列，前台不展示
      status: getStored<boolean>('yisheng_praise_review_v1', false) ? 'PENDING' : 'NORMAL',
      // 2026-12-11：写入精确时间戳，「本周文化榜样」按它做时间窗口统计
      createdAtIso: new Date().toISOString(),
      createdAt: new Date().toISOString()
    };

    praises.unshift(newCard);

    senderFlows.unshift({
      id: `flow_${Date.now()}`,
      userId: senderId,
      type: 'SPEND',
      amount: payload.pointGift,
      reason: `向同事「${newCard.recipient.name}」发送【${payload.valueTag}】文化感谢卡`,
      source: 'MALL_EXCHANGE',
      createdAt: new Date().toISOString()
    });

    advanceTasksByTrigger(senderTasks, 'PRAISE');

    setStored(SHARED_KEYS.PRAISES, praises);
    setStored(userKey('profile', senderId), senderProfile);
    setStored(userKey('point', senderId), senderPoint);
    setStored(userKey('flows', senderId), senderFlows);
    setStored(userKey('tasks', senderId), senderTasks);

    // 若接收人在组织目录中，跨账号同步为其入账积分、获赞数与站内通知
    if (matchedRecipient) {
      const recId = matchedRecipient.id;
      const recProfile = getProfileFor(recId);
      const recPoint = getPointFor(recId);
      const recFlows = getFlowsFor(recId);
      const recTasks = getTasksFor(recId);

      recProfile.praiseCount += 1;
      recPoint.balance += payload.pointGift;
      recPoint.totalEarned += payload.pointGift;
      recFlows.unshift({
        id: `flow_rec_${Date.now()}`,
        userId: recId,
        type: 'EARN',
        amount: payload.pointGift,
        reason: `收到来自「${resolvedSender.name}」的【${payload.valueTag}】感谢卡赠礼`,
        source: 'PRAISE_RECEIVED',
        createdAt: new Date().toISOString()
      });

      advanceTasksByTrigger(recTasks, 'RECEIVE_PRAISE', recProfile.praiseCount);

      setStored(userKey('profile', recId), recProfile);
      setStored(userKey('point', recId), recPoint);
      setStored(userKey('flows', recId), recFlows);
      setStored(userKey('tasks', recId), recTasks);

      pushNoticeFor(recId, {
        type: 'INTERACT',
        title: '收到新的文化感谢卡',
        content: `同事「${resolvedSender.name}」向你发送了一张【${payload.valueTag}】感谢卡，并附赠 ${payload.pointGift} 积分！`,
        targetUrl: '/community?tab=praise'
      });
    }

    return {
      card: newCard,
      point: senderPoint,
      tasks: senderTasks,
      praiseSentCount: senderProfile.praiseSentCount
    };
  },

  /**
   * 夸夸卡审核（2026-12-10）：隐藏/恢复/删除。
   * 2026-12-10 修正：删除卡时必须回退赠分——赠与人拿回、接收人扣减，
   * 否则一张被删的卡会让积分凭空消失/留存，账目对不上。
   */
  async moderatePraiseCard(
    cardId: string,
    status: 'NORMAL' | 'HIDDEN' | 'DELETED',
    note = ''
  ): Promise<PraiseCard[]> {
    const praises = await this.getPraiseCards();
    const card = praises.find(c => c.id === cardId);
    if (!card) throw new Error('夸夸卡不存在或已被删除');
    const prevStatus = card.status || 'NORMAL';
    const gift = card.pointGift || 0;

    // 删除 → 退分（只退一次）；从删除恢复 → 重新扣回，保证账目始终一致
    if (status === 'DELETED' && !card.pointRefunded && gift > 0) {
      applyPraiseGiftRollback(card, 1, note || '夸夸卡删除');
      card.pointRefunded = true;
    } else if (prevStatus === 'DELETED' && status !== 'DELETED' && card.pointRefunded) {
      applyPraiseGiftRollback(card, -1, '夸夸卡恢复展示');
      card.pointRefunded = false;
    }

    card.status = status;
    card.moderatedAt = new Date().toISOString();
    card.moderateNote = note;
    setStored(SHARED_KEYS.PRAISES, praises);
    return praises;
  },

  async likePraiseCard(cardId: string): Promise<{ isLiked: boolean; likesCount: number }> {
    const praises = await this.getPraiseCards();
    const card = praises.find(c => c.id === cardId);
    if (!card) throw new Error('Card not found');

    card.isLiked = !card.isLiked;
    card.likesCount = Math.max(0, card.likesCount + (card.isLiked ? 1 : -1));
    setStored(SHARED_KEYS.PRAISES, praises);
    return { isLiked: card.isLiked, likesCount: card.likesCount };
  },

  // 6. 每日任务
  async getTasks(uid = activeUserId): Promise<Task[]> {
    return getTasksFor(uid);
  },

  async claimTask(
    taskId: string,
    uid = activeUserId
  ): Promise<{ growth: GrowthAccount; point: PointAccount; records: GrowthRecord[]; alreadyClaimed?: boolean }> {
    const tasks = getTasksFor(uid);
    const task = tasks.find(t => t.id === taskId);
    if (!task) throw new Error('Task not found');

    const growth = getGrowthFor(uid);
    const point = getPointFor(uid);
    const flows = getFlowsFor(uid);
    const records = getGrowthRecordsFor(uid);

    if (task.status === 'DONE') {
      return { growth, point, records, alreadyClaimed: true };
    }

    const prevLevel = growth.level;
    task.status = 'DONE';
    task.progress = task.target;
    setStored(userKey('tasks_v2', uid), tasks);

    // V13：每日基础分已由行为自动发放（activityPoints），DAILY 任务仅作展示，
    // 领取时不再重复发分；WEEKLY / ACHIEVEMENT 保留手动领取奖励。
    const isDaily = task.type === 'DAILY';
    const rewardPoint = isDaily ? 0 : task.pointReward;
    const rewardExp = isDaily ? 0 : task.expReward;
    growth.currentExp += rewardExp;
    recalculateLevel(growth);
    point.balance += rewardPoint;
    point.totalEarned += rewardPoint;

    if (rewardPoint > 0) {
      flows.unshift({
        id: `flow_${Date.now()}`,
        userId: uid,
        type: 'EARN',
        amount: rewardPoint,
        reason: `达成任务奖励：${task.title}`,
        source: 'DAILY_TASK',
        createdAt: new Date().toISOString()
      });
      records.unshift({
        id: `rec_${Date.now()}`,
        title: `达成任务：${task.title}`,
        desc: `领取奖励 +${rewardExp} EXP · +${rewardPoint} 积分`,
        date: new Date().toISOString(),
        type: 'TASK',
        expChange: rewardExp
      });
    }

    if (growth.level > prevLevel) {
      records.unshift({
        id: `rec_lvl_${Date.now()}`,
        title: `晋级至 ${growth.levelTitle}`,
        desc: `累计成长经验达到 ${growth.currentExp} EXP，解锁高阶权益`,
        date: new Date().toISOString(),
        type: 'LEVEL_UP',
        expChange: 0
      });
    }

    setStored(userKey('growth', uid), growth);
    setStored(userKey('point_v2', uid), point);
    setStored(userKey('flows', uid), flows);
    setStored(userKey('growth_records', uid), records);
    schedulePointsPush();

    return { growth, point, records };
  },

  async markTaskClaimable(taskId: string, uid = activeUserId): Promise<Task[]> {
    const tasks = getTasksFor(uid);
    const task = tasks.find(t => t.id === taskId);
    if (task && task.status !== 'DONE') {
      task.progress = task.target;
      task.status = 'CLAIMABLE';
      setStored(userKey('tasks_v2', uid), tasks);
    }
    return tasks;
  },

  // 7. 运营 Banner
  async getBanners(): Promise<Banner[]> {
    return INITIAL_BANNERS;
  },

  // 8. 活动与报名（活动主体全局共享，个人报名/候补/签到状态按 userId 隔离持久化）
  async getActivities(uid = activeUserId): Promise<Activity[]> {
    const baseList = getSharedActivitiesTemplate();
    const seed = getSeedForUser(uid);
    const userStateMap = getStored<Record<string, UserActivityState>>(
      userKey('user_activities', uid),
      seed.userActivities
    );

    return baseList.map(act => {
      const state = userStateMap[act.id];
      return {
        ...act,
        isEnrolled: state?.isEnrolled ?? false,
        enrollmentStatus: state?.enrollmentStatus
      };
    });
  },

  async enrollActivity(
    activityId: string,
    customAnswers?: Record<string, string>,
    uid = activeUserId
  ): Promise<{
    activity: Activity;
    activities: Activity[];
    tasks: Task[];
    waitlisted: boolean;
  }> {
    const baseList = getSharedActivitiesTemplate();
    const act = baseList.find(a => a.id === activityId);
    if (!act) throw new Error('活动不存在');
    // 状态守卫（2026-12-14）：与前端 utils/activityStatus.ts 的 canEnrollActivity 同一口径，
    // 只有「报名中」接受新报名。后台把活动切到进行中/候补中/已结束后，前端入口已关闭，
    // 这里再挡一道，防止绕过 UI 直接调接口造成状态不一致。
    if (act.status !== 'REGISTRATION') {
      const label = act.status === 'ENDED' ? '已结束'
        : act.status === 'ONGOING' ? '进行中'
        : '候补中';
      throw new Error(`该活动${label}，无法报名`);
    }

    const seed = getSeedForUser(uid);
    const userStateMap = getStored<Record<string, UserActivityState>>(
      userKey('user_activities', uid),
      seed.userActivities
    );

    const existingState = userStateMap[activityId];
    if (existingState?.isEnrolled) {
      const list = await this.getActivities(uid);
      const current = list.find(a => a.id === activityId)!;
      return {
        activity: current,
        activities: list,
        tasks: getTasksFor(uid),
        waitlisted: current.enrollmentStatus === 'WAITLIST'
      };
    }

    const isFull = act.enrolledCount >= act.maxCount;
    const enrollmentStatus: Activity['enrollmentStatus'] = isFull ? 'WAITLIST' : 'CONFIRMED';

    if (!isFull) {
      act.enrolledCount += 1;
      persistActivities(baseList);
    }

    userStateMap[activityId] = {
      isEnrolled: true,
      enrollmentStatus,
      customAnswers: customAnswers ? { ...customAnswers } : undefined
    };
    setStored(userKey('user_activities', uid), userStateMap);

    const tasks = getTasksFor(uid);
    if (!isFull) {
      advanceTasksByTrigger(tasks, 'ACTIVITY');
      setStored(userKey('tasks_v2', uid), tasks);
    }

    pushNoticeFor(uid, {
      type: 'ACTIVITY',
      title: isFull ? '已加入活动候补队列' : '活动报名确认通知',
      content: isFull
        ? `你申请候补的「${act.title}」已登记，有名额空出时将第一时间通知。`
        : `你报名的「${act.title}」席位已锁定，现场签到可获 +${act.expReward} EXP 与 +${act.pointReward} 积分。`,
      targetUrl: '/activities'
    });

    const activities = await this.getActivities(uid);
    return {
      activity: activities.find(a => a.id === activityId)!,
      activities,
      tasks,
      waitlisted: isFull
    };
  },

  async cancelEnrollActivity(
    activityId: string,
    uid = activeUserId
  ): Promise<{ activity: Activity; activities: Activity[] }> {
    const baseList = getSharedActivitiesTemplate();
    const act = baseList.find(a => a.id === activityId);
    if (!act) throw new Error('活动不存在');

    const seed = getSeedForUser(uid);
    const userStateMap = getStored<Record<string, UserActivityState>>(
      userKey('user_activities', uid),
      seed.userActivities
    );
    const prevState = userStateMap[activityId];
    if (prevState?.isEnrolled) {
      if (prevState.enrollmentStatus === 'CONFIRMED') {
        act.enrolledCount = Math.max(0, act.enrolledCount - 1);
        persistActivities(baseList);
      }
      delete userStateMap[activityId];
      setStored(userKey('user_activities', uid), userStateMap);
    }

    const activities = await this.getActivities(uid);
    return {
      activity: activities.find(a => a.id === activityId)!,
      activities
    };
  },

  async checkInActivity(
    activityId: string,
    uid = activeUserId
  ): Promise<{
    activity: Activity;
    activities: Activity[];
    growth: GrowthAccount;
    point: PointAccount;
    flows: PointFlow[];
    tasks: Task[];
    records: GrowthRecord[];
  }> {
    const baseList = getSharedActivitiesTemplate();
    const act = baseList.find(a => a.id === activityId);
    if (!act) throw new Error('活动不存在');
    // 状态守卫（2026-12-14）：已结束 / 候补中的活动不再接受现场签到领奖。
    // 与前端 utils/activityStatus.ts 的 canCheckInActivity 同一口径。
    if (act.status === 'ENDED') throw new Error('该活动已结束，签到通道已关闭');
    if (act.status === 'WAITLIST') throw new Error('该活动处于候补状态，签到通道未开启');

    const seed = getSeedForUser(uid);
    const userStateMap = getStored<Record<string, UserActivityState>>(
      userKey('user_activities', uid),
      seed.userActivities
    );
    const state = userStateMap[activityId];
    if (!state?.isEnrolled) {
      throw new Error('请先报名该活动后再进行现场签到');
    }
    if (state.enrollmentStatus === 'CHECKED_IN') {
      throw new Error('你已完成本次活动签到，奖励已入账，请勿重复签到');
    }
    if (state.enrollmentStatus === 'WAITLIST') {
      throw new Error('候补席位暂不支持直接签到，请等待名额确认通知');
    }

    state.enrollmentStatus = 'CHECKED_IN';
    userStateMap[activityId] = state;
    setStored(userKey('user_activities', uid), userStateMap);

    const growth = getGrowthFor(uid);
    const point = getPointFor(uid);
    const flows = getFlowsFor(uid);
    const tasks = getTasksFor(uid);
    const records = getGrowthRecordsFor(uid);

    const prevLevel = growth.level;
    growth.currentExp += act.expReward;
    recalculateLevel(growth);

    point.balance += act.pointReward;
    point.totalEarned += act.pointReward;

    flows.unshift({
      id: `flow_act_${Date.now()}`,
      userId: uid,
      type: 'EARN',
      amount: act.pointReward,
      reason: `参加文化活动并完成现场签到：${act.title}`,
      source: 'ACTIVITY_ATTEND',
      createdAt: new Date().toISOString()
    });

    records.unshift({
      id: `rec_act_${Date.now()}`,
      title: `完赛活动签到：${act.title}`,
      desc: `获得活动奖励 +${act.expReward} EXP · +${act.pointReward} 积分`,
      date: new Date().toISOString(),
      type: 'TASK',
      expChange: act.expReward
    });

    if (growth.level > prevLevel) {
      records.unshift({
        id: `rec_lvl_${Date.now()}`,
        title: `晋级至 ${growth.levelTitle}`,
        desc: `累计成长经验突破 ${growth.currentExp} EXP`,
        date: new Date().toISOString(),
        type: 'LEVEL_UP',
        expChange: 0
      });
    }

    advanceTasksByTrigger(tasks, 'ACTIVITY');

    setStored(userKey('growth', uid), growth);
    setStored(userKey('point_v2', uid), point);
    setStored(userKey('flows', uid), flows);
    setStored(userKey('tasks_v2', uid), tasks);
    setStored(userKey('growth_records', uid), records);
    schedulePointsPush();

    pushNoticeFor(uid, {
      type: 'ACTIVITY',
      title: '活动签到奖励已入账',
      content: `你已完成「${act.title}」签到，+${act.expReward} EXP 与 +${act.pointReward} 积分已存入账户。`,
      targetUrl: '/growth'
    });

    const activities = await this.getActivities(uid);
    return {
      activity: activities.find(a => a.id === activityId)!,
      activities,
      growth,
      point,
      flows,
      tasks,
      records
    };
  },

  async toggleEnrollActivity(activityId: string, uid = activeUserId): Promise<{ isEnrolled: boolean; enrolledCount: number }> {
    const list = await this.getActivities(uid);
    const current = list.find(a => a.id === activityId);
    if (!current) throw new Error('Activity not found');
    if (current.isEnrolled) {
      const res = await this.cancelEnrollActivity(activityId, uid);
      return { isEnrolled: false, enrolledCount: res.activity.enrolledCount };
    }
    const res = await this.enrollActivity(activityId, undefined, uid);
    return { isEnrolled: true, enrolledCount: res.activity.enrolledCount };
  },

  /** 活动封面上传（管理员）：服务端校验 MIME/大小/魔数后落盘 */
  async uploadActivityImage(dataUrl: string): Promise<string> {
    const res = await fetch('/api/admin/activities/image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${useUserStore().accessToken || ''}` },
      body: JSON.stringify({ dataUrl })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || '活动图片上传失败');
    return data.url;
  },

  async createActivity(payload: {
    title: string;
    category: Activity['category'];
    startTime: string;
    location: string;
    maxCount: number;
    expReward: number;
    pointReward: number;
    description: string;
    cover?: string;
  }): Promise<Activity[]> {
    const baseList = getSharedActivitiesTemplate();
    const coverByCategory =
      payload.category === 'VOLUNTEER'
        ? sceneVolunteerReadingImg
        : payload.category === 'SPORTS'
          ? sceneNightRunImg
          : sceneHackathonImg;
    baseList.unshift({
      id: `act_${Date.now()}`,
      title: payload.title,
      cover: payload.cover || coverByCategory,
      category: payload.category,
      status: 'REGISTRATION',
      startTime: payload.startTime,
      location: payload.location,
      enrolledCount: 0,
      maxCount: payload.maxCount,
      isEnrolled: false,
      expReward: payload.expReward,
      pointReward: payload.pointReward,
      description: payload.description || '企业文化官方活动，欢迎全员报名参与。'
    });
    persistActivities(baseList);
    return this.getActivities(activeUserId);
  },

  async updateActivityStatus(activityId: string, status: Activity['status']): Promise<Activity[]> {
    const baseList = getSharedActivitiesTemplate();
    const target = baseList.find(a => a.id === activityId);
    if (target) {
      target.status = status;
      persistActivities(baseList);
    }
    return this.getActivities(activeUserId);
  },

  // 9. 积分商城与企业内部福利兑换体系
  async getMallItems(): Promise<MallItem[]> {
    const serverItems = await pullMall();
    return serverItems || getStored<MallItem[]>(SHARED_KEYS.MALL, INITIAL_MALL_ITEMS);
  },

  // ===== 商城后台管理（2026-12-17）=====
  async getMallCategories(): Promise<Array<{ key: string; label: string; builtin?: boolean }>> {
    try {
      const res = await fetch('/api/mall/state', { headers: { Authorization: `Bearer ${useUserStore().accessToken || ''}` } });
      if (res.ok) return (await res.json()).categories || [];
    } catch { /* 静态站降级 */ }
    return [
      { key: 'BENEFIT', label: '带薪与弹性特权' }, { key: 'OFFICE', label: '效率办公装备' },
      { key: 'CULTURE_GIFT', label: '文化定制周边' }, { key: 'COUPON', label: '园区消费券' }
    ];
  },

  async uploadMallImage(dataUrl: string): Promise<string> {
    const res = await fetch('/api/admin/mall/image', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${useUserStore().accessToken || ''}` },
      body: JSON.stringify({ dataUrl })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || '图片上传失败');
    return data.url;
  },

  async createMallItemServer(payload: Record<string, any>): Promise<MallItem[]> {
    const res = await fetch('/api/admin/mall/items', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${useUserStore().accessToken || ''}` },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || '上架失败');
    setStored(SHARED_KEYS.MALL, data.items);
    return data.items;
  },

  async setMallStockServer(itemId: string, stock: number, reason: string): Promise<MallItem[]> {
    const res = await fetch(`/api/admin/mall/items/${encodeURIComponent(itemId)}/stock`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${useUserStore().accessToken || ''}` },
      body: JSON.stringify({ stock, reason })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || '库存调整失败');
    setStored(SHARED_KEYS.MALL, data.items);
    return data.items;
  },

  async setMallPointsServer(itemId: string, points: number, reason: string): Promise<MallItem[]> {
    const res = await fetch(`/api/admin/mall/items/${encodeURIComponent(itemId)}/points`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${useUserStore().accessToken || ''}` },
      body: JSON.stringify({ points, reason })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || '积分调整失败');
    setStored(SHARED_KEYS.MALL, data.items);
    return data.items;
  },

  async getMallStockLogs(): Promise<any[]> {
    try {
      const res = await fetch('/api/admin/mall/stock-logs?limit=100', { headers: { Authorization: `Bearer ${useUserStore().accessToken || ''}` } });
      if (res.ok) return (await res.json()).logs || [];
    } catch { /* 静态站降级 */ }
    return [];
  },

  async saveMallCategory(label: string, key?: string): Promise<any[]> {
    const res = await fetch('/api/admin/mall/categories', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${useUserStore().accessToken || ''}` },
      body: JSON.stringify({ label, key })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || '分类保存失败');
    return data.categories;
  },

  async deleteMallCategory(key: string): Promise<any[]> {
    const res = await fetch(`/api/admin/mall/categories/${encodeURIComponent(key)}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${useUserStore().accessToken || ''}` }
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || '分类删除失败');
    return data.categories;
  },

  async getMallOrders(uid = activeUserId): Promise<MallOrder[]> {
    return getOrdersFor(uid);
  },

  async getAllMallOrders(): Promise<MallOrder[]> {
    const knownUids = Array.from(new Set(['usr_001', ...getDirectoryMembers().map(m => m.id)]));
    const merged: MallOrder[] = [];
    for (const uid of knownUids) {
      const list = getOrdersFor(uid);
      const memberName = findMember(uid)?.name || '林语澄';
      for (const ord of list) {
        merged.push({
          ...ord,
          userId: ord.userId || uid,
          userName: ord.userName || memberName
        });
      }
    }
    return merged;
  },

  async getCoupons(uid = activeUserId): Promise<Coupon[]> {
    return getCouponsFor(uid);
  },

  async getWishlistItemId(uid = activeUserId): Promise<string> {
    const seed = getSeedForUser(uid);
    return getStored<string>(userKey('wishlist', uid), seed.wishlist);
  },

  async setWishlistItemId(itemId: string, uid = activeUserId): Promise<string> {
    setStored(userKey('wishlist', uid), itemId);
    return itemId;
  },

  async exchangeMallItem(
    itemId: string,
    remark?: string,
    uid = activeUserId
  ): Promise<{
    point: PointAccount;
    order: MallOrder;
    coupon?: Coupon;
    actualPoints: number;
    savedPoints: number;
    success: boolean;
  }> {
    const mall = getStored<MallItem[]>(SHARED_KEYS.MALL, INITIAL_MALL_ITEMS);
    const item = mall.find(i => i.id === itemId);
    if (!item) throw new Error('福利项目不存在');
    if (item.stock <= 0) throw new Error('该福利本期库存已兑罄');

    const currentUser = await this.getUser(uid);
    const growth = getGrowthFor(uid);
    const point = getPointFor(uid);
    const { rate, label } = getLevelDiscountRate(growth.level);
    const actualPoints = Math.round(item.points * rate);
    const savedPoints = Math.max(0, item.points - actualPoints);

    if (point.balance < actualPoints) {
      throw new Error(`可用积分不足，还差 ${actualPoints - point.balance} 分，完成成长任务即可快速赚取！`);
    }

    point.balance -= actualPoints;
    point.totalSpent += actualPoints;
    item.stock -= 1;
    item.salesCount += 1;

    const deliveryType = item.deliveryType || (item.category === 'COUPON' ? 'INSTANT_COUPON' : 'PICKUP');
    const pickupLocation =
      deliveryType === 'HR_APPROVAL'
        ? 'HRBP 线上直通审批（自动同步考勤系统）'
        : deliveryType === 'INSTANT_COUPON'
          ? '我的福利卡包（即时电子核销）'
          : 'A座前台文化驿站自提柜';

    const order: MallOrder = {
      id: `ord_${Date.now()}`,
      userId: uid,
      userName: currentUser.name,
      itemId: item.id,
      itemTitle: item.title,
      itemImage: item.image,
      pointsSpent: actualPoints,
      status: deliveryType === 'INSTANT_COUPON' ? 'COMPLETED' : 'PENDING_DELIVERY',
      exchangeTime: '刚刚',
      pickupLocation,
      deliveryType,
      remark
    };

    const orders = getOrdersFor(uid);
    orders.unshift(order);

    let issuedCoupon: Coupon | undefined;
    if (deliveryType === 'INSTANT_COUPON') {
      const coupons = getCouponsFor(uid);
      const couponCat: Coupon['category'] = item.title.includes('停车')
        ? 'PARKING'
        : item.title.includes('咖啡')
          ? 'COFFEE'
          : item.title.includes('下班') || item.title.includes('假')
            ? 'LEAVE'
            : 'DINING';
      issuedCoupon = {
        id: `cpn_${Date.now()}`,
        title: item.title,
        category: couponCat,
        discountText: item.highlight || '权益凭证',
        expiresAt: '2026-12-31',
        isUsed: false
      };
      coupons.unshift(issuedCoupon);
      setStored(userKey('coupons', uid), coupons);
    }

    const flows = getFlowsFor(uid);
    flows.unshift({
      id: `flow_${Date.now()}`,
      userId: uid,
      type: 'SPEND',
      amount: actualPoints,
      reason:
        savedPoints > 0
          ? `兑换内部福利：${item.title}（享 Lv.${growth.level} ${label}，省 ${savedPoints} 分）`
          : `兑换内部福利：${item.title}`,
      source: 'MALL_EXCHANGE',
      createdAt: new Date().toISOString()
    });

    setStored(SHARED_KEYS.MALL, mall);
    void pushMallStock(mall);
    setStored(userKey('orders', uid), orders);
    setStored(userKey('point_v2', uid), point);
    setStored(userKey('flows', uid), flows);
    schedulePointsPush();

    if (deliveryType === 'HR_APPROVAL') {
      pushNoticeFor(uid, {
        type: 'AUDIT',
        title: '福利特权已提交 HR 审批',
        content: `你兑换的「${item.title}」已扣减 ${actualPoints} 积分，正在等待 HRBP 后台确认生效。`,
        targetUrl: '/mall'
      });
    }

    return {
      point,
      order,
      coupon: issuedCoupon,
      actualPoints,
      savedPoints,
      success: true
    };
  },

  async verifyMallOrder(
    orderId: string,
    actorRole: 'EMPLOYEE' | 'ADMIN' = 'EMPLOYEE'
  ): Promise<MallOrder[]> {
    const searchUids =
      actorRole === 'ADMIN'
        ? Array.from(new Set([activeUserId, 'usr_001', ...getDirectoryMembers().map(m => m.id)]))
        : [activeUserId];

    for (const uid of searchUids) {
      const orders = getOrdersFor(uid);
      const target = orders.find(o => o.id === orderId);
      if (!target) continue;

      if (target.deliveryType === 'HR_APPROVAL' && actorRole !== 'ADMIN') {
        throw new Error('该福利属于 HR 审批确认类权益，禁止员工自助扫码核销，请等待 HRBP 后台审批通过');
      }

      if (target.status !== 'COMPLETED') {
        target.status = 'COMPLETED';
        setStored(userKey('orders', uid), orders);

        if (actorRole === 'ADMIN') {
          pushNoticeFor(uid, {
            type: 'AUDIT',
            title: '福利兑换订单已核销通过',
            content: `你兑换的「${target.itemTitle}」已由运营管理员确认核销生效，请按指引使用或领取。`,
            targetUrl: '/mall'
          });
        }
      }

      return actorRole === 'ADMIN' ? this.getAllMallOrders() : orders;
    }

    throw new Error('未找到对应的福利兑换订单');
  },

  async useCoupon(couponId: string, uid = activeUserId): Promise<Coupon[]> {
    const coupons = getCouponsFor(uid);
    const target = coupons.find(c => c.id === couponId);
    if (target) {
      target.isUsed = true;
      setStored(userKey('coupons', uid), coupons);
    }
    return coupons;
  },

  async createMallItem(payload: {
    title: string;
    points: number;
    stock: number;
    category: MallItem['category'];
    deliveryType: NonNullable<MallItem['deliveryType']>;
    highlight?: string;
    desc?: string;
  }): Promise<MallItem[]> {
    const mall = getStored<MallItem[]>(SHARED_KEYS.MALL, INITIAL_MALL_ITEMS);
    mall.unshift({
      id: `item_${Date.now()}`,
      title: payload.title,
      points: payload.points,
      stock: payload.stock,
      category: payload.category,
      deliveryType: payload.deliveryType,
      highlight: payload.highlight || '新上架福利',
      desc: payload.desc || '企业内部专属员工积分兑换福利',
      image: '',
      salesCount: 0
    });
    setStored(SHARED_KEYS.MALL, mall);
    return mall;
  },

  async adjustMallItemStock(itemId: string, delta: number): Promise<MallItem[]> {
    const mall = getStored<MallItem[]>(SHARED_KEYS.MALL, INITIAL_MALL_ITEMS);
    const target = mall.find(i => i.id === itemId);
    if (target) {
      target.stock = Math.max(0, target.stock + delta);
      setStored(SHARED_KEYS.MALL, mall);
    }
    return mall;
  },

  async grantBonusPoints(
    amount: number,
    reason: string,
    targetUserId = activeUserId
  ): Promise<PointAccount> {
    const point = getPointFor(targetUserId);
    const flows = getFlowsFor(targetUserId);
    point.balance += amount;
    point.totalEarned += amount;
    flows.unshift({
      id: `flow_${Date.now()}`,
      userId: targetUserId,
      type: 'EARN',
      amount,
      reason: reason || '企业文化专项激励发放',
      source: 'MANUAL_GRANT',
      createdAt: new Date().toISOString()
    });
    setStored(userKey('point', targetUserId), point);
    setStored(userKey('flows', targetUserId), flows);

    pushNoticeFor(targetUserId, {
      type: 'POINT',
      title: `获得专项积分激励 +${amount} 分`,
      content: `管理员向你发放了 +${amount} 文化积分（事由：${reason || '企业文化专项激励'}），已实时入账。`,
      targetUrl: '/mall'
    });

    return point;
  },

  // 10. 消息通知中心（按 userId 持久化隔离）
  async getNotices(uid = activeUserId): Promise<NoticeMessage[]> {
    return getNoticesFor(uid);
  },

  async markNoticeRead(noticeId: string, uid = activeUserId): Promise<NoticeMessage[]> {
    const list = getNoticesFor(uid);
    const item = list.find(n => n.id === noticeId);
    if (item && !item.isRead) {
      item.isRead = true;
      setStored(userKey('notices', uid), list);
    }
    return list;
  },

  async toggleNoticeRead(noticeId: string, uid = activeUserId): Promise<NoticeMessage[]> {
    const list = getNoticesFor(uid);
    const item = list.find(n => n.id === noticeId);
    if (item) {
      item.isRead = !item.isRead;
      setStored(userKey('notices', uid), list);
    }
    return list;
  },

  async markAllNoticesRead(uid = activeUserId): Promise<NoticeMessage[]> {
    const list = getNoticesFor(uid);
    list.forEach(n => {
      n.isRead = true;
    });
    setStored(userKey('notices', uid), list);
    return list;
  },

  async addNotice(
    notice: Omit<NoticeMessage, 'id' | 'isRead' | 'createdAt'>,
    uid = activeUserId
  ): Promise<NoticeMessage[]> {
    return pushNoticeFor(uid, notice);
  }
};
