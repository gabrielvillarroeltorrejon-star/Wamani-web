<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, onErrorCaptured, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import {
  ShoppingBag,
  Globe,
  ChevronDown,
  Menu,
  X,
  Check,
  Home,
  Compass,
  ConciergeBell,
  Star,
  Users,
  MapPin,
  Mail
} from 'lucide-vue-next'
import CartDrawer from '@/widgets/cart-drawer/CartDrawer.vue'
import WhatsAppButton from '@/shared/ui/WhatsAppButton.vue'
import MountainDivider from '@/shared/ui/MountainDivider.vue'
import CookieConsentBanner from '@/shared/ui/CookieConsentBanner.vue'
import { useContentStore } from '@/shared/stores/contentStore'
import { useCartStore } from '@/shared/stores/cartStore'
import { useFocusTrap } from '@/shared/lib/useFocusTrap'
import { useSmoothScroll } from '@/shared/composables/useSmoothScroll'

const route = useRoute()
const contentStore = useContentStore()
const cartStore = useCartStore()

const isLightThemeRoute = computed(() => route.name !== 'admin')
const isSmoothScrollDisabled = computed(() => route.name === 'admin')
const { scrollTo: smoothScrollTo } = useSmoothScroll({ disabled: isSmoothScrollDisabled })

const activeNavSection = computed(() => {
  if (route.hash === '#opiniones') return 'reviews'
  if (route.hash === '#servicios') return 'services'
  if (route.name === 'home') return 'home'
  if (route.name === 'listing' || route.name === 'detail') return 'listing'
  if (route.name === 'about') return 'about'
  return ''
})

const isMobileMenuOpen = ref(false)
const mobileDrawerRef = ref<HTMLElement | null>(null)
const isScrolled = ref(false)
const isDesktopLangOpen = ref(false)
const isMobileLangOpen = ref(false)
const langDesktopRef = ref<HTMLElement | null>(null)
const langMobileRef = ref<HTMLElement | null>(null)
const currentLang = ref('es')
let langRetryTimer: ReturnType<typeof setInterval> | null = null
const runtimeError = ref<string | null>(null)

const languages = [
  { code: 'es', tag: 'ES', label: 'Español' },
  { code: 'en', tag: 'EN', label: 'English' },
  { code: 'pt', tag: 'PT', label: 'Português' },
  { code: 'fr', tag: 'FR', label: 'Français' },
  { code: 'it', tag: 'IT', label: 'Italiano' },
  { code: 'zh-CN', tag: 'ZH', label: '中文' }
]

const handleScroll = () => {
  isScrolled.value = window.scrollY > 40
}

const toggleMobileMenu = () => {
  isMobileMenuOpen.value = !isMobileMenuOpen.value
  document.body.style.overflow = isMobileMenuOpen.value ? 'hidden' : ''
}

const closeMobileMenu = () => {
  isMobileMenuOpen.value = false
  document.body.style.overflow = ''
}

useFocusTrap(mobileDrawerRef, isMobileMenuOpen, closeMobileMenu)

watch(() => route.fullPath, () => {
  closeMobileMenu()
  isDesktopLangOpen.value = false
  isMobileLangOpen.value = false
  runtimeError.value = null
  if (!route.hash) {
    scrollToTopNow()
    requestAnimationFrame(() => scrollToTopNow())
  }
})

onErrorCaptured((err) => {
  console.error('[Wamani View Error]', err)
  runtimeError.value = 'Ocurrió un inconveniente al cargar esta sección. Puedes reintentar o volver al inicio.'
  return false
})

const ensureGoogleTranslateLoaded = () => {
  if (typeof window === 'undefined') return
  if (!(window as any).googleTranslateElementInit) {
    (window as any).googleTranslateElementInit = () => {
      new (window as any).google.translate.TranslateElement({
        pageLanguage: 'es',
        includedLanguages: 'es,en,pt,fr,zh-CN,it'
      }, 'google_translate_element')
    }
  }

  if (!document.getElementById('google-translate-script')) {
    const script = document.createElement('script')
    script.id = 'google-translate-script'
    script.type = 'text/javascript'
    script.async = true
    script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit'
    document.head.appendChild(script)
  }
}

const setGoogTransCookie = (langCode: string) => {
  const hostname = window.location.hostname
  const isLocalOrIp = hostname === 'localhost' || hostname === '127.0.0.1' || /^\d+\.\d+\.\d+\.\d+$/.test(hostname)
  const rootDomain = hostname.replace(/^www\./, '')

  if (langCode === 'es') {
    document.cookie = 'googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/;'
    if (!isLocalOrIp) {
      document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; domain=.${rootDomain}; path=/;`
      if (hostname !== rootDomain) {
        document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; domain=.${hostname}; path=/;`
      }
    }
    return
  }

  document.cookie = `googtrans=/es/${langCode}; path=/; SameSite=Lax;`
  if (!isLocalOrIp) {
    document.cookie = `googtrans=/es/${langCode}; domain=.${rootDomain}; path=/; SameSite=Lax;`
    if (hostname !== rootDomain) {
      document.cookie = `googtrans=/es/${langCode}; domain=.${hostname}; path=/; SameSite=Lax;`
    }
  }
}

let scrollTopTimers: ReturnType<typeof setTimeout>[] = []
let cancelScrollPin: (() => void) | null = null

const clearScrollTopGuard = () => {
  scrollTopTimers.forEach((t) => clearTimeout(t))
  scrollTopTimers = []
  if (cancelScrollPin) {
    cancelScrollPin()
    cancelScrollPin = null
  }
}

const scrollToTopNow = () => {
  smoothScrollTo(0, true)
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior })
  document.documentElement.scrollTop = 0
  document.body.scrollTop = 0
  handleScroll()
}

