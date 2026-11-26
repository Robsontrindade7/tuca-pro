import "server-only";

const PRODUCAO = process.env.ASAAS_ENV === "production";
const BASE = PRODUCAO
  ? "https://api.asaas.com/v3"
  : "https://api-sandbox.asaas.com/v3";

// Para o boleto, "confirmado" já significa que o pagamento foi feito.
export const PAGO = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];

function chave() {
  const bruta = (process.env.ASAAS_API_KEY ?? "").trim();
  if (!bruta) {
    throw new Error("ASAAS_API_KEY vazia ou ausente (confira o .env.local e o \\ antes do $)");
  }
  const completa = bruta.startsWith("$") ? bruta : "$" + bruta;
  const prefixo = PRODUCAO ? "$aact_prod_" : "$aact_hmlg_";
  if (!completa.startsWith(prefixo)) {
    throw new Error(
      `ASAAS_API_KEY não combina com o ambiente (${PRODUCAO ? "produção" : "sandbox"})`
    );
  }
  return completa;
}

async function chamar<T>(caminho: string, init?: RequestInit): Promise<T> {
  const resposta = await fetch(`${BASE}${caminho}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "tuca-pro/0.1 (Next.js)",
      access_token: chave(),
    },
    cache: "no-store",
  });
  const corpo = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    const detalhe = corpo?.errors?.[0]?.description ?? `HTTP ${resposta.status}`;
    throw new Error(`Asaas: ${detalhe}`);
  }
  return corpo as T;
}

export function criarCliente(dados: {
  name: string;
  cpfCnpj: string;
  email?: string | null;
  mobilePhone?: string | null;
  externalReference: string;
}) {
  return chamar<{ id: string }>("/customers", {
    method: "POST",
    body: JSON.stringify({
      name: dados.name,
      cpfCnpj: dados.cpfCnpj,
      email: dados.email || undefined,
      mobilePhone: dados.mobilePhone || undefined,
      externalReference: dados.externalReference,
      notificationDisabled: true, // quem avisa os pais, por enquanto, é você
    }),
  });
}

type Cobranca = {
  id: string;
  status: string;
  invoiceUrl: string;
  bankSlipUrl?: string | null;
};

export function criarBoleto(dados: {
  customer: string;
  value: number;
  dueDate: string;
  description: string;
  externalReference: string;
}) {
  return chamar<Cobranca>("/payments", {
    method: "POST",
    body: JSON.stringify({ ...dados, billingType: "BOLETO" }),
  });
}

export function consultarCobranca(id: string) {
  return chamar<Cobranca>(`/payments/${encodeURIComponent(id)}`);
}