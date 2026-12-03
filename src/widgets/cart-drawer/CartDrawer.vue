<template>
  <div>
    <!-- Overlay oscuro de fondo -->
    <div 
      v-if="cartStore.isCartOpen" 
      class="cart-overlay fade-enter-active" 
      @click="cartStore.closeCart"
    ></div>

    <!-- Panel lateral derecho del carrito -->
    <div 
      ref="drawerRef"
      class="cart-drawer modern-glass" 
      :class="{ 'is-open': cartStore.isCartOpen }"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      :aria-hidden="!cartStore.isCartOpen"
      :inert="!cartStore.isCartOpen"
    >
      <div class="cart-header border-bottom border-light border-opacity-10">
        <h2 id="cart-drawer-title" class="h4 mb-0 font-serif fw-bold text-white d-flex align-items-center gap-2">
          <i class="bi bi-bag-check" aria-hidden="true"></i> Tu Carrito
        </h2>
        <button
          type="button"
          class="btn btn-close-custom"
          aria-label="Cerrar carrito"
          @click="cartStore.closeCart"
        >
          <i class="bi bi-x-lg" aria-hidden="true"></i>
        </button>
      </div>

      <div class="cart-body custom-scrollbar">
        <div v-if="cartStore.items.length === 0" class="empty-cart flex-column text-center h-100 d-flex justify-content-center align-items-center">
          <div class="empty-icon-wrapper mb-4">
            <i class="bi bi-cart-x fs-1 text-white opacity-75" aria-hidden="true"></i>
          </div>
          <h3 class="h5 fw-bold text-white mb-2">Tu carrito está vacío</h3>
          <p class="text-white opacity-75 small mb-4">Descubre nuestras expediciones y comienza a planear tu próxima aventura.</p>
          <button type="button" class="btn btn-accent-glow rounded-pill px-5 py-2 fw-bold" @click="verTours">Explorar Tours</button>
        </div>

        <div v-else class="cart-items py-2">
          <div v-for="item in cartStore.items" :key="item.id" class="cart-item glass-card mb-3 position-relative">
            <button
              type="button"
              class="btn btn-sm btn-remove-item position-absolute top-0 end-0 m-2"
              :aria-label="`Eliminar ${item.tourTitle} del carrito`"
              @click="cartStore.removeFromCart(item.id)"
            >
              <i class="bi bi-trash3" aria-hidden="true"></i>
            </button>
            <div class="card-body p-3">
              <h3 class="h6 card-title fw-bold text-white mb-2 pe-5">{{ item.tourTitle }}</h3>
              <div class="d-flex align-items-center gap-2 text-white opacity-75 small mb-3">
                <i class="bi bi-calendar-event" aria-hidden="true"></i>
                <span>{{ item.scheduleDate }} • {{ item.scheduleTime }}</span>
              </div>
              
              <div class="ticket-list">
                <div v-for="(ticket, idx) in item.tickets" :key="idx" class="d-flex justify-content-between align-items-center small py-1 border-top border-light border-opacity-10 mt-1 pt-2">
                  <div class="d-flex align-items-center gap-2 text-white fw-medium">
                    <div class="d-inline-flex align-items-center gap-1 bg-dark bg-opacity-50 rounded-pill px-2 py-1">
                      <button
                        type="button"
                        class="btn btn-link text-white p-0 border-0 lh-1"
                        style="min-width: 24px; min-height: 24px;"
                        aria-label="Disminuir pasajeros"
                        @click="cartStore.updateItemQuantity(item.id, -1)"
                      >-</button>
                      <span class="px-1 fw-bold">{{ ticket.quantity }}×</span>
                      <button
                        type="button"
                        class="btn btn-link text-white p-0 border-0 lh-1"
                        style="min-width: 24px; min-height: 24px;"
                        aria-label="Aumentar pasajeros"
                        @click="cartStore.updateItemQuantity(item.id, 1)"
                      >+</button>
                    </div>
                    <span>{{ formatTicketType(ticket.type, ticket.quantity) }}</span>
                  </div>
                  <span class="text-accent fw-bold notranslate" translate="no">{{ formatCurrency(ticket.quantity * ticket.unitPrice) }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-if="cartStore.items.length > 0" class="cart-footer">
        <!-- Cupones -->
        <div class="coupon-section mb-4">
          <div v-if="cartStore.activeCoupon" class="coupon-active-badge p-3 d-flex justify-content-between align-items-center">
            <div class="d-flex align-items-center gap-2 text-white">
              <i class="bi bi-tag-fill text-accent" aria-hidden="true"></i>
              <span>Cupón <strong class="text-accent">{{ cartStore.activeCoupon.code }}</strong></span>
            </div>
            <button
              type="button"
              class="btn btn-sm text-white opacity-75 hover-opacity-100 p-1"
              aria-label="Quitar cupón de descuento"
              @click="cartStore.removeCoupon"
            >
              <i class="bi bi-x-circle fs-5" aria-hidden="true"></i>
            </button>
          </div>
          <div v-else class="coupon-input-group">
            <label for="cart-coupon-input" class="visually-hidden">Código de descuento</label>
            <div class="input-group">
              <input
                id="cart-coupon-input"
                v-model="couponCode"
                type="text"
                class="form-control glass-input"
                placeholder="Ingresa tu código..."
              >
              <button
                type="button"
                class="btn btn-glass-outline"
                :disabled="!couponCode || isApplyingCoupon"
                @click="applyCoupon"
              >
                <span v-if="isApplyingCoupon" class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                <span v-else>Aplicar</span>
              </button>
            </div>
            <small v-if="couponError" class="text-warning mt-2 d-block fw-medium">
              <i class="bi bi-exclamation-triangle-fill me-1" aria-hidden="true"></i>{{ couponError }}
            </small>
          </div>
        </div>

        <!-- Totales -->
        <div class="checkout-summary p-3 rounded-4 mb-4">
          <div class="d-flex justify-content-between mb-2 text-white opacity-75 small">
            <span>Subtotal</span>
            <span class="notranslate" translate="no">{{ formatCurrency(cartStore.subtotal) }}</span>
          </div>
          <div v-if="cartStore.discountAmount > 0" class="d-flex justify-content-between text-accent mb-2 small fw-medium">
            <span>Descuento aplicado</span>
            <span class="notranslate" translate="no">- {{ formatCurrency(cartStore.discountAmount) }}</span>
          </div>
          <hr class="border-light border-opacity-25 my-2">
          <div class="d-flex justify-content-between align-items-center text-white mt-2">
            <span class="fw-medium">Total Final</span>
            <div class="text-end notranslate" translate="no">
              <span class="fs-4 fw-bold text-accent d-block lh-1">{{ formatCurrency(cartStore.totalToPay) }}</span>
              <span class="small opacity-75" style="font-size: 0.72rem;">
                Ref. {{ formatConvertedFromCLP(cartStore.totalToPay, 'USD') }} USD • {{ formatConvertedFromCLP(cartStore.totalToPay, 'BRL') }} BRL
              </span>
            </div>
          </div>
        </div>

        <button type="button" class="btn btn-accent-glow w-100 py-3 fw-bold fs-5 d-flex justify-content-center align-items-center gap-2" @click="goToCheckout">
          <span>Finalizar Compra</span> <i class="bi bi-arrow-right" aria-hidden="true"></i>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useCartStore } from '@/shared/stores/cartStore';
