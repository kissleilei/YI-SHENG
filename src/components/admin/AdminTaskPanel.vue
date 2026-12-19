<script setup lang="ts">
/**
 * 成长任务管理面板 v3（2026-12-19 重构）
 * - 单一事实源：统一规则配置 taskRuleConfig，管理前台全部可见任务
 *   （4 每日 + 2 被动 + 4 进阶），不再只显示 5 条模板。
 * - 新增「规则文案」编辑 + 自动/自定义模式：后台改数值，auto 文案随之前台联动；
 *   也可切换 custom 直接写文案。
 */
import { ref, computed } from 'vue';
import { NButton, NInput, NInputNumber, NSelect, useMessage } from 'naive-ui';
import {
  loadTaskRules, saveTaskRules, resetTaskRules, renderRewardText,
  RULE_GROUP_LABEL, type TaskRule, type RuleGroup, type RewardTextMode
} from '@/data/taskRuleConfig';
import { saveTaskTemplates, loadTaskTemplates } from '@/data/taskTemplates';
import type { Task } from '@/types';

const message = useMessage();
const rules = ref<TaskRule[]>(loadTaskRules());
const saving = ref(false);
const expandedId = ref<string | null>(null);
function toggleExpand(id: string) { expandedId.value = expandedId.value === id ? null : id; }

const groupOptions = [
  { label: '每日任务', value: 'DAILY' },
  { label: '被动成长', value: 'PASSIVE' },
  { label: '进阶质量行为', value: 'ADVANCED' }
];
const modeOptions = [
  { label: '自动（随数值联动）', value: 'auto' },
  { label: '自定义文案', value: 'custom' }
];
const iconOptions = [
  { label: '📖 阅读', value: 'BookOpen' },
  { label: '🤝 互助', value: 'HeartHandshake' },
  { label: '✍️ 创作', value: 'PenLine' },
  { label: '💬 评论', value: 'MessageSquarePlus' },
  { label: '🏃 运动', value: 'Footprints' },
  { label: '📅 活动', value: 'CalendarCheck' },
  { label: '🏆 成就', value: 'Award' },
  { label: '⭐ 其他', value: 'Sparkles' },
  { label: '🎯 目标', value: 'Target' }
];

const groupStyle: Record<RuleGroup, { chip: string }> = {
  DAILY: { chip: 'bg-blue-50 text-blue-700' },
  PASSIVE: { chip: 'bg-cyan-50 text-cyan-700' },
  ADVANCED: { chip: 'bg-violet-50 text-violet-700' }
};

const groupedRules = computed(() => {
  const order: RuleGroup[] = ['DAILY', 'PASSIVE', 'ADVANCED'];
  return order.map(g => ({
    group: g,
    label: RULE_GROUP_LABEL[g],
    items: rules.value.filter(r => r.group === g)
  }));
});

const stats = computed(() => ({
  total: rules.value.length,
  points: rules.value.reduce((s, r) => s + (r.pointReward || 0), 0),
  exp: rules.value.reduce((s, r) => s + (r.expReward || 0), 0),
  custom: rules.value.filter(r => r.rewardTextMode === 'custom').length
}));

function indexOfRule(id: string): number {
  return rules.value.findIndex(r => r.id === id);
}
function updateFieldById(id: string, field: keyof TaskRule, value: any) {
  const index = indexOfRule(id);
  if (index < 0) return;
  const next = [...rules.value];
  (next[index] as any)[field] = value;
  rules.value = next;
}

/** 把当前数值渲染成规则文案（供预览/一键生成） */
function previewText(r: TaskRule): string { return renderRewardText(r); }

/** 一键把「自动渲染结果」写入自定义文案并切到 custom（便于固定当前文案） */
function freezeToCustom(id: string) {
  const index = indexOfRule(id);
  if (index < 0) return;
  const r = rules.value[index];
  const next = [...rules.value];
  next[index] = { ...r, rewardTextCustom: renderRewardText(r), rewardTextMode: 'custom' };
  rules.value = next;
}

function handleSave() {
  if (!rules.value.length) { message.warning('至少保留一条任务'); return; }
  saving.value = true;
  try {
    saveTaskRules(rules.value);
    // 同步更新 5 条基础模板的任务展示字段，保持 growthStore.tasks 与配置一致（保留个人进度）
    const templates: Task[] = loadTemplateForSync();
    saveTaskTemplates(templates);
    message.success(`已保存 ${rules.value.length} 条任务规则，前台文案与发放数值已同步`);
  } catch (e: any) { message.error(e.message || '保存失败'); }
  finally { saving.value = false; }
}

