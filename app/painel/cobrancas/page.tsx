import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { consultarCobranca, criarBoleto, criarCliente, PAGO } from "@/lib/asaas";

export const instant = false;

type Supa = Awaited<ReturnType<typeof createClient>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

function hojeSP() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
}

function voltar(mes: string, erro?: string) {
  const base = MES.test(mes) ? `/painel/cobrancas?mes=${mes}` : "/painel/cobrancas";
  if (!erro) return base;
  return `${base}${base.includes("?") ? "&" : "?"}erro=${erro}`;
}

// Baixa manual: só para cobranças que NÃO têm boleto no Asaas.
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
    .eq("status", "pending")
    .is("asaas_payment_id", null);

  redirect(voltar(mes));
}

// Devolve null se deu certo, ou um código de erro.
async function emitir(supabase: Supa, id: string): Promise<string | null> {
  try {
    const { data: cobranca } = await supabase
      .from("charges")
      .select("id, subscription_id, installment_number, due_date, amount_cents, status, asaas_payment_id")
      .eq("id", id)
      .maybeSingle();
    if (!cobranca || cobranca.status !== "pending" || cobranca.asaas_payment_id) {
      return "estado";
    }
    if (cobranca.due_date < hojeSP()) return "vencimento";

    const { data: matricula } = await supabase
      .from("subscriptions")
      .select("student_id, installments")
      .eq("id", cobranca.subscription_id)
      .maybeSingle();
    if (!matricula) return "dados";

    const { data: aluno } = await supabase
      .from("students")
      .select("full_name")
      .eq("id", matricula.student_id)
      .maybeSingle();
    const { data: vinculo } = await supabase
      .from("student_guardians")
      .select("guardian_id")
      .eq("student_id", matricula.student_id)
      .eq("role", "financial")
      .maybeSingle();
    if (!aluno || !vinculo) return "dados";

    const { data: resp } = await supabase
      .from("guardians")
      .select("id, full_name, cpf, email, phone, asaas_customer_id")
      .eq("id", vinculo.guardian_id)
      .maybeSingle();
    if (!resp) return "dados";

    let clienteId: string = resp.asaas_customer_id;
    if (!clienteId) {
      const telefone = String(resp.phone ?? "").replace(/\D/g, "");
      const cliente = await criarCliente({
        name: resp.full_name,
        cpfCnpj: resp.cpf,
        email: resp.email,
        mobilePhone: telefone.length === 10 || telefone.length === 11 ? telefone : null,
        externalReference: resp.id,
      });
      clienteId = cliente.id;
      await supabase
        .from("guardians")
        .update({ asaas_customer_id: clienteId })
        .eq("id", resp.id);
    }

    const boleto = await criarBoleto({
      customer: clienteId,
      value: Number((cobranca.amount_cents / 100).toFixed(2)),
      dueDate: cobranca.due_date,
      description: `Mensalidade de ${String(aluno.full_name).split(" ")[0]} - parcela ${cobranca.installment_number}/${matricula.installments}`,
      externalReference: cobranca.id,
    });

    const { error } = await supabase
      .from("charges")
      .update({
        asaas_payment_id: boleto.id,
        asaas_invoice_url: boleto.invoiceUrl,
        asaas_bank_slip_url: boleto.bankSlipUrl ?? null,
      })
      .eq("id", cobranca.id)
      .is("asaas_payment_id", null);
    if (error) {
      console.error("Boleto criado no Asaas, mas não salvo aqui:", boleto.id, error);
      return "salvar";
    }
    return null;
  } catch (e) {
    console.error("Falha ao gerar boleto:", e);
    const msg = e instanceof Error ? e.message : "";
    return msg.includes("ASAAS_API_KEY") ? "config" : "asaas";
  }
}

async function gerarBoleto(formData: FormData) {
  "use server";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const id = String(formData.get("id") ?? "");
  const mes = String(formData.get("mes") ?? "");
  if (!UUID.test(id)) redirect("/painel/cobrancas");

  const erro = await emitir(supabase, id);
  redirect(voltar(mes, erro ?? undefined));
}

