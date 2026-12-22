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
import { EXP_LEVELS, EXP_SOURCES, EXP_CAPS, levelRule, type ExpSourceKey } from '@/data/expRules';
import { findRuleByTrigger } from '@/data/taskRuleConfig';
import {
  isPostLikedByMe, togglePostLikedByMe,
  isPraiseLikedByMe, togglePraiseLikedByMe
} from '@/services/userLikes';
import { getDirectoryMembers, isServerDirectory } from '@/services/directory';
import { writeLocalActivities, scheduleActivitiesPush } from '@/services/activitySync';
import { decideAward, getTodayQuota } from '@/services/activityPoints';
import { schedulePointsPush } from '@/services/pointsSync';
import { sanitizeGrowthRecords } from '@/services/growthRecordSanitize';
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
/**
 * 当前登录成员的完整身份快照（2026-12-22 修复）。
 * 管理员账号（admin/adm_001）属于独立管理员账号库，不在服务端 39 人钉钉组织目录里，
 * findMember 会查不到。若不缓存登录态身份，getSeedForUser 里对 member.name 的裸访问
 * 会抛 "Cannot read properties of undefined (reading 'name')"，导致登录流程在
 * persistSession 之前中断、页面停在登录页。这里缓存服务端登录包返回的真实身份，
 * 仅在「查目录无果且 uid 就是当前登录人」时回落，绝不套用演示身份或污染他人数据。
 */
let activeMember: OrgMember | null = null;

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

/**
 * 等级商城折扣（2026-12-18 V2.5 口径）：
 *  Lv1-3 无折扣 / Lv4-5 95折 / Lv6 9折 / Lv7 8.8折 / Lv8 78折
 * 返回当前折扣 + 下一个「折扣更高」的等级档位提示。
 */
export function getLevelDiscountRate(level: number): {
  rate: number;
  label: string;
  nextTierLevel: number | null;
  nextTierLabel: string | null;
} {
  const cur = levelRule(level);
  const next = EXP_LEVELS.find(l => l.level > cur.level && l.discountRate < cur.discountRate);
  return {
    rate: cur.discountRate,
    label: cur.discountRate >= 1 ? '标准原价' : cur.discountLabel,
    nextTierLevel: next ? next.level : null,
    nextTierLabel: next ? next.discountLabel : null
  };
}

