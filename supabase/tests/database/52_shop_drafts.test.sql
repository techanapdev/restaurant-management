-- pgTAP: accepting a landing-page request prepares a draft shop for the setup team.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

create function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.draft(p text) returns jsonb language sql as $$
  select d from jsonb_array_elements(public.shop_draft_list()) d where d ->> 'requestId' = p $$;
create function pg_temp.save(p text, p_slug text default 'draft-52', p_email text default 'New52@shop.test') returns void language sql as $$
  select public.save_shop_draft(p::uuid, 'ร้านแก้แล้ว', p_slug, 'growth', p_email, 'cafe', 'สาขาแรก') $$;
create function pg_temp.open(p text, p_slug text) returns jsonb language sql as $$
  select public.create_tenant_from_request(p::uuid, 'ร้านแก้แล้ว', p_slug, 'growth', 'new52@shop.test', 'cafe', 'สาขาแรก') $$;
grant execute on all functions in schema pg_temp to authenticated;

-- a1 admin, a2 setup, a3 partner member, a4 a shop's owner
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000520a1', 'admin52@shop.test'), ('00000000-0000-0000-0000-0000000520a2', 'setup52@shop.test'),
  ('00000000-0000-0000-0000-0000000520a3', 'partner52@shop.test'), ('00000000-0000-0000-0000-0000000520a4', 'owner52@shop.test');
insert into public.platform_staff (user_id, role) values
  ('00000000-0000-0000-0000-0000000520a1', 'admin'), ('00000000-0000-0000-0000-0000000520a2', 'setup');
insert into public.partners (id, name) values ('00000000-0000-0000-0000-0000000520e0', 'พาร์ตเนอร์ 52');
insert into public.partner_members (partner_id, user_id) values ('00000000-0000-0000-0000-0000000520e0', '00000000-0000-0000-0000-0000000520a3');
insert into public.tenants (id, name, slug, plan_key, owner_user_id) values
  ('00000000-0000-0000-0000-0000000520f0', 'ร้าน 52', 'shop-52', 'growth', '00000000-0000-0000-0000-0000000520a4');
insert into public.sales_leads (id, shop_name, contact_name, phone, email, branch_count, plan_key, privacy_notice_version) values
  ('00000000-0000-0000-0000-000000520001', 'Lead 52', 'คน', '0810052001', 'Lead52@shop.test', 3, 'growth', 'v1'),
  ('00000000-0000-0000-0000-000000520002', repeat('ก', 120), 'คน', '0810052002', null, 1, null, 'v1');
insert into public.sales_leads (id, tenant_id, topic, shop_name, contact_name) values
  ('00000000-0000-0000-0000-000000520003', '00000000-0000-0000-0000-0000000520f0', 'plan', 'ร้าน 52', 'เจ้าของ');

select pg_temp.login('00000000-0000-0000-0000-0000000520a2');
select is(pg_temp.draft('00000000-0000-0000-0000-000000520001'), null, 'no draft before the request is accepted');
select throws_ok($$select pg_temp.open('00000000-0000-0000-0000-000000520001', 'early-52')$$, 'PT404', null, 'and the setup team cannot open it yet');
select throws_ok($$select public.take_request('00000000-0000-0000-0000-000000520001')$$, 'PT404', null, 'nor accept it');

select pg_temp.login('00000000-0000-0000-0000-0000000520a1');
select public.take_request('00000000-0000-0000-0000-000000520001');
select public.set_sales_lead_status('00000000-0000-0000-0000-000000520002', 'contacted');
select public.take_request('00000000-0000-0000-0000-000000520003');

select pg_temp.login('00000000-0000-0000-0000-0000000520a2');
select is(pg_temp.draft('00000000-0000-0000-0000-000000520001') - array['updatedAt', 'assignee'],
  '{"requestId": "00000000-0000-0000-0000-000000520001", "name": "Lead 52", "slug": null, "planKey": "growth", "businessType": null,
    "ownerEmail": "lead52@shop.test", "firstBranchName": "สาขาหลัก", "branchCount": 3}'::jsonb, 'accepting prepares the draft from the request');
