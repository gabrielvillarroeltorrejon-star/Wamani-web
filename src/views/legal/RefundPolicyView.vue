<script setup lang="ts">
import { useContentStore } from '@/shared/stores/contentStore';

const contentStore = useContentStore();
</script>

<template>
  <div class="wamani-legal-shell font-sans">
    <div class="container py-4">
      <!-- Encabezado Editorial -->
      <div class="text-center mb-5">
        <span class="editorial-eyebrow mb-2">Transparencia Operativa</span>
        <h1 class="editorial-heading display-5 mb-2">
          Política de Reembolsos y Retracto
        </h1>
        <p class="editorial-lead mx-auto mb-0">
          Wamani Turismo y Expediciones SpA (Conforme a Ley del Consumidor)
        </p>
      </div>

      <!-- Contenedor Principal -->
      <div class="row justify-content-center">
        <div class="col-12 col-lg-10">
          <div class="legal-doc-card p-4 p-md-5">
            <div class="legal-content">
              <section class="mb-5">
                <h3 class="h4 fw-semibold">1. Derecho a Retracto y Naturaleza del Servicio</h3>
                <p>
                  En conformidad con el <strong>Artículo 3° bis letra b) de la Ley N° 19.496</strong> sobre Protección de los Derechos de los Consumidores y la naturaleza de las prestaciones turísticas con reserva de cupos, guías y transporte fijados para fechas determinadas, <strong>no opera el derecho a retracto unilateral genérico de 10 días</strong> una vez confirmada la fecha, rigiendo en su lugar nuestra Política Especial de Cancelación Transparente.
                </p>
              </section>

              <section class="mb-5">
                <h3 class="h4 fw-semibold">2. Cancelaciones Voluntarias y Reembolsos</h3>
                <p>
                  Toda solicitud de cancelación voluntaria deberá notificarse por escrito a nuestro correo oficial y se regirá por los siguientes tramos según su anticipación respecto de la hora de salida programada:
                </p>
                <ul>
                  <li><strong>Más de 48 horas antes de la excursión:</strong> Reembolso del 100% (descontando comisiones operacionales bancarias si aplican) o reagendamiento sin costo.</li>
                  <li><strong>Entre 48 y 24 horas antes:</strong> Reembolso del 50%.</li>
                  <li><strong>Menos de 24 horas antes (No Show):</strong> 0% de reembolso debido a los costos logísticos y cupos ya comprometidos.</li>
                </ul>
              </section>

              <section class="mb-5">
                <h3 class="h4 fw-semibold">3. Cancelaciones por Clima o Fuerza Mayor</h3>
                <p>
                  Dado que nuestras experiencias ocurren en entornos de montaña y la seguridad es primordial, si las condiciones climáticas (viento blanco, tormentas, alerta temprana de SENAPRED, cierre de rutas o parques) impiden la ejecución segura de la actividad, <strong>el equipo guía podrá cancelar o modificar el itinerario.</strong>
                </p>
                <p>
                  En estos casos, el cliente podrá optar entre:
                </p>
                <ol>
                  <li>Reagendar el tour sujeto a disponibilidad.</li>
                  <li>El reembolso del 100% de lo pagado.</li>
                </ol>
              </section>

              <section class="mb-0">
                <h3 class="h4 fw-semibold">4. Proceso de Devolución</h3>
                <p class="mb-0">
                  Las solicitudes de reembolso deben dirigirse por escrito a <a :href="`mailto:${contentStore.content.legal.supportEmail}`">{{ contentStore.content.legal.supportEmail }}</a> indicando su número de orden (WAM-...). Los reembolsos se procesarán hacia el mismo medio de pago (reversa de tarjeta o transferencia bancaria) en un plazo máximo de <strong>5 a 10 días hábiles</strong>.
                </p>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
