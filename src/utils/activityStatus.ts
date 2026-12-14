/**
 * 活动状态统一口径（2026-12-14）
 *
 * 背景：后台「活动运营管理」可以切换活动生命周期状态（报名中 / 进行中 / 候补中 / 已结束），
 * 但前台「活动中心」此前完全没有读取 Activity.status，
 * 导致后台已「结束活动」，前台仍显示「立即报名 / 申请候补」——状态在两个界面脱节。
 *
 * 本模块把状态语义收敛到一处：
 *  - 后台表格、前台卡片、工作台推荐区共用同一套文案与配色，避免各写一份导致口径漂移
 *  - 「能不能报名」也由这里判定，前端按钮与后端守卫（api.ts）保持同一规则
 *
 * 状态机（后台可循环切换）：
 *   REGISTRATION 报名中 ──▶ ONGOING 进行中 ──▶ ENDED 已结束
 *        ▲                      │                  │
 *        └──────────────────────┴──────────────────┘（可回到报名中重新开放）
 *   WAITLIST 候补中：活动整体处于候补状态，同样不接受新报名
 */

/** 活动生命周期状态（与 Activity['status'] 一致） */
export type ActivityStatus = 'REGISTRATION' | 'ONGOING' | 'ENDED' | 'WAITLIST';

/** 状态文案（后台与前台共用，避免两处各写一份） */
export function getActivityStatusText(status: ActivityStatus): string {
  if (status === 'REGISTRATION') return '报名中';
  if (status === 'ONGOING') return '进行中';
  if (status === 'WAITLIST') return '候补中';
  return '已结束';
}

/**
 * 状态标签配色（Tailwind class）
 *  - 报名中：绿色（可参与）
 *  - 进行中：蓝色（正在进行）
 *  - 候补中：橙色（需排队）
 *  - 已结束：灰色（已关闭）
 */
export function getActivityStatusTone(status: ActivityStatus): string {
  if (status === 'REGISTRATION') return 'text-emerald-700';
  if (status === 'ONGOING') return 'text-blue-700';
  if (status === 'WAITLIST') return 'text-amber-700';
  return 'text-slate-400';
}

/** 卡片角标配色（覆盖在封面图上的实心标签） */
export function getActivityStatusBadgeClass(status: ActivityStatus): string {
  if (status === 'REGISTRATION') return 'bg-emerald-600';
  if (status === 'ONGOING') return 'bg-blue-600';
  if (status === 'WAITLIST') return 'bg-amber-600';
  return 'bg-slate-500';
}

/**
 * 是否还接受新的报名
 *
 * 口径：只有「报名中（REGISTRATION）」接受新报名。
 *  - 进行中：活动已进入执行阶段，报名通道关闭
 *  - 候补中：活动整体排队中，不接受新报名
 *  - 已结束：活动关闭
 *
 * 与后端守卫（api.ts → enrollActivity）使用同一规则，
 * 避免出现「前端按钮能点、后端报『该活动已结束，无法报名』」的前后端不一致。
 */
export function canEnrollActivity(status: ActivityStatus): boolean {
  return status === 'REGISTRATION';
}

/** 状态为「进行中」时，是否仍允许已报名用户现场签到领奖（活动当天仍需签到） */
export function canCheckInActivity(status: ActivityStatus): boolean {
  return status === 'REGISTRATION' || status === 'ONGOING';
}

/**
 * 卡片右上角角标
 *
 * 此前该角标被"已签到 / 已满员 / 积分激励"三种语义混用，
 * 导致后台把活动设为「已结束」后，前台仍显示积分激励、看不出活动已关闭。
 *
 * 现在规则明确——角标优先表达**活动生命周期状态**（这是本次修复的重点），
 * 仅当活动仍在报名中且席位已满时，才补充"已满员"这一可操作信息：
 *   已结束 → 已结束（灰）
 *   进行中 → 进行中（蓝）
 *   候补中 → 候补中（橙）
 *   报名中 + 席位已满 → 已满员 · 可候补（橙）
 *   报名中 + 席位充足 → 报名中（绿）
 */
export function getActivityBadge(act: {
  status: ActivityStatus;
  enrolledCount: number;
  maxCount: number;
}): { text: string; className: string } {
  if (act.status === 'ENDED') return { text: '已结束', className: 'bg-slate-500' };
  if (act.status === 'ONGOING') return { text: '进行中', className: 'bg-blue-600' };
  if (act.status === 'WAITLIST') return { text: '候补中', className: 'bg-amber-600' };
  if (act.enrolledCount >= act.maxCount) return { text: '已满员 · 可候补', className: 'bg-amber-600' };
  return { text: '报名中', className: 'bg-emerald-600' };
}
