<script setup lang="ts">
/**
 * 全局悬浮式意见反馈入口（2026-12-16 临时增量功能）
 * 固定右侧中下部；点击弹窗；提交真实写入服务端 feedbackStore.json。
 */
import { ref, computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import {
  NButton, NModal, NSelect, NInput, NTag, useMessage
} from 'naive-ui';
import { MessageSquarePlus, X, ImagePlus, Send, CheckCircle2 } from 'lucide-vue-next';
import { useUserStore } from '@/stores/user';

const message = useMessage();
const route = useRoute();
const userStore = useUserStore();

const show = ref(false);
const submitting = ref(false);
const done = ref(false);
const feedbackNo = ref('');
const fileInput = ref<HTMLInputElement | null>(null);

const TYPE_OPTIONS = [
  { label: '功能优化 · 现有功能体验及流程优化', value: '功能优化' },
  { label: '新功能建议 · 希望新增的功能模块', value: '新功能建议' },
  { label: '页面体验 · 布局、UI 及交互体验', value: '页面体验' },
  { label: '内容建设 · 文化内容与栏目建议', value: '内容建设' },
  { label: 'BUG问题 · 异常、错误或故障', value: 'BUG问题' },
  { label: '其他建议 · 无法归类的意见', value: '其他建议' }
];
const form = ref({ type: '', title: '', content: '' });
const images = ref<Array<{ name: string; dataUrl: string }>>([]);
const imageError = ref('');

const contentLen = computed(() => form.value.content.length);
const canSubmit = computed(() => Boolean(form.value.type && form.value.title.trim() && form.value.content.trim()) && !submitting.value);

function open() {
  done.value = false;
  feedbackNo.value = '';
  form.value = { type: '', title: '', content: '' };
  images.value = [];
  imageError.value = '';
  show.value = true;
}

function onPickFiles(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files || []);
  imageError.value = '';
  for (const f of files) {
    if (images.value.length >= 3) { imageError.value = '最多上传 3 张截图'; break; }
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(f.type)) {
      imageError.value = '仅支持 PNG / JPG / JPEG / WEBP'; continue;
    }
    if (f.size > 2 * 1024 * 1024) { imageError.value = '单张图片不能超过 2MB'; continue; }
    const reader = new FileReader();
    reader.onload = () => images.value.push({ name: f.name, dataUrl: String(reader.result) });
    reader.readAsDataURL(f);
  }
  input.value = '';
}

function removeImage(idx: number) { images.value.splice(idx, 1); }

