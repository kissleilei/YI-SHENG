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

const STORAGE_KEY = 'yisheng_task_templates_v1';

export const DEFAULT_TASK_TEMPLATES: Task[] = [
  {
    id: 'tsk_01',
    title: '阅读今日企业文化早报',
    description: '了解公司最新战略动向与各业务线价值观标杆案例',
    type: 'DAILY',
    expReward: 20,
    pointReward: 10,
    progress: 1,
    target: 1,
    status: 'CLAIMABLE',
    icon: 'BookOpen',
    trigger: 'READ'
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
    icon: 'HeartHandshake',
    trigger: 'PRAISE'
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
    icon: 'MessageSquarePlus',
    trigger: 'POST'
  },
  {
    id: 'tsk_04',
    title: '本周报名参与任意1项文化活动',
    description: '走出会位与跨部门伙伴面对面交流，激发跨界灵感',
    type: 'WEEKLY',
    expReward: 100,
    pointReward: 50,
    progress: 1,
    target: 1,
    status: 'DONE',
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
    progress: 42,
    target: 50,
    status: 'DOING',
    icon: 'Award',
    trigger: 'RECEIVE_PRAISE'
  }
];

export function loadTaskTemplates(): Task[] {
  const saved = readJSON<Task[]>(STORAGE_KEY, []);
  return Array.isArray(saved) && saved.length ? saved : DEFAULT_TASK_TEMPLATES.map(t => ({ ...t }));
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
