import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { brl, DATA, dataBR, UUID } from "@/lib/format";
import { Aviso, Avatar, Situacao, Sucesso } from "../ui";
import { FotoAluno } from "./foto-aluno";
import { AbaDocumentos } from "./aba-documentos";
import { AbaRelatorios } from "./aba-relatorios";
import { AcessoResponsavel } from "./acesso-responsavel";

export const instant = false;

const ABAS = [
  { id: "dados", rotulo: "Dados" },
  { id: "aulas", rotulo: "Aulas" },
  { id: "dificuldades", rotulo: "Dificuldades" },
  { id: "relatorios", rotulo: "Relatórios" },
  { id: "documentos", rotulo: "Documentos" },
  { id: "plano", rotulo: "Plano e parcelas" },
] as const;
type Aba = (typeof ABAS)[number]["id"];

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

const ERROS: Record<string, string> = {
  nome: "Informe o nome completo.",
  data: "A data informada não é válida.",
  cpf: "O CPF deve ter 11 números.",
  pedagogico: "Informe o nome do responsável pedagógico ou marque que é a mesma pessoa.",
  horario: "Informe o horário de início e de fim, e o fim deve ser depois do início.",
  tipo: "Escolha o tipo de aula.",
  materia: "Informe a matéria (pelo menos 2 letras).",
  nivel: "Escolha o nível da dificuldade.",
  plano: "Escolha um plano.",
  parcelas: "A quantidade de cobranças deve ser de 1 a 36.",
  titulo: "Informe um título com pelo menos 2 letras.",
  texto: "Escreva o texto do relatório (até 8.000 caracteres).",
  salvar: "Não foi possível salvar. Confira os dados e tente de novo.",
};

function destino(aluno: string, aba: Aba, extra?: string) {
  return `/painel/matricula?aluno=${aluno}&aba=${aba}${extra ? `&${extra}` : ""}`;
}

async function exigirReforco() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: reforco } = await supabase
    .from("organizations")
    .select("id")
    .limit(1)
    .maybeSingle();
  if (!reforco) redirect("/painel");

  return { supabase, reforcoId: reforco.id as string };
}

function texto(formData: FormData, campo: string) {
  return String(formData.get(campo) ?? "").trim();
}

function alunoDoForm(formData: FormData) {
  const id = texto(formData, "aluno");
  if (!UUID.test(id)) redirect("/painel/alunos");
  return id;
}

async function salvarAluno(formData: FormData) {
  "use server";
  const { supabase } = await exigirReforco();
  const aluno = alunoDoForm(formData);

  const nome = texto(formData, "nome");
  const nascimento = texto(formData, "nascimento");
  const serie = texto(formData, "serie");
  if (nome.length < 2) redirect(destino(aluno, "dados", "erro=nome"));
  if (nascimento && !DATA.test(nascimento)) redirect(destino(aluno, "dados", "erro=data"));

  const { error } = await supabase
    .from("students")
    .update({ full_name: nome, birth_date: nascimento || null, grade: serie || null })
    .eq("id", aluno);

  redirect(destino(aluno, "dados", error ? "erro=salvar" : "ok=1"));
}

async function salvarFinanceiro(formData: FormData) {
  "use server";
  const { supabase } = await exigirReforco();
  const aluno = alunoDoForm(formData);

  const responsavel = texto(formData, "responsavel");
  if (!UUID.test(responsavel)) redirect(destino(aluno, "dados", "erro=salvar"));

  const nome = texto(formData, "nome");
  const cpf = texto(formData, "cpf").replace(/\D/g, "");
  if (nome.length < 2) redirect(destino(aluno, "dados", "erro=nome"));
  if (cpf.length !== 11) redirect(destino(aluno, "dados", "erro=cpf"));

  const { error } = await supabase
    .from("guardians")
    .update({
      full_name: nome,
      cpf,
      phone: texto(formData, "telefone") || null,
      email: texto(formData, "email") || null,
      address: texto(formData, "endereco") || null,
    })
    .eq("id", responsavel);

  redirect(destino(aluno, "dados", error ? "erro=salvar" : "ok=1"));
}

