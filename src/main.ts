import { createApp } from 'vue'
import App from './App.vue'
import router from '@/app/router'
import { pinia } from '@/app/providers/pinia'

// Importar SCSS Global (variables y módulos selectivos de Bootstrap)
import '@/assets/styles/main.scss'

const app = createApp(App)

app.config.errorHandler = (err, _instance, info) => {
  console.error('[Wamani ErrorBoundary]', info, err)
}

app.use(pinia)
app.use(router)

if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
  window.history.scrollRestoration = 'manual'
}

router.isReady().then(() => {
  app.mount('#app')
  if (typeof window !== 'undefined' && !window.location.hash) {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior })
  }
})
