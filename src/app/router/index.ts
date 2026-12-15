import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '@/views/home/HomeView.vue'

const DEFAULT_TITLE = 'WAMANI EXPERIENCE | Expediciones y Turismo Aventura en Chile'
const DEFAULT_DESCRIPTION =
  'Operador turístico oficial en Chile. Expediciones andinas, viñas, astroturismo y experiencias de montaña guiadas desde Santiago.'
const CANONICAL_ORIGIN = 'https://www.wamani.cl'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
      meta: {
        title: DEFAULT_TITLE,
        description: DEFAULT_DESCRIPTION,
        robots: 'index, follow'
      }
    },
    {
      path: '/experiencias',
      name: 'listing',
      component: () => import('@/views/experience-listing/ListingView.vue'),
      meta: {
        title: 'Catálogo de Experiencias y Tours desde Santiago | WAMANI EXPERIENCE',
        description:
          'Explora nuestras expediciones guiadas en la Cordillera de Santiago, Cajón del Maipo, Valle de Casablanca, Valparaíso y Viña del Mar.',
        robots: 'index, follow'
      }
    },
    {
      path: '/experiencias/:slug',
      name: 'detail',
      component: () => import('@/views/experience-detail/DetailView.vue'),
      meta: {
        title: 'Detalle de Experiencia | WAMANI EXPERIENCE',
        description: DEFAULT_DESCRIPTION,
        robots: 'index, follow'
      }
    },
    {
      path: '/checkout',
      name: 'checkout',
      component: () => import('@/views/checkout/CheckoutView.vue'),
      meta: {
        title: 'Reserva y Pago Seguro Webpay | WAMANI EXPERIENCE',
        description: 'Completa los datos de tus pasajeros y confirma tu reserva con Transbank Webpay Plus.',
        robots: 'noindex, nofollow'
      }
    },
    {
      path: '/cotizar/:code',
      name: 'quote',
      component: () => import('@/views/quote/QuoteCheckoutView.vue'),
      meta: {
        title: 'Cotización y Reserva Personalizada | WAMANI EXPERIENCE',
        description: 'Revisa tu cotización personalizada, elige fechas y horarios, y confirma tu reserva con Transbank Webpay Plus.',
        robots: 'noindex, nofollow'
      }
    },
    {
      path: '/nosotros',
      name: 'about',
      component: () => import('@/views/about/AboutView.vue'),
      meta: {
        title: 'Nosotros | Operador Turístico SERNATUR en Santiago | WAMANI',
        description:
          'Conoce al equipo de guías certificados SERNATUR detrás de Wamani Experience y nuestro compromiso con el ecoturismo seguro en Chile Central.',
        robots: 'index, follow'
      }
    },
    {
      path: '/terminos-y-condiciones',
      name: 'terms',
      component: () => import('@/views/legal/TermsView.vue'),
      meta: {
        title: 'Términos y Condiciones | WAMANI EXPERIENCE',
        description: 'Condiciones generales de contratación electrónica, cancelación y normativa SERNATUR de Wamani Experience SpA.',
        robots: 'index, follow'
      }
    },
    {
      path: '/politica-de-privacidad',
      name: 'privacy',
      component: () => import('@/views/legal/PrivacyView.vue'),
      meta: {
        title: 'Política de Privacidad | WAMANI EXPERIENCE',
        description: 'Tratamiento y protección de datos personales de pasajeros conforme a la Ley N° 19.628 en Chile.',
        robots: 'index, follow'
      }
    },
    {
      path: '/politica-de-cookies',
      name: 'cookies',
      component: () => import('@/views/legal/CookiesPolicyView.vue'),
      meta: {
        title: 'Política de Cookies | WAMANI EXPERIENCE',
        description: 'Información sobre cookies esenciales, funcionales y de preferencias en Wamani Experience.',
        robots: 'index, follow'
      }
    },
    {
      path: '/politica-de-reembolsos',
      name: 'refunds',
      component: () => import('@/views/legal/RefundPolicyView.vue'),
      meta: {
        title: 'Política de Reembolsos y Cancelación | WAMANI EXPERIENCE',
        description: 'Reglas transparentes de cancelación, reprogramación y reembolsos por clima o fuerza mayor.',
        robots: 'index, follow'
      }
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('@/views/admin/AdminView.vue'),
      meta: {
        title: 'Panel Administrativo | WAMANI EXPERIENCE',
        description: 'Consola interna de gestión operativa Wamani.',
        robots: 'noindex, nofollow'
      }
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/views/not-found/NotFoundView.vue'),
      meta: {
        title: 'Página no encontrada (404) | WAMANI EXPERIENCE',
        description: 'La ruta solicitada no existe en Wamani Experience.',
        robots: 'noindex, nofollow'
      }
    }
  ],
  scrollBehavior(to, _from, savedPosition) {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('wamani_scroll_top') === '1') {
      return { top: 0, left: 0 }
    }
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

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

router.afterEach((to) => {
  const title = (to.meta?.title as string) || DEFAULT_TITLE
  const description = (to.meta?.description as string) || DEFAULT_DESCRIPTION
  const robots = (to.meta?.robots as string) || 'index, follow'
  const canonicalUrl = `${CANONICAL_ORIGIN}${to.path === '/' ? '/' : to.path}`

  document.title = title
  upsertMetaTag('name', 'description', description)
  upsertMetaTag('name', 'robots', robots)
  upsertMetaTag('property', 'og:title', title)
  upsertMetaTag('property', 'og:description', description)
  upsertMetaTag('property', 'og:url', canonicalUrl)
  upsertMetaTag('name', 'twitter:title', title)
  upsertMetaTag('name', 'twitter:description', description)

  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!link) {
    link = document.createElement('link')
    link.setAttribute('rel', 'canonical')
    document.head.appendChild(link)
  }
  link.setAttribute('href', canonicalUrl)
})

export default router
