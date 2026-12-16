<script setup lang="ts">
/**
 * 平台意见反馈管理（2026-12-16 临时增量功能）
 * 列表/筛选/详情/状态/备注/历史；仅 opsGuard 授权管理员可用（由服务端接口兜底）。
 */
import { ref, computed, onMounted, h } from 'vue';
import {
  NButton, NSelect, NInput, NModal, NTag, NSpin, useMessage
} from 'naive-ui';
import { Search, RefreshCw, Eye, Image as ImageIcon } from 'lucide-vue-next';
import { useUserStore } from '@/stores/user';

const message = useMessage();
const userStore = useUserStore();

interface FeedbackItem {
  id: string; feedbackNo: string; userName: string; department: string;
  feedbackType: string; title: string; content: string; pageUrl: string;
  attachmentUrls: string[]; status: string; adminRemark: string;
  handlerName: string; createdAt: string; processedAt: string;
}
interface FeedbackLog { id: string; operatorName: string; operationType: string; oldStatus: string; newStatus: string; operationRemark: string; createdAt: string }

const items = ref<FeedbackItem[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 20;
const loading = ref(false);
const filters = ref({ type: '', status: '', user: '', keyword: '', from: '', to: '' });
const statusLabels = ref<Record<string, string>>({});
const statuses = ref<string[]>([]);

const typeOptions = [
  { label: '全部类型', value: '' },
  ...['功能优化', '新功能建议', '页面体验', '内容建设', 'BUG问题', '其他建议'].map(v => ({ label: v, value: v }))
];
const statusOptions = computed(() => [
  { label: '全部状态', value: '' },
  ...statuses.value.map(v => ({ label: statusLabels.value[v] || v, value: v }))
]);

const detail = ref<FeedbackItem | null>(null);
const detailLogs = ref<FeedbackLog[]>([]);
const showDetail = ref(false);
const remark = ref('');
const nextStatus = ref('');
const lightbox = ref('');
const showLightbox = computed({ get: () => !!lightbox.value, set: (v: boolean) => { if (!v) lightbox.value = ''; } });

function authHeaders() { return { Authorization: `Bearer ${userStore.accessToken || ''}` }; }

async function load() {
  loading.value = true;
  try {
    const q = new URLSearchParams({ page: String(page.value), pageSize: String(pageSize) });
    Object.entries(filters.value).forEach(([k, v]) => { if (v) q.set(k, String(v)); });
    const res = await fetch(`/api/admin/feedback?${q}`, { headers: authHeaders() });
    if (res.status === 403) { message.error('当前账号无反馈管理权限'); return; }
    if (!res.ok) throw new Error('加载失败');
    const data = await res.json();
    items.value = data.items || [];
    total.value = data.total || 0;
    statusLabels.value = data.statusLabels || {};
    statuses.value = data.statuses || [];
  } catch (e: any) { message.error(e?.message || '加载失败'); }
  finally { loading.value = false; }
}

async function openDetail(item: FeedbackItem) {
  detail.value = item;
  remark.value = item.adminRemark || '';
  nextStatus.value = item.status;
  showDetail.value = true;
  try {
    const res = await fetch(`/api/admin/feedback/${item.id}`, { headers: authHeaders() });
    if (res.ok) {
      const data = await res.json();
      detail.value = data.item;
      detailLogs.value = data.logs || [];
    }
  } catch { /* 详情日志加载失败不阻断 */ }
}

async function save() {
  if (!detail.value) return;
  if ((nextStatus.value === 'REJECTED' || nextStatus.value === 'DONE') && !remark.value.trim()) {
    message.warning('「暂不采纳 / 已完成」需填写处理说明'); return;
  }
  try {
    const res = await fetch(`/api/admin/feedback/${detail.value.id}`, {
      method: 'PATCH',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus.value, remark: remark.value.trim() })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || '保存失败');
    message.success('处理信息已保存');
    detail.value = data.item;
    await load();
    await openDetail(data.item);
  } catch (e: any) { message.error(e?.message || '保存失败'); }
}

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)));
function fmt(iso: string) { return iso ? new Date(iso).toLocaleString('zh-CN', { hour12: false }) : '—'; }
function statusTone(s: string) {
  const map: Record<string, string> = { PENDING: 'warning', VIEWED: 'info', PROCESSING: 'primary', ACCEPTED: 'success', DONE: 'success', REJECTED: 'default' };
  return map[s] || 'default';
}
onMounted(load);
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between flex-wrap gap-3">
      <div>
        <h3 class="text-base font-bold text-slate-900">平台意见反馈</h3>
        <p class="text-xs text-slate-500 mt-0.5">集中查看员工提交的意见与建议，共 {{ total }} 条</p>
      </div>
      <NButton size="small" secondary @click="load">
        <template #icon><RefreshCw class="w-3.5 h-3.5" /></template>刷新
      </NButton>
    </div>

    <!-- 筛选 -->
    <div class="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end gap-3">
      <div class="min-w-[150px]">
        <label class="text-[11px] text-slate-500 block mb-1">反馈类型</label>
        <NSelect v-model:value="filters.type" :options="typeOptions" size="small" clearable />
      </div>
      <div class="min-w-[130px]">
        <label class="text-[11px] text-slate-500 block mb-1">处理状态</label>
        <NSelect v-model:value="filters.status" :options="statusOptions" size="small" clearable />
      </div>
      <div class="min-w-[130px]">
        <label class="text-[11px] text-slate-500 block mb-1">提交时间（起）</label>
        <NInput v-model:value="filters.from" placeholder="2026-12-01" size="small" />
      </div>
      <div class="min-w-[130px]">
        <label class="text-[11px] text-slate-500 block mb-1">提交时间（止）</label>
        <NInput v-model:value="filters.to" placeholder="2026-12-16" size="small" />
      </div>
      <div class="min-w-[130px]">
        <label class="text-[11px] text-slate-500 block mb-1">反馈人</label>
        <NInput v-model:value="filters.user" placeholder="姓名 / ID" size="small" />
      </div>
      <div class="min-w-[180px] flex-1">
        <label class="text-[11px] text-slate-500 block mb-1">标题 / 编号</label>
        <NInput v-model:value="filters.keyword" placeholder="搜索标题或反馈编号" size="small" />
      </div>
      <NButton type="primary" size="small" @click="page = 1; load()">
        <template #icon><Search class="w-3.5 h-3.5" /></template>查询
      </NButton>
    </div>

    <!-- 列表 -->
    <NSpin :show="loading">
      <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table class="w-full text-xs">
          <thead class="bg-slate-50 text-slate-500">
            <tr>
              <th class="text-left px-3 py-2.5 font-semibold">反馈编号</th>
              <th class="text-left px-3 py-2.5 font-semibold">标题</th>
              <th class="text-left px-3 py-2.5 font-semibold">类型</th>
              <th class="text-left px-3 py-2.5 font-semibold">反馈人</th>
              <th class="text-left px-3 py-2.5 font-semibold">提交时间</th>
              <th class="text-left px-3 py-2.5 font-semibold">相关页面</th>
              <th class="text-left px-3 py-2.5 font-semibold">状态</th>
              <th class="text-left px-3 py-2.5 font-semibold">操作</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="it in items" :key="it.id" class="hover:bg-slate-50/60">
              <td class="px-3 py-2.5 font-mono text-[11px] text-slate-500">{{ it.feedbackNo }}</td>
              <td class="px-3 py-2.5">
                <div class="font-bold text-slate-900 max-w-[240px] truncate">{{ it.title }}</div>
                <div class="text-[10px] text-slate-400 mt-0.5">{{ it.department }}</div>
              </td>
              <td class="px-3 py-2.5">{{ it.feedbackType }}</td>
              <td class="px-3 py-2.5">{{ it.userName }}</td>
              <td class="px-3 py-2.5 tabular-nums text-slate-500">{{ fmt(it.createdAt) }}</td>
              <td class="px-3 py-2.5 max-w-[140px] truncate text-slate-500" :title="it.pageUrl">{{ it.pageUrl || '—' }}</td>
              <td class="px-3 py-2.5"><NTag size="small" :type="statusTone(it.status)">{{ statusLabels[it.status] || it.status }}</NTag></td>
              <td class="px-3 py-2.5">
                <NButton size="tiny" quaternary type="primary" @click="openDetail(it)">
                  <template #icon><Eye class="w-3.5 h-3.5" /></template>详情
                </NButton>
              </td>
            </tr>
            <tr v-if="items.length === 0">
              <td colspan="8" class="px-3 py-10 text-center text-slate-400">暂无反馈数据</td>
            </tr>
          </tbody>
        </table>
      </div>
    </NSpin>

    <div class="flex items-center justify-end gap-2 text-xs text-slate-500">
      <span>第 {{ page }} / {{ totalPages }} 页</span>
      <NButton size="tiny" :disabled="page <= 1" @click="page--; load()">上一页</NButton>
      <NButton size="tiny" :disabled="page >= totalPages" @click="page++; load()">下一页</NButton>
    </div>

    <!-- 详情弹窗 -->
    <NModal v-model:show="showDetail" preset="card" title="反馈详情" style="width: 680px; max-width: 94vw;" :bordered="false">
      <div v-if="detail" class="space-y-4 text-xs">
        <div class="grid grid-cols-2 gap-3 bg-slate-50 rounded-lg p-3">
          <div><span class="text-slate-500">编号：</span><span class="font-mono font-bold">{{ detail.feedbackNo }}</span></div>
          <div><span class="text-slate-500">类型：</span>{{ detail.feedbackType }}</div>
          <div><span class="text-slate-500">反馈人：</span>{{ detail.userName }}（{{ detail.department || '—' }}）</div>
          <div><span class="text-slate-500">提交时间：</span>{{ fmt(detail.createdAt) }}</div>
          <div class="col-span-2"><span class="text-slate-500">相关页面：</span>{{ detail.pageUrl || '—' }}</div>
        </div>
        <div>
          <div class="font-bold text-slate-900 mb-1">{{ detail.title }}</div>
          <p class="text-slate-700 leading-relaxed whitespace-pre-line bg-white rounded-lg border border-slate-100 p-3">{{ detail.content }}</p>
        </div>
        <div v-if="detail.attachmentUrls?.length">
          <div class="font-bold text-slate-800 mb-1.5 flex items-center gap-1"><ImageIcon class="w-3.5 h-3.5" />反馈截图</div>
          <div class="flex flex-wrap gap-2">
            <img
              v-for="(url, idx) in detail.attachmentUrls"
              :key="idx"
              :src="url"
              :alt="`截图${idx + 1}`"
              class="w-24 h-24 object-cover rounded-lg border border-slate-200 cursor-zoom-in"
              @click="lightbox = url"
            />
          </div>
        </div>
        <div class="border-t border-slate-100 pt-3 grid grid-cols-2 gap-3">
          <div>
            <label class="block font-bold text-slate-800 mb-1.5">处理状态</label>
            <NSelect v-model:value="nextStatus" :options="statuses.map(s => ({ label: statusLabels[s] || s, value: s }))" size="small" />
          </div>
          <div>
            <label class="block font-bold text-slate-800 mb-1.5">处理人</label>
            <div class="text-slate-600 pt-1">{{ detail.handlerName || '—' }}</div>
          </div>
        </div>
        <div>
          <label class="block font-bold text-slate-800 mb-1.5">处理备注（暂不采纳 / 已完成必填）</label>
          <NInput v-model:value="remark" type="textarea" :autosize="{ minRows: 2, maxRows: 5 }" placeholder="填写处理说明，便于后续追溯" />
        </div>
        <div class="flex justify-end">
          <NButton type="primary" size="small" @click="save">保存处理</NButton>
        </div>
        <div v-if="detailLogs.length" class="border-t border-slate-100 pt-3">
          <div class="font-bold text-slate-800 mb-2">处理历史</div>
          <div class="space-y-1.5 max-h-40 overflow-y-auto">
            <div v-for="lg in detailLogs" :key="lg.id" class="text-[11px] text-slate-600 flex gap-2">
              <span class="tabular-nums text-slate-400 shrink-0">{{ fmt(lg.createdAt) }}</span>
              <span class="font-semibold">{{ lg.operatorName }}</span>
              <span>{{ statusLabels[lg.oldStatus] || lg.oldStatus || '提交' }} → {{ statusLabels[lg.newStatus] || lg.newStatus }}</span>
              <span v-if="lg.operationRemark" class="text-slate-500 truncate">· {{ lg.operationRemark }}</span>
            </div>
          </div>
        </div>
      </div>
    </NModal>

    <!-- 图片放大 -->
    <NModal v-model:show="showLightbox" preset="card" title="截图预览" style="width: 80vw; max-width: 900px;" :bordered="false">
      <img v-if="lightbox" :src="lightbox" alt="反馈截图" class="w-full max-h-[70vh] object-contain rounded-lg" />
    </NModal>
  </div>
</template>
