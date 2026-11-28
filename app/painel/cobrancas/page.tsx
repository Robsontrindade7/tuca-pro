import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { consultarCobranca, criarBoleto, criarCliente, PAGO } from "@/lib/asaas";
import {
  brl,
  dataBR,
  deslocarMes,
  hojeSP,
  MES,
  tituloMes,
  UUID,
} from "@/lib/format";
import { Aviso, Cabecalho, Indicador, Situacao } from "../ui";

export const instant = false;

type Supa = Awaited<ReturnType<typeof createClient>>;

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
      .select(
        "id, subscription_id, installment_number, due_date, amount_cents, status, asaas_payment_id"
      )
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
        mobilePhone:
          telefone.length === 10 || telefone.length === 11 ? telefone : null,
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

const COLUNAS = "md:grid-cols-[2fr_1fr_1fr_1fr_14rem]";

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
    .select("id")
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
  const somar = (filtro: (situacao: string) => boolean) =>
    lista
      .filter((c) => filtro(c.display_status))
      .reduce((total, c) => total + c.amount_cents, 0);

  const previsto = somar((s) => s !== "canceled");
  const recebido = somar((s) => s === "paid");
  const emAberto = somar((s) => s === "pending" || s === "overdue");
  const atrasado = somar((s) => s === "overdue");

  return (
    <>
      <Cabecalho
        titulo="Cobranças"
        descricao="Mensalidades por mês, com boleto e situação de pagamento."
        acao={
          <form action={atualizarPagamentos}>
            <input type="hidden" name="mes" value={mes} />
            <button type="submit" className="btn btn-secondary">
              Atualizar pagamentos
            </button>
          </form>
        }
      />

      {params.erro && (
        <Aviso>
          {ERROS[params.erro] ?? "Não foi possível concluir a operação."}
        </Aviso>
      )}

      <div className="mb-5 flex items-center justify-between gap-3">
        <Link
          href={`/painel/cobrancas?mes=${deslocarMes(mes, -1)}`}
          aria-label="Mês anterior"
          className="btn btn-secondary"
        >
          ←
        </Link>
        <h2 className="section-title capitalize">{tituloMes(mes)}</h2>
        <Link
          href={`/painel/cobrancas?mes=${deslocarMes(mes, 1)}`}
          aria-label="Próximo mês"
          className="btn btn-secondary"
        >
          →
        </Link>
      </div>

      <section
        aria-label="Resumo do mês"
        className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4"
      >
        <Indicador rotulo="Previsto" valor={brl(previsto)} />
        <Indicador rotulo="Recebido" valor={brl(recebido)} tom="ok" />
        <Indicador rotulo="Em aberto" valor={brl(emAberto)} />
        <Indicador
          rotulo="Atrasado"
          valor={brl(atrasado)}
          tom={atrasado > 0 ? "bad" : undefined}
        />
      </section>

      {lista.length === 0 ? (
        <p className="vazio">Nenhuma cobrança neste mês.</p>
      ) : (
        <>
          <div className={`lista-cabecalho hidden gap-4 md:grid ${COLUNAS}`}>
            <span>Aluno</span>
            <span>Vencimento</span>
            <span>Valor</span>
            <span>Situação</span>
            <span className="text-right">Ações</span>
          </div>
          <ul className="lista">
            {lista.map((c) => {
              const emAbertoItem =
                c.display_status === "pending" || c.display_status === "overdue";
              return (
                <li
                  key={c.id}
                  className={`grid gap-2 px-4 py-4 md:items-center md:gap-4 md:px-5 ${COLUNAS}`}
                >
                  <div>
                    <p className="font-bold">{c.student_name}</p>
                    <p className="text-xs text-muted">
                      Parcela {c.installment_number} de {c.installments}
                    </p>
                  </div>
                  <p className="text-sm text-ink-soft">
                    <span className="text-muted md:hidden">Vence em </span>
                    {dataBR(c.due_date)}
                  </p>
                  <p className="font-bold">{brl(c.amount_cents)}</p>
                  <div>
                    <Situacao valor={c.display_status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 md:justify-end">
                    {c.asaas_invoice_url?.startsWith("https://") ? (
                      <a
                        href={c.asaas_invoice_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary btn-sm"
                      >
                        Ver boleto
                      </a>
                    ) : c.display_status === "pending" ? (
                      <form action={gerarBoleto}>
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="mes" value={mes} />
                        <button type="submit" className="btn btn-primary btn-sm">
                          Gerar boleto
                        </button>
                      </form>
                    ) : null}

                    {emAbertoItem && !c.asaas_payment_id && (
                      <form action={darBaixa}>
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="mes" value={mes} />
                        <button type="submit" className="btn btn-quiet btn-sm">
                          Marcar como paga
                        </button>
                      </form>
                    )}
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
