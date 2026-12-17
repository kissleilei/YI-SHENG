<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { NButton, NInput, NInputNumber, NSelect, NSwitch, NModal, NEmpty, useMessage } from 'naive-ui';
import { useIamStore } from '@/stores/iam';
import { useFeedStore } from '@/stores/feed';
import { cultureApi } from '@/services/api';
import { useRealUserStats } from '@/composables/useRealUserStats';
import { useAdminOpsStore } from '@/stores/adminOps';
import type { OrgMember } from '@/types';
import type { CertificationType, PenaltyRecord } from '@/types/adminOps';
import {
  Search,
  Eye,
  Tag,
  ShieldAlert,
  Fingerprint,
  Award,
  AlertTriangle,
  CheckCircle2,
  XCircle
} from 'lucide-vue-next';

const route = useRoute();
const message = useMessage();
const iamStore = useIamStore();
const adminOps = useAdminOpsStore();
const feedStore = useFeedStore();

// ===== 真实社区统计（2026-12-17：不再用 adminOps 里编造的假数字）=====
const realPosts = computed(() => feedStore.posts as any[]);
const realComments = ref<Record<string, any[]>>({});
const loadRealStats = async () => {
  try {
    if (!feedStore.posts.length) await feedStore.loadPosts('全部');
    const map: Record<string, any[]> = {};
    for (const p of feedStore.posts) {
      const cs = await cultureApi.getComments(p.id);
      if (cs?.length) map[p.id] = cs;
    }
    realComments.value = map;
  } catch { /* 加载失败保持空，不编造 */ }
};
void loadRealStats();
const { getStats: getRealStats } = useRealUserStats(realPosts, realComments);
// 未采集哨兵显示「—」
const dash = (v: number) => v < 0 ? '—' : String(v);

const activeTab = ref<'USERS' | 'APPEALS' | 'EXP_RULES'>('USERS');
const searchQuery = ref(typeof route.query.q === 'string' ? route.query.q : '');
const filterSegmentTag = ref('ALL');
const filterAccountStatus = ref<'ALL' | 'ACTIVE' | 'MUTED' | 'BANNED'>('ALL');
const currentPage = ref(1);
const pageSize = 6;

watch(
  () => route.query.q,
  val => {
    if (typeof val === 'string') {
      searchQuery.value = val;
    }
  }
);

// 360° 全貌档案弹窗
const activeProfileMember = ref<OrgMember | null>(null);

// 标签与认证编辑弹窗
const tagTargetMember = ref<OrgMember | null>(null);
const editTagsList = ref<string[]>([]);
const editCertification = ref<CertificationType>('NONE');

// 阶梯处罚二次确认弹窗
const penaltyTargetMember = ref<OrgMember | null>(null);
const penaltyType = ref<PenaltyRecord['type']>('MUTE_1D');
const penaltyReason = ref('');
const penaltyCreditDeduct = ref(10);

// 申诉处理弹窗
const activeAppealId = ref<string | null>(null);
const appealDecision = ref<'APPROVED' | 'REJECTED'>('APPROVED');
const appealReviewNote = ref('');

const availableTagsOptions = [
  { label: 'KOL', value: 'KOL' },
  { label: '优质创作者', value: '优质创作者' },
  { label: '高活跃水友', value: '高活跃水友' },
  { label: '架构导师', value: '架构导师' },
  { label: '官方运营', value: '官方运营' },
  { label: '新锐观察', value: '新锐观察' },
  { label: '羊毛党嫌疑', value: '羊毛党嫌疑' }
];

const filteredMembers = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return iamStore.members.filter(m => {
    const gov = adminOps.getUserGov(m.id);
    if (filterAccountStatus.value !== 'ALL' && gov.accountStatus !== filterAccountStatus.value) return false;
    if (filterSegmentTag.value !== 'ALL' && !gov.tags.includes(filterSegmentTag.value)) return false;
    if (q) {
      return (
        m.name.toLowerCase().includes(q) ||
        m.empNo.toLowerCase().includes(q) ||
        m.department.toLowerCase().includes(q) ||
        gov.deviceFingerprint.toLowerCase().includes(q)
      );
    }
    return true;
  });
});

const totalPages = computed(() => Math.max(1, Math.ceil(filteredMembers.value.length / pageSize)));
const pagedMembers = computed(() => {
  const start = (currentPage.value - 1) * pageSize;
  return filteredMembers.value.slice(start, start + pageSize);
});

