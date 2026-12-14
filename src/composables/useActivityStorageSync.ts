/**
 * 活动状态跨标签页同步（2026-12-14）
 *
 * 背景：后台「活动运营管理」改了活动状态，前台「活动中心」若开在另一个标签页，
 * 不会自动感知——用户看到的就是「后台已结束、前台还在报名中」。
 *
 * 机制：浏览器原生 `storage` 事件在**其他标签页**写入 localStorage 时触发，
 * 同源同浏览器即可收到，无需轮询、无需服务端。
 *
 * 注意：
 *  - storage 事件只在「别的标签页」写入时触发，当前页自己写入不会触发（这是规范行为）
 *  - 公开预览站与内网站是不同源，各自独立，互不影响
 *  - 活动数据 key 与 src/services/api.ts 的 SHARED_KEYS.ACTIVITIES 保持一致
 */
import { onBeforeUnmount, onMounted } from 'vue';

const ACTIVITIES_KEY = 'yisheng_activities_v2';

/**
 * 监听其他标签页对活动数据的修改，命中时调用回调
 * @param onChanged 触发回调（通常是重新拉取活动列表）
 */
export function useActivityStorageSync(onChanged: () => void): void {
  function handleStorage(e: StorageEvent) {
    // e.key 为 null 表示 localStorage.clear()，同样需要刷新
    if (e.key === null || e.key === ACTIVITIES_KEY) {
      try {
        onChanged();
      } catch {
        /* 单次刷新失败不应影响后续监听 */
      }
    }
  }

  // 服务端同步层在当前页写入 localStorage 后派发的事件（原生 storage 事件本页不触发）
  function handleRemoteSync() {
    try { onChanged(); } catch { /* 单次刷新失败不应影响后续监听 */ }
  }

  onMounted(() => {
    window.addEventListener('storage', handleStorage);
    window.addEventListener('yisheng:activities-changed', handleRemoteSync);
  });

  onBeforeUnmount(() => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener('yisheng:activities-changed', handleRemoteSync);
  });
}
