import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { DATA, dataBR, hojeSP, UUID } from "@/lib/format";
import { Aviso, Avatar, Sucesso } from "@/app/painel/ui";

export const instant = false;

type Supa = Awaited<ReturnType<typeof createClient>>;
type Aba = "dados" | "aulas" | "dificuldades" | "relatorios" | "documentos";

const ABAS: { id: Aba; rotulo: string }[] = [
  { id: "dados", rotulo: "Dados" },
  { id: "aulas", rotulo: "Aulas" },
  { id: "dificuldades", rotulo: "Dificuldades" },
  { id: "relatorios", rotulo: "Relatórios" },
  { id: "documentos", rotulo: "Documentos" },
];

const DIAS = [
  { n: 1, r: "Seg" },
  { n: 2, r: "Ter" },
  { n: 3, r: "Qua" },
  { n: 4, r: "Qui" },
  { n: 5, r: "Sex" },
  { n: 6, r: "Sáb" },
  { n: 7, r: "Dom" },
];

const NIVEIS: Record<string, { rotulo: string; classe: string }> = {
  strong: { rotulo: "Forte", classe: "badge-bad" },
  moderate: { rotulo: "Moderada", classe: "bg-brand-soft text-ink" },
  mild: { rotulo: "Leve", classe: "badge-neutral" },
  overcome: { rotulo: "Superada", classe: "badge-ok" },
};

const MATERIAS = [
  "Português",
  "Matemática",
  "Leitura",
  "Escrita",
  "Ciências",
  "História",
  "Geografia",
  "Inglês",
];

const CATEGORIAS: Record<string, string> = {
  photo: "Foto do aluno",
  school_report: "Boletim ou relatório escolar",
  other: "Outro",
};

const ERROS: Record<string, string> = {
  nome: "Informe o nome completo.",
  data: "A data informada não é válida.",
  tipo: "Escolha o tipo de aula.",
  horario: "Informe o horário de início e de fim, e o fim deve ser depois do início.",
  materia: "Informe a matéria (pelo menos 2 letras).",
  nivel: "Escolha o nível da dificuldade.",
  titulo: "Informe um título com pelo menos 2 letras.",
  texto: "Escreva o texto do relatório (até 8.000 caracteres).",
  salvar: "Não foi possível salvar. Confira os dados e tente de novo.",
};

const PILULA =
  "inline-flex min-w-14 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-bold text-ink-soft transition peer-checked:border-brand-strong peer-checked:bg-brand peer-checked:text-ink peer-focus-visible:ring-4 peer-focus-visible:ring-brand/40";

function destino(aluno: string, aba: Aba, extra?: string) {
  return `/professor/aluno/${aluno}?aba=${aba}${extra ? `&${extra}` : ""}`;
}

async function contexto() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

function texto(formData: FormData, campo: string) {
  return String(formData.get(campo) ?? "").trim();
}

function alunoDoForm(formData: FormData) {
  const id = texto(formData, "aluno");
  if (!UUID.test(id)) redirect("/professor");
  return id;
}

async function organizacaoDoAluno(supabase: Supa, aluno: string) {
  const { data } = await supabase
    .from("students")
    .select("organization_id")
    .eq("id", aluno)
    .maybeSingle();
  if (!data) redirect("/professor");
  return data.organization_id as string;
}

// Todas as ações abaixo passam pelo banco, que só permite alunos da turma do professor.

async function salvarDados(formData: FormData) {
  "use server";
  const { supabase } = await contexto();
  const aluno = alunoDoForm(formData);

  const nome = texto(formData, "nome");
  const nascimento = texto(formData, "nascimento");
  const serie = texto(formData, "serie");
  if (nome.length < 2) redirect(destino(aluno, "dados", "erro=nome"));
  if (nascimento && !DATA.test(nascimento)) redirect(destino(aluno, "dados", "erro=data"));

  const { error } = await supabase.rpc("teacher_update_student_data", {
    p_student: aluno,
    p_name: nome,
    p_birth: nascimento || null,
    p_grade: serie || null,
  });
  redirect(destino(aluno, "dados", error ? "erro=salvar" : "ok=1"));
}

