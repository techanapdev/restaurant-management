-- pgTAP: who a shop contacts about its plan, who may set it, and the requests inbox.
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create function pg_temp.told(p_tenant uuid) returns text language sql security definer as $$
  select string_agg(u.email, ',' order by u.email) from public.notifications n join auth.users u on u.id = n.user_id
   where n.tenant_id = p_tenant and n.kind = 'shop.contact' and u.email like '%43@shop.test' $$;
grant execute on all functions in schema pg_temp to authenticated;

-- f0 pays us (owner a0); f1 is partner e0's (owner a1); f2 is partner e1's, who has no members (owner a2)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000430a0', 'ours43@shop.test'), ('00000000-0000-0000-0000-0000000430a1', 'theirs43@shop.test'),
  ('00000000-0000-0000-0000-0000000430a2', 'nobody43@shop.test'), ('00000000-0000-0000-0000-0000000430a3', 'partner43@shop.test'),
  ('00000000-0000-0000-0000-0000000430a4', 'admin43@shop.test'), ('00000000-0000-0000-0000-0000000430a5', 'cashier43@shop.test');
insert into public.platform_staff (user_id, role) values ('00000000-0000-0000-0000-0000000430a4', 'admin');
insert into public.partners (id, name) values ('00000000-0000-0000-0000-0000000430e0', 'พาร์ตเนอร์ 43'), ('00000000-0000-0000-0000-0000000430e1', 'พาร์ตเนอร์ว่าง 43');
insert into public.partner_members (partner_id, user_id) values ('00000000-0000-0000-0000-0000000430e0', '00000000-0000-0000-0000-0000000430a3');
insert into public.tenants (id, name, slug, plan_key, owner_user_id, sold_by_partner_id, managed_by) values
  ('00000000-0000-0000-0000-0000000430f0', 'ร้านเรา 43', 'ours-43', 'growth', '00000000-0000-0000-0000-0000000430a0', null, 'platform'),
  ('00000000-0000-0000-0000-0000000430f1', 'ร้านเขา 43', 'theirs-43', 'growth', '00000000-0000-0000-0000-0000000430a1', '00000000-0000-0000-0000-0000000430e0', 'partner'),
  ('00000000-0000-0000-0000-0000000430f2', 'ร้านว่าง 43', 'nobody-43', 'growth', '00000000-0000-0000-0000-0000000430a2', '00000000-0000-0000-0000-0000000430e1', 'partner');
insert into public.branches (id, tenant_id, name, code) values ('00000000-0000-0000-0000-0000000430b0', '00000000-0000-0000-0000-0000000430f0', 'หนึ่ง', 'ONE');
insert into public.role_assignments (tenant_id, user_id, role_key, branch_id) values
  ('00000000-0000-0000-0000-0000000430f0', '00000000-0000-0000-0000-0000000430a5', 'cashier', '00000000-0000-0000-0000-0000000430b0');

-- setting the channels
select pg_temp.login('00000000-0000-0000-0000-0000000430a3');
select lives_ok($$select public.save_contact_channels('00000000-0000-0000-0000-0000000430e0', '0812345678', 'https://line.me/R/ti/p/%40p43', '')$$, 'a partner member sets their channels');
select lives_ok($$select public.save_contact_channels('00000000-0000-0000-0000-0000000430e0', '0899999999', '', 'p@p43.test')$$, 'and changes them');
select throws_ok($$select public.save_contact_channels('00000000-0000-0000-0000-0000000430e1', '0812345678', '', '')$$, '42501', null, 'not another partner''s');
select throws_ok($$select public.save_contact_channels(null, '0812345678', '', '')$$, '42501', null, 'nor our team''s');
select throws_ok($$select public.save_contact_channels('00000000-0000-0000-0000-0000000430e0', '', 'https://line.me.evil.test/x', '')$$, '23514', null, 'the link must be LINE''s');
select throws_ok($$insert into public.contact_channels (phone) values ('0812345678')$$, '42501', null, 'no direct writes');
select pg_temp.login('00000000-0000-0000-0000-0000000430a4');
select lives_ok($$select public.save_contact_channels(null, '020000000', '', '')$$, 'an admin sets our team''s');

-- reading them
select pg_temp.login('00000000-0000-0000-0000-0000000430a1');
select is(public.shop_contact('00000000-0000-0000-0000-0000000430f1') - 'request',
  '{"partnerName": "พาร์ตเนอร์ 43", "phone": "0899999999", "lineUrl": null, "email": "p@p43.test"}'::jsonb, 'a partner''s shop sees the partner');
select is((select count(*)::int from public.contact_channels), 0, 'and not the table');
select throws_ok($$select public.shop_contact('00000000-0000-0000-0000-0000000430f0')$$, '42501', null, 'nor another shop''s contact');
select pg_temp.login('00000000-0000-0000-0000-0000000430a0');
select is(public.shop_contact('00000000-0000-0000-0000-0000000430f0') ->> 'phone', '020000000', 'our shop sees our team');
select is(public.shop_contact('00000000-0000-0000-0000-0000000430f0') ->> 'partnerName', null, 'with no partner');

