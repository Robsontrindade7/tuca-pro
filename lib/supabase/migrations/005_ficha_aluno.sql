-- =====================================================================
-- 005: ficha do aluno
-- Rode UMA ÚNICA VEZ no SQL Editor do projeto correto do Supabase.
-- O script roda inteiro ou não grava nada.
-- =====================================================================

-- 1. Responsáveis: endereço, e CPF opcional (o pedagógico pode não ter)
alter table public.guardians add column address text;
alter table public.guardians alter column cpf drop not null;
alter table public.guardians drop constraint if exists guardians_cpf_check;
alter table public.guardians
  add constraint guardians_cpf_check check (cpf is null or cpf ~ '^[0-9]{11}$');

-- No máximo um responsável pedagógico por aluno
-- (o financeiro já tem a mesma regra desde a migração 002).
create unique index one_pedagogical_guardian_per_student
  on public.student_guardians (student_id) where role = 'pedagogical';

-- 2. Aluno: foto, número de matrícula e aulas
alter table public.students
  add column photo_path text,
  add column enrollment_number text,
  add column class_type text check (class_type in ('group', 'individual')),
  add column weekdays smallint[] not null default '{}'
    check (weekdays <@ array[1,2,3,4,5,6,7]::smallint[]),
  add column start_time time,
  add column end_time time,
  add constraint students_horario_check
    check (start_time is null or end_time is null or end_time > start_time);

-- 3. Número de matrícula automático (ano-sequência, por reforço)
create table public.enrollment_counters (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  year integer not null,
  last_number integer not null default 0,
  primary key (organization_id, year)
);
alter table public.enrollment_counters enable row level security;
-- Sem políticas de propósito: só a função abaixo mexe nesta tabela.

-- Numera os alunos que já existem
with numerados as (
  select id,
         extract(year from created_at at time zone 'America/Sao_Paulo')::int as ano,
         row_number() over (
           partition by organization_id,
                        extract(year from created_at at time zone 'America/Sao_Paulo')::int
           order by created_at
         ) as seq
  from public.students
)
update public.students s
set enrollment_number = x.ano::text || '-' || lpad(x.seq::text, 4, '0')
from numerados x
where s.id = x.id;

insert into public.enrollment_counters (organization_id, year, last_number)
select organization_id,
       split_part(enrollment_number, '-', 1)::int,
       max(split_part(enrollment_number, '-', 2)::int)
from public.students
where enrollment_number is not null
group by 1, 2
on conflict (organization_id, year)
  do update set last_number = excluded.last_number;

create unique index students_enrollment_number_idx
  on public.students (organization_id, enrollment_number);

create or replace function public.assign_enrollment_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ano integer;
  n integer;
begin
  if new.enrollment_number is not null then
    return new;
  end if;

  ano := extract(year from (now() at time zone 'America/Sao_Paulo'))::int;

  insert into public.enrollment_counters (organization_id, year, last_number)
  values (new.organization_id, ano, 1)
  on conflict (organization_id, year)
    do update set last_number = public.enrollment_counters.last_number + 1
  returning last_number into n;

  new.enrollment_number := ano::text || '-' || lpad(n::text, 4, '0');
  return new;
end;
$$;

create trigger students_enrollment_number
  before insert on public.students
  for each row execute function public.assign_enrollment_number();

-- 4. Dificuldades: um registro por avaliação (matéria + nível + observação).
--    A evolução aparece comparando os registros da mesma matéria ao longo do tempo.
create table public.student_difficulties (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  student_id uuid not null,
  subject text not null check (char_length(trim(subject)) between 2 and 60),
  level text not null check (level in ('mild', 'moderate', 'strong', 'overcome')),
  note text check (note is null or char_length(note) <= 500),
  recorded_on date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  created_at timestamptz not null default now(),
  foreign key (student_id, organization_id)
    references public.students (id, organization_id) on delete cascade
);

create index student_difficulties_student_idx
  on public.student_difficulties (student_id, recorded_on desc);

alter table public.student_difficulties enable row level security;

create policy "membros gerenciam dificuldades" on public.student_difficulties
  for all using (public.is_member(organization_id))
  with check (public.is_member(organization_id));

-- 5. Visão da lista de alunos (novas colunas ao final)
create or replace view public.student_overview with (security_invoker = true) as
select s.id, s.organization_id, s.full_name, s.birth_date, s.grade, s.status,
       g.full_name as guardian_name, g.phone as guardian_phone,
       s.photo_path, s.enrollment_number,
       gp.full_name as pedagogical_name
from public.students s
left join public.student_guardians sg
  on sg.student_id = s.id and sg.role = 'financial'
left join public.guardians g on g.id = sg.guardian_id
left join public.student_guardians sp
  on sp.student_id = s.id and sp.role = 'pedagogical'
left join public.guardians gp on gp.id = sp.guardian_id;

-- 6. Cadastro completo: aluno + responsável financeiro + responsável pedagógico
create or replace function public.create_student_full(
  org uuid,
  student_name text,
  student_birth date,
  student_grade text,
  fin_name text,
  fin_cpf text,
  fin_phone text,
  fin_email text,
  fin_address text,
  same_person boolean,
  ped_name text,
  ped_cpf text,
  ped_phone text,
  ped_email text,
  ped_address text
) returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_fin uuid;
  v_ped uuid;
  v_stu uuid;
