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
    description: '每日签到一次，即可获得 10 积分',
    type: 'DAILY', expReward: 20, pointReward: 10,
    progress: 0, target: 1, status: 'TODO', icon: 'Sparkles', trigger: 'CHECKIN'
  },
  {
    id: 'tsk_like',
    title: '点赞互动',
    description: '为同事的动态点赞，每次 2 积分，每日最多 10 分',
    type: 'DAILY', expReward: 4, pointReward: 2,
    progress: 0, target: 5, status: 'TODO', icon: 'HeartHandshake', trigger: 'LIKE'
  },
  {
    id: 'tsk_comment',
    title: '评论互动',
    description: '评论同事的动态，每条 5 积分，每日最多 10 分',
    type: 'DAILY', expReward: 10, pointReward: 5,
    progress: 0, target: 2, status: 'TODO', icon: 'MessageSquarePlus', trigger: 'COMMENT'
  },
  {
    id: 'tsk_post',
    title: '发布动态',
    description: '发布工作心得动态，每条 10 积分，每日最多 20 分',
    type: 'DAILY', expReward: 20, pointReward: 10,
    progress: 0, target: 2, status: 'TODO', icon: 'BookOpen', trigger: 'POST'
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
    icon: 'CalendarCheck',
    trigger: 'ACTIVITY'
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

export function loadTaskTemplates(): Task[] {
  const saved = readJSON<Task[]>(STORAGE_KEY, []);
  // 2026-12-17 迁移：旧的「内容型」每日模板(tsk_01/02/03: 阅读早报/夸夸致谢/发动态)
  // 已改为额度账本 4 项(签到/点赞/评论/发布)。检测到旧模板自动替换为新默认，
  // 避免老员工 localStorage 里还留着会导致进度映射错误的旧任务。
  const isOld = Array.isArray(saved) && saved.some(t => ['tsk_01', 'tsk_02', 'tsk_03'].includes(t.id));
  if (!Array.isArray(saved) || !saved.length || isOld) {
    const fresh = DEFAULT_TASK_TEMPLATES.map(t => ({ ...t }));
    writeJSON(STORAGE_KEY, fresh);
    return fresh;
  }
  return saved;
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