const pinScrollToTop = () => {
  clearScrollTopGuard()
  scrollToTopNow()

  const onUserScroll = () => {
    clearScrollTopGuard()
  }
  const onKeyScroll = (e: KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Space', ' ', 'End', 'Home'].includes(e.key)) {
      clearScrollTopGuard()
    }
  }

  window.addEventListener('wheel', onUserScroll, { passive: true, once: true })
  window.addEventListener('touchstart', onUserScroll, { passive: true, once: true })
  window.addEventListener('keydown', onKeyScroll, { passive: true })

  cancelScrollPin = () => {
    window.removeEventListener('wheel', onUserScroll)
    window.removeEventListener('touchstart', onUserScroll)
    window.removeEventListener('keydown', onKeyScroll)
  }

  const rafId = requestAnimationFrame(() => scrollToTopNow())
  scrollTopTimers.push(
    setTimeout(() => { cancelAnimationFrame(rafId); scrollToTopNow() }, 150),
    setTimeout(() => scrollToTopNow(), 450),
    setTimeout(() => scrollToTopNow(), 900),
    setTimeout(() => {
      scrollToTopNow()
      clearScrollTopGuard()
    }, 1500)
  )
}

const reloadAtTop = () => {
  try {
    sessionStorage.setItem('wamani_scroll_top', '1')
  } catch {}
  if ('scrollRestoration' in window.history) {
    window.history.scrollRestoration = 'manual'
  }
  if (window.location.hash) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }
  scrollToTopNow()
  window.location.reload()
}

const applyLanguageSelection = (langCode: string) => {
  const select = document.querySelector('.goog-te-combo') as HTMLSelectElement | null
  if (select && Array.from(select.options).some((opt) => opt.value === langCode)) {
    select.value = langCode
    select.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }))
    return true
  }
  return false
}

const changeLanguage = (langCode: string) => {
  isDesktopLangOpen.value = false
  isMobileLangOpen.value = false

  if (langRetryTimer) {
    clearInterval(langRetryTimer)
    langRetryTimer = null
  }

  if (window.location.hash) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }

  currentLang.value = langCode
  setGoogTransCookie(langCode)

  if (langCode === 'es') {
    reloadAtTop()
    return
  }

  pinScrollToTop()

  if (applyLanguageSelection(langCode)) {
    pinScrollToTop()
    return
  }

  ensureGoogleTranslateLoaded()

  let attempts = 0
  langRetryTimer = setInterval(() => {
    attempts += 1
    if (applyLanguageSelection(langCode)) {
      if (langRetryTimer) {
        clearInterval(langRetryTimer)
        langRetryTimer = null
      }
      pinScrollToTop()
    } else if (attempts >= 24) {
      if (langRetryTimer) {
        clearInterval(langRetryTimer)
        langRetryTimer = null
      }
      reloadAtTop()
    }
  }, 250)
}

const handleDocumentClick = (e: MouseEvent) => {
  const target = e.target as Node
  if (langDesktopRef.value && !langDesktopRef.value.contains(target)) {
    isDesktopLangOpen.value = false
  }
  if (langMobileRef.value && !langMobileRef.value.contains(target)) {
    isMobileLangOpen.value = false
  }
}

const handlePageShow = () => {
  if (!window.location.hash) {
    scrollToTopNow()
    requestAnimationFrame(() => scrollToTopNow())
  }
}

onMounted(() => {
  if ('scrollRestoration' in window.history) {
    window.history.scrollRestoration = 'manual'
  }
  window.addEventListener('scroll', handleScroll, { passive: true })
  window.addEventListener('pageshow', handlePageShow)
  document.addEventListener('click', handleDocumentClick)
  handleScroll()

  let shouldResetScrollTop = false
  try {
    if (sessionStorage.getItem('wamani_scroll_top') === '1') {
      sessionStorage.removeItem('wamani_scroll_top')
      shouldResetScrollTop = true
    }
  } catch {}

  if (shouldResetScrollTop) {
    pinScrollToTop()
  } else if (!window.location.hash) {
    scrollToTopNow()
    requestAnimationFrame(() => scrollToTopNow())
  }

  // Solo cargar traductor automáticamente si el visitante ya tiene preferencia guardada distinta a español
  const match = document.cookie.match(/(?:^|;\s*)googtrans=\/es\/([^;]+)/)
  if (match?.[1] && match[1] !== 'es') {
    currentLang.value = match[1]
    ensureGoogleTranslateLoaded()
  }
})

onUnmounted(() => {
  window.removeEventListener('scroll', handleScroll)
  window.removeEventListener('pageshow', handlePageShow)
  document.removeEventListener('click', handleDocumentClick)
  clearScrollTopGuard()
  if (langRetryTimer) {
    clearInterval(langRetryTimer)
    langRetryTimer = null
  }
})
</script>

