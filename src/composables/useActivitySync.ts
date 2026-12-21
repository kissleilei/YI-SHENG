/**
 * 活动全局同步（2026-12-14）
 *
 * 与社区不同，活动数据被多个页面使用（活动中心/工作台/后台），没有独立 store，
 * 所以在 AppLayout 全局启动一次：
 *  - 登录后同步服务端权威快照（首次会把本机种子上传）
 *  - 8 秒轮询，任何页面改了活动（后台改状态、别人报名）都会被拉到本地缓存
 *  - 远端变化时通知各页面重新读取（通过 storage 事件 + 直接回调）
 *
 * 公开站无后端时全部静默降级，行为不变。
 */
import { onMounted, onBeforeUnmount } from 'vue';
import {
  syncActivitiesOnStart,
  startActivitiesPolling,
  stopActivitiesPolling,
  onActivitiesRemoteChange
} from '@/services/activitySync';
import { INITIAL_ACTIVITIES } from '@/mock/data';
import { isPublicPreviewSite } from '@/services/api';
import { useUserStore } from '@/stores/user';

export function useActivitySync(onRemoteChange?: () => void): void {
  const userStore = useUserStore();
  let off: (() => void) | null = null;

  onMounted(async () => {
    // 未登录时没有 token，同步层会直接降级；登录后 AppLayout 重新挂载时再同步
    if (!userStore.accessToken) return;
    // 2026-12-19：内网真实目录不以打包演示活动作为初始种子。
    await syncActivitiesOnStart(isPublicPreviewSite ? INITIAL_ACTIVITIES : []);
    startActivitiesPolling();
    if (onRemoteChange) off = onActivitiesRemoteChange(onRemoteChange);
  });

  onBeforeUnmount(() => {
    off?.();
    // 不在 unmount 时停轮询：AppLayout 是全局壳，页面路由切换不会卸载它；
    // 真正退出登录时由 store 清理。这里保留 stop 导出供需要时用。
  });
}

export { stopActivitiesPolling };
