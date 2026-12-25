# Feedback Studio Manager

The internal CRM lives at `/manager/` alongside the existing public website.
The original `../FEEDBACK_Studio_Manager/` prototype is preserved. The new manager
does not load its demo records or use browser localStorage for business data.

## Connection status

The application and migration are implemented locally. They have **not** been
applied to a live Supabase project or deployed. The Supabase account connection,
target project selection, server environment variables and first authorized
login must be completed before real use. The public form requires this setup;
do not deploy its changes on their own.

## Connect the existing Supabase project

1. Connect Supabase to this conversation and identify the project to use. Inspect
   existing tables, storage policies and authentication settings before applying
   changes. The migration creates only `crm_*` tables, a `crm_private` schema,
   dedicated functions and one private `feedback-crm` bucket. If those names are
   already present, inspect them and adapt the migration rather than dropping
   anything. The migration is transactional and intended to run once.
2. Apply [database/001_crm.sql](database/001_crm.sql) through Supabase migrations or
   the project's SQL editor. No sample contacts or financial records are seeded.
3. Add the values described in [.env.example](.env.example) to `.env.local` for
   local development and to the intended Vercel environment. Obtain them from
   the selected Supabase project's dashboard. Never paste secrets into chat,
   commit them, or put them in the manager's JavaScript. `SUPABASE_SECRET_KEY`
   (or a legacy service-role key) is used only for the contact ingestion RPC.
   Signed-in CRM actions always use the person's access token and database RLS.
4. Select an existing Supabase Auth user for the owner, or create an email and
   password user in the Supabase dashboard. Do not send invitations unless
   requested. Create their CRM authorization profile using their confirmed Auth
   user ID:

   ```sql
   insert into public.crm_profiles (id, name, role)
   values ('REPLACE_WITH_AUTH_USER_UUID', 'REPLACE_WITH_NAME', 'owner');
   ```

   Other authorized staff use the same process with `staff` or `accountant`.
   Creating an Auth account alone grants no CRM access. A row in the team's
   directory does not create an Auth account. Deactivate access with:

   ```sql
   update public.crm_profiles set active = false
   where id = 'REPLACE_WITH_AUTH_USER_UUID';
   ```

5. Check existing `storage.objects` policies. Supabase policies are combined with
   OR: existing policies that allow every authenticated user to access every
   bucket must be narrowed so they do not accidentally include `feedback-crm`.
   Confirm that unrelated users cannot access the new bucket before deployment.
6. Run the checks below, verify a real login and contact submission against the
   selected project, and deploy to a Vercel preview before publishing changes.
   Ensure the Vercel connector can access the existing project; its local link
   names it `feedbackbrandingstudio`, but the current connector returned project
   not found when checking environment metadata.

## Local development and checks

```sh
npm install
npm run dev
# Website: http://127.0.0.1:3000
# Manager: http://127.0.0.1:3000/manager/

npm test
npm run test:database
npm run test:browser
```

The API and DOM tests cover login, role boundaries, saves, escaped contact names,
conflict preservation and contact-form success/failure behavior without a live
database or local server. The database tests use disposable PostgreSQL/WASM with stand-ins for Supabase's
Auth and Storage schemas. They test the actual migration, RLS policies, role
boundaries, references, version checks, quote conversion and lead rate limits.
They do not touch the live database or validate the managed Supabase services.
The browser suite uses mocked API responses and the installed Chrome browser;
it still requires an environment that permits a local HTTP server and browser
launch. The current sandbox prevented the browser suite from starting its server.

## Included workflows

- Client/prospect directory, sales stages, follow-up dates and editable notes.
- Projects, task completion, responsibilities, budgets and estimated costs.
- Quote/invoice drafts, calculated tax/deposits, printing and conversion of an
  accepted quote into one invoice draft. References are assigned in PostgreSQL.
- Expenses, suppliers and a collaborator directory.
- Private PDF, JPG, PNG, WebP and TXT uploads, up to 2 MiB per file. Downloads
  require login and a signed URL that expires after 60 seconds.
- Public contact submissions create new prospects with the `Site web` source.
  There is no email delivery or automatic notification. An inquiry never grants
  the sender access to the CRM.
- Owner JSON exports of the currently loaded business records; file contents and
  audit logs are not included. There is no import of the prototype's browser data.

## Permissions

| Area | Direction | Collaborator | Accountant |
|---|---|---|---|
| Clients and suppliers | Read/write | Read/write | Read/write |
| Projects and tasks | Read/write | Read/write | Read |
| Quotes, invoices and expenses | Read/write | No access | Read/write |
| Team directory | Read/write | Read | Read |
| Private files | Read/upload | Read/upload | Read/upload |
| JSON export and audit access | Yes | No export UI / no audit | No export UI / no audit |
| Authentication profiles | Supabase administrator only | No self-edit | No self-edit |

The export button is a convenience, not a separate data permission. Anyone who
can read a record can also copy or export that record outside the interface.
The application currently offers create and edit operations; no destructive
record deletion workflow is exposed. Authorized role checks are enforced on the
server and by PostgreSQL, rather than a simulated role selector.

## Operational limits

- This release is an internal CRM. A separately authorized client portal and an
  external AI assistant are not implemented. The prototype's simulated versions
  have not been published as live features.
- Financial figures track document statuses. There is no payment ledger, partial
  payment reconciliation, bank connection, invoice line items, or official tax
  document template. Printed records are marked as working documents. Validate
  company details and the invoice workflow before issuing customer invoices.
- The application loads tables in batches of 1,000, with an explicit 20,000-row
  per-table ceiling. It refuses an oversized view rather than silently truncating
  it. Background refresh runs every minute while the manager is idle; updates
  are not pushed through realtime subscriptions.
- Edits include the original `updated_at` value. Concurrent changes return a
  conflict and preserve the open form. New-record submissions are not an offline
  queue; if a network failure occurs after a commit, refresh before retrying to
  avoid creating a duplicate. Quote conversion is transactional and idempotent.
- Contact ingestion is limited to five submissions per hashed IP per hour and
  100 total per hour. It uses a persistent database limit, a honeypot and
  same-origin checks. It is not a CAPTCHA service.
- Business changes are recorded in `crm_audit_log`. No automatic backup schedule
  or retention policy is configured by this code. Configure and verify suitable
  Supabase database backups and a separate private-file backup for real use;
  test restoration rather than relying only on JSON downloads.

Reference documentation: [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys),
[row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security),
[private storage access](https://supabase.com/docs/guides/storage/security/access-control),
[Vercel Node functions](https://vercel.com/docs/functions/runtimes/node-js).
