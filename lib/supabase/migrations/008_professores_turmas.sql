-- =====================================================================
-- 008: professores, turmas e área do professor
-- Rode UMA ÚNICA VEZ no SQL Editor do projeto correto do Supabase.
-- O script roda inteiro ou não grava nada.
--
-- O professor é um papel próprio: NÃO entra em "memberships". Por isso
-- ele nunca herda o acesso total da equipe (financeiro incluído).
-- =====================================================================

-- 1. Professores
create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, organization_id)
);

alter table public.teachers enable row level security;

create policy "equipe gerencia professores" on public.teachers
  for all using (public.is_member(organization_id))
  with check (public.is_member(organization_id));

-- 2. Turmas (cada uma com um professor, dias da semana e horário)
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  teacher_id uuid not null,
  name text not null check (char_length(trim(name)) between 2 and 80),
  weekdays smallint[] not null default '{}'
    check (weekdays <@ array[1,2,3,4,5,6,7]::smallint[]),
  start_time time,
  end_time time,
  created_at timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (teacher_id, organization_id)
    references public.teachers (id, organization_id),
  check (start_time is null or end_time is null or end_time > start_time)
);

create index classes_teacher_idx on public.classes (teacher_id);

alter table public.classes enable row level security;

create policy "equipe gerencia turmas" on public.classes
  for all using (public.is_member(organization_id))
  with check (public.is_member(organization_id));

-- 3. Cada aluno pertence a uma única turma (ou a nenhuma)
alter table public.students add column class_id uuid;
alter table public.students
  add constraint students_class_fk
  foreign key (class_id, organization_id)
  references public.classes (id, organization_id);
create index students_class_idx on public.students (class_id);

-- 4. Relatórios: quem escreveu (o professor só cria e edita rascunhos)
alter table public.student_reports
  add column created_by uuid default auth.uid() references auth.users(id) on delete set null,
  add column author_role text not null default 'staff'
    check (author_role in ('staff', 'teacher'));

-- 5. Acesso do professor: vínculo com a conta e convites (mesmo modelo dos pais)
create table public.teacher_links (
  user_id uuid not null references auth.users(id) on delete cascade,
  teacher_id uuid not null,
  organization_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, teacher_id),
  foreign key (teacher_id, organization_id)
    references public.teachers (id, organization_id) on delete cascade
);

alter table public.teacher_links enable row level security;

create policy "equipe ve acessos de professores" on public.teacher_links
  for select using (public.is_member(organization_id));
create policy "equipe remove acessos de professores" on public.teacher_links
  for delete using (public.is_member(organization_id));
create policy "professor ve o proprio acesso" on public.teacher_links
  for select using (user_id = auth.uid());

create table public.teacher_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  teacher_id uuid not null,
  token_hash text not null unique,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '14 days'),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  foreign key (teacher_id, organization_id)
    references public.teachers (id, organization_id) on delete cascade
);

alter table public.teacher_invites enable row level security;

create policy "equipe ve convites de professores" on public.teacher_invites
  for select using (public.is_member(organization_id));

-- 6. Funções de apoio
create or replace function public.my_teacher_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select l.teacher_id
  from public.teacher_links l
  join public.teachers t on t.id = l.teacher_id and t.active
  where l.user_id = auth.uid();
$$;

create or replace function public.is_teacher_of_student(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.students s
    join public.classes c on c.id = s.class_id
    where s.id = p_student
      and c.teacher_id in (select public.my_teacher_ids())
  );
$$;

create or replace function public.is_teacher_in_org(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.teachers t
    where t.organization_id = p_org
      and t.id in (select public.my_teacher_ids())
  );
$$;

create or replace function public.is_guardian_of_class(p_class uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.students s
    where s.class_id = p_class and public.is_guardian_of(s.id)
  );
$$;

-- Quem é a pessoa logada: equipe (gestor), professor, responsável ou ninguém.
create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists (select 1 from public.memberships where user_id = auth.uid()) then 'staff'
    when exists (select 1 from public.my_teacher_ids() t(id)) then 'teacher'
    when exists (select 1 from public.guardian_links where user_id = auth.uid()) then 'guardian'
    else 'none'
  end;
$$;

