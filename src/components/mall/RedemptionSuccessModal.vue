<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { NModal, useMessage } from 'naive-ui';
import type { Coupon, MallItem, MallOrder } from '@/types';
import {
  Check,
  QrCode,
  Ticket,
  Clock,
  Coffee,
  Car,
  MapPin,
  Copy,
  CheckCheck,
  ArrowRight,
  Sparkles,
  CalendarClock
} from 'lucide-vue-next';

export interface RedemptionReceipt {
  item: MallItem;
  order: MallOrder;
  coupon?: Coupon;
  actualPoints: number;
  savedPoints: number;
  remainingBalance: number;
  userName: string;
  userLevel: number;
  discountLabel: string;
}

const props = defineProps<{
  show: boolean;
  receipt: RedemptionReceipt | null;
}>();

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'openPickupQr', order: MallOrder): void;
  (e: 'useCoupon', coupon: Coupon): void;
  (e: 'viewOrders'): void;
}>();

const message = useMessage();
const copiedCode = ref(false);
const imageBroken = ref(false);
const burstKey = ref(0);

watch(
  () => [props.show, props.receipt?.order.id],
  ([visible]) => {
    if (visible) {
      copiedCode.value = false;
      imageBroken.value = false;
      burstKey.value += 1;
    }
  }
);

const deliveryMode = computed(() => {
  const rec = props.receipt;
  if (!rec) return 'PICKUP';
  return rec.order.deliveryType || rec.item.deliveryType || (rec.coupon ? 'INSTANT_COUPON' : 'PICKUP');
});

const categoryLabel = computed(() => {
  switch (props.receipt?.item.category) {
    case 'BENEFIT':
      return '弹性特权';
    case 'OFFICE':
      return '办公装备';
    case 'CULTURE_GIFT':
      return '文化定制';
    default:
      return '园区电子券';
  }
});

const deliveryLabel = computed(() => {
  if (deliveryMode.value === 'HR_APPROVAL') return 'HR线上确认';
  if (deliveryMode.value === 'INSTANT_COUPON') return '卡包即时发放';
  return '驿站扫码自提';
});

const pickupCode = computed(() => {
  const id = props.receipt?.order.id || '0000';
  return `YS-${id.slice(-4).toUpperCase()}`;
});

const voucherIcon = computed(() => {
  const title = props.receipt?.item.title || '';
  if (title.includes('停车')) return Car;
  if (title.includes('咖啡')) return Coffee;
  if (title.includes('下班') || title.includes('假')) return Clock;
  return Ticket;
});

// 轻量几何庆贺彩带粒子（纯合成层位移与透明度过渡）
const celebrationParticles = [
  { x: '-115px', y: '-54px', rot: '-28deg', color: '#FCD34D', w: 9, h: 4, delay: '40ms' },
  { x: '-78px', y: '-74px', rot: '22deg', color: '#60A5FA', w: 7, h: 7, delay: '70ms' },
  { x: '-36px', y: '-82px', rot: '-16deg', color: '#34D399', w: 8, h: 4, delay: '90ms' },
  { x: '38px', y: '-80px', rot: '32deg', color: '#FBBF24', w: 8, h: 4, delay: '60ms' },
  { x: '84px', y: '-70px', rot: '-24deg', color: '#93C5FD', w: 7, h: 7, delay: '85ms' },
  { x: '118px', y: '-48px', rot: '18deg', color: '#34D399', w: 9, h: 4, delay: '110ms' },
  { x: '-132px', y: '8px', rot: '42deg', color: '#93C5FD', w: 7, h: 4, delay: '100ms' },
  { x: '134px', y: '10px', rot: '-38deg', color: '#FCD34D', w: 7, h: 4, delay: '120ms' }
];

async function handleCopyCode(text: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    }
    copiedCode.value = true;
    message.success(`已复制凭证码 ${text}`);
    setTimeout(() => {
      copiedCode.value = false;
    }, 1800);
  } catch {
    message.info(`您的兑换凭证码：${text}`);
  }
}

function handleClose() {
  emit('update:show', false);
}

function handlePrimaryAction() {
  if (!props.receipt) return;
  if (deliveryMode.value === 'INSTANT_COUPON' && props.receipt.coupon) {
    emit('useCoupon', props.receipt.coupon);
    return;
  }
  if (deliveryMode.value === 'PICKUP') {
    emit('openPickupQr', props.receipt.order);
    return;
  }
  emit('viewOrders');
}
</script>

