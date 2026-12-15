<script setup lang="ts">
import { useContentStore } from '@/shared/stores/contentStore';

const contentStore = useContentStore();
</script>

<template>
  <div class="wamani-legal-shell font-sans">
    <div class="container py-4">
      <!-- Encabezado Editorial -->
      <div class="text-center mb-5">
        <span class="editorial-eyebrow mb-2">Preferencias &amp; Navegación</span>
        <h1 class="editorial-heading display-5 mb-2">
          Política de Cookies
        </h1>
        <p class="editorial-lead mx-auto mb-0">
          Wamani Turismo y Expediciones SpA
        </p>
      </div>

      <!-- Contenedor Principal -->
      <div class="row justify-content-center">
        <div class="col-12 col-lg-10">
          <div class="legal-doc-card p-4 p-md-5">
            <div class="legal-content">
              <section class="mb-5">
                <h3 class="h4 fw-semibold">1. ¿Qué son las cookies?</h3>
                <p>
                  Las cookies son pequeños archivos de texto que los sitios web almacenan en su ordenador o dispositivo móvil cuando usted los visita. Permiten que el sitio web recuerde sus acciones y preferencias (como inicio de sesión, idioma, tamaño de fuente y otras preferencias de visualización) durante un período de tiempo.
                </p>
              </section>

              <section class="mb-5">
                <h3 class="h4 fw-semibold">2. ¿Cómo utilizamos las cookies?</h3>
                <p>
                  En <strong>{{ contentStore.content.legal.businessName }}</strong> utilizamos cookies estrictamente necesarias para el correcto funcionamiento de nuestra plataforma, particularmente para:
                </p>
                <ul>
                  <li>Permitir la gestión del carrito de reservas y el proceso de checkout seguro.</li>
                  <li>Recordar su preferencia sobre la aceptación de esta misma política (para no mostrarle el banner repetidamente).</li>
                  <li>Prevenir actividades fraudulentas y asegurar la navegación.</li>
                </ul>
                <p>Actualmente <strong>no</strong> utilizamos cookies de seguimiento de terceros, cookies publicitarias, ni compartimos información de navegación con redes de anuncios externas.</p>
              </section>

              <section class="mb-5">
                <h3 class="h4 fw-semibold">3. Gestión y Consentimiento</h3>
                <p>
                  Al ingresar a nuestro sitio web, usted puede elegir aceptar todas las cookies o solo las esenciales a través de nuestro Banner de Privacidad. Además, usted puede controlar y/o eliminar las cookies mediante la configuración de su propio navegador web en cualquier momento.
                </p>
                <p>
                  Tenga en cuenta que restringir las cookies estrictamente necesarias podría imposibilitar la completitud de su reserva en línea.
                </p>
              </section>

              <section class="mb-0">
                <h3 class="h4 fw-semibold">4. Contacto</h3>
                <p class="mb-0">
                  Para dudas relacionadas a la privacidad y el uso de tecnologías de almacenamiento en su navegador, por favor contáctenos a: <a :href="`mailto:${contentStore.content.legal.supportEmail}`">{{ contentStore.content.legal.supportEmail }}</a>.
                </p>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
