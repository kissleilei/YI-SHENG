<script setup lang="ts">
import { ref } from 'vue';
import { NModal, NButton, NTag, useMessage } from 'naive-ui';
import type { MallOrder } from '@/types';
import { QrCode, CheckCircle2, Clock, MapPin, Sparkles, ShieldCheck } from 'lucide-vue-next';

const props = defineProps<{
  show: boolean;
  order: MallOrder | null;
}>();

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'verified', orderId: string): void;
}>();

const message = useMessage();
const isVerifying = ref(false);

function handleSimulateScan() {
  if (!props.order) return;
  isVerifying.value = true;
  setTimeout(() => {
    isVerifying.value = false;
    emit('verified', props.order.id);
    message.success('行政前台扫码核销成功！实物已出柜交付，订单状态已变更为【已完成】');
  }, 600);
}
</script>

<template>
  <NModal
    :show="show"
    @update:show="emit('update:show', $event)"
    preset="card"
    title="出示提货核销凭证"
    style="width: 440px; max-width: 95vw;"
    :bordered="false"
  >
    <div v-if="order" class="space-y-4 text-center text-xs">
      
      <!-- 提货凭证卡片 -->
      <div class="p-5 rounded-2xl bg-slate-50 border-2 border-dashed border-amber-300 space-y-4">
        
        <div class="space-y-1">
          <div class="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-100/70 px-2 py-0.5 rounded">
            <Sparkles class="w-3 h-3 text-amber-600" />
            <span>自提核销二维码 · 动态防伪</span>
          </div>
          <h3 class="text-sm font-bold text-slate-900 pt-1">{{ order.itemTitle }}</h3>
          <div class="text-[11px] text-slate-600">订单号: {{ order.id }}</div>
        </div>

        <!-- 矢量 QR Code 模拟容器 (带扫描动态线与防伪标记) -->
        <div class="w-48 h-48 mx-auto bg-white p-3 rounded-xl border border-slate-200 shadow-md relative overflow-hidden flex flex-col items-center justify-center">
          
          <!-- SVG QR Code 真实矢量图 -->
          <svg class="w-full h-full text-slate-900" viewBox="0 0 100 100" fill="currentColor">
            <!-- 4 角落定位块 -->
            <rect x="5" y="5" width="25" height="25" rx="3" fill="#1e293b" />
            <rect x="9" y="9" width="17" height="17" fill="white" />
            <rect x="13" y="13" width="9" height="9" fill="#1e293b" />

            <rect x="70" y="5" width="25" height="25" rx="3" fill="#1e293b" />
            <rect x="74" y="9" width="17" height="17" fill="white" />
            <rect x="78" y="13" width="9" height="9" fill="#1e293b" />

            <rect x="5" y="70" width="25" height="25" rx="3" fill="#1e293b" />
            <rect x="9" y="74" width="17" height="17" fill="white" />
            <rect x="13" y="78" width="9" height="9" fill="#1e293b" />

            <!-- 数据伪随机分布点块 -->
            <rect x="35" y="10" width="6" height="6" />
            <rect x="45" y="10" width="6" height="6" />
            <rect x="55" y="15" width="6" height="6" />
            <rect x="35" y="25" width="6" height="6" />
            <rect x="50" y="30" width="6" height="6" />
            <rect x="10" y="45" width="6" height="6" />
            <rect x="25" y="45" width="6" height="6" />
            <rect x="40" y="45" width="8" height="8" />
            <rect x="55" y="45" width="6" height="6" />
            <rect x="70" y="40" width="6" height="6" />
            <rect x="85" y="45" width="6" height="6" />
            <rect x="35" y="60" width="6" height="6" />
            <rect x="50" y="65" width="8" height="8" />
            <rect x="65" y="60" width="6" height="6" />
            <rect x="80" y="65" width="6" height="6" />
            <rect x="35" y="80" width="6" height="6" />
            <rect x="45" y="85" width="6" height="6" />
            <rect x="60" y="80" width="6" height="6" />
            <rect x="75" y="80" width="6" height="6" />
            <rect x="85" y="85" width="6" height="6" />
          </svg>

          <!-- 中间翼声微标 -->
          <div class="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span class="w-8 h-8 rounded-md bg-blue-600 text-white font-bold flex items-center justify-center text-xs shadow-md border-2 border-white">
              翼
            </span>
          </div>

          <!-- 模拟上下扫动的红/蓝激光线 -->
          <div class="absolute left-0 right-0 h-0.5 bg-blue-500 shadow-sm shadow-blue-400 animate-bounce top-1/2 opacity-75" />
        </div>

        <!-- 6位易读提货码 -->
        <div class="space-y-1">
          <div class="text-[11px] text-slate-600">或向行政前台报出数字提货码</div>
          <div class="text-xl font-bold font-mono tracking-widest text-slate-900 bg-white py-1.5 px-4 rounded-lg border border-slate-200 inline-block shadow-2xs">
            YS-{{ order.id.slice(-4) }}
          </div>
        </div>

        <!-- 自提柜地点 -->
        <div class="text-[11px] text-slate-600 flex items-center justify-center gap-1.5 pt-1">
          <MapPin class="w-3.5 h-3.5 text-slate-600" />
          <span>{{ order.pickupLocation }}</span>
        </div>
      </div>

      <!-- 操作与模拟前台核销 -->
      <div class="pt-2 flex items-center justify-between">
        <span class="text-[10px] text-slate-600 flex items-center gap-1">
          <ShieldCheck class="w-3.5 h-3.5 text-emerald-600" />
          防伪动态刷新中
        </span>

        <div class="flex items-center gap-2">
          <NButton size="small" @click="emit('update:show', false)">关闭</NButton>
          <NButton
            size="small"
            type="primary"
            :loading="isVerifying"
            @click="handleSimulateScan"
          >
            模拟前台扫码核销
          </NButton>
        </div>
      </div>

    </div>
  </NModal>
</template>
