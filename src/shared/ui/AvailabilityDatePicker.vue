<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import type { ExperienceAvailability } from '@/entities/experience/model/schemas';
import {
  getChileTodayDateStr,
  getDateAvailability,
  isValidDateStr,
  type DateAvailabilityStatus
} from '@/shared/lib/availability';

const props = withDefaults(defineProps<{
  modelValue: string;
  availability?: ExperienceAvailability | null;
  bookedByDate?: Record<string, number>;
  loading?: boolean;
  inputId?: string;
}>(), {
  availability: null,
  bookedByDate: () => ({}),
  loading: false,
  inputId: 'wamani-date-picker'
});

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'date-info', status: DateAvailabilityStatus): void;
}>();

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const isOpen = ref(false);
const todayStr = getChileTodayDateStr();
const initialSeed = isValidDateStr(props.modelValue) ? props.modelValue : todayStr;
const calYear = ref(Number(initialSeed.slice(0, 4)));
const calMonth = ref(Number(initialSeed.slice(5, 7)) - 1);

const selectedStatus = computed<DateAvailabilityStatus>(() => {
  if (!isValidDateStr(props.modelValue)) {
    return {
      available: false,
      reason: 'not_enabled',
      quota: null,
      booked: 0,
      remaining: 0
    };
  }
  const booked = props.bookedByDate?.[props.modelValue] || 0;
  return getDateAvailability(props.availability, props.modelValue, booked, todayStr);
});

watch(
  [() => props.modelValue, () => props.availability, () => props.bookedByDate],
  () => {
    if (isValidDateStr(props.modelValue)) {
      const y = Number(props.modelValue.slice(0, 4));
      const m = Number(props.modelValue.slice(5, 7)) - 1;
      if (y !== calYear.value || m !== calMonth.value) {
        calYear.value = y;
        calMonth.value = m;
      }
    }
    emit('date-info', selectedStatus.value);
  },
  { immediate: true, deep: true }
);

const monthTitle = computed(() => `${MONTH_NAMES[calMonth.value]} ${calYear.value}`);

const canGoPrevMonth = computed(() => {
  const curY = Number(todayStr.slice(0, 4));
  const curM = Number(todayStr.slice(5, 7)) - 1;
  return calYear.value > curY || (calYear.value === curY && calMonth.value > curM);
});

const canGoNextMonth = computed(() => {
  const curY = Number(todayStr.slice(0, 4));
  const curM = Number(todayStr.slice(5, 7)) - 1;
  const diffMonths = (calYear.value - curY) * 12 + (calMonth.value - curM);
  return diffMonths < 12;
});

const prevMonth = () => {
  if (!canGoPrevMonth.value) return;
  if (calMonth.value === 0) {
    calMonth.value = 11;
    calYear.value -= 1;
  } else {
    calMonth.value -= 1;
  }
};

const nextMonth = () => {
  if (!canGoNextMonth.value) return;
  if (calMonth.value === 11) {
    calMonth.value = 0;
    calYear.value += 1;
  } else {
    calMonth.value += 1;
  }
};

