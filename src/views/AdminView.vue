<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  NButton,
  NInput,
  NInputNumber,
  NSelect,
  NSwitch,
  NModal,
  NEmpty,
  NRadioGroup,
  NRadioButton,
  useMessage
} from 'naive-ui';
import { useUserStore } from '@/stores/user';
import { useConfigStore, NAV_MODULES } from '@/stores/config';
import { useFeedStore } from '@/stores/feed';
import { useGrowthStore } from '@/stores/growth';
import { useHonorStore } from '@/stores/honor';
import { useIamStore } from '@/stores/iam';
import { useMessageStore } from '@/stores/message';
import { useAdminOpsStore } from '@/stores/adminOps';
import { cultureApi } from '@/services/api';
import { getAvatarForName } from '@/utils/avatars';
import { getActivityStatusText as getActivityStatusTextUtil, getActivityStatusTone } from '@/utils/activityStatus';
import AdminDashboardPanel from '@/components/admin/AdminDashboardPanel.vue';
import AdminContentTopicPanel from '@/components/admin/AdminContentTopicPanel.vue';
import AdminCulturePanel from '@/components/admin/AdminCulturePanel.vue';
import AdminTaskPanel from '@/components/admin/AdminTaskPanel.vue';
import AdminModerationWorkbench from '@/components/admin/AdminModerationWorkbench.vue';
import AdminUsersCreatorsPanel from '@/components/admin/AdminUsersCreatorsPanel.vue';
import AdminOperationsCampaignsPanel from '@/components/admin/AdminOperationsCampaignsPanel.vue';
import AdminRbacAuditPanel from '@/components/admin/AdminRbacAuditPanel.vue';
import AdminFeedbackPanel from '@/components/admin/AdminFeedbackPanel.vue';
import type {
  Activity,
  Banner,
  Honor,
  MallItem,
  PermissionCode
} from '@/types';
import {
  Plus,
  Lock,
  CheckCircle2,
  Edit3,
  Coins,
  Award,
  ArrowRight,
  ScrollText,
  ImagePlus,
  Trash2
} from 'lucide-vue-next';

const route = useRoute();
const router = useRouter();
const message = useMessage();

const userStore = useUserStore();
const configStore = useConfigStore();
const feedStore = useFeedStore();
const growthStore = useGrowthStore();
const honorStore = useHonorStore();
const iamStore = useIamStore();
const messageStore = useMessageStore();
const adminOps = useAdminOpsStore();

const activeSection = computed(() => (route.params.section as string) || 'overview');