-- asking to be contacted
select ok(public.request_shop_contact('00000000-0000-0000-0000-0000000430f0', 'plan', ' อยากได้ Chain ') is not null, 'our shop asks');
select is(pg_temp.told('00000000-0000-0000-0000-0000000430f0'), 'admin43@shop.test', 'our admins are told');
select public.request_shop_contact('00000000-0000-0000-0000-0000000430f0', 'other');
select is(pg_temp.told('00000000-0000-0000-0000-0000000430f0'), 'admin43@shop.test', 'asking again while one is open adds nothing');
select pg_temp.login('00000000-0000-0000-0000-0000000430a1');
select public.request_shop_contact('00000000-0000-0000-0000-0000000430f1', 'other');
select is(pg_temp.told('00000000-0000-0000-0000-0000000430f1'), 'partner43@shop.test', 'a partner''s shop reaches the partner, not us');
select ok(public.shop_contact('00000000-0000-0000-0000-0000000430f1') #>> '{request,status}' = 'new', 'and sees it was sent');
select pg_temp.login('00000000-0000-0000-0000-0000000430a2');
select public.request_shop_contact('00000000-0000-0000-0000-0000000430f2', 'other');
select is(pg_temp.told('00000000-0000-0000-0000-0000000430f2'), 'admin43@shop.test', 'a partner with no members: we are told');
select pg_temp.login('00000000-0000-0000-0000-0000000430a5');
select throws_ok($$select public.request_shop_contact('00000000-0000-0000-0000-0000000430f0', 'other')$$, '42501', null, 'a cashier cannot ask');

-- the inbox
reset role;
create temp table req as select id, tenant_id from public.sales_leads where tenant_id::text like '%0430f_';
insert into public.sales_leads (id, shop_name, contact_name, phone, email, branch_count, privacy_notice_version, created_at)
select ('00000000-0000-0000-0000-00000043' || lpad(i::text, 4, '0'))::uuid, 'Lead43 ' || i, 'คน', '08100430' || lpad(i::text, 2, '0'), 'lead43@shop.test', 2, 'v1', now() - make_interval(mins => i)
  from generate_series(1, 25) i;
grant select on req to authenticated;
create function pg_temp.req(p text) returns uuid language sql as $$ select id from req where tenant_id::text like '%' || p $$;
select throws_ok($$select public.request_list()$$, '42501', null, 'nobody signed in: no list') from (select pg_temp.logout()) x;
select pg_temp.login('00000000-0000-0000-0000-0000000430a3');
select is((select string_agg(r ->> 'shopName', ',') from jsonb_array_elements(public.request_list() -> 'rows') r), 'ร้านเขา 43', 'a partner lists only their shops'' requests');
select is((select count(*)::int from public.sales_leads), 1, 'and reads no others');
select throws_ok(format('select public.request_detail(%L)', pg_temp.req('f0')), 'PT404', null, 'nor opens ours');
select throws_ok(format('select public.set_sales_lead_status(%L, %L)', pg_temp.req('f0'), 'won'), 'PT404', null, 'nor moves it');
select lives_ok(format('select public.take_request(%L)', pg_temp.req('f1')), 'they take their own');
select is(public.request_detail(pg_temp.req('f1')) - array['createdAt','updatedAt','assignee','id'] @> '{"status": "contacted", "mine": true, "topic": "other", "fromShop": true}', true, 'which moves it along');
select throws_ok($$select public.create_tenant_from_request('00000000-0000-0000-0000-000000430001', 'x', 'lead-43', 'growth', 'a@b.test', 'cafe', 'หลัก', '00000000-0000-0000-0000-0000000430e0')$$, 'PT404', null, 'a partner cannot open a shop from our lead');
select pg_temp.login('00000000-0000-0000-0000-0000000430a1');
select is(public.shop_contact('00000000-0000-0000-0000-0000000430f1') #>> '{request,status}', 'contacted', 'the shop sees it moving');
select is((select title from public.notifications where user_id = '00000000-0000-0000-0000-0000000430a1' and kind = 'shop.contact'), 'กำลังดำเนินการตามคำขอของคุณ', 'and is told');
select throws_ok($$select public.request_list()$$, '42501', null, 'an owner has no inbox');
select pg_temp.login('00000000-0000-0000-0000-0000000430a4');
select is(jsonb_array_length(public.request_list('new', 'lead43', 1, 20) -> 'rows'), 20, 'an admin gets one page');
select is((select string_agg(r ->> 'shopName', ',') from jsonb_array_elements(public.request_list('new', 'LEAD43', 2, 20) -> 'rows') r), 'Lead43 21,Lead43 22,Lead43 23,Lead43 24,Lead43 25', 'then the rest, newest first');
select is(public.request_list('won', 'lead43') #>> '{counts,new}', '25', 'counts cover every status of the search');
select is(jsonb_array_length(public.request_list(null, '081-0043 007') -> 'rows'), 1, 'a phone is found however it is typed');
select is(jsonb_array_length(public.request_list(null, '%43') -> 'rows'), 0, 'a search is plain text, not a pattern');
select ok(public.create_tenant_from_request('00000000-0000-0000-0000-000000430001', 'Lead43', 'lead-43', 'growth', 'lead43@shop.test', 'cafe', 'หลัก') ? 'invitationToken', 'an admin opens a shop from a lead');
select is(public.request_detail('00000000-0000-0000-0000-000000430001') @> '{"status": "won", "openedTenantName": "Lead43", "mine": true}', true, 'which closes the lead');
select throws_ok($$select public.create_tenant_from_request('00000000-0000-0000-0000-000000430001', 'Lead43', 'lead-43b', 'growth', 'lead43@shop.test', 'cafe', 'หลัก')$$, 'PT409', null, 'once');
select public.set_sales_lead_status(pg_temp.req('f0'), 'won');
select pg_temp.login('00000000-0000-0000-0000-0000000430a0');
select ok(public.request_shop_contact('00000000-0000-0000-0000-0000000430f0', 'payment') <> pg_temp.req('f0'), 'once done, the shop can ask again');

select pg_temp.logout();
select * from finish();
rollback;
