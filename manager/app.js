'use strict';

const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const money = value => new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD' }).format(Number(value) || 0);
const displayDate = value => value ? new Date(value + 'T12:00:00').toLocaleDateString('fr-FR') : '—';
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' });
const financial = role => ['owner', 'accountant'].includes(role);
const roleLabels = { owner: 'Direction', staff: 'Collaborateur', accountant: 'Comptable' };
const stages = ['Nouveau', 'Contacté', 'Proposition', 'Gagné', 'Perdu'];
const navigation = [
  ['dashboard', 'Tableau de bord', '◫'], ['clients', 'Clients & prospects', '◎'],
  ['projects', 'Projets', '▱'], ['tasks', 'Tâches', '✓'], ['docs', 'Devis & factures', '▤'],
  ['expenses', 'Finance', '↗'], ['team', 'Équipe', '◉'], ['suppliers', 'Fournisseurs', '◇'], ['files', 'Fichiers', '↥']
];
const writes = { clients: ['owner','staff','accountant'], projects: ['owner','staff'], tasks: ['owner','staff'], docs: ['owner','accountant'], expenses: ['owner','accountant'], team: ['owner'], suppliers: ['owner','staff','accountant'], files: ['owner','staff','accountant'] };
let state = { user: null, data: {}, page: 'dashboard', query: '', filter: 'Tous', mobile: false, refreshing: false };
let authBusy = false;
let refreshPromise;
const canWrite = table => writes[table]?.includes(state.user?.role);
const permittedNavigation = () => navigation.filter(([key]) => !['docs','expenses'].includes(key) || financial(state.user.role));
const find = (table, id) => state.data[table]?.find(row => row.id === id);
const clientName = id => find('clients', id)?.name || '—';
const projectName = id => find('projects', id)?.name || '—';
const memberName = id => find('team', id)?.name || '—';
const total = doc => Math.round(Number(doc.amount) * (1 + Number(doc.tax) / 100) * 100) / 100;
const pill = value => `<span class="pill ${['Payé','Client','Gagné','Terminé','Actif'].includes(value) ? 'green' : ['Prospect','En attente','À encaisser','Proposition'].includes(value) ? 'orange' : ''}">${esc(value)}</span>`;
const button = (label, action, table = '', id = '', cls = '') => `<button type="button" class="btn ${cls}" data-action="${action}" data-table="${table}" data-id="${esc(id)}">${esc(label)}</button>`;
const heading = (title, subtitle, action = '') => `<div class="eyebrow">FEEDBACK / Studio Manager</div><div class="heading"><div><h1 tabindex="-1" id="page-title">${esc(title)}</h1><p>${esc(subtitle)}</p></div>${action}</div>`;
const panel = (title, content, extra = '') => `<section class="panel"><div class="panel-title"><h2>${esc(title)}</h2>${extra}</div>${content}</section>`;
const empty = message => `<p class="empty">${esc(message)}</p>`;
const metric = (name, value, caption) => `<div class="metric"><span class="muted">${esc(name)}</span><strong>${esc(value)}</strong><span class="muted">${esc(caption)}</span></div>`;
const table = (headers, rows) => rows.length ? `<div class="tablewrap"><table><thead><tr>${headers.map(label => `<th scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(cells => `<tr>${cells.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : empty('Aucun enregistrement pour le moment.');
const editButton = (tableName, row) => canWrite(tableName) ? button('Modifier', 'edit', tableName, row.id, 'secondary small') : '';
function filtered(tableName) {
  const query = state.query.toLocaleLowerCase('fr').trim();
  return (state.data[tableName] || []).filter(row =>
    (state.filter === 'Tous' || [row.type, row.status, row.stage, row.done ? 'Terminées' : 'À faire'].includes(state.filter)) &&
    (!query || [JSON.stringify(row), clientName(row.client_id), projectName(row.project_id)].join(' ').toLocaleLowerCase('fr').includes(query))
  );
}
function tools(filters = []) {
  return `<div class="tools"><div class="tabs" aria-label="Filtres">${['Tous', ...filters].map(label => `<button type="button" class="tab ${state.filter === label ? 'active' : ''}" data-action="filter" data-value="${esc(label)}" aria-pressed="${state.filter === label}">${esc(label)}</button>`).join('')}</div><label class="search-label"><span class="sr-only">Rechercher dans cette page</span><input class="search" type="search" id="search" placeholder="Rechercher…" value="${esc(state.query)}"></label></div>`;
}
async function api(action, body) {
  let response;
  try {
    response = await fetch(`/api/crm?action=${action}`, { credentials: 'same-origin', cache: 'no-store', ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  } catch { throw new Error('Connexion interrompue. Vos modifications ne sont pas encore enregistrées.'); }
  let data;
  try { data = await response.json(); } catch { throw new Error('Le service du studio n’est pas disponible à cette adresse.'); }
  if (!response.ok) {
    const error = new Error(data.error || 'Impossible de terminer cette opération.');
    error.status = response.status;
    if (response.status === 401 && action !== 'login') {
      state.user = null;
      $('#dialog').close();
      renderLogin('Votre session a expiré. Reconnectez-vous.');
    }
    throw error;
  }
  return data;
}
function toast(message) {
  $('#toast').textContent = message;
  $('#toast').className = 'toast';
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 6000);
}
function renderLogin(message = '') {
  $('#app').innerHTML = `<main class="auth-page"><section class="auth-card"><a href="/"><img src="assets/feedback-black.svg" alt="FEEDBACK Branding Studio" width="220" height="68"></a><div class="eyebrow">Espace privé</div><h1>Bienvenue au studio.</h1><p class="muted">Connectez-vous pour retrouver vos clients et vos projets.</p><form id="login-form"><label for="login-email">Email professionnel<input id="login-email" name="email" type="email" autocomplete="username" required maxlength="250"></label><label for="login-password">Mot de passe<input id="login-password" name="password" type="password" autocomplete="current-password" required maxlength="1024"></label><p id="login-error" class="form-error" role="alert">${esc(message)}</p><button class="btn accent" type="submit">Se connecter</button></form><p class="note">Accès réservé aux comptes autorisés par la direction du studio.</p><a class="back-link" href="/">← Retour au site</a></section></main>`;
}
function dashboard() {
  const { clients, projects, tasks, docs, expenses } = state.data;
  const invoices = docs.filter(doc => doc.type === 'Facture');
  const paid = invoices.filter(doc => doc.status === 'Payé').reduce((sum, doc) => sum + total(doc), 0);
  const outstanding = invoices.filter(doc => doc.status !== 'Payé').reduce((sum, doc) => sum + total(doc), 0);
  const followUps = clients.filter(client => client.next_follow_up && client.next_follow_up <= today() && !['Gagné','Perdu'].includes(client.stage));
  return heading(`Bonjour, ${state.user.name.split(' ')[0]}.`, 'Vos clients, vos projets et les priorités du studio.', canWrite('clients') ? button('+ Nouveau contact', 'edit', 'clients', '', 'accent') : '') +
    `<div class="metrics">${metric('Clients & prospects', clients.length, `${clients.filter(row => row.type === 'Prospect').length} prospect(s)`)}${metric('Projets actifs', projects.filter(row => row.status !== 'Terminé').length, 'À lancer, en cours ou en validation')}${metric('Tâches ouvertes', tasks.filter(row => !row.done).length, 'Priorités de l’équipe')}${metric('Relances à faire', followUps.length, 'Échéance atteinte')}</div>` +
    (financial(state.user.role) ? `<div class="metrics finance-metrics">${metric('Factures marquées payées', money(paid), 'Total TTC des factures au statut Payé')}${metric('Factures ouvertes', money(outstanding), 'Total TTC, sans suivi des paiements partiels')}${metric('Dépenses saisies', money(expenses.reduce((sum, row) => sum + Number(row.amount), 0)), 'Montants TTC')}</div>` : '') +
    `<div class="layout2">${panel('Projets en cours', projectTable(projects.filter(row => row.status !== 'Terminé')))}${panel('Priorités', taskList(tasks.filter(row => !row.done).sort((a,b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0,8)))}</div>` +
    panel('Relances commerciales', followUps.length ? table(['Contact', 'Étape', 'À relancer le', ''], followUps.map(row => [esc(row.name), pill(row.stage), displayDate(row.next_follow_up), editButton('clients', row)])) : empty('Aucune relance échue.'));
}
function clients() {
  const pipeline = `<div class="pipeline">${stages.map(stage => `<button type="button" class="pipeline-stage ${state.filter === stage ? 'selected' : ''}" data-action="filter" data-value="${stage}" aria-pressed="${state.filter === stage}"><span>${stage}</span><strong>${state.data.clients.filter(row => row.stage === stage).length}</strong></button>`).join('')}</div>`;
  return heading('Clients & prospects', 'Du premier contact à votre prochain projet.', button('+ Nouveau contact', 'edit', 'clients', '', 'accent')) + pipeline + tools(['Prospect','Client']) + panel('Répertoire', table(['Entreprise / nom', 'Contact', 'Étape', 'Potentiel HT', 'Relance', ''], filtered('clients').map(row => [
    `<b>${esc(row.name)}</b><div class="muted">${esc(row.sector)} · ${esc(row.source)}</div>`, `${esc(row.contact)}<div class="muted">${esc(row.email)}<br>${esc(row.phone)}</div>`, `${pill(row.type)} ${pill(row.stage)}`, money(row.value), displayDate(row.next_follow_up), editButton('clients', row)
  ])));
}
function projectTable(rows) {
  return table(['Projet / client', 'État', 'Progression', 'Échéance', 'Responsable', ''], rows.map(row => [
    `<b>${esc(row.name)}</b><div class="muted">${esc(clientName(row.client_id))}</div>`, pill(row.status), `<progress value="${Number(row.progress)}" max="100" aria-label="Progression de ${esc(row.name)}">${Number(row.progress)} %</progress> ${Number(row.progress)} %`, displayDate(row.due), esc(memberName(row.owner_id)), editButton('projects', row)
  ]));
}
function projects() { return heading('Projets', 'Créations, échéances et responsabilités.', canWrite('projects') ? button('+ Nouveau projet','edit','projects','','accent') : '') + tools(['À lancer','En cours','En validation','Terminé']) + panel('Tous les projets', projectTable(filtered('projects'))); }
function taskList(rows) {
  return rows.length ? rows.map(row => `<div class="task ${row.done ? 'done' : ''}"><input type="checkbox" data-task="${row.id}" aria-label="Terminer ${esc(row.name)}" ${row.done ? 'checked' : ''} ${canWrite('tasks') ? '' : 'disabled'}><div><b>${esc(row.name)}</b><span class="muted">${esc(row.project_id ? projectName(row.project_id) : clientName(row.client_id))} · ${displayDate(row.due)} · ${esc(memberName(row.assignee_id))}</span></div>${editButton('tasks', row)}</div>`).join('') : empty('Aucune tâche pour le moment.');
}
function tasks() { return heading('Tâches', 'Chaque prochaine étape, au bon endroit.', canWrite('tasks') ? button('+ Nouvelle tâche','edit','tasks','','accent') : '') + tools(['À faire','Terminées']) + panel('À suivre', taskList(filtered('tasks'))); }
function docs() {
  return heading('Devis & factures', 'Documents commerciaux et suivi des statuts.', button('+ Nouveau document','edit','docs','','accent')) + tools(['Devis','Facture','Avoir','Bon de livraison']) + panel('Documents', table(['Référence', 'Client / prestation', 'Date', 'Total TTC', 'Statut', ''], filtered('docs').map(row => [
    `<b>${esc(row.ref)}</b><div class="muted">${esc(row.type)}</div>`, `${esc(clientName(row.client_id))}<div class="muted">${esc(row.item)}</div>`, displayDate(row.date), money(total(row)), pill(row.status), button('Ouvrir','document','docs',row.id,'secondary small')
  ]))) + '<p class="note">Les documents imprimés sont des documents de travail. Faites valider les mentions de votre entreprise et le modèle de facturation avant émission. Les acomptes calculés ne constituent pas un historique de règlements.</p>';
}
function expenses() {
  return heading('Finance', 'Dépenses réelles et marges prévisionnelles.', button('+ Nouvelle dépense','edit','expenses','','accent')) + tools() + panel('Dépenses', table(['Libellé', 'Fournisseur', 'Projet', 'Date', 'Montant TTC', ''], filtered('expenses').map(row => [esc(row.name), esc(find('suppliers',row.supplier_id)?.name || '—'), esc(projectName(row.project_id)), displayDate(row.date), money(row.amount), editButton('expenses',row)]))) + '<div class="section-gap"></div>' + panel('Marges prévisionnelles', table(['Projet', 'Budget HT', 'Coûts estimés HT', 'Marge estimée HT'], state.data.projects.map(row => [esc(row.name), money(row.budget), money(row.cost), money(Number(row.budget)-Number(row.cost))])));
}
function team() {
  return heading('Équipe', 'Votre répertoire de collaborateurs.', canWrite('team') ? button('+ Collaborateur','edit','team','','accent') : '') + tools() + panel('Collaborateurs', table(['Nom', 'Fonction', 'Email', 'Heures prévues / semaine', ''], filtered('team').map(row => [esc(row.name),esc(row.job),esc(row.email),esc(row.hours),editButton('team',row)]))) + '<p class="note">Ce répertoire sert à attribuer les projets et les tâches. Ajouter un collaborateur ici ne crée pas de compte de connexion.</p>';
}
function suppliers() {
  return heading('Fournisseurs', 'Votre réseau de production.', button('+ Fournisseur','edit','suppliers','','accent')) + tools(['Actif','À qualifier']) + panel('Partenaires', table(['Entreprise', 'Activité', 'Contact', 'État', ''], filtered('suppliers').map(row => [esc(row.name),esc(row.sector),`${esc(row.contact)}<div class="muted">${esc(row.email)}<br>${esc(row.phone)}</div>`,pill(row.status),editButton('suppliers',row)])));
}
function files() {
  return heading('Fichiers', 'Documents privés du studio, liés à vos projets.', button('+ Ajouter un fichier','upload','','','accent')) + tools() + panel('Bibliothèque', table(['Nom', 'Projet', 'Format', 'Taille', ''], filtered('files').map(row => [esc(row.name),esc(projectName(row.project_id)),esc(row.mime),`${Math.ceil(row.size/1024)} Ko`,button('Télécharger','download','files',row.id,'secondary small')]))) + '<p class="note">PDF, JPG, PNG, WebP et TXT · 2 Mo maximum par fichier · accès réservé à l’équipe autorisée.</p>';
}
const views = { dashboard, clients, projects, tasks, docs, expenses, team, suppliers, files };
function render() {
  if (!state.user) return;
  const nav = permittedNavigation();
  if (!nav.some(([key]) => key === state.page)) state.page = 'dashboard';
  const title = nav.find(([key]) => key === state.page)[1];
  $('#app').innerHTML = `<div class="shell"><aside id="sidebar" class="sidebar ${state.mobile ? 'open' : ''}" aria-label="Navigation du studio"><div class="brandmark"><a href="/"><img src="assets/feedback-white.svg" alt="FEEDBACK Branding Studio" width="190" height="58"></a></div><div class="sublogo">Studio Manager</div><div class="navlabel">Espace de travail</div><nav class="nav">${nav.map(([key,label,icon]) => `<button type="button" class="${state.page===key?'active':''}" data-action="navigate" data-page="${key}" ${state.page===key?'aria-current="page"':''}><span aria-hidden="true" class="nav-symbol">${icon}</span>${label}</button>`).join('')}</nav><div class="sidebar-bottom"><div class="profile"><div class="avatar">${esc(state.user.name.slice(0,2).toUpperCase())}</div><div><b>${esc(state.user.name)}</b><br><small>${roleLabels[state.user.role]}</small></div></div><button type="button" class="logout-button" data-action="logout">Se déconnecter</button></div></aside><button type="button" class="mobile-overlay ${state.mobile?'open':''}" data-action="close-menu" aria-label="Fermer le menu"></button><main class="main"><header class="top"><div class="top-left"><button type="button" class="iconbtn mobile" data-action="open-menu" aria-label="Ouvrir le menu" aria-controls="sidebar" aria-expanded="${state.mobile}">☰</button><div class="crumb">Studio / <b>${title}</b></div></div><div class="topright"><span class="sync-status" id="sync-status">${state.refreshing ? 'Actualisation…' : 'Données du studio'}</span>${button('Actualiser','refresh','','','secondary small')}${state.user.role==='owner'?button('Exporter','export','','','secondary small'):''}</div></header><div class="content">${views[state.page]()}</div></main></div>`;
  document.title = `${title} — FEEDBACK Studio Manager`;
}
async function refresh({ silent = false } = {}) {
  if (refreshPromise) return refreshPromise;
  state.refreshing = true;
  if ($('#sync-status')) $('#sync-status').textContent = 'Actualisation…';
  refreshPromise = (async () => {
    try {
      const response = await api('data');
      state.user = response.user; state.data = response.data;
      render();
      if (!silent) toast('Données actualisées.');
    } catch (error) {
      if (state.user) {
        if ($('#sync-status')) $('#sync-status').textContent = 'Actualisation impossible';
        toast(error.message);
      }
      throw error;
    } finally { state.refreshing = false; refreshPromise = null; if ($('#sync-status')?.textContent === 'Actualisation…') $('#sync-status').textContent = 'Données du studio'; }
  })();
  return refreshPromise;
}

// All editable values go through escaped fields; no inline event handlers.
function field(label, name, value = '', { type = 'text', required = false, max, full = false } = {}) {
  return `<label class="${full?'full':''}" for="field-${name}">${label}<input id="field-${name}" name="${name}" type="${type}" value="${esc(value)}" ${required?'required':''} ${type==='number'?`min="0" step="${name==='valid'?'1':'0.01'}" ${max!==undefined?`max="${max}"`:''}`:'maxlength="250"'} ${name==='ice'?'pattern="[0-9]{15}" inputmode="numeric" title="15 chiffres"':''}></label>`;
}
function select(label,name,options,value='',required=false) {
  return `<label for="field-${name}">${label}<select id="field-${name}" name="${name}" ${required?'required':''}>${options.map(option => { const [id,text] = Array.isArray(option)?option:[option,option]; return `<option value="${esc(id)}" ${String(id)===String(value??'')?'selected':''}>${esc(text)}</option>`; }).join('')}</select></label>`;
}
const relation = (label,name,tableName,value,required=false) => select(label,name,[['',required?'Choisir…':'Aucun'],...state.data[tableName].map(row=>[row.id,row.name])],value,required);
const notes = (label,name,value='') => `<label class="full" for="field-${name}">${label}<textarea id="field-${name}" name="${name}" maxlength="10000" rows="4">${esc(value)}</textarea></label>`;
const amount = (label,name,value=0,max=1e10) => field(label,name,value,{type:'number',required:true,max});
const dateField = (label,name,value='',required=false) => field(label,name,value,{type:'date',required});
function editorFields(tableName,row) {
  const requiredName = field(tableName==='clients'?'Entreprise / nom':'Nom','name',row.name,{required:true,full:true});
  switch(tableName) {
    case 'clients': return requiredName + field('Contact','contact',row.contact) + field('Email','email',row.email,{type:'email'}) + field('Téléphone','phone',row.phone,{type:'tel'}) + field('N° ICE (15 chiffres)','ice',row.ice) + field('Secteur','sector',row.sector) + select('Statut','type',['Prospect','Client'],row.type||'Prospect') + select('Étape commerciale','stage',stages,row.stage||'Nouveau') + amount('Potentiel HT (DH)','value',row.value||0) + dateField('Prochaine relance','next_follow_up',row.next_follow_up) + notes('Notes & historique des échanges','notes',row.notes);
    case 'projects': return requiredName + relation('Client','client_id','clients',row.client_id,true) + relation('Responsable','owner_id','team',row.owner_id) + select('État','status',['À lancer','En cours','En validation','Terminé'],row.status||'À lancer') + amount('Progression (%)','progress',row.progress||0,100) + dateField('Échéance','due',row.due) + amount('Budget HT (DH)','budget',row.budget||0) + amount('Coûts estimés HT (DH)','cost',row.cost||0) + notes('Notes du projet','notes',row.notes);
    case 'tasks': return requiredName + relation('Client','client_id','clients',row.client_id) + relation('Projet','project_id','projects',row.project_id) + relation('Responsable','assignee_id','team',row.assignee_id) + dateField('Échéance','due',row.due) + select('État','done',[['false','À faire'],['true','Terminée']],String(row.done||false));
    case 'docs': return (row.id?`<p class="note full">${esc(row.ref)} · ${esc(row.type)}</p>`:select('Type','type',['Devis','Facture','Avoir','Bon de livraison'],row.type||'Devis')) + relation('Client','client_id','clients',row.client_id,true) + relation('Projet','project_id','projects',row.project_id) + field('Prestation','item',row.item,{required:true,full:true}) + amount('Montant HT (DH)','amount',row.amount||0) + amount('TVA (%)','tax',row.tax??20,100) + amount('Acompte prévu (%)','deposit',row.deposit??60,100) + amount('Validité (jours)','valid',row.valid??15,3650) + dateField('Date','date',row.date||today(),true) + dateField('Échéance de paiement','due',row.due) + select('Statut','status',['Brouillon','En attente','Accepté','Refusé','À encaisser','Payé','Livré'],row.status||'Brouillon') + notes('Conditions commerciales','terms',row.terms) + '<div class="totals full" id="document-totals" aria-live="polite"></div>';
    case 'expenses': return requiredName + relation('Fournisseur','supplier_id','suppliers',row.supplier_id) + relation('Projet','project_id','projects',row.project_id) + amount('Montant TTC (DH)','amount',row.amount||0) + dateField('Date','date',row.date||today(),true);
    case 'team': return requiredName + field('Fonction','job',row.job) + field('Email','email',row.email,{type:'email'}) + amount('Heures prévues / semaine','hours',row.hours||0,168);
    case 'suppliers': return requiredName + field('Activité','sector',row.sector) + field('Contact','contact',row.contact) + field('Email','email',row.email,{type:'email'}) + field('Téléphone','phone',row.phone,{type:'tel'}) + select('État','status',['Actif','À qualifier'],row.status||'À qualifier') + notes('Notes','notes',row.notes);
    default: return '';
  }
}
let submitDialog;
function dialog(title,body,onSubmit,extra='') {
  submitDialog = onSubmit;
  $('#dialog').innerHTML = `<div class="dialoghead"><h2 id="dialog-title">${esc(title)}</h2><button type="button" class="iconbtn" data-action="close-dialog" aria-label="Fermer">×</button></div><form id="dialog-form">${body}<p class="form-error" id="dialog-error" role="alert"></p><div class="dialogactions">${extra}<button type="button" class="btn secondary" data-action="close-dialog">${onSubmit?'Annuler':'Fermer'}</button>${onSubmit?'<button class="btn accent" type="submit">Enregistrer</button>':''}</div></form>`;
  if (!$('#dialog').open) $('#dialog').showModal();
}
function edit(tableName,id) {
  if (!canWrite(tableName)) return;
  if (['projects','docs'].includes(tableName) && !state.data.clients.length) return toast('Ajoutez d’abord un client dans Clients & prospects.');
  const row = id ? find(tableName,id) : {};
  if (!row) return toast('Enregistrement introuvable. Actualisez la page.');
  dialog(id?'Modifier l’enregistrement':'Nouvel enregistrement',`<div class="formgrid">${editorFields(tableName,row)}</div>`,async form => {
    const values = Object.fromEntries(new FormData(form));
    for (const key of ['amount','value','tax','deposit','valid','progress','budget','cost','hours']) if (key in values) values[key] = Number(values[key]);
    if ('done' in values) values.done = values.done==='true';
    const response = await api('save',{table:tableName,id:row.id,version:row.updated_at,values});
    store(tableName,response.record);
  });
  updateDocumentTotals();
}
function store(tableName,row) {
  const index = state.data[tableName].findIndex(item=>item.id===row.id);
  if (index<0) state.data[tableName].unshift(row); else state.data[tableName][index]=row;
}
function updateDocumentTotals() {
  const output = $('#document-totals');
  if (!output) return;
  const data = Object.fromEntries(new FormData($('#dialog-form')));
  const value = total(data), deposit = value*Number(data.deposit||0)/100;
  output.innerHTML = `<div>Total TTC<b>${money(value)}</b></div><div>Acompte prévu<b>${money(deposit)}</b></div><div>Solde prévu<b>${money(value-deposit)}</b></div>`;
}
function documentView(id) {
  const row=find('docs',id); if(!row) return;
  const client=find('clients',row.client_id);
  const details = [['Client',client?.name],['Contact',client?.contact],['ICE client',client?.ice||'Non renseigné'],['Prestation',row.item],['Date',displayDate(row.date)],['Échéance',displayDate(row.due)],['Montant HT',money(row.amount)],['TVA',money(total(row)-Number(row.amount))],['Total TTC',money(total(row))],['Acompte prévu',money(total(row)*Number(row.deposit)/100)],['Statut',row.status]];
  dialog(`${row.ref} · ${row.type}`,`<div class="document-brand"><img src="assets/feedback-black.svg" width="190" height="58" alt="FEEDBACK Branding Studio"></div><div class="detail">${details.map(([label,value])=>`<div class="detailrow"><span>${label}</span><b>${esc(value)}</b></div>`).join('')}</div><p class="document-terms">${esc(row.terms)}</p><p class="note">Document de travail — mentions de l’entreprise et modèle de facturation à valider avant émission.</p>`,null,button('Imprimer / PDF','print','','','secondary')+editButton('docs',row)+(row.type==='Devis'&&row.status==='Accepté'?button('Créer la facture','convert','docs',id,'accent'):''));
}
function uploadDialog() {
  dialog('Ajouter un fichier',`<div class="formgrid"><label class="full" for="upload-file">Document (2 Mo maximum)<input id="upload-file" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp,text/plain" required></label>${relation('Projet','project_id','projects','')}</div><p class="note">Fichier privé, accessible uniquement à votre équipe autorisée.</p>`,async form=>{
    const file=form.elements.file.files[0];
    if(!file || !file.size || file.size>2097152) throw new Error('Sélectionnez un fichier de 2 Mo maximum.');
    const content=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(new Error('Impossible de lire ce fichier.'));reader.readAsDataURL(file);});
    const response=await api('upload',{name:file.name,mime:file.type,project_id:form.elements.project_id.value||null,content});
    store('files',response.record);
  });
}
function exportData() {
  const blob=new Blob([JSON.stringify({exported_at:new Date().toISOString(),data:state.data},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=`feedback-studio-${today()}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast('Export téléchargé. Les fichiers restent dans la bibliothèque privée.');
}

document.addEventListener('submit',async event=>{
  if(event.target.id==='login-form') {
    event.preventDefault(); if(authBusy) return; authBusy=true;
    const form=event.target,button=form.querySelector('[type=submit]');button.disabled=true;button.textContent='Connexion…';$('#login-error').textContent='';
    try { await api('login',Object.fromEntries(new FormData(form))); await refresh({silent:true}); }
    catch(error) { if($('#login-error')) $('#login-error').textContent=error.message; }
    finally { authBusy=false;button.disabled=false;button.textContent='Se connecter'; }
  }
  if(event.target.id==='dialog-form') {
    event.preventDefault(); if(!submitDialog || event.target.dataset.busy) return;
    const form=event.target;form.dataset.busy='true';const controls=[...form.querySelectorAll('button')];controls.forEach(button=>button.disabled=true);$('#dialog-error').textContent='';
    $('#dialog').setAttribute('aria-busy','true');
    try { await submitDialog(form);$('#dialog').close();render();toast('Enregistré dans la base du studio.'); }
    catch(error) { if($('#dialog-error')) $('#dialog-error').textContent=error.message; }
    finally { delete form.dataset.busy;controls.forEach(button=>button.disabled=false);$('#dialog').removeAttribute('aria-busy'); }
  }
});
$('#dialog').addEventListener('cancel',event=>{if($('#dialog-form')?.dataset.busy) event.preventDefault();});
document.addEventListener('input',event=>{
  if(event.target.id==='search') {
    const position=event.target.selectionStart;
    state.query=event.target.value;render();$('#search').focus();if(position!==null) $('#search').setSelectionRange(position,position);
  }
  if(event.target.closest('#dialog-form')) updateDocumentTotals();
});
document.addEventListener('change',async event=>{
  const id=event.target.dataset.task;
  if(!id) return;
  const row=find('tasks',id),checkbox=event.target;checkbox.disabled=true;
  try { const response=await api('save',{table:'tasks',id,version:row.updated_at,values:{done:checkbox.checked}});store('tasks',response.record);render();toast('Tâche mise à jour.'); }
  catch(error) { checkbox.checked=row.done;checkbox.disabled=false;toast(error.message); }
});
document.addEventListener('click',async event=>{
  const target=event.target.closest('[data-action]');if(!target || target.disabled) return;
  const {action,table:tableName,id}=target.dataset;
  try {
    if(action==='navigate') {state.page=target.dataset.page;state.query='';state.filter='Tous';state.mobile=false;location.hash=state.page;render();$('#page-title')?.focus();window.scrollTo(0,0);}
    if(action==='filter') {state.filter=state.filter===target.dataset.value?'Tous':target.dataset.value;render();}
    if(action==='open-menu'||action==='close-menu') {state.mobile=action==='open-menu';render();if(state.mobile) $('#sidebar .nav button')?.focus();}
    if(action==='close-dialog') {if(!$('#dialog-form')?.dataset.busy) $('#dialog').close();}
    if(action==='edit') edit(tableName,id);
    if(action==='document') documentView(id);
    if(action==='print') window.print();
    if(action==='refresh') await refresh();
    if(action==='logout') {target.disabled=true;await api('logout',{});state.user=null;state.data={};renderLogin();}
    if(action==='export') exportData();
    if(action==='upload') uploadDialog();
    if(action==='convert') {target.disabled=true;const response=await api('convert',{id});store('docs',response.record);documentView(response.record.id);render();toast('Facture brouillon enregistrée.');}
    if(action==='download') {
      target.disabled=true;
      const response=await api('download',{id});
      const link=document.createElement('a');link.href=response.url;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Ouvrir le fichier privé';
      dialog('Télécharger le fichier','<p>Ce lien privé est valable pendant une minute.</p><div id="download-link"></div>',null);
      $('#download-link').append(link);link.focus();
    }
  } catch(error) {toast(error.message);target.disabled=false;}
});
window.addEventListener('hashchange',()=>{if(state.user&&views[location.hash.slice(1)]) {state.page=location.hash.slice(1);state.query='';state.filter='Tous';render();}});
window.addEventListener('keydown',event=>{if(event.key==='Escape'&&state.mobile) {state.mobile=false;render();}});
setInterval(()=>{
  if(state.user && !document.hidden && !$('#dialog').open && !document.activeElement?.matches('input,select,textarea')) refresh({silent:true}).catch(()=>{});
},60000);
(async()=>{
  state.page=views[location.hash.slice(1)]?location.hash.slice(1):'dashboard';
  try {await refresh({silent:true});}
  catch(error) {renderLogin(error.status===401?'':error.message);}
})();
