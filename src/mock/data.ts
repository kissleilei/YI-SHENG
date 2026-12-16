/**
 * @license
 * 翼声 (Yisheng) - 完整企业文化社区 Mock 数据中心
 */
import type { 
  User, 
  GrowthAccount, 
  PointAccount, 
  PointFlow, 
  Post, 
  PraiseCard, 
  Task, 
  Activity, 
  Banner,
  MallItem,
  MallOrder,
  Coupon,
  Honor,
  NoticeMessage,
  DashboardModuleConfig,
  LevelPrivilege,
  GrowthRecord,
  AuditLog,
  RoleInfo
} from '@/types';
import mechKeyboardImg from '@/assets/images/welfare_mech_keyboard_1795491227735.webp';
import coffeeTumblerImg from '@/assets/images/welfare_coffee_tumbler_1795491228885.webp';
import paidLeaveImg from '@/assets/images/welfare_paid_leave_1795491228974.webp';
import commutePackImg from '@/assets/images/welfare_commute_pack_1795491228985.webp';
import sceneHackathonImg from '@/assets/images/scene_hackathon_team_1795607119935.webp';
import sceneVolunteerReadingImg from '@/assets/images/scene_volunteer_reading_1795607120055.webp';
import sceneNightRunImg from '@/assets/images/scene_night_run_1795607120800.webp';
import gift01Img from '@/assets/images/gifts/gift_01_opener.webp';
import gift02Img from '@/assets/images/gifts/gift_02_bag.jpg';
import gift03Img from '@/assets/images/gifts/gift_03_tote.png';
import gift04Img from '@/assets/images/gifts/gift_04_notebook.webp';
import gift05Img from '@/assets/images/gifts/gift_05_coffee.png';
import gift06Img from '@/assets/images/gifts/gift_06_umbrella.jpg';
import gift07Img from '@/assets/images/gifts/gift_07_moxa.jpg';
import gift08Img from '@/assets/images/gifts/gift_08_upillow.jpg';
import gift09Img from '@/assets/images/gifts/gift_09_fan.jpg';
import gift10Img from '@/assets/images/gifts/gift_10_umbrella.jpg';
import gift11Img from '@/assets/images/gifts/gift_11_travelkit.jpg';
import gift12Img from '@/assets/images/gifts/gift_12_glassware.jpg';
import gift13Img from '@/assets/images/gifts/gift_13_souvenir.webp';
import gift14Img from '@/assets/images/gifts/gift_14_bottle.jpg';
import gift15Img from '@/assets/images/gifts/gift_15_powerbank.jpg';
import gift16Img from '@/assets/images/gifts/gift_16_parking.jpg';
import gift17Img from '@/assets/images/gifts/gift_17_band.jpg';
import gift18Img from '@/assets/images/gifts/gift_18_massage.jpg';
import gift19Img from '@/assets/images/gifts/gift_19_luggage.jpg';
import sceneCultureCollabImg from '@/assets/images/scene_culture_collaboration_1795607121820.webp';
import { PERSON_AVATARS } from '@/utils/avatars';

// 内置角色清单
export const ROLES_LIST: RoleInfo[] = [
  {
    key: 'EMPLOYEE',
    name: '普通员工',
    description: '可参与动态互动、发送夸夸卡、活动报名、成长任务与积分兑换',
    badgeColor: 'bg-blue-50 text-blue-700 border-blue-200'
  },
  {
    key: 'DEPT_LEADER',
    name: '部门负责人',
    description: '具备团队文化看板、部门专属夸夸卡颁发与活动推荐权限',
    badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200'
  },
  {
    key: 'HR_OPERATOR',
    name: 'HR运营',
    description: '负责企业文化活动发布、新员工关怀、积分流水与荣誉评选',
    badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200'
  },
  {
    key: 'CULTURE_ADMIN',
    name: '企业文化管理员',
    description: '负责社区动态内容审核、Banner轮播位配置与文化指标管理',
    badgeColor: 'bg-amber-50 text-amber-700 border-amber-200'
  },
  {
    key: 'SUPER_ADMIN',
    name: '超级管理员',
    description: '拥有系统所有配置、角色授权、数据统计与底座权限',
    badgeColor: 'bg-purple-50 text-purple-700 border-purple-200'
  }
];

