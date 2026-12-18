<script setup lang="ts">
/**
 * 企业文化内容管理面板 v2（2026-12-02 重做）
 * 可视化编辑：直接改文字、上传图片/视频，不再有 JSON 代码。
 * 文字存 localStorage，图片/视频 Blob 存 IndexedDB。
 */
import { ref, computed, onMounted } from 'vue';
import { NButton, NInput, NModal, useMessage } from 'naive-ui';
import {
  loadCultureContent,
  saveCultureSection,
  resetCultureContent,
  CULTURE_SECTION_LABELS,
  type CultureContentKey,
  type CultureContent
} from '@/data/cultureContent';
import { saveMedia, deleteMedia, mediaUrl, hasMedia, compressImage } from '@/services/mediaStore';
import { cultureApi } from '@/services/api';

const message = useMessage();

const sections: Array<{ key: CultureContentKey; label: string; icon: string }> = [
  { key: 'stories', label: CULTURE_SECTION_LABELS.stories, icon: '📖' },
  { key: 'values', label: CULTURE_SECTION_LABELS.values, icon: '💎' },
  { key: 'milestones', label: CULTURE_SECTION_LABELS.milestones, icon: '📅' },
  { key: 'ceoArticles', label: CULTURE_SECTION_LABELS.ceoArticles, icon: '✍️' },
  { key: 'regulations', label: CULTURE_SECTION_LABELS.regulations, icon: '📋' },
  { key: 'videos', label: CULTURE_SECTION_LABELS.videos, icon: '🎬' }
];

/** 字段名中文标签 */
const fieldLabels: Record<string, string> = {
  title: '标题', tagline: '一句话标语', author: '作者', date: '日期', readTime: '阅读时长',
  year: '年份', category: '分类', updated: '更新日期', duration: '视频时长', views: '播放量',
  quote: '金句', desc: '描述', summary: '摘要', content: '正文', body: '正文',
  rules: '行为准则', cover: '封面图片', videoUrl: '视频文件'
};
const label = (field: string) => fieldLabels[field] || field;

const activeKey = ref<CultureContentKey>('values');
const content = ref<CultureContent>(loadCultureContent());
const items = computed(() => content.value[activeKey.value] as Array<Record<string, any>>);
const saving = ref(false);
// 极简模式：条目默认收起，列表一眼看全；点条目才展开编辑
const editingIndex = ref<number | null>(null);
const isEditModalOpen = computed({ get: () => editingIndex.value !== null, set: (v: boolean) => { if (!v) editingIndex.value = null; } });
function openEdit(i: number) { editingIndex.value = i; }
// 列表摘要：取标题 + 一段描述
function itemTitle(item: Record<string, any>, i: number): string {
  return String(item.title || item.year || item.quote || `未命名第 ${i + 1} 条`);
}
function itemSummary(item: Record<string, any>): string {
  return String(item.tagline || item.desc || item.summary || item.author || item.category || '');
}

onMounted(() => { /* 媒体由 App 启动时加载，这里只用缓存 */ });

function selectSection(key: CultureContentKey) { activeKey.value = key; editingIndex.value = null; }

/** 新增一条（按当前类型的默认结构）*/
function addItem() {
  const templates: Record<CultureContentKey, Record<string, any>> = {
    values: { title: '新价值观', tagline: '一句话说明', desc: '详细描述', rules: ['行为准则1'], color: 'border-blue-200 bg-blue-50/40 text-blue-900' },
    stories: { id: `sty_${Date.now()}`, title: '新故事', author: '作者', date: new Date().toISOString().slice(0, 10), readTime: '3分钟', reads: 0, likes: 0, cover: '', summary: '摘要', content: '正文' },
    milestones: { year: String(new Date().getFullYear()), title: '新里程碑', desc: '描述' },
    ceoArticles: { title: '新文章', date: new Date().toISOString().slice(0, 10), reads: 0, quote: '金句', body: '正文' },
    regulations: { id: `reg_${Date.now()}`, title: '新制度', category: '分类', updated: new Date().toISOString().slice(0, 10), summary: '摘要' },
    videos: { id: `v_${Date.now()}`, title: '新视频', duration: '00:00', views: '0', cover: '', videoUrl: '' }
  };
  content.value[activeKey.value] = [...items.value, templates[activeKey.value]] as never;
  saveCurrent();
}

