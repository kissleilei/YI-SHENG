<script setup lang="ts">
/**
 * 新人首次进入平台指引（2026-12-11）
 *
 * 触发条件：
 *  1. 服务端判定当前账号仍在使用初始密码（123456）（passcodeState.needChange = true）→ 强制弹窗
 *  2. 首次登录平台（localStorage 记录 onboarding 完成标记）→ 弹一次完整指引
 *
 * 结构：
 *  - 第 1 步「设置你的密码」为强制步骤，必须改密成功才能继续，且不可跳过
 *  - 第 2 步起为平台功能速览（工作台/社区/夸夸墙/成长/商城/消息），可跳过
 */
import { ref, computed, watch, onMounted } from 'vue';
import { NModal, NButton, NInput, NProgress, useMessage } from 'naive-ui';
import {
  KeyRound,
  ShieldCheck,
  Layers,
  MessageSquare,
  HeartHandshake,
  Award,
  ShoppingBag,
  Bell,
  Check,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Info,
  TriangleAlert
} from 'lucide-vue-next';
import { useUserStore } from '@/stores/user';
import { isPasscodeSkipActive, markPasscodeSkipped } from '@/utils/passcodeSkip';

const props = defineProps<{
  show: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'completed'): void;
}>();

const DEFAULT_PASSCODE = String.fromCharCode(49,50,51,52,53,54);
const userStore = useUserStore();
const message = useMessage();

/** 当前步骤：0 = 改密（强制），1..N = 功能速览 */
const step = ref(0);
/** 首次进入的判定：按用户 id 记 localStorage，换账号各自独立 */
const ONBOARDING_KEY = 'yisheng_onboarding_v1';
const completed = ref(false);

const pwdOld = ref('');
const pwdNew = ref('');
const pwdConfirm = ref('');
const pwdSaving = ref(false);
const pwdError = ref('');

/**
 * 是否超级管理员（2026-12-14）：超管是平台运营者，不参与新人引导。
 * 组件内再兜一层，避免任何路径把 show 置 true 后漏出弹窗。
 */
const isSuperAdmin = computed(() => {
  const u = userStore.user;
  if (!u) return false;
  return u.role === 'SUPER_ADMIN' || (u.roles || []).includes('SUPER_ADMIN');
});

/**
 * 强制改密：还在用初始密码时，第 1 步标为「必须」（超管豁免）。
 * 2026-12-14：点过「跳过」且未满 24 小时 → 视为非强制，弹窗可关闭、可跳过。
 * 注意：服务端 needChange 仍是权威状态，跳过只是前端暂缓提醒，不改服务端数据。
 */
const skipActive = ref(false);
const mustChangePassword = computed(() =>
  userStore.passcodeState.needChange && !isSuperAdmin.value && !skipActive.value
);
const defaultPasscode = computed(() => userStore.passcodeState.defaultPasscode || DEFAULT_PASSCODE);

/** 功能速览步骤（不含改密步骤） */
const tourSteps = [
  {
    icon: Layers,
    title: '员工工作台',
    desc: '今天该做什么一目了然：每日签到、待办任务、最新认可与热门活动都在首页。',
    tip: '每天签到可获得经验值与积分，连签还有额外奖励。',
    path: '/dashboard'
  },
  {
    icon: MessageSquare,
    title: '社区广场',
    desc: '分享工作心得、踩坑经验或生活点滴，让伙伴看到你的真实声音。',
    tip: '动态支持配图与评论；内容需通过审核后公开展示。',
    path: '/community?tab=feed'
  },
  {
    icon: HeartHandshake,
    title: '夸夸墙',
    desc: '向并肩作战的伙伴送出一句认可，被夸的人会收到积分与感谢信。',
    tip: '每一份认可都会被记住，并沉淀为荣誉勋章。',
    path: '/community?tab=praise'
  },
  {
    icon: Award,
    title: '成长与荣誉',
    desc: '文化积分、成长等级、勋章与名人堂，记录你的每一次文化践行。',
    tip: '积分可在积分商城兑换福利，与荣誉中心同步累积。',
    path: '/growth'
  },
  {
    icon: ShoppingBag,
    title: '积分商城',
    desc: '用攒下的文化积分兑换实物福利与关怀礼遇。',
    tip: '兑换后可在个人档案的订单记录中查看发放进度。',
    path: '/mall'
  },
  {
    icon: Bell,
    title: '消息中心',
    desc: '你的夸夸、动态评论、活动报名与后台审批通知都会汇总到这里。',
    tip: '重要消息会带未读红点，记得常来看看。',
    path: '/messages'
  }
];

