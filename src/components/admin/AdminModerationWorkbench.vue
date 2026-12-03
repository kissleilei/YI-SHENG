<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { NButton, NInput, NInputNumber, NSelect, NSwitch, NModal, NEmpty, useMessage } from 'naive-ui';
import { useAdminOpsStore } from '@/stores/adminOps';
import type {
  ModerationQueueType,
  SensitiveWordRule,
  SensitiveWordSeverity,
  ViolationReasonCode
} from '@/types/adminOps';
import {
  CheckCircle2,
  Trash2,
  Ban,
  Keyboard,
  Plus,
  Upload,
  Clock,
  AlertTriangle,
  RotateCcw,
  ArrowRight,
  UserSearch,
  X
} from 'lucide-vue-next';

const route = useRoute();
const message = useMessage();
const adminOps = useAdminOpsStore();

const modeTab = ref<'WORKBENCH' | 'RULES'>('WORKBENCH');
const initialQueue = route.query.queue as ModerationQueueType | undefined;
const activeQueue = ref<ModerationQueueType>(
  initialQueue && ['PRE_REVIEW', 'AI_SUSPECTED', 'USER_REPORT'].includes(initialQueue)
    ? initialQueue
    : 'PRE_REVIEW'
);
const statusFilter = ref<'PENDING' | 'HANDLED'>('PENDING');
const selectedTaskId = ref<string | null>(null);

watch(
  () => route.query.queue,
  val => {
    if (typeof val === 'string' && ['PRE_REVIEW', 'AI_SUSPECTED', 'USER_REPORT'].includes(val)) {
      activeQueue.value = val as ModerationQueueType;
      selectedTaskId.value = null;
    }
  }
);

// 快捷原因映射（支持数字键 1-6 秒选）
const violationReasons: { code: ViolationReasonCode; shortcut: string; hint: string }[] = [
  { code: '广告引流', shortcut: '1', hint: '外部导流/私聊交易' },
  { code: '涉政敏感', shortcut: '2', hint: '违规涉政敏感内容' },
  { code: '人身攻击', shortcut: '3', hint: '辱骂贬损同事' },
  { code: '低质灌水', shortcut: '4', hint: '无意义刷屏占榜' },
  { code: '泄露内部机密', shortcut: '5', hint: '生产密钥/机密外泄' },
  { code: '恶意刷量羊毛', shortcut: '6', hint: '脚本互刷积分' }
];

// 内联快捷删帖条（D 键无弹窗打断）
const isInlineRejectOpen = ref(false);
const inlineReasonCode = ref<ViolationReasonCode>('广告引流');
const inlineCreditDeduct = ref(12);
const inlineNote = ref('');
const inlineSendNotice = ref(true);

// 高危封号二次确认弹窗（仅 B 键触发）
const isBanModalOpen = ref(false);
const banReasonCode = ref<ViolationReasonCode>('广告引流');
const banCreditDeduct = ref(30);
const banNote = ref('');
const banSendNotice = ref(true);

// 5 秒撤销缓冲状态（Undo Toast）
const undoBanner = ref<{
  taskId: string;
  title: string;
  actionLabel: string;
  secondsLeft: number;
} | null>(null);
let undoTimer: ReturnType<typeof setInterval> | null = null;

function clearUndoTimer() {
  if (undoTimer) {
    clearInterval(undoTimer);
    undoTimer = null;
  }
}

function triggerUndoWindow(taskId: string, title: string, actionLabel: string) {
  clearUndoTimer();
  undoBanner.value = { taskId, title, actionLabel, secondsLeft: 5 };
  undoTimer = setInterval(() => {
    if (!undoBanner.value) {
      clearUndoTimer();
      return;
    }
    if (undoBanner.value.secondsLeft <= 1) {
      undoBanner.value = null;
      clearUndoTimer();
    } else {
      undoBanner.value.secondsLeft -= 1;
    }
  }, 1000);
}

function handleUndoLastDecision() {
  if (!undoBanner.value) return;
  const { taskId, title } = undoBanner.value;
  adminOps.revertModerationTask(taskId);
  selectedTaskId.value = taskId;
  undoBanner.value = null;
  clearUndoTimer();
  message.info(`已撤回对「${title.slice(0, 16)}」的审核处置并重新载入`);
}

// 词库新增与批量导入
const newWordText = ref('');
const newWordCategory = ref<SensitiveWordRule['category']>('广告引流');
const newWordSeverity = ref<SensitiveWordSeverity>('BLOCK');
const isBulkModalOpen = ref(false);
const bulkWordsText = ref('');
const bulkCategory = ref<SensitiveWordRule['category']>('反作弊');
const bulkSeverity = ref<SensitiveWordSeverity>('MANUAL');

