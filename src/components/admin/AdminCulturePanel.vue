<script setup lang="ts">
/**
 * 企业文化内容管理面板 v2（2026-12-02 重做）
 * 可视化编辑：直接改文字、上传图片/视频，不再有 JSON 代码。
 * 文字存 localStorage，图片/视频 Blob 存 IndexedDB。
 */
import { ref, computed, onMounted, watch } from 'vue';
import { NButton, NInput, NModal, useMessage } from 'naive-ui';
import { RefreshCw } from 'lucide-vue-next';
import { useUserStore } from '@/stores/user';
import { useStoryReviewStore } from '@/stores/storyReview';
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
const userStore = useUserStore();
const storyReview = useStoryReviewStore();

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

// ===== 企业故事投稿审核（2026-12-18 新增）=====
const submissions = ref<any[]>([]);
const submissionCounts = ref({ PENDING: 0, APPROVED: 0, REJECTED: 0 });
// 待审核数：与侧栏角标共用 store 单一数据源，审核后同步归零（只统计 PENDING）
const pendingStoryCount = computed(() => storyReview.pendingCount);
const subLoading = ref(false);
const subFilter = ref('');
const activeSubmission = ref<any | null>(null);
const showReviewModal = ref(false);
const reviewRemark = ref('');
const reviewSaving = ref(false);

