/**
 * @license
 * 翼声 (Yisheng) - 完整路由配置与 SSO / RBAC / ABAC 导航守卫
 */
import { createRouter, createWebHistory } from 'vue-router';
import LoginView from '@/views/LoginView.vue';
import DashboardView from '@/views/DashboardView.vue';
import CommunityView from '@/views/CommunityView.vue';
import CultureView from '@/views/CultureView.vue';
import ActivitiesView from '@/views/ActivitiesView.vue';
import GrowthView from '@/views/GrowthView.vue';
import HonorView from '@/views/HonorView.vue';
import MallView from '@/views/MallView.vue';
import MessagesView from '@/views/MessagesView.vue';
import ProfileView from '@/views/ProfileView.vue';
import AdminView from '@/views/AdminView.vue';
import { useUserStore } from '@/stores/user';
import { useIamStore } from '@/stores/iam';

const router = createRouter({
  // 带 Vite base：GitHub Pages 在 /YI-SHENG/ 子路径，内网在根路径，
  // 不配这个的话 router.push('/login') 会跳出子路径导致 404
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      redirect: '/dashboard'
    },
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: { title: '统一身份认证 (SSO)', layout: 'auth', public: true }
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: DashboardView,
      meta: { title: '员工工作台', requiresAuth: true }
    },
    {
      path: '/community',
      name: 'community',
      component: CommunityView,
      meta: { title: '社区中心与夸夸墙', requiresAuth: true }
    },
    {
      path: '/culture',
      name: 'culture',
      component: CultureView,
      meta: { title: '企业文化中心', requiresAuth: true }
    },
    {
      path: '/activities',
      name: 'activities',
      component: ActivitiesView,
      meta: { title: '文化活动中心', requiresAuth: true }
    },
    {
      path: '/growth',
      name: 'growth',
      component: GrowthView,
      meta: { title: '成长中心', requiresAuth: true }
    },
    {
      path: '/honor',
      name: 'honor',
      component: HonorView,
      meta: { title: '荣誉中心与名人堂', requiresAuth: true }
    },
    {
      path: '/mall',
      name: 'mall',
      component: MallView,
      meta: { title: '积分商城', requiresAuth: true }
    },
    {
      path: '/messages',
      name: 'messages',
      component: MessagesView,
      meta: { title: '消息中心', requiresAuth: true }
    },
    {
      path: '/profile',
      name: 'profile',
      component: ProfileView,
      meta: { title: '个人中心', requiresAuth: true }
    },
    {
      path: '/admin',
      redirect: '/admin/overview'
    },
    {
      path: '/admin/:section(overview|content|praise|culture|tasks|accounts|moderation|audit|banners|operations|activities|mall-items|mall-orders|users|honors|rbac|settings|logs|feedback)',
      name: 'admin',
      component: AdminView,
      meta: {
        title: '翼声控制台 (运营后台)',
        layout: 'admin',
        requiresAuth: true,
        // 仅作"需要后台权限"标记，实际拦截按 admin:console:enter 权限码判定
        requiresRole: ['SUPER_ADMIN', 'DEPT_DIRECTOR', 'DEPT_MANAGER', 'DEPT_SUPERVISOR', 'EMPLOYEE']
      }
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/dashboard'
    }
  ],
  scrollBehavior() {
    return { top: 0 };
  }
});

router.beforeEach(async (to) => {
  const userStore = useUserStore();
  const isPublic = Boolean(to.meta?.public);

  if (!isPublic && !userStore.isAuthenticated) {
    return {
      path: '/login',
      query: { redirect: to.fullPath }
    };
  }

  // 2026-12-22：公司 SSO 回调带 code/state 落到 /login，即使残留旧 token 也要放行让回调消费
  const isSsoCallback = to.path === '/login' && !!to.query.code && !!to.query.state;
  if (to.path === '/login' && userStore.isAuthenticated && !isSsoCallback) {
    return '/dashboard';
  }

  const requiredRoles = to.meta?.requiresRole as string[] | undefined;
  if (requiredRoles?.length) {
    // 2026-12-09：进后台前先同步服务端 IAM 授权表。
    // 否则刷新页面/直达后台时，前端还没拿到授权，会把被授权的人误判成无权限并踢回工作台。
    const iamStore = useIamStore();
    await iamStore.pullFromServer(userStore.accessToken || '', true).catch(() => false);
    // 2026-12-10：不再按固定角色名单判断——职级角色（部门总监/经理/主管/师级）
    // 和自定义角色都是运行时配的，统一用「有没有后台入口权限码」判定。
    if (!userStore.can('admin:console:enter')) {
      return {
        path: '/dashboard',
        query: { denied: 'admin' }
      };
    }
  }

  return true;
});

router.afterEach((to) => {
  if (to.meta?.title) {
    document.title = `翼声企业文化平台 - ${to.meta.title}`;
  }
});

export default router;
