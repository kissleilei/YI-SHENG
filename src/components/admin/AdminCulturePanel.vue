<script setup lang="ts">
/**
 * 企业文化内容管理面板（2026-12-02）
 * 管理前台「企业文化中心」的 6 类内容：价值观/企业故事/大事记/CEO专栏/制度/视频。
 * 数据存 localStorage，改完刷新前台即生效。
 */
import { ref, computed, watch } from 'vue';
import { NButton, NInput, useMessage } from 'naive-ui';
import {
  loadCultureContent,
  saveCultureSection,
  resetCultureContent,
  DEFAULT_CULTURE_CONTENT,
  type CultureContentKey
} from '@/data/cultureContent';

const message = useMessage();

const sections: Array<{ key: CultureContentKey; label: string; hint: string }> = [
  { key: 'values', label: '核心价值观', hint: '前台「价值观」Tab 的卡片。每条含 title/tagline/desc/rules[]/color。' },
  { key: 'stories', label: '企业故事', hint: '前台「企业故事」Tab。每条含 id/title/author/date/reads/summary/content。' },
  { key: 'milestones', label: '发展大事记', hint: '前台「公司历程」Tab。每条含 year/title/desc。' },
  { key: 'ceoArticles', label: 'CEO 专栏', hint: '前台 CEO 专栏文章。每条含 title/date/reads/quote/body。' },
  { key: 'regulations', label: '企业制度', hint: '前台「企业制度」Tab。每条含 id/title/category/updated/summary。' },
  { key: 'videos', label: '文化视频', hint: '前台「文化视频」Tab。每条含 id/title/duration/views。' }
];

const activeKey = ref<CultureContentKey>('values');
const draft = ref('');
const current = ref(loadCultureContent());

const currentMeta = computed(() => sections.find(s => s.key === activeKey.value)!);

watch(activeKey, (key) => {
  draft.value = JSON.stringify(current.value[key], null, 2);
}, { immediate: true });

function selectSection(key: CultureContentKey) {
  activeKey.value = key;
}

function handleSave() {
  try {
    const parsed = JSON.parse(draft.value);
    if (!Array.isArray(parsed)) throw new Error('内容必须是数组格式 [...]');
    saveCultureSection(activeKey.value, parsed as never);
    current.value = loadCultureContent();
    draft.value = JSON.stringify(current.value[activeKey.value], null, 2);
    message.success(`已保存「${currentMeta.value.label}」，刷新前台即生效`);
  } catch (e: any) {
    message.error(`JSON 格式错误：${e.message}`);
  }
}

function handleReset() {
  try {
    resetCultureContent();
    current.value = loadCultureContent();
    draft.value = JSON.stringify(current.value[activeKey.value], null, 2);
    message.success('已恢复全部默认内容');
  } catch (e: any) {
    message.error(e.message || '恢复失败');
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- 头部 -->
    <div class="bg-white rounded-xl border border-slate-200 p-5">
      <div class="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 class="text-base font-bold text-slate-900">企业文化内容管理</h2>
          <p class="text-xs text-slate-500 mt-0.5">
            管理前台「企业文化中心」的 6 类内容，修改后刷新前台立即生效。
          </p>
        </div>
        <NButton size="small" quaternary @click="handleReset">恢复默认内容</NButton>
      </div>
      <div class="mt-3 p-3 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
        注意：内容保存在当前浏览器中（localStorage），不会同步到其他电脑。公开预览站与内网版各自独立。
      </div>
    </div>

    <!-- 分类 Tab（横向按钮组） -->
    <div class="flex flex-wrap gap-2">
      <button
        v-for="s in sections"
        :key="s.key"
        type="button"
        @click="selectSection(s.key)"
        class="px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors"
        :class="activeKey === s.key
          ? 'bg-blue-600 text-white border-blue-600'
          : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300 hover:text-blue-600'"
      >
        {{ s.label }}
      </button>
    </div>

    <!-- 编辑区 -->
    <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
      <div class="flex items-center justify-between">
        <div>
          <h3 class="text-sm font-bold text-slate-900">{{ currentMeta.label }}</h3>
          <p class="text-[11px] text-slate-500 mt-0.5">{{ currentMeta.hint }}</p>
        </div>
        <span class="text-[10px] text-slate-400">
          当前 {{ (current[activeKey] as unknown[]).length }} 条
        </span>
      </div>

      <NInput
        v-model:value="draft"
        type="textarea"
        :autosize="{ minRows: 16, maxRows: 30 }"
        placeholder="请输入 JSON 数组"
        class="font-mono text-[11px]"
      />

      <div class="flex items-center justify-between gap-3">
        <span class="text-[10px] text-slate-400">
          改文字即可；新增条目请照着已有格式复制一份再改。保存前请确认 JSON 格式正确。
        </span>
        <NButton type="primary" size="small" @click="handleSave">保存并生效</NButton>
      </div>
    </div>
  </div>
</template>
