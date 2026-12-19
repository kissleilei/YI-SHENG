/**
 * 活跃度积分额度引擎（2026-12-14，V13 任务积分体系）
 *
 * 只负责「算本次该发多少分 + 去重 + 日额度账本」，不直接写积分账户
 * （账户写入仍由 api.ts 的各业务方法负责，避免双重写入）。
 * 账本变更后会触发 pointsSync 推送到服务端。
 *
 * 规则（用户拍板）：
 *  - 每日基础（封顶 50）：签到10(1次) / 点赞2(上限10) / 评论5(上限10) / 发动态10(上限20)
 *  - 每日进阶（封顶 10）：动态被赞每5个+2(顶6) / 被评每2条+2(顶4)
 *  - 去重键（评价人|动态id|日期）防重复刷；进阶互刷只不计分+审计，不扣分
 */
import { getStored, setStored } from './api';
import { schedulePointsPush } from './pointsSync';
import { findRuleByTrigger } from '@/data/taskRuleConfig';

// 与 pointsSync 的 KEYS.quota 保持一致（按 uid 后缀隔离）
const QUOTA_KEY = 'yisheng_daily_quota_v2';
function quotaKey(uid: string): string { return `${QUOTA_KEY}:${uid}`; }

export type AwardAction =
  | 'CHECKIN' | 'LIKE' | 'COMMENT' | 'POST'
  | 'LIKE_RECEIVED' | 'COMMENT_RECEIVED';

interface DailyQuota {
  date: string;
  basic: number;      // 当日基础已发
  advanced: number;   // 当日进阶已发
  /** 进阶分项已发（用于任务中心展示被赞/被评各自进度） */
  advancedDetail?: Record<string, number>;
  counters: Record<string, number>;
  dedupe: string[];   // 已计分的去重键
}

const RULES: Record<AwardAction, { per: number; cat: 'basic' | 'advanced' }> = {
  CHECKIN: { per: 10, cat: 'basic' },
  LIKE: { per: 2, cat: 'basic' },
  COMMENT: { per: 5, cat: 'basic' },
  POST: { per: 10, cat: 'basic' },
  LIKE_RECEIVED: { per: 2, cat: 'advanced' },
  COMMENT_RECEIVED: { per: 2, cat: 'advanced' }
};
// 每类行为的单次次数上限（拿满各自额度的次数）
const BEHAVIOR_MAX: Partial<Record<AwardAction, number>> = {
  CHECKIN: 1, LIKE: 5, COMMENT: 2, POST: 2
};
const BASIC_TOTAL_CAP = 50;
const ADVANCED_TOTAL_CAP = 10;

/**
 * 2026-12-19：发放数值以统一配置为准（后台改积分/经验后立即生效）。
 * 读取失败时回退到上面的硬编码默认值，保证零回归。
 *  - per    ← 规则.pointReward（单次积分）
 *  - max    ← 规则.target（达成次数，仅基础任务）
 *  - step   ← 规则.step（被动任务折算档数：被赞/被评）
 *  - exp    ← 规则.expReward × 发放档数（下方 decideAward 用）
 */