function openTagCertModal(member: OrgMember) {
  const gov = adminOps.getUserGov(member.id);
  tagTargetMember.value = member;
  editTagsList.value = [...gov.tags];
  editCertification.value = gov.certification;
}

function handleSaveTagsCert() {
  if (!tagTargetMember.value) return;
  adminOps.updateUserTagsAndCert(
    tagTargetMember.value.id,
    editTagsList.value,
    editCertification.value,
    tagTargetMember.value.name
  );
  message.success(`已更新「${tagTargetMember.value.name}」的人群分层标签与官方认证`);
  tagTargetMember.value = null;
}

function openPenaltyModal(member: OrgMember) {
  penaltyTargetMember.value = member;
  penaltyType.value = 'MUTE_1D';
  penaltyReason.value = '';
  penaltyCreditDeduct.value = 10;
}

function handleConfirmPenalty() {
  if (!penaltyTargetMember.value) return;
  if (!penaltyReason.value.trim()) {
    message.warning('执行禁言或封号处罚必须填写合规原因');
    return;
  }
  adminOps.applyUserPenalty({
    userId: penaltyTargetMember.value.id,
    userName: penaltyTargetMember.value.name,
    type: penaltyType.value,
    reason: penaltyReason.value.trim(),
    creditDeducted: penaltyCreditDeduct.value
  });
  message.success(`已对「${penaltyTargetMember.value.name}」执行阶梯处罚并记入安全审计`);
  penaltyTargetMember.value = null;
}

function openAppealDecisionModal(appealId: string, decision: 'APPROVED' | 'REJECTED') {
  activeAppealId.value = appealId;
  appealDecision.value = decision;
  appealReviewNote.value = decision === 'APPROVED' ? '复核确认无恶意刷量行为，予以降级解除并恢复信用分' : '';
}

function handleConfirmAppeal() {
  if (!activeAppealId.value) return;
  if (!appealReviewNote.value.trim()) {
    message.warning('请填写申诉复核意见');
    return;
  }
  adminOps.resolveUserAppeal(activeAppealId.value, appealDecision.value, appealReviewNote.value.trim());
  message.success(appealDecision.value === 'APPROVED' ? '申诉已通过并解封账号' : '已驳回解封申诉');
  activeAppealId.value = null;
}

function certLabel(cert: CertificationType) {
  switch (cert) {
    case 'QUALITY_CREATOR': return '优质创作者认证';
    case 'MODERATOR': return '社区版主 / 导师';
    case 'OFFICIAL_OPS': return '官方运营认证';
    default: return '未认证';
  }
}
</script>