/** 总步骤数：改密 1 步 + 功能速览 N 步 */
const totalSteps = computed(() => tourSteps.length + 1);
const isPasswordStep = computed(() => step.value === 0);
const currentTour = computed(() => tourSteps[step.value - 1] || null);

/** 是否展示为"强制弹窗"（必须改密）：此时不允许点遮罩关闭 */
const isMandatory = computed(() => mustChangePassword.value && isPasswordStep.value);

/** 进度百分比 */
const progressPercent = computed(() => {
  const done = isPasswordStep.value ? 0 : step.value;
  return Math.round((done / totalSteps.value) * 100);
});

function readOnboardingFlag(): boolean {
  try {
    const raw = localStorage.getItem(ONBOARDING_KEY) || '{}';
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return Boolean(parsed[userStore.user?.id || '']);
  } catch {
    return false;
  }
}

function writeOnboardingFlag(): void {
  try {
    const raw = localStorage.getItem(ONBOARDING_KEY) || '{}';
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    parsed[userStore.user?.id || 'anonymous'] = true;
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify(parsed));
  } catch {
    /* 隐私模式静默降级 */
  }
}

/** 关闭弹窗 */
function handleClose() {
  if (isMandatory.value) {
    message.warning('请先完成密码更新，再继续使用平台');
    return;
  }
  emit('update:show', false);
}

/** 第一步：提交新密码 */
async function submitPassword() {
  pwdError.value = '';
  if (!pwdOld.value) { pwdError.value = '请输入当前密码'; return; }
  if (!pwdNew.value || !pwdConfirm.value) { pwdError.value = '请填写完整的新密码信息'; return; }
  if (pwdNew.value.length < 6) { pwdError.value = '新密码至少 6 位'; return; }
  if (pwdNew.value !== pwdConfirm.value) { pwdError.value = '两次输入的新密码不一致'; return; }
  if (pwdNew.value === pwdOld.value) { pwdError.value = '新密码不能与当前密码相同'; return; }
  if (pwdNew.value === defaultPasscode.value) { pwdError.value = `新密码不能使用初始密码 ${defaultPasscode.value}`; return; }
  if (!/[A-Za-z]/.test(pwdNew.value) || !/\d/.test(pwdNew.value)) {
    pwdError.value = '新密码需同时包含字母和数字'; return;
  }
  pwdSaving.value = true;
  try {
    await userStore.changePassword(pwdOld.value, pwdNew.value);
    message.success('密码更新成功！请牢记新密码，下次登录使用新密码');
    pwdOld.value = ''; pwdNew.value = ''; pwdConfirm.value = '';
    // 改密成功后进入功能速览；若无需速览则直接收尾
    if (tourSteps.length === 0) {
      finish();
    } else {
      step.value = 1;
    }
  } catch (e: any) {
    pwdError.value = e?.message || '密码修改失败，请重试';
  } finally {
    pwdSaving.value = false;
  }
}

/** 下一步 */
function handleNext() {
  if (isPasswordStep.value) {
    if (mustChangePassword.value) {
      message.warning('请先完成密码更新');
      return;
    }
    step.value = 1;
    return;
  }
  if (step.value >= tourSteps.length) {
    finish();
    return;
  }
  step.value += 1;
}

/** 上一步 */
function handlePrev() {
  if (step.value <= 0) return;
  step.value -= 1;
}

/** 跳过速览（改密步骤不可跳过） */
function handleSkip() {
  if (isPasswordStep.value) {
    if (mustChangePassword.value) {
      message.warning('请先完成密码更新');
      return;
    }
    finish();
    return;
  }
  finish();
}

/**
 * 2026-12-14：跳过初始密码修改，24 小时内不再提醒。
 * 只写前端标记，服务端 needChange 保持权威；到期后若仍是初始密码，下次登录照常弹。
 */
function handleSkipPassword() {
  if (pwdSaving.value) return;
  markPasscodeSkipped(userStore.user?.id);
  skipActive.value = true;
  // 清空表单，避免下次弹出时残留
  pwdOld.value = ''; pwdNew.value = ''; pwdConfirm.value = ''; pwdError.value = '';
  message.info('已跳过密码设置，24 小时内不再提醒。建议尽快在个人中心修改为自己的密码');
  emit('completed');
  emit('update:show', false);
}

