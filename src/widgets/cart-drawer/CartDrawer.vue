<template>
  <div>
    <!-- Overlay -->
    <div
      v-if="cartStore.isCartOpen"
      class="cart-overlay fade-enter-active"
      @click="cartStore.closeCart"
    ></div>

    <!-- Panel lateral derecho del carrito (Editorial Luminoso) -->
    <div
      ref="drawerRef"
      class="cart-drawer modern-ivory"
      :class="{ 'is-open': cartStore.isCartOpen }"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      :aria-hidden="!cartStore.isCartOpen"
      :inert="!cartStore.isCartOpen"
    >
      <div class="cart-header">
        <h2 id="cart-drawer-title" class="h4 mb-0 font-serif fw-semibold d-flex align-items-center gap-2" style="color: #0D5B57;">
          <ShoppingBag :size="20" :stroke-width="1.7" aria-hidden="true" />
          <span>Tu Carrito</span>
        </h2>
        <button
          type="button"
          class="btn btn-close-custom"
          aria-label="Cerrar carrito"
          @click="cartStore.closeCart"
        >
          <X :size="18" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>

      <div class="cart-body custom-scrollbar">
        <div v-if="cartStore.items.length === 0" class="empty-cart flex-column text-center h-100 d-flex justify-content-center align-items-center">
          <div class="empty-icon-wrapper mb-4">
            <ShoppingBag :size="36" :stroke-width="1.4" style="color: #147E79;" aria-hidden="true" />
          </div>
          <h3 class="h4 font-serif fw-semibold mb-2" style="color: #1C1C1E;">Tu carrito está vacío</h3>
          <p class="small mb-4" style="color: #4C4C4C; max-width: 260px;">
            Descubre nuestras expediciones y comienza a planear tu próxima aventura.
          </p>
          <button type="button" class="btn-wamani-editorial" @click="verTours">Explorar Tours</button>
        </div>

        <div v-else class="cart-items py-2">
          <div v-for="item in cartStore.items" :key="item.id" class="cart-item glass-card mb-3 position-relative">
            <button
              type="button"
              class="btn btn-sm btn-remove-item position-absolute top-0 end-0 m-2"
              :aria-label="`Eliminar ${item.tourTitle} del carrito`"
              @click="cartStore.removeFromCart(item.id)"
            >
              <Trash2 :size="16" :stroke-width="1.6" aria-hidden="true" />
            </button>
            <div class="card-body p-3">
              <h3 class="h6 font-serif fw-semibold mb-1 pe-5" style="color: #1C1C1E; font-size: 1.05rem;">{{ item.tourTitle }}</h3>
              <div class="d-flex align-items-center gap-2 small mb-3" style="color: #6E6D68;">
                <Calendar :size="13" :stroke-width="1.7" aria-hidden="true" />
                <span>{{ item.scheduleDate }} • {{ item.scheduleTime }}</span>
              </div>

              <div class="ticket-list">
                <div
                  v-for="(ticket, idx) in item.tickets"
                  :key="idx"
                  class="d-flex justify-content-between align-items-center small py-1 ticket-row mt-1 pt-2"
                >
                  <div class="d-flex align-items-center gap-2 fw-medium" style="color: #1C1C1E;">
                    <div class="d-inline-flex align-items-center gap-1 qty-pill rounded-pill px-2 py-1">
                      <button
                        type="button"
                        class="btn btn-link p-0 border-0 lh-1 qty-btn"
                        aria-label="Disminuir pasajeros"
                        @click="cartStore.updateItemQuantity(item.id, -1)"
                      >-</button>
                      <span class="px-1 fw-bold tabular-nums">{{ ticket.quantity }}×</span>
                      <button
                        type="button"
                        class="btn btn-link p-0 border-0 lh-1 qty-btn"
                        aria-label="Aumentar pasajeros"
                        @click="cartStore.updateItemQuantity(item.id, 1)"
                      >+</button>
                    </div>
                    <span>{{ formatTicketType(ticket.type, ticket.quantity) }}</span>
                  </div>
                  <span class="fw-bold tabular-nums notranslate" style="color: #0D5B57;" translate="no">
                    {{ formatCurrency(ticket.quantity * ticket.unitPrice) }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-if="cartStore.items.length > 0" class="cart-footer">
        <!-- Cupones -->
        <div class="coupon-section mb-3">
          <div v-if="cartStore.activeCoupon" class="coupon-active-badge p-3 d-flex justify-content-between align-items-center">
            <div class="d-flex align-items-center gap-2" style="color: #0D5B57;">
              <Tag :size="15" :stroke-width="1.8" aria-hidden="true" />
              <span>Cupón <strong>{{ cartStore.activeCoupon.code }}</strong></span>
            </div>
            <button
              type="button"
              class="btn btn-sm p-1"
              style="color: #4C4C4C;"
              aria-label="Quitar cupón de descuento"
              @click="cartStore.removeCoupon"
            >
              <X :size="16" :stroke-width="1.8" aria-hidden="true" />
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
                placeholder="Código promocional..."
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
            <small v-if="couponError" class="text-danger mt-2 d-block fw-medium">
              <i class="bi bi-exclamation-triangle-fill me-1" aria-hidden="true"></i>{{ couponError }}
            </small>
          </div>
        </div>

        <!-- Totales -->
        <div class="checkout-summary p-3 rounded-4 mb-3">
          <div class="d-flex justify-content-between mb-2 small" style="color: #4C4C4C;">
            <span>Subtotal</span>
            <span class="tabular-nums notranslate" translate="no">{{ formatCurrency(cartStore.subtotal) }}</span>
          </div>
          <div v-if="cartStore.discountAmount > 0" class="d-flex justify-content-between mb-2 small fw-semibold" style="color: #147E79;">
            <span>Descuento aplicado</span>
            <span class="tabular-nums notranslate" translate="no">- {{ formatCurrency(cartStore.discountAmount) }}</span>
          </div>
          <hr class="summary-hr my-2">
          <div class="d-flex justify-content-between align-items-center mt-2">
            <span class="fw-semibold" style="color: #1C1C1E;">Total Final</span>
            <div class="text-end tabular-nums notranslate" translate="no">
              <span class="fs-4 fw-bold d-block lh-1" style="color: #0D5B57;">{{ formatCurrency(cartStore.totalToPay) }}</span>
              <span class="small" style="color: #6E6D68; font-size: 0.72rem;">
                Ref. {{ formatConvertedFromCLP(cartStore.totalToPay, 'USD') }} USD • {{ formatConvertedFromCLP(cartStore.totalToPay, 'BRL') }} BRL
              </span>
            </div>
          </div>
        </div>

        <button type="button" class="btn-wamani-editorial w-100 py-3 d-flex justify-content-center align-items-center gap-2" @click="goToCheckout">
          <span>Finalizar Compra</span>
          <ArrowRight :size="16" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ShoppingBag, X, Trash2, Calendar, Tag, ArrowRight } from 'lucide-vue-next';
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
.cart-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background-color: rgba(9, 47, 45, 0.48);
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
  box-shadow: -12px 16px 48px rgba(9, 47, 45, 0.22);
  transition: right 0.28s cubic-bezier(0.22, 1, 0.36, 1), visibility 0.28s ease;
  display: flex;
  flex-direction: column;
  visibility: hidden;

  &.is-open {
    right: 16px;
    visibility: visible;
  }
}

