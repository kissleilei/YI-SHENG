<script setup lang="ts">
import { NCard, NStatistic } from 'naive-ui';
import type { Component } from 'vue';

defineProps<{
  title: string;
  value: number | string;
  suffix?: string;
  subtext?: string;
  icon?: Component;
  iconBg?: string;
  iconColor?: string;
}>();
</script>

<template>
  <NCard size="small" :bordered="true" class="shadow-xs hover:border-blue-300 transition-all">
    <div class="flex items-center justify-between">
      <div>
        <span class="text-xs text-slate-600 block mb-1">{{ title }}</span>
        <div class="flex items-baseline gap-1">
          <span class="text-xl font-bold text-slate-900 tabular-nums">{{ value }}</span>
          <span v-if="suffix" class="text-xs text-slate-600 font-medium">{{ suffix }}</span>
        </div>
        <p v-if="subtext" class="text-[11px] text-slate-600 mt-1">{{ subtext }}</p>
      </div>

      <div 
        v-if="icon" 
        class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
        :class="[iconBg || 'bg-blue-50', iconColor || 'text-blue-600']"
      >
        <component :is="icon" class="w-5 h-5" />
      </div>
    </div>
  </NCard>
</template>
