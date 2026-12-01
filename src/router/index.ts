import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '@/views/HomeView.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: HomeView, meta: { loader: true } },
    { path: '/squad', name: 'squad', component: () => import('@/views/SquadView.vue') },
    { path: '/players/:slug', name: 'player', component: () => import('@/views/PlayerView.vue'), props: true },
    { path: '/register/:token', name: 'register', component: () => import('@/views/RegisterView.vue'), props: true, meta: { bare: true } },
    ...(import.meta.env.DEV ? [{ path: '/lab/match-renderer', name: 'match-renderer-lab', component: () => import('@/views/lab/MatchRendererLab.vue'), meta: { bare: true } }] : []),
    { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFoundView.vue') }
  ],
  scrollBehavior: (to, _from, saved) => saved ?? (to.hash ? { el: to.hash, top: 80 } : { top: 0 })
})

router.afterEach((to) => {
  if (to.name !== 'player' && to.name !== 'register') document.title = 'Mekal Football Club'
})
