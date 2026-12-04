<script setup lang="ts">
import { ref, onMounted, onUnmounted, onErrorCaptured, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import CartDrawer from '@/widgets/cart-drawer/CartDrawer.vue'
import WhatsAppButton from '@/shared/ui/WhatsAppButton.vue'
import MountainDivider from '@/shared/ui/MountainDivider.vue'
import CookieConsentBanner from '@/shared/ui/CookieConsentBanner.vue'
import { useContentStore } from '@/shared/stores/contentStore'
import { useCartStore } from '@/shared/stores/cartStore'
import { useFocusTrap } from '@/shared/lib/useFocusTrap'

const route = useRoute()
const contentStore = useContentStore()
const cartStore = useCartStore()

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

onMounted(() => {
  window.addEventListener('scroll', handleScroll, { passive: true })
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
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual'
    }
    pinScrollToTop()
    setTimeout(() => {
      if ('scrollRestoration' in window.history) {
        window.history.scrollRestoration = 'auto'
      }
    }, 1600)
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
  document.removeEventListener('click', handleDocumentClick)
  clearScrollTopGuard()
  if (langRetryTimer) {
    clearInterval(langRetryTimer)
    langRetryTimer = null
  }
})
</script>

<template>
  <div class="app-layout">
    <a href="#main-content" class="visually-hidden-focusable position-fixed top-0 start-0 m-2 px-3 py-2 rounded-3 bg-dark text-white fw-bold" style="z-index: 2100;">
      Saltar al contenido principal
    </a>

    <!-- Navbar Fija Inteligente -->
    <header 
      v-if="route.name !== 'admin'" 
      class="navbar-sticky-wrapper fixed-top w-100 transition-all"
      style="z-index: 1040 !important;"
      :class="{ 'navbar-scrolled': isScrolled || route.name !== 'home', 'navbar-transparent py-3 py-lg-4': !isScrolled && route.name === 'home' }"
    >
      <div class="container-fluid px-3 px-md-5 d-flex justify-content-between align-items-center position-relative">
        
        <!-- Logo compacto -->
        <router-link 
          to="/" 
          class="navbar-scrolled-logo d-flex align-items-center gap-2 text-decoration-none notranslate"
          translate="no"
          :class="{ 'opacity-100': isScrolled || route.name !== 'home', 'opacity-0 pointer-events-none': !isScrolled && route.name === 'home' }"
          aria-label="Ir al inicio de Wamani Experience"
        >
          <img src="/logo-wamani-sm.png" alt="Wamani Logo" height="34" width="34" class="d-inline-block" />
          <span class="font-serif fw-bold text-white fs-6 d-none d-sm-inline" style="letter-spacing: 0.12em;">WAMANI</span>
        </router-link>

        <!-- Navegación Desktop Centrada -->
        <nav aria-label="Navegación principal" class="nav-pill d-none d-lg-flex align-items-center gap-4 gap-xl-5 text-uppercase font-sans fw-medium mx-auto px-4 py-2" style="font-size: 0.85rem; letter-spacing: 0.12em;">
          <router-link to="/" class="text-white text-decoration-none nav-link-custom">Inicio</router-link>
          <router-link to="/experiencias" class="text-white text-decoration-none nav-link-custom">Destinos &amp; Experiencias</router-link>
          <router-link :to="{ path: '/experiencias', hash: '#servicios' }" class="text-white text-decoration-none nav-link-custom">Servicios</router-link>
          <router-link :to="{ path: '/', hash: '#opiniones' }" class="text-white text-decoration-none nav-link-custom">Reseñas</router-link>
          <router-link to="/nosotros" class="text-white text-decoration-none nav-link-custom">Nosotros</router-link>
        </nav>

        <!-- Controles Desktop (Idiomas + Carrito) -->
        <div class="d-none d-lg-flex align-items-center gap-3">
          <button
            type="button"
            class="btn btn-link text-white p-2 border-0 fs-5 lh-1 text-decoration-none position-relative me-1 nav-icon-hover d-inline-flex align-items-center justify-content-center"
            style="min-width: 44px; min-height: 44px;"
            @click="cartStore.toggleCart"
            aria-label="Abrir carrito de reservas"
            title="Ver carrito"
          >
            <i class="bi bi-cart3" aria-hidden="true"></i>
            <span v-if="cartStore.totalItems > 0" class="position-absolute top-0 start-100 translate-middle badge rounded-pill" style="font-size: 0.65rem; background-color: #E7DCC3; color: #0D5B57;">
              {{ cartStore.totalItems }}
            </span>
          </button>

          <div ref="langDesktopRef" class="dropdown position-relative">
            <button
              type="button"
              class="btn btn-link text-white p-2 border-0 fs-5 lh-1 text-decoration-none d-flex align-items-center gap-1 nav-icon-hover"
              style="min-width: 44px; min-height: 44px;"
              @click.stop="isDesktopLangOpen = !isDesktopLangOpen"
              :aria-expanded="isDesktopLangOpen"
              aria-haspopup="true"
              aria-label="Cambiar idioma"
              title="Cambiar idioma"
            >
              <i class="bi bi-globe2" aria-hidden="true"></i>
              <i class="bi bi-chevron-down" style="font-size: 0.68rem;" aria-hidden="true"></i>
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
                  <i v-if="currentLang === lang.code" class="bi bi-check2 ms-auto text-accent" aria-hidden="true"></i>
                </button>
              </li>
            </ul>
          </div>
        </div>

        <!-- Controles Mobile / Tablet -->
        <div class="d-flex d-lg-none w-100 justify-content-end align-items-center gap-2">
          <button
            type="button"
            class="btn btn-link text-white p-2 border-0 fs-5 lh-1 text-decoration-none position-relative nav-icon-hover d-inline-flex align-items-center justify-content-center"
            style="min-width: 44px; min-height: 44px;"
            @click="cartStore.toggleCart"
            aria-label="Abrir carrito de reservas"
          >
            <i class="bi bi-cart3" aria-hidden="true"></i>
            <span v-if="cartStore.totalItems > 0" class="position-absolute top-0 start-100 translate-middle badge rounded-pill" style="font-size: 0.65rem; background-color: #E7DCC3; color: #0D5B57;">
              {{ cartStore.totalItems }}
            </span>
          </button>

          <div ref="langMobileRef" class="dropdown position-relative">
            <button
              type="button"
              class="btn btn-link text-white p-2 border-0 fs-5 lh-1 text-decoration-none nav-icon-hover d-inline-flex align-items-center justify-content-center gap-1"
              style="min-width: 44px; min-height: 44px;"
              @click.stop="isMobileLangOpen = !isMobileLangOpen"
              :aria-expanded="isMobileLangOpen"
              aria-haspopup="true"
              aria-label="Cambiar idioma"
            >
              <i class="bi bi-globe2" aria-hidden="true"></i>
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
                  <i v-if="currentLang === lang.code" class="bi bi-check2 ms-auto text-accent" aria-hidden="true"></i>
                </button>
              </li>
            </ul>
          </div>

          <button
            type="button"
            class="btn btn-link text-white p-2 border-0 fs-2 lh-1 nav-icon-hover d-inline-flex align-items-center justify-content-center"
            style="min-width: 44px; min-height: 44px;"
            @click="toggleMobileMenu"
            aria-label="Abrir menú"
            :aria-expanded="isMobileMenuOpen"
          >
            <i class="bi bi-list" aria-hidden="true"></i>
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
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación móvil"
          @click="closeMobileMenu"
        >
          <div ref="mobileDrawerRef" class="mobile-menu-drawer p-4 d-flex flex-column justify-content-between" @click.stop>
            <div>
              <div class="d-flex justify-content-between align-items-center mb-4 pb-3 border-bottom border-secondary border-opacity-25">
                <div class="d-flex align-items-center gap-2 notranslate" translate="no">
                  <img src="/logo-wamani-sm.png" alt="Wamani" height="36" width="36" />
                  <span class="font-serif fw-bold text-white fs-5" style="letter-spacing: 0.1em;">WAMANI</span>
                </div>
                <button type="button" class="btn btn-outline-light btn-sm rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 44px; height: 44px;" @click="closeMobileMenu" aria-label="Cerrar menú móvil">
                  <i class="bi bi-x-lg" aria-hidden="true"></i>
                </button>
              </div>

              <nav aria-label="Navegación móvil" class="d-flex flex-column gap-3 py-2">
                <router-link to="/" class="mobile-nav-link" @click="closeMobileMenu">
                  <i class="bi bi-house-door me-2" style="color: #E7DCC3;" aria-hidden="true"></i>Inicio
                </router-link>
                <router-link to="/experiencias" class="mobile-nav-link" @click="closeMobileMenu">
                  <i class="bi bi-compass me-2" style="color: #E7DCC3;" aria-hidden="true"></i>Destinos &amp; Experiencias
                </router-link>
                <router-link :to="{ path: '/experiencias', hash: '#servicios' }" class="mobile-nav-link" @click="closeMobileMenu">
                  <i class="bi bi-stars me-2" style="color: #E7DCC3;" aria-hidden="true"></i>Servicios
                </router-link>
                <router-link :to="{ path: '/', hash: '#opiniones' }" class="mobile-nav-link" @click="closeMobileMenu">
                  <i class="bi bi-chat-heart me-2" style="color: #E7DCC3;" aria-hidden="true"></i>Reseñas de Clientes
                </router-link>
                <router-link to="/nosotros" class="mobile-nav-link" @click="closeMobileMenu">
                  <i class="bi bi-people me-2" style="color: #E7DCC3;" aria-hidden="true"></i>Quiénes Somos
                </router-link>
              </nav>
            </div>

            <div class="pt-4 border-top border-secondary border-opacity-25">
              <a :href="`https://wa.me/${contentStore.content.contact.whatsappNumber}?text=${encodeURIComponent(contentStore.content.contact.whatsappMessage)}`" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp-custom w-100 py-3 fw-bold d-flex align-items-center justify-content-center gap-2 mb-3">
                <i class="bi bi-whatsapp fs-5" aria-hidden="true"></i> Contactar por WhatsApp
              </a>
              <p class="small text-white opacity-75 text-center mb-0 notranslate" translate="no" style="font-size: 0.8rem;">
                © 2026 Wamani Experience • Santiago &amp; Cordillera, Chile
              </p>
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

    <!-- Mega Footer Corporativo -->
    <footer v-if="route.name !== 'admin'" class="premium-footer text-white pt-5 pb-4 font-sans">
      <div class="container py-4">
        <div class="row g-4 justify-content-between">
          <!-- Columna 1: Brand -->
          <div class="col-12 col-md-3">
            <div class="mb-3 notranslate" translate="no">
              <img src="/logo-wamani-sm.png" alt="Wamani Logo" height="55" width="55" loading="lazy" class="mb-3 d-block" />
              <p class="font-serif fw-bold h5 mb-0 text-white">Wamani Experience</p>
            </div>

            <div class="d-flex align-items-center gap-3 mb-2 ps-1">
              <a :href="contentStore.content.legal.sernaturUrl" target="_blank" rel="noopener noreferrer" title="Verificar Registro Nacional de Prestadores Turísticos SERNATUR" class="d-inline-flex align-items-center text-decoration-none">
                <img :src="contentStore.content.about.accreditations.sernatur.imageUrl || '/sernatur.webp'" alt="Sernatur" width="105" height="36" loading="lazy" class="object-fit-contain" style="filter: brightness(0) invert(1); opacity: 0.95;" />
              </a>
              <img :src="contentStore.content.about.accreditations.marcaChile.imageUrl || '/Logo_MarcaChile_Caja Roja.webp'" alt="Marca Chile" width="82" height="36" loading="lazy" class="object-fit-contain" />
            </div>
            <p class="small mb-3" style="font-size: 0.8rem; color: #F7F4EC;">
              <i class="bi bi-patch-check-fill me-1" aria-hidden="true"></i>Reg. SERNATUR N° {{ contentStore.content.legal.sernaturRegistry }}
            </p>

            <p class="text-white-50 small pe-md-2 lh-lg">
              {{ contentStore.content.footer?.brandDescription || 'Operador turístico oficial en Chile. Expediciones andinas, viñedos, costa central y astroturismo con estándares de seguridad y excelencia.' }}
            </p>
          </div>

          <!-- Columna 2: Quick Links -->
          <div class="col-6 col-md-2">
            <h2 class="text-uppercase mb-4 fw-bold" style="font-size: 0.85rem; letter-spacing: 0.1em; color: #E7DCC3;">Explora</h2>
            <ul class="list-unstyled d-flex flex-column gap-3 mb-0 small">
              <li><router-link to="/" class="text-white-50 text-decoration-none nav-link-custom">Inicio</router-link></li>
              <li><router-link to="/experiencias" class="text-white-50 text-decoration-none nav-link-custom">Destinos &amp; Experiencias</router-link></li>
              <li><router-link :to="{ path: '/experiencias', hash: '#servicios' }" class="text-white-50 text-decoration-none nav-link-custom">Servicios</router-link></li>
              <li><router-link :to="{ path: '/', hash: '#opiniones' }" class="text-white-50 text-decoration-none nav-link-custom">Reseñas</router-link></li>
              <li><router-link to="/nosotros" class="text-white-50 text-decoration-none nav-link-custom">Nosotros</router-link></li>
            </ul>
          </div>

          <!-- Columna 3: Contacto -->
          <div class="col-12 col-sm-6 col-md-3">
            <h2 class="text-uppercase mb-4 fw-bold" style="font-size: 0.85rem; letter-spacing: 0.1em; color: #E7DCC3;">Contacto</h2>
            <ul class="list-unstyled d-flex flex-column gap-3 mb-0 small text-white-50">
              <li class="d-flex align-items-center gap-2">
                <i class="bi bi-geo-alt-fill flex-shrink-0" style="width: 16px; text-align: center; color: #E7DCC3;" aria-hidden="true"></i>
                <span>{{ contentStore.content.contact.address }}</span>
              </li>
              <li class="d-flex align-items-center gap-2">
                <i class="bi bi-envelope-fill flex-shrink-0" style="width: 16px; text-align: center; color: #E7DCC3;" aria-hidden="true"></i>
                <span class="text-break" style="overflow-wrap: anywhere;">{{ contentStore.content.contact.email }}</span>
              </li>
            </ul>
          </div>

          <!-- Columna 4: Redes Sociales -->
          <div class="col-12 col-md-4">
            <h2 class="text-uppercase mb-4 fw-bold" style="font-size: 0.85rem; letter-spacing: 0.1em; color: #E7DCC3;">Síguenos</h2>
            <ul class="list-unstyled d-flex flex-column gap-3 mb-0 small text-white-50">
              <li>
                <a :href="`https://wa.me/${contentStore.content.contact.whatsappNumber}?text=${encodeURIComponent(contentStore.content.contact.whatsappMessage)}`" target="_blank" rel="noopener noreferrer" class="text-white-50 text-decoration-none d-flex align-items-center gap-2 social-link-item py-1">
                  <span class="d-flex align-items-center justify-content-center border border-white border-opacity-25 rounded-circle social-icon-wrapper" style="width: 44px; height: 44px; min-width: 44px; transition: all 0.25s;">
                    <i class="bi bi-whatsapp fs-6" aria-hidden="true"></i>
                  </span>
                  <span class="text-nowrap">{{ contentStore.content.contact.phone }}</span>
                </a>
              </li>
              <li>
                <a :href="contentStore.content.contact.instagramUrl" target="_blank" rel="noopener noreferrer" class="text-white-50 text-decoration-none d-flex align-items-center gap-2 social-link-item py-1">
                  <span class="d-flex align-items-center justify-content-center border border-white border-opacity-25 rounded-circle social-icon-wrapper" style="width: 44px; height: 44px; min-width: 44px; transition: all 0.25s;">
                    <i class="bi bi-instagram fs-6" aria-hidden="true"></i>
                  </span>
                  <span class="text-nowrap">Instagram</span>
                </a>
              </li>
              <li>
                <a :href="contentStore.content.contact.tripadvisorUrl" target="_blank" rel="noopener noreferrer" class="text-white-50 text-decoration-none d-flex align-items-center gap-2 social-link-item py-1">
                  <span class="d-flex align-items-center justify-content-center border border-white border-opacity-25 rounded-circle social-icon-wrapper" style="width: 44px; height: 44px; min-width: 44px; transition: all 0.25s;">
                    <svg width="17" height="17" viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">
                      <path d="M175.335 281.334c0 24.483-19.853 44.336-44.336 44.336-24.484 0-44.337-19.853-44.336-44.336 0-24.484 19.853-44.337 44.337-44.337 24.483 0 44.336 19.853 44.336 44.337zm205.554-44.337c-24.48 0-44.336 19.853-44.336 44.337 0 24.483 19.855 44.336 44.336 44.336 24.481 0 44.334-19.853 44.334-44.336-.006-24.47-19.839-44.31-44.309-44.323l-.025-.01v-.004zm125.002 44.337c0 68.997-55.985 124.933-124.999 124.933a124.466 124.466 0 01-84.883-33.252l-40.006 43.527-40.025-43.576a124.45 124.45 0 01-84.908 33.3c-68.968 0-124.933-55.937-124.933-124.932A124.586 124.586 0 0146.889 189L6 144.517h90.839c96.116-65.411 222.447-65.411 318.557 0H506l-40.878 44.484a124.574 124.574 0 0140.769 92.333zm-290.31 0c0-46.695-37.858-84.55-84.55-84.55-46.691 0-84.55 37.858-84.55 84.55 0 46.691 37.859 84.55 84.55 84.55 46.692 0 84.545-37.845 84.55-84.54v-.013.003zM349.818 155.1a244.01 244.01 0 00-187.666 0C215.532 175.533 256 223.254 256 278.893c0-55.634 40.463-103.362 93.826-123.786l-.005-.006h-.003zm115.64 126.224c0-46.694-37.858-84.55-84.55-84.55-46.691 0-84.552 37.859-84.552 84.55 0 46.692 37.855 84.55 84.553 84.55 46.697 0 84.55-37.858 84.55-84.55z" fill-rule="nonzero"/>
                    </svg>
                  </span>
                  <span class="text-nowrap">TripAdvisor</span>
                </a>
              </li>
            </ul>
          </div>
        </div>

        <!-- Línea Inferior Legal -->
        <div class="row border-top border-secondary border-opacity-25 mt-5 pt-4 align-items-center">
          <div class="col-12 col-lg-6 text-center text-lg-start mb-3 mb-lg-0">
            <p class="mb-1 small text-white-50 text-uppercase notranslate" translate="no" style="letter-spacing: 0.08em; font-size: 0.76rem;">
              © 2026 {{ contentStore.content.legal.businessName }} • RUT: {{ contentStore.content.legal.rut }}
            </p>
            <p class="mb-0 small text-white-50" style="font-size: 0.72rem;">
              {{ contentStore.content.footer?.operationTagline || 'Operación Zona Central & Cordillera' }} • Domicilio legal: {{ contentStore.content.legal.addressLegal }}, {{ contentStore.content.legal.city }}. Todos los derechos reservados.
            </p>
          </div>
          <div class="col-12 col-lg-6 text-center text-lg-end">
            <div class="d-flex flex-wrap gap-3 justify-content-center justify-content-lg-end small">
              <router-link to="/politica-de-privacidad" class="text-white-50 text-decoration-none nav-link-custom">Privacidad</router-link>
              <router-link to="/terminos-y-condiciones" class="text-white-50 text-decoration-none nav-link-custom">Términos y Condiciones</router-link>
              <router-link to="/politica-de-reembolsos" class="text-white-50 text-decoration-none nav-link-custom">Reembolsos</router-link>
              <router-link to="/politica-de-cookies" class="text-white-50 text-decoration-none nav-link-custom">Cookies</router-link>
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
      >
        <div class="d-flex align-items-center justify-content-between gap-2">
          <div class="d-flex flex-column text-white text-truncate me-2 notranslate" translate="no">
            <span class="small opacity-90 fw-bold text-truncate" style="font-size: 0.68rem; letter-spacing: 0.08em;">WAMANI EXPERIENCE</span>
            <span class="fw-semibold text-truncate" style="font-size: 0.8rem; color: #F7F4EC;">{{ contentStore.content.footer?.mobileTagline || 'Expediciones en Chile' }}</span>
          </div>
          <div class="d-flex align-items-center gap-2 flex-shrink-0">
            <router-link 
              to="/experiencias" 
              class="btn btn-accent-navbar py-2 px-3 fw-bold text-uppercase d-flex align-items-center gap-1 shadow-sm"
              style="font-size: 0.74rem; border-radius: 12px; min-height: 44px;"
            >
              <i class="bi bi-compass" aria-hidden="true"></i>
              <span>Ver Tours</span>
            </router-link>
            <a 
              :href="`https://wa.me/${contentStore.content.contact.whatsappNumber}?text=${encodeURIComponent(contentStore.content.contact.whatsappMessage)}`" 
              target="_blank" 
              rel="noopener noreferrer"
              class="btn btn-whatsapp-custom py-2 px-3 fw-bold d-flex align-items-center justify-content-center shadow-sm"
              style="border-radius: 12px; font-size: 0.95rem; min-height: 44px; min-width: 44px;"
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

