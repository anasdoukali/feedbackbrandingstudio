'use strict';
// Functional form checks without sockets or a browser launch. Full layout/CSP
// checks remain in the Playwright suite and must be run before deployment.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root=path.resolve(__dirname,'..');
const id='10000000-0000-4000-8000-000000000001';
const source=readFileSync(path.join(root,'manager/app.js'),'utf8');
const html=readFileSync(path.join(root,'manager/index.html'),'utf8');
function data(role='owner') {
  return {user:{id,name:'Studio Owner',role,email:'owner@example.com'},data:{
    clients:[{id,name:'Client',contact:'Contact',email:'client@example.com',type:'Client',stage:'Gagné',value:1000,source:'Studio',updated_at:'2026-12-24T10:00:00.123456+00:00'}],
    projects:[],tasks:[],docs:[],expenses:[],team:[],suppliers:[],files:[]
  }};
}
async function settle() { await new Promise(resolve=>setTimeout(resolve,15)); }
async function workspace({role='owner',route,hash='clients'}={}) {
  const dom=new JSDOM(html,{url:`https://feedback.example/manager/#${hash}`,runScripts:'outside-only',pretendToBeVisual:true});
  const {window}=dom;
  window.scrollTo=()=>{};
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  const requests=[];
  window.fetch=async(url,options={})=>{
    const action=new URL(url,'https://feedback.example').searchParams.get('action');
    const body=options.body?JSON.parse(options.body):undefined;
    requests.push({action,body});
    let response=route?.(action,body);
    if(!response) response={status:200,body:action==='data'?data(role):{ok:true}};
    return {ok:response.status<400,status:response.status,json:async()=>response.body};
  };
  window.eval(source);await settle();
  return {dom,window,document:window.document,requests};
}
function click(document,selector) { const element=document.querySelector(selector);assert.ok(element,selector);element.click(); }
function submit(window,form) {form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));}
test('manager renders database contacts without a demo role selector',async()=>{
  const context=await workspace();
  try {assert.equal(context.document.querySelector('h1').textContent,'Clients & prospects');assert.match(context.document.querySelector('tbody').textContent,/Client/);assert.equal(context.document.querySelector('.selectrole'),null);}
  finally {context.dom.window.close();}
});
test('new contact fields submit normalized values and escape HTML-like names',async()=>{
  const name='<img src=x onerror=alert(1)>';
  const context=await workspace({route:(action,body)=>action==='save'?{status:201,body:{record:{id:'20000000-0000-4000-8000-000000000002',...body.values,source:'Studio',updated_at:'2026-12-24T11:00:00Z'}}}:undefined});
  try {
    const {document,window}=context;click(document,'[data-action=edit][data-table=clients]');
    document.querySelector('#field-name').value=name;document.querySelector('#field-email').value='new@example.com';
    submit(window,document.querySelector('#dialog-form'));await settle();
    const saved=context.requests.find(request=>request.action==='save');
    assert.equal(saved.body.values.name,name);assert.equal(saved.body.values.value,0);assert.equal(saved.body.values.type,'Prospect');
    assert.equal(document.querySelector('#dialog').open,false);assert.match(document.querySelector('tbody').textContent,/<img src=x/);assert.equal(document.querySelector('.content img'),null);
  } finally {context.dom.window.close();}
});
test('save conflicts preserve the form and do not show success',async()=>{
  const context=await workspace({route:action=>action==='save'?{status:409,body:{error:'Version modifiée. Actualisez.'}}:undefined});
  try {
    const {document,window}=context;click(document,'tbody [data-action=edit]');document.querySelector('#field-name').value='Unsaved change';submit(window,document.querySelector('#dialog-form'));await settle();
    assert.equal(document.querySelector('#dialog').open,true);assert.equal(document.querySelector('#field-name').value,'Unsaved change');assert.match(document.querySelector('#dialog-error').textContent,/Version modifiée/);assert.equal(document.querySelector('#toast').textContent,'');
  } finally {context.dom.window.close();}
});
test('staff cannot see finance or change team accounts through a role selector',async()=>{
  const context=await workspace({role:'staff',hash:'team'});
  try {assert.equal(context.document.querySelector('[data-page=docs]'),null);assert.equal(context.document.querySelector('[data-page=expenses]'),null);assert.equal(context.document.querySelector('[data-action=edit][data-table=team]'),null);}
  finally {context.dom.window.close();}
});
test('login flow loads the authenticated data only after a successful sign-in',async()=>{
  let authenticated=false;
  const context=await workspace({hash:'dashboard',route:action=>{
    if(action==='login'){authenticated=true;return {status:200,body:{ok:true}};}
    if(action==='data'&&!authenticated) return {status:401,body:{error:'Connectez-vous.'}};
  }});
  try {
    const {document,window}=context;assert.ok(document.querySelector('#login-form'));document.querySelector('#login-email').value='owner@example.com';document.querySelector('#login-password').value='test-password';submit(window,document.querySelector('#login-form'));await settle();
    assert.equal(document.querySelector('h1').textContent,'Bonjour, Studio.');assert.equal(document.querySelector('#login-form'),null);
  } finally {context.dom.window.close();}
});
test('contact form retains a failed message and resets only after database confirmation',async()=>{
  const dom=new JSDOM('<form class="feedback-contact-form"><input name="name" value="Lead"><input name="email" value="lead@example.com"><textarea name="message">Project inquiry</textarea><p id="contact-status"></p><button type="submit">Send</button></form>',{url:'https://feedback.example/contact.html',runScripts:'outside-only'});
  try {
    const {window}=dom;window.matchMedia=()=>({matches:true});let fail=true;
    window.fetch=async()=>({ok:!fail,json:async()=>fail?{error:'Please retry'}:{ok:true}});
    window.eval(readFileSync(path.join(root,'js/contact.js'),'utf8'));
    const form=window.document.querySelector('form');form.elements.message.value='Changed inquiry';submit(window,form);await settle();
    assert.equal(form.elements.message.value,'Changed inquiry');assert.equal(window.document.querySelector('#contact-status').textContent,'Please retry');
    fail=false;submit(window,form);await settle();assert.equal(form.elements.message.value,'Project inquiry');assert.match(window.document.querySelector('#contact-status').textContent,/demande a été reçue/);
  } finally {dom.window.close();}
});
