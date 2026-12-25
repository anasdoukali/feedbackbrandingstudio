'use strict';
const { HttpError } = require('./model.cjs');
const cookieNames = ['feedback_access', 'feedback_refresh'];
function cookies(req) {
  const result = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0) {
      try { result[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1)); } catch { /* Ignore malformed cookies. */ }
    }
  }
  return result;
}
function secure(req) { return process.env.NODE_ENV === 'production' || req.headers['x-forwarded-proto'] === 'https'; }
function sessionCookies(req, res, session) {
  const values = session ? [session.access_token, session.refresh_token] : ['', ''];
  res.setHeader('Set-Cookie', cookieNames.map((name, index) => `${name}=${encodeURIComponent(values[index])}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${session ? (index ? 604800 : session.expires_in || 3600) : 0}${secure(req) ? '; Secure' : ''}`));
}
function checkOrigin(req) {
  const origin = req.headers.origin;
  // Same-origin browser POSTs always supply Origin. Reject cross-site and
  // untrusted requests rather than relying only on the SameSite cookie flag.
  const host = req.headers.host;
  const expected = process.env.APP_ORIGIN || `${secure(req) ? 'https' : 'http'}://${host}`;
  if (!origin || origin !== expected || req.headers['sec-fetch-site'] === 'cross-site') throw new HttpError(403, 'Origine de la demande non autorisée.');
}
async function readBody(req, limit = 65536) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new HttpError(415, 'Format de demande non pris en charge.');
  let body = req.body;
  if (body === undefined) {
    const chunks = []; let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      if (length > limit) throw new HttpError(413, 'Demande trop volumineuse.');
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks).toString('utf8');
  }
  if (Buffer.byteLength(typeof body === 'string' ? body : JSON.stringify(body || {})) > limit) throw new HttpError(413, 'Demande trop volumineuse.');
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { throw new HttpError(400, 'Demande invalide.'); }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Demande invalide.');
  return body;
}
function json(res, status, data) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.statusCode = status;
  res.end(JSON.stringify(data));
}
function failure(res, error) {
  json(res, error instanceof HttpError ? error.status : 500, { error: error instanceof HttpError ? error.message : 'Une erreur est survenue. Réessayez.' });
}
module.exports = { cookies, sessionCookies, checkOrigin, readBody, json, failure };
