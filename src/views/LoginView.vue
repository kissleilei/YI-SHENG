<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NInput, NSelect, NButton, NAvatar, useMessage } from 'naive-ui';
import { useUserStore } from '@/stores/user';
import { useIamStore } from '@/stores/iam';
import { PUBLIC_DEMO_ACCOUNTS } from '@/data/publicDemoAccounts';
import type { NetworkZone, OrgMember } from '@/types';
import {
  ShieldCheck,
  KeyRound,
  User,
  QrCode,
  Building2,
  Fingerprint,
  ArrowRight,
  Lock,
  CheckCircle2,
  UserCheck
,
  Layers,
  HeartHandshake,
  Award,
  Info
} from 'lucide-vue-next';

const route = useRoute();
const router = useRouter();
const message = useMessage();
const logoUrl = `${import.meta.env.BASE_URL}logo-wing-160.webp`;
/**
 * 是否内网完整版（2026-12-11 修正）：
 * 原来判 `import.meta.env.DEV`，但内网已切生产模式（NODE_ENV=production），
 * DEV 变 false → 内网被误判成"公开预览站"，演示入口就冒出来了。
 * 改为按访问地址判断：局域网/本机 = 内网版；GitHub Pages 等公网 = 预览站。
 */
const isInternal = (() => {
  if (import.meta.env.DEV) return true;
  // 2026-12-14：显式预览开关。带 ?preview=1 强制走「公网预览站」分支，
  // 便于本机验收公网形态（本地 127.0.0.1 会被上面的规则判成内网）。
  // 注意：只影响登录页的入口展示，登录后权限仍按真实授权表判定。
  try {
    if (new URLSearchParams(location.search).get('preview') === '1') return false;
  } catch { /* ignore */ }
  const host = location.hostname;
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  // 私有网段：10.x / 172.16-31.x / 192.168.x
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  // 内网域名（无点或 .local/.lan/.internal）
  if (!host.includes('.') || /\.(local|lan|internal|corp)$/i.test(host)) return true;
  return false;
})();
const DEFAULT_PASSCODE_TEXT = String.fromCharCode(49,50,51,52,53,54);
const userStore = useUserStore();
const iamStore = useIamStore();

const activeAuthTab = ref<'OIDC' | 'QR' | 'CREDENTIAL'>('CREDENTIAL');
const LAST_LOGIN_KEY = 'yisheng_last_login_id';
// 记忆上次登录账号（只记账号不记密码，安全）
const identifier = ref(localStorage.getItem(LAST_LOGIN_KEY) || 'admin');
const qrSelectedMemberId = ref('usr_21931125'); // 演示账号（可切换）
const passcodeInput = ref(''); // 密码不预填（2026-12-09）：任何人打开页面都不该看到密码
const newPasscodeSetup = ref('');
const requiresFirstRunSetup = ref(false);
const isSubmitting = ref(false);
const dingtalkEnabled = ref(false);
const dingtalkAuthUrl = ref('');
// 公司统一 SSO（2026-12-22）
const hynnSsoEnabled = ref(false);
const ssoLoading = ref(false);

const ssoContextForm = reactive({
  networkZone: 'INTRANET' as NetworkZone,
  deviceTrust: 'TRUSTED_CORP' as 'TRUSTED_CORP' | 'BYOD',
  mfaVerified: true // 取消UI开关，内网安全域默认通过MFA标记(2026-12-09)
});

const networkZoneOptions = [
  { label: '集团内网 (INTRANET)', value: 'INTRANET' },
  { label: '安全 VPN (VPN)', value: 'VPN' },
  { label: '公网接入 (PUBLIC)', value: 'PUBLIC' }
];

