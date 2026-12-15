-- ==============================================================================
-- MIGRACIÓN: MONEDA EDITABLE, TIPO DE CAMBIO Y TARIFA INFANTIL EN COTIZACIONES
-- Ejecutar en Supabase SQL Editor para almacenar moneda y tipo de cambio nativos
-- ==============================================================================

ALTER TABLE public.custom_quotes
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'CLP';

ALTER TABLE public.custom_quotes
  ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC NOT NULL DEFAULT 1;
