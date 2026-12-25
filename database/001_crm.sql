-- FEEDBACK internal CRM. Apply once to the selected Supabase project.
-- Existing website data is untouched; all new names use the crm_ prefix.
begin;
create schema if not exists crm_private;
revoke all on schema crm_private from public;
grant usage on schema crm_private to authenticated;

create table public.crm_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 250),
  role text not null check (role in ('owner', 'staff', 'accountant')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create function crm_private.role() returns text language sql stable security definer
set search_path = '' as $$
  select role from public.crm_profiles where id = (select auth.uid()) and active;
$$;
revoke all on function crm_private.role() from public;
grant execute on function crm_private.role() to authenticated;
alter table public.crm_profiles enable row level security;
create policy crm_profile_read on public.crm_profiles for select to authenticated
  using (id = (select auth.uid()) or (select crm_private.role()) = 'owner');
revoke all on public.crm_profiles from anon, authenticated;
grant select on public.crm_profiles to authenticated;

create table public.crm_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 250),
  contact text not null default '' check (length(contact) <= 250),
  email text not null default '' check (length(email) <= 250),
  phone text not null default '' check (length(phone) <= 250),
  ice text not null default '' check (ice = '' or ice ~ '^[0-9]{15}$'),
  sector text not null default '' check (length(sector) <= 250),
  type text not null default 'Prospect' check (type in ('Prospect', 'Client')),
  stage text not null default 'Nouveau' check (stage in ('Nouveau', 'Contacté', 'Proposition', 'Gagné', 'Perdu')),
  value numeric(14,2) not null default 0 check (value between 0 and 10000000000),
  notes text not null default '' check (length(notes) <= 10000),
  source text not null default 'Studio' check (source in ('Studio', 'Site web')),
  next_follow_up date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp()
);
create table public.crm_team (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 250),
  email text not null default '' check (length(email) <= 250),
  job text not null default '' check (length(job) <= 250),
  hours numeric(5,2) not null default 0 check (hours between 0 and 168),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp()
);
create table public.crm_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 250),
  client_id uuid not null references public.crm_clients(id),
  owner_id uuid references public.crm_team(id),
  status text not null default 'À lancer' check (status in ('À lancer', 'En cours', 'En validation', 'Terminé')),
  progress numeric(5,2) not null default 0 check (progress between 0 and 100),
  due date,
  budget numeric(14,2) not null default 0 check (budget between 0 and 10000000000),
  cost numeric(14,2) not null default 0 check (cost between 0 and 10000000000),
  notes text not null default '' check (length(notes) <= 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp()
);
create table public.crm_tasks (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 250),
  client_id uuid references public.crm_clients(id),
  project_id uuid references public.crm_projects(id),
  assignee_id uuid references public.crm_team(id),
  due date,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp()
);
create sequence public.crm_document_number;
create table public.crm_docs (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  type text not null check (type in ('Devis', 'Facture', 'Avoir', 'Bon de livraison')),
  client_id uuid not null references public.crm_clients(id),
  project_id uuid references public.crm_projects(id),
  source_quote_id uuid unique references public.crm_docs(id),
  item text not null check (length(trim(item)) between 1 and 250),
  amount numeric(14,2) not null default 0 check (amount between 0 and 10000000000),
  tax numeric(5,2) not null default 20 check (tax between 0 and 100),
  deposit numeric(5,2) not null default 60 check (deposit between 0 and 100),
  valid integer not null default 15 check (valid between 0 and 3650),
  date date not null default current_date,
  due date,
  status text not null default 'Brouillon' check (status in ('Brouillon', 'En attente', 'Accepté', 'Refusé', 'À encaisser', 'Payé', 'Livré')),
  terms text not null default '' check (length(terms) <= 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp()
);
create table public.crm_suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 250),
  sector text not null default '' check (length(sector) <= 250),
  contact text not null default '' check (length(contact) <= 250),
  email text not null default '' check (length(email) <= 250),
  phone text not null default '' check (length(phone) <= 250),
  status text not null default 'À qualifier' check (status in ('Actif', 'À qualifier')),
  notes text not null default '' check (length(notes) <= 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp()
);
create table public.crm_expenses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 250),
  supplier_id uuid references public.crm_suppliers(id),
  project_id uuid references public.crm_projects(id),
  amount numeric(14,2) not null default 0 check (amount between 0 and 10000000000),
  date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp()
);
create table public.crm_files (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 250),
  project_id uuid references public.crm_projects(id),
  path text not null unique check (path ~ '^[0-9a-f-]{36}/[a-zA-Z0-9._-]+$'),
  mime text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain')),
  size integer not null check (size between 1 and 2097152),
  created_at timestamptz not null default now()
);
create table public.crm_audit_log (
  id bigint generated always as identity primary key,
  actor uuid references auth.users(id) on delete set null,
  table_name text not null,
  record_id uuid not null,
  operation text not null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);
