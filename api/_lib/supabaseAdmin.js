import { createClient } from '@supabase/supabase-js';

let cachedAdmin = null;
let cachedPublic = null;

export function getSupabaseUrl() {
  return (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
}

export function getSupabaseAdmin() {
  if (cachedAdmin) return cachedAdmin;
  const url = getSupabaseUrl();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return null;

  cachedAdmin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  return cachedAdmin;
}

export function getSupabasePublic() {
  if (cachedPublic) return cachedPublic;
  const url = getSupabaseUrl();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) return null;

  cachedPublic = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  return cachedPublic;
}

export function getServiceRoleStatus() {
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!key) return 'missing';
  if (key.startsWith('sb_secret_')) return 'service_role';
  if (key.startsWith('sb_publishable_')) return 'anon_or_publishable';
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      if (payload?.role === 'service_role') return 'service_role';
      if (payload?.role === 'anon' || payload?.role === 'authenticated') return 'anon_or_publishable';
    } catch {
      return 'unknown';
    }
  }
  return 'unknown';
}

export function getSupabaseUserClient(token) {
  const url = getSupabaseUrl();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey || !token) return null;
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
}

export async function verifyAdminRequest(req) {
  const authHeader = req.headers?.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return { authorized: false, error: 'Missing Authorization Bearer token' };

  const token = match[1].trim();
  const admin = getSupabaseAdmin();
  const client = admin || getSupabasePublic();
  if (!client) return { authorized: false, error: 'Supabase not configured' };

  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user) {
    return { authorized: false, error: 'Invalid or expired session token' };
  }

  const user = data.user;
  const userEmail = String(user.email || '').trim().toLowerCase();
  const isRoleAdmin = user.app_metadata?.role === 'admin' || user.user_metadata?.role === 'admin';
  if (isRoleAdmin) {
    return { authorized: true, user, token };
  }

  // 1. Lista de correos administradores configurada en Vercel (opcional)
  const envAdmins = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (userEmail && envAdmins.includes(userEmail)) {
    return { authorized: true, user, token };
  }

  // 2. Tabla admin_users (por user_id o por correo)
  if (admin) {
    try {
      const { data: byId } = await admin
        .from('admin_users')
        .select('user_id')
        .eq('user_id', user.id)
        .maybeSingle();
      if (byId) return { authorized: true, user, token };

      if (userEmail) {
        const { data: byEmail } = await admin
          .from('admin_users')
          .select('user_id')
          .ilike('email', userEmail)
          .limit(1);
        if (Array.isArray(byEmail) && byEmail.length > 0) return { authorized: true, user, token };
      }
    } catch (err) {
      console.warn('Aviso al consultar admin_users:', err?.message);
    }
  }

  // 3. Misma regla que usa la base de datos (RLS): public.is_admin() con el token del usuario
  const userClient = getSupabaseUserClient(token);
  if (userClient) {
    try {
      const { data: isAdminRpc, error: rpcErr } = await userClient.rpc('is_admin');
      if (!rpcErr && isAdminRpc === true) {
        return { authorized: true, user, token };
      }
    } catch (err) {
      console.warn('Aviso al ejecutar is_admin():', err?.message);
    }
  }

  return {
    authorized: false,
    error: `El usuario ${userEmail || user.id} no tiene permisos de administrador. Agrégalo a la tabla admin_users en Supabase.`
  };
}
