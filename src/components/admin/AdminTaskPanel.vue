<script setup lang="ts">
/**
 * 成长任务管理面板（2026-12-03）
 * 直接编辑任务标题/描述/奖励/类型，保存后同步到所有用户（保留个人进度）。
 */
import { ref, computed } from 'vue';
import { NButton, NInput, NInputNumber, NSelect, useMessage } from 'naive-ui';
import type { Task } from '@/types';
import { loadTaskTemplates, saveTaskTemplates, resetTaskTemplates } from '@/data/taskTemplates';

const message = useMessage();
const tasks = ref<Task[]>(loadTaskTemplates());
const saving = ref(false);

const typeOptions = [
  { label: '每日任务', value: 'DAILY' },
  { label: '每周任务', value: 'WEEKLY' },
  { label: '成就任务', value: 'ACHIEVEMENT' }
];
const iconOptions = [
  { label: '📖 阅读', value: 'BookOpen' },
  { label: '🤝 互助', value: 'HeartHandshake' },
  { label: '✍️ 创作', value: 'PenLine' },
  { label: '🏃 运动', value: 'Footprints' },
  { label: '⭐ 其他', value: 'Sparkles' },
  { label: '🎯 目标', value: 'Target' }
];

const totalRewards = computed(() => tasks.value.reduce((s, t) => s + (t.pointReward || 0), 0));

function addTask() {
  tasks.value = [...tasks.value, {
    id: `tsk_${Date.now()}`,
    title: '新任务',
    description: '任务说明',
    type: 'DAILY',
    expReward: 20,
    pointReward: 10,
    progress: 0,
    target: 1,
    status: 'TODO',
    icon: 'Sparkles'
  }];
}

function removeTask(index: number) {
  tasks.value = tasks.value.filter((_, i) => i !== index);
}

function updateField(index: number, field: keyof Task, value: any) {
  const next = [...tasks.value];
  next[index] = { ...next[index], [field]: value };
  tasks.value = next;
}

function handleSave() {
  if (!tasks.value.length) { message.warning('至少保留一条任务'); return; }
  saving.value = true;
  try {
    saveTaskTemplates(tasks.value);
    message.success(`已保存 ${tasks.value.length} 条任务，前台已同步（个人进度保留）`);
  } catch (e: any) {
    message.error(e.message || '保存失败');
  } finally { saving.value = false; }
}

function handleReset() {
  resetTaskTemplates();
  tasks.value = loadTaskTemplates();
  message.success('已恢复默认任务');
}
</script>

<template>
  <div class="space-y-4">
    <div class="bg-white rounded-xl border border-slate-200 p-5">
      <div class="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 class="text-base font-bold text-slate-900">成长任务管理</h2>
          <p class="text-xs text-slate-500 mt-0.5">
            编辑任务标题、说明与奖励。保存后前台员工工作台和成长中心立即同步，员工的完成进度会保留。
          </p>
        </div>
        <NButton size="small" quaternary @click="handleReset">恢复默认</NButton>
      </div>
      <div class="mt-3 flex items-center gap-4 text-[11px] text-slate-500">
        <span>共 <b class="text-slate-800">{{ tasks.length }}</b> 条任务</span>
        <span>积分奖励合计 <b class="text-amber-700">{{ totalRewards }}</b> 分</span>
      </div>
    </div>

    <div class="space-y-3">
      <div v-for="(task, index) in tasks" :key="task.id"
        class="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold text-slate-400">任务 {{ index + 1 }} · {{ task.id }}</span>
          <button type="button" @click="removeTask(index)" class="text-xs text-rose-600 hover:text-rose-800">删除</button>
        </div>

        <div class="space-y-1">
          <label class="text-[11px] font-semibold text-slate-500">任务标题</label>
          <NInput :value="task.title" size="small" @update:value="(v: string) => updateField(index, 'title', v)" />
        </div>

        <div class="space-y-1">
          <label class="text-[11px] font-semibold text-slate-500">任务说明</label>
          <NInput :value="task.description" size="small" @update:value="(v: string) => updateField(index, 'description', v)" />
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div class="space-y-1">
            <label class="text-[11px] font-semibold text-slate-500">任务类型</label>
            <NSelect :value="task.type" :options="typeOptions" size="small"
              @update:value="(v: any) => updateField(index, 'type', v)" />
          </div>
          <div class="space-y-1">
            <label class="text-[11px] font-semibold text-slate-500">图标</label>
            <NSelect :value="task.icon" :options="iconOptions" size="small"
              @update:value="(v: string) => updateField(index, 'icon', v)" />
          </div>
          <div class="space-y-1">
            <label class="text-[11px] font-semibold text-slate-500">EXP 奖励</label>
            <NInputNumber :value="task.expReward" :min="0" size="small" class="w-full"
              @update:value="(v: number | null) => updateField(index, 'expReward', v ?? 0)" />
          </div>
          <div class="space-y-1">
            <label class="text-[11px] font-semibold text-slate-500">积分奖励</label>
            <NInputNumber :value="task.pointReward" :min="0" size="small" class="w-full"
              @update:value="(v: number | null) => updateField(index, 'pointReward', v ?? 0)" />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label class="text-[11px] font-semibold text-slate-500">当前进度</label>
            <NInputNumber :value="task.progress" :min="0" size="small" class="w-full"
              @update:value="(v: number | null) => updateField(index, 'progress', v ?? 0)" />
          </div>
          <div class="space-y-1">
            <label class="text-[11px] font-semibold text-slate-500">目标次数</label>
            <NInputNumber :value="task.target" :min="1" size="small" class="w-full"
              @update:value="(v: number | null) => updateField(index, 'target', v ?? 1)" />
          </div>
        </div>
      </div>

      <button type="button" @click="addTask"
        class="w-full py-3 rounded-xl border-2 border-dashed border-slate-300 text-sm text-slate-500 hover:border-blue-400 hover:text-blue-600">
        + 添加一条任务
      </button>

      <div class="flex justify-end">
        <NButton type="primary" :loading="saving" @click="handleSave">保存并同步前台</NButton>
      </div>
    </div>
  </div>
</template>
