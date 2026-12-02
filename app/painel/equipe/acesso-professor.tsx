import { cookies } from "next/headers";
import type { createClient } from "@/lib/supabase/server";
import { dataBR } from "@/lib/format";
import { CopiarLink } from "@/app/painel/matricula/copiar-link";
import { gerarConviteProfessor, removerAcessoProfessor } from "./acoes";

type Supa = Awaited<ReturnType<typeof createClient>>;

export async function AcessoProfessor({
  supabase,
  professor,
}: {
  supabase: Supa;
  professor: { id: string; full_name: string; phone: string | null; active: boolean };
}) {
  if (!professor.active) return null;

  const { data: temAcesso } = await supabase.rpc("teacher_has_access", {
    p_teacher: professor.id,
  });
  const ativo = temAcesso === true;

  const { data: convites } = await supabase
    .from("teacher_invites")
    .select("expires_at")
    .eq("teacher_id", professor.id)
    .is("accepted_at", null)
    .gt("expires_at", new Date().toISOString())
    .limit(1);
  const pendente = (convites ?? [])[0] as { expires_at: string } | undefined;

  // O link novo só é mostrado logo depois de gerado (guardado por 5 minutos).
  let link: string | null = null;
  const bruto = (await cookies()).get("convite_professor_novo")?.value;
  if (bruto) {
    try {
      const dados = JSON.parse(bruto) as { t?: string; l?: string };
      if (dados.t === professor.id && typeof dados.l === "string") link = dados.l;
    } catch {
      // cookie inválido: ignora
    }
  }

  const primeiroNome = professor.full_name.split(" ")[0];
  const digitos = String(professor.phone ?? "").replace(/\D/g, "");
  const telefone = digitos.length === 10 || digitos.length === 11 ? `55${digitos}` : null;
  const mensagem = link
    ? `Olá, ${primeiroNome}! Aqui está o seu link de acesso ao Tucano como professor(a). Ele é pessoal, não compartilhe: ${link}`
    : "";
  const whatsapp =
    link && telefone ? `https://wa.me/${telefone}?text=${encodeURIComponent(mensagem)}` : null;

  return (
    <div className="space-y-3 rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">Acesso do professor</p>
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
          <input readOnly value={link} aria-label="Link de acesso" className="field !text-sm" />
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
            O link aparece só agora, vale por 14 dias e funciona uma única vez.
            {!telefone && " Sem WhatsApp cadastrado, copie o link e envie por outro meio."}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-start gap-3">
        <form action={gerarConviteProfessor}>
          <input type="hidden" name="professor" value={professor.id} />
          <button type="submit" className={`btn btn-sm ${ativo ? "btn-secondary" : "btn-primary"}`}>
            {ativo || pendente ? "Gerar novo link" : "Gerar link de acesso"}
          </button>
        </form>

        {(ativo || pendente) && (
          <details>
            <summary className="btn btn-quiet btn-sm inline-flex cursor-pointer list-none">
              Remover acesso
            </summary>
            <form action={removerAcessoProfessor} className="mt-2 flex flex-wrap items-center gap-3">
              <input type="hidden" name="professor" value={professor.id} />
              <p className="text-sm font-semibold text-bad">Remover o acesso deste professor?</p>
              <button type="submit" className="btn btn-sm bg-bad text-white hover:opacity-90">
                Confirmar
              </button>
            </form>
          </details>
        )}
      </div>
    </div>
  );
}
