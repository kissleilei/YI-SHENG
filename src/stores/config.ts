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
  NAV: 'yisheng_nav_config_v1',
  PRAISE_REVIEW: 'yisheng_praise_review_v1',
  BANNERS: 'yisheng_banners_v1',
  AUDIT_LOGS: 'yisheng_audit_logs_v1'
};

/** 员工端左侧导航板块（可整体隐藏，不影响数据） */
export const NAV_MODULES: Array<{ key: string; label: string; group: string; desc: string }> = [
  { key: 'dashboard', label: '员工工作台', group: '文化互动中心', desc: '打卡、待办、动态与活动聚合首页' },
  { key: 'community', label: '社区广场', group: '文化互动中心', desc: '动态流与话题频道' },
  { key: 'praise', label: '夸夸墙', group: '文化互动中心', desc: '文化感谢卡与互夸' },
  { key: 'culture', label: '企业文化中心', group: '文化互动中心', desc: '价值观、故事、文化案例' },
  { key: 'activities', label: '文化活动中心', group: '文化互动中心', desc: '活动报名与回顾' },
  { key: 'growth', label: '成长中心', group: '成长激励体系', desc: '成长任务与等级' },
  { key: 'honor', label: '荣誉与名人堂', group: '成长激励体系', desc: '勋章、荣誉证书、名人堂' },
  { key: 'mall', label: '积分商城', group: '成长激励体系', desc: '积分兑换与订单' }
];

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

  function toggleModule(key: keyof DashboardModuleConfig) {
    moduleConfig.value[key] = !moduleConfig.value[key];
    setStored(CONFIG_KEYS.MODULE, moduleConfig.value);
    addAuditLog('切换模块开关', `设置 ${key} 为 ${moduleConfig.value[key] ? '启用' : '隐藏'}`);
  }

  // 夸夸卡「先审后发」开关（2026-12-10）：开启后新卡进待审队列，前台不展示
  const praiseReviewRequired = ref<boolean>(getStored<boolean>(CONFIG_KEYS.PRAISE_REVIEW, false));

  function setPraiseReviewRequired(value: boolean) {
    praiseReviewRequired.value = value;
    setStored(CONFIG_KEYS.PRAISE_REVIEW, value);
    addAuditLog('切换夸夸卡审核模式', value ? '先审后发（新卡进入待审队列）' : '发送即展示');
    // 2026-12-19：开关必须落服务端，否则只在管理员自己浏览器生效，员工端永远看不到
    const token = useUserStore().accessToken || '';
    void fetch('/api/config/praise-review', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ enabled: value })
    }).catch(() => { /* 公开静态站无后端：保留本地开关 */ });
  }

  /** 启动时从服务端同步开关（内网全员一致；公开站静默降级为本地值） */
  async function loadPraiseReviewFromServer(): Promise<void> {
    try {
      const token = useUserStore().accessToken || '';
      const res = await fetch('/api/config/praise-review', {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      });
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data?.enabled === 'boolean') {
        praiseReviewRequired.value = data.enabled;
        setStored(CONFIG_KEYS.PRAISE_REVIEW, data.enabled);
      }
    } catch { /* 公开站忽略 */ }
  }

  // 前台导航板块显隐（2026-12-10）：只控制菜单是否出现，不删数据
  const navConfig = ref<Record<string, boolean>>(getStored<Record<string, boolean>>(CONFIG_KEYS.NAV, {}));

  function isNavEnabled(key: string): boolean {
    return navConfig.value[key] !== false;
  }

  function setNavEnabled(key: string, value: boolean) {
    navConfig.value = { ...navConfig.value, [key]: value };
    setStored(CONFIG_KEYS.NAV, navConfig.value);

    // 联动：隐藏板块时，首页对应的卡片也一并关掉，避免"菜单没了但首页入口还在"
    const linkedCards: Record<string, keyof DashboardModuleConfig> = {
      activities: 'showActivities',
      growth: 'showGrowthCard',
      community: 'showFeed'
    };
    const cardKey = linkedCards[key];
    if (cardKey && moduleConfig.value[cardKey] !== value) {
      moduleConfig.value[cardKey] = value;
      setStored(CONFIG_KEYS.MODULE, moduleConfig.value);
    }

    const label = NAV_MODULES.find(m => m.key === key)?.label || key;
    addAuditLog('切换前台板块显隐', `${label} → ${value ? '启用' : '隐藏'}`);
  }

  /** 直接设置模块开关值（NSwitch 的 @update:value 传新值进来）*/
  function setModule(key: keyof DashboardModuleConfig, value: boolean) {
    moduleConfig.value[key] = value;
    setStored(CONFIG_KEYS.MODULE, moduleConfig.value);
    addAuditLog('切换模块开关', `设置 ${key} 为 ${value ? '启用' : '隐藏'}`);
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
    navConfig,
    isNavEnabled,
    setNavEnabled,
    praiseReviewRequired,
    setPraiseReviewRequired,
    loadPraiseReviewFromServer,
    toggleBannerStatus,
    addBanner,
    updateBanner,
    removeBanner,
    addAuditLog
  };
});