onMounted(async () => {
  try {
    const res = await fetch('/api/auth/status');
    if (res.ok) {
      const data = await res.json();
      requiresFirstRunSetup.value = false; // 管理员账号库已替代全局共享口令
    }
  } catch {
    // Fallback silently if status endpoint unavailable
  }
  // 钉钉 OAuth2：检查是否已配置凭证；消费回调带回的 token
  try {
    const cfg = await fetch('/api/auth/dingtalk/config').then(r => r.json());
    dingtalkEnabled.value = Boolean(cfg.enabled);
    dingtalkAuthUrl.value = String(cfg.authUrl || '');
  } catch { /* 钉钉端点不可用时静默隐藏入口 */ }
  // 公司统一 SSO：检查是否可用 + 消费回调 code/state
  try {
    const cfg = await fetch('/api/auth/hynn-sso/config').then(r => r.json());
    hynnSsoEnabled.value = Boolean(cfg.enabled);
  } catch { /* SSO 端点不可用时静默隐藏入口 */ }
  const ssoCode = typeof route.query.code === 'string' ? route.query.code.trim() : '';
  const ssoState = typeof route.query.state === 'string' ? route.query.state.trim() : '';
  if (ssoCode && ssoState) {
    ssoLoading.value = true;
    try {
      const res = await fetch('/api/auth/hynn-sso/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: ssoCode, state: ssoState })
      });
      const data = await res.json();
      if (!res.ok || !data?.data?.token) throw new Error(data?.error || 'SSO 登录失败');
      localStorage.setItem('yisheng_token_v1', data.data.token);
      await userStore.fetchUser();
      message.success('公司统一身份认证成功，欢迎回来');
      history.replaceState(null, '', window.location.pathname);
      router.replace('/dashboard');
    } catch (e: any) {
      message.error(e?.message || 'SSO 登录态写入失败');
    } finally { ssoLoading.value = false; }
  }
  const hash = window.location.hash || '';
  const m = hash.match(/dingtalk_token=([^&]+)/);
  const loginErr = route.query.loginError;
  if (loginErr) message.error(String(loginErr));
  if (m) {
    try {
      const token = decodeURIComponent(m[1]);
      localStorage.setItem('yisheng_token_v1', token);
      await userStore.fetchUser();
      message.success('钉钉身份验证成功，欢迎回来');
      history.replaceState(null, '', window.location.pathname);
      router.replace('/dashboard');
    } catch (e: any) {
      message.error(e?.message || '钉钉登录态写入失败');
    }
  }
});

/**
 * 公网演示账号登录（2026-12-14）：公开静态站没有后端，
 * 账号密码在客户端比对（src/data/publicDemoAccounts.ts）。
 * 点击账号卡片即用该账号直接进入。
 */
async function handlePublicDemoLogin(account: string) {
  isSubmitting.value = true;
  try {
    const demo = PUBLIC_DEMO_ACCOUNTS.find(a => a.account === account);
    if (!demo) throw new Error('演示账号不存在');
    const res = await userStore.loginWithPublicDemo(demo.account, demo.passcode);
    localStorage.setItem(LAST_LOGIN_KEY, demo.account);
    message.success(`已进入演示模式：${res.roleLabel} · ${demo.displayName}`);
    router.push(resolvePostLoginDestination());
  } catch (e: any) {
    message.error(e?.message || '演示登录失败');
  } finally {
    isSubmitting.value = false;
  }
}

/** 跳钉钉授权页（真 OAuth，凭证到位后可用） */
function handleDingtalkLogin() {
  if (!dingtalkAuthUrl.value) {
    message.warning('钉钉登录尚未配置应用凭证');
    return;
  }
  window.location.href = dingtalkAuthUrl.value;
}

/** 跳公司统一 SSO 授权页（整页跳转，地址由后端生成含 state） */
async function handleHynnSsoLogin() {
  if (ssoLoading.value) return;
  ssoLoading.value = true;
  try {
    const res = await fetch('/api/auth/hynn-sso/login-url');
    const data = await res.json();
    const url = data?.data?.url;
    if (!res.ok || !url) throw new Error(data?.error || '后端未返回授权地址');
    window.location.href = url;
  } catch (e: any) {
    message.error(e?.message || '获取 SSO 授权地址失败');
    ssoLoading.value = false;
  }
}

function resolvePostLoginDestination(): string {
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '';
  if (redirect && redirect.startsWith('/') && !redirect.startsWith('//')) {
    return redirect;
  }
  return '/dashboard';
}

async function handleSsoSubmit(customIdentifier?: string) {
  const targetId = (customIdentifier || identifier.value).trim();
  if (!targetId) {
    message.warning('请输入管理员账号');
    return;
  }
  isSubmitting.value = true;
  try {
    const res = await userStore.loginWithSso({
      identifier: targetId,
      authMethod: 'OIDC_SSO',
      networkZone: ssoContextForm.networkZone,
      deviceTrust: ssoContextForm.deviceTrust,
      mfaVerified: ssoContextForm.mfaVerified
    });
    message.success(`SSO 认证成功：欢迎 ${res.member.name} (${res.member.deptPath})`);
    router.push(resolvePostLoginDestination());
  } catch (err: any) {
    message.error(err.message || '单点登录失败');
  } finally {
    isSubmitting.value = false;
  }
}

