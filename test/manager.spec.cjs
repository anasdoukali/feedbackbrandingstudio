const { test, expect } = require('@playwright/test');
const id='10000000-0000-4000-8000-000000000001';
function fixture(role='owner') {
  return {user:{id,name:'Test Owner',email:'owner@example.com',role},data:{
    clients:[{id,name:'Test Client',contact:'Contact',email:'client@example.com',type:'Client',stage:'Gagné',value:1000,source:'Studio',notes:'',updated_at:'2026-12-24T10:00:00.123456+00:00'}],
    projects:[{id,name:'Test Project',client_id:id,status:'En cours',progress:40,budget:1000,cost:300,updated_at:'2026-12-24T10:00:00Z'}],
    tasks:[{id,name:'Review identity',project_id:id,client_id:id,done:false,updated_at:'2026-12-24T10:00:00Z'}],
    docs:[{id,ref:'DEV-2026-000001',type:'Devis',client_id:id,item:'Identity',amount:1000,tax:20,deposit:60,valid:15,date:'2026-12-24',status:'Accepté',updated_at:'2026-12-24T10:00:00Z'}],
    team:[],expenses:[],suppliers:[],files:[]
  }};
}
async function mock(page,{role='owner',loggedIn=true,save}={}) {
  let authenticated=loggedIn;
  const response=fixture(role),requests=[];
  await page.route('**/api/crm?*',async route=>{
    const action=new URL(route.request().url()).searchParams.get('action');
    if(action==='login') {authenticated=true;return route.fulfill({json:{ok:true}});}
    if(action==='logout') {authenticated=false;return route.fulfill({json:{ok:true}});}
    if(!authenticated) return route.fulfill({status:401,json:{error:'Connectez-vous.'}});
    if(action==='data') return route.fulfill({json:response});
    const body=route.request().postDataJSON();requests.push({action,body});
    if(action==='save') {
      if(save) return save(route,body);
      const record={id:body.id||'20000000-0000-4000-8000-000000000002',...body.values,updated_at:'2026-12-24T11:00:00Z'};
      return route.fulfill({status:body.id?200:201,json:{record}});
    }
    if(action==='convert') return route.fulfill({json:{record:{...response.data.docs[0],id:'20000000-0000-4000-8000-000000000002',type:'Facture',ref:'FAC-2026-000002',status:'Brouillon'}}});
    return route.fulfill({status:400,json:{error:'Unsupported test action'}});
  });
  return {requests,response};
}
test('login reaches the authenticated dashboard without exposing a role switcher',async({page})=>{
  await mock(page,{loggedIn:false});await page.goto('/manager/');
  await expect(page.getByRole('heading',{name:'Bienvenue au studio.'})).toBeVisible();
  await page.getByLabel('Email professionnel').fill('owner@example.com');await page.getByLabel('Mot de passe').fill('test-password');await page.getByRole('button',{name:'Se connecter',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Bonjour, Test.'})).toBeVisible();
  await expect(page.getByRole('combobox')).toHaveCount(0);
});
test('creating a contact saves typed values and renders HTML-like names as text',async({page})=>{
  const {requests}=await mock(page);await page.goto('/manager/#clients');
  await page.getByRole('button',{name:'+ Nouveau contact',exact:true}).click();
  await page.getByLabel('Entreprise / nom', {exact:true}).fill('<img src=x onerror=alert(1)>');
  await page.getByLabel('Email',{exact:true}).fill('new@example.com');
  await page.getByRole('button',{name:'Enregistrer',exact:true}).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByText('<img src=x onerror=alert(1)>',{exact:true})).toBeVisible();
  expect(requests[0].body.values.type).toBe('Prospect');expect(requests[0].body.values.value).toBe(0);
  await expect(page.locator('.content img')).toHaveCount(0);
});
test('a conflicting save keeps the form open and preserves the user’s changes',async({page})=>{
  await mock(page,{save:route=>route.fulfill({status:409,json:{error:'Cet enregistrement a changé. Actualisez avant de recommencer.'}})});
  await page.goto('/manager/#clients');await page.getByRole('button',{name:'Modifier',exact:true}).click();
  await page.getByLabel('Entreprise / nom',{exact:true}).fill('Unsaved change');await page.getByRole('button',{name:'Enregistrer',exact:true}).click();
  await expect(page.getByRole('dialog')).toBeVisible();await expect(page.getByLabel('Entreprise / nom',{exact:true})).toHaveValue('Unsaved change');await expect(page.locator('#dialog-error')).toContainText('a changé');
});
test('tasks submit a versioned partial update',async({page})=>{
  const {requests}=await mock(page);await page.goto('/manager/#tasks');
  await page.getByRole('checkbox',{name:'Terminer Review identity'}).check();
  await expect(page.locator('#toast')).toContainText('Tâche mise à jour');expect(requests[0]).toEqual({action:'save',body:{table:'tasks',id,version:'2026-12-24T10:00:00Z',values:{done:true}}});
});
test('an accepted quote converts into a stored invoice draft',async({page})=>{
  await mock(page);await page.goto('/manager/#docs');await page.getByRole('button',{name:'Ouvrir',exact:true}).click();
  await page.getByRole('button',{name:'Créer la facture',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('FAC-2026-000002');await expect(page.getByRole('dialog')).toContainText('Brouillon');
});
test('staff navigation hides finance and team management controls',async({page})=>{
  await mock(page,{role:'staff'});await page.goto('/manager/');
  await expect(page.getByRole('button',{name:'Devis & factures',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Finance',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Équipe',exact:true}).click();await expect(page.getByRole('button',{name:'+ Collaborateur',exact:true})).toHaveCount(0);
});
test('mobile navigation and content fit a narrow viewport',async({page})=>{
  await page.setViewportSize({width:390,height:844});await mock(page);await page.goto('/manager/');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Ouvrir le menu',exact:true}).click();await page.getByRole('button',{name:'Clients & prospects',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Clients & prospects',exact:true})).toBeVisible();await expect(page.locator('#sidebar')).not.toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});
test('website contact submissions show confirmed success and keep failed messages',async({page})=>{
  let fail=true;
  await page.route('**/api/leads',route=>route.fulfill({status:fail?503:201,json:fail?{error:'Réessayez plus tard.'}:{ok:true}}));
  await page.goto('/contact.html');
  // The retained site's opening animation can cover controls for several seconds.
  await page.locator('.mxd-loader').evaluateAll(nodes=>nodes.forEach(node=>node.style.display='none'));
  await page.locator('#contact-name').fill('Website Lead');await page.locator('#contact-email').fill('lead@example.com');await page.locator('#contact-message').fill('A branding project');
  await page.locator('.feedback-contact-form [type=submit]').click();await expect(page.locator('#contact-status')).toContainText('Réessayez');await expect(page.locator('#contact-message')).toHaveValue('A branding project');
  fail=false;await page.locator('.feedback-contact-form [type=submit]').click();await expect(page.locator('#contact-status')).toContainText('Votre demande a été reçue');await expect(page.locator('#contact-message')).toHaveValue('');
});