import { useFocusTrap } from '@/shared/lib/useFocusTrap';
import { formatConvertedFromCLP, formatMoney } from '@/shared/lib/currency';

const cartStore = useCartStore();
const router = useRouter();

const drawerRef = ref<HTMLElement | null>(null);
const isCartOpen = computed(() => cartStore.isCartOpen);
const couponCode = ref('');
const couponError = ref('');
const isApplyingCoupon = ref(false);

useFocusTrap(drawerRef, isCartOpen, () => cartStore.closeCart());

const formatCurrency = (value: number) => formatMoney(value, 'CLP');

const formatTicketType = (type: string, qty: number) => {
  const map: Record<string, [string, string]> = {
    adult: ['Adulto', 'Adultos'],
    child: ['Niño', 'Niños'],
    student: ['Estudiante', 'Estudiantes'],
    foreigner: ['Extranjero', 'Extranjeros']
  };
  const pair = map[type] || ['Pasajero', 'Pasajeros'];
  return qty === 1 ? pair[0] : pair[1];
};

const applyCoupon = async () => {
  couponError.value = '';
  isApplyingCoupon.value = true;
  try {
    await cartStore.applyCoupon(couponCode.value);
    couponCode.value = '';
  } catch (error: any) {
    couponError.value = error.message || 'Cupón inválido.';
  } finally {
    isApplyingCoupon.value = false;
  }
};

