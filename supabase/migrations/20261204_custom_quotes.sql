-- ==============================================================================
-- MIGRACIÓN: LINKS DE COTIZACIÓN Y PAGO PERSONALIZADOS - WAMANI EXPERIENCE
-- Ejecutar en Supabase SQL Editor para habilitar /cotizar/:code desde /admin
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.custom_quotes (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'cancelled')),
    client_name TEXT DEFAULT '',
    client_email TEXT DEFAULT '',
    client_phone TEXT DEFAULT '',
    client_rut TEXT DEFAULT '',
    destination TEXT DEFAULT 'Santiago / Chile Central',
    default_pax INTEGER NOT NULL DEFAULT 1,
    discount_amount INTEGER NOT NULL DEFAULT 0,
    tax_mode TEXT NOT NULL DEFAULT 'iva_incluido',
    notes TEXT DEFAULT '',
    valid_until TEXT,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    buy_order TEXT,
    booking_id TEXT,
    paid_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_custom_quotes_code ON public.custom_quotes (code);

ALTER TABLE public.custom_quotes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Gestión de cotizaciones solo Admin" ON public.custom_quotes;
CREATE POLICY "Gestión de cotizaciones solo Admin"
ON public.custom_quotes FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());
