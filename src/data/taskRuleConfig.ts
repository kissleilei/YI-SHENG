/**
 * 成长任务规则统一配置（单一事实源，2026-12-19）
 *
 * 背景 / 修复的两个 bug：
 *  1) 后台「成长任务管理」原先只编辑 taskTemplates 的 5 条模板，
 *     而前台「每日任务」实际还有 2 条被动任务、4 条进阶任务硬编码在 GrowthView.vue，
 *     后台看不到也改不了。
 *  2) 前台橙色规则行 taskRewardText() 是写死的 map，后台改了经验/积分数值后文案不变，
 *     且没有地方编辑这条文案。
 *
 * 本文件把前台全部可见任务（4 每日额度 + 2 被动 + 4 进阶质量行为）集中到一处：
 *  - 标题 / 说明 / 规则文案 / 经验 / 积分 / 目标 / 图标 全部可编辑
 *  - 规则文案支持「自动（占位符随数值联动）」与「自定义」两种模式
 *  - localStorage 持久化，并提供默认值回退，保证首次进入与旧数据兼容
 *  - activityPoints.ts / expRules.ts 的发放数值也从这里叠加覆盖，改数值真正生效
 */
import type { Task } from '@/types';

export type RuleGroup = 'DAILY' | 'PASSIVE' | 'ADVANCED';
export type RewardTextMode = 'auto' | 'custom';

export interface TaskRule {
  /** 稳定 id，同时作为各类映射的键 */
  id: string;
  group: RuleGroup;
  title: string;
  /** 灰色说明行（后台可直接编辑） */
  description: string;
  /** 橙色规则文案模板，支持 {exp} {per} {target} {cap} {step} 占位符 */
  rewardTextTpl: string;
  /** 文案模式：auto=随数值自动生成；custom=使用 rewardTextCustom */
  rewardTextMode: RewardTextMode;
  /** 自定义规则文案（rewardTextMode=custom 时生效） */
  rewardTextCustom: string;
  icon: string;
  /** 行为触发键（与 activityPoints 的 action / expRules 的 source 一致） */
  trigger: string;
  /** 发放经验（每日任务=达标一次性经验；进阶=单次经验） */
  expReward: number;
  /** 单次积分（每日=每次积分；进阶=单次配套积分） */
  pointReward: number;
  /** 目标次数 / 进度上限 */
  target: number;
  /** 被动任务：多少实例折算 1 个积分单位（被赞 5、被评 2） */
  step?: number;
  /** 展示上限（被赞 6 / 被评 4 / 发布 20） */
  cap?: number;
}

const STORAGE_KEY = 'yisheng_task_rule_config_v1';

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function safeWrite(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 配额满则忽略 */ }
}

