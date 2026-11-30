<script setup lang="ts">
import { ref, watch } from 'vue';
import { NModal, NButton, NAvatar, useMessage } from 'naive-ui';
import { Sparkles, HeartHandshake, Coins, Mail, Check } from 'lucide-vue-next';
import type { PraiseCard } from '@/types';

const props = defineProps<{
  show: boolean;
  card: PraiseCard | null;
}>();

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'opened'): void;
}>();

const message = useMessage();
const isOpened = ref(false);

watch(
  () => [props.show, props.card?.id],
  ([show]) => {
    if (show) {
      isOpened.value = false;
    }
  }
);

function handleOpenLetter() {
  isOpened.value = true;
  message.success('已拆开来自伙伴的真诚感谢信！心意积分已存入可用余额');
  emit('opened');
}

function handleClose() {
  isOpened.value = false;
  emit('update:show', false);
}
</script>

<template>
  <NModal
    :show="show"
    @update:show="handleClose"
    preset="card"
    title="待拆封的企业文化感谢信"
    style="width: 500px; max-width: 95vw;"
    :bordered="false"
  >
    <div v-if="card" class="space-y-4 text-center">
      
      <!-- 阶段 1: 待拆封的信封（带有火漆印章动画） -->
      <div v-if="!isOpened" class="py-6 px-4 rounded-2xl bg-gradient-to-b from-amber-700 via-amber-800 to-amber-950 text-white shadow-2xl relative overflow-hidden space-y-5">
        <div class="space-y-1">
          <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-amber-300 text-xs font-bold">
            <Mail class="w-3.5 h-3.5" />
            <span>一份来自同侪的专属心意</span>
          </div>
          <h3 class="text-xl font-bold text-white tracking-wide pt-2">
            「{{ card.sender.name }}」向你送达了一封信
          </h3>
          <p class="text-xs text-amber-200">
            信中附赠了心意积分与文化价值观认可，请亲自启封
          </p>
        </div>

        <!-- 火漆印章按钮 (交互核心) -->
        <div class="py-4">
          <button
            @click="handleOpenLetter"
            class="w-20 h-20 mx-auto rounded-full bg-gradient-to-br from-rose-600 to-rose-900 border-4 border-amber-300 text-amber-200 flex flex-col items-center justify-center font-bold text-xs shadow-2xl hover:scale-105 active:scale-95 transition-all cursor-pointer group"
          >
            <Sparkles class="w-5 h-5 text-amber-300 group-hover:rotate-12 transition-transform" />
            <span class="text-[11px] mt-0.5">点击启封</span>
          </button>
        </div>

        <p class="text-[11px] text-amber-300/80">点击火漆印章 · 开启暖心惊喜</p>
      </div>

      <!-- 阶段 2: 拆开后的典雅信笺 (展开动画) -->
      <div v-else class="p-6 rounded-2xl bg-gradient-to-b from-amber-50 via-white to-amber-100/50 border-2 border-amber-400 shadow-xl space-y-4 animate-in fade-in zoom-in duration-300">
        <div class="inline-flex items-center gap-1 text-xs font-bold text-amber-700 bg-amber-100 px-3 py-0.5 rounded-full">
          <Sparkles class="w-3.5 h-3.5 text-amber-600" />
          <span>认同价值观：#{{ card.valueTag }}</span>
        </div>

        <div class="flex items-center justify-center gap-3">
          <NAvatar round size="medium" :src="card.sender.avatar" class="border-2 border-white shadow-xs" />
          <div class="text-left">
            <div class="text-xs font-bold text-slate-900">{{ card.sender.name }}</div>
            <div class="text-[10px] text-slate-600">{{ card.sender.department }}</div>
          </div>
        </div>

        <div class="p-4 bg-white/90 rounded-xl border border-amber-200/60 shadow-xs text-xs text-slate-800 leading-relaxed italic text-left">
          “{{ card.message }}”
        </div>

        <div class="p-3 rounded-xl bg-amber-500/10 border border-amber-300/60 flex items-center justify-between text-xs text-amber-900">
          <span class="font-bold flex items-center gap-1.5">
            <Coins class="w-4 h-4 text-amber-600" />
            <span>附赠心意积分奖励</span>
          </span>
          <span class="text-base font-bold text-amber-600 tabular-nums">+{{ card.pointGift }} 分 (已入账)</span>
        </div>

        <NButton type="primary" size="small" block @click="handleClose">
          收下心意并关闭
        </NButton>
      </div>

    </div>
  </NModal>
</template>
