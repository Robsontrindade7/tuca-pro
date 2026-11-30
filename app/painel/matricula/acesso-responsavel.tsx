import { cookies } from "next/headers";
import type { createClient } from "@/lib/supabase/server";
import { dataBR } from "@/lib/format";
import { gerarConvite, removerAcesso } from "./acoes";
import { CopiarLink } from "./copiar-link";

type Supa = Awaited<ReturnType<typeof createClient>>;

export async function AcessoResponsavel({
  supabase,
  alunoId,
  alunoNome,
  responsavel,
  papel,
}: {
  supabase: Supa;
  alunoId: string;
  alunoNome: string;
  responsavel: { id: string; full_name: string; phone: string | null };
  papel: "financeiro" | "pedagógico";
}) {
  const { data: temAcesso } = await supabase.rpc("guardian_has_access", {
    p_guardian: responsavel.id,
  });
  const ativo = temAcesso === true;

  const { data: convites } = await supabase
    .from("guardian_invites")
    .select("expires_at")
    .eq("guardian_id", responsavel.id)
    .is("accepted_at", null)
    .gt("expires_at", new Date().toISOString())
    .limit(1);
  const pendente = (convites ?? [])[0] as { expires_at: string } | undefined;

  // O link novo só é mostrado logo depois de gerado (fica guardado por 5 minutos).
  let link: string | null = null;
  const bruto = (await cookies()).get("convite_novo")?.value;
  if (bruto) {
    try {
      const dados = JSON.parse(bruto) as { g?: string; l?: string };
      if (dados.g === responsavel.id && typeof dados.l === "string") link = dados.l;
    } catch {
      // cookie inválido: ignora
    }
  }

  const primeiroNome = responsavel.full_name.split(" ")[0];
  const digitos = String(responsavel.phone ?? "").replace(/\D/g, "");
  const telefone = digitos.length === 10 || digitos.length === 11 ? `55${digitos}` : null;
  const mensagem = link
    ? `Olá, ${primeiroNome}! Aqui está o seu link para acompanhar ${alunoNome.split(" ")[0]} no Tucano. Ele é pessoal, não compartilhe: ${link}`
    : "";
  const whatsapp =
    link && telefone ? `https://wa.me/${telefone}?text=${encodeURIComponent(mensagem)}` : null;

  return (
    <section className="card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="section-title">Acesso à área dos pais</h2>
          <p className="text-sm text-muted">
            {responsavel.full_name} · responsável {papel}
          </p>
        </div>
        <span
          className={`badge ${
            ativo ? "badge-ok" : pendente ? "bg-brand-soft text-ink" : "badge-neutral"
          }`}
        >
          {ativo
            ? "Acesso ativo"
            : pendente
              ? `Convite pendente até ${dataBR(pendente.expires_at.slice(0, 10))}`
              : "Sem acesso"}
        </span>
      </div>

      {link && (
        <div className="space-y-3 rounded-xl bg-brand-soft p-4">
          <p className="text-sm font-bold">Link de acesso gerado</p>
          <input
            readOnly
            value={link}
            aria-label="Link de acesso"
            className="field !text-sm"
          />
          <div className="flex flex-wrap gap-2">
            <CopiarLink texto={link} />
            {whatsapp && (
              <a
                href={whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary btn-sm"
              >
                Enviar pelo WhatsApp
              </a>
            )}
          </div>
          <p className="text-xs text-ink-soft">
            O link aparece só agora, vale por 14 dias e funciona uma única vez. Para outro
            link, gere de novo (o anterior deixa de valer).
            {!telefone && " Sem WhatsApp cadastrado, copie o link e envie por outro meio."}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-start gap-3">
        <form action={gerarConvite}>
          <input type="hidden" name="aluno" value={alunoId} />
          <input type="hidden" name="responsavel" value={responsavel.id} />
          <button type="submit" className={`btn btn-sm ${ativo ? "btn-secondary" : "btn-primary"}`}>
            {ativo || pendente ? "Gerar novo link" : "Gerar link de acesso"}
          </button>
        </form>

        {(ativo || pendente) && (
          <details>
            <summary className="btn btn-quiet btn-sm inline-flex cursor-pointer list-none">
              Remover acesso
            </summary>
            <form action={removerAcesso} className="mt-2 flex flex-wrap items-center gap-3">
              <input type="hidden" name="aluno" value={alunoId} />
              <input type="hidden" name="responsavel" value={responsavel.id} />
              <p className="text-sm font-semibold text-bad">
                Remover o acesso desta pessoa à área dos pais?
              </p>
              <button type="submit" className="btn btn-sm bg-bad text-white hover:opacity-90">
                Confirmar
              </button>
            </form>
          </details>
        )}
      </div>
    </section>
  );
}
