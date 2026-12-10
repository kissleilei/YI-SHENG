<script setup lang="ts">
/**
 * 管理员账号管理面板（2026-12-04）
 * 一人一密，JSON 持久化，密码 scrypt 加盐哈希不存明文。
 * 只由超级管理员操作，token 从 user store 内存取。
 */
import { ref, onMounted } from 'vue';
import { NButton, NInput, NSelect, NTag, useMessage } from 'naive-ui';
import { ShieldCheck, Users, KeyRound, Plus, Trash2 } from 'lucide-vue-next';
import { useUserStore } from '@/stores/user';

interface AdminAccount {
  id: string;
  username: string;
  displayName: string;
  employeeNo: string;
  role: string;
  enabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  passwordChangedAt: string | null;
}

const message = useMessage();
const userStore = useUserStore();
const accounts = ref<AdminAccount[]>([]);
const loading = ref(false);
const showCreate = ref(false);
const newAccount = ref({ username: '', password: '', displayName: '', role: 'EMPLOYEE', employeeNo: '' });
// 2026-12-10：与后台职级体系对齐（总监/经理/主管/员工），选项必须是后端认得的角色
const roleOptions = [
  { label: '超级管理员（全权）', value: 'SUPER_ADMIN' },
  { label: '部门负责人', value: 'DEPT_HEAD' },
  { label: '业务骨干 / 专员', value: 'STAFF_CORE' },
  { label: '文化内容运营', value: 'CONTENT_OPS' },
  { label: '活动与福利运营', value: 'ACTIVITY_OPS' },
  { label: '普通员工（可投稿）', value: 'EMPLOYEE' }
];
const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: '超级管理员',
  DEPT_HEAD: '部门负责人',
  STAFF_CORE: '业务骨干 / 专员',
  CONTENT_OPS: '文化内容运营',
  ACTIVITY_OPS: '活动与福利运营',
  EMPLOYEE: '普通员工',
  AUDITOR: '只读审计（旧）'
};
const roleLabel = (role: string) => ROLE_LABEL[role] || role;

function authHeaders() {
  const token = userStore.accessToken || '';
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
}