select is(char_length(pg_temp.draft('00000000-0000-0000-0000-000000520002') ->> 'name'), 80, 'so does the status list; a long name is cut to fit');
select is(pg_temp.draft('00000000-0000-0000-0000-000000520003'), null, 'a request from an existing shop has none');
select is((select count(*)::int from public.notifications where kind = 'shop.draft' and user_id = '00000000-0000-0000-0000-0000000520a2'), 2, 'the setup team is told');
select throws_ok($$select * from public.shop_drafts$$, '42501', null, 'the table itself is closed');
select lives_ok($$select pg_temp.save('00000000-0000-0000-0000-000000520001')$$, 'the setup team saves changes');
select is(pg_temp.draft('00000000-0000-0000-0000-000000520001') @> '{"name": "ร้านแก้แล้ว", "slug": "draft-52", "businessType": "cafe", "ownerEmail": "new52@shop.test"}', true, 'which stay');
select lives_ok($$select pg_temp.save('00000000-0000-0000-0000-000000520002', '', '')$$, 'a half-filled draft can be saved');
select throws_ok($$select pg_temp.save('00000000-0000-0000-0000-000000520001', 'Bad Slug')$$, '23514', null, 'a bad link name cannot');
reset role;
select is((select count(*)::int from public.tenant_invitations where email = 'new52@shop.test'), 0, 'no invitation exists while it is a draft');

-- who else
select pg_temp.login('00000000-0000-0000-0000-0000000520a3');
select throws_ok($$select public.shop_draft_list()$$, '42501', null, 'a partner sees no drafts of ours');
select throws_ok($$select pg_temp.save('00000000-0000-0000-0000-000000520001')$$, 'PT404', null, 'nor saves one');
select throws_ok($$select pg_temp.open('00000000-0000-0000-0000-000000520001', 'theirs-52')$$, 'PT404', null, 'nor opens one');
select pg_temp.login('00000000-0000-0000-0000-0000000520a4');
select throws_ok($$select public.shop_draft_list()$$, '42501', null, 'nor does an owner');

-- closing and reopening the request, then opening the shop
select pg_temp.login('00000000-0000-0000-0000-0000000520a1');
select public.set_sales_lead_status('00000000-0000-0000-0000-000000520001', 'lost');
select is(pg_temp.draft('00000000-0000-0000-0000-000000520001'), null, 'a closed request takes its draft off the list');
select public.set_sales_lead_status('00000000-0000-0000-0000-000000520001', 'contacted');
select is(pg_temp.draft('00000000-0000-0000-0000-000000520001') ->> 'slug', 'draft-52', 'accepted again, the saved draft is back');
select pg_temp.login('00000000-0000-0000-0000-0000000520a2');
select ok(pg_temp.open('00000000-0000-0000-0000-000000520001', 'draft-52') ? 'invitationToken', 'the setup team confirms: the shop and the owner''s link are made');
select is(pg_temp.draft('00000000-0000-0000-0000-000000520001'), null, 'the draft is gone');
select throws_ok($$select pg_temp.open('00000000-0000-0000-0000-000000520001', 'twice-52')$$, 'PT404', null, 'and it opens once');
select pg_temp.login('00000000-0000-0000-0000-0000000520a1');
select is(public.request_detail('00000000-0000-0000-0000-000000520001') @> '{"status": "won", "openedTenantName": "ร้านแก้แล้ว"}', true, 'the request is closed and points at the shop');
reset role;
delete from public.sales_leads where id = '00000000-0000-0000-0000-000000520002';
select is((select count(*)::int from public.shop_drafts where request_id = '00000000-0000-0000-0000-000000520002'), 0, 'deleting a request deletes its draft');

select * from finish();
rollback;