async function salvarPedagogico(formData: FormData) {
  "use server";
  const { supabase, reforcoId } = await exigirReforco();
  const aluno = alunoDoForm(formData);

  const mesma = formData.get("mesma") === "on";
  const nome = texto(formData, "nome");
  const cpf = texto(formData, "cpf").replace(/\D/g, "");

  if (!mesma) {
    if (nome.length < 2) redirect(destino(aluno, "dados", "erro=pedagogico"));
    if (cpf && cpf.length !== 11) redirect(destino(aluno, "dados", "erro=cpf"));
  }

  const { error } = await supabase.rpc("set_pedagogical_guardian", {
    org: reforcoId,
    p_student: aluno,
    same_person: mesma,
    g_name: mesma ? null : nome,
    g_cpf: mesma ? null : cpf || null,
    g_phone: mesma ? null : texto(formData, "telefone") || null,
    g_email: mesma ? null : texto(formData, "email") || null,
    g_address: mesma ? null : texto(formData, "endereco") || null,
  });

  redirect(destino(aluno, "dados", error ? "erro=salvar" : "ok=1"));
}

async function salvarAulas(formData: FormData) {
  "use server";
  const { supabase } = await exigirReforco();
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

  const { error } = await supabase
    .from("students")
    .update({
      class_type: tipo || null,
      weekdays: dias,
      start_time: inicio || null,
      end_time: fim || null,
    })
    .eq("id", aluno);

  redirect(destino(aluno, "aulas", error ? "erro=salvar" : "ok=1"));
}

async function registrarDificuldade(formData: FormData) {
  "use server";
  const { supabase, reforcoId } = await exigirReforco();
  const aluno = alunoDoForm(formData);

  const materia = texto(formData, "materia");
  const nivel = texto(formData, "nivel");
  const observacao = texto(formData, "observacao").slice(0, 500);

  if (materia.length < 2 || materia.length > 60) {
    redirect(destino(aluno, "dificuldades", "erro=materia"));
  }
  if (!(nivel in NIVEIS)) redirect(destino(aluno, "dificuldades", "erro=nivel"));

  const { error } = await supabase.from("student_difficulties").insert({
    organization_id: reforcoId,
    student_id: aluno,
    subject: materia,
    level: nivel,
    note: observacao || null,
  });

  redirect(destino(aluno, "dificuldades", error ? "erro=salvar" : "ok=1"));
}

async function matricular(formData: FormData) {
  "use server";
  const { supabase, reforcoId } = await exigirReforco();
  const aluno = alunoDoForm(formData);

  const plano = texto(formData, "plano");
  const inicio = texto(formData, "inicio");
  const parcelas = Number(texto(formData, "parcelas"));

  if (!UUID.test(plano)) redirect(destino(aluno, "plano", "erro=plano"));
  if (!DATA.test(inicio)) redirect(destino(aluno, "plano", "erro=data"));
  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 36) {
    redirect(destino(aluno, "plano", "erro=parcelas"));
  }

  const { error } = await supabase.rpc("enroll_student", {
    org: reforcoId,
    p_student: aluno,
    p_plan: plano,
    p_start: inicio,
    p_installments: parcelas,
  });

  redirect(destino(aluno, "plano", error ? "erro=salvar" : "ok=1"));
}

function resumoTurma(t: {
  name: string;
  weekdays: number[] | null;
  start_time: string | null;
  end_time: string | null;
}) {
  const dias = DIAS.filter((d) => (t.weekdays ?? []).includes(d.n))
    .map((d) => d.r)
    .join(", ");
  const hora =
    t.start_time && t.end_time
      ? `${String(t.start_time).slice(0, 5)} às ${String(t.end_time).slice(0, 5)}`
      : "";
  return [t.name, dias, hora].filter(Boolean).join(" · ");
}

async function salvarTurmaAluno(formData: FormData) {
  "use server";
  const { supabase } = await exigirReforco();
  const aluno = alunoDoForm(formData);

  const turma = texto(formData, "turma");
  if (turma && !UUID.test(turma)) redirect(destino(aluno, "aulas", "erro=salvar"));

  const { error } = await supabase
    .from("students")
    .update({ class_id: turma || null })
    .eq("id", aluno);

  redirect(destino(aluno, "aulas", error ? "erro=salvar" : "ok=1"));
}

type Responsavel = {
  id: string;
  full_name: string;
  cpf: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
};