main {
  flex: 1;
}

.navbar-transparent {
  background: transparent;
}

.navbar-sticky-wrapper {
  transition: all 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}

.navbar-scrolled {
  background: transparent !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  padding-top: 0.75rem !important;
  padding-bottom: 0.75rem !important;
  border-bottom: none !important;
}

@media (max-width: 991.98px) {
  .premium-footer {
    padding-bottom: 5.5rem !important;
  }
}

.nav-pill {
  background: rgba($verde-wamani, 0.55);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-radius: 50px;
  border: 1px solid rgba($beige-tierra, 0.3);
  transition: background 0.25s ease;
}

.navbar-scrolled .nav-pill {
  background: rgba($verde-wamani-dark, 0.92);
  border-color: rgba($beige-tierra, 0.5);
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
  transition: color 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  opacity: 0.92;

  &:hover {
    opacity: 1;
    color: $beige-tierra !important;
  }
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
  background-color: rgba(13, 91, 87, 0.85);
  backdrop-filter: blur(8px);
  z-index: 2000;
  display: flex;
  justify-content: flex-end;
}

.mobile-menu-drawer {
  width: 85%;
  max-width: 380px;
  height: 100%;
  background: rgba($verde-wamani-dark, 0.98);
  backdrop-filter: blur(16px);
  border-left: 1px solid rgba($beige-tierra, 0.25);
  box-shadow: -10px 0 40px rgba(0, 0, 0, 0.45);
  animation: slideInRight 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

@keyframes slideInRight {
  from { transform: translateX(100%); }
  to { transform: translateX(0); }
}

.mobile-nav-link {
  color: $blanco-andino !important;
  text-decoration: none;
  font-size: 1.1rem;
  font-weight: 500;
  padding: 0.75rem 1rem;
  border-radius: 12px;
  transition: background-color 0.22s ease, color 0.22s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  display: flex;
  align-items: center;
  min-height: 44px;

  &:hover, &:focus-visible, &.router-link-active {
    background-color: rgba($beige-tierra, 0.15);
    color: $beige-tierra !important;
    transform: translateX(6px);
  }
}

.mobile-bottom-cta-bar {
  background: rgba($verde-wamani-dark, 0.96) !important;
  backdrop-filter: blur(16px) !important;
  -webkit-backdrop-filter: blur(16px) !important;
  border-top: 1px solid rgba($beige-tierra, 0.3) !important;
  z-index: 1035 !important;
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
