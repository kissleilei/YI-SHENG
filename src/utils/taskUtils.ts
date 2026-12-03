/**
 * 任务触发工具（2026-12-03）
 * 前端按 trigger 找任务，替代写死 tsk_0X，让后台改任务后联动不断。
 */
import type { Task } from '@/types';

/** 找第一个匹配触发条件的任务 */
export function findTaskByTrigger(tasks: Task[], trigger: string): Task | undefined {
  return tasks.find(t => t.trigger === trigger);
}

/** 判断某触发条件是否有未完成任务 */
export function hasPendingTriggerTask(tasks: Task[], trigger: string): boolean {
  return tasks.some(t => t.trigger === trigger && t.status !== 'DONE');
}
