-- Require AAL2 for administrator access while leaving customer sessions unchanged.
-- Apply only after the ROSA administrator has enrolled and verified a TOTP factor
-- and the updated Admin app with its MFA challenge flow is deployed.

create policy "rosa_admin_mfa_products"
on public.products
as restrictive
for all
to authenticated
using (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
)
with check (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
);

create policy "rosa_admin_mfa_product_variants"
on public.product_variants
as restrictive
for all
to authenticated
using (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
)
with check (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
);

create policy "rosa_admin_mfa_product_images"
on public.product_images
as restrictive
for all
to authenticated
using (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
)
with check (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
);

create policy "rosa_admin_mfa_product_translations"
on public.product_translations
as restrictive
for all
to authenticated
using (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
)
with check (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
);

create policy "rosa_admin_mfa_orders"
on public.orders
as restrictive
for all
to authenticated
using (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
)
with check (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
);

create policy "rosa_admin_mfa_order_items"
on public.order_items
as restrictive
for all
to authenticated
using (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
)
with check (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
);

create policy "rosa_admin_mfa_product_reviews"
on public.product_reviews
as restrictive
for all
to authenticated
using (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
)
with check (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
);

create policy "rosa_admin_mfa_site_feedback"
on public.site_feedback
as restrictive
for all
to authenticated
using (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
)
with check (
  not (select private.is_admin())
  or (select auth.jwt() ->> 'aal') = 'aal2'
);

create or replace function public.admin_update_order_status(
  p_order_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not private.is_admin()
     or (select auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Administrator MFA verification required'
      using errcode = '42501';
  end if;

  if p_status not in ('pending', 'processing', 'shipped', 'delivered', 'cancelled') then
    raise exception 'Invalid order status';
  end if;

  update public.orders
  set status = p_status
  where id = p_order_id;

  if not found then
    raise exception 'Order not found';
  end if;
end;
$function$;
