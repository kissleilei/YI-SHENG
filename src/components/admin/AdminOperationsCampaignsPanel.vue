<script setup lang="ts">
import { ref, reactive, computed } from 'vue';
import {
  NButton,
  NInput,
  NInputNumber,
  NSelect,
  NModal,
  NEmpty,
  useMessage
} from 'naive-ui';
import { useAdminOpsStore } from '@/stores/adminOps';
import type {
  AudienceSegment,
  OfficialCampaign,
  OperationResourceSlot,
  ReachCampaignRecord,
  ResourceSlotType
} from '@/types/adminOps';
import {
  Megaphone,
  Send,
  Trophy,
  Plus,
  Edit3,
  Power,
  Download,
  Eye,
  CalendarClock,
  Sparkles,
  AlertTriangle,
  Users,
  Link2,
  Award
} from 'lucide-vue-next';

const message = useMessage();
const adminOps = useAdminOpsStore();

// 2026-12-19：表单默认值按当前日期动态生成，不再写死过期日期。
function datePart(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function defaultStartAt(): string {
  return `${datePart(new Date())} 09:00`;
}
function defaultEndAt(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()).padStart(2, '0')} 23:59`;
}
function defaultCampaignStart(): string {
  return datePart(new Date());
}
function defaultCampaignEnd(): string {
  const d = new Date();
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return datePart(end);
}

type OpsTabKey = 'SLOTS' | 'REACH' | 'CAMPAIGNS';
const activeTab = ref<OpsTabKey>('SLOTS');
// 2026-12-17：模板 as any 断言导致点击赋值不稳定，改为显式类型 + 方法
const opsTabs = computed<Array<{ key: OpsTabKey; label: string; icon: any }>>(() => [
  { key: 'SLOTS', label: `资源位排期 (${adminOps.resourceSlots.length})`, icon: Megaphone },
  { key: 'REACH', label: `消息触达中心 (${adminOps.reachHistory.length})`, icon: Send },
  { key: 'CAMPAIGNS', label: `官方挑战赛 (${adminOps.campaigns.length})`, icon: Trophy }
]);
function switchOpsTab(key: OpsTabKey) { activeTab.value = key; }

const slotTypeLabels: Record<ResourceSlotType, string> = {
  APP_SPLASH: 'App 开屏闪屏',
  HOME_BANNER: '首页 Banner 轮播',
  FEED_CARD: '信息流原生插卡',
  POPUP_NOTICE: '启动弹窗公告'
};

// 2026-12-17：不再写死假人数（平台未采集这些分群统计），标签只表达规则
const segmentLabels: Record<AudienceSegment, string> = {
  ALL: '全员覆盖',
  KOL: '认证 KOL / 创作者',
  HIGH_ACTIVE: '高活跃核心水友',
  NEWCOMER: '新入职观察期员工',
  LOW_CREDIT: '低信用风险名单'
};

const gradientPresets = [
  { label: '深空商务蓝', value: 'from-slate-900 via-blue-950 to-indigo-900' },
  { label: '极客科技青', value: 'from-blue-900 via-slate-900 to-cyan-950' },
  { label: '翡翠书香绿', value: 'from-emerald-900 via-slate-900 to-teal-950' },
  { label: '暖阳金琥珀', value: 'from-amber-700 via-orange-800 to-slate-900' }
];

// ================== Tab 1: 资源位管理 ==================
const slotTypeFilter = ref<'ALL' | ResourceSlotType>('ALL');
function setSlotTypeFilter(v: any) { slotTypeFilter.value = v; slotPage.value = 1; }
const slotPage = ref(1);
const slotPageSize = 4;

const filteredSlots = computed(() => {
  if (slotTypeFilter.value === 'ALL') return adminOps.resourceSlots;
  return adminOps.resourceSlots.filter(s => s.slotType === slotTypeFilter.value);
});

const pagedSlots = computed(() => {
  const start = (slotPage.value - 1) * slotPageSize;
  return filteredSlots.value.slice(start, start + slotPageSize);
});

const slotTotalPages = computed(() =>
  Math.max(1, Math.ceil(filteredSlots.value.length / slotPageSize))
);

const isSlotModalOpen = ref(false);
const editingSlotId = ref<string | null>(null);
const slotForm = reactive({
  slotType: 'HOME_BANNER' as ResourceSlotType,
  title: '',
  subtitle: '',
  coverGradient: 'from-slate-900 via-blue-950 to-indigo-900',
  jumpUrl: '/community',
  startAt: defaultStartAt(),
  endAt: defaultEndAt(),
  targetSegment: 'ALL' as AudienceSegment,
  priority: 1,
  status: 'ONLINE' as OperationResourceSlot['status']
});

function openCreateSlot() {
  editingSlotId.value = null;
  slotForm.slotType = 'HOME_BANNER';
  slotForm.title = '';
  slotForm.subtitle = '';
  slotForm.coverGradient = gradientPresets[0].value;
  slotForm.jumpUrl = '/community';
  slotForm.startAt = defaultStartAt();
  slotForm.endAt = defaultEndAt();
  slotForm.targetSegment = 'ALL';
  slotForm.priority = adminOps.resourceSlots.length + 1;
  slotForm.status = 'ONLINE';
  isSlotModalOpen.value = true;
}

function openEditSlot(slot: OperationResourceSlot) {
  editingSlotId.value = slot.id;
  slotForm.slotType = slot.slotType;
  slotForm.title = slot.title;
  slotForm.subtitle = slot.subtitle;
  slotForm.coverGradient = slot.coverGradient;
  slotForm.jumpUrl = slot.jumpUrl;
  slotForm.startAt = slot.startAt;
  slotForm.endAt = slot.endAt;
  slotForm.targetSegment = slot.targetSegment;
  slotForm.priority = slot.priority;
  slotForm.status = slot.status;
  isSlotModalOpen.value = true;
}

function handleSaveSlot() {
  if (!slotForm.title.trim()) {
    message.warning('请填写资源位展示主标题');
    return;
  }
  if (!slotForm.jumpUrl.trim()) {
    message.warning('请配置跳转路由（DeepLink 或 H5 路径）');
    return;
  }
  if (slotForm.startAt >= slotForm.endAt) {
    message.warning('下线时间必须晚于上线时间');
    return;
  }

  adminOps.upsertResourceSlot({
    id: editingSlotId.value || undefined,
    slotType: slotForm.slotType,
    title: slotForm.title.trim(),
    subtitle: slotForm.subtitle.trim() || '翼声社区官方推荐运营位',
    coverGradient: slotForm.coverGradient,
    jumpUrl: slotForm.jumpUrl.trim(),
    startAt: slotForm.startAt.trim(),
    endAt: slotForm.endAt.trim(),
    targetSegment: slotForm.targetSegment,
    priority: slotForm.priority,
    status: slotForm.status
  });
  isSlotModalOpen.value = false;
  message.success(editingSlotId.value ? '资源位排期与定向配置已更新' : '新资源位已创建并进入排期队列');
}

function handleToggleSlot(slot: OperationResourceSlot) {
  adminOps.toggleSlotStatus(slot.id);
  message.info(`资源位「${slot.title}」已切换为${slot.status === 'ONLINE' ? '已上线' : '已下线'}`);
}

// ================== Tab 2: 消息触达中心 ==================
const reachForm = reactive({
  channel: 'TARGET_PUSH' as ReachCampaignRecord['channel'],
  title: '社区精选好文周报邀约 · {{topicName}}',
  templateBody:
    'Hi {{userName}}，您在【{{topicName}}】领域的精彩分享已累计收获同事好评，当前可用积分 {{points}} 分，欢迎参与本周冬季征文赛！',
  targetSegment: 'KOL' as AudienceSegment
});

const reachPreviewVars = reactive({
  userName: '林语澄',
  topicName: '技术突破',
  points: '850'
});

const renderedPreviewBody = computed(() =>
  reachForm.templateBody
    .replace(/\{\{userName\}\}/g, reachPreviewVars.userName || '同事')
    .replace(/\{\{topicName\}\}/g, reachPreviewVars.topicName || '综合广场')
    .replace(/\{\{points\}\}/g, reachPreviewVars.points || '0')
);

function insertTemplateVar(token: string) {
  reachForm.templateBody = `${reachForm.templateBody} ${token}`.trim();
}

const isReachConfirmOpen = ref(false);
const reachDispatchReason = ref('');
const isDispatching = ref(false);

function openReachConfirmModal() {
  if (!reachForm.title.trim() || !reachForm.templateBody.trim()) {
    message.warning('请完善触达标题与模板正文内容');
    return;
  }
  reachDispatchReason.value = '';
  isReachConfirmOpen.value = true;
}

async function handleConfirmDispatchReach() {
  if (reachDispatchReason.value.trim().length < 4) {
    message.warning('高敏消息触达必须填写不少于 4 个字的发送审批事由');
    return;
  }
  isDispatching.value = true;
  try {
    const record = await adminOps.dispatchReachCampaign({
      channel: reachForm.channel,
      title: reachForm.title.trim(),
      templateBody: reachForm.templateBody.trim(),
      targetSegment: reachForm.targetSegment,
      reason: reachDispatchReason.value.trim()
    });
    isReachConfirmOpen.value = false;
    message.success(`触达任务已下发，预计覆盖 ${record.targetCount} 人并同步写入审计快照`);
  } finally {
    isDispatching.value = false;
  }
}

// ================== Tab 3: 官方活动管理 ==================
const isCampaignModalOpen = ref(false);
const campaignForm = reactive({
  title: '',
  topicName: adminOps.topics[0]?.name || '技术突破',
  startAt: defaultCampaignStart(),
  endAt: defaultCampaignEnd(),
  minLevel: 2,
  minPostsCount: 1,
  rewardSummary: '优胜奖 +300 积分 + 官方勋章；参与奖 +50 积分',
  status: 'ONGOING' as OfficialCampaign['status']
});

function handleCreateCampaign() {
  if (!campaignForm.title.trim()) {
    message.warning('请填写官方征文 / 挑战赛活动名称');
    return;
  }
  if (campaignForm.startAt >= campaignForm.endAt) {
    message.warning('活动结束日期必须晚于开始日期');
    return;
  }
  adminOps.createOfficialCampaign({
    title: campaignForm.title.trim(),
    topicName: campaignForm.topicName,
    startAt: campaignForm.startAt,
    endAt: campaignForm.endAt,
    minLevel: campaignForm.minLevel,
    minPostsCount: campaignForm.minPostsCount,
    rewardSummary: campaignForm.rewardSummary.trim() || '优胜创作者将获得积分与荣誉勋章',
    status: campaignForm.status
  });
  isCampaignModalOpen.value = false;
  campaignForm.title = '';
  message.success('官方话题挑战赛创建成功');
}

const activeAwardeeCampaign = ref<OfficialCampaign | null>(null);
const isAwardeeModalOpen = ref(false);

function openAwardeeModal(camp: OfficialCampaign) {
  activeAwardeeCampaign.value = camp;
  isAwardeeModalOpen.value = true;
}

function exportAwardeeCsv(camp: OfficialCampaign) {
  const headers = ['工号', '员工姓名', '所属部门', '获奖奖项', '奖励积分'];
  const rows = camp.awardees.map(a => [a.empNo, a.name, a.department, a.prize, String(a.points)]);
  const csvContent =
    '\uFEFF' +
    [headers, ...rows]
      .map(line => line.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${camp.title}_发奖名单.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  adminOps.recordAuditSnapshot({
    action: '导出官方活动发奖名单',
    targetId: camp.id,
    targetLabel: `${camp.title} (${camp.awardees.length} 人)`,
    afterSnapshot: { exportedRows: camp.awardees.length }
  });
  message.success(`已导出「${camp.title}」发奖名单 CSV (${camp.awardees.length} 条记录)`);
}
</script>

<template>
  <div class="space-y-5 ops-panel">
    <!-- 顶部子模块切换栏 -->
    <div class="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h2 class="text-base font-bold text-slate-900">运营资源位、消息触达与官方活动中心</h2>
        <p class="text-xs text-slate-500 mt-0.5">
          统一编排全端资源位排期、分群精准触达模板与征文挑战赛发奖导出
        </p>
      </div>

      <div class="inline-flex p-1 bg-slate-100 rounded-lg text-xs shrink-0">
        <button
          v-for="tab in opsTabs"
          :key="tab.key"
          type="button"
          @click="switchOpsTab(tab.key)"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap"
          :class="activeTab === tab.key ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'"
        >
          <component :is="tab.icon" class="w-3.5 h-3.5" />
          <span>{{ tab.label }}</span>
        </button>
      </div>
    </div>

    <!-- ==================== Tab 1: 资源位管理 ==================== -->
    <template v-if="activeTab === 'SLOTS'">
      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <button
              v-for="ft in [
                { key: 'ALL', label: '全部资源位' },
                { key: 'APP_SPLASH', label: 'App 开屏' },
                { key: 'HOME_BANNER', label: '首页 Banner' },
                { key: 'FEED_CARD', label: '信息流插卡' },
                { key: 'POPUP_NOTICE', label: '弹窗公告' }
              ]"
              :key="ft.key"
              type="button"
              @click="setSlotTypeFilter(ft.key)"
              class="px-3 py-1.5 rounded-lg border font-medium transition-colors cursor-pointer"
              :class="slotTypeFilter === ft.key
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'"
            >
              {{ ft.label }}
            </button>
          </div>

          <NButton type="primary" size="small" @click="openCreateSlot">
            <template #icon><Plus class="w-3.5 h-3.5" /></template>
            新建运营资源位
          </NButton>
        </div>

        <div v-if="pagedSlots.length === 0" class="py-10">
          <NEmpty description="当前筛选条件下暂无资源位排期" />
        </div>

        <div v-else class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div
            v-for="slot in pagedSlots"
            :key="slot.id"
            class="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col justify-between"
          >
            <!-- 视觉物料预览条 -->
            <div :class="`bg-gradient-to-r ${slot.coverGradient}`" class="p-4 text-white space-y-1.5">
              <div class="flex items-center justify-between gap-2 text-[11px]">
                <span class="px-2 py-0.5 rounded bg-white/15 font-semibold backdrop-blur-xs">
                  {{ slotTypeLabels[slot.slotType] }}
                </span>
                <span class="font-mono text-white/80">优先级 #{{ slot.priority }}</span>
              </div>
              <h3 class="text-sm font-bold leading-snug">{{ slot.title }}</h3>
              <p class="text-[11px] text-white/80 line-clamp-1">{{ slot.subtitle }}</p>
            </div>

            <!-- 排期与人群定向详情 -->
            <div class="p-4 space-y-3 text-xs">
              <div class="grid grid-cols-2 gap-2.5 text-[11px]">
                <div class="flex items-center gap-1.5 text-slate-600">
                  <CalendarClock class="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span class="tabular-nums truncate">{{ slot.startAt }} ~ {{ slot.endAt }}</span>
                </div>
                <div class="flex items-center gap-1.5 text-slate-600">
                  <Users class="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span class="truncate">{{ segmentLabels[slot.targetSegment] }}</span>
                </div>
                <div class="flex items-center gap-1.5 text-slate-600">
                  <Link2 class="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span class="font-mono text-blue-700 truncate">{{ slot.jumpUrl }}</span>
                </div>
                <div class="text-slate-600 tabular-nums">
                  曝光 {{ slot.impressions.toLocaleString() }} · 点击 {{ slot.clicks.toLocaleString() }}
                  <span class="text-emerald-700 font-semibold ml-1">
                    ({{ slot.impressions ? ((slot.clicks / slot.impressions) * 100).toFixed(1) : '0.0' }}% CTR)
                  </span>
                </div>
              </div>

              <div class="pt-3 border-t border-slate-100 flex items-center justify-between">
                <span
                  class="inline-flex items-center gap-1.5 font-semibold text-[11px]"
                  :class="slot.status === 'ONLINE' ? 'text-emerald-700' : slot.status === 'SCHEDULED' ? 'text-amber-700' : 'text-slate-400'"
                >
                  <span
                    class="w-1.5 h-1.5 rounded-full"
                    :class="slot.status === 'ONLINE' ? 'bg-emerald-500' : slot.status === 'SCHEDULED' ? 'bg-amber-500' : 'bg-slate-300'"
                  />
                  {{ slot.status === 'ONLINE' ? '在线投放中' : slot.status === 'SCHEDULED' ? '定时待上线' : '已下线' }}
                </span>

                <div class="flex items-center gap-2">
                  <NButton size="tiny" secondary @click="openEditSlot(slot)">
                    <template #icon><Edit3 class="w-3 h-3" /></template>
                    编辑排期
                  </NButton>
                  <NButton
                    size="tiny"
                    :type="slot.status === 'ONLINE' ? 'warning' : 'success'"
                    secondary
                    @click="handleToggleSlot(slot)"
                  >
                    <template #icon><Power class="w-3 h-3" /></template>
                    {{ slot.status === 'ONLINE' ? '下线' : '立即上线' }}
                  </NButton>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 分页控件 -->
        <div class="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-500">
          <span class="tabular-nums">共 {{ filteredSlots.length }} 个资源位，第 {{ slotPage }} / {{ slotTotalPages }} 页</span>
          <div class="flex items-center gap-2">
            <NButton size="tiny" :disabled="slotPage <= 1" @click="slotPage--">上一页</NButton>
            <NButton size="tiny" :disabled="slotPage >= slotTotalPages" @click="slotPage++">下一页</NButton>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== Tab 2: 消息触达中心 ==================== -->
    <template v-else-if="activeTab === 'REACH'">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <!-- 左侧：消息模板配置与变量插入 -->
        <div class="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div>
            <h3 class="text-sm font-bold text-slate-900">定向 Push / 站内信模板编排</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">
              支持变量动态替换与发送前实时预览；涉及全员系统公告需填写发送审批理由
            </p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label class="font-semibold text-slate-700 block mb-1">触达通道类型</label>
              <NSelect
                v-model:value="reachForm.channel"
                size="small"
                :options="[
                  { label: '定向 Push 推送', value: 'TARGET_PUSH' },
                  { label: '站内信模板消息', value: 'INBOX_TEMPLATE' },
                  { label: '全员系统公告（高危）', value: 'SYSTEM_ANNOUNCEMENT' }
                ]"
              />
            </div>
            <div>
              <label class="font-semibold text-slate-700 block mb-1">目标人群包</label>
              <NSelect
                v-model:value="reachForm.targetSegment"
                size="small"
                :options="Object.entries(segmentLabels).map(([k, v]) => ({ label: v, value: k }))"
              />
            </div>
          </div>

          <div class="text-xs">
            <label class="font-semibold text-slate-700 block mb-1">推送 / 公告标题</label>
            <NInput v-model:value="reachForm.title" size="small" placeholder="支持变量占位，如：{{topicName}} 邀约" />
          </div>

          <div class="text-xs space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <label class="font-semibold text-slate-700">模板正文（支持动态变量替换）</label>
              <div class="flex flex-wrap items-center gap-1.5">
                <button
                  v-for="v in ['{{userName}}', '{{topicName}}', '{{points}}']"
                  :key="v"
                  type="button"
                  @click="insertTemplateVar(v)"
                  class="px-2 py-0.5 rounded bg-slate-100 hover:bg-blue-50 hover:text-blue-700 font-mono text-[11px] text-slate-700 transition-colors cursor-pointer"
                >
                  + {{ v }}
                </button>
              </div>
            </div>
            <NInput
              v-model:value="reachForm.templateBody"
              type="textarea"
              :rows="4"
              placeholder="输入触达文案内容..."
            />
          </div>

          <div class="pt-2 border-t border-slate-100 flex items-center justify-between">
            <span class="text-[11px] text-slate-500">
              预计触达：<strong class="text-slate-900">{{ segmentLabels[reachForm.targetSegment] }}</strong>
            </span>
            <NButton type="primary" size="small" @click="openReachConfirmModal">
              <template #icon><Send class="w-3.5 h-3.5" /></template>
              校验并触发下发
            </NButton>
          </div>
        </div>

        <!-- 右侧：实时渲染预览 + 历史下发流水 -->
        <div class="lg:col-span-5 space-y-5">
          <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Eye class="w-4 h-4 text-blue-600" />
                <span>发送前实时预览</span>
              </h3>
              <span class="text-[11px] text-slate-400">仿真变量</span>
            </div>

            <div class="grid grid-cols-3 gap-2 text-[11px]">
              <NInput v-model:value="reachPreviewVars.userName" size="tiny" placeholder="员工姓名" />
              <NInput v-model:value="reachPreviewVars.topicName" size="tiny" placeholder="话题名称" />
              <NInput v-model:value="reachPreviewVars.points" size="tiny" placeholder="积分余额" />
            </div>

            <div class="p-3.5 rounded-xl bg-slate-900 text-white space-y-1.5 text-xs">
              <div class="flex items-center justify-between text-[10px] text-slate-400">
                <span>翼声社区 · {{ reachForm.channel === 'SYSTEM_ANNOUNCEMENT' ? '系统公告' : '定向消息' }}</span>
                <span>刚刚</span>
              </div>
              <div class="font-bold text-slate-100">
                {{ reachForm.title.replace(/\{\{topicName\}\}/g, reachPreviewVars.topicName) }}
              </div>
              <p class="text-[11px] text-slate-300 leading-relaxed">{{ renderedPreviewBody }}</p>
            </div>
          </div>

          <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h3 class="text-sm font-bold text-slate-900">近期消息触达记录</h3>
            <div class="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              <div
                v-for="rec in adminOps.reachHistory"
                :key="rec.id"
                class="p-3 rounded-lg bg-slate-50 border border-slate-200/70 space-y-1 text-xs"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="font-bold text-slate-900 truncate">{{ rec.title }}</span>
                  <span class="text-[10px] font-semibold text-blue-700 shrink-0 tabular-nums">
                    覆盖 {{ rec.targetCount }} 人
                  </span>
                </div>
                <div class="text-[11px] text-slate-500 line-clamp-2">{{ rec.templateBody }}</div>
                <div class="text-[10px] text-slate-400 flex justify-between pt-0.5">
                  <span>{{ rec.operator }}</span>
                  <span class="tabular-nums">{{ rec.sentAt }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== Tab 3: 官方活动管理 ==================== -->
    <template v-else>
      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900">官方征文 / 话题挑战赛管理</h3>
            <p class="text-[11px] text-slate-500 mt-0.5">
              绑定社区核心话题、设定等级与发帖门槛，并支持获奖名单查看与 CSV 导出发放
            </p>
          </div>
          <NButton type="primary" size="small" @click="isCampaignModalOpen = true">
            <template #icon><Plus class="w-3.5 h-3.5" /></template>
            创建话题挑战赛
          </NButton>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500 font-medium">
                <th class="py-3 px-3">挑战赛名称与关联话题</th>
                <th class="py-3 px-3">活动周期</th>
                <th class="py-3 px-3">参与门槛</th>
                <th class="py-3 px-3">参与 / 投稿数</th>
                <th class="py-3 px-3">状态</th>
                <th class="py-3 px-3 text-right">发奖与名单</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="camp in adminOps.campaigns" :key="camp.id" class="hover:bg-slate-50/70">
                <td class="py-3 px-3">
                  <div class="font-bold text-slate-900">{{ camp.title }}</div>
                  <div class="text-[11px] text-blue-700 font-medium mt-0.5">
                    #{{ camp.topicName }} · {{ camp.rewardSummary }}
                  </div>
                </td>
                <td class="py-3 px-3 text-slate-600 tabular-nums whitespace-nowrap">
                  {{ camp.startAt }} ~ {{ camp.endAt }}
                </td>
                <td class="py-3 px-3 text-slate-600 tabular-nums">
                  Lv.{{ camp.minLevel }}+ · 历史发帖 ≥ {{ camp.minPostsCount }}
                </td>
                <td class="py-3 px-3 font-semibold text-slate-800 tabular-nums">
                  {{ camp.participantsCount }} 人 / {{ camp.submissionsCount }} 篇
                </td>
                <td class="py-3 px-3">
                  <span
                    class="font-semibold"
                    :class="camp.status === 'ONGOING' ? 'text-emerald-700' : camp.status === 'UPCOMING' ? 'text-amber-700' : 'text-slate-400'"
                  >
                    {{ camp.status === 'ONGOING' ? '进行中' : camp.status === 'UPCOMING' ? '预热中' : '已结束' }}
                  </span>
                </td>
                <td class="py-3 px-3 text-right space-x-2 whitespace-nowrap">
                  <NButton size="tiny" secondary @click="openAwardeeModal(camp)">
                    <template #icon><Award class="w-3 h-3" /></template>
                    名单 ({{ camp.awardees.length }})
                  </NButton>
                  <NButton size="tiny" type="primary" secondary @click="exportAwardeeCsv(camp)">
                    <template #icon><Download class="w-3 h-3" /></template>
                    导出 CSV
                  </NButton>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- ==================== 弹窗：资源位新建/编辑 ==================== -->
    <NModal
      v-model:show="isSlotModalOpen"
      preset="card"
      :title="editingSlotId ? '编辑运营资源位排期' : '新建运营资源位配置'"
      style="width: 560px; max-width: 95vw;"
    >
      <div class="space-y-3.5 text-xs">
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">资源位槽位</label>
            <NSelect
              v-model:value="slotForm.slotType"
              :options="Object.entries(slotTypeLabels).map(([k, v]) => ({ label: v, value: k }))"
            />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">定向人群包</label>
            <NSelect
              v-model:value="slotForm.targetSegment"
              :options="Object.entries(segmentLabels).map(([k, v]) => ({ label: v, value: k }))"
            />
          </div>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">资源位主标题 (必填)</label>
          <NInput v-model:value="slotForm.title" placeholder="例如：2026 极客文化节限时开启" />
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">副标题引导文案</label>
          <NInput v-model:value="slotForm.subtitle" placeholder="简述福利或核心亮点..." />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">跳转路由 (DeepLink / H5)</label>
            <NInput v-model:value="slotForm.jumpUrl" placeholder="/community?topic=技术突破" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">物料视觉渐变</label>
            <NSelect v-model:value="slotForm.coverGradient" :options="gradientPresets" />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">定时上线时间</label>
            <NInput v-model:value="slotForm.startAt" placeholder="YYYY-MM-DD HH:mm" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">定时下线时间</label>
            <NInput v-model:value="slotForm.endAt" placeholder="YYYY-MM-DD HH:mm" />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">展示优先级 (1 最高)</label>
            <NInputNumber v-model:value="slotForm.priority" :min="1" :max="99" class="w-full" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">初始投放状态</label>
            <NSelect
              v-model:value="slotForm.status"
              :options="[
                { label: '立即上线 (ONLINE)', value: 'ONLINE' },
                { label: '定时待发 (SCHEDULED)', value: 'SCHEDULED' },
                { label: '暂存下线 (OFFLINE)', value: 'OFFLINE' }
              ]"
            />
          </div>
        </div>
        <div class="pt-3 border-t border-slate-100 flex justify-end gap-2.5">
          <NButton size="small" @click="isSlotModalOpen = false">取消</NButton>
          <NButton size="small" type="primary" @click="handleSaveSlot">保存排期配置</NButton>
        </div>
      </div>
    </NModal>

    <!-- ==================== 弹窗：高危消息全员/定向推送二次确认 ==================== -->
    <NModal
      v-model:show="isReachConfirmOpen"
      preset="card"
      title="消息触达二次审批确认"
      style="width: 480px; max-width: 95vw;"
    >
      <div class="space-y-3.5 text-xs">
        <div class="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5">
          <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div class="space-y-1">
            <div class="font-bold">即将向目标人群下发不可撤回的触达通知</div>
            <div>
              通道：{{ reachForm.channel === 'SYSTEM_ANNOUNCEMENT' ? '全员系统公告' : '定向群体推送' }} ·
              目标：{{ segmentLabels[reachForm.targetSegment] }}
            </div>
          </div>
        </div>

        <div>
          <label class="font-semibold text-slate-700 block mb-1">
            发送审批事由 / 运营工单说明 <span class="text-rose-600">*</span>
          </label>
          <NInput
            v-model:value="reachDispatchReason"
            type="textarea"
            :rows="2"
            placeholder="请填写本次全员/定向触达的业务原因（必填，将记入操作审计快照）"
          />
        </div>

        <div class="pt-2 border-t border-slate-100 flex justify-end gap-2.5">
          <NButton size="small" @click="isReachConfirmOpen = false">取消返回</NButton>
          <NButton
            size="small"
            type="primary"
            :loading="isDispatching"
            @click="handleConfirmDispatchReach"
          >
            确认下发并记录审计
          </NButton>
        </div>
      </div>
    </NModal>

    <!-- ==================== 弹窗：创建官方话题挑战赛 ==================== -->
    <NModal
      v-model:show="isCampaignModalOpen"
      preset="card"
      title="创建官方征文 / 话题挑战赛"
      style="width: 520px; max-width: 95vw;"
    >
      <div class="space-y-3.5 text-xs">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">活动名称 (必填)</label>
          <NInput v-model:value="campaignForm.title" placeholder="例如：2026 岁末架构复盘征文赛" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">关联核心话题</label>
            <NSelect
              v-model:value="campaignForm.topicName"
              :options="adminOps.topics.map(t => ({ label: `#${t.name}`, value: t.name }))"
            />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">活动状态</label>
            <NSelect
              v-model:value="campaignForm.status"
              :options="[
                { label: '进行中 (ONGOING)', value: 'ONGOING' },
                { label: '即将开启 (UPCOMING)', value: 'UPCOMING' }
              ]"
            />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">开始日期</label>
            <NInput v-model:value="campaignForm.startAt" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">结束日期</label>
            <NInput v-model:value="campaignForm.endAt" />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">最低等级门槛 (Lv.)</label>
            <NInputNumber v-model:value="campaignForm.minLevel" :min="1" :max="10" class="w-full" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">最低历史发帖要求</label>
            <NInputNumber v-model:value="campaignForm.minPostsCount" :min="0" :max="50" class="w-full" />
          </div>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">奖励激励方案说明</label>
          <NInput v-model:value="campaignForm.rewardSummary" type="textarea" :rows="2" />
        </div>
        <div class="pt-3 border-t border-slate-100 flex justify-end gap-2.5">
          <NButton size="small" @click="isCampaignModalOpen = false">取消</NButton>
          <NButton size="small" type="primary" @click="handleCreateCampaign">确认创建活动</NButton>
        </div>
      </div>
    </NModal>

    <!-- ==================== 弹窗：获奖发奖名单预览与导出 ==================== -->
    <NModal
      v-model:show="isAwardeeModalOpen"
      preset="card"
      title="官方活动拟发奖名单核对"
      style="width: 600px; max-width: 95vw;"
    >
      <div v-if="activeAwardeeCampaign" class="space-y-4 text-xs">
        <div class="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200">
          <div>
            <div class="font-bold text-slate-900">{{ activeAwardeeCampaign.title }}</div>
            <div class="text-[11px] text-slate-500 mt-0.5">
              关联话题：#{{ activeAwardeeCampaign.topicName }} · 获奖人数 {{ activeAwardeeCampaign.awardees.length }} 人
            </div>
          </div>
          <NButton type="primary" size="tiny" @click="exportAwardeeCsv(activeAwardeeCampaign)">
            <template #icon><Download class="w-3 h-3" /></template>
            导出 CSV 名单
          </NButton>
        </div>

        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-slate-200 text-slate-500">
              <th class="py-2 px-2">工号</th>
              <th class="py-2 px-2">姓名</th>
              <th class="py-2 px-2">部门</th>
              <th class="py-2 px-2">所获奖项</th>
              <th class="py-2 px-2 text-right">奖励积分</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="aw in activeAwardeeCampaign.awardees" :key="aw.empNo">
              <td class="py-2.5 px-2 font-mono text-slate-500">{{ aw.empNo }}</td>
              <td class="py-2.5 px-2 font-semibold text-slate-900">{{ aw.name }}</td>
              <td class="py-2.5 px-2 text-slate-600">{{ aw.department }}</td>
              <td class="py-2.5 px-2 text-blue-700 font-medium">{{ aw.prize }}</td>
              <td class="py-2.5 px-2 text-right font-bold text-emerald-700 tabular-nums">+{{ aw.points }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </NModal>
  </div>
</template>