begin
  if not public.is_member(org) then
    raise exception 'sem permissao neste reforco';
  end if;
  if fin_cpf is null or fin_cpf !~ '^[0-9]{11}$' then
    raise exception 'cpf invalido';
  end if;

  insert into public.guardians (organization_id, full_name, cpf, phone, email, address)
  values (org, trim(fin_name), fin_cpf, nullif(trim(fin_phone), ''),
          nullif(trim(fin_email), ''), nullif(trim(fin_address), ''))
  returning id into v_fin;

  insert into public.students (organization_id, full_name, birth_date, grade)
  values (org, trim(student_name), student_birth, nullif(trim(student_grade), ''))
  returning id into v_stu;

  insert into public.student_guardians (organization_id, student_id, guardian_id, role)
  values (org, v_stu, v_fin, 'financial');

  if same_person then
    v_ped := v_fin;
  else
    if char_length(trim(coalesce(ped_name, ''))) < 2 then
      raise exception 'responsavel pedagogico sem nome';
    end if;
    if coalesce(ped_cpf, '') <> '' and ped_cpf !~ '^[0-9]{11}$' then
      raise exception 'cpf invalido';
    end if;
    insert into public.guardians (organization_id, full_name, cpf, phone, email, address)
    values (org, trim(ped_name), nullif(ped_cpf, ''), nullif(trim(ped_phone), ''),
            nullif(trim(ped_email), ''), nullif(trim(ped_address), ''))
    returning id into v_ped;
  end if;

  insert into public.student_guardians (organization_id, student_id, guardian_id, role)
  values (org, v_stu, v_ped, 'pedagogical');

  return v_stu;
end;
$$;

-- 7. Definir ou trocar o responsável pedagógico de um aluno que já existe
create or replace function public.set_pedagogical_guardian(
  org uuid,
  p_student uuid,
  same_person boolean,
  g_name text,
  g_cpf text,
  g_phone text,
  g_email text,
  g_address text
) returns void
language plpgsql
set search_path = public
as $$
declare
  v_fin uuid;
  v_atual uuid;
  v_novo uuid;
begin
  if not public.is_member(org) then
    raise exception 'sem permissao neste reforco';
  end if;

  select guardian_id into v_fin from public.student_guardians
  where student_id = p_student and organization_id = org and role = 'financial';

  select guardian_id into v_atual from public.student_guardians
  where student_id = p_student and organization_id = org and role = 'pedagogical';

  if same_person then
    if v_fin is null then
      raise exception 'aluno sem responsavel financeiro';
    end if;
    if v_atual is distinct from v_fin then
      delete from public.student_guardians
      where student_id = p_student and organization_id = org and role = 'pedagogical';

      insert into public.student_guardians (organization_id, student_id, guardian_id, role)
      values (org, p_student, v_fin, 'pedagogical');

      -- Remove o responsável antigo se ele não estiver mais ligado a ninguém.
      if v_atual is not null
         and not exists (select 1 from public.student_guardians where guardian_id = v_atual) then
        delete from public.guardians where id = v_atual and organization_id = org;
      end if;
    end if;
    return;
  end if;

  if char_length(trim(coalesce(g_name, ''))) < 2 then
    raise exception 'responsavel pedagogico sem nome';
  end if;
  if coalesce(g_cpf, '') <> '' and g_cpf !~ '^[0-9]{11}$' then
    raise exception 'cpf invalido';
  end if;

  if v_atual is null or v_atual = v_fin then
    insert into public.guardians (organization_id, full_name, cpf, phone, email, address)
    values (org, trim(g_name), nullif(g_cpf, ''), nullif(trim(g_phone), ''),
            nullif(trim(g_email), ''), nullif(trim(g_address), ''))
    returning id into v_novo;

    delete from public.student_guardians
    where student_id = p_student and organization_id = org and role = 'pedagogical';

    insert into public.student_guardians (organization_id, student_id, guardian_id, role)
    values (org, p_student, v_novo, 'pedagogical');
  else
    update public.guardians
    set full_name = trim(g_name),
        cpf = nullif(g_cpf, ''),
        phone = nullif(trim(g_phone), ''),
        email = nullif(trim(g_email), ''),
        address = nullif(trim(g_address), '')
    where id = v_atual and organization_id = org;
  end if;
end;
$$;

revoke all on function public.create_student_full(uuid, text, date, text, text, text, text, text, text, boolean, text, text, text, text, text) from public, anon;
grant execute on function public.create_student_full(uuid, text, date, text, text, text, text, text, text, boolean, text, text, text, text, text) to authenticated;

revoke all on function public.set_pedagogical_guardian(uuid, uuid, boolean, text, text, text, text, text) from public, anon;
grant execute on function public.set_pedagogical_guardian(uuid, uuid, boolean, text, text, text, text, text) to authenticated;

-- 8. Fotos dos alunos: bucket PRIVADO, só a equipe do reforço acessa.
--    O primeiro nível da pasta é o código do reforço: <reforco>/<aluno>.jpg
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('student-photos', 'student-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

create or replace function public.photo_org_ok(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  org uuid;
begin
  begin
    org := ((storage.foldername(object_name))[1])::uuid;
  exception when others then
    return false;
  end;
  return public.is_member(org);
end;
$$;

revoke all on function public.photo_org_ok(text) from public, anon;
grant execute on function public.photo_org_ok(text) to authenticated;

create policy "equipe ve fotos" on storage.objects
  for select to authenticated
  using (bucket_id = 'student-photos' and public.photo_org_ok(name));

create policy "equipe envia fotos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'student-photos' and public.photo_org_ok(name));

create policy "equipe atualiza fotos" on storage.objects
  for update to authenticated
  using (bucket_id = 'student-photos' and public.photo_org_ok(name))
  with check (bucket_id = 'student-photos' and public.photo_org_ok(name));

create policy "equipe apaga fotos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'student-photos' and public.photo_org_ok(name));