// 当前登录员工
export const INITIAL_USER: User = {
  id: 'usr_001',
  name: '林语澄',
  avatar: PERSON_AVATARS.linYucheng,
  jobTitle: '资深全栈架构师',
  department: '平台研发中心 · 架构部',
  role: 'EMPLOYEE',
  email: 'yucheng.lin@yisheng-corp.com',
  joinedAt: '2023-04-12',
  bio: '保持对代码的敬畏，践行第一性原理；热衷敏捷架构与同侪文化。',
  skills: ['Vue 3', 'TypeScript', '微服务', '领域驱动设计', '团队协同'],
  praiseCount: 42,
  praiseSentCount: 38,
  unreadNoticeCount: 3
};

// 成长账户（EXP 只增不减）
export const INITIAL_GROWTH: GrowthAccount = {
  userId: 'usr_001',
  level: 4,
  levelTitle: '卓越先锋 (Level 4)',
  currentExp: 3480,
  nextLevelExp: 5000,
  badgesCount: 9,
  continuousCheckInDays: 14,
  isCheckedInToday: false
};

// 等级体系与特权说明
export const LEVEL_PRIVILEGES: LevelPrivilege[] = [
  { level: 1, title: '文化新星', requiredExp: 0, privileges: ['每日签到基础积分', '在动态广场发表评论'], badgeIcon: '🌱' },
  { level: 2, title: '活力践行者', requiredExp: 800, privileges: ['可发起跨部门夸夸卡', '解锁青铜专属评论装扮'], badgeIcon: '⭐' },
  { level: 3, title: '敏捷骨干', requiredExp: 1800, privileges: ['文化活动优先报名通道', '商城礼品 95 折兑换'], badgeIcon: '⚡' },
  { level: 4, title: '卓越先锋', requiredExp: 3200, privileges: ['发布动态优先加精置顶', '专属白银文化荣誉勋章'], badgeIcon: '🏆' },
  { level: 5, title: '领军人物', requiredExp: 5000, privileges: ['受邀担任公司年度文化导师', '商城礼品 9 折专属特权'], badgeIcon: '🚀' },
  { level: 6, title: '中流砥柱', requiredExp: 8000, privileges: ['参与全员文化季议程制定', '定制专属金色个人主页装扮'], badgeIcon: '👑' },
  { level: 7, title: '传奇使者', requiredExp: 12000, privileges: ['获得 CEO 年度私享晚餐会邀请', '全公司年度文化名人堂展播'], badgeIcon: '💎' },
  { level: 8, title: '终身荣誉家', requiredExp: 20000, privileges: ['永久冠名企业创新项目奖', '全员大会最高文化勋章加冕'], badgeIcon: '🌟' }
];

// 成长轨迹记录
export const INITIAL_GROWTH_RECORDS: GrowthRecord[] = [
  { id: 'rec_1', title: '升级至 Lv.4 卓越先锋', desc: '累计成长经验突破 3,200 EXP，解锁高级加精特权', date: '2026-10-28', type: 'LEVEL_UP', expChange: 0 },
  { id: 'rec_2', title: '斩获「极致创新践行者」史诗勋章', desc: '在 Hackathon 中主导高可用网关落地，获得评审一致认可', date: '2026-10-20', type: 'BADGE', expChange: 300 },
  { id: 'rec_3', title: '获颁客户第一季度表彰', desc: '因抗击异地机房突发网络中断被评选为季度标杆', date: '2026-09-15', type: 'HONOR', expChange: 500 },
  { id: 'rec_4', title: '连续签到 14 天达成', desc: '践行日常文化习惯，获得全勤成长奖励', date: '2026-11-02', type: 'TASK', expChange: 50 }
];

// 积分账户（Point 可增可减）
export const INITIAL_POINT: PointAccount = {
  userId: 'usr_001',
  balance: 0,
  frozen: 0,
  totalEarned: 0,
  totalSpent: 0
};

