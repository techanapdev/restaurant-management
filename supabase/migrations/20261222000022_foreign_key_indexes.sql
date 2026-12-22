-- Index the leading column of every foreign key that had none.
--
-- Postgres does not index the referencing side of a foreign key. Without one, deleting or
-- updating a referenced row (a user, a bill, a menu item) scans the whole referencing table,
-- and RLS joins and dashboard queries on these columns cannot use an index.
-- One column is enough: tenant_id in composite keys only narrows rows the first column found.
-- Nullable columns (mostly "who did it" audit columns) get partial indexes, so rows
-- without a value cost nothing.
-- Skipped: role_key, permission_key and plan_key point at fixed catalogue rows that are never deleted.

create index if not exists audit_log_via_grant_id_idx on public.audit_log (via_grant_id) where via_grant_id is not null;
create index if not exists bills_closed_by_idx on public.bills (closed_by) where closed_by is not null;
create index if not exists bills_customer_id_idx on public.bills (customer_id) where customer_id is not null;
create index if not exists bills_discount_preset_id_idx on public.bills (discount_preset_id) where discount_preset_id is not null;
create index if not exists bills_opened_by_idx on public.bills (opened_by) where opened_by is not null;
create index if not exists buffet_package_branch_prices_package_id_idx on public.buffet_package_branch_prices (package_id);
create index if not exists buffet_package_branch_prices_updated_by_idx on public.buffet_package_branch_prices (updated_by) where updated_by is not null;
create index if not exists buffet_package_items_menu_item_id_idx on public.buffet_package_items (menu_item_id);
create index if not exists floor_elements_branch_id_idx on public.floor_elements (branch_id);
create index if not exists menu_item_branch_overrides_menu_item_id_idx on public.menu_item_branch_overrides (menu_item_id);
create index if not exists menu_items_category_id_idx on public.menu_items (category_id) where category_id is not null;
create index if not exists notifications_tenant_id_idx on public.notifications (tenant_id) where tenant_id is not null;
create index if not exists order_items_menu_item_id_idx on public.order_items (menu_item_id) where menu_item_id is not null;
create index if not exists order_items_voided_by_idx on public.order_items (voided_by) where voided_by is not null;
create index if not exists orders_placed_by_idx on public.orders (placed_by) where placed_by is not null;
create index if not exists payments_confirmed_by_idx on public.payments (confirmed_by) where confirmed_by is not null;
create index if not exists payments_received_by_idx on public.payments (received_by) where received_by is not null;
create index if not exists points_ledger_bill_id_idx on public.points_ledger (bill_id) where bill_id is not null;
create index if not exists points_ledger_created_by_idx on public.points_ledger (created_by) where created_by is not null;
create index if not exists pos_devices_created_by_idx on public.pos_devices (created_by) where created_by is not null;
create index if not exists pos_devices_revoked_by_idx on public.pos_devices (revoked_by) where revoked_by is not null;
create index if not exists print_bridges_created_by_idx on public.print_bridges (created_by) where created_by is not null;
create index if not exists role_assignments_branch_id_idx on public.role_assignments (branch_id) where branch_id is not null;
create index if not exists role_assignments_created_by_idx on public.role_assignments (created_by) where created_by is not null;
create index if not exists role_assignments_transfer_request_id_idx on public.role_assignments (transfer_request_id) where transfer_request_id is not null;
create index if not exists staff_pins_created_by_idx on public.staff_pins (created_by) where created_by is not null;
create index if not exists staff_transfer_requests_decided_by_idx on public.staff_transfer_requests (decided_by) where decided_by is not null;
create index if not exists staff_transfer_requests_from_branch_id_idx on public.staff_transfer_requests (from_branch_id);
create index if not exists staff_transfer_requests_requested_by_idx on public.staff_transfer_requests (requested_by);
create index if not exists staff_transfer_requests_to_branch_id_idx on public.staff_transfer_requests (to_branch_id);
create index if not exists staff_transfer_requests_user_id_idx on public.staff_transfer_requests (user_id);
create index if not exists support_grants_granted_by_idx on public.support_grants (granted_by) where granted_by is not null;
create index if not exists support_grants_invitation_id_idx on public.support_grants (invitation_id) where invitation_id is not null;
create index if not exists support_grants_renewed_from_idx on public.support_grants (renewed_from) where renewed_from is not null;
create index if not exists support_grants_revoked_by_idx on public.support_grants (revoked_by) where revoked_by is not null;
create index if not exists table_sessions_buffet_package_id_idx on public.table_sessions (buffet_package_id) where buffet_package_id is not null;
create index if not exists table_sessions_opened_by_idx on public.table_sessions (opened_by) where opened_by is not null;
create index if not exists tax_invoices_issued_by_idx on public.tax_invoices (issued_by) where issued_by is not null;
create index if not exists tenant_invitations_accepted_by_idx on public.tenant_invitations (accepted_by) where accepted_by is not null;
create index if not exists tenant_invitations_branch_id_idx on public.tenant_invitations (branch_id) where branch_id is not null;
create index if not exists tenant_invitations_invited_by_idx on public.tenant_invitations (invited_by) where invited_by is not null;
create index if not exists tenant_invitations_setup_user_id_idx on public.tenant_invitations (setup_user_id) where setup_user_id is not null;
create index if not exists tenants_opened_by_idx on public.tenants (opened_by) where opened_by is not null;
