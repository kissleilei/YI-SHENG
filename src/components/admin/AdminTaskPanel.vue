<script setup lang="ts">
/**
 * 成长任务管理面板 v2（2026-12-03 重设计）
 * 卡片化布局 + 分类色条 + 触发条件联动配置。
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
const triggerOptions = [
  { label: '阅读文化内容', value: 'READ' },
  { label: '发送夸夸卡致谢', value: 'PRAISE' },
  { label: '发布社区动态', value: 'POST' },
  { label: '报名/签到活动', value: 'ACTIVITY' },
  { label: '累计收到感谢', value: 'RECEIVE_PRAISE' },
  { label: '不自动触发', value: 'NONE' }
];
const iconOptions = [
  { label: '📖 阅读', value: 'BookOpen' },
  { label: '🤝 互助', value: 'HeartHandshake' },
  { label: '✍️ 创作', value: 'PenLine' },
  { label: '🏃 运动', value: 'Footprints' },
  { label: '📅 活动', value: 'CalendarCheck' },
  { label: '🏆 成就', value: 'Award' },
  { label: '⭐ 其他', value: 'Sparkles' },
  { label: '🎯 目标', value: 'Target' }
];

const typeStyle: Record<string, { label: string; bar: string; chip: string; dot: string }> = {
  DAILY: { label: '每日', bar: 'border-l-blue-500', chip: 'bg-blue-50 text-blue-700', dot: 'bg-blue-500' },
  WEEKLY: { label: '每周', bar: 'border-l-violet-500', chip: 'bg-violet-50 text-violet-700', dot: 'bg-violet-500' },
  ACHIEVEMENT: { label: '成就', bar: 'border-l-amber-500', chip: 'bg-amber-50 text-amber-700', dot: 'bg-amber-500' }
};

const stats = computed(() => ({
  total: tasks.value.length,
  daily: tasks.value.filter(t => t.type === 'DAILY').length,
  weekly: tasks.value.filter(t => t.type === 'WEEKLY').length,
  achievement: tasks.value.filter(t => t.type === 'ACHIEVEMENT').length,
  points: tasks.value.reduce((s, t) => s + (t.pointReward || 0), 0),
  exp: tasks.value.reduce((s, t) => s + (t.expReward || 0), 0)
}));

function addTask() {
  tasks.value = [...tasks.value, {
    id: `tsk_${Date.now()}`,
    title: '新任务', description: '任务说明', type: 'DAILY',
    expReward: 20, pointReward: 10, progress: 0, target: 1,
    status: 'TODO', icon: 'Sparkles', trigger: 'NONE'
  }];
}
function removeTask(index: number) { tasks.value = tasks.value.filter((_, i) => i !== index); }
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
  } catch (e: any) { message.error(e.message || '保存失败'); }
  finally { saving.value = false; }
}
function handleReset() {
  resetTaskTemplates();
  tasks.value = loadTaskTemplates();
  message.success('已恢复默认任务');
}
</script>

<template>
  <div class="space-y-5">
    <!-- 概览统计卡 -->
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div class="bg-white rounded-xl border border-slate-200 p-4">
        <div class="text-[11px] font-medium text-slate-500">任务总数</div>
        <div class="text-2xl font-bold text-slate-900 mt-1">{{ stats.total }}</div>
        <div class="text-[10px] text-slate-400 mt-0.5">条任务配置</div>
      </div>
      <div class="bg-white rounded-xl border border-slate-200 p-4">
        <div class="text-[11px] font-medium text-slate-500">任务分类</div>
        <div class="flex items-baseline gap-1.5 mt-1">
          <span class="text-lg font-bold text-blue-600">{{ stats.daily }}</span>
          <span class="text-xs text-slate-400">日</span>
          <span class="text-lg font-bold text-violet-600">{{ stats.weekly }}</span>
          <span class="text-xs text-slate-400">周</span>
          <span class="text-lg font-bold text-amber-600">{{ stats.achievement }}</span>
          <span class="text-xs text-slate-400">成就</span>
        </div>
      </div>
      <div class="bg-white rounded-xl border border-slate-200 p-4">
        <div class="text-[11px] font-medium text-slate-500">积分奖励池</div>
        <div class="text-2xl font-bold text-amber-600 mt-1">{{ stats.points }}</div>
        <div class="text-[10px] text-slate-400 mt-0.5">分 · 全部任务合计</div>
      </div>
      <div class="bg-white rounded-xl border border-slate-200 p-4">
        <div class="text-[11px] font-medium text-slate-500">成长 EXP 池</div>
        <div class="text-2xl font-bold text-emerald-600 mt-1">{{ stats.exp }}</div>
        <div class="text-[10px] text-slate-400 mt-0.5">EXP · 全部任务合计</div>
      </div>
    </div>

    <!-- 头部说明 -->
    <div class="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl border border-blue-100 p-4 flex items-start justify-between gap-4 flex-wrap">
      <div>
        <h2 class="text-sm font-bold text-slate-900">成长任务管理</h2>
        <p class="text-xs text-slate-600 mt-1">
          设置触发条件后，员工完成对应行为（如发夸夸卡、发动态）时任务会<b>自动推进</b>；修改仅更新展示内容，员工个人进度保留。
        </p>
      </div>
      <NButton size="small" quaternary @click="handleReset">恢复默认</NButton>
    </div>

    <!-- 任务卡片列表 -->
    <div class="space-y-4">
      <div v-for="(task, index) in tasks" :key="task.id"
        class="bg-white rounded-xl border border-slate-200 shadow-xs"
        :class="typeStyle[task.type]?.bar || 'border-l-4 border-l-slate-300'">
        <!-- 卡片头 -->
        <div class="px-4 py-3 bg-slate-50/60 border-b border-slate-100 flex items-center justify-between">
          <div class="flex items-center gap-2">
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full"
              :class="typeStyle[task.type]?.chip || 'bg-slate-100 text-slate-600'">
              {{ typeStyle[task.type]?.label || '任务' }} {{ index + 1 }}
            </span>
            <span class="text-[10px] text-slate-400 font-mono">{{ task.id }}</span>
            <span class="inline-flex items-center gap-1 text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
              <span class="w-1.5 h-1.5 rounded-full" :class="typeStyle[task.type]?.dot || 'bg-slate-400'" />
              {{ triggerOptions.find(o => o.value === task.trigger)?.label || '手动' }}
            </span>
          </div>
          <button type="button" @click="removeTask(index)" class="text-xs text-rose-600 hover:text-rose-800 cursor-pointer">删除</button>
        </div>

        <!-- 卡片内容 -->
        <div class="p-4 space-y-4">
          <!-- 基本信息 -->
          <div class="space-y-3">
            <div class="text-[10px] font-bold text-slate-400 tracking-wider">基本信息</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div class="space-y-1">
                <label class="text-[11px] font-semibold text-slate-500">任务标题</label>
                <NInput :value="task.title" size="small" @update:value="(v: string) => updateField(index, 'title', v)" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] font-semibold text-slate-500">任务说明</label>
                <NInput :value="task.description" size="small" @update:value="(v: string) => updateField(index, 'description', v)" />
              </div>
            </div>
          </div>

          <!-- 奖励与进度 -->
          <div class="space-y-3 pt-3 border-t border-slate-100">
            <div class="text-[10px] font-bold text-slate-400 tracking-wider">奖励与进度</div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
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

          <!-- 触发与外观 -->
          <div class="space-y-3 pt-3 border-t border-slate-100">
            <div class="text-[10px] font-bold text-slate-400 tracking-wider">触发与外观</div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div class="space-y-1">
                <label class="text-[11px] font-semibold text-slate-500">触发条件（自动完成）</label>
                <NSelect :to="false" :value="task.trigger || 'NONE'" :options="triggerOptions" size="small"
                  @update:value="(v: any) => updateField(index, 'trigger', v)" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] font-semibold text-slate-500">任务类型</label>
                <NSelect :to="false" :value="task.type" :options="typeOptions" size="small"
                  @update:value="(v: any) => updateField(index, 'type', v)" />
              </div>
              <div class="space-y-1">
                <label class="text-[11px] font-semibold text-slate-500">图标</label>
                <NSelect :to="false" :value="task.icon" :options="iconOptions" size="small"
                  @update:value="(v: string) => updateField(index, 'icon', v)" />
              </div>
            </div>
            <div class="rounded-lg bg-amber-50 border border-amber-100 px-3 py-2 text-[11px] text-amber-800">
              💡 触发条件决定任务何时自动完成。选「不自动触发」则只能手动推进进度。
            </div>
          </div>
        </div>
      </div>

      <button type="button" @click="addTask"
        class="w-full py-4 rounded-xl border-2 border-dashed border-slate-300 text-sm text-slate-500 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/30 transition-colors cursor-pointer">
        + 添加一条任务
      </button>

      <div class="flex justify-end">
        <NButton type="primary" :loading="saving" @click="handleSave" class="shadow-lg">保存并同步前台</NButton>
      </div>
    </div>
  </div>
</template>