const SUBMISSION_STATUS_META: Record<string, { label: string; cls: string }> = {
  PENDING: { label: '待审核', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  APPROVED: { label: '已通过', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  REJECTED: { label: '已驳回', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
};
function subStatusMeta(status: string) {
  return SUBMISSION_STATUS_META[status] || { label: status, cls: 'bg-slate-50 text-slate-600 border-slate-200' };
}
function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || '');
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

async function loadSubmissions() {
  if (!userStore.accessToken) return;
  subLoading.value = true;
  try {
    const q = subFilter.value ? `?status=${subFilter.value}` : '';
    const res = await fetch(`/api/admin/culture/story-submissions${q}`, {
      headers: { Authorization: `Bearer ${userStore.accessToken}` }
    });
    if (res.status === 403) { message.error('当前账号无故事投稿审核权限'); return; }
    if (!res.ok) throw new Error('加载投稿失败');
    const data = await res.json();
    submissions.value = data.items || [];
    submissionCounts.value = data.counts || { PENDING: 0, APPROVED: 0, REJECTED: 0 };
    // 同步到共享 store，让侧栏角标与面板横幅一起刷新（审核后归零）
    storyReview.pendingCount = Number(data.counts?.PENDING ?? 0);
  } catch (e: any) {
    message.error(e?.message || '加载投稿失败');
  } finally {
    subLoading.value = false;
  }
}

function openReview(sub: any) {
  activeSubmission.value = sub;
  reviewRemark.value = '';
  showReviewModal.value = true;
}

async function reviewSubmission(status: 'APPROVED' | 'REJECTED') {
  if (!activeSubmission.value) return;
  if (status === 'REJECTED' && !reviewRemark.value.trim()) {
    message.warning('驳回需填写原因，便于作者修改后重新投稿');
    return;
  }
  reviewSaving.value = true;
  try {
    const res = await fetch(`/api/admin/culture/story-submissions/${activeSubmission.value.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userStore.accessToken || ''}`
      },
      body: JSON.stringify({ status, remark: reviewRemark.value.trim() })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || '审核失败');
    showReviewModal.value = false;
    message.success(status === 'APPROVED' ? '已通过并发布到前台企业故事，作者将获得 +120 经验 / +50 积分' : '已驳回该投稿');
    await loadSubmissions();
  } catch (e: any) {
    message.error(e?.message || '审核失败');
  } finally {
    reviewSaving.value = false;
  }
}

onMounted(() => {
  /* 媒体由 App 启动时加载，这里只用缓存 */
  void loadSubmissions();
});
watch(activeKey, (k) => { if (k === 'stories') void loadSubmissions(); });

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
async function saveCurrent() {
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
    // 视频栏目同步到服务端，使全员前台可见（其余栏目仍走 localStorage）
    if (activeKey.value === 'videos') {
      // 2026-12-22：改为 await + 失败提示（原先 fire-and-forget 失败被吞，用户以为存了其实没到服务端）
      const res = await fetch('/api/admin/culture/videos', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userStore.accessToken || ''}`
        },
        body: JSON.stringify({ items: items.value })
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || `视频列表同步失败（${res.status}）`);
      }
    }
    message.success('内容已保存');
  } catch (e: any) {
    message.error(e.message || '保存失败');
  } finally { saving.value = false; }
}

/**
 * 2026-12-22：从视频同源地址截取一帧生成封面（JPEG dataURL）+ 时长标签。
 * 以前上传视频后 cover 为空，前台卡片只有深色占位；这里用 canvas 抽帧自动补封面。
 */
function captureVideoFrame(url: string): Promise<{ cover: string; duration: string }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    let settled = false;
    const timer = window.setTimeout(() => { if (!settled) { settled = true; reject(new Error('封面截取超时')); } }, 15000);

    const draw = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        const vw = video.videoWidth || 640;
        const vh = video.videoHeight || 360;
        const w = 640;
        canvas.width = w;
        canvas.height = Math.max(1, Math.round((w * vh) / vw));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('画布不可用');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const cover = canvas.toDataURL('image/jpeg', 0.82);
        const d = Number.isFinite(video.duration) ? video.duration : 0;
        const mm = Math.floor(d / 60);
        const ss = Math.floor(d % 60);
        resolve({ cover, duration: `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` });
      } catch (e) { reject(e as Error); }
    };

    video.onloadeddata = () => {
      try { video.currentTime = Math.min(0.5, Math.max(0.01, (video.duration || 1) * 0.1)); } catch { draw(); }
      // 兜底：部分浏览器 seek 不触发 onseeked 时直接取当前帧
      window.setTimeout(() => { if (!settled) draw(); }, 1200);
    };
    video.onseeked = draw;
    video.onerror = () => {
      if (!settled) { settled = true; window.clearTimeout(timer); reject(new Error('视频加载失败，无法截取封面')); }
    };
  });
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
    if (activeKey.value === 'videos') {
      // 2026-12-22：视频封面跟随视频列表同步到服务端（dataURL，640 宽），换设备/同事也能看到；
      // 原来存 media:// -> IndexedDB 只在本机可见。
      const blob = await compressImage(file, 640, 0.82);
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ''));
        fr.onerror = () => reject(new Error('封面读取失败'));
        fr.readAsDataURL(blob);
      });
      message.destroyAll();
      updateField(index, 'cover', dataUrl);
      await saveCurrent();
      message.success('封面已更新并生效');
    } else {
      const blob = await compressImage(file);
      const key = `media:${activeKey.value}:${item.id}:cover`;
      await saveMedia(key, blob);
      message.destroyAll();
      // 数据层里 cover 标记为 media key，前台用 mediaUrl 解析
      updateField(index, 'cover', `media://${key}`);
      await saveCurrent();
      message.success('图片已上传并生效');
    }
  } catch (e: any) {
    message.destroyAll();
    message.error(e.message || '图片上传失败');
  }
  input.value = '';
}

/** 读取文件为 dataURL（视频上传走服务端，避免 blob objectURL 不支持 Range 导致黑屏） */
function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取视频文件失败'));
    reader.readAsDataURL(file);
  });
}