<template>
  <div class="space-y-5">
    <!-- 顶部栏 -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h1 class="text-lg font-bold text-slate-900 tracking-tight">用户与创作者治理体系</h1>
        <p class="text-xs text-slate-500 mt-0.5">
          用户 360° 行为轨迹、设备 IP 指纹风控、人群标签分层、官方认证及阶梯处罚申诉
        </p>
      </div>

      <div class="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200/80 text-xs self-start sm:self-auto">
        <button
          type="button"
          @click="activeTab = 'USERS'"
          class="px-3.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap"
          :class="activeTab === 'USERS' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
        >
          用户全貌与分层 ({{ filteredMembers.length }})
        </button>
        <button
          type="button"
          @click="activeTab = 'APPEALS'"
          class="px-3.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap"
          :class="activeTab === 'APPEALS' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
        >
          解封申诉记录 ({{ adminOps.pendingAppealCount }} 待审)
        </button>
        <button
          type="button"
          @click="activeTab = 'EXP_RULES'"
          class="px-3.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap"
          :class="activeTab === 'EXP_RULES' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
        >
          成长经验值规则
        </button>
      </div>
    </div>

    <!-- Tab 1: 用户全貌与分层列表 -->
    <template v-if="activeTab === 'USERS'">
      <div class="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2.5">
          <NInput
            v-model:value="searchQuery"
            size="small"
            clearable
            placeholder="检索姓名、工号、部门或设备指纹..."
            style="width: 240px;"
          >
            <template #prefix><Search class="w-3.5 h-3.5 text-slate-400" /></template>
          </NInput>

          <NSelect
            v-model:value="filterSegmentTag"
            size="small"
            style="width: 160px;"
            :options="[{ label: '全部人群标签', value: 'ALL' }, ...availableTagsOptions]"
          />

          <NSelect
            v-model:value="filterAccountStatus"
            size="small"
            style="width: 140px;"
            :options="[
              { label: '全部账号状态', value: 'ALL' },
              { label: '正常 ACTIVE', value: 'ACTIVE' },
              { label: '禁言限流 MUTED', value: 'MUTED' },
              { label: '已封号 BANNED', value: 'BANNED' }
            ]"
          />
        </div>

        <span class="text-xs text-slate-500 tabular-nums">
          当前命中人群包：<strong class="text-slate-900">{{ filteredMembers.length }}</strong> 人
        </span>
      </div>

      <div v-if="pagedMembers.length === 0" class="bg-white rounded-xl border border-slate-200 py-14">
        <NEmpty description="未找到符合条件的用户档案" />
      </div>

      <div v-else class="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th class="px-5 py-2.5 font-semibold">用户身份</th>
                <th class="px-5 py-2.5 font-semibold">状态与信用分</th>
                <th class="px-5 py-2.5 font-semibold">分层标签与官方认证</th>
                <th class="px-5 py-2.5 font-semibold">设备指纹与风控分</th>
                <th class="px-5 py-2.5 font-semibold text-right">发帖 / 评论 / 被举报</th>
                <th class="px-5 py-2.5 font-semibold text-right">治理操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="m in pagedMembers" :key="m.id" class="hover:bg-slate-50/70 transition-colors">
                <td class="px-5 py-3">
                  <div class="flex items-center gap-2.5">
                    <img :src="m.avatar" :alt="m.name" class="w-8 h-8 rounded-full border border-slate-200 object-cover shrink-0" />
                    <div>
                      <div class="font-bold text-slate-900">{{ m.name }} <span class="font-mono text-[11px] font-normal text-slate-400">{{ m.empNo }}</span></div>
                      <div class="text-[11px] text-slate-500">{{ m.department }}</div>
                    </div>
                  </div>
                </td>

                <td class="px-5 py-3 space-y-0.5 tabular-nums">
                  <div
                    class="font-semibold"
                    :class="{
                      'text-emerald-700': adminOps.getUserGov(m.id).accountStatus === 'ACTIVE',
                      'text-amber-700': adminOps.getUserGov(m.id).accountStatus === 'MUTED',
                      'text-rose-600': adminOps.getUserGov(m.id).accountStatus === 'BANNED'
                    }"
                  >
                    {{
                      adminOps.getUserGov(m.id).accountStatus === 'ACTIVE'
                        ? '正常'
                        : adminOps.getUserGov(m.id).accountStatus === 'MUTED'
                          ? '禁言/限流中'
                          : '已封号'
                    }}
                  </div>
                  <div class="text-[11px] text-slate-500">信用分 {{ dash(adminOps.getUserGov(m.id).creditScore) }}<template v-if="adminOps.getUserGov(m.id).creditScore >= 0"> / 100</template><span v-else class="text-slate-400">（平台未采集）</span></div>
                </td>

                <td class="px-5 py-3 space-y-1">
                  <div class="text-[11px] font-semibold text-blue-700">
                    {{ certLabel(adminOps.getUserGov(m.id).certification) }}
                  </div>
                  <div class="text-[11px] text-slate-600">
                    {{ adminOps.getUserGov(m.id).tags.join(' · ') }}
                  </div>
                </td>

                <td class="px-5 py-3 font-mono text-[11px] space-y-0.5 tabular-nums">
                  <div class="text-slate-400">{{ adminOps.getUserGov(m.id).deviceFingerprint || '未采集' }}</div>
                  <div class="text-slate-400" :class="adminOps.getUserGov(m.id).riskScore >= 40 ? 'text-rose-600 font-semibold' : ''">
                    <template v-if="adminOps.getUserGov(m.id).lastLoginIp || adminOps.getUserGov(m.id).riskScore >= 0">
                      IP {{ adminOps.getUserGov(m.id).lastLoginIp || '—' }} · 风险 {{ adminOps.getUserGov(m.id).riskScore >= 0 ? adminOps.getUserGov(m.id).riskScore : '—' }}
                    </template>
                    <template v-else>IP / 风险：未采集</template>
                  </div>
                </td>

                <td class="px-5 py-3 text-right tabular-nums text-slate-700">
                  {{ getRealStats(m.id).posts }} /
                  {{ getRealStats(m.id).comments }} /
                  <span class="text-slate-400" title="平台未采集举报数据">
                    —
                  </span>
                </td>

                <td class="px-5 py-3 text-right whitespace-nowrap">
                  <div class="inline-flex items-center gap-1.5">
                    <NButton size="tiny" @click="activeProfileMember = m">
                      <template #icon><Eye class="w-3.5 h-3.5" /></template>
                      全貌
                    </NButton>
                    <NButton size="tiny" secondary type="primary" @click="openTagCertModal(m)">
                      <template #icon><Tag class="w-3.5 h-3.5" /></template>
                      标签/认证
                    </NButton>
                    <NButton size="tiny" secondary type="error" @click="openPenaltyModal(m)">
                      <template #icon><ShieldAlert class="w-3.5 h-3.5" /></template>
                      阶梯处罚
                    </NButton>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
          <span class="tabular-nums">共 {{ filteredMembers.length }} 人 · 第 {{ currentPage }} / {{ totalPages }} 页</span>
          <div class="flex items-center gap-2">
            <NButton size="tiny" :disabled="currentPage <= 1" @click="currentPage--">上一页</NButton>
            <NButton size="tiny" :disabled="currentPage >= totalPages" @click="currentPage++">下一页</NButton>
          </div>
        </div>
      </div>
    </template>

    <!-- Tab 2: 解封申诉审核记录 -->
    <template v-else-if="activeTab === 'APPEALS'">
      <div v-if="adminOps.appeals.length === 0" class="bg-white rounded-xl border border-slate-200 py-14">
        <NEmpty description="暂无用户处罚申诉记录" />
      </div>

      <div v-else class="space-y-3">
        <div
          v-for="apl in adminOps.appeals"
          :key="apl.id"
          class="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs"
        >
          <div class="space-y-1.5 max-w-2xl">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-bold text-slate-900">{{ apl.userName }}</span>
              <span class="text-slate-300">·</span>
              <span class="text-amber-700 font-semibold">申诉处罚项：{{ apl.penaltyLabel }}</span>
              <span class="text-slate-300">·</span>
              <span class="text-slate-400 tabular-nums">{{ apl.submittedAt }}</span>
            </div>
            <p class="text-slate-700 leading-relaxed">申诉理由：{{ apl.appealReason }}</p>
            <div v-if="apl.reviewNote" class="text-[11px] text-slate-500">
              复核意见 ({{ apl.reviewedBy }})：{{ apl.reviewNote }}
            </div>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <template v-if="apl.status === 'PENDING'">
              <NButton size="small" type="success" @click="openAppealDecisionModal(apl.id, 'APPROVED')">
                <template #icon><CheckCircle2 class="w-4 h-4" /></template>
                通过并解封
              </NButton>
              <NButton size="small" type="error" secondary @click="openAppealDecisionModal(apl.id, 'REJECTED')">
                <template #icon><XCircle class="w-4 h-4" /></template>
                驳回申诉
              </NButton>
            </template>
            <span
              v-else
              class="font-semibold"
              :class="apl.status === 'APPROVED' ? 'text-emerald-700' : 'text-rose-600'"
            >
              {{ apl.status === 'APPROVED' ? '已同意解封' : '已驳回' }}
            </span>
          </div>
        </div>
      </div>
    </template>

    <!-- Tab 3: 用户成长经验值规则配置 -->
    <template v-else>
      <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-100">
          <h2 class="text-sm font-bold text-slate-900">成长等级经验值 (EXP) 获取规则配置</h2>
          <p class="text-[11px] text-slate-500 mt-0.5">控制社区核心正向行为的经验加成与每日防刷上限</p>
        </div>

        <div class="divide-y divide-slate-100 text-xs">
          <div
            v-for="rule in adminOps.expRules"
            :key="rule.id"
            class="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4"
          >
            <div class="font-semibold text-slate-900 min-w-[220px]">{{ rule.actionName }}</div>
            <div class="flex items-center gap-4">
              <div class="flex items-center gap-2">
                <span class="text-slate-500">单次 EXP</span>
                <NInputNumber
                  :value="rule.expDelta"
                  size="tiny"
                  :min="0"
                  :max="500"
                  style="width: 90px;"
                  @update:value="v => adminOps.updateExpRule(rule.id, { expDelta: Number(v || 0) })"
                />
              </div>
              <div class="flex items-center gap-2">
                <span class="text-slate-500">每日上限</span>
                <NInputNumber
                  :value="rule.dailyCap"
                  size="tiny"
                  :min="0"
                  :max="1000"
                  style="width: 90px;"
                  @update:value="v => adminOps.updateExpRule(rule.id, { dailyCap: Number(v || 0) })"
                />
              </div>
              <NSwitch
                :value="rule.enabled"
                size="small"
                @update:value="v => adminOps.updateExpRule(rule.id, { enabled: v })"
              />
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- 用户 360° 全貌视图 Modal -->
    <NModal
      :show="Boolean(activeProfileMember)"
      @update:show="v => { if (!v) activeProfileMember = null; }"
      preset="card"
      title="用户全貌档案与风控指纹"
      style="width: 600px; max-width: 95vw;"
    >
      <div v-if="activeProfileMember" class="space-y-4 text-xs">
        <div class="p-4 rounded-xl bg-slate-900 text-white flex items-center justify-between gap-4">
          <div class="flex items-center gap-3">
            <img :src="activeProfileMember.avatar" :alt="activeProfileMember.name" class="w-12 h-12 rounded-full border-2 border-white/20 object-cover" />
            <div>
              <div class="text-sm font-bold">{{ activeProfileMember.name }} ({{ activeProfileMember.empNo }})</div>
              <div class="text-[11px] text-slate-300">{{ activeProfileMember.deptPath }} · {{ activeProfileMember.jobTitle }}</div>
            </div>
          </div>
          <div class="text-right tabular-nums">
            <div class="text-[11px] text-slate-400">社区信用分</div>
            <div class="text-2xl font-bold text-amber-300">
              {{ dash(adminOps.getUserGov(activeProfileMember.id).creditScore) }}
            </div>
            <div v-if="adminOps.getUserGov(activeProfileMember.id).creditScore < 0" class="text-[10px] text-slate-400">平台未采集</div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
            <div class="font-bold text-slate-900 flex items-center gap-1.5">
              <Fingerprint class="w-4 h-4 text-blue-700" />
              设备与 IP 风控指纹
            </div>
            <div class="font-mono text-[11px] text-slate-500">
              指纹：{{ adminOps.getUserGov(activeProfileMember.id).deviceFingerprint || '未采集' }}
            </div>
            <div class="font-mono text-[11px] text-slate-500">
              最近 IP：{{ adminOps.getUserGov(activeProfileMember.id).lastLoginIp || '未采集' }}
            </div>
            <div class="text-[11px] text-slate-400">
              历史设备：{{ adminOps.getUserGov(activeProfileMember.id).recentDevices.length ? adminOps.getUserGov(activeProfileMember.id).recentDevices.join(' / ') : '未采集' }}
            </div>
            <div class="text-[10px] text-amber-700 bg-amber-50 rounded px-2 py-1">平台未接入设备指纹 / IP / 风控采集，以上数据仅在管理员手动录入后显示</div>
          </div>

          <div class="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
            <div class="font-bold text-slate-900 flex items-center gap-1.5">
              <Award class="w-4 h-4 text-amber-600" />
              社区轨迹与分层标签
            </div>
            <div class="text-slate-700 tabular-nums">
              发帖 {{ getRealStats(activeProfileMember.id).posts }} · 评论 {{ getRealStats(activeProfileMember.id).comments }} · 被举报 —（未采集）
            </div>
            <div class="text-blue-700 font-semibold">
              {{ certLabel(adminOps.getUserGov(activeProfileMember.id).certification) }}
            </div>
            <div class="text-slate-500">
              标签：{{ adminOps.getUserGov(activeProfileMember.id).tags.join('、') }}
            </div>
          </div>
        </div>

        <div class="space-y-2">
          <div class="font-bold text-slate-900">历史处罚与限流记录</div>
          <div v-if="adminOps.getUserGov(activeProfileMember.id).penalties.length === 0" class="p-3 rounded-lg bg-slate-50 text-slate-400 text-center">
            信用记录良好，暂无违规处罚记录
          </div>
          <div
            v-for="pen in adminOps.getUserGov(activeProfileMember.id).penalties"
            :key="pen.id"
            class="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-3"
          >
            <div>
              <div class="font-semibold text-slate-900">{{ pen.label }}</div>
              <div class="text-[11px] text-slate-500">{{ pen.reason }} · 操作人 {{ pen.operator }}</div>
            </div>
            <span class="text-[11px] font-semibold" :class="pen.active ? 'text-rose-600' : 'text-slate-400'">
              {{ pen.active ? '生效中' : '已失效' }}
            </span>
          </div>
        </div>
      </div>
    </NModal>

    <!-- 标签与官方认证 Modal -->
    <NModal
      :show="Boolean(tagTargetMember)"
      @update:show="v => { if (!v) tagTargetMember = null; }"
      preset="card"
      title="调整用户分层标签与官方认证"
      style="width: 460px; max-width: 95vw;"
    >
      <div v-if="tagTargetMember" class="space-y-4 text-xs">
        <div>
          操作对象：<strong>{{ tagTargetMember.name }}</strong> ({{ tagTargetMember.department }})
        </div>
        <div class="space-y-1.5">
          <label class="font-semibold text-slate-800 block">分层运营标签（多选，用于精准推送）</label>
          <NSelect v-model:value="editTagsList" multiple size="small" :options="availableTagsOptions" />
        </div>
        <div class="space-y-1.5">
          <label class="font-semibold text-slate-800 block">官方身份认证标识</label>
          <NSelect
            v-model:value="editCertification"
            size="small"
            :options="[
              { label: '无特殊认证', value: 'NONE' },
              { label: '优质创作者认证', value: 'QUALITY_CREATOR' },
              { label: '社区版主 / 领域导师', value: 'MODERATOR' },
              { label: '官方文化运营认证', value: 'OFFICIAL_OPS' }
            ]"
          />
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <NButton size="small" @click="tagTargetMember = null">取消</NButton>
          <NButton size="small" type="primary" @click="handleSaveTagsCert">保存认证与标签</NButton>
        </div>
      </div>
    </NModal>

    <!-- 阶梯式处罚高危二次确认 Modal -->
    <NModal
      :show="Boolean(penaltyTargetMember)"
      @update:show="v => { if (!v) penaltyTargetMember = null; }"
      preset="card"
      title="高危操作确认：阶梯式违规处罚"
      style="width: 460px; max-width: 95vw;"
    >
      <div v-if="penaltyTargetMember" class="space-y-4 text-xs">
        <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2 text-rose-800">
          <AlertTriangle class="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            即将对成员 <strong>{{ penaltyTargetMember.name }}</strong> ({{ penaltyTargetMember.empNo }}) 下达处罚指令，立即生效并记录不可篡改审计快照。
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="font-semibold text-slate-800 block">选择处罚阶梯</label>
          <NSelect
            v-model:value="penaltyType"
            size="small"
            :options="[
              { label: '禁言 1 天（24小时自动恢复）', value: 'MUTE_1D' },
              { label: '禁言 7 天（中等违规）', value: 'MUTE_7D' },
              { label: '限制发帖 72 小时', value: 'LIMIT_POST' },
              { label: '永久禁言并封号', value: 'MUTE_PERM' },
              { label: '封禁设备硬件指纹', value: 'BAN_DEVICE' }
            ]"
          />
        </div>

        <div class="space-y-1.5">
          <label class="font-semibold text-slate-800 block">扣除信用分</label>
          <NInputNumber v-model:value="penaltyCreditDeduct" size="small" :min="0" :max="100" class="w-full" />
        </div>

        <div class="space-y-1.5">
          <label class="font-semibold text-slate-800 block">
            处罚依据与原因 <span class="text-rose-600">*（必填）</span>
          </label>
          <NInput v-model:value="penaltyReason" type="textarea" :rows="3" placeholder="请详细写明触发风控或人工处罚的违规事实..." />
        </div>

        <div class="flex justify-end gap-2">
          <NButton size="small" @click="penaltyTargetMember = null">取消</NButton>
          <NButton size="small" type="error" @click="handleConfirmPenalty">确认下达处罚</NButton>
        </div>
      </div>
    </NModal>

    <!-- 申诉复核 Modal -->
    <NModal
      :show="Boolean(activeAppealId)"
      @update:show="v => { if (!v) activeAppealId = null; }"
      preset="card"
      :title="appealDecision === 'APPROVED' ? '确认通过申诉并解封' : '确认驳回解封申诉'"
      style="width: 440px; max-width: 95vw;"
    >
      <div class="space-y-3.5 text-xs">
        <div class="space-y-1">
          <label class="font-semibold text-slate-800 block">复核意见 <span class="text-rose-600">*（必填）</span></label>
          <NInput v-model:value="appealReviewNote" type="textarea" :rows="3" placeholder="向申诉人反馈核查结论" />
        </div>
        <div class="flex justify-end gap-2">
          <NButton size="small" @click="activeAppealId = null">取消</NButton>
          <NButton size="small" :type="appealDecision === 'APPROVED' ? 'success' : 'error'" @click="handleConfirmAppeal">
            提交复核结论
          </NButton>
        </div>
      </div>
    </NModal>
  </div>
</template>
