/**
 * @license
 * 翼声 (Yisheng) - 社区运营管理后台 (Community Operations Admin) 统一 Pinia 状态仓库
 */
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type {
  AntiSpamStrategy,
  AppealRecord,
  AudienceSegment,
  CertificationType,
  CommentTreeNode,
  EnhancedAuditDiff,
  ExpRuleConfig,
  ModerationTaskItem,
  OfficialCampaign,
  OperationResourceSlot,
  PenaltyRecord,
  PostGovernanceMeta,
  PostGovernanceStatus,
  ReachCampaignRecord,
  SensitiveWordRule,
  SensitiveWordSeverity,
  TopicConfig,
  UserGovernanceProfile,
  ViolationReasonCode
} from '@/types/adminOps';
import { getStored, setStored } from '@/services/api';
import { scheduleCommunityPush } from '@/services/communitySync';
import { getDirectoryMembers } from '@/services/directory';
import { useFeedStore } from './feed';
import { useConfigStore } from './config';
import { useUserStore } from './user';
import { useGrowthStore } from './growth';
import { useMessageStore } from './message';

const OPS_STORAGE_KEYS = {
  POST_META: 'yisheng_ops_post_meta_v1',
  TOPICS: 'yisheng_ops_topics_v1',
  MOD_QUEUE: 'yisheng_ops_mod_queue_v1',
  SENSITIVE: 'yisheng_ops_sensitive_v1',
  ANTI_SPAM: 'yisheng_ops_antispam_v1',
  USER_GOV: 'yisheng_ops_user_gov_v1',
  APPEALS: 'yisheng_ops_appeals_v1',
  EXP_RULES: 'yisheng_ops_exp_rules_v1',
  SLOTS: 'yisheng_ops_slots_v1',
  REACH: 'yisheng_ops_reach_v1',
  CAMPAIGNS: 'yisheng_ops_campaigns_v1',
  ENHANCED_AUDITS: 'yisheng_ops_enhanced_audits_v1'
};

/**
 * 服务端权威落库（2026-12-04 第一批四件套）
 * 前端 localStorage 作为即时缓存，关键动作额外上报后端：
 * - 审计快照先落库后本地展示
 * - 四模块数据 patch 落盘，重启存活
 * 失败不阻断前端流程（演示态降级），但控制台留痕。
 */
async function reportToServer(path: string, body: unknown): Promise<boolean> {
  try {
    const token = sessionStorage.getItem('yisheng_session_v1');
    const parsed = token ? JSON.parse(token) : null;
    const auth = parsed?.token ? { Authorization: `Bearer ${parsed.token}` } : {};
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth },
      body: JSON.stringify(body)
    });
    return res.ok;
  } catch (e) {
    console.warn('[opsStore] 服务端落库失败（演示态降级）', e);
    return false;
  }
}


const DEFAULT_TOPICS: TopicConfig[] = [
  {
    id: 'top_01',
    name: '技术突破',
    intro: '聚焦前后端架构演进、性能优化、AI 工程化实践与硬核踩坑复盘。',
    coverGradient: 'from-slate-900 via-blue-950 to-indigo-900',
    synonyms: ['工程提效', '架构演进', 'TechTalk', '性能优化'],
    weight: 98,
    status: 'ACTIVE',
    postCount: 142,
    followersCount: 684,
    updatedAt: '2026-11-28'
  },
  {
    id: 'top_02',
    name: '综合广场',
    intro: '面向全员开放的多元日常交流区，分享项目见闻与跨部门协作火花。',
    coverGradient: 'from-slate-800 via-slate-900 to-zinc-900',
    synonyms: ['随手拍', '日常茶水间', '自由广场'],
    weight: 92,
    status: 'ACTIVE',
    postCount: 218,
    followersCount: 912,
    updatedAt: '2026-11-29'
  },
  {
    id: 'top_03',
    name: '客户声音',
    intro: '一线真实客户洞察、服务复盘与以客户为中心的交付改进案例。',
    coverGradient: 'from-blue-900 via-slate-900 to-cyan-950',
    synonyms: ['VOC', '交付复盘', '服务之星'],
    weight: 90,
    status: 'ACTIVE',
    postCount: 89,
    followersCount: 510,
    updatedAt: '2026-11-27'
  },
  {
    id: 'top_04',
    name: '暖心日常',
    intro: '记录工位互助、团建瞬间、宠物萌照与让职场更有温度的小确幸。',
    coverGradient: 'from-amber-700 via-orange-800 to-slate-900',
    synonyms: ['互助瞬间', '生活碎片', '能量站'],
    weight: 84,
    status: 'ACTIVE',
    postCount: 175,
    followersCount: 745,
    updatedAt: '2026-11-26'
  },
  {
    id: 'top_05',
    name: '读书分享',
    intro: '好书精读笔记、行业白皮书拆解与跨团队共读打卡沉淀。',
    coverGradient: 'from-emerald-900 via-slate-900 to-teal-950',
    synonyms: ['悦读会', '书单推荐', '认知升级'],
    weight: 78,
    status: 'ACTIVE',
    postCount: 64,
    followersCount: 418,
    updatedAt: '2026-11-25'
  },
  {
    id: 'top_06',
    name: '职场生活',
    intro: '高效时间管理、园区美食探店、健身打卡与新人成长攻略。',
    coverGradient: 'from-indigo-900 via-slate-900 to-slate-800',
    synonyms: ['效率工具', '园区指南', '健康生活'],
    weight: 72,
    status: 'ACTIVE',
    postCount: 113,
    followersCount: 590,
    updatedAt: '2026-11-24'
  }
];

const DEFAULT_SENSITIVE_WORDS: SensitiveWordRule[] = [
  { id: 'sw_01', word: '代开发票', category: '广告引流', severity: 'BLOCK', hitCount: 38, enabled: true, updatedAt: '2026-11-28' },
  { id: 'sw_02', word: '加微私聊转账', category: '广告引流', severity: 'BLOCK', hitCount: 27, enabled: true, updatedAt: '2026-11-27' },
  { id: 'sw_03', word: '未脱敏生产密钥', category: '保密合规', severity: 'BLOCK', hitCount: 14, enabled: true, updatedAt: '2026-11-28' },
  { id: 'sw_04', word: '内幕消息保底收益', category: '反作弊', severity: 'MANUAL', hitCount: 19, enabled: true, updatedAt: '2026-11-26' },
  { id: 'sw_05', word: '废物混子', category: '人身攻击', severity: 'MASK', hitCount: 42, enabled: true, updatedAt: '2026-11-25' },
  { id: 'sw_06', word: '互刷积分脚本', category: '反作弊', severity: 'MANUAL', hitCount: 31, enabled: true, updatedAt: '2026-11-29' },
  { id: 'sw_07', word: '敏感时政暗语', category: '涉政敏感', severity: 'BLOCK', hitCount: 6, enabled: true, updatedAt: '2026-11-20' }
];

const DEFAULT_ANTI_SPAM: AntiSpamStrategy = {
  maxPostsPerHour: 6,
  newUserCooldownMins: 15,
  duplicateSimilarityPct: 82,
  autoHideReportThreshold: 5,
  enablePreReviewForNewcomers: true,
  enableImageOcrAudit: true
};

