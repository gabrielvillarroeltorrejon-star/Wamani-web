<script setup lang="ts">
import { ref, computed } from 'vue';
import { Clock, Globe2, ArrowUpRight, ArrowRight, MapPin } from 'lucide-vue-next';
import { useContentStore } from '@/shared/stores/contentStore';
import { useEditorialReveal } from '@/shared/composables/useEditorialReveal';
import { formatCLP, formatDestinationName, formatLanguages } from '@/shared/lib/formatters';
import { formatConvertedFromCLP } from '@/shared/lib/currency';

const contentStore = useContentStore();
const sectionRef = ref<HTMLElement | null>(null);
useEditorialReveal(sectionRef);

const filteredExperiences = computed(() => contentStore.activeExperiences.slice(0, 6));
const leadExperience = computed(() => filteredExperiences.value[0] || null);
const secondaryExperiences = computed(() => filteredExperiences.value.slice(1));
const totalExperiencesCount = computed(() => contentStore.activeExperiences.length);

const featuredTitle = computed(
  () => contentStore.content.home.featured?.title || 'Tours Destacados'
);
const featuredSubtitle = computed(
  () =>
    contentStore.content.home.featured?.subtitle ||
    'Explora nuestras experiencias más exclusivas y cotizadas'
);

const hasChildTariff = (childPrice: number | null | undefined) =>
  childPrice !== null && childPrice !== undefined && childPrice >= 0;
</script>

