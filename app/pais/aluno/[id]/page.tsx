import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { brl, dataBR, hojeSP, UUID } from "@/lib/format";
import { Aviso, Avatar, Situacao, Sucesso } from "@/app/painel/ui";
import { EnviarDocumento } from "@/app/painel/matricula/enviar-documento";

export const instant = false;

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

const CATEGORIAS: Record<string, string> = {
  photo: "Foto do aluno",
  school_report: "Boletim ou relatório escolar",
  other: "Outro",
};

function tamanho(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function dataEnvio(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

// Cada responsável apaga só o que ele mesmo enviou (o banco também garante isso).
async function apagarMeuDocumento(formData: FormData) {
  "use server";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const aluno = String(formData.get("aluno") ?? "");
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(aluno) || !UUID.test(id)) redirect("/pais");

  const base = `/pais/aluno/${aluno}?aba=documentos`;

  const { data: documento } = await supabase
    .from("student_documents")
    .select("id, storage_path")
    .eq("id", id)
    .eq("student_id", aluno)
    .eq("uploaded_by", user.id)
    .eq("uploaded_by_role", "guardian")
    .maybeSingle();
  if (!documento) redirect(`${base}&erro=apagar`);

  await supabase.storage.from("student-documents").remove([documento.storage_path]);

  const { error } = await supabase
    .from("student_documents")
    .delete()
    .eq("id", documento.id);

  redirect(`${base}${error ? "&erro=apagar" : "&ok=1"}`);
}

type Aba = "relatorios" | "aulas" | "dificuldades" | "documentos" | "pagamentos";

export default async function AlunoPais({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string; erro?: string; ok?: string }>;
}) {
  await connection();
  const { id } = await params;
  const { aba: abaParam, erro, ok } = await searchParams;
  if (!UUID.test(id)) redirect("/pais");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Se o aluno não for filho desta pessoa, o banco não o devolve.
  const { data: aluno } = await supabase
    .from("students")
    .select(
      "id, organization_id, full_name, grade, enrollment_number, class_type, weekdays, start_time, end_time, class_id"
    )
    .eq("id", id)
    .maybeSingle();
  if (!aluno) redirect("/pais");

  const { data: ehFinanceiro } = await supabase.rpc("is_financial_guardian_of", {
    p_student: id,
  });
  const financeiro = ehFinanceiro === true;

  const abas: { id: Aba; rotulo: string }[] = [
    { id: "relatorios", rotulo: "Relatórios" },
    { id: "aulas", rotulo: "Aulas" },
    { id: "dificuldades", rotulo: "Dificuldades" },
    { id: "documentos", rotulo: "Documentos" },
    ...(financeiro ? [{ id: "pagamentos" as Aba, rotulo: "Pagamentos" }] : []),
  ];
  const aba: Aba = abas.some((a) => a.id === abaParam) ? (abaParam as Aba) : "relatorios";
  const link = (destino: Aba) => `/pais/aluno/${id}?aba=${destino}`;

  // --------- dados de cada aba (só busca o da aba aberta) ---------
  type Relatorio = {
    id: string;
    title: string;
    period: string | null;
    body: string;
    report_date: string;
  };
  type Registro = {
    id: string;
    subject: string;
    level: string;
    note: string | null;
    recorded_on: string;
  };
  type Documento = {
    id: string;
    category: string;
    file_name: string;
    storage_path: string;
    mime_type: string;
    size_bytes: number;
    uploaded_by: string | null;
    uploaded_by_role: string;
    created_at: string;
  };

  let relatorios: Relatorio[] = [];
  if (aba === "relatorios") {
    const { data } = await supabase
      .from("student_reports")
      .select("id, title, period, body, report_date")
      .eq("student_id", id)
      .order("report_date", { ascending: false })
      .order("created_at", { ascending: false });
    relatorios = (data ?? []) as Relatorio[];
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

  let documentos: (Documento & { url: string | null; ehImagem: boolean })[] = [];
  if (aba === "documentos") {
    const { data } = await supabase
      .from("student_documents")
      .select(
        "id, category, file_name, storage_path, mime_type, size_bytes, uploaded_by, uploaded_by_role, created_at"
      )
      .eq("student_id", id)
      .order("created_at", { ascending: false });

    documentos = await Promise.all(
      ((data ?? []) as Documento[]).map(async (d) => {
        const ehImagem = d.mime_type.startsWith("image/");
        const { data: assinado } = await supabase.storage
          .from("student-documents")
          .createSignedUrl(
            d.storage_path,
            3600,
            ehImagem ? undefined : { download: d.file_name }
          );
        return { ...d, ehImagem, url: assinado?.signedUrl ?? null };
      })
    );
  }

  type ParcelaAluno = {
    id: string;
    installment_number: number;
    due_date: string;
    amount_cents: number;
    status: string;
    asaas_invoice_url: string | null;
  };
  let assinatura: {
    id: string;
    installments: number;
    amount_cents: number;
    start_date: string;
  } | null = null;
  let parcelas: ParcelaAluno[] = [];
  if (aba === "pagamentos") {
    const { data: matricula } = await supabase
      .from("subscriptions")
      .select("id, installments, amount_cents, start_date")
      .eq("student_id", id)
      .eq("status", "active")
      .maybeSingle();
    assinatura = matricula;
    if (matricula) {
      const { data } = await supabase
        .from("charges")
        .select("id, installment_number, due_date, amount_cents, status, asaas_invoice_url")
        .eq("subscription_id", matricula.id)
        .order("installment_number");
      parcelas = (data ?? []) as ParcelaAluno[];
    }
  }

  type Turma = {
    name: string;
    weekdays: number[];
    start_time: string | null;
    end_time: string | null;
  };
  let turma: Turma | null = null;
  if (aba === "aulas" && aluno.class_id) {
    const { data } = await supabase
      .from("classes")
      .select("name, weekdays, start_time, end_time")
      .eq("id", aluno.class_id)
      .maybeSingle();
    turma = (data as Turma | null) ?? null;
  }
  // Se o aluno está numa turma, valem os dias e o horário da turma.
  const aulas = turma ?? aluno;
  const diasMarcados = new Set<number>((aulas.weekdays ?? []) as number[]);
  const hoje = hojeSP();

  return (
    <>
      <Link
        href="/pais"
        className="mb-4 inline-block text-sm font-semibold text-ink-soft underline underline-offset-4"
      >
        ← Voltar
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

      <nav
        aria-label="Seções"
        className="mb-6 flex gap-1 overflow-x-auto border-b border-line"
      >
        {abas.map((a) => (
          <Link
            key={a.id}
            href={link(a.id)}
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

      {erro && (
        <Aviso>Não foi possível concluir. Tente de novo ou fale com o reforço.</Aviso>
      )}
      {ok && <Sucesso>Pronto!</Sucesso>}

      {/* ------------------------- RELATÓRIOS ------------------------- */}
      {aba === "relatorios" &&
        (relatorios.length === 0 ? (
          <p className="vazio">Ainda não há relatórios publicados.</p>
        ) : (
          <ul className="space-y-4">
            {relatorios.map((r) => (
              <li key={r.id} className="card">
                <h2 className="text-lg font-extrabold">{r.title}</h2>
                <p className="mt-0.5 text-xs text-muted">
                  {dataBR(r.report_date)}
                  {r.period ? ` · ${r.period}` : ""}
                </p>
                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-soft">
                  {r.body}
                </p>
              </li>
            ))}
          </ul>
        ))}

      {/* ---------------------------- AULAS ---------------------------- */}
      {aba === "aulas" && (
        <section className="card space-y-5">
          {turma && (
            <div>
              <p className="label">Turma</p>
              <p className="font-bold">{turma.name}</p>
            </div>
          )}

          <div>
            <p className="label">Tipo de aula</p>
            <p className="font-bold">
              {aluno.class_type === "group"
                ? "Em grupo"
                : aluno.class_type === "individual"
                  ? "Individual"
                  : "Ainda não informado"}
            </p>
          </div>

          <div>
            <p className="label">Dias da semana</p>
            {diasMarcados.size === 0 ? (
              <p className="text-sm text-muted">Ainda não informados</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {DIAS.filter((d) => diasMarcados.has(d.n)).map((d) => (
                  <span key={d.n} className="badge bg-brand text-ink">
                    {d.r}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="label">Horário</p>
            <p className="font-bold">
              {aulas.start_time && aulas.end_time
                ? `${String(aulas.start_time).slice(0, 5)} às ${String(aulas.end_time).slice(0, 5)}`
                : "Ainda não informado"}
            </p>
          </div>
        </section>
      )}

      {/* ------------------------- DIFICULDADES ------------------------- */}
      {aba === "dificuldades" &&
        (grupos.size === 0 ? (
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
                        Evolução ({historico.length} registros)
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
        ))}

      {/* ------------------------- DOCUMENTOS ------------------------- */}
      {aba === "documentos" && (
        <div className="space-y-6">
          <EnviarDocumento
            reforcoId={aluno.organization_id}
            alunoId={aluno.id}
            papel="guardian"
          />

          {documentos.length === 0 ? (
            <p className="vazio">Nenhum documento enviado ainda.</p>
          ) : (
            <ul className="lista">
              {documentos.map((d) => {
                const meu = d.uploaded_by === user.id && d.uploaded_by_role === "guardian";
                return (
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
                          {dataEnvio(d.created_at)} ·{" "}
                          {meu
                            ? "enviado por você"
                            : d.uploaded_by_role === "guardian"
                              ? "enviado por outro responsável"
                              : "enviado pela equipe"}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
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

                        {meu && (
                          <details>
                            <summary className="btn btn-quiet btn-sm inline-flex cursor-pointer list-none">
                              Excluir
                            </summary>
                            <form
                              action={apagarMeuDocumento}
                              className="mt-2 flex flex-wrap items-center gap-3"
                            >
                              <input type="hidden" name="aluno" value={aluno.id} />
                              <input type="hidden" name="id" value={d.id} />
                              <p className="text-sm font-semibold text-bad">
                                Excluir este arquivo?
                              </p>
                              <button
                                type="submit"
                                className="btn btn-sm bg-bad text-white hover:opacity-90"
                              >
                                Confirmar
                              </button>
                            </form>
                          </details>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* ------------------------- PAGAMENTOS ------------------------- */}
      {aba === "pagamentos" &&
        (assinatura ? (
          <section>
            <p className="mb-4 text-sm text-muted">
              Matriculado desde {dataBR(assinatura.start_date)} · {assinatura.installments}{" "}
              {assinatura.installments === 1 ? "cobrança" : "cobranças"} de{" "}
              <span className="font-bold text-ink">{brl(assinatura.amount_cents)}</span>
            </p>
            <ul className="lista">
              {parcelas.map((p) => {
                const situacao =
                  p.status === "pending" && p.due_date < hoje ? "overdue" : p.status;
                const emAberto = situacao === "pending" || situacao === "overdue";
                return (
                  <li key={p.id} className="space-y-3 px-4 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold">Parcela {p.installment_number}</p>
                        <p className="text-sm text-muted">Vence em {dataBR(p.due_date)}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold">{brl(p.amount_cents)}</span>
                        <Situacao valor={situacao} />
                      </div>
                    </div>

                    {emAberto &&
                      (p.asaas_invoice_url?.startsWith("https://") ? (
                        <a
                          href={p.asaas_invoice_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-primary w-full"
                        >
                          Ver boleto e pagar
                        </a>
                      ) : (
                        <p className="text-xs text-muted">
                          O boleto desta parcela ainda não foi gerado. Fale com o reforço.
                        </p>
                      ))}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : (
          <p className="vazio">Este aluno ainda não tem plano de mensalidade.</p>
        ))}
    </>
  );
}