async function atualizarPagamentos(formData: FormData) {
  "use server";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const mes = String(formData.get("mes") ?? "");

  const { data: abertas } = await supabase
    .from("charges")
    .select("id, asaas_payment_id")
    .eq("status", "pending")
    .not("asaas_payment_id", "is", null);

  let falhou = false;
  for (const c of abertas ?? []) {
    try {
      const pagamento = await consultarCobranca(c.asaas_payment_id);
      if (PAGO.includes(pagamento.status)) {
        await supabase
          .from("charges")
          .update({ status: "paid", paid_at: new Date().toISOString() })
          .eq("id", c.id)
          .eq("status", "pending");
      }
    } catch (e) {
      console.error("Falha ao consultar pagamento:", e);
      falhou = true;
    }
  }

  redirect(voltar(mes, falhou ? "sync" : undefined));
}

const ERROS: Record<string, string> = {
  estado: "Essa cobrança já tem boleto ou não está mais pendente.",
  vencimento: "O vencimento já passou e o Asaas não emite boleto para datas passadas.",
  dados: "Faltam dados do aluno ou do responsável financeiro.",
  config: "A chave do Asaas não está configurada. Confira o .env.local e reinicie o servidor.",
  asaas: "O Asaas recusou a operação. O detalhe aparece no terminal do npm run dev.",
  salvar: "O boleto foi criado, mas não foi salvo aqui. Veja o terminal antes de tentar de novo.",
  sync: "Algumas cobranças não puderam ser consultadas. Veja o terminal.",
};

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
  searchParams: Promise<{ mes?: string; erro?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const mes =
    params.mes && MES.test(params.mes) ? params.mes : hojeSP().slice(0, 7);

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
    .select(
      "id, student_name, installment_number, installments, due_date, amount_cents, display_status, asaas_payment_id, asaas_invoice_url"
    )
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

      {params.erro && (
        <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {ERROS[params.erro] ?? "Não foi possível concluir a operação."}
        </p>
      )}

      <div className="mt-4 flex items-center justify-between">
        <Link
          href={`/painel/cobrancas?mes=${deslocarMes(mes, -1)}`}
          className="rounded border px-3 py-1"
        >
          ←
        </Link>
        <span className="font-semibold capitalize">{titulo}</span>
        <Link
          href={`/painel/cobrancas?mes=${deslocarMes(mes, 1)}`}
          className="rounded border px-3 py-1"
        >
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

      <form action={atualizarPagamentos} className="mt-4">
        <input type="hidden" name="mes" value={mes} />
        <button type="submit" className="rounded border px-3 py-1 text-sm">
          Atualizar pagamentos
        </button>
      </form>

      {lista.length > 0 ? (
        <ul className="mt-6 divide-y rounded border">
          {lista.map((c) => {
            const emAbertoItem =
              c.display_status === "pending" || c.display_status === "overdue";
            return (
              <li
                key={c.id}
                className="flex items-center justify-between gap-3 p-3 text-sm"
              >
                <div>
                  <p className="font-medium">{c.student_name}</p>
                  <p className="text-gray-600">
                    Parcela {c.installment_number}/{c.installments} · vence{" "}
                    {dataBR(c.due_date)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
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

                  {c.asaas_invoice_url?.startsWith("https://") ? (
                    <a
                      href={c.asaas_invoice_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded border px-2 py-0.5 underline"
                    >
                      Ver boleto
                    </a>
                  ) : c.display_status === "pending" ? (
                    <form action={gerarBoleto}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="mes" value={mes} />
                      <button type="submit" className="rounded bg-black px-2 py-0.5 text-white">
                        Gerar boleto
                      </button>
                    </form>
                  ) : null}

                  {emAbertoItem && !c.asaas_payment_id && (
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
            );
          })}
        </ul>
      ) : (
        <p className="mt-6 text-sm text-gray-600">Nenhuma cobrança neste mês.</p>
      )}
    </main>
  );
}