import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { brl } from "@/lib/format";
import { Aviso, Cabecalho } from "../ui";

export const instant = false;

async function criarPlano(formData: FormData) {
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
  const valor = Number(texto("valor").replace(/\./g, "").replace(",", "."));
  const dia = Number(texto("dia"));
  const periodo = Number(texto("periodo"));

  if (!Number.isFinite(valor) || valor <= 0) redirect("/painel/planos?erro=valor");
  if (!Number.isInteger(dia) || dia < 1 || dia > 28) redirect("/painel/planos?erro=dia");
  if (![1, 6, 12].includes(periodo)) redirect("/painel/planos?erro=cadastro");

  const { error } = await supabase.from("plans").insert({
    organization_id: reforco.id,
    name: texto("nome"),
    amount_cents: Math.round(valor * 100),
    due_day: dia,
    period_months: periodo,
  });
  if (error) redirect("/painel/planos?erro=cadastro");

  redirect("/painel/planos");
}

const MENSAGENS: Record<string, string> = {
  valor: "Informe um valor maior que zero, por exemplo 150,00.",
  dia: "O dia de vencimento deve ser entre 1 e 28.",
  cadastro: "Não foi possível salvar o plano. Confira os dados e tente de novo.",
};

const PERIODOS: Record<number, string> = {
  1: "Todo mês",
  6: "A cada 6 meses",
  12: "A cada 12 meses",
};

const COLUNAS = "md:grid-cols-[3fr_1.5fr_2fr_1.5fr]";

export default async function Planos({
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

  const { data: planos } = await supabase
    .from("plans")
    .select("id, name, amount_cents, due_day, period_months")
    .order("created_at");

  const lista = planos ?? [];

  return (
    <>
      <Cabecalho
        titulo="Planos"
        descricao="Valores e datas de vencimento das mensalidades."
      />

      {erro && <Aviso>{MENSAGENS[erro] ?? MENSAGENS.cadastro}</Aviso>}

      <details className="card mb-8" open={Boolean(erro)}>
        <summary className="resumo">
          <span>Novo plano</span>
          <span className="btn btn-secondary btn-sm">Abrir</span>
        </summary>

        <form action={criarPlano} className="mt-6 space-y-4">
          <div>
            <label htmlFor="nome" className="label">
              Nome do plano
            </label>
            <input
              id="nome"
              name="nome"
              required
              minLength={2}
              placeholder="Ex.: Reforço 2x por semana"
              className="field"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="valor" className="label">
                Valor (R$)
              </label>
              <input
                id="valor"
                name="valor"
                required
                inputMode="decimal"
                placeholder="150,00"
                className="field"
              />
            </div>
            <div>
              <label htmlFor="dia" className="label">
                Dia do vencimento
              </label>
              <input
                id="dia"
                name="dia"
                type="number"
                min={1}
                max={28}
                required
                className="field"
              />
            </div>
            <div>
              <label htmlFor="periodo" className="label">
                Cobrança
              </label>
              <select id="periodo" name="periodo" defaultValue="1" className="field">
                <option value="1">Todo mês</option>
                <option value="6">A cada 6 meses</option>
                <option value="12">A cada 12 meses</option>
              </select>
            </div>
          </div>
          <button type="submit" className="btn btn-primary w-full sm:w-auto">
            Criar plano
          </button>
        </form>
      </details>

      {lista.length === 0 ? (
        <p className="vazio">
          Nenhum plano cadastrado ainda. Abra &ldquo;Novo plano&rdquo; para começar.
        </p>
      ) : (
        <>
          <div className={`lista-cabecalho hidden gap-4 md:grid ${COLUNAS}`}>
            <span>Plano</span>
            <span>Valor</span>
            <span>Cobrança</span>
            <span>Vencimento</span>
          </div>
          <ul className="lista">
            {lista.map((p) => (
              <li
                key={p.id}
                className={`grid gap-1 px-4 py-4 md:items-center md:gap-4 md:px-5 ${COLUNAS}`}
              >
                <p className="font-bold">{p.name}</p>
                <p className="font-bold">{brl(p.amount_cents)}</p>
                <p className="text-sm text-ink-soft">
                  {PERIODOS[p.period_months] ?? `${p.period_months} meses`}
                </p>
                <p className="text-sm text-muted">Dia {p.due_day}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
