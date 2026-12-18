/**
 * 翼声经验（EXP）体系规则表（2026-12-18，按《经验规则与双轨激励设计方案 V2.5》植入）
 *
 * 单一事实源：等级门槛/头衔/商城折扣/升级积分奖励/升级礼包、经验来源与上限。
 * 任何地方要等级/折扣/来源数值，均从这里取，避免多处硬编码打架。
 *
 * 核心口径：
 *  - 经验只增不减，决定等级（8 级，永久保留）
 *  - 经验独立上限：日 80 / 月 400 / 年 3600（与积分上限互不传导）
 *  - 经验来源：4 类质量行为（加精/收夸/送夸/故事入库）+ 每日任务 3 项（签到 +5 / 点赞满5次 +10 / 评论满2条 +10）
 *    配套积分按管理层最终数值（次数任务可突破积分日上限）
 */

export interface ExpLevelRule {
  level: number;
  title: string;
  /** 达到该等级所需累计经验 */
  requiredExp: number;
  /** 商城兑换折扣系数（1 = 无折扣） */
  discountRate: number;
  /** 折扣文案（用于等级权益/商城提示） */
  discountLabel: string;
  /** 升到该等级一次性奖励积分（0 = 无） */
  upgradePoints: number;
  /** 升到该等级一次性礼包名称（空 = 无） */
  gift: string;
  /** 等级权益文案（成长中心「成长权益」展示，逐条带勾选状态） */
  privileges: string[];
  badgeIcon: string;
}

export const EXP_LEVELS: ExpLevelRule[] = [
  {
    level: 1, title: '文化新芽', requiredExp: 0,
    discountRate: 1, discountLabel: '标准原价', upgradePoints: 0, gift: '',
    privileges: ['完成注册入场，开启成长记录', '签到/点赞/评论/发布领积分'],
    badgeIcon: '🌱'
  },
  {
    level: 2, title: '文化同行者', requiredExp: 200,
    discountRate: 1, discountLabel: '标准原价', upgradePoints: 200, gift: '',
    privileges: ['升级奖励 +200 积分', '专属身份徽章与主页等级展示', '可发起跨部门夸夸卡'],
    badgeIcon: '⭐'
  },
  {
    level: 3, title: '内容共创者', requiredExp: 800,
    discountRate: 1, discountLabel: '标准原价', upgradePoints: 400, gift: '新手文化礼包',
    privileges: ['升级奖励 +400 积分', '新手文化礼包', '内容优先进精选池/文化墙'],
    badgeIcon: '⚡'
  },
  {
    level: 4, title: '链接实践者', requiredExp: 1800,
    discountRate: 0.95, discountLabel: '95 折商城特权', upgradePoints: 1000, gift: '初级文化礼包',
    privileges: ['升级奖励 +1000 积分', '初级文化礼包', '商城兑换 95 折', '培训/内部分享优先报名权'],
    badgeIcon: '🏆'
  },
  {
    level: 5, title: '文化践行先锋', requiredExp: 5400,
    discountRate: 0.95, discountLabel: '95 折商城特权', upgradePoints: 2000, gift: '中级文化礼包',
    privileges: ['升级奖励 +2000 积分', '中级文化礼包', '商城兑换 95 折', '文化大使社群/工作坊准入', '文化作品署名权'],
    badgeIcon: '🔥'
  },
  {
    level: 6, title: '文化导师', requiredExp: 10800,
    discountRate: 0.9, discountLabel: '9 折商城特权', upgradePoints: 5000, gift: '高级文化礼包',
    privileges: ['升级奖励 +5000 积分', '高级文化礼包', '商城兑换 9 折', '专属金色个人主页装扮'],
    badgeIcon: '👑'
  },
  {
    level: 7, title: '文化领军者', requiredExp: 21600,
    discountRate: 0.88, discountLabel: '8.8 折商城特权', upgradePoints: 10000, gift: '尊享文化礼包',
    privileges: ['升级奖励 +10000 积分', '尊享文化礼包', '商城兑换 8.8 折', '年度文化名人堂展播'],
    badgeIcon: '💎'
  },
  {
    level: 8, title: '文化传承者', requiredExp: 49999,
    discountRate: 0.78, discountLabel: '78 折商城特权', upgradePoints: 30000, gift: '',
    privileges: ['升级奖励 +30000 积分', '商城兑换 78 折', '最高等级文化勋章加冕'],
    badgeIcon: '🌟'
  }
];

