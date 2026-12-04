<script setup lang="ts">
import { useContentStore } from '@/shared/stores/contentStore';

const contentStore = useContentStore();
</script>

<template>
  <div class="about-view">
    <!-- Hero Section -->
    <section class="about-hero position-relative d-flex align-items-center justify-content-center text-center" :style="`background-image: url(${contentStore.content.about.heroImage || '/961c6329-cc6b-4e0d-bff5-df7f6ce1f26b.jpg'})`">
      <div class="overlay position-absolute top-0 start-0 w-100 h-100"></div>
      <div class="container position-relative z-2">
        <h1 class="font-brush hero-title mb-3 slide-up text-white">{{ contentStore.content.about.heroTitle }}</h1>
        <p class="font-sans text-uppercase tracking-wide opacity-75 slide-up text-white" style="letter-spacing: 0.2em;">{{ contentStore.content.about.heroSubtitle }}</p>
      </div>
    </section>

    <!-- Historia Section (Asimétrica con Imagen) -->
    <section class="history-section py-5 my-0">
      <div class="container py-4">
        <div class="row align-items-center g-5">
          <div class="col-lg-6 position-relative">
            <!-- Bloque decorativo detrás de la imagen -->
            <div class="bg-accent position-absolute top-0 start-0 w-75 h-100" style="background-color: #147E79; margin-left: -20px; margin-top: -20px; z-index: 0;"></div>
            <img :src="contentStore.content.about.historyImage" :alt="contentStore.content.about.historyTitle" width="540" height="420" loading="lazy" decoding="async" class="img-fluid rounded-4 shadow-lg object-fit-cover w-100 position-relative z-1 history-main-img">
          </div>
          <div class="col-lg-6 px-lg-5">
            <h2 class="font-brush display-2 mb-3 text-white" style="font-family: 'Caveat', cursive !important; text-shadow: 0 2px 8px rgba(0,0,0,0.3);">{{ contentStore.content.about.historyTitle }}</h2>
            <h3 class="font-brush display-4 mb-4 text-white" style="font-family: 'Caveat', cursive !important; text-shadow: 0 2px 8px rgba(0,0,0,0.3);">{{ contentStore.content.about.historySubtitle }}</h3>
            <p class="font-sans lead text-white fw-medium lh-lg mb-4" style="color: #FFFFFF !important; font-size: 1.15rem;">
              {{ contentStore.content.about.historyText1 }}
            </p>
            <p class="font-sans text-white fw-medium lh-lg" style="color: #FFFFFF !important; font-size: 1.05rem;">
              {{ contentStore.content.about.historyText2 }}
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- Misión y Visión (Contenedores Cuadrados y Centrados) -->
    <section class="mission-vision-section py-5">
      <div class="container py-4">
        <div class="row g-4 g-lg-5 justify-content-center">
          
          <!-- Contenedor 1: Nuestra Misión -->
          <div class="col-12 col-md-6 col-lg-6 col-xl-5 d-flex justify-content-center">
            <div class="mv-card p-4 p-md-5 w-100 position-relative overflow-hidden d-flex flex-column align-items-center justify-content-center text-center">
              <div class="mv-card-glow"></div>
              
              <div class="position-relative z-2 d-flex flex-column align-items-center justify-content-center">
                <h3 class="font-brush display-3 mb-2 text-white title-glow">
                  Nuestra Misión
                </h3>
                
                <div class="mv-divider mb-4 mx-auto"></div>

                <p class="font-sans text-white fw-medium lh-lg mb-0 mv-text" style="color: #FFFFFF !important; font-size: 1.05rem;">
                  {{ contentStore.content.about.mission }}
                </p>
              </div>
            </div>
          </div>

          <!-- Contenedor 2: Nuestra Visión -->
          <div class="col-12 col-md-6 col-lg-6 col-xl-5 d-flex justify-content-center">
            <div class="mv-card p-4 p-md-5 w-100 position-relative overflow-hidden d-flex flex-column align-items-center justify-content-center text-center">
              <div class="mv-card-glow"></div>
              
              <div class="position-relative z-2 d-flex flex-column align-items-center justify-content-center">
                <h3 class="font-brush display-3 mb-2 text-white title-glow">
                  Nuestra Visión
                </h3>

                <div class="mv-divider mb-4 mx-auto"></div>

                <p class="font-sans text-white fw-medium lh-lg mb-0 mv-text" style="color: #FFFFFF !important; font-size: 1.05rem;">
                  {{ contentStore.content.about.vision }}
                </p>
              </div>
            </div>
          </div>

        </div>
      </div>
    </section>

    <!-- Equipo & Advisors (Asesores) -->
    <section v-if="contentStore.content.about.advisors && contentStore.content.about.advisors.length > 0" class="advisors-section py-5 my-0">
      <div class="container py-4">
        <div class="text-center mb-5">
          <h2 class="font-brush display-3 mb-2 text-white" style="font-family: 'Caveat', cursive !important;">{{ contentStore.content.about.advisorsTitle || 'Nuestro Equipo & Asesores' }}</h2>
          <p class="font-sans lead text-white fw-medium max-w-700 mx-auto" style="font-size: 1.15rem; color: #FFFFFF !important;">
            {{ contentStore.content.about.advisorsSubtitle }}
          </p>
        </div>

        <div class="row g-4 justify-content-center">
          <div v-for="adv in contentStore.content.about.advisors" :key="adv.id" class="col-12 col-md-6 col-lg-4">
            <div class="advisor-card h-100 rounded-4 overflow-hidden shadow-lg p-4 p-md-4 d-flex flex-column align-items-center text-center">
              <div class="advisor-avatar-frame mb-3">
                <div class="advisor-avatar-inner w-100 h-100 rounded-circle overflow-hidden">
                  <img
                    :src="adv.image"
                    :alt="adv.name"
                    width="162"
                    height="162"
                    loading="lazy"
                    decoding="async"
                    class="advisor-avatar-img w-100 h-100"
                  />
                </div>
              </div>
              <h3 class="advisor-name font-brush text-white mb-1">{{ adv.name }}</h3>
              <span class="advisor-role font-sans text-uppercase fw-bold d-block">{{ adv.role }}</span>
              <div class="advisor-divider"></div>
              <p class="advisor-bio font-sans fw-medium mb-0">
                {{ adv.bio }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Calidad y Acreditaciones -->
    <section class="quality-section py-5 my-0">
      <div class="container text-center py-5">
        <h2 class="font-brush display-3 text-white mb-2" style="font-family: 'Caveat', cursive !important;">{{ contentStore.content.about.qualityTitle || 'Excelencia' }}</h2>
        <h3 class="font-brush display-4 mb-4 text-white" style="font-family: 'Caveat', cursive !important;">{{ contentStore.content.about.qualitySubtitle || 'Compromiso Total' }}</h3>
        
        <div class="row justify-content-center mb-5">
          <div class="col-lg-8">
            <p class="font-sans lead text-white fw-medium lh-lg" style="color: #FFFFFF !important; font-size: 1.15rem;">
              {{ contentStore.content.about.qualityText || 'El enfoque principal de Wamani Experience es destacar por la calidad inigualable de nuestros servicios. Cuidamos cada detalle para que tu única preocupación sea disfrutar del paisaje.' }}
            </p>
          </div>
        </div>
        
        <!-- Sernatur & Marca Chile -->
        <div class="d-flex flex-wrap justify-content-center align-items-center gap-5 mt-5">
          <div class="accreditation-card text-center">
            <div class="icon-circle mb-4 mx-auto d-flex align-items-center justify-content-center rounded-circle overflow-hidden p-3 shadow-lg">
              <img :src="contentStore.content.about.accreditations.sernatur.imageUrl" alt="SERNATUR" class="w-100 h-100 object-fit-contain" style="filter: brightness(0) invert(1); transform: scale(1.12);" />
            </div>
            <h4 class="font-sans text-uppercase tracking-wide text-white fw-bold mb-1" style="font-size: 1.05rem; letter-spacing: 0.12em; color: #FFFFFF !important;">{{ contentStore.content.about.accreditations.sernatur.text }}</h4>
            <p class="small text-white fw-medium mb-1" style="font-size: 0.95rem; color: #FFFFFF !important;">{{ contentStore.content.about.accreditations.sernatur.subtext }}</p>
            <p class="small text-accent fw-bold mb-1" style="font-size: 0.85rem;">Reg. N° {{ contentStore.content.legal.sernaturRegistry }}</p>
            <a :href="contentStore.content.legal.sernaturUrl" target="_blank" rel="noopener noreferrer" class="small text-white opacity-75 text-decoration-underline" style="font-size: 0.78rem;">
              Verificar en SERNATUR <i class="bi bi-box-arrow-up-right ms-1"></i>
            </a>
          </div>
          
          <div class="accreditation-card text-center">
            <div class="icon-square mb-4 mx-auto d-flex align-items-center justify-content-center rounded-4 overflow-hidden p-3 shadow-lg">
              <img :src="contentStore.content.about.accreditations.marcaChile.imageUrl" alt="MARCA CHILE" class="w-100 h-100 object-fit-contain rounded-3" />
            </div>
            <h4 class="font-sans text-uppercase tracking-wide text-white fw-bold mb-1" style="font-size: 1.05rem; letter-spacing: 0.12em; color: #FFFFFF !important;">{{ contentStore.content.about.accreditations.marcaChile.text }}</h4>
            <p class="small text-white fw-medium mb-0" style="font-size: 0.95rem; color: #FFFFFF !important;">{{ contentStore.content.about.accreditations.marcaChile.subtext }}</p>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.about-view {
  min-height: 100vh;
  background-color: transparent;
  color: #FFFFFF;
}

.about-hero {
  min-height: 60vh;
  background: url('/961c6329-cc6b-4e0d-bff5-df7f6ce1f26b.jpg') center/cover no-repeat;
  background-attachment: fixed;
}

@media (max-width: 991.98px) {
  .about-hero {
    background-attachment: scroll;
  }
}

.overlay {
  background: linear-gradient(to bottom, rgba(26,26,26,0.6) 0%, rgba(13, 91, 87, 0.95) 100%);
}

.hero-title {
  font-size: 5rem;
}

@media (min-width: 768px) {
  .hero-title {
    font-size: 8rem;
  }
}

.text-gold {
  color: #E7DCC3;
}

.text-accent {
  color: #E7DCC3 !important;
}

.history-main-img {
  height: clamp(340px, 45vw, 600px);
}

.tracking-wide {
  letter-spacing: 0.1em;
}

.max-w-700 {
  max-width: 700px;
}

/* ----------------------------------------------------
   Misión y Visión (Tarjetas Cuadradas y Centradas)
---------------------------------------------------- */
.mv-card {
  background: linear-gradient(145deg, #147E79 0%, #0D5B57 100%);
  border: 1px solid rgba(231, 220, 195, 0.35);
  border-radius: 22px;
  box-shadow: 0 20px 45px rgba(0, 0, 0, 0.25);
  min-height: 400px;
  max-width: 540px;
  transition: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.4s ease, box-shadow 0.4s ease;
}

.mv-card:hover {
  transform: translateY(-8px);
  border-color: rgba(231, 220, 195, 0.7);
  box-shadow: 0 30px 65px rgba(0, 0, 0, 0.35);
}

.mv-card-glow {
  position: absolute;
  top: -50%;
  right: -50%;
  width: 100%;
  height: 100%;
  background: radial-gradient(circle, rgba(231, 220, 195, 0.15) 0%, transparent 70%);
  pointer-events: none;
  z-index: 1;
}

.mv-divider {
  width: 70px;
  height: 3px;
  background: linear-gradient(90deg, transparent 0%, #E7DCC3 50%, transparent 100%);
  border-radius: 2px;
  box-shadow: 0 0 12px rgba(231, 220, 195, 0.6);
}

.title-glow {
  text-shadow: 0 3px 12px rgba(0, 0, 0, 0.5);
  font-family: 'Caveat', cursive !important;
}

.mv-text {
  font-size: 1.15rem;
  line-height: 1.9;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
}

/* Acreditaciones */
.icon-circle, .icon-square {
  width: 175px;
  height: 175px;
  background-color: #147E79 !important;
  border: 1px solid rgba(231, 220, 195, 0.35) !important;
  box-shadow: 0 14px 35px rgba(0, 0, 0, 0.25);
  transition: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.3s ease, box-shadow 0.3s ease;
}

.accreditation-card:hover .icon-circle,
.accreditation-card:hover .icon-square {
  transform: translateY(-6px) scale(1.05);
  border-color: #E7DCC3 !important;
  box-shadow: 0 20px 45px rgba(0, 0, 0, 0.35);
}

.min-h-200 {
  min-height: 200px;
}

/* Tarjetas de Asesores */
.advisor-card {
  background: linear-gradient(155deg, #147E79 0%, #0D5B57 100%);
  border: 1px solid rgba(231, 220, 195, 0.32);
  border-radius: 22px;
  transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.3s ease, box-shadow 0.3s ease;
}

.advisor-card:hover {
  transform: translateY(-6px);
  border-color: rgba(231, 220, 195, 0.7);
  box-shadow: 0 25px 60px rgba(0, 0, 0, 0.45) !important;
}

.advisor-avatar-frame {
  width: 172px;
  height: 172px;
  border-radius: 50%;
  padding: 5px;
  background: rgba(231, 220, 195, 0.14);
  border: 1.5px solid rgba(231, 220, 195, 0.55);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.25);
  flex-shrink: 0;
}

.advisor-avatar-inner {
  background-color: #0D5B57;
}

.advisor-avatar-img {
  object-fit: cover;
  object-position: center 20%;
  transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
}

.advisor-card:hover .advisor-avatar-img {
  transform: scale(1.04);
}

.advisor-name {
  font-family: 'Caveat', cursive !important;
  font-size: 2.15rem;
  line-height: 1.15;
  color: #FFFFFF !important;
}

.advisor-role {
  color: #E7DCC3 !important;
  font-size: 0.76rem;
  letter-spacing: 0.09em;
}

.advisor-divider {
  width: 48px;
  height: 2px;
  margin: 1.1rem auto;
  background: linear-gradient(90deg, transparent, rgba(231, 220, 195, 0.65), transparent);
}

.advisor-bio {
  font-size: 0.94rem;
  line-height: 1.7;
  color: rgba(255, 255, 255, 0.92) !important;
}
</style>
