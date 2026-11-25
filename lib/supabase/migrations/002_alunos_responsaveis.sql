create table public.guardians (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  cpf text not null check (cpf ~ '^[0-9]{11}$'),
  phone text,
  email text,
  created_at timestamptz not null default now(),
  unique (id, organization_id)
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  birth_date date,
  grade text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  unique (id, organization_id)
);

-- Os dois vínculos usam organization_id: impossível ligar aluno de um reforço a responsável de outro.
create table public.student_guardians (
  organization_id uuid not null,
  student_id uuid not null,
  guardian_id uuid not null,
  role text not null check (role in ('financial', 'pedagogical')),
  primary key (student_id, guardian_id, role),
  foreign key (student_id, organization_id)
    references public.students (id, organization_id) on delete cascade,
  foreign key (guardian_id, organization_id)
    references public.guardians (id, organization_id) on delete cascade
);

-- No máximo um responsável financeiro por aluno.
create unique index one_financial_guardian_per_student
  on public.student_guardians (student_id) where role = 'financial';

alter table public.guardians enable row level security;
alter table public.students enable row level security;
alter table public.student_guardians enable row level security;

create policy "membros gerenciam responsaveis" on public.guardians
  for all using (public.is_member(organization_id))
  with check (public.is_member(organization_id));

create policy "membros gerenciam alunos" on public.students
  for all using (public.is_member(organization_id))
  with check (public.is_member(organization_id));

create policy "membros gerenciam vinculos" on public.student_guardians
  for all using (public.is_member(organization_id))
  with check (public.is_member(organization_id));

-- Visão pronta para listar alunos com o pagador (respeita as regras de acesso).
create view public.student_overview with (security_invoker = true) as
select s.id, s.organization_id, s.full_name, s.birth_date, s.grade, s.status,
       g.full_name as guardian_name, g.phone as guardian_phone
from public.students s
left join public.student_guardians sg
  on sg.student_id = s.id and sg.role = 'financial'
left join public.guardians g on g.id = sg.guardian_id;

-- Cadastra aluno + responsável financeiro de uma vez (tudo ou nada).
create or replace function public.create_student_with_guardian(
  org uuid,
  student_name text,
  student_birth date,
  student_grade text,
  guardian_name text,
  guardian_cpf text,
  guardian_phone text,
  guardian_email text
) returns uuid
language plpgsql
set search_path = public
as $$
declare
  g_id uuid;
  s_id uuid;
begin
  if not public.is_member(org) then
    raise exception 'sem permissao neste reforco';
  end if;

  insert into public.guardians (organization_id, full_name, cpf, phone, email)
  values (org, trim(guardian_name), guardian_cpf, guardian_phone, guardian_email)
  returning id into g_id;

  insert into public.students (organization_id, full_name, birth_date, grade)
  values (org, trim(student_name), student_birth, student_grade)
  returning id into s_id;

  insert into public.student_guardians (organization_id, student_id, guardian_id, role)
  values (org, s_id, g_id, 'financial');

  return s_id;
end;
$$;

revoke all on public.student_overview from anon;
revoke all on function public.create_student_with_guardian(uuid, text, date, text, text, text, text, text) from public, anon;
grant execute on function public.create_student_with_guardian(uuid, text, date, text, text, text, text, text) to authenticated;