// 防刷策略草稿与未保存脏状态检测
const spamDraft = reactive({ ...adminOps.antiSpam });
const isSpamDirty = computed(
  () =>
    spamDraft.maxPostsPerHour !== adminOps.antiSpam.maxPostsPerHour ||
    spamDraft.newUserCooldownMins !== adminOps.antiSpam.newUserCooldownMins ||
    spamDraft.duplicateSimilarityPct !== adminOps.antiSpam.duplicateSimilarityPct ||
    spamDraft.autoHideReportThreshold !== adminOps.antiSpam.autoHideReportThreshold ||
    spamDraft.enablePreReviewForNewcomers !== adminOps.antiSpam.enablePreReviewForNewcomers ||
    spamDraft.enableImageOcrAudit !== adminOps.antiSpam.enableImageOcrAudit
);

function resetAntiSpamDraft() {
  Object.assign(spamDraft, adminOps.antiSpam);
}

const queueTabs: { key: ModerationQueueType; label: string; desc: string }[] = [
  { key: 'PRE_REVIEW', label: '先审后发', desc: '新入职与观察期账号发布前人工准入' },
  { key: 'AI_SUSPECTED', label: '先发后审 (AI初筛)', desc: 'AI 语义模型与敏感词库命中疑似违规内容' },
  { key: 'USER_REPORT', label: '用户举报池', desc: '员工实时举报触发高优先 SLA 处理池' }
];

const queueCounts = computed(() => {
  const counts: Record<ModerationQueueType, number> = {
    PRE_REVIEW: 0,
    AI_SUSPECTED: 0,
    USER_REPORT: 0
  };
  for (const item of adminOps.moderationQueue) {
    if (item.status === 'PENDING') counts[item.queueType] += 1;
  }
  return counts;
});

// 下一个仍有待审积压的队列（用于清零引导）
const nextPendingQueue = computed(() => {
  const other = queueTabs.find(q => q.key !== activeQueue.value && queueCounts.value[q.key] > 0);
  return other ? { ...other, count: queueCounts.value[other.key] } : null;
});

const visibleTasks = computed(() => {
  return adminOps.moderationQueue.filter(item => {
    if (item.queueType !== activeQueue.value) return false;
    return statusFilter.value === 'PENDING' ? item.status === 'PENDING' : item.status !== 'PENDING';
  });
});

const currentTask = computed(() => {
  const found = visibleTasks.value.find(t => t.id === selectedTaskId.value);
  return found || visibleTasks.value[0] || null;
});

// 图片灯箱预览
const lightboxImage = ref<string | null>(null);

// 纯数据驱动敏感词安全分段高亮（不使用 v-html）
const highlightedContentSegments = computed(() => {
  const task = currentTask.value;
  if (!task) return [];
  const text = task.content;
  const keywords = Array.from(
    new Set([
      ...task.matchedKeywords,
      ...adminOps.sensitiveWords.filter(s => s.enabled).map(s => s.word)
    ])
  ).filter(Boolean);

  if (keywords.length === 0) {
    return [{ text, hit: false }];
  }

  const escaped = keywords.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  return parts
    .filter(p => p.length > 0)
    .map(p => ({
      text: p,
      hit: keywords.some(k => k.toLowerCase() === p.toLowerCase())
    }));
});

function inferDefaultReason(matchedKeywords: string[]): ViolationReasonCode {
  if (matchedKeywords.includes('代开发票') || matchedKeywords.includes('加微私聊转账')) return '广告引流';
  if (matchedKeywords.includes('未脱敏生产密钥')) return '泄露内部机密';
  if (matchedKeywords.includes('废物混子')) return '人身攻击';
  if (matchedKeywords.includes('互刷积分脚本')) return '恶意刷量羊毛';
  return '低质灌水';
}

function selectNextTask() {
  if (!visibleTasks.value.length || !currentTask.value) return;
  const idx = visibleTasks.value.findIndex(t => t.id === currentTask.value?.id);
  const next = visibleTasks.value[(idx + 1) % visibleTasks.value.length];
  selectedTaskId.value = next.id;
  isInlineRejectOpen.value = false;
}

function selectPrevTask() {
  if (!visibleTasks.value.length || !currentTask.value) return;
  const idx = visibleTasks.value.findIndex(t => t.id === currentTask.value?.id);
  const prev = visibleTasks.value[(idx - 1 + visibleTasks.value.length) % visibleTasks.value.length];
  selectedTaskId.value = prev.id;
  isInlineRejectOpen.value = false;
}

async function handleQuickApprove() {
  const task = currentTask.value;
  if (!task || task.status !== 'PENDING') return;
  isInlineRejectOpen.value = false;
  await adminOps.resolveModerationTask({
    taskId: task.id,
    decision: 'APPROVED',
    notifyUser: true
  });
  triggerUndoWindow(task.id, task.title, '通过放行');
  selectedTaskId.value = null;
}

function openInlineReject() {
  const task = currentTask.value;
  if (!task || task.status !== 'PENDING') return;
  inlineReasonCode.value = inferDefaultReason(task.matchedKeywords);
  inlineCreditDeduct.value = 12;
  inlineNote.value = '';
  inlineSendNotice.value = true;
  isInlineRejectOpen.value = true;
}