-- 7. Convites de professor: criar (gestor), consultar e aceitar (professor)
create or replace function public.create_teacher_invite(p_teacher uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_token text;
begin
  select organization_id into v_org from public.teachers where id = p_teacher;
  if v_org is null or not public.is_member(v_org) then
    raise exception 'sem permissao';
  end if;

  delete from public.teacher_invites
  where teacher_id = p_teacher and accepted_at is null;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  insert into public.teacher_invites (organization_id, teacher_id, token_hash, created_by)
  values (v_org, p_teacher, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), auth.uid());

  return v_token;
end;
$$;

create or replace function public.teacher_invite_info(p_token text)
returns table (teacher_name text, organization_name text)
language sql
stable
security definer
set search_path = public
as $$
  select t.full_name, o.name
  from public.teacher_invites i
  join public.teachers t on t.id = i.teacher_id
  join public.organizations o on o.id = i.organization_id
  where i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    and i.accepted_at is null
    and i.expires_at > now()
    and t.active;
$$;

create or replace function public.accept_teacher_invite(p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.teacher_invites%rowtype;
begin
  if auth.uid() is null then
    raise exception 'nao autenticado';
  end if;

  select * into v_inv
  from public.teacher_invites
  where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    and accepted_at is null
    and expires_at > now()
  for update;

  if not found then
    raise exception 'convite invalido ou expirado';
  end if;

  insert into public.teacher_links (user_id, teacher_id, organization_id)
  values (auth.uid(), v_inv.teacher_id, v_inv.organization_id)
  on conflict do nothing;

  update public.teacher_invites
  set accepted_at = now(), accepted_by = auth.uid()
  where id = v_inv.id;
end;
$$;

create or replace function public.teacher_has_access(p_teacher uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.teacher_links l
    join public.teachers t on t.id = l.teacher_id
    where l.teacher_id = p_teacher
      and public.is_member(t.organization_id)
  );
$$;

create or replace function public.revoke_teacher_access(p_teacher uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.teachers where id = p_teacher;
  if v_org is null or not public.is_member(v_org) then
    raise exception 'sem permissao';
  end if;

  delete from public.teacher_invites
  where teacher_id = p_teacher and accepted_at is null;
  delete from public.teacher_links where teacher_id = p_teacher;
end;
$$;

-- 8. Operações do professor que não podem ser abertas por política de tabela
--    (só certos campos; o professor nunca mexe em foto, turma, matrícula ou status).
create or replace function public.teacher_update_student_data(
  p_student uuid,
  p_name text,
  p_birth date,
  p_grade text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_teacher_of_student(p_student) then
    raise exception 'sem permissao';
  end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'nome invalido';
  end if;

  update public.students
  set full_name = trim(p_name),
      birth_date = p_birth,
      grade = nullif(trim(coalesce(p_grade, '')), '')
  where id = p_student;
end;
$$;

create or replace function public.teacher_update_student_classes(
  p_student uuid,
  p_type text,
  p_weekdays smallint[],
  p_start time,
  p_end time
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_teacher_of_student(p_student) then
    raise exception 'sem permissao';
  end if;
  if p_type is not null and p_type not in ('group', 'individual') then
    raise exception 'tipo invalido';
  end if;

  update public.students
  set class_type = p_type,
      weekdays = coalesce(p_weekdays, '{}'),
      start_time = p_start,
      end_time = p_end
  where id = p_student;
end;
$$;

-- O professor vê só o NOME dos responsáveis (nunca CPF, telefone, e-mail ou endereço).
create or replace function public.teacher_student_guardians(p_student uuid)
returns table (role text, full_name text)
language sql
stable
security definer
set search_path = public
as $$
  select sg.role, g.full_name
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id
  where sg.student_id = p_student
    and public.is_teacher_of_student(p_student);
$$;

-- 9. Permissões de execução
revoke all on function public.my_teacher_ids() from public, anon;
revoke all on function public.is_teacher_of_student(uuid) from public, anon;
revoke all on function public.is_teacher_in_org(uuid) from public, anon;
revoke all on function public.is_guardian_of_class(uuid) from public, anon;
revoke all on function public.my_role() from public, anon;
revoke all on function public.create_teacher_invite(uuid) from public, anon;
revoke all on function public.accept_teacher_invite(text) from public, anon;
revoke all on function public.teacher_has_access(uuid) from public, anon;
revoke all on function public.revoke_teacher_access(uuid) from public, anon;
revoke all on function public.teacher_update_student_data(uuid, text, date, text) from public, anon;
revoke all on function public.teacher_update_student_classes(uuid, text, smallint[], time, time) from public, anon;
revoke all on function public.teacher_student_guardians(uuid) from public, anon;
revoke all on function public.teacher_invite_info(text) from public;

grant execute on function public.my_teacher_ids() to authenticated;
grant execute on function public.is_teacher_of_student(uuid) to authenticated;
grant execute on function public.is_teacher_in_org(uuid) to authenticated;
grant execute on function public.is_guardian_of_class(uuid) to authenticated;
grant execute on function public.my_role() to authenticated;
grant execute on function public.create_teacher_invite(uuid) to authenticated;
grant execute on function public.accept_teacher_invite(text) to authenticated;
grant execute on function public.teacher_has_access(uuid) to authenticated;
grant execute on function public.revoke_teacher_access(uuid) to authenticated;
grant execute on function public.teacher_update_student_data(uuid, text, date, text) to authenticated;
grant execute on function public.teacher_update_student_classes(uuid, text, smallint[], time, time) to authenticated;
grant execute on function public.teacher_student_guardians(uuid) to authenticated;
-- O link de convite é aberto por quem ainda não tem conta.
grant execute on function public.teacher_invite_info(text) to anon, authenticated;

-- 10. O que o PROFESSOR pode ver e fazer (somente alunos das suas turmas).
--     Não há nenhuma regra para financeiro: planos, matrículas e cobranças
--     continuam invisíveis para ele.
create policy "professor ve o reforco" on public.organizations
  for select using (public.is_teacher_in_org(id));

create policy "professor ve o proprio cadastro" on public.teachers
  for select using (id in (select public.my_teacher_ids()));

create policy "professor ve suas turmas" on public.classes
  for select using (teacher_id in (select public.my_teacher_ids()));

create policy "professor ve seus alunos" on public.students
  for select using (public.is_teacher_of_student(id));

create policy "professor ve dificuldades" on public.student_difficulties
  for select using (public.is_teacher_of_student(student_id));

create policy "professor registra dificuldades" on public.student_difficulties
  for insert with check (public.is_teacher_of_student(student_id));

create policy "professor ve relatorios" on public.student_reports
  for select using (public.is_teacher_of_student(student_id));

-- O professor só cria rascunhos (quem publica é o gestor)...
create policy "professor cria rascunhos" on public.student_reports
  for insert with check (
    public.is_teacher_of_student(student_id)
    and status = 'draft'
    and published_at is null
    and author_role = 'teacher'
    and created_by = auth.uid()
  );

-- ...e só edita ou apaga os próprios rascunhos que ainda não foram publicados.
create policy "professor edita os proprios rascunhos" on public.student_reports
  for update
  using (
    public.is_teacher_of_student(student_id)
    and status = 'draft'
    and created_by = auth.uid()
  )
  with check (
    public.is_teacher_of_student(student_id)
    and status = 'draft'
    and published_at is null
    and author_role = 'teacher'
    and created_by = auth.uid()
  );

create policy "professor apaga os proprios rascunhos" on public.student_reports
  for delete using (
    public.is_teacher_of_student(student_id)
    and status = 'draft'
    and created_by = auth.uid()
  );

-- Documentos: só ver e baixar.
create policy "professor ve documentos" on public.student_documents
  for select using (public.is_teacher_of_student(student_id));

create or replace function public.teacher_doc_access(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  org uuid;
  stu uuid;
begin
  begin
    org := ((storage.foldername(object_name))[1])::uuid;
    stu := ((storage.foldername(object_name))[2])::uuid;
  exception when others then
    return false;
  end;

  return exists (
           select 1 from public.students s
           where s.id = stu and s.organization_id = org
         )
         and public.is_teacher_of_student(stu);
end;
$$;

revoke all on function public.teacher_doc_access(text) from public, anon;
grant execute on function public.teacher_doc_access(text) to authenticated;

create policy "professores veem arquivos" on storage.objects
  for select to authenticated
  using (bucket_id = 'student-documents' and public.teacher_doc_access(name));

-- A foto de perfil continua só da equipe: o bucket 'student-photos' não tem
-- nenhuma regra para professores.

-- 11. Os responsáveis veem a turma do filho (dias e horário)
create policy "responsavel ve a turma do filho" on public.classes
  for select using (public.is_guardian_of_class(id));
