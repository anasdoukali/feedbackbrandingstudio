'use strict';
const { HttpError } = require('./model.cjs');

function configuration() {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new HttpError(503, 'La connexion à la base du studio reste à configurer.');
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(parsed.hostname))) throw new HttpError(503, 'Configuration de la base invalide.');
  return { url, key };
}
async function request(path, { token, privileged = false, method = 'GET', body, headers = {} } = {}) {
  const { url, key } = configuration();
  const apiKey = privileged ? (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY) : key;
  if (!apiKey) throw new HttpError(503, 'La réception des demandes reste à configurer.');
  const auth = token || (apiKey.startsWith('eyJ') ? apiKey : null);
  let response;
  try {
    response = await fetch(`${url}${path}`, {
      method,
      headers: { apikey: apiKey, ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15000)
    });
  } catch { throw new HttpError(503, 'La base est momentanément indisponible. Réessayez sans fermer votre formulaire.'); }
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) {
    if (response.status === 429 || data?.message?.includes('CRM_RATE_LIMIT')) throw new HttpError(429, 'Trop de demandes. Réessayez plus tard.');
    if (response.status === 401) throw new HttpError(401, 'Votre session a expiré. Reconnectez-vous.');
    if (response.status === 403 || data?.code === '42501') throw new HttpError(403, 'Votre compte ne permet pas cette opération.');
    if (data?.code === '23505') throw new HttpError(409, 'Cet enregistrement existe déjà.');
    if (data?.code === '23503') throw new HttpError(409, 'Cet élément est lié à un autre enregistrement.');
    if (['23514', '23502', '22P02', '22007', 'P0001'].includes(data?.code)) throw new HttpError(400, 'Vérifiez les champs et les associations de cet enregistrement.');
    if (response.status === 400 && path.startsWith('/auth/')) throw new HttpError(400, 'Connexion refusée. Vérifiez votre email et votre mot de passe.');
    throw new HttpError(503, 'Le service du studio est indisponible ou sa configuration est incomplète.');
  }
  return data;
}
const tablePath = (table, query = '') => `/rest/v1/crm_${table}${query ? `?${query}` : ''}`;
module.exports = { configuration, request, tablePath };
