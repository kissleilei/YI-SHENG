<script setup lang="ts">
import { computed } from 'vue';
import { useTimeFormat } from '@/composables/useTimeFormat';
import { useRouter } from 'vue-router';
import { NDrawer, NDrawerContent, NButton } from 'naive-ui';
import { useAdminOpsStore } from '@/stores/adminOps';
import { useIamStore } from '@/stores/iam';
import {
  Fingerprint,
  Award,
  ShieldAlert,
  ArrowUpRight,
  Clock
} from 'lucide-vue-next';

const { smartTime } = useTimeFormat();
const router = useRouter();
const adminOps = useAdminOpsStore();
const iamStore = useIamStore();

const isVisible = computed({
  get: () => Boolean(adminOps.quickInspectUserId),
  set: (v: boolean) => {
    if (!v) adminOps.closeUserInspector();
  }
});

const member = computed(() =>
  iamStore.members.find(m => m.id === adminOps.quickInspectUserId) || null
);

const gov = computed(() =>
  member.value ? adminOps.getUserGov(member.value.id) : null
);

function certLabel(cert: string) {
  if (cert === 'QUALITY_CREATOR') return '优质创作者认证';
  if (cert === 'MODERATOR') return '社区版主 / 导师';
  if (cert === 'OFFICIAL_OPS') return '官方文化运营';
  return '普通成员';
}

function jumpToUsersCenter() {
  if (!member.value) return;
  const q = member.value.name;
  adminOps.closeUserInspector();
  router.push({ path: '/admin/users', query: { q } });
}
</script>

<template>
  <NDrawer v-model:show="isVisible" :width="460" placement="right">
    <NDrawerContent v-if="member && gov" :title="`用户 360° 风控速查 · ${member.name}`" closable>
      <div class="space-y-4 text-xs">
        <!-- 头部身份摘要 -->
        <div class="p-4 rounded-xl bg-slate-900 text-white flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <img
              :src="member.avatar"
              :alt="member.name"
              class="w-11 h-11 rounded-full border border-white/20 object-cover shrink-0"
            />
            <div class="min-w-0">
              <div class="text-sm font-bold truncate">
                {{ member.name }}
                <span class="font-mono text-[11px] font-normal text-slate-300 ml-1">{{ member.empNo }}</span>
              </div>
              <div class="text-[11px] text-slate-300 truncate">{{ member.department }} · {{ member.jobTitle }}</div>
            </div>
          </div>

          <div class="text-right tabular-nums shrink-0">
            <div class="text-[10px] text-slate-400">社区信用分</div>
            <div
              class="text-xl font-bold"
              :class="gov.creditScore < 85 ? 'text-rose-300' : 'text-amber-300'"
            >
              {{ gov.creditScore }}
            </div>
          </div>
        </div>

        <!-- 状态与风控指标 -->
        <div class="grid grid-cols-3 gap-2.5 tabular-nums">
          <div class="p-3 rounded-lg border border-slate-200 bg-slate-50">
            <span class="text-[10px] text-slate-500 block">账号状态</span>
            <strong
              class="text-xs mt-0.5 block"
              :class="gov.accountStatus === 'ACTIVE' ? 'text-emerald-700' : gov.accountStatus === 'MUTED' ? 'text-amber-700' : 'text-rose-600'"
            >
              {{ gov.accountStatus === 'ACTIVE' ? '正常' : gov.accountStatus === 'MUTED' ? '限流/禁言' : '已封号' }}
            </strong>
          </div>
          <div class="p-3 rounded-lg border border-slate-200 bg-slate-50">
            <span class="text-[10px] text-slate-500 block">设备风险分</span>
            <strong
              class="text-xs mt-0.5 block"
              :class="gov.riskScore >= 40 ? 'text-rose-600' : 'text-slate-900'"
            >
              {{ gov.riskScore }} / 100
            </strong>
          </div>
          <div class="p-3 rounded-lg border border-slate-200 bg-slate-50">
            <span class="text-[10px] text-slate-500 block">历史被举报</span>
            <strong
              class="text-xs mt-0.5 block"
              :class="gov.reportsReceived > 0 ? 'text-rose-600' : 'text-slate-900'"
            >
              {{ gov.reportsReceived }} 次
            </strong>
          </div>
        </div>

        <!-- 设备指纹与 IP -->
        <div class="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
          <div class="font-bold text-slate-900 flex items-center gap-1.5">
            <Fingerprint class="w-4 h-4 text-blue-700" />
            <span>设备与 IP 风控指纹</span>
          </div>
          <div class="font-mono text-[11px] text-slate-700">硬件指纹：{{ gov.deviceFingerprint }}</div>
          <div class="font-mono text-[11px] text-slate-700">最近登录 IP：{{ gov.lastLoginIp }}</div>
          <div class="text-[11px] text-slate-500">近期设备：{{ gov.recentDevices.join(' · ') }}</div>
        </div>

        <!-- 认证与人群标签 -->
        <div class="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
          <div class="font-bold text-slate-900 flex items-center gap-1.5">
            <Award class="w-4 h-4 text-amber-600" />
            <span>官方认证与人群分层</span>
          </div>
          <div class="text-blue-700 font-semibold">{{ certLabel(gov.certification) }}</div>
          <div class="text-slate-600">分层标签：{{ gov.tags.join(' / ') }}</div>
          <div class="text-slate-500 tabular-nums">
            社区产能：发帖 {{ gov.postsCount }} 篇 · 评论 {{ gov.commentsCount }} 条
          </div>
        </div>

        <!-- 历史违规与处罚明细 -->
        <div class="space-y-2">
          <div class="font-bold text-slate-900 flex items-center gap-1.5">
            <ShieldAlert class="w-4 h-4 text-rose-600" />
            <span>历史违规与处罚记录 ({{ gov.penalties.length }})</span>
          </div>

          <div v-if="gov.penalties.length === 0" class="p-3.5 rounded-lg bg-slate-50 text-slate-400 text-center">
            该成员历史合规表现良好，无处罚记录
          </div>

          <div
            v-for="pen in gov.penalties"
            :key="pen.id"
            class="p-3 rounded-lg border border-slate-200 space-y-1"
          >
            <div class="flex items-center justify-between">
              <span class="font-semibold text-slate-900">{{ pen.label }}</span>
              <span class="text-[11px] font-semibold" :class="pen.active ? 'text-rose-600' : 'text-slate-400'">
                {{ pen.active ? '生效中' : '已解除' }}
              </span>
            </div>
            <p class="text-[11px] text-slate-600">{{ pen.reason }}</p>
            <div class="text-[10px] text-slate-400 flex items-center justify-between pt-0.5 tabular-nums">
              <span>执行人：{{ pen.operator }} · 信用 -{{ pen.creditDeducted }}</span>
              <span class="inline-flex items-center gap-1"><Clock class="w-3 h-3" />{{ smartTime(pen.createdAt) }}</span>
            </div>
          </div>
        </div>

        <div class="pt-2 border-t border-slate-100 flex justify-end">
          <NButton type="primary" size="small" @click="jumpToUsersCenter">
            <template #icon><ArrowUpRight class="w-3.5 h-3.5" /></template>
            进入用户治理页执行处罚 / 调标
          </NButton>
        </div>
      </div>
    </NDrawerContent>
  </NDrawer>
</template>