async function handleConfirmInlineReject() {
  const task = currentTask.value;
  if (!task) return;
  const finalReason = inlineNote.value.trim()
    ? `${inlineReasonCode.value}：${inlineNote.value.trim()}`
    : inlineReasonCode.value;

  await adminOps.resolveModerationTask({
    taskId: task.id,
    decision: 'DELETED',
    reason: finalReason,
    creditDeduction: inlineCreditDeduct.value,
    notifyUser: inlineSendNotice.value
  });
  isInlineRejectOpen.value = false;
  triggerUndoWindow(task.id, task.title, `删帖 (-${inlineCreditDeduct.value}分)`);
  selectedTaskId.value = null;
}

function openBanModal() {
  const task = currentTask.value;
  if (!task || task.status !== 'PENDING') return;
  isInlineRejectOpen.value = false;
  banReasonCode.value = inferDefaultReason(task.matchedKeywords);
  banCreditDeduct.value = 30;
  banNote.value = '';
  banSendNotice.value = true;
  isBanModalOpen.value = true;
}

async function handleConfirmBan() {
  const task = currentTask.value;
  if (!task) return;
  const finalReason = banNote.value.trim()
    ? `${banReasonCode.value}：${banNote.value.trim()}`
    : banReasonCode.value;

  await adminOps.resolveModerationTask({
    taskId: task.id,
    decision: 'BANNED',
    reason: finalReason,
    creditDeduction: banCreditDeduct.value,
    notifyUser: banSendNotice.value
  });
  isBanModalOpen.value = false;
  selectedTaskId.value = null;
  message.success(`已删帖并封禁「${task.authorName}」，扣除信用分 ${banCreditDeduct.value}`);
}

// 键盘快捷键：A通过 / D展开内联删帖 / 1-6秒选理由 / Enter确认删帖 / B封禁 / J·K切条 / Z撤销
function handleKeydown(e: KeyboardEvent) {
  if (modeTab.value !== 'WORKBENCH' || isBanModalOpen.value || isBulkModalOpen.value) return;
  const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  const key = e.key.toLowerCase();

  // 内联删帖开启时，支持 1-6 秒选理由 + Enter 直接提交 + Esc 取消
  if (isInlineRejectOpen.value) {
    const matched = violationReasons.find(r => r.shortcut === key);
    if (matched) {
      e.preventDefault();
      inlineReasonCode.value = matched.code;
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      handleConfirmInlineReject();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      isInlineRejectOpen.value = false;
      return;
    }
  }

  if (key === 'z' && undoBanner.value) {
    e.preventDefault();
    handleUndoLastDecision();
    return;
  }
  if (key === 'a') {
    e.preventDefault();
    handleQuickApprove();
  } else if (key === 'd') {
    e.preventDefault();
    openInlineReject();
  } else if (key === 'b') {
    e.preventDefault();
    openBanModal();
  } else if (key === 'j') {
    e.preventDefault();
    selectNextTask();
  } else if (key === 'k') {
    e.preventDefault();
    selectPrevTask();
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});
onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
  clearUndoTimer();
});

function handleAddSingleWord() {
  if (!newWordText.value.trim()) {
    message.warning('请输入敏感词内容');
    return;
  }
  adminOps.addSensitiveWord(newWordText.value, newWordCategory.value, newWordSeverity.value);
  newWordText.value = '';
  message.success('敏感词规则已加入词库');
}

function handleBulkImport() {
  const count = adminOps.bulkImportSensitiveWords(bulkWordsText.value, bulkCategory.value, bulkSeverity.value);
  isBulkModalOpen.value = false;
  bulkWordsText.value = '';
  message.success(`成功批量导入 ${count} 条新词库规则`);
}

function handleSaveAntiSpam() {
  adminOps.saveAntiSpamStrategy({ ...spamDraft });
  message.success('防刷风控策略阈值已实时生效');
}
</script>

