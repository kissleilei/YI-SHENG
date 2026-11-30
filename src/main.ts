/**
 * @license
 * 翼声 (Yisheng) 企业文化社区平台 - 应用主入口
 */
import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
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
app.use(router);

app.mount('#app');
