-- =====================================================================
-- 007: área dos pais (convite, acesso e regras de leitura)
-- Rode UMA ÚNICA VEZ no SQL Editor do projeto correto do Supabase.
-- O script roda inteiro ou não grava nada.
-- =====================================================================

-- 1. Vínculo entre a conta de login e o cadastro do responsável
create table public.guardian_links (
  user_id uuid not null references auth.users(id) on delete cascade,
  guardian_id uuid not null,
  organization_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, guardian_id),
  foreign key (guardian_id, organization_id)
    references public.guardians (id, organization_id) on delete cascade
);

create index guardian_links_org_idx on public.guardian_links (organization_id);

alter table public.guardian_links enable row level security;

create policy "equipe ve acessos" on public.guardian_links
  for select using (public.is_member(organization_id));

create policy "equipe remove acessos" on public.guardian_links
  for delete using (public.is_member(organization_id));

create policy "usuario ve o proprio acesso" on public.guardian_links
  for select using (user_id = auth.uid());

-- 2. Convites: guardamos só o "carimbo" (hash) do link, nunca o link em si.
create table public.guardian_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  guardian_id uuid not null,
  token_hash text not null unique,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '14 days'),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  foreign key (guardian_id, organization_id)
    references public.guardians (id, organization_id) on delete cascade
);

alter table public.guardian_invites enable row level security;

create policy "equipe ve convites" on public.guardian_invites
  for select using (public.is_member(organization_id));

-- 3. Quem é a pessoa logada? (equipe, responsável ou ninguém ainda)
create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists (select 1 from public.memberships where user_id = auth.uid()) then 'staff'
    when exists (select 1 from public.guardian_links where user_id = auth.uid()) then 'guardian'
    else 'none'
  end;
$$;

-- Cadastros de responsável que pertencem a quem está logado.
-- Mesmo CPF no mesmo reforço = mesma pessoa (junta os filhos em um acesso só).
create or replace function public.my_guardian_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select g.id
  from public.guardians g
  where g.id in (select guardian_id from public.guardian_links where user_id = auth.uid())
     or exists (
       select 1
       from public.guardian_links l
       join public.guardians linked on linked.id = l.guardian_id
       where l.user_id = auth.uid()
         and linked.cpf is not null
         and linked.cpf = g.cpf
         and linked.organization_id = g.organization_id
     );
$$;

create or replace function public.is_guardian_of(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.student_guardians sg
    where sg.student_id = p_student
      and sg.guardian_id in (select public.my_guardian_ids())
  );
$$;

create or replace function public.is_financial_guardian_of(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.student_guardians sg
    where sg.student_id = p_student
      and sg.role = 'financial'
      and sg.guardian_id in (select public.my_guardian_ids())
  );
$$;

create or replace function public.is_financial_guardian_of_subscription(p_sub uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.subscriptions s
    join public.student_guardians sg
      on sg.student_id = s.student_id and sg.role = 'financial'
    where s.id = p_sub
      and sg.guardian_id in (select public.my_guardian_ids())
  );
$$;

create or replace function public.is_guardian_in_org(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.guardians g
    where g.organization_id = p_org
      and g.id in (select public.my_guardian_ids())
  );
$$;

-- 4. Convites: criar (equipe), consultar e aceitar (responsável)
create or replace function public.create_guardian_invite(p_guardian uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_token text;
begin
  select organization_id into v_org from public.guardians where id = p_guardian;
  if v_org is null or not public.is_member(v_org) then
    raise exception 'sem permissao';
  end if;

  -- Gerar um link novo invalida o anterior que ainda não foi usado.
  delete from public.guardian_invites
  where guardian_id = p_guardian and accepted_at is null;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  insert into public.guardian_invites (organization_id, guardian_id, token_hash, created_by)
  values (v_org, p_guardian, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), auth.uid());

  return v_token;
end;
$$;

create or replace function public.invite_info(p_token text)
returns table (guardian_name text, organization_name text)
language sql
stable
security definer
set search_path = public
as $$
  select g.full_name, o.name
  from public.guardian_invites i
  join public.guardians g on g.id = i.guardian_id
  join public.organizations o on o.id = i.organization_id
  where i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    and i.accepted_at is null
    and i.expires_at > now();
$$;