<template>
  <section
    id="experiencias-destacadas"
    ref="sectionRef"
    class="home-featured-catalog editorial-section-ivory py-4 py-lg-5"
  >
    <div class="container py-2 py-lg-3">
      <!-- Encabezado directo en H2 (sin kicker decorativo) -->
      <div class="row align-items-end justify-content-between g-4 mb-4 mb-lg-5" data-reveal>
        <div class="col-12 col-lg-8">
          <h2 class="editorial-heading display-5 mb-3">
            {{ featuredTitle }}
          </h2>
          <p class="editorial-lead mb-0 max-w-620">
            {{ featuredSubtitle }}
          </p>
        </div>
      </div>

      <!-- Composición Editorial Asimétrica: 1 Expedición Protagonista + Colección Curada -->
      <div v-if="leadExperience" class="d-flex flex-column gap-4 gap-lg-5">
        <!-- Expedición Protagonista Horizontal -->
        <router-link
          :to="`/experiencias/${leadExperience.slug}`"
          class="lead-exp-card text-decoration-none d-block"
          data-reveal
        >
          <div class="row g-0 align-items-stretch">
            <div class="col-12 col-lg-7">
              <div class="lead-exp-media position-relative overflow-hidden h-100">
                <img
                  :src="leadExperience.coverImage.url"
                  :alt="leadExperience.coverImage.alt || leadExperience.title"
                  width="960"
                  height="640"
                  loading="lazy"
                  decoding="async"
                  class="w-100 h-100 object-fit-cover featured-exp-img"
                  @error="($event.target as HTMLImageElement).src = '/hero-poster.jpg'"
                />
              </div>
            </div>

            <div class="col-12 col-lg-5 d-flex flex-column justify-content-between p-3 p-md-4 p-lg-5">
              <div>
                <div class="d-flex flex-wrap align-items-center gap-2 gap-md-3 mb-2 mb-md-3 featured-meta">
                  <span class="d-inline-flex align-items-center gap-1">
                    <MapPin :size="14" :stroke-width="1.8" aria-hidden="true" />
                    <span>{{ formatDestinationName(leadExperience.destinationId) }}</span>
                  </span>
                  <span class="meta-dot" aria-hidden="true">·</span>
                  <span class="d-inline-flex align-items-center gap-1">
                    <Clock :size="14" :stroke-width="1.8" aria-hidden="true" />
                    <span>{{ leadExperience.duration.value }} {{ leadExperience.duration.unit === 'hours' ? 'horas' : 'días' }}</span>
                  </span>
                </div>

                <h3 class="lead-exp-title mb-2 mb-md-3">
                  {{ leadExperience.title }}
                </h3>
                <p class="featured-exp-summary featured-exp-summary--lead mb-3 mb-md-4">
                  {{ leadExperience.summary || leadExperience.subtitle }}
                </p>

                <div v-if="leadExperience.languages && leadExperience.languages.length" class="featured-languages d-none d-md-inline-flex align-items-center gap-2 mb-4">
                  <Globe2 :size="14" :stroke-width="1.7" aria-hidden="true" />
                  <span>{{ formatLanguages(leadExperience.languages) }}</span>
                </div>
              </div>

              <div class="pt-3 pt-md-4 featured-card-divider d-flex align-items-end justify-content-between gap-2 gap-md-3">
                <div class="min-w-0">
                  <span class="d-block featured-price-label">Desde por persona</span>
                  <div class="d-flex align-items-baseline gap-2 tabular-nums flex-wrap">
                    <strong class="featured-price-clp featured-price-clp--lead notranslate" translate="no">
                      {{ formatCLP(leadExperience.pricing.basePrice) }}
                    </strong>
                    <span class="featured-price-usd notranslate" translate="no">
                      ~{{ formatConvertedFromCLP(leadExperience.pricing.basePrice, 'USD') }}
                    </span>
                  </div>
                  <div
                    v-if="hasChildTariff(leadExperience.pricing.childPrice)"
                    class="featured-child-rate tabular-nums mt-1 notranslate"
                    translate="no"
                  >
                    Niños hasta {{ Math.min(13, leadExperience.pricing.childMaxAge || 13) }} años: {{ formatCLP(leadExperience.pricing.childPrice!) }}
                  </div>
                </div>

                <span class="featured-text-link d-inline-flex align-items-center gap-1 flex-shrink-0">
                  <span>Ver expedición</span>
                  <ArrowUpRight :size="16" :stroke-width="1.9" class="cta-arrow" aria-hidden="true" />
                </span>
              </div>
            </div>
          </div>
        </router-link>

        <!-- Colección Curada (2 columnas en móvil, grilla editorial en escritorio) -->
        <div v-if="secondaryExperiences.length > 0" class="row g-3 g-md-4 g-xl-5" data-reveal-group>
          <div
            v-for="(exp, idx) in secondaryExperiences"
            :key="exp.id"
            class="col-6"
            :class="[
              secondaryExperiences.length === 5 && idx < 2 ? 'col-md-6' : 'col-md-6 col-lg-4',
              { 'd-none d-md-block': idx >= 4 }
            ]"
            data-reveal-item
          >
            <router-link
              :to="`/experiencias/${exp.slug}`"
              class="featured-exp-card h-100 d-flex flex-column text-decoration-none"
            >
              <div class="featured-exp-media position-relative overflow-hidden">
                <img
                  :src="exp.coverImage.url"
                  :alt="exp.coverImage.alt || exp.title"
                  width="640"
                  height="480"
                  loading="lazy"
                  decoding="async"
                  class="w-100 h-100 object-fit-cover featured-exp-img"
                  @error="($event.target as HTMLImageElement).src = '/hero-poster.jpg'"
                />
              </div>

              <div class="p-2 p-sm-3 p-md-4 d-flex flex-column flex-grow-1">
                <div class="d-flex flex-wrap align-items-center gap-1 gap-md-2 mb-1 mb-md-2 featured-meta">
                  <span>{{ formatDestinationName(exp.destinationId) }}</span>
                  <span class="meta-dot" aria-hidden="true">·</span>
                  <span>{{ exp.duration.value }} {{ exp.duration.unit === 'hours' ? 'h' : 'd' }}</span>
                  <template v-if="exp.languages && exp.languages.length">
                    <span class="meta-dot d-none d-md-inline" aria-hidden="true">·</span>
                    <span class="d-none d-md-inline">{{ formatLanguages(exp.languages) }}</span>
                  </template>
                </div>

                <h3 class="featured-exp-title mb-2">
                  {{ exp.title }}
                </h3>
                <p class="featured-exp-summary d-none d-md-block mb-0">
                  {{ exp.summary || exp.subtitle }}
                </p>

                <div class="pt-2 pt-md-3 mt-auto featured-card-divider d-flex align-items-end justify-content-between gap-2">
                  <div class="min-w-0">
                    <span class="d-none d-md-block featured-price-label">Desde</span>
                    <div class="d-flex align-items-baseline gap-1 gap-md-2 tabular-nums flex-wrap">
                      <strong class="featured-price-clp notranslate" translate="no">
                        {{ formatCLP(exp.pricing.basePrice) }}
                      </strong>
                      <span class="featured-price-usd d-none d-sm-inline notranslate" translate="no">
                        ~{{ formatConvertedFromCLP(exp.pricing.basePrice, 'USD') }}
                      </span>
                    </div>
                    <div
                      v-if="hasChildTariff(exp.pricing.childPrice)"
                      class="featured-child-rate d-none d-md-block tabular-nums mt-1 notranslate"
                      translate="no"
                    >
                      Niños ≤{{ Math.min(13, exp.pricing.childMaxAge || 13) }} años: {{ formatCLP(exp.pricing.childPrice!) }}
                    </div>
                  </div>

                  <span class="featured-text-link d-inline-flex align-items-center gap-1 flex-shrink-0">
                    <span class="d-none d-md-inline">Ver tour</span>
                    <ArrowUpRight :size="15" :stroke-width="1.9" class="cta-arrow" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </router-link>
          </div>
        </div>
      </div>

      <!-- Fallback si no hay experiencias activas -->
      <div v-else class="text-center py-5 px-4 editorial-card">
        <p class="editorial-lead mb-0">
          No hay expediciones activas en este momento.
        </p>
      </div>

      <!-- Único CTA primario de la sección -->
      <div class="text-center mt-4 mt-lg-5 pt-1" data-reveal>
        <router-link to="/experiencias" class="btn-wamani-editorial text-decoration-none">
          <span>Explorar las {{ totalExperiencesCount }} expediciones</span>
          <ArrowRight :size="16" :stroke-width="1.7" aria-hidden="true" />
        </router-link>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
