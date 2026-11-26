import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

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

const PERIODOS: Record<number, string> = { 1: "Mensal", 6: "Semestral", 12: "Anual" };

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
    .select("id, name")
    .limit(1)
    .maybeSingle();
  if (!reforco) redirect("/painel");

  const { data: planos } = await supabase
    .from("plans")
    .select("id, name, amount_cents, due_day, period_months, active")
    .order("created_at");

  return (
    <main className="mx-auto max-w-3xl p-8">
      <Link href="/painel" className="text-sm underline">
        ← Painel
      </Link>
      <h1 className="mt-2 text-2xl font-bold">Planos de {reforco.name}</h1>

      {erro && (
        <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {MENSAGENS[erro] ?? MENSAGENS.cadastro}
        </p>
      )}

      <form action={criarPlano} className="mt-6 grid gap-3 rounded border p-4">
        <h2 className="font-semibold">Novo plano</h2>
        <input name="nome" required minLength={2} placeholder="Nome (ex.: Reforço 2x por semana)" className="rounded border p-2" />
        <div className="grid grid-cols-3 gap-3">
          <input name="valor" required inputMode="decimal" placeholder="Valor (ex.: 150,00)" className="rounded border p-2" />
          <input name="dia" required type="number" min={1} max={28} placeholder="Dia do vencimento" className="rounded border p-2" />
          <select name="periodo" defaultValue="1" className="rounded border p-2">
            <option value="1">Cobrar todo mês</option>
            <option value="6">Cobrar a cada 6 meses</option>
            <option value="12">Cobrar a cada 12 meses</option>
          </select>
        </div>
        <button type="submit" className="rounded bg-black p-2 text-white">
          Criar plano
        </button>
      </form>

      <h2 className="mt-8 font-semibold">Planos ({planos?.length ?? 0})</h2>
      {planos && planos.length > 0 ? (
        <ul className="mt-2 divide-y rounded border">
          {planos.map((p) => (
            <li key={p.id} className="p-3">
              <p className="font-medium">{p.name}</p>
              <p className="text-sm text-gray-600">
                {(p.amount_cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                {" · "}
                {PERIODOS[p.period_months]} · vence dia {p.due_day}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-gray-600">Nenhum plano cadastrado ainda.</p>
      )}
    </main>
  );
}