<template>
  <div class="app-layout" :class="{ 'wamani-theme-light': isLightThemeRoute, 'wamani-theme-dark': !isLightThemeRoute }">
    <a href="#main-content" class="visually-hidden-focusable position-fixed top-0 start-0 m-2 px-3 py-2 rounded-3 bg-dark text-white fw-bold" style="z-index: 2100;">
      Saltar al contenido principal
    </a>

    <!-- Navbar Fija Inteligente -->
    <header 
      v-if="route.name !== 'admin'" 
      class="navbar-sticky-wrapper fixed-top w-100 transition-all"
      style="z-index: 1040 !important;"
      :class="{
        'navbar-scrolled': isScrolled || route.name !== 'home',
        'navbar-scrolled-light': (isScrolled || route.name !== 'home') && isLightThemeRoute,
        'navbar-scrolled-dark': (isScrolled || route.name !== 'home') && !isLightThemeRoute,
        'navbar-transparent py-3 py-lg-4': !isScrolled && route.name === 'home'
      }"
    >
      <div class="container-fluid px-3 px-md-5 d-flex justify-content-between align-items-center position-relative">
        
        <!-- Logo compacto -->
        <router-link 
          to="/" 
          class="navbar-scrolled-logo d-flex align-items-center gap-2 text-decoration-none notranslate"
          translate="no"
          :class="{ 'opacity-100': isScrolled || route.name !== 'home', 'opacity-75': !isScrolled && route.name === 'home' }"
          aria-label="Ir al inicio de Wamani Experience"
        >
          <img src="/logo-wamani-sm.png" alt="Wamani Logo" height="34" width="34" class="d-inline-block navbar-brand-mark" />
          <span class="font-serif fw-bold fs-6 d-none d-sm-inline navbar-brand-text" style="letter-spacing: 0.14em;">WAMANI</span>
        </router-link>

        <!-- Navegación Desktop Centrada -->
        <nav aria-label="Navegación principal" class="nav-pill d-none d-lg-flex align-items-center gap-4 gap-xl-5 text-uppercase font-sans fw-medium mx-auto px-4 py-2" style="font-size: 0.8rem; letter-spacing: 0.14em;">
          <router-link to="/" class="text-decoration-none nav-link-custom" :class="{ 'is-nav-active': activeNavSection === 'home' }">Inicio</router-link>
          <router-link to="/experiencias" class="text-decoration-none nav-link-custom" :class="{ 'is-nav-active': activeNavSection === 'listing' }">Destinos &amp; Experiencias</router-link>
          <router-link :to="{ path: '/experiencias', hash: '#servicios' }" class="text-decoration-none nav-link-custom" :class="{ 'is-nav-active': activeNavSection === 'services' }">Servicios</router-link>
          <router-link :to="{ path: '/', hash: '#opiniones' }" class="text-decoration-none nav-link-custom" :class="{ 'is-nav-active': activeNavSection === 'reviews' }">Reseñas</router-link>
          <router-link to="/nosotros" class="text-decoration-none nav-link-custom" :class="{ 'is-nav-active': activeNavSection === 'about' }">Nosotros</router-link>
        </nav>

        <!-- Controles Desktop (Idiomas + Carrito) -->
        <div class="d-none d-lg-flex align-items-center gap-2">
          <button
            type="button"
            class="btn btn-link p-2 border-0 lh-1 text-decoration-none position-relative me-1 nav-icon-hover d-inline-flex align-items-center justify-content-center"
            style="min-width: 44px; min-height: 44px;"
            @click="cartStore.toggleCart"
            aria-label="Abrir carrito de reservas"
            title="Ver carrito"
          >
            <ShoppingBag :size="20" :stroke-width="1.6" aria-hidden="true" />
            <span v-if="cartStore.totalItems > 0" class="position-absolute top-0 start-100 translate-middle badge rounded-pill nav-cart-badge" style="font-size: 0.65rem;">
              {{ cartStore.totalItems }}
            </span>
          </button>

          <div ref="langDesktopRef" class="dropdown position-relative">
            <button
              type="button"
              class="btn btn-link p-2 border-0 lh-1 text-decoration-none d-flex align-items-center gap-1 nav-icon-hover"
              style="min-width: 44px; min-height: 44px;"
              @click.stop="isDesktopLangOpen = !isDesktopLangOpen"
              :aria-expanded="isDesktopLangOpen"
              aria-haspopup="true"
              aria-label="Cambiar idioma"
              title="Cambiar idioma"
            >
              <Globe :size="19" :stroke-width="1.6" aria-hidden="true" />
              <ChevronDown :size="13" :stroke-width="1.8" aria-hidden="true" />
            </button>
            <ul
              v-if="isDesktopLangOpen"
              class="dropdown-menu dropdown-menu-end show shadow-sm border-0 custom-dropdown-glass position-absolute end-0 mt-2 notranslate"
              translate="no"
              role="menu"
            >
              <li v-for="lang in languages" :key="lang.code" role="none">
                <button
                  type="button"
                  role="menuitem"
                  class="dropdown-item d-flex align-items-center gap-2"
                  :class="{ 'active-lang': currentLang === lang.code }"
                  @click="changeLanguage(lang.code)"
                >
                  <span class="badge bg-dark bg-opacity-50 text-accent font-monospace" style="font-size: 0.68rem;">{{ lang.tag }}</span>
                  <span>{{ lang.label }}</span>
                  <Check v-if="currentLang === lang.code" :size="14" :stroke-width="2" class="ms-auto text-accent" aria-hidden="true" />
                </button>
              </li>
            </ul>
          </div>
        </div>

        <!-- Controles Mobile / Tablet -->
        <div class="d-flex d-lg-none justify-content-end align-items-center gap-1">
          <button
            type="button"
            class="btn btn-link p-2 border-0 lh-1 text-decoration-none position-relative nav-icon-hover d-inline-flex align-items-center justify-content-center"
            style="min-width: 44px; min-height: 44px;"
            @click="cartStore.toggleCart"
            aria-label="Abrir carrito de reservas"
          >
            <ShoppingBag :size="20" :stroke-width="1.6" aria-hidden="true" />
            <span v-if="cartStore.totalItems > 0" class="position-absolute top-0 start-100 translate-middle badge rounded-pill nav-cart-badge" style="font-size: 0.65rem;">
              {{ cartStore.totalItems }}
            </span>
          </button>

          <div ref="langMobileRef" class="dropdown position-relative">
            <button
              type="button"
              class="btn btn-link p-2 border-0 lh-1 text-decoration-none nav-icon-hover d-inline-flex align-items-center justify-content-center gap-1"
              style="min-width: 44px; min-height: 44px;"
              @click.stop="isMobileLangOpen = !isMobileLangOpen"
              :aria-expanded="isMobileLangOpen"
              aria-haspopup="true"
              aria-label="Cambiar idioma"
            >
              <Globe :size="19" :stroke-width="1.6" aria-hidden="true" />
            </button>
            <ul
              v-if="isMobileLangOpen"
              class="dropdown-menu dropdown-menu-end show shadow-sm border-0 custom-dropdown-glass position-absolute end-0 mt-2 notranslate"
              translate="no"
              role="menu"
            >
              <li v-for="lang in languages" :key="lang.code" role="none">
                <button
                  type="button"
                  role="menuitem"
                  class="dropdown-item d-flex align-items-center gap-2"
                  :class="{ 'active-lang': currentLang === lang.code }"
                  @click="changeLanguage(lang.code)"
                >
                  <span class="badge bg-dark bg-opacity-50 text-accent font-monospace" style="font-size: 0.68rem;">{{ lang.tag }}</span>
                  <span>{{ lang.label }}</span>
                  <Check v-if="currentLang === lang.code" :size="14" :stroke-width="2" class="ms-auto text-accent" aria-hidden="true" />
                </button>
              </li>
            </ul>
          </div>

          <button
            type="button"
            class="btn btn-link p-2 border-0 lh-1 nav-icon-hover d-inline-flex align-items-center justify-content-center"
            style="min-width: 44px; min-height: 44px;"
            @click="toggleMobileMenu"
            aria-label="Abrir menú"
            :aria-expanded="isMobileMenuOpen"
          >
            <Menu :size="24" :stroke-width="1.6" aria-hidden="true" />
          </button>
        </div>

        <!-- Traductor oculto -->
        <div id="google_translate_element" class="position-absolute opacity-0" style="pointer-events: none; width: 1px; height: 1px; overflow: hidden;"></div>
      </div>
    </header>

    <!-- MENÚ LATERAL MÓVIL (DRAWER RESPONSIVO) -->
    <Teleport to="body">
      <Transition name="fade">
        <div
          v-if="isMobileMenuOpen"
          class="mobile-menu-backdrop"
          :class="{ 'mobile-menu-backdrop--light': isLightThemeRoute }"
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación móvil"
          @click="closeMobileMenu"
        >
          <div ref="mobileDrawerRef" class="mobile-menu-drawer d-flex flex-column" @click.stop>
            <div class="d-flex justify-content-between align-items-center pb-2 mb-2 drawer-header-border">
              <div class="d-flex align-items-center gap-2 notranslate" translate="no">
                <img src="/logo-wamani-sm.png" alt="Wamani" height="28" width="28" />
                <span class="font-serif fw-bold drawer-brand-title" style="font-size: 0.95rem; letter-spacing: 0.12em;">WAMANI</span>
              </div>
              <button type="button" class="btn btn-sm rounded-circle p-0 d-flex align-items-center justify-content-center drawer-close-btn" style="width: 34px; height: 34px;" @click="closeMobileMenu" aria-label="Cerrar menú móvil">
                <X :size="17" :stroke-width="1.8" aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Navegación móvil" class="d-flex flex-column gap-1 py-1">
              <router-link to="/" class="mobile-nav-link" :class="{ 'is-nav-active': activeNavSection === 'home' }" @click="closeMobileMenu">
                <Home :size="17" :stroke-width="1.7" class="me-2 flex-shrink-0 mobile-nav-icon" aria-hidden="true" />
                <span>Inicio</span>
              </router-link>
              <router-link to="/experiencias" class="mobile-nav-link" :class="{ 'is-nav-active': activeNavSection === 'listing' }" @click="closeMobileMenu">
                <Compass :size="17" :stroke-width="1.7" class="me-2 flex-shrink-0 mobile-nav-icon" aria-hidden="true" />
                <span>Destinos &amp; Experiencias</span>
              </router-link>
              <router-link :to="{ path: '/experiencias', hash: '#servicios' }" class="mobile-nav-link" :class="{ 'is-nav-active': activeNavSection === 'services' }" @click="closeMobileMenu">
                <ConciergeBell :size="17" :stroke-width="1.7" class="me-2 flex-shrink-0 mobile-nav-icon" aria-hidden="true" />
                <span>Servicios</span>
              </router-link>
              <router-link :to="{ path: '/', hash: '#opiniones' }" class="mobile-nav-link" :class="{ 'is-nav-active': activeNavSection === 'reviews' }" @click="closeMobileMenu">
                <Star :size="17" :stroke-width="1.7" class="me-2 flex-shrink-0 mobile-nav-icon" aria-hidden="true" />
                <span>Reseñas de Clientes</span>
              </router-link>
              <router-link to="/nosotros" class="mobile-nav-link" :class="{ 'is-nav-active': activeNavSection === 'about' }" @click="closeMobileMenu">
                <Users :size="17" :stroke-width="1.7" class="me-2 flex-shrink-0 mobile-nav-icon" aria-hidden="true" />
                <span>Quiénes Somos</span>
              </router-link>
            </nav>

            <div class="pt-2 mt-2 drawer-footer-border">
              <a :href="`https://wa.me/${contentStore.content.contact.whatsappNumber}?text=${encodeURIComponent(contentStore.content.contact.whatsappMessage)}`" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp-custom w-100 py-2 px-3 fw-semibold d-flex align-items-center justify-content-center gap-2" style="font-size: 0.84rem; border-radius: 12px;">
                <i class="bi bi-whatsapp" aria-hidden="true"></i>
                <span>Contactar por WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>

    <main id="main-content" tabindex="-1">
      <div v-if="runtimeError" class="container py-5 mt-5">
        <div class="alert alert-warning d-flex flex-column flex-sm-row align-items-center justify-content-between gap-3 rounded-4 shadow-sm">
          <span><i class="bi bi-exclamation-triangle-fill me-2" aria-hidden="true"></i>{{ runtimeError }}</span>
          <router-link to="/" class="btn btn-sm btn-dark fw-bold rounded-pill px-3" @click="runtimeError = null">Volver al Inicio</router-link>
        </div>
      </div>
      <RouterView v-else />
    </main>

    <!-- Cumbres Andinas en el remate superior del Footer -->
    <MountainDivider v-if="route.name !== 'admin'" />

    <!-- Footer Corporativo Compacto y Organizado (Desktop + Mobile) -->
    <footer v-if="route.name !== 'admin'" class="premium-footer text-white pt-4 pb-3 font-sans">
      <div class="container py-2">
        <div class="row g-3 g-lg-4 align-items-start justify-content-between">
          <!-- Columna 1: Marca, Descripción y Acreditaciones -->
          <div class="col-12 col-lg-4 footer-block-mobile">
            <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
              <div class="d-flex align-items-center gap-2 gap-sm-3 min-width-0 notranslate" translate="no">
                <img src="/logo-wamani-sm.png" alt="Wamani Logo" height="42" width="42" loading="lazy" class="flex-shrink-0" />
                <div class="min-width-0">
                  <p class="font-serif fw-bold h5 mb-0 text-white lh-1" style="font-size: clamp(1.05rem, 4.2vw, 1.25rem);">Wamani Experience</p>
                  <p class="mb-0 mt-1" style="font-size: 0.74rem; color: #E3F0EE;">
                    <i class="bi bi-patch-check-fill me-1" aria-hidden="true"></i>Reg. SERNATUR N° {{ contentStore.content.legal.sernaturRegistry }}
                  </p>
                </div>
              </div>

              <!-- Acreditaciones arriba a la derecha en móvil -->
              <div class="d-flex d-lg-none align-items-center gap-2 flex-shrink-0">
                <a :href="contentStore.content.legal.sernaturUrl" target="_blank" rel="noopener noreferrer" title="Verificar Registro Nacional de Prestadores Turísticos SERNATUR" class="d-inline-flex align-items-center text-decoration-none">
                  <img :src="contentStore.content.about.accreditations.sernatur.imageUrl || '/sernatur.webp'" alt="Sernatur" width="60" height="24" loading="lazy" class="object-fit-contain" style="filter: brightness(0) invert(1); opacity: 0.94;" />
                </a>
                <img :src="contentStore.content.about.accreditations.marcaChile.imageUrl || '/Logo_MarcaChile_Caja Roja.webp'" alt="Marca Chile" width="54" height="24" loading="lazy" class="object-fit-contain" />
              </div>
            </div>

            <p class="small mb-2 mb-lg-3 pe-lg-2" style="color: rgba(244, 250, 249, 0.84); line-height: 1.55;">
              {{ contentStore.content.footer?.brandDescription || 'Operador turístico oficial en Chile. Expediciones andinas, viñedos, costa central y astroturismo con estándares de seguridad y excelencia.' }}
            </p>

            <div class="d-none d-lg-flex align-items-center gap-3">
              <a :href="contentStore.content.legal.sernaturUrl" target="_blank" rel="noopener noreferrer" title="Verificar Registro Nacional de Prestadores Turísticos SERNATUR" class="d-inline-flex align-items-center text-decoration-none">
                <img :src="contentStore.content.about.accreditations.sernatur.imageUrl || '/sernatur.webp'" alt="Sernatur" width="92" height="30" loading="lazy" class="object-fit-contain" style="filter: brightness(0) invert(1); opacity: 0.94;" />
              </a>
              <img :src="contentStore.content.about.accreditations.marcaChile.imageUrl || '/Logo_MarcaChile_Caja Roja.webp'" alt="Marca Chile" width="72" height="30" loading="lazy" class="object-fit-contain" />
            </div>
          </div>

          <!-- Columna 2: Explora -->
          <div class="col-12 col-sm-5 col-lg-2 footer-block-mobile">
            <h2 class="mb-2 fw-semibold" style="font-size: 0.88rem; color: #CFE6E3;">Explora</h2>
            <ul class="list-unstyled footer-explore-list mb-0 small">
              <li><router-link to="/" class="footer-link text-decoration-none nav-link-custom">Inicio</router-link></li>
              <li><router-link to="/experiencias" class="footer-link text-decoration-none nav-link-custom">Destinos &amp; Experiencias</router-link></li>
              <li><router-link :to="{ path: '/experiencias', hash: '#servicios' }" class="footer-link text-decoration-none nav-link-custom">Servicios</router-link></li>
              <li><router-link :to="{ path: '/', hash: '#opiniones' }" class="footer-link text-decoration-none nav-link-custom">Reseñas</router-link></li>
              <li><router-link to="/nosotros" class="footer-link text-decoration-none nav-link-custom">Nosotros</router-link></li>
            </ul>
          </div>

          <!-- Columna 3: Contacto (ancho completo en móvil para no cortar correo ni dirección) -->
          <div class="col-12 col-sm-7 col-lg-3 footer-block-mobile">
            <h2 class="mb-2 fw-semibold" style="font-size: 0.88rem; color: #CFE6E3;">Contacto</h2>
            <ul class="list-unstyled d-flex flex-column gap-2 mb-0 small" style="color: rgba(244, 250, 249, 0.86);">
              <li class="d-flex align-items-start gap-2">
                <MapPin :size="15" :stroke-width="1.6" class="flex-shrink-0 mt-1" style="color: #CFE6E3;" aria-hidden="true" />
                <span>{{ contentStore.content.contact.address }}</span>
              </li>
              <li class="d-flex align-items-start gap-2">
                <Mail :size="15" :stroke-width="1.6" class="flex-shrink-0 mt-1" style="color: #CFE6E3;" aria-hidden="true" />
                <span class="text-break" style="overflow-wrap: anywhere;">{{ contentStore.content.contact.email }}</span>
              </li>
            </ul>
          </div>

          <!-- Columna 4: Síguenos (fila compacta en móvil, columna limpia en escritorio) -->
          <div class="col-12 col-lg-3">
            <h2 class="mb-2 fw-semibold" style="font-size: 0.88rem; color: #CFE6E3;">Síguenos</h2>
            <ul class="list-unstyled footer-social-list mb-0 small">
              <li>
                <a :href="`https://wa.me/${contentStore.content.contact.whatsappNumber}?text=${encodeURIComponent(contentStore.content.contact.whatsappMessage)}`" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp Wamani Experience" class="footer-link footer-social-pill text-decoration-none d-inline-flex align-items-center gap-2 social-link-item">
                  <span class="d-flex align-items-center justify-content-center border border-white border-opacity-25 rounded-circle social-icon-wrapper" style="width: 34px; height: 34px; min-width: 34px;">
                    <i class="bi bi-whatsapp" aria-hidden="true"></i>
                  </span>
                  <span class="text-nowrap footer-social-label">{{ contentStore.content.contact.phone }}</span>
                </a>
              </li>
              <li>
                <a :href="contentStore.content.contact.instagramUrl" target="_blank" rel="noopener noreferrer" aria-label="Instagram Wamani Experience" class="footer-link footer-social-pill text-decoration-none d-inline-flex align-items-center gap-2 social-link-item">
                  <span class="d-flex align-items-center justify-content-center border border-white border-opacity-25 rounded-circle social-icon-wrapper" style="width: 34px; height: 34px; min-width: 34px;">
                    <i class="bi bi-instagram" aria-hidden="true"></i>
                  </span>
                  <span class="text-nowrap footer-social-label">Instagram</span>
                </a>
              </li>
              <li>
                <a :href="contentStore.content.contact.tripadvisorUrl" target="_blank" rel="noopener noreferrer" aria-label="TripAdvisor Wamani Experience" class="footer-link footer-social-pill text-decoration-none d-inline-flex align-items-center gap-2 social-link-item">
                  <span class="d-flex align-items-center justify-content-center border border-white border-opacity-25 rounded-circle social-icon-wrapper" style="width: 34px; height: 34px; min-width: 34px;">
                    <svg width="15" height="15" viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">
                      <path d="M175.335 281.334c0 24.483-19.853 44.336-44.336 44.336-24.484 0-44.337-19.853-44.336-44.336 0-24.484 19.853-44.337 44.337-44.337 24.483 0 44.336 19.853 44.336 44.337zm205.554-44.337c-24.48 0-44.336 19.853-44.336 44.337 0 24.483 19.855 44.336 44.336 44.336 24.481 0 44.334-19.853 44.334-44.336-.006-24.47-19.839-44.31-44.309-44.323l-.025-.01v-.004zm125.002 44.337c0 68.997-55.985 124.933-124.999 124.933a124.466 124.466 0 01-84.883-33.252l-40.006 43.527-40.025-43.576a124.45 124.45 0 01-84.908 33.3c-68.968 0-124.933-55.937-124.933-124.932A124.586 124.586 0 0146.889 189L6 144.517h90.839c96.116-65.411 222.447-65.411 318.557 0H506l-40.878 44.484a124.574 124.574 0 0140.769 92.333zm-290.31 0c0-46.695-37.858-84.55-84.55-84.55-46.691 0-84.55 37.858-84.55 84.55 0 46.691 37.859 84.55 84.55 84.55 46.692 0 84.545-37.845 84.55-84.54v-.013.003zM349.818 155.1a244.01 244.01 0 00-187.666 0C215.532 175.533 256 223.254 256 278.893c0-55.634 40.463-103.362 93.826-123.786l-.005-.006h-.003zm115.64 126.224c0-46.694-37.858-84.55-84.55-84.55-46.691 0-84.552 37.859-84.552 84.55 0 46.692 37.855 84.55 84.553 84.55 46.697 0 84.55-37.858 84.55-84.55z" fill-rule="nonzero"/>
                    </svg>
                  </span>
                  <span class="text-nowrap footer-social-label">TripAdvisor</span>
                </a>
              </li>
            </ul>
          </div>
        </div>

        <!-- Línea Inferior Legal Compacta -->
        <div class="row mt-4 pt-3 align-items-center g-2" style="border-top: 1px solid rgba(255, 255, 255, 0.15);">
          <div class="col-12 col-lg-7 text-center text-lg-start">
            <p class="mb-1 mb-lg-0 small notranslate" translate="no" style="font-size: 0.76rem; color: rgba(244, 250, 249, 0.9);">
              © 2026 {{ contentStore.content.legal.businessName }} · RUT {{ contentStore.content.legal.rut }}
            </p>
            <p class="mb-0 small" style="font-size: 0.72rem; color: rgba(244, 250, 249, 0.72);">
              {{ contentStore.content.footer?.operationTagline || 'Operación Zona Central & Cordillera' }} · Domicilio legal: {{ contentStore.content.legal.addressLegal }}, {{ contentStore.content.legal.city }}. Todos los derechos reservados.
            </p>
          </div>
          <div class="col-12 col-lg-5 text-center text-lg-end pe-lg-5">
            <div class="d-flex flex-wrap column-gap-3 row-gap-2 justify-content-center justify-content-lg-end small pe-lg-4 pt-1 pt-lg-0">
              <router-link to="/politica-de-privacidad" class="footer-link text-decoration-none nav-link-custom">Privacidad</router-link>
              <router-link to="/terminos-y-condiciones" class="footer-link text-decoration-none nav-link-custom">Términos y Condiciones</router-link>
              <router-link to="/politica-de-reembolsos" class="footer-link text-decoration-none nav-link-custom">Reembolsos</router-link>
              <router-link to="/politica-de-cookies" class="footer-link text-decoration-none nav-link-custom">Cookies</router-link>
            </div>
          </div>
        </div>
      </div>
    </footer>

    <!-- BARRA INFERIOR DE ACCIÓN MÓVIL -->
    <Transition name="slide-up-bottom">
      <div 
        v-if="isScrolled && !['checkout', 'quote', 'admin', 'detail', 'listing'].includes(String(route.name))" 
        class="mobile-bottom-cta-bar d-lg-none fixed-bottom p-2 px-3 shadow-lg"
        :class="{ 'mobile-bottom-cta-bar--light': isLightThemeRoute }"
      >
        <div class="d-flex align-items-center justify-content-between gap-2">
          <div class="d-flex flex-column me-1 notranslate" style="min-width: 0;" translate="no">
            <span class="small fw-bold mobile-bar-brand" style="font-size: 0.6rem; letter-spacing: 0.08em; line-height: 1.2;">WAMANI EXPERIENCE</span>
            <span class="fw-semibold text-truncate mobile-bar-sub" style="font-size: 0.74rem; line-height: 1.25;">{{ contentStore.content.footer?.mobileTagline || 'Expediciones en Chile' }}</span>
          </div>
          <div class="d-flex align-items-center gap-2 flex-shrink-0">
            <router-link 
              to="/experiencias" 
              class="btn btn-accent-navbar py-2 px-3 fw-bold text-uppercase d-flex align-items-center gap-1 shadow-sm text-decoration-none"
              style="font-size: 0.68rem; border-radius: 50px; min-height: 42px; padding-inline: 0.85rem;"
            >
              <Compass :size="14" :stroke-width="1.8" aria-hidden="true" />
              <span>Ver Tours</span>
            </router-link>
            <a 
              :href="`https://wa.me/${contentStore.content.contact.whatsappNumber}?text=${encodeURIComponent(contentStore.content.contact.whatsappMessage)}`" 
              target="_blank" 
              rel="noopener noreferrer"
              class="btn btn-whatsapp-custom py-2 px-2 fw-bold d-flex align-items-center justify-content-center shadow-sm"
              style="border-radius: 50px; font-size: 0.95rem; min-height: 42px; min-width: 42px;"
              aria-label="WhatsApp directo"
            >
              <i class="bi bi-whatsapp" aria-hidden="true"></i>
            </a>
          </div>
        </div>
      </div>
    </Transition>

    <WhatsAppButton
      v-if="!['admin', 'checkout', 'quote', 'detail'].includes(String(route.name))"
      :hide-mobile-when-bar="isScrolled && !['checkout', 'quote', 'admin', 'detail', 'listing'].includes(String(route.name))"
    />
    <CookieConsentBanner v-if="route.name !== 'admin'" />
    <CartDrawer v-if="route.name !== 'admin'" />
  </div>
