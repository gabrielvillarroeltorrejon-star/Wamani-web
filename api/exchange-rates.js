import { applyCors, checkRateLimit } from './_lib/security.js';
import { fetchChileanExchangeRates } from './_lib/exchangeRates.js';

export default async function handler(req, res) {
  const corsOk = applyCors(req, res, 'GET,OPTIONS', true);
  if (!corsOk) {
    return res.status(403).json({ error: 'Origen no autorizado' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const rl = checkRateLimit(req, 'exchange-rates-get', 60, 60 * 1000);
  if (!rl.allowed) {
    return res.status(429).json({ error: 'Demasiadas consultas de divisas. Intenta en unos segundos.' });
  }

  const forceRefresh = req.query?.refresh === '1' || req.query?.refresh === 'true';
  const result = await fetchChileanExchangeRates({ forceRefresh });

  res.setHeader('Cache-Control', forceRefresh ? 'no-store' : 'public, max-age=300');
  return res.status(200).json(result);
}