/** 上传视频（落盘服务端 + 同源 HTTP 播放；全员可见） */
async function uploadVideo(index: number, event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  const item = items.value[index];
  if (!item.id) item.id = `v_${Date.now()}`;
  try {
    message.loading('正在上传视频到服务器…');
    const dataUrl = await fileToDataUrl(file);
    const res = await fetch('/api/admin/culture/video', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userStore.accessToken || ''}`
      },
      body: JSON.stringify({ dataUrl })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `上传失败（${res.status}）`);
    updateField(index, 'videoUrl', data.url);
    // 2026-12-22 自动截取视频首帧作封面（原 cover 为空 → 前台只有深色占位）
    if (!item.cover) {
      try {
        const shot = await captureVideoFrame(data.url);
        if (shot.cover) updateField(index, 'cover', shot.cover);
        if (shot.duration && shot.duration !== '00:00') updateField(index, 'duration', shot.duration);
      } catch { /* 抽帧失败不阻断上传，封面可后续手动上传 */ }
    }
    message.destroyAll();
    await saveCurrent();
    message.success('视频已上传并生效，封面已自动生成');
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

    <!-- 待审核醒目横幅（2026-12-22：审核入口不再藏在分类里，任何 tab 都能看到并直达） -->
    <button
      v-if="pendingStoryCount > 0"
      type="button"
      @click="selectSection('stories')"
      class="w-full flex items-center gap-3 px-4 py-3 rounded-xl bg-amber-50 border border-amber-300 hover:bg-amber-100 transition-colors cursor-pointer text-left"
    >
      <span class="shrink-0 w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center text-base">📖</span>
      <span class="min-w-0 flex-1">
        <span class="block text-sm font-bold text-amber-900">有 {{ pendingStoryCount }} 条企业故事投稿待审核</span>
        <span class="block text-[11px] text-amber-700 mt-0.5">员工投稿需你审核通过后才会发布到前台，作者将获得 +120 经验 / +50 积分</span>
      </span>
      <span class="shrink-0 text-xs font-bold text-amber-700">去审核 →</span>
    </button>

    <!-- 分类 Tab -->
    <div class="flex flex-wrap gap-2">
      <button
        v-for="s in sections" :key="s.key" type="button" @click="selectSection(s.key)"
        class="relative px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer"
        :class="activeKey === s.key
          ? 'bg-blue-600 text-white border-blue-600'
          : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300 hover:text-blue-600'"
      >{{ s.icon }} {{ s.label }}
        <span
          v-if="s.key === 'stories' && pendingStoryCount > 0"
          class="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-4 text-center"
        >{{ pendingStoryCount }}</span>
      </button>
    </div>

    <!-- 故事投稿审核（仅企业故事分类显示） -->
    <div v-if="activeKey === 'stories'" class="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div class="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 class="text-sm font-bold text-slate-900">故事投稿审核</h3>
          <p class="text-[11px] text-slate-500 mt-0.5">员工在文化中心提交的稿件；通过后自动发布到前台「企业故事」，作者可得 +120 经验 / +50 积分</p>
        </div>
        <div class="flex items-center gap-1.5">
          <button
            v-for="f in [
              { k: '', l: `全部 ${submissionCounts.PENDING + submissionCounts.APPROVED + submissionCounts.REJECTED}` },
              { k: 'PENDING', l: `待审核 ${submissionCounts.PENDING}` },
              { k: 'APPROVED', l: `已通过 ${submissionCounts.APPROVED}` },
              { k: 'REJECTED', l: `已驳回 ${submissionCounts.REJECTED}` }
            ]"
            :key="f.k"
            type="button"
            @click="subFilter = f.k; loadSubmissions()"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer"
            :class="subFilter === f.k
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300 hover:text-blue-600'"
          >{{ f.l }}</button>
          <button
            type="button"
            @click="loadSubmissions()"
            class="ml-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] text-slate-600 hover:border-blue-300 hover:text-blue-600 cursor-pointer"
          >
            <RefreshCw class="w-3 h-3" :class="subLoading ? 'animate-spin' : ''" />
            刷新
          </button>
        </div>
      </div>
      <div v-if="subLoading && !submissions.length" class="py-8 text-center text-xs text-slate-400">正在加载投稿…</div>
      <div v-else-if="!submissions.length" class="py-8 text-center text-xs text-slate-400">暂无投稿记录</div>
      <div
        v-for="sub in submissions"
        :key="sub.id"
        @click="openReview(sub)"
        class="px-4 py-3 flex items-center gap-3 cursor-pointer transition-colors hover:bg-slate-50/80 border-t border-slate-100"
      >
        <span class="shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-bold" :class="subStatusMeta(sub.status).cls">
          {{ subStatusMeta(sub.status).label }}
        </span>
        <div class="min-w-0 flex-1">
          <div class="text-xs font-semibold text-slate-900 truncate">{{ sub.title }}</div>
          <div class="text-[11px] text-slate-500 truncate mt-0.5">
            {{ sub.authorName }}<span v-if="sub.department"> · {{ sub.department }}</span> · {{ formatTime(sub.createdAt) }}
          </div>
        </div>
        <span class="text-[11px] text-blue-600 font-semibold shrink-0">{{ sub.status === 'PENDING' ? '点击审核' : '查看' }}</span>
      </div>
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

    <!-- 投稿详情与审核弹窗 -->
    <NModal
      v-model:show="showReviewModal"
      preset="card"
      :title="activeSubmission ? `投稿审核 · ${activeSubmission.title}` : '投稿审核'"
      style="width: 680px; max-width: 94vw; max-height: 88vh; overflow-y: auto;"
    >
      <div v-if="activeSubmission" class="space-y-4 text-xs">
        <div class="flex items-center justify-between gap-3 text-[11px] text-slate-500 pb-2 border-b border-slate-100 flex-wrap">
          <span>作者：{{ activeSubmission.authorName }}<span v-if="activeSubmission.department">（{{ activeSubmission.department }}）</span></span>
          <span>提交时间：{{ formatTime(activeSubmission.createdAt) }}</span>
        </div>
        <div v-if="activeSubmission.coverUrl" class="h-40 rounded-xl overflow-hidden border border-slate-200">
          <img :src="resolveMedia(activeSubmission.coverUrl)" alt="投稿封面" class="w-full h-full object-cover" />
        </div>
        <div v-if="activeSubmission.summary" class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 leading-relaxed">
          摘要：{{ activeSubmission.summary }}
        </div>
        <div class="whitespace-pre-line leading-relaxed text-slate-700 max-h-64 overflow-y-auto pr-1">{{ activeSubmission.content }}</div>

        <div v-if="activeSubmission.status === 'PENDING'" class="space-y-2 pt-3 border-t border-slate-100">
          <label class="block text-[11px] font-semibold text-slate-600">审核意见（驳回必填，将展示给作者）</label>
          <NInput
            v-model:value="reviewRemark"
            type="textarea"
            size="small"
            :autosize="{ minRows: 2, maxRows: 4 }"
            maxlength="200"
            placeholder="通过可留空；驳回请写明原因，便于作者修改后重新投稿"
          />
          <div class="flex justify-end gap-2 pt-1">
            <NButton size="small" :loading="reviewSaving" @click="reviewSubmission('REJECTED')">驳回</NButton>
            <NButton size="small" type="primary" :loading="reviewSaving" @click="reviewSubmission('APPROVED')">通过并发布</NButton>
          </div>
        </div>
        <div v-else class="space-y-2 pt-3 border-t border-slate-100 text-[11px]">
          <div class="text-slate-600">
            审核结果：
            <b :class="activeSubmission.status === 'APPROVED' ? 'text-emerald-600' : 'text-rose-600'">
              {{ activeSubmission.status === 'APPROVED' ? '已通过并发布' : '已驳回' }}
            </b>
            <span v-if="activeSubmission.reviewerName"> · {{ activeSubmission.reviewerName }}</span>
            <span v-if="activeSubmission.reviewedAt" class="text-slate-400"> · {{ formatTime(activeSubmission.reviewedAt) }}</span>
          </div>
          <div v-if="activeSubmission.reviewRemark" class="text-slate-600">审核意见：{{ activeSubmission.reviewRemark }}</div>
          <div class="flex justify-end">
            <NButton size="small" @click="showReviewModal = false">关闭</NButton>
          </div>
        </div>
      </div>
    </NModal>
  </div>
</template>
