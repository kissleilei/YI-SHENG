<script setup lang="ts">
import { ref } from 'vue';
import { NModal, NButton, NAvatar, NTag, useMessage } from 'naive-ui';
import type { PraiseCard } from '@/types';
import { 
  Share2, 
  Copy, 
  Download, 
  Sparkles, 
  CheckCircle2, 
  HeartHandshake, 
  Coins 
} from 'lucide-vue-next';

const props = defineProps<{
  show: boolean;
  card: PraiseCard | null;
}>();

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
}>();

const message = useMessage();
const logoUrl = `${import.meta.env.BASE_URL}logo-wing-160.webp`;
const isCopied = ref(false);

function handleCopyText() {
  if (!props.card) return;
  const text = `🎉【翼声·文化感谢卡】来自「${props.card.sender.name}」对「${props.card.recipient.name}」的致谢：\n“${props.card.message}”\n✨ 认同价值观：#${props.card.valueTag}，附赠心意积分：+${props.card.pointGift}分！践行使命，点亮组织微光！`;
  
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text);
  }
  isCopied.value = true;
  message.success('已复制致谢文案，可直接粘贴发送到部门企业微信/飞书群！');
  setTimeout(() => { isCopied.value = false; }, 3000);
}

function handleDownloadPoster() {
  message.success('已生成高清文化致谢海报图片并模拟下载至本地！');
}
</script>

<template>
  <NModal
    :show="show"
    @update:show="emit('update:show', $event)"
    preset="card"
    title="生成文化致谢分享海报"
    style="width: 480px; max-width: 95vw;"
    :bordered="false"
  >
    <div v-if="card" class="space-y-4">
      
      <!-- 海报渲染主体 (设计考究，烫金质感与信纸纹理) -->
      <div class="p-6 rounded-2xl bg-gradient-to-b from-amber-50 via-white to-orange-50/50 border-2 border-amber-300 shadow-xl relative overflow-hidden text-center space-y-4">
        
        <!-- 背景水印花纹 -->
        <div class="absolute -right-8 -bottom-8 w-36 h-36 rounded-full bg-amber-500/5 pointer-events-none" />

        <!-- 顶部品牌字标 -->
        <div class="flex items-center justify-between border-b border-amber-200/60 pb-3 text-[11px] text-amber-800 font-mono">
          <div class="flex items-center gap-1.5 font-bold">
            <img :src="logoUrl" alt="翼声" class="w-4 h-4 object-contain shrink-0" />
            <span>翼声 Yisheng · 同侪认可</span>
          </div>
          <span>PEER RECOGNITION</span>
        </div>

        <!-- 价值观印章徽标 -->
        <div class="pt-1">
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500 text-white text-xs font-bold shadow-xs">
            <Sparkles class="w-3.5 h-3.5" />
            #{{ card.valueTag }}
          </span>
        </div>

        <!-- 致谢双方头像对视 -->
        <div class="flex items-center justify-center gap-4 py-1">
          <div class="text-center">
            <NAvatar round size="medium" :src="card.sender.avatar" class="mx-auto border-2 border-white shadow-xs" />
            <div class="text-xs font-bold text-slate-900 mt-1">{{ card.sender.name }}</div>
            <div class="text-[10px] text-slate-600">{{ card.sender.department }}</div>
          </div>

          <div class="flex flex-col items-center text-amber-600">
            <HeartHandshake class="w-6 h-6 animate-pulse" />
            <span class="text-[10px] font-bold">致谢</span>
          </div>

          <div class="text-center">
            <NAvatar round size="medium" :src="card.recipient.avatar" class="mx-auto border-2 border-white shadow-xs" />
            <div class="text-xs font-bold text-slate-900 mt-1">{{ card.recipient.name }}</div>
            <div class="text-[10px] text-slate-600">{{ card.recipient.department }}</div>
          </div>
        </div>

        <!-- 暖心留言信件主体 -->
        <div class="p-4 bg-white/90 rounded-xl border border-amber-100 shadow-xs text-xs text-slate-800 leading-relaxed text-left relative" style="font-family: 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif; font-style: normal;">
          <span class="text-2xl text-amber-400 font-serif absolute top-1 left-2">“</span>
          <p class="pl-3 pr-2 py-1">{{ card.message }}</p>
          <span class="text-2xl text-amber-400 font-serif absolute bottom-0 right-2">”</span>
        </div>

        <!-- 底部心意积分与存证防伪 -->
        <div class="pt-3 border-t border-amber-200/60 flex items-center justify-between text-[11px] text-slate-600">
          <span class="flex items-center gap-1 font-bold text-amber-700">
            <Coins class="w-3.5 h-3.5 text-amber-500" />
            <span>心意赠礼: +{{ card.pointGift }} 积分</span>
          </span>
          <span class="text-[10px] text-slate-600 font-mono">存证号: {{ card.id }}</span>
        </div>
      </div>

      <!-- 操作按钮栏 -->
      <div class="flex items-center justify-between gap-3 pt-2">
        <NButton size="small" secondary @click="handleCopyText">
          <template #icon><Copy class="w-3.5 h-3.5" /></template>
          {{ isCopied ? '已复制文案' : '复制群分享文案' }}
        </NButton>

        <div class="flex items-center gap-2">
          <NButton size="small" @click="emit('update:show', false)">关闭</NButton>
          <NButton size="small" type="primary" @click="handleDownloadPoster">
            <template #icon><Download class="w-3.5 h-3.5" /></template>
            保存海报
          </NButton>
        </div>
      </div>

    </div>
  </NModal>
</template>
