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
  const isRoleAdmin = user.app_metadata?.role === 'admin' || user.user_metadata?.role === 'admin';
  if (isRoleAdmin) {
    return { authorized: true, user };
  }

  if (admin) {
    const { data: adminRow } = await admin
      .from('admin_users')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (adminRow) {
      return { authorized: true, user };
    }
  }

  return { authorized: false, error: 'User lacks admin privileges' };
}