create or replace function public.accept_invite(p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.guardian_invites%rowtype;
begin
  if auth.uid() is null then
    raise exception 'nao autenticado';
  end if;

  select * into v_inv
  from public.guardian_invites
  where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    and accepted_at is null
    and expires_at > now()
  for update;

  if not found then
    raise exception 'convite invalido ou expirado';
  end if;

  insert into public.guardian_links (user_id, guardian_id, organization_id)
  values (auth.uid(), v_inv.guardian_id, v_inv.organization_id)
  on conflict do nothing;

  update public.guardian_invites
  set accepted_at = now(), accepted_by = auth.uid()
  where id = v_inv.id;
end;
$$;

-- A equipe vê se o responsável já tem acesso (direto ou pelo mesmo CPF).
create or replace function public.guardian_has_access(p_guardian uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.guardians g
    join public.guardian_links l on l.organization_id = g.organization_id
    join public.guardians lg on lg.id = l.guardian_id
    where g.id = p_guardian
      and public.is_member(g.organization_id)
      and (l.guardian_id = g.id or (lg.cpf is not null and lg.cpf = g.cpf))
  );
$$;

-- Remove o acesso da pessoa (e todos os cadastros com o mesmo CPF).
create or replace function public.revoke_guardian_access(p_guardian uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_cpf text;
begin
  select organization_id, cpf into v_org, v_cpf
  from public.guardians where id = p_guardian;

  if v_org is null or not public.is_member(v_org) then
    raise exception 'sem permissao';
  end if;

  delete from public.guardian_invites
  where guardian_id = p_guardian and accepted_at is null;

  delete from public.guardian_links l
  using public.guardians g
  where l.guardian_id = g.id
    and g.organization_id = v_org
    and (g.id = p_guardian or (v_cpf is not null and g.cpf = v_cpf));
end;
$$;

-- 5. Permissões de execução
revoke all on function public.my_role() from public, anon;
revoke all on function public.my_guardian_ids() from public, anon;
revoke all on function public.is_guardian_of(uuid) from public, anon;
revoke all on function public.is_financial_guardian_of(uuid) from public, anon;
revoke all on function public.is_financial_guardian_of_subscription(uuid) from public, anon;
revoke all on function public.is_guardian_in_org(uuid) from public, anon;
revoke all on function public.create_guardian_invite(uuid) from public, anon;
revoke all on function public.accept_invite(text) from public, anon;
revoke all on function public.guardian_has_access(uuid) from public, anon;
revoke all on function public.revoke_guardian_access(uuid) from public, anon;
revoke all on function public.invite_info(text) from public;

grant execute on function public.my_role() to authenticated;
grant execute on function public.my_guardian_ids() to authenticated;
grant execute on function public.is_guardian_of(uuid) to authenticated;
grant execute on function public.is_financial_guardian_of(uuid) to authenticated;
grant execute on function public.is_financial_guardian_of_subscription(uuid) to authenticated;
grant execute on function public.is_guardian_in_org(uuid) to authenticated;
grant execute on function public.create_guardian_invite(uuid) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.guardian_has_access(uuid) to authenticated;
grant execute on function public.revoke_guardian_access(uuid) to authenticated;
-- O link de convite é aberto por quem ainda não tem conta.
grant execute on function public.invite_info(text) to anon, authenticated;

-- 6. O que o responsável pode LER (somente os próprios filhos)
create policy "responsavel ve o proprio cadastro" on public.guardians
  for select using (id in (select public.my_guardian_ids()));

create policy "responsavel ve seus vinculos" on public.student_guardians
  for select using (guardian_id in (select public.my_guardian_ids()));

create policy "responsavel ve o reforco" on public.organizations
  for select using (public.is_guardian_in_org(id));

create policy "responsavel ve seus alunos" on public.students
  for select using (public.is_guardian_of(id));

create policy "responsavel ve dificuldades" on public.student_difficulties
  for select using (public.is_guardian_of(student_id));

-- Só relatórios publicados.
create policy "responsavel ve relatorios publicados" on public.student_reports
  for select using (status = 'published' and public.is_guardian_of(student_id));

-- Plano e pagamentos: somente o responsável FINANCEIRO.
create policy "responsavel financeiro ve matriculas" on public.subscriptions
  for select using (public.is_financial_guardian_of(student_id));

create policy "responsavel financeiro ve cobrancas" on public.charges
  for select using (public.is_financial_guardian_of_subscription(subscription_id));

-- Documentos: o responsável vê todos os do filho, envia e apaga só os próprios.
create policy "responsavel ve documentos" on public.student_documents
  for select using (public.is_guardian_of(student_id));

create policy "responsavel envia documentos" on public.student_documents
  for insert with check (
    public.is_guardian_of(student_id)
    and uploaded_by_role = 'guardian'
    and uploaded_by = auth.uid()
  );

create policy "responsavel apaga os proprios documentos" on public.student_documents
  for delete using (
    public.is_guardian_of(student_id)
    and uploaded_by_role = 'guardian'
    and uploaded_by = auth.uid()
  );

-- 7. Armazenamento dos documentos: caminho <reforco>/<aluno>/<arquivo>
create or replace function public.guardian_doc_access(object_name text)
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
         and public.is_guardian_of(stu);
end;
$$;

revoke all on function public.guardian_doc_access(text) from public, anon;
grant execute on function public.guardian_doc_access(text) to authenticated;

create policy "responsaveis veem arquivos" on storage.objects
  for select to authenticated
  using (bucket_id = 'student-documents' and public.guardian_doc_access(name));

create policy "responsaveis enviam arquivos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'student-documents' and public.guardian_doc_access(name));

create policy "responsaveis apagam os proprios arquivos" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'student-documents'
    and public.guardian_doc_access(name)
    and owner_id = (select auth.uid())::text
  );