// 积分流水明细
export const INITIAL_POINT_FLOWS: PointFlow[] = [
  {
    id: 'flow_01',
    userId: 'usr_001',
    type: 'EARN',
    amount: 50,
    reason: '收到来自「张伟」的客户第一感谢卡赠礼',
    source: 'PRAISE_RECEIVED',
    createdAt: '2026-12-16T20:50:00+08:00'
  },
  {
    id: 'flow_02',
    userId: 'usr_001',
    type: 'EARN',
    amount: 30,
    reason: '完成每日成长任务：阅读文化早报并互动',
    source: 'DAILY_TASK',
    createdAt: '2026-12-16T09:15:00+08:00'
  },
  {
    id: 'flow_03',
    userId: 'usr_001',
    type: 'SPEND',
    amount: 200,
    reason: '积分商城兑换：翼声限定文化咖啡杯',
    source: 'MALL_EXCHANGE',
    createdAt: '2026-12-15T16:40:00+08:00'
  },
  {
    id: 'flow_04',
    userId: 'usr_001',
    type: 'EARN',
    amount: 100,
    reason: '参与「2026技术极客马拉松」报名并提交作品',
    source: 'ACTIVITY_ATTEND',
    createdAt: '2026-12-13T21:00:00+08:00'
  }
];

// 运营 Banner
export const INITIAL_BANNERS: Banner[] = [
  {
    id: 'ban_1',
    title: '2026 翼声企业文化季启航 · 践行使命创造价值',
    subtitle: '点亮企业价值观微光，每一位同事的卓越奉献都值得被铭记与致敬',
    tag: '年度重磅',
    bgGradient: 'from-blue-900 via-indigo-900 to-slate-900',
    linkUrl: '/culture',
    buttonText: '探访企业价值观专区',
    status: 'ONLINE',
    targetAudience: 'ALL',
    sortOrder: 1
  },
  {
    id: 'ban_2',
    title: '「翼起前行」同侪感谢卡月度活动开启',
    subtitle: '每向身边的伙伴发出一张价值观感谢卡，双方均可获得双倍成长经验加成',
    tag: '温情互动',
    bgGradient: 'from-amber-900 via-orange-900 to-slate-900',
    linkUrl: '/community',
    buttonText: '立即前往夸夸墙',
    status: 'ONLINE',
    targetAudience: 'ALL',
    sortOrder: 2
  },
  {
    id: 'ban_3',
    title: '第二届翼声极客创新 Hackathon 现正开放报名',
    subtitle: '跨部门组队，用代码与创意点燃组织协同之火，丰厚奖金与荣誉勋章已备好',
    tag: '组织协同',
    bgGradient: 'from-emerald-900 via-teal-900 to-slate-900',
    linkUrl: '/activities',
    buttonText: '查看活动报名',
    status: 'ONLINE',
    targetAudience: 'TECH',
    sortOrder: 3
  }
];

// 文化成长任务
export const INITIAL_TASKS: Task[] = [
  {
    id: 'tsk_01',
    title: '阅读今日企业文化早报',
    description: '了解公司最新战略动向与各业务线价值观标杆案例',
    type: 'DAILY',
    expReward: 20,
    pointReward: 10,
    progress: 0,
    target: 1,
    status: 'TODO',
    icon: 'BookOpen'
  },
  {
    id: 'tsk_02',
    title: '在夸夸墙向1位同事致谢',
    description: '发现身边伙伴的闪光点，传递企业温度与同侪认可',
    type: 'DAILY',
    expReward: 50,
    pointReward: 25,
    progress: 0,
    target: 1,
    status: 'TODO',
    icon: 'HeartHandshake'
  },
  {
    id: 'tsk_03',
    title: '在动态广场发表工作心得',
    description: '在动态广场发表工作心得，并用 #极致创新 添加标签',
    type: 'DAILY',
    expReward: 30,
    pointReward: 15,
    progress: 0,
    target: 1,
    status: 'TODO',
    icon: 'MessageSquarePlus'
  },
  {
    id: 'tsk_04',
    title: '本周报名参与任意1项文化活动',
    description: '走出会位与跨部门伙伴面对面交流，激发跨界灵感',
    type: 'WEEKLY',
    expReward: 100,
    pointReward: 50,
    progress: 0,
    target: 1,
    status: 'TODO',
    icon: 'CalendarCheck'
  },
  {
    id: 'tsk_05',
    title: '累计获得同事赞誉感谢达 50 次',
    description: '践行客户第一与坦诚合作，赢得同侪深度信赖',
    type: 'ACHIEVEMENT',
    expReward: 300,
    pointReward: 150,
    progress: 0,
    target: 50,
    status: 'TODO',
    icon: 'Award'
  }
];