/** 默认规则：数值与文案全部来自当前线上口径，保证零回归 */
export const DEFAULT_TASK_RULES: TaskRule[] = [
  // —— 每日额度任务（对应 activityPoints.RULES basic）——
  {
    id: 'tsk_checkin', group: 'DAILY', title: '每日签到',
    description: '每日签到一次，获得 5 经验 + 10 积分',
    rewardTextTpl: '完成即得 +{exp} 经验 / +{per} 积分', rewardTextMode: 'auto', rewardTextCustom: '',
    icon: 'Sparkles', trigger: 'CHECKIN', expReward: 5, pointReward: 10, target: 1, cap: 10
  },
  {
    id: 'tsk_like', group: 'DAILY', title: '点赞互动',
    description: '为同事的动态点赞，每次 2 积分；当日满 5 次再得 10 经验',
    rewardTextTpl: '每次 +{per} 积分 · 当日满 {target} 次 +{exp} 经验', rewardTextMode: 'auto', rewardTextCustom: '',
    icon: 'HeartHandshake', trigger: 'LIKE', expReward: 10, pointReward: 2, target: 5, cap: 10
  },
  {
    id: 'tsk_comment', group: 'DAILY', title: '评论互动',
    description: '评论同事的动态，每条 5 积分；当日满 2 条再得 10 经验',
    rewardTextTpl: '每条 +{per} 积分 · 当日满 {target} 条 +{exp} 经验', rewardTextMode: 'auto', rewardTextCustom: '',
    icon: 'MessageSquarePlus', trigger: 'COMMENT', expReward: 10, pointReward: 5, target: 2, cap: 10
  },
  {
    id: 'tsk_post', group: 'DAILY', title: '发布动态',
    description: '发布工作心得动态，每条 10 积分，每日最多 20 分',
    rewardTextTpl: '每条 +{per} 积分 · 每日上限 {cap} 分', rewardTextMode: 'auto', rewardTextCustom: '',
    icon: 'BookOpen', trigger: 'POST', expReward: 0, pointReward: 10, target: 2, cap: 20
  },
  // —— 被动成长任务（对应 activityPoints.RULES advanced）——
  {
    id: 'adv_LIKE_RECEIVED', group: 'PASSIVE', title: '动态被点赞',
    description: '别人为你的动态点赞即可获得：每 5 个赞 +2 分，每日最多 6 分（需 15 个赞）。同一人当天只计 1 次。',
    rewardTextTpl: '被动获得 · 上限 {cap} 分', rewardTextMode: 'auto', rewardTextCustom: '',
    icon: 'HeartHandshake', trigger: 'LIKE_RECEIVED', expReward: 0, pointReward: 2, target: 6, step: 5, cap: 6
  },
  {
    id: 'adv_COMMENT_RECEIVED', group: 'PASSIVE', title: '动态被评论',
    description: '别人评论你的动态即可获得：每 2 条评论 +2 分，每日最多 4 分（需 4 条）。互刷互动不计分。',
    rewardTextTpl: '被动获得 · 上限 {cap} 分', rewardTextMode: 'auto', rewardTextCustom: '',
    icon: 'MessageSquarePlus', trigger: 'COMMENT_RECEIVED', expReward: 0, pointReward: 2, target: 4, step: 2, cap: 4
  },
  // —— 进阶质量行为（对应 expRules.EXP_SOURCES）——
  {
    id: 'q精', group: 'ADVANCED', title: '精选创作者·动态入选精选',
    description: '动态被运营加精/入选精选，经验+40、积分+20，次数不限制',
    rewardTextTpl: '经验 +{exp} / 积分 +{per} · 不限次数', rewardTextMode: 'auto', rewardTextCustom: '',
    icon: 'Sparkles', trigger: 'FEATURED', expReward: 40, pointReward: 20, target: 9999
  },
  {
    id: 'q收夸', group: 'ADVANCED', title: '暖心回响·收到夸夸卡',
    description: '收到跨部门实名夸夸卡，经验+30、积分+20，每月最多25张 / 500积分，同配对90天内仅首张计分',
    rewardTextTpl: '经验 +{exp} / 积分 +{per} · 每月上限 {target} 张', rewardTextMode: 'auto', rewardTextCustom: '',
    icon: 'HeartHandshake', trigger: 'PRAISE_RECEIVED', expReward: 30, pointReward: 20, target: 25
  },
  {
    id: 'q送夸', group: 'ADVANCED', title: '赞美传递·送出夸夸卡',
    description: '赠送跨部门实名夸夸卡，经验+10、积分+2，每周最多送1张计分',
    rewardTextTpl: '经验 +{exp} / 积分 +{per} · 每周上限 {target} 张', rewardTextMode: 'auto', rewardTextCustom: '',
    icon: 'HeartHandshake', trigger: 'PRAISE_SENT', expReward: 10, pointReward: 2, target: 1
  },
  {
    id: 'q故事', group: 'ADVANCED', title: '故事入库·文化故事被收录',
    description: '文化故事/案例收录官方故事库，经验+120、积分+50，次数不限制',
    rewardTextTpl: '经验 +{exp} / 积分 +{per} · 不限次数', rewardTextMode: 'auto', rewardTextCustom: '',
    icon: 'BookOpen', trigger: 'STORY', expReward: 120, pointReward: 50, target: 9999
  }
];

function cloneRules(): TaskRule[] { return DEFAULT_TASK_RULES.map(r => ({ ...r })); }

/** 读取配置：兼容旧数据（缺字段按默认值补齐），保证新增字段不丢失 */
export function loadTaskRules(): TaskRule[] {
  const saved = safeRead<TaskRule[] | null>(STORAGE_KEY, null);
  if (!Array.isArray(saved) || !saved.length) return cloneRules();
  return DEFAULT_TASK_RULES.map(def => {
    const hit = saved.find(s => s && s.id === def.id);
    if (!hit) return { ...def };
    return {
      ...def,
      ...hit,
      rewardTextMode: hit.rewardTextMode === 'custom' ? 'custom' : 'auto',
      rewardTextTpl: hit.rewardTextTpl || def.rewardTextTpl,
      description: hit.description ?? def.description
    };
  });
}

export function saveTaskRules(rules: TaskRule[]): void {
  safeWrite(STORAGE_KEY, rules);
}

export function resetTaskRules(): void {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* 忽略 */ }
}

/** 用占位符把规则数值渲染成文案；auto 模式下随数值实时变化 */
export function renderRewardText(rule: TaskRule): string {
  if (rule.rewardTextMode === 'custom') return rule.rewardTextCustom || rule.rewardTextTpl;
  return (rule.rewardTextTpl || '')
    .replace(/\{exp\}/g, String(rule.expReward))
    .replace(/\{per\}/g, String(rule.pointReward))
    .replace(/\{target\}/g, String(rule.target))
    .replace(/\{cap\}/g, String(rule.cap ?? rule.target))
    .replace(/\{step\}/g, String(rule.step ?? 1));
}

/** 按 id / 触发键取规则，找不到返回 undefined（调用方负责兜底） */
export function findRuleById(id: string): TaskRule | undefined {
  return loadTaskRules().find(r => r.id === id);
}
export function findRuleByTrigger(trigger: string): TaskRule | undefined {
  return loadTaskRules().find(r => r.trigger === trigger);
}

/** 把规则展示字段合并到一条任务对象（保留调用方的 progress/status） */
export function applyRuleToTask(task: Task): Task {
  const rule = findRuleById(task.id) || findRuleByTrigger(task.trigger || '');
  if (!rule) return task;
  return {
    ...task,
    title: rule.title,
    description: rule.description,
    icon: rule.icon,
    expReward: rule.expReward,
    pointReward: rule.pointReward,
    target: rule.target
  } as Task;
}

export const RULE_GROUP_LABEL: Record<RuleGroup, string> = {
  DAILY: '每日任务',
  PASSIVE: '被动成长',
  ADVANCED: '进阶质量行为'
};
