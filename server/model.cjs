'use strict';

// This allowlist is shared by validation and the API. Database constraints and
// row-level policies remain the final authority, including for direct REST use.
const definitions = {
  clients: {
    roles: ['owner', 'staff', 'accountant'],
    fields: { name: 'required', contact: 'text', email: 'email', phone: 'text', ice: 'ice', sector: 'text', type: ['Prospect', 'Client'], stage: ['Nouveau', 'Contacté', 'Proposition', 'Gagné', 'Perdu'], value: 'money', notes: 'long', next_follow_up: 'date' }
  },
  projects: {
    roles: ['owner', 'staff'],
    fields: { name: 'required', client_id: 'uuid!', owner_id: 'uuid', status: ['À lancer', 'En cours', 'En validation', 'Terminé'], progress: 'percent', due: 'date', budget: 'money', cost: 'money', notes: 'long' }
  },
  tasks: {
    roles: ['owner', 'staff'],
    fields: { name: 'required', client_id: 'uuid', project_id: 'uuid', assignee_id: 'uuid', due: 'date', done: 'boolean' }
  },
  docs: {
    roles: ['owner', 'accountant'],
    fields: { type: ['Devis', 'Facture', 'Avoir', 'Bon de livraison'], client_id: 'uuid!', project_id: 'uuid', item: 'required', amount: 'money', tax: 'percent', deposit: 'percent', valid: 'days', date: 'date!', due: 'date', status: ['Brouillon', 'En attente', 'Accepté', 'Refusé', 'À encaisser', 'Payé', 'Livré'], terms: 'long' }
  },
  expenses: {
    roles: ['owner', 'accountant'],
    fields: { name: 'required', supplier_id: 'uuid', project_id: 'uuid', amount: 'money', date: 'date!' }
  },
  team: {
    roles: ['owner'],
    fields: { name: 'required', email: 'email', job: 'text', hours: 'hours' }
  },
  suppliers: {
    roles: ['owner', 'staff', 'accountant'],
    fields: { name: 'required', sector: 'text', contact: 'text', email: 'email', phone: 'text', status: ['Actif', 'À qualifier'], notes: 'long' }
  }
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
function validate(table, input) {
  const spec = Object.hasOwn(definitions, table) ? definitions[table] : null;
  if (!spec || !input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'Données invalides.');
  if (Object.keys(input).some(key => !Object.hasOwn(spec.fields, key))) throw new HttpError(400, 'Champ non autorisé.');
  const result = {};
  for (const [key, rule] of Object.entries(spec.fields)) {
    if (!(key in input)) continue;
    let value = input[key];
    let valid = false;
    if (Array.isArray(rule)) valid = rule.includes(value);
    else if (rule.startsWith('uuid')) {
      if (value === '' || value === null) value = null;
      valid = value === null ? rule !== 'uuid!' : typeof value === 'string' && uuid.test(value);
    } else if (rule.startsWith('date')) {
      if (value === '' || value === null) value = null;
      valid = value === null ? rule !== 'date!' : validDate(value);
    } else if (['money', 'percent', 'days', 'hours'].includes(rule)) {
      valid = typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= ({ money: 1e10, percent: 100, days: 3650, hours: 168 }[rule]);
      if (rule === 'days') valid = valid && Number.isInteger(value);
      if (rule === 'money') valid = valid && Math.abs(value * 100 - Math.round(value * 100)) < 0.0001;
    } else if (rule === 'boolean') valid = typeof value === 'boolean';
    else {
      if (typeof value === 'string') value = value.trim();
      valid = typeof value === 'string' && value.length <= (rule === 'long' ? 10000 : 250);
      if (rule === 'required') valid = valid && value.length > 0;
      if (rule === 'email') valid = valid && (!value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
      if (rule === 'ice') valid = valid && (!value || /^\d{15}$/.test(value));
    }
    if (!valid) throw new HttpError(400, `Valeur invalide : ${key}.`);
    result[key] = value;
  }
  return result;
}
module.exports = { definitions, uuid, validate, validDate, HttpError };
