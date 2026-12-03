-- ==============================================================================
-- MIGRACIÓN DE SEGURIDAD, RLS E INTEGRIDAD - WAMANI EXPERIENCE
-- Ejecutar en Supabase SQL Editor antes de operar en producción
-- ==============================================================================

-- 1. Tabla de administradores autorizados (Supabase Auth)
CREATE TABLE IF NOT EXISTS public.admin_users (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin puede ver su propio registro" ON public.admin_users;
CREATE POLICY "Admin puede ver su propio registro"
ON public.admin_users FOR SELECT
USING (auth.uid() = user_id);

-- Función auxiliar para validar privilegio administrativo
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

-- 2. Ampliar tabla bookings con columnas transaccionales e idempotencia
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS passengers JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS transbank_token TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS voucher_sent BOOLEAN DEFAULT false;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS meeting_point TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS payment_type_code TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS installments_number INTEGER DEFAULT 0;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS transaction_date TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_transbank_token_unique
ON public.bookings (transbank_token)
WHERE transbank_token IS NOT NULL;

-- 3. Cerrar políticas RLS abiertas (eliminar USING (true))
ALTER TABLE public.experiences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;

-- Experiences
DROP POLICY IF EXISTS "Permitir lectura pública de experiencias" ON public.experiences;
DROP POLICY IF EXISTS "Permitir gestión de experiencias" ON public.experiences;

CREATE POLICY "Lectura pública de experiencias activas"
ON public.experiences FOR SELECT
USING (status = 'active' OR public.is_admin());

CREATE POLICY "Gestión de experiencias solo Admin"
ON public.experiences FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Site Content
DROP POLICY IF EXISTS "Permitir lectura pública del contenido del sitio" ON public.site_content;
DROP POLICY IF EXISTS "Permitir gestión de contenido" ON public.site_content;
DROP POLICY IF EXISTS "Permitir lectura pública a site_content" ON public.site_content;
DROP POLICY IF EXISTS "Permitir inserción y actualización a site_content" ON public.site_content;

CREATE POLICY "Lectura pública de contenido del sitio"
ON public.site_content FOR SELECT
USING (true);

CREATE POLICY "Escritura de contenido solo Admin"
ON public.site_content FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Bookings (PII protegido: solo backend con SERVICE_ROLE_KEY inserta o Admin lee/edita)
DROP POLICY IF EXISTS "Permitir creación de reservas públicas" ON public.bookings;
DROP POLICY IF EXISTS "Permitir gestión de reservas" ON public.bookings;

CREATE POLICY "Lectura y gestión de reservas solo Admin"
ON public.bookings FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 4. Storage bucket wamani_media: lectura pública, escritura solo Admin
DROP POLICY IF EXISTS "Permitir lectura pública wamani_media" ON storage.objects;
DROP POLICY IF EXISTS "Permitir subida pública wamani_media" ON storage.objects;
DROP POLICY IF EXISTS "Permitir actualización pública wamani_media" ON storage.objects;
DROP POLICY IF EXISTS "Permitir borrado público wamani_media" ON storage.objects;

CREATE POLICY "Lectura pública de media"
ON storage.objects FOR SELECT
USING (bucket_id = 'wamani_media');

CREATE POLICY "Escritura de media solo Admin"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'wamani_media' AND public.is_admin());

CREATE POLICY "Actualización de media solo Admin"
ON storage.objects FOR UPDATE
USING (bucket_id = 'wamani_media' AND public.is_admin());

CREATE POLICY "Borrado de media solo Admin"
ON storage.objects FOR DELETE
USING (bucket_id = 'wamani_media' AND public.is_admin());
