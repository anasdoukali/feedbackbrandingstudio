// Run the migration and RLS checks in disposable PostgreSQL/WASM, with a small
// stand-in for Supabase's auth and storage schemas. No live database is touched.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const db=new PGlite();
try {
  const bootstrap=await readFile(path.join(root,'test/database-bootstrap.sql'),'utf8');
  const migration=await readFile(path.join(root,'database/001_crm.sql'),'utf8');
  const tests=(await readFile(path.join(root,'test/database.sql'),'utf8')).replace(/^\\.*$/gm,'');
  await db.exec(bootstrap);
  await db.exec(migration);
  const result=await db.exec(tests);
  for(const statement of result) for(const row of statement.rows||[]) for(const value of Object.values(row)) if(typeof value==='string'&&value.startsWith('PASS:')) console.log(value);
  console.log('Database migration, row-level policies and constraints passed.');
} finally {
  await db.close();
}