/** 读取现有模板，仅用配置覆盖其展示字段（id/trigger 一一对应） */
function loadTemplateForSync(): Task[] {
  const tpls = loadTaskTemplates();
  return tpls.map(t => {
    const r = rules.value.find(x => x.id === t.id || x.trigger === t.trigger);
    if (!r) return t;
    return {
      ...t,
      title: r.title, description: r.description, icon: r.icon,
      expReward: r.expReward, pointReward: r.pointReward, target: r.target
    } as Task;
  });
}

function handleReset() {
  resetTaskRules();
  rules.value = loadTaskRules();
  message.success('已恢复默认任务规则');
}
</script>

<template>
  <div class="space-y-4">
    <!-- 极简头部：统计一行带过 + 操作按钮 -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-4 text-[11px] text-slate-500">
        <span><b class="text-base text-slate-900">{{ stats.total }}</b> 条任务规则</span>
        <span class="text-slate-300">|</span>
        <span>积分池 <b class="text-amber-600">{{ stats.points }}</b> · EXP 池 <b class="text-emerald-600">{{ stats.exp }}</b></span>
        <span class="text-slate-300">|</span>
        <span>自定义文案 <b class="text-blue-600">{{ stats.custom }}</b></span>
      </div>
      <div class="flex items-center gap-2">
        <NButton size="tiny" quaternary @click="handleReset">恢复默认</NButton>
        <NButton size="tiny" type="primary" :loading="saving" @click="handleSave">保存并同步</NButton>
      </div>
    </div>

    <div class="text-[11px] text-slate-500 bg-blue-50/60 border border-blue-100 rounded-lg px-3 py-2">
      💡 前台任务（每日 / 被动 / 进阶）全部在此管理。改「经验 / 积分 / 上限」数值后，
      <b>自动</b>模式的规则文案会随数值实时变化；选<b>自定义</b>可直接改写文案。保存后前台立即生效。
    </div>

    <!-- 分组任务表 -->
    <div v-for="grp in groupedRules" :key="grp.group" class="space-y-2">
      <div class="flex items-center gap-2">
        <span class="text-xs font-bold text-slate-800">{{ grp.label }}</span>
        <span class="text-[10px] text-slate-400">{{ grp.items.length }} 条</span>
      </div>
      <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-50 text-slate-500 border-b border-slate-200">
            <tr>
              <th class="px-4 py-2.5 font-semibold w-10">#</th>
              <th class="px-4 py-2.5 font-semibold">任务</th>
              <th class="px-4 py-2.5 font-semibold">规则文案</th>
              <th class="px-4 py-2.5 font-semibold text-right">EXP / 积分</th>
              <th class="px-4 py-2.5 font-semibold text-right">目标/上限</th>
              <th class="px-4 py-2.5 font-semibold text-right w-16">模式</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <template v-for="(rule, idx) in grp.items" :key="rule.id">
              <tr
                @click="toggleExpand(rule.id)"
                class="hover:bg-slate-50/80 cursor-pointer transition-colors"
                :class="expandedId === rule.id ? 'bg-blue-50/40' : ''"
              >
                <td class="px-4 py-2.5 font-mono text-slate-400">{{ idx + 1 }}</td>
                <td class="px-4 py-2.5">
                  <div class="font-semibold text-slate-900">{{ rule.title }}</div>
                  <div class="text-[10px] text-slate-400 mt-0.5 line-clamp-1">{{ rule.description }}</div>
                </td>
                <td class="px-4 py-2.5 text-amber-700 font-semibold text-[11px] line-clamp-1">{{ previewText(rule) }}</td>
                <td class="px-4 py-2.5 text-right tabular-nums">
                  <span class="text-emerald-700">{{ rule.expReward }}</span>
                  <span class="text-slate-300"> / </span>
                  <span class="text-amber-700">{{ rule.pointReward }}</span>
                </td>
                <td class="px-4 py-2.5 text-right tabular-nums text-slate-600">{{ rule.cap || rule.target }}</td>
                <td class="px-4 py-2.5 text-right">
                  <span class="text-[10px] px-2 py-0.5 rounded-full font-semibold"
                        :class="rule.rewardTextMode === 'auto' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'">
                    {{ rule.rewardTextMode === 'auto' ? '自动' : '自定义' }}
                  </span>
                </td>
              </tr>
              <!-- 展开行：编辑这一条规则 -->
              <tr v-if="expandedId === rule.id" class="bg-slate-50/60">
                <td colspan="6" class="px-4 py-4">
                  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label class="text-[10px] text-slate-500 block mb-1">任务标题</label>
                      <NInput :value="rule.title" size="tiny" @update:value="(v: string) => updateFieldById(rule.id, 'title', v)" />
                    </div>
                    <div>
                      <label class="text-[10px] text-slate-500 block mb-1">分组 / 图标</label>
                      <div class="flex gap-1.5">
                        <NSelect :to="false" :value="rule.group" :options="groupOptions" size="tiny" class="flex-1"
                                 @update:value="(v: any) => updateFieldById(rule.id, 'group', v)" />
                        <NSelect :to="false" :value="rule.icon" :options="iconOptions" size="tiny" class="flex-1"
                                 @update:value="(v: string) => updateFieldById(rule.id, 'icon', v)" />
                      </div>
                    </div>
                    <div class="sm:col-span-2">
                      <label class="text-[10px] text-slate-500 block mb-1">任务说明（前台灰色文字）</label>
                      <NInput :value="rule.description" size="tiny" @update:value="(v: string) => updateFieldById(rule.id, 'description', v)" />
                    </div>
                    <div>
                      <label class="text-[10px] text-slate-500 block mb-1">经验奖励 (EXP)</label>
                      <NInputNumber :value="rule.expReward" :min="0" size="tiny" class="w-full"
                                    @update:value="(v: number | null) => updateFieldById(rule.id, 'expReward', v ?? 0)" />
                    </div>
                    <div>
                      <label class="text-[10px] text-slate-500 block mb-1">积分奖励（单次）</label>
                      <NInputNumber :value="rule.pointReward" :min="0" size="tiny" class="w-full"
                                    @update:value="(v: number | null) => updateFieldById(rule.id, 'pointReward', v ?? 0)" />
                    </div>
                    <div>
                      <label class="text-[10px] text-slate-500 block mb-1">目标次数</label>
                      <NInputNumber :value="rule.target" :min="1" size="tiny" class="w-full"
                                    @update:value="(v: number | null) => updateFieldById(rule.id, 'target', v ?? 1)" />
                    </div>
                    <div>
                      <label class="text-[10px] text-slate-500 block mb-1">展示上限（可空）</label>
                      <NInputNumber :value="rule.cap ?? null" :min="0" size="tiny" class="w-full" placeholder="跟随目标"
                                    @update:value="(v: number | null) => updateFieldById(rule.id, 'cap', v ?? undefined)" />
                    </div>
                    <div v-if="rule.group === 'PASSIVE'">
                      <label class="text-[10px] text-slate-500 block mb-1">折算步长（每 N 次 +1 档）</label>
                      <NInputNumber :value="rule.step ?? 1" :min="1" size="tiny" class="w-full"
                                    @update:value="(v: number | null) => updateFieldById(rule.id, 'step', v ?? 1)" />
                    </div>
                    <div class="sm:col-span-2 lg:col-span-4 border-t border-slate-200 pt-3 mt-1">
                      <div class="flex items-center justify-between gap-2 mb-1.5">
                        <label class="text-[10px] text-slate-500">规则文案（前台橙色文字）</label>
                        <NSelect :to="false" :value="rule.rewardTextMode" :options="modeOptions" size="tiny" class="w-44"
                                 @update:value="(v: RewardTextMode) => updateFieldById(rule.id, 'rewardTextMode', v)" />
                      </div>
                      <div v-if="rule.rewardTextMode === 'auto'" class="space-y-1.5">
                        <NInput :value="rule.rewardTextTpl" size="tiny" placeholder="模板，如：每次 +{per} 积分 · 当日满 {target} 次 +{exp} 经验"
                                @update:value="(v: string) => updateFieldById(rule.id, 'rewardTextTpl', v)" />
                        <div class="text-[10px] text-emerald-700">
                          实时预览：<b>{{ previewText(rule) }}</b>
                        </div>
                        <div class="text-[10px] text-slate-400">占位符：{'{exp}'} 经验 · {'{per}'} 积分 · {'{target}'} 目标 · {'{cap}'} 上限 · {'{step}'} 步长</div>
                      </div>
                      <div v-else class="space-y-1.5">
                        <NInput :value="rule.rewardTextCustom" size="tiny" placeholder="直接输入前台要展示的文案"
                                @update:value="(v: string) => updateFieldById(rule.id, 'rewardTextCustom', v)" />
                        <button type="button" @click="freezeToCustom(rule.id)"
                                class="text-[10px] text-blue-600 hover:underline cursor-pointer">用当前数值生成并固定</button>
                      </div>
                    </div>
                  </div>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
