<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NInput, NSelect, NSwitch, NButton, NAvatar, useMessage } from 'naive-ui';
import { useUserStore } from '@/stores/user';
import { useIamStore } from '@/stores/iam';
import type { NetworkZone, OrgMember } from '@/types';
import {
  ShieldCheck,
  KeyRound,
  QrCode,
  Building2,
  Fingerprint,
  ArrowRight,
  Lock,
  CheckCircle2,
  UserCheck
} from 'lucide-vue-next';

const route = useRoute();
const router = useRouter();
const message = useMessage();
const logoUrl = `${import.meta.env.BASE_URL}logo-wing.png`;
const userStore = useUserStore();
const iamStore = useIamStore();

const activeAuthTab = ref<'OIDC' | 'QR' | 'CREDENTIAL'>('OIDC');
const identifier = ref('1000006'); // 钉钉真实人员工号（演示脱敏邮箱，故用工号登录）
const qrSelectedMemberId = ref('usr_21931125'); // 钉钉同步首人
const passcodeInput = ref('');
const newPasscodeSetup = ref('');
const requiresFirstRunSetup = ref(false);
const isSubmitting = ref(false);
const dingtalkEnabled = ref(false);
const dingtalkAuthUrl = ref('');

const ssoContextForm = reactive({
  networkZone: 'INTRANET' as NetworkZone,
  deviceTrust: 'TRUSTED_CORP' as 'TRUSTED_CORP' | 'BYOD',
  mfaVerified: true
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
      requiresFirstRunSetup.value = Boolean(data.requiresFirstRunSetup);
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

/** 调试模式登录（公开预览站用）：前端直接建登录态，不调后端 */
async function handleDemoLogin() {
  isSubmitting.value = true;
  try {
    const member = await userStore.loginWithDemo(qrSelectedMemberId.value);
    message.success(`已进入调试模式：${member.name}（公开预览站，数据为演示账号）`);
    router.push(resolvePostLoginDestination());
  } catch (e: any) {
    message.error(e?.message || '调试登录失败');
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
    message.warning('请输入企业邮箱、工号或从下方组织目录选择账号');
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
    message.success(`身份核验通过：欢迎 ${res.member.name}`);
    router.push(resolvePostLoginDestination());
  } catch (err: any) {
    message.error(err.message || '账号或安全口令校验失败');
  } finally {
    isSubmitting.value = false;
  }
}

function getRoleName(member: OrgMember): string {
  return userStore.roles.find(r => r.key === member.primaryRole)?.name || member.primaryRole;
}

function getRoleScopeTag(member: OrgMember): string {
  switch (member.primaryRole) {
    case 'SUPER_ADMIN':
      return '全量后台 + IAM';
    case 'CULTURE_ADMIN':
      return '审核/Banner/活动/设置';
    case 'HR_OPERATOR':
      return '活动/商城/荣誉/审计';
    case 'DEPT_LEADER':
      return '部门文化协作';
    default:
      return member.employmentType === 'INTERN' ? '仅工作台 (受限)' : '仅员工工作台';
  }
}
</script>

<template>
  <div class="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-950 font-sans">
    <!-- 左侧：企业统一身份认证与权限架构展板 -->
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
            <div class="text-base font-bold tracking-tight">翼声 Yisheng IAM</div>
            <div class="text-xs text-slate-400">企业统一身份认证与权限中心</div>
          </div>
        </div>

        <div class="space-y-3 pt-2">
          <h1 class="text-2xl sm:text-3xl font-bold tracking-tight leading-snug text-white">
            一次认证，安全连通<br />员工工作台与运营管理后台
          </h1>
          <p class="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-md">
            集成 OIDC 单点登录、企业级 RBAC 角色矩阵、ABAC 多维属性动态鉴权与集团统一组织架构目录，为企业文化社区提供零信任底座保障。
          </p>
        </div>
      </div>

      <!-- 三大核心体系架构说明 -->
      <div class="relative my-8 space-y-4">
        <div class="p-4 rounded-xl bg-white/[0.04] border border-white/10 flex items-start gap-3.5">
          <div class="w-9 h-9 rounded-lg bg-blue-500/15 border border-blue-400/20 text-blue-300 flex items-center justify-center shrink-0">
            <Fingerprint class="w-4 h-4" />
          </div>
          <div>
            <div class="text-xs font-bold text-white">统一身份认证 (SSO)</div>
            <p class="text-[11px] text-slate-400 mt-1 leading-relaxed">
              支持 OIDC 单点网关、移动工作台扫码及服务端加密口令登录，动态颁发签名会话凭证。
            </p>
          </div>
        </div>

        <div class="p-4 rounded-xl bg-white/[0.04] border border-white/10 flex items-start gap-3.5">
          <div class="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-400/20 text-emerald-300 flex items-center justify-center shrink-0">
            <ShieldCheck class="w-4 h-4" />
          </div>
          <div>
            <div class="text-xs font-bold text-white">统一权限中心 (RBAC / ABAC)</div>
            <p class="text-[11px] text-slate-400 mt-1 leading-relaxed">
              基于角色权限码叠加账号密级（L1–L4）、用工编制、MFA 状态与网络区域进行细粒度放行。
            </p>
          </div>
        </div>

        <div class="p-4 rounded-xl bg-white/[0.04] border border-white/10 flex items-start gap-3.5">
          <div class="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
            <Building2 class="w-4 h-4" />
          </div>
          <div>
            <div class="text-xs font-bold text-white">统一组织架构 (Unified Org)</div>
            <p class="text-[11px] text-slate-400 mt-1 leading-relaxed">
              实时关联集团部门树、成本中心与汇报路径，员工档案、活动与运营授权同源同步。
            </p>
          </div>
        </div>
      </div>

      <!-- 底部协议标尺 -->
      <div class="relative pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>OIDC 1.0 · SAML 2.0 · Zero-Trust</span>
        <span>租户域：yisheng-corp.com</span>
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

        <!-- 认证模式切换器 -->
        <div class="grid grid-cols-3 p-1 rounded-xl bg-slate-100 text-xs">
          <button
            type="button"
            @click="activeAuthTab = 'OIDC'"
            class="py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            :class="activeAuthTab === 'OIDC' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
          >
            <Fingerprint class="w-3.5 h-3.5" />
            <span>企业 SSO</span>
          </button>
          <button
            type="button"
            @click="activeAuthTab = 'QR'"
            class="py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            :class="activeAuthTab === 'QR' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
          >
            <QrCode class="w-3.5 h-3.5" />
            <span>扫码认证</span>
          </button>
          <button
            type="button"
            @click="activeAuthTab = 'CREDENTIAL'"
            class="py-2 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            :class="activeAuthTab === 'CREDENTIAL' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
          >
            <KeyRound class="w-3.5 h-3.5" />
            <span>口令登录</span>
          </button>
        </div>

        <!-- 调试模式登录（公开预览站用，无后端） -->
        <div class="pt-4 border-t border-slate-100">
          <NButton type="primary" ghost block size="large" :loading="isSubmitting" @click="handleDemoLogin">
            <template #icon><Fingerprint class="w-4 h-4" /></template>
            调试模式登录（预览用）
          </NButton>
          <p class="text-[10px] text-slate-400 text-center mt-2">使用演示账号直接进入，无需后端认证</p>
        </div>

        <!-- 钉钉 OAuth2 真登录（凭证配置后显示） -->
        <div v-if="dingtalkEnabled" class="pt-4 border-t border-slate-100">
          <NButton type="primary" block size="large" @click="handleDingtalkLogin">
            <template #icon><Building2 class="w-4 h-4" /></template>
            钉钉一键登录
          </NButton>
          <p class="text-[10px] text-slate-400 text-center mt-2">使用钉钉企业身份授权，无需输入口令</p>
        </div>

        <!-- Tab 1: OIDC 企业单点登录 -->
        <div v-if="activeAuthTab === 'OIDC'" class="space-y-5">
          <div class="space-y-3 text-xs">
            <div>
              <label class="font-semibold text-slate-700 block mb-1.5">企业邮箱 / 工号</label>
              <NInput
                v-model:value="identifier"
                placeholder="例如：工号 1000006 或姓名"
                @keyup.enter="handleSsoSubmit()"
              />
            </div>

            <!-- ABAC 环境上下文配置 -->
            <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
              <div class="flex items-center justify-between">
                <span class="font-semibold text-slate-800">ABAC 登录环境与设备上下文</span>
                <span class="text-[11px] text-slate-500">用于动态策略鉴权</span>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label class="text-[11px] text-slate-500 block mb-1">接入网络区域</label>
                  <NSelect
                    v-model:value="ssoContextForm.networkZone"
                    :options="networkZoneOptions"
                    size="small"
                  />
                </div>
                <div class="flex items-center justify-between pt-3 sm:pt-4">
                  <span class="text-[11px] font-medium text-slate-700">MFA 二次认证已核验</span>
                  <NSwitch v-model:value="ssoContextForm.mfaVerified" size="small" />
                </div>
              </div>
            </div>

            <button
              type="button"
              :disabled="isSubmitting"
              @click="handleSsoSubmit()"
              class="w-full h-10 rounded-xl bg-slate-900 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer group"
            >
              <span>{{ isSubmitting ? '正在校验 SSO 凭证...' : '统一身份单点登录 (OIDC SSO)' }}</span>
              <ArrowRight class="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>

          <!-- 统一组织身份目录账号直连（严格绑定各自真实角色与 RBAC/ABAC 权限边界） -->
          <div class="pt-4 border-t border-slate-100 space-y-2.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold text-slate-800 flex items-center gap-1.5">
                <UserCheck class="w-3.5 h-3.5 text-blue-600" />
                <span>统一组织账号 SSO 登录</span>
              </span>
              <span class="text-[11px] text-slate-400">各账号严格按对应角色与密级鉴权</span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                v-for="m in iamStore.members"
                :key="m.id"
                type="button"
                @click="handleSsoSubmit(m.id)"
                class="p-2.5 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 text-left flex items-center gap-2.5 transition-colors cursor-pointer group"
              >
                <NAvatar round size="small" :src="m.avatar" class="shrink-0 border border-slate-200" />
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-1 text-xs">
                    <span class="font-bold text-slate-900 group-hover:text-blue-700 truncate">
                      {{ m.name }}
                    </span>
                    <span class="text-[10px] font-semibold text-slate-500 tabular-nums shrink-0">
                      {{ m.securityLevel }} · {{ m.employmentType === 'INTERN' ? '实习' : '正式' }}
                    </span>
                  </div>
                  <div class="text-[11px] text-slate-500 truncate mt-0.5">
                    {{ getRoleName(m) }} · {{ getRoleScopeTag(m) }}
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>

        <!-- Tab 2: 企业扫码认证 -->
        <div v-else-if="activeAuthTab === 'QR'" class="py-4 flex flex-col items-center text-center space-y-4">
          <div class="p-4 rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <svg viewBox="0 0 120 120" class="w-36 h-36 text-slate-900">
              <rect width="120" height="120" fill="#ffffff" />
              <path
                d="M12 12h30v30H12zm6 6v18h18V18zm6 6h6v6h-6zM78 12h30v30H78zm6 6v18h18V18zm6 6h6v6h-6zM12 78h30v30H12zm6 6v18h18V84zm6 6h6v6h-6zM52 16h8v8h-8zm12 8h8v8h-8zm-12 12h12v8H52zm-36 16h12v8H16zm20 4h12v8H36zm20-8h8v16h-8zm16 4h16v8H72zm24-4h12v16H96zM48 72h16v8H48zm24 4h12v12H72zm18-4h18v8H90zm-38 18h12v18H52zm20 10h14v8H72zm20-6h16v14H92z"
                fill="currentColor"
              />
            </svg>
          </div>

          <div class="space-y-1 text-xs">
            <div class="font-bold text-slate-900">请使用飞书 / 企业微信 / 钉钉工作台扫码</div>
            <p class="text-slate-500">扫码后将自动同步统一组织架构身份与可信终端属性</p>
          </div>

          <div class="w-full max-w-xs space-y-2.5 pt-1 text-left text-xs">
            <div>
              <label class="text-[11px] text-slate-500 block mb-1">扫码授权账号选择</label>
              <NSelect
                v-model:value="qrSelectedMemberId"
                size="small"
                :options="iamStore.members.map(m => ({ label: `${m.name} (${getRoleName(m)})`, value: m.id }))"
              />
            </div>
            <NButton type="primary" block :loading="isSubmitting" @click="handleQrSimulateLogin">
              <template #icon><CheckCircle2 class="w-4 h-4" /></template>
              模拟移动端确认授权登录
            </NButton>
          </div>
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
            <label class="font-semibold text-slate-700 block mb-1.5">企业邮箱 / 工号</label>
            <NInput
              v-model:value="identifier"
              placeholder="例如：工号 1000006 或姓名"
            />
          </div>

          <div>
            <label class="font-semibold text-slate-700 block mb-1.5">企业安全口令</label>
            <NInput
              v-model:value="passcodeInput"
              type="password"
              show-password-on="click"
              placeholder="输入服务端核验的安全口令"
              @keyup.enter="handleCredentialSubmit"
            />
          </div>

          <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span class="font-medium text-slate-700">通过 MFA 二次身份核验</span>
            <NSwitch v-model:value="ssoContextForm.mfaVerified" size="small" />
          </div>

          <NButton
            type="primary"
            block
            :loading="isSubmitting"
            :disabled="requiresFirstRunSetup"
            @click="handleCredentialSubmit"
          >
            验证安全凭证并登录
          </NButton>
        </div>
      </div>
    </main>
  </div>
</template>
