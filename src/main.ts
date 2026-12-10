/**
 * @license
 * 翼声 (Yisheng) 企业文化社区平台 - 应用主入口
 */
import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import { useUserStore } from './stores/user';
import './index.css';

const app = createApp(App);
const pinia = createPinia();

// 全局 Vue 错误捕获保护
app.config.errorHandler = (err, instance, info) => {
  const errMsg = String(err);
  if (errMsg.includes('Blocked a frame with origin') || errMsg.includes('chrome-extension')) {
    return;
  }
  console.warn('[Vue Error Handler]', err, info);
};

app.use(pinia);

// BUG-3 修复（2026-12-04）：首次导航前恢复会话，避免刷新即掉登录
const userStore = useUserStore(pinia);
userStore.restoreSession();
// 2026-12-10：后台改完自己的权限后，刷新页面即可同步身份（服务端 /api/auth/me 已套用授权表）
if (userStore.isAuthenticated) void userStore.refreshIdentity();

app.use(router);

app.mount('#app');
