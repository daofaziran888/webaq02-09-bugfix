import { createRouter, createWebHistory } from './mini-router'

// 路由级代码分割：工作台与概览各自成块，首屏只拉当前路由需要的脚本。
const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'overview',
      component: () => import('@/views/Overview.vue'),
    },
    {
      path: '/:moduleKey',
      name: 'module',
      component: () => import('@/views/WorkbenchView.vue'),
      props: true,
    },
  ],
})

export default router