// 社区 Feed 动态
export const INITIAL_POSTS: Post[] = [
  {
    id: 'post_101',
    author: {
      id: 'usr_002',
      name: '陈峻峰',
      avatar: PERSON_AVATARS.chenJunfeng,
      department: '基础架构部',
      jobTitle: '技术专家',
      level: 5
    },
    content: '历时三个月，我们的核心分布式服务网关终于在今天凌晨顺利完成全量灰度切割！零故障、零丢包，P99 延迟降低了 42%。特别感谢中间件与云原生团队的兄弟们日夜坚守，这就是“追求极致、追求卓越”的最好注脚！',
    images: [
      sceneHackathonImg,
      sceneCultureCollabImg
    ],
    topic: '技术突破',
    tags: ['极致创新', '组织协同', '架构攻坚'],
    likesCount: 128,
    commentsCount: 24,
    collectCount: 35,
    isLiked: false,
    isCollected: false,
    isTop: true,
    createdAt: '2026-12-16T19:00:00+08:00'
  },
  {
    id: 'post_102',
    author: {
      id: 'usr_003',
      name: '苏曼宁',
      avatar: PERSON_AVATARS.suManning,
      department: '人力资源与文化部',
      jobTitle: '文化运营专家',
      level: 4
    },
    content: '今天在茶水间看到了大家自发组织的“好书漂流角”，第一周就已经有超过 60 本关于敏捷管理、UI 设计和心理学的书籍被借阅！这就是我们期待的“坦诚有爱、共同成长”的学习型组织。欢迎大家继续把好书分享出来~',
    images: [
      sceneVolunteerReadingImg
    ],
    topic: '暖心日常',
    tags: ['坦诚有爱', '读书分享', '文化角落'],
    likesCount: 86,
    commentsCount: 15,
    collectCount: 19,
    isLiked: true,
    isCollected: true,
    isTop: false,
    createdAt: '2026-12-16T17:00:00+08:00'
  },
  {
    id: 'post_103',
    author: {
      id: 'usr_004',
      name: '黄展博',
      avatar: PERSON_AVATARS.huangZhanbo,
      department: '客户成功部',
      jobTitle: '华南区解决方案经理',
      level: 3
    },
    content: '刚收到华南某标杆客户 CEO 发来的感谢信：“在暴雨突发网络中断的紧急关头，翼声团队在 20 分钟内完成异地双活切换，保证了我们千万级订单平稳结算”。这不仅是技术的胜利，更是我们把“客户第一”刻在骨子里的实际体现！',
    images: [],
    topic: '客户声音',
    tags: ['客户第一', '担当共赢'],
    likesCount: 94,
    commentsCount: 12,
    collectCount: 22,
    isLiked: false,
    isCollected: false,
    isTop: false,
    createdAt: '2026-12-15T17:30:00+08:00'
  }
];

