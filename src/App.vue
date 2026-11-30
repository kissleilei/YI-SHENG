<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import {
  NConfigProvider,
  NMessageProvider,
  NDialogProvider,
  NNotificationProvider,
  NLoadingBarProvider,
  zhCN,
  dateZhCN,
  type GlobalThemeOverrides
} from 'naive-ui';
import AppLayout from '@/layouts/AppLayout.vue';
import AdminLayout from '@/layouts/AdminLayout.vue';

const route = useRoute();
const layoutType = computed(() => (route.meta?.layout as string) || 'app');

/**
 * 翼声 (Yisheng) 企业文化定制主题
 * 主色调：企业专业蓝 (#1D4ED8)
 * 辅助色：温情文化金橙 (#F59E0B)
 */
const themeOverrides: GlobalThemeOverrides = {
  common: {
    primaryColor: '#1d4ed8',
    primaryColorHover: '#2563eb',
    primaryColorPressed: '#1e40af',
    primaryColorSuppl: '#3b82f6',
    warningColor: '#f59e0b',
    warningColorHover: '#fbbf24',
    warningColorPressed: '#d97706',
    successColor: '#10b981',
    errorColor: '#ef4444',
    infoColor: '#0ea5e9',
    borderRadius: '10px',
    fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang SC', sans-serif"
  },
  Button: {
    borderRadiusMedium: '8px',
    fontWeight: '600'
  },
  Card: {
    borderRadius: '12px'
  },
  Tag: {
    borderRadius: '6px'
  }
};
</script>

<template>
  <NConfigProvider :theme-overrides="themeOverrides" :locale="zhCN" :date-locale="dateZhCN">
    <NLoadingBarProvider>
      <NDialogProvider>
        <NNotificationProvider>
          <NMessageProvider>
            <router-view v-if="layoutType === 'auth'" />
            <AdminLayout v-else-if="layoutType === 'admin'" />
            <AppLayout v-else />
          </NMessageProvider>
        </NNotificationProvider>
      </NDialogProvider>
    </NLoadingBarProvider>
  </NConfigProvider>
</template>