<template>
  <div class="space-y-5">
    <!-- 顶部栏 -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h1 class="text-lg font-bold text-slate-900 tracking-tight">安全风控与内容审核工作台</h1>
        <p class="text-xs text-slate-500 mt-0.5">
          先审后发 / AI 初筛 / 举报池三队列隔离 · 支持内联速审、数字键连招与 5 秒操作撤回
        </p>
      </div>

      <div class="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200/80 text-xs self-start sm:self-auto">
        <button
          type="button"
          @click="modeTab = 'WORKBENCH'"
          class="px-3.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap"
          :class="modeTab === 'WORKBENCH' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
        >
          审核处置工作台 ({{ adminOps.pendingModerationCount }})
        </button>
        <button
          type="button"
          @click="modeTab = 'RULES'"
          class="px-3.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
          :class="modeTab === 'RULES' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
        >
          <span>敏感词库与防刷引擎 ({{ adminOps.sensitiveWords.length }})</span>
          <span v-if="isSpamDirty" class="w-1.5 h-1.5 rounded-full bg-amber-500" title="有未保存的策略更改" />
        </button>
      </div>
    </div>

    <!-- 模式 A: 审核工作台 -->
    <template v-if="modeTab === 'WORKBENCH'">
      <!-- 队列切换与快捷键提示栏 -->
      <div class="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <button
            v-for="qt in queueTabs"
            :key="qt.key"
            type="button"
            @click="activeQueue = qt.key; selectedTaskId = null; isInlineRejectOpen = false"
            class="px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-2"
            :class="activeQueue === qt.key
              ? 'bg-slate-900 border-slate-900 text-white'
              : (queueCounts[qt.key] > 0
                ? 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50')"
          >
            <span>{{ qt.label }}</span>
            <span
              v-if="queueCounts[qt.key] > 0 || activeQueue === qt.key"
              class="px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums"
              :class="queueCounts[qt.key] > 0
                ? 'bg-rose-500 text-white'
                : (activeQueue === qt.key ? 'bg-slate-700 text-slate-200' : 'bg-slate-100 text-slate-700')"
            >
              {{ queueCounts[qt.key] }}
            </span>
          </button>

          <div class="inline-flex p-0.5 rounded-lg bg-slate-100 text-[11px] ml-1">
            <button
              type="button"
              @click="statusFilter = 'PENDING'; selectedTaskId = null; isInlineRejectOpen = false"
              class="px-2.5 py-1 rounded font-medium cursor-pointer"
              :class="statusFilter === 'PENDING' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'"
            >
              待处置
            </button>
            <button
              type="button"
              @click="statusFilter = 'HANDLED'; selectedTaskId = null; isInlineRejectOpen = false"
              class="px-2.5 py-1 rounded font-medium cursor-pointer"
              :class="statusFilter === 'HANDLED' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'"
            >
              已归档
            </button>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono">
          <Keyboard class="w-3.5 h-3.5 text-slate-400" />
          <span><strong class="text-slate-800">A</strong> 通过</span>
          <span>·</span>
          <span><strong class="text-slate-800">D</strong> 删帖(1-6+Enter)</span>
          <span>·</span>
          <span><strong class="text-slate-800">B</strong> 封禁</span>
          <span>·</span>
          <span><strong class="text-slate-800">J/K</strong> 切条</span>
          <span>·</span>
          <span><strong class="text-slate-800">Z</strong> 撤回</span>
        </div>
      </div>

      <!-- 双栏审核工作区 -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <!-- 左侧任务队列 -->
        <div class="lg:col-span-5 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div class="px-4 py-3 border-b border-slate-100 flex items-center justify-between text-xs">
            <span class="font-bold text-slate-900">
              {{ queueTabs.find(q => q.key === activeQueue)?.label }} 列表
            </span>
            <span class="text-[11px] text-slate-400 tabular-nums">{{ visibleTasks.length }} 条</span>
          </div>

          <!-- 队列清零引导 -->
          <div v-if="visibleTasks.length === 0" class="py-14 px-5 text-center space-y-3">
            <NEmpty description="当前队列暂无待处理记录" />
            <div v-if="statusFilter === 'PENDING' && nextPendingQueue" class="pt-2">
              <button
                type="button"
                @click="activeQueue = nextPendingQueue.key; selectedTaskId = null"
                class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>本队列已清零，进入「{{ nextPendingQueue.label }}」({{ nextPendingQueue.count }} 条)</span>
                <ArrowRight class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div v-else class="divide-y divide-slate-100 max-h-[580px] overflow-y-auto">
            <button
              v-for="task in visibleTasks"
              :key="task.id"
              type="button"
              @click="selectedTaskId = task.id; isInlineRejectOpen = false"
              class="w-full text-left p-4 transition-colors cursor-pointer space-y-1.5"
              :class="currentTask?.id === task.id ? 'bg-slate-900/[0.04]' : 'hover:bg-slate-50'"
            >
              <div class="flex items-center justify-between gap-2 text-[11px]">
                <span class="font-semibold text-slate-900 truncate">
                  {{ task.authorName }} · {{ task.targetType === 'POST' ? '帖子' : '评论' }}
                </span>
                <span
                  class="font-mono font-semibold tabular-nums shrink-0"
                  :class="task.slaRemainingMins <= 10 ? 'text-rose-600' : 'text-slate-500'"
                >
                  SLA {{ task.slaRemainingMins }}m
                </span>
              </div>

              <div class="text-xs font-bold text-slate-900 line-clamp-1">{{ task.title }}</div>
              <p class="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">{{ task.content }}</p>

              <div class="pt-1 flex items-center justify-between text-[11px] tabular-nums">
                <span :class="task.aiRiskScore >= 80 ? 'text-rose-600 font-semibold' : 'text-slate-500'">
                  风险分 {{ task.aiRiskScore }}
                  <template v-if="task.reportCount > 0"> · 举报 {{ task.reportCount }} 次</template>
                </span>
                <span v-if="task.status !== 'PENDING'" class="text-slate-500 font-semibold">
                  {{ task.status === 'APPROVED' ? '已通过' : task.status === 'DELETED' ? '已删除' : '已封禁' }}
                </span>
                <span v-else class="text-slate-400">{{ task.createdAt }}</span>
              </div>
            </button>
          </div>
        </div>

        <!-- 右侧详情研判台 -->
        <div class="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 space-y-5">
          <div v-if="!currentTask" class="py-16">
            <NEmpty description="请在左侧选择一条内容开始审核" />
          </div>

          <template v-else>
            <!-- 任务头部信息 -->
            <div class="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
              <div class="space-y-1">
                <div class="flex items-center gap-2 text-xs text-slate-500">
                  <span class="font-mono text-slate-600">{{ currentTask.id }}</span>
                  <span>·</span>
                  <span>板块 #{{ currentTask.topic }}</span>
                  <span>·</span>
                  <span
                    class="inline-flex items-center gap-1 font-semibold tabular-nums"
                    :class="currentTask.slaRemainingMins <= 10 ? 'text-rose-600' : 'text-slate-600'"
                  >
                    <Clock class="w-3.5 h-3.5" />
                    SLA 剩余 {{ currentTask.slaRemainingMins }} 分钟
                  </span>
                </div>
                <h2 class="text-base font-bold text-slate-900">{{ currentTask.title }}</h2>
              </div>

              <div class="text-right">
                <div class="text-[11px] text-slate-400">AI 风险置信度</div>
                <div
                  class="text-xl font-bold font-mono tabular-nums"
                  :class="currentTask.aiRiskScore >= 80 ? 'text-rose-600' : currentTask.aiRiskScore >= 50 ? 'text-amber-600' : 'text-slate-800'"
                >
                  {{ currentTask.aiRiskScore }} / 100
                </div>
              </div>
            </div>

            <!-- 敏感词标红正文预览 -->
            <div class="space-y-2">
              <div class="flex items-center justify-between text-xs">
                <span class="font-bold text-slate-800">待审正文（敏感词自动标红）</span>
                <span v-if="currentTask.matchedKeywords.length" class="text-rose-600 font-semibold text-[11px]">
                  命中词：{{ currentTask.matchedKeywords.join('、') }}
                </span>
              </div>

              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 leading-relaxed">
                <template v-for="(seg, i) in highlightedContentSegments" :key="i">
                  <mark
                    v-if="seg.hit"
                    class="px-1 py-0.5 rounded bg-rose-100 text-rose-700 font-bold border border-rose-300"
                  >
                    {{ seg.text }}
                  </mark>
                  <span v-else>{{ seg.text }}</span>
                </template>
              </div>

              <!-- 附图缩略预览 -->
              <div v-if="currentTask.images?.length" class="flex flex-wrap gap-2 pt-1">
                <button
                  v-for="(img, idx) in currentTask.images"
                  :key="idx"
                  type="button"
                  @click="lightboxImage = img"
                  class="w-20 h-20 rounded-lg overflow-hidden border border-slate-200 hover:border-blue-500 transition-colors cursor-zoom-in"
                >
                  <img :src="img" alt="配图预览" class="w-full h-full object-cover" />
                </button>
              </div>
            </div>

            <!-- AI 初筛依据 & 可下钻发帖人历史合规档案 -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div class="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                <div class="font-bold text-slate-900">机审命中与举报说明</div>
                <p class="text-slate-600 leading-relaxed">{{ currentTask.aiRiskReason }}</p>
                <div v-if="currentTask.reportReasons.length" class="pt-1 text-[11px] text-rose-700 font-medium">
                  用户举报：{{ currentTask.reportReasons.join(' / ') }}
                </div>
              </div>

              <div class="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                <div class="flex items-center justify-between">
                  <span class="font-bold text-slate-900">发帖人历史合规档案</span>
                  <button
                    type="button"
                    @click="adminOps.openUserInspector(currentTask.authorId)"
                    class="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    <UserSearch class="w-3 h-3" />
                    <span>360° 风控详情</span>
                  </button>
                </div>
                <div class="text-slate-700">
                  <button
                    type="button"
                    @click="adminOps.openUserInspector(currentTask.authorId)"
                    class="font-bold text-slate-900 hover:text-blue-700 hover:underline cursor-pointer"
                  >
                    {{ currentTask.authorName }}
                  </button>
                  <span class="text-slate-400 mx-1">·</span>
                  <span class="text-slate-500">{{ currentTask.authorDept }}</span>
                </div>
                <div class="flex items-center justify-between pt-1 tabular-nums">
                  <span>
                    信用分：
                    <strong :class="currentTask.authorCreditScore < 85 ? 'text-rose-600' : 'text-emerald-700'">
                      {{ currentTask.authorCreditScore }} / 100
                    </strong>
                  </span>
                  <span>
                    历史违规：<strong class="text-slate-900">{{ currentTask.authorViolationCount }} 次</strong>
                  </span>
                </div>
              </div>
            </div>

            <!-- 处置操作栏（克制中性灰基底 + 语义主按钮） -->
            <template v-if="currentTask.status === 'PENDING'">
              <div class="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <span class="text-[11px] text-slate-400">
                  按 <strong class="font-mono text-slate-600">A</strong> 放行（支持 5 秒内按 Z 撤回）· 按 <strong class="font-mono text-slate-600">D</strong> 展开内联删帖
                </span>

                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    @click="handleQuickApprove"
                    class="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <CheckCircle2 class="w-3.5 h-3.5" />
                    <span>通过放行 (A)</span>
                  </button>
                  <button
                    type="button"
                    @click="isInlineRejectOpen ? (isInlineRejectOpen = false) : openInlineReject()"
                    class="px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    :class="isInlineRejectOpen
                      ? 'bg-amber-50 border-amber-400 text-amber-800'
                      : 'bg-white border-slate-200 hover:border-amber-400 hover:text-amber-700 text-slate-700'"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                    <span>删帖扣分 (D)</span>
                  </button>
                  <button
                    type="button"
                    @click="openBanModal"
                    class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Ban class="w-3.5 h-3.5" />
                    <span>删帖封号 (B)</span>
                  </button>
                </div>
              </div>

              <!-- 嵌入式快捷删帖条（无弹窗阻断） -->
              <div
                v-if="isInlineRejectOpen"
                class="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3 text-xs"
              >
                <div class="flex items-center justify-between">
                  <span class="font-bold text-slate-900">
                    快捷删帖与标准原因（按数字键 1-6 秒选 · Enter 确认提交）
                  </span>
                  <button
                    type="button"
                    @click="isInlineRejectOpen = false"
                    class="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X class="w-4 h-4" />
                  </button>
                </div>

                <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button
                    v-for="r in violationReasons"
                    :key="r.code"
                    type="button"
                    @click="inlineReasonCode = r.code"
                    class="px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer"
                    :class="inlineReasonCode === r.code
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'"
                  >
                    <div class="flex items-center justify-between font-semibold">
                      <span>{{ r.code }}</span>
                      <span
                        class="font-mono text-[10px] px-1 rounded"
                        :class="inlineReasonCode === r.code ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'"
                      >
                        {{ r.shortcut }}
                      </span>
                    </div>
                    <div
                      class="text-[10px] mt-0.5 truncate"
                      :class="inlineReasonCode === r.code ? 'text-slate-300' : 'text-slate-400'"
                    >
                      {{ r.hint }}
                    </div>
                  </button>
                </div>

                <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-slate-600 font-medium">扣信用分：</span>
                    <button
                      v-for="pts in [0, 10, 12, 20]"
                      :key="pts"
                      type="button"
                      @click="inlineCreditDeduct = pts"
                      class="px-2 py-1 rounded border font-mono text-[11px] cursor-pointer"
                      :class="inlineCreditDeduct === pts
                        ? 'bg-amber-600 border-amber-600 text-white font-bold'
                        : 'bg-white border-slate-200 text-slate-700'"
                    >
                      -{{ pts }}
                    </button>
                    <NInput
                      v-model:value="inlineNote"
                      size="tiny"
                      placeholder="可选：补充说明"
                      style="width: 170px;"
                    />
                  </div>

                  <NButton type="warning" size="small" @click="handleConfirmInlineReject">
                    确认删帖并切下一条 (Enter)
                  </NButton>
                </div>
              </div>
            </template>

            <div v-else class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
              <span>
                已由 <strong>{{ currentTask.handledBy }}</strong> 于 {{ currentTask.handledAt }} 处置为
                <strong>{{ currentTask.status }}</strong>（{{ currentTask.decisionReason }}）
              </span>
              <span v-if="currentTask.creditDeducted" class="text-rose-600 font-semibold tabular-nums">
                信用分 -{{ currentTask.creditDeducted }}
              </span>
            </div>
          </template>
        </div>
      </div>
    </template>

    <!-- 模式 B: 敏感词库与防刷规则引擎 -->
    <template v-else>
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <!-- 敏感词库管理 -->
        <div class="lg:col-span-8 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 class="text-sm font-bold text-slate-900">敏感词库分层规则表</h2>
              <p class="text-[11px] text-slate-500 mt-0.5">支持拦截、替换星号及转人工复核三级策略</p>
            </div>
            <NButton size="tiny" secondary type="primary" @click="isBulkModalOpen = true">
              <template #icon><Upload class="w-3.5 h-3.5" /></template>
              批量导入词库
            </NButton>
          </div>

          <div class="px-5 py-3 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center gap-2">
            <NInput v-model:value="newWordText" size="small" placeholder="输入新增敏感词..." style="width: 180px;" />
            <NSelect
              v-model:value="newWordCategory"
              size="small"
              style="width: 120px;"
              :options="[
                { label: '广告引流', value: '广告引流' },
                { label: '涉政敏感', value: '涉政敏感' },
                { label: '人身攻击', value: '人身攻击' },
                { label: '保密合规', value: '保密合规' },
                { label: '反作弊', value: '反作弊' }
              ]"
            />
            <NSelect
              v-model:value="newWordSeverity"
              size="small"
              style="width: 130px;"
              :options="[
                { label: '直接拦截 (BLOCK)', value: 'BLOCK' },
                { label: '替换星号 (MASK)', value: 'MASK' },
                { label: '转人工审 (MANUAL)', value: 'MANUAL' }
              ]"
            />
            <NButton size="small" type="primary" @click="handleAddSingleWord">
              <template #icon><Plus class="w-3.5 h-3.5" /></template>
              添加规则
            </NButton>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-slate-500 border-b border-slate-100">
                <tr>
                  <th class="px-5 py-2.5 font-semibold">关键词</th>
                  <th class="px-5 py-2.5 font-semibold">归属分类</th>
                  <th class="px-5 py-2.5 font-semibold">命中动作分级</th>
                  <th class="px-5 py-2.5 font-semibold text-right">累计拦截</th>
                  <th class="px-5 py-2.5 font-semibold text-right">启用 / 操作</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr v-for="sw in adminOps.sensitiveWords" :key="sw.id" class="hover:bg-slate-50/70">
                  <td class="px-5 py-2.5 font-semibold text-slate-900">{{ sw.word }}</td>
                  <td class="px-5 py-2.5 text-slate-600">{{ sw.category }}</td>
                  <td class="px-5 py-2.5 font-semibold">
                    <span
                      :class="{
                        'text-rose-600': sw.severity === 'BLOCK',
                        'text-amber-700': sw.severity === 'MANUAL',
                        'text-blue-700': sw.severity === 'MASK'
                      }"
                    >
                      {{ sw.severity === 'BLOCK' ? '直接拦截' : sw.severity === 'MANUAL' ? '转人工审' : '替换为 ***' }}
                    </span>
                  </td>
                  <td class="px-5 py-2.5 text-right tabular-nums text-slate-600">{{ sw.hitCount }}</td>
                  <td class="px-5 py-2.5 text-right">
                    <div class="inline-flex items-center gap-3">
                      <NSwitch :value="sw.enabled" size="small" @update:value="adminOps.toggleSensitiveWord(sw.id)" />
                      <button
                        type="button"
                        @click="adminOps.removeSensitiveWord(sw.id)"
                        class="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 class="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- 防刷风控阈值引擎（含未保存状态提醒） -->
        <div class="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-xs">
          <div class="flex items-start justify-between gap-2">
            <div>
              <h2 class="text-sm font-bold text-slate-900">反作弊与防刷策略阈值</h2>
              <p class="text-[11px] text-slate-500 mt-0.5">实时控制频率限流、相似度查重与自动隐藏水位线</p>
            </div>
            <span
              v-if="isSpamDirty"
              class="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-semibold shrink-0"
            >
              未保存修改
            </span>
          </div>

          <div class="space-y-3">
            <div class="space-y-1">
              <label class="font-semibold text-slate-700 block">单账号每小时最大发帖上限</label>
              <NInputNumber v-model:value="spamDraft.maxPostsPerHour" size="small" :min="1" :max="50" class="w-full" />
            </div>

            <div class="space-y-1">
              <label class="font-semibold text-slate-700 block">新入职账号首帖冷静期（分钟）</label>
              <NInputNumber v-model:value="spamDraft.newUserCooldownMins" size="small" :min="0" :max="120" class="w-full" />
            </div>

            <div class="space-y-1">
              <label class="font-semibold text-slate-700 block">灌水文本查重相似度拦截阈值 (%)</label>
              <NInputNumber v-model:value="spamDraft.duplicateSimilarityPct" size="small" :min="50" :max="99" class="w-full" />
            </div>

            <div class="space-y-1">
              <label class="font-semibold text-slate-700 block">多人举报自动隐藏阈值（人数）</label>
              <NInputNumber v-model:value="spamDraft.autoHideReportThreshold" size="small" :min="2" :max="20" class="w-full" />
            </div>

            <div class="pt-2 border-t border-slate-100 flex items-center justify-between">
              <span class="font-medium text-slate-700">新成员发布强制先审后发</span>
              <NSwitch v-model:value="spamDraft.enablePreReviewForNewcomers" size="small" />
            </div>

            <div class="flex items-center justify-between">
              <span class="font-medium text-slate-700">配图 OCR 敏感文本自动识别</span>
              <NSwitch v-model:value="spamDraft.enableImageOcrAudit" size="small" />
            </div>
          </div>

          <div class="flex items-center gap-2 pt-1">
            <NButton v-if="isSpamDirty" size="small" @click="resetAntiSpamDraft">重置</NButton>
            <NButton type="primary" size="small" class="flex-1" @click="handleSaveAntiSpam">
              保存防刷策略并发布
            </NButton>
          </div>
        </div>
      </div>
    </template>

    <!-- 5 秒右下角悬浮撤销条 (Undo Toast) -->
    <div
      v-if="undoBanner"
      class="fixed bottom-6 right-6 z-50 w-80 bg-slate-900 text-white rounded-xl shadow-2xl border border-slate-700 overflow-hidden text-xs"
    >
      <div class="px-4 py-3 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="font-semibold text-emerald-300 truncate">{{ undoBanner.actionLabel }}</div>
          <div class="text-[11px] text-slate-300 truncate">{{ undoBanner.title }}</div>
        </div>
        <button
          type="button"
          @click="handleUndoLastDecision"
          class="px-2.5 py-1.5 rounded-lg bg-white text-slate-900 hover:bg-blue-50 font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
        >
          <RotateCcw class="w-3 h-3" />
          <span>撤回 (Z · {{ undoBanner.secondsLeft }}s)</span>
        </button>
      </div>
      <div
        class="h-0.5 bg-blue-400 transition-all duration-1000"
        :style="{ width: `${(undoBanner.secondsLeft / 5) * 100}%` }"
      />
    </div>

    <!-- 高危封号二次确认弹窗（仅 B 键封禁触发） -->
    <NModal
      v-model:show="isBanModalOpen"
      preset="card"
      title="高危确认：删帖并永久封禁账号"
      style="width: 470px; max-width: 95vw;"
    >
      <div v-if="currentTask" class="space-y-4 text-xs">
        <div class="p-3 rounded-xl border bg-rose-50 border-rose-200 text-rose-800 flex items-start gap-2">
          <AlertTriangle class="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            高危处置：即将删除 <strong>{{ currentTask.authorName }}</strong> 的内容「{{ currentTask.title }}」并封禁账号。
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="font-semibold text-slate-800 block">
            标准违规原因 <span class="text-rose-600">*（必选）</span>
          </label>
          <NSelect
            v-model:value="banReasonCode"
            size="small"
            :options="violationReasons.map(r => ({ label: `${r.code}（${r.hint}）`, value: r.code }))"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label class="font-semibold text-slate-800 block">扣除社区信用分</label>
            <NSelect
              v-model:value="banCreditDeduct"
              size="small"
              :options="[
                { label: '扣除 20 分', value: 20 },
                { label: '扣除 30 分 (严重违规)', value: 30 },
                { label: '扣除 50 分 (极高危)', value: 50 }
              ]"
            />
          </div>
          <div class="space-y-1 flex flex-col justify-end pb-1">
            <div class="flex items-center justify-between">
              <span class="font-medium text-slate-700">联动下发站内信通知</span>
              <NSwitch v-model:value="banSendNotice" size="small" />
            </div>
          </div>
        </div>

        <div class="space-y-1">
          <label class="font-semibold text-slate-800 block">封禁补充说明（选填）</label>
          <NInput v-model:value="banNote" type="textarea" :rows="2" placeholder="可选填写封禁取证摘要" />
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <NButton size="small" @click="isBanModalOpen = false">取消</NButton>
          <NButton size="small" type="error" @click="handleConfirmBan">确认删除并封禁账号</NButton>
        </div>
      </div>
    </NModal>

    <!-- 批量导入词库弹窗 -->
    <NModal v-model:show="isBulkModalOpen" preset="card" title="批量导入敏感词规则" style="width: 460px; max-width: 95vw;">
      <div class="space-y-3.5 text-xs">
        <div class="grid grid-cols-2 gap-3">
          <NSelect
            v-model:value="bulkCategory"
            size="small"
            :options="[
              { label: '广告引流', value: '广告引流' },
              { label: '涉政敏感', value: '涉政敏感' },
              { label: '人身攻击', value: '人身攻击' },
              { label: '保密合规', value: '保密合规' },
              { label: '反作弊', value: '反作弊' }
            ]"
          />
          <NSelect
            v-model:value="bulkSeverity"
            size="small"
            :options="[
              { label: '直接拦截 (BLOCK)', value: 'BLOCK' },
              { label: '替换星号 (MASK)', value: 'MASK' },
              { label: '转人工审 (MANUAL)', value: 'MANUAL' }
            ]"
          />
        </div>

        <NInput
          v-model:value="bulkWordsText"
          type="textarea"
          :rows="5"
          placeholder="每行或用逗号分隔输入多个关键词，例如：&#10;外部代购&#10;刷单返现"
        />

        <div class="flex justify-end gap-2">
          <NButton size="small" @click="isBulkModalOpen = false">取消</NButton>
          <NButton size="small" type="primary" @click="handleBulkImport">确认导入</NButton>
        </div>
      </div>
    </NModal>

    <!-- 图片放大预览灯箱 -->
    <NModal :show="Boolean(lightboxImage)" @update:show="v => { if (!v) lightboxImage = null; }" preset="card" title="配图原图查验" style="width: 640px; max-width: 95vw;">
      <img v-if="lightboxImage" :src="lightboxImage" alt="大图查验" class="w-full rounded-lg object-contain max-h-[70vh]" />
    </NModal>
  </div>
</template>