function removeItem(index: number) {
  const item = items.value[index];
  if (item?.id) deleteMedia(`media:${activeKey.value}:${item.id}:cover`).catch(() => {});
  if (item?.id) deleteMedia(`media:${activeKey.value}:${item.id}:video`).catch(() => {});
  content.value[activeKey.value] = items.value.filter((_, i) => i !== index) as never;
  if (editingIndex.value === index) editingIndex.value = null;
  if (editingIndex.value !== null && editingIndex.value > index) editingIndex.value -= 1;
  saveCurrent();
}

function updateField(index: number, field: string, value: any) {
  const next = [...items.value];
  next[index] = { ...next[index], [field]: value };
  content.value[activeKey.value] = next as never;
}

function updateRule(index: number, ruleIndex: number, value: string) {
  const next = [...items.value];
  const rules = [...(next[index].rules || [])];
  rules[ruleIndex] = value;
  next[index] = { ...next[index], rules };
  content.value[activeKey.value] = next as never;
}

function addRule(index: number) {
  const next = [...items.value];
  next[index] = { ...next[index], rules: [...(next[index].rules || []), '新准则'] };
  content.value[activeKey.value] = next as never;
}

function removeRule(index: number, ruleIndex: number) {
  const next = [...items.value];
  next[index] = { ...next[index], rules: (next[index].rules || []).filter((_: any, i: number) => i !== ruleIndex) };
  content.value[activeKey.value] = next as never;
}

/** 保存文字内容 */
function saveCurrent() {
  saving.value = true;
  try {
    // 2026-12-18 经验体系V2.5：企业故事入库 → 按作者（需匹配组织目录）发放 +120 EXP / +50 积分
    // 后端按 storyId 幂等，重复保存不会重复发；作者名不匹配目录则跳过
    if (activeKey.value === 'stories') {
      for (const st of items.value as Array<Record<string, any>>) {
        if (st.author) {
          void cultureApi.awardStoryExp(String(st.author), String(st.id || st.title || ''), String(st.title || '')).catch(() => {});
        }
      }
    }
    saveCultureSection(activeKey.value, items.value as never);
    message.success('内容已保存');
  } catch (e: any) {
    message.error(e.message || '保存失败');
  } finally { saving.value = false; }
}

/** 上传图片（压缩后存 IndexedDB）*/
async function uploadCover(index: number, event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  const item = items.value[index];
  if (!item.id) item.id = `item_${Date.now()}`;
  try {
    message.loading('正在压缩并保存图片…');
    const blob = await compressImage(file);
    const key = `media:${activeKey.value}:${item.id}:cover`;
    await saveMedia(key, blob);
    message.destroyAll();
    // 数据层里 cover 标记为 media key，前台用 mediaUrl 解析
    updateField(index, 'cover', `media://${key}`);
    saveCurrent();
    message.success('图片已上传并生效');
  } catch (e: any) {
    message.destroyAll();
    message.error(e.message || '图片上传失败');
  }
  input.value = '';
}

/** 上传视频（存 IndexedDB）*/
async function uploadVideo(index: number, event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  const item = items.value[index];
  if (!item.id) item.id = `v_${Date.now()}`;
  try {
    message.loading('正在保存视频…');
    const key = `media:${activeKey.value}:${item.id}:video`;
    await saveMedia(key, file);
    message.destroyAll();
    updateField(index, 'videoUrl', `media://${key}`);
    saveCurrent();
    message.success('视频已上传并生效');
  } catch (e: any) {
    message.destroyAll();
    message.error(e.message || '视频上传失败');
  }
  input.value = '';
}

