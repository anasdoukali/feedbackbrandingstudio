'use strict';
const { createHmac } = require('node:crypto');
const { HttpError } = require('../server/model.cjs');
const supabase = require('../server/supabase.cjs');
const { checkOrigin, readBody, json, failure } = require('../server/http.cjs');
module.exports = async function handler(req, res) {
  try {
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); throw new HttpError(405, 'Méthode non autorisée.'); }
    checkOrigin(req);
    const body = await readBody(req, 16384);
    if (body.website) return json(res, 200, { ok: true }); // Honeypot; do not store automated submissions.
    const value = key => typeof body[key] === 'string' ? body[key].trim() : '';
    const name = value('name'), email = value('email'), phone = value('phone'), message = value('message');
    if (!name || name.length > 250 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 250 || phone.length > 250 || !message || message.length > 8000) throw new HttpError(400, 'Vérifiez votre nom, votre email et votre message (8 000 caractères maximum).');
    const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!secret) throw new HttpError(503, 'Le formulaire est momentanément indisponible. Contactez-nous par email.');
    // Vercel overwrites x-vercel-forwarded-for with the client IP. Never trust
    // the caller-controlled x-forwarded-for header for rate limiting.
    const ip = process.env.VERCEL ? req.headers['x-vercel-forwarded-for'] || 'unknown' : req.socket?.remoteAddress || 'local';
    const hash = createHmac('sha256', secret).update(String(ip)).digest('hex');
    await supabase.request('/rest/v1/rpc/crm_capture_lead', { privileged: true, method: 'POST', body: { p_name: name, p_email: email, p_phone: phone, p_message: message, p_ip_hash: hash } });
    return json(res, 201, { ok: true });
  } catch (error) { failure(res, error); }
};