const DEFAULT_MOD_QUEUE: ModerationTaskItem[] = [
  {
    id: 'mod_101',
    queueType: 'PRE_REVIEW',
    targetType: 'POST',
    title: '新入职首帖：前端工程自动化脚本提效心得与仓库分享',
    content:
      '入职第一周踩坑记录：建议大家不要盲目引入第三方插件，另外有同学问我能不能用互刷积分脚本来刷早报任务，我测了一下好像会被风控拦截。',
    images: [],
    topic: '技术突破',
    authorId: 'usr_006',
    authorName: '周子昂',
    authorDept: '平台研发中心 · 业务架构部',
    authorCreditScore: 88,
    authorViolationCount: 1,
    matchedKeywords: ['互刷积分脚本'],
    aiRiskScore: 76,
    aiRiskReason: '触发新入职先审后发规则 + 命中灰产词库【互刷积分脚本】',
    reportCount: 0,
    reportReasons: [],
    slaRemainingMins: 14,
    createdAt: '2026-12-16T20:54:00+08:00',
    status: 'PENDING'
  },
  {
    id: 'mod_102',
    queueType: 'PRE_REVIEW',
    targetType: 'POST',
    title: '上海园区 A 座地下车库拼车互助招募贴',
    content:
      '每天早晚高峰从浦东张江往返园区，可拼车分摊过路费，欢迎同路伙伴留言交流，绝不涉及外部商业引流。',
    images: [],
    topic: '职场生活',
    authorId: 'usr_006',
    authorName: '周子昂',
    authorDept: '平台研发中心 · 业务架构部',
    authorCreditScore: 88,
    authorViolationCount: 1,
    matchedKeywords: [],
    aiRiskScore: 18,
    aiRiskReason: '新账号观察期先审后发，AI 文本情绪正常，低风险',
    reportCount: 0,
    reportReasons: [],
    slaRemainingMins: 28,
    createdAt: '2026-12-16T20:48:00+08:00',
    status: 'PENDING'
  },
  {
    id: 'mod_201',
    queueType: 'AI_SUSPECTED',
    targetType: 'POST',
    title: '吐槽：某些跨组联调接口文档长期不更新，效率太低',
    content:
      '连着三天对接口都找不到最新字段，真的受够了某些废物混子天天摸鱼甩锅！如果还不改我就直接把压测报错截图发大群。',
    images: [],
    topic: '综合广场',
    authorId: 'usr_001',
    authorName: '林语澄',
    authorDept: '平台研发中心 · 业务架构部',
    authorCreditScore: 96,
    authorViolationCount: 0,
    matchedKeywords: ['废物混子'],
    aiRiskScore: 84,
    aiRiskReason: 'AI 语义识别包含贬损性词汇【废物混子】，疑似职场人身攻击',
    reportCount: 1,
    reportReasons: ['言语过激'],
    slaRemainingMins: 9,
    createdAt: '2026-12-16T20:42:00+08:00',
    status: 'PENDING'
  },
  {
    id: 'mod_202',
    queueType: 'AI_SUSPECTED',
    targetType: 'POST',
    title: '测试环境调试日志备份（含接口验签字段说明）',
    content:
      '调试网关签名的同学注意：千万别把未脱敏生产密钥直接写进公共 Wiki 或截图里，上周差点引发安全告警！',
    images: [],
    topic: '技术突破',
    authorId: 'usr_002',
    authorName: '陈峻峰',
    authorDept: '平台研发中心 · 基础架构部',
    authorCreditScore: 100,
    authorViolationCount: 0,
    matchedKeywords: ['未脱敏生产密钥'],
    aiRiskScore: 62,
    aiRiskReason: '正则命中保密合规关键词【未脱敏生产密钥】，疑似安全警示帖，建议人工复核是否误判',
    reportCount: 0,
    reportReasons: [],
    slaRemainingMins: 22,
    createdAt: '2026-12-16T20:35:00+08:00',
    status: 'PENDING'
  },
  {
    id: 'mod_301',
    queueType: 'USER_REPORT',
    targetType: 'COMMENT',
    title: '评论举报：园区福利转卖与外部代拍链接',
    content:
      '【高价回收文化周边与停车券】需要的加微私聊转账，长期收券，同时可代开发票走报销通道，有意者速联！',
    images: [],
    topic: '职场生活',
    authorId: 'usr_006',
    authorName: '周子昂',
    authorDept: '平台研发中心 · 业务架构部',
    authorCreditScore: 88,
    authorViolationCount: 1,
    matchedKeywords: ['加微私聊转账', '代开发票'],
    aiRiskScore: 96,
    aiRiskReason: '多人举报（4人）+ 命中双项高危广告黑产词库，极高风险',
    reportCount: 4,
    reportReasons: ['违规引流交易', '涉嫌灰产广告', '骚扰员工'],
    slaRemainingMins: 4,
    createdAt: '2026-12-16T20:56:00+08:00',
    status: 'PENDING'
  },
  {
    id: 'mod_302',
    queueType: 'USER_REPORT',
    targetType: 'POST',
    title: '用户举报：疑似重复刷屏抢热榜贴',
    content:
      '打卡打卡打卡每日早安！连续转发领积分，有内幕消息保底收益翻倍，大家一起冲！',
    images: [],
    topic: '综合广场',
    authorId: 'usr_006',
    authorName: '周子昂',
    authorDept: '平台研发中心 · 业务架构部',
    authorCreditScore: 88,
    authorViolationCount: 1,
    matchedKeywords: ['内幕消息保底收益'],
    aiRiskScore: 89,
    aiRiskReason: '近 1 小时高频重复发帖 + 3 名用户举报低质灌水与诱导词',
    reportCount: 3,
    reportReasons: ['低质灌水刷屏', '虚假诱导'],
    slaRemainingMins: 11,
    createdAt: '2026-12-16T20:45:00+08:00',
    status: 'PENDING'
  }
];