function ruleForAction(action: AwardAction): {
  per: number; cat: 'basic' | 'advanced'; max?: number; step?: number; exp: number;
} {
  const base = RULES[action];
  const r = findRuleByTrigger(action);
  if (!r) return { ...base, exp: 0 };
  const maxMap: Partial<Record<AwardAction, number>> = {
    CHECKIN: r.target, LIKE: r.target, COMMENT: r.target, POST: r.target
  };
  return {
    per: r.pointReward,
    cat: base.cat,
    max: base.cat === 'basic' ? (maxMap[action] ?? BEHAVIOR_MAX[action]) : undefined,
    step: r.step,
    exp: r.expReward
  };
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function loadQuota(uid: string): DailyQuota {
  const q = getStored<DailyQuota>(quotaKey(uid), {
    date: '', basic: 0, advanced: 0, advancedDetail: {}, counters: {}, dedupe: []
  });
  if (q.date !== today()) {
    return { date: today(), basic: 0, advanced: 0, advancedDetail: {}, counters: {}, dedupe: [] };
  }
  // 兼容旧账本（无 advancedDetail 字段）
  if (!q.advancedDetail) q.advancedDetail = {};
  return q;
}

export interface AwardDecision {
  granted: number;   // 本次应发积分（0 = 因上限/去重/次数已满不发）
  exp: number;       // 对应 EXP = 积分×2
  capped: boolean;   // 是否因额度上限被截断
}

/**
 * 计算某行为本次应发的积分，并登记额度账本。
 * 注意：调用方负责把 granted 累加到 point/growth/flows；本函数只返回决策。
 *
 * @param uid 用户 id
 * @param action 行为类型
 * @param opts.dedupeKey 去重键；当天已存在则本次不发（进阶/防重用）
 * @param opts.step 阶梯原始计数（被赞传有效赞数、被评传有效评论数）；按 /5、/2 折算档数
 */
export function decideAward(
  uid: string,
  action: AwardAction,
  opts: { dedupeKey?: string; step?: number } = {}
): AwardDecision {
  const rule = ruleForAction(action);
  const quota = loadQuota(uid);
  const none: AwardDecision = { granted: 0, exp: 0, capped: false };

  // 去重
  if (opts.dedupeKey) {
    if (quota.dedupe.includes(opts.dedupeKey)) return none;
    quota.dedupe.push(opts.dedupeKey);
  }

  // 行为次数上限（以统一配置为准）
  const max = rule.max;
  if (max !== undefined) {
    const used = quota.counters[action] || 0;
    if (used >= max) return none;
    quota.counters[action] = used + 1;
  }

  // 计算本次档数：进阶按有效互动数折算，其余每次 1 档（折算步长以配置为准）
  let units = 1;
  if (action === 'LIKE_RECEIVED' || action === 'COMMENT_RECEIVED') {
    const step = rule.step || (action === 'LIKE_RECEIVED' ? 5 : 2);
    units = Math.floor((opts.step || 0) / step);
  }
  const raw = rule.per * units;

  // 分类额度封顶
  const isBasic = rule.cat === 'basic';
  const catCap = isBasic ? BASIC_TOTAL_CAP : ADVANCED_TOTAL_CAP;
  const catUsed = isBasic ? quota.basic : quota.advanced;
  const available = Math.max(0, catCap - catUsed);
  const granted = Math.min(raw, available);
  if (isBasic) quota.basic += granted;
  else {
    quota.advanced += granted;
    // 分项累计（被赞/被评各自已发分）
    if (!quota.advancedDetail) quota.advancedDetail = {};
    quota.advancedDetail[action] = (quota.advancedDetail[action] || 0) + granted;
  }

  setStored(quotaKey(uid), quota);
  schedulePointsPush();

  return {
    granted,
    exp: granted * 2,
    capped: granted < raw
  };
}

/** 查询当日额度使用情况（供前端展示进度） */
export function getTodayQuota(uid: string): DailyQuota {
  return loadQuota(uid);
}

/** 重置某用户当日账本（测试用） */
export function resetQuota(uid: string): void {
  setStored(quotaKey(uid), { date: today(), basic: 0, advanced: 0, advancedDetail: {}, counters: {}, dedupe: [] });
}

/** 返回当前周标识（周一为界，如 '2026-W51'） */
function weekKey(): string {
  const d = new Date();
  const target = new Date(d.valueOf());
  const dayNr = (d.getDay() + 6) % 7; // 周一=0
  target.setDate(target.getDate() - dayNr + 3); // 本周四
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  const week = 1 + Math.round((target.getTime() - firstThursday.getTime()) / 604800000);
  return `${target.getFullYear()}-W${week}`;
}

/**
 * V13 周期重置：跨天重置 DAILY 任务、跨周重置 WEEKLY 任务（周一 00:00 为界）。
 * ACHIEVEMENT 永不重置。返回是否有变更（供 store 决定是否刷新）。
 */
export function resetTasksByPeriod(uid: string, tasks: Array<{ type: string; status: string; progress: number; target: number }>): boolean {
  const RESET_META_KEY = `yisheng_task_reset_meta:${uid}`;
  const meta = getStored<{ date: string; week: string }>(RESET_META_KEY, { date: '', week: '' });
  const d = today(), w = weekKey();
  let changed = false;
  const resetDaily = meta.date !== d;
  const resetWeekly = meta.week !== w;

  if (resetDaily || resetWeekly) {
    tasks.forEach(t => {
      const isDaily = t.type === 'DAILY';
      const isWeekly = t.type === 'WEEKLY';
      if ((isDaily && resetDaily) || (isWeekly && resetWeekly)) {
        if (t.status === 'DONE' || t.status === 'CLAIMABLE' || t.progress > 0) {
          t.status = 'TODO';
          t.progress = 0;
          changed = true;
        }
      }
    });
    setStored(RESET_META_KEY, { date: d, week: w });
    if (changed) schedulePointsPush();
  }
  return changed;
}