<template>
  <NModal
    :show="show"
    @update:show="emit('update:show', $event)"
    :mask-closable="true"
    transform-origin="center"
  >
    <div
      v-if="receipt"
      class="w-[500px] max-w-[94vw] rounded-2xl overflow-hidden bg-white shadow-[0_24px_60px_-15px_rgba(15,23,42,0.45)] border border-slate-200/80 text-slate-900 select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="redemption-success-title"
    >
      <!-- 1. 上半部：深邃典雅的礼遇启封头部（带建筑网格与轻盈礼花动效） -->
      <div class="relative bg-slate-900 text-white px-6 pt-8 pb-7 text-center overflow-hidden">
        <!-- 建筑感几何网格背景 -->
        <svg
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 w-full h-full opacity-[0.07]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="redeem-ticket-grid" width="22" height="22" patternUnits="userSpaceOnUse">
              <path d="M 22 0 L 0 0 0 22" fill="none" stroke="currentColor" stroke-width="0.7" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#redeem-ticket-grid)" />
        </svg>

        <!-- 中心柔和暖金光晕 -->
        <div
          aria-hidden="true"
          class="pointer-events-none absolute left-1/2 top-10 -translate-x-1/2 w-56 h-32 rounded-full bg-amber-400/15 blur-2xl"
        />

        <!-- 礼花几何粒子与中心勋章对勾 -->
        <div :key="burstKey" class="relative inline-flex items-center justify-center mb-4">
          <span
            v-for="(p, idx) in celebrationParticles"
            :key="idx"
            aria-hidden="true"
            class="confetti-piece pointer-events-none absolute rounded-[2px]"
            :style="{
              width: `${p.w}px`,
              height: `${p.h}px`,
              backgroundColor: p.color,
              '--tx': p.x,
              '--ty': p.y,
              '--rot': p.rot,
              animationDelay: p.delay
            }"
          />

          <div
            class="emblem-pop relative w-16 h-16 rounded-full bg-gradient-to-br from-amber-300 via-amber-400 to-amber-500 p-[2px] shadow-[0_10px_28px_-6px_rgba(251,191,36,0.55)]"
          >
            <div class="w-full h-full rounded-full bg-slate-900 flex items-center justify-center">
              <div class="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center">
                <Check class="w-6 h-6 text-emerald-300 stroke-[2.5]" />
              </div>
            </div>
          </div>
        </div>

        <div class="relative space-y-1.5">
          <div class="text-[11px] font-semibold tracking-widest text-amber-300/90 flex items-center justify-center gap-1.5">
            <Sparkles class="w-3.5 h-3.5" />
            <span>翼声企业文化福利 · 专属兑换凭证</span>
          </div>

          <h2 id="redemption-success-title" class="text-xl font-bold tracking-tight text-white">
            {{ deliveryMode === 'HR_APPROVAL' ? '福利申请已提交，礼遇受理中' : '恭喜！文化礼遇兑换成功' }}
          </h2>

          <p class="text-xs text-slate-300 leading-relaxed">
            感谢「<span class="text-white font-semibold">{{ receipt.userName }}</span>」的认真付出，每一分热爱都有回响
          </p>
        </div>
      </div>

      <!-- 2. 实体纪念票据撕口分割线 -->
      <div class="relative bg-white px-6">
        <div class="border-t border-dashed border-slate-200" />
        <span
          aria-hidden="true"
          class="absolute -left-2.5 -top-2.5 w-5 h-5 rounded-full bg-slate-900/70"
        />
        <span
          aria-hidden="true"
          class="absolute -right-2.5 -top-2.5 w-5 h-5 rounded-full bg-slate-900/70"
        />
      </div>

      <!-- 3. 下半部：兑换回执详情与专属核销引导 -->
      <div class="px-6 pt-5 pb-6 space-y-4">
        <!-- 兑换福利主卡 -->
        <div class="flex items-center gap-3.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
          <img
            v-if="receipt.item.image && !imageBroken"
            :src="receipt.item.image"
            :alt="receipt.item.title"
            referrerPolicy="no-referrer"
            @error="imageBroken = true"
            class="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
          />
          <div
            v-else
            class="w-16 h-16 rounded-xl bg-slate-900 text-amber-300 flex items-center justify-center shrink-0"
          >
            <component :is="voucherIcon" class="w-7 h-7" />
          </div>

          <div class="min-w-0 flex-1 space-y-1">
            <div class="text-[11px] text-slate-500 flex items-center gap-1.5">
              <span class="font-semibold text-blue-700">{{ categoryLabel }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ deliveryLabel }}</span>
            </div>
            <h3 class="text-sm font-bold text-slate-900 truncate">
              {{ receipt.item.title }}
            </h3>
            <div class="text-[11px] text-slate-500 font-mono tabular-nums">
              凭证编号：{{ receipt.order.id }}
            </div>
          </div>
        </div>

        <!-- 积分结算明细 -->
        <div class="grid grid-cols-3 gap-2.5 text-center bg-white border border-slate-200/80 rounded-xl p-3">
          <div>
            <span class="text-[11px] text-slate-500 block">本次实付积分</span>
            <span class="mt-0.5 text-base font-bold text-amber-700 tabular-nums block">
              -{{ receipt.actualPoints.toLocaleString() }}
            </span>
          </div>
          <div class="border-x border-slate-100 px-2">
            <span class="text-[11px] text-slate-500 block">等级特权省分</span>
            <span
              class="mt-0.5 text-base font-bold tabular-nums block"
              :class="receipt.savedPoints > 0 ? 'text-blue-700' : 'text-slate-400'"
            >
              {{ receipt.savedPoints > 0 ? `已省 ${receipt.savedPoints}` : '标准原价' }}
            </span>
          </div>
          <div>
            <span class="text-[11px] text-slate-500 block">账户剩余可用</span>
            <span class="mt-0.5 text-base font-bold text-emerald-700 tabular-nums block">
              {{ receipt.remainingBalance.toLocaleString() }}
            </span>
          </div>
        </div>

        <!-- 差异化交付指引区 -->
        <!-- 场景 A: 驿站扫码自提 -->
        <div
          v-if="deliveryMode === 'PICKUP'"
          class="p-4 rounded-xl bg-amber-50/70 border border-amber-200/80 space-y-2.5 text-xs"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-slate-900">文化驿站自提凭证码</span>
            <button
              type="button"
              @click="handleCopyCode(pickupCode)"
              class="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 hover:text-amber-950 transition-colors cursor-pointer"
            >
              <CheckCheck v-if="copiedCode" class="w-3.5 h-3.5 text-emerald-700" />
              <Copy v-else class="w-3.5 h-3.5" />
              <span>{{ copiedCode ? '已复制' : '复制提货码' }}</span>
            </button>
          </div>

          <div class="flex items-center justify-between gap-3 bg-white rounded-lg border border-amber-200/70 px-3.5 py-2.5">
            <span class="font-mono text-lg font-bold tracking-widest text-slate-900 tabular-nums">
              {{ pickupCode }}
            </span>
            <span class="text-[11px] text-slate-600 flex items-center gap-1 text-right">
              <MapPin class="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>{{ receipt.order.pickupLocation }}</span>
            </span>
          </div>
        </div>

        <!-- 场景 B: 卡包即时电子券 -->
        <div
          v-else-if="deliveryMode === 'INSTANT_COUPON' && receipt.coupon"
          class="p-4 rounded-xl bg-blue-50/60 border border-blue-200/80 space-y-2 text-xs"
        >
          <div class="flex items-center justify-between">
            <span class="font-bold text-slate-900">电子特权券已存入「我的福利卡券」</span>
            <span class="text-[11px] font-semibold text-emerald-700">即时生效可用</span>
          </div>
          <div class="flex items-center justify-between text-[11px] text-slate-600 bg-white rounded-lg border border-blue-100 px-3 py-2">
            <span class="font-semibold text-blue-800">{{ receipt.coupon.discountText }}</span>
            <span class="tabular-nums">有效期至 {{ receipt.coupon.expiresAt }}</span>
          </div>
        </div>

        <!-- 场景 C: HR 线上审批确认 -->
        <div
          v-else
          class="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5 text-xs"
        >
          <div class="flex items-center justify-between">
            <span class="font-bold text-slate-900 flex items-center gap-1.5">
              <CalendarClock class="w-4 h-4 text-blue-700" />
              <span>HRBP 线上审批流转进度</span>
            </span>
            <span class="text-[11px] font-semibold text-amber-700">等待 HRBP 确认</span>
          </div>

          <div class="grid grid-cols-2 gap-2 text-[11px]">
            <div class="p-2 rounded-lg bg-white border border-emerald-200 text-emerald-800 font-semibold flex items-center gap-1.5">
              <Check class="w-3.5 h-3.5 shrink-0" />
              <span>1. 扣分与申请已提交</span>
            </div>
            <div class="p-2 rounded-lg bg-white border border-amber-200 text-amber-800 font-medium flex items-center gap-1.5">
              <Clock class="w-3.5 h-3.5 shrink-0" />
              <span>2. Leader / HRBP 审批中</span>
            </div>
          </div>

          <p v-if="receipt.order.remark" class="text-[11px] text-slate-600 leading-relaxed">
            你的备注说明：{{ receipt.order.remark }}
          </p>
        </div>

        <!-- 4. 底部行动按钮组 -->
        <div class="pt-1 flex items-center gap-3">
          <button
            type="button"
            @click="handleClose"
            class="px-4 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            继续逛逛福利
          </button>

          <button
            type="button"
            @click="handlePrimaryAction"
            class="flex-1 h-10 rounded-xl bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.98]"
          >
            <QrCode v-if="deliveryMode === 'PICKUP' || deliveryMode === 'INSTANT_COUPON'" class="w-4 h-4" />
            <span>
              {{
                deliveryMode === 'INSTANT_COUPON'
                  ? '立即出示核销电子券'
                  : deliveryMode === 'PICKUP'
                    ? '立即出示自提二维码'
                    : '查看订单与审批进度'
              }}
            </span>
            <ArrowRight class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  </NModal>
</template>

<style scoped>
@keyframes emblemPopIn {
  0% {
    opacity: 0;
    transform: scale(0.72);
  }
  65% {
    opacity: 1;
    transform: scale(1.06);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes confettiBurst {
  0% {
    opacity: 0;
    transform: translate3d(0, 0, 0) rotate(0deg) scale(0.4);
  }
  20% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translate3d(var(--tx), var(--ty), 0) rotate(var(--rot)) scale(1);
  }
}

.emblem-pop {
  animation: emblemPopIn 360ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

.confetti-piece {
  opacity: 0;
  animation: confettiBurst 900ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

@media (prefers-reduced-motion: reduce) {
  .emblem-pop {
    animation: none;
  }
  .confetti-piece {
    display: none;
  }
}
</style>