.modern-ivory {
  background: #F6FAF9;
  border: 1px solid rgba(20, 126, 121, 0.16);
  border-radius: 22px;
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
  padding: 1.35rem 1.5rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid rgba(20, 126, 121, 0.12);
}

.btn-close-custom {
  background: #F1F7F6;
  border: 1px solid rgba(20, 126, 121, 0.2);
  border-radius: 50%;
  width: 42px;
  height: 42px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #0D5B57;
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.2s ease, color 0.2s ease;

  &:hover {
    background: #0D5B57;
    color: #F6FAF9;
  }

  &:active {
    transform: scale(0.95);
  }
}

.cart-body {
  flex: 1;
  overflow-y: auto;
  padding: 1.25rem 1.5rem;
}

.empty-icon-wrapper {
  width: 88px;
  height: 88px;
  background: #F1F7F6;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(20, 126, 121, 0.16);
}

.glass-card {
  background: #FFFFFF;
  border: 1px solid rgba(20, 126, 121, 0.14);
  border-radius: 16px;
  box-shadow: 0 4px 14px -6px rgba(9, 47, 45, 0.08);
}

.ticket-row {
  border-top: 1px solid rgba(20, 126, 121, 0.1);
}

.qty-pill {
  background-color: #F1F7F6;
  border: 1px solid rgba(20, 126, 121, 0.16);
  color: #1C1C1E;
}

.qty-btn {
  min-width: 24px;
  min-height: 24px;
  color: #0D5B57;
  font-weight: 700;
  text-decoration: none;
}

.btn-remove-item {
  color: #6E6D68;
  background: transparent;
  border: none;
  min-width: 36px;
  min-height: 36px;
  transition: color 0.2s ease;

  &:hover {
    color: #DC2626;
  }
}

.cart-footer {
  padding: 1.25rem 1.5rem;
  background: #F1F7F6;
  border-top: 1px solid rgba(20, 126, 121, 0.14);
  border-radius: 0 0 22px 22px;
}

.coupon-active-badge {
  background: #FFFFFF;
  border: 1px dashed rgba(20, 126, 121, 0.35);
  border-radius: 12px;
}

.glass-input {
  background: #FFFFFF;
  border: 1px solid rgba(20, 126, 121, 0.22);
  color: #1C1C1E;
  border-radius: 12px 0 0 12px !important;

  &::placeholder {
    color: #6E6D68;
  }
  &:focus {
    background: #FFFFFF;
    border-color: #147E79;
    box-shadow: none;
    color: #1C1C1E;
  }
}

.btn-glass-outline {
  background: #0D5B57;
  border: 1px solid #0D5B57;
  color: #F6FAF9;
  border-radius: 0 12px 12px 0 !important;
  font-weight: 600;

  &:hover:not(:disabled) {
    background: #147E79;
    color: #FFFFFF;
  }
  &:disabled {
    opacity: 0.5;
  }
}

.checkout-summary {
  background: #FFFFFF;
  border: 1px solid rgba(20, 126, 121, 0.14);
}

.summary-hr {
  border-color: rgba(20, 126, 121, 0.14);
  opacity: 1;
}
</style>