// 夸夸墙数据（文化感谢卡）
export const INITIAL_PRAISE_CARDS: PraiseCard[] = [
  {
    id: 'prz_01',
    sender: {
      id: 'usr_005',
      name: '韩筱婷',
      avatar: PERSON_AVATARS.hanXiaoting,
      department: '交互体验设计组'
    },
    recipient: {
      id: 'usr_001',
      name: '林语澄',
      avatar: PERSON_AVATARS.linYucheng,
      department: '平台研发中心 · 架构部'
    },
    valueTag: '极致创新',
    message: '语澄在设计组件库时，不仅完美还原了无缝暗黑模式和设计Token，还主动帮前端团队优化了首屏打包体积，合作起来极其丝滑，太靠谱了！',
    pointGift: 50,
    cardTheme: 'blue',
    likesCount: 46,
    isLiked: false,
    isOpened: false,
    createdAt: '2026-12-16T20:30:00+08:00'
  },
  {
    id: 'prz_02',
    sender: {
      id: 'usr_006',
      name: '赵承宇',
      avatar: PERSON_AVATARS.zhaoChengyu,
      department: '智能算法实验室'
    },
    recipient: {
      id: 'usr_007',
      name: '吴思涵',
      avatar: PERSON_AVATARS.wuSihan,
      department: '数据工程团队'
    },
    valueTag: '敏捷协同',
    message: '思涵在深夜帮我们紧急重刷了 10TB 的语料管道清洗脚本，面对突发情况毫无怨言，敏捷响应无缝支持，给数据工程团队点赞！',
    pointGift: 30,
    cardTheme: 'amber',
    likesCount: 38,
    isLiked: true,
    createdAt: '2026-12-16T19:00:00+08:00'
  },
  {
    id: 'prz_03',
    sender: {
      id: 'usr_008',
      name: '陆伟明',
      avatar: PERSON_AVATARS.luWeiming,
      department: '国际业务拓展组'
    },
    recipient: {
      id: 'usr_009',
      name: '唐雪晴',
      avatar: PERSON_AVATARS.tangXueqing,
      department: '法务与合规部'
    },
    valueTag: '客户第一',
    message: '面对海外跨时区的紧急商务合同评审，雪晴跨时区协同连续跟进，给出了极其详实的合规风险指引，为拿下千万大单保驾护航！',
    pointGift: 40,
    cardTheme: 'emerald',
    likesCount: 52,
    isLiked: false,
    createdAt: '2026-12-15T15:20:00+08:00'
  }
];

// 文化活动
export const INITIAL_ACTIVITIES: Activity[] = [
  {
    id: 'act_001',
    title: '2026 翼声极客创新 Hackathon 48H 极限挑战',
    cover: sceneHackathonImg,
    category: 'TECH_TALK',
    status: 'REGISTRATION',
    startTime: '2026-11-20 09:00',
    location: '园区 B 栋 5 层创新工场',
    enrolledCount: 68,
    maxCount: 120,
    isEnrolled: true,
    enrollmentStatus: 'CONFIRMED',
    expReward: 150,
    pointReward: 80,
    description: '以“企业文化 + AI协同”为主题，鼓励跨业务线随机抽签组队，48小时产出原型产品。',
    customFormFields: ['T恤尺码 (S/M/L/XL)', '是否自带电脑外设', '用餐偏好 (常规/素食)']
  },
  {
    id: 'act_002',
    title: '暖心公益：阳光助学“翼起读好书”志愿活动',
    cover: sceneVolunteerReadingImg,
    category: 'VOLUNTEER',
    status: 'REGISTRATION',
    startTime: '2026-11-25 14:00',
    location: '线上直播间 / 社区服务站',
    enrolledCount: 50,
    maxCount: 50,
    isEnrolled: false,
    enrollmentStatus: undefined,
    expReward: 100,
    pointReward: 60,
    description: '为乡村小学孩子们连线朗读童话故事与科普绘本，用爱心传递社会责任。',
    customFormFields: ['擅长朗读书目类型', '是否能周六参加']
  },
  {
    id: 'act_003',
    title: '翼声活力运动季：秋季星空荧光夜跑 5KM',
    cover: sceneNightRunImg,
    category: 'SPORTS',
    status: 'REGISTRATION',
    startTime: '2026-11-18 19:30',
    location: '科技园中心湖环湖步道',
    enrolledCount: 89,
    maxCount: 100,
    isEnrolled: false,
    expReward: 80,
    pointReward: 40,
    description: '强健体魄、释放压力！现场提供荧光手环、定制运动毛巾与补给能量棒。'
  }
];