/** 完成 */
function finish() {
  writeOnboardingFlag();
  completed.value = true;
  emit('completed');
  emit('update:show', false);
  if (mustChangePassword.value) {
    message.success('已完成新手指引，欢迎加入翼声！');
  }
}

watch(
  () => props.show,
  (val) => {
    if (val) {
      pwdError.value = '';
      // 2026-12-14：超级管理员不弹新人引导（兜底关闭）
      if (isSuperAdmin.value) {
        emit('update:show', false);
        return;
      }
      // 读取该账号的跳过状态（过期会自动清理），决定改密步骤是否强制
      skipActive.value = isPasscodeSkipActive(userStore.user?.id);
      // 需要改密 → 从第 0 步（强制改密）开始；否则若首次进入 → 从速览开始
      step.value = mustChangePassword.value ? 0 : (readOnboardingFlag() ? 0 : 1);
      if (!mustChangePassword.value && readOnboardingFlag()) {
        // 已完成过指引且无需改密：不再打扰
        emit('update:show', false);
      }
    }
  }
);

onMounted(() => {
  void userStore.pullPasscodeStatus();
});
</script>

<template>
  <NModal
    :show="show"
    :mask-closable="!isMandatory"
    :closable="!isMandatory"
    :close-on-esc="!isMandatory"
    @update:show="handleClose"
    preset="card"
    style="width: 560px; max-width: 94vw;"
    :bordered="false"
    class="onboarding-modal"
  >
    <!-- 顶部品牌条 -->
    <div class="px-6 pt-6 pb-4 bg-gradient-to-br from-slate-900 via-blue-900 to-slate-900 rounded-t-xl -mt-4 -mx-4">
      <div class="flex items-center gap-3">
        <div class="w-11 h-11 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
          <Sparkles class="w-5 h-5 text-amber-300" />
        </div>
        <div class="min-w-0">
          <h2 class="text-base font-bold text-white tracking-tight">
            {{ isPasswordStep ? '欢迎加入翼声' : '新手指引' }}
          </h2>
          <p class="text-[11px] text-blue-200/90 mt-0.5">
            {{ isPasswordStep ? '开始之前，请先完成密码设置' : `第 ${step} / ${tourSteps.length} 站 · 认识你的文化平台` }}
          </p>
        </div>
      </div>
      <NProgress
        type="line"
        :percentage="progressPercent"
        :show-indicator="false"
        :height="4"
        color="#fbbf24"
        rail-color="rgba(255,255,255,0.18)"
        class="mt-4"
      />
    </div>

    <!-- ===== 第 1 步：设置密码（强制） ===== -->
    <div v-if="isPasswordStep" class="py-5 space-y-4">
      <!-- 默认密码告知 -->
      <div class="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200">
        <TriangleAlert class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div class="text-[11px] leading-relaxed text-amber-900">
          <div class="font-bold mb-1">你的初始密码是 {{ defaultPasscode }}</div>
          <p class="text-amber-800/90">
            这是新人首次登录时的统一初始密码。为保障账号安全，<strong class="font-bold">请先设置属于你自己的密码</strong>再继续使用平台。
          </p>
        </div>
      </div>

      <!-- 密码表单 -->
      <div class="space-y-3">
        <div>
          <label class="text-xs font-semibold text-slate-700 block mb-1.5">当前密码</label>
          <NInput
            v-model:value="pwdOld"
            type="password"
            show-password-on="click"
            size="large"
            :placeholder="`请输入初始密码 ${defaultPasscode}`"
            @keyup.enter="submitPassword"
          >
            <template #prefix><KeyRound class="w-4 h-4 text-slate-400" /></template>
          </NInput>
          <p class="text-[10px] text-slate-500 mt-1.5">
            初始密码为 <span class="font-mono font-bold text-slate-700">{{ defaultPasscode }}</span>
            ，如已被修改请填写您当前使用的密码。
          </p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="text-xs font-semibold text-slate-700 block mb-1.5">新密码</label>
            <NInput
              v-model:value="pwdNew"
              type="password"
              show-password-on="click"
              size="large"
              placeholder="至少 6 位，含字母和数字"
            >
              <template #prefix><ShieldCheck class="w-4 h-4 text-slate-400" /></template>
            </NInput>
          </div>
          <div>
            <label class="text-xs font-semibold text-slate-700 block mb-1.5">确认新密码</label>
            <NInput
              v-model:value="pwdConfirm"
              type="password"
              show-password-on="click"
              size="large"
              placeholder="再次输入新密码"
              @keyup.enter="submitPassword"
            >
              <template #prefix><Check class="w-4 h-4 text-slate-400" /></template>
            </NInput>
          </div>
        </div>

        <p class="text-[10px] text-slate-500 flex items-start gap-1.5">
          <Info class="w-3 h-3 shrink-0 mt-0.5 text-slate-400" />
          <span>密码需至少 6 位，同时包含字母和数字，且不能与初始密码 {{ defaultPasscode }} 相同。</span>
        </p>

        <div v-if="pwdError" class="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700 font-medium">
          {{ pwdError }}
        </div>
      </div>
    </div>

    <!-- ===== 第 2 步起：功能速览 ===== -->
    <div v-else-if="currentTour" class="py-5 space-y-4">
      <div class="flex items-start gap-3.5">
        <div class="w-12 h-12 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
          <component :is="currentTour.icon" class="w-6 h-6 text-blue-600" />
        </div>
        <div class="min-w-0 flex-1">
          <h3 class="text-sm font-bold text-slate-900">{{ currentTour.title }}</h3>
          <p class="text-xs text-slate-600 leading-relaxed mt-1.5">{{ currentTour.desc }}</p>
        </div>
      </div>

      <div class="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
        <Info class="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
        <p class="text-[11px] text-slate-600 leading-relaxed">{{ currentTour.tip }}</p>
      </div>

      <!-- 步骤小圆点 -->
      <div class="flex items-center justify-center gap-1.5 pt-1">
        <span
          v-for="(s, i) in tourSteps"
          :key="i"
          class="w-1.5 h-1.5 rounded-full transition-colors"
          :class="i + 1 === step ? 'bg-blue-600 w-4' : 'bg-slate-300'"
        />
      </div>
    </div>

    <!-- ===== 底部操作区 ===== -->
    <!-- 底部操作区：小屏下按钮可换行，避免长文案把弹窗撑出横向滚动 -->
    <div class="flex flex-wrap items-center justify-between gap-3 pt-1 pb-1">
      <div class="flex items-center gap-2">
        <NButton
          v-if="!isPasswordStep"
          size="small"
          quaternary
          @click="handlePrev"
        >
          <template #icon><ChevronLeft class="w-3.5 h-3.5" /></template>
          上一步
        </NButton>
        <NButton
          v-if="!isPasswordStep"
          size="small"
          quaternary
          type="default"
          @click="handleSkip"
        >
          跳过指引
        </NButton>
      </div>

      <NButton
        v-if="isPasswordStep"
        size="large"
        quaternary
        type="default"
        :disabled="pwdSaving"
        class="shrink-0"
        @click="handleSkipPassword"
      >
        跳过，24 小时内不再提醒
      </NButton>

      <NButton
        v-if="isPasswordStep"
        type="primary"
        size="large"
        :loading="pwdSaving"
        class="flex-1 sm:flex-none"
        @click="submitPassword"
      >
        <template #icon><ShieldCheck class="w-4 h-4" /></template>
        {{ mustChangePassword ? '设置密码并继续' : '下一步' }}
      </NButton>

      <NButton
        v-else-if="step < tourSteps.length"
        type="primary"
        @click="handleNext"
      >
        下一步
        <template #icon><ChevronRight class="w-3.5 h-3.5" /></template>
      </NButton>

      <NButton
        v-else
        type="primary"
        @click="finish"
      >
        <template #icon><Check class="w-4 h-4" /></template>
        开始使用翼声
      </NButton>
    </div>

    <!-- 强制改密时的底部说明条 -->
    <div
      v-if="isMandatory"
      class="mt-2 -mb-4 -mx-4 px-6 py-2.5 bg-slate-50 border-t border-slate-200 text-[10px] text-slate-500 text-center"
    >
      可跳过：24 小时内不再提醒，到期后若仍为初始密码会再次提示 · 密码仅保存在服务端加密存储
    </div>
  </NModal>
</template>

<style scoped>
.onboarding-modal :deep(.n-card-header) {
  display: none;
}
</style>