// ===== SEC-03 服务端安全审计日志（/admin/logs）=====
interface ServerAuditEntry { id: string; action: string; operator: string; targetId?: string; targetLabel?: string; reason?: string; at: string; }
const serverAuditEntries = ref<ServerAuditEntry[]>([]);
const serverAuditTotal = ref(0);
const serverAuditState = ref<'loading' | 'ok' | 'denied' | 'error'>('loading');
async function loadServerAudit() {
  serverAuditState.value = 'loading';
  try {
    const token = userStore.accessToken || '';
    const res = await fetch('/api/admin/ops/audit?limit=200', { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 403) { serverAuditState.value = 'denied'; return; }
    if (!res.ok) { serverAuditState.value = 'error'; return; }
    const data = await res.json();
    serverAuditEntries.value = data.entries || [];
    serverAuditTotal.value = data.total || 0;
    serverAuditState.value = 'ok';
  } catch { serverAuditState.value = 'error'; }
}
watch(activeSection, (sec) => { if (sec === 'logs') void loadServerAudit(); }, { immediate: true });

const sectionPermissionMap: Record<string, PermissionCode> = {
  overview: 'admin:console:enter',
  content: 'community:moderate',
  praise: 'community:moderate',
  culture: 'content:publish',
  tasks: 'activity:publish',
  accounts: 'iam:org:manage',
  moderation: 'community:moderate',
  audit: 'community:moderate',
  users: 'admin:console:enter',
  operations: 'banner:manage',
  banners: 'banner:manage',
  activities: 'activity:publish',
  'mall-items': 'mall:inventory',
  'mall-orders': 'mall:verify',
  honors: 'honor:grant',
  rbac: 'iam:org:manage',
  settings: 'system:config',
  logs: 'audit:read'
};

const adminConsoleDecision = computed(() =>
  userStore.evaluatePermission('admin:console:enter')
);

const requiredSectionPermission = computed<PermissionCode>(
  () => sectionPermissionMap[activeSection.value] || 'admin:console:enter'
);

const sectionDecision = computed(() =>
  userStore.evaluatePermission(requiredSectionPermission.value)
);

const accessDenial = computed(() => {
  if (!adminConsoleDecision.value.allowed) return adminConsoleDecision.value;
  if (!sectionDecision.value.allowed) return sectionDecision.value;
  return null;
});

async function handleSwitchAccount() {
  await userStore.logout();
  message.info('已注销当前 SSO 会话，请登录具备相应权限的账号');
  router.push({ path: '/login', query: { redirect: route.fullPath } });
}

const activities = ref<Activity[]>([]);
const orderStatusFilter = ref<'ALL' | 'PENDING_DELIVERY' | 'COMPLETED'>('ALL');
function setOrderStatusFilter(v: any) { orderStatusFilter.value = v; }

onMounted(async () => {
  await Promise.all([
    feedStore.loadPosts('全部'),
    feedStore.loadPraiseCards(),
    growthStore.loadGrowthData(),
    growthStore.loadMallData(),
    growthStore.loadAllOrdersForAdmin(),
    loadActivities()
  ]);
});

async function loadActivities() {
  activities.value = await cultureApi.getActivities();
}

const cultureBadgesCatalog = [
  { id: 'bdg_1', name: '极致创新践行者', rarity: '史诗', description: '在创新实践或 Hackathon 中贡献关键技术突破' },
  { id: 'bdg_2', name: '客户第一守护星', rarity: '稀有', description: '积极响应客户需求并获跨团队致谢点赞' },
  { id: 'bdg_3', name: '敏捷协同先锋', rarity: '稀有', description: '累计向 5 位以上跨部门伙伴发送文化感谢卡' },
  { id: 'bdg_4', name: '组织温度大使', rarity: '传说', description: '长期主导文化社群分享与新人融入帮扶' }
];

const pendingOrdersCount = computed(
  () => growthStore.allOrders.filter(o => o.status === 'PENDING_DELIVERY').length
);

// 订单核销筛选（汇总全员兑换台账）
const filteredOrders = computed(() => {
  if (orderStatusFilter.value === 'ALL') return growthStore.allOrders;
  return growthStore.allOrders.filter(o => o.status === orderStatusFilter.value);
});

// ------------------ Banner CRUD ------------------
const isBannerModalOpen = ref(false);
const editingBannerId = ref<string | null>(null);
const bannerForm = reactive({
  title: '',
  subtitle: '',
  tag: '企业文化',
  bgGradient: 'from-blue-900 via-indigo-900 to-slate-900',
  linkUrl: '/culture',
  buttonText: '立即查看',
  targetAudience: 'ALL' as Banner['targetAudience'],
  sortOrder: 1
});

const audienceOptions = [
  { label: '全员可见', value: 'ALL' },
  { label: '技术序列专属', value: 'TECH' },
  { label: '新员工专项', value: 'NEWCOMER' }
];

function openCreateBanner() {
  editingBannerId.value = null;
  bannerForm.title = '';
  bannerForm.subtitle = '';
  bannerForm.tag = '企业文化';
  bannerForm.bgGradient = 'from-blue-900 via-indigo-900 to-slate-900';
  bannerForm.linkUrl = '/community';
  bannerForm.buttonText = '参与体验';
  bannerForm.targetAudience = 'ALL';
  bannerForm.sortOrder = configStore.banners.length + 1;
  isBannerModalOpen.value = true;
}

function openEditBanner(banner: Banner) {
  editingBannerId.value = banner.id;
  bannerForm.title = banner.title;
  bannerForm.subtitle = banner.subtitle;
  bannerForm.tag = banner.tag;
  bannerForm.bgGradient = banner.bgGradient;
  bannerForm.linkUrl = banner.linkUrl;
  bannerForm.buttonText = banner.buttonText;
  bannerForm.targetAudience = banner.targetAudience;
  bannerForm.sortOrder = banner.sortOrder;
  isBannerModalOpen.value = true;
}

function handleSaveBanner() {
  if (!bannerForm.title.trim()) {
    message.warning('请填写 Banner 宣传主标题');
    return;
  }
  if (editingBannerId.value) {
    configStore.updateBanner(editingBannerId.value, {
      title: bannerForm.title,
      subtitle: bannerForm.subtitle || '翼声企业文化社区官方推荐',
      tag: bannerForm.tag,
      bgGradient: bannerForm.bgGradient,
      linkUrl: bannerForm.linkUrl,
      buttonText: bannerForm.buttonText,
      targetAudience: bannerForm.targetAudience,
      sortOrder: bannerForm.sortOrder
    });
    isBannerModalOpen.value = false;
    message.success('Banner 内容已更新并实时同步员工工作台');
    return;
  }
  configStore.addBanner({
    title: bannerForm.title,
    subtitle: bannerForm.subtitle || '翼声企业文化社区官方推荐',
    tag: bannerForm.tag,
    bgGradient: bannerForm.bgGradient,
    linkUrl: bannerForm.linkUrl,
    buttonText: bannerForm.buttonText,
    status: 'ONLINE',
    targetAudience: bannerForm.targetAudience,
    sortOrder: bannerForm.sortOrder
  });
  isBannerModalOpen.value = false;
  message.success('Banner 发布成功并已载入前台工作台');
}

function handleToggleBanner(banner: Banner) {
  configStore.toggleBannerStatus(banner.id);
  message.info(`Banner「${banner.title}」已切换为${banner.status === 'ONLINE' ? '已上架' : '已下架'}`);
}

const bannerToDelete = ref<Banner | null>(null);
const bannerDeleteReason = ref('');

function openDeleteBannerModal(banner: Banner) {
  bannerToDelete.value = banner;
  bannerDeleteReason.value = '';
}

function confirmDeleteBanner() {
  if (!bannerToDelete.value) return;
  const reason = bannerDeleteReason.value.trim();
  if (!reason) {
    message.warning('高危操作防呆校验：请填写移除 Banner 的业务原因');
    return;
  }
  const target = bannerToDelete.value;
  configStore.removeBanner(target.id);
  adminOps.recordAuditSnapshot({
    action: '下架并移除 Banner',
    targetId: target.id,
    targetLabel: target.title,
    reason,
    beforeSnapshot: { title: target.title, status: target.status },
    afterSnapshot: { removed: true }
  });
  bannerToDelete.value = null;
  bannerDeleteReason.value = '';
  message.success(`Banner「${target.title}」已下架并移除`);
}

// ------------------ 活动管理 ------------------
const isActivityModalOpen = ref(false);
// 2026-12-19：活动时间默认取当前时间，不再预填写死日期。
function defaultActivityStartTime(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:00`;
}
const activityForm = reactive({
  title: '',
  category: 'TECH_TALK' as Activity['category'],
  startTime: defaultActivityStartTime(),
  location: '',
  maxCount: 60,
  expReward: 80,
  pointReward: 50,
  description: '',
  cover: ''
});
const activityImagePreview = ref('');
const activityImageError = ref('');
const activityImageAspect = ref<'16:9' | '4:3'>('16:9');

function onActivityImagePick(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  activityImageError.value = '';
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { activityImageError.value = '仅支持 PNG / JPG / WEBP'; return; }
  if (file.size > 2 * 1024 * 1024) { activityImageError.value = '图片不能超过 2MB'; return; }
  const reader = new FileReader();
  reader.onload = async () => {
    activityImagePreview.value = String(reader.result);
    try { activityForm.cover = await cultureApi.uploadActivityImage(activityImagePreview.value); }
    catch (err: any) { activityImageError.value = err?.message || '上传失败'; }
  };
  reader.readAsDataURL(file);
  input.value = '';
}

const activityCategoryOptions = [
  { label: '技术沙龙', value: 'TECH_TALK' },
  { label: '团队建设', value: 'TEAM_BUILDING' },
  { label: '运动健身', value: 'SPORTS' },
  { label: '公益志愿', value: 'VOLUNTEER' },
  { label: '节日庆典', value: 'FESTIVAL' }
];

async function handleCreateActivity() {
  if (!activityForm.title.trim()) {
    message.warning('请填写活动名称');
    return;
  }
  activities.value = await cultureApi.createActivity({
    ...activityForm,
    title: activityForm.title.trim(),
    cover: activityForm.cover || undefined
  });
  configStore.addAuditLog('发布新文化活动', `${activityForm.title.trim()}（名额 ${activityForm.maxCount}）`);
  isActivityModalOpen.value = false;
  activityForm.title = ''; activityForm.description = ''; activityForm.cover = '';
  activityImagePreview.value = '';
  message.success(`活动已发布，名额上限 ${activityForm.maxCount}：报满后自动进候补，不再增加正式报名人数`);
}

async function handleUpdateActivityStatus(act: Activity, status: Activity['status']) {
  activities.value = await cultureApi.updateActivityStatus(act.id, status);
  configStore.addAuditLog('变更活动状态', `${act.title} -> ${status}`);
  message.success(`活动「${act.title}」状态已更新`);
}

function getActivityStatusText(status: Activity['status']) {
  return getActivityStatusTextUtil(status);
}

// ------------------ 商城商品与订单核销 ------------------
const isWelfareModalOpen = ref(false);
const bonusTargetUserId = ref(iamStore.members[0]?.id || 'usr_001');
const bonusPointsAmount = ref(100);
const bonusPointsReason = ref('项目攻坚与文化贡献专项奖励');
const welfareForm = reactive({
  title: '',
  points: 300,
  stock: 20,
  category: 'BENEFIT' as MallItem['category'],
  deliveryType: 'INSTANT_COUPON' as NonNullable<MallItem['deliveryType']>,
  highlight: '员工专享',
  desc: '',
  image: ''
});
const welfareImagePreview = ref('');
const welfareImageError = ref('');
// 2026-12-22：新建/编辑共用弹窗；非空 = 正在编辑该商品
const editingWelfareId = ref('');

function openWelfareCreate() {
  editingWelfareId.value = '';
  welfareForm.title = ''; welfareForm.points = 1680; welfareForm.stock = 20;
  welfareForm.category = mallCategories.value[0]?.key as MallItem['category'] || 'CULTURE_GIFT';
  welfareForm.deliveryType = 'PICKUP'; welfareForm.highlight = ''; welfareForm.desc = ''; welfareForm.image = '';
  welfareImagePreview.value = ''; welfareImageError.value = '';
  isWelfareModalOpen.value = true;
}

function openWelfareEdit(item: MallItem) {
  editingWelfareId.value = item.id;
  welfareForm.title = item.title;
  welfareForm.points = item.points;
  welfareForm.stock = item.stock;
  welfareForm.category = item.category as MallItem['category'];
  welfareForm.deliveryType = (item.deliveryType || 'PICKUP') as NonNullable<MallItem['deliveryType']>;
  welfareForm.highlight = item.highlight || '';
  welfareForm.desc = item.desc || '';
  welfareForm.image = item.image || '';
  welfareImagePreview.value = item.image || '';
  welfareImageError.value = '';
  isWelfareModalOpen.value = true;
}

// 分类从服务端动态读取（2026-12-17：支持自定义增删）
const mallCategories = ref<Array<{ key: string; label: string; builtin?: boolean }>>([]);
const welfareCategoryOptions = computed(() => mallCategories.value.map(c => ({ label: c.label, value: c.key })));
const isCategoryModalOpen = ref(false);
const newCategoryLabel = ref('');
const editingCategoryKey = ref('');
const stockDrafts = reactive<Record<string, number>>({});
const pointsDrafts = reactive<Record<string, number>>({});

async function handleSetPoints(item: MallItem) {
  const pts = Number(pointsDrafts[item.id]);
  if (!Number.isFinite(pts) || pts < 1) { message.warning('请输入有效的积分数'); return; }
  if (pts === item.points) { message.info('积分未变化'); return; }
  try {
    growthStore.mallItems = await cultureApi.setMallPointsServer(item.id, pts, `后台直接设置 ${item.points} → ${pts}`);
    configStore.addAuditLog('福利积分调整', `${item.title} ${item.points} → ${pts}`);
    message.success(`「${item.title}」兑换积分已设为 ${pts}`);
  } catch (err: any) { message.error(err?.message || '积分调整失败'); }
}
const stockLogs = ref<any[]>([]);
const isStockLogModalOpen = ref(false);

async function loadMallAdminData() {
  try {
    mallCategories.value = await cultureApi.getMallCategories();
    if (mallCategories.value.length && !mallCategories.value.some(c => c.key === welfareForm.category)) {
      welfareForm.category = mallCategories.value[0].key as MallItem['category'];
    }
  } catch { /* 静态站降级 */ }
}
void loadMallAdminData();

function onWelfareImagePick(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  welfareImageError.value = '';
  if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) { welfareImageError.value = '仅支持 PNG / JPG / WEBP'; return; }
  if (file.size > 2 * 1024 * 1024) { welfareImageError.value = '图片不能超过 2MB'; return; }
  const reader = new FileReader();
  reader.onload = async () => {
    welfareImagePreview.value = String(reader.result);
    try { welfareForm.image = await cultureApi.uploadMallImage(welfareImagePreview.value); }
    catch (err: any) { welfareImageError.value = err?.message || '上传失败'; }
  };
  reader.readAsDataURL(file);
  input.value = '';
}

// 库存直接设值（不是 +10/-1），带操作原因 + 服务端流水
async function handleSetStock(item: MallItem) {
  const target = stockDrafts[item.id];
  const stock = Number(target);
  if (!Number.isFinite(stock) || stock < 0) { message.warning('请输入有效的库存数量'); return; }
  if (stock === item.stock) { message.info('库存未变化'); return; }
  try {
    growthStore.mallItems = await cultureApi.setMallStockServer(item.id, stock, `后台直接设置 ${item.stock} → ${stock}`);
    configStore.addAuditLog('福利库存调整', `${item.title} ${item.stock} → ${stock}`);
    message.success(`「${item.title}」库存已设为 ${stock}`);
  } catch (err: any) { message.error(err?.message || '库存调整失败'); }
}

async function handleOpenStockLog() {
  try { stockLogs.value = await cultureApi.getMallStockLogs(); isStockLogModalOpen.value = true; }
  catch { message.error('流水加载失败'); }
}

async function handleSaveCategory() {
  if (!newCategoryLabel.value.trim()) { message.warning('请填写分类名称'); return; }
  try {
    mallCategories.value = await cultureApi.saveMallCategory(newCategoryLabel.value.trim(), editingCategoryKey.value || undefined);
    if (!editingCategoryKey.value) newCategoryLabel.value = '';
    editingCategoryKey.value = '';
    message.success('分类已保存');
  } catch (err: any) { message.error(err?.message || '分类保存失败'); }
}

async function handleDeleteCategory(key: string) {
  try {
    mallCategories.value = await cultureApi.deleteMallCategory(key);
    message.success('分类已删除');
  } catch (err: any) { message.error(err?.message || '分类删除失败（该分类下可能还有商品）'); }
}

const deliveryTypeOptions = [
  { label: '电子卡包即时生效', value: 'INSTANT_COUPON' },
  { label: 'HRBP 线上审批直通', value: 'HR_APPROVAL' },
  { label: '行政驿站扫码自提', value: 'PICKUP' }
];

async function handleCreateWelfare() {
  if (!welfareForm.title.trim()) { message.warning('请填写内部福利名称'); return; }
  try {
    const meta = {
      title: welfareForm.title.trim(), category: welfareForm.category,
      deliveryType: welfareForm.deliveryType, highlight: welfareForm.highlight,
      desc: welfareForm.desc, image: welfareForm.image
    };
    if (editingWelfareId.value) {
      // 编辑：只改元数据（积分/库存请在表格里单独改，保留原流水）
      growthStore.mallItems = await cultureApi.updateMallItemServer(editingWelfareId.value, meta);
      configStore.addAuditLog('编辑内部福利', welfareForm.title.trim());
      isWelfareModalOpen.value = false;
      message.success('福利信息已更新，前台即时生效');
    } else {
      growthStore.mallItems = await cultureApi.createMallItemServer({
        ...meta, points: welfareForm.points, stock: welfareForm.stock
      });
      configStore.addAuditLog('上架内部福利', `${welfareForm.title} (${welfareForm.points} 积分)`);
      isWelfareModalOpen.value = false;
      message.success('新福利已上架至前台积分商城');
    }
    welfareForm.title = ''; welfareForm.desc = ''; welfareForm.image = ''; welfareImagePreview.value = '';
  } catch (err: any) { message.error(err?.message || '保存失败'); }
}

async function handleVerifyOrder(orderId: string, title: string) {
  try {
    await growthStore.verifyOrderPickup(orderId, 'ADMIN');
    await messageStore.loadNotices();
    adminOps.recordAuditSnapshot({
      action: '后台核销兑换订单',
      targetId: orderId,
      targetLabel: title,
      reason: '管理员确认核销交付',
      beforeSnapshot: { status: 'PENDING_DELIVERY' },
      afterSnapshot: { status: 'COMPLETED' }
    });
    message.success(`订单「${title}」已完成核销发放`);
  } catch (err: any) {
    message.error(err?.message || '订单核销失败');
  }
}

async function handleGrantBonus() {
  if (!bonusPointsAmount.value || bonusPointsAmount.value <= 0) return;
  if (!bonusPointsReason.value.trim()) {
    message.warning('专项积分激励必须填写发放事由');
    return;
  }
  const targetMember = iamStore.members.find(m => m.id === bonusTargetUserId.value);
  await growthStore.grantPointsBonus(
    bonusPointsAmount.value,
    bonusPointsReason.value.trim(),
    bonusTargetUserId.value
  );
  await messageStore.loadNotices();
  adminOps.recordAuditSnapshot({
    action: '专项积分激励发放',
    targetId: bonusTargetUserId.value,
    targetLabel: `${targetMember?.name || bonusTargetUserId.value} (+${bonusPointsAmount.value} 分)`,
    reason: bonusPointsReason.value.trim(),
    afterSnapshot: { pointsDelta: bonusPointsAmount.value }
  });
  message.success(`已向 ${targetMember?.name || '目标员工'} 发放 +${bonusPointsAmount.value} 积分`);
}

// ------------------ 荣誉颁发 ------------------
const isHonorModalOpen = ref(false);
const honorForm = reactive({
  title: '',
  recipientName: '',
  recipientDept: '',
  year: '2026',
  category: 'CULTURE_AMBASSADOR' as Honor['category'],
  reason: '',
  isHallOfFame: false
});

const honorCategoryOptions = [
  { label: '年度风云人物', value: 'ANNUAL_STAR' },
  { label: '极客创新先锋', value: 'TECH_PIONEER' },
  { label: '文化传播使者', value: 'CULTURE_AMBASSADOR' },
  { label: '卓越团队大奖', value: 'TEAM_AWARD' },
  { label: '名人堂传奇', value: 'HALL_OF_FAME' }
];

function handleCreateHonor() {
  if (!honorForm.title.trim() || !honorForm.recipientName.trim()) {
    message.warning('请填写荣誉名称与获奖员工姓名');
    return;
  }
  honorStore.addHonor({
    title: honorForm.title.trim(),
    recipientName: honorForm.recipientName.trim(),
    recipientAvatar: getAvatarForName(honorForm.recipientName.trim()),
    recipientDept: honorForm.recipientDept,
    year: honorForm.year,
    category: honorForm.category,
    reason: honorForm.reason || '践行企业核心价值观，为团队树立卓越榜样。',
    certificateNo: `YS-HONOR-${honorForm.year}-${String(honorStore.honors.length + 1).padStart(3, '0')}`,
    isHallOfFame: honorForm.isHallOfFame
  });
  configStore.addAuditLog('颁发荣誉表彰', `${honorForm.recipientName} - ${honorForm.title}`);
  isHonorModalOpen.value = false;
  honorForm.title = '';
  honorForm.recipientName = '';
  honorForm.reason = '';
  message.success('荣誉已颁发并同步展示至前台荣誉中心');
}


function handleToggleNav(key: string, value: boolean) {
  configStore.setNavEnabled(key, value);
  const label = NAV_MODULES.find(m => m.key === key)?.label || key;
  message.success(`前台板块「${label}」已${value ? '启用' : '隐藏'}，员工端刷新后生效`);
}

function handleToggleModule(key: any, value: boolean) {
  configStore.setModule(key, value);
  message.success(`前台工作台「${key}」已${value ? '开启' : '关闭'}并同步生效`);
}

</script>

<template>
  <div class="space-y-6">
    <!-- RBAC + ABAC 统一权限中心严格访问拦截（403） -->
    <div
      v-if="accessDenial"
      class="bg-white border border-rose-200 rounded-2xl p-6 sm:p-8 max-w-2xl mx-auto my-8 space-y-5 shadow-xs"
    >
      <div class="flex items-start gap-3.5">
        <div class="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
          <Lock class="w-5 h-5" />
        </div>
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-mono text-[11px] font-bold">
              403 DENY
            </span>
            <h2 class="text-base font-bold text-slate-900">
              统一权限中心拦截：当前账号无权访问该管理模块
            </h2>
          </div>
          <p class="text-xs text-slate-600 leading-relaxed">
            {{ accessDenial.reason }}
          </p>
        </div>
      </div>

      <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div>
          <span class="text-[11px] text-slate-500 block">当前登录主体</span>
          <strong class="text-slate-900">{{ userStore.user?.name }} ({{ userStore.user?.empNo }})</strong>
        </div>
        <div>
          <span class="text-[11px] text-slate-500 block">绑定角色与密级</span>
          <strong class="text-slate-900">{{ userStore.currentRoleInfo.name }} · {{ userStore.user?.securityLevel }}</strong>
        </div>
        <div>
          <span class="text-[11px] text-slate-500 block">所需权限码</span>
          <strong class="font-mono text-blue-700">{{ requiredSectionPermission }}</strong>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-end gap-2.5 pt-1">
        <button
          type="button"
          @click="router.push('/dashboard')"
          class="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
        >
          返回员工工作台
        </button>
        <button
          type="button"
          @click="handleSwitchAccount"
          class="px-4 py-2 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer transition-colors"
        >
          注销并切换授权 SSO 账号
        </button>
      </div>
    </div>

    <!-- ==================== 1. 数据驾驶舱 ==================== -->
    <template v-else>
    <template v-if="activeSection === 'overview'">
      <AdminDashboardPanel />
    </template>

    <!-- ==================== 2. 内容与话题管理 ==================== -->
    <template v-else-if="activeSection === 'content'">
      <AdminContentTopicPanel />
    </template>

    <!-- ============ 夸夸墙管理（独立入口，直达审核台） ============ -->
    <template v-else-if="activeSection === 'praise'">
      <AdminContentTopicPanel praise-only />
    </template>

    <!-- ==================== 成长任务管理 ==================== -->
    <template v-else-if="activeSection === 'tasks'">
      <AdminTaskPanel />
    </template>

    <!-- ============ 旧「管理员账号管理」链接：已并入后台权限页，兼容保留 ============ -->
    <template v-else-if="activeSection === 'accounts'">
      <div class="mb-3 px-4 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800">
        「管理员账号管理」已并入「后台权限 → 系统账号」页签；目录内员工请用「成员权限分配」。
      </div>
      <AdminRbacAuditPanel mode="RBAC" />
    </template>

    <!-- ==================== 企业文化内容管理 ==================== -->
    <template v-else-if="activeSection === 'culture'">
      <AdminCulturePanel />
    </template>

    <!-- ==================== 3. 安全风控与内容审核工作台 ==================== -->
    <template v-else-if="activeSection === 'moderation' || activeSection === 'audit'">
      <AdminModerationWorkbench />
    </template>

    <!-- ==================== 4. 用户与创作者体系 ==================== -->
    <template v-else-if="activeSection === 'users'">
      <AdminUsersCreatorsPanel />
    </template>

    <!-- ==================== 5. 运营位与触达中心 ==================== -->
    <template v-else-if="activeSection === 'operations'">
      <AdminOperationsCampaignsPanel />
    </template>

    <!-- ==================== 3. 运营：Banner 管理 ==================== -->
    <template v-else-if="activeSection === 'banners'">
      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-bold text-slate-900">工作台 Banner 宣传位管理</h2>
            <p class="text-xs text-slate-500 mt-0.5">
              配置前台员工工作台轮播公告图，实时控制上架状态、排序与定向人群
            </p>
          </div>
          <NButton type="primary" size="small" @click="openCreateBanner">
            <template #icon><Plus class="w-3.5 h-3.5" /></template>
            新建宣传 Banner
          </NButton>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500 font-medium">
                <th class="py-3 px-3">排序</th>
                <th class="py-3 px-3">角标</th>
                <th class="py-3 px-3">主标题与跳转</th>
                <th class="py-3 px-3">定向受众</th>
                <th class="py-3 px-3">状态</th>
                <th class="py-3 px-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="row in configStore.banners" :key="row.id" class="hover:bg-slate-50/70">
                <td class="py-3 px-3 font-semibold text-slate-700 tabular-nums">{{ row.sortOrder }}</td>
                <td class="py-3 px-3">
                  <span class="px-2 py-0.5 rounded bg-amber-50 text-amber-700 font-medium">
                    {{ row.tag }}
                  </span>
                </td>
                <td class="py-3 px-3">
                  <div class="font-semibold text-slate-900">{{ row.title }}</div>
                  <div class="text-[11px] text-slate-400 mt-0.5 truncate max-w-md">
                    {{ row.subtitle }} → {{ row.linkUrl }}
                  </div>
                </td>
                <td class="py-3 px-3 text-slate-600">
                  {{ row.targetAudience === 'ALL' ? '全员可见' : row.targetAudience === 'TECH' ? '技术序列' : '新员工' }}
                </td>
                <td class="py-3 px-3">
                  <span
                    class="inline-flex items-center gap-1 font-semibold"
                    :class="row.status === 'ONLINE' ? 'text-emerald-600' : 'text-slate-400'"
                  >
                    <span
                      class="w-1.5 h-1.5 rounded-full"
                      :class="row.status === 'ONLINE' ? 'bg-emerald-500' : 'bg-slate-300'"
                    />
                    {{ row.status === 'ONLINE' ? '已上架' : '已下架' }}
                  </span>
                </td>
                <td class="py-3 px-3 text-right space-x-2 whitespace-nowrap">
                  <NButton size="tiny" quaternary type="primary" @click="openEditBanner(row)">
                    <template #icon><Edit3 class="w-3 h-3" /></template>
                    编辑
                  </NButton>
                  <NButton
                    size="tiny"
                    quaternary
                    :type="row.status === 'ONLINE' ? 'warning' : 'success'"
                    @click="handleToggleBanner(row)"
                  >
                    {{ row.status === 'ONLINE' ? '下架' : '上线' }}
                  </NButton>
                  <NButton size="tiny" quaternary type="error" @click="openDeleteBannerModal(row)">
                    删除
                  </NButton>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- ==================== 4. 运营：活动管理 ==================== -->
    <template v-else-if="activeSection === 'activities'">
      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-bold text-slate-900">企业文化活动运营管理</h2>
            <p class="text-xs text-slate-500 mt-0.5">
              发布新文化活动、监控名额报名进度并实时切换活动生命周期状态
            </p>
          </div>
          <NButton type="primary" size="small" @click="isActivityModalOpen = true">
            <template #icon><Plus class="w-3.5 h-3.5" /></template>
            发布新文化活动
          </NButton>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500 font-medium">
                <th class="py-3 px-3">活动名称与地点</th>
                <th class="py-3 px-3">时间</th>
                <th class="py-3 px-3">报名人数</th>
                <th class="py-3 px-3">激励回报</th>
                <th class="py-3 px-3">状态</th>
                <th class="py-3 px-3 text-right">状态操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="act in activities" :key="act.id" class="hover:bg-slate-50/70">
                <td class="py-3 px-3">
                  <div class="font-semibold text-slate-900">{{ act.title }}</div>
                  <div class="text-[11px] text-slate-400 mt-0.5">{{ act.location }}</div>
                </td>
                <td class="py-3 px-3 text-slate-600 tabular-nums whitespace-nowrap">{{ act.startTime }}</td>
                <td class="py-3 px-3 text-slate-700 font-semibold tabular-nums">
                  {{ act.enrolledCount }} / {{ act.maxCount }}
                </td>
                <td class="py-3 px-3 tabular-nums">
                  <span class="text-blue-700 font-medium">+{{ act.expReward }} EXP</span>
                  <span class="text-slate-300 mx-1">·</span>
                  <span class="text-amber-700 font-medium">+{{ act.pointReward }} 分</span>
                </td>
                <td class="py-3 px-3">
                  <span
                    class="font-semibold"
                    :class="getActivityStatusTone(act.status)"
                  >
                    {{ getActivityStatusText(act.status) }}
                  </span>
                </td>
                <td class="py-3 px-3 text-right space-x-1.5 whitespace-nowrap">
                  <NButton
                    v-if="act.status !== 'REGISTRATION'"
                    size="tiny"
                    quaternary
                    type="primary"
                    @click="handleUpdateActivityStatus(act, 'REGISTRATION')"
                  >
                    开放报名
                  </NButton>
                  <NButton
                    v-if="act.status !== 'ONGOING'"
                    size="tiny"
                    quaternary
                    type="success"
                    @click="handleUpdateActivityStatus(act, 'ONGOING')"
                  >
                    设为进行中
                  </NButton>
                  <NButton
                    v-if="act.status !== 'ENDED'"
                    size="tiny"
                    quaternary
                    @click="handleUpdateActivityStatus(act, 'ENDED')"
                  >
                    结束活动
                  </NButton>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- ==================== 5. 商城：商品管理 ==================== -->
    <template v-else-if="activeSection === 'mall-items'">
      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-bold text-slate-900">福利货架与库存管理</h2>
            <p class="text-xs text-slate-500 mt-0.5">
              上架内部福利特权与实物礼品，实时补充或扣减商城库存（前台积分商城即时同步）
            </p>
          </div>
          <div class="flex items-center gap-2">
            <NButton size="small" secondary @click="handleOpenStockLog">库存流水</NButton>
            <NButton size="small" secondary @click="isCategoryModalOpen = true; newCategoryLabel = ''; editingCategoryKey = ''">分类管理</NButton>
            <NButton type="primary" size="small" @click="openWelfareCreate">
              <template #icon><Plus class="w-3.5 h-3.5" /></template>
              上架新内部福利
            </NButton>
          </div>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-slate-200 text-slate-500 font-medium">
                <th class="py-3 px-3">图片</th>
                <th class="py-3 px-3">福利项目名称</th>
                <th class="py-3 px-3">分类</th>
                <th class="py-3 px-3">交付方式</th>
                <th class="py-3 px-3">所需积分（直接修改）</th>
                <th class="py-3 px-3">剩余库存（直接修改）</th>
                <th class="py-3 px-3">累计兑换</th>
                <th class="py-3 px-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="item in growthStore.mallItems" :key="item.id" class="hover:bg-slate-50/70">
                <td class="py-3 px-3">
                  <div class="w-12 h-12 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center">
                    <img v-if="item.image" :src="item.image" :alt="item.title" class="w-full h-full object-cover" />
                    <span v-else class="text-[9px] text-slate-400">无图</span>
                  </div>
                </td>
                <td class="py-3 px-3">
                  <div class="font-semibold text-slate-900">{{ item.title }}</div>
                  <div v-if="item.highlight" class="text-[11px] text-amber-700 mt-0.5">{{ item.highlight }}</div>
                </td>
                <td class="py-3 px-3 text-slate-600 text-[11px]">{{ mallCategories.find(c => c.key === item.category)?.label || item.category }}</td>
                <td class="py-3 px-3 text-slate-600 text-[11px]">
                  {{ item.deliveryType === 'HR_APPROVAL' ? 'HR线上确认' : item.deliveryType === 'INSTANT_COUPON' ? '卡包即时发放' : '驿站扫码自提' }}
                </td>
                <td class="py-3 px-3">
                  <div class="flex items-center gap-1.5">
                    <NInputNumber
                      :value="pointsDrafts[item.id] ?? item.points"
                      @update:value="(v: number | null) => pointsDrafts[item.id] = v ?? 0"
                      :min="1" :max="100000" size="tiny" class="w-24"
                    />
                    <span class="text-[10px] text-slate-400">分</span>
                    <NButton size="tiny" type="primary" secondary @click="handleSetPoints(item)">保存</NButton>
                  </div>
                </td>
                <td class="py-3 px-3">
                  <div class="flex items-center gap-1.5">
                    <NInputNumber
                      :value="stockDrafts[item.id] ?? item.stock"
                      @update:value="(v: number | null) => stockDrafts[item.id] = v ?? 0"
                      :min="0" :max="99999" size="tiny" class="w-20"
                    />
                    <NButton size="tiny" type="primary" secondary @click="handleSetStock(item)">保存</NButton>
                  </div>
                </td>
                <td class="py-3 px-3 text-slate-500 tabular-nums">{{ item.salesCount }}</td>
                <td class="py-3 px-3 text-right whitespace-nowrap">
                  <NButton size="tiny" quaternary type="primary" @click="openWelfareEdit(item)">编辑</NButton>
                  <NButton size="tiny" quaternary @click="handleOpenStockLog">流水</NButton>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- ==================== 6. 商城：订单与核销 ==================== -->
    <template v-else-if="activeSection === 'mall-orders'">
      <div class="space-y-5">
        <!-- 专项积分激励发放面板 -->
        <div class="bg-white rounded-xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div class="space-y-1">
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Coins class="w-4 h-4 text-amber-600" />
              <span>文化专项积分激励发放</span>
            </h3>
            <p class="text-xs text-slate-500">
              用于表彰项目攻坚、跨部门支援与新人关怀，支持指定全员任意接收对象并实时入账生成流水。
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2.5 shrink-0">
            <NSelect
              v-model:value="bonusTargetUserId"
              size="small"
              style="width: 170px;"
              :options="iamStore.members.map(m => ({ label: `${m.name} (${m.department})`, value: m.id }))"
            />
            <NInputNumber v-model:value="bonusPointsAmount" :min="10" :max="2000" :step="50" size="small" style="width: 110px;" />
            <NInput v-model:value="bonusPointsReason" size="small" placeholder="发放事由" style="width: 220px;" />
            <NButton type="primary" size="small" @click="handleGrantBonus">
              立即发放积分
            </NButton>
          </div>
        </div>

        <!-- 兑换订单与线下/HR 核销台账 -->
        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 class="text-base font-bold text-slate-900">福利兑换订单与核销台账</h2>
              <p class="text-xs text-slate-500 mt-0.5">
                行政驿站扫码核销与 HR 弹性特权审批确认中心
              </p>
            </div>
            <div class="inline-flex p-1 bg-slate-100 rounded-lg text-xs">
              <button
                v-for="tab in [
                  { key: 'ALL', label: `全部 (${growthStore.allOrders.length})` },
                  { key: 'PENDING_DELIVERY', label: `待核销 (${pendingOrdersCount})` },
                  { key: 'COMPLETED', label: '已完成' }
                ]"
                :key="tab.key"
                type="button"
                @click="setOrderStatusFilter(tab.key)"
                class="px-3 py-1 rounded-md font-medium cursor-pointer transition-colors"
                :class="orderStatusFilter === tab.key ? 'bg-white text-blue-700 font-semibold shadow-2xs' : 'text-slate-600'"
              >
                {{ tab.label }}
              </button>
            </div>
          </div>

          <div v-if="filteredOrders.length === 0" class="py-12">
            <NEmpty description="暂无匹配兑换订单" />
          </div>

          <div v-else class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500 font-medium">
                  <th class="py-3 px-3">订单编号</th>
                  <th class="py-3 px-3">兑换福利项目</th>
                  <th class="py-3 px-3">履约地点/说明</th>
                  <th class="py-3 px-3">消耗积分</th>
                  <th class="py-3 px-3">状态</th>
                  <th class="py-3 px-3 text-right">核销操作</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr v-for="ord in filteredOrders" :key="ord.id" class="hover:bg-slate-50/70">
                  <td class="py-3 px-3 font-mono text-[11px] text-slate-500">{{ ord.id }}</td>
                  <td class="py-3 px-3">
                    <div class="font-semibold text-slate-900">{{ ord.itemTitle }}</div>
                    <div class="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                      兑换人：{{ ord.userName || '员工' }} · {{ ord.exchangeTime }}
                    </div>
                  </td>
                  <td class="py-3 px-3 text-slate-600">
                    <div>{{ ord.pickupLocation }}</div>
                    <div v-if="ord.remark" class="text-[11px] text-slate-400">备注：{{ ord.remark }}</div>
                  </td>
                  <td class="py-3 px-3 font-bold text-amber-700 tabular-nums">-{{ ord.pointsSpent }}</td>
                  <td class="py-3 px-3">
                    <span
                      class="font-semibold"
                      :class="ord.status === 'COMPLETED' ? 'text-emerald-600' : 'text-amber-600'"
                    >
                      {{ ord.status === 'COMPLETED' ? '已核销完成' : '待核销发放' }}
                    </span>
                  </td>
                  <td class="py-3 px-3 text-right">
                    <NButton
                      v-if="ord.status === 'PENDING_DELIVERY'"
                      size="tiny"
                      type="primary"
                      @click="handleVerifyOrder(ord.id, ord.itemTitle)"
                    >
                      <template #icon><CheckCircle2 class="w-3 h-3" /></template>
                      确认核销
                    </NButton>
                    <span v-else class="text-[11px] text-slate-400">归档完成</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== 7. RBAC 权限与组织治理 ==================== -->
    <template v-else-if="activeSection === 'rbac'">
      <AdminRbacAuditPanel mode="RBAC" />
    </template>

    <!-- ==================== 8. 组织：荣誉与勋章 ==================== -->
    <template v-else-if="activeSection === 'honors'">
      <div class="space-y-5">
        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 class="text-base font-bold text-slate-900">年度荣誉授予与名人堂管理</h2>
              <p class="text-xs text-slate-500 mt-0.5">
                颁发企业级荣誉证书并同步至前台「荣誉与名人堂」展示
              </p>
            </div>
            <NButton type="primary" size="small" @click="isHonorModalOpen = true">
              <template #icon><Plus class="w-3.5 h-3.5" /></template>
              颁发新荣誉表彰
            </NButton>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b border-slate-200 text-slate-500 font-medium">
                  <th class="py-3 px-3">证书编号</th>
                  <th class="py-3 px-3">荣誉称号</th>
                  <th class="py-3 px-3">获奖者 / 部门</th>
                  <th class="py-3 px-3">年度</th>
                  <th class="py-3 px-3">名人堂</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr v-for="h in honorStore.honors" :key="h.id" class="hover:bg-slate-50/70">
                  <td class="py-3 px-3 font-mono text-[11px] text-slate-500">{{ h.certificateNo }}</td>
                  <td class="py-3 px-3 font-semibold text-slate-900">{{ h.title }}</td>
                  <td class="py-3 px-3 text-slate-600">{{ h.recipientName }} · {{ h.recipientDept }}</td>
                  <td class="py-3 px-3 tabular-nums text-slate-600">{{ h.year }}</td>
                  <td class="py-3 px-3">
                    <span :class="h.isHallOfFame ? 'text-amber-700 font-semibold' : 'text-slate-400'">
                      {{ h.isHallOfFame ? '已入驻名人堂' : '常规荣誉' }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Award class="w-4 h-4 text-amber-600" />
            <span>已配置文化勋章体系 ({{ cultureBadgesCatalog.length }} 枚)</span>
          </h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div
              v-for="b in cultureBadgesCatalog"
              :key="b.id"
              class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-1"
            >
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold text-slate-900">{{ b.name }}</span>
                <span class="text-[10px] font-semibold text-amber-700">{{ b.rarity }}</span>
              </div>
              <p class="text-[11px] text-slate-500 line-clamp-2">{{ b.description }}</p>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- ==================== 9. 系统：系统设置 ==================== -->
    <template v-else-if="activeSection === 'settings'">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="text-base font-bold text-slate-900">员工端工作台模块显隐控制</h2>
              <p class="text-xs text-slate-500 mt-0.5">
                修改后立即同步至前台员工工作台，控制首页各业务卡片的展示状态
              </p>
            </div>
            <button
              type="button"
              @click="router.push('/dashboard')"
              class="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>前往前台查看效果</span>
              <ArrowRight class="w-3.5 h-3.5" />
            </button>
          </div>

          <div class="divide-y divide-slate-100 text-xs">
            <div class="py-3.5 flex items-center justify-between gap-4">
              <div>
                <div class="font-semibold text-slate-900">顶部文化 Banner 宣传位</div>
                <div class="text-slate-500 text-[11px] mt-0.5">控制工作台顶部的文化季轮播图与外链入口</div>
              </div>
              <NSwitch
                :value="configStore.moduleConfig.showBanner"
                @update:value="(v: boolean) => handleToggleModule('showBanner', v)"
              />
            </div>

            <div class="py-3.5 flex items-center justify-between gap-4">
              <div>
                <div class="font-semibold text-slate-900">快捷功能直达矩阵</div>
                <div class="text-slate-500 text-[11px] mt-0.5">控制送夸夸卡、动态广场、活动中心快捷入口</div>
              </div>
              <NSwitch
                :value="configStore.moduleConfig.showQuickActions"
                @update:value="(v: boolean) => handleToggleModule('showQuickActions', v)"
              />
            </div>

            <div class="py-3.5 flex items-center justify-between gap-4">
              <div>
                <div class="font-semibold text-slate-900">今日文化任务待办</div>
                <div class="text-slate-500 text-[11px] mt-0.5">控制每日文化任务展示与积分奖励领取入口</div>
              </div>
              <NSwitch
                :value="configStore.moduleConfig.showTasks"
                @update:value="(v: boolean) => handleToggleModule('showTasks', v)"
              />
            </div>

            <div class="py-3.5 flex items-center justify-between gap-4">
              <div>
                <div class="font-semibold text-slate-900">推荐动态 Feed 区域</div>
                <div class="text-slate-500 text-[11px] mt-0.5">在工作台展示精选企业社区图文动态</div>
              </div>
              <NSwitch
                :value="configStore.moduleConfig.showFeed"
                @update:value="(v: boolean) => handleToggleModule('showFeed', v)"
              />
            </div>

            <div class="py-3.5 flex items-center justify-between gap-4">
              <div>
                <div class="font-semibold text-slate-900">近期文化活动推荐</div>
                <div class="text-slate-500 text-[11px] mt-0.5">控制近期 Hackathon、夜跑与公益活动卡片</div>
              </div>
              <NSwitch
                :value="configStore.moduleConfig.showActivities"
                @update:value="(v: boolean) => handleToggleModule('showActivities', v)"
              />
            </div>

            <div class="py-3.5 flex items-center justify-between gap-4">
              <div>
                <div class="font-semibold text-slate-900">个人成长与双轨数据概览</div>
                <div class="text-slate-500 text-[11px] mt-0.5">控制 EXP 等级进度环与积分余额摘要</div>
              </div>
              <NSwitch
                :value="configStore.moduleConfig.showGrowthCard"
                @update:value="(v: boolean) => handleToggleModule('showGrowthCard', v)"
              />
            </div>
          </div>
        </div>

        <div class="lg:col-span-5 bg-white rounded-xl border border-slate-200 overflow-hidden self-start">
          <div class="px-5 py-4 border-b border-slate-100">
            <div class="text-sm font-bold text-slate-900">前台导航板块显隐</div>
            <div class="text-[11px] text-slate-500 mt-1">
              关掉某个板块后，员工端左侧菜单不再出现；数据保留，随时可以再打开
            </div>
          </div>
          <div class="px-5 divide-y divide-slate-100">
            <div
              v-for="mod in NAV_MODULES"
              :key="mod.key"
              class="py-3.5 flex items-center justify-between gap-4"
            >
              <div>
                <div class="font-semibold text-slate-900">
                  {{ mod.label }}
                  <span class="text-[10px] text-slate-400 ml-2">{{ mod.group }}</span>
                </div>
                <div class="text-slate-500 text-[11px] mt-0.5">{{ mod.desc }}</div>
              </div>
              <NSwitch
                :value="configStore.isNavEnabled(mod.key)"
                @update:value="(v: boolean) => handleToggleNav(mod.key, v)"
              />
            </div>
          </div>
        </div>

      </div>
    </template>

    <!-- ==================== 平台意见反馈（临时增量功能） ==================== -->
    <template v-else-if="activeSection === 'feedback'">
      <AdminFeedbackPanel />
    </template>

    <!-- ==================== 10. 系统：操作审计快照 ==================== -->
    <template v-else-if="activeSection === 'logs'">
      <!-- SEC-03 服务端安全审计日志（真实落盘留痕） -->
      <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 mb-6">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <ScrollText class="w-4 h-4 text-rose-600" />
            <span>服务端安全审计日志</span>
            <span class="text-[11px] font-normal text-slate-400">共 {{ serverAuditTotal }} 条 · 显示最近 200 条</span>
          </h3>
          <button type="button" @click="loadServerAudit" class="text-xs font-semibold text-blue-700 hover:underline cursor-pointer">刷新</button>
        </div>
        <p v-if="serverAuditState === 'loading'" class="text-xs text-slate-400">加载中…</p>
        <p v-else-if="serverAuditState === 'denied'" class="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">当前账号无审计读取权限（audit:read），仅授权管理角色可查看。</p>
        <p v-else-if="serverAuditState === 'error'" class="text-xs text-rose-700 bg-rose-50 rounded-lg px-3 py-2">审计日志加载失败，请稍后重试。</p>
        <div v-else-if="serverAuditEntries.length === 0" class="text-xs text-slate-400">暂无审计记录（关键操作发生后自动留痕）。</div>
        <div v-else class="max-h-[420px] overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-100">
          <div v-for="e in serverAuditEntries" :key="e.id" class="px-3 py-2 flex items-start justify-between gap-3 text-xs">
            <div class="min-w-0">
              <div class="font-bold text-slate-900">{{ e.action }}</div>
              <div class="text-[11px] text-slate-500 truncate">{{ e.targetLabel || e.targetId || '—' }}<template v-if="e.reason"> · {{ e.reason }}</template></div>
            </div>
            <div class="text-right shrink-0">
              <div class="text-[11px] font-semibold text-slate-600 tabular-nums">{{ e.operator }}</div>
              <div class="text-[10px] text-slate-400 tabular-nums">{{ new Date(e.at).toLocaleString('zh-CN', { hour12: false }) }}</div>
            </div>
          </div>
        </div>
      </div>
      <AdminRbacAuditPanel mode="LOGS" />
    </template>
    </template>

    <!-- ==================== 弹窗集合 ==================== -->
    <!-- Banner 新建/编辑弹窗 -->
    <NModal
      v-model:show="isBannerModalOpen"
      preset="card"
      :title="editingBannerId ? '编辑运营 Banner 宣传位' : '新建运营 Banner 宣传位'"
      style="width: 520px; max-width: 95vw;"
    >
      <div class="space-y-3.5 text-xs">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">宣传主标题 (必填)</label>
          <NInput v-model:value="bannerForm.title" placeholder="如：2026 全员文化季启航" />
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">副标题描述</label>
          <NInput v-model:value="bannerForm.subtitle" placeholder="点亮企业价值观微光..." />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">角标标签</label>
            <NInput v-model:value="bannerForm.tag" placeholder="如：重磅活动" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">按钮文案</label>
            <NInput v-model:value="bannerForm.buttonText" placeholder="如：立即参与" />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">跳转路径</label>
            <NInput v-model:value="bannerForm.linkUrl" placeholder="/culture" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">定向受众</label>
            <NSelect v-model:value="bannerForm.targetAudience" :options="audienceOptions" />
          </div>
        </div>
        <div class="pt-3 border-t border-slate-100 flex justify-end gap-2.5">
          <NButton size="small" @click="isBannerModalOpen = false">取消</NButton>
          <NButton size="small" type="primary" @click="handleSaveBanner">
            {{ editingBannerId ? '保存修改' : '发布上线' }}
          </NButton>
        </div>
      </div>
    </NModal>

    <!-- 新建活动弹窗 -->
    <NModal
      v-model:show="isActivityModalOpen"
      preset="card"
      title="发布新企业文化活动"
      style="width: 520px; max-width: 95vw;"
    >
      <div class="space-y-3.5 text-xs">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">活动名称 (必填)</label>
          <NInput v-model:value="activityForm.title" placeholder="如：2026 AI Engineering Day 技术开放日" />
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">活动封面图（PNG/JPG/WEBP，≤2MB，不传则按分类自动配图）</label>
          <div class="flex items-start gap-3">
            <div class="w-28 h-20 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0" :class="activityImageAspect === '16:9' ? '' : 'w-20 h-20'">
              <img v-if="activityImagePreview" :src="activityImagePreview" alt="封面预览" class="w-full h-full object-cover" />
              <ImagePlus v-else class="w-7 h-7 text-slate-300" />
            </div>
            <div class="flex-1 space-y-1.5">
              <input type="file" accept="image/png,image/jpeg,image/webp" class="hidden" id="activity-img-input" @change="onActivityImagePick" />
              <label for="activity-img-input" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600 hover:border-blue-500 hover:text-blue-600 cursor-pointer">
                <ImagePlus class="w-3.5 h-3.5" />选择封面
              </label>
              <div class="flex items-center gap-1.5">
                <span class="text-[10px] text-slate-500">展示比例：</span>
                <NRadioGroup v-model:value="activityImageAspect" size="tiny">
                  <NRadioButton value="16:9">16:9 横版</NRadioButton>
                  <NRadioButton value="4:3">4:3 方版</NRadioButton>
                </NRadioGroup>
              </div>
              <p class="text-[10px] text-slate-400">{{ activityForm.cover ? '✓ 已上传（前台卡片按所设比例裁切展示）' : '未选择，将使用分类默认封面' }}</p>
            </div>
          </div>
          <p v-if="activityImageError" class="text-[11px] text-rose-600 mt-1">{{ activityImageError }}</p>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">活动分类</label>
            <NSelect v-model:value="activityForm.category" :options="activityCategoryOptions" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">活动时间</label>
            <NInput v-model:value="activityForm.startTime" placeholder="YYYY-MM-DD HH:mm" />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">活动地点</label>
            <NInput v-model:value="activityForm.location" placeholder="A座 3F 路演厅" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">名额上限</label>
            <NInputNumber v-model:value="activityForm.maxCount" :min="5" :max="1000" class="w-full" />
            <p class="text-[10px] text-slate-500 mt-1">与前台报名联动：报满自动转候补，正式人数不再增加</p>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">经验值奖励 (EXP)</label>
            <NInputNumber v-model:value="activityForm.expReward" :min="0" :max="1000" class="w-full" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">积分奖励 (Point)</label>
            <NInputNumber v-model:value="activityForm.pointReward" :min="0" :max="1000" class="w-full" />
          </div>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">活动简介</label>
          <NInput v-model:value="activityForm.description" type="textarea" :rows="2" placeholder="活动议程与亮点描述..." />
        </div>
        <div class="pt-3 border-t border-slate-100 flex justify-end gap-2.5">
          <NButton size="small" @click="isActivityModalOpen = false">取消</NButton>
          <NButton size="small" type="primary" @click="handleCreateActivity">确认发布</NButton>
        </div>
      </div>
    </NModal>

    <!-- 上架内部福利弹窗 -->
    <NModal
      v-model:show="isWelfareModalOpen"
      preset="card"
      :title="editingWelfareId ? '编辑公司内部福利' : '上架新公司内部福利'"
      style="width: 500px; max-width: 95vw;"
    >
      <div class="space-y-3.5 text-xs">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">福利名称 (必填)</label>
          <NInput v-model:value="welfareForm.title" placeholder="如：团队下午茶免单券" />
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">福利图片（PNG/JPG/WEBP，≤2MB）</label>
          <div class="flex items-center gap-3">
            <div class="w-16 h-16 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
              <img v-if="welfareImagePreview" :src="welfareImagePreview" alt="预览" class="w-full h-full object-cover" />
              <ImagePlus v-else class="w-6 h-6 text-slate-300" />
            </div>
            <div class="flex-1">
              <input type="file" accept="image/png,image/jpeg,image/webp" class="hidden" id="welfare-img-input" @change="onWelfareImagePick" />
              <label for="welfare-img-input" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600 hover:border-blue-500 hover:text-blue-600 cursor-pointer">
                <ImagePlus class="w-3.5 h-3.5" />选择图片
              </label>
              <p class="text-[10px] text-slate-400 mt-1">{{ welfareForm.image ? '✓ 已上传' : '未选择图片' }}</p>
            </div>
          </div>
          <p v-if="welfareImageError" class="text-[11px] text-rose-600 mt-1">{{ welfareImageError }}</p>
        </div>
        <!-- 编辑模式下积分/库存请在表格里单独改（带操作流水），这里不重复提供 -->
        <div v-if="!editingWelfareId" class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">兑换所需积分</label>
            <NInputNumber v-model:value="welfareForm.points" :min="50" :max="10000" :step="50" class="w-full" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">投放库存数量</label>
            <NInputNumber v-model:value="welfareForm.stock" :min="1" :max="500" class="w-full" />
          </div>
        </div>
        <p v-else class="text-[11px] text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
          积分与库存请在货架表格中单独调整（会记录操作流水）；此处仅修改名称、图片、分类、交付与描述。
        </p>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">福利分类</label>
            <NSelect v-model:value="welfareForm.category" :options="welfareCategoryOptions" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">交付核销方式</label>
            <NSelect v-model:value="welfareForm.deliveryType" :options="deliveryTypeOptions" />
          </div>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">福利亮点说明</label>
          <NInput v-model:value="welfareForm.desc" type="textarea" :rows="2" placeholder="描述福利使用规则与领取范围" />
        </div>
        <div class="pt-3 border-t border-slate-100 flex justify-end gap-2.5">
          <NButton size="small" @click="isWelfareModalOpen = false">取消</NButton>
          <NButton size="small" type="primary" @click="handleCreateWelfare">{{ editingWelfareId ? '保存修改' : '确认上架' }}</NButton>
        </div>
      </div>
    </NModal>

    <!-- 分类管理弹窗（2026-12-17：自定义增删） -->
    <NModal v-model:show="isCategoryModalOpen" preset="card" title="福利分类管理" style="width: 460px; max-width: 94vw;" :bordered="false">
      <div class="space-y-4 text-xs">
        <p class="text-slate-500 -mt-1">自定义分类会同步到上架表单；内置分类可重命名但不可删除。</p>
        <div class="space-y-2 max-h-64 overflow-y-auto">
          <div v-for="cat in mallCategories" :key="cat.key" class="flex items-center gap-2 p-2 rounded-lg border border-slate-100">
            <NInput :value="cat.label" size="tiny" class="flex-1" @update:value="(v: string) => { editingCategoryKey = cat.key; newCategoryLabel = v }" />
            <NButton size="tiny" type="primary" secondary @click="handleSaveCategory">保存</NButton>
            <NButton size="tiny" quaternary type="error" :disabled="cat.builtin" @click="handleDeleteCategory(cat.key)">
              <template #icon><Trash2 class="w-3.5 h-3.5" /></template>
            </NButton>
          </div>
        </div>
        <div class="border-t border-slate-100 pt-3">
          <label class="font-semibold text-slate-700 block mb-1.5">新增分类</label>
          <div class="flex gap-2">
            <NInput v-model:value="newCategoryLabel" size="small" placeholder="如：节日限定礼盒" class="flex-1" />
            <NButton size="small" type="primary" @click="editingCategoryKey = ''; handleSaveCategory()">添加</NButton>
          </div>
        </div>
      </div>
    </NModal>

    <!-- 库存操作流水弹窗 -->
    <NModal v-model:show="isStockLogModalOpen" preset="card" title="库存操作流水" style="width: 680px; max-width: 94vw;" :bordered="false">
      <div class="space-y-2 max-h-[60vh] overflow-y-auto text-xs">
        <div v-if="!stockLogs.length" class="text-center text-slate-400 py-8">暂无流水记录</div>
        <div v-for="lg in stockLogs" :key="lg.id" class="p-2.5 rounded-lg border border-slate-100 flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="font-bold text-slate-900">{{ lg.itemTitle }}</div>
            <div class="text-[11px] text-slate-500 mt-0.5">{{ lg.operatorName }} · {{ lg.reason }}</div>
          </div>
          <div class="text-right shrink-0">
            <div class="font-bold" :class="lg.delta >= 0 ? 'text-emerald-600' : 'text-rose-600'">
              {{ lg.oldStock }} → {{ lg.newStock }}（{{ lg.delta >= 0 ? '+' : '' }}{{ lg.delta }}）
            </div>
            <div class="text-[10px] text-slate-400 mt-0.5">{{ new Date(lg.createdAt).toLocaleString('zh-CN', { hour12: false }) }}</div>
          </div>
        </div>
      </div>
    </NModal>

    <!-- 颁发新荣誉弹窗 -->
    <NModal
      v-model:show="isHonorModalOpen"
      preset="card"
      title="颁发企业荣誉表彰"
      style="width: 500px; max-width: 95vw;"
    >
      <div class="space-y-3.5 text-xs">
        <div>
          <label class="font-semibold text-slate-700 block mb-1">荣誉称号 (必填)</label>
          <NInput v-model:value="honorForm.title" placeholder="如：Q4 敏捷协同标杆人物" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">获奖员工姓名 (必填)</label>
            <NInput v-model:value="honorForm.recipientName" placeholder="例如：林语澄" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">所属部门</label>
            <NInput v-model:value="honorForm.recipientDept" placeholder="请输入获奖人所属部门" />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="font-semibold text-slate-700 block mb-1">荣誉分类</label>
            <NSelect v-model:value="honorForm.category" :options="honorCategoryOptions" />
          </div>
          <div>
            <label class="font-semibold text-slate-700 block mb-1">评选年度</label>
            <NInput v-model:value="honorForm.year" placeholder="2026" />
          </div>
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">授奖事迹</label>
          <NInput v-model:value="honorForm.reason" type="textarea" :rows="2" placeholder="简述突出贡献与文化践行表现..." />
        </div>
        <div class="flex items-center justify-between py-1">
          <span class="font-semibold text-slate-700">同步入驻公司文化名人堂</span>
          <NSwitch v-model:value="honorForm.isHallOfFame" />
        </div>
        <div class="pt-3 border-t border-slate-100 flex justify-end gap-2.5">
          <NButton size="small" @click="isHonorModalOpen = false">取消</NButton>
          <NButton size="small" type="primary" @click="handleCreateHonor">确认颁发</NButton>
        </div>
      </div>
    </NModal>

    <!-- Banner 删除二次确认弹窗 -->
    <NModal
      :show="Boolean(bannerToDelete)"
      @update:show="val => { if (!val) bannerToDelete = null; }"
      preset="card"
      title="高危操作二次确认 · 下架并移除 Banner"
      style="width: 440px; max-width: 95vw;"
    >
      <div v-if="bannerToDelete" class="space-y-3.5 text-xs">
        <div class="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900">
          确认永久移除宣传位 <strong>「{{ bannerToDelete.title }}」</strong>？移除后员工工作台将不再展示该 Banner。
        </div>
        <div>
          <label class="font-semibold text-slate-700 block mb-1">移除原因（必填，写入操作审计快照）</label>
          <NInput
            v-model:value="bannerDeleteReason"
            type="textarea"
            :rows="2"
            placeholder="例如：活动周期已结束，更换 Q4 主推位..."
          />
        </div>
        <div class="pt-2 border-t border-slate-100 flex justify-end gap-2">
          <NButton size="small" @click="bannerToDelete = null">取消</NButton>
          <NButton size="small" type="error" @click="confirmDeleteBanner">确认移除并审计归档</NButton>
        </div>
      </div>
    </NModal>
  </div>
</template>