// 积分商城商品与企业内部福利目录
export const INITIAL_MALL_ITEMS: MallItem[] = [
  {
    id: 'gift_01',
    title: '周边开瓶器',
    points: 1680,
    stock: 58,
    category: 'CULTURE_GIFT',
    image: gift01Img,
    salesCount: 86,
    deliveryType: 'PICKUP',
    desc: '融入企业文化元素的定制款，日常使用与收藏皆宜。'
  },
  {
    id: 'gift_02',
    title: '自动闭合收纳袋',
    points: 1950,
    stock: 56,
    category: 'OFFICE',
    image: gift02Img,
    salesCount: 82,
    deliveryType: 'PICKUP',
    desc: '精选实用好物，让工作与生活更从容。'
  },
  {
    id: 'gift_03',
    title: '手提袋',
    points: 2180,
    stock: 54,
    category: 'CULTURE_GIFT',
    image: gift03Img,
    salesCount: 78,
    deliveryType: 'PICKUP',
    desc: '融入企业文化元素的定制款，日常使用与收藏皆宜。'
  },
  {
    id: 'gift_04',
    title: '精品笔记本',
    points: 2680,
    stock: 52,
    category: 'CULTURE_GIFT',
    image: gift04Img,
    salesCount: 74,
    deliveryType: 'PICKUP',
    desc: '融入企业文化元素的定制款，日常使用与收藏皆宜。'
  },
  {
    id: 'gift_05',
    title: '手工咖啡',
    points: 2980,
    stock: 50,
    category: 'COUPON',
    image: gift05Img,
    salesCount: 70,
    deliveryType: 'INSTANT_COUPON',
    desc: '园区内核销使用，兑换后即时到账。'
  },
  {
    id: 'gift_06',
    title: '折叠伞',
    points: 3480,
    stock: 48,
    category: 'OFFICE',
    image: gift06Img,
    salesCount: 66,
    deliveryType: 'PICKUP',
    desc: '精选实用好物，让工作与生活更从容。'
  },
  {
    id: 'gift_07',
    title: '艾灸锤',
    points: 3750,
    stock: 46,
    category: 'OFFICE',
    image: gift07Img,
    salesCount: 62,
    deliveryType: 'PICKUP',
    desc: '精选实用好物，让工作与生活更从容。'
  },
  {
    id: 'gift_08',
    title: '午休 U 型枕',
    points: 4080,
    stock: 44,
    category: 'OFFICE',
    image: gift08Img,
    salesCount: 58,
    deliveryType: 'PICKUP',
    desc: '精选实用好物，让工作与生活更从容。'
  },
  {
    id: 'gift_09',
    title: '桌面小风扇',
    points: 4560,
    stock: 42,
    category: 'OFFICE',
    image: gift09Img,
    salesCount: 54,
    deliveryType: 'PICKUP',
    desc: '提升工位效率的小装备，每天都在用。'
  },
  {
    id: 'gift_10',
    title: '雨伞',
    points: 4880,
    stock: 40,
    category: 'OFFICE',
    image: gift10Img,
    salesCount: 50,
    deliveryType: 'PICKUP',
    desc: '精选实用好物，让工作与生活更从容。'
  },
  {
    id: 'gift_11',
    title: '洗浴旅行套装',
    points: 5570,
    stock: 38,
    category: 'OFFICE',
    image: gift11Img,
    salesCount: 46,
    deliveryType: 'PICKUP',
    desc: '精选实用好物，让工作与生活更从容。'
  },
  {
    id: 'gift_12',
    title: '玻璃餐具 6 件套',
    points: 5890,
    stock: 36,
    category: 'OFFICE',
    image: gift12Img,
    salesCount: 42,
    deliveryType: 'PICKUP',
    desc: '精选实用好物，让工作与生活更从容。'
  },
  {
    id: 'gift_13',
    title: '专属文化纪念品',
    points: 7880,
    stock: 34,
    category: 'BENEFIT',
    image: gift13Img,
    salesCount: 38,
    deliveryType: 'HR_APPROVAL',
    desc: '仅为公司员工开放的专属福利。'
  },
  {
    id: 'gift_14',
    title: '保温杯',
    points: 9800,
    stock: 32,
    category: 'CULTURE_GIFT',
    image: gift14Img,
    salesCount: 34,
    deliveryType: 'PICKUP',
    desc: '融入企业文化元素的定制款，日常使用与收藏皆宜。'
  },
  {
    id: 'gift_15',
    title: '充电宝',
    points: 13800,
    stock: 30,
    category: 'OFFICE',
    image: gift15Img,
    salesCount: 30,
    deliveryType: 'PICKUP',
    desc: '品质数码好物，积分兑换带回家。'
  },
  {
    id: 'gift_16',
    title: '公司月卡停车券',
    points: 14800,
    stock: 28,
    category: 'BENEFIT',
    image: gift16Img,
    salesCount: 26,
    deliveryType: 'HR_APPROVAL',
    desc: '弹性福利权益，提交后经审批生效。'
  },
  {
    id: 'gift_17',
    title: '智能手环',
    points: 17800,
    stock: 26,
    category: 'OFFICE',
    image: gift17Img,
    salesCount: 22,
    deliveryType: 'PICKUP',
    desc: '品质数码好物，积分兑换带回家。'
  },
  {
    id: 'gift_18',
    title: '筋膜枪',
    points: 19800,
    stock: 24,
    category: 'OFFICE',
    image: gift18Img,
    salesCount: 18,
    deliveryType: 'PICKUP',
    desc: '品质数码好物，积分兑换带回家。'
  },
  {
    id: 'gift_19',
    title: '品牌拉杆箱',
    points: 29800,
    stock: 22,
    category: 'OFFICE',
    image: gift19Img,
    salesCount: 14,
    deliveryType: 'PICKUP',
    desc: '品质数码好物，积分兑换带回家。'
  }
];

