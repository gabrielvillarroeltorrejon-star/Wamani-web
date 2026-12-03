-- Calendario de disponibilidad operativa y cupos diarios por tour
ALTER TABLE public.experiences
  ADD COLUMN IF NOT EXISTS availability JSONB DEFAULT NULL;

NOTIFY pgrst, 'reload schema';
