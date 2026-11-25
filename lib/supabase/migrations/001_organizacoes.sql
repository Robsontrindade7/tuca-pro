create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) >= 2),
  created_at timestamptz not null default now()
);

create table public.memberships (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'staff')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

alter table public.organizations enable row level security;
alter table public.memberships enable row level security;

create or replace function public.is_member(org uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.memberships
    where organization_id = org and user_id = auth.uid()
  );
$$;

create policy "membros veem o proprio reforco"
  on public.organizations for select
  using (public.is_member(id));

create policy "usuario ve os proprios vinculos"
  on public.memberships for select
  using (user_id = auth.uid());

create or replace function public.create_organization(org_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'nao autenticado';
  end if;

  insert into public.organizations (name)
  values (trim(org_name))
  returning id into new_id;

  insert into public.memberships (organization_id, user_id, role)
  values (new_id, auth.uid(), 'owner');

  return new_id;
end;
$$;

revoke all on function public.is_member(uuid) from public, anon;
revoke all on function public.create_organization(text) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.create_organization(text) to authenticated;