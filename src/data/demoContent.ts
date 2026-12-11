/**
 * 平台内置演示内容清单（2026-12-11）
 *
 * 社区里预置的 3 条动态 + 3 张感谢卡属于「平台演示内容」：
 * 人物是虚构的（林语澄 / 韩筱婷 等），不能进入真实榜单统计。
 *
 * 之所以用 id 白名单而不是在数据里打 isDemo 标记：
 * 客户端 localStorage 里早就缓存了旧快照，一旦某个客户端把快照推回服务端，
 * 数据上的标记就会被抹掉；id 白名单是唯一稳定可靠的判定依据。
 */

/** 演示内容的 id（动态 + 感谢卡） */
export const DEMO_CONTENT_IDS: string[] = [
  'post_101',
  'post_102',
  'post_103',
  'prz_01',
  'prz_02',
  'prz_03'
];

/** 是否平台内置演示内容 */
export function isDemoContent(id: string | undefined | null): boolean {
  if (!id) return false;
  return DEMO_CONTENT_IDS.includes(String(id));
}