// 商城兑换订单
export const INITIAL_ORDERS: MallOrder[] = [
  {
    id: 'ord_1001',
    userId: 'usr_001',
    userName: '林语澄',
    itemId: 'item_02',
    itemTitle: '定制哑光不锈钢保温随行咖啡杯',
    itemImage: coffeeTumblerImg,
    pointsSpent: 428,
    status: 'COMPLETED',
    exchangeTime: '2026-10-25 14:30',
    pickupLocation: 'A座前台文化驿站',
    deliveryType: 'PICKUP'
  },
  {
    id: 'ord_1002',
    userId: 'usr_001',
    userName: '林语澄',
    itemId: 'item_04',
    itemTitle: '园区品牌咖啡馆工作日畅饮周卡',
    itemImage: '',
    pointsSpent: 247,
    status: 'PENDING_DELIVERY',
    exchangeTime: '2026-11-01 10:15',
    pickupLocation: 'B座大堂咖啡吧核销柜台',
    deliveryType: 'PICKUP'
  }
];

// 优惠券
export const INITIAL_COUPONS: Coupon[] = [
  { id: 'cpn_1', title: '全家便利店满30减10券', category: 'DINING', discountText: '减 ¥10', expiresAt: '2026-11-30', isUsed: false },
  { id: 'cpn_2', title: '星巴克大杯升特大杯特权', category: 'COFFEE', discountText: '免费升杯', expiresAt: '2026-12-15', isUsed: false },
  { id: 'cpn_3', title: '科技园地下停车场免费停车日券', category: 'PARKING', discountText: '全免 1 天', expiresAt: '2026-11-20', isUsed: true }
];