async function loadAccounts() {
  loading.value = true;
  try {
    const res = await fetch('/api/admin/accounts', { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '加载失败');
    accounts.value = data.accounts;
  } catch (e: any) {
    message.error(e.message || '加载账号失败');
  } finally { loading.value = false; }
}

async function createAccount() {
  const a = newAccount.value;
  if (!a.username || !a.password) { message.warning('账号和密码必填'); return; }
  try {
    const res = await fetch('/api/admin/accounts', {
      method: 'POST', headers: authHeaders(), body: JSON.stringify(a)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '创建失败');
    message.success(`账号 ${a.username} 已创建`);
    showCreate.value = false;
    newAccount.value = { username: '', password: '', displayName: '', role: 'ADMIN', employeeNo: '' };
    await loadAccounts();
  } catch (e: any) { message.error(e.message || '创建失败'); }
}

async function resetPassword(acc: AdminAccount) {
  const pwd = window.prompt(`为「${acc.displayName}」设置新密码（至少 8 位）：`);
  if (!pwd) return;
  try {
    const res = await fetch(`/api/admin/accounts/${acc.id}/password`, {
      method: 'POST', headers: authHeaders(), body: JSON.stringify({ password: pwd })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '重置失败');
    message.success('密码已重置，旧密码立即失效');
  } catch (e: any) { message.error(e.message || '重置失败'); }
}

async function toggleAccount(acc: AdminAccount) {
  try {
    const res = await fetch(`/api/admin/accounts/${acc.id}/toggle`, {
      method: 'POST', headers: authHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '操作失败');
    message.success(acc.enabled ? '账号已停用' : '账号已启用');
    await loadAccounts();
  } catch (e: any) { message.error(e.message || '操作失败'); }
}

async function deleteAccount(acc: AdminAccount) {
  if (!window.confirm(`确认删除账号「${acc.displayName}」？此操作不可恢复。`)) return;
  try {
    const res = await fetch(`/api/admin/accounts/${acc.id}`, {
      method: 'DELETE', headers: authHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '删除失败');
    message.success('账号已删除');
    await loadAccounts();
  } catch (e: any) { message.error(e.message || '删除失败'); }
}

onMounted(loadAccounts);
</script>

<template>
  <div class="space-y-5">
    <div class="bg-white rounded-xl border border-slate-200 p-5">
      <div class="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck class="w-4 h-4 text-blue-600" /> 系统账号（钉钉目录之外）
          </h2>
          <p class="text-xs text-slate-500 mt-1">
            只给「不在钉钉通讯录里的人」发账号（外包、外部顾问、系统对接账号）。一人一密，密码加盐哈希存储。
            公司员工请在「成员权限分配」里配权限，不要在这里重复建号。
          </p>
        </div>
        <NButton type="primary" size="small" @click="showCreate = !showCreate">
          <template #icon><Plus class="w-3.5 h-3.5" /></template>
          {{ showCreate ? '取消' : '新建账号' }}
        </NButton>
      </div>
    </div>

    <!-- 新建表单 -->
    <div v-if="showCreate" class="bg-blue-50/60 border border-blue-200 rounded-xl p-5 space-y-3">
      <div class="text-xs font-bold text-blue-900">新建管理员账号</div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="space-y-1">
          <label class="text-[11px] font-semibold text-slate-600">账号（3-32位字母数字）</label>
          <NInput v-model:value="newAccount.username" size="small" placeholder="如 admin02" />
        </div>
        <div class="space-y-1">
          <label class="text-[11px] font-semibold text-slate-600">显示名称</label>
          <NInput v-model:value="newAccount.displayName" size="small" placeholder="如 张三" />
        </div>
        <div class="space-y-1">
          <label class="text-[11px] font-semibold text-slate-600">初始密码（至少8位）</label>
          <NInput v-model:value="newAccount.password" size="small" type="password" placeholder="请设置强密码" />
        </div>
        <div class="space-y-1">
          <label class="text-[11px] font-semibold text-slate-600">角色</label>
          <NSelect v-model:value="newAccount.role" :options="roleOptions" size="small" />
        </div>
        <div class="space-y-1 sm:col-span-2">
          <label class="text-[11px] font-semibold text-slate-600">关联工号（选填，用于在组织目录中的身份）</label>
          <NInput v-model:value="newAccount.employeeNo" size="small" placeholder="如 1000006" />
        </div>
      </div>
      <div class="flex justify-end">
        <NButton type="primary" size="small" @click="createAccount">创建账号</NButton>
      </div>
    </div>

    <!-- 账号列表 -->
    <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div class="px-5 py-3 border-b border-slate-100 flex items-center gap-2 text-xs text-slate-500">
        <Users class="w-3.5 h-3.5" /> 共 {{ accounts.length }} 个系统账号（目录员工不计入，他们走组织目录身份）
      </div>
      <div class="divide-y divide-slate-100">
        <div v-for="acc in accounts" :key="acc.id" class="px-5 py-4 flex items-center justify-between gap-4 flex-wrap">
          <div class="min-w-0 space-y-1">
            <div class="flex items-center gap-2">
              <span class="text-sm font-bold text-slate-900">{{ acc.displayName }}</span>
              <span class="text-[11px] text-slate-400 font-mono">{{ acc.username }}</span>
              <NTag :type="acc.role === 'SUPER_ADMIN' ? 'error' : acc.role === 'AUDITOR' ? 'warning' : 'info'" size="small" round :bordered="false">
                {{ roleLabel(acc.role) }}
              </NTag>
              <NTag :type="acc.enabled ? 'success' : 'default'" size="small" round :bordered="false">
                {{ acc.enabled ? '启用' : '停用' }}
              </NTag>
            </div>
            <div class="text-[11px] text-slate-500">
              最近登录：{{ acc.lastLoginAt ? new Date(acc.lastLoginAt).toLocaleString('zh-CN') : '从未登录' }}
              <span class="px-1">·</span>
              密码更新：{{ acc.passwordChangedAt ? new Date(acc.passwordChangedAt).toLocaleString('zh-CN') : '初始密码' }}
            </div>
          </div>
          <div class="flex items-center gap-2">
            <NButton size="tiny" secondary @click="resetPassword(acc)">
              <template #icon><KeyRound class="w-3 h-3" /></template> 重置密码
            </NButton>
            <NButton size="tiny" quaternary @click="toggleAccount(acc)">
              {{ acc.enabled ? '停用' : '启用' }}
            </NButton>
            <NButton size="tiny" quaternary type="error" @click="deleteAccount(acc)" :disabled="acc.role === 'SUPER_ADMIN'">
              <template #icon><Trash2 class="w-3 h-3" /></template>
            </NButton>
          </div>
        </div>
        <div v-if="!accounts.length" class="px-5 py-10 text-center text-xs text-slate-400">暂无系统账号。如果只是给公司员工开后台权限，请回到「成员权限分配」页签</div>
      </div>
    </div>
  </div>
</template>
