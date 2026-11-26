create table public.plans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) >= 2),
  amount_cents integer not null check (amount_cents > 0),
  due_day integer not null check (due_day between 1 and 28),
  period_months integer not null default 1 check (period_months in (1, 6, 12)),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, organization_id)
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  student_id uuid not null,
  plan_id uuid not null,
  start_date date not null,
  installments integer not null check (installments between 1 and 36),
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'active' check (status in ('active', 'canceled')),
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (student_id, organization_id)
    references public.students (id, organization_id) on delete cascade,
  foreign key (plan_id, organization_id)
    references public.plans (id, organization_id)
);

create unique index one_active_subscription_per_student
  on public.subscriptions (student_id) where status = 'active';

create table public.charges (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  subscription_id uuid not null,
  installment_number integer not null check (installment_number >= 1),
  due_date date not null,
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'canceled')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (subscription_id, installment_number),
  foreign key (subscription_id, organization_id)
    references public.subscriptions (id, organization_id) on delete cascade
);

create index charges_org_due_idx on public.charges (organization_id, due_date);

alter table public.plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.charges enable row level security;

create policy "membros gerenciam planos" on public.plans
  for all using (public.is_member(organization_id))
  with check (public.is_member(organization_id));

create policy "membros gerenciam assinaturas" on public.subscriptions
  for all using (public.is_member(organization_id))
  with check (public.is_member(organization_id));

create policy "membros gerenciam cobrancas" on public.charges
  for all using (public.is_member(organization_id))
  with check (public.is_member(organization_id));

-- "Atrasada" não é gravada: é calculada pela data (fuso de São Paulo).
create view public.charge_overview with (security_invoker = true) as
select c.id, c.organization_id, c.installment_number, c.due_date, c.amount_cents,
       c.status,
       case when c.status = 'pending'
                 and c.due_date < (now() at time zone 'America/Sao_Paulo')::date
            then 'overdue' else c.status end as display_status,
       s.full_name as student_name,
       sub.installments
from public.charges c
join public.subscriptions sub on sub.id = c.subscription_id
join public.students s on s.id = sub.student_id;

-- Matricula o aluno no plano e gera todas as parcelas (tudo ou nada).
create or replace function public.enroll_student(
  org uuid,
  p_student uuid,
  p_plan uuid,
  p_start date,
  p_installments integer
) returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_plan public.plans%rowtype;
  v_sub uuid;
  v_first date;
begin
  if not public.is_member(org) then
    raise exception 'sem permissao neste reforco';
  end if;

  select * into v_plan from public.plans
  where id = p_plan and organization_id = org and active;
  if not found then
    raise exception 'plano invalido';
  end if;

  v_first := make_date(
    extract(year from p_start)::int,
    extract(month from p_start)::int,
    v_plan.due_day
  );
  if v_first < p_start then
    v_first := (v_first + interval '1 month')::date;
  end if;

  insert into public.subscriptions
    (organization_id, student_id, plan_id, start_date, installments, amount_cents)
  values (org, p_student, p_plan, p_start, p_installments, v_plan.amount_cents)
  returning id into v_sub;

  insert into public.charges
    (organization_id, subscription_id, installment_number, due_date, amount_cents)
  select org, v_sub, n,
         (v_first + make_interval(months => (n - 1) * v_plan.period_months))::date,
         v_plan.amount_cents
  from generate_series(1, p_installments) as n;

  return v_sub;
end;
$$;

revoke all on public.charge_overview from anon;
revoke all on function public.enroll_student(uuid, uuid, uuid, date, integer) from public, anon;
grant execute on function public.enroll_student(uuid, uuid, uuid, date, integer) to authenticated;