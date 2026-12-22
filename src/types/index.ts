/**
 * @license
 * 翼声 (Yisheng) 企业文化社区平台 - 核心数据模型完整类型定义
 */

// 用户角色枚举
export type UserRole = 
  | 'EMPLOYEE'        // 普通员工
  | 'DEPT_LEADER'     // 部门负责人
  | 'HR_OPERATOR'     // HR运营
  | 'CULTURE_ADMIN'   // 企业文化管理员
  | 'SUPER_ADMIN';    // 超级管理员

export type SecurityLevel = 'L1' | 'L2' | 'L3' | 'L4';
export type EmploymentType = 'REGULAR' | 'INTERN' | 'CONTRACTOR';
export type NetworkZone = 'INTRANET' | 'VPN' | 'PUBLIC';

export type PermissionCode =
  | 'portal:access'
  | 'admin:console:enter'
  | 'community:moderate'
  | 'content:publish'
  | 'report:handle'
  | 'topic:manage'
  | 'banner:manage'
  | 'activity:publish'
  | 'message:broadcast'
  | 'mall:inventory'
  | 'mall:verify'
  | 'point:grant'
  | 'honor:grant'
  | 'iam:org:manage'
  | 'iam:policy:manage'
  | 'user:risk:read'
  | 'system:config'
  | 'audit:read';

/** 后台数据范围（飞书式 scope），决定可管理的组织边界 */
export type DataScope = 'ALL_ORG' | 'ALL_ORG_READONLY' | 'DEPT_SCOPED' | 'SELF_ONLY';

/** 自定义管理员角色定义（内置角色 builtin=true 不可删除） */
export interface AdminRoleDef {
  key: string;
  name: string;
  bTitle: string;
  desc: string;
  builtin: boolean;
  dataScope: DataScope;
  permissionCodes: PermissionCode[];
}

/** 成员级授权（可直接给某个人加权限/收回权限，不依赖角色） */
export interface MemberGrant {
  memberId: string;
  roleKeys: string[];
  extraPermissions: PermissionCode[];
  deniedPermissions: PermissionCode[];
  dataScope: DataScope;
  expiresAt: string;
  updatedAt: string;
  reason?: string;
}

export interface RoleInfo {
  key: UserRole;
  name: string;
  description: string;
  badgeColor: string;
  permissions?: PermissionCode[];
}

// 统一组织架构部门节点
export interface OrgDepartment {
  id: string;
  name: string;
  code: string;
  parentId: string | null;
  leaderName: string;
  costCenter: string;
  headcount: number;
}

// 统一组织身份目录成员
export interface OrgMember {
  id: string;
  empNo: string;
  name: string;
  email: string;
  avatar: string;
  jobTitle: string;
  deptId: string;
  deptPath: string;
  department: string;
  roles: UserRole[];
  primaryRole: UserRole;
  securityLevel: SecurityLevel;
  employmentType: EmploymentType;
  workLocation: string;
  joinedAt: string;
  status: 'ACTIVE' | 'LOCKED';
  mfaEnforced: boolean;
  /** 数据来源：dingtalk=真实钉钉员工，demo-persona=平台内置演示人物 */
  _source?: string;
  /** 是否为平台内置虚构演示人物（不计入真实榜单统计） */
  _demo?: boolean;
}

// ABAC 属性访问控制策略
export interface AbacPolicyRule {
  id: string;
  name: string;
  description: string;
  targetAction: PermissionCode | '*';
  effect: 'ALLOW' | 'DENY';
  conditionSummary: string;
  minSecurityLevel?: SecurityLevel;
  requireMfa?: boolean;
  requireRegularEmployment?: boolean;
  allowedNetworkZones?: NetworkZone[];
  sameDepartmentOnly?: boolean;
  enabled: boolean;
}

// SSO 会话上下文
export interface SsoSessionContext {
  sessionId: string;
  authMethod: 'OIDC_SSO' | 'QR_SCAN' | 'CREDENTIAL' | 'DEMO';
  providerName: string;
  issuedAt: string;
  expiresAt: string;
  ipAddress: string;
  networkZone: NetworkZone;
  deviceTrust: 'TRUSTED_CORP' | 'BYOD';
  mfaVerified: boolean;
}

export interface PolicyEvaluationResult {
  allowed: boolean;
  decision: 'ALLOW' | 'DENY';
  rbacGranted: boolean;
  matchedRoles: string[];
  failedPolicies: { id: string; name: string; reason: string }[];
  reason: string;
}

