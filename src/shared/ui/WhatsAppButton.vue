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
    class="whatsapp-btn position-fixed align-items-center justify-content-center"
    :class="[
      hideMobileWhenBar ? 'd-none d-lg-flex' : 'd-flex',
      { 'whatsapp-lifted-mobile': route.name === 'detail' }
    ]"
    aria-label="Contactar por WhatsApp"
    title="Escríbenos por WhatsApp"
  >
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="26"
      height="26"
      viewBox="0 0 32 32"
      fill="none"
      shape-rendering="geometricPrecision"
      class="whatsapp-svg"
      aria-hidden="true"
    >
      <path
        fill="#FFFFFF"
        d="M16.004 3.2c-7.058 0-12.8 5.742-12.8 12.8 0 2.256.588 4.458 1.706 6.398L3.1 28.9l6.678-1.752a12.74 12.74 0 0 0 6.226 1.622h.006c7.056 0 12.796-5.744 12.8-12.8 0-3.42-1.332-6.634-3.75-9.052A12.72 12.72 0 0 0 16.004 3.2Zm0 23.406h-.006a10.6 10.6 0 0 1-5.408-1.48l-.388-.23-3.962 1.04 1.058-3.864-.252-.402a10.58 10.58 0 0 1-1.628-5.67c0-5.844 4.756-10.6 10.592-10.6 2.83 0 5.49 1.104 7.49 3.106a10.53 10.53 0 0 1 3.102 7.498c-.004 5.844-4.758 10.602-10.598 10.602Zm5.812-7.94c-.318-.16-1.886-.93-2.178-1.036-.292-.106-.504-.16-.716.16-.212.318-.822 1.036-1.008 1.248-.186.212-.372.24-.69.08-.318-.16-1.344-.496-2.56-1.58-.946-.844-1.586-1.888-1.772-2.206-.186-.318-.02-.49.14-.65.144-.142.318-.372.478-.558.16-.186.212-.318.318-.53.106-.212.054-.398-.026-.558-.08-.16-.716-1.726-.982-2.364-.258-.622-.52-.538-.716-.548l-.61-.01c-.212 0-.558.08-.85.398-.292.318-1.114 1.09-1.114 2.656s1.14 3.08 1.3 3.292c.16.212 2.244 3.428 5.438 4.806.76.328 1.352.524 1.814.67.762.242 1.456.208 2.004.126.612-.092 1.886-.772 2.152-1.516.266-.744.266-1.382.186-1.516-.08-.132-.292-.212-.61-.372Z"
      />
    </svg>
  </a>
</template>

<style scoped>
.whatsapp-btn {
  bottom: clamp(18px, 3.5vh, 26px);
  right: clamp(16px, 3vw, 24px);
  width: clamp(54px, 7vw, 60px);
  height: clamp(54px, 7vw, 60px);
  background: linear-gradient(145deg, #067D82 0%, #016E73 55%, #01595D 100%);
  border: 1.5px solid rgba(255, 255, 255, 0.72);
  border-radius: 50%;
  box-shadow:
    inset 0 0 0 2.5px rgba(1, 110, 115, 0.85),
    inset 0 0 0 3.5px rgba(255, 255, 255, 0.24),
    0 12px 28px -6px rgba(1, 70, 74, 0.45);
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.22s ease, background 0.22s ease, bottom 0.22s ease;
  z-index: 1040;
}

.whatsapp-svg {
  display: block;
  width: 26px;
  height: 26px;
  flex-shrink: 0;
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}

.whatsapp-btn:hover {
  transform: translateY(-2px) scale(1.05);
  background: linear-gradient(145deg, #098C92 0%, #027A80 55%, #016266 100%);
  box-shadow:
    inset 0 0 0 2.5px rgba(1, 110, 115, 0.85),
    inset 0 0 0 3.5px rgba(255, 255, 255, 0.38),
    0 16px 34px -6px rgba(1, 70, 74, 0.56);
}

.whatsapp-btn:hover .whatsapp-svg {
  transform: scale(1.04);
}

.whatsapp-btn:active {
  transform: scale(0.95);
}

@media (max-width: 991px) {
  .whatsapp-btn {
    bottom: 18px !important;
    width: 52px;
    height: 52px;
  }
  .whatsapp-svg {
    width: 24px;
    height: 24px;
  }
  .whatsapp-lifted-mobile {
    bottom: 86px !important;
  }
}

@media (prefers-reduced-motion: reduce) {
  .whatsapp-btn,
  .whatsapp-svg {
    transition: none;
  }
}
</style>
