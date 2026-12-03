import { applyCors } from './_lib/security.js';
import { getServiceRoleStatus } from './_lib/supabaseAdmin.js';

export default function handler(req, res) {
  const corsOk = applyCors(req, res, 'GET,OPTIONS');
  if (!corsOk) {
    return res.status(403).json({ error: 'Origen no autorizado' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const forceIntegration = process.env.FORCE_INTEGRATION === 'true' || process.env.TRANSBANK_ENVIRONMENT === 'INTEGRATION';
  res.status(200).json({
    status: 'ok',
    service: 'Wamani Experience API',
    environment: forceIntegration ? 'INTEGRATION' : 'PRODUCTION',
    supabaseServiceRole: getServiceRoleStatus(),
    timestamp: new Date().toISOString()
  });
}