// 荣誉榜样与名人堂
export const INITIAL_HONORS: Honor[] = [
  {
    id: 'hnr_01',
    title: '2025 年度风云人物',
    recipientName: '林语澄',
    recipientAvatar: PERSON_AVATARS.linYucheng,
    recipientDept: '平台研发中心 · 架构部',
    year: '2025',
    category: 'ANNUAL_STAR',
    reason: '主导分布式核心系统重构，以极致创新与技术担当，支撑业务实现 10x 跃迁，树立全员技术标杆。',
    certificateNo: 'YS-HONOR-2025-001',
    isHallOfFame: true
  },
  {
    id: 'hnr_02',
    title: '年度极客创新先锋',
    recipientName: '陈峻峰',
    recipientAvatar: PERSON_AVATARS.chenJunfeng,
    recipientDept: '基础架构部',
    year: '2025',
    category: 'TECH_PIONEER',
    reason: '自研高性能网关组件，抗住了多次超级流量高峰，零故障交付，践行卓越工程文化。',
    certificateNo: 'YS-HONOR-2025-014',
    isHallOfFame: true
  },
  {
    id: 'hnr_03',
    title: '文化传播卓越使者',
    recipientName: '苏曼宁',
    recipientAvatar: PERSON_AVATARS.suManning,
    recipientDept: '人力资源与文化部',
    year: '2025',
    category: 'CULTURE_AMBASSADOR',
    reason: '创办茶水间读书漂流角与同侪认可行动，推动组织温情与学习氛围持续升温。',
    certificateNo: 'YS-HONOR-2025-028',
    isHallOfFame: false
  },
  {
    id: 'hnr_04',
    title: '十周年功勋奉献大奖 (名人堂传奇)',
    recipientName: '王守模',
    recipientAvatar: PERSON_AVATARS.wangShoumo,
    recipientDept: '公司管理层',
    year: '2024',
    category: 'HALL_OF_FAME',
    reason: '从车库初创到全球独角兽，十年如一日践行“用科技传递组织温度”，奠定企业精神底色。',
    certificateNo: 'YS-HOF-LEGEND-001',
    isHallOfFame: true
  }
];

// 消息中心通知
export const INITIAL_NOTICES: NoticeMessage[] = [
  {
    id: 'ntc_01',
    type: 'INTERACT',
    title: '收到新的文化感谢卡',
    content: '同事「韩筱婷」向你发送了一张【极致创新】感谢卡，并附赠 50 积分！',
    targetUrl: '/community?tab=praise',
    isRead: false,
    createdAt: '2026-12-16T20:30:00+08:00'
  },
  {
    id: 'ntc_02',
    type: 'ACTIVITY',
    title: '活动报名确认通知',
    content: '你报名的「2026 翼声极客创新 Hackathon 48H」已审核通过，请查收日程提醒。',
    targetUrl: '/activities',
    isRead: false,
    createdAt: '2026-12-16T19:00:00+08:00'
  },
  {
    id: 'ntc_03',
    type: 'POINT',
    title: '每日成长奖励入账',
    content: '完成每日签到，经验值 +30 EXP，可用积分 +15 Point 已自动存入账户。',
    targetUrl: '/growth',
    isRead: false,
    createdAt: '2026-12-16T09:00:00+08:00'
  },
  {
    id: 'ntc_04',
    type: 'SYSTEM',
    title: '全员文化季正式启动',
    content: '本年度企业文化季启航，邀请所有伙伴在夸夸墙传递同侪认可。',
    targetUrl: '/culture',
    isRead: true,
    createdAt: '2026-12-15T10:00:00+08:00'
  }
];

// 首页后台配置模块开关
export const INITIAL_MODULE_CONFIG: DashboardModuleConfig = {
  showBanner: true,
  showQuickActions: true,
  showTasks: true,
  showFeed: true,
  showActivities: true,
  showGrowthCard: true,
};

// 后台审计日志
export const INITIAL_AUDIT_LOGS: AuditLog[] = [
  { id: 'log_1', operator: '文化管理员 (赵雅)', action: '更新 Banner 配置', target: '上线 2026 文化季主题 Banner', time: '2026-11-02 14:20' },
  { id: 'log_2', operator: 'HR运营 (苏曼宁)', action: '审核通过活动', target: '2026 翼声极客创新 Hackathon', time: '2026-11-01 17:40' },
  { id: 'log_3', operator: '超级管理员 (王守模)', action: '调整权限配置', target: '为架构部开放跨部门点赞特权', time: '2026-10-30 11:15' }
];
