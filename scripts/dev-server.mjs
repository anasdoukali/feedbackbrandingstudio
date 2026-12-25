import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadEnvFile } from 'node:process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try { loadEnvFile(path.join(root, '.env.local')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const require = createRequire(import.meta.url);
const crm = require('../api/crm.js'), leads = require('../api/leads.js');
const configuration = JSON.parse(await readFile(path.join(root, 'vercel.json'), 'utf8'));
const contentTypes = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.woff':'font/woff', '.woff2':'font/woff2', '.mp4':'video/mp4' };
const port = Number(process.env.PORT || 3000);
const server = http.createServer(async (req,res)=>{
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname==='/api/crm') return await crm(req,res);
    if (url.pathname==='/api/leads') return await leads(req,res);
    if (!['GET','HEAD'].includes(req.method)) {res.writeHead(405);return res.end('Method not allowed');}
    const pathname = decodeURIComponent(url.pathname);
    if (pathname.split('/').some(part=>part.startsWith('.')) || /^\/(server|database|scripts|test|api)(\/|$)/.test(pathname) || /\.(cjs|mjs|sql)$/.test(pathname)) {res.writeHead(404);return res.end('Not found');}
    let file = path.resolve(root, '.' + pathname);
    if (!file.startsWith(root + path.sep) && file!==root) {res.writeHead(404);return res.end('Not found');}
    if ((await stat(file)).isDirectory()) {
      if (!url.pathname.endsWith('/')) {res.writeHead(308,{Location:`${url.pathname}/${url.search}`});return res.end();}
      file=path.join(file,'index.html');
    }
    const body = await readFile(file);
    if (pathname.startsWith('/manager/')) for (const header of configuration.headers[0].headers) res.setHeader(header.key,header.value);
    res.setHeader('Content-Type',contentTypes[path.extname(file)]||'application/octet-stream');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.writeHead(200);res.end(req.method==='HEAD'?undefined:body);
  } catch(error) {res.writeHead(error.code==='ENOENT'?404:500);res.end(error.code==='ENOENT'?'Not found':'Server error');}
});
server.listen(port,'127.0.0.1',()=>console.log(`Feedback: http://127.0.0.1:${port}\nManager: http://127.0.0.1:${port}/manager/`));
