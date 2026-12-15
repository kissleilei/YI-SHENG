<script setup lang="ts">
import { ref, watch } from 'vue';
import { NButton } from 'naive-ui';
import { Heart } from 'lucide-vue-next';

const props = defineProps<{
  isLiked: boolean;
  count: number;
  size?: 'tiny' | 'small' | 'medium';
}>();

const emit = defineEmits<{
  (e: 'toggle'): void;
}>();

// 首次点赞时触发爱心冲击动画（从不赞 -> 赞）
const bursting = ref(false);
let burstTimer: ReturnType<typeof setTimeout> | null = null;
watch(() => props.isLiked, (now, before) => {
  if (now && !before) {
    bursting.value = false;
    // 强制下一帧再置 true，保证连续点赞也能重新触发动画
    requestAnimationFrame(() => {
      bursting.value = true;
      if (burstTimer) clearTimeout(burstTimer);
      burstTimer = setTimeout(() => { bursting.value = false; }, 620);
    });
  }
});
</script>

<template>
  <NButton
    text
    :size="size || 'small'"
    :type="isLiked ? 'error' : 'default'"
    @click="emit('toggle')"
  >
    <template #icon>
      <span class="like-icon-wrap" :class="{ 'is-bursting': bursting }">
        <Heart class="w-3.5 h-3.5" :class="isLiked ? 'fill-rose-500 text-rose-500' : ''" />
        <span v-if="bursting" class="like-ring" />
      </span>
    </template>
    <span class="tabular-nums ml-1">{{ count }}</span>
  </NButton>
</template>

<style scoped>
.like-icon-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.like-icon-wrap.is-bursting :deep(svg) {
  animation: heart-pop 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}
.like-ring {
  position: absolute;
  inset: -6px;
  border-radius: 50%;
  border: 2px solid #f43f5e;
  pointer-events: none;
  animation: heart-ring 0.6s ease-out both;
}
@keyframes heart-pop {
  0% { transform: scale(0.6); }
  45% { transform: scale(1.45) rotate(-10deg); }
  70% { transform: scale(0.92) rotate(4deg); }
  100% { transform: scale(1) rotate(0); }
}
@keyframes heart-ring {
  0% { transform: scale(0.4); opacity: 0.9; }
  100% { transform: scale(2.1); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .like-icon-wrap.is-bursting :deep(svg), .like-ring { animation: none; }
}
</style>