function findMember(uid: string): OrgMember | undefined {
  // 2026-12-11：走运行时目录（内网=服务端真实钉钉目录），不再直接读打包内的演示目录
  const inDirectory = getDirectoryMembers().find(m => m.id === uid);
  if (inDirectory) return inDirectory;
  // 2026-12-22：管理员账号不在组织目录里，回落到登录时缓存的真实身份，
  // 避免 getSeedForUser / getUser 对 undefined 裸访问导致登录崩溃。
  if (uid && uid === activeUserId && activeMember && activeMember.id === uid) return activeMember;
  return undefined;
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
  // 2026-12-19：演示种子只允许出现在公网演示站。
  // 内网真实目录里查不到的 uid（新导入员工/切换目录后的旧 id）不能再继承演示账号的
  // 500 EXP、假致谢数、假勋章与写死日期。
  const isDemoSeed = uid === 'usr_001' || (!member && !isServerDirectory());

  if (isDemoSeed) {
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

  // 真实员工（含新入职）一律从真实空态起步：经验、勋章、连续签到、致谢数都必须由行为产生。
  // 公网演示站保留演示种子，方便外部访客体验完整流程。
  const preset = presets[uid] || (isPublicPreviewSite ? {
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
  } : {
    exp: 0,
    badgesCount: 0,
    streak: 0,
    balance: 0,
    totalEarned: 0,
    totalSpent: 0,
    praiseCount: 0,
    praiseSentCount: 0,
    equippedBadge: '',
    bio: '',
    skills: []
  });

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
      // 2026-12-22：findMember 已回落登录成员，这里再用可选链兜底，
      // 保证任何"目录查不到"的账号都不会因裸访问 undefined 而中断登录。
      name: member?.name || '',
      department: member?.department || '',
      jobTitle: member?.jobTitle || '',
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
    // 真实员工没有"入账流水"，不为 0 元也伪造一条带写死日期的流水。
    flows: isDemoSeed || isPublicPreviewSite || presets[uid] ? [
      {
        id: `flow_seed_${uid}`,
        userId: uid,
        type: 'EARN',
        amount: preset.balance,
        reason: uid === 'usr_006' ? '新员工文化启航礼包入账' : '企业文化季度贡献与活跃激励结算',
        source: 'MANUAL_GRANT',
        createdAt: '2026-12-13T21:00:00+08:00'
      }
    ] : [],
    tasks,
    orders: [],
    coupons: [],
    wishlist: isDemoSeed || isPublicPreviewSite || presets[uid] ? (uid === 'usr_006' ? 'item_08' : 'item_03') : '',
    // 2026-12-19：不再把初始经验余额伪装成「升级 +N EXP」的种子记录。
    // 成长足迹只展示真实发生的事件；初始余额体现在等级卡片，不进足迹。
    growthRecords: [],
    userActivities,
    // 欢迎通知属于演示内容，内网真实站不伪造带写死日期的系统通知。
    notices: isDemoSeed || isPublicPreviewSite || presets[uid] ? [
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
    ] : []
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
  // 2026-12-21：签到状态必须按本地日期复位，不能让昨天的 true 残留到今天。
  const todayKey = localDateStr();
  const dates: string[] = Array.isArray(g.checkInDates) ? g.checkInDates : [];
  // 老数据兼容：没有签到日期或没有签到历史时，从成长足迹回填真实签到日期，避免日历空白。
  if (!g.lastCheckInDate || dates.length === 0) {
    const signRecords = getGrowthRecordsFor(uid).filter(r =>
      r.type === 'TASK' && r.title.includes('签到')
    );
    for (const r of signRecords) {
      const d = localDateStr(new Date(r.date));
      if (!dates.includes(d)) dates.push(d);
    }
    if (!g.lastCheckInDate) {
      g.lastCheckInDate = signRecords.some(r => localDateStr(new Date(r.date)) === todayKey) ? todayKey : '';
    }
  }
  dates.sort();
  g.checkInDates = dates.slice(-90);
  // 跨天复位：昨天的 true 不能残留到今天；复位后写回，保证本地快照与 UI 一致。
  let needPersist = false;
  if (g.lastCheckInDate !== todayKey && g.isCheckedInToday) {
    g.isCheckedInToday = false;
    needPersist = true;
  }
  // 防御：本地空快照/脏数据可能让关键数值变 NaN，兜底为种子值
  if (!Number.isFinite(g.continuousCheckInDays)) {
    g.continuousCheckInDays = Number.isFinite(seed.growth.continuousCheckInDays) ? seed.growth.continuousCheckInDays : 0;
    needPersist = true;
  }
  if (!Number.isFinite(g.currentExp)) {
    g.currentExp = Number.isFinite(seed.growth.currentExp) ? seed.growth.currentExp : 0;
    needPersist = true;
  }
  // 防御：今日已签到但连签为 0（历史脏数据）——至少算 1 天，避免显示「连签 0 天」
  if (g.isCheckedInToday && !(Number.isFinite(g.continuousCheckInDays) && g.continuousCheckInDays > 0)) {
    g.continuousCheckInDays = 1;
    needPersist = true;
  }
  const recalced = recalculateLevel(g);
  if (needPersist) setStored(userKey('growth', uid), recalced);
  return recalced;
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
  // 清洗历史快照里「初始余额伪装成 +500 EXP」的种子记录，避免老账号继续显示假奖励
  return sanitizeGrowthRecords(getStored<GrowthRecord[]>(userKey('growth_records', uid), seed.growthRecords));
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

/** 公网演示站才允许打包演示数据；内网（含本地开发）一律真实空态。 */
export const isPublicPreviewSite = (() => {
  try {
    if (new URLSearchParams(location.search).get('preview') === '1') return true;
    if (!import.meta.env.DEV) {
      const host = location.hostname;
      if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return false;
      if (/^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
      if (!host.includes('.') || /\.(local|lan|internal|corp)$/i.test(host)) return false;
    }
  } catch { /* ignore */ }
  return true;
})();

function getSharedActivitiesTemplate(): Activity[] {
  // 内网真实站：没有服务端活动时保持空态，不把打包内置的演示活动（写死日期/假人数）当真数据展示。
  const stored = getStored<Activity[]>(SHARED_KEYS.ACTIVITIES, isPublicPreviewSite ? INITIAL_ACTIVITIES : []);
  const raw = isPublicPreviewSite ? stored : stored.filter(a => !/^act_00\d$/.test(a?.id || ''));
  // 内网立即把历史遗留的演示活动从缓存里清除，避免同步层再把它当种子上传。
  if (!isPublicPreviewSite && raw.length !== stored.length) setStored(SHARED_KEYS.ACTIVITIES, raw);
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

/**
 * ============================================================
 * 经验（EXP）体系植入（2026-12-18，按《经验规则 V2.5》）
 * ------------------------------------------------------------
 * 双轨解耦：经验只来自 4 类质量行为（加精/收夸/送夸/故事入库），
 * 不再 = 积分×2；积分仍由每日行为 + 质量任务配套积分构成。
 * 账本：yisheng_exp_ledger_v1:{uid}（去重 / 冷却 / 频次 / 经验上限）
 * ============================================================
 */
const EXP_LEDGER_KEY = 'yisheng_exp_ledger_v1';

interface ExpLedgerEntry {
  id: string;
  source: ExpSourceKey;
  exp: number;
  points: number;
  refId?: string;
  pair?: string;
  at: string;
  reason?: string;
}
interface ExpLedger {
  entries: ExpLedgerEntry[];
  /** 已发放过升级福利的等级（避免重复发升级积分/礼包） */
  levelBenefits: number[];
}

function localMonthKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function localWeekKey(d: Date = new Date()): string {
  const target = new Date(d.valueOf());
  const dayNr = (d.getDay() + 6) % 7; // 周一=0
  target.setDate(target.getDate() - dayNr + 3); // 本周四
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  const week = 1 + Math.round((target.getTime() - firstThursday.getTime()) / 604800000);
  return `${target.getFullYear()}-W${week}`;
}
function loadExpLedger(uid: string): ExpLedger {
  const l = getStored<ExpLedger>(`${EXP_LEDGER_KEY}:${uid}`, { entries: [], levelBenefits: [] });
  if (!Array.isArray(l.entries)) l.entries = [];
  if (!Array.isArray(l.levelBenefits)) l.levelBenefits = [];
  return l;
}
function saveExpLedger(uid: string, ledger: ExpLedger): void {
  setStored(`${EXP_LEDGER_KEY}:${uid}`, ledger);
}

export interface ExpAwardResult {
  grantedExp: number;
  grantedPoints: number;
  skipped?: 'DUPLICATE' | 'COOLDOWN' | 'FREQUENCY' | 'CAP';
  levelUp: number[];
  bonusPoints: number;
  bonusGifts: string[];
}

/**
 * 发放一次质量行为经验 + 配套积分（含升级奖励/礼包结算）。
 * 幂等：同一 refId 不会重复发；配对冷却期内仅首张计分；受频次与经验上限约束。
 */
export function awardExp(uid: string, source: ExpSourceKey, opts: { refId?: string; pair?: string; reason?: string } = {}): ExpAwardResult {
  // 2026-12-19：经验/配套积分数值以统一配置为准（后台改数值后立即生效），失败回退默认值。
  // EXP_SOURCES 的 source key 与 taskRuleConfig 的 trigger 一致，直接按 trigger 查规则。
  const baseRule = EXP_SOURCES[source];
  // DAILY_CHECKIN/DAILY_LIKE/DAILY_COMMENT → 配置里的 CHECKIN/LIKE/COMMENT
  const triggerAlias: Partial<Record<ExpSourceKey, string>> = {
    DAILY_CHECKIN: 'CHECKIN', DAILY_LIKE: 'LIKE', DAILY_COMMENT: 'COMMENT'
  };
  const cfgRule = findRuleByTrigger(triggerAlias[source] || source);
  // 每日任务的积分由 decideAward 单独发放，这里 points 必须保持默认 0，否则重复发分；
  // 只有经验取配置值。进阶质量行为的经验与配套积分均取自配置。
  const isDaily = source === 'DAILY_CHECKIN' || source === 'DAILY_LIKE' || source === 'DAILY_COMMENT';
  const rule: typeof baseRule = cfgRule
    ? {
        ...baseRule,
        exp: cfgRule.expReward,
        points: isDaily ? baseRule.points : cfgRule.pointReward,
        taskName: cfgRule.title
      }
    : baseRule;
  const now = new Date();
  const ledger = loadExpLedger(uid);
  const zero: ExpAwardResult = { grantedExp: 0, grantedPoints: 0, levelUp: [], bonusPoints: 0, bonusGifts: [] };
  const reason = opts.reason || rule.taskName;

  // 1) 幂等去重（同一行为对象只计一次，经验只增不减）
  if (opts.refId && ledger.entries.some(e => e.source === source && e.refId === opts.refId)) {
    return { ...zero, skipped: 'DUPLICATE' };
  }
  // 2) 配对冷却（同一发送方→接收方 90 天内仅首张夸夸卡计分）
  if (rule.pairCooldownDays && opts.pair) {
    const cutoff = now.getTime() - rule.pairCooldownDays * 86400000;
    const hit = ledger.entries.some(e =>
      e.pair === opts.pair
      && (e.source === 'PRAISE_RECEIVED' || e.source === 'PRAISE_SENT')
      && new Date(e.at).getTime() > cutoff
    );
    if (hit) return { ...zero, skipped: 'COOLDOWN' };
  }
  // 3) 频次上限（每周 / 每月）
  if (rule.weekly) {
    const wk = localWeekKey(now);
    const used = ledger.entries.filter(e => e.source === source && localWeekKey(new Date(e.at)) === wk).length;
    if (used >= rule.weekly) return { ...zero, skipped: 'FREQUENCY' };
  }
  if (rule.monthly) {
    const mk = localMonthKey(now);
    const used = ledger.entries.filter(e => e.source === source && localMonthKey(new Date(e.at)) === mk).length;
    if (used >= rule.monthly) return { ...zero, skipped: 'FREQUENCY' };
  }

  // 4) 配套积分（次数任务，可突破积分日上限；收夸夸卡受月 500 分上限约束）
  let grantedPoints = rule.points;
  if (rule.monthlyPointsMax) {
    const mk = localMonthKey(now);
    const usedPts = ledger.entries
      .filter(e => e.source === source && localMonthKey(new Date(e.at)) === mk)
      .reduce((n, e) => n + (e.points || 0), 0);
    grantedPoints = Math.max(0, Math.min(grantedPoints, rule.monthlyPointsMax - usedPts));
  }

  // 5) 经验独立上限：日 80 / 月 400 / 年 3600
  const day = localDateStr(now);
  const mk = localMonthKey(now);
  const yr = String(now.getFullYear());
  const sumBy = (pred: (e: ExpLedgerEntry) => boolean) => ledger.entries.filter(pred).reduce((n, e) => n + (e.exp || 0), 0);
  const dayUsed = sumBy(e => localDateStr(new Date(e.at)) === day);
  const monthUsed = sumBy(e => localMonthKey(new Date(e.at)) === mk);
  const yearUsed = sumBy(e => String(new Date(e.at).getFullYear()) === yr);
  const grantedExp = Math.max(0, Math.min(
    rule.exp,
    EXP_CAPS.daily - dayUsed,
    EXP_CAPS.monthly - monthUsed,
    EXP_CAPS.yearly - yearUsed
  ));

  if (grantedExp <= 0 && grantedPoints <= 0) {
    return { ...zero, skipped: 'CAP' };
  }

  // 6) 记账本
  ledger.entries.unshift({
    id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    source, exp: grantedExp, points: grantedPoints,
    refId: opts.refId, pair: opts.pair,
    at: now.toISOString(), reason
  });

  // 7) 写账户：经验 + 积分 + 流水 + 成长足迹
  const growth = getGrowthFor(uid);
  const point = getPointFor(uid);
  const flows = getFlowsFor(uid);
  const records = getGrowthRecordsFor(uid);
  const prevLevel = growth.level;

  if (grantedExp > 0) {
    growth.currentExp += grantedExp;
    recalculateLevel(growth);
    records.unshift({
      id: `rec_${Date.now()}_exp`,
      title: `${reason} +${grantedExp} EXP${grantedPoints > 0 ? ` / +${grantedPoints} 积分` : ''}`,
      desc: `经验入账：+${grantedExp} EXP${grantedPoints > 0 ? ` · +${grantedPoints} 心意积分` : ''}（经验只增不减）`,
      date: now.toISOString(), type: 'TASK', expChange: grantedExp
    });
  }
  if (grantedPoints > 0) {
    point.balance += grantedPoints;
    point.totalEarned += grantedPoints;
    flows.unshift({
      id: `flow_${Date.now()}_q`,
      userId: uid, type: 'EARN', amount: grantedPoints,
      reason: `${reason}（质量任务）`,
      source: 'QUALITY_TASK', createdAt: now.toISOString()
    });
  }

  // 8) 升级结算：升级积分奖励（一次性，达标即发）+ 升级礼包
  const levelUp: number[] = [];
  let bonusPoints = 0;
  const bonusGifts: string[] = [];
  if (growth.level > prevLevel) {
    for (let lv = prevLevel + 1; lv <= growth.level; lv++) {
      if (ledger.levelBenefits.includes(lv)) continue;
      const lr = levelRule(lv);
      ledger.levelBenefits.push(lv);
      levelUp.push(lv);
      if (lr.upgradePoints > 0) {
        bonusPoints += lr.upgradePoints;
        point.balance += lr.upgradePoints;
        point.totalEarned += lr.upgradePoints;
        flows.unshift({
          id: `flow_lvl_${Date.now()}_${lv}`,
          userId: uid, type: 'EARN', amount: lr.upgradePoints,
          reason: `升级奖励：达成 Lv.${lv} ${lr.title}`,
          source: 'LEVEL_UP_REWARD', createdAt: now.toISOString()
        });
        records.unshift({
          id: `rec_lvlbonus_${Date.now()}_${lv}`,
          title: `升级奖励 +${lr.upgradePoints} 积分`,
          desc: `晋级 Lv.${lv} ${lr.title}，一次性升级积分奖励已自动入账`,
          date: now.toISOString(), type: 'LEVEL_UP', expChange: 0
        });
      }
      if (lr.gift) {
        bonusGifts.push(lr.gift);
        records.unshift({
          id: `rec_lvlgift_${Date.now()}_${lv}`,
          title: `解锁升级礼包：${lr.gift}`,
          desc: `晋级 Lv.${lv} ${lr.title}，${lr.gift} 已发放，请到综合管理部领取`,
          date: now.toISOString(), type: 'LEVEL_UP', expChange: 0
        });
        pushNoticeFor(uid, {
          type: 'SYSTEM',
          title: `恭喜晋级 Lv.${lv} ${lr.title}`,
          content: `你的升级礼包「${lr.gift}」已发放，请到综合管理部领取；同时获得升级积分奖励 +${lr.upgradePoints} 分。`,
          targetUrl: '/growth'
        });
      }
    }
    records.unshift({
      id: `rec_lvl_${Date.now()}`,
      title: `晋级至 ${growth.levelTitle}`,
      desc: `累计成长经验达到 ${growth.currentExp} EXP`,
      date: now.toISOString(), type: 'LEVEL_UP', expChange: 0
    });
  }

  saveExpLedger(uid, ledger);
  setStored(userKey('growth', uid), growth);
  setStored(userKey('point_v2', uid), point);
  setStored(userKey('flows', uid), flows);
  setStored(userKey('growth_records', uid), records);
  schedulePointsPush();

  return {
    grantedExp, grantedPoints, levelUp, bonusPoints, bonusGifts
  };
}

export interface ExpLedgerSummary {
  /** 动态入选精选累计次数（不限次） */
  featuredTotal: number;
  /** 故事入库累计次数（不限次） */
  storyTotal: number;
  /** 本月收到夸夸卡计分次数（月上限 25 张） */
  receivedThisMonth: number;
  /** 本月收夸夸卡已发配套积分（月上限 500 分） */
  receivedPointsThisMonth: number;
  /** 本周送夸夸卡计分次数（周上限 1 张） */
  sentThisWeek: number;
  todayExp: number;
  monthExp: number;
  yearExp: number;
}

/** 供成长中心任务卡片读取真实经验账本进度 */
export function getExpLedgerSummary(uid: string): ExpLedgerSummary {
  const ledger = loadExpLedger(uid);
  const now = new Date();
  const mk = localMonthKey(now);
  const wk = localWeekKey(now);
  const day = localDateStr(now);
  const yr = String(now.getFullYear());
  const inMonth = (e: ExpLedgerEntry) => localMonthKey(new Date(e.at)) === mk;
  const inWeek = (e: ExpLedgerEntry) => localWeekKey(new Date(e.at)) === wk;
  return {
    featuredTotal: ledger.entries.filter(e => e.source === 'FEATURED').length,
    storyTotal: ledger.entries.filter(e => e.source === 'STORY').length,
    receivedThisMonth: ledger.entries.filter(e => e.source === 'PRAISE_RECEIVED' && inMonth(e)).length,
    receivedPointsThisMonth: ledger.entries.filter(e => e.source === 'PRAISE_RECEIVED' && inMonth(e)).reduce((n, e) => n + (e.points || 0), 0),
    sentThisWeek: ledger.entries.filter(e => e.source === 'PRAISE_SENT' && inWeek(e)).length,
    todayExp: ledger.entries.filter(e => localDateStr(new Date(e.at)) === day).reduce((n, e) => n + (e.exp || 0), 0),
    monthExp: ledger.entries.filter(inMonth).reduce((n, e) => n + (e.exp || 0), 0),
    yearExp: ledger.entries.filter(e => String(new Date(e.at).getFullYear()) === yr).reduce((n, e) => n + (e.exp || 0), 0)
  };
}

export const cultureApi = {
  setActiveUser(member?: ({ id: string } & Partial<OrgMember>) | null) {
    activeUserId = member?.id || 'usr_001';
    // 2026-12-22：缓存登录身份，供 findMember 在组织目录查不到管理员账号时回落。
    // 只有带 name 的完整成员才缓存，避免 demo 态只传 { id } 时用空身份覆盖。
    activeMember = member && (member as OrgMember).name ? (member as OrgMember) : null;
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
    const flows = getFlowsFor(uid);
    const records = getGrowthRecordsFor(uid);
    // 2026-12-18 双轨解耦（经验规则V2.5）：积分行为不再产生经验（EXP=积分×2 已废止）。
    // 经验仅来自 4 类质量行为（awardExp），积分只记活跃频次。
    const exp = 0;

    point.balance += amount;
    point.totalEarned += amount;
    flows.unshift({
      id: `flow_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: uid, type: 'EARN', amount,
      reason: `${reason} +${amount} 心意积分`,
      source: 'DAILY_TASK', createdAt: new Date().toISOString()
    });
    records.unshift({
      id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${reason} +${amount} 积分`,
      desc: `获得 +${amount} 心意积分`,
      date: new Date().toISOString(), type: 'TASK', expChange: 0
    });
    setStored(userKey('point_v2', uid), point);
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
      // 内网真实目录查不到时，不能再套用 INITIAL_USER 的演示身份（假姓名/假工号/假部门）。
      if (isServerDirectory()) {
        return {
          id: uid,
          name: '',
          avatar: '',
          jobTitle: '',
          department: '',
          deptId: '',
          deptPath: '',
          role: 'EMPLOYEE',
          roles: ['EMPLOYEE'],
          securityLevel: 'L2',
          employmentType: 'REGULAR',
          workLocation: '',
          email: '',
          joinedAt: '',
          bio: profile.bio,
          skills: profile.skills,
          praiseCount: profile.praiseCount,
          praiseSentCount: profile.praiseSentCount,
          equippedBadge: profile.equippedBadge,
          preferences: profile.preferences,
          unreadNoticeCount: unread
        };
      }
      // 公网静态站保留演示账号身份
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

    // V2.5（2026-12-18）：签到发积分 + 经验（2026-12-18 用户拍板：每日签到 +5 经验）
    const decision = decideAward(uid, 'CHECKIN');
    const gainedPoints = decision.granted;

    const todayKey = localDateStr();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = localDateStr(yesterday);
    // 连续天数按真实签到日期计算：昨天签过才 +1，断签则重新从 1 开始。
    growth.continuousCheckInDays = growth.lastCheckInDate === yesterdayKey
      ? (Number.isFinite(growth.continuousCheckInDays) ? growth.continuousCheckInDays : 0) + 1
      : 1;
    growth.isCheckedInToday = true;
    growth.lastCheckInDate = todayKey;
    if (!Array.isArray(growth.checkInDates)) growth.checkInDates = [];
    if (!growth.checkInDates.includes(todayKey)) growth.checkInDates.push(todayKey);
    growth.checkInDates = growth.checkInDates.slice(-90);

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
      desc: `获得 +${gainedPoints} 心意积分`,
      date: new Date().toISOString(),
      type: 'TASK',
      expChange: 0
    });

    setStored(userKey('growth', uid), growth);
    setStored(userKey('point_v2', uid), point);
    setStored(userKey('flows', uid), flows);
    setStored(userKey('growth_records', uid), records);

    // 2026-12-18：每日签到经验 +5（按天幂等，走经验账本与升级结算）
    const expRes = awardExp(uid, 'DAILY_CHECKIN', {
      refId: `daily|checkin|${localDateStr()}`,
      reason: '每日签到'
    });
    const gainedExp = expRes.grantedExp;

    return {
      growth: getGrowthFor(uid),
      point: getPointFor(uid),
      gainedExp,
      gainedPoints,
      records: getGrowthRecordsFor(uid)
    };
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
    // 2026-12-19：isLiked 改为用户级——共享快照里的 isLiked 不再作为权威，
    // 返回前按当前用户各自的点赞集合覆盖，避免"别人点赞、我这边全红心"。
    // 注意：只在返回值覆盖，绝不写回共享快照（likesCount 仍全局共享）。
    const uid = activeUserId;
    const decorated = posts.map(p => ({ ...p, isLiked: isPostLikedByMe(uid, p.id) }));
    if (!topic || topic === '全部') {
      return decorated;
    }
    return decorated.filter(p => p.topic === topic || p.tags.includes(topic));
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

    // V2.5（2026-12-18）：发动态 10 分/次，日上限 20；只发积分不发经验（经验仅来自 4 类质量行为）
    const postDecision = decideAward(uid, 'POST');
    const gainedPoints = postDecision.granted;
    const gainedExp = 0;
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
      desc: `发布动态激励 +${gainedPoints} 积分`,
      date: new Date().toISOString(),
      type: 'TASK',
      expChange: 0
    });

    setStored(userKey('growth', uid), growth);
    setStored(userKey('point_v2', uid), point);
    setStored(userKey('tasks_v2', uid), tasks);
    setStored(userKey('flows', uid), flows);
    setStored(userKey('growth_records', uid), records);
    schedulePointsPush();

    return { post: newPost, growth, point, tasks, flows, records, award: { exp: gainedExp, points: gainedPoints, capped: postDecision.capped } };
  },

  async toggleLikePost(postId: string): Promise<{ isLiked: boolean; likesCount: number; gainedPoints?: number; gainedExp?: number }> {
    const uid = activeUserId;
    const posts = getStored<Post[]>(SHARED_KEYS.POSTS, INITIAL_POSTS);
    const post = posts.find(p => p.id === postId);
    if (!post) throw new Error('Post not found');

    // 2026-12-19：isLiked 按用户隔离——不再读写共享快照里的 isLiked，
    // 改从「我赞过的集合」取权威状态；likesCount 仍是全局总数，照常 ±1。
    const wasLiked = isPostLikedByMe(uid, postId);
    const nowLiked = togglePostLikedByMe(uid, postId);
    post.likesCount = Math.max(0, post.likesCount + (nowLiked ? 1 : -1));
    setStored(SHARED_KEYS.POSTS, posts);

    // V13：点赞者得 2 分/次，每日上限 10（5 次）；取消点赞不扣分、不计分。
    // 去重键含日期，保证同一帖当天点赞只计一次（撤销再点不重复）。
    // 2026-12-19 防刷：给自己作品点赞不计入积分任务（点赞互动积分与达标经验都不发）。
    const isSelfLike = Boolean(post.author?.id && post.author.id === uid);
    let gainedPoints = 0;
    let gainedExp = 0;
    if (nowLiked && !wasLiked && !isSelfLike) {
      const decision = decideAward(uid, 'LIKE', {
        dedupeKey: `like|${postId}|${localDateStr()}`
      });
      if (decision.granted > 0) {
        gainedPoints = decision.granted;
        this.grantPoints(uid, decision.granted, '点赞互动');
      }
      // 2026-12-18 用户拍板：点赞只按次发积分（2分/次），当日满 5 个才一次性 +10 经验
      const likeCount = getTodayQuota(uid).counters.LIKE || 0;
      if (likeCount >= 5) {
        const expRes = awardExp(uid, 'DAILY_LIKE', {
          refId: `daily|like|${localDateStr()}`,
          reason: '点赞互动达标（5 次）'
        });
        gainedExp = expRes.grantedExp;
      }
    }

    // V13 进阶：动态作者获得「被赞」积分（每 5 个有效赞 +2，日顶 6）
    // 已排除自赞：作者与点赞者同一人时不发（与新规一致）
    if (nowLiked && !wasLiked && !isSelfLike && post.author?.id) {
      this.awardQualityToAuthor(post.author.id, postId);
    }

    return { isLiked: nowLiked, likesCount: post.likesCount, gainedPoints, gainedExp };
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
    // 2026-12-18 经验体系V2.5：动态入选精选 → 作者 +40 EXP / +20 积分（不限次数，按贴幂等）
    // 取消加精不回退经验（经验只增不减），重新加精也不重复计分
    if (post.isTop && post.author?.id) {
      awardExp(post.author.id, 'FEATURED', {
        refId: `post|${post.id}`,
        reason: `动态入选精选：${String(post.content || '').slice(0, 18)}${String(post.content || '').length > 18 ? '…' : ''}`
      });
    }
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
  }): Promise<{ comment: Comment; comments: Comment[]; commentsCount: number; gainedPoints?: number; gainedExp?: number }> {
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
    // 2026-12-19 防刷：给自己作品评论同样不计入积分任务（与自赞规则一致）
    const commenterId = newComment.author?.id || activeUserId;
    const isSelfComment = Boolean(targetPost?.author?.id && targetPost.author.id === commenterId);
    const cDecision = isSelfComment ? { granted: 0 } : decideAward(commenterId, 'COMMENT', {
      dedupeKey: `comment|${payload.postId}|${localDateStr()}`
    });
    const commentGained = cDecision.granted || 0;
    if (commentGained > 0) {
      this.grantPoints(commenterId, commentGained, '评论互动');
    }
    // 2026-12-18 用户拍板：评论只按条发积分（5分/条），当日满 2 条才一次性 +10 经验
    let commentGainedExp = 0;
    const commentCount = getTodayQuota(commenterId).counters.COMMENT || 0;
    if (!isSelfComment && commentCount >= 2) {
      const expRes = awardExp(commenterId, 'DAILY_COMMENT', {
        refId: `daily|comment|${localDateStr()}`,
        reason: '评论互动达标（2 条）'
      });
      commentGainedExp = expRes.grantedExp;
    }
    // 进阶：动态作者获得「被评」分（排除自评）
    if (targetPost?.author?.id && targetPost.author.id !== commenterId) {
      this.awardQualityCommentToAuthor(targetPost.author.id, payload.postId);
    }

    return { comment: newComment, comments: nextList, commentsCount: nextCount, gainedPoints: commentGained, gainedExp: commentGainedExp };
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
    // 2026-12-19：与动态一致，isLiked 按用户隔离，共享快照不再作为权威
    const uid = activeUserId;
    return cards.map(c => ({ ...c, isLiked: isPraiseLikedByMe(uid, c.id) }));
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
      m => m.name === payload.recipientName.trim()
        || m.id === payload.recipientName.trim()
        || m.empNo === payload.recipientName.trim()
    );
    // 2026-12-19：每周只能送出 1 张感谢卡（此前只限制计分，不限制发送）
    const weekKey = localWeekKey(new Date());
    const sentThisWeek = praises.filter(c => {
      if (c.sender?.id !== senderId) return false;
      const iso = (c as any).createdAtIso || c.createdAt || '';
      const d = new Date(iso);
      return !Number.isNaN(d.getTime()) && localWeekKey(d) === weekKey;
    }).length;
    if (sentThisWeek >= 1) {
      throw new Error('每周只能送出 1 张文化感谢卡，下周再来吧');
    }
    if (matchedRecipient && matchedRecipient.id === senderId) {
      throw new Error('不能给自己发送感谢卡哦，快去赞美身边的同行伙伴吧！');
    }

    if (senderPoint.balance < payload.pointGift) {
      throw new Error(`积分余额不足（当前可用 ${senderPoint.balance} 分）`);
    }

    const needReview = getStored<boolean>('yisheng_praise_review_v1', false);
    if (needReview) {
      // 先审后发：卡先进入后台待审队列，积分/流水/经验一律等审核通过再结算
      const pendingCard: PraiseCard = {
        id: `prz_${Date.now()}`,
        sender: {
          id: senderUser.id,
          name: senderUser.name,
          avatar: sanitizeAvatarUrl(senderUser.avatar, senderUser.name),
          department: senderUser.department
        },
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
        status: 'PENDING',
        createdAtIso: new Date().toISOString(),
        createdAt: new Date().toISOString()
      } as PraiseCard;
      praises.unshift(pendingCard);
      setStored(SHARED_KEYS.PRAISES, praises);
      return {
        card: pendingCard,
        point: senderPoint,
        tasks: senderTasks,
        praiseSentCount: senderProfile.praiseSentCount
      };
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
      status: 'NORMAL',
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
      source: 'PRAISE_SENT',
      createdAt: new Date().toISOString()
    });

    advanceTasksByTrigger(senderTasks, 'PRAISE');

    setStored(SHARED_KEYS.PRAISES, praises);
    setStored(userKey('profile', senderId), senderProfile);
    setStored(userKey('point_v2', senderId), senderPoint);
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
      setStored(userKey('point_v2', recId), recPoint);
      setStored(userKey('flows', recId), recFlows);
      setStored(userKey('tasks', recId), recTasks);

      pushNoticeFor(recId, {
        type: 'INTERACT',
        title: '收到新的文化感谢卡',
        content: `同事「${resolvedSender.name}」向你发送了一张【${payload.valueTag}】感谢卡，并附赠 ${payload.pointGift} 积分！`,
        targetUrl: '/community?tab=praise'
      });
    }

    // ===== 2026-12-18 经验体系V2.5：夸夸卡双向发奖 =====
    // 送出方 +10 EXP / +2 积分（每周≤1张计分）；接收方 +30 EXP / +20 积分（月≤25张且月积分≤500）
    // 同一「发送方→接收方」配对 90 天内仅首张计分
    const recIdForExp = newCard.recipient?.id || '';
    const pairKey = `${senderId}->${recIdForExp}`;
    awardExp(senderId, 'PRAISE_SENT', {
      refId: `praise_sent|${newCard.id}`,
      pair: pairKey,
      reason: `赠送夸夸卡给 ${newCard.recipient.name}`
    });
    if (recIdForExp) {
      awardExp(recIdForExp, 'PRAISE_RECEIVED', {
        refId: `praise_recv|${newCard.id}`,
        pair: pairKey,
        reason: `收到 ${resolvedSender.name} 的夸夸卡`
      });
    }

    // 2026-12-19：即使本周经验计分被跳过，积分流水也必须推到服务端，否则刷新后流水“消失”
    schedulePointsPush();

    return {
      card: newCard,
      point: senderPoint,
      tasks: senderTasks,
      praiseSentCount: senderProfile.praiseSentCount
    };
  },

  /**
   * 2026-12-19：先审后发——审核通过时才真正结算赠分/流水/经验。
   * 幂等：pointSettled 标记防止重复审核重复发分。
   */
  async approvePraiseCard(cardId: string): Promise<PraiseCard[]> {
    const praises = await this.getPraiseCards();
    const card = praises.find(c => c.id === cardId);
    if (!card) throw new Error('夸夸卡不存在');
    if ((card.status || 'NORMAL') !== 'PENDING') throw new Error('该夸夸卡不在待审状态');
    if (!(card as any).pointSettled) {
      const senderId = card.sender?.id || '';
      const senderPoint = getPointFor(senderId);
      const senderFlows = getFlowsFor(senderId);
      const senderTasks = getTasksFor(senderId);
      const senderProfile = getProfileFor(senderId);
      const gift = Number(card.pointGift) || 0;
      if (senderPoint.balance < gift) {
        throw new Error(`赠送人积分不足（当前可用 ${senderPoint.balance} 分），无法发放`);
      }
      senderPoint.balance -= gift;
      senderPoint.totalSpent += gift;
      senderProfile.praiseSentCount += 1;
      senderFlows.unshift({
        id: `flow_${Date.now()}_appr`,
        userId: senderId, type: 'SPEND', amount: gift,
        reason: `向同事「${card.recipient?.name || ''}」发送【${card.valueTag}】文化感谢卡（审核通过）`,
        source: 'PRAISE_SENT', createdAt: new Date().toISOString()
      });
      advanceTasksByTrigger(senderTasks, 'PRAISE');
      setStored(userKey('point_v2', senderId), senderPoint);
      setStored(userKey('flows', senderId), senderFlows);
      setStored(userKey('tasks', senderId), senderTasks);
      setStored(userKey('profile', senderId), senderProfile);

      const matchedRecipient = getDirectoryMembers().find(
        m => m.name === (card.recipient?.name || '')
          || m.id === (card.recipient?.id || '')
          || m.empNo === (card.recipient?.id || '')
      );
      const recId = matchedRecipient?.id || card.recipient?.id || '';
      if (recId) {
        const recProfile = getProfileFor(recId);
        const recPoint = getPointFor(recId);
        const recFlows = getFlowsFor(recId);
        const recTasks = getTasksFor(recId);
        recProfile.praiseCount += 1;
        recPoint.balance += gift;
        recPoint.totalEarned += gift;
        recFlows.unshift({
          id: `flow_rec_${Date.now()}_appr`,
          userId: recId, type: 'EARN', amount: gift,
          reason: `收到来自「${card.sender?.name || ''}」的【${card.valueTag}】感谢卡赠礼（审核通过）`,
          source: 'PRAISE_RECEIVED', createdAt: new Date().toISOString()
        });
        advanceTasksByTrigger(recTasks, 'RECEIVE_PRAISE', recProfile.praiseCount);
        setStored(userKey('profile', recId), recProfile);
        setStored(userKey('point_v2', recId), recPoint);
        setStored(userKey('flows', recId), recFlows);
        setStored(userKey('tasks', recId), recTasks);
        pushNoticeFor(recId, {
          type: 'INTERACT',
          title: '收到新的文化感谢卡',
          content: `同事「${card.sender?.name || ''}」向你发送了一张【${card.valueTag}】感谢卡，并附赠 ${gift} 积分！`,
          targetUrl: '/community?tab=praise'
        });
      }
      awardExp(senderId, 'PRAISE_SENT', {
        refId: `praise_sent|${card.id}`,
        pair: `${senderId}->${recId}`,
        reason: `赠送夸夸卡给 ${card.recipient?.name || ''}`
      });
      if (recId) {
        awardExp(recId, 'PRAISE_RECEIVED', {
          refId: `praise_recv|${card.id}`,
          pair: `${senderId}->${recId}`,
          reason: `收到 ${card.sender?.name || ''} 的夸夸卡`
        });
      }
      (card as any).pointSettled = true;
      schedulePointsPush();
    }
    card.status = 'NORMAL';
    card.moderatedAt = new Date().toISOString();
    card.moderateNote = '审核通过';
    setStored(SHARED_KEYS.PRAISES, praises);
    return praises;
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

    // 先审后发的待审卡从未扣过分（pointSettled 未标记），删除时不能退分，
    // 否则赠送人凭空加分、接收人凭空扣分。只有「已结算」的卡删除才走退分。
    const neverSettled = prevStatus === 'PENDING' && !(card as any).pointSettled;
    // 删除 → 退分（只退一次）；从删除恢复 → 重新扣回，保证账目始终一致
    if (status === 'DELETED' && !card.pointRefunded && gift > 0 && !neverSettled) {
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

    // 2026-12-19：isLiked 按用户隔离；likesCount 全局共享
    const nowLiked = togglePraiseLikedByMe(activeUserId, cardId);
    card.likesCount = Math.max(0, card.likesCount + (nowLiked ? 1 : -1));
    // 只把全局字段写回共享快照；isLiked 是用户级，绝不写回（上面 praises 已被叠加展示值）
    const raw = getStored<PraiseCard[]>(SHARED_KEYS.PRAISES, INITIAL_PRAISE_CARDS);
    const rawCard = raw.find(c => c.id === cardId);
    if (rawCard) {
      rawCard.likesCount = card.likesCount;
      setStored(SHARED_KEYS.PRAISES, raw);
    }
    return { isLiked: nowLiked, likesCount: card.likesCount };
  },

  // 6. 每日任务
  /**
   * 2026-12-18 经验体系V2.5：文化故事/案例收录官方故事库 → 作者 +120 EXP / +50 积分（不限次数）。
   * authorName 按运行时目录成员姓名匹配（匹配不到不发放），按 storyId 幂等。
   */
  async awardStoryExp(authorName: string, storyId: string, storyTitle: string): Promise<{ granted: boolean; authorId?: string; grantedExp?: number; grantedPoints?: number }> {
    const name = String(authorName || '').trim();
    if (!name) return { granted: false };
    const m = getDirectoryMembers().find(x => x.name === name || x.id === name);
    if (!m) return { granted: false };
    const res = awardExp(m.id, 'STORY', {
      refId: `story|${storyId}`,
      reason: `文化故事入库：${storyTitle || '未命名故事'}`
    });
    return { granted: res.grantedExp > 0, authorId: m.id, grantedExp: res.grantedExp, grantedPoints: res.grantedPoints };
  },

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

  async updateMallItemServer(itemId: string, patch: Record<string, any>): Promise<MallItem[]> {
    const res = await fetch(`/api/admin/mall/items/${encodeURIComponent(itemId)}/meta`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${useUserStore().accessToken || ''}` },
      body: JSON.stringify(patch)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || '商品信息保存失败');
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
    setStored(userKey('point_v2', targetUserId), point);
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
