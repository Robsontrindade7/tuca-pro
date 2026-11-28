import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { brl, DATA, dataBR, UUID } from "@/lib/format";
import { Aviso, Cabecalho, Situacao } from "../ui";

export const instant = false;

async function matricular(formData: FormData) {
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
  const aluno = texto("aluno");
  const plano = texto("plano");
  const inicio = texto("inicio");
  const parcelas = Number(texto("parcelas"));

  if (!UUID.test(aluno)) redirect("/painel/alunos");
  const base = `/painel/matricula?aluno=${aluno}`;
  if (!UUID.test(plano)) redirect(`${base}&erro=plano`);
  if (!DATA.test(inicio)) redirect(`${base}&erro=data`);
  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 36) {
    redirect(`${base}&erro=parcelas`);
  }

  const { error } = await supabase.rpc("enroll_student", {
    org: reforco.id,
    p_student: aluno,
    p_plan: plano,
    p_start: inicio,
    p_installments: parcelas,
  });
  if (error) redirect(`${base}&erro=cadastro`);

  redirect(base);
}

const MENSAGENS: Record<string, string> = {
  plano: "Escolha um plano.",
  data: "Informe a data de início.",
  parcelas: "A quantidade de cobranças deve ser de 1 a 36.",
  cadastro: "Não foi possível matricular. Confira os dados e tente de novo.",
};

export default async function Matricula({
  searchParams,
}: {
  searchParams: Promise<{ aluno?: string; erro?: string }>;
}) {
  await connection();
  const { aluno, erro } = await searchParams;
  if (!aluno || !UUID.test(aluno)) redirect("/painel/alunos");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Se o aluno for de outro reforço, o banco não o devolve.
  const { data: estudante } = await supabase
    .from("students")
    .select("id, full_name")
    .eq("id", aluno)
    .maybeSingle();
  if (!estudante) redirect("/painel/alunos");

  const { data: assinatura } = await supabase
    .from("subscriptions")
    .select("id, installments, amount_cents, start_date")
    .eq("student_id", aluno)
    .eq("status", "active")
    .maybeSingle();

  const parcelasAluno = assinatura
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

  return (
    <>
      <Link href="/painel/alunos" className="mb-4 inline-block text-sm font-semibold text-ink-soft underline underline-offset-4">
        ← Voltar para Alunos
      </Link>

      <Cabecalho
        titulo={estudante.full_name}
        descricao={assinatura ? "Matrícula e parcelas" : "Matricular em um plano"}
      />

      {erro && <Aviso>{MENSAGENS[erro] ?? MENSAGENS.cadastro}</Aviso>}

      {assinatura ? (
        <section>
          <p className="mb-4 text-sm text-muted">
            Matriculado desde {dataBR(assinatura.start_date)} ·{" "}
            {assinatura.installments}{" "}
            {assinatura.installments === 1 ? "cobrança" : "cobranças"} de{" "}
            <span className="font-bold text-ink">{brl(assinatura.amount_cents)}</span>
          </p>
          <ul className="lista">
            {parcelasAluno.map((p) => (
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
          <input type="hidden" name="aluno" value={aluno} />

          <div>
            <label htmlFor="plano" className="label">
              Plano
            </label>
            <select id="plano" name="plano" required defaultValue="" className="field">
              <option value="" disabled>
                Selecione um plano
              </option>
              {planos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {brl(p.amount_cents)} · vence dia {p.due_day}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="inicio" className="label">
                Data de início
              </label>
              <input id="inicio" name="inicio" type="date" required className="field" />
            </div>
            <div>
              <label htmlFor="parcelas" className="label">
                Quantidade de cobranças
              </label>
              <input
                id="parcelas"
                name="parcelas"
                type="number"
                min={1}
                max={36}
                defaultValue={12}
                required
                className="field"
              />
            </div>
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
      )}
    </>
  );
}