function CamposResponsavel({
  valores,
  cpfObrigatorio,
}: {
  valores?: Responsavel | null;
  cpfObrigatorio: boolean;
}) {
  return (
    <>
      <label className="block">
        <span className="label">Nome completo</span>
        <input name="nome" defaultValue={valores?.full_name ?? ""} className="field" />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="label">CPF{cpfObrigatorio ? "" : " (opcional)"}</span>
          <input
            name="cpf"
            inputMode="numeric"
            defaultValue={valores?.cpf ?? ""}
            className="field"
          />
        </label>
        <label className="block">
          <span className="label">WhatsApp com DDD</span>
          <input
            name="telefone"
            inputMode="tel"
            defaultValue={valores?.phone ?? ""}
            className="field"
          />
        </label>
      </div>
      <label className="block">
        <span className="label">E-mail</span>
        <input
          name="email"
          type="email"
          defaultValue={valores?.email ?? ""}
          className="field"
        />
      </label>
      <label className="block">
        <span className="label">Endereço</span>
        <input name="endereco" defaultValue={valores?.address ?? ""} className="field" />
      </label>
    </>
  );
}

const PILULA =
  "inline-flex min-w-14 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-bold text-ink-soft transition peer-checked:border-brand-strong peer-checked:bg-brand peer-checked:text-ink peer-focus-visible:ring-4 peer-focus-visible:ring-brand/40";

