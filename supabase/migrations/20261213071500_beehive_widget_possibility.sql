-- Retain the small receipt even when the user later deletes the completed task.
-- This schema is not exposed on the Data API; grants are only for the invoker
-- of the narrow RPC below, and the RLS policy always binds the authenticated owner.
create table bee.widget_possibility_receipts (
 owner_id uuid not null references auth.users(id) on delete cascade,
 request_id uuid not null,
 activity_id uuid not null,
 task_id uuid not null,
 primary key(owner_id,request_id)
);
alter table bee.widget_possibility_receipts enable row level security;
revoke all on bee.widget_possibility_receipts from public, anon, authenticated;
grant select, insert on bee.widget_possibility_receipts to authenticated;
create policy widget_possibility_receipt_read on bee.widget_possibility_receipts
 for select to authenticated using (owner_id=(select auth.uid()));
create policy widget_possibility_receipt_insert on bee.widget_possibility_receipts
 for insert to authenticated with check (owner_id=(select auth.uid()));

create or replace function public.beehive_widget_complete_possibility(p_activity_id uuid,p_request_id uuid)
returns uuid
language plpgsql security invoker set search_path=''
as $$
declare
 me uuid := auth.uid();
 receipt bee.widget_possibility_receipts%rowtype;
 a public.activity_catalog%rowtype;
 task_uuid uuid;
 default_size text;
begin
 if me is null then raise exception 'Authentication required'; end if;
 if p_activity_id is null or p_request_id is null then raise exception 'Activity and request required'; end if;
 -- A retry of a previously committed tap works even after archive or deletion.
 insert into bee.widget_possibility_receipts(owner_id,request_id,activity_id,task_id)
 values(me,p_request_id,p_activity_id,gen_random_uuid())
 on conflict (owner_id,request_id) do nothing returning task_id into task_uuid;
 if task_uuid is null then
   select * into strict receipt from bee.widget_possibility_receipts
   where owner_id=me and request_id=p_request_id;
   if receipt.activity_id<>p_activity_id then raise exception 'Request ID reused with different input'; end if;
   return receipt.task_id;
 end if;
 select * into a from public.activity_catalog
 where id=p_activity_id and owner_id=me and active for share;
 if not found then raise exception 'Active possibility not found'; end if;
 default_size:=coalesce(a.suggested_difficulty,
  (select size from (values ('tiny',a.rating_tiny,1),('medium',a.rating_medium,2),
   ('large',a.rating_large,3),('ugh',a.rating_ugh,4)) r(size,rating,priority)
   where rating>0 order by rating desc,priority limit 1));
 insert into public.tasks(id,owner_id,title,instructions,activity_id,task_origin,difficulty,reward_coins,task_location,task_category)
 values(task_uuid,me,a.title,a.notes,a.id,'user',default_size,
  case default_size when 'tiny' then 2 when 'medium' then 5 when 'large' then 9 when 'ugh' then 12 else 5 end,
  (select string_agg(btrim(loc),', ' order by ord)
   from unnest(a.locations) with ordinality l(loc,ord) where btrim(loc)<>''),
  nullif(a.category,''));
 perform public.set_task_status(task_uuid,'completed');
 return task_uuid;
end;
$$;

revoke all on function public.beehive_widget_complete_possibility(uuid,uuid) from public, anon;
grant execute on function public.beehive_widget_complete_possibility(uuid,uuid) to authenticated;
