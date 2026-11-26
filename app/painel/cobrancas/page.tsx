import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

// Baixa manual temporária: depois será feita sozinha pela confirmação do gateway.
async function darBaixa(formData: FormData) {
  "use server";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const id = String(formData.get("id") ?? "");
  const mes = String(formData.get("mes") ?? "");
  if (!UUID.test(id)) redirect("/painel/cobrancas");

  await supabase
    .from("charges")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "pending");

  redirect(MES.test(mes) ? `/painel/cobrancas?mes=${mes}` : "/painel/cobrancas");
}

const ROTULOS: Record<string, string> = {
  pending: "Pendente",
  overdue: "Atrasada",
  paid: "Paga",
  canceled: "Cancelada",
};

function brl(centavos: number) {
  return (centavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function dataBR(iso: string) {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

function deslocarMes(mes: string, delta: number) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function Cobrancas({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const hoje = new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Sao_Paulo",
  });
  const mes = params.mes && MES.test(params.mes) ? params.mes : hoje.slice(0, 7);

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

  const { data: cobrancas } = await supabase
    .from("charge_overview")
    .select("id, student_name, installment_number, installments, due_date, amount_cents, display_status")
    .gte("due_date", `${mes}-01`)
    .lt("due_date", `${deslocarMes(mes, 1)}-01`)
    .order("due_date")
    .order("student_name");

  const lista = cobrancas ?? [];
  const soma = (filtro: (s: string) => boolean) =>
    lista
      .filter((c) => filtro(c.display_status))
      .reduce((total, c) => total + c.amount_cents, 0);

  const previsto = soma((s) => s !== "canceled");
  const recebido = soma((s) => s === "paid");
  const emAberto = soma((s) => s === "pending" || s === "overdue");
  const atrasado = soma((s) => s === "overdue");

  const [ano, numMes] = mes.split("-").map(Number);
  const titulo = new Date(Date.UTC(ano, numMes - 1, 1)).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <main className="mx-auto max-w-3xl p-8">
      <Link href="/painel" className="text-sm underline">
        ← Painel
      </Link>
      <h1 className="mt-2 text-2xl font-bold">Cobranças de {reforco.name}</h1>

      <div className="mt-4 flex items-center justify-between">
        <Link href={`/painel/cobrancas?mes=${deslocarMes(mes, -1)}`} className="rounded border px-3 py-1">
          ←
        </Link>
        <span className="font-semibold capitalize">{titulo}</span>
        <Link href={`/painel/cobrancas?mes=${deslocarMes(mes, 1)}`} className="rounded border px-3 py-1">
          →
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Previsto", previsto],
          ["Recebido", recebido],
          ["Em aberto", emAberto],
          ["Atrasado", atrasado],
        ].map(([rotulo, valor]) => (
          <div key={rotulo as string} className="rounded border p-3">
            <p className="text-xs text-gray-600">{rotulo}</p>
            <p className="font-semibold">{brl(valor as number)}</p>
          </div>
        ))}
      </div>

      {lista.length > 0 ? (
        <ul className="mt-6 divide-y rounded border">
          {lista.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 p-3 text-sm">
              <div>
                <p className="font-medium">{c.student_name}</p>
                <p className="text-gray-600">
                  Parcela {c.installment_number}/{c.installments} · vence {dataBR(c.due_date)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span>{brl(c.amount_cents)}</span>
                <span
                  className={
                    c.display_status === "overdue"
                      ? "rounded bg-red-100 px-2 py-0.5 text-red-700"
                      : c.display_status === "paid"
                        ? "rounded bg-green-100 px-2 py-0.5 text-green-700"
                        : "rounded bg-gray-100 px-2 py-0.5"
                  }
                >
                  {ROTULOS[c.display_status] ?? c.display_status}
                </span>
                {(c.display_status === "pending" || c.display_status === "overdue") && (
                  <form action={darBaixa}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="mes" value={mes} />
                    <button type="submit" className="rounded border px-2 py-0.5">
                      Marcar como paga
                    </button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-6 text-sm text-gray-600">Nenhuma cobrança neste mês.</p>
      )}
    </main>
  );
}