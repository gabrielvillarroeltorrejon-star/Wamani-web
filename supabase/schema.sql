-- ==============================================================================
-- SCHEMA OFICIAL DE SUPABASE - WAMANI EXPERIENCE
-- Ejecuta este script en el "SQL Editor" de tu proyecto en Supabase
-- ==============================================================================

-- 1. EXTENSIONES
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. TABLA DE EXPERIENCIAS / TOURS
CREATE TABLE IF NOT EXISTS public.experiences (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    subtitle TEXT,
    summary TEXT,
    description TEXT,
    destination_id TEXT DEFAULT 'Pucón',
    macro_zone TEXT DEFAULT 'sur',
    difficulty TEXT DEFAULT 'easy',
    base_price NUMERIC NOT NULL DEFAULT 50000,
    cover_image JSONB NOT NULL DEFAULT '{"url": "", "alt": ""}',
    gallery JSONB DEFAULT '[]',
    tags TEXT[] DEFAULT '{}',
    categories TEXT[] DEFAULT '{}',
    schedule TEXT,
    meeting_point TEXT,
    cancellation_policy TEXT,
    itinerary JSONB DEFAULT '[]',
    included TEXT[] DEFAULT '{}',
    not_included TEXT[] DEFAULT '{}',
    status TEXT DEFAULT 'active',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. TABLA DE RESERVAS Y CRM (VENTAS)
CREATE TABLE IF NOT EXISTS public.bookings (
    id TEXT PRIMARY KEY,
    buy_order TEXT UNIQUE NOT NULL,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_rut TEXT,
    customer_document_type TEXT DEFAULT 'rut',
    emergency_contact_name TEXT,
    emergency_contact_phone TEXT,
    medical_conditions TEXT,
    invoice_type TEXT DEFAULT 'boleta',
    billing_details JSONB DEFAULT '{}',
    experience_title TEXT NOT NULL,
    experience_slug TEXT,
    booking_date DATE NOT NULL,
    pax INTEGER NOT NULL DEFAULT 2,
    total_price NUMERIC NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'confirmed', 'cancelled'
    source TEXT NOT NULL DEFAULT 'automatic', -- 'automatic', 'manual'
    payment_method TEXT DEFAULT 'webpay', -- 'webpay', 'transfer', 'cash', 'manual'
    authorization_code TEXT,
    card_last4 TEXT,
    notes TEXT,
    passengers JSONB DEFAULT '[]'::jsonb,
    transbank_token TEXT,
    voucher_sent BOOLEAN DEFAULT false,
    meeting_point TEXT,
    payment_type_code TEXT,
    installments_number INTEGER DEFAULT 0,
    transaction_date TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4. TABLA DE CONTENIDO GENERAL DEL SITIO (HOME, ABOUT, CONTACT, GATEWAY)
CREATE TABLE IF NOT EXISTS public.site_content (
    key TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 5. TABLA DE ADMINISTRADORES AUTORIZADOS
CREATE TABLE IF NOT EXISTS public.admin_users (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- ==============================================================================
-- POLÍTICAS DE CIBERSEGURIDAD (ROW LEVEL SECURITY - RLS)
-- ==============================================================================

ALTER TABLE public.experiences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()
  ) OR COALESCE((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

CREATE POLICY "Admin puede ver su propio registro"
ON public.admin_users FOR SELECT USING (auth.uid() = user_id);

-- Lectura pública para el catálogo activo y contenidos
CREATE POLICY "Lectura pública de experiencias activas"
ON public.experiences FOR SELECT USING (status = 'active' OR public.is_admin());

CREATE POLICY "Lectura pública del contenido del sitio"
ON public.site_content FOR SELECT USING (true);

-- Gestión restringida exclusivamente a usuarios Admin autenticados
CREATE POLICY "Gestión de reservas solo Admin"
ON public.bookings FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Gestión de experiencias solo Admin"
ON public.experiences FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Gestión de contenido solo Admin"
ON public.site_content FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ==============================================================================
-- ÍNDICES PARA ALTO RENDIMIENTO
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_experiences_slug ON public.experiences (slug);
CREATE INDEX IF NOT EXISTS idx_bookings_buy_order ON public.bookings (buy_order);
CREATE INDEX IF NOT EXISTS idx_bookings_customer_email ON public.bookings (customer_email);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON public.bookings (status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_transbank_token_unique
ON public.bookings (transbank_token) WHERE transbank_token IS NOT NULL;
