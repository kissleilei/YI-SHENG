/**
 * @license
 * 翼声 (Yisheng) - 社区运营管理后台 (Community Operations Admin) B 端核心类型定义
 */
import type { UserRole } from './index';

export type PostGovernanceStatus = 'NORMAL' | 'DRAFT' | 'HIDDEN' | 'DELETED';

export interface CommentTreeNode {
  id: string;
  postId: string;
  authorName: string;
  authorId: string;
  authorDept: string;
  content: string;
  createdAt: string;
  likesCount: number;
  status: 'NORMAL' | 'HIDDEN' | 'DELETED';
  replies?: CommentTreeNode[];
}

export interface PostGovernanceMeta {
  status: PostGovernanceStatus;
  isFeatured: boolean;
  isRecommended: boolean;
  isDownranked: boolean;
  viewCount: number;
  shareCount: number;
  commentTree: CommentTreeNode[];
}

export interface TopicConfig {
  id: string;
  name: string;
  intro: string;
  coverGradient: string;
  synonyms: string[];
  weight: number;
  status: 'ACTIVE' | 'ARCHIVED';
  postCount: number;
  followersCount: number;
  updatedAt: string;
}

export type ModerationQueueType = 'PRE_REVIEW' | 'AI_SUSPECTED' | 'USER_REPORT';
export type ModerationDecisionStatus = 'PENDING' | 'APPROVED' | 'DELETED' | 'BANNED';
export type ViolationReasonCode =
  | '广告引流'
  | '涉政敏感'
  | '人身攻击'
  | '低质灌水'
  | '泄露内部机密'
  | '恶意刷量羊毛';

export interface ModerationTaskItem {
  id: string;
  queueType: ModerationQueueType;
  targetType: 'POST' | 'COMMENT';
  postId?: string;
  title: string;
  content: string;
  images: string[];
  topic: string;
  authorId: string;
  authorName: string;
  authorDept: string;
  authorCreditScore: number;
  authorViolationCount: number;
  matchedKeywords: string[];
  aiRiskScore: number;
  aiRiskReason: string;
  reportCount: number;
  reportReasons: string[];
  slaRemainingMins: number;
  createdAt: string;
  status: ModerationDecisionStatus;
  decisionReason?: string;
  creditDeducted?: number;
  handledBy?: string;
  handledAt?: string;
  /** 先审后发通过后发布的帖子 id（2026-12-14），用于幂等与撤回 */
  publishedPostId?: string;
}

export type SensitiveWordSeverity = 'BLOCK' | 'MASK' | 'MANUAL';

export interface SensitiveWordRule {
  id: string;
  word: string;
  category: '广告引流' | '涉政敏感' | '人身攻击' | '保密合规' | '反作弊';
  severity: SensitiveWordSeverity;
  hitCount: number;
  enabled: boolean;
  updatedAt: string;
}

export interface AntiSpamStrategy {
  maxPostsPerHour: number;
  newUserCooldownMins: number;
  duplicateSimilarityPct: number;
  autoHideReportThreshold: number;
  enablePreReviewForNewcomers: boolean;
  enableImageOcrAudit: boolean;
}

export type AccountGovernanceStatus = 'ACTIVE' | 'MUTED' | 'BANNED';
export type CertificationType = 'NONE' | 'QUALITY_CREATOR' | 'MODERATOR' | 'OFFICIAL_OPS';

export interface PenaltyRecord {
  id: string;
  userId: string;
  type: 'MUTE_1D' | 'MUTE_7D' | 'MUTE_PERM' | 'LIMIT_POST' | 'BAN_DEVICE';
  label: string;
  reason: string;
  creditDeducted: number;
  operator: string;
  createdAt: string;
  expiresAt: string;
  active: boolean;
}

export interface AppealRecord {
  id: string;
  userId: string;
  userName: string;
  penaltyId: string;
  penaltyLabel: string;
  appealReason: string;
  submittedAt: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewNote?: string;
  reviewedBy?: string;
}

export interface UserGovernanceProfile {
  userId: string;
  accountStatus: AccountGovernanceStatus;
  muteUntil?: string;
  creditScore: number;
  tags: string[];
  certification: CertificationType;
  deviceFingerprint: string;
  lastLoginIp: string;
  riskScore: number;
  recentDevices: string[];
  postsCount: number;
  commentsCount: number;
  reportsReceived: number;
  penalties: PenaltyRecord[];
}

export interface ExpRuleConfig {
  id: string;
  actionName: string;
  expDelta: number;
  dailyCap: number;
  enabled: boolean;
}

export type ResourceSlotType = 'APP_SPLASH' | 'HOME_BANNER' | 'FEED_CARD' | 'POPUP_NOTICE';
export type AudienceSegment = 'ALL' | 'KOL' | 'HIGH_ACTIVE' | 'NEWCOMER' | 'LOW_CREDIT';

export interface OperationResourceSlot {
  id: string;
  slotType: ResourceSlotType;
  title: string;
  subtitle: string;
  coverGradient: string;
  jumpUrl: string;
  startAt: string;
  endAt: string;
  targetSegment: AudienceSegment;
  priority: number;
  status: 'ONLINE' | 'SCHEDULED' | 'OFFLINE';
  clicks: number;
  impressions: number;
}

export interface ReachCampaignRecord {
  id: string;
  channel: 'SYSTEM_ANNOUNCEMENT' | 'TARGET_PUSH' | 'INBOX_TEMPLATE';
  title: string;
  templateBody: string;
  targetSegment: AudienceSegment;
  targetCount: number;
  operator: string;
  sentAt: string;
  reason: string;
}

export interface OfficialCampaign {
  id: string;
  title: string;
  topicName: string;
  startAt: string;
  endAt: string;
  minLevel: number;
  minPostsCount: number;
  rewardSummary: string;
  participantsCount: number;
  submissionsCount: number;
  status: 'UPCOMING' | 'ONGOING' | 'ENDED';
  awardees: { empNo: string; name: string; department: string; prize: string; points: number }[];
}

export interface EnhancedAuditDiff {
  id: string;
  operator: string;
  operatorRole: UserRole | string;
  action: string;
  targetId: string;
  targetLabel: string;
  reason?: string;
  time: string;
  ipAddress: string;
  beforeSnapshot?: Record<string, any>;
  afterSnapshot?: Record<string, any>;
}