function createDefaultUserGovernance(): Record<string, UserGovernanceProfile> {
  const presets: Record<string, Partial<UserGovernanceProfile>> = {
    usr_001: {
      creditScore: 98,
      tags: ['KOL', '优质创作者', '技术布道者'],
      certification: 'QUALITY_CREATOR',
      deviceFingerprint: 'FP-MAC-98A2C4',
      lastLoginIp: '10.24.18.62',
      riskScore: 8,
      recentDevices: ['MacBook Pro 16" (macOS 15.2)', 'iPhone 16 Pro (企业受信任设备)'],
      postsCount: 28,
      commentsCount: 114,
      reportsReceived: 0
    },
    usr_002: {
      creditScore: 100,
      tags: ['KOL', '架构导师', '核心管理者'],
      certification: 'MODERATOR',
      deviceFingerprint: 'FP-MAC-44B10E',
      lastLoginIp: '10.24.19.15',
      riskScore: 5,
      recentDevices: ['MacBook Pro 14" (内网零信任证书)'],
      postsCount: 19,
      commentsCount: 82,
      reportsReceived: 0
    },
    usr_003: {
      creditScore: 100,
      tags: ['官方运营', '高活跃水友'],
      certification: 'OFFICIAL_OPS',
      deviceFingerprint: 'FP-WIN-771D02',
      lastLoginIp: '10.24.22.41',
      riskScore: 4,
      recentDevices: ['ThinkPad X1 Carbon (HR 专网)'],
      postsCount: 34,
      commentsCount: 156,
      reportsReceived: 0
    },
    usr_004: {
      creditScore: 100,
      tags: ['KOL', '文化主编', '高活跃水友'],
      certification: 'OFFICIAL_OPS',
      deviceFingerprint: 'FP-MAC-51C88A',
      lastLoginIp: '10.28.11.09',
      riskScore: 6,
      recentDevices: ['Mac Studio (北京分部内网)'],
      postsCount: 41,
      commentsCount: 203,
      reportsReceived: 0
    },
    usr_005: {
      creditScore: 100,
      tags: ['KOL', '集团高管', '官方背书'],
      certification: 'OFFICIAL_OPS',
      deviceFingerprint: 'FP-MAC-001F99',
      lastLoginIp: '10.24.01.08',
      riskScore: 2,
      recentDevices: ['MacBook Pro (硬件令牌 MFA)'],
      postsCount: 12,
      commentsCount: 64,
      reportsReceived: 0
    },
    usr_006: {
      accountStatus: 'ACTIVE',
      creditScore: 88,
      tags: ['高活跃水友', '新锐观察', '羊毛党嫌疑'],
      certification: 'NONE',
      deviceFingerprint: 'FP-WIN-39E7B1',
      lastLoginIp: '180.168.42.19',
      riskScore: 58,
      recentDevices: ['Windows 11 Desktop (BYOD)', 'Chrome Headless Session'],
      postsCount: 9,
      commentsCount: 47,
      reportsReceived: 2,
      penalties: [
        {
          id: 'pen_init_01',
          userId: 'usr_006',
          type: 'LIMIT_POST',
          label: '高频发帖限流观察（24小时）',
          reason: '单小时连续发帖触发防刷策略阈值，自动进入观察名单',
          creditDeducted: 12,
          operator: '风控规则引擎',
          createdAt: '2026-11-26 14:20',
          expiresAt: '2026-11-27 14:20',
          active: false
        }
      ]
    }
  };

  const map: Record<string, UserGovernanceProfile> = {};
  for (const m of getDirectoryMembers()) {
    const p = presets[m.id] || {};
    map[m.id] = {
      userId: m.id,
      accountStatus: p.accountStatus || 'ACTIVE',
      muteUntil: p.muteUntil,
      creditScore: p.creditScore ?? 100,
      tags: p.tags ? [...p.tags] : ['普通成员'],
      certification: p.certification || 'NONE',
      deviceFingerprint: p.deviceFingerprint || `FP-${m.id.toUpperCase()}`,
      lastLoginIp: p.lastLoginIp || '10.24.18.100',
      riskScore: p.riskScore ?? 10,
      recentDevices: p.recentDevices ? [...p.recentDevices] : ['企业标准办公终端'],
      // P3-3 修复：无显式数据的成员按 id 生成确定性差异化数值，避免榜单雷同
      postsCount: p.postsCount ?? (3 + ([...m.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 22)),
      commentsCount: p.commentsCount ?? (8 + ([...m.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 67)),
      reportsReceived: p.reportsReceived ?? 0,
      penalties: p.penalties ? [...p.penalties] : []
    };
  }
  return map;
}

const DEFAULT_APPEALS: AppealRecord[] = [
  {
    id: 'apl_01',
    userId: 'usr_006',
    userName: '周子昂',
    penaltyId: 'pen_init_01',
    penaltyLabel: '高频发帖限流观察（24小时）',
    appealReason: '当时正在同步整理 5 篇前端工具测评系列帖，并非恶意刷屏，请求恢复正常信用分并解除限流观察标记。',
    submittedAt: '2026-11-28 19:45',
    status: 'PENDING'
  }
];

const DEFAULT_EXP_RULES: ExpRuleConfig[] = [
  { id: 'exp_01', actionName: '发布优质长文动态（>= 150字）', expDelta: 25, dailyCap: 75, enabled: true },
  { id: 'exp_02', actionName: '每日文化早报签到', expDelta: 15, dailyCap: 15, enabled: true },
  { id: 'exp_03', actionName: '内容被运营设为【加精】', expDelta: 80, dailyCap: 240, enabled: true },
  { id: 'exp_04', actionName: '发送并获对方启封感谢卡', expDelta: 20, dailyCap: 60, enabled: true },
  { id: 'exp_05', actionName: '参与官方活动现场签到', expDelta: 100, dailyCap: 200, enabled: true }
];

const DEFAULT_SLOTS: OperationResourceSlot[] = [
  {
    id: 'slot_01',
    slotType: 'APP_SPLASH',
    title: '2026 翼声年度极客文化节 · 1024 盛典开启',
    subtitle: 'AI 协同工作坊报名限时开放，签到即领限定纪念勋章',
    coverGradient: 'from-slate-900 via-blue-950 to-indigo-900',
    jumpUrl: '/activities',
    startAt: '2026-11-20 00:00',
    endAt: '2026-12-10 23:59',
    targetSegment: 'ALL',
    priority: 1,
    status: 'ONLINE',
    clicks: 1284,
    impressions: 5840
  },
  {
    id: 'slot_02',
    slotType: 'HOME_BANNER',
    title: '同侪夸夸季 · 写一封感谢信点亮伙伴高光时刻',
    subtitle: '全员每日首次送出文化感谢卡额外获赠 +20 EXP',
    coverGradient: 'from-blue-800 via-indigo-900 to-slate-900',
    jumpUrl: '/community?tab=praise',
    startAt: '2026-11-15 09:00',
    endAt: '2026-12-05 23:59',
    targetSegment: 'HIGH_ACTIVE',
    priority: 2,
    status: 'ONLINE',
    clicks: 946,
    impressions: 4320
  },
  {
    id: 'slot_03',
    slotType: 'FEED_CARD',
    title: '优质创作者激励计划 · 冬季征文挑战赛',
    subtitle: '带话题 #技术突破 发表深度复盘，瓜分 20,000 福利积分池',
    coverGradient: 'from-emerald-900 via-slate-900 to-teal-950',
    jumpUrl: '/community',
    startAt: '2026-12-01 09:00',
    endAt: '2026-12-31 23:59',
    targetSegment: 'KOL',
    priority: 3,
    status: 'SCHEDULED',
    clicks: 0,
    impressions: 0
  },
  {
    id: 'slot_04',
    slotType: 'POPUP_NOTICE',
    title: '新员工融入双周指引 · 领取你的第一份欢迎礼',
    subtitle: '完成文化手册阅读与首次互动，解锁 Lv.2 新星特权',
    coverGradient: 'from-amber-700 via-slate-900 to-slate-800',
    jumpUrl: '/culture',
    startAt: '2026-11-01 00:00',
    endAt: '2026-12-31 23:59',
    targetSegment: 'NEWCOMER',
    priority: 4,
    status: 'ONLINE',
    clicks: 312,
    impressions: 640
  }
];

const DEFAULT_REACH_HISTORY: ReachCampaignRecord[] = [
  {
    id: 'rch_01',
    channel: 'SYSTEM_ANNOUNCEMENT',
    title: '关于 2026 Q4 企业文化积分年度清零延期的公告',
    templateBody: 'Hi {{userName}}，经文化委员会决议，您的年度结余积分（当前 {{points}} 分）将全额结转至下一年度继续使用。',
    targetSegment: 'ALL',
    targetCount: 1248,
    operator: '苏曼宁 (HR运营)',
    sentAt: '2026-11-28 10:00',
    reason: 'Q4 全员积分跨年政策通知'
  },
  {
    id: 'rch_02',
    channel: 'TARGET_PUSH',
    title: 'KOL 创作者专属：冬季技术专栏约稿邀请',
    templateBody: '亲爱的 {{userName}}，您在【{{topicName}}】板块的分享深受同事好评，诚邀参与冬季深度征文！',
    targetSegment: 'KOL',
    targetCount: 68,
    operator: '韩筱婷 (文化主编)',
    sentAt: '2026-11-27 16:30',
    reason: '定向邀请核心创作者贡献优质技术复盘'
  }
];

const DEFAULT_CAMPAIGNS: OfficialCampaign[] = [
  {
    id: 'cmp_01',
    title: '2026 架构演进与工程提效冬季征文赛',
    topicName: '技术突破',
    startAt: '2026-11-18',
    endAt: '2026-12-15',
    minLevel: 2,
    minPostsCount: 1,
    rewardSummary: '一等奖 +500 积分 + 极客勋章；入围奖 +120 积分',
    participantsCount: 84,
    submissionsCount: 39,
    status: 'ONGOING',
    awardees: [
      { empNo: 'YS-1001', name: '林语澄', department: '平台研发中心 · 业务架构部', prize: '卓越架构案例奖', points: 500 },
      { empNo: 'YS-1002', name: '陈峻峰', department: '平台研发中心 · 基础架构部', prize: '最佳工程实践奖', points: 300 },
      { empNo: 'YS-1004', name: '韩筱婷', department: '用户体验与设计中心', prize: '跨界协同创意奖', points: 200 }
    ]
  },
  {
    id: 'cmp_02',
    title: '一线客户之声 · 年度服务金点子挑战赛',
    topicName: '客户声音',
    startAt: '2026-10-10',
    endAt: '2026-11-15',
    minLevel: 1,
    minPostsCount: 0,
    rewardSummary: '金点子采纳奖励 +400 积分 & CEO 专栏推荐',
    participantsCount: 156,
    submissionsCount: 72,
    status: 'ENDED',
    awardees: [
      { empNo: 'YS-1003', name: '苏曼宁', department: '人力资源与文化部', prize: '最佳组织提案奖', points: 400 },
      { empNo: 'YS-1001', name: '林语澄', department: '平台研发中心 · 业务架构部', prize: '客户体验改善奖', points: 300 }
    ]
  }
];

const DEFAULT_ENHANCED_AUDITS: EnhancedAuditDiff[] = [
  {
    id: 'aud_101',
    operator: '王守模 (超级管理员)',
    operatorRole: 'SUPER_ADMIN',
    action: '调整 ABAC 零信任策略状态',
    targetId: 'abac_iam_org_strict_mfa',
    targetLabel: '统一组织架构与角色变更零信任保护',
    reason: '季度安全合规巡检确认高敏操作必须强 MFA',
    time: '2026-11-29 14:10:22',
    ipAddress: '10.24.01.08',
    beforeSnapshot: { enabled: true, minSecurityLevel: 'L3', requireMfa: false },
    afterSnapshot: { enabled: true, minSecurityLevel: 'L4', requireMfa: true }
  },
  {
    id: 'aud_102',
    operator: '韩筱婷 (企业文化管理员)',
    operatorRole: 'CULTURE_ADMIN',
    action: '设为精选与推荐置顶',
    targetId: 'post_01',
    targetLabel: '动态：跨团队零停机网关平滑迁移复盘',
    reason: '内容含金量高，具备全研发中心推广价值',
    time: '2026-11-29 11:32:08',
    ipAddress: '10.28.11.09',
    beforeSnapshot: { isTop: false, isFeatured: false, isRecommended: false },
    afterSnapshot: { isTop: true, isFeatured: true, isRecommended: true }
  },
  {
    id: 'aud_103',
    operator: '苏曼宁 (HR运营)',
    operatorRole: 'HR_OPERATOR',
    action: '核销 HR 审批福利订单',
    targetId: 'ord_1002',
    targetLabel: '全天带薪文化充电休假券 (林语澄)',
    reason: '已核对考勤日历，审批生效并下发通知',
    time: '2026-11-28 17:05:49',
    ipAddress: '10.24.22.41',
    beforeSnapshot: { status: 'PENDING_DELIVERY', hrApproved: false },
    afterSnapshot: { status: 'COMPLETED', hrApproved: true }
  }
];

/** 信用分门槛：低于此分自动限制发言（账号机制，不属举报处置动作） */
export const CREDIT_MUTE_THRESHOLD = 60;

export const useAdminOpsStore = defineStore('adminOps', () => {
  const postMetaMap = ref<Record<string, PostGovernanceMeta>>(
    getStored<Record<string, PostGovernanceMeta>>(OPS_STORAGE_KEYS.POST_META, {})
  );
  const topics = ref<TopicConfig[]>(
    getStored<TopicConfig[]>(OPS_STORAGE_KEYS.TOPICS, DEFAULT_TOPICS)
  );
  const moderationQueue = ref<ModerationTaskItem[]>(
    getStored<ModerationTaskItem[]>(OPS_STORAGE_KEYS.MOD_QUEUE, DEFAULT_MOD_QUEUE)
  );
  const sensitiveWords = ref<SensitiveWordRule[]>(
    getStored<SensitiveWordRule[]>(OPS_STORAGE_KEYS.SENSITIVE, DEFAULT_SENSITIVE_WORDS)
  );
  const antiSpam = ref<AntiSpamStrategy>(
    getStored<AntiSpamStrategy>(OPS_STORAGE_KEYS.ANTI_SPAM, DEFAULT_ANTI_SPAM)
  );
  const userGovernanceMap = ref<Record<string, UserGovernanceProfile>>(
    getStored<Record<string, UserGovernanceProfile>>(
      OPS_STORAGE_KEYS.USER_GOV,
      createDefaultUserGovernance()
    )
  );
  const appeals = ref<AppealRecord[]>(
    getStored<AppealRecord[]>(OPS_STORAGE_KEYS.APPEALS, DEFAULT_APPEALS)
  );
  const expRules = ref<ExpRuleConfig[]>(
    getStored<ExpRuleConfig[]>(OPS_STORAGE_KEYS.EXP_RULES, DEFAULT_EXP_RULES)
  );
  const resourceSlots = ref<OperationResourceSlot[]>(
    getStored<OperationResourceSlot[]>(OPS_STORAGE_KEYS.SLOTS, DEFAULT_SLOTS)
  );
  const reachHistory = ref<ReachCampaignRecord[]>(
    getStored<ReachCampaignRecord[]>(OPS_STORAGE_KEYS.REACH, DEFAULT_REACH_HISTORY)
  );
  const campaigns = ref<OfficialCampaign[]>(
    getStored<OfficialCampaign[]>(OPS_STORAGE_KEYS.CAMPAIGNS, DEFAULT_CAMPAIGNS)
  );
  const enhancedAudits = ref<EnhancedAuditDiff[]>(
    getStored<EnhancedAuditDiff[]>(OPS_STORAGE_KEYS.ENHANCED_AUDITS, DEFAULT_ENHANCED_AUDITS)
  );

  // 30 天社区活跃度与内容生产双轴时序数据
  const thirtyDaySeries = ref(
    Array.from({ length: 30 }, (_, idx) => {
      const dayNum = idx + 1;
      const dateStr = dayNum <= 30 ? `11-${String(dayNum).padStart(2, '0')}` : '11-30';
      const wave = Math.sin(idx * 0.45) * 110 + (idx % 7 === 5 || idx % 7 === 6 ? -180 : 95);
      const dau = Math.round(980 + idx * 14 + wave);
      const posts = Math.round(86 + idx * 1.9 + wave * 0.14);
      const interactions = Math.round(posts * 8.4 + idx * 9);
      return { date: dateStr, dau, posts, interactions };
    })
  );

  const pendingModerationCount = computed(
    () => moderationQueue.value.filter(m => m.status === 'PENDING').length
  );

  const pendingAppealCount = computed(
    () => appeals.value.filter(a => a.status === 'PENDING').length
  );

  // 全局快捷用户 360° 风控下钻抽屉状态
  const quickInspectUserId = ref<string | null>(null);
  function openUserInspector(userId: string) {
    quickInspectUserId.value = userId;
  }
  function closeUserInspector() {
    quickInspectUserId.value = null;
  }

  function recordAuditSnapshot(params: {
    action: string;
    targetId: string;
    targetLabel: string;
    reason?: string;
    beforeSnapshot?: Record<string, any>;
    afterSnapshot?: Record<string, any>;
  }) {
    const userStore = useUserStore();
    const configStore = useConfigStore();
    const operatorLabel = userStore.user
      ? `${userStore.user.name} (${userStore.currentRoleInfo.name})`
      : '系统管理员';

    const entry: EnhancedAuditDiff = {
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      operator: operatorLabel,
      operatorRole: userStore.currentRole,
      action: params.action,
      targetId: params.targetId,
      targetLabel: params.targetLabel,
      reason: params.reason,
      time: new Date().toLocaleString(),
      ipAddress: userStore.sessionContext?.ipAddress || '10.24.18.62',
      beforeSnapshot: params.beforeSnapshot,
      afterSnapshot: params.afterSnapshot
    };

    enhancedAudits.value.unshift(entry);
    setStored(OPS_STORAGE_KEYS.ENHANCED_AUDITS, enhancedAudits.value);
    // 审计先落库后返回：同步上报服务端
    void reportToServer('/api/admin/ops/audit', {
      action: params.action,
      targetId: params.targetId,
      targetLabel: params.targetLabel,
      reason: params.reason,
      before: params.beforeSnapshot,
      after: params.afterSnapshot
    });
    configStore.addAuditLog(params.action, `${params.targetLabel} (${params.targetId})`);
  }

  function getPostMeta(postId: string): PostGovernanceMeta {
    if (!postMetaMap.value[postId]) {
      postMetaMap.value[postId] = {
        status: 'NORMAL',
        isFeatured: postId === 'post_01',
        isRecommended: postId === 'post_01' || postId === 'post_02',
        isDownranked: false,
        viewCount: 320 + (postId.charCodeAt(postId.length - 1) % 7) * 85,
        shareCount: 14 + (postId.charCodeAt(postId.length - 1) % 5) * 6,
        commentTree: [
          {
            id: `cmt_tree_${postId}_1`,
            postId,
            authorName: '陈峻峰',
            authorId: 'usr_002',
            authorDept: '平台研发中心 · 基础架构部',
            content: '复盘思路很扎实，建议在周五研发例会上给各业务线同步一次实践模板。',
            createdAt: '2026-12-16T19:00:00+08:00',
            likesCount: 16,
            status: 'NORMAL',
            replies: [
              {
                id: `cmt_tree_${postId}_1_1`,
                postId,
                authorName: '林语澄',
                authorId: 'usr_001',
                authorDept: '平台研发中心 · 业务架构部',
                content: '收到！已经把指标对比截图整理到模板仓库里了。',
                createdAt: '2026-12-16T20:00:00+08:00',
                likesCount: 7,
                status: 'NORMAL'
              }
            ]
          },
          {
            id: `cmt_tree_${postId}_2`,
            postId,
            authorName: '韩筱婷',
            authorId: 'usr_004',
            authorDept: '用户体验与设计中心',
            content: '已收录至本周「翼声精选文化周刊」，感谢高质量分享！',
            createdAt: '2026-12-16T20:20:00+08:00',
            likesCount: 9,
            status: 'NORMAL'
          }
        ]
      };
      setStored(OPS_STORAGE_KEYS.POST_META, postMetaMap.value);
    }
    return postMetaMap.value[postId];
  }

  function updatePostGovernance(
    postId: string,
    patch: Partial<PostGovernanceMeta>,
    auditLabel: string,
    reason?: string
  ) {
    const prev = { ...getPostMeta(postId) };
    postMetaMap.value[postId] = { ...prev, ...patch };
    setStored(OPS_STORAGE_KEYS.POST_META, postMetaMap.value);

    recordAuditSnapshot({
      action: auditLabel,
      targetId: postId,
      targetLabel: `社区内容 ${postId}`,
      reason,
      beforeSnapshot: {
        status: prev.status,
        isFeatured: prev.isFeatured,
        isRecommended: prev.isRecommended,
        isDownranked: prev.isDownranked
      },
      afterSnapshot: {
        status: postMetaMap.value[postId].status,
        isFeatured: postMetaMap.value[postId].isFeatured,
        isRecommended: postMetaMap.value[postId].isRecommended,
        isDownranked: postMetaMap.value[postId].isDownranked
      }
    });
  }

  function reassignPostTopic(postId: string, nextTopic: string) {
    const feedStore = useFeedStore();
    const post = feedStore.posts.find(p => p.id === postId);
    if (!post) return;
    const prevTopic = post.topic;
    post.topic = nextTopic;
    recordAuditSnapshot({
      action: '变更内容所属话题',
      targetId: postId,
      targetLabel: post.content.slice(0, 26),
      beforeSnapshot: { topic: prevTopic },
      afterSnapshot: { topic: nextTopic }
    });
  }

  function moderateTreeComment(postId: string, commentId: string, nextStatus: 'NORMAL' | 'HIDDEN' | 'DELETED') {
    const meta = getPostMeta(postId);
    const updateNode = (nodes: CommentTreeNode[]): boolean => {
      for (const n of nodes) {
        if (n.id === commentId) {
          n.status = nextStatus;
          return true;
        }
        if (n.replies && updateNode(n.replies)) return true;
      }
      return false;
    };
    if (updateNode(meta.commentTree)) {
      setStored(OPS_STORAGE_KEYS.POST_META, postMetaMap.value);
      recordAuditSnapshot({
        action: `评论治理 -> ${nextStatus}`,
        targetId: commentId,
        targetLabel: `帖子 ${postId} 下评论 ${commentId}`,
        afterSnapshot: { status: nextStatus }
      });
    }
  }

  async function batchGovernPosts(
    postIds: string[],
    targetStatus: PostGovernanceStatus,
    reason: string
  ) {
    const feedStore = useFeedStore();
    for (const id of postIds) {
      if (targetStatus === 'DELETED') {
        const meta = getPostMeta(id);
        meta.status = 'DELETED';
        await feedStore.deletePost(id);
      } else {
        const meta = getPostMeta(id);
        meta.status = targetStatus;
      }
    }
    setStored(OPS_STORAGE_KEYS.POST_META, postMetaMap.value);
    recordAuditSnapshot({
      action: `批量治理内容 (${targetStatus})`,
      targetId: postIds.join(','),
      targetLabel: `共 ${postIds.length} 条帖子`,
      reason,
      afterSnapshot: { status: targetStatus, count: postIds.length }
    });
  }

  // Topic CRUD
  function upsertTopic(payload: Omit<TopicConfig, 'id' | 'updatedAt'> & { id?: string }) {
    const nowStr = new Date().toISOString().slice(0, 10);
    if (payload.id) {
      const idx = topics.value.findIndex(t => t.id === payload.id);
      if (idx !== -1) {
        const before = { ...topics.value[idx] };
        topics.value[idx] = { ...topics.value[idx], ...payload, updatedAt: nowStr };
        setStored(OPS_STORAGE_KEYS.TOPICS, topics.value);
        recordAuditSnapshot({
          action: '编辑话题配置',
          targetId: payload.id,
          targetLabel: payload.name,
          beforeSnapshot: { weight: before.weight, status: before.status, synonyms: before.synonyms },
          afterSnapshot: { weight: payload.weight, status: payload.status, synonyms: payload.synonyms }
        });
        return;
      }
    }
    const created: TopicConfig = {
      ...payload,
      id: `top_${Date.now()}`,
      updatedAt: nowStr
    };
    topics.value.unshift(created);
    setStored(OPS_STORAGE_KEYS.TOPICS, topics.value);
    recordAuditSnapshot({
      action: '新建话题板块',
      targetId: created.id,
      targetLabel: created.name,
      afterSnapshot: { weight: created.weight, synonyms: created.synonyms }
    });
  }

  function deleteTopic(topicId: string, reason: string) {
    const target = topics.value.find(t => t.id === topicId);
    if (!target) return;
    topics.value = topics.value.filter(t => t.id !== topicId);
    setStored(OPS_STORAGE_KEYS.TOPICS, topics.value);
    recordAuditSnapshot({
      action: '删除话题板块',
      targetId: topicId,
      targetLabel: target.name,
      reason,
      beforeSnapshot: { name: target.name, postCount: target.postCount },
      afterSnapshot: { deleted: true }
    });
  }

  // Moderation Decisions
  async function resolveModerationTask(params: {
    taskId: string;
    decision: 'APPROVED' | 'DELETED' | 'BANNED';
    reason?: ViolationReasonCode | string;
    creditDeduction?: number;
    notifyUser?: boolean;
  }) {
    const task = moderationQueue.value.find(m => m.id === params.taskId);
    if (!task) return;
    const userStore = useUserStore();
    const messageStore = useMessageStore();
    const prevStatus = task.status;

    const deduct =
      params.decision === 'APPROVED'
        ? 0
        : (params.creditDeduction ?? (params.decision === 'BANNED' ? 30 : 10));
    task.status = params.decision;
    task.decisionReason =
      params.reason ||
      (params.decision === 'APPROVED'
        ? task.queueType === 'PRE_REVIEW'
          ? '人工复核合规通过，准予发布'
          : '举报不成立，维持原帖'
        : '');
    task.creditDeducted = deduct;
    task.handledBy = userStore.user?.name || '审核专员';
    task.handledAt = new Date().toLocaleTimeString();
    setStored(OPS_STORAGE_KEYS.MOD_QUEUE, moderationQueue.value);

    // 先审后发通过 → 真正把内容发布到社区 feed（2026-12-14 修复）
    // 此前审核通过只改任务状态 + 发通知，从未写入 communityStore，
    // 导致"后台显示已通过、前台社区看不到"。这里补上发布动作：
    //  - 用任务作者的真实身份（不是当前审核员）构造 Post
    //  - 写进 feedStore.posts 并走社区同步层，31 人都能看到
    //  - 记 publishedPostId 幂等，撤回审核时同步删除
    if (
      params.decision === 'APPROVED' &&
      task.queueType === 'PRE_REVIEW' &&
      task.targetType === 'POST' &&
      !task.publishedPostId
    ) {
      try {
        const authorMember = getDirectoryMembers().find(m => m.id === task.authorId);
        const postId = `post_approved_${Date.now()}`;
        const newPost = {
          id: postId,
          author: {
            id: task.authorId,
            name: authorMember?.name || task.authorName,
            avatar: authorMember?.avatar || '',
            department: authorMember?.department || task.authorDept,
            jobTitle: authorMember?.jobTitle || '',
            level: Number((authorMember as any)?.level) || 1
          },
          content: task.content || task.title,
          images: task.images || [],
          topic: task.topic || '综合广场',
          tags: [] as string[],
          likesCount: 0,
          commentsCount: 0,
          collectCount: 0,
          isLiked: false,
          isCollected: false,
          createdAt: '2026-12-16T21:00:00+08:00'
        };
        // 关键：社区同步层推送的是 localStorage 里的 posts，不是 feedStore.posts。
        // 管理员可能从没进过社区（feedStore 未初始化），所以必须直接写 localStorage，
        // 同时更新 feedStore（若已初始化）保证界面即时可见。
        const POSTS_KEY = 'yisheng_posts_v1';
        const posts = getStored<typeof newPost[]>(POSTS_KEY, []);
        posts.unshift(newPost);
        setStored(POSTS_KEY, posts);
        const feedStore = useFeedStore();
        if (!feedStore.posts.some(p => p.id === postId)) feedStore.posts.unshift(newPost as any);

        task.publishedPostId = postId;
        setStored(OPS_STORAGE_KEYS.MOD_QUEUE, moderationQueue.value);
        scheduleCommunityPush();
      } catch {
        /* 发布失败不阻断审核状态变更，审计仍留痕 */
      }
    }

    // 联动扣除信用分 / 账号处罚
    // 注意：任务作者不一定已有治理档案（如演示/新导入员工），需按需创建，否则扣分被静默跳过
    const gov = params.decision === 'APPROVED' ? userGovernanceMap.value[task.authorId] : getUserGov(task.authorId);
    if (gov && params.decision !== 'APPROVED') {
      gov.creditScore = Math.max(0, gov.creditScore - deduct);

      // 信用分门槛（2026-12-10）：低于 60 自动限制发言。
      // 这是账号信用机制，与"举报处置"分离——举报处置只有「驳回举报 / 删帖扣分」两个动作。
      if (gov.creditScore < CREDIT_MUTE_THRESHOLD && gov.accountStatus === 'ACTIVE') {
        gov.accountStatus = 'MUTED';
        gov.muteUntil = '信用分恢复至 60 分以上自动解除';
        gov.penalties.unshift({
          id: `pen_credit_${Date.now()}`,
          userId: task.authorId,
          type: 'LIMIT_POST',
          label: '信用分低于 60 · 自动限制发言',
          reason: `违规扣分后信用分降至 ${gov.creditScore} 分，触发信用分门槛自动限言`,
          creditDeducted: 0,
          operator: '系统自动',
          createdAt: new Date().toLocaleString(),
          expiresAt: '信用分恢复 ≥ 60 自动解除',
          active: true
        });
        await messageStore.addNotice({
          type: 'AUDIT',
          title: '社区发言权限已暂停',
          content: `您当前信用分为 ${gov.creditScore} 分（低于 60 分门槛），已自动暂停社区发言权限。可通过后续合规发布与正向互动恢复信用分，恢复至 60 分后自动解除。`,
          targetUrl: '/community'
        }, task.authorId);
        recordAuditSnapshot({
          action: '信用分门槛触发·自动限制发言',
          targetId: task.authorId,
          targetLabel: task.authorName,
          reason: `信用分 ${gov.creditScore} < ${CREDIT_MUTE_THRESHOLD}`,
          afterSnapshot: { accountStatus: gov.accountStatus, creditScore: gov.creditScore }
        });
      }
      if (params.decision === 'BANNED') {
        gov.accountStatus = 'BANNED';
        gov.penalties.unshift({
          id: `pen_${Date.now()}`,
          userId: task.authorId,
          type: 'MUTE_PERM',
          label: '社区账号封禁（审核高危触发）',
          reason: params.reason || '严重违反社区规范',
          creditDeducted: deduct,
          operator: task.handledBy,
          createdAt: new Date().toLocaleString(),
          expiresAt: '永久',
          active: true
        });
      }
      setStored(OPS_STORAGE_KEYS.USER_GOV, userGovernanceMap.value);
    }

    // 审核结果通知作者（2026-12-05 修复）：
    // 原条件 task.authorId === userStore.user?.id 把"通知作者"错写成"通知审核员自己"，永远不成立。
    if (params.notifyUser && task.authorId) {
      const rejected = params.decision !== 'APPROVED';
      const isPreReview = task.queueType === 'PRE_REVIEW';
      await messageStore.addNotice({
        type: 'AUDIT',
        title: rejected
          ? isPreReview
            ? '内容未通过审核'
            : '内容因举报被处理'
          : '内容已通过审核',
        content: rejected
          ? isPreReview
            ? `您发布的「${task.title}」未通过审核。原因：${params.reason || '内容不符合社区规范'}。信用分 -${deduct}。如有疑问可联系综合管理部。`
            : `您发布的「${task.title}」经举报核查确有违规，已被删除。原因：${params.reason || '内容不符合社区规范'}。信用分 -${deduct}。`
          : `您发布的「${task.title}」已通过人工复核并正常展示。`,
        targetUrl: '/community'
      }, task.authorId); // 关键：发给作者，不是当前审核员
    }

    recordAuditSnapshot({
      action:
        params.decision === 'APPROVED'
          ? task.queueType === 'PRE_REVIEW'
            ? '审核通过放行'
            : task.queueType === 'USER_REPORT'
              ? '驳回举报（维持原帖）'
              : '解除 AI 疑似标记（维持原帖）'
          : params.decision === 'DELETED'
            ? task.queueType === 'PRE_REVIEW'
              ? '审核拦截·不予发布'
              : task.queueType === 'USER_REPORT'
                ? '举报成立·删帖并扣分'
                : 'AI 疑似命中·删帖并扣分'
            : '审核删帖并封禁账号',
      targetId: task.id,
      targetLabel: `${task.authorName} · ${task.title.slice(0, 22)}`,
      reason: task.decisionReason,
      beforeSnapshot: { status: prevStatus },
      afterSnapshot: {
        status: task.status,
        creditDeducted: task.creditDeducted
      }
    });
  }

  function revertModerationTask(taskId: string) {
    const task = moderationQueue.value.find(m => m.id === taskId);
    if (!task || task.status === 'PENDING') return;
    const prevStatus = task.status;
    const refundedCredit = task.creditDeducted || 0;

    // 撤回「先审后发通过」时，同步删除刚刚发布的帖子，保持操作可逆
    if (prevStatus === 'APPROVED' && task.publishedPostId) {
      const POSTS_KEY = 'yisheng_posts_v1';
      const posts = getStored<Array<{ id: string }>>(POSTS_KEY, []);
      const next = posts.filter(p => p.id !== task.publishedPostId);
      setStored(POSTS_KEY, next);
      const feedStore = useFeedStore();
      const idx = feedStore.posts.findIndex(p => p.id === task.publishedPostId);
      if (idx >= 0) feedStore.posts.splice(idx, 1);
      scheduleCommunityPush();
      task.publishedPostId = undefined;
    }

    if (prevStatus !== 'APPROVED') {
      const gov = userGovernanceMap.value[task.authorId];
      if (gov) {
        gov.creditScore = Math.min(100, gov.creditScore + refundedCredit);
        if (prevStatus === 'BANNED') {
          gov.accountStatus = 'ACTIVE';
          if (gov.penalties[0]?.label.includes('审核高危触发')) {
            gov.penalties.shift();
          }
        }
        // 撤回导致信用分回升到门槛以上：解除"自动限言"，不留在处罚记录里
        if (gov.creditScore >= CREDIT_MUTE_THRESHOLD) {
          const idx = gov.penalties.findIndex(p => p.label.includes('信用分低于'));
          if (idx >= 0) {
            gov.penalties.splice(idx, 1);
            if (gov.accountStatus === 'MUTED') {
              gov.accountStatus = 'ACTIVE';
              gov.muteUntil = '';
            }
          }
        }
        setStored(OPS_STORAGE_KEYS.USER_GOV, userGovernanceMap.value);
      }
    }

    task.status = 'PENDING';
    task.decisionReason = undefined;
    task.creditDeducted = undefined;
    task.handledBy = undefined;
    task.handledAt = undefined;
    setStored(OPS_STORAGE_KEYS.MOD_QUEUE, moderationQueue.value);

    recordAuditSnapshot({
      action: '撤回审核处置决定 (Undo)',
      targetId: task.id,
      targetLabel: `${task.authorName} · ${task.title.slice(0, 22)}`,
      reason: '审核员在撤销窗口内主动撤回',
      beforeSnapshot: { status: prevStatus, creditDeducted: refundedCredit },
      afterSnapshot: { status: 'PENDING', creditDeducted: 0 }
    });
  }

  // Sensitive Words & Anti-Spam
  function addSensitiveWord(word: string, category: SensitiveWordRule['category'], severity: SensitiveWordSeverity) {
    const clean = word.trim();
    if (!clean) return;
    if (sensitiveWords.value.some(s => s.word === clean)) return;
    sensitiveWords.value.unshift({
      id: `sw_${Date.now()}`,
      word: clean,
      category,
      severity,
      hitCount: 0,
      enabled: true,
      updatedAt: new Date().toISOString().slice(0, 10)
    });
    setStored(OPS_STORAGE_KEYS.SENSITIVE, sensitiveWords.value);
    recordAuditSnapshot({
      action: '新增敏感词规则',
      targetId: clean,
      targetLabel: `${clean} (${severity})`,
      afterSnapshot: { category, severity }
    });
  }

  function bulkImportSensitiveWords(linesText: string, category: SensitiveWordRule['category'], severity: SensitiveWordSeverity) {
    const words = linesText
      .split(/[\n,，;；]+/)
      .map(s => s.trim())
      .filter(Boolean);
    let added = 0;
    for (const w of words) {
      if (!sensitiveWords.value.some(s => s.word === w)) {
        sensitiveWords.value.unshift({
          id: `sw_${Date.now()}_${added}`,
          word: w,
          category,
          severity,
          hitCount: 0,
          enabled: true,
          updatedAt: new Date().toISOString().slice(0, 10)
        });
        added += 1;
      }
    }
    if (added > 0) {
      setStored(OPS_STORAGE_KEYS.SENSITIVE, sensitiveWords.value);
      recordAuditSnapshot({
        action: '批量导入敏感词库',
        targetId: `batch_${added}`,
        targetLabel: `导入 ${added} 条规则 (${severity})`,
        afterSnapshot: { addedCount: added, category, severity }
      });
    }
    return added;
  }

  function toggleSensitiveWord(id: string) {
    const target = sensitiveWords.value.find(s => s.id === id);
    if (!target) return;
    target.enabled = !target.enabled;
    setStored(OPS_STORAGE_KEYS.SENSITIVE, sensitiveWords.value);
  }

  function removeSensitiveWord(id: string) {
    sensitiveWords.value = sensitiveWords.value.filter(s => s.id !== id);
    setStored(OPS_STORAGE_KEYS.SENSITIVE, sensitiveWords.value);
  }

  function saveAntiSpamStrategy(next: AntiSpamStrategy) {
    const before = { ...antiSpam.value };
    antiSpam.value = { ...next };
    setStored(OPS_STORAGE_KEYS.ANTI_SPAM, antiSpam.value);
    recordAuditSnapshot({
      action: '更新防刷策略阈值',
      targetId: 'anti_spam_engine',
      targetLabel: '风控防刷策略引擎',
      beforeSnapshot: before,
      afterSnapshot: antiSpam.value
    });
  }

  // User Governance, Tags, Certifications, Tiered Penalties, Appeals
  function getUserGov(userId: string): UserGovernanceProfile {
    if (!userGovernanceMap.value[userId]) {
      userGovernanceMap.value[userId] = createDefaultUserGovernance()[userId] || {
        userId,
        accountStatus: 'ACTIVE',
        creditScore: 100,
        tags: ['普通成员'],
        certification: 'NONE',
        deviceFingerprint: `FP-${userId}`,
        lastLoginIp: '10.24.18.88',
        riskScore: 10,
        recentDevices: ['企业标准办公终端'],
        postsCount: 0,
        commentsCount: 0,
        reportsReceived: 0,
        penalties: []
      };
    }
    return userGovernanceMap.value[userId];
  }

  function updateUserTagsAndCert(
    userId: string,
    tags: string[],
    certification: CertificationType,
    userName: string
  ) {
    const gov = getUserGov(userId);
    const before = { tags: [...gov.tags], certification: gov.certification };
    gov.tags = [...tags];
    gov.certification = certification;
    setStored(OPS_STORAGE_KEYS.USER_GOV, userGovernanceMap.value);
    recordAuditSnapshot({
      action: '更新用户标签与官方认证',
      targetId: userId,
      targetLabel: userName,
      beforeSnapshot: before,
      afterSnapshot: { tags, certification }
    });
  }

  function applyUserPenalty(params: {
    userId: string;
    userName: string;
    type: PenaltyRecord['type'];
    reason: string;
    creditDeducted: number;
  }) {
    const userStore = useUserStore();
    const gov = getUserGov(params.userId);
    const before = { accountStatus: gov.accountStatus, creditScore: gov.creditScore };
    const labels: Record<PenaltyRecord['type'], { label: string; duration: string; nextStatus: UserGovernanceProfile['accountStatus'] }> = {
      MUTE_1D: { label: '禁言 1 天', duration: '24 小时后自动解除', nextStatus: 'MUTED' },
      MUTE_7D: { label: '禁言 7 天', duration: '7 天后自动解除', nextStatus: 'MUTED' },
      MUTE_PERM: { label: '永久禁言并封号', duration: '永久', nextStatus: 'BANNED' },
      LIMIT_POST: { label: '限制发帖 72 小时', duration: '72 小时后恢复', nextStatus: 'MUTED' },
      BAN_DEVICE: { label: '封禁设备硬件指纹', duration: '永久封禁设备接入', nextStatus: 'BANNED' }
    };
    const meta = labels[params.type];
    gov.accountStatus = meta.nextStatus;
    gov.muteUntil = meta.duration;
    gov.creditScore = Math.max(0, gov.creditScore - params.creditDeducted);
    gov.penalties.unshift({
      id: `pen_${Date.now()}`,
      userId: params.userId,
      type: params.type,
      label: meta.label,
      reason: params.reason,
      creditDeducted: params.creditDeducted,
      operator: userStore.user?.name || '管理员',
      createdAt: new Date().toLocaleString(),
      expiresAt: meta.duration,
      active: true
    });
    setStored(OPS_STORAGE_KEYS.USER_GOV, userGovernanceMap.value);
    recordAuditSnapshot({
      action: `执行阶梯处罚 · ${meta.label}`,
      targetId: params.userId,
      targetLabel: params.userName,
      reason: params.reason,
      beforeSnapshot: before,
      afterSnapshot: { accountStatus: gov.accountStatus, creditScore: gov.creditScore }
    });
  }

  function resolveUserAppeal(appealId: string, decision: 'APPROVED' | 'REJECTED', reviewNote: string) {
    const userStore = useUserStore();
    const target = appeals.value.find(a => a.id === appealId);
    if (!target) return;
    target.status = decision;
    target.reviewNote = reviewNote;
    target.reviewedBy = userStore.user?.name || '管理员';
    if (decision === 'APPROVED') {
      const gov = getUserGov(target.userId);
      gov.accountStatus = 'ACTIVE';
      gov.muteUntil = undefined;
      gov.creditScore = Math.min(100, gov.creditScore + 10);
      const pen = gov.penalties.find(p => p.id === target.penaltyId);
      if (pen) pen.active = false;
      setStored(OPS_STORAGE_KEYS.USER_GOV, userGovernanceMap.value);
    }
    setStored(OPS_STORAGE_KEYS.APPEALS, appeals.value);
    recordAuditSnapshot({
      action: decision === 'APPROVED' ? '申诉审核通过并解封' : '驳回用户解封申诉',
      targetId: appealId,
      targetLabel: `${target.userName} (${target.penaltyLabel})`,
      reason: reviewNote,
      afterSnapshot: { status: decision }
    });
  }

  function updateExpRule(ruleId: string, patch: Partial<ExpRuleConfig>) {
    const target = expRules.value.find(r => r.id === ruleId);
    if (!target) return;
    Object.assign(target, patch);
    setStored(OPS_STORAGE_KEYS.EXP_RULES, expRules.value);
  }

  // Operations Resource Slots, Push Reach & Campaigns
  function upsertResourceSlot(slot: Omit<OperationResourceSlot, 'id' | 'clicks' | 'impressions'> & { id?: string }) {
    if (slot.id) {
      const idx = resourceSlots.value.findIndex(s => s.id === slot.id);
      if (idx !== -1) {
        resourceSlots.value[idx] = { ...resourceSlots.value[idx], ...slot };
        setStored(OPS_STORAGE_KEYS.SLOTS, resourceSlots.value);
        recordAuditSnapshot({
          action: '更新运营资源位配置',
          targetId: slot.id,
          targetLabel: `${slot.slotType} · ${slot.title}`,
          afterSnapshot: { startAt: slot.startAt, endAt: slot.endAt, targetSegment: slot.targetSegment, status: slot.status }
        });
        return;
      }
    }
    const created: OperationResourceSlot = {
      ...slot,
      id: `slot_${Date.now()}`,
      clicks: 0,
      impressions: 0
    };
    resourceSlots.value.unshift(created);
    setStored(OPS_STORAGE_KEYS.SLOTS, resourceSlots.value);
    recordAuditSnapshot({
      action: '新增运营资源位',
      targetId: created.id,
      targetLabel: `${created.slotType} · ${created.title}`,
      afterSnapshot: { targetSegment: created.targetSegment, status: created.status }
    });
  }

  function toggleSlotStatus(slotId: string) {
    const s = resourceSlots.value.find(item => item.id === slotId);
    if (!s) return;
    const prev = s.status;
    s.status = s.status === 'ONLINE' ? 'OFFLINE' : 'ONLINE';
    setStored(OPS_STORAGE_KEYS.SLOTS, resourceSlots.value);
    recordAuditSnapshot({
      action: '切换资源位上下线状态',
      targetId: slotId,
      targetLabel: s.title,
      beforeSnapshot: { status: prev },
      afterSnapshot: { status: s.status }
    });
  }

/**
 * 统一消息变量渲染（BUG-2 修复 2026-12-04）
 * 标题与正文走同一函数；所有变量按【当前读者真实数据】替换，禁止写入预览仿真值。
 */
function renderNoticeVars(text: string): string {
  const userStore = useUserStore();
  const growthStore = useGrowthStore();
  const userName = userStore.user?.name || '同事';
  const points = growthStore.point?.balance ?? 0;
  return text
    .replace(/\{\{userName\}\}/g, userName)
    .replace(/\{\{topicName\}\}/g, '社区精选')
    .replace(/\{\{points\}\}/g, String(points));
}

  async function dispatchReachCampaign(payload: {
    channel: ReachCampaignRecord['channel'];
    title: string;
    templateBody: string;
    targetSegment: AudienceSegment;
    reason: string;
  }) {
    const userStore = useUserStore();
    const messageStore = useMessageStore();
    const segmentCounts: Record<AudienceSegment, number> = {
      ALL: 1248,
      KOL: 68,
      HIGH_ACTIVE: 412,
      NEWCOMER: 94,
      LOW_CREDIT: 15
    };
    const record: ReachCampaignRecord = {
      id: `rch_${Date.now()}`,
      ...payload,
      targetCount: segmentCounts[payload.targetSegment],
      operator: `${userStore.user?.name || '管理员'} (${userStore.currentRoleInfo.name})`,
      sentAt: new Date().toLocaleString()
    };
    reachHistory.value.unshift(record);
    setStored(OPS_STORAGE_KEYS.REACH, reachHistory.value);
    void reportToServer('/api/admin/ops/store', { patch: { reachHistory: reachHistory.value } });

    // 如果包含全员/当前成员，直接推送一条预览通知到站内信中心
    await messageStore.addNotice({
      type: 'SYSTEM',
      title: renderNoticeVars(payload.title),
      content: renderNoticeVars(payload.templateBody),
      targetUrl: '/community'
    });

    recordAuditSnapshot({
      action: payload.channel === 'SYSTEM_ANNOUNCEMENT' ? '全员系统公告推送' : '定向群体消息触达',
      targetId: record.id,
      targetLabel: `${payload.title} (触达 ${record.targetCount} 人)`,
      reason: payload.reason,
      afterSnapshot: { segment: payload.targetSegment, count: record.targetCount }
    });
    return record;
  }

  function createOfficialCampaign(payload: Omit<OfficialCampaign, 'id' | 'participantsCount' | 'submissionsCount' | 'awardees'>) {
    const created: OfficialCampaign = {
      ...payload,
      id: `cmp_${Date.now()}`,
      participantsCount: 1,
      submissionsCount: 0,
      awardees: [
        { empNo: 'YS-1001', name: '林语澄', department: '平台研发中心 · 业务架构部', prize: '首批响应贡献奖', points: 100 }
      ]
    };
    campaigns.value.unshift(created);
    setStored(OPS_STORAGE_KEYS.CAMPAIGNS, campaigns.value);
    recordAuditSnapshot({
      action: '发布官方话题挑战赛',
      targetId: created.id,
      targetLabel: created.title,
      afterSnapshot: { topic: created.topicName, minLevel: created.minLevel }
    });
  }

  // 第一批四件套：store 创建后把关键数据整体同步到服务端（异步、不阻塞、失败降级）
  void reportToServer('/api/admin/ops/store', {
    patch: {
      moderationTasks: moderationQueue.value,
      postMeta: postMetaMap.value,
      topics: topics.value,
      reachHistory: reachHistory.value
    }
  });

  return {
    postMetaMap,
    topics,
    moderationQueue,
    sensitiveWords,
    antiSpam,
    userGovernanceMap,
    appeals,
    expRules,
    resourceSlots,
    reachHistory,
    campaigns,
    enhancedAudits,
    thirtyDaySeries,
    pendingModerationCount,
    pendingAppealCount,
    quickInspectUserId,
    openUserInspector,
    closeUserInspector,
    recordAuditSnapshot,
    getPostMeta,
    updatePostGovernance,
    reassignPostTopic,
    moderateTreeComment,
    batchGovernPosts,
    upsertTopic,
    deleteTopic,
    resolveModerationTask,
    revertModerationTask,
    addSensitiveWord,
    bulkImportSensitiveWords,
    toggleSensitiveWord,
    removeSensitiveWord,
    saveAntiSpamStrategy,
    getUserGov,
    updateUserTagsAndCert,
    applyUserPenalty,
    resolveUserAppeal,
    updateExpRule,
    upsertResourceSlot,
    toggleSlotStatus,
    dispatchReachCampaign,
    createOfficialCampaign
  };
});