const calendarCells = computed(() => {
  const year = calYear.value;
  const month = calMonth.value;
  const firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const leadingEmpty = (firstDow + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const mm = String(month + 1).padStart(2, '0');

  const cells: Array<{
    empty: boolean;
    key: string;
    dateStr?: string;
    dayNum?: number;
    status?: DateAvailabilityStatus;
    isSelected?: boolean;
  }> = [];

  for (let i = 0; i < leadingEmpty; i++) {
    cells.push({ empty: true, key: `empty-${i}` });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${mm}-${String(day).padStart(2, '0')}`;
    const booked = props.bookedByDate?.[dateStr] || 0;
    const status = getDateAvailability(props.availability, dateStr, booked, todayStr);
    cells.push({
      empty: false,
      key: dateStr,
      dateStr,
      dayNum: day,
      status,
      isSelected: props.modelValue === dateStr
    });
  }

  return cells;
});

const selectDay = (dateStr: string, status: DateAvailabilityStatus) => {
  if (!status.available) return;
  emit('update:modelValue', dateStr);
  isOpen.value = false;
};

const formattedTriggerDate = computed(() => {
  if (!isValidDateStr(props.modelValue)) {
    return 'Sin fechas disponibles';
  }
  const [y, m, d] = props.modelValue.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('es-CL', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(dt);
});

const reasonLabel = (status?: DateAvailabilityStatus) => {
  if (!status) return '';
  if (status.reason === 'sold_out') return 'Agotado para esta fecha';
  if (status.reason === 'past') return 'Fecha pasada';
  if (status.available && status.remaining !== null) {
    return `Quedan ${status.remaining} cupo(s)`;
  }
  if (!status.available) return 'Fecha no disponible para este tour';
  return 'Disponible';
};
</script>

<template>
  <div class="wamani-datepicker">
    <button
      :id="inputId"
      type="button"
      class="wamani-datepicker__trigger w-100 d-flex align-items-center justify-content-between gap-2"
      :aria-expanded="isOpen"
      @click="isOpen = !isOpen"
    >
      <span class="d-flex align-items-center gap-2 text-start text-capitalize fw-bold text-white">
        <i class="bi bi-calendar3 text-beige" aria-hidden="true"></i>
        <span>{{ formattedTriggerDate }}</span>
      </span>

      <span class="d-flex align-items-center gap-2 flex-shrink-0">
        <span v-if="loading" class="badge bg-dark bg-opacity-50 text-beige border border-light border-opacity-25" style="font-size: 0.7rem;">
          <span class="spinner-border spinner-border-sm me-1" style="width: 0.65rem; height: 0.65rem;"></span>
          Cupos...
        </span>
        <span
          v-else-if="modelValue && selectedStatus.available && selectedStatus.remaining !== null"
          class="badge fw-bold"
          :class="selectedStatus.remaining <= 3 ? 'bg-warning text-dark' : 'avail-pill-ok'"
          style="font-size: 0.72rem;"
        >
          {{ selectedStatus.remaining === 1 ? 'Último cupo' : `Quedan ${selectedStatus.remaining} cupos` }}
        </span>
        <span
          v-else-if="!modelValue || !selectedStatus.available"
          class="badge bg-danger text-white fw-bold"
          style="font-size: 0.72rem;"
        >
          {{ selectedStatus.reason === 'sold_out' ? 'Agotado' : 'No disponible' }}
        </span>
        <i class="bi text-beige" :class="isOpen ? 'bi-chevron-up' : 'bi-chevron-down'" aria-hidden="true"></i>
      </span>
    </button>

    <Transition name="picker-slide">
      <div v-if="isOpen" class="wamani-datepicker__panel mt-2 p-3 rounded-4">
        <div class="d-flex align-items-center justify-content-between mb-3">
          <button
            type="button"
            class="btn btn-sm btn-outline-light rounded-circle d-flex align-items-center justify-content-center"
            style="width: 32px; height: 32px; border-color: rgba(207, 230, 227,0.35);"
            :disabled="!canGoPrevMonth"
            aria-label="Mes anterior"
            @click="prevMonth"
          >
            <i class="bi bi-chevron-left"></i>
          </button>
          <span class="fw-bold text-white text-capitalize small">{{ monthTitle }}</span>
          <button
            type="button"
            class="btn btn-sm btn-outline-light rounded-circle d-flex align-items-center justify-content-center"
            style="width: 32px; height: 32px; border-color: rgba(207, 230, 227,0.35);"
            :disabled="!canGoNextMonth"
            aria-label="Mes siguiente"
            @click="nextMonth"
          >
            <i class="bi bi-chevron-right"></i>
          </button>
        </div>

        <div class="wamani-datepicker__grid wamani-datepicker__weekdays mb-1">
          <div>Lu</div><div>Ma</div><div>Mi</div><div>Ju</div><div>Vi</div><div>Sá</div><div>Do</div>
        </div>

        <div class="wamani-datepicker__grid">
          <template v-for="cell in calendarCells" :key="cell.key">
            <div v-if="cell.empty" class="wamani-datepicker__empty"></div>
            <button
              v-else
              type="button"
              class="wamani-datepicker__day"
              :class="{
                'wamani-datepicker__day--available': cell.status?.available,
                'wamani-datepicker__day--disabled': !cell.status?.available,
                'wamani-datepicker__day--soldout': cell.status?.reason === 'sold_out',
                'wamani-datepicker__day--selected': cell.isSelected,
                'wamani-datepicker__day--low': cell.status?.available && cell.status.remaining !== null && cell.status.remaining <= 3
              }"
              :disabled="!cell.status?.available"
              :title="reasonLabel(cell.status)"
              @click="selectDay(cell.dateStr!, cell.status!)"
            >
              <span class="wamani-datepicker__num">{{ cell.dayNum }}</span>
              <span
                v-if="cell.status?.available && cell.status.remaining !== null"
                class="wamani-datepicker__spots"
              >
                {{ cell.status.remaining }}c
              </span>
              <span v-else-if="cell.status?.reason === 'sold_out'" class="wamani-datepicker__spots text-danger">
                0
              </span>
            </button>
          </template>
        </div>

        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 pt-2 border-top border-light border-opacity-10 small" style="font-size: 0.7rem;">
          <span class="text-white opacity-75 d-inline-flex align-items-center gap-1">
            <span class="legend-swatch legend-swatch--open"></span> Disponible
          </span>
          <span class="text-white opacity-75 d-inline-flex align-items-center gap-1">
            <span class="legend-swatch legend-swatch--low"></span> Últimos cupos
          </span>
          <span class="text-white opacity-75 d-inline-flex align-items-center gap-1">
            <span class="legend-swatch legend-swatch--off"></span> Sin salida / Agotado
          </span>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
.text-beige {
  color: #CFE6E3 !important;
}

.avail-pill-ok {
  background-color: #E3F0EE;
  color: #0A423F;
}

.wamani-datepicker__trigger {
  background-color: #1E4B48;
  border: 1px solid rgba(207, 230, 227, 0.35);
  border-radius: 12px;
  padding: 0.68rem 0.9rem;
  color: #FFFFFF;
  cursor: pointer;
  transition: border-color 0.2s cubic-bezier(0.22, 1, 0.36, 1), transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.2s ease;

  &:hover {
    border-color: #CFE6E3;
    background-color: #245754;
  }

  &:active {
    transform: scale(0.985);
  }
}

.wamani-datepicker__panel {
  background-color: #1E4B48;
  border: 1px solid rgba(207, 230, 227, 0.32);
  box-shadow: 0 14px 30px -6px rgba(7, 36, 34, 0.38);
}

.wamani-datepicker__grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
}

.wamani-datepicker__weekdays > div {
  text-align: center;
  font-size: 0.68rem;
  font-weight: 700;
  color: #CFE6E3;
  opacity: 0.85;
  text-transform: uppercase;
  padding-bottom: 2px;
}

.wamani-datepicker__empty {
  min-height: 36px;
}

.wamani-datepicker__day {
  min-height: 38px;
  border-radius: 9px;
  border: 1px solid transparent;
  background: rgba(255, 255, 255, 0.05);
  color: #FFFFFF;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 2px 0;
  transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.18s ease, border-color 0.18s ease;

  &--available {
    background: rgba(20, 126, 121, 0.35);
    border-color: rgba(207, 230, 227, 0.2);

    &:hover {
      background: rgba(207, 230, 227, 0.22);
      border-color: #CFE6E3;
    }

    &:active {
      transform: scale(0.94);
    }
  }

  &--low {
    border-color: rgba(251, 191, 36, 0.5);
  }

  &--selected {
    background: #CFE6E3 !important;
    color: #1E4B48 !important;
    border-color: #FFFFFF !important;
    box-shadow: 0 4px 12px rgba(207, 230, 227, 0.35);

    .wamani-datepicker__spots {
      color: #1E4B48 !important;
    }
  }

  &--disabled {
    background: rgba(255, 255, 255, 0.02);
    color: rgba(255, 255, 255, 0.28);
    cursor: not-allowed;

    .wamani-datepicker__num {
      text-decoration: line-through;
    }
  }

  &--soldout {
    background: rgba(239, 68, 68, 0.12);
    color: rgba(255, 255, 255, 0.45);
  }
}

.wamani-datepicker__num {
  font-size: 0.8rem;
  font-weight: 700;
  line-height: 1.1;
}

.wamani-datepicker__spots {
  font-size: 0.6rem;
  font-weight: 700;
  color: #CFE6E3;
  line-height: 1;
}

.legend-swatch {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  display: inline-block;

  &--open { background: #147E79; border: 1px solid #CFE6E3; }
  &--low { background: #FBBF24; }
  &--off { background: rgba(255, 255, 255, 0.25); }
}

.picker-slide-enter-active,
.picker-slide-leave-active {
  transition: all 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}

.picker-slide-enter-from,
.picker-slide-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
