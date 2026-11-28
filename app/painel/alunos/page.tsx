import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { Aviso, Cabecalho } from "../ui";

export const instant = false;

async function cadastrarAluno(formData: FormData) {
  "use server";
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

  const texto = (campo: string) => String(formData.get(campo) ?? "").trim();
  const cpf = texto("cpf").replace(/\D/g, "");
  if (cpf.length !== 11) redirect("/painel/alunos?erro=cpf");

  const { error } = await supabase.rpc("create_student_with_guardian", {
    org: reforco.id,
    student_name: texto("aluno"),
    student_birth: texto("nascimento") || null,
    student_grade: texto("serie") || null,
    guardian_name: texto("responsavel"),
    guardian_cpf: cpf,
    guardian_phone: texto("telefone") || null,
    guardian_email: texto("email") || null,
  });
  if (error) redirect("/painel/alunos?erro=cadastro");

  redirect("/painel/alunos");
}

const MENSAGENS: Record<string, string> = {
  cpf: "O CPF deve ter 11 números.",
  cadastro: "Não foi possível cadastrar. Confira os dados e tente de novo.",
};

const COLUNAS = "md:grid-cols-[2fr_1fr_2fr_15rem]";

export default async function Alunos({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  await connection();
  const { erro } = await searchParams;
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

  const { data: alunos } = await supabase
    .from("student_overview")
    .select("id, full_name, grade, status, guardian_name, guardian_phone")
    .order("full_name");

  const { data: matriculas } = await supabase
    .from("subscriptions")
    .select("student_id")
    .eq("status", "active");
  const matriculados = new Set((matriculas ?? []).map((m) => m.student_id));

  const lista = alunos ?? [];

  return (
    <>
      <Cabecalho
        titulo="Alunos"
        descricao={`${lista.length} ${lista.length === 1 ? "cadastrado" : "cadastrados"}`}
      />

      {erro && <Aviso>{MENSAGENS[erro] ?? MENSAGENS.cadastro}</Aviso>}

      <details className="card mb-8" open={Boolean(erro)}>
        <summary className="resumo">
          <span>Novo aluno</span>
          <span className="btn btn-secondary btn-sm">Abrir</span>
        </summary>

        <form action={cadastrarAluno} className="mt-6 space-y-8">
          <fieldset className="space-y-4">
            <legend className="mb-1 text-sm font-extrabold uppercase tracking-wide text-muted">
              Aluno
            </legend>
            <div>
              <label htmlFor="aluno" className="label">
                Nome completo
              </label>
              <input id="aluno" name="aluno" required minLength={2} className="field" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="nascimento" className="label">
                  Data de nascimento
                </label>
                <input id="nascimento" name="nascimento" type="date" className="field" />
              </div>
              <div>
                <label htmlFor="serie" className="label">
                  Série
                </label>
                <input id="serie" name="serie" placeholder="Ex.: 3º ano" className="field" />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="mb-1 text-sm font-extrabold uppercase tracking-wide text-muted">
              Responsável financeiro (quem paga)
            </legend>
            <div>
              <label htmlFor="responsavel" className="label">
                Nome completo
              </label>
              <input id="responsavel" name="responsavel" required minLength={2} className="field" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cpf" className="label">
                  CPF (só números)
                </label>
                <input id="cpf" name="cpf" required inputMode="numeric" className="field" />
              </div>
              <div>
                <label htmlFor="telefone" className="label">
                  WhatsApp com DDD
                </label>
                <input id="telefone" name="telefone" inputMode="tel" className="field" />
              </div>
            </div>
            <div>
              <label htmlFor="email" className="label">
                E-mail
              </label>
              <input id="email" name="email" type="email" className="field" />
            </div>
          </fieldset>

          <button type="submit" className="btn btn-primary w-full sm:w-auto">
            Cadastrar aluno
          </button>
        </form>
      </details>

      {lista.length === 0 ? (
        <p className="vazio">
          Nenhum aluno cadastrado ainda. Abra &ldquo;Novo aluno&rdquo; para começar.
        </p>
      ) : (
        <>
          <div className={`lista-cabecalho hidden gap-4 md:grid ${COLUNAS}`}>
            <span>Aluno</span>
            <span>Série</span>
            <span>Responsável</span>
            <span>Situação</span>
          </div>
          <ul className="lista">
            {lista.map((a) => {
              const matriculado = matriculados.has(a.id);
              return (
                <li
                  key={a.id}
                  className={`grid gap-1.5 px-4 py-4 md:items-center md:gap-4 md:px-5 ${COLUNAS}`}
                >
                  <p className="font-bold">{a.full_name}</p>
                  <p className="text-sm text-muted">{a.grade ?? "Não informada"}</p>
                  <p className="text-sm text-ink-soft">
                    {a.guardian_name ?? "—"}
                    {a.guardian_phone && (
                      <span className="block text-xs text-muted">{a.guardian_phone}</span>
                    )}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 md:mt-0">
                    <span className={`badge ${matriculado ? "badge-ok" : "badge-neutral"}`}>
                      {matriculado ? "Matriculado" : "Sem plano"}
                    </span>
                    <Link
                      href={`/painel/matricula?aluno=${a.id}`}
                      className="btn btn-secondary btn-sm"
                    >
                      Matrícula
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