.home-featured-catalog {
  position: relative;
  z-index: 2;
  margin-top: -2px;
}

.max-w-620 {
  max-width: 620px;
}

.lead-exp-card,
.featured-exp-card {
  background-color: #FFFFFF;
  border: 1px solid rgba(13, 91, 87, 0.14);
  border-radius: 18px;
  overflow: hidden;
  color: inherit;
  box-shadow: 0 10px 28px -16px rgba(9, 47, 45, 0.18);
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.22s ease, box-shadow 0.28s cubic-bezier(0.22, 1, 0.36, 1);

  .featured-exp-img {
    display: block;
    transition: transform 0.65s cubic-bezier(0.22, 1, 0.36, 1);
  }

  &:hover {
    transform: translateY(-4px);
    border-color: rgba(13, 91, 87, 0.36);
    box-shadow: 0 22px 44px -18px rgba(9, 47, 45, 0.24);

    .featured-exp-img {
      transform: scale(1.04);
    }

    .featured-text-link {
      color: #1D4B48;
    }

    .cta-arrow {
      transform: translate(2px, -2px);
    }
  }
}

.lead-exp-media {
  min-height: 300px;
  aspect-ratio: 16 / 10;
  background-color: #DCECE9;

  @media (min-width: 992px) {
    aspect-ratio: auto;
    min-height: 410px;
  }
}

.featured-exp-media {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  background-color: #DCECE9;
}

.featured-meta {
  font-family: var(--font-sans);
  font-size: 0.8125rem;
  font-weight: 500;
  color: #0D5B57;
}

.meta-dot {
  color: rgba(13, 91, 87, 0.45);
}

.lead-exp-title {
  font-family: var(--font-display);
  font-weight: 600;
  font-size: clamp(1.85rem, 2.8vw, 2.35rem);
  line-height: 1.08;
  letter-spacing: -0.02em;
  color: #0F1C1B;
}

.featured-exp-title {
  font-family: var(--font-display);
  font-weight: 600;
  font-size: 1.55rem;
  line-height: 1.15;
  letter-spacing: -0.015em;
  color: #0F1C1B;
}

.featured-exp-summary {
  font-size: 0.9375rem;
  color: #464B4A;
  line-height: 1.62;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;

  &--lead {
    -webkit-line-clamp: 3;
    max-width: 52ch;
  }
}

.featured-languages {
  font-size: 0.8125rem;
  color: #555D5B;
}

.featured-card-divider {
  margin-top: 1.25rem;
  border-top: 1px solid rgba(13, 91, 87, 0.12);
}

.featured-price-label {
  font-size: 0.78rem;
  color: #555D5B;
  font-weight: 500;
}

.featured-price-clp {
  font-family: var(--font-sans);
  font-size: 1.15rem;
  font-weight: 700;
  color: #1D4B48;

  &--lead {
    font-size: 1.35rem;
  }
}

.featured-price-usd {
  font-size: 0.8125rem;
  color: #555D5B;
  font-weight: 500;
}

.featured-child-rate {
  font-size: 0.78rem;
  color: #0D5B57;
  font-weight: 600;
}

.featured-text-link {
  color: #0D5B57;
  font-family: var(--font-sans);
  font-size: 0.875rem;
  font-weight: 600;
  border-bottom: 1px solid rgba(13, 91, 87, 0.35);
  padding-bottom: 2px;
  white-space: nowrap;
  transition: color 0.2s ease, border-color 0.2s ease;

  .cta-arrow {
    transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  }
}

@media (max-width: 767.98px) {
  .lead-exp-media {
    min-height: 200px;
    aspect-ratio: 16 / 9;
  }

  .lead-exp-title {
    font-size: 1.48rem;
  }

  .featured-exp-summary--lead {
    -webkit-line-clamp: 2;
    font-size: 0.875rem;
    line-height: 1.48;
  }

  .featured-exp-card {
    border-radius: 14px;
  }

  .featured-exp-media {
    aspect-ratio: 1 / 1;
  }

  .featured-meta {
    font-size: 0.6875rem;
    line-height: 1.25;
  }

  .featured-exp-title {
    font-size: 1.05rem;
    line-height: 1.18;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .featured-card-divider {
    margin-top: 0.65rem;
  }

  .featured-price-clp {
    font-size: 0.98rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .lead-exp-card,
  .featured-exp-card,
  .featured-exp-img,
  .cta-arrow {
    transition: none;
  }
}
</style>
