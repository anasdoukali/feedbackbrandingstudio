'use strict';
const { randomUUID } = require('node:crypto');
const { definitions, uuid, validate, HttpError } = require('../server/model.cjs');
const supabase = require('../server/supabase.cjs');
const { cookies, sessionCookies, checkOrigin, readBody, json, failure } = require('../server/http.cjs');

const allTables = [...Object.keys(definitions), 'files'];
const financial = new Set(['docs', 'expenses']);
function canRead(role, table) { return !financial.has(table) || ['owner', 'accountant'].includes(role); }
async function identity(req, res) {
  const saved = cookies(req);
  let token = saved.feedback_access;
  let user;
  if (token) {
    try { user = await supabase.request('/auth/v1/user', { token }); }
    catch (error) { if (error.status !== 401) throw error; }
  }
  if (!user && saved.feedback_refresh) {
    try {
      const session = await supabase.request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: saved.feedback_refresh } });
      token = session.access_token;
      user = await supabase.request('/auth/v1/user', { token });
      sessionCookies(req, res, session);
    } catch (error) {
      if ([400, 401, 403].includes(error.status)) { sessionCookies(req, res, null); throw new HttpError(401, 'Votre session a expiré. Reconnectez-vous.'); }
      throw error;
    }
  }
  if (!user) throw new HttpError(401, 'Connectez-vous à votre espace studio.');
  const profiles = await supabase.request(supabase.tablePath('profiles', `select=id,name,role,active&id=eq.${encodeURIComponent(user.id)}`), { token });
  const profile = profiles?.[0];
  if (!profile?.active || !['owner', 'staff', 'accountant'].includes(profile.role)) throw new HttpError(403, 'Votre compte n’a pas encore accès au studio. Contactez la direction.');
  return { token, user: { id: profile.id, name: profile.name, email: user.email, role: profile.role } };
}
async function records(table, token) {
  const output = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const page = await supabase.request(supabase.tablePath(table, `select=*&order=created_at.desc,id.asc&limit=1000&offset=${offset}`), { token });
    output.push(...page);
    if (page.length < 1000) return output;
  }
  throw new HttpError(413, 'Le studio dépasse la taille de cette vue. Une pagination supplémentaire est nécessaire.');
}
function validId(value) { if (typeof value !== 'string' || !uuid.test(value)) throw new HttpError(400, 'Identifiant invalide.'); return value; }
function validVersion(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT[0-9:.+-]+Z?$/.test(value) || Number.isNaN(Date.parse(value))) throw new HttpError(400, 'Version de l’enregistrement manquante.');
  return encodeURIComponent(value);
}
const mimeExtensions = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'text/plain': 'txt' };
function fileBytes(body) {
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 250 || !mimeExtensions[body.mime] || typeof body.content !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(body.content)) throw new HttpError(400, 'Fichier invalide. Formats acceptés : PDF, JPG, PNG, WebP et TXT.');
  const buffer = Buffer.from(body.content, 'base64');
  if (!buffer.length || buffer.length > 2097152) throw new HttpError(413, 'Le fichier doit faire au maximum 2 Mo.');
  const signatures = {
    'application/pdf': () => buffer.subarray(0, 5).toString() === '%PDF-',
    'image/jpeg': () => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
    'image/png': () => buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
    'image/webp': () => buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP',
    'text/plain': () => !buffer.includes(0)
  };
  if (!signatures[body.mime]()) throw new HttpError(400, 'Le contenu du fichier ne correspond pas à son format.');
  return buffer;
}
async function upload(body, token) {
  const bytes = fileBytes(body);
  const projectId = body.project_id ? validId(body.project_id) : null;
  if (projectId) {
    const rows = await supabase.request(supabase.tablePath('projects', `select=id&id=eq.${projectId}`), { token });
    if (!rows.length) throw new HttpError(404, 'Projet introuvable.');
  }
  const path = `${randomUUID()}/document.${mimeExtensions[body.mime]}`;
  const { url, key } = supabase.configuration();
  let result;
  try {
    result = await fetch(`${url}/storage/v1/object/feedback-crm/${path}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': body.mime, 'x-upsert': 'false' }, body: bytes, signal: AbortSignal.timeout(20000) });
  } catch { throw new HttpError(503, 'Téléversement interrompu. Réessayez.'); }
  if (!result.ok) throw new HttpError(result.status === 413 ? 413 : 503, 'Le fichier n’a pas pu être enregistré.');
  try {
    const saved = await supabase.request(supabase.tablePath('files'), { token, method: 'POST', body: { name: body.name.trim(), project_id: projectId, path, mime: body.mime, size: bytes.length }, headers: { Prefer: 'return=representation' } });
    return saved[0];
  } catch (error) {
    // A failed metadata write must not report success. Best-effort cleanup;
    // orphaned objects can be removed from the dedicated private bucket.
    try { await supabase.request('/storage/v1/object/feedback-crm', { token, method: 'DELETE', body: { prefixes: [path] } }); } catch { /* Preserve the original save failure. */ }
    throw error;
  }
}
module.exports = async function handler(req, res) {
  try {
    const query = new URL(req.url, 'http://localhost').searchParams;
    const action = query.get('action') || 'session';
    const allowedMethods = { session: 'GET', login: 'POST', logout: 'POST', data: 'GET', save: 'POST', convert: 'POST', upload: 'POST', download: 'POST' };
    if (!Object.hasOwn(allowedMethods, action)) throw new HttpError(404, 'Service introuvable.');
    if (req.method !== allowedMethods[action]) { res.setHeader('Allow', allowedMethods[action]); throw new HttpError(405, 'Méthode non autorisée.'); }
    if (req.method !== 'GET') checkOrigin(req);
    supabase.configuration();
    if (action === 'login') {
      const body = await readBody(req, 4096);
      if (typeof body.email !== 'string' || body.email.length > 250 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim()) || typeof body.password !== 'string' || body.password.length < 1 || body.password.length > 1024) throw new HttpError(400, 'Saisissez votre email et votre mot de passe.');
      const session = await supabase.request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: body.email.trim(), password: body.password } });
      const profiles = await supabase.request(supabase.tablePath('profiles', `select=id,name,role,active&id=eq.${encodeURIComponent(session.user.id)}`), { token: session.access_token });
      if (!profiles?.[0]?.active) throw new HttpError(403, 'Votre compte n’a pas encore accès au studio. Contactez la direction.');
      sessionCookies(req, res, session);
      return json(res, 200, { ok: true });
    }
    if (action === 'logout') {
      const token = cookies(req).feedback_access;
      sessionCookies(req, res, null);
      if (token) { try { await supabase.request('/auth/v1/logout?scope=local', { token, method: 'POST' }); } catch { /* The browser session is cleared even when the provider is unreachable. */ } }
      return json(res, 200, { ok: true });
    }
    const { token, user } = await identity(req, res);
    if (action === 'session') return json(res, 200, { user });
    if (action === 'data') {
      const entries = await Promise.all(allTables.map(async table => [table, canRead(user.role, table) ? await records(table, token) : []]));
      return json(res, 200, { user, data: Object.fromEntries(entries) });
    }
    const body = await readBody(req, action === 'upload' ? 2900000 : 65536);
    if (action === 'save') {
      const { table, id, version, values } = body;
      if (!Object.hasOwn(definitions, table)) throw new HttpError(400, 'Collection invalide.');
      if (!definitions[table].roles.includes(user.role)) throw new HttpError(403, 'Votre compte ne permet pas cette modification.');
      const payload = validate(table, values);
      if (!Object.keys(payload).length) throw new HttpError(400, 'Aucune modification à enregistrer.');
      if (!id) {
        for (const [key, rule] of Object.entries(definitions[table].fields)) {
          if (['required', 'uuid!', 'date!'].includes(rule) && !(key in payload)) throw new HttpError(400, `Champ obligatoire : ${key}.`);
        }
        if (table === 'docs' && !payload.type) throw new HttpError(400, 'Type de document obligatoire.');
      }
      if (id && table === 'docs' && 'type' in payload) {
        const current = await supabase.request(supabase.tablePath('docs', `select=type&id=eq.${validId(id)}`), { token });
        if (!current.length) throw new HttpError(404, 'Document introuvable.');
        if (payload.type !== current[0].type) throw new HttpError(400, 'Le type d’un document existant ne peut pas être modifié.');
        delete payload.type;
      }
      const queryString = id ? `id=eq.${validId(id)}&updated_at=eq.${validVersion(version)}` : '';
      const rows = await supabase.request(supabase.tablePath(table, queryString), { token, method: id ? 'PATCH' : 'POST', body: payload, headers: { Prefer: 'return=representation' } });
      if (!rows.length) throw new HttpError(409, 'Cet enregistrement a changé depuis son ouverture. Fermez le formulaire et actualisez avant de recommencer.');
      return json(res, id ? 200 : 201, { record: rows[0] });
    }
    if (action === 'convert') {
      if (!['owner', 'accountant'].includes(user.role)) throw new HttpError(403, 'Votre compte ne permet pas cette opération.');
      const result = await supabase.request('/rest/v1/rpc/crm_convert_quote', { token, method: 'POST', body: { quote_id: validId(body.id) } });
      const record = Array.isArray(result) ? result[0] : result;
      if (!record?.id) throw new HttpError(503, 'La facture n’a pas pu être récupérée. Actualisez les documents avant de réessayer.');
      return json(res, 200, { record });
    }
    if (action === 'upload') return json(res, 201, { record: await upload(body, token) });
    if (action === 'download') {
      const rows = await supabase.request(supabase.tablePath('files', `select=path&id=eq.${validId(body.id)}`), { token });
      if (!rows.length) throw new HttpError(404, 'Fichier introuvable.');
      const signed = await supabase.request(`/storage/v1/object/sign/feedback-crm/${rows[0].path}`, { token, method: 'POST', body: { expiresIn: 60 } });
      const { url } = supabase.configuration();
      const target = new URL(`/storage/v1${signed.signedURL}`, url);
      if (target.origin !== new URL(url).origin) throw new HttpError(503, 'Lien de téléchargement indisponible.');
      return json(res, 200, { url: target.href });
    }
  } catch (error) { failure(res, error); }
};