async function handleQrSimulateLogin() {
  isSubmitting.value = true;
  try {
    const res = await userStore.loginWithSso({
      identifier: qrSelectedMemberId.value,
      authMethod: 'QR_SCAN',
      networkZone: ssoContextForm.networkZone,
      deviceTrust: 'TRUSTED_CORP',
      mfaVerified: true
    });
    message.success(`移动端扫码授权成功：${res.member.name}`);
    router.push(resolvePostLoginDestination());
  } catch (err: any) {
    message.error(err.message || '扫码认证失败');
  } finally {
    isSubmitting.value = false;
  }
}

async function handleClaimFirstRunPasscode() {
  if (newPasscodeSetup.value.trim().length < 6) {
    message.warning('请设置至少 6 位的企业安全口令');
    return;
  }
  isSubmitting.value = true;
  try {
    const res = await fetch('/api/auth/claim-passcode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: newPasscodeSetup.value.trim() })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || '初始化失败');
    }
    requiresFirstRunSetup.value = false;
    passcodeInput.value = newPasscodeSetup.value.trim();
    newPasscodeSetup.value = '';
    message.success('企业安全口令已加密初始化，现在可直接验证登录');
  } catch (err: any) {
    message.error(err.message || '安全口令绑定失败');
  } finally {
    isSubmitting.value = false;
  }
}

async function handleCredentialSubmit() {
  if (!identifier.value.trim() || !passcodeInput.value.trim()) {
    message.warning('请输入企业账号与安全口令');
    return;
  }
  isSubmitting.value = true;
  try {
    const res = await userStore.loginWithCredential({
      identifier: identifier.value.trim(),
      passcode: passcodeInput.value.trim(),
      networkZone: ssoContextForm.networkZone,
      mfaVerified: ssoContextForm.mfaVerified
    });
    localStorage.setItem(LAST_LOGIN_KEY, identifier.value.trim());
    message.success(`身份核验通过：欢迎 ${res.member.name}`);
    router.push(resolvePostLoginDestination());
  } catch (err: any) {
    message.error(err.message || '账号或安全口令校验失败');
  } finally {
    isSubmitting.value = false;
  }
}

function getRoleName(member: OrgMember): string {
  // 2026-12-10：先查 IAM 角色模板（含部门总监/经理/主管等职级角色），再回落固定列表
  return (
    iamStore.roleDefs.find(r => r.key === member.primaryRole)?.bTitle ||
    userStore.roles.find(r => r.key === member.primaryRole)?.name ||
    '员工'
  );
}

function getRoleScopeTag(member: OrgMember): string {
  switch (member.primaryRole) {
    case 'SUPER_ADMIN':
      return '全量后台 + IAM';
    case 'DEPT_HEAD':
      return '本部门管理 + 授荣誉';
    case 'STAFF_CORE':
      return '部门活动 + 投稿';
    case 'CONTENT_OPS':
      return '内容审核 + 资源位';
    case 'ACTIVITY_OPS':
      return '活动 + 商城核销';
    case 'EMPLOYEE':
      return '前台 + 投稿';
    default:
      return member.employmentType === 'INTERN' ? '仅工作台 (受限)' : '仅员工工作台';
  }
}
</script>

