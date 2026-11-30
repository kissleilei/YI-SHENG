<script setup lang="ts">
import { NButton } from 'naive-ui';
import { Heart } from 'lucide-vue-next';

defineProps<{
  isLiked: boolean;
  count: number;
  size?: 'tiny' | 'small' | 'medium';
}>();

const emit = defineEmits<{
  (e: 'toggle'): void;
}>();
</script>

<template>
  <NButton
    text
    :size="size || 'small'"
    :type="isLiked ? 'error' : 'default'"
    @click="emit('toggle')"
  >
    <template #icon>
      <Heart class="w-3.5 h-3.5" :class="isLiked ? 'fill-rose-500 text-rose-500' : ''" />
    </template>
    <span class="tabular-nums ml-1">{{ count }}</span>
  </NButton>
</template>