export default async function Matricula({
  searchParams,
}: {
  searchParams: Promise<{ aluno?: string; aba?: string; erro?: string; ok?: string }>;
}) {
  await connection();
  const { aluno: alunoId, aba: abaParam, erro, ok } = await searchParams;
  if (!alunoId || !UUID.test(alunoId)) redirect("/painel/alunos");

  const aba: Aba = ABAS.some((a) => a.id === abaParam)
    ? (abaParam as Aba)
    : "dados";

  const { supabase, reforcoId } = await exigirReforco();

  // Se o aluno for de outro reforço, o banco não o devolve.
  const { data: aluno } = await supabase
    .from("students")
    .select(
      "id, full_name, birth_date, grade, photo_path, enrollment_number, class_type, weekdays, start_time, end_time, class_id"
    )
    .eq("id", alunoId)
    .maybeSingle();
  if (!aluno) redirect("/painel/alunos");

  let fotoUrl: string | null = null;
  if (aluno.photo_path) {
    const { data } = await supabase.storage
      .from("student-photos")
      .createSignedUrl(aluno.photo_path, 3600);
    fotoUrl = data?.signedUrl ?? null;
  }

  // Responsáveis
  const { data: vinculos } = await supabase
    .from("student_guardians")
    .select("guardian_id, role")
    .eq("student_id", alunoId);
  const idsResponsaveis = [...new Set((vinculos ?? []).map((v) => v.guardian_id as string))];
  const { data: responsaveis } =
    idsResponsaveis.length > 0
      ? await supabase
          .from("guardians")
          .select("id, full_name, cpf, phone, email, address")
          .in("id", idsResponsaveis)
      : { data: [] as Responsavel[] };
  const porId = new Map<string, Responsavel>(
    (responsaveis ?? []).map((g) => [g.id as string, g as Responsavel])
  );
  const idFinanceiro = (vinculos ?? []).find((v) => v.role === "financial")?.guardian_id as
    | string
    | undefined;
  const idPedagogico = (vinculos ?? []).find((v) => v.role === "pedagogical")?.guardian_id as
    | string
    | undefined;
  const financeiro = idFinanceiro ? porId.get(idFinanceiro) : undefined;
  const pedagogico = idPedagogico ? porId.get(idPedagogico) : undefined;
  const mesmaPessoa = Boolean(idPedagogico && idFinanceiro && idPedagogico === idFinanceiro);

  // Dificuldades (um registro por avaliação), agrupadas por matéria
  const { data: registros } = await supabase
    .from("student_difficulties")
    .select("id, subject, level, note, recorded_on")
    .eq("student_id", alunoId)
    .order("recorded_on", { ascending: false })
    .order("created_at", { ascending: false });

  type Registro = {
    id: string;
    subject: string;
    level: string;
    note: string | null;
    recorded_on: string;
  };
  const grupos = new Map<string, Registro[]>();
  for (const r of (registros ?? []) as Registro[]) {
    const chave = r.subject.trim().toLowerCase();
    grupos.set(chave, [...(grupos.get(chave) ?? []), r]);
  }

  // Plano e parcelas
  const { data: assinatura } = await supabase
    .from("subscriptions")
    .select("id, installments, amount_cents, start_date")
    .eq("student_id", alunoId)
    .eq("status", "active")
    .maybeSingle();

  const parcelas = assinatura
    ? ((
        await supabase
          .from("charges")
          .select("id, installment_number, due_date, amount_cents, status")
          .eq("subscription_id", assinatura.id)
          .order("installment_number")
      ).data ?? [])
    : [];

  const { data: planos } = await supabase
    .from("plans")
    .select("id, name, amount_cents, due_day")
    .eq("active", true)
    .order("name");

  const diasMarcados = new Set<number>((aluno.weekdays ?? []) as number[]);

  const { data: turmas } = await supabase
    .from("classes")
    .select("id, name, weekdays, start_time, end_time")
    .order("name");

  return (
    <>
      <Link
        href="/painel/alunos"
        className="mb-4 inline-block text-sm font-semibold text-ink-soft underline underline-offset-4"
      >
        ← Voltar para Alunos
      </Link>

      <header className="mb-6 flex items-center gap-4 md:mb-8">
        <Avatar nome={aluno.full_name} url={fotoUrl} tamanho={64} />
        <div className="min-w-0">
          <h1 className="page-title truncate">{aluno.full_name}</h1>
          <p className="page-lead">
            Matrícula {aluno.enrollment_number ?? "—"} · {aluno.grade ?? "série não informada"}
          </p>
        </div>
      </header>

      <nav
        aria-label="Seções da ficha"
        className="mb-6 flex gap-1 overflow-x-auto border-b border-line"
      >
        {ABAS.map((a) => (
          <Link
            key={a.id}
            href={destino(alunoId, a.id)}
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
          <section className="card">
            <FotoAluno
              reforcoId={reforcoId}
              alunoId={aluno.id}
              nome={aluno.full_name}
              urlAtual={fotoUrl}
              temFoto={Boolean(aluno.photo_path)}
            />
          </section>

          <form action={salvarAluno} className="card space-y-4">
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

          {financeiro ? (
            <form action={salvarFinanceiro} className="card space-y-4">
              <input type="hidden" name="aluno" value={aluno.id} />
              <input type="hidden" name="responsavel" value={financeiro.id} />
              <h2 className="section-title">Responsável financeiro (quem paga)</h2>
              <CamposResponsavel valores={financeiro} cpfObrigatorio />
              {mesmaPessoa && (
                <p className="text-xs text-muted">
                  Esta pessoa também é a responsável pedagógica.
                </p>
              )}
              <button type="submit" className="btn btn-primary">
                Salvar responsável financeiro
              </button>
            </form>
          ) : (
            <p className="vazio">Este aluno ainda não tem responsável financeiro.</p>
          )}

          <form action={salvarPedagogico} className="card space-y-4">
            <input type="hidden" name="aluno" value={aluno.id} />
            <h2 className="section-title">Responsável pedagógico</h2>

            <div className="group space-y-4">
              <label className="flex items-center gap-3 text-sm font-semibold text-ink-soft">
                <input
                  type="checkbox"
                  name="mesma"
                  defaultChecked={mesmaPessoa}
                  className="h-5 w-5 accent-brand-strong"
                />
                É a mesma pessoa do responsável financeiro
              </label>

              <div className="space-y-4 group-has-[:checked]:hidden">
                <CamposResponsavel
                  valores={mesmaPessoa ? null : pedagogico}
                  cpfObrigatorio={false}
                />
              </div>
            </div>

            <button type="submit" className="btn btn-primary">
              Salvar responsável pedagógico
            </button>
          </form>

          {financeiro && (
            <AcessoResponsavel
              supabase={supabase}
              alunoId={aluno.id}
              alunoNome={aluno.full_name}
              responsavel={financeiro}
              papel="financeiro"
            />
          )}
          {pedagogico && !mesmaPessoa && (
            <AcessoResponsavel
              supabase={supabase}
              alunoId={aluno.id}
              alunoNome={aluno.full_name}
              responsavel={pedagogico}
              papel="pedagógico"
            />
          )}
        </div>
      )}

      {/* ---------------------------- AULAS ---------------------------- */}
      {aba === "aulas" && (
        <div className="space-y-6">
        <form action={salvarTurmaAluno} className="card max-w-2xl space-y-4">
          <input type="hidden" name="aluno" value={aluno.id} />
          <h2 className="section-title">Turma</h2>
          <label className="block">
            <span className="label">Turma do aluno</span>
            <select name="turma" defaultValue={aluno.class_id ?? ""} className="field">
              <option value="">Sem turma</option>
              {(turmas ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {resumoTurma(t)}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-muted">
            Quando o aluno está numa turma, os pais veem os dias e o horário da turma.
            Crie turmas na área Equipe.
          </p>
          <button type="submit" className="btn btn-primary">
            Salvar turma
          </button>
        </form>

        <form action={salvarAulas} className="card max-w-2xl space-y-6">
          <input type="hidden" name="aluno" value={aluno.id} />
          <p className="text-sm text-muted">
            Dias e horário individuais: valem apenas quando o aluno não está em uma turma.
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
              Cada registro guarda a data. Para acompanhar a evolução, registre de novo a
              mesma matéria quando o nível mudar.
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
                  <li key={atual.id} className="px-4 py-4 md:px-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold">{atual.subject}</p>
                      <span className={`badge ${nivel?.classe ?? "badge-neutral"}`}>
                        {nivel?.rotulo ?? atual.level}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      Atualizado em {dataBR(atual.recorded_on)}
                    </p>
                    {atual.note && (
                      <p className="mt-2 text-sm text-ink-soft">{atual.note}</p>
                    )}

                    {historico.length > 1 && (
                      <details className="mt-3">
                        <summary className="cursor-pointer text-sm font-bold text-ink-soft">
                          Histórico ({historico.length} registros)
                        </summary>
                        <ul className="mt-2 space-y-2 border-l-2 border-line pl-4">
                          {historico.map((h) => (
                            <li key={h.id} className="text-sm">
                              <span className="text-muted">{dataBR(h.recorded_on)} · </span>
                              <span className="font-bold">
                                {NIVEIS[h.level]?.rotulo ?? h.level}
                              </span>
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
      {aba === "relatorios" && <AbaRelatorios supabase={supabase} alunoId={alunoId} />}

      {/* ------------------------- DOCUMENTOS ------------------------- */}
      {aba === "documentos" && (
        <AbaDocumentos supabase={supabase} reforcoId={reforcoId} alunoId={alunoId} />
      )}

      {/* --------------------------- PLANO ---------------------------- */}
      {aba === "plano" &&
        (assinatura ? (
          <section>
            <p className="mb-4 text-sm text-muted">
              Matriculado desde {dataBR(assinatura.start_date)} · {assinatura.installments}{" "}
              {assinatura.installments === 1 ? "cobrança" : "cobranças"} de{" "}
              <span className="font-bold text-ink">{brl(assinatura.amount_cents)}</span>
            </p>
            <ul className="lista">
              {parcelas.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 md:px-5"
                >
                  <div>
                    <p className="font-bold">Parcela {p.installment_number}</p>
                    <p className="text-sm text-muted">Vence em {dataBR(p.due_date)}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold">{brl(p.amount_cents)}</span>
                    <Situacao valor={p.status} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : planos && planos.length > 0 ? (
          <form action={matricular} className="card max-w-xl space-y-4">
            <input type="hidden" name="aluno" value={aluno.id} />

            <label className="block">
              <span className="label">Plano</span>
              <select name="plano" required defaultValue="" className="field">
                <option value="" disabled>
                  Selecione um plano
                </option>
                {planos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {brl(p.amount_cents)} · vence dia {p.due_day}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="label">Data de início</span>
                <input name="inicio" type="date" required className="field" />
              </label>
              <label className="block">
                <span className="label">Quantidade de cobranças</span>
                <input
                  name="parcelas"
                  type="number"
                  min={1}
                  max={36}
                  defaultValue={12}
                  required
                  className="field"
                />
              </label>
            </div>

            <p className="text-xs text-muted">
              Plano mensal: 12 cobranças = um ano. Plano semestral: 2 cobranças = um ano.
            </p>

            <button type="submit" className="btn btn-primary w-full sm:w-auto">
              Matricular e gerar cobranças
            </button>
          </form>
        ) : (
          <p className="vazio">
            Nenhum plano ativo.{" "}
            <Link href="/painel/planos" className="font-bold text-ink underline underline-offset-4">
              Crie um plano
            </Link>{" "}
            primeiro.
          </p>
        ))}
    </>
  );
}
