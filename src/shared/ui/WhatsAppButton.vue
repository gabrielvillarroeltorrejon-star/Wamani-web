<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useContentStore } from '@/shared/stores/contentStore';

defineProps<{
  hideMobileWhenBar?: boolean;
}>();

const route = useRoute();
const contentStore = useContentStore();

const whatsappUrl = computed(() => {
  const phoneNumber = contentStore.content.contact.whatsappNumber || '56985673376';
  const message = contentStore.content.contact.whatsappMessage || 'Hola, me gustaría recibir más información sobre los tours de Wamani.';
  return `https://api.whatsapp.com/send/?phone=${phoneNumber}&text=${encodeURIComponent(message)}&type=phone_number&app_absent=0`;
});
</script>

<template>
  <a 
    :href="whatsappUrl" 
    target="_blank" 
    rel="noopener noreferrer" 
    class="whatsapp-btn position-fixed align-items-center justify-content-center text-white shadow-lg" 
    :class="[
      hideMobileWhenBar ? 'd-none d-lg-flex' : 'd-flex',
      { 'whatsapp-lifted-mobile': route.name === 'detail' }
    ]"
    aria-label="Contactar por WhatsApp"
  >
    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" fill="currentColor" class="bi bi-whatsapp" viewBox="0 0 16 16">
      <path d="M13.601 2.326A7.85 7.85 0 0 0 7.994 0C3.627 0 .068 3.558.064 7.926c0 1.399.366 2.76 1.057 3.965L0 16l4.204-1.102a7.9 7.9 0 0 0 3.79.965h.004c4.368 0 7.926-3.558 7.93-7.93A7.9 7.9 0 0 0 13.6 2.326zM7.994 14.521a6.6 6.6 0 0 1-3.356-.92l-.24-.144-2.494.654.666-2.433-.156-.251a6.56 6.56 0 0 1-1.007-3.505c0-3.626 2.957-6.584 6.591-6.584a6.56 6.56 0 0 1 4.66 1.931 6.56 6.56 0 0 1 1.928 4.66c-.004 3.639-2.961 6.592-6.592 6.592m3.615-4.934c-.197-.099-1.17-.578-1.353-.646-.182-.065-.315-.099-.445.099-.133.197-.513.646-.627.775-.114.133-.232.148-.43.05-.197-.1-.836-.308-1.592-.985-.59-.525-.985-1.175-1.103-1.372-.114-.198-.011-.304.088-.403.087-.088.197-.232.296-.346.1-.114.133-.198.198-.33.065-.134.034-.248-.015-.347-.05-.099-.445-1.076-.612-1.47-.16-.389-.323-.335-.445-.34-.114-.007-.247-.007-.38-.007a.73.73 0 0 0-.529.247c-.182.198-.691.677-.691 1.654s.71 1.916.81 2.049c.098.133 1.394 2.132 3.383 2.992.47.205.84.326 1.129.418.475.152.904.129 1.246.08.38-.058 1.171-.48 1.338-.943.164-.464.164-.86.114-.943-.049-.084-.182-.133-.38-.232"/>
    </svg>
  </a>
</template>

<style scoped>
.whatsapp-btn {
  bottom: clamp(18px, 3.5vh, 26px);
  right: clamp(16px, 3vw, 24px);
  width: clamp(52px, 7vw, 60px);
  height: clamp(52px, 7vw, 60px);
  background-color: #128C43;
  border-radius: 50%;
  box-shadow: 0 8px 24px rgba(18, 140, 67, 0.42);
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.22s ease, bottom 0.22s ease;
  z-index: 1040;
}

.whatsapp-btn:hover {
  transform: scale(1.06);
  background-color: #0E7236;
}

.whatsapp-btn:active {
  transform: scale(0.96);
  background-color: #0B5C2B;
}

@media (max-width: 991px) {
  .whatsapp-btn {
    bottom: 18px !important;
    width: 50px;
    height: 50px;
  }
  .whatsapp-lifted-mobile {
    bottom: 86px !important;
  }
}
</style>
