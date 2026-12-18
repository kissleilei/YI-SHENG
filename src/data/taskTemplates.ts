/**
 * 成长任务模板数据层（2026-12-03）
 * 后台「成长任务管理」编辑模板存 localStorage；
 * getSeedForUser 用模板生成新用户种子，后台保存时同步更新已存任务的展示字段（保留进度）。
 */
import type { Task } from '@/types';
// 直接用 localStorage，避免与 services/api.ts 循环依赖
function readJSON<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; }
  catch { return fallback; }
}
function writeJSON(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 配额满则忽略 */ }
}

const STORAGE_KEY = 'yisheng_task_templates_v2';

export const DEFAULT_TASK_TEMPLATES: Task[] = [
  {
    id: 'tsk_checkin',
    title: '每日签到',
    description: '每日签到一次，获得 5 经验 + 10 积分',
    type: 'DAILY', expReward: 5, pointReward: 10,
    progress: 0, target: 1, status: 'TODO', icon: 'Sparkles', trigger: 'CHECKIN'
  },
  {
    id: 'tsk_like',
    title: '点赞互动',
    description: '为同事的动态点赞，每次 2 积分；当日满 5 次再得 10 经验',
    type: 'DAILY', expReward: 10, pointReward: 2,
    progress: 0, target: 5, status: 'TODO', icon: 'HeartHandshake', trigger: 'LIKE'
  },
  {
    id: 'tsk_comment',
    title: '评论互动',
    description: '评论同事的动态，每条 5 积分；当日满 2 条再得 10 经验',
    type: 'DAILY', expReward: 10, pointReward: 5,
    progress: 0, target: 2, status: 'TODO', icon: 'MessageSquarePlus', trigger: 'COMMENT'
  },
  {
    id: 'tsk_post',
    title: '发布动态',
    description: '发布工作心得动态，每条 10 积分，每日最多 20 分',
    type: 'DAILY', expReward: 0, pointReward: 10,
    progress: 0, target: 2, status: 'TODO', icon: 'BookOpen', trigger: 'POST'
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
    icon: 'Award',
    trigger: 'RECEIVE_PRAISE'
  }
];

// 2026-12-18：每日任务经验规则调整（签到 +5 / 点赞满5次 +10 / 评论满2条 +10 / 发布不设经验）
const DAILY_EXP_RULE_VER_KEY = 'yisheng_daily_exp_rule_ver';
const DAILY_EXP_RULE_VER = '2026-12-18';
function dailyExpPatch(task: Task): Task {
  const tpl = DEFAULT_TASK_TEMPLATES.find(d => d.id === task.id);
  if (!tpl) return task;
  return { ...task, expReward: tpl.expReward, description: tpl.description };
}

export function loadTaskTemplates(): Task[] {
  const saved = readJSON<Task[]>(STORAGE_KEY, []);
  // 2026-12-17 迁移：旧的「内容型」每日模板(tsk_01/02/03: 阅读早报/夸夸致谢/发动态)
  // 已改为额度账本 4 项(签到/点赞/评论/发布)。检测到旧模板自动替换为新默认，
  // 避免老员工 localStorage 里还留着会导致进度映射错误的旧任务。
  const isOld = Array.isArray(saved) && saved.some(t => ['tsk_01', 'tsk_02', 'tsk_03'].includes(t.id));
  let templates: Task[];
  if (!Array.isArray(saved) || !saved.length || isOld) {
    templates = DEFAULT_TASK_TEMPLATES.map(t => ({ ...t }));
  } else {
    templates = saved;
  }
  // 2026-12-18 管理层取消「本周报名参与任意1项文化活动」(tsk_04)，从已存模板中剔除
  if (templates.some(t => t.id === 'tsk_04')) {
    templates = templates.filter(t => t.id !== 'tsk_04');
  }
  // 2026-12-18 每日任务经验口径迁移：同步刷新模板与所有已存用户任务的 expReward/description
  if (readJSON<string>(DAILY_EXP_RULE_VER_KEY, '') !== DAILY_EXP_RULE_VER) {
    templates = templates.map(dailyExpPatch);
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('yisheng_tasks_v2')) continue;
      try {
        const userTasks: Task[] = JSON.parse(localStorage.getItem(key) || '[]');
        if (Array.isArray(userTasks)) {
          const patched = userTasks.map(dailyExpPatch);
          localStorage.setItem(key, JSON.stringify(patched));
        }
      } catch { /* 跳过损坏数据 */ }
    }
    writeJSON(DAILY_EXP_RULE_VER_KEY, DAILY_EXP_RULE_VER);
  }
  writeJSON(STORAGE_KEY, templates);
  return templates;
}

export function saveTaskTemplates(templates: Task[]): void {
  writeJSON(STORAGE_KEY, templates);
  // 同步更新所有已登录用户已存任务的展示字段，保留其个人进度(status/progress)
  const contentKeys = ['title', 'description', 'type', 'expReward', 'pointReward', 'target', 'icon'];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith('yisheng_tasks_v2:')) continue;
    try {
      const userTasks: Task[] = JSON.parse(localStorage.getItem(key) || '[]');
      const merged = userTasks.map(ut => {
        const tpl = templates.find(t => t.id === ut.id);
        if (!tpl) return ut;
        const next = { ...ut };
        for (const k of contentKeys) (next as any)[k] = (tpl as any)[k];
        return next;
      });
      localStorage.setItem(key, JSON.stringify(merged));
    } catch { /* 跳过损坏数据 */ }
  }
}

export function resetTaskTemplates(): void {
  localStorage.removeItem(STORAGE_KEY);
}