<template>
  <div class="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-950 font-sans">
    <!-- 左侧：翼声平台介绍（讲平台是什么，不讲认证技术） -->
    <aside class="lg:col-span-5 relative overflow-hidden bg-slate-950 text-white p-8 sm:p-10 lg:p-12 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800/80">
      <svg
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 w-full h-full opacity-[0.06]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id="sso-grid" width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M 28 0 L 0 0 0 28" fill="none" stroke="currentColor" stroke-width="0.75" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#sso-grid)" />
      </svg>

      <!-- 品牌头 -->
      <div class="relative space-y-6">
        <div class="flex items-center gap-3">
          <img :src="logoUrl" alt="翼声 Logo"
            class="w-10 h-10 object-contain shrink-0 drop-shadow-md" />
          <div>
            <div class="text-base font-bold tracking-tight">翼声 Yisheng</div>
            <div class="text-xs text-slate-400">企业文化平台 · Culture OS</div>
          </div>
        </div>

        <div class="space-y-3 pt-2">
          <h1 class="text-2xl sm:text-3xl font-bold tracking-tight leading-snug text-white">
            看见文化，参与文化<br />让每一份认可都被记住
          </h1>
          <p class="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-md">
            翼声是公司的企业文化平台——工作台、文化社区、夸夸墙、成长体系与运营后台，把文化从标语变成每天可参与的真实行动。
          </p>
        </div>
      </div>

      <!-- 平台三大模块 -->
      <div class="relative my-8 space-y-4">
        <div class="p-4 rounded-xl bg-white/[0.04] border border-white/10 flex items-start gap-3.5">
          <div class="w-9 h-9 rounded-lg bg-blue-500/15 border border-blue-400/20 text-blue-300 flex items-center justify-center shrink-0">
            <Layers class="w-4 h-4" />
          </div>
          <div>
            <div class="text-xs font-bold text-white">员工工作台</div>
            <p class="text-[11px] text-slate-400 mt-1 leading-relaxed">
              今日任务、文化签到、最新认可与活动报名，一天的文化生活从这里开始。
            </p>
          </div>
        </div>

        <div class="p-4 rounded-xl bg-white/[0.04] border border-white/10 flex items-start gap-3.5">
          <div class="w-9 h-9 rounded-lg bg-rose-500/15 border border-rose-400/20 text-rose-300 flex items-center justify-center shrink-0">
            <HeartHandshake class="w-4 h-4" />
          </div>
          <div>
            <div class="text-xs font-bold text-white">文化社区与夸夸墙</div>
            <p class="text-[11px] text-slate-400 mt-1 leading-relaxed">
              分享工作心得，向同侪致谢，让价值观在日常互动里被看见、被传递。
            </p>
          </div>
        </div>

        <div class="p-4 rounded-xl bg-white/[0.04] border border-white/10 flex items-start gap-3.5">
          <div class="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
            <Award class="w-4 h-4" />
          </div>
          <div>
            <div class="text-xs font-bold text-white">成长与认可体系</div>
            <p class="text-[11px] text-slate-400 mt-1 leading-relaxed">
              成长经验、心意积分、荣誉勋章与福利兑换，让每一次文化践行都有回响。
            </p>
          </div>
        </div>
      </div>

      <!-- 底部协议标尺 -->
      <div class="relative pt-4 border-t border-white/10 text-[11px] text-slate-400">
        <span>文化 · 品牌 · 成长 · 认可</span>
      </div>
    </aside>

    <!-- 右侧：登录认证操作台 -->
    <main class="lg:col-span-7 bg-[#F8FAFC] flex items-center justify-center p-5 sm:p-8 lg:p-10">
      <div class="w-full max-w-[540px] bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6">
        <!-- 头部标题 -->
        <div class="flex items-start justify-between gap-4">
          <div>
            <h2 class="text-lg font-bold text-slate-900">统一身份认证登录</h2>
            <p class="text-xs text-slate-500 mt-1">
              请选择认证方式登录翼声企业文化平台
            </p>
          </div>
          <span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-semibold shrink-0">
            SSO Gateway
          </span>
        </div>

        <!-- 公司统一 SSO 登录（2026-12-22，凭证配置后显示） -->
        <div v-if="hynnSsoEnabled" class="pt-4 border-t border-slate-100">
          <NButton type="primary" block size="large" :loading="ssoLoading" @click="handleHynnSsoLogin">
            <template #icon><ShieldCheck class="w-4 h-4" /></template>
            公司统一身份认证登录
          </NButton>
          <p class="text-[10px] text-slate-400 text-center mt-2">使用公司 SSO 账号登录，无需输入口令</p>
        </div>

        <!-- 钉钉 OAuth2 真登录（凭证配置后显示） -->
        <div v-if="dingtalkEnabled" class="pt-4 border-t border-slate-100">
          <NButton type="primary" block size="large" @click="handleDingtalkLogin">
            <template #icon><Building2 class="w-4 h-4" /></template>
            钉钉一键登录
          </NButton>
          <p class="text-[10px] text-slate-400 text-center mt-2">使用钉钉企业身份授权，无需输入口令</p>
        </div>

        <!-- Tab 3: 安全凭证登录 -->
        <div v-else class="space-y-4 text-xs">
          <div
            v-if="requiresFirstRunSetup"
            class="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3"
          >
            <div class="flex items-center gap-2 font-bold text-amber-900">
              <Lock class="w-4 h-4 text-amber-600" />
              <span>首次使用安全凭证登录：请设置企业共享安全口令</span>
            </div>
            <p class="text-[11px] text-amber-800 leading-relaxed">
              服务端将使用随机盐与 scrypt 密钥派生算法安全加密保存，设置完成后即锁定绑定入口。
            </p>
            <div class="flex items-center gap-2">
              <NInput
                v-model:value="newPasscodeSetup"
                type="password"
                show-password-on="click"
                placeholder="请设置不少于 6 位的安全口令"
              />
              <NButton type="warning" :loading="isSubmitting" @click="handleClaimFirstRunPasscode">
                绑定口令
              </NButton>
            </div>
          </div>

          <div>
            <label class="font-semibold text-slate-700 block mb-1.5">账号 <span class="font-normal text-slate-400 text-[11px]">（工号 / 管理员账号）</span></label>
            <NInput
              v-model:value="identifier"
              placeholder="请输入工号或管理员账号"
              size="large"
            >
              <template #prefix><User class="w-4 h-4 text-slate-400" /></template>
            </NInput>
          </div>

          <div>
            <label class="font-semibold text-slate-700 block mb-1.5">登录密码</label>
            <NInput
              v-model:value="passcodeInput"
              type="password"
              show-password-on="click"
              placeholder="请输入登录密码"
              size="large"
              @keyup.enter="handleCredentialSubmit"
            >
              <template #prefix><KeyRound class="w-4 h-4 text-slate-400" /></template>
            </NInput>
            <!-- 2026-12-11：新人首次登录告知初始密码，登录后系统会引导修改 -->
            <p class="text-[11px] text-slate-500 mt-2 flex items-start gap-1.5">
              <Info class="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
              <span>
                新员工初始密码为 <span class="font-mono font-bold text-slate-700">{{ DEFAULT_PASSCODE_TEXT }}</span>，首次登录后系统会引导你设置新密码。
              </span>
            </p>
          </div>

          <NButton
            type="primary"
            block
            :loading="isSubmitting"
            :disabled="requiresFirstRunSetup"
            @click="handleCredentialSubmit"
          >
            账号密码登录
          </NButton>
        </div>

      <p class="pt-4 text-center text-[10px] text-slate-400 leading-relaxed">
        登录即代表已阅读并同意《用户协议》与《隐私政策》<br />
        翼声企业文化平台 · 综合管理部
      </p>

      <!-- 公网演示账号：仅公开预览站展示（内网完整版用真实工号登录，不展示） -->
      <div v-if="!isInternal" class="pt-4 border-t border-slate-100 space-y-2.5">
        <div class="flex items-center gap-2">
          <Fingerprint class="w-3.5 h-3.5 text-slate-400" />
          <span class="text-[11px] font-bold text-slate-700">公网演示账号</span>
          <span class="text-[10px] text-slate-400">点击卡片直接进入，数据为演示用途</span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            v-for="acc in PUBLIC_DEMO_ACCOUNTS"
            :key="acc.account"
            type="button"
            class="group text-left rounded-xl border border-slate-200 bg-white p-3 hover:border-blue-300 hover:bg-blue-50/40 transition-colors disabled:opacity-60"
            :disabled="isSubmitting"
            @click="handlePublicDemoLogin(acc.account)"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold text-slate-800">{{ acc.roleLabel }}</span>
              <span
                class="px-1.5 py-0.5 rounded text-[10px] font-mono"
                :class="acc.role === 'SUPER_ADMIN'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600'"
              >{{ acc.account }}</span>
            </div>
            <div class="text-[10px] text-slate-500 mt-1 leading-relaxed">{{ acc.desc }}</div>
            <div class="text-[10px] text-slate-400 mt-1.5">
              密码 <span class="font-mono font-bold text-slate-600">{{ acc.passcode }}</span>
              <span class="ml-1 text-blue-600 opacity-0 group-hover:opacity-100 transition-opacity">点击进入 →</span>
            </div>
          </button>
        </div>

        <p class="text-[10px] text-slate-400 leading-relaxed">
          公开预览站为纯静态部署，账号仅在浏览器端校验，无法访问内网真实数据；
          公网上的组织架构与权限策略变更会被零信任策略拦截。
        </p>
      </div>
      </div>
    </main>
  </div>
</template>