// 用户实体
export interface User {
  id: string;
  empNo?: string;
  name: string;
  avatar: string;
  jobTitle: string;
  department: string;
  deptId?: string;
  deptPath?: string;
  role: UserRole;
  roles?: UserRole[];
  securityLevel?: SecurityLevel;
  employmentType?: EmploymentType;
  workLocation?: string;
  email: string;
  joinedAt: string;
  bio: string;
  skills: string[];
  praiseCount: number;      // 获得赞誉次数
  praiseSentCount: number;  // 发出赞誉次数
  unreadNoticeCount: number;
  equippedBadge?: string;
  preferences?: {
    notifyEmail: boolean;
    notifyPraise: boolean;
    publicProfile: boolean;
  };
}

// 经验与成长账户 (EXP 只增不减)
export interface GrowthAccount {
  userId: string;
  level: number;            // V1 ~ V8
  levelTitle: string;       // 例如：文化新星、活力践行者、卓越先锋、中流砥柱
  currentExp: number;
  nextLevelExp: number;
  badgesCount: number;
  continuousCheckInDays: number;
  isCheckedInToday: boolean;
  /** 最近一次签到日期（YYYY-MM-DD，本地时区），用于跨天复位 */
  lastCheckInDate?: string;
  /** 最近 90 天实际签到日期列表，供签到日历展示 */
  checkInDates?: string[];
}

// 等级体系与特权说明
export interface LevelPrivilege {
  level: number;
  title: string;
  requiredExp: number;
  privileges: string[];
  badgeIcon: string;
}

// 积分账户 (Point 可增可减)
export interface PointAccount {
  userId: string;
  balance: number;          // 当前可用积分
  frozen: number;           // 冻结中积分 (如订单确认中)
  totalEarned: number;      // 历史总累积积分
  totalSpent: number;       // 历史已兑换积分
}

// 积分流水明细
export interface PointFlow {
  id: string;
  userId: string;
  type: 'EARN' | 'SPEND';
  amount: number;
  reason: string;
  source:
    | 'DAILY_TASK'
    | 'PRAISE_RECEIVED'
    | 'ACTIVITY_ATTEND'
    | 'MALL_EXCHANGE'
    | 'MANUAL_GRANT'
    /** 夸夸卡被删除后的赠分回退（发送人退回 / 接收人回收） */
    | 'PRAISE_REFUND'
    | 'PRAISE_SENT'
    /** 4类质量行为配套积分（精选/收夸/送夸/故事入库，次数任务可突破日上限） */
    | 'QUALITY_TASK'
    /** 升级积分奖励（Lv2..Lv8 达标一次性发放） */
    | 'LEVEL_UP_REWARD';
  createdAt: string;
}

// 勋章实体
export interface Badge {
  id: string;
  name: string;
  icon: string;
  description: string;
  rarity: 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';
  unlockedAt?: string;
  category: 'CULTURE' | 'INNOVATION' | 'COLLABORATION' | 'COMMUNITY';
}

// 社区动态 (Post / Feed)
export interface Post {
  id: string;
  author: {
    id: string;
    name: string;
    avatar: string;
    department: string;
    jobTitle: string;
    level: number;
  };
  content: string;
  images: string[];
  videoUrl?: string;
  topic: string;
  tags: string[];
  likesCount: number;
  commentsCount: number;
  collectCount: number;
  isLiked: boolean;
  isCollected: boolean;
  isTop?: boolean;
  /** 内容来源：AI = 演示/系统生成，STAFF = 真人发布。缺省时按"作者是否在组织目录"自动判定 */
  origin?: 'AI' | 'STAFF';
  createdAt: string;
}

// 动态评论
export interface Comment {
  id: string;
  postId: string;
  author: {
    id: string;
    name: string;
    avatar: string;
    department: string;
  };
  content: string;
  createdAt: string;
  likesCount: number;
  isLiked?: boolean;
}

// 夸夸卡 / 文化感谢卡实体
export interface PraiseCard {
  id: string;
  sender: {
    id: string;
    name: string;
    avatar: string;
    department: string;
  };
  recipient: {
    id: string;
    name: string;
    avatar: string;
    department: string;
  };
  valueTag: '客户第一' | '极致创新' | '坦诚有爱' | '敏捷协同' | '追求卓越' | '担当共赢';
  message: string;
  pointGift: number;        // 赠送的心意积分 (如 10 ~ 50分)
  cardTheme: 'amber' | 'blue' | 'emerald' | 'purple' | 'rose';
  likesCount: number;
  isLiked?: boolean;
  isOpened?: boolean;
  /** 审核状态（2026-12-10）：PENDING 待审核（后台开启先审后发时）/ NORMAL 正常展示 / HIDDEN 已隐藏-驳回 / DELETED 已删除。缺省视为 NORMAL */
  status?: 'NORMAL' | 'PENDING' | 'HIDDEN' | 'DELETED';
  moderatedAt?: string;
  moderateNote?: string;
  /** 赠分是否已回退（防止删→恢复→再删导致重复退分） */
  pointRefunded?: boolean;
  /** 先审后发：审核通过后才结算赠分/流水/经验，防止重复审核重复发分 */
  pointSettled?: boolean;
  /** 精确创建时间（ISO）。2026-12-11 起新建卡片必写，用于「本周」窗口统计 */
  createdAtIso?: string;
  createdAt: string;
}