async function salvarAulas(formData: FormData) {
  "use server";
  const { supabase } = await contexto();
  const aluno = alunoDoForm(formData);

  const tipo = texto(formData, "tipo");
  if (tipo !== "" && tipo !== "group" && tipo !== "individual") {
    redirect(destino(aluno, "aulas", "erro=tipo"));
  }

  const dias = [
    ...new Set(
      formData
        .getAll("dias")
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7)
    ),
  ].sort((a, b) => a - b);

  const hora = /^\d{2}:\d{2}$/;
  const inicio = texto(formData, "inicio");
  const fim = texto(formData, "fim");
  if ((inicio && !hora.test(inicio)) || (fim && !hora.test(fim))) {
    redirect(destino(aluno, "aulas", "erro=horario"));
  }
  if ((inicio && !fim) || (!inicio && fim) || (inicio && fim && fim <= inicio)) {
    redirect(destino(aluno, "aulas", "erro=horario"));
  }

  const { error } = await supabase.rpc("teacher_update_student_classes", {
    p_student: aluno,
    p_type: tipo || null,
    p_weekdays: dias,
    p_start: inicio || null,
    p_end: fim || null,
  });
  redirect(destino(aluno, "aulas", error ? "erro=salvar" : "ok=1"));
}

async function registrarDificuldade(formData: FormData) {
  "use server";
  const { supabase } = await contexto();
  const aluno = alunoDoForm(formData);
  const organizacao = await organizacaoDoAluno(supabase, aluno);

  const materia = texto(formData, "materia");
  const nivel = texto(formData, "nivel");
  const observacao = texto(formData, "observacao").slice(0, 500);
  if (materia.length < 2 || materia.length > 60) {
    redirect(destino(aluno, "dificuldades", "erro=materia"));
  }
  if (!(nivel in NIVEIS)) redirect(destino(aluno, "dificuldades", "erro=nivel"));

  const { error } = await supabase.from("student_difficulties").insert({
    organization_id: organizacao,
    student_id: aluno,
    subject: materia,
    level: nivel,
    note: observacao || null,
  });
  redirect(destino(aluno, "dificuldades", error ? "erro=salvar" : "ok=1"));
}

// O professor só salva rascunhos; quem publica é o gestor.
async function salvarRelatorio(formData: FormData) {
  "use server";
  const { supabase, user } = await contexto();
  const aluno = alunoDoForm(formData);

  const id = texto(formData, "id");
  const titulo = texto(formData, "titulo");
  const periodo = texto(formData, "periodo").slice(0, 60);
  const data = texto(formData, "data");
  const corpo = texto(formData, "corpo");

  if (titulo.length < 2 || titulo.length > 120) redirect(destino(aluno, "relatorios", "erro=titulo"));
  if (corpo.length < 2 || corpo.length > 8000) redirect(destino(aluno, "relatorios", "erro=texto"));
  if (data && !DATA.test(data)) redirect(destino(aluno, "relatorios", "erro=data"));

  const campos = {
    title: titulo,
    period: periodo || null,
    body: corpo,
    ...(data ? { report_date: data } : {}),
    updated_at: new Date().toISOString(),
  };

  let erro = false;
  if (id) {
    if (!UUID.test(id)) redirect(destino(aluno, "relatorios", "erro=salvar"));
    const { error } = await supabase
      .from("student_reports")
      .update(campos)
      .eq("id", id)
      .eq("student_id", aluno);
    erro = Boolean(error);
  } else {
    const organizacao = await organizacaoDoAluno(supabase, aluno);
    const { error } = await supabase.from("student_reports").insert({
      organization_id: organizacao,
      student_id: aluno,
      ...campos,
      status: "draft",
      published_at: null,
      author_role: "teacher",
      created_by: user.id,
    });
    erro = Boolean(error);
  }

  redirect(destino(aluno, "relatorios", erro ? "erro=salvar" : "ok=1"));
}

async function apagarRelatorio(formData: FormData) {
  "use server";
  const { supabase } = await contexto();
  const aluno = alunoDoForm(formData);

  const id = texto(formData, "id");
  if (!UUID.test(id)) redirect(destino(aluno, "relatorios", "erro=salvar"));

  const { error } = await supabase
    .from("student_reports")
    .delete()
    .eq("id", id)
    .eq("student_id", aluno);
  redirect(destino(aluno, "relatorios", error ? "erro=salvar" : "ok=1"));
}