async function submit() {
  if (!canSubmit.value) return;
  submitting.value = true;
  try {
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userStore.accessToken || ''}`
      },
      body: JSON.stringify({
        feedbackType: form.value.type,
        title: form.value.title.trim(),
        content: form.value.content.trim(),
        pageUrl: route.fullPath,
        attachmentUrls: images.value.map(i => i.dataUrl)
      })
    });
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 409 && data.feedbackNo) {
        feedbackNo.value = data.feedbackNo; done.value = true; return;
      }
      throw new Error(data?.error || '提交失败，请稍后重试');
    }
    feedbackNo.value = data.feedbackNo || '';
    done.value = true;
  } catch (e: any) {
    message.error(e?.message || '提交失败，请稍后重试');
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <!-- 悬浮入口：桌面右侧中下部；移动端上移避开底部导航 -->
  <button
    type="button"
    class="fixed right-5 bottom-28 md:bottom-[22%] z-40 group flex items-center gap-2 pl-3.5 pr-4 py-2.5 rounded-full bg-blue-700 text-white shadow-lg shadow-blue-900/25 hover:bg-blue-800 hover:shadow-xl transition-all cursor-pointer"
    aria-label="意见反馈"
    @click="open"
  >
    <MessageSquarePlus class="w-5 h-5 shrink-0" />
    <span class="text-xs font-bold tracking-wide">意见反馈</span>
    <!-- 悬停提示 -->
    <span class="pointer-events-none absolute right-0 bottom-full mb-2 whitespace-nowrap rounded-lg bg-slate-900/90 px-3 py-1.5 text-[11px] text-white opacity-0 group-hover:opacity-100 transition-opacity shadow-lg">
      有想法？欢迎提出建议
    </span>
  </button>

  <NModal
    v-model:show="show"
    preset="card"
    title="让平台变得更好"
    style="width: 560px; max-width: 94vw;"
    :bordered="false"
  >
    <!-- 成功态 -->
    <div v-if="done" class="py-8 text-center space-y-3">
      <CheckCircle2 class="w-14 h-14 text-emerald-500 mx-auto" />
      <p class="text-sm font-bold text-slate-900">感谢你的反馈！</p>
      <p class="text-xs text-slate-600 leading-relaxed px-4">
        你的建议已成功提交，我们会认真收集并持续优化平台体验。
      </p>
      <p v-if="feedbackNo" class="text-[11px] text-slate-400 font-mono">反馈编号：{{ feedbackNo }}</p>
      <NButton type="primary" size="small" class="mt-2" @click="show = false">完成</NButton>
    </div>

    <!-- 表单态 -->
    <div v-else class="space-y-4">
      <p class="text-xs text-slate-500 leading-relaxed -mt-1">
        你的每一个想法，都是平台持续进步的动力。欢迎提出建议或改善意见。
      </p>

      <div>
        <label class="block text-xs font-bold text-slate-800 mb-1.5">反馈类型 <span class="text-rose-500">*</span></label>
        <NSelect v-model:value="form.type" :options="TYPE_OPTIONS" placeholder="请选择反馈类型" size="small" />
      </div>
      <div>
        <label class="block text-xs font-bold text-slate-800 mb-1.5">反馈标题 <span class="text-rose-500">*</span></label>
        <NInput v-model:value="form.title" placeholder="请简要概括你的建议" size="small" maxlength="120" show-count />
      </div>
      <div>
        <label class="block text-xs font-bold text-slate-800 mb-1.5">具体意见 <span class="text-rose-500">*</span></label>
        <NInput
          v-model:value="form.content"
          type="textarea"
          placeholder="请详细描述你希望改善的地方，或者你认为平台可以增加的功能。"
          :autosize="{ minRows: 4, maxRows: 8 }"
          maxlength="4000"
        />
        <p class="text-right text-[10px] text-slate-400 mt-1">{{ contentLen }} / 4000</p>
      </div>
      <div>
        <label class="block text-xs font-bold text-slate-800 mb-1.5">相关截图（选填，最多 3 张）</label>
        <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp" multiple class="hidden" @change="onPickFiles" />
        <div class="flex flex-wrap gap-2">
          <div v-for="(img, idx) in images" :key="idx" class="relative w-20 h-20 rounded-lg overflow-hidden border border-slate-200">
            <img :src="img.dataUrl" :alt="img.name" class="w-full h-full object-cover" />
            <button type="button" class="absolute top-0 right-0 bg-slate-900/70 text-white rounded-bl cursor-pointer" aria-label="删除图片" @click="removeImage(idx)">
              <X class="w-3 h-3" />
            </button>
          </div>
          <button
            v-if="images.length < 3"
            type="button"
            class="w-20 h-20 rounded-lg border border-dashed border-slate-300 text-slate-400 flex flex-col items-center justify-center gap-1 hover:border-blue-400 hover:text-blue-600 cursor-pointer transition-colors"
            @click="fileInput?.click()"
          >
            <ImagePlus class="w-5 h-5" />
            <span class="text-[10px]">添加截图</span>
          </button>
        </div>
        <p v-if="imageError" class="text-[11px] text-rose-600 mt-1">{{ imageError }}</p>
      </div>
      <div class="flex items-center justify-between pt-2 border-t border-slate-100">
        <div class="text-[11px] text-slate-400">
          <span>反馈人：{{ userStore.user?.name || '当前账号' }}</span>
          <span class="mx-1.5">·</span>
          <span>页面：{{ route.fullPath }}</span>
        </div>
        <NButton type="primary" size="small" :loading="submitting" :disabled="!canSubmit" @click="submit">
          <template #icon><Send class="w-3.5 h-3.5" /></template>
          {{ submitting ? '提交中' : '提交反馈' }}
        </NButton>
      </div>
    </div>
  </NModal>
</template>
