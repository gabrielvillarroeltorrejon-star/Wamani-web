<script setup lang="ts">
import { useContentStore } from '@/shared/stores/contentStore';
import { ExternalLink, ShieldCheck, Compass, Mountain } from 'lucide-vue-next';

const contentStore = useContentStore();
</script>

<template>
  <div class="about-view">
    <!-- Hero Editorial Panorámico -->
    <section
      class="about-hero position-relative d-flex align-items-end"
      :style="{ backgroundImage: `url(&quot;${contentStore.content.about.heroImage || '/961c6329-cc6b-4e0d-bff5-df7f6ce1f26b.jpg'}&quot;)` }"
    >
      <div class="overlay position-absolute top-0 start-0 w-100 h-100" aria-hidden="true"></div>
      <div class="about-hero-mist position-absolute bottom-0 start-0 w-100 z-1" aria-hidden="true"></div>
      <div class="container position-relative z-2 pb-5 pt-5">
        <div class="col-lg-8 pb-3">
          <span class="about-hero-eyebrow font-sans d-block mb-2">
            {{ contentStore.content.about.heroSubtitle }}
          </span>
          <h1 class="hero-title font-serif mb-0">
            {{ contentStore.content.about.heroTitle }}
          </h1>
        </div>
      </div>
    </section>

    <!-- Historia Section (Asimétrica sobre Blanco Andino) -->
    <section class="editorial-section-ivory py-4 py-lg-5">
      <div class="container py-2 py-lg-3">
        <div class="row align-items-center g-5">
          <div class="col-lg-6 position-relative">
            <div class="history-img-frame overflow-hidden">
              <img
                :src="contentStore.content.about.historyImage"
                :alt="contentStore.content.about.historyTitle"
                width="600"
                height="480"
                loading="lazy"
                decoding="async"
                class="w-100 h-100 object-fit-cover history-main-img"
              >
            </div>
          </div>
          <div class="col-lg-6 px-lg-4">
            <h2 class="editorial-heading display-5 mb-4">
              {{ contentStore.content.about.historySubtitle }}
            </h2>
            <p class="editorial-lead mb-4">
              {{ contentStore.content.about.historyText1 }}
            </p>
            <p class="about-body-copy mb-0">
              {{ contentStore.content.about.historyText2 }}
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- Misión y Visión (Díptico Editorial de Alto Contraste — Sin Numeración) -->
    <section class="editorial-section-sand py-4 py-lg-5">
      <div class="container py-2 py-lg-3">
        <div class="mv-stage overflow-hidden">
          <div class="row g-0 align-items-stretch">
            <!-- Panel Izquierdo: Nuestra Misión (Ancla Profunda Wamani) -->
            <div class="col-12 col-lg-6 d-flex">
              <article class="mv-panel mv-panel--mission w-100 p-4 p-md-5 p-xl-5 position-relative overflow-hidden d-flex flex-column justify-content-between">
                <!-- Curvas topográficas andinas muy sutiles de fondo -->
                <svg class="mv-topo-svg" viewBox="0 0 400 240" fill="none" aria-hidden="true">
                  <path d="M-20 200 C 60 150, 120 190, 210 130 C 290 78, 340 120, 420 60" stroke="currentColor" stroke-width="1" />
                  <path d="M-20 225 C 80 175, 145 215, 235 155 C 315 103, 360 142, 420 92" stroke="currentColor" stroke-width="1" />
                  <path d="M-20 170 C 45 128, 110 158, 190 100 C 265 45, 325 88, 420 28" stroke="currentColor" stroke-width="1" />
                </svg>

                <div class="position-relative z-1">
                  <div class="mv-icon-wrap mv-icon-wrap--dark mb-4" aria-hidden="true">
                    <Compass :size="24" :stroke-width="1.5" />
                  </div>
                  <h2 class="mv-title mv-title--light mb-3">Nuestra Misión</h2>
                  <p class="mv-copy mv-copy--light mb-0">
                    {{ contentStore.content.about.mission }}
                  </p>
                </div>

                <div class="mv-pillars mv-pillars--light position-relative z-1 mt-5 pt-4">
                  <span>Operación segura</span>
                  <span class="mv-dot" aria-hidden="true">·</span>
                  <span>Conservación</span>
                  <span class="mv-dot" aria-hidden="true">·</span>
                  <span>Comunidades locales</span>
                </div>
              </article>
            </div>

            <!-- Panel Derecho: Nuestra Visión (Horizonte Luminoso) -->
            <div class="col-12 col-lg-6 d-flex">
              <article class="mv-panel mv-panel--vision w-100 p-4 p-md-5 p-xl-5 position-relative overflow-hidden d-flex flex-column justify-content-between">
                <svg class="mv-topo-svg mv-topo-svg--light" viewBox="0 0 400 240" fill="none" aria-hidden="true">
                  <path d="M-20 195 C 70 145, 150 185, 240 120 C 310 70, 355 110, 420 55" stroke="currentColor" stroke-width="1" />
                  <path d="M-20 220 C 90 170, 175 210, 260 148 C 330 98, 370 135, 420 88" stroke="currentColor" stroke-width="1" />
                </svg>

                <div class="position-relative z-1">
                  <div class="mv-icon-wrap mv-icon-wrap--light mb-4" aria-hidden="true">
                    <Mountain :size="24" :stroke-width="1.5" />
                  </div>
                  <h2 class="mv-title mv-title--dark mb-3">Nuestra Visión</h2>
                  <p class="mv-copy mv-copy--dark mb-0">
                    {{ contentStore.content.about.vision }}
                  </p>
                </div>

                <div class="mv-pillars mv-pillars--dark position-relative z-1 mt-5 pt-4">
                  <span>Liderazgo nacional</span>
                  <span class="mv-dot" aria-hidden="true">·</span>
                  <span>Guías certificados</span>
                  <span class="mv-dot" aria-hidden="true">·</span>
                  <span>Compromiso socioambiental</span>
                </div>
              </article>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Equipo & Advisors (Asesores) -->
    <section
      v-if="contentStore.content.about.advisors && contentStore.content.about.advisors.length > 0"
      class="editorial-section-ivory py-4 py-lg-5"
    >
      <div class="container py-2 py-lg-3">
        <div class="text-center mb-4 mb-lg-5">
          <h2 class="editorial-heading display-5 mb-3">
            {{ contentStore.content.about.advisorsTitle || 'Nuestro Equipo & Asesores' }}
          </h2>
          <p class="editorial-lead max-w-700 mx-auto mb-0">
            {{ contentStore.content.about.advisorsSubtitle }}
          </p>
        </div>

        <div class="row g-4 justify-content-center align-items-stretch">
          <div v-for="adv in contentStore.content.about.advisors" :key="adv.id" class="col-12 col-md-6 col-lg-4 d-flex">
            <div class="advisor-card editorial-card w-100 p-4 p-md-5 position-relative overflow-hidden d-flex flex-column align-items-center text-center">
              <div class="advisor-avatar-frame mb-4">
                <div class="advisor-avatar-ring w-100 h-100 rounded-circle">
                  <div class="advisor-avatar-inner w-100 h-100 rounded-circle overflow-hidden">
                    <img
                      :src="adv.image"
                      :alt="adv.name"
                      width="156"
                      height="156"
                      loading="lazy"
                      decoding="async"
                      class="advisor-avatar-img w-100 h-100"
                    />
                  </div>
                </div>
              </div>
              <h3 class="advisor-name mb-2">{{ adv.name }}</h3>
              <span class="advisor-role fw-semibold d-flex align-items-center justify-content-center">
                {{ adv.role }}
              </span>
              <div class="advisor-divider"></div>
              <p class="advisor-bio mb-0">
                {{ adv.bio }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Calidad y Acreditaciones (empalma en #D5E8E5 con Equipo y cierra en #E3F0EE hacia MountainDivider) -->
    <section class="editorial-section-sand py-4 py-lg-5">
      <div class="container text-center py-2 py-lg-3">
        <h2 class="editorial-heading display-5 mb-3">
          {{ contentStore.content.about.qualitySubtitle || 'Compromiso Total' }}
        </h2>

        <div class="row justify-content-center mb-4 mb-lg-5">
          <div class="col-lg-7">
            <p class="editorial-lead mb-0">
              {{ contentStore.content.about.qualityText || 'El enfoque principal de Wamani Experience es destacar por la calidad inigualable de nuestros servicios. Cuidamos cada detalle para que tu única preocupación sea disfrutar del paisaje.' }}
            </p>
          </div>
        </div>

        <!-- Sernatur & Marca Chile en Tarjetas Simétricas de Igual Altura -->
        <div class="row g-4 justify-content-center align-items-stretch">
          <div class="col-12 col-sm-6 col-md-5 col-lg-4 d-flex">
            <div class="accreditation-card editorial-card w-100 p-4 p-md-5 d-flex flex-column align-items-center justify-content-between text-center">
              <div class="d-flex flex-column align-items-center">
                <div class="accred-pedestal accred-pedestal--dark mb-4 d-flex align-items-center justify-content-center rounded-circle overflow-hidden p-3">
                  <img
                    :src="contentStore.content.about.accreditations.sernatur.imageUrl"
                    alt="SERNATUR"
                    class="w-100 h-100 object-fit-contain"
                    style="filter: brightness(0) invert(1); transform: scale(1.08);"
                  />
                </div>
                <h4 class="accred-title text-uppercase fw-bold mb-1">
                  {{ contentStore.content.about.accreditations.sernatur.text }}
                </h4>
                <p class="accred-sub mb-1">
                  {{ contentStore.content.about.accreditations.sernatur.subtext }}
                </p>
                <p class="accred-reg fw-bold mb-0 tabular-nums">
                  Reg. N° {{ contentStore.content.legal.sernaturRegistry }}
                </p>
              </div>
              <a
                :href="contentStore.content.legal.sernaturUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="accred-link mt-3 d-inline-flex align-items-center gap-1"
              >
                <span>Verificar en SERNATUR</span>
                <ExternalLink :size="13" :stroke-width="1.8" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div class="col-12 col-sm-6 col-md-5 col-lg-4 d-flex">
            <div class="accreditation-card editorial-card w-100 p-4 p-md-5 d-flex flex-column align-items-center justify-content-between text-center">
              <div class="d-flex flex-column align-items-center">
                <div class="accred-pedestal mb-4 d-flex align-items-center justify-content-center">
                  <img
                    :src="contentStore.content.about.accreditations.marcaChile.imageUrl"
                    alt="MARCA CHILE"
                    class="w-100 h-100 object-fit-contain"
                  />
                </div>
                <h4 class="accred-title text-uppercase fw-bold mb-1">
                  {{ contentStore.content.about.accreditations.marcaChile.text }}
                </h4>
                <p class="accred-sub mb-0">
                  {{ contentStore.content.about.accreditations.marcaChile.subtext }}
                </p>
              </div>
              <span class="accred-footnote mt-3 d-inline-flex align-items-center gap-1">
                <ShieldCheck :size="14" :stroke-width="1.8" aria-hidden="true" />
                <span>Identidad Turística Oficial de Chile</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.about-view {
  min-height: 100vh;
}

.about-hero {
  min-height: 52vh;
  background-position: center center;
  background-size: cover;
  background-repeat: no-repeat;
  background-attachment: fixed;

  @media (max-width: 991.98px) {
    background-attachment: scroll;
  }
}

.overlay {
  background:
    linear-gradient(180deg, rgba(8, 52, 50, 0.36) 0%, rgba(8, 52, 50, 0.18) 40%, rgba(8, 52, 50, 0.85) 100%),
    linear-gradient(90deg, rgba(8, 52, 50, 0.52) 0%, rgba(8, 52, 50, 0) 70%);
}

.about-hero-mist {
  height: 48px;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    rgba(227, 240, 238, 0) 0%,
    rgba(227, 240, 238, 0.5) 62%,
    var(--wamani-canvas, #E3F0EE) 100%
  );
}

.about-hero-eyebrow {
  font-size: 0.95rem;
  letter-spacing: 0.02em;
  color: #CFE6E3;
  font-weight: 500;
}

.hero-title {
  font-family: var(--font-display) !important;
  font-size: clamp(3.1rem, 6.4vw, 5.2rem);
  font-weight: 500;
  color: #F8FCFB !important;
  line-height: 1.02;
  letter-spacing: -0.02em;
}

.history-img-frame {
  border-radius: 20px;
  aspect-ratio: 5 / 4;
  box-shadow: 0 22px 48px -18px rgba(8, 52, 50, 0.28);
  border: 1px solid rgba(20, 126, 121, 0.16);
}

.about-body-copy {
  color: #2C4644;
  font-size: 1rem;
  line-height: 1.75;
}

.max-w-700 {
  max-width: 700px;
}

/* Misión y Visión — Díptico Editorial Unificado de Alto Contraste */
.mv-stage {
  border-radius: 24px;
  border: 1px solid rgba(20, 126, 121, 0.18);
  box-shadow: 0 28px 60px -24px rgba(8, 52, 50, 0.24);
}

.mv-panel {
  min-height: 360px;
  transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);

  &--mission {
    background: linear-gradient(145deg, #275A57 0%, #316A66 58%, #3D7A75 100%);
    color: #F8FCFB;
  }

  &--vision {
    background: linear-gradient(160deg, #FFFFFF 0%, #F4FAF9 100%);
    color: #0B2423;
  }
}

.mv-topo-svg {
  position: absolute;
  right: -30px;
  bottom: -15px;
  width: 380px;
  height: 220px;
  color: rgba(207, 230, 227, 0.12);
  pointer-events: none;

  &--light {
    color: rgba(20, 126, 121, 0.1);
  }
}

.mv-icon-wrap {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;

  &--dark {
    background: rgba(207, 230, 227, 0.12);
    border: 1px solid rgba(207, 230, 227, 0.28);
    color: #CFE6E3;
  }

  &--light {
    background: rgba(20, 126, 121, 0.1);
    border: 1px solid rgba(20, 126, 121, 0.22);
    color: #147E79;
  }
}

.mv-title {
  font-family: var(--font-display) !important;
  font-size: clamp(2rem, 3.1vw, 2.65rem);
  font-weight: 600;
  line-height: 1.06;
  letter-spacing: -0.02em;

  &--light {
    color: #F8FCFB !important;
  }

  &--dark {
    color: #0B2423 !important;
  }
}

.mv-copy {
  font-size: 1.02rem;
  line-height: 1.72;
  max-width: 48ch;

  &--light {
    color: rgba(248, 252, 251, 0.9) !important;
  }

  &--dark {
    color: #2C4644 !important;
  }
}

.mv-pillars {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.84rem;
  font-weight: 600;

  &--light {
    border-top: 1px solid rgba(207, 230, 227, 0.22);
    color: #CFE6E3;
  }

  &--dark {
    border-top: 1px solid rgba(20, 126, 121, 0.16);
    color: #0D5B57;
  }
}

.mv-dot {
  opacity: 0.5;
}

/* Equipo y Asesores */
.advisor-card {
  background: linear-gradient(180deg, rgba(227, 240, 238, 0.48) 0%, #FFFFFF 34%) !important;
  border-top: 3px solid #2A605C !important;
}

.advisor-avatar-frame {
  width: 162px;
  height: 162px;
  border-radius: 50%;
  padding: 4px;
  background: linear-gradient(145deg, #3D7A75 0%, #147E79 52%, #275A57 100%);
  box-shadow: 0 14px 30px -12px rgba(20, 126, 121, 0.42);
  flex-shrink: 0;
  transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.3s ease;
}

.advisor-card:hover .advisor-avatar-frame {
  transform: translateY(-2px);
  box-shadow: 0 18px 34px -10px rgba(20, 126, 121, 0.52);
}

.advisor-avatar-ring {
  padding: 3px;
  background-color: #FFFFFF;
}

.advisor-avatar-inner {
  background-color: #E3F0EE;
}

.advisor-avatar-img {
  object-fit: cover;
  object-position: center 20%;
  filter: contrast(1.02);
  transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1);
}

.advisor-card:hover .advisor-avatar-img {
  transform: scale(1.04);
}

.advisor-name {
  font-family: var(--font-display) !important;
  font-size: 1.72rem;
  font-weight: 600;
  line-height: 1.14;
  letter-spacing: -0.015em;
  color: #0B2423 !important;
}

.advisor-role {
  color: #0D5B57 !important;
  font-size: 0.78rem;
  letter-spacing: 0.04em;
  line-height: 1.4;
  min-height: 2.3rem;
}

.advisor-divider {
  width: 48px;
  height: 1.5px;
  margin: 0.9rem auto 1rem;
  background: linear-gradient(90deg, transparent 0%, rgba(20, 126, 121, 0.45) 50%, transparent 100%);
}

.advisor-bio {
  font-size: 0.92rem;
  line-height: 1.66;
  color: #2C4644 !important;
}

/* Acreditaciones Simétricas */
.accred-pedestal {
  width: 132px;
  height: 132px;
  transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1);
}

.accred-pedestal--dark {
  background-color: #0D5B57;
  border: 1px solid rgba(207, 230, 227, 0.35);
}

.accred-pedestal--light {
  background-color: #F6FAF9;
  border: 1px solid rgba(20, 126, 121, 0.18);
}

.accreditation-card:hover .accred-pedestal {
  transform: translateY(-3px) scale(1.03);
}

.accred-title {
  font-family: var(--font-sans) !important;
  font-size: 0.95rem;
  letter-spacing: 0.1em;
  color: #1C1C1E !important;
}

.accred-sub {
  font-size: 0.88rem;
  color: #4C4C4C !important;
}

.accred-reg {
  font-size: 0.84rem;
  color: #147E79 !important;
}

.accred-link {
  font-size: 0.78rem;
  font-weight: 700;
  color: #0D5B57;
  text-decoration: underline;
}

.accred-footnote {
  font-size: 0.76rem;
  font-weight: 600;
  color: #6E6D68;
}
</style>
