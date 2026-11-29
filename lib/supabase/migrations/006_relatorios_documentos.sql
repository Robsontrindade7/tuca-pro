-- =====================================================================
-- 006: relatórios do aluno e documentos
-- Rode UMA ÚNICA VEZ no SQL Editor do projeto correto do Supabase.
-- O script roda inteiro ou não grava nada.
-- =====================================================================

-- 1. Relatórios: um por período, com rascunho e publicação.
--    Os pais (etapa seguinte) só poderão ver os publicados.
create table public.student_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  student_id uuid not null,
  title text not null check (char_length(trim(title)) between 2 and 120),
  period text check (period is null or char_length(period) <= 60),
  body text not null check (char_length(trim(body)) >= 2 and char_length(body) <= 8000),
  report_date date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (student_id, organization_id)
    references public.students (id, organization_id) on delete cascade,
  check ((status = 'published') = (published_at is not null))
);

create index student_reports_student_idx
  on public.student_reports (student_id, report_date desc);

alter table public.student_reports enable row level security;

create policy "membros gerenciam relatorios" on public.student_reports
  for all using (public.is_member(organization_id))
  with check (public.is_member(organization_id));

-- 2. Documentos: fotos, boletim escolar e outros arquivos.
--    Equipe e responsáveis enviam; todos do aluno veem (os pais entram na etapa seguinte).
create table public.student_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  student_id uuid not null,
  category text not null default 'other'
    check (category in ('photo', 'school_report', 'other')),
  file_name text not null check (char_length(file_name) between 1 and 200),
  storage_path text not null unique,
  mime_type text not null,
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by_role text not null default 'staff'
    check (uploaded_by_role in ('staff', 'guardian')),
  uploaded_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (student_id, organization_id)
    references public.students (id, organization_id) on delete cascade
);

create index student_documents_student_idx
  on public.student_documents (student_id, created_at desc);

alter table public.student_documents enable row level security;

create policy "membros gerenciam documentos" on public.student_documents
  for all using (public.is_member(organization_id))
  with check (public.is_member(organization_id));

-- 3. Armazenamento PRIVADO dos documentos (até 10 MB cada).
--    Caminho: <reforco>/<aluno>/<arquivo>. As imagens são convertidas para JPEG
--    no navegador antes do envio, por isso só image/jpeg é aceito.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-documents',
  'student-documents',
  false,
  10485760,
  array[
    'image/jpeg',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do nothing;

-- Reaproveita a função da migração 005: confere se o primeiro nível do caminho
-- é um reforço do qual o usuário faz parte.
create policy "equipe ve documentos" on storage.objects
  for select to authenticated
  using (bucket_id = 'student-documents' and public.photo_org_ok(name));

create policy "equipe envia documentos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'student-documents' and public.photo_org_ok(name));

create policy "equipe atualiza documentos" on storage.objects
  for update to authenticated
  using (bucket_id = 'student-documents' and public.photo_org_ok(name))
  with check (bucket_id = 'student-documents' and public.photo_org_ok(name));

create policy "equipe apaga documentos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'student-documents' and public.photo_org_ok(name));