// 成长与文化任务
export interface Task {
  id: string;
  title: string;
  description: string;
  type: 'DAILY' | 'WEEKLY' | 'ACHIEVEMENT';
  expReward: number;
  pointReward: number;
  progress: number;
  target: number;
  status: 'TODO' | 'DOING' | 'CLAIMABLE' | 'DONE';
  icon: string;
  /** 触发条件：行为发生时自动推进任务进度 */
  trigger?: 'CHECKIN' | 'LIKE' | 'COMMENT' | 'POST' | 'READ' | 'PRAISE' | 'ACTIVITY' | 'RECEIVE_PRAISE' | 'NONE';
}

// 成长记录时间轴
export interface GrowthRecord {
  id: string;
  title: string;
  desc: string;
  date: string;
  type: 'LEVEL_UP' | 'BADGE' | 'HONOR' | 'TASK';
  expChange: number;
}

// 企业文化活动
export interface Activity {
  id: string;
  title: string;
  cover: string;
  category: 'VOLUNTEER' | 'SPORTS' | 'TECH_TALK' | 'TEAM_BUILDING' | 'FESTIVAL';
  status: 'REGISTRATION' | 'ONGOING' | 'ENDED' | 'WAITLIST';
  startTime: string;
  location: string;
  enrolledCount: number;
  maxCount: number;
  isEnrolled: boolean;
  enrollmentStatus?: 'CONFIRMED' | 'CHECKED_IN' | 'WAITLIST' | 'CANCELLED';
  expReward: number;
  pointReward: number;
  description: string;
  customFormFields?: string[];
}

// 运营 Banner
export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  bgGradient: string;
  linkUrl: string;
  buttonText: string;
  status: 'ONLINE' | 'OFFLINE';
  targetAudience: 'ALL' | 'NEWCOMER' | 'TECH' | 'OPERATION';
  sortOrder: number;
}

// 积分商城商品 / 公司内部福利
export interface MallItem {
  id: string;
  title: string;
  points: number;
  stock: number;
  category: 'CULTURE_GIFT' | 'OFFICE' | 'COUPON' | 'BENEFIT';
  image: string;
  salesCount: number;
  desc?: string;
  deliveryType?: 'PICKUP' | 'INSTANT_COUPON' | 'HR_APPROVAL';
  highlight?: string;
}

// 兑换订单
export interface MallOrder {
  id: string;
  userId?: string;
  userName?: string;
  itemId: string;
  itemTitle: string;
  itemImage: string;
  pointsSpent: number;
  status: 'PENDING_DELIVERY' | 'DELIVERED' | 'COMPLETED';
  exchangeTime: string;
  pickupLocation: string;
  deliveryType?: 'PICKUP' | 'INSTANT_COUPON' | 'HR_APPROVAL';
  remark?: string;
}

// 优惠券 / 内部电子特权券
export interface Coupon {
  id: string;
  title: string;
  category: 'COFFEE' | 'DINING' | 'LEAVE' | 'PARKING';
  discountText: string;
  expiresAt: string;
  isUsed: boolean;
}

// 荣誉体系
export interface Honor {
  id: string;
  title: string;
  recipientName: string;
  recipientAvatar: string;
  recipientDept: string;
  year: string;
  category: 'ANNUAL_STAR' | 'TECH_PIONEER' | 'CULTURE_AMBASSADOR' | 'TEAM_AWARD' | 'HALL_OF_FAME';
  reason: string;
  certificateNo: string;
  isHallOfFame?: boolean;
}

// 消息中心通知
export interface NoticeMessage {
  id: string;
  type: 'SYSTEM' | 'INTERACT' | 'ACTIVITY' | 'POINT' | 'AUDIT';
  title: string;
  content: string;
  targetUrl: string;
  isRead: boolean;
  createdAt: string;
}

// 首页后台运营配置开关
export interface DashboardModuleConfig {
  showBanner: boolean;
  showQuickActions: boolean;
  showTasks: boolean;
  showFeed: boolean;
  showActivities: boolean;
  showGrowthCard: boolean;
}

// 运营审计日志
export interface AuditLog {
  id: string;
  operator: string;
  action: string;
  target: string;
  time: string;
}
