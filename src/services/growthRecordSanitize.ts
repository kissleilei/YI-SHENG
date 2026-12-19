/**
 * 成长足迹数据清洗（2026-12-19）
 *
 * 背景：早期种子逻辑把「账号初始经验余额」写成一条 type=LEVEL_UP 的记录，
 * 并把 currentExp 塞进 expChange。前端按 expChange>0 渲染 "+N EXP"，
 * 于是用户看到一条从未真实发生过的「升级 +500 EXP」。
 *
 * 规则：成长足迹只保留真实发生的事件。以下两类历史脏数据一律剔除：
 *  1) id 为 rec_seed_*（真实目录账号初始种子记录）
 *  2) type=LEVEL_UP 且标题以「当前成长等级」开头（旧版初始余额伪装）
 *
 * 真实升级记录标题为「晋级至 ...」「升级奖励 +...」「解锁升级礼包：...」，
 * 且 expChange 恒为 0，不受影响。
 */
import type { GrowthRecord } from '@/types';

export function sanitizeGrowthRecords(records: unknown[]): GrowthRecord[] {
  if (!Array.isArray(records)) return [];
  return records.filter((r: unknown) => {
    if (!r || typeof r !== 'object') return false;
    const rec = r as { id?: unknown; type?: unknown; title?: unknown };
    if (typeof rec.id === 'string' && rec.id.startsWith('rec_seed_')) return false;
    if (
      rec.type === 'LEVEL_UP' &&
      typeof rec.title === 'string' &&
      rec.title.startsWith('当前成长等级')
    ) return false;
    return true;
  }) as GrowthRecord[];
}
