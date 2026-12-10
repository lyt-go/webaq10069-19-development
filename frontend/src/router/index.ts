import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import ObservationsView from '@/views/ObservationsView.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/observations', name: 'observations', component: ObservationsView },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