alter table public.crm_audit_log enable row level security;
revoke all on public.crm_audit_log from anon, authenticated;
grant select on public.crm_audit_log to authenticated;
create policy crm_audit_owner on public.crm_audit_log for select to authenticated
  using ((select crm_private.role()) = 'owner');

create function crm_private.touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
create function crm_private.audit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.crm_audit_log(actor, table_name, record_id, operation, before_data, after_data)
  values (auth.uid(), tg_table_name, coalesce(new.id, old.id), tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end;
$$;
create function crm_private.document_reference() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.type <> old.type or new.ref <> old.ref or new.source_quote_id is distinct from old.source_quote_id then
      raise exception 'Document identity is immutable';
    end if;
  else
    new.ref := case new.type when 'Devis' then 'DEV' when 'Facture' then 'FAC' when 'Avoir' then 'AV' else 'BL' end
      || '-' || extract(year from new.date)::text || '-' || lpad(nextval('public.crm_document_number')::text, 6, '0');
  end if;
  return new;
end;
$$;
create trigger crm_reference before insert or update on public.crm_docs for each row execute function crm_private.document_reference();

-- Keep project/client links consistent even when using Supabase REST directly.
create function crm_private.check_project_client() returns trigger language plpgsql set search_path = '' as $$
declare project_client uuid;
begin
  if new.project_id is not null then
    select client_id into project_client from public.crm_projects where id = new.project_id;
    if project_client is null or (new.client_id is not null and new.client_id <> project_client) then
      raise exception 'Project and client do not match';
    end if;
    new.client_id := project_client;
  end if;
  return new;
end;
$$;
create trigger crm_task_link before insert or update on public.crm_tasks for each row execute function crm_private.check_project_client();
create trigger crm_doc_link before insert or update on public.crm_docs for each row execute function crm_private.check_project_client();
create function crm_private.keep_project_client() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.client_id <> old.client_id and (
    exists(select 1 from public.crm_tasks where project_id = old.id) or
    exists(select 1 from public.crm_docs where project_id = old.id)
  ) then raise exception 'Cannot change the client of a linked project'; end if;
  return new;
end;
$$;
create trigger crm_project_link before update on public.crm_projects for each row execute function crm_private.keep_project_client();

do $$
declare name text; write_roles text;
begin
  foreach name in array array['clients', 'team', 'projects', 'tasks', 'docs', 'suppliers', 'expenses', 'files'] loop
    execute format('alter table public.crm_%I enable row level security', name);
    execute format('revoke all on public.crm_%I from anon, authenticated', name);
    execute format('grant select, insert, update, delete on public.crm_%I to authenticated', name);
    if name in ('docs', 'expenses') then
      execute format('create policy crm_read on public.crm_%I for select to authenticated using ((select crm_private.role()) in (''owner'', ''accountant''))', name);
      write_roles := '(''owner'', ''accountant'')';
    else
      execute format('create policy crm_read on public.crm_%I for select to authenticated using ((select crm_private.role()) in (''owner'', ''staff'', ''accountant''))', name);
      write_roles := case when name = 'team' then '(''owner'')' when name in ('projects', 'tasks') then '(''owner'', ''staff'')' else '(''owner'', ''staff'', ''accountant'')' end;
    end if;
    execute format('create policy crm_insert on public.crm_%I for insert to authenticated with check ((select crm_private.role()) in %s)', name, write_roles);
    if name <> 'files' then
      execute format('create policy crm_update on public.crm_%I for update to authenticated using ((select crm_private.role()) in %s) with check ((select crm_private.role()) in %s)', name, write_roles, write_roles);
      execute format('create trigger crm_touch before update on public.crm_%I for each row execute function crm_private.touch()', name);
    end if;
    execute format('create policy crm_delete on public.crm_%I for delete to authenticated using ((select crm_private.role()) = ''owner'')', name);
    execute format('create trigger crm_audit after insert or update or delete on public.crm_%I for each row execute function crm_private.audit()', name);
  end loop;
end;
$$;
grant usage on sequence public.crm_document_number to authenticated;
revoke all on sequence public.crm_document_number from anon;
revoke all on all functions in schema crm_private from public;
grant execute on function crm_private.role() to authenticated;

create index crm_projects_client on public.crm_projects(client_id);
create index crm_projects_owner on public.crm_projects(owner_id);
create index crm_tasks_project on public.crm_tasks(project_id);
create index crm_tasks_client on public.crm_tasks(client_id);
create index crm_tasks_assignee on public.crm_tasks(assignee_id);
create index crm_docs_client on public.crm_docs(client_id);
create index crm_docs_project on public.crm_docs(project_id);
create index crm_expenses_supplier on public.crm_expenses(supplier_id);
create index crm_expenses_project on public.crm_expenses(project_id);
create index crm_files_project on public.crm_files(project_id);
create index crm_clients_followup on public.crm_clients(next_follow_up) where next_follow_up is not null;
create index crm_audit_actor on public.crm_audit_log(actor);

-- Transactional, idempotent conversion: two clicks cannot create two invoices.
create function public.crm_convert_quote(quote_id uuid) returns public.crm_docs
language plpgsql security invoker set search_path = '' as $$
declare quote public.crm_docs; invoice public.crm_docs;
begin
  select * into quote from public.crm_docs where id = quote_id for update;
  if quote.id is null or quote.type <> 'Devis' or quote.status <> 'Accepté' then
    raise exception 'Only an accepted quote can be converted';
  end if;
  select * into invoice from public.crm_docs where source_quote_id = quote_id;
  if invoice.id is not null then return invoice; end if;
  insert into public.crm_docs(type, client_id, project_id, source_quote_id, item, amount, tax, deposit, valid, date, status, terms)
    values ('Facture', quote.client_id, quote.project_id, quote.id, quote.item, quote.amount, quote.tax, quote.deposit, quote.valid, current_date, 'Brouillon', quote.terms)
    returning * into invoice;
  return invoice;
end;
$$;
revoke all on function public.crm_convert_quote(uuid) from public, anon;
grant execute on function public.crm_convert_quote(uuid) to authenticated;

-- Public inquiries enter through the server only; no anonymous table access.
create table crm_private.lead_limits (ip_hash text not null, created_at timestamptz not null default now());
create index crm_lead_limit_time on crm_private.lead_limits(created_at);
create function public.crm_capture_lead(p_name text, p_email text, p_phone text, p_message text, p_ip_hash text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(746443291);
  delete from crm_private.lead_limits where created_at < now() - interval '1 hour';
  if (select count(*) from crm_private.lead_limits where ip_hash = p_ip_hash) >= 5
    or (select count(*) from crm_private.lead_limits) >= 100 then
    raise exception 'CRM_RATE_LIMIT';
  end if;
  if length(trim(p_name)) not between 1 and 250 or length(p_email) > 250
    or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or length(p_phone) > 250 or length(trim(p_message)) not between 1 and 8000
    or p_ip_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid inquiry'; end if;
  insert into crm_private.lead_limits(ip_hash) values (p_ip_hash);
  insert into public.crm_clients(name, contact, email, phone, notes, source)
    values (trim(p_name), trim(p_name), lower(trim(p_email)), trim(p_phone), trim(p_message), 'Site web');
end;
$$;
revoke all on function public.crm_capture_lead(text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.crm_capture_lead(text,text,text,text,text) to service_role;

-- A dedicated private bucket. No public URLs or anonymous object policies.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  values ('feedback-crm', 'feedback-crm', false, 2097152, array['application/pdf','image/jpeg','image/png','image/webp','text/plain']);
create policy crm_storage_read on storage.objects for select to authenticated
  using (bucket_id = 'feedback-crm' and (select crm_private.role()) in ('owner','staff','accountant'));
create policy crm_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'feedback-crm' and (select crm_private.role()) in ('owner','staff','accountant'));
create policy crm_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'feedback-crm' and (select crm_private.role()) in ('owner','staff','accountant'));
commit;