/** 解析媒体地址：media:// 从缓存取 objectURL */
function resolveMedia(val: string): string {
  if (!val) return '';
  if (val.startsWith('media://')) return mediaUrl(val.slice(8)) || '';
  return val;
}

function handleReset() {
  resetCultureContent();
  content.value = loadCultureContent();
  message.success('已恢复默认内容（图片/视频仍保留，如需清除请单独删除）');
}
</script>

<template>
  <div class="space-y-4">
    <!-- 头部 -->
    <div class="bg-white rounded-xl border border-slate-200 p-5">
      <div class="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 class="text-base font-bold text-slate-900">企业文化内容管理</h2>
          <p class="text-xs text-slate-500 mt-0.5">直接修改文字、上传图片和视频，保存后刷新前台即生效。</p>
        </div>
        <NButton size="small" quaternary @click="handleReset">恢复默认文字</NButton>
      </div>
      <div class="mt-3 p-3 rounded-lg bg-blue-50 border border-blue-200 text-[11px] text-blue-800">
        图片和视频保存在当前浏览器（IndexedDB），不会同步到其他电脑。公开预览站与内网版各自独立。
      </div>
    </div>

    <!-- 分类 Tab -->
    <div class="flex flex-wrap gap-2">
      <button
        v-for="s in sections" :key="s.key" type="button" @click="selectSection(s.key)"
        class="px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer"
        :class="activeKey === s.key
          ? 'bg-blue-600 text-white border-blue-600'
          : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300 hover:text-blue-600'"
      >{{ s.icon }} {{ s.label }}</button>
    </div>

    <!-- 条目列表：紧凑摘要一眼看全，点击弹窗编辑 -->
    <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div
        v-for="(item, index) in items" :key="item.id || index"
        :class="index > 0 ? 'border-t border-slate-100' : ''"
      >
        <div
          @click="openEdit(index)"
          class="px-4 py-3 flex items-center gap-3 cursor-pointer transition-colors hover:bg-slate-50/80"
        >
          <span class="w-6 text-center text-xs text-slate-400 tabular-nums shrink-0">{{ index + 1 }}</span>
          <div class="min-w-0 flex-1">
            <div class="text-xs font-semibold text-slate-900 truncate">{{ itemTitle(item, index) }}</div>
            <div v-if="itemSummary(item)" class="text-[11px] text-slate-500 truncate mt-0.5">{{ itemSummary(item) }}</div>
          </div>
          <img v-if="'cover' in item && resolveMedia(item.cover)" :src="resolveMedia(item.cover)" alt=""
            class="w-12 h-9 object-cover rounded border border-slate-300 shrink-0" />
          <span v-if="Array.isArray(item.rules)" class="text-[11px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded shrink-0">{{ item.rules.length }} 准则</span>
          <button type="button" @click.stop="removeItem(index)" class="text-[11px] text-slate-400 hover:text-rose-600 cursor-pointer shrink-0">删除</button>
          <span class="text-[11px] text-slate-400 shrink-0">编辑</span>
        </div>
      </div>
      <div v-if="!items.length" class="py-10 text-center text-xs text-slate-500">该分类暂无内容，点下方添加</div>
    </div>

    <!-- 添加 + 保存 -->
    <div class="flex items-center justify-between gap-3">
      <button type="button" @click="addItem"
        class="px-4 py-2 rounded-lg border border-dashed border-slate-400 text-xs font-semibold text-slate-700 hover:border-blue-500 hover:text-blue-700 hover:bg-blue-50 cursor-pointer transition-colors">
        + 添加一条{{ sections.find(s => s.key === activeKey)?.label }}
      </button>
      <NButton size="small" type="primary" :loading="saving" @click="saveCurrent">保存文字修改</NButton>
    </div>

    <!-- 编辑弹窗 -->
    <NModal
      v-model:show="isEditModalOpen"
      preset="card"
      :title="editingIndex !== null ? `编辑第 ${editingIndex + 1} 条 · ${itemTitle(items[editingIndex], editingIndex)}` : '编辑内容'"
      style="width: 680px; max-width: 94vw; max-height: 88vh; overflow-y: auto;"
    >
      <div v-if="editingIndex !== null" class="space-y-4 text-xs">
      <!-- 通用文本字段 -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div v-for="field in ['title','tagline','author','date','readTime','year','category','updated','duration','views','quote']"
          :key="field" v-show="field in items[editingIndex]" class="space-y-1">
          <label class="text-[10px] font-semibold text-slate-500">{{ label(field) }}</label>
          <NInput :value="String(items[editingIndex][field] ?? '')" size="tiny"
            @update:value="(v: string) => updateField(editingIndex, field, v)" />
        </div>
      </div>

      <!-- 长文本字段 -->
      <div v-for="field in ['desc','summary','content','body']" :key="field" v-show="field in items[editingIndex]" class="space-y-1">
        <label class="text-[10px] font-semibold text-slate-500">{{ label(field) }}</label>
        <NInput :value="String(items[editingIndex][field] ?? '')" type="textarea"
          :autosize="{ minRows: field === 'content' || field === 'body' ? 5 : 2, maxRows: 14 }" size="small"
          @update:value="(v: string) => updateField(editingIndex, field, v)" />
      </div>

      <!-- 行为准则数组 -->
      <div v-if="Array.isArray(items[editingIndex].rules)" class="space-y-1.5">
        <label class="text-[10px] font-semibold text-slate-500">行为准则</label>
        <div v-for="(rule, ri) in items[editingIndex].rules" :key="ri" class="flex gap-2 items-center">
          <NInput :value="rule" size="small" @update:value="(v: string) => updateRule(editingIndex, ri, v)" />
          <button type="button" @click="removeRule(editingIndex, ri)" class="text-xs text-rose-600 cursor-pointer">×</button>
        </div>
        <button type="button" @click="addRule(editingIndex)" class="text-[11px] text-blue-600 cursor-pointer">+ 添加准则</button>
      </div>

      <!-- 图片上传 -->
      <div v-if="'cover' in items[editingIndex]" class="space-y-1.5">
        <label class="text-[10px] font-semibold text-slate-500">封面图片</label>
        <div class="flex items-center gap-3">
          <img v-if="resolveMedia(items[editingIndex].cover)" :src="resolveMedia(items[editingIndex].cover)" alt="封面预览"
            class="w-20 h-14 object-cover rounded border border-slate-200" />
          <span v-else class="w-20 h-14 rounded bg-slate-100 flex items-center justify-center text-[10px] text-slate-400">无封面</span>
          <label class="cursor-pointer px-3 py-1.5 rounded-lg border border-slate-300 text-[11px] text-slate-700 hover:border-blue-400">
            上传图片
            <input type="file" accept="image/*" class="hidden" @change="uploadCover(editingIndex, $event)" />
          </label>
        </div>
      </div>

      <!-- 视频上传 -->
      <div v-if="'videoUrl' in items[editingIndex]" class="space-y-1.5">
        <label class="text-[10px] font-semibold text-slate-500">视频文件</label>
        <div class="flex items-center gap-3">
          <video v-if="resolveMedia(items[editingIndex].videoUrl)" :src="resolveMedia(items[editingIndex].videoUrl)" controls
            class="w-36 h-20 rounded border border-slate-200" />
          <span v-else class="text-[11px] text-slate-400">未上传视频</span>
          <label class="cursor-pointer px-3 py-1.5 rounded-lg border border-slate-300 text-[11px] text-slate-700 hover:border-blue-400">
            上传视频
            <input type="file" accept="video/*" class="hidden" @change="uploadVideo(editingIndex, $event)" />
          </label>
        </div>
      </div>

        <div class="pt-3 border-t border-slate-200 flex justify-end gap-2 sticky bottom-0 bg-white">
          <NButton size="small" @click="isEditModalOpen = false">关闭</NButton>
          <NButton size="small" type="primary" @click="saveCurrent(); isEditModalOpen = false">保存修改</NButton>
        </div>
      </div>
    </NModal>
  </div>
</template>