const verTours = () => {
  cartStore.closeCart();
  router.push('/experiencias');
};

const goToCheckout = () => {
  cartStore.closeCart();
  router.push({
    path: '/checkout',
    query: {
      mode: 'cart',
      method: 'webpay'
    }
  });
};
</script>

<style scoped lang="scss">
@import '@/assets/styles/_variables.scss';

.cart-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background-color: rgba(13, 91, 87, 0.6);
  backdrop-filter: blur(8px);
  z-index: 1040;
  transition: opacity 0.25s ease;
}

.cart-drawer {
  position: fixed;
  top: 16px;
  right: -460px;
  width: 430px;
  max-width: calc(100vw - 32px);
  height: calc(100vh - 32px);
  z-index: 1050;
  box-shadow: 0 25px 60px rgba(0, 0, 0, 0.4);
  transition: right 0.28s cubic-bezier(0.22, 1, 0.36, 1), visibility 0.28s ease;
  display: flex;
  flex-direction: column;
  visibility: hidden;

  &.is-open {
    right: 16px;
    visibility: visible;
  }
}

.modern-glass {
  background: linear-gradient(145deg, rgba(20, 126, 121, 0.98) 0%, rgba(13, 91, 87, 0.99) 100%);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(231, 220, 195, 0.3);
  border-radius: 24px;
}

@media (max-width: 576px) {
  .cart-drawer {
    top: 8px;
    right: -100vw;
    width: calc(100vw - 16px);
    height: calc(100vh - 16px);
  }
  .cart-drawer.is-open {
    right: 8px;
  }
}

.cart-header {
  padding: 1.5rem 1.75rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.btn-close-custom {
  background: rgba(13, 91, 87, 0.9);
  border: 1px solid rgba(231, 220, 195, 0.55);
  border-radius: 50%;
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #FAFAFA;
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.2s ease;

  &:hover {
    background: #083D39;
    transform: scale(1.06);
  }
  &:active {
    transform: scale(0.96);
  }
}

.cart-body {
  flex: 1;
  overflow-y: auto;
  padding: 1.5rem 1.75rem;
}

.empty-icon-wrapper {
  width: 100px;
  height: 100px;
  background: rgba(255, 255, 255, 0.06);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.glass-card {
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
}

.btn-remove-item {
  color: rgba(250, 250, 250, 0.8);
  background: transparent;
  border: none;
  min-width: 36px;
  min-height: 36px;
  transition: color 0.2s ease;

  &:hover {
    color: #fca5a5;
  }
}

.cart-footer {
  padding: 1.5rem 1.75rem;
  background: rgba(0, 0, 0, 0.16);
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 0 0 24px 24px;
}

.coupon-active-badge {
  background: rgba(231, 220, 195, 0.15);
  border: 1px dashed rgba(231, 220, 195, 0.4);
  border-radius: 12px;
}

.glass-input {
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: #FAFAFA;
  border-radius: 12px 0 0 12px !important;

  &::placeholder { color: rgba(250, 250, 250, 0.65); }
  &:focus {
    background: rgba(255, 255, 255, 0.12);
    border-color: #E7DCC3;
    box-shadow: none;
    color: #FAFAFA;
  }
}

.btn-glass-outline {
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: #FAFAFA;
  border-radius: 0 12px 12px 0 !important;
  font-weight: 600;

  &:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.24);
    color: #FAFAFA;
  }
  &:disabled {
    opacity: 0.5;
  }
}

.checkout-summary {
  background: rgba(0, 0, 0, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.btn-accent-glow {
  background: #E7DCC3;
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: #1C1C1E;
  font-weight: 700;
  border-radius: 50px;
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.2);
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.22s ease;

  &:hover {
    background: #F7F4EC;
    transform: translateY(-2px);
    color: #0D5B57;
  }

  &:active {
    transform: scale(0.96);
  }
}

.font-serif {
  font-family: $font-family-serif;
  letter-spacing: 0.05em;
}

.text-accent {
  color: #E7DCC3 !important;
}
</style>
