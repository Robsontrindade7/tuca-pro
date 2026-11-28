import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { brl, dataBR, deslocarMes, hojeSP, tituloMes } from "@/lib/format";
import { Cabecalho, Indicador } from "./ui";

export const instant = false;

async function criarReforco(formData: FormData) {
  "use server";
  const nome = String(formData.get("nome") ?? "").trim();
  if (nome.length < 2) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_organization", {
    org_name: nome,
  });
  if (error) throw new Error(error.message);

  redirect("/painel");
}

export default async function Inicio() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: reforco } = await supabase
    .from("organizations")
    .select("id, name")
    .limit(1)
    .maybeSingle();

  // Primeiro acesso: cadastrar o reforço.
  if (!reforco) {
    return (
      <>
        <Cabecalho
          titulo="Bem-vindo ao Tucano"
          descricao="Para começar, informe o nome do seu reforço escolar."
        />
        <form action={criarReforco} className="card max-w-md space-y-4">
          <div>
            <label htmlFor="nome" className="label">
              Nome do reforço
            </label>
            <input
              id="nome"
              name="nome"
              required
              minLength={2}
              className="field"
            />
          </div>
          <button type="submit" className="btn btn-primary w-full">
            Criar reforço
          </button>
        </form>
      </>
    );
  }

  const mes = hojeSP().slice(0, 7);

  const [doMes, atrasadas, alunos] = await Promise.all([
    supabase
      .from("charge_overview")
      .select("amount_cents, display_status")
      .gte("due_date", `${mes}-01`)
      .lt("due_date", `${deslocarMes(mes, 1)}-01`),
    supabase
      .from("charge_overview")
      .select(
        "id, student_name, installment_number, installments, due_date, amount_cents"
      )
      .eq("display_status", "overdue")
      .order("due_date"),
    supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("status", "active"),
  ]);

  const parcelasMes = doMes.data ?? [];
  const somar = (filtro: (situacao: string) => boolean) =>
    parcelasMes
      .filter((c) => filtro(c.display_status))
      .reduce((total, c) => total + c.amount_cents, 0);

  const previsto = somar((s) => s !== "canceled");
  const recebido = somar((s) => s === "paid");
  const emAberto = somar((s) => s === "pending" || s === "overdue");

  const listaAtrasadas = atrasadas.data ?? [];
  const totalAtrasado = listaAtrasadas.reduce(
    (total, c) => total + c.amount_cents,
    0
  );
  const totalAlunos = alunos.count ?? 0;

  return (
    <>
      <Cabecalho
        titulo={reforco.name}
        descricao={`${totalAlunos} ${totalAlunos === 1 ? "aluno ativo" : "alunos ativos"} · ${tituloMes(mes)}`}
        acao={
          <Link href="/painel/cobrancas" className="btn btn-primary">
            Ver cobranças
          </Link>
        }
      />

      <section aria-label="Resumo do mês" className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <Indicador rotulo="Previsto no mês" valor={brl(previsto)} />
        <Indicador rotulo="Recebido" valor={brl(recebido)} tom="ok" />
        <Indicador rotulo="Em aberto" valor={brl(emAberto)} />
        <Indicador
          rotulo="Atrasado (total)"
          valor={brl(totalAtrasado)}
          tom={totalAtrasado > 0 ? "bad" : undefined}
        />
      </section>

      <section className="mt-10">
        <h2 className="section-title mb-3">Precisam de atenção</h2>

        {listaAtrasadas.length === 0 ? (
          <p className="vazio">Nenhuma parcela atrasada. Tudo em dia.</p>
        ) : (
          <ul className="lista">
            {listaAtrasadas.slice(0, 5).map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 md:px-5"
              >
                <div>
                  <p className="font-bold">{c.student_name}</p>
                  <p className="text-sm text-muted">
                    Parcela {c.installment_number} de {c.installments} · venceu
                    em {dataBR(c.due_date)}
                  </p>
                </div>
                <p className="font-bold text-bad">{brl(c.amount_cents)}</p>
              </li>
            ))}
          </ul>
        )}

        {listaAtrasadas.length > 5 && (
          <p className="mt-3 text-sm text-muted">
            E mais {listaAtrasadas.length - 5} em atraso. Veja todas em
            Cobranças.
          </p>
        )}
      </section>
    </>
  );
}
