import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { UUID } from "@/lib/format";
import { Aviso, Avatar, Cabecalho } from "../ui";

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
  const numeros = (campo: string) => texto(campo).replace(/\D/g, "");

  const cpfFinanceiro = numeros("fin_cpf");
  if (cpfFinanceiro.length !== 11) redirect("/painel/alunos?erro=cpf");

  const mesma = formData.get("mesma") === "on";
  const cpfPedagogico = numeros("ped_cpf");
  if (!mesma) {
    if (texto("ped_nome").length < 2) redirect("/painel/alunos?erro=pedagogico");
    if (cpfPedagogico && cpfPedagogico.length !== 11) {
      redirect("/painel/alunos?erro=cpf");
    }
  }

  const { data: novoId, error } = await supabase.rpc("create_student_full", {
    org: reforco.id,
    student_name: texto("aluno"),
    student_birth: texto("nascimento") || null,
    student_grade: texto("serie") || null,
    fin_name: texto("fin_nome"),
    fin_cpf: cpfFinanceiro,
    fin_phone: texto("fin_telefone") || null,
    fin_email: texto("fin_email") || null,
    fin_address: texto("fin_endereco") || null,
    same_person: mesma,
    ped_name: mesma ? null : texto("ped_nome"),
    ped_cpf: mesma ? null : cpfPedagogico || null,
    ped_phone: mesma ? null : texto("ped_telefone") || null,
    ped_email: mesma ? null : texto("ped_email") || null,
    ped_address: mesma ? null : texto("ped_endereco") || null,
  });

  if (error || !UUID.test(String(novoId))) redirect("/painel/alunos?erro=cadastro");

  // Depois de cadastrar, abre a ficha para enviar a foto, definir as aulas etc.
  redirect(`/painel/matricula?aluno=${novoId}&aba=dados`);
}

const MENSAGENS: Record<string, string> = {
  cpf: "O CPF deve ter 11 números.",
  pedagogico: "Informe o nome do responsável pedagógico ou marque que é a mesma pessoa.",
  cadastro: "Não foi possível cadastrar. Confira os dados e tente de novo.",
};

const COLUNAS = "md:grid-cols-[2.4fr_2fr_1fr_13rem]";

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
    .select(
      "id, full_name, grade, guardian_name, guardian_phone, pedagogical_name, photo_path, enrollment_number"
    )
    .order("full_name");

  const { data: matriculas } = await supabase
    .from("subscriptions")
    .select("student_id")
    .eq("status", "active");
  const matriculados = new Set((matriculas ?? []).map((m) => m.student_id));

  const lista = alunos ?? [];

  // Fotos são privadas: geramos endereços temporários (1 hora) só para esta tela.
  const caminhos = lista
    .map((a) => a.photo_path as string | null)
    .filter((c): c is string => Boolean(c));
  const fotos = new Map<string, string>();
  if (caminhos.length > 0) {
    const { data } = await supabase.storage
      .from("student-photos")
      .createSignedUrls(caminhos, 3600);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) fotos.set(item.path, item.signedUrl);
    }
  }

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
            <label className="block">
              <span className="label">Nome completo</span>
              <input name="aluno" required minLength={2} className="field" />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="label">Data de nascimento</span>
                <input name="nascimento" type="date" className="field" />
              </label>
              <label className="block">
                <span className="label">Série</span>
                <input name="serie" placeholder="Ex.: 3º ano" className="field" />
              </label>
            </div>
            <p className="text-xs text-muted">
              A foto, os dias de aula e as dificuldades são preenchidos na ficha de
              matrícula, logo depois de cadastrar.
            </p>
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="mb-1 text-sm font-extrabold uppercase tracking-wide text-muted">
              Responsável financeiro (quem paga)
            </legend>
            <label className="block">
              <span className="label">Nome completo</span>
              <input name="fin_nome" required minLength={2} className="field" />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="label">CPF (só números)</span>
                <input name="fin_cpf" required inputMode="numeric" className="field" />
              </label>
              <label className="block">
                <span className="label">WhatsApp com DDD</span>
                <input name="fin_telefone" inputMode="tel" className="field" />
              </label>
            </div>
            <label className="block">
              <span className="label">E-mail</span>
              <input name="fin_email" type="email" className="field" />
            </label>
            <label className="block">
              <span className="label">Endereço</span>
              <input name="fin_endereco" className="field" />
            </label>
          </fieldset>

          <fieldset className="group space-y-4">
            <legend className="mb-1 text-sm font-extrabold uppercase tracking-wide text-muted">
              Responsável pedagógico
            </legend>
            <label className="flex items-center gap-3 text-sm font-semibold text-ink-soft">
              <input
                type="checkbox"
                name="mesma"
                defaultChecked
                className="h-5 w-5 accent-brand-strong"
              />
              É a mesma pessoa do responsável financeiro
            </label>

            <div className="space-y-4 group-has-[:checked]:hidden">
              <label className="block">
                <span className="label">Nome completo</span>
                <input name="ped_nome" className="field" />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="label">CPF (opcional)</span>
                  <input name="ped_cpf" inputMode="numeric" className="field" />
                </label>
                <label className="block">
                  <span className="label">WhatsApp com DDD</span>
                  <input name="ped_telefone" inputMode="tel" className="field" />
                </label>
              </div>
              <label className="block">
                <span className="label">E-mail</span>
                <input name="ped_email" type="email" className="field" />
              </label>
              <label className="block">
                <span className="label">Endereço</span>
                <input name="ped_endereco" className="field" />
              </label>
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
            <span>Responsáveis</span>
            <span>Série</span>
            <span>Situação</span>
          </div>
          <ul className="lista">
            {lista.map((a) => {
              const matriculado = matriculados.has(a.id);
              const foto = a.photo_path ? fotos.get(a.photo_path) : null;
              const mesmaPessoa =
                a.pedagogical_name && a.pedagogical_name === a.guardian_name;
              return (
                <li
                  key={a.id}
                  className={`grid gap-2 px-4 py-4 md:items-center md:gap-4 md:px-5 ${COLUNAS}`}
                >
                  <div className="flex items-center gap-3">
                    <Avatar nome={a.full_name} url={foto} tamanho={44} />
                    <div className="min-w-0">
                      <p className="truncate font-bold">{a.full_name}</p>
                      <p className="text-xs text-muted">
                        Matrícula {a.enrollment_number ?? "—"}
                      </p>
                    </div>
                  </div>

                  <div className="text-sm text-ink-soft">
                    <p>
                      <span className="text-muted">Financeiro: </span>
                      {a.guardian_name ?? "—"}
                    </p>
                    <p>
                      <span className="text-muted">Pedagógico: </span>
                      {mesmaPessoa ? "mesma pessoa" : (a.pedagogical_name ?? "—")}
                    </p>
                  </div>

                  <p className="text-sm text-muted">{a.grade ?? "Não informada"}</p>

                  <div className="flex flex-wrap items-center gap-2">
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
