import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('@/views/home/HomeView.vue')
    },
    {
      path: '/experiencias',
      name: 'listing',
      component: () => import('@/views/experience-listing/ListingView.vue')
    },
    {
      path: '/experiencias/:slug',
      name: 'detail',
      component: () => import('@/views/experience-detail/DetailView.vue')
    },
    {
      path: '/checkout',
      name: 'checkout',
      component: () => import('@/views/checkout/CheckoutView.vue')
    },
    {
      path: '/nosotros',
      name: 'about',
      component: () => import('@/views/about/AboutView.vue')
    },
    {
      path: '/terminos-y-condiciones',
      name: 'terms',
      component: () => import('@/views/legal/TermsView.vue')
    },
    {
      path: '/politica-de-privacidad',
      name: 'privacy',
      component: () => import('@/views/legal/PrivacyView.vue')
    },
    {
      path: '/politica-de-cookies',
      name: 'cookies',
      component: () => import('@/views/legal/CookiesPolicyView.vue')
    },
    {
      path: '/politica-de-reembolsos',
      name: 'refunds',
      component: () => import('@/views/legal/RefundPolicyView.vue')
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('@/views/admin/AdminView.vue')
    }
  ],
  scrollBehavior(to, _from, savedPosition) {
    if (to.hash) {
      return { el: to.hash, behavior: 'smooth' }
    }
    if (savedPosition) {
      return savedPosition
    } else {
      return { top: 0, behavior: 'smooth' }
    }
  }
})

const CANONICAL_ORIGIN = 'https://wamani.cl'

router.afterEach((to) => {
  const canonicalUrl = `${CANONICAL_ORIGIN}${to.path === '/' ? '/' : to.path}`
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!link) {
    link = document.createElement('link')
    link.setAttribute('rel', 'canonical')
    document.head.appendChild(link)
  }
  link.setAttribute('href', canonicalUrl)
})

export default router