/** 经验独立上限（与积分上限互不传导） */
export const EXP_CAPS = { daily: 80, monthly: 400, yearly: 3600 } as const;

export type ExpSourceKey =
  | 'FEATURED' | 'PRAISE_RECEIVED' | 'PRAISE_SENT' | 'STORY'
  | 'DAILY_CHECKIN' | 'DAILY_LIKE' | 'DAILY_COMMENT';

export interface ExpSourceRule {
  key: ExpSourceKey;
  /** 成长中心任务名 */
  taskName: string;
  /** 单次经验 */
  exp: number;
  /** 单次配套积分（次数任务，可突破积分日上限） */
  points: number;
  /** 频次上限：每周次数（1 = 每周仅 1 张计分） */
  weekly?: number;
  /** 频次上限：每月次数 */
  monthly?: number;
  /** 配套积分月上限（如收夸夸卡月最多 500 积分） */
  monthlyPointsMax?: number;
  /** 同一「发送方→接收方」配对冷却天数（冷却期内仅首张计分） */
  pairCooldownDays?: number;
  /** 规则说明 */
  note: string;
}

/**
 * 4 类质量行为经验来源（V2.5 管理层最终口径）：
 *  精选 +40 EXP / +20 积分（不限）
 *  收夸夸卡 +30 EXP / +20 积分（月≤25张且月积分≤500）
 *  送夸夸卡 +10 EXP / +2 积分（每周≤1张）
 *  故事入库 +120 EXP / +50 积分（不限）
 */
export const EXP_SOURCES: Record<ExpSourceKey, ExpSourceRule> = {
  FEATURED: {
    key: 'FEATURED', taskName: '精选创作者·动态入选精选',
    exp: 40, points: 20, note: '动态被运营加精 / 入选精选，次数不限制'
  },
  PRAISE_RECEIVED: {
    key: 'PRAISE_RECEIVED', taskName: '暖心回响·收到夸夸卡',
    exp: 30, points: 20, monthly: 25, monthlyPointsMax: 500, pairCooldownDays: 90,
    note: '收到跨部门实名夸夸卡，每月最多 25 张 / 500 积分，同配对 90 天内仅首张计分'
  },
  PRAISE_SENT: {
    key: 'PRAISE_SENT', taskName: '赞美传递·送出夸夸卡',
    exp: 10, points: 2, weekly: 1, pairCooldownDays: 90,
    note: '赠送跨部门实名夸夸卡，每周最多 1 张计分，同对象 90 天内仅首张计分'
  },
  STORY: {
    key: 'STORY', taskName: '故事入库·文化故事被收录',
    exp: 120, points: 50, note: '文化故事 / 案例收录官方故事库，次数不限制'
  },
  // 2026-12-18 用户拍板：每日任务可获经验（配套积分仍由每日额度账本独立发放，不重复给分）
  DAILY_CHECKIN: {
    key: 'DAILY_CHECKIN', taskName: '每日签到',
    exp: 5, points: 0, note: '每日首次签到 +5 经验，每日 1 次'
  },
  DAILY_LIKE: {
    key: 'DAILY_LIKE', taskName: '点赞互动达标',
    exp: 10, points: 0, note: '当日点赞互动满 5 个一次性 +10 经验（不按次发经验）'
  },
  DAILY_COMMENT: {
    key: 'DAILY_COMMENT', taskName: '评论互动达标',
    exp: 10, points: 0, note: '当日评论互动满 2 条一次性 +10 经验（不按条发经验）'
  }
};

/** 根据累计经验计算等级（返回 1..8） */
export function levelForExp(exp: number): number {
  let lv = 1;
  for (const l of EXP_LEVELS) {
    if (exp >= l.requiredExp) lv = l.level;
  }
  return lv;
}

/** 取某等级的规则（越界回退到最高/最低级） */
export function levelRule(level: number): ExpLevelRule {
  return EXP_LEVELS.find(l => l.level === level)
    || EXP_LEVELS[Math.max(0, Math.min(EXP_LEVELS.length - 1, level - 1))];
}
