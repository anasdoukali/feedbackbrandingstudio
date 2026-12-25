\set ON_ERROR_STOP on
create function public.test_assert(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL: %', label; end if; end;
$$;
insert into auth.users(id) values
('00000000-0000-4000-8000-000000000001'),
('00000000-0000-4000-8000-000000000002'),
('00000000-0000-4000-8000-000000000003'),
('00000000-0000-4000-8000-000000000004'),
('00000000-0000-4000-8000-000000000005');
insert into public.crm_profiles(id,name,role,active) values
('00000000-0000-4000-8000-000000000001','Owner','owner',true),
('00000000-0000-4000-8000-000000000002','Staff','staff',true),
('00000000-0000-4000-8000-000000000003','Accountant','accountant',true),
('00000000-0000-4000-8000-000000000004','Inactive','owner',false);

set role anon;
do $$ begin
  begin perform * from public.crm_clients; raise exception 'Anonymous read allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'PASS: anonymous database reads denied';

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000005',false);
select public.test_assert((select count(*)=0 from public.crm_clients),'unprovisioned read');
do $$ begin
  begin insert into public.crm_clients(name) values ('Forbidden'); raise exception 'Unprovisioned insert allowed';
  exception when insufficient_privilege then null; end;
end $$;
select 'PASS: signup alone grants no CRM access';

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
insert into public.crm_clients(id,name,type,stage) values ('10000000-0000-4000-8000-000000000001','Client One','Client','Gagné'), ('10000000-0000-4000-8000-000000000002','Client Two','Prospect','Nouveau');
insert into public.crm_team(id,name) values ('20000000-0000-4000-8000-000000000001','Designer');
insert into public.crm_projects(id,name,client_id,owner_id) values ('30000000-0000-4000-8000-000000000001','Project One','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001');
insert into public.crm_docs(id,type,client_id,project_id,item,amount,tax,status) values ('40000000-0000-4000-8000-000000000001','Devis','10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Identity',1000,20,'Accepté');
select public.test_assert((select ref ~ '^DEV-[0-9]{4}-[0-9]{6}$' from public.crm_docs limit 1),'reference generation');
select public.test_assert((public.crm_convert_quote('40000000-0000-4000-8000-000000000001')).type='Facture','quote conversion');
select public.crm_convert_quote('40000000-0000-4000-8000-000000000001');
select public.test_assert((select count(*)=1 from public.crm_docs where source_quote_id='40000000-0000-4000-8000-000000000001'),'conversion idempotence');
select 'PASS: quote conversion is transactional and idempotent';

do $$ begin
  begin update public.crm_docs set type='Avoir' where id='40000000-0000-4000-8000-000000000001'; raise exception 'FAIL expected immutable identity';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin insert into public.crm_tasks(name,client_id,project_id) values ('Wrong client','10000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001'); raise exception 'FAIL expected project/client check';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin insert into public.crm_projects(name,client_id,progress) values ('Invalid','10000000-0000-4000-8000-000000000001',101); raise exception 'FAIL expected progress check';
  exception when check_violation then null; end;
end $$;
create temporary table saved_version as select updated_at from public.crm_clients where id='10000000-0000-4000-8000-000000000001';
update public.crm_clients set name='Renamed Client' where id='10000000-0000-4000-8000-000000000001';
select public.test_assert((select p.client_id=c.id from public.crm_projects p join public.crm_clients c on c.id=p.client_id limit 1),'rename preserves association');
select public.test_assert((select c.updated_at<>v.updated_at from public.crm_clients c cross join saved_version v where c.id='10000000-0000-4000-8000-000000000001'),'version updated');
with changed as (update public.crm_clients set name='Stale overwrite' where id='10000000-0000-4000-8000-000000000001' and updated_at=(select updated_at from saved_version) returning *)
select public.test_assert((select count(*)=0 from changed),'stale update rejected');
select 'PASS: stable links, validation and stale-save protection';

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
select public.test_assert((select count(*)=0 from public.crm_docs),'staff financial confidentiality');
select public.test_assert((select count(*)=2 from public.crm_clients),'staff clients');
-- At this point there are no tasks: the linked document is invisible to staff.
do $$ begin
  begin update public.crm_projects set client_id='10000000-0000-4000-8000-000000000002' where id='30000000-0000-4000-8000-000000000001'; raise exception 'FAIL hidden document reassignment';
    exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
end $$;
insert into public.crm_tasks(name,project_id) values ('Task','30000000-0000-4000-8000-000000000001');
select public.test_assert((select client_id='10000000-0000-4000-8000-000000000001' from public.crm_tasks limit 1),'task association');
do $$ begin
  begin insert into public.crm_docs(type,client_id,item) values ('Facture','10000000-0000-4000-8000-000000000001','Forbidden'); raise exception 'FAIL staff finance insert'; exception when insufficient_privilege then null; end;
  begin insert into public.crm_profiles(id,name,role) values ('00000000-0000-4000-8000-000000000005','Escalation','owner'); raise exception 'FAIL privilege escalation'; exception when insufficient_privilege then null; end;
  begin perform public.crm_capture_lead('Forbidden','test@example.com','','Text',repeat('b',64)); raise exception 'FAIL direct lead RPC access'; exception when insufficient_privilege then null; end;
end $$;
select public.test_assert((select count(*)=0 from public.crm_audit_log),'staff cannot read audit');
select 'PASS: staff permissions and privilege escalation protection';

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
select public.test_assert((select count(*)=2 from public.crm_docs),'accountant financial reads');
insert into public.crm_expenses(name,amount) values ('Print',50);
do $$ begin
  begin insert into public.crm_projects(name,client_id) values ('Forbidden','10000000-0000-4000-8000-000000000001'); raise exception 'FAIL accountant project insert'; exception when insufficient_privilege then null; end;
end $$;
insert into storage.objects(bucket_id,name) values ('feedback-crm','test/document.pdf');
select public.test_assert((select count(*)=1 from storage.objects),'internal storage access');

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',false);
select public.test_assert((select count(*)=0 from public.crm_clients),'inactive access');
select public.test_assert((select count(*)=0 from storage.objects),'inactive storage');
select 'PASS: accountant, inactive-account and private-storage policies';
reset role;

set role service_role;
select public.crm_capture_lead('Website Lead','lead@example.com','','A real project',repeat('a',64));
select public.crm_capture_lead('Website Lead','lead@example.com','','A real project',repeat('a',64));
select public.crm_capture_lead('Website Lead','lead@example.com','','A real project',repeat('a',64));
select public.crm_capture_lead('Website Lead','lead@example.com','','A real project',repeat('a',64));
select public.crm_capture_lead('Website Lead','lead@example.com','','A real project',repeat('a',64));
do $$ begin
  begin perform public.crm_capture_lead('Spam','spam@example.com','','Spam',repeat('a',64)); raise exception 'FAIL rate limit';
  exception when raise_exception then if sqlerrm <> 'CRM_RATE_LIMIT' then raise; end if; end;
end $$;
reset role;
select public.test_assert((select count(*)=5 from public.crm_clients where source='Site web'),'website leads persisted');
select public.test_assert((select count(*)>0 from public.crm_audit_log),'audit logging');
select 'PASS: website capture, durable rate limit and audit logging';
