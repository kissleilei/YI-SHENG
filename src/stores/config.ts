/**
 * @license
 * 翼声 (Yisheng) - 运营后台与首页模块配置 Store
 */
import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { DashboardModuleConfig, Banner, AuditLog } from '@/types';
import { INITIAL_MODULE_CONFIG, INITIAL_BANNERS, INITIAL_AUDIT_LOGS } from '@/mock/data';
import { getStored, setStored } from '@/services/api';
import { useUserStore } from './user';

const CONFIG_KEYS = {
  MODULE: 'yisheng_module_config_v1',
  BANNERS: 'yisheng_banners_v1',
  AUDIT_LOGS: 'yisheng_audit_logs_v1'
};

export const useConfigStore = defineStore('config', () => {
  // 首页各模块显隐开关（持久化）
  const moduleConfig = ref<DashboardModuleConfig>(
    getStored<DashboardModuleConfig>(CONFIG_KEYS.MODULE, INITIAL_MODULE_CONFIG)
  );

  // 运营 Banner 列表（持久化）
  const banners = ref<Banner[]>(getStored<Banner[]>(CONFIG_KEYS.BANNERS, INITIAL_BANNERS));

  // 审计日志（持久化）
  const auditLogs = ref<AuditLog[]>(
    getStored<AuditLog[]>(CONFIG_KEYS.AUDIT_LOGS, INITIAL_AUDIT_LOGS)
  );

  function addAuditLog(action: string, target: string) {
    const userStore = useUserStore();
    const operatorLabel = userStore.user
      ? `${userStore.currentRoleInfo.name} (${userStore.user.name})`
      : '系统管理员';
    auditLogs.value.unshift({
      id: `log_${Date.now()}`,
      operator: operatorLabel,
      action,
      target,
      time: new Date().toLocaleString()
    });
    setStored(CONFIG_KEYS.AUDIT_LOGS, auditLogs.value);
  }

  function toggleModule(key: keyof Omit<DashboardModuleConfig, 'activeFestiveTheme'>) {
    moduleConfig.value[key] = !moduleConfig.value[key];
    setStored(CONFIG_KEYS.MODULE, moduleConfig.value);
    addAuditLog('切换模块开关', `设置 ${key} 为 ${moduleConfig.value[key] ? '启用' : '隐藏'}`);
  }

  /** 直接设置模块开关值（NSwitch 的 @update:value 传新值进来）*/
  function setModule(key: keyof Omit<DashboardModuleConfig, 'activeFestiveTheme'>, value: boolean) {
    moduleConfig.value[key] = value;
    setStored(CONFIG_KEYS.MODULE, moduleConfig.value);
    addAuditLog('切换模块开关', `设置 ${key} 为 ${value ? '启用' : '隐藏'}`);
  }

  function setFestiveTheme(theme: DashboardModuleConfig['activeFestiveTheme']) {
    moduleConfig.value.activeFestiveTheme = theme;
    setStored(CONFIG_KEYS.MODULE, moduleConfig.value);
    addAuditLog('切换节日主题', `切换至 ${theme}`);
  }

  function toggleBannerStatus(bannerId: string) {
    const b = banners.value.find(item => item.id === bannerId);
    if (b) {
      b.status = b.status === 'ONLINE' ? 'OFFLINE' : 'ONLINE';
      setStored(CONFIG_KEYS.BANNERS, banners.value);
      addAuditLog('更新 Banner 状态', `${b.title} -> ${b.status}`);
    }
  }

  function addBanner(banner: Omit<Banner, 'id'>) {
    const newBanner: Banner = {
      ...banner,
      id: `ban_${Date.now()}`
    };
    banners.value.unshift(newBanner);
    setStored(CONFIG_KEYS.BANNERS, banners.value);
    addAuditLog('新建 Banner', newBanner.title);
  }

  function updateBanner(bannerId: string, patch: Partial<Omit<Banner, 'id'>>) {
    const b = banners.value.find(item => item.id === bannerId);
    if (b) {
      Object.assign(b, patch);
      setStored(CONFIG_KEYS.BANNERS, banners.value);
      addAuditLog('编辑 Banner 配置', b.title);
    }
  }

  function removeBanner(bannerId: string) {
    const idx = banners.value.findIndex(b => b.id === bannerId);
    if (idx !== -1) {
      const removed = banners.value.splice(idx, 1)[0];
      setStored(CONFIG_KEYS.BANNERS, banners.value);
      addAuditLog('下架并删除 Banner', removed.title);
    }
  }

  return {
    moduleConfig,
    banners,
    auditLogs,
    toggleModule,
    setModule,
    setFestiveTheme,
    toggleBannerStatus,
    addBanner,
    updateBanner,
    removeBanner,
    addAuditLog
  };
});