</template>

<style scoped lang="scss">
@import '@/assets/styles/variables';

.app-layout {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.wamani-theme-dark {
  background-color: #072624;
  color: #F4FAF9;
}

main {
  flex: 1;
}

.navbar-transparent {
  background: linear-gradient(180deg, rgba(9, 47, 45, 0.42) 0%, rgba(9, 47, 45, 0) 100%);
  color: #FAFAFA;

  .navbar-brand-text,
  .nav-link-custom,
  .nav-icon-hover {
    color: #FAFAFA !important;
  }

  .nav-pill {
    background: transparent;
    border-color: transparent;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }

  .nav-cart-badge {
    background-color: #CFE6E3;
    color: #083432;
  }
}

.navbar-sticky-wrapper {
  transition: background 0.32s cubic-bezier(0.22, 1, 0.36, 1),
              border-color 0.32s ease,
              padding 0.28s cubic-bezier(0.22, 1, 0.36, 1),
              box-shadow 0.32s ease;
}

.navbar-scrolled {
  padding-top: 0.7rem !important;
  padding-bottom: 0.7rem !important;
}

.navbar-scrolled-light {
  background: rgba(227, 240, 238, 0.92) !important;
  backdrop-filter: blur(18px) !important;
  -webkit-backdrop-filter: blur(18px) !important;
  border-bottom: 1px solid rgba(20, 126, 121, 0.16) !important;
  box-shadow: 0 4px 24px -10px rgba(8, 52, 50, 0.14);

  .navbar-brand-text {
    color: #0D5B57 !important;
  }

  .nav-link-custom,
  .nav-icon-hover {
    color: #0B2423 !important;
  }

  .nav-link-custom:hover,
  .nav-link-custom.is-nav-active {
    color: #147E79 !important;
  }

  .nav-icon-hover:hover {
    color: #147E79 !important;
  }

  .nav-pill {
    background: transparent;
    border-color: transparent;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }

  .nav-cart-badge {
    background-color: #147E79;
    color: #F8FCFB;
  }
}

.navbar-scrolled-dark {
  background: rgba(8, 52, 50, 0.94) !important;
  backdrop-filter: blur(16px) !important;
  -webkit-backdrop-filter: blur(16px) !important;
  border-bottom: 1px solid rgba(207, 230, 227, 0.2) !important;

  .navbar-brand-text,
  .nav-link-custom,
  .nav-icon-hover {
    color: #F8FCFB !important;
  }

  .nav-cart-badge {
    background-color: #CFE6E3;
    color: #083432;
  }
}

.premium-footer {
  background: linear-gradient(180deg, #2A605C 0%, #245450 58%, #1E4845 100%);
}

.footer-link {
  color: rgba(244, 250, 249, 0.84) !important;
  transition: color 0.2s ease;

  &:hover {
    color: #FFFFFF !important;
  }
}

.social-icon-wrapper {
  transition: background-color 0.22s ease, border-color 0.22s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}

.footer-explore-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.footer-social-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

@media (max-width: 991.98px) {
  .premium-footer {
    padding-bottom: 5.5rem !important;
  }

  .footer-block-mobile {
    padding-bottom: 1rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  }

  .footer-explore-list {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .footer-social-list {
    flex-direction: row;
    flex-wrap: nowrap;
    align-items: center;
    gap: 0.75rem;
  }

  .footer-social-pill {
    padding: 0;
    border-radius: 999px;
    background: transparent;
    border: 0;
    gap: 0 !important;
  }

  .footer-social-pill .social-icon-wrapper {
    width: 42px !important;
    height: 42px !important;
    min-width: 42px !important;
    background: rgba(255, 255, 255, 0.09);
    border-color: rgba(255, 255, 255, 0.22) !important;
    font-size: 1.05rem;
  }

  .footer-social-label {
    display: none;
  }
}

.nav-pill {
  border-radius: 50px;
  border: 1px solid transparent;
  transition: background 0.25s ease, border-color 0.25s ease;
}

.nav-icon-hover {
  transition: color 0.22s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  &:hover {
    color: $beige-tierra !important;
    transform: scale(1.06);
  }
  &:active {
    transform: scale(0.96);
  }
}

.custom-dropdown-glass {
  background: rgba($verde-wamani-dark, 0.97) !important;
  backdrop-filter: blur(14px) !important;
  -webkit-backdrop-filter: blur(14px) !important;
  border-radius: 16px !important;
  border: 1px solid rgba($beige-tierra, 0.35) !important;
  padding: 0.5rem 0;
  min-width: 170px;

  .dropdown-item {
    color: $blanco-andino !important;
    transition: background 0.2s ease, color 0.2s ease;
    padding: 0.5rem 1.25rem;
    background: transparent;
    border: 0;
    width: 100%;
    text-align: left;

    &:hover, &:focus-visible, &.active-lang {
      background: rgba($beige-tierra, 0.2) !important;
      color: $beige-tierra !important;
    }
  }
}

.navbar-scrolled-logo {
  transition: opacity 0.25s cubic-bezier(0.22, 1, 0.36, 1), transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
}

.pointer-events-none {
  pointer-events: none !important;
}

.btn-accent-navbar {
  background-color: $verde-wamani;
  color: $blanco-andino !important;
  border-radius: 999px;
  padding: 0.5rem 1.25rem;
  font-size: 0.78rem;
  letter-spacing: 0.08em;
  transition: all 0.24s cubic-bezier(0.22, 1, 0.36, 1);
  border: 1px solid rgba($beige-tierra, 0.4);
  box-shadow: 0 4px 15px rgba(20, 126, 121, 0.35);

  &:hover {
    background-color: $verde-wamani-dark;
    transform: translateY(-2px);
  }

  &:active {
    transform: scale(0.96);
  }
}

.nav-link-custom {
  position: relative;
  transition: color 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease;
  opacity: 0.9;

  &::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: -4px;
    height: 1.5px;
    background-color: currentColor;
    transform: scaleX(0);
    transform-origin: center;
    transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
  }

  &:hover,
  &.is-nav-active {
    opacity: 1;

    &::after {
      transform: scaleX(1);
    }
  }
}

.navbar-transparent .nav-link-custom:hover,
.navbar-scrolled-dark .nav-link-custom:hover {
  color: $beige-tierra !important;
}

.social-link-item {
  display: inline-flex !important;
  align-items: center !important;
  gap: 0.5rem !important;
  text-decoration: none;
  transition: color 0.22s cubic-bezier(0.22, 1, 0.36, 1);

  &:hover {
    color: $beige-tierra !important;
    .social-icon-wrapper {
      border-color: $beige-tierra !important;
      background-color: rgba($beige-tierra, 0.15);
      transform: scale(1.06);
    }
  }
}

.mobile-menu-backdrop {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background-color: rgba(8, 34, 33, 0.36);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  z-index: 2000;
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  padding: 0.75rem 0.75rem 1rem;
}

.mobile-menu-drawer {
  width: fit-content;
  min-width: 248px;
  max-width: calc(100vw - 1.5rem);
  height: auto;
  max-height: calc(100dvh - 1.75rem);
  overflow-y: auto;
  padding: 0.9rem 1rem 1rem;
  border-radius: 22px;
  background: rgba(20, 68, 65, 0.96);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 20px 50px -12px rgba(6, 30, 29, 0.42);
  transform-origin: top right;
  animation: popInTopRight 0.22s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.drawer-header-border {
  border-bottom: 1px solid rgba(255, 255, 255, 0.14);
}

.drawer-footer-border {
  border-top: 1px solid rgba(255, 255, 255, 0.14);
}

.drawer-brand-title {
  color: $blanco-andino;
}

.drawer-close-btn {
  border: 1px solid rgba(255, 255, 255, 0.24);
  color: $blanco-andino;
  background: rgba(255, 255, 255, 0.06);
  transition: background-color 0.2s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);

  &:active {
    transform: scale(0.94);
  }
}

.drawer-copy {
  color: rgba($blanco-andino, 0.75);
}

.mobile-nav-icon {
  color: #CFE6E3;
}

@keyframes popInTopRight {
  from {
    opacity: 0;
    transform: scale(0.94) translateY(-8px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

.mobile-nav-link {
  color: $blanco-andino !important;
  text-decoration: none;
  font-size: 0.96rem;
  font-weight: 500;
  padding: 0.56rem 0.78rem;
  border-radius: 12px;
  white-space: nowrap;
  transition: background-color 0.2s ease, color 0.2s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
  display: flex;
  align-items: center;
  min-height: 40px;

  &:hover, &:focus-visible, &.is-nav-active {
    background-color: rgba(255, 255, 255, 0.14);
    color: #FFFFFF !important;
    transform: translateX(3px);
  }
}

.mobile-menu-backdrop--light {
  background-color: rgba(11, 36, 35, 0.28);

  .mobile-menu-drawer {
    background: rgba(241, 247, 246, 0.96);
    border: 1px solid rgba(20, 126, 121, 0.16);
    box-shadow: 0 20px 50px -12px rgba(8, 52, 50, 0.24);
  }

  .drawer-header-border {
    border-bottom: 1px solid rgba(20, 126, 121, 0.12);
  }

  .drawer-footer-border {
    border-top: 1px solid rgba(20, 126, 121, 0.12);
  }

  .drawer-brand-title {
    color: #0D5B57;
  }

  .drawer-close-btn {
    border: 1px solid rgba(20, 126, 121, 0.2);
    color: #0D5B57;
    background: rgba(20, 126, 121, 0.06);
  }

  .drawer-copy {
    color: #4F6A68;
  }

  .mobile-nav-icon {
    color: #147E79;
  }

  .mobile-nav-link {
    font-family: $font-family-sans-serif;
    font-size: 0.96rem;
    font-weight: 500;
    color: #16302E !important;
    border-bottom: 0;
    border-radius: 12px;

    &:hover, &:focus-visible, &.is-nav-active {
      background-color: rgba(20, 126, 121, 0.11);
      color: #0D5B57 !important;
      font-weight: 600;
    }
  }
}

.mobile-bottom-cta-bar {
  background: rgba($verde-wamani-dark, 0.96) !important;
  backdrop-filter: blur(16px) !important;
  -webkit-backdrop-filter: blur(16px) !important;
  border-top: 1px solid rgba($beige-tierra, 0.3) !important;
  z-index: 1035 !important;

  .mobile-bar-brand {
    color: #F8FCFB;
  }

  .mobile-bar-sub {
    color: #E3F0EE;
  }

  &.mobile-bottom-cta-bar--light {
    background: rgba(227, 240, 238, 0.95) !important;
    border-top: 1px solid rgba(20, 126, 121, 0.18) !important;
    box-shadow: 0 -8px 28px rgba(8, 52, 50, 0.1) !important;

    .mobile-bar-brand {
      color: #147E79;
    }

    .mobile-bar-sub {
      color: #0B2423;
    }
  }
}

.slide-up-bottom-enter-active,
.slide-up-bottom-leave-active {
  transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.26s ease;
}

.slide-up-bottom-enter-from,
.slide-up-bottom-leave-to {
  transform: translateY(100%);
  opacity: 0;
}
</style>

<style lang="scss">
html,
body {
  overflow-anchor: none;
}
body {
  top: 0 !important;
}
iframe.goog-te-banner-frame,
iframe.VIpgJd-ZVi9od-ORHb-OEVmcd,
.goog-te-banner-frame.skiptranslate,
#goog-gt-tt {
  display: none !important;
}
</style>
