-- ==============================================================================
-- MIGRACIÓN: PERSISTENCIA ADMIN, ALINEACIÓN RLS, STORAGE Y TARIFA INFANTIL
-- Ejecutar en Supabase SQL Editor (idempotente, seguro de re-ejecutar)
-- ==============================================================================

-- 1. Alinear public.is_admin() con la lógica del backend (user_id, email o app_metadata.role)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = auth.uid()
       OR (email IS NOT NULL AND lower(email) = lower(COALESCE(auth.jwt() ->> 'email', '')))
  ) OR COALESCE((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- 2. Garantizar que el bucket público 'wamani_media' exista y sea público
INSERT INTO storage.buckets (id, name, public)
VALUES ('wamani_media', 'wamani_media', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 3. Limpiar políticas conflictivas o heredadas de Storage y dejar RLS consistente
DROP POLICY IF EXISTS "Lectura pública de wamani_media" ON storage.objects;
DROP POLICY IF EXISTS "Subida a wamani_media" ON storage.objects;
DROP POLICY IF EXISTS "Actualización en wamani_media" ON storage.objects;
DROP POLICY IF EXISTS "Eliminación en wamani_media" ON storage.objects;
DROP POLICY IF EXISTS "Permitir lectura pública wamani_media" ON storage.objects;
DROP POLICY IF EXISTS "Permitir subida pública wamani_media" ON storage.objects;
DROP POLICY IF EXISTS "Permitir actualización pública wamani_media" ON storage.objects;
DROP POLICY IF EXISTS "Permitir borrado público wamani_media" ON storage.objects;
DROP POLICY IF EXISTS "Lectura pública de media" ON storage.objects;
DROP POLICY IF EXISTS "Escritura de media solo Admin" ON storage.objects;
DROP POLICY IF EXISTS "Actualización de media solo Admin" ON storage.objects;
DROP POLICY IF EXISTS "Borrado de media solo Admin" ON storage.objects;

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

-- 4. Asegurar todas las columnas actuales en public.experiences
ALTER TABLE public.experiences ADD COLUMN IF NOT EXISTS macro_zone TEXT DEFAULT 'centro';
ALTER TABLE public.experiences ADD COLUMN IF NOT EXISTS languages TEXT[] DEFAULT '{"Español","Inglés"}';
ALTER TABLE public.experiences ADD COLUMN IF NOT EXISTS hero_banner_url TEXT;
ALTER TABLE public.experiences ADD COLUMN IF NOT EXISTS duration JSONB DEFAULT '{"value": 8, "unit": "hours"}';
ALTER TABLE public.experiences ADD COLUMN IF NOT EXISTS capacity JSONB DEFAULT '{"min": 1, "max": 12}';
ALTER TABLE public.experiences ADD COLUMN IF NOT EXISTS guarantees TEXT[] DEFAULT '{}';
ALTER TABLE public.experiences ADD COLUMN IF NOT EXISTS availability JSONB DEFAULT NULL;
ALTER TABLE public.experiences ADD COLUMN IF NOT EXISTS child_price NUMERIC DEFAULT NULL;
ALTER TABLE public.experiences ADD COLUMN IF NOT EXISTS child_max_age INTEGER DEFAULT NULL;

-- 5. Recargar caché de esquema de PostgREST
NOTIFY pgrst, 'reload schema';
