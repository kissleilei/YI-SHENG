/**
 * @license
 * 翼声 (Yisheng) - RBAC 权限判断 Composable
 */
import { computed } from 'vue';
import { useUserStore } from '@/stores/user';
import type { UserRole } from '@/types';

export function usePermissions() {
  const userStore = useUserStore();

  const currentRole = computed(() => userStore.currentRole);
  const currentRoleInfo = computed(() => userStore.currentRoleInfo);

  // 权限判断函数
  const hasRole = (role: UserRole | UserRole[]) => {
    if (Array.isArray(role)) {
      return role.includes(userStore.currentRole);
    }
    return userStore.currentRole === role;
  };

  const isSuperAdmin = computed(() => userStore.isSuperAdmin);
  const isCultureAdmin = computed(() => userStore.isCultureAdmin);
  const isHrOperator = computed(() => userStore.isHrOperator);
  const isDeptLeader = computed(() => userStore.isDeptLeader);

  // 操作级权限（2026-12-10：直接按权限码判定，与后台角色模板保持一致）
  const canAuditFeed = computed(() => userStore.can('community:moderate'));
  const canPublishActivity = computed(() => userStore.can('activity:publish'));
  const canManageBanners = computed(() => userStore.can('banner:manage'));
  const canViewDeptStats = computed(() => userStore.can('admin:console:enter'));

  return {
    currentRole,
    currentRoleInfo,
    hasRole,
    isSuperAdmin,
    isCultureAdmin,
    isHrOperator,
    isDeptLeader,
    canAuditFeed,
    canPublishActivity,
    canManageBanners,
    canViewDeptStats
  };
}