function tamanho(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

export default async function AlunoProfessor({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string; erro?: string; ok?: string }>;
}) {
  await connection();
  const { id } = await params;
  const { aba: abaParam, erro, ok } = await searchParams;
  if (!UUID.test(id)) redirect("/professor");

  const { supabase, user } = await contexto();

  // Se o aluno não for de uma turma deste professor, o banco não o devolve.
  const { data: aluno } = await supabase
    .from("students")
    .select(
      "id, full_name, birth_date, grade, enrollment_number, class_type, weekdays, start_time, end_time, class_id"
    )
    .eq("id", id)
    .maybeSingle();
  if (!aluno) redirect("/professor");

  const aba: Aba = ABAS.some((a) => a.id === abaParam) ? (abaParam as Aba) : "dados";

  type Responsavel = { role: string; full_name: string };
  type Turma = {
    name: string;
    weekdays: number[] | null;
    start_time: string | null;
    end_time: string | null;
  };
  type Registro = {
    id: string;
    subject: string;
    level: string;
    note: string | null;
    recorded_on: string;
  };
  type Relatorio = {
    id: string;
    title: string;
    period: string | null;
    body: string;
    report_date: string;
    status: string;
    author_role: string;
    created_by: string | null;
  };
  type Documento = {
    id: string;
    category: string;
    file_name: string;
    storage_path: string;
    mime_type: string;
    size_bytes: number;
    uploaded_by_role: string;
    created_at: string;
  };

  // O professor vê só o NOME dos responsáveis.
  let nomesResponsaveis: string[] = [];
  if (aba === "dados") {
    const { data } = await supabase.rpc("teacher_student_guardians", { p_student: id });
    nomesResponsaveis = [
      ...new Set(((data ?? []) as Responsavel[]).map((r) => r.full_name)),
    ];
  }

  let turma: Turma | null = null;
  if (aba === "aulas" && aluno.class_id) {
    const { data } = await supabase
      .from("classes")
      .select("name, weekdays, start_time, end_time")
      .eq("id", aluno.class_id)
      .maybeSingle();
    turma = (data as Turma | null) ?? null;
  }

  const grupos = new Map<string, Registro[]>();
  if (aba === "dificuldades") {
    const { data } = await supabase
      .from("student_difficulties")
      .select("id, subject, level, note, recorded_on")
      .eq("student_id", id)
      .order("recorded_on", { ascending: false })
      .order("created_at", { ascending: false });
    for (const r of (data ?? []) as Registro[]) {
      const chave = r.subject.trim().toLowerCase();
      grupos.set(chave, [...(grupos.get(chave) ?? []), r]);
    }
  }

  let relatorios: Relatorio[] = [];
  if (aba === "relatorios") {
    const { data } = await supabase
      .from("student_reports")
      .select("id, title, period, body, report_date, status, author_role, created_by")
      .eq("student_id", id)
      .order("report_date", { ascending: false })
      .order("created_at", { ascending: false });
    relatorios = (data ?? []) as Relatorio[];
  }

  let documentos: (Documento & { url: string | null; ehImagem: boolean })[] = [];
  if (aba === "documentos") {
    const { data } = await supabase
      .from("student_documents")
      .select("id, category, file_name, storage_path, mime_type, size_bytes, uploaded_by_role, created_at")
      .eq("student_id", id)
      .order("created_at", { ascending: false });
    documentos = await Promise.all(
      ((data ?? []) as Documento[]).map(async (d) => {
        const ehImagem = d.mime_type.startsWith("image/");
        const { data: assinado } = await supabase.storage
          .from("student-documents")
          .createSignedUrl(d.storage_path, 3600, ehImagem ? undefined : { download: d.file_name });
        return { ...d, ehImagem, url: assinado?.signedUrl ?? null };
      })
    );
  }

  const diasMarcados = new Set<number>((aluno.weekdays ?? []) as number[]);

  return (
    <>
      <Link
        href="/professor"
        className="mb-4 inline-block text-sm font-semibold text-ink-soft underline underline-offset-4"
      >
        ← Voltar para as turmas
      </Link>

      <header className="mb-6 flex items-center gap-4">
        <Avatar nome={aluno.full_name} tamanho={56} />
        <div className="min-w-0">
          <h1 className="page-title truncate">{aluno.full_name}</h1>
          <p className="page-lead">
            {aluno.grade ?? "Série não informada"} · Matrícula {aluno.enrollment_number ?? "—"}
          </p>
        </div>
      </header>

      <nav aria-label="Seções" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
        {ABAS.map((a) => (
          <Link
            key={a.id}
            href={destino(id, a.id)}
            aria-current={a.id === aba ? "page" : undefined}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-3 text-sm font-bold transition ${
              a.id === aba
                ? "border-brand-strong text-ink"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {a.rotulo}
          </Link>
        ))}
      </nav>

      {erro && <Aviso>{ERROS[erro] ?? ERROS.salvar}</Aviso>}
      {ok && <Sucesso>Salvo com sucesso.</Sucesso>}

      {/* ---------------------------- DADOS ---------------------------- */}
      {aba === "dados" && (
        <div className="space-y-6">
          <form action={salvarDados} className="card space-y-4">
            <input type="hidden" name="aluno" value={aluno.id} />
            <h2 className="section-title">Aluno</h2>
            <label className="block">
              <span className="label">Nome completo</span>
              <input name="nome" required defaultValue={aluno.full_name} className="field" />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="label">Data de nascimento</span>
                <input
                  name="nascimento"
                  type="date"
                  defaultValue={aluno.birth_date ?? ""}
                  className="field"
                />
              </label>
              <label className="block">
                <span className="label">Série</span>
                <input name="serie" defaultValue={aluno.grade ?? ""} className="field" />
              </label>
            </div>
            <button type="submit" className="btn btn-primary">
              Salvar dados do aluno
            </button>
          </form>

          <section className="card">
            <h2 className="section-title">Responsáveis</h2>
            {nomesResponsaveis.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Nenhum responsável cadastrado.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm font-bold">
                {nomesResponsaveis.map((nome) => (
                  <li key={nome}>{nome}</li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted">
              Os demais dados dos responsáveis ficam só com o gestor.
            </p>
          </section>
        </div>
      )}

      {/* ---------------------------- AULAS ---------------------------- */}
      {aba === "aulas" && (
        <div className="space-y-6">
          {turma && (
            <section className="card space-y-2">
              <h2 className="section-title">Turma: {turma.name}</h2>
              <div className="flex flex-wrap items-center gap-2">
                {DIAS.filter((d) => (turma?.weekdays ?? []).includes(d.n)).map((d) => (
                  <span key={d.n} className="badge bg-brand text-ink">
                    {d.r}
                  </span>
                ))}
                {turma.start_time && turma.end_time && (
                  <span className="text-sm font-bold">
                    {String(turma.start_time).slice(0, 5)} às {String(turma.end_time).slice(0, 5)}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted">
                Os dias e o horário da turma são definidos pelo gestor.
              </p>
            </section>
          )}

          <form action={salvarAulas} className="card max-w-2xl space-y-6">
            <input type="hidden" name="aluno" value={aluno.id} />
            <p className="text-sm text-muted">
              Dias e horário individuais do aluno (valem quando ele não está em uma turma).
            </p>

            <fieldset>
              <legend className="label">Tipo de aula</legend>
              <div className="flex flex-wrap gap-2">
                {[
                  { v: "group", r: "Em grupo" },
                  { v: "individual", r: "Individual" },
                ].map((t) => (
                  <label key={t.v}>
                    <input
                      type="radio"
                      name="tipo"
                      value={t.v}
                      defaultChecked={aluno.class_type === t.v}
                      className="peer sr-only"
                    />
                    <span className={PILULA}>{t.r}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="label">Dias da semana</legend>
              <div className="flex flex-wrap gap-2">
                {DIAS.map((d) => (
                  <label key={d.n}>
                    <input
                      type="checkbox"
                      name="dias"
                      value={d.n}
                      defaultChecked={diasMarcados.has(d.n)}
                      className="peer sr-only"
                    />
                    <span className={PILULA}>{d.r}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="label">Horário de início</span>
                <input
                  name="inicio"
                  type="time"
                  defaultValue={aluno.start_time?.slice(0, 5) ?? ""}
                  className="field"
                />
              </label>
              <label className="block">
                <span className="label">Horário de fim</span>
                <input
                  name="fim"
                  type="time"
                  defaultValue={aluno.end_time?.slice(0, 5) ?? ""}
                  className="field"
                />
              </label>
            </div>

            <button type="submit" className="btn btn-primary">
              Salvar aulas
            </button>
          </form>
        </div>
      )}

      {/* ------------------------- DIFICULDADES ------------------------- */}
      {aba === "dificuldades" && (
        <div className="space-y-6">
          <form action={registrarDificuldade} className="card space-y-4">
            <input type="hidden" name="aluno" value={aluno.id} />
            <h2 className="section-title">Registrar dificuldade</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="label">Matéria</span>
                <input name="materia" list="materias" required className="field" />
                <datalist id="materias">
                  {MATERIAS.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </label>
              <label className="block">
                <span className="label">Nível</span>
                <select name="nivel" required defaultValue="" className="field">
                  <option value="" disabled>
                    Escolha
                  </option>
                  <option value="mild">Leve</option>
                  <option value="moderate">Moderada</option>
                  <option value="strong">Forte</option>
                  <option value="overcome">Superada</option>
                </select>
              </label>
            </div>
            <label className="block">
              <span className="label">Observação</span>
              <textarea name="observacao" rows={3} maxLength={500} className="field" />
            </label>
            <p className="text-xs text-muted">
              Para acompanhar a evolução, registre de novo a mesma matéria quando o nível mudar.
            </p>
            <button type="submit" className="btn btn-primary">
              Registrar
            </button>
          </form>

          {grupos.size === 0 ? (
            <p className="vazio">Nenhuma dificuldade registrada.</p>
          ) : (
            <ul className="lista">
              {[...grupos.values()].map((historico) => {
                const atual = historico[0];
                const nivel = NIVEIS[atual.level];
                return (
                  <li key={atual.id} className="px-4 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold">{atual.subject}</p>
                      <span className={`badge ${nivel?.classe ?? "badge-neutral"}`}>
                        {nivel?.rotulo ?? atual.level}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      Atualizado em {dataBR(atual.recorded_on)}
                    </p>
                    {atual.note && <p className="mt-2 text-sm text-ink-soft">{atual.note}</p>}
                    {historico.length > 1 && (
                      <details className="mt-3">
                        <summary className="cursor-pointer text-sm font-bold text-ink-soft">
                          Histórico ({historico.length} registros)
                        </summary>
                        <ul className="mt-2 space-y-2 border-l-2 border-line pl-4">
                          {historico.map((h) => (
                            <li key={h.id} className="text-sm">
                              <span className="text-muted">{dataBR(h.recorded_on)} · </span>
                              <span className="font-bold">{NIVEIS[h.level]?.rotulo ?? h.level}</span>
                              {h.note && <span className="text-ink-soft"> — {h.note}</span>}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* ------------------------- RELATÓRIOS ------------------------- */}
      {aba === "relatorios" && (
        <div className="space-y-6">
          <details className="card" open={Boolean(erro)}>
            <summary className="resumo">
              <span>Novo relatório</span>
              <span className="btn btn-secondary btn-sm">Abrir</span>
            </summary>
            <form action={salvarRelatorio} className="mt-6 space-y-4">
              <input type="hidden" name="aluno" value={aluno.id} />
              <label className="block">
                <span className="label">Título</span>
                <input name="titulo" required minLength={2} maxLength={120} className="field" />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="label">Período (opcional)</span>
                  <input name="periodo" maxLength={60} placeholder="Ex.: 1º bimestre" className="field" />
                </label>
                <label className="block">
                  <span className="label">Data</span>
                  <input name="data" type="date" defaultValue={hojeSP()} className="field" />
                </label>
              </div>
              <label className="block">
                <span className="label">Texto</span>
                <textarea name="corpo" required minLength={2} maxLength={8000} rows={8} className="field" />
              </label>
              <button type="submit" className="btn btn-primary">
                Salvar rascunho
              </button>
              <p className="text-xs text-muted">
                O relatório fica como rascunho. O gestor revisa e publica para os pais.
              </p>
            </form>
          </details>

          {relatorios.length === 0 ? (
            <p className="vazio">Nenhum relatório ainda.</p>
          ) : (
            <ul className="lista">
              {relatorios.map((r) => {
                const publicado = r.status === "published";
                const meuRascunho = !publicado && r.created_by === user.id;
                return (
                  <li key={r.id} className="space-y-3 px-4 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold">{r.title}</p>
                        <p className="text-xs text-muted">
                          {dataBR(r.report_date)}
                          {r.period ? ` · ${r.period}` : ""}
                          {meuRascunho ? " · escrito por você" : ""}
                        </p>
                      </div>
                      <span className={`badge ${publicado ? "badge-ok" : "badge-neutral"}`}>
                        {publicado ? "Publicado" : "Rascunho"}
                      </span>
                    </div>

                    <details>
                      <summary className="cursor-pointer text-sm font-bold text-ink-soft">
                        Ver texto
                      </summary>
                      <p className="mt-2 whitespace-pre-line text-sm text-ink-soft">{r.body}</p>
                    </details>

                    {meuRascunho && (
                      <div className="flex flex-wrap items-start gap-2">
                        <details className="w-full">
                          <summary className="btn btn-quiet btn-sm inline-flex cursor-pointer list-none">
                            Editar
                          </summary>
                          <form
                            action={salvarRelatorio}
                            className="mt-3 space-y-4 rounded-xl border border-line p-4"
                          >
                            <input type="hidden" name="aluno" value={aluno.id} />
                            <input type="hidden" name="id" value={r.id} />
                            <label className="block">
                              <span className="label">Título</span>
                              <input
                                name="titulo"
                                required
                                minLength={2}
                                maxLength={120}
                                defaultValue={r.title}
                                className="field"
                              />
                            </label>
                            <div className="grid gap-4 sm:grid-cols-2">
                              <label className="block">
                                <span className="label">Período</span>
                                <input name="periodo" maxLength={60} defaultValue={r.period ?? ""} className="field" />
                              </label>
                              <label className="block">
                                <span className="label">Data</span>
                                <input name="data" type="date" defaultValue={r.report_date} className="field" />
                              </label>
                            </div>
                            <label className="block">
                              <span className="label">Texto</span>
                              <textarea
                                name="corpo"
                                required
                                minLength={2}
                                maxLength={8000}
                                rows={8}
                                defaultValue={r.body}
                                className="field"
                              />
                            </label>
                            <button type="submit" className="btn btn-primary btn-sm">
                              Salvar alterações
                            </button>
                          </form>
                        </details>

                        <details>
                          <summary className="btn btn-quiet btn-sm inline-flex cursor-pointer list-none">
                            Excluir
                          </summary>
                          <form action={apagarRelatorio} className="mt-2 flex flex-wrap items-center gap-3">
                            <input type="hidden" name="aluno" value={aluno.id} />
                            <input type="hidden" name="id" value={r.id} />
                            <p className="text-sm font-semibold text-bad">Excluir este rascunho?</p>
                            <button type="submit" className="btn btn-sm bg-bad text-white hover:opacity-90">
                              Confirmar
                            </button>
                          </form>
                        </details>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* ------------------------- DOCUMENTOS ------------------------- */}
      {aba === "documentos" && (
        <div className="space-y-4">
          <p className="text-sm text-muted">
            Arquivos enviados pelos responsáveis. Aqui você pode abrir e baixar.
          </p>
          {documentos.length === 0 ? (
            <p className="vazio">Nenhum documento enviado pelos responsáveis ainda.</p>
          ) : (
            <ul className="lista">
              {documentos.map((d) => (
                <li key={d.id} className="flex flex-wrap items-start gap-4 px-4 py-4">
                  {d.ehImagem && d.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={d.url}
                      alt=""
                      width={64}
                      height={64}
                      className="h-16 w-16 shrink-0 rounded-xl bg-paper object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="inline-flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-sm font-extrabold uppercase text-ink"
                    >
                      {d.file_name.split(".").pop()?.slice(0, 4) ?? "arq"}
                    </span>
                  )}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div>
                      <p className="truncate font-bold">{d.file_name}</p>
                      <p className="text-xs text-muted">
                        {CATEGORIAS[d.category] ?? "Outro"} · {tamanho(d.size_bytes)} ·{" "}
                        {new Date(d.created_at).toLocaleDateString("pt-BR", {
                          timeZone: "America/Sao_Paulo",
                        })}
                      </p>
                    </div>
                    {d.url && (
                      <a
                        href={d.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary btn-sm"
                      >
                        {d.ehImagem ? "Abrir" : "Baixar"}
